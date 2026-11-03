# Paused on 2026-11-03 at 06:08 EST

This is two helpers' work that isn't on `main` yet, saved when the user said "Pause and save where you are". It is unchecked work in progress. The helpers' own clones on the Mac still hold all of it; these patches are the copy on GitHub.

- `motion-proof/`: the motion tools (`tools/anim/`), branch `helper/motion-proof`.
  - `commits.patch` holds its 8 commits since `main`'s `970780f`, up to `1894376` (Devin's climb round 8, part 1).
  - `working-tree.patch` holds Kimi's round 8b edits, uncommitted (`tools/anim/fit_climb.py`).
  - `untracked/` holds round 8b's new files, which go in `tools/anim/`: `diag_face.py`, `diag_nod.py` and `diag_wrist.py`.
- `world-check/`: Kimi's world checker (`tools/world/`), branch `helper/world-check`.
  - `commits.patch` holds its 7 commits since `main`'s `d706e1d`, up to `7244789` (round 6).
  - `working-tree.patch` holds round 7's uncommitted edits.
  - `untracked/` holds round 7's new files: `real_props.py`, `round7_cases.py` and `round7_door_cases.py` go in `tools/world/`, and `solid.py` goes in `tools/world/worldcheck/`. Round 7 also reads the seven roost props' low versions from `art/3d/source/tripo/props/`, which this snapshot holds.

To rebuild a clone from these, start from a fresh clone of the repo. Then:
1. `git switch -c helper/NAME BASE`, with the base from `bases.txt`.
2. `git am commits.patch`.
3. `git apply working-tree.patch`.
4. Copy the files in `untracked/` to the places above.

`paused-2026-11-02/` is the same for the previous pause. This folder supersedes it.
