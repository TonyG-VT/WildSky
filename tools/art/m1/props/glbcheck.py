"""Read an exported .glb the way an engine sees it (glTF axes) and measure it: nodes and their world transforms,
bounding boxes, triangle counts, textures and their sizes, marker nodes, and whether every collision mesh is
closed. Used by checks.py and report.py. Plain Python 3 + numpy (Blender's bundled Python has both):

  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/props/glbcheck.py FILE.glb
"""
import json
import math
import struct
import sys

import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    b = open(path, "rb").read()
    assert b[:4] == b"glTF", path
    off, js, bn = 12, None, b""
    while off < len(b):
        ln, ty = struct.unpack_from("<II", b, off)
        off += 8
        if ty == 0x4E4F534A:
            js = json.loads(b[off:off + ln])
        elif ty == 0x004E4942:
            bn = b[off:off + ln]
        off += ln
    return js, bn


def accessor(js, bn, i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    dt = np.dtype(CT[a["componentType"]])
    n = NC[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", 0)
    if stride and stride != dt.itemsize * n:
        rows = [np.frombuffer(bn, dtype=dt, count=n, offset=start + k * stride) for k in range(a["count"])]
        arr = np.stack(rows)
    else:
        arr = np.frombuffer(bn, dtype=dt, count=a["count"] * n, offset=start).reshape(a["count"], n)
    return arr.astype(np.float64) if a["componentType"] == 5126 else arr.astype(np.int64)


def quat_to_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mat_to_quat(R):
    t = np.trace(R)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        w, x, y, z = 0.25 * s, (R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        w, x, y, z = (R[2, 1] - R[1, 2]) / s, 0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        w, x, y, z = (R[0, 2] - R[2, 0]) / s, (R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s
    else:
        s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        w, x, y, z = (R[1, 0] - R[0, 1]) / s, (R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s
    q = np.array([x, y, z, w])
    return q / np.linalg.norm(q) * (1 if w >= 0 else -1)


def local_matrix(n):
    if "matrix" in n:
        return np.array(n["matrix"], dtype=np.float64).reshape(4, 4).T
    M = np.eye(4)
    s = n.get("scale", [1, 1, 1])
    M[:3, :3] = quat_to_mat(n.get("rotation", [0, 0, 0, 1])) @ np.diag(s)
    M[:3, 3] = n.get("translation", [0, 0, 0])
    return M


def world_nodes(js):
    """name -> (index, world 4x4) for every node in the default scene."""
    out = {}
    scene = js["scenes"][js.get("scene", 0)]

    def walk(i, P):
        n = js["nodes"][i]
        W = P @ local_matrix(n)
        out[n.get("name", f"node{i}")] = (i, W)
        for c in n.get("children", []):
            walk(c, W)
    for r in scene["nodes"]:
        walk(r, np.eye(4))
    return out


def mesh_tris(js, bn, mesh_index, W=None):
    """World positions and triangles (index triples) of a mesh, all primitives joined."""
    P, T, base = [], [], 0
    for prim in js["meshes"][mesh_index]["primitives"]:
        assert prim.get("mode", 4) == 4, "only triangle lists"
        pos = accessor(js, bn, prim["attributes"]["POSITION"])
        idx = accessor(js, bn, prim["indices"]).ravel() if "indices" in prim else np.arange(len(pos))
        P.append(pos)
        T.append(idx.reshape(-1, 3) + base)
        base += len(pos)
    P = np.concatenate(P)
    T = np.concatenate(T)
    if W is not None:
        P = P @ W[:3, :3].T + W[:3, 3]
    return P, T


def closed_info(P, T, tol=1e-6):
    """Closed = every edge has exactly two triangles that use it in opposite directions; volume > 0."""
    key = np.round(P / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    t = inv[T]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    m = inv.max() + 1
    d = e[:, 0] * m + e[:, 1]
    r = e[:, 1] * m + e[:, 0]
    ud, cnt = np.unique(d, return_counts=True)
    dup_directed = int((cnt > 1).sum())
    missing_reverse = int((~np.isin(ud, r)).sum())
    Pw = np.zeros((m, 3))
    Pw[inv] = P
    v0, v1, v2 = Pw[t[:, 0]], Pw[t[:, 1]], Pw[t[:, 2]]
    vol = float(np.einsum("ij,ij->i", v0, np.cross(v1, v2)).sum() / 6.0)
    # shells (union-find over triangles)
    par = np.arange(m)

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for a, b, c in t:
        ra, rb = find(a), find(b)
        if ra != rb:
            par[rb] = ra
        ra, rc = find(a), find(c)
        if ra != rc:
            par[rc] = ra
    shells = len({find(i) for i in np.unique(t)})
    return {"closed": dup_directed == 0 and missing_reverse == 0 and vol > 0, "triangles": int(len(t)),
            "edges_without_opposite": missing_reverse, "edges_used_twice_same_way": dup_directed,
            "volume_m3": round(vol, 5), "shells": shells}


def image_size(js, bn, i):
    im = js["images"][i]
    bv = js["bufferViews"][im["bufferView"]]
    data = bn[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
    mime = im.get("mimeType", "")
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return "image/png", w, h, len(data)
    if data[:2] == b"\xff\xd8":
        k = 2
        while k < len(data):
            if data[k] != 0xFF:
                k += 1
                continue
            mk = data[k + 1]
            ln = struct.unpack(">H", data[k + 2:k + 4])[0]
            if mk in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[k + 5:k + 9])
                return "image/jpeg", w, h, len(data)
            k += 2 + ln
    return mime, None, None, len(data)


def summary(path, collision_suffix=".collision"):
    js, bn = load(path)
    W = world_nodes(js)
    vis_P, col = [], {}
    tri_vis = 0
    markers = {}
    for name, (i, M) in W.items():
        n = js["nodes"][i]
        if "mesh" in n:
            P, T = mesh_tris(js, bn, n["mesh"], M)
            if name.endswith(collision_suffix):
                col[name] = closed_info(P, T)
                col[name]["bbox_min"] = np.round(P.min(0), 4).tolist()
                col[name]["bbox_max"] = np.round(P.max(0), 4).tolist()
            else:
                vis_P.append(P)
                tri_vis += len(T)
        elif "camera" not in n and "skin" not in n:
            q = mat_to_quat(M[:3, :3])
            fwd = M[:3, :3] @ np.array([0, 0, 1.0])
            markers[name] = {"position": np.round(M[:3, 3], 5).tolist(), "rotation_xyzw": np.round(q, 6).tolist(),
                             "local_plus_z_points": np.round(fwd, 4).tolist(), "extras": n.get("extras", {})}
    allp = np.concatenate(vis_P) if vis_P else np.zeros((1, 3))
    tex = []
    for k, im in enumerate(js.get("images", [])):
        mime, w, h, nbytes = image_size(js, bn, k)
        tex.append({"name": im.get("name"), "mime": mime, "size_px": [w, h], "bytes": nbytes})
    mats = [m.get("name") for m in js.get("materials", [])]
    ext_used = js.get("extensionsUsed", [])
    return {"bbox_min": np.round(allp.min(0), 4).tolist(), "bbox_max": np.round(allp.max(0), 4).tolist(),
            "triangles_visible": int(tri_vis), "collision": col, "markers": markers, "textures": tex, "materials": mats,
            "extensions_used": ext_used, "root_nodes": [js["nodes"][i].get("name") for i in js["scenes"][0]["nodes"]],
            "root_extras": js["nodes"][js["scenes"][0]["nodes"][0]].get("extras", {})}


if __name__ == "__main__":
    s = summary(sys.argv[1])
    print(json.dumps(s, indent=1))
