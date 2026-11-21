#!/usr/bin/env python3
"""Before helper copies are deleted: save each copy's unsaved work (untracked and changed files that git does not
ignore, up to 5 MB each, no dependency or build folders) as a .tar.gz, its changes to tracked files as a .patch,
and small non-git copies whole. Writes OUT/rows.md, one table row per copy for the backup README.
Usage: save_helpers.py OUT COPY_NAME..."""
import os, sys, subprocess, tarfile, json, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import HELP
OUT = sys.argv[1]
copies = sys.argv[2:]
SKIP = ('node_modules/', 'Library/', 'Temp/', 'Logs/', 'obj/', 'build/', 'dist/', '.godot/', '.import/', 'UserSettings/')
os.makedirs(OUT, exist_ok=True)
rows = []
def git(d, *a):
    return subprocess.run(['git', '-C', d] + list(a), capture_output=True, text=True)
for name in copies:
    d = HELP + '/' + name
    if not os.path.isdir(d): continue
    if git(d, 'rev-parse', '--git-dir').returncode == 0:
        files = [f for f in git(d, 'ls-files', '--others', '--exclude-standard', '-m', '-z').stdout.split('\0') if f]
        keep, skipped = [], 0
        for f in sorted(set(files)):
            p = os.path.join(d, f)
            if not os.path.isfile(p) or os.path.islink(p) or any(s in '/' + f for s in ['/' + x for x in SKIP]):
                skipped += 1; continue
            if os.path.getsize(p) > 5 * 1024 * 1024:
                skipped += 1; continue
            keep.append(f)
        patch = git(d, 'diff', '--binary').stdout
        head = git(d, 'rev-parse', '--short', 'HEAD').stdout.strip() or '(no commits)'
        branch = git(d, 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip()
        remote = git(d, 'remote', 'get-url', 'origin').stdout.strip()
        if keep:
            with tarfile.open(f'{OUT}/{name}.tar.gz', 'w:gz') as t:
                for f in keep: t.add(os.path.join(d, f), arcname=f)
        if patch.strip():
            open(f'{OUT}/{name}.patch', 'w').write(patch)
        rows.append(f'| {name} | git, {branch} at {head}, copied from {remote or "nothing"} | {len(keep)} files saved'
                    + (f', {skipped} left out (dependencies, builds or over 5 MB)' if skipped else '')
                    + (', plus a .patch of its changes to tracked files' if patch.strip() else '') + ' |')
    else:
        total = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(d) for f in fs if not os.path.islink(os.path.join(r, f)))
        if total == 0:
            rows.append(f'| {name} | not git | empty, nothing to save |'); continue
        if total <= 50 * 1024 * 1024:
            with tarfile.open(f'{OUT}/{name}.tar.gz', 'w:gz') as t:
                t.add(d, arcname=name)
            rows.append(f'| {name} | not git | the whole folder ({total // 1024} KB) |')
        else:
            rows.append(f'| {name} | not git | NOT saved: {total // 1024 // 1024} MB |')
open(OUT + '/rows.md', 'w').write('\n'.join(rows) + '\n')
print('\n'.join(rows))
