#!/usr/bin/env python3
"""Delete the approved removal lists for good, re-checking every path first. Never follows links.
Usage: delete.py WORK LOGFILE [--hold DIR]
--hold DIR moves each file to DIR/<its path under home> instead (same disk only); the space comes back only when
DIR is deleted. Afterwards it removes folders left empty (one holding only Finder's .DS_Store counts as empty)."""
import os, sys, json, stat, time, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (HOME, KEEP_DIRS, KEEP_FILES, NOT_INPUTS, tops, keep_top_files, in_manifest_folder,
                    archived_tasks, tripo_ok, under)

W, LOG = sys.argv[1], sys.argv[2]
HOLD = sys.argv[sys.argv.index('--hold') + 1].rstrip('/') if '--hold' in sys.argv else None
plan = json.load(open(W + '/plan.json'))
refs = json.load(open(W + '/refs.json')); uses = set(json.load(open(W + '/uses.json')))
finished = {x['root'] for x in plan if x.get('group') == 'finished'}
hrows = [x for x in plan if x.get('group') == 'helpers']
helper_whole = {x['root'] for x in hrows if not x.get('parts')}
helper_parts = {x['root'] + '/' + s for x in hrows if x.get('parts') for s in x['parts']}
allowed = finished | helper_whole | helper_parts
never = {x['root'] for x in plan if x.get('group') in ('live', 'keep', 'other-work')}
TOPS = tops()
keep_dirs = ({p.rstrip('/') for p in uses if os.path.isdir(p) and p.rstrip('/') not in TOPS} - NOT_INPUTS) | KEEP_DIRS
keep_files = set(refs) | KEEP_FILES | keep_top_files()
by_first = archived_tasks()


def root_of(p):
    for r in allowed:
        if p.startswith(r + '/'): return r
    return None


done = collections.Counter(); skipped = collections.Counter(); freed = 0; errors = []
t0 = time.time()
for g in ('finished', 'helpers'):
    if not os.path.isfile(W + f'/manifest-{g}.txt'): continue
    for line in open(W + f'/manifest-{g}.txt'):
        p = line.rstrip('\n')
        if not p: continue
        if not root_of(p) or any(p.startswith(n + '/') for n in never): skipped['outside the approved folders'] += 1; continue
        if p in keep_files: skipped['something points to it'] += 1; continue
        if under(p, keep_dirs): skipped['in a folder code, a config or keep_dirs keeps'] += 1; continue
        if in_manifest_folder(p): skipped['in a folder with a file list'] += 1; continue
        try: st = os.lstat(p)
        except FileNotFoundError: skipped['already gone'] += 1; continue
        if stat.S_ISDIR(st.st_mode): skipped['a folder, not a file'] += 1; continue
        if not tripo_ok(p, st.st_size, by_first): skipped['Tripo file with no matching archive copy'] += 1; continue
        try:
            if HOLD:
                dst = HOLD + p[len(HOME):]
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                os.rename(p, dst)
            else:
                os.unlink(p)   # removes the file, or the link itself for a link
                freed += st.st_blocks * 512
            done[g] += 1
        except OSError as e:
            errors.append(f'{p}: {e}')

pruned = 0
def prune(top, remove_top):
    global pruned
    if not os.path.isdir(top) or os.path.islink(top): return
    for r, ds, fs in os.walk(top, topdown=False):
        if r in keep_dirs or (r == top and not remove_top): continue
        try:
            names = os.listdir(r)
            if names == ['.DS_Store']:
                os.unlink(os.path.join(r, '.DS_Store')); names = []
            if not names:
                os.rmdir(r); pruned += 1
        except OSError:
            pass
for r in sorted(finished): prune(r, False)
for r in sorted(helper_whole | helper_parts): prune(r, True)

leftover = [r for r in sorted(helper_whole) if os.path.exists(r)]
with open(LOG, 'w') as f:
    what = f'moved {sum(done.values())} files to {HOLD}' if HOLD else f'deleted {sum(done.values())} files'
    f.write(f'{what} ({dict(done)}), freed {freed / 1024**3:.1f} GB, removed {pruned} empty folders, {time.time() - t0:.0f} s\n')
    for k, v in skipped.most_common(): f.write(f'skipped {v}: {k}\n')
    f.write(f'errors: {len(errors)}\n' + '\n'.join(errors[:50]) + '\n')
    f.write('helper copies still present: ' + (', '.join(leftover) if leftover else 'none') + '\n')
print(open(LOG).read())
