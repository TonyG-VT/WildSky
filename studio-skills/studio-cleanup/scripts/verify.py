#!/usr/bin/env python3
"""After the cleanup: every path a live file pointed to must still exist, except inside the helper copies removed on
purpose (listed apart, so the notes that name them can be updated). Usage: verify.py WORK"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import HOME

W = sys.argv[1]
refs = json.load(open(W + '/refs.json'))
plan = json.load(open(W + '/plan.json'))
hrows = [x for x in plan if x.get('group') == 'helpers']
removed = {x['root'] for x in hrows if not x.get('parts')} | {x['root'] + '/' + s for x in hrows if x.get('parts') for s in x['parts']}
gone, gone_removed = [], []
for p, srcs in refs.items():
    if os.path.lexists(p): continue
    (gone_removed if any(p == r or p.startswith(r + '/') for r in removed) else gone).append((p, srcs))
print(f'{len(refs)} referenced paths: {len(refs) - len(gone) - len(gone_removed)} still there, '
      f'{len(gone_removed)} in removed helper copies, {len(gone)} MISSING')
for p, s in sorted(gone)[:40]: print('  MISSING', p.replace(HOME, '~'), '<=', [x.replace(HOME, '~') for x in s][:2])
for p, s in sorted(gone_removed)[:40]: print('  removed copy', p.replace(HOME, '~'), '<=', [x.replace(HOME, '~') for x in s][:3])
