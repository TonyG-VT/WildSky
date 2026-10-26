# Completed and verified

A feature is listed here only after it was checked in the real build or by its tests, with the evidence named. "Done" from a helper doesn't count until the lead has verified it.

## Studio

| Date | What | Evidence |
|---|---|---|
| 2026-10-26 | Safety guard: the connected services' publish, send and delete tools and risky shell commands are blocked in every permission mode | `docs/test-results.md` (165 checks, plus live tests in Bypass mode) |
| 2026-10-26 | Commit checks: keys and tokens (also inside .blend files), the retired name, files over 50 MB outside LFS | `tools/checks/precommit.py --test` |

## Game

(nothing yet)
