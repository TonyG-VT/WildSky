# Running a helper AI on a job

The helpers are Codex, Gemini, Grok, Kimi, Devin and headless Claude, started through `nerdy ai-accounts`. The `ai-team` skill's roster says which one suits which job; this runbook is how they run on Aetherwild work safely. Every command here was tested on 2026-10-26 (`docs/test-results.md`) unless it says untested.

## Before every run

1. **The Blender bridge must be off.** `/usr/sbin/lsof -nP -iTCP:9876 -sTCP:LISTEN` must print nothing. If it prints a line, stop the bridge first (the `tripo-blender` skill shows how). Don't start it while a helper runs.
2. **Make the helper's own clone:** `tools/helpers/clone.sh JOB`. It makes `~/Code/nerdy-games/.helpers/JOB` on branch `helper/JOB` from this repo's HEAD, with its own copy of `node_modules`. Commit first, because the clone holds only what's committed. No git hooks run in a clone (its `core.hooksPath` is `/dev/null`); the checks run when its work is merged and pushed (After a run, step 3). If `node_modules` holds a link that leads out of it, or to nothing (`npm link` makes such links), `clone.sh` stops: a helper could change files outside its clone through it.
3. **Write the prompt** to `~/ai-runs/JOB/prompt.md`.
   - Start it with "You are a helper started by the lead Claude; nobody can answer questions."
   - Say the working folder, the files the helper owns (and that it touches no others), what "done" means and how to check it, and "Reply with a short summary and the list of files you changed."
   - Tell an edit-only helper to use only its file tools: in edit-only modes nobody can approve a shell command, and Grok and Devin stop the whole run at the first refusal.
   - End it with: "Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself."
4. **Never have a helper write a file named `claude.md`, in any mix of capitals.** This Mac's disk ignores case, so it is `CLAUDE.md`, and every Claude that works in that folder loads it as instructions.

## The commands

In zsh, set `N=/Users/tony.guillaro/.local/bin/nerdy; J=~/ai-runs/JOB; D=~/Code/nerdy-games/.helpers/JOB` and `mkdir -p $J`. Each command runs one job in the clone, at the tool's top model and level. For a long job, run it with `nohup ... &` and save its PID (the roster shows how).

