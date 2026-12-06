"""Small glTF 2.0 binary (.glb) reader, writer and maths, standard library only.

Written for the M1 character assembly (tools/art/m1/characters/). It reads a GLB into its JSON and its BIN
chunk, decodes accessors (strided, normalized and sparse ones too), writes a GLB back, and has the transform maths
the checks need (TRS to matrices, node world matrices, animation sampling with glTF's LINEAR, STEP and
CUBICSPLINE rules, quaternion slerp). Matrices are column-major lists of 16 floats, as glTF stores them.

Run with /opt/homebrew/bin/python3 -I (no third-party modules).
"""

import array
import json
import math
import struct

GLB_MAGIC = 0x46546C67
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942

COMPONENT = {  # componentType: (array typecode, byte size, signed, max for normalization)
    5120: ("b", 1, True, 127.0),
    5121: ("B", 1, False, 255.0),
    5122: ("h", 2, True, 32767.0),
    5123: ("H", 2, False, 65535.0),
    5125: ("I", 4, False, None),
    5126: ("f", 4, True, None),
}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


class GLB:
    """A loaded GLB: .json (dict), .bin (bytes or None), .path, and the raw header facts for the validator."""

    def __init__(self, path):
        self.path = path
        with open(path, "rb") as f:
            data = f.read()
        self.file_size = len(data)
        self.chunks = []  # (type, length, offset of data)
        if len(data) < 12:
            raise ValueError("file shorter than a GLB header")
        self.magic, self.version, self.length = struct.unpack_from("<III", data, 0)
        off = 12
        while off + 8 <= len(data):
            clen, ctype = struct.unpack_from("<II", data, off)
            self.chunks.append((ctype, clen, off + 8))
            off += 8 + clen
        self.trailing = len(data) - off
        self.json = None
        self.bin = None
        self.json_bytes = None
        for ctype, clen, coff in self.chunks:
            if ctype == CHUNK_JSON and self.json is None:
                self.json_bytes = data[coff:coff + clen]
                self.json = json.loads(self.json_bytes.decode("utf-8"))
            elif ctype == CHUNK_BIN and self.bin is None:
                self.bin = data[coff:coff + clen]
        if self.json is None:
            raise ValueError("no JSON chunk")

    @classmethod
    def from_parts(cls, js, binc, path="<memory>"):
        """A GLB-like object over a JSON dict and BIN bytes held in memory (for evaluating before writing)."""
        g = cls.__new__(cls)
        g.path, g.json, g.bin = path, js, bytes(binc)
        g.file_size, g.chunks, g.trailing, g.json_bytes = None, [], 0, None
        g.magic, g.version, g.length = GLB_MAGIC, 2, None
        return g

    # ---- accessors -------------------------------------------------------------------------------------------
    def accessor(self, index, as_float=True):
        """Return (flat list of values, number of components). Floats for float and normalized accessors."""
        return read_accessor(self.json, self.bin, index, as_float=as_float)

    def accessor_rows(self, index):
        vals, n = self.accessor(index)
        return [tuple(vals[i * n:(i + 1) * n]) for i in range(len(vals) // n)]


def _view_bytes(js, binc, view_index):
    bv = js["bufferViews"][view_index]
    if bv["buffer"] != 0 or binc is None:
        raise ValueError("only the GLB's own BIN buffer is supported")
    off = bv.get("byteOffset", 0)
    return binc[off:off + bv["byteLength"]], bv


def read_accessor(js, binc, index, as_float=True):
    acc = js["accessors"][index]
    code, size, signed, nmax = COMPONENT[acc["componentType"]]
    n = NCOMP[acc["type"]]
    count = acc["count"]
    elem = size * n
    if "bufferView" in acc:
        raw, bv = _view_bytes(js, binc, acc["bufferView"])
        aoff = acc.get("byteOffset", 0)
        stride = bv.get("byteStride", elem) or elem
        vals = array.array(code)
        if stride == elem:
            vals.frombytes(raw[aoff:aoff + elem * count])
        else:
            buf = bytearray()
            for i in range(count):
                s = aoff + i * stride
                buf += raw[s:s + elem]
            vals.frombytes(bytes(buf))
        vals = list(vals)
    else:
        vals = [0] * (count * n)
    sp = acc.get("sparse")
    if sp:
        icode, isize, _, _ = COMPONENT[sp["indices"]["componentType"]]
        iraw, _ = _view_bytes(js, binc, sp["indices"]["bufferView"])
        ioff = sp["indices"].get("byteOffset", 0)
        idx = array.array(icode)
        idx.frombytes(iraw[ioff:ioff + isize * sp["count"]])
        vraw, _ = _view_bytes(js, binc, sp["values"]["bufferView"])
        voff = sp["values"].get("byteOffset", 0)
        sv = array.array(code)
        sv.frombytes(vraw[voff:voff + elem * sp["count"]])
        for k, vi in enumerate(idx):
            vals[vi * n:(vi + 1) * n] = list(sv[k * n:(k + 1) * n])
    if as_float and acc.get("normalized") and nmax:
        vals = [max(v / nmax, -1.0) for v in vals]
    return vals, n


def write_glb(path, js, binc):
    """Write a GLB from a JSON dict and BIN bytes (padded as the spec asks: JSON with spaces, BIN with zeros)."""
    jb = json.dumps(js, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    chunks = [struct.pack("<II", len(jb), CHUNK_JSON) + jb]
    if binc is not None:
        bb = bytes(binc) + b"\x00" * ((4 - len(binc) % 4) % 4)
        chunks.append(struct.pack("<II", len(bb), CHUNK_BIN) + bb)
    body = b"".join(chunks)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, 12 + len(body)))
        f.write(body)


# ---- maths -------------------------------------------------------------------------------------------------------
IDENT = [1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0]


def quat_to_mat3(q):
    x, y, z, w = q
    n = math.sqrt(x * x + y * y + z * z + w * w) or 1.0
    x, y, z, w = x / n, y / n, z / n, w / n
    return [
        1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),  # column 0
        2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),  # column 1
        2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),  # column 2
    ]


