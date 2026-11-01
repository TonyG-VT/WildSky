#!/usr/bin/env python3
"""One line per run in a runs.json: helpers working now, the last few steps, and how long ago its journal changed.

Usage: status.py [RUNS_JSON]          (default ~/ai-runs/pace/runs.json)

A run entry: {"run": "wf_...", "script": "<session>/workflows/scripts/NAME.js", "task": "TASK_ID",
              "journal": PATH (optional), "stopped_agents": [AGENT_ID, ...] (optional)}
Agents stopped by hand (TaskStop) leave a 'started' line with no end; list their agent ids in
stopped_agents and they are skipped. States: WORKING (agents running), STOPPED-AFTER-FAILURE (the
last event is a failure, as when a usage limit stops a run), IDLE-OR-DONE.
"""
import json, os, sys, time


def journal_path(r):
    if r.get('journal'):
        return os.path.expanduser(r['journal'])
    s, marker = os.path.expanduser(r['script']), '/workflows/scripts/'
    if marker not in s:
        sys.exit(f"can't find the journal for {r['run']}: add a 'journal' path to its entry")
    return f"{s.split(marker)[0]}/subagents/workflows/{r['run']}/journal.jsonl"


runs = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else '~/ai-runs/pace/runs.json')
total = 0
for name, r in json.load(open(runs)).items():
    path = journal_path(r)
    last, lab, order = {}, {}, []
    stopped, final = set(r.get('stopped_agents', [])), None
    for line in open(path):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        k = e.get('key')
        if not k or e.get('agentId') in stopped:
            continue
        final = e['type']
        if k not in last:
            order.append(k)
        last[k] = e['type']
        lab[k] = e.get('label') or lab.get(k)
    live = [lab[k] for k in order if last[k] == 'started']
    total += len(live)
    tail = ', '.join(f"{lab[k]}={last[k][0].upper()}" for k in order[-3:])
    age = round((time.time() - os.path.getmtime(path)) / 60)
    state = 'WORKING' if live else ('STOPPED-AFTER-FAILURE' if final == 'failed' else 'IDLE-OR-DONE')
    print(f"{name:8} {state:22} live={len(live)} task={r.get('task')} last: {tail} | journal {age} min ago")
print(f"total Claude helpers working: {total}")
