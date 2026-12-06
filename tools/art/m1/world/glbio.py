"""Just enough glTF 2.0 binary (.glb) reading and writing for the M1 world's scripts (numpy, no bpy)."""
import json
import math
import struct

import numpy as np

_JSON, _BIN = 0x4E4F534A, 0x004E4942
_COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"{path}: not a glTF 2.0 binary")
    off, js, binary = 12, None, None
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off:off + clen]
        off += clen
        if ctype == _JSON:
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == _BIN and binary is None:
            binary = chunk
    return js, binary


def write_glb(path, js, binary):
    j = json.dumps(js, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    j += b" " * ((4 - len(j) % 4) % 4)
    parts = [struct.pack("<II", len(j), _JSON), j]
    if binary is not None:
        b = binary + b"\x00" * ((4 - len(binary) % 4) % 4)
        parts += [struct.pack("<II", len(b), _BIN), b]
    body = b"".join(parts)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body)


def accessor(js, binary, index):
    """An accessor's data as a float64 or int array (count x components), normalized ints scaled to 0..1 / -1..1."""
    a = js["accessors"][index]
    dt = np.dtype(_COMP[a["componentType"]]).newbyteorder("<")
    n = _NCOMP[a["type"]]
    count = a["count"]
    if "bufferView" not in a:
        return np.zeros((count, n))
    bv = js["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride") or dt.itemsize * n
    raw = np.frombuffer(binary, dtype=np.uint8, count=stride * (count - 1) + dt.itemsize * n, offset=off)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(count, dt.itemsize * n), strides=(stride, 1))
    arr = np.ascontiguousarray(rows).view(dt).reshape(count, n)
    if a.get("normalized"):
        info = np.iinfo(dt)
        arr = np.maximum(arr.astype(np.float64) / info.max, -1.0)
    elif dt.kind == "f":
        arr = arr.astype(np.float64)
    return arr


def local_matrix(node):
    if "matrix" in node:
        return np.array(node["matrix"], np.float64).reshape(4, 4).T
    t = node.get("translation", [0, 0, 0])
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    r = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    m = np.eye(4)
    m[:3, :3] = r * np.array(s)[None, :]
    m[:3, 3] = t
    return m


def world_matrices(js):
    nodes = js.get("nodes", [])
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    out = {}

    def get(i):
        if i not in out:
            m = local_matrix(nodes[i])
            out[i] = get(parent[i]) @ m if i in parent else m
        return out[i]

    for i in range(len(nodes)):
        get(i)
    return out, parent


def by_name(js):
    return {n.get("name"): i for i, n in enumerate(js.get("nodes", []))}


def yaw_deg(m):
    """The harness's yaw: the node's +Z axis turned about +Y from +Z toward +X (kit/harness/node/kitdata/gltf.mjs)."""
    return math.degrees(math.atan2(m[0, 2], m[2, 2]))


def mesh_triangles(js, binary, mesh_index, matrix=None):
    """(positions N x 3 in world space if a matrix is given, triangles M x 3, per-primitive info list)."""
    mesh = js["meshes"][mesh_index]
    P, T, info = [], [], []
    base = 0
    for prim in mesh["primitives"]:
        if prim.get("mode", 4) != 4:
            raise ValueError("only triangle lists are read")
        pos = accessor(js, binary, prim["attributes"]["POSITION"])
        idx = accessor(js, binary, prim["indices"]).reshape(-1, 3).astype(np.int64) if "indices" in prim else np.arange(len(pos)).reshape(-1, 3)
        if matrix is not None:
            pos = pos @ matrix[:3, :3].T + matrix[:3, 3]
        P.append(pos)
        T.append(idx + base)
        info.append({"material": prim.get("material"), "attributes": sorted(prim["attributes"].keys()),
                     "vertices": len(pos), "triangles": len(idx), "first": base, "prim": prim})
        base += len(pos)
    return np.vstack(P), np.vstack(T), info
