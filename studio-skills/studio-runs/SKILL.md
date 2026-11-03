---
name: studio-runs
description: Run, pace and restart long multi-agent Workflow runs on a Claude account without losing finished work. Use whenever a workflow will run for hours or with many agents, when a usage limit has stopped runs and they need restarting, before editing the script of a workflow that has already run (what a resume reuses and what it redoes), when Claude's usage has to be paced across several runs, when switching a running workflow to a few-at-a-time script, when setting up a watcher or automatic restarts, or when checking what long runs are doing. Includes status, watcher, journal and resume-check scripts.
---

# Studio runs

Long workflow runs (many agents, hours of work) stop when the account hits a usage limit, and a careless restart redoes finished work. This skill keeps them going without waste. The studio's rules still apply (`~/Code/nerdy-games/CLAUDE.md`): what gets used or spent is the user's call, so pace to the number the user approved.

The scripts are in `scripts/` next to this file. Run them with `/opt/homebrew/bin/python3 -I`.

## How resume really works

Seen in the journals on 2026-10-30 and 2026-11-01:

- `Workflow({scriptPath, resumeFromRunId})` replays from cache only the longest unchanged prefix of agent() calls. The first call that changed, failed or never finished runs live, and so does every call after it, even ones that had finished. (The tool's own description says only edited calls re-run; the journals show otherwise.)
- A call's cache key depends on its prompt, its options and its place inside its parallel() group. Regrouping a step that already ran (for example, turning `parallel(items.map(...))` into a few-at-a-time loop) gives every item except the first a new key, so finished work runs again.
- A later call's key also changes when an earlier call's result changes, even if its own prompt didn't: on 2026-11-03, after a resume finished calls that a usage limit had failed, the calls after them (polish: Champ and polish: Boing, critic: motion r1) had new keys with unchanged prompts. So a run resumed more than once holds old keys for the same step. A key with a 'failed' line and a later 'result' line is reused (critic: asset r1, 2026-11-03).
- journal.py judges each step by its latest version: a call that didn't finish and whose label comes back later under a new key is superseded. Before 2026-11-03 it counted only a later finished call, so it warned that the Kit harness and Tassel resumes would redo finished calls; both resumes started only the cut-off call (checked with newstarts.py). When unsure, run newstarts.py in the background before the resume and stop the run at once if a finished step starts.
- Only the thread that started a run can resume it. Stop it first (TaskStop), then resume.
- A usage limit records 'failed' for the agents in flight. TaskStop records nothing, so those agents keep a 'started' line with no end.
- The run's journal is `~/.claude/projects/<project>/<session>/subagents/workflows/<runId>/journal.jsonl`: one JSON line per started, result or failed event, with the call's key, label and agentId. The script each invocation used is saved in `<session>/workflows/scripts/`.

Before any resume, run `scripts/journal.py <run dir>`. It lists the calls in order and says which finished calls a resume would redo.

If a resume would redo finished calls and that costs credits (Tripo models, images) or hours, write a continuation script instead. Copy the script, replace each finished call after the cut with its saved result as a constant (from the journal's 'result' line), keep the unfinished calls as they were, and start it as a new run. Aetherwild's Gearlings did this on 2026-10-31 to keep ten finished Tripo models.

## Pacing

- Count every Claude helper across all runs, the side chats' runs included: status.py prints the total, and a peer session's journals are in its own session folder. On 2026-10-31, twenty Claude agents at once used a 5-hour window in about three hours.
- Pace to the number the user approved. On 2026-11-01 the user said yes to about six Claude helpers at once across all runs, most important work first. In the same answer, Grok, Kimi, Gemini and Codex took the checks and research, Devin took building jobs, and Claude kept the visual work and every final check. Other companies' AIs don't use Claude's room (the `ai-team` skill runs them).
- In a workflow script, pace only steps that haven't run yet, and keep the exact original form (prompt, options and grouping) for everything that already ran. Save a copy of the script before editing.

  ```js
  const inChunks = async (items, n, fn) => { const out = []; for (let i = 0; i < items.length; i += n) out.push(...await parallel(items.slice(i, i + n).map(x => () => fn(x)))); return out }
  // A review loop whose round 2 already ran keeps round 2's form and paces round 3 on:
  reviews = await (round + 1 >= 3 ? inChunks(LENSES, 2, l => agent(PROMPT, OPTS)) : parallel(LENSES.map(l => () => agent(PROMPT, OPTS))))
  ```

## Switching a running workflow to its paced script

A running workflow keeps the script it started with. To pace its next rounds:

1. Edit its script on disk (unstarted rounds only) and check that it still parses:
   `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node -e "const fs=require('fs'),vm=require('vm');let s=fs.readFileSync(process.argv[1],'utf8').replace(/^export const meta/m,'const meta');new vm.Script('(async function(){'+s+'\n})');" SCRIPT.js`
2. List the run in a runs.json (the format is in status.py's header) with `swap`, a regex for the label of the first paced step, and `"swapped": false`.
3. Run `scripts/watch.py RUNS_JSON` in the background. It prints `SWAP <name>` when that step starts.
4. On SWAP:
   - TaskStop the run's task.
   - Add the agent ids of its in-flight calls (journal.py shows them as 'started') to the entry's `stopped_agents`.
   - Start `scripts/newstarts.py JOURNAL <its current line count>` in the background.
   - Resume with `Workflow({scriptPath, resumeFromRunId})`.
5. Check newstarts' output. Only the step that was cut off may start, now paced. If an earlier step starts (a finished critic, a fix round), stop the run at once and fix the script: its grouping changed.
6. Put the new task id and `"swapped": true` in runs.json, and restart watch.py if any entry still has to switch.

## Status and automatic restart

- `scripts/status.py RUNS_JSON` prints one line per run: WORKING, STOPPED-AFTER-FAILURE (a limit or an error stopped it) or IDLE-OR-DONE, with live agents, the last three steps and how old the journal is, then the total working. `nerdy ai-accounts status claude` doesn't measure Claude's room: it showed 100% right after a limit.
- Peer sessions' runs stop at limits too, and they stay stopped until that session restarts them. After a limit, check their journals and tell the session.
- A run that has to wait for a free slot goes into runs.json with `"queued": N` (lower starts first) and `"script"`, and no `run` or `task` yet; status.py prints it as QUEUED and counts no helper. The restart check starts the lowest number with `Workflow({scriptPath})` once the working total is under the agreed pace, then writes the new run and task ids into its entry and removes `queued`.
- Automatic restart: a CronCreate job in the thread that owns the runs, for example every 30 minutes. It lasts only for that thread's session and ends after 7 days, so renew it. A prompt that worked:

  > Scheduled check (automatic restart; the user said yes to it on DATE). Run `/opt/homebrew/bin/python3 -I ~/.claude/skills/studio-runs/scripts/status.py RUNS_JSON`. If a run has stopped because a usage limit cut it off (its task notification says "hit your ... limit", or status shows STOPPED-AFTER-FAILURE with no notification of a normal finish) and Claude has room again, check what a resume would redo with journal.py, then restart it with Workflow({scriptPath, resumeFromRunId}) from that entry, or with a continuation script if finished paid work would be redone. Write the new task id into runs.json and restart watch.py in the background if any entry still has swapped false. If nothing stopped, end the turn with one short line.

## Pausing everything

When the user says to pause (done on 2026-11-02 and 2026-11-03, about 15 minutes each):

1. Delete the restart cron first (CronDelete), so a check can't restart what you stop, and check every fork of the thread for a copy (see Pitfalls).
2. Stop the background waiters, then each run's task with TaskStop. journal.py then shows each run's cut-off step as 'started' with no end: add those agent ids to the entry's `stopped_agents`, and a `paused` field.
3. Look with `ps` for jobs the stopped agents started in the background (see Pitfalls), and for sandboxed helpers' Blender jobs, and stop each whole process tree.
4. Write a note for each cut-off agent from its transcript (the files it changed, its last commands and messages), and put a note on that step's prompt; a critic that wrote nothing needs none. Copy anything the agents keep in the session's scratchpad somewhere lasting, because macOS can clear it.
5. Write a checklist for resuming (what stopped where, the order, the exact commands), commit the project's state file, and back up unfinished work the way the project does.

To resume: journal.py and newstarts.py for each run, as after a limit, then recreate the cron.

## Pitfalls

- Foreground `sleep` is blocked in Claude Code. Wait with a background command that exits when the condition holds (watch.py, newstarts.py), or with Monitor (30 minutes at most).
- The Bash safety check can refuse a command it can't read, such as one with zsh-only syntax like `${(@f)$(...)}` spread over several lines. Split it, or have Python write a small launcher script with `shlex.quote` and run that.
- Workflow scripts can't call `Date.now()`, `Math.random()` or `new Date()`. Pass timestamps in through `args`.
- A workflow runs at most min(16, CPUs − 2) agents at once; extra calls queue.
- journal.py orders calls by when they first started, across every version of the script, so a call that only an older version made (one stopped while switching scripts, in `stopped_agents`) can show as the cut although the current script never makes it. On 2026-11-01 it flagged the export run that way, and the resume redid nothing. Settle such a flag with newstarts.py during the resume: the first new start must be the step that was cut off.
- An agent that a limit cuts off after hours of work leaves it in its scratch folder. Before resuming, read its transcript (`agent-<id>.jsonl` in the run's folder: its own narration and the files it wrote), and add a note to that step's prompt, only for that round, saying where the partial work is. On 2026-11-01 the feet fix had worked 3.6 hours in `fix-1/` without copying anything into the repo.
- TaskStop and usage limits end an agent, not the background jobs it started (`nohup`, `&`, a test sequence). On 2026-11-03 the kit harness's end-to-end check kept running after the 03:42 limit, and its Chrome run sequence after the pause, each until the lead stopped it. After any stop, look for them with `ps` and stop each whole process tree, so they don't run on and write half a result.
- A session forked from the thread that owns a CronCreate job gets its own copy of the job (same id), which keeps firing after the owner deletes its job (seen 2026-11-02). When pausing or deleting a cron, run CronList in every fork too and delete the copy there. A fork made before the job existed has no copy.
