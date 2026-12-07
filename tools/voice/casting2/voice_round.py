"""Blind listening rounds for casting, through Gemini on its own subscription (`nerdy ai-accounts gemini 1`, the ai-team
skill), never OpenRouter. Adapted from the voices-and-sounds skill's blind_round.py (run, timeouts, controls in every batch).
  join OUTDIR PART/SLUG[:LINES] ...        one audition file per voice: its takes in line order, 0.5 s apart, evened to -20 LUFS
  make ROUND.json DIR                      blind batches: files named at random (x01.wav ...), controls in every batch
  run DIR [--timeout 900]                  every batch at once (gemini-4-neon-xhigh, accept-edits); answers in bNN/gemini.json
  read DIR                                 answers mapped back to voices -> DIR/answers.json; exit 1 if a control failed
ROUND.json: {"prompt": "... {files} ...", "schema_hint": "...", "batch": 8, "items": {"name": "aud.wav"},
             "controls": {"name": {"file": "aud.wav", "expect": {"field": ["ok values"]}}}, "seed": 1}"""
import json, os, random, re, shutil, signal, subprocess, sys, tempfile, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE)
FF = '/opt/homebrew/bin/ffmpeg'; NERDY = os.path.expanduser('~/.local/bin/nerdy')
SAFETY = ('Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender '
          'bridge) or to any local server you did not start yourself.')
ORDER = ['a', 'b', 'c', 'd', 'n', 'ra', 'rb', 'rc']
def join(outdir, specs):
    os.makedirs(outdir, exist_ok=True)
    for spec in specs:
        ps, _, lines = spec.partition(':')
        part, slug = ps.split('/')
        d = os.path.join(B, 'takes', part)
        keys = lines.split(',') if lines else [k for k in ORDER if os.path.exists(os.path.join(d, f'{slug}.{k}.t1.wav'))]
        files = [os.path.join(d, f'{slug}.{k}.t1.wav') for k in keys]
        out = os.path.join(outdir, f'{slug}.wav')
        args = [FF, '-v', 'error', '-y']
        for f in files: args += ['-i', f]
        args += ['-f', 'lavfi', '-t', '0.5', '-i', 'anullsrc=r=48000:cl=mono']
        sil = len(files)
        chain = ''.join(f'[{i}:a]aresample=48000,aformat=channel_layouts=mono[a{i}];' for i in range(len(files)))
        seq = ''.join(f'[a{i}][{sil}:a]' if i < len(files) - 1 else f'[a{i}]' for i in range(len(files)))
        # the silence input can only be used once in a filter graph: split it
        n = len(files) - 1
        split = f'[{sil}:a]asplit={max(n,1)}' + ''.join(f'[s{i}]' for i in range(max(n, 1))) + ';'
        seq = ''.join(f'[a{i}][s{i}]' if i < n else f'[a{i}]' for i in range(len(files)))
        fg = chain + split + seq + f'concat=n={len(files) + n}:v=0:a=1,loudnorm=I=-20:TP=-1.5:LRA=11[o]'
        subprocess.run(args + ['-filter_complex', fg, '-map', '[o]', '-ar', '48000', '-ac', '1', out], check=True)
        print(out)
