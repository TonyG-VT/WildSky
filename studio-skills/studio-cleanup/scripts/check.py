#!/usr/bin/env python3
"""An independent check of the removal lists (manifest-*.txt) before anything is deleted. Deletes nothing.
Usage: check.py WORK   It must print "no problems found", or only problems you have explained."""
import os, sys, json, time, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (HOME, AI, HELP, HELP_KEEP, HELP_PARTS, KEEP_DIRS, KEEP_FILES, NOT_INPUTS, RECENT_DAYS, group_ai,
                    tops, keep_top_files, in_manifest_folder, archived_tasks, tripo_ok, under)

W = sys.argv[1]
refs = json.load(open(W + '/refs.json')); uses = set(json.load(open(W + '/uses.json')))
TOPS = tops()
used_dirs = {p.rstrip('/') for p in uses if os.path.isdir(p) and p.rstrip('/') not in TOPS} - NOT_INPUTS
keep_files = set(refs) | KEEP_FILES | keep_top_files()
by_first = archived_tasks()
cut = time.time() - RECENT_DAYS * 86400
problems = collections.Counter(); ex = {}; total = 0; n = 0
for g in ('finished', 'helpers'):
    if not os.path.isfile(W + f'/manifest-{g}.txt'): continue
    for line in open(W + f'/manifest-{g}.txt'):
        p = line.rstrip('\n')
        if not p: continue
        n += 1
        def bad(why):
            problems[why] += 1; ex.setdefault(why, p)
        if p.startswith(AI + '/'):
            if group_ai(p[len(AI) + 1:].split('/')[0]) != 'finished': bad('inside a run folder that is never touched')
        elif p.startswith(HELP + '/'):
            top = p[len(HELP) + 1:].split('/')[0]
            if top in HELP_KEEP: bad('inside a helper copy that is kept')
            if top in HELP_PARTS and not any(p.startswith(HELP + '/' + top + '/' + s + '/') for s in HELP_PARTS[top]):
                bad('outside the parts of a helper copy that may go')
        else:
            bad('outside the allowed folders'); continue
        if p in keep_files: bad('a file something points to')
        if under(p, used_dirs): bad('inside a folder that code or a config uses')
        if under(p, KEEP_DIRS): bad('inside a keep_dirs folder')
        if in_manifest_folder(p): bad('inside a folder with a file list')
        try: st = os.lstat(p)
        except FileNotFoundError: bad('already gone'); continue
        total += st.st_blocks * 512
        if st.st_mtime > cut: bad(f'changed in the last {RECENT_DAYS} days')
        if not tripo_ok(p, st.st_size, by_first): bad('Tripo file with no same-size copy in the archive')
print(f'{n} paths, {total/1024**3:.1f} GB')
for k, v in problems.most_common(): print(f'  {v:7d}  {k}   e.g. {ex[k]}')
if not problems: print('  no problems found')