def trs_to_mat4(t=None, r=None, s=None):
    t = t or (0.0, 0.0, 0.0)
    r = r or (0.0, 0.0, 0.0, 1.0)
    s = s or (1.0, 1.0, 1.0)
    m3 = quat_to_mat3(r)
    return [
        m3[0] * s[0], m3[1] * s[0], m3[2] * s[0], 0.0,
        m3[3] * s[1], m3[4] * s[1], m3[5] * s[1], 0.0,
        m3[6] * s[2], m3[7] * s[2], m3[8] * s[2], 0.0,
        t[0], t[1], t[2], 1.0,
    ]


def node_local(node):
    if "matrix" in node:
        return list(node["matrix"])
    return trs_to_mat4(node.get("translation"), node.get("rotation"), node.get("scale"))


def mat_mul(a, b):
    """a x b, both column-major 4x4."""
    out = [0.0] * 16
    for c in range(4):
        for r in range(4):
            out[c * 4 + r] = (a[0 * 4 + r] * b[c * 4 + 0] + a[1 * 4 + r] * b[c * 4 + 1]
                              + a[2 * 4 + r] * b[c * 4 + 2] + a[3 * 4 + r] * b[c * 4 + 3])
    return out


def mat_point(m, p):
    x, y, z = p
    return (m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14])


def mat_inv(m):
    """General 4x4 inverse (column-major)."""
    a = [[m[c * 4 + r] for c in range(4)] for r in range(4)]  # row-major copy
    inv = [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]
    for col in range(4):
        piv = max(range(col, 4), key=lambda r: abs(a[r][col]))
        if abs(a[piv][col]) < 1e-15:
            raise ValueError("singular matrix")
        a[col], a[piv] = a[piv], a[col]
        inv[col], inv[piv] = inv[piv], inv[col]
        p = a[col][col]
        a[col] = [v / p for v in a[col]]
        inv[col] = [v / p for v in inv[col]]
        for r in range(4):
            if r != col and a[r][col] != 0.0:
                f = a[r][col]
                a[r] = [x - f * y for x, y in zip(a[r], a[col])]
                inv[r] = [x - f * y for x, y in zip(inv[r], inv[col])]
    return [inv[r][c] for c in range(4) for r in range(4)]


def parents_of(js):
    par = {}
    for i, n in enumerate(js.get("nodes", [])):
        for c in n.get("children", []):
            par[c] = i
    return par


def world_matrices(js, local_of=None):
    """World matrix of every node; local_of(i) can override a node's local matrix (for posed evaluation)."""
    nodes = js.get("nodes", [])
    par = parents_of(js)
    out = [None] * len(nodes)

    def get(i):
        if out[i] is None:
            loc = local_of(i) if local_of else node_local(nodes[i])
            out[i] = loc if i not in par else mat_mul(get(par[i]), loc)
        return out[i]

    for i in range(len(nodes)):
        get(i)
    return out


def quat_slerp(a, b, t):
    d = sum(x * y for x, y in zip(a, b))
    if d < 0:
        b = [-x for x in b]
        d = -d
    if d > 0.9995:
        r = [x + t * (y - x) for x, y in zip(a, b)]
    else:
        th = math.acos(max(-1.0, min(1.0, d)))
        s = math.sin(th)
        wa = math.sin((1 - t) * th) / s
        wb = math.sin(t * th) / s
        r = [wa * x + wb * y for x, y in zip(a, b)]
    n = math.sqrt(sum(x * x for x in r)) or 1.0
    return [x / n for x in r]


