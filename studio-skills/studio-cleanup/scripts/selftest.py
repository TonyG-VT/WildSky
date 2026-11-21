#!/usr/bin/env python3
"""Self-test of the cleanup scripts on a made-up home folder in a temporary folder: touches nothing real.
Run it after any change to the scripts: python3 selftest.py   It must end with "selftest passed"."""
import os, sys, json, subprocess, tempfile, time, shutil

HERE = os.path.dirname(os.path.abspath(__file__))


def build(T):
    H = T + '/home'
    def put(rel, data=b'x' * 300000):   # 300 KB: over the small-file limit
        p = H + '/' + rel; os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(data if isinstance(data, bytes) else data.encode())
    for rel in ['ai-runs/run1/a.png', 'ai-runs/run1/sub/b.mp4', 'ai-runs/run1/keepme/c.png', 'ai-runs/run1/look/img/d.jpg',
                'ai-runs/run1/built/br/x.js.br', 'ai-runs/run1/tripo-out/t1/model.glb', 'ai-runs/run1/tripo-out/t2/model.glb',
                'ai-runs/live1/e.png', 'Code/nerdy-games/.helpers/copy1/g.png', 'Code/nerdy-games/.helpers/keep1/h.png',
                'Code/nerdy-games/tripo-archive/t1/model.glb']:
        put(rel)
    put('ai-runs/run1/notes.md', 'notes'); put('ai-runs/run1/built/intake.json', '{}')
    put('Code/nerdy-games/.helpers/copy1/f.txt', 'helper notes')
    put('Code/repo/load.js', "const P = '~/ai-runs/run1/keepme';\n")          # code uses this folder
    put('Code/repo/notes.md', 'Pictures: `~/ai-runs/run1/look/img/`\n')        # a note only names this one
    json.dump([{'first_saved_at': H + '/ai-runs/run1/tripo-out/t1', 'folder': 't1', 'files': ['model.glb']}],
              open(H + '/Code/nerdy-games/tripo-archive/index.json', 'w'))
    old = time.time() - 30 * 86400
    for r, ds, fs in os.walk(H):
        for f in fs: os.utime(os.path.join(r, f), (old, old))
    cfg = {'home': H, 'ai_runs': '~/ai-runs', 'helpers': '~/Code/nerdy-games/.helpers',
           'tripo_archive': '~/Code/nerdy-games/tripo-archive', 'reference_roots': [['~/Code', 'all']], 'prose_roots': [],
           'skip_dirs': ['tripo-archive'], 'live': ['live1'], 'helpers_keep': ['keep1'],
           'keep_folders_with': ['intake.json'], 'changed_within_days': 7}
    json.dump(cfg, open(T + '/config.json', 'w'))
    os.makedirs(T + '/work')
    return H


def run(T, *a):
    r = subprocess.run([sys.executable, HERE + '/' + a[0]] + list(a[1:]), capture_output=True, text=True,
                       env=dict(os.environ, CLEANUP_CONFIG=T + '/config.json'))
    if r.returncode: sys.exit(f'FAILED: {a[0]}\n{r.stdout}\n{r.stderr}')
    return r.stdout


fails = []
def want(ok, what):
    if not ok: fails.append(what)


GO = ['ai-runs/run1/a.png', 'ai-runs/run1/sub/b.mp4', 'ai-runs/run1/look/img/d.jpg', 'ai-runs/run1/tripo-out/t1/model.glb',
      'Code/nerdy-games/.helpers/copy1/f.txt', 'Code/nerdy-games/.helpers/copy1/g.png']
STAY = ['ai-runs/run1/notes.md', 'ai-runs/run1/keepme/c.png', 'ai-runs/run1/built/br/x.js.br', 'ai-runs/run1/tripo-out/t2/model.glb',
        'ai-runs/live1/e.png', 'Code/nerdy-games/.helpers/keep1/h.png']
for mode in ('hold', 'delete'):
    T = tempfile.mkdtemp(prefix='cleanup-selftest-'); W = T + '/work'
    try:
        H = build(T)
        run(T, 'refs.py', W); run(T, 'plan.py', W)
        listed = set(open(W + '/manifest-finished.txt').read().split()) | set(open(W + '/manifest-helpers.txt').read().split())
        want(listed == {H + '/' + p for p in GO}, f'{mode}: the removal lists are wrong: {sorted(x.replace(H, "") for x in listed)}')
        want('run1/look/img' in open(W + '/review-mentions.txt').read(), f'{mode}: review-mentions.txt misses the note-named folder')
        want('no problems found' in run(T, 'check.py', W), f'{mode}: check.py found problems')
        run(T, 'delete.py', W, W + '/log.txt', *(['--hold', T + '/hold'] if mode == 'hold' else []))
        for p in GO:
            want(not os.path.lexists(H + '/' + p), f'{mode}: {p} is still there')
            if mode == 'hold': want(os.path.isfile(T + '/hold/' + p), f'{mode}: {p} is not in the holding folder')
        for p in STAY: want(os.path.isfile(H + '/' + p), f'{mode}: {p} was removed')
        want(not os.path.exists(H + '/Code/nerdy-games/.helpers/copy1'), f'{mode}: the emptied helper copy is still there')
        want(os.path.isdir(H + '/ai-runs/run1'), f'{mode}: the run folder itself was removed')
        v = run(T, 'verify.py', W)
        want('MISSING' in v and 'run1/look/img' in v and 'keepme' not in v.split('MISSING', 1)[1], f'{mode}: verify.py did not report the note-named folder: {v}')
    finally:
        shutil.rmtree(T, ignore_errors=True)
print('\n'.join(fails) if fails else 'selftest passed (hold and delete)')
sys.exit(1 if fails else 0)
