# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` and `docs/backlog.md`. Update this file at the end of every working session.

## Where things stand (2026-10-26)

- Milestone M0 (studio setup) is under way. The plan was approved on 2026-10-26; the user wants no check-ins except for a major issue, a major decision, or a new tool, subscription or money.
- Done and verified (`docs/verified.md`):
  - the user's words logged; the safety guard, tested in Bypass mode; the brief's files;
  - the repo with commit and push checks, pushed to `origin`; the fake-key gate;
  - the helper sandbox (49 checks) and its gate (headless Kimi couldn't read a planted fake secret);
  - the free tools except ffmpeg; the plan's director sections and reviews (`docs/background/`);
  - the IXL checklist; the slice contract, now binding at 1.0.0 after reviews by Codex, Gemini, Grok and a fresh Claude critic. Its check and the commit check's slice part are tested. The choices it makes and the reviewers who were overruled are in `docs/design-journal.md`.
- Concept images of Tassel and the Miscount (concept art only) are in `docs/concepts/2026-10-26/`. The Tripo DCC bridge write-up the user can forward is `docs/security/tripo-dcc-bridges.md`.
- Helper connectors checked: Codex loads company connectors (Atlassian, Netlify, Rootly, PostHog) and computer-use, Chrome and browser plugins. Its per-run switches work only unquoted, for example `-c plugins.unified-computer-use@openai-bundled.enabled=false` (tested). It also tries a remote "clera" plugin (an MCP server at mcp.getclera.com, which fails to sign in), and that switch is untested. Claude account 1 loads the same connectors as the lead. Devin's are all off. Kimi, Grok and Gemini have none.
- Xcode's license isn't accepted yet. Until it is, set `DEVELOPER_DIR=/Library/Developer/CommandLineTools` for git, call developer tools such as `otool` from `/Library/Developer/CommandLineTools/usr/bin/`, and expect Homebrew not to run.

## Next actions, in order

1. Send the user the M0 short update: the choices (from the plan's creative calls and the contract's choices, close calls and overruled reviewers), the concept images as clearly labelled concept art, the Tripo bridge write-up, and the reminder to accept Xcode's license. Skip if the conversation shows it was sent.
2. Open Terminal tabs for the user's steps (OpenRouter key, Safari automation, local certificate, BrowserStack key).
3. Helper smoke tests: each helper does a trivial job in its own clone (`~/Code/nerdy-games/.helpers/<job>`), with its per-run connector switches checked; write `docs/runbooks/helpers.md`; a `/loop` test; a fresh-thread pickup test.
4. Start M1: the shared kit, the scoring sheet, and the 3-day entry test for every engine.
5. After Xcode's license: ffmpeg through Homebrew.

## Waiting on the user (from the plan's "What I need from you")

Xcode's license (step 2), a new OpenRouter key (3), Safari remote automation (4), password prompts (5), the test devices (6), Git LFS billing (7), BrowserStack (8), app and site permissions (9). Remind the user only when a step becomes the blocker.