def make(roundfile, d):
    r = json.load(open(roundfile)); rnd = random.Random(r.get('seed', 1))
    items = list(r['items'].items()); rnd.shuffle(items)
    nb = max(1, -(-len(items) // r.get('batch', 8)))
    if os.path.isdir(d): shutil.rmtree(d)
    batches = [items[i::nb] for i in range(nb)]
    key = {}
    for bi, its in enumerate(batches, 1):
        bd = os.path.join(d, f'b{bi:02d}'); os.makedirs(os.path.join(bd, 'listen'))
        entries = [(n, f, None) for n, f in its] + [(n, c['file'], c['expect']) for n, c in r.get('controls', {}).items()]
        rnd.shuffle(entries)
        names = []
        for i, (n, f, exp) in enumerate(entries, 1):
            x = f'x{i:02d}'; names.append(x)
            shutil.copy(f, os.path.join(bd, 'listen', x + '.wav'))
            key[f'b{bi:02d}/{x}'] = {'name': n, 'control': exp}
        prompt = r['prompt'].replace('{files}', ', '.join(f'listen/{x}.wav' for x in names)) + '\n\n' + SAFETY + '\n'
        open(os.path.join(bd, 'prompt.md'), 'w').write(prompt)
    json.dump(key, open(os.path.join(d, 'key.json'), 'w'), indent=1)
    print(len(batches), 'batches in', d)
def run_one(bd, timeout):
    prompt = open(os.path.join(bd, 'prompt.md')).read()
    with open(os.path.join(bd, 'gemini.json'), 'w') as out, open(os.path.join(bd, 'gemini.err'), 'w') as err:
        p = subprocess.Popen([NERDY, 'ai-accounts', 'gemini', '1', '-p', prompt, '--model', 'gemini-4-neon-xhigh', '--mode',
                              'accept-edits', '--output-format', 'json'], cwd=bd, stdin=subprocess.DEVNULL, stdout=out,
                             stderr=err, start_new_session=True)
        try:
            return bd, p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(p.pid, signal.SIGTERM)
            try: p.wait(timeout=10)
            except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); p.wait()
            err.write(f'\nno answer after {timeout} s; stopped by its own process id {p.pid}\n')
            return bd, 'timed out'
def run(d, timeout=900):
    bds = sorted(os.path.join(d, x) for x in os.listdir(d) if re.match(r'b\d\d$', x))
    with cf.ThreadPoolExecutor(len(bds)) as pool:
        for bd, rc in pool.map(lambda b: run_one(b, timeout), bds): print(os.path.basename(bd), rc)
def parse(bd):
    raw = open(os.path.join(bd, 'gemini.json')).read()
    try:  # the CLI's wrapper; a re-run batch can hold two wrappers back to back, so read the first one only
        j = json.JSONDecoder().raw_decode(raw[raw.find('{'):])[0] if '{' in raw else None
        txt = j.get('response', '') if isinstance(j, dict) and 'response' in j else raw
    except ValueError:
        txt = raw
    i = txt.find('{')
    if i < 0: return None
    try:  # the first JSON object only: a re-run batch can hold its answer twice (voices-2, 2026-12-06)
        return json.JSONDecoder().raw_decode(txt[i:])[0]
    except ValueError:
        return None
def read(d):
    key = json.load(open(os.path.join(d, 'key.json'))); ans = {}; bad = []; missing = []
    for bd in sorted(x for x in os.listdir(d) if re.match(r'b\d\d$', x)):
        a = parse(os.path.join(d, bd)) or {}
        files = a.get('files', a)
        for kx, meta in key.items():
            if not kx.startswith(bd + '/'): continue
            x = kx.split('/')[1]; v = files.get(x) or files.get(x + '.wav')
            if v is None: missing.append(kx); continue
            ans.setdefault(meta['name'], []).append({'batch': bd, 'file': x, **v})
            if meta['control']:
                for field, ok in meta['control'].items():
                    if str(v.get(field)).lower() not in [str(o).lower() for o in ok]: bad.append(f"{kx} ({meta['name']}): {field}={v.get(field)!r}, expected {ok}")
    json.dump(ans, open(os.path.join(d, 'answers.json'), 'w'), indent=1)
    print('answers for', len(ans), 'voices;', 'missing', missing[:10]); print('CONTROL FAILS:' if bad else 'controls all heard as expected', *bad, sep='\n  ')
    sys.exit(1 if bad or missing else 0)
if __name__ == '__main__':
    c, *a = sys.argv[1:]
    if c == 'join': join(a[0], a[1:])
    elif c == 'make': make(a[0], a[1])
    elif c == 'run': run(a[0], int(a[2]) if len(a) > 2 and a[1] == '--timeout' else 900)
    elif c == 'read': read(a[0])
