#!/usr/bin/env python3
"""Lists a workflow run's agent calls in the order they first started (label, latest state, agent id)
and says what a resume would redo.

Usage: journal.py JOURNAL_OR_RUN_DIR

A resume reuses only the longest unchanged prefix of calls: the first call that failed or never
finished runs again, and so does every call after it, finished or not. A call whose label shows up
again later with a finished result is marked superseded (an older version of that step).
"""
import json, os, sys

p = sys.argv[1]
if os.path.isdir(p):
    p = os.path.join(p, 'journal.jsonl')
order, last, lab, aid = [], {}, {}, {}
for line in open(p):
    try:
        e = json.loads(line)
    except ValueError:
        continue
    k = e.get('key')
    if not k:
        continue
    if k not in last:
        order.append(k)
    last[k] = e['type']
    lab[k] = e.get('label') or lab.get(k) or ''
    aid[k] = e.get('agentId')
sup = {k for i, k in enumerate(order) if last[k] != 'result'
       and any(lab[j] == lab[k] and last[j] == 'result' for j in order[i + 1:])}
for i, k in enumerate(order, 1):
    state = 'superseded' if k in sup else last[k]
    print(f"{i:3} {state:10} {k[:14]} {lab[k]} ({aid[k]})")
cut = next((i for i, k in enumerate(order) if last[k] != 'result' and k not in sup), None)
if cut is None:
    print('\nEvery call finished: a resume with an unchanged script replays all of them from the cache.')
else:
    redo = [lab[k] for k in order[cut + 1:] if last[k] == 'result']
    print(f"\nFirst call that didn't finish: #{cut + 1} '{lab[order[cut]]}' ({last[order[cut]]}).")
    if redo:
        print(f"A resume would also redo {len(redo)} finished call(s) after it: {', '.join(redo)}."
              " If that costs credits or hours, write a continuation script instead.")
    else:
        print('No finished call comes after it, so a resume redoes only unfinished work.')