**Codex** (edits and commands inside the clone, in Codex's own sandbox):

```zsh
OFF=("${(@f)$(tools/helpers/codex-off.py)}") || exit 1
$N ai-accounts codex 1 exec -m gpt-6-astra -c model_reasoning_effort=ultra "${OFF[@]}" -C $D -s workspace-write --skip-git-repo-check -o $J/out.md --json - < $J/prompt.md > $J/log 2>&1
```

**Claude** (edits only; account 1 shares the lead's own limits):

```zsh
cd $D && ENABLE_CLAUDEAI_MCP_SERVERS=false $N ai-accounts claude 1 -p "$(cat $J/prompt.md)" --model claude-opus-5-5 --effort max --permission-mode acceptEdits --strict-mcp-config --disable-slash-commands --disallowedTools "Artifact ArtifactComments ArtifactData PushNotification RemoteTrigger SendMessage ListAgents CronCreate CronDelete CronList ScheduleWakeup DesignSync Workflow" --output-format stream-json --verbose < /dev/null > $J/log 2>&1
```

**Gemini** (edits only):

```zsh
cd $D && $N ai-accounts gemini 1 -p "$(cat $J/prompt.md)" --model gemini-4-argon-high --mode accept-edits --output-format json < /dev/null > $J/out.json 2> $J/err
```

**Grok** (edits only, inside the clone):

```zsh
GROK_CLAUDE_MCPS_ENABLED=false GROK_CURSOR_MCPS_ENABLED=false GROK_CLAUDE_SKILLS_ENABLED=false GROK_CLAUDE_HOOKS_ENABLED=false $N ai-accounts grok 1 --prompt-file $J/prompt.md --model grok-4.7 --effort xhigh --cwd $D --permission-mode acceptEdits --allow "Write($D/**)" --allow "Edit($D/**)" --output-format json < /dev/null > $J/out.json 2> $J/err
```

**Devin** (edits only; the clone's `.devin/config.json` keeps other tools' connectors out):

```zsh
cd $D && $N ai-accounts devin 1 -p "$(cat $J/prompt.md)" --model claude-opus-5-5-max --permission-mode accept-edits --respect-workspace-trust false --export $J/out.md < /dev/null > $J/log 2>&1
```

**Kimi** runs every command without asking, so it runs only inside the studio's sandbox: `tools/sandbox/run.sh $D STATE_DIR -- ~/.kimi-code/bin/kimi -p "$(cat $J/prompt.md)" -m kimi-code/k3.1-pro --output-format stream-json`. The top of `run.sh` explains each part. After the run, check that Kimi's newest log says `thinkingEffort=max`.

Reviews that change nothing use the read-only forms in the roster (Codex `-s read-only`, Gemini `--mode plan`, Grok `--permission-mode plan`), with the same connector switches. Grok's plan mode can't open web pages unless the command adds `--allow Fetch`, so add it for web research.

## Build and test runs (tested 2026-10-26)

For jobs where a helper installs packages, builds and tests in a browser, such as the M1 builders. Each command below was tested in its own clone with the same small job: install Vite, build a page that checks WebGPU, and pass a Playwright test of its title. Codex also tried a Unity 6.6 web build, and Kimi a Godot 4.7.2 web export (`docs/test-results.md`; the runs are in `~/ai-runs/cmdtest-*`). Give each helper its own port range and name it in the prompt. Playwright's `webServer` should use that port, with `strictPort` and `reuseExistingServer: false`.

**Claude: works.** In auto mode its own checker approves each command, so nothing waits for a person:

```zsh
cd $D && PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" ENABLE_CLAUDEAI_MCP_SERVERS=false $N ai-accounts claude 1 -p "$(cat $J/prompt.md)" --model claude-opus-5-5 --effort max --permission-mode auto --strict-mcp-config --disable-slash-commands --disallowedTools "Artifact ArtifactComments ArtifactData PushNotification RemoteTrigger SendMessage ListAgents CronCreate CronDelete CronList ScheduleWakeup DesignSync Workflow" --output-format stream-json --verbose < /dev/null > $J/log 2>&1
```

- It runs code it writes (npm scripts, test configs, its own probe scripts) with the user's rights and nobody approving. Check the Blender bridge before every run.
- Unless told otherwise, it keeps throwaway scripts in its Claude Code scratchpad (`/private/tmp/claude-502/...`). Tell it to keep them in its own folder in the clone.
- Playwright's headless shell needs `--enable-gpu` or `--use-angle=metal` to get the real GPU (Apple `metal-3`). With `--enable-unsafe-webgpu` alone it gets only SwiftShader, which fails.

**Devin: works, with care.**

```zsh
(cd $D && nohup $N ai-accounts devin 1 -p "$(cat $J/prompt.md)" --model claude-opus-5-5-max --permission-mode smart --respect-workspace-trust false --export $J/out.md < /dev/null > $J/log 2>&1 & echo $! > $J/pid)
```

- Smart mode won't install packages. Run `npm install` in the clone before the run, and say in the brief what is installed.
- Its safety check is a fast remote model with a 5-second limit. When the check is slow, Devin falls back to asking, nobody can answer, and the run ends with "rejected a tool call that requires confirmation", even for a harmless command it allows at other times. Re-run such a run.
- Its service can stall. Stop a run whose log hasn't grown in 12 minutes (`pkill -P PID; kill PID`) and re-run it.
- Commands its check approves run with Devin's own sandbox off ("sandboxing disabled"), so check the Blender bridge before every run.
- It spent 8 to 10 minutes reading `node_modules` before its first edit. Tell it not to.
- For a long job, start it through `tools/helpers/devin-loop.py JOB_DIR CLONE` instead (run it with `/opt/homebrew/bin/python3 -I`, under `nohup`, from this repo). After a refused command or a stall, it resumes the same Devin session with the refused command and the rules in `JOB_DIR/resume-note.md`, so finished work isn't redone. `JOB_DIR/loop.log` gets one line per event, and its last line starts DONE, GAVE-UP or FAILED. On 2026-11-01 it carried the motion proof (1 h 35 min) past one refused Blender command to the end.
  - A run counts as stalled after 30 minutes with no file change, no log growth and no Blender working (`--stall`). On 2026-11-02 the old 12-minute limit stopped a working run, probably while Devin wrote one long edit, before it had written the export that holds its session id. The wrapper now finds such a run's session through `devin list --format json` in the clone, and `--resume SESSION` carries on a session by its id (the list shows the ids). Runs number on from the last `log-N` in `JOB_DIR`.
- In smart mode, keep the brief's commands to one fixed command form (for Blender, the one in `tools/anim/README.md`) and a plain `date` or `ls`, with Devin's file tools for everything else. Its check refused `git status`, chained commands, redirection and `bash` of a script it had just written.

**Codex: edits and builds, but can't start a browser or Unity.** Codex's own sandbox, with network on:

```zsh
OFF=("${(@f)$(tools/helpers/codex-off.py)}") || exit 1
$N ai-accounts codex 1 exec -m gpt-6-astra -c model_reasoning_effort=ultra "${OFF[@]}" -C $D -s workspace-write -c sandbox_workspace_write.network_access=true --skip-git-repo-check -o $J/out.md --json - < $J/prompt.md > $J/log 2>&1
```

- npm can't write its usual cache (`~/.npm`) there. Tell Codex to run npm with `--cache` pointing at a git-ignored folder in the clone.
- Builds work. Browsers don't start: Chromium must register a macOS (Mach) service, which Codex's built-in sandbox never allows ("bootstrap_check_in ... Permission denied (1100)").
- Unity 6.6 doesn't start at all: its asset database needs a 1 GB shared-memory block, which the sandbox refuses (exit 134, "Failed to initialise UDS client in the Editor"). Making Unity's cache and log folders writable didn't help, and no allowed switch adds either permission.
- So a Codex team's browser tests and Unity builds have to run outside its sandbox, by the lead or a runner the lead controls. Codex's modes that switch every check off stay off.

**Kimi: works for the web, on a software GPU only; Godot web exports work since the sandbox fix, and headless Blender works too.** Inside the studio sandbox, with its port range open:

```zsh
nohup ~/Code/nerdy-games/aetherwild/tools/sandbox/run.sh --ports 41200-41219 $D ~/.kimi-code -- ~/.kimi-code/bin/kimi -p "$(cat $J/prompt.md)" -m kimi-code/k3.1-pro --output-format stream-json < /dev/null > $J/log 2>&1 & echo $! > $J/pid
```

- Give `run.sh` by its full path, without `cd ... &&` in front: with it, the whole line goes to the background in a subshell, and `$!` is the subshell's PID. `pkill -P PID; kill PID` stops Kimi.
- npm, builds and Playwright work, but the browser gets only the SwiftShader software adapter (`--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader --enable-unsafe-swiftshader`); full Chromium with the real GPU aborts inside the sandbox. That's fine for checking that things work, not for speed.
- `vite preview` listens on `localhost` (IPv6), so tests use `http://localhost:PORT`, not `127.0.0.1`.
- Godot 4.7.2's web export saves `project.binary` in macOS's per-user temp folder (`/var/folders/.../T/`, which ignores `TMPDIR`), through a temporary file named `tmpproject.binary-` plus six random characters. The sandbox closes that folder, so the export used to exit 0 with an empty `project.binary` in its pack, and the game didn't start. Since 2026-10-26 `tools/sandbox/helper.sb.in` lets plain files whose names start with `tmpproject.binary` be made there (no links, no folders), and `run.sh` removes any link left under such a name after a run. A sandboxed export of the test project now starts in Chromium. The rule can't tell whose file it is, so don't export with Godot outside the sandbox while a sandboxed helper runs. If a real game's export logs another file it couldn't save there, add the narrowest rule for it the same way, with checks in `test.sh`.
- Export folders must be checked after every export: a Godot export can exit 0 even when part of it failed. Look for `ERROR:` lines in its output.
- Godot doesn't make the export folder: `mkdir -p` it first.
- Headless Blender 5.2.3 runs inside the studio sandbox: `PYTHONDONTWRITEBYTECODE=1 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python SCRIPT -- ARGS`. On 2026-11-01 Kimi built test scenes and ran the world checker this way 43 times, and every report came out. Blender prints a traceback from `addon_utils` at start, because the sandbox closes the user's add-on folder; it's harmless. On 2026-10-26 Blender 5.2 had aborted at start there (Abort trap 6, found by the side chat), and the cause was never pinned down: if that comes back, Blender work goes to a helper outside the sandbox. For long build-and-test loops in Blender, Kimi here beats Devin, whose smart mode ends a run at its first refused command.

## What a helper does when an action needs approval

Nobody is there to approve anything in these runs.

| Helper | In the modes above |
|---|---|
| Claude | Refuses that one action and carries on. Its built-in read-only commands (such as `ls`, `git log` and `git status`) still run |
| Codex | Runs commands inside its sandbox in the clone, so nothing needs approval |
| Gemini | Edits. A command is refused, and the run then ends with an empty answer (seen in `--mode plan` on 2026-10-27, when a review prompt invited it to run a YAML check, and on 2026-11-01, when a code review's prompt didn't mention commands at all), so its review prompts say outright to read files only and never to run a command |
| Grok | The whole run stops ("cancelled"), even for writing a new file, unless an `--allow` rule covers it: hence the two rules for its folder |
| Devin | The first refused action ends the run. In smart mode on one job (2026-11-01) it refused a chained `git config` read, `bash` of a script it had just written, and a Blender call with `> log 2>&1; echo "exit $?"`, ending three runs |
| Kimi | Never asks: it runs everything, inside the sandbox |

## The connectors each helper would load without its switches (checked 2026-10-26)

| Helper | What it would load | The switch |
|---|---|---|
| Codex | 8 MCP servers (Atlassian, Netlify, Rootly, PostHog, eng-mcp-server, node_repl, computer use's and the Codex app's) and 45 plugins, among them Gmail, Outlook mail and calendar, Google Drive, Calendar and Contacts, GitHub, Vercel, Figma, Lovable, Finances, Sites and Pages | `tools/helpers/codex-off.py`: Codex's own `--disable plugins` and `--disable remote_plugin` switches, plus one `-c` switch per MCP server. It then asks Codex with those switches and refuses to print them if anything is still on |
| Claude | The lead's own connectors, the user's skills and plugins | `ENABLE_CLAUDEAI_MCP_SERVERS=false`, `--strict-mcp-config` and `--disable-slash-commands`: no MCP servers and no skills. The user's plugins still load, but their MCP servers don't start |
| Grok | Claude's settings: 8 MCP servers from `~/.claude.json` (Atlassian, PostHog, Netlify, eng-mcp-server, Rootly, GitHub, Tripo, Blender), Claude's skills and hooks | The `GROK_CLAUDE_*` and `GROK_CURSOR_MCPS_ENABLED` settings, for one run |
| Devin | Claude's settings too: Netlify, Blender, Tripo, Atlassian and Rootly from `~/.claude.json`, plus Claude's rule files and skills | `.devin/config.json` in the clone (`read_config_from`, every source off), which `clone.sh` writes and keeps out of git |
| Gemini, Kimi | None | — |

None of these switches changes a helper app's own settings: they last one run, or live in the helper's clone.

Other tools that reach outside a run:
- Claude: Artifact (publishes a page), PushNotification (the user's phone), RemoteTrigger (cloud routines), SendMessage and ListAgents (other Claude sessions on this Mac), the scheduling tools, DesignSync and Workflow. The `--disallowedTools` list above blocks them.
- Grok: `send_feedback` (sends to xAI), its scheduler and its image and video tools. Not blocked yet; its tool names for `--disallowed-tools` are untested.
- Gemini: `send_message` and `schedule`. Not blocked yet.

## After a run

1. `git -C $D status --short --untracked-files=all` and `git -C $D diff`: only the files the brief named have changed.
2. Read the answer, check its claims yourself and run the tests. A helper's "done" counts only after that.
3. To merge (helpers never push):
   - If the helper didn't commit, commit its work in the clone yourself: `git -C $D add -A && git -C $D commit -m "JOB: what it did"`. No hooks run in the clone.
   - In the main repo: `git fetch $D helper/JOB && git merge --squash FETCH_HEAD`. Review `git diff --cached`, run the tests, then `git commit`. The commit check runs on that commit, and none of the helper's in-between commits enter `main`'s history.
   - Never fast-forward or plain-merge a helper branch. A fast-forward makes no commit, so no commit check runs. A plain merge stops at the `pre-merge-commit` hook, because git doesn't tell that hook which commits it merges; `git commit` then finishes it, and the commit check covers every commit it brings in, but the helper's history still enters `main`. The push check scans every pushed commit either way, as the last net (`precommit.py --test` covers all three).
   - Untested: files a helper adds that match Git LFS's patterns (`.gitattributes`; none yet) reach the main repo only as pointers, because their contents stay in the clone's own LFS store. The commit check then blocks the squash commit, since it can't check contents that aren't here. Copy such files across by hand, or try `git lfs fetch` from the clone, before merging.
4. Once the work is merged or dropped, delete the clone: `rm -rf $D`.
