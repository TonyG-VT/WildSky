"""finish_glb.py: the game file's writer and its reader, for crew_finish.py. No Blender in here: json, struct, zlib
and numpy only, so the reader checks the writer from the file's own bytes.

    png_bytes(rgb)                 a PNG from an 8-bit array (top row first)
    write_glb(path, spec)          the plain .glb, laid out like engine-tests/gearlings/models/standin/standin.plain.glb
    Glb(path)                      read a .glb back: .json, .acc(i), .image(i), .node(name)
    skinned(glb, node, pose, w)    a mesh node's points and normals as an engine draws them: morph first, then skin

Everything here is in the game file's axes (+Y up, facing +Z, +X the Gearling's left), in metres.
"""
import json
import struct
import sys
import zlib

sys.dont_write_bytecode = True

import numpy as np

GLB_MAGIC, CHUNK_JSON, CHUNK_BIN = 0x46546C67, 0x4E4F534A, 0x004E4942
F32, U8, U16, U32 = 5126, 5121, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963
REPEAT = 10497


# ---------------------------------------------------------------------------------------------- PNG
def png_bytes(img, level=6):
    """An 8-bit PNG from a uint8 array (rows, columns, 1 | 3 | 4 channels), top row first. Each row tries the five
    PNG filters and keeps the one with the smallest sum (the usual rule)."""
    img = np.ascontiguousarray(img, np.uint8)
    if img.ndim == 2:
        img = img[:, :, None]
    h, w, c = img.shape
    ctype = {1: 0, 3: 2, 4: 6}[c]
    rows = img.reshape(h, w * c).astype(np.int16)
    up = np.zeros_like(rows)
    up[1:] = rows[:-1]
    left = np.zeros_like(rows)
    left[:, c:] = rows[:, :-c]
    ul = np.zeros_like(rows)
    ul[1:, c:] = rows[:-1, :-c]
    p = left + up - ul
    pa, pb, pc = np.abs(p - left), np.abs(p - up), np.abs(p - ul)
    paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, ul))
    del p, pa, pb, pc
    out = np.empty((h, 1 + w * c), np.uint8)
    best = None
    for k, pred in enumerate((None, left, up, (left + up) >> 1, paeth)):
        cand = (rows if pred is None else rows - pred).astype(np.uint8)
        cost = np.abs(cand.view(np.int8).astype(np.int16)).sum(1)
        if best is None:
            best = cost.copy()
            out[:, 0] = 0
            out[:, 1:] = cand
        else:
            sel = cost < best
            best[sel] = cost[sel]
            out[sel, 0] = k
            out[sel, 1:] = cand[sel]
    raw = zlib.compress(out.tobytes(), level)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, ctype, 0, 0, 0))
            + chunk(b'IDAT', raw) + chunk(b'IEND', b''))


# ---------------------------------------------------------------------------------------------- the writer
def _clean(x):
    """Plain Python numbers and lists all the way down, so json never meets a numpy type."""
    if isinstance(x, dict):
        return {str(k): _clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_clean(v) for v in x]
    if isinstance(x, np.ndarray):
        return _clean(x.tolist())
    if isinstance(x, (np.floating,)):
        return float(x)
    if isinstance(x, (np.integer,)):
        return int(x)
    if isinstance(x, (np.bool_,)):
        return bool(x)
    return x


def box_mesh(lo, hi):
    """A closed box as 24 points (4 a face) and 36 indices, wound to face outward: the stand-in's collision mesh."""
    lo, hi = np.asarray(lo, np.float64), np.asarray(hi, np.float64)
    pts, idx = [], []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for sign in (-1, 1):
            base = len(pts)
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = np.zeros(3)
                p[axis] = hi[axis] if sign > 0 else lo[axis]
                p[u] = hi[u] if su > 0 else lo[u]
                p[v] = hi[v] if sv > 0 else lo[v]
                pts.append(p)
            quad = (0, 1, 2, 0, 2, 3) if sign > 0 else (0, 2, 1, 0, 3, 2)
            idx += [base + q for q in quad]
    return np.array(pts, np.float32), np.array(idx, np.uint32)


