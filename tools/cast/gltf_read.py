"""gltf_read.py: a small glTF 2.0 / GLB reader on numpy (runs in Blender's Python and in any Python with numpy).

Reads what a rig check needs: nodes (TRS, parents, world matrices at rest), skins (joints, inverse binds),
meshes (positions, JOINTS_0, WEIGHTS_0, morph targets incl. sparse accessors) and animations (channels,
samplers, keys). No extensions are decoded (meshopt / Draco files must be read before packing).

    from gltf_read import GLB
    g = GLB('file.glb')
    g.node_names, g.parent, g.rest_world()           # 4x4 world matrices at rest (glTF axes)
    g.anim_names(); g.sample_pose('walk', t)         # local TRS of every node at time t
"""
import json, struct
import numpy as np

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}


def quat_to_mat(q):
    x, y, z, w = q
    n = x * x + y * y + z * z + w * w
    s = 2.0 / n if n > 0 else 0.0
    return np.array([[1 - s * (y * y + z * z), s * (x * y - z * w), s * (x * z + y * w)],
                     [s * (x * y + z * w), 1 - s * (x * x + z * z), s * (y * z - x * w)],
                     [s * (x * z - y * w), s * (y * z + x * w), 1 - s * (x * x + y * y)]])


def mat_to_quat(m):
    """3x3 rotation -> (x, y, z, w)."""
    m = np.asarray(m, float)
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        w = 0.25 * s
        x = (m[2, 1] - m[1, 2]) / s
        y = (m[0, 2] - m[2, 0]) / s
        z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        w = (m[2, 1] - m[1, 2]) / s
        x = 0.25 * s
        y = (m[0, 1] + m[1, 0]) / s
        z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        w = (m[0, 2] - m[2, 0]) / s
        x = (m[0, 1] + m[1, 0]) / s
        y = 0.25 * s
        z = (m[1, 2] + m[2, 1]) / s
    else:
        s = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        w = (m[1, 0] - m[0, 1]) / s
        x = (m[0, 2] + m[2, 0]) / s
        y = (m[1, 2] + m[2, 1]) / s
        z = 0.25 * s
    q = np.array([x, y, z, w])
    return q / np.linalg.norm(q)


def trs_to_mat(t, r, s):
    M = np.eye(4)
    M[:3, :3] = quat_to_mat(r) * np.asarray(s, float)[None, :]
    M[:3, 3] = t
    return M


def slerp(q0, q1, a):
    q0 = np.asarray(q0, float); q1 = np.asarray(q1, float)
    d = float(np.dot(q0, q1))
    if d < 0:
        q1 = -q1; d = -d
    if d > 0.9995:
        q = q0 + a * (q1 - q0)
        return q / np.linalg.norm(q)
    th = np.arccos(min(1.0, d))
    return (np.sin((1 - a) * th) * q0 + np.sin(a * th) * q1) / np.sin(th)


