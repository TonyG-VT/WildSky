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
| 2026-10-26 | Free tools installed, ffmpeg included (9.0.2, through Homebrew once Xcode's license was accepted) | `docs/test-results.md` |
| 2026-10-26 | Slice contract 1.0.0 was binding: reviewed by Codex, Gemini, Grok and a fresh Claude critic, with their findings folded in or overruled with reasons (`docs/design-journal.md`) | `docs/test-results.md` |
| 2026-10-26 | The slice check: every mission's numbers (shape, sums, the plan's own numbers), every list, the question families and every value the generated files use; the generated files can't go stale | `node tools/slice/contract.mjs selftest` (86 planted mistakes, 4 file checks) |
| 2026-10-26 | The commit check runs the slice check on what the commit holds, and blocks a deleted check or a generated file moved away | `tools/checks/precommit.py --test` (8 slice cases) |
| 2026-10-26 | Gate: every helper finishes a trivial job in its own clone, with no connectors loaded (Codex, Claude, Gemini, Grok, Devin; Kimi in its sandbox) | `docs/test-results.md` (helper smoke tests) |
| 2026-10-26 | Codex's per-run switches turn off all its plugins and MCP servers, checked by Codex itself on every run | `tools/helpers/codex-off.py` (refuses to print switches while anything is on) |
| 2026-10-26 | Gate: a fresh thread picks up correctly from `NEXT.md` | `docs/test-results.md` (fresh-thread pickup) |
| 2026-10-26 | The push check scans every file version and message in the commits being pushed, skipping only what the destination is known to hold; git's own merge commits stop, and `git commit` checks the history they bring in; helper work is squash-merged so the commit check runs on it; type changes, odd file and folder names, tags, every new commit's whole message, compressed files (a zip must account for every byte of its members, and Blender files packed inside a .blend are read too) and Git LFS files (through their stored contents, including every file git-lfs says it would upload) are checked; helper clones run no hooks and get no links out of their `node_modules` | `tools/checks/precommit.py --test` (74 single-file, 4 Blender-file and 67 scratch-repo cases, with 85 probes that each fail it), after four Codex reviews (15, 9, 9 and 5 findings, all fixed; no more, by the user's call); `clone.sh` tests in `docs/test-results.md` |
| 2026-10-26 | Helper clones get their own `node_modules`, and helpers started with `DEVELOPER_DIR` set can use git before Xcode's license is accepted | `docs/test-results.md` |

## Game

| Date | What | Evidence |
|---|---|---|
| 2026-10-30 | Slice contract 1.4.1 is binding: the slice gate test measures on whichever graphics path the engine draws with (WebGPU, or WebGL2 for an engine that has only that); `npm run slice:check` passes (rerun 2026-11-01) | `npm run slice:check` |
| 2026-10-27 | Slice contract 1.4.0 was binding: no download limits (the user's words that day): the `arrival-first-play` test measures and reports the wait, and `slice.GATES` no longer lists download and first play; checked by Codex | `docs/test-results.md` |
| 2026-10-26 | Slice contract 1.3.0 was binding: the user's answer on skills moving back a stage (`mastery.demotion`: after 2 missed checks in a row, an independent or secure skill moves back to applied, unseen by the child); checked by Codex | `docs/test-results.md` |
| 2026-10-26 | Slice contract 1.2.0 was binding: the nine walk-in places the user picked, each at a known place or on the giant, with their insides in the asset list and a bot test for walking into each; reviewed twice by Codex | `docs/test-results.md` |
| 2026-10-26 | Slice contract 1.1.0 was binding: every Gearling different, measuring on this Mac instead of test devices, the phone report from simulators and emulation, the Muddler shout as the one deliberately wrong number; reviewed twice by Codex | `docs/test-results.md` |
| 2026-10-26 | The counting chimes, the bell of ten and three wind loops: each tool remakes its files byte for byte, and the loops sit at -30 LUFS with no click at the loop point | `docs/test-results.md` |
