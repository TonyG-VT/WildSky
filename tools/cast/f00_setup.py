"""f00_setup.py: a face work folder per person from the boy's face method (char-proof build/face/scripts, copied to
RUN/ref/face-scripts): the scripts with his object names made hers, his params.json with her own eye colours and iris
size, and her keyed rig file as the first step's input.
  python3 f00_setup.py RUN NAME"""
import json, os, re, shutil, sys
RUN, NAME = sys.argv[1], sys.argv[2]
WS = os.path.join(RUN, 'face-' + NAME)
for d in ('scripts', 'work', 'out', 'logs', 'checks', 'pictures', 'in'):
    os.makedirs(os.path.join(WS, d), exist_ok=True)
src = os.path.join(RUN, 'ref', 'face-scripts')
for f in os.listdir(src):
    p = os.path.join(src, f)
    if not os.path.isfile(p):
        continue
    t = open(p, encoding='utf-8').read() if f.endswith(('.py', '.sh', '.json')) else None
    if t is None:
        shutil.copy(p, os.path.join(WS, 'scripts', f)); continue
    t = re.sub(r"(['\"])boy_", lambda m: m.group(1) + NAME + '_', t)
    # her body's skin material is NAME_skin: match any name ending in 'skin'
    t = t.replace(".material.name == 'skin'", ".material.name.endswith('skin')").replace("names[m] == 'skin'", "names[m].endswith('skin')").replace("if m.name == 'skin':", "if m.name.endswith('skin'):")
    if f == 'f20_eyes.py':
        a = "assert abs(C['L'][0] + C['R'][0]) < 1e-9 and abs(R - float(st['R']['eye_radius'])) < 1e-12"
        b = ("_cl = 0.5 * (C['L'] + C['R'] * np.array([-1.0, 1.0, 1.0]))   # her stand-ins' centres made exactly mirrored\n"
             "C['L'] = _cl; C['R'] = _cl * np.array([-1.0, 1.0, 1.0])\n"
             "R = 0.5 * (float(st['L']['eye_radius']) + float(st['R']['eye_radius']))\n"
             "for _S in 'LR':\n    st[_S]['eye_centre'] = [float(v) for v in C[_S]]; st[_S]['eye_radius'] = R\n"
             "assert abs(C['L'][0] + C['R'][0]) < 1e-9")
        assert a in t; t = t.replace(a, b)
    if f == 'f50_keys.py':
        a = "kbs = ob.data.shape_keys.key_blocks\n"
        b = "if ob.data.shape_keys is None:            # her body has no keys yet: give it its Basis\n    ob.shape_key_add(name='Basis', from_mix=False)\nkbs = ob.data.shape_keys.key_blocks\n"
        assert a in t; t = t.replace(a, b, 1)
    open(os.path.join(WS, 'scripts', f), 'w', encoding='utf-8').write(t)
P = json.load(open(os.path.join(src, 'params.json')))
EYES = {'gale': {'inner': [82, 92, 70], 'mid': [124, 138, 104], 'outer': [100, 112, 86], 'ring': [42, 48, 38], 'why': 'grey-green (look/cast/captain-gale.jpg)'},
        'mara': {'inner': [50, 25, 11], 'mid': [98, 56, 26], 'outer': [72, 39, 17], 'ring': [24, 12, 5], 'why': 'deep brown (look/cast/mara.jpg)'},
        'bea': {'inner': [56, 31, 15], 'mid': [106, 64, 33], 'outer': [80, 46, 22], 'ring': [28, 15, 7], 'why': 'dark brown (look/cast/bea.jpg)'}}[NAME]
c = P['eyes']['colours']
c['iris_inner'], c['iris_mid'], c['iris_outer'], c['iris_ring'] = EYES['inner'], EYES['mid'], EYES['outer'], EYES['ring']
c['about'] = 'sRGB 0-255, her iris ' + EYES['why'] + '; white, rim and pupil as the boy\'s'
R = {'gale': 34.535, 'mara': 31.939, 'bea': 31.161}[NAME]
P['eyes']['iris_radius_mm'] = round(0.46 * R, 2)
P['eyes']['iris_source'] = 'her passed picture: the iris fills most of the opening\'s height; 0.46 of her ball radius (%.1f mm)' % R
P['about'] = 'her face numbers (cast-gale-mara-bea): the boy\'s method and amounts, with her own eyes; see f00_setup.py'
json.dump(P, open(os.path.join(WS, 'scripts', 'params.json'), 'w'), indent=1)
shutil.copy(os.path.join(RUN, 'work', NAME, NAME + '_keyed.blend'), os.path.join(WS, 'work', 'f00_in.blend'))
print('face WS', WS)
