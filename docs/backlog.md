# Backlog

Prioritized, top first within each milestone. A task is done only when it's verified (`docs/verified.md`). The milestone gates are in `docs/plan.md`.

## M0: studio setup (target Oct 27–29)

Done:
- [x] The user's words logged (`docs/decisions.md`, and the studio's log)
- [x] Safety guard written and tested in Bypass mode
- [x] The brief's three files copied in, with text copies
- [x] Repo started; commit and push checks
- [x] First push to `origin` (TonyG-VT/Aetherwild)
- [x] Gate: the commit check blocks a test file containing a fake key
- [x] Helper sandbox (macOS sandbox-exec), its 49-check test, and the gate: headless Kimi can't read a planted fake secret
- [x] Each helper's own connectors checked (findings in `NEXT.md`)
- [x] Free tools: gitleaks, mkcert, Git LFS (with its hooks), KTX-Software, the npm tools (gltf-transform, gltfpack, Playwright and its browsers, TypeScript), Godot 4.7.2 with web export templates
- [x] The four director sections and five reviews saved in `docs/background/`
- [x] The clean IXL checklist, `docs/learning/ixl-checklist.md` (letters A–OO, all 41 groups), made from `docs/learning/ixl-groups.yaml` and the contract
- [x] The slice contract: 0.9.0 reviewed by Codex (contract and check code), Gemini, Grok and a fresh Claude critic; 1.0.0 binding, with its check (86 planted mistakes) and the commit check's slice part
- [x] First concept look at Tassel and the Miscount (`docs/concepts/2026-10-26/`), and the Tripo DCC bridge write-up (`docs/security/tripo-dcc-bridges.md`)
- [x] Every helper (Codex, Claude, Gemini, Grok, Devin, and Kimi in its sandbox) finished a trivial job in its own clone, with its connector switches tested; `docs/runbooks/helpers.md`, `tools/helpers/`
- [x] The user's steps handed over: a Terminal tab waits for the OpenRouter key. `safaridriver --enable` and `mkcert -install` change security settings, so they went to the user as commands to run themselves, and so did the BrowserStack Keychain commands (for after buying)

- [x] Gate: a fresh thread picks up correctly from `NEXT.md` (a cold-start Claude named the right next action; the gaps it found are fixed)
- [x] The push check scans every pushed commit; helper work is squash-merged; a merge hook; helper clones get `node_modules` and a working git; the findings of Codex's four reviews of the check (15, 9, 9 and 5) fixed. Then the user said to keep the check as it is and stop working on it (2026-10-26)

- [x] ffmpeg 9.0.2 through Homebrew, once the user accepted Xcode's license

To do:
- [ ] A `/loop` test: waits for the user to start a loop (`/loop Continue Aetherwild from the backlog`)

## M1: engine comparison (about 3 weeks)

- [ ] The shared kit: the frozen Skyloom Test Island spec, shared assets, maps and routes, the benchmark harness (frame times, memory, downloads) and its report format
- [ ] The scoring sheet, fixed before the builds start: performance 25, feel 20, visuals 20, team speed 20, load 10, risk 5
- [ ] Each builder's command mode tested before its brief: Codex in workspace-write (package installs may need network), Devin, a Claude helper allowed build and test commands, Kimi in the sandbox
- [ ] The 3-day entry test in every engine: three.js with WebGPU, Grassworks and Rapier (Claude agents), Babylon.js with Havok (Devin), PlayCanvas's engine in code (a second Devin session), Unity 6.6 Web (Codex), Godot 4.7 (Kimi)
- [ ] Device lab when the devices arrive: local HTTPS, one-time certificates, `docs/runbooks/device-setup.md`
- [ ] Full Skyloom Test Island builds for the engines that pass
- [ ] Blind visual ranking (Gemini, Grok, fresh Claude critics); five speed tasks by one fresh agent in every engine
- [ ] Decision record with every report; re-estimate M2 and M3 from the measured pace

## M2: core feel (about 3–4 weeks)

The opening end to end (roost, windmill, beads, bridge); movement, camera and Tassel at their tests; one perfect minute at final quality; the animation check; the pipeline's hard cases; music within iPad memory; style locked; the privacy pack ready for the user to send.

## M3: vertical slice (about 8–12 weeks)

Highwind Haven and Meadowwake: all eight wonder moments in real play; adults new to the game finish without help; 200 randomized bot runs with 0 stuck states; zero math errors in a full audit; a 60-minute iPad run with no reloads; live Tassel passes adult tests; phone go/no-go report.
