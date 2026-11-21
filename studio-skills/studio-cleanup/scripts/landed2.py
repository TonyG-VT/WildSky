#!/usr/bin/env python3
"""Like landed.py, but checks every blob ever reachable in the main repo (all history), and reports per folder."""
import subprocess, sys, os, collections
def git(repo, *a):
    return subprocess.run(['git', '-C', repo] + list(a), capture_output=True, text=True).stdout
main = sys.argv[1]
allobj = set(l.split()[0] for l in git(main, 'rev-list', '--all', '--objects').splitlines() if l)
for helper in sys.argv[2:]:
    base = None
    for c in git(helper, 'rev-list', 'HEAD').split():
        if c in allobj: base = c; break
    changed = [l for l in git(helper, 'diff', '--name-only', '--diff-filter=AM', base, 'HEAD').splitlines() if l] if base else []
    miss = [f for f in changed if git(helper, 'rev-parse', 'HEAD:' + f).strip() not in allobj]
    # does the main repo have these paths at all on its current HEAD?
    head_paths = set(git(main, 'ls-tree', '-r', '--name-only', 'HEAD').splitlines())
    dirs = collections.Counter(os.path.dirname(f) for f in miss)
    have = sum(1 for f in miss if f in head_paths)
    print(f'{os.path.basename(helper)}: changed {len(changed)}, never in main history {len(miss)} (of those, path exists on main HEAD with other content: {have})')
    for d, n in dirs.most_common(6): print(f'     {n:3d} in {d}/')
