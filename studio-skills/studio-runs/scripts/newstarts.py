#!/usr/bin/env python3
"""Prints a run's journal events after line N, to check what a resume started. Exits SETTLE seconds
after the first new 'started' event (default 30), or after MAX seconds (default 300).

Usage: newstarts.py JOURNAL N [SETTLE] [MAX]     (run it in the background just before the resume)
"""
import json, sys, time

path, n = sys.argv[1], int(sys.argv[2])
settle = float(sys.argv[3]) if len(sys.argv) > 3 else 30
most = float(sys.argv[4]) if len(sys.argv) > 4 else 300
seen, first, t0 = n, None, time.time()
while time.time() - t0 < most and (first is None or time.time() - first < settle):
    lines = open(path).read().splitlines()
    for i in range(seen, len(lines)):
        try:
            e = json.loads(lines[i])
        except ValueError:
            continue
        print(i + 1, e.get('type'), (e.get('key') or '')[:22], e.get('label') or '', flush=True)
        if e.get('type') == 'started' and first is None:
            first = time.time()
    seen = len(lines)
    time.sleep(2)
print('done watching', flush=True)
