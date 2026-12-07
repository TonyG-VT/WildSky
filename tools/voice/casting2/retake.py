"""Re-take lines that failed the noise or edge bar (floor as shipped <= -78 dB, both 10 ms edges <= -45 dB under...
as profile.py reports them), up to 3 new takes each (t2..t4), keeping the first that passes. Writes the kept take's path
into judge/retakes.json under 'PART/SLUG.LINE'. Library voices are given as lib-NAME=VOICE_ID.
  retake.py judge/retake-list.json [lib-teddy=XjGYkUkzth8BPs29fmcV ...]   (coacd python: numpy for measure)"""
import json, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from measure import measure
todo = json.load(open(sys.argv[1])); libs = dict(a.split('=') for a in sys.argv[2:])
saved = json.load(open(os.path.join(B, 'design', 'saved.json')))
LINES = json.load(open(os.path.join(B, 'casting', 'lines.json')))
outp = os.path.join(B, 'judge', 'retakes.json'); kept = json.load(open(outp)) if os.path.exists(outp) else {}
for part, slug, line in todo:
    key = f'{part}/{slug}.{line}'
    if key in kept: continue
    vid = libs.get(slug) or saved[f'{part}/{slug}']['voice_id']
    text = (LINES['child'] if part == 'kids' else LINES['tassel'])[line]
    for t in (2, 3, 4):
        out = os.path.join(B, 'takes', part, f'{slug}.{line}.t{t}.wav')
        if not os.path.exists(out):
            with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, dir=os.path.join(B, 'text')) as f: f.write(text); tf = f.name
            subprocess.run([os.path.join(HERE, 'elo.sh'), 'tts', vid, tf, out, 'stability=0.5', 'similarity=0.75', 'model=eleven_v4'], capture_output=True)
            os.unlink(tf)
        if not os.path.exists(out): continue
        m = measure(out)
        e = max(m.get('first10ms_db') or -200, m.get('last10ms_db') or -200); fl = m['floor'] if m['floor'] is not None else -200
        print(key, f't{t}', f'floor {fl:.1f} edge {e:.1f}')
        if e <= -45 and fl <= -78:
            kept[key] = out; break
    else:
        print('NO PASS', key)
    json.dump(kept, open(outp, 'w'), indent=1)
print(len(kept), 'kept')
