#!/usr/bin/env python3
"""Waits until a run in runs.json starts the step where it switches to its paced script, prints one
SWAP line and exits (or WATCH-EXPIRED after --hours, default 8).

Usage: watch.py [RUNS_JSON] [--hours H]    (run it in the background; default ~/ai-runs/pace/runs.json)

An entry still to switch has "swap" (a regex for the label of the first step that runs paced) and
"swapped": false. Only journal lines written after the watcher first saw a run count (baselines in
watch-state.json beside RUNS_JSON), so restarting the watcher catches a switch it missed while off.
"""
import json, os, re, sys, time


def journal_path(r):
    if r.get('journal'):
        return os.path.expanduser(r['journal'])
    s, marker = os.path.expanduser(r['script']), '/workflows/scripts/'
    if marker not in s:
        sys.exit(f"can't find the journal for {r['run']}: add a 'journal' path to its entry")
    return f"{s.split(marker)[0]}/subagents/workflows/{r['run']}/journal.jsonl"


args = sys.argv[1:]
hours = 8.0
if '--hours' in args:
    i = args.index('--hours'); hours = float(args[i + 1]); del args[i:i + 2]
runs = os.path.expanduser(args[0] if args else '~/ai-runs/pace/runs.json')
stp = os.path.join(os.path.dirname(runs), 'watch-state.json')
st = json.load(open(stp)) if os.path.exists(stp) else {}
base = st.setdefault('baseline', {})
for r in json.load(open(runs)).values():
    base.setdefault(r['run'], os.path.getsize(journal_path(r)))
json.dump(st, open(stp, 'w'), indent=1)
deadline = time.time() + hours * 3600
while time.time() < deadline:
    for name, r in json.load(open(runs)).items():
        if r.get('swapped') or not r.get('swap'):
            continue
        with open(journal_path(r)) as fh:
            fh.seek(base.get(r['run'], 0))
            for line in fh:
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if e.get('type') == 'started' and re.search(r['swap'], e.get('label') or ''):
                    print(f"SWAP {name}: '{e['label']}' started in {r['run']} (task {r.get('task')})", flush=True)
                    sys.exit(0)
    time.sleep(10)
print(f'WATCH-EXPIRED: {hours:g} hours with no run reaching its switch step', flush=True)
