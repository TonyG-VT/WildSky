#!/usr/bin/env python3
# jobwatch.py OUT_DIR [LINES] (from Riverheart's ~/ai-runs/riverheart/tools/jobwatch.py, 2026-11-24): waits until a wfrun run's journal gets a new line (a job finished or
# failed), its run.log shows a stop or a script error, the run ends, or its runner is gone; then
# prints what happened and exits, so the lead's thread (which started it in the background) is told
# and can show the user the results. LINES is the journal line count already seen.
import json, os, pathlib, subprocess, sys, time
POLL = float(os.environ.get('JOBWATCH_POLL_S', '30'))
out = pathlib.Path(sys.argv[1]).expanduser()
j, log, st = out / 'journal.jsonl', out / 'run.log', out / 'status.json'
count = lambda p: sum(1 for _ in open(p)) if p.exists() else 0
seen = int(sys.argv[2]) if len(sys.argv) > 2 else count(j)
logseen = log.stat().st_size if log.exists() else 0
while True:
    if count(j) > seen:
        lines = j.read_text().splitlines()
        for l in lines[seen:]:
            d = json.loads(l)
            print(f"{d['time']}  {'done' if d['ok'] else 'FAILED'}  {d['label']}  ({d['model']})")
        print(f'LINES {len(lines)}')
        break
    if log.exists() and log.stat().st_size > logseen:
        with open(log) as f:
            f.seek(logseen); new = f.read()
        logseen = log.stat().st_size
        hits = [x for x in new.splitlines() if 'STOP' in x or 'SCRIPT ERROR' in x]
        if hits:
            print('\n'.join(hits)); print(f'LINES {seen}'); break
    s = json.loads(st.read_text()) if st.exists() else {}
    if s.get('finished') or s.get('error'):
        print('RUN', 'finished' if s.get('finished') else 'error: ' + str(s.get('error'))[:300]); break
    if subprocess.run(['/usr/bin/pgrep', '-f', f'wfrun.mjs.*{out}'], capture_output=True).returncode != 0:
        print('RUN gone: no wfrun process for this out folder'); break
    time.sleep(POLL)
