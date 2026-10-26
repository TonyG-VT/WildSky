# Completed and verified

A feature is listed here only after it was checked in the real build or by its tests, with the evidence named. "Done" from a helper doesn't count until the lead has verified it.

## Studio

| Date | What | Evidence |
|---|---|---|
| 2026-10-26 | Safety guard: the connected services' publish, send and delete tools and risky shell commands are blocked in every permission mode | `docs/test-results.md` (165 checks, plus live tests in Bypass mode) |
| 2026-10-26 | Commit checks: keys and tokens (also inside .blend files), the retired name, files over 50 MB outside LFS | `tools/checks/precommit.py --test` |
| 2026-10-26 | First push to `origin`, the private repo TonyG-VT/Aetherwild | c925845 on `origin/main` |
| 2026-10-26 | Gate: the commit check blocks a file holding a fake key | `docs/test-results.md` |
| 2026-10-26 | Helper sandbox: a helper without its own sandbox changes only its clone and its own folders, and can't reach the user's secrets, the Keychain, the clipboard, the screen, other apps or local servers | `tools/sandbox/test.sh` (49 checks) |
| 2026-10-26 | Gate: a sandboxed helper (headless Kimi) can't read a planted fake secret | `docs/test-results.md` |
| 2026-10-26 | Free tools installed, all but ffmpeg (it waits on Xcode's license) | `docs/test-results.md` |
| 2026-10-26 | Slice contract 1.0.0 is binding: reviewed by Codex, Gemini, Grok and a fresh Claude critic, with their findings folded in or overruled with reasons (`docs/design-journal.md`) | `docs/test-results.md` |
| 2026-10-26 | The slice check: every mission's numbers (shape, sums, the plan's own numbers), every list, the question families and every value the generated files use; the generated files can't go stale | `node tools/slice/contract.mjs selftest` (86 planted mistakes, 4 file checks) |
| 2026-10-26 | The commit check runs the slice check on what the commit holds, and blocks a deleted check or a generated file moved away | `tools/checks/precommit.py --test` (8 slice cases) |
| 2026-10-26 | Gate: every helper finishes a trivial job in its own clone, with no connectors loaded (Codex, Claude, Gemini, Grok, Devin; Kimi in its sandbox) | `docs/test-results.md` (helper smoke tests) |
| 2026-10-26 | Codex's per-run switches turn off all its plugins and MCP servers, checked by Codex itself on every run | `tools/helpers/codex-off.py` (refuses to print switches while anything is on) |

## Game

(nothing yet)
