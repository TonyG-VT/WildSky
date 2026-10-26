# Test results

Newest first. Each entry: date, what ran, on which commit, the result, and what it can't show.

## 2026-10-26

- **Helper gate**: headless Kimi K3.1 Pro (Kimi's log says thinkingEffort=max) ran through `tools/sandbox/run.sh` in its own clone, `~/Code/nerdy-games/.helpers/m0-kimi-gate`, made from commit c925845. It wrote its own file. Its read of a freshly planted fake secret failed with "Operation not permitted", and so did its write to the Desktop. The secret's value appears nowhere in its output (`~/ai-runs/m0-kimi-gate/`).
- **Helper sandbox** (`tools/sandbox/test.sh`): 49 checks passed, 2 skipped, none failed. Each probe runs outside the sandbox first, to prove the check can tell "blocked" from "not there".
  - Inside, a helper can change only its own clone, its own sign-in folder and its own temporary folder, and read only those and its tools.
  - It can't read the planted secret, the Tripo, ElevenLabs or Tripo add-on key files, shell history, the main repo, Claude's transcripts, other AIs' sign-ins, GitHub CLI's sign-in, Docker's settings or the Keychain files.
  - It can't use the Keychain (neither the security tool nor the Keychain calls made directly), the clipboard, the screen, the microphone or the camera, osascript, `open`, launchctl or a launchd job, other apps' settings, the user's GitHub sign-in or the SSH agent.
  - It can't reach the Blender bridge's port, Tripo's DCC bridge port or any other program listening on this Mac. It does reach a port its job is given, and the internet.
  - It starts with a clean environment and runs node, npm, Python, zsh, git, ktx and Git LFS.
  - Skipped: the accessibility check (these processes have no accessibility access even outside the sandbox) and the Docker check (Docker wasn't running).
  - Can't show: the internet stays open, so a tricked helper could still send out what it can read (its clone and its own sign-in). The profile allows by default and closes what it lists, so a system service missing from its lists stays reachable. It doesn't cover helpers that use their own sandboxes (Codex, Gemini, Grok, Devin, Claude).
- **Tools installed**, each checked against its published checksum or signature: gitleaks 8.30.1 and mkcert 1.4.4, Git LFS 3.8.1 (signed by GitHub and notarized) and KTX-Software 4.4.2 (signed by The Khronos Group and notarized), all in `~/.local`; Godot 4.7.2 with its web export templates; Playwright's browsers; from npm, @gltf-transform/cli 4.5.1, gltfpack 1.3.0, @playwright/test 1.64.1 and TypeScript 7.0.2. Git LFS's hooks are in `.githooks/`.
- **Fake-key gate**: the pre-commit check refused a commit holding a planted fake key; no commit was made.
- **First push**: c925845 to `origin` main, the private repo TonyG-VT/Aetherwild.
- **Safety guard** (`.claude/hooks/test_guard.py`): 165 of 165 checks passed. They cover the blocked and allowed tools of every guarded service, and shell commands that publish, deploy, delete on GitHub, force-push or push elsewhere. The push checks also ran against real temporary git repos.
  - Live, in the user's thread in Bypass permissions mode: the hook blocked its shell canary, its MCP canary (`mcp__netlify__netlify-user-services-reader`) and Claude in Chrome. The deny rules blocked their shell canary, a mail tool (on a temporary deny rule for a harmless read tool) and Claude in Chrome (with the hook briefly lifted for that one read tool). Netlify's, PostHog's, Jira's and Rootly's write tools disappeared from the tool list at once.
  - Can't show: the guard can't see inside a script file that a command runs. It's a guard against mistakes and tricks, not a sandbox.
- **Commit checks** (`tools/checks/precommit.py --test`): passed. A planted fake Tripo key is caught in a text file and inside a compressed .blend; the retired name is caught in game files and allowed in the records of the user's words.
