# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` and `docs/backlog.md`. Update this file at the end of every working session.

## Where things stand (2026-10-26)

- Milestone M0 (studio setup) is under way. The plan was approved on 2026-10-26; the user wants no check-ins except for a major issue, a major decision, or a new tool, subscription or money.
- Done and verified (`docs/verified.md`): the user's words logged; the safety guard, tested in Bypass mode; the brief's files; the repo with commit and push checks, pushed to `origin`; the fake-key gate; the helper sandbox (48 checks) and its gate (headless Kimi couldn't read a planted fake secret); the free tools except ffmpeg.
- Helper connectors checked: Codex loads company connectors (Atlassian, Netlify, Rootly) and its computer-use, Chrome and browser plugins; Claude account 1 loads the same connectors as the lead; Devin's are all off; Kimi, Grok and Gemini have none. The per-run switches in `CLAUDE.md` still need testing in the helper smoke tests.
- Xcode's license isn't accepted yet. Until it is, set `DEVELOPER_DIR=/Library/Developer/CommandLineTools` for git, call developer tools such as `otool` from `/Library/Developer/CommandLineTools/usr/bin/`, and expect Homebrew not to run.

## Next actions, in order

1. Save the director sections and the five reviews in `docs/background/`.
2. Write the clean IXL checklist and the slice contract; send the contract to two other companies' models for review; fix what they find.
3. Open Terminal tabs for the user's steps (OpenRouter key, Safari automation, local certificate, BrowserStack key).
4. Helper smoke tests: each helper does a trivial job in its own clone, with its per-run connector switches checked; a `/loop` test; a fresh-thread pickup test.
5. Start M1: the shared kit and the 3-day entry test for every engine.
6. After Xcode's license: ffmpeg through Homebrew.

## Waiting on the user (from the plan's "What I need from you")

Xcode's license (step 2), a new OpenRouter key (3), Safari remote automation (4), password prompts (5), the test devices (6), Git LFS billing (7), BrowserStack (8), app and site permissions (9). Remind the user only when a step becomes the blocker.
