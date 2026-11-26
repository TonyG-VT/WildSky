#!/usr/bin/env python3
"""gate_queue.py: runs the full gate on each commit listed in a queue, one at a time, in a separate copy of the
repo, while the build job keeps merging in its own copy with the quick gate.

Made general from Riverheart's Build 4 queue (~/ai-runs/riverheart/wed/build4-gates/queue.sh, 2026-11-26):
the build job ran `npm run gate -- --no-browser` (about 11 s) after each merge in its work copy and queued
each merge commit here; the full gate (about 5.5 min) ran on 16 of 16 queued commits, all green, between
11:12 and 12:45, and main moved only to a commit whose full gate was green.

  gate_queue.py --gate-dir G --log-dir D [--setup "npm ci --no-audit --no-fund"] [--poll 15] [-- GATE COMMAND...]

G: a detached worktree of the repo used only for gating (git -C REPO worktree add --detach G main).
D: D/queue.txt holds one commit sha per line (append as you go); each result is one line in D/done.txt:
   "<sha> rc=<exit code> <HH:MM:SS> <the gate's last line>", with the full log in D/gate-<sha>.log.
   Create D/stop to let it exit once the queue is empty.
The gate command defaults to `npm run gate`; --setup runs before it on every commit (empty string: none).
Start it in the background (nohup, or Bash run_in_background) and read done.txt; never gate two commits at
once in one copy. Run with /opt/homebrew/bin/python3 -I.
"""
import argparse, os, pathlib, shlex, subprocess, sys, time

ap = argparse.ArgumentParser()
ap.add_argument('--gate-dir', required=True)
ap.add_argument('--log-dir', required=True)
ap.add_argument('--setup', default='npm ci --no-audit --no-fund')
ap.add_argument('--poll', type=float, default=15)
ap.add_argument('gate', nargs=argparse.REMAINDER)
a = ap.parse_args()
gate = [x for x in a.gate if x != '--'] or ['npm', 'run', 'gate']
G = pathlib.Path(a.gate_dir).expanduser().resolve()
D = pathlib.Path(a.log_dir).expanduser().resolve()
D.mkdir(parents=True, exist_ok=True)
done_f, queue_f, stop_f = D / 'done.txt', D / 'queue.txt', D / 'stop'
done_f.touch()
env = dict(os.environ)
env['PATH'] = str(pathlib.Path.home() / '.local/share/fnm/aliases/default/bin') + ':' + env.get('PATH', '')

while True:
    finished = {l.split(' ', 1)[0] for l in done_f.read_text().splitlines() if l.strip()}
    queue = [l.strip() for l in (queue_f.read_text().splitlines() if queue_f.exists() else []) if l.strip()]
    pending = [s for s in queue if s not in finished]
    if not pending:
        if stop_f.exists():
            sys.exit(0)
        time.sleep(a.poll)
        continue
    sha = pending[0]
    log = D / f'gate-{sha}.log'
    with open(log, 'w') as fh:
        r = subprocess.run(['git', '-C', str(G), 'checkout', '-q', '--detach', sha], stdout=fh, stderr=subprocess.STDOUT)
        if r.returncode == 0 and a.setup.strip():
            r = subprocess.run(shlex.split(a.setup), cwd=G, env=env, stdout=subprocess.DEVNULL, stderr=fh)
        if r.returncode == 0:
            r = subprocess.run(gate, cwd=G, env=env, stdout=fh, stderr=subprocess.STDOUT)
    lines = [l for l in log.read_text(errors='replace').splitlines() if l.strip()]
    with open(done_f, 'a') as fh:
        fh.write(f"{sha} rc={r.returncode} {time.strftime('%H:%M:%S')} {lines[-1] if lines else ''}\n")
