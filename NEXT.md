# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` and `docs/backlog.md`. Update this file at the end of every working session.

## Where things stand (2026-10-26)

- Milestone M0 (studio setup) is done except its last check: a fresh thread picking up from this file. The plan was approved on 2026-10-26; the user wants no check-ins except for a major issue, a major decision, or a new tool, subscription or money.
- Done and verified (`docs/verified.md`):
  - the user's words logged; the safety guard, tested in Bypass mode; the brief's files;
  - the repo with commit and push checks, pushed to `origin`; the fake-key gate;
  - the helper sandbox (49 checks) and its gate (headless Kimi couldn't read a planted fake secret);
  - the free tools except ffmpeg; the plan's director sections and reviews (`docs/background/`);
  - the IXL checklist, and the slice contract, binding at 1.0.0 after reviews by Codex, Gemini, Grok and a fresh Claude critic. The choices it makes and the reviewers who were overruled are in `docs/design-journal.md`;
  - every helper finished a trivial job in its own clone with no connectors loaded. `docs/runbooks/helpers.md` has each helper's tested command and switches. Codex, Grok and Devin each load connectors unless switched off (Codex has 45 plugins on; Grok and Devin read Claude's own Tripo, Blender and company connectors).
- The M0 short update was sent to the user on 2026-10-26: choices, close calls, the concept images (`docs/concepts/2026-10-26/`), the Tripo bridge write-up (`docs/security/tripo-dcc-bridges.md`) and their remaining steps.
- Xcode's license isn't accepted yet. Until it is, set `DEVELOPER_DIR=/Library/Developer/CommandLineTools` for git, call developer tools such as `otool` from `/Library/Developer/CommandLineTools/usr/bin/`, and expect Homebrew not to run.

## Next actions, in order

1. Start M1 (`docs/backlog.md`, M1): the shared kit first (the frozen Skyloom Test Island spec, shared assets, maps and routes, the benchmark harness and its report format), and the scoring sheet, fixed before any build starts.
2. Then the 3-day entry test in every engine, each in its own helper clone: three.js with WebGPU, Grassworks and Rapier (Claude agents), Babylon.js with Havok (Devin), PlayCanvas's engine (a second Devin session), Unity 6.6 Web (Codex), Godot 4.7 (Kimi, in the sandbox). Builders that must run commands need their command modes, which the runbook doesn't cover yet: test each one first.
3. After Xcode's license: ffmpeg through Homebrew.

## Waiting on the user (from the plan's "What I need from you")

- Xcode's license (step 2).
- A new OpenRouter key (step 3). A Terminal tab named "OpenRouter key" was left waiting for it; the Keychain item is `openrouter-api-key`.
- Safari remote automation and `safaridriver --enable` (steps 4 and 5), and `~/.local/bin/mkcert -install` (step 5). Both change security settings, so the user runs them.
- The test devices (6), Git LFS billing (7), BrowserStack (8; after buying, its username and access key go in the Keychain items `browserstack-username` and `browserstack-access-key`), and app and site permissions (9).

Remind the user only when a step becomes the blocker.
