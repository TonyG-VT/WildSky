"""Record given lines for given saved voices only (eleven_v4 0.5/0.75 wav_48000), 4 at a time, through elo.sh.
  record_some.py PART LINEKEYS SLUG [SLUG ...]     e.g. record_some.py kids h1,h3,h4,e sunny-g2 teddy-b3"""
import json, os, subprocess, sys, tempfile, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE)
part, keys, slugs = sys.argv[1], sys.argv[2].split(','), sys.argv[3:]
saved = json.load(open(os.path.join(B, 'design', 'saved.json')))
LINES = json.load(open(os.path.join(B, 'casting', 'lines.json')))
lineset = LINES['child'] if part == 'kids' else LINES['tassel']
jobs = []
for s in slugs:
    vid = saved[f'{part}/{s}']['voice_id']
    for k in keys:
        out = os.path.join(B, 'takes', part, f'{s}.{k}.t1.wav')
        if not os.path.exists(out): jobs.append((vid, lineset[k], out))
def one(j):
    vid, text, out = j
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, dir=os.path.join(B, 'text')) as t: t.write(text); tf = t.name
    r = subprocess.run([os.path.join(HERE, 'elo.sh'), 'tts', vid, tf, out, 'stability=0.5', 'similarity=0.75', 'model=eleven_v4'], capture_output=True, text=True)
    os.unlink(tf)
    return 'ok' if os.path.exists(out) else 'FAIL ' + os.path.basename(out) + ' ' + r.stdout[-200:]
with cf.ThreadPoolExecutor(4) as p: res = list(p.map(one, jobs))
bad = [r for r in res if r != 'ok']; print(len(jobs), 'asked', len(jobs) - len(bad), 'made'); print('\n'.join(bad))
