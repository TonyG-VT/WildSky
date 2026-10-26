# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` and `docs/backlog.md`. Update this file at the end of every working session.

## Where things stand (2026-10-26)

- Milestone M0 (studio setup) is done: every gate passed. The last one: a fresh Claude with none of this conversation read this file and the docs, named the right next action and found the gaps fixed below (`docs/test-results.md`). The plan was approved on 2026-10-26; the user wants no check-ins except for a major issue, a major decision, or a new tool, subscription or money.
- Done and verified (`docs/verified.md`):
  - the user's words logged; the safety guard, tested in Bypass mode; the brief's files;
  - the repo with commit and push checks, pushed to `origin`; the fake-key gate. The push check scans every file version and message in the commits being pushed, git's own merge commits stop for the commit check, and helper work is squash-merged so the commit check runs on it. Codex reviewed the checks four times (15, 9, 9 and 5 findings, all fixed). The user then said to keep the check as it is and stop working on it, so there's no fifth review;
  - the helper sandbox (49 checks) and its gate (headless Kimi couldn't read a planted fake secret);
  - the free tools, ffmpeg included; the plan's director sections and reviews (`docs/background/`);
  - the IXL checklist, and the slice contract, binding at 1.0.0 after reviews by Codex, Gemini, Grok and a fresh Claude critic. The choices it makes and the reviewers who were overruled are in `docs/design-journal.md`;
  - every helper finished a trivial job in its own clone with no connectors loaded. `docs/runbooks/helpers.md` has each helper's tested command and switches. Codex, Grok and Devin each load connectors unless switched off (Codex has 45 plugins on; Grok and Devin read Claude's own Tripo, Blender and company connectors).
- The M0 short update was sent to the user on 2026-10-26: choices, close calls, the concept images (`docs/concepts/2026-10-26/`), the Tripo bridge write-up (`docs/security/tripo-dcc-bridges.md`) and their remaining steps.
- The `/loop` test waits for the user to start a loop (`/loop Continue Aetherwild from the backlog`, or the button under the M0 update).
- This thread runs in Bypass permissions mode; the plan suggested Auto. The safety guard was tested live in Bypass.
- `docs/plan.md`'s "What I checked" table and setup steps describe the day it was approved, before the repo existed.
- Xcode 27.1 is set up: the user accepted its license on 2026-10-26, so git, Homebrew and the iPad and iPhone simulators work without workarounds.

## Next actions, in order

1. Start M1 (`docs/backlog.md`, M1) with the shared kit:
   - Write the frozen Skyloom Test Island spec as `kit/skyloom-test-island.yaml`, machine-readable like the slice contract, because the harness and the routes read it (`package.json` already lists `kit/*` as a workspace).
   - What goes in it: the entry test's island chunk; the core, using the plan's numbers (roost 3 + 7, windmill 4 + 3, bridge 7 of 10); the expensive things; the second islet and the busiest scene; fixed capture routes; the report fields (`docs/performance.md`); and the gate numbers.
   - Every M1 iPad run lasts 30 minutes and also reports the 20-minute mark. The plan's entry-test text says a 20-minute run; its gate table, its reviewers' pick and `docs/risks.md` say 30.
   - Then the scoring sheet: the gates first, then the weights (25/20/20/20/10/5) tied to report fields, with the blind visual ranking and the five speed tasks defined in advance.
   - Codex reviews both read-only before they're fixed. All of this comes before any builder gets a brief.
2. Alongside the kit, test each builder's command mode before it gets a brief: Codex in workspace-write (installing packages may need network access), Devin, a Claude helper allowed build and test commands, and Kimi in the sandbox. The runbook covers edit-only runs so far.
3. Then the 3-day entry test in every engine, each in its own helper clone: three.js with WebGPU, Grassworks and Rapier (Claude agents), Babylon.js with Havok (Devin), PlayCanvas's engine (a second Devin session), Unity 6.6 Web (Codex), Godot 4.7 (Kimi, in the sandbox).

## Waiting on the user (from the plan's "What I need from you")

- A new OpenRouter key (step 3). A Terminal tab named "OpenRouter key" is waiting for it; the Keychain item is `openrouter-api-key`.
- Safari remote automation and `safaridriver --enable` (steps 4 and 5), and `~/.local/bin/mkcert -install` (step 5). Both change security settings, so the user runs them.
- The test devices (step 6): the first real blocker, since every M1 speed number needs them, about 3 days into M1. The M0 update asked about them; no answer yet.
- A school-managed Chromebook during M1, if Nerdy can lend one (the plan's "Later" list; asked in the M0 update).
- Git LFS billing (7), BrowserStack (8; after buying, its username and access key go in the Keychain items `browserstack-username` and `browserstack-access-key`), and app and site permissions (9).

Remind the user only when a step becomes the blocker.