def rest_world(joints):
    """Each joint's rest place: its written local translations added up from the root, in doubles."""
    world = {}
    for j in joints:
        t = np.asarray(j['translation'], np.float64)
        world[j['name']] = t + world[j['parent']] if j.get('parent') else t
    return world


def write_glb(path, spec):
    """Write the plain game file. spec:
        generator, root, root_extras, slug
        joints   [{name, parent, translation [x, y, z], extras}], parents first
        markers  [{name, joint, translation, extras, rotation (optional [x, y, z, w])}]
        body     {pos, nrm, uv, joint, idx}                      float arrays per point, idx (n, 3)
        shell    {pos, nrm, uv, joint, idx, dpos, dnrm}          dpos, dnrm: the 'block' morph's differences
        glass    {pos, nrm, uv, joint, idx, opacity, roughness}  optional: the see-through parts, as a mesh of their
                                                                 own (slug-glass) with a clear material of its own
        collision (lo, hi)
        images   {'colour': png, 'orm': png, 'normal': png or None, 'emissive': png or None}
        occlusion  bool: the orm picture's red channel is used as occlusion
        emissive_strength  float (only with an emissive picture)
    Returns a small dict of what was written."""
    slug = spec['slug']
    joints, markers = spec['joints'], spec['markers']
    nj = len(joints)
    jix = {j['name']: i for i, j in enumerate(joints)}
    wide_joints = nj > 255

    # ---- nodes: root, joints, markers, body, shell, collision, then the glass when there is any
    nodes = [{'name': spec['root']}]
    if spec.get('root_extras'):
        nodes[0]['extras'] = spec['root_extras']
    for j in joints:
        n = {'name': j['name']}
        if j.get('extras'):
            n['extras'] = j['extras']
        n['translation'] = [float(v) for v in j['translation']]
        nodes.append(n)
    for m in markers:
        n = {'name': m['name'], 'extras': m['extras'], 'translation': [float(v) for v in m['translation']]}
        if m.get('rotation') is not None:
            n['rotation'] = [float(v) for v in m['rotation']]
        nodes.append(n)
    i_body = 1 + nj + len(markers)
    i_shell, i_coll = i_body + 1, i_body + 2
    nodes += [{'name': slug + '-body', 'mesh': 0, 'skin': 0}, {'name': slug + '-shell', 'mesh': 1, 'skin': 0},
              {'name': slug + '.collision', 'mesh': 2}]
    kids = {i: [] for i in range(1 + nj)}
    for i, j in enumerate(joints):
        kids[1 + jix[j['parent']] if j.get('parent') else 0].append(1 + i)
    for i, m in enumerate(markers):
        kids[1 + jix[m['joint']]].append(1 + nj + i)
    kids[0] += [i_body, i_shell, i_coll]
    glass = spec.get('glass')
    if glass:
        nodes.append({'name': slug + '-glass', 'mesh': 3, 'skin': 0})
        kids[0].append(i_coll + 1)
    for i, c in kids.items():
        if c:
            nodes[i]['children'] = c

    # ---- the buffer, in the stand-in's order: bind matrices, body, indices, shell, morph, collision, pictures
    parts, size = [], 0

    def add(data):
        nonlocal size
        pad = (4 - size % 4) % 4
        if pad:
            parts.append(b'\x00' * pad)
            size += pad
        off = size
        parts.append(data)
        size += len(data)
        return off

    names = ['colour', 'orm'] + [k for k in ('normal', 'emissive') if spec['images'].get(k)]
    ni = len(names)
    V_IBM, V_BODY, V_IDX, V_SHELL, V_MORPH, V_COLL = ni, ni + 1, ni + 2, ni + 3, ni + 4, ni + 5
    views = [None] * (ni + 6)

    world = rest_world(joints)
    ibm = np.zeros((nj, 16), np.float32)
    ibm[:, [0, 5, 10, 15]] = 1.0
    for i, j in enumerate(joints):
        ibm[i, 12:15] = -world[j['name']]
    views[V_IBM] = {'buffer': 0, 'byteOffset': add(ibm.tobytes()), 'byteLength': ibm.nbytes}

    vert = np.dtype([('p', '<f4', 3), ('n', '<f4', 3), ('uv', '<f4', 2), ('j', '<u2' if wide_joints else 'u1', 4),
                     ('w', '<f4', 4)])
    off = {k: vert.fields[k][1] for k in vert.names}

    def vertices(m):
        n = len(m['pos'])
        a = np.zeros(n, vert)
        a['p'], a['n'], a['uv'] = m['pos'], m['nrm'], m['uv']
        a['j'][:, 0] = m['joint']
        a['w'][:, 0] = 1.0
        return a

    def index_bytes(idx, npoints):
        idx = np.asarray(idx).reshape(-1)
        if len(idx) and int(idx.max()) >= npoints:
            raise ValueError('an index points past the last vertex')
        if npoints <= 65535:
            return idx.astype('<u2').tobytes(), U16, len(idx)
        return idx.astype('<u4').tobytes(), U32, len(idx)

    body, shell = spec['body'], spec['shell']
    vb, vs = vertices(body), vertices(shell)
    views[V_BODY] = {'buffer': 0, 'byteOffset': add(vb.tobytes()), 'byteLength': vb.nbytes,
                     'byteStride': vert.itemsize, 'target': ARRAY_BUFFER}
    cpts, cidx = box_mesh(*spec['collision'])
    ib, ib_t, ib_n = index_bytes(body['idx'], len(vb))
    ish, ish_t, ish_n = index_bytes(shell['idx'], len(vs))
    ic, ic_t, ic_n = index_bytes(cidx, len(cpts))
    idx_start = add(ib)
    o_body = 0
    o_shell = add(ish) - idx_start
    o_coll = add(ic) - idx_start
    views[V_IDX] = {'buffer': 0, 'byteOffset': idx_start, 'byteLength': size - idx_start, 'target': ELEMENT_ARRAY_BUFFER}
    views[V_SHELL] = {'buffer': 0, 'byteOffset': add(vs.tobytes()), 'byteLength': vs.nbytes,
                      'byteStride': vert.itemsize, 'target': ARRAY_BUFFER}
    morph = np.zeros(len(vs), np.dtype([('p', '<f4', 3), ('n', '<f4', 3)]))
    morph['p'], morph['n'] = shell['dpos'], shell['dnrm']
    views[V_MORPH] = {'buffer': 0, 'byteOffset': add(morph.tobytes()), 'byteLength': morph.nbytes, 'byteStride': 24,
                      'target': ARRAY_BUFFER}
    views[V_COLL] = {'buffer': 0, 'byteOffset': add(cpts.tobytes()), 'byteLength': cpts.nbytes, 'byteStride': 12,
                     'target': ARRAY_BUFFER}
    for i, k in enumerate(names):
        png = spec['images'][k]
        views[i] = {'buffer': 0, 'byteOffset': add(png), 'byteLength': len(png)}
    if glass:                                    # after everything else, so nothing above changes its number
        vg = vertices(glass)
        ig, ig_t, ig_n = index_bytes(glass['idx'], len(vg))
        views += [{'buffer': 0, 'byteOffset': add(vg.tobytes()), 'byteLength': vg.nbytes,
                   'byteStride': vert.itemsize, 'target': ARRAY_BUFFER},
                  {'buffer': 0, 'byteOffset': add(ig), 'byteLength': len(ig), 'target': ELEMENT_ARRAY_BUFFER}]

    def bounds(a):
        a = np.asarray(a, np.float32).reshape(-1, 3)
        return {'max': [float(v) for v in a.max(0)], 'min': [float(v) for v in a.min(0)]}

    def attributes(view, n, first, pos):
        jt = U16 if wide_joints else U8
        return [dict({'type': 'VEC3', 'componentType': F32, 'count': n, 'bufferView': view, 'byteOffset': off['p']},
                     **bounds(pos)),
                {'type': 'VEC3', 'componentType': F32, 'count': n, 'bufferView': view, 'byteOffset': off['n']},
                {'type': 'VEC2', 'componentType': F32, 'count': n, 'bufferView': view, 'byteOffset': off['uv']},
                {'type': 'VEC4', 'componentType': jt, 'count': n, 'bufferView': view, 'byteOffset': off['j']},
                {'type': 'VEC4', 'componentType': F32, 'count': n, 'bufferView': view, 'byteOffset': off['w']}]

    acc = [{'type': 'MAT4', 'componentType': F32, 'count': nj, 'bufferView': V_IBM}]
    acc += attributes(V_BODY, len(vb), 1, vb['p'])                                                   # 1..5
    acc += [{'type': 'SCALAR', 'componentType': ib_t, 'count': ib_n, 'bufferView': V_IDX, 'byteOffset': o_body},
            {'type': 'SCALAR', 'componentType': ish_t, 'count': ish_n, 'bufferView': V_IDX, 'byteOffset': o_shell},
            {'type': 'SCALAR', 'componentType': ic_t, 'count': ic_n, 'bufferView': V_IDX, 'byteOffset': o_coll}]
    acc += attributes(V_SHELL, len(vs), 9, vs['p'])                                                  # 9..13
    acc += [dict({'type': 'VEC3', 'componentType': F32, 'count': len(vs), 'bufferView': V_MORPH, 'byteOffset': 0},
                 **bounds(morph['p'])),
            {'type': 'VEC3', 'componentType': F32, 'count': len(vs), 'bufferView': V_MORPH, 'byteOffset': 12},
            dict({'type': 'VEC3', 'componentType': F32, 'count': len(cpts), 'bufferView': V_COLL}, **bounds(cpts))]
    if glass:
        acc += attributes(ni + 6, len(vg), 17, vg['p'])                                              # 17..21
        acc += [{'type': 'SCALAR', 'componentType': ig_t, 'count': ig_n, 'bufferView': ni + 7}]      # 22

    def prim(first, indices, targets=None, material=0):
        p = {'attributes': {'POSITION': first, 'NORMAL': first + 1, 'TEXCOORD_0': first + 2, 'JOINTS_0': first + 3,
                            'WEIGHTS_0': first + 4}, 'mode': 4, 'material': material, 'indices': indices}
        if targets:
            p['targets'] = targets
        return p

    pbr = {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}, 'roughnessFactor': 1,
           'metallicFactor': 1}
    material = {'name': slug, 'pbrMetallicRoughness': pbr}
    if spec.get('occlusion', True):
        material['occlusionTexture'] = {'index': 1}
    if 'normal' in names:
        material['normalTexture'] = {'index': names.index('normal')}
    used = []
    if 'emissive' in names:
        material['emissiveTexture'] = {'index': names.index('emissive')}
        material['emissiveFactor'] = [1, 1, 1]
        strength = float(spec.get('emissive_strength') or 1.0)
        if strength > 1.0:
            material['extensions'] = {'KHR_materials_emissive_strength': {'emissiveStrength': strength}}
            used.append('KHR_materials_emissive_strength')

    g = {
        'asset': {'generator': spec.get('generator', 'tools/art/gearling-crew/crew_finish.py'), 'version': '2.0'},
        'scenes': [{'name': 'Scene', 'nodes': [0]}],
        'nodes': nodes,
        'skins': [{'name': slug + '-skin', 'inverseBindMatrices': 0, 'skeleton': 0,
                   'joints': list(range(1, 1 + nj))}],
        'meshes': [
            {'name': slug + '-body', 'primitives': [prim(1, 6)]},
            {'name': slug + '-shell', 'primitives': [prim(9, 7, [{'POSITION': 14, 'NORMAL': 15}])], 'weights': [0],
             'extras': {'targetNames': ['block']}},
            {'name': slug + '.collision', 'primitives': [{'attributes': {'POSITION': 16}, 'mode': 4, 'indices': 8}]},
        ],
        'materials': [material],
        'textures': [{'source': i, 'sampler': 0} for i in range(ni)],
        'images': [{'name': '%s-%s' % (slug, k), 'mimeType': 'image/png', 'bufferView': i}
                   for i, k in enumerate(names)],
        'samplers': [{'wrapS': REPEAT, 'wrapT': REPEAT}],
        'accessors': acc,
        'bufferViews': views,
        'buffers': [{'name': slug, 'byteLength': size}],
    }
    if glass:
        g['meshes'].append({'name': slug + '-glass', 'primitives': [prim(17, 22, material=1)]})
        g['materials'].append({'name': slug + '-glass', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {
            'baseColorFactor': [1, 1, 1, float(glass.get('opacity', 0.03))], 'metallicFactor': 0,
            'roughnessFactor': float(glass.get('roughness', 0.05))}})
    if used:
        g['extensionsUsed'] = used
    text = json.dumps(_clean(g), separators=(',', ':'), allow_nan=False).encode('utf-8')
    text += b' ' * ((4 - len(text) % 4) % 4)
    blob = b''.join(parts)
    blob += b'\x00' * ((4 - len(blob) % 4) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', GLB_MAGIC, 2, total))
        f.write(struct.pack('<II', len(text), CHUNK_JSON))
        f.write(text)
        f.write(struct.pack('<II', len(blob), CHUNK_BIN))
        f.write(blob)
    index_type = {'body': 'uint16' if ib_t == U16 else 'uint32', 'shell': 'uint16' if ish_t == U16 else 'uint32'}
    if glass:
        index_type['glass'] = 'uint16' if ig_t == U16 else 'uint32'
    return {'bytes': total, 'index_type': index_type, 'joint_type': 'uint16' if wide_joints else 'uint8',
            'images': names}


# ---------------------------------------------------------------------------------------------- the reader
class Glb:
    """A .glb read from its bytes (float or integer accessors, with or without a stride; nothing compressed)."""

    def __init__(self, path):
        with open(path, 'rb') as f:
            data = f.read()
        magic, version, total = struct.unpack_from('<III', data, 0)
        if magic != GLB_MAGIC or version != 2 or total != len(data):
            raise ValueError('%s is not a whole glTF 2 binary' % path)
        self.path, self.bytes = path, total
        self.json, self.bin = None, b''
        at = 12
        while at < total:
            n, kind = struct.unpack_from('<II', data, at)
            body = data[at + 8:at + 8 + n]
            at += 8 + n
            if kind == CHUNK_JSON:
                self.json = json.loads(body.decode('utf-8'))
            elif kind == CHUNK_BIN:
                self.bin = body
        if self.json is None:
            raise ValueError('%s has no JSON part' % path)
        self.names = {n.get('name'): i for i, n in enumerate(self.json.get('nodes', []))}

    def acc(self, i):
        a = self.json['accessors'][i]
        v = self.json['bufferViews'][a['bufferView']]
        ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        dt = np.dtype({5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']])
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = v.get('byteStride') or dt.itemsize * ncomp
        if start + (a['count'] - 1) * stride + dt.itemsize * ncomp > len(self.bin):
            raise ValueError('accessor %d runs past the end of the buffer' % i)
        return np.ndarray((a['count'], ncomp), dt, self.bin, start, (stride, dt.itemsize)).copy()

    def image(self, i):
        v = self.json['bufferViews'][self.json['images'][i]['bufferView']]
        s = v.get('byteOffset', 0)
        return self.bin[s:s + v['byteLength']]

    def node(self, name):
        return self.json['nodes'][self.names[name]]


def _trs(t, r, s):
    x, y, z, w = np.asarray(r, np.float64) / max(np.linalg.norm(r), 1e-30)
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.asarray(s, np.float64)[None, :]
    M[:3, 3] = t
    return M


def world_mats(g, pose=None):
    """Every node's world matrix. A pose names nodes and gives translation, rotation [x, y, z, w] and scale that
    take the place of the node's own (the way an animation channel does)."""
    pose = pose or {}
    nodes = g['nodes']
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            parent[c] = i
    out = [None] * len(nodes)

    def world(i):
        if out[i] is None:
            n = nodes[i]
            if 'matrix' in n:
                L = np.array(n['matrix'], np.float64).reshape(4, 4).T
            else:
                p = pose.get(n.get('name'), {})
                L = _trs(p.get('translation', n.get('translation', (0, 0, 0))),
                         p.get('rotation', n.get('rotation', (0, 0, 0, 1))),
                         p.get('scale', n.get('scale', (1, 1, 1))))
            out[i] = world(parent[i]) @ L if i in parent else L
        return out[i]
    for i in range(len(nodes)):
        world(i)
    return out


def skinned(glb, name, pose=None, weight=None):
    """The mesh node `name` as an engine draws it: the morph first, then the skin. Returns
    {pos, nrm, uv, idx, joint}: positions and unit normals per point (doubles), UVs as stored, triangles (n, 3) and
    each point's first joint (its index in the skin's list)."""
    g = glb.json
    node = glb.node(name)
    mesh = g['meshes'][node['mesh']]
    prim = mesh['primitives'][0]
    at = prim['attributes']
    P = glb.acc(at['POSITION']).astype(np.float64)
    N = glb.acc(at['NORMAL']).astype(np.float64) if 'NORMAL' in at else None
    w = weight
    if pose and name in pose and 'weights' in pose[name]:
        w = pose[name]['weights']
    if w is None:
        w = mesh.get('weights', [])
    if not isinstance(w, (list, tuple)):
        w = [w]
    for k, target in enumerate(prim.get('targets', [])):
        wk = float(w[k]) if k < len(w) else 0.0
        if wk:
            P = P + wk * glb.acc(target['POSITION'])
            if N is not None and 'NORMAL' in target:
                N = N + wk * glb.acc(target['NORMAL'])
    joint = None
    W = world_mats(g, pose)
    if 'skin' in node and 'JOINTS_0' in at:
        skin = g['skins'][node['skin']]
        ibm = glb.acc(skin['inverseBindMatrices']).astype(np.float64).reshape(-1, 4, 4).transpose(0, 2, 1)
        JM = np.stack([W[j] @ ibm[k] for k, j in enumerate(skin['joints'])])
        NM = np.stack([np.linalg.inv(m[:3, :3]).T if abs(np.linalg.det(m[:3, :3])) > 1e-12 else m[:3, :3]
                       for m in JM])
        J = glb.acc(at['JOINTS_0']).astype(np.int64)
        Wt = glb.acc(at['WEIGHTS_0']).astype(np.float64)
        joint = J[:, 0]
        out = np.zeros_like(P)
        outn = np.zeros_like(P) if N is not None else None
        for c in range(4):
            if not Wt[:, c].any():
                continue
            M = JM[J[:, c]]
            out += Wt[:, c:c + 1] * (np.einsum('nij,nj->ni', M[:, :3, :3], P) + M[:, :3, 3])
            if N is not None:
                outn += Wt[:, c:c + 1] * np.einsum('nij,nj->ni', NM[J[:, c]], N)
        P, N = out, outn
    else:
        M = W[glb.names[name]]
        P = P @ M[:3, :3].T + M[:3, 3]
        if N is not None:
            N = N @ np.linalg.inv(M[:3, :3])
    if N is not None:
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-30)
    idx = glb.acc(prim['indices']).astype(np.int64).reshape(-1, 3) if 'indices' in prim else None
    uv = glb.acc(at['TEXCOORD_0']).astype(np.float64) if 'TEXCOORD_0' in at else None
    return {'pos': P, 'nrm': N, 'uv': uv, 'idx': idx, 'joint': joint}


def structure(g):
    """What a rig map and a lighter copy must share: node names with their parents, translations and extras, the
    skin's joints, the mesh names and the morph names."""
    nodes = g['nodes']
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            parent[c] = nodes[i].get('name')
    out = {'nodes': [], 'joints': [nodes[j].get('name') for j in g['skins'][0]['joints']] if g.get('skins') else [],
           'meshes': [m.get('name') for m in g.get('meshes', [])],
           'morphs': {m.get('name'): (m.get('extras') or {}).get('targetNames') for m in g.get('meshes', [])
                      if any('targets' in p for p in m['primitives'])}}
    for i, n in enumerate(nodes):
        out['nodes'].append({'name': n.get('name'), 'parent': parent.get(i),
                             'translation': [round(float(v), 6) for v in n.get('translation', (0, 0, 0))],
                             'rotation': [round(float(v), 6) for v in n.get('rotation', (0, 0, 0, 1))],
                             'extras': n.get('extras'), 'mesh': 'mesh' in n, 'skin': 'skin' in n})
    return out
