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

Reviews that change nothing use the read-only forms in the roster (Codex `-s read-only`, Gemini `--mode plan`, Grok `--permission-mode plan`), with the same connector switches.

## What a helper does when an action needs approval

Nobody is there to approve anything in these runs.

| Helper | In the modes above |
|---|---|
| Claude | Refuses that one action and carries on. Its built-in read-only commands (such as `ls`, `git log` and `git status`) still run |
| Codex | Runs commands inside its sandbox in the clone, so nothing needs approval |
| Gemini | Edits; a command would need approval (not seen yet) |
| Grok | The whole run stops ("cancelled"), even for writing a new file, unless an `--allow` rule covers it: hence the two rules for its folder |
| Devin | The first refused action ends the run |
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