class GLB:
    def __init__(self, path):
        data = open(path, 'rb').read()
        if data[:4] == b'glTF':
            off = 12
            self.json = None
            self.bin = b''
            while off < len(data):
                ln, typ = struct.unpack_from('<II', data, off)
                chunk = data[off + 8: off + 8 + ln]
                if typ == 0x4E4F534A:
                    self.json = json.loads(chunk.decode('utf-8'))
                elif typ == 0x004E4942:
                    self.bin = chunk
                off += 8 + ln
        else:
            self.json = json.loads(data.decode('utf-8'))
            self.bin = b''
        J = self.json
        self.nodes = J.get('nodes', [])
        self.n = len(self.nodes)
        self.node_names = [nd.get('name', f'node{i}') for i, nd in enumerate(self.nodes)]
        self.index = {nm: i for i, nm in enumerate(self.node_names)}
        self.parent = [-1] * self.n
        for i, nd in enumerate(self.nodes):
            for c in nd.get('children', []):
                self.parent[c] = i
        self.rest_t, self.rest_r, self.rest_s = [], [], []
        for nd in self.nodes:
            if 'matrix' in nd:
                M = np.array(nd['matrix'], float).reshape(4, 4).T
                t = M[:3, 3]
                sc = np.linalg.norm(M[:3, :3], axis=0)
                r = mat_to_quat(M[:3, :3] / sc[None, :])
            else:
                t = np.array(nd.get('translation', [0, 0, 0]), float)
                r = np.array(nd.get('rotation', [0, 0, 0, 1]), float)
                sc = np.array(nd.get('scale', [1, 1, 1]), float)
            self.rest_t.append(np.asarray(t, float)); self.rest_r.append(np.asarray(r, float))
            self.rest_s.append(np.asarray(sc, float))
        self._order = None

    # ------------------------------------------------------------------ accessors
    def accessor(self, i):
        a = self.json['accessors'][i]
        nc = NCOMP[a['type']]
        dt = COMP[a['componentType']]
        cnt = a['count']
        if 'bufferView' in a:
            bv = self.json['bufferViews'][a['bufferView']]
            off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
            stride = bv.get('byteStride', 0)
            isz = np.dtype(dt).itemsize
            if stride and stride != nc * isz:
                raw = np.frombuffer(self.bin, dtype=np.uint8, count=stride * (cnt - 1) + nc * isz, offset=off)
                out = np.empty((cnt, nc), dtype=dt)
                for k in range(cnt):
                    out[k] = np.frombuffer(raw[k * stride: k * stride + nc * isz].tobytes(), dtype=dt)
            else:
                out = np.frombuffer(self.bin, dtype=dt, count=cnt * nc, offset=off).reshape(cnt, nc).copy()
        else:
            out = np.zeros((cnt, nc), dtype=dt)
        if a.get('normalized'):
            if dt == np.uint8:
                out = out.astype(np.float64) / 255.0
            elif dt == np.uint16:
                out = out.astype(np.float64) / 65535.0
            elif dt == np.int8:
                out = np.maximum(out.astype(np.float64) / 127.0, -1)
            elif dt == np.int16:
                out = np.maximum(out.astype(np.float64) / 32767.0, -1)
        if 'sparse' in a:
            sp = a['sparse']
            out = out.astype(np.float64) if out.dtype != np.float64 else out
            ib = self.json['bufferViews'][sp['indices']['bufferView']]
            idt = COMP[sp['indices']['componentType']]
            idx = np.frombuffer(self.bin, dtype=idt, count=sp['count'],
                                offset=ib.get('byteOffset', 0) + sp['indices'].get('byteOffset', 0))
            vb = self.json['bufferViews'][sp['values']['bufferView']]
            vals = np.frombuffer(self.bin, dtype=dt, count=sp['count'] * nc,
                                 offset=vb.get('byteOffset', 0) + sp['values'].get('byteOffset', 0)).reshape(-1, nc)
            out[idx.astype(np.int64)] = vals
        return out

    # ------------------------------------------------------------------ hierarchy
    def order(self):
        if self._order is None:
            seen, order = set(), []
            def visit(i):
                if i in seen:
                    return
                if self.parent[i] >= 0:
                    visit(self.parent[i])
                seen.add(i); order.append(i)
            for i in range(self.n):
                visit(i)
            self._order = order
        return self._order

    def world(self, t=None, r=None, s=None):
        t = self.rest_t if t is None else t
        r = self.rest_r if r is None else r
        s = self.rest_s if s is None else s
        W = [None] * self.n
        for i in self.order():
            L = trs_to_mat(t[i], r[i], s[i])
            W[i] = L if self.parent[i] < 0 else W[self.parent[i]] @ L
        return W

    def rest_world(self):
        return self.world()

    # ------------------------------------------------------------------ skins and meshes
    def skins(self):
        out = []
        for sk in self.json.get('skins', []):
            ib = self.accessor(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1) if 'inverseBindMatrices' in sk else None
            out.append({'joints': sk['joints'], 'names': [self.node_names[j] for j in sk['joints']], 'ibm': ib,
                        'skeleton': sk.get('skeleton'), 'name': sk.get('name')})
        return out

    def mesh_nodes(self):
        return [i for i, nd in enumerate(self.nodes) if 'mesh' in nd]

    def primitives(self, node):
        nd = self.nodes[node]
        mesh = self.json['meshes'][nd['mesh']]
        prims = []
        for p in mesh['primitives']:
            A = p['attributes']
            d = {k: self.accessor(v) for k, v in A.items() if k in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0', 'TEXCOORD_0', 'JOINTS_1', 'WEIGHTS_1')}
            d['indices'] = self.accessor(p['indices']).reshape(-1) if 'indices' in p else None
            d['targets'] = [{k: self.accessor(v) for k, v in tg.items()} for tg in p.get('targets', [])]
            d['material'] = p.get('material')
            prims.append(d)
        return {'name': mesh.get('name'), 'prims': prims, 'weights': mesh.get('weights'),
                'target_names': (mesh.get('extras') or {}).get('targetNames')}

    # ------------------------------------------------------------------ animations
    def anim_names(self):
        return [a.get('name', f'anim{i}') for i, a in enumerate(self.json.get('animations', []))]

    def anim(self, name):
        for a in self.json.get('animations', []):
            if a.get('name') == name:
                return a
        raise KeyError(name)

    def anim_channels(self, name):
        a = self.anim(name)
        out = []
        for ch in a['channels']:
            smp = a['samplers'][ch['sampler']]
            tt = self.accessor(smp['input']).reshape(-1).astype(np.float64)
            vv = self.accessor(smp['output']).astype(np.float64)
            out.append({'node': ch['target'].get('node'), 'path': ch['target']['path'], 'times': tt, 'values': vv,
                        'interp': smp.get('interpolation', 'LINEAR')})
        return out

    def anim_range(self, name):
        chs = self.anim_channels(name)
        return min(c['times'][0] for c in chs), max(c['times'][-1] for c in chs)

    def sample_pose(self, name, time, chans=None):
        """Local (t, r, s) lists of every node at `time`, rest values where no channel sets them."""
        chans = chans if chans is not None else self.anim_channels(name)
        t = [x.copy() for x in self.rest_t]; r = [x.copy() for x in self.rest_r]; s = [x.copy() for x in self.rest_s]
        mw = {}
        for c in chans:
            if c['node'] is None:
                continue
            tt, vv = c['times'], c['values']
            if c['path'] == 'weights':
                nw = vv.shape[0] // len(tt) if vv.ndim == 2 and vv.shape[1] == 1 else 1
                vv = vv.reshape(len(tt), -1)
            if c['interp'] == 'CUBICSPLINE':
                vv = vv.reshape(len(tt), 3, -1)[:, 1, :]
            if time <= tt[0]:
                v = vv[0]
            elif time >= tt[-1]:
                v = vv[-1]
            else:
                k = int(np.searchsorted(tt, time, side='right') - 1)
                a = (time - tt[k]) / (tt[k + 1] - tt[k]) if tt[k + 1] > tt[k] else 0.0
                if c['interp'] == 'STEP':
                    v = vv[k]
                elif c['path'] == 'rotation':
                    v = slerp(vv[k], vv[k + 1], a)
                else:
                    v = vv[k] * (1 - a) + vv[k + 1] * a
            if c['path'] == 'translation':
                t[c['node']] = np.asarray(v, float)
            elif c['path'] == 'rotation':
                r[c['node']] = np.asarray(v, float)
            elif c['path'] == 'scale':
                s[c['node']] = np.asarray(v, float)
            elif c['path'] == 'weights':
                mw[c['node']] = np.asarray(v, float)
        return t, r, s, mw
