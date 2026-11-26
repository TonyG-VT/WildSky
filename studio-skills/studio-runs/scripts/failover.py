#!/usr/bin/env python3
"""failover.py: keeps an app Workflow run going when a Claude usage limit cuts it off, by moving its
unfinished calls onto the Anthropic key with wfrun.mjs.

Made general from Riverheart's ~/ai-runs/riverheart/tools/failover.py (2026-11-24). The user said that day:
"we CAN NOT STOP because of a limit in the Claude account, That's why I gave you access to the keys".
It runs outside the app, so it works even when the lead's own thread is out of allowance. When the run's
agents hit a limit, it waits until none of them has written anything for --quiet seconds, then continues
the run's unfinished calls on the key (finished calls come from the run's journal, so nothing is redone)
and puts up a Mac notification. Use it only for runs whose calls are on Opus, or pass wfrun --model
overrides: no Fable job goes on the key unless the user said yes to it.

usage: failover.py --name N --run RUN_DIR --script S.js --out OUT_DIR --done F1,F2,... --spend-log LOG
                   --cwd WORKDIR [--quiet 300] [--hours 20] [--log FILE] [--wfrun-arg ARG]...
                   [--key-cmd CMD] [--node PATH] [--claude PATH]
RUN_DIR is the app run's folder: <session>/subagents/workflows/<runId>/ (journal.jsonl and agent-*.jsonl).
--done: files whose existence means the run finished in the app (it then exits doing nothing).
It also exits after --hours. Everything it does goes to --log (default OUT_DIR/failover.log).
Run it in the background with /opt/homebrew/bin/python3 -I.
"""
import argparse, json, os, pathlib, re, shlex, subprocess, sys, time

HERE = pathlib.Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('--name', required=True)
ap.add_argument('--run', required=True)
ap.add_argument('--script', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--done', required=True)
ap.add_argument('--spend-log', required=True)
ap.add_argument('--cwd', required=True)
ap.add_argument('--quiet', type=int, default=300)
ap.add_argument('--hours', type=float, default=20)
ap.add_argument('--log')
ap.add_argument('--wfrun-arg', action='append', default=[])
ap.add_argument('--key-cmd', default='/usr/bin/security find-generic-password -s anthropic-api-key -w')
ap.add_argument('--node', default=str(pathlib.Path.home() / '.local/share/fnm/aliases/default/bin/node'))
ap.add_argument('--claude')
a = ap.parse_args()

POLL = float(os.environ.get('FAILOVER_POLL_S', '30'))
out = pathlib.Path(a.out).expanduser().resolve()
out.mkdir(parents=True, exist_ok=True)
LOG = pathlib.Path(a.log).expanduser() if a.log else out / 'failover.log'
LIMIT = re.compile(r"(hit your|reached your|limit reached|usage limit|out of .{0,20}usage)", re.I)
run = pathlib.Path(a.run).expanduser()
done = [pathlib.Path(p).expanduser() for p in a.done.split(',') if p]
start = time.time()


def say(msg):
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {a.name}: {msg}"
    with open(LOG, 'a') as f:
        f.write(line + '\n')
    print(line, flush=True)


def all_done():
    return all(p.exists() for p in done)


# Only lines written after it starts count. The journal's 'failed' lines carry no reason, so the
# limit is read from the agents' own transcripts (the app writes the limit message there).
seen = {f: f.stat().st_size for f in run.glob('agent-*.jsonl')}


def limit_seen():
    for f in list(run.glob('agent-*.jsonl')):
        size = f.stat().st_size
        old = seen.get(f, 0)
        if size <= old:
            continue
        with open(f, 'rb') as fh:
            fh.seek(old)
            chunk = fh.read().decode('utf-8', 'replace')
        seen[f] = size
        for line in chunk.splitlines():
            try:
                d = json.loads(line)
            except Exception:
                continue
            if d.get('type') not in ('assistant', 'system'):
                continue
            msg = d.get('message') or {}
            content = msg.get('content') if isinstance(msg, dict) else None
            texts = []
            if isinstance(content, str):
                texts.append(content)
            elif isinstance(content, list):
                texts += [c.get('text', '') for c in content if isinstance(c, dict) and c.get('type') == 'text']
            if isinstance(d.get('content'), str):
                texts.append(d['content'])
            for t in texts:
                if LIMIT.search(t) and (d.get('isApiErrorMessage') or len(t) < 400):
                    return f'{f.name}: {t[:200]}'
    return None


say(f'watching {run.name}; done when {", ".join(p.name for p in done)} all exist')
why = None
while not why:
    if all_done():
        say('finished in the app; nothing to do')
        sys.exit(0)
    if time.time() - start > a.hours * 3600:
        say(f'no limit in {a.hours} hours; stopped watching')
        sys.exit(0)
    why = limit_seen()
    if not why:
        time.sleep(POLL)

say(f'limit hit ({why}); waiting until its agents have been quiet for {a.quiet} s')
while True:
    newest = max((p.stat().st_mtime for p in run.glob('agent-*.jsonl')), default=0)
    if time.time() - newest >= a.quiet:
        break
    time.sleep(POLL)
if all_done():
    say('finished in the app after all; nothing to do')
    sys.exit(0)

cmd = [a.node, str(HERE / 'wfrun.mjs'), '--script', a.script, '--out', str(out), '--journal', str(run / 'journal.jsonl'),
       '--spend-log', a.spend_log, '--cwd', a.cwd] + (['--claude', a.claude] if a.claude else []) + a.wfrun_arg
log = open(out / 'run.log', 'a')
# The key goes only into wfrun's own environment, read inside this one command.
shell = f'export PATH={shlex.quote(str(pathlib.Path(a.node).parent))}:"$PATH"; ANTHROPIC_API_KEY="$({a.key_cmd})" exec "$0" "$@"'
p = subprocess.Popen(['/bin/zsh', '-c', shell] + cmd, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                     start_new_session=True, cwd=a.cwd)
say(f'moved to the Anthropic key: wfrun pid {p.pid}, out {out}')
note = f'The Claude account hit its limit, so {a.name} moved to the Anthropic key and keeps going.'
if not os.environ.get('FAILOVER_NO_NOTIFY'):
    subprocess.run(['/usr/bin/osascript', '-e', f'display notification "{note}" with title "Studio run"'], check=False)
