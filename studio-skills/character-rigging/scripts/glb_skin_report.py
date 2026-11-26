#!/opt/homebrew/bin/python3 -I
# Which joints of a GLB's skins actually move skin, read straight from the file (no Blender, no numpy).
# For each skinned mesh primitive: points, the most joints with weight on one point, points whose weights
# don't add up to 1 (off by more than 0.01), and per joint the points it moves. Then, per skin, the joints
# that move no point at all. Use it on a file from Tripo before you build on its rig, and on your own
# export after a weight change, to see that the change reached the file the engine loads.
#
#   /opt/homebrew/bin/python3 -I glb_skin_report.py FILE.glb [--json OUT.json] [--min 0.001]
#
# Reads plain and KHR_mesh_quantization accessors (float, normalized unsigned byte or short weights).
# It can't read EXT_meshopt_compression or Draco data: run it on the file before packing.
# Written for the character-rigging skill, 2026-11-26.
import json, struct, sys

if len(sys.argv) < 2:
    raise SystemExit(__doc__ or 'usage: glb_skin_report.py FILE.glb [--json OUT.json] [--min 0.001]')
path = sys.argv[1]
args = sys.argv[2:]
out_json = args[args.index('--json') + 1] if '--json' in args else None
MIN = float(args[args.index('--min') + 1]) if '--min' in args else 0.001

data = open(path, 'rb').read()
magic, version, length = struct.unpack_from('<III', data, 0)
if magic != 0x46546C67:
    raise SystemExit('not a GLB: ' + path)
off, gltf, binary = 12, None, b''
while off < length:
    clen, ctype = struct.unpack_from('<II', data, off)
    chunk = data[off + 8: off + 8 + clen]
    if ctype == 0x4E4F534A:
        gltf = json.loads(chunk)
    elif ctype == 0x004E4942:
        binary = chunk
    off += 8 + clen
used_ext = set(gltf.get('extensionsUsed', []))
for bad in ('EXT_meshopt_compression', 'KHR_draco_mesh_compression'):
    if bad in used_ext:
        raise SystemExit(f'{path} uses {bad}: run this on the file before packing')

SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
NORM = {5121: 255.0, 5123: 65535.0, 5120: 127.0, 5122: 32767.0}


def read(ai, normalize=False):
    a = gltf['accessors'][ai]
    n, k, ct = a['count'], SIZE[a['type']], a['componentType']
    if 'bufferView' not in a:
        return [[0] * k for _ in range(n)]
    bv = gltf['bufferViews'][a['bufferView']]
    if bv.get('buffer', 0) != 0:
        raise SystemExit('only the GLB binary buffer is read')
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    item = struct.calcsize('<' + FMT[ct] * k)
    stride = bv.get('byteStride') or item
    rows = []
    for i in range(n):
        v = struct.unpack_from('<' + FMT[ct] * k, binary, base + i * stride)
        if normalize and ct in NORM:
            v = tuple(x / NORM[ct] for x in v)
        rows.append(v)
    return rows


nodes = gltf.get('nodes', [])
skins = gltf.get('skins', [])
report = {'file': path, 'skins': [], 'meshes': []}
moved_by_skin = [set() for _ in skins]
for ni, node in enumerate(nodes):
    if 'mesh' not in node or 'skin' not in node:
        continue
    si = node['skin']
    joints = skins[si]['joints']
    mesh = gltf['meshes'][node['mesh']]
    for pi, prim in enumerate(mesh['primitives']):
        at = prim['attributes']
        sets = sorted(k[len('JOINTS_'):] for k in at if k.startswith('JOINTS_'))
        per = {}
        count = most = off1 = 0
        cols = [(read(at['JOINTS_' + s]), read(at['WEIGHTS_' + s], True)) for s in sets if 'WEIGHTS_' + s in at]
        if not cols:
            continue
        count = len(cols[0][0])
        for v in range(count):
            total, on = 0.0, 0
            for J, Wt in cols:
                for j, w in zip(J[v], Wt[v]):
                    total += w
                    if w >= MIN:
                        on += 1
                        name = nodes[joints[j]].get('name', str(joints[j]))
                        per[name] = per.get(name, 0) + 1
                        moved_by_skin[si].add(joints[j])
            most = max(most, on)
            off1 += abs(total - 1) > 0.01
        report['meshes'].append({'node': node.get('name', str(ni)), 'primitive': pi, 'skin': si, 'points': count,
                                 'most_joints_on_a_point': most, 'sum_not_1': off1, 'influence_sets': len(cols),
                                 'joints': dict(sorted(per.items()))})
for si, skin in enumerate(skins):
    names = [nodes[j].get('name', str(j)) for j in skin['joints']]
    still = [nodes[j].get('name', str(j)) for j in skin['joints'] if j not in moved_by_skin[si]]
    report['skins'].append({'skin': si, 'name': skin.get('name'), 'joints': len(names), 'joints_moving_no_point': still})

for m in report['meshes']:
    print('mesh %-20s prim %d skin %d: %6d points, most joints on a point %d, sums off %d, joints with points %d'
          % (m['node'], m['primitive'], m['skin'], m['points'], m['most_joints_on_a_point'], m['sum_not_1'], len(m['joints'])))
for s in report['skins']:
    print('skin %d (%s): %d joints; %d move no point: %s' % (s['skin'], s['name'], s['joints'], len(s['joints_moving_no_point']),
                                                          ', '.join(s['joints_moving_no_point']) or '-'))
if out_json:
    json.dump(report, open(out_json, 'w'), indent=1)