def quat_angle_deg(q1, q2):
    """Angle between two rotations, robust for small angles (atan2 of the relative quaternion's parts)."""
    x1, y1, z1, w1 = q1
    x2, y2, z2, w2 = q2
    # r = q2 * conj(q1)
    rx = w2 * -x1 + x2 * w1 + y2 * -z1 - z2 * -y1
    ry = w2 * -y1 - x2 * -z1 + y2 * w1 + z2 * -x1
    rz = w2 * -z1 + x2 * -y1 - y2 * -x1 + z2 * w1
    rw = w2 * w1 - x2 * -x1 - y2 * -y1 - z2 * -z1
    v = math.sqrt(rx * rx + ry * ry + rz * rz)
    return math.degrees(2 * math.atan2(v, abs(rw)))


def mat3_angle_deg(m1, m2):
    """Rotation angle between the upper 3x3 parts of two column-major 4x4 matrices (assumed orthonormal)."""
    R1 = [[m1[c * 4 + r] for c in range(3)] for r in range(3)]
    R2 = [[m2[c * 4 + r] for c in range(3)] for r in range(3)]
    M = [[sum(R1[k][i] * R2[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    s = math.sqrt((M[2][1] - M[1][2]) ** 2 + (M[0][2] - M[2][0]) ** 2 + (M[1][0] - M[0][1]) ** 2) / 2
    c = (M[0][0] + M[1][1] + M[2][2] - 1) / 2
    return math.degrees(math.atan2(s, c))


class Sampler:
    """One animation sampler, evaluated at a time as glTF says (clamped outside the keys)."""

    def __init__(self, glb, anim, si, path):
        s = anim["samplers"][si]
        self.interp = s.get("interpolation", "LINEAR")
        self.times = glb.accessor(s["input"])[0]
        vals, n = glb.accessor(s["output"])
        self.n = n
        self.path = path
        k = len(self.times)
        if self.interp == "CUBICSPLINE":
            rows = [vals[i * n:(i + 1) * n] for i in range(3 * k)]
            self.inT = rows[0::3]
            self.vals = rows[1::3]
            self.outT = rows[2::3]
        else:
            self.vals = [vals[i * n:(i + 1) * n] for i in range(k)]

    def at(self, t):
        ts = self.times
        if t <= ts[0]:
            return list(self.vals[0])
        if t >= ts[-1]:
            return list(self.vals[-1])
        lo, hi = 0, len(ts) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ts[mid] <= t:
                lo = mid
            else:
                hi = mid
        t0, t1 = ts[lo], ts[hi]
        u = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
        a, b = self.vals[lo], self.vals[hi]
        if self.interp == "STEP":
            return list(a)
        if self.interp == "CUBICSPLINE":
            dt = t1 - t0
            u2, u3 = u * u, u * u * u
            h00, h10, h01, h11 = 2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2
            r = [h00 * a[i] + h10 * dt * self.outT[lo][i] + h01 * b[i] + h11 * dt * self.inT[hi][i]
                 for i in range(self.n)]
            if self.path == "rotation":
                m = math.sqrt(sum(x * x for x in r)) or 1.0
                r = [x / m for x in r]
            return r
        if self.path == "rotation":
            return quat_slerp(a, b, u)
        return [x + u * (y - x) for x, y in zip(a, b)]


class Clip:
    """An animation ready to pose the nodes: local_of(i) at a time, its start and end."""

    def __init__(self, glb, anim):
        self.glb = glb
        self.name = anim.get("name")
        self.channels = []  # (node, path, Sampler)
        t0, t1 = float("inf"), float("-inf")
        for ch in anim["channels"]:
            tgt = ch["target"]
            if "node" not in tgt:
                continue
            smp = Sampler(glb, anim, ch["sampler"], tgt["path"])
            self.channels.append((tgt["node"], tgt["path"], smp))
            t0 = min(t0, smp.times[0])
            t1 = max(t1, smp.times[-1])
        self.start, self.end = t0, t1

    def pose(self, t):
        nodes = self.glb.json["nodes"]
        over = {}
        for ni, path, smp in self.channels:
            if path == "weights":
                continue
            over.setdefault(ni, {})[path] = smp.at(t)

        def local_of(i):
            n = nodes[i]
            if i not in over:
                return node_local(n)
            o = over[i]
            if "matrix" in n:  # animated nodes may not use matrix (spec), fall back to it
                return list(n["matrix"])
            return trs_to_mat4(o.get("translation", n.get("translation")), o.get("rotation", n.get("rotation")),
                               o.get("scale", n.get("scale")))

        return world_matrices(self.glb.json, local_of)


def sha256_file(path):
    import hashlib
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for blk in iter(lambda: f.read(1 << 20), b""):
            h.update(blk)
    return h.hexdigest()
