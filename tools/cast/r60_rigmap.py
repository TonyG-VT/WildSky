"""r60_rigmap.py: a person's rig-map.json beside her game file, in the layout the face runtime reads (the boy's face
rig-map is the worked example: char-proof build/face/out/rig-map.json; rafi-face's src/actors/face/core/faceSet.ts
reads the same keys). Her own numbers are read from her GLB (meshes, morph targets per mesh, joints, clips and their
extras) and her build (eye centres and sizes, heights); the face tables (controls, mouth shapes, expressions) are her
face set (face-NAME/scripts/faces.json, the boy's method, the same names).
  python3 r60_rigmap.py RUN NAME GLB OUT.json"""
import json, os, struct, sys, re

RUN, NAME, GLB, OUT = sys.argv[1:5]
boy = json.load(open(os.path.expanduser('~/ai-runs/char-proof/build/face/out/rig-map.json')))
raw = open(GLB, 'rb').read()
ln = struct.unpack('<I', raw[12:16])[0]
G = json.loads(raw[20:20 + ln])
nodes = G['nodes']; meshes = G['meshes']
names = [n.get('name') for n in nodes]
def morphs_of(mesh):
    t = mesh.get('extras', {}).get('targetNames') or []
    return list(t)
mesh_info = {}
for n in nodes:
    if 'mesh' in n:
        m = meshes[n['mesh']]
        mats = sorted({G['materials'][p['material']]['name'] for p in m['primitives'] if 'material' in p})
        mesh_info[n['name']] = {'morph_targets': morphs_of(m), 'materials': mats, 'primitives': len(m['primitives'])}
SK = json.load(open(os.path.join(RUN, 'clips-' + NAME, 'work', 'skeleton.json')))
CH = json.load(open(os.path.join(RUN, 'chars', NAME + '.json')))
ex = json.load(open(os.path.join(RUN, 'out', NAME + '.export.json')))
faces = json.load(open(os.path.join(RUN, 'face-' + NAME, 'scripts', 'faces.json')))
eyes_log = open(os.path.join(RUN, 'face-' + NAME, 'logs', 'f20_eyes.log')).read()
E = json.loads(re.search(r'^EYES (\{.*\})$', eyes_log, re.M).group(1))
g = lambda v: [round(float(v[0]), 6), round(float(v[2]), 6), round(float(-v[1]), 6)]     # .blend -> glTF
eyeL = SK['bones']['L_Eye']['head']; eyeR = SK['bones']['R_Eye']['head']
R = boy
R['file'] = NAME + '.glb'
R['character'] = {'gale': 'Captain Gale, the sky-ferry captain (about 60)', 'mara': 'Mara, the town\'s engineer (about 35)',
                  'bea': 'Bea, the market keeper (about 50)'}[NAME] + ': built by cast-gale-mara-bea from the passed cast picture'
R['origin'] = 'on the floor under her at rest, between her feet (her boot or clog soles at height 0)'
R['height_m'] = round(float(CH['height_m']), 4)
R['height_note'] = 'her bald, barefoot body to the top of her head; the soles add ' + str(SK.get('lifted_m'))
R['dressed_height_m'] = {'gale': 1.718, 'mara': 1.656, 'bea': 1.5175}[NAME]
R['skeleton']['from'] = 'the boy\'s 83 joints (Tripo rig v3.0 names + 4 sockets + Jaw), fitted to her body by char-proof\'s r10 rules (cast-gale-mara-bea scripts/r10_skeleton.py)'
R['morph_targets'] = {'note': 'no body correctives on her yet (the boy\'s knee keys are not made for her); every morph is the face\'s'}
R['clips'] = {}
for a in G.get('animations', []):
    e = a.get('extras', {})
    R['clips'][a['name']] = {k: e[k] for k in ('frames', 'fps', 'loops', 'move_speed_m_s', 'in_place', 'finger_mask', 'made') if k in e}
f = R['face']
f['about'] = 'her face: the boy\'s face method run on her head (the same template topology): real eyes, lids, jaw, teeth and tongue, 34 face keys'
f['meshes'] = {}
for mn, mi in mesh_info.items():
    if mn == NAME + '_body':
        f['meshes'][mn] = {'morph_targets': mi['morph_targets'], 'note': 'the 34 face keys'}
    elif mn == NAME + '_eyes':
        f['meshes'][mn] = {'materials': {'eye': 'the white, iris and pupil: one colour picture, opaque',
                                         'eye_cornea': 'the clear shell over the iris: alpha blended; in PlayCanvas set opacityFadesSpecular = false on it and castShadow = false on its mesh instance'},
                           'skin': 'each eye wholly on its eye joint'}
    elif mn == NAME + '_brows':
        f['meshes'][mn] = {'morph_targets': mi['morph_targets'], 'note': 'brow strands: each point carries the skin\'s move in these face keys (same names), so the brows move with the face'}
    elif mn == NAME + '_mouth':
        f['meshes'][mn] = {'morph_targets': mi['morph_targets'], 'material': 'mouth: teeth, gums, tongue', 'skin': 'upper teeth and gum on Head; lower teeth, lower gum and tongue on Jaw'}
f['eyes']['centre_rest'] = {'L': g(eyeL), 'R': g(eyeR)}
f['eyes']['ball_radius_m'] = round(E['sclera_radius_mm'] / 1000, 6)
f['eyes']['cornea_apex_m'] = round(E['cornea_apex_mm'] / 1000, 6)
f['eyes'].pop('white_radius_m', None)
f['eyes']['iris_radius_m'] = round(json.load(open(os.path.join(RUN, 'face-' + NAME, 'scripts', 'params.json')))['eyes']['iris_radius_mm'] / 1000, 6)
f['eyes'].pop('pupil_radius_m', None)
f['eyes']['range_deg']['proven'] = 'not measured on her yet (the boy\'s range; check: the ball inside her lids at the corners)'
f['jaw']['proven'] = 'not measured on her yet'
f['tongue']['mesh'] = NAME + '_mouth'
f['controls'] = faces['controls']; f['mouth_shapes'] = faces['mouth_shapes']; f['expressions'] = faces['expressions']
f['engine'] = {'rule_48': 'PlayCanvas 2.24: evenSkinCounts(root) for skinned meshes with several primitives; the face keeps the engine\'s own culling box',
               'culling_box': {}, 'primitives': {k: v['primitives'] for k, v in mesh_info.items()}}
f['clips'] = {'body_clips': 'every clip keys the face weights at 0; the face writes after the clip'}
f['not_in_the_file'] = 'FaceCtl (Blender only); skin and cloth texture detail (to come); her age lines and freckles (to come)'
R['meshes'] = {k: {'materials': v['materials'], 'morphs': len(v['morph_targets'])} for k, v in mesh_info.items()}
R['made_by'] = 'cast-gale-mara-bea: scripts b00..b20 (body), d10/d20/d30 (clothes, hair, gear), r50 (skin), c10 (clips), face-NAME (the boy\'s face steps), e10 (export), r60 (this map)'
R['triangles'] = ex['triangles']
json.dump(R, open(OUT, 'w'), indent=1)
print('rig-map', OUT, 'meshes', len(mesh_info), 'face morphs', len(f['meshes'].get(NAME + '_body', {}).get('morph_targets', [])), 'clips', len(R['clips']))
