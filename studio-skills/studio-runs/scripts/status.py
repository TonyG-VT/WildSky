#!/usr/bin/env python3
"""One line per run in a runs.json: helpers working now, the last few steps, and how long ago its journal changed.

Usage: status.py [RUNS_JSON]          (default ~/ai-runs/pace/runs.json)

A run entry: {"run": "wf_...", "script": "<session>/workflows/scripts/NAME.js", "task": "TASK_ID",
              "journal": PATH (optional), "stopped_agents": [AGENT_ID, ...] (optional)}
A run waiting for a free slot has "queued": N (lower starts first) and "script" (any path; start it with
Workflow({scriptPath})), and no "run" or "task" until it starts: it prints QUEUED and counts no helper.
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
    if 'queued' in r:
        print(f"{name:8} {'QUEUED #' + str(r['queued']):22} live=0 script={r.get('script')}")
        continue
    path = journal_path(r)
    if not os.path.exists(path):
        # A run's journal appears a little after its first agent starts (seen 2026-11-02):
        # until then, count the run folder's agent transcripts as live.
        d = os.path.dirname(path)
        n = len([f for f in os.listdir(d) if f.startswith('agent-') and f.endswith('.jsonl')]) if os.path.isdir(d) else 0
        total += n
        print(f"{name:8} {'STARTING':22} live={n} task={r.get('task')} last: (no journal yet)")
        continue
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
