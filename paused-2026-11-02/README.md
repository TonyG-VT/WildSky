# Paused on 2026-11-02 at 12:03 EST

This is two helpers' work that isn't on `main` yet, saved when the user said "Pause and save all progress". It is unchecked work in progress. The helpers' own clones on the Mac still hold all of it; these patches are the copy on GitHub.

- `world-check/`: Kimi's world checker (`tools/world/`), branch `helper/world-check`.
  - `commits.patch` holds its 6 commits since `main`'s `d706e1d` (rounds 1 to 5, up to `b72242f`).
  - `working-tree.patch` holds round 6's uncommitted edits on top of them.
- `motion-proof/`: Devin's motion tools (`tools/anim/`), branch `helper/motion-proof`.
  - `commits.patch` holds its 4 commits since `main`'s `970780f` (up to `fdadab1`, round 5).
  - `working-tree.patch` holds round 6's uncommitted edits.
  - `untracked/diag_top.py` is round 6's new file, `tools/anim/diag_top.py`.

To rebuild a clone from these, start from a fresh clone of the repo. Then:
1. `git switch -c helper/NAME BASE`, with the base from `bases.txt`.
2. `git am commits.patch`.
3. `git apply working-tree.patch`.
4. For motion-proof, copy `diag_top.py` into `tools/anim/`.
