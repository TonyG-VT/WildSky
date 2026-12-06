"""Save picked design previews as voices in the account (free) and record each voice's audition lines with the game's
settings (eleven_v4, stability 0.5, similarity 0.75, 48 kHz WAV), 4 requests at a time, through elo.sh.
  save_and_record.py save                     design/picked-previews.json -> design/saved.json (voice ids)
  save_and_record.py record [PART ...]        takes/PART/SLUG.LINE.t1.wav and takes/common/PART-SLUG.mN.t1.wav
  save_and_record.py extra PART LINEKEYS      record more of a part's lines (comma list) for the voices in saved.json
Lines are in casting/lines.json. Skips voices already saved and takes already made."""
import json, os, subprocess, sys, tempfile, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE)
SAVED = os.path.join(B, 'design', 'saved.json')
LINES = json.load(open(os.path.join(B, 'casting', 'lines.json')))
def elo(*a):
    r = subprocess.run([os.path.join(HERE, 'elo.sh'), *a], capture_output=True, text=True)
    return r.returncode, (r.stdout.strip().splitlines() or [''])[-1], r.stderr
def save():
    pick = json.load(open(os.path.join(B, 'design', 'picked-previews.json')))
    saved = json.load(open(SAVED)) if os.path.exists(SAVED) else {}
    todo = [(k, v) for k, v in pick.items() if k not in saved]
    def one(kv):
        k, v = kv
        name = f"aw2-{v['part']}-{v['key']}"
        with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, dir=os.path.join(B, 'text')) as t:
            t.write(v['desc']); df = t.name
        rc, line, err = elo('create', name, df, v['generated_voice_id']); os.unlink(df)
        return k, name, rc, line, err
    with cf.ThreadPoolExecutor(4) as pool:
        for k, name, rc, line, err in pool.map(one, todo):
            if rc == 0:
                saved[k] = {**pick[k], 'name': name, 'voice_id': json.loads(line)['voice_id']}
                print('saved', k)
            else:
                print('FAIL', k, line[:200], err[-200:])
            json.dump(saved, open(SAVED, 'w'), indent=1)
def jobs_for(parts, only=None):
    saved = json.load(open(SAVED)); jobs = []
    for k, v in saved.items():
        if parts and v['part'] not in parts: continue
        slug = v['key']; part = v['part']
        lineset = LINES['child'] if part == 'kids' else LINES['tassel']
        for key, text in lineset.items():
            if only and key not in only: continue
            if not only and key not in LINES['first'][part]: continue
            jobs.append((v['voice_id'], text, os.path.join(B, 'takes', part, f'{slug}.{key}.t1.wav')))
        if not only:
            for key, text in LINES['common'].items():
                jobs.append((v['voice_id'], text, os.path.join(B, 'takes', 'common', f'{part}-{slug}.{key}.t1.wav')))
    return [j for j in jobs if not os.path.exists(j[2])]
def record(jobs):
    def one(j):
        vid, text, out = j
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, dir=os.path.join(B, 'text')) as t:
            t.write(text); tf = t.name
        rc, line, err = elo('tts', vid, tf, out, 'stability=0.5', 'similarity=0.75', 'model=eleven_v4'); os.unlink(tf)
        return 'ok' if os.path.exists(out) else f'FAIL {os.path.basename(out)} {line[:160]} {err[-160:]}'
    with cf.ThreadPoolExecutor(4) as pool: res = list(pool.map(one, jobs))
    bad = [r for r in res if r != 'ok']; print(len(jobs), 'asked', len(jobs) - len(bad), 'made'); print('\n'.join(bad[:20]))
if __name__ == '__main__':
    c, *a = sys.argv[1:]
    if c == 'save': save()
    elif c == 'record': record(jobs_for(a))
    elif c == 'extra': record(jobs_for([a[0]], a[1].split(',')))
