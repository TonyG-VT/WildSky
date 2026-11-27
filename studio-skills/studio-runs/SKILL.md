---
name: studio-runs
description: Run, restart and report on long multi-agent runs without losing finished work, on the Anthropic API key with the studio's runner (wfrun.mjs, started detached by keyrun.py; many jobs at once, live notes, restarts that take over running jobs, updates with the key's spend) or in the app's Workflow tool on a Claude account (resume, pacing, usage limits). Use whenever a run will last hours or use many agents; when splitting a build into lanes that don't overlap, merging them and running check-and-fix rounds; when writing the prompt every build job gets; when the plan changes while jobs run; when a usage limit stopped runs; before editing a script that already ran; when an update with the spend is due; or when checking on long runs. Has the runner, launcher, watchers, status, gate-queue and resume-check scripts, and a self-test.
---

# Studio runs

Long runs (many agents, hours of work) get cut off, by a usage limit, a restart, or a job that ends too early, and a careless restart redoes finished work. This skill keeps them going without waste, two ways:

- **On the Anthropic key** (`scripts/wfrun.mjs`): every agent() call is a headless `claude -p` job billed to the key. No account limits; the cost is dollars, logged per job. Riverheart's builds ran this way from 2026-11-24: 82 jobs finished and none failed across its first 12 runs (counted 2026-11-26 16:00), and 101 across 18 runs (counted from their journals 2026-11-27 00:50).
- **In the app's Workflow tool**, on a Claude account: usage limits stop runs, and a resume replays only the unchanged start of the script (the second half of this file).

Which way a game's runs go, on which models, and what they spend, is the user's call. Their words are in `~/Code/nerdy-games/CLAUDE.md`. For Riverheart: all building on the key, the app account only for the lead's own thread, a Fable job on the key only after the user has heard what it is and why it needs Fable and said yes, and the key's spend in every update. If a game's words don't settle it, ask the user, with a recommendation.

Scripts are in `scripts/`. Python: `/opt/homebrew/bin/python3 -I`. Node: `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node`. After changing any key-run script, run `scripts/selftest.py`: it tests them with a fake claude and a fake key, so no AI runs and nothing is spent.

For a build split into many jobs, also read:
- `references/job-template.md`: the order of a job's prompt, the rules every job gets, the answer schemas (OUT, FIXES) and the build checklist.
- `references/build-loop.md`: owners and lanes, what starts first, merges and the build job, check-and-fix rounds, and changing the plan while the run goes on.

How to check a build is the `build-checks` skill.

## Runs on the Anthropic key

### What the runner does

`wfrun.mjs` runs an app-style Workflow script (`agent`, `parallel`, `pipeline`, `phase`, `log`, `args`) outside the app. It adds `waitFiles([paths], 'YYYY-MM-DDTHH:MM:SS')`, which waits in the runner (checking every 60 s, holding no job slot, costing nothing) until every file exists or that time comes, and returns the ones still missing.

- Each `agent(prompt, {label, model, effort, schema})` becomes `claude -p --model <id> --effort <effort, default max> --permission-mode bypassPermissions --output-format json [--json-schema ...]`, run in `--cwd`. Use the studio folder, so its safety guard and CLAUDE.md apply as they do in the app.
- The prompt goes in on stdin and is kept in `OUT/prompts/<label>.md`. The answer goes to `OUT/raw/<label>.<attempt>.json`: a file, not a pipe, so a new runner can take a running job over.
- The result is the job's structured output, else JSON found in its text, else `{summary, problems}`.
- A finished label goes into `OUT/journal.jsonl` and never runs again. Labels are the only key: a finished job whose prompt changes is not rerun (`--redo label,...` forces it).
- Up to 3 attempts, waiting 2 and then 4 minutes. An answer about the key's billing stops that job with `STOP`.
- One line per attempt in `--spend-log`: `{time, runner, out, label, model, usd, error}`, with usd from claude's `total_cost_usd`. Keep one log per project.
- `--live-notes NOTES.json` (`{"*": "for every later job", "<label>": "for that job"}`) is read each time a job starts and added to the end of its prompt under "NOTES FROM THE LEAD".
- It refuses to start without `ANTHROPIC_API_KEY`, because `claude -p` would otherwise quietly run on the app's sign-in.
- Models: `fable`, `opus`, `sonnet`, `haiku` or a full id; `--model label=opus,...` overrides single calls. `--max N` jobs at once (default 8). `--args ARGS.json` reaches the script as `args`.

### Steps

1. **Write the run script.** Give every call a label that is unique and stays the same for the life of the run. Put every dependency in the script (`.then`, `Promise.all`, `waitFiles`), never in a job's prompt (Pitfall 2). Write each prompt from `references/job-template.md`.
2. **Show the user the job words first.** Riverheart's user asked for this: "I need to know what you're going to tell the other agents based off the intent, so I know it's correct" (2026-11-25), and, before Fable runs on the key, "I need to know what you are running on it and if it really needs Fable or not" (2026-11-24). Keep the words in one JSON file the script is made from, so what they saw is what goes out (`references/build-loop.md` part 5).
3. **Dry-run it:** `node scripts/wfrun.mjs --dry --script S.js --out /private/tmp/<name>-dry/out`. It prints `WOULD RUN <label> on <model>` for each call and `WOULD WAIT for <file> (until <time>)` for each wait. For a run that has already started, dry-run on a copy of its journal (Pitfall 17).
4. **Start it detached:**

   ```
   /opt/homebrew/bin/python3 -I scripts/keyrun.py start --out OUT --script S.js \
     --spend-log LOG --cwd ~/Code/nerdy-games --max N --live-notes NOTES.json
   ```

   It reads the key inside the one shell command that starts the runner (from the Keychain item `anthropic-api-key`; `--key-cmd` changes that), so the key is never printed or put on a command line, and the run goes on when the app or the thread closes. Output goes to `OUT/run.log`; `OUT/keyrun.json` keeps the start options for restarts. Riverheart's build ran with `--max 12`, and its one-job side runs with 2.
   A run that must wait for another run's job: `keyrun.py after LABEL --after-journal OTHER_OUT/journal.jsonl` followed by the start options. A detached waiter starts it once LABEL is finished there.
5. **Watch it:** run `scripts/jobwatch.py OUT [LINES]` in the background. It exits on the first new journal line (`done` or `FAILED <label>`), a `STOP` or script error in run.log, the run's end, or the runner gone, and prints `LINES n`: start it again with that n.
6. **Update the user.** `scripts/keystatus.py --out OUT --spend-log LOG --media <folder> ...` prints whether the runner is alive; the running, finished and failed jobs; what finished since the last update, with each summary; the spend since the last update and in all, by model; and the new pictures, films and sound files (told apart by content, so copies aren't sent twice). Send those files and a short plain update, then run it again with `--mark`. On first use run it with `--seed`, so old files aren't sent. Riverheart's user asked for "AN UPDATE EVERY HOUR", "if there are results to be shown, DONT HIDE THEM SHOW ME AS THEY COME IN" and "I just need an update of the spend" (2026-11-24), so its lead ran this from an hourly cron (`7 * * * *`) in the lead's thread, which also restarted the runner with adopt if it was gone and started jobwatch again if it had died.
7. **When a job finishes, check that it really did:** its done file exists, its summary doesn't start with "Not finished" (the runner saves such an answer as done: Pitfall 3), the commit it names is on its branch, and its notes end with the "Know-how" part every job is asked for (`references/job-template.md`), so the skills job can fold it in.
8. **Change notes or the plan while it runs.**
   - A note for jobs that haven't started yet: edit the live notes atomically (write a temporary file, check it loads with `json.load`, keep a dated backup of the old one, then `os.replace`). Riverheart's lead kept 14 dated backups on 2026-11-26. A running job never sees a new note (Pitfall 5).
   - A changed script: `references/build-loop.md` part 5 (a generator with an exact-once `swap()`, a dry run on a copy of the journal, then a restart).
9. **Restart the runner without stopping a job:** `keyrun.py restart --out OUT --why "what changed"`. It finds each running job by its stdout file in `OUT/raw`, and refuses if any is past attempt 1. It stops the runner (only processes with `wfrun.mjs` and that exact `--out`, never by name) and starts a new one with `--adopt`: running jobs are taken over, finished ones come from the journal, and only new labels start.
   To start some jobs again with new words, add `--kill label,...`. They are stopped after the runner, so nothing records a failure or retries, each with its whole process tree. Give each a restart note in the live notes first. Add `--free-port label=PORT:DIR` to free a job's port, which happens only if the listener's working folder is DIR (the job's worktree).
10. **A run in the app hits a limit:** `scripts/limitwatch.py RUN_DIR` exits when a Workflow run's agents hit a usage limit. It caught a real one once, the weekly Fable limit on 2026-11-24. `scripts/failover.py` can then carry the run's unfinished calls onto the key (see To try).

### Checks that prove it worked

- `scripts/selftest.py`: 10 tests (the runner, reuse and `--redo`, continue.mjs, start and restart with adopt, jobwatch, failover, limitwatch, keystatus, `--kill` with `--free-port`, the gate queue). All pass in about 20 s, and nothing is left running.
- First real use on a Mac: a two-call script at effort low (one call with a schema, one without) answers, and a job told to `git push --dry-run` to an outside repo comes back blocked by the studio guard. Riverheart's lead did both on 2026-11-24 at 18:45 (`~/ai-runs/riverheart/wfrun/selftest/`).
- Before every start or restart, the dry run says `saved` for every finished label, `WOULD RUN` only for the labels meant to run, and `WOULD WAIT` for each wait.
- After a restart, the newest part of `run.log` has `adopt <label> ... (pid N, started by an earlier wfrun)` for every job that was running, `saved` for every finished label and `start` only for new labels, and `OUT/keyrun.json` records the restart and its reason.
- Each update's spend matches the spend log, and says that jobs still running aren't in it yet.

### Pitfalls

1. **A headless job ends its whole job when it ends its turn**, even if it only meant to wait. Two Riverheart jobs answered "Not finished" because each ended its turn while a check ran in the background, and 8 of the 13 jobs started before 03:24 on 2026-11-25 ended a turn the same way and were only woken again by a background task. The fix is the first rule in `references/job-template.md`: all 33 jobs that finished after the lead's note of 03:24 ended in one go (counted 2026-11-26 16:00).
2. **A job told to wait for another job's file** gave up after its two-hour watch, and its part had to be joined in the next build (Riverheart's cinema job, 2026-11-25 03:50). Wait in the runner (`waitFiles`, `.then`).
3. **The runner saves a "Not finished" answer as done**, so it never reruns it. Read every summary (Step 7); finish such a job by hand or `--redo` it. One merge job had left main in the middle of a merge (MERGE_HEAD set). The lead committed the staged merge only because the gate had passed on that exact tree, merged the last lane, put a "LEAD UPDATE" at the top of the job's notes and wrote its done file (2026-11-25, 03:24 to 03:51).
4. **Stopping jobs before the runner**: the old runner logged `attempt 1 failed: exit 143` and would have started each job again two minutes later (2026-11-25 03:25). Stop the runner first; `keyrun.py restart --kill` does it in that order.
5. **A live note reaches only jobs that haven't started.** Taken-over jobs keep the prompt they started with: five lanes started at 01:05 never got the 03:24 note (2026-11-25). To change a running job, restart it with `--kill` and a restart note.
6. **status.json starts over at each restart**: `running.since` becomes the restart time, `done` lists only the new runner's finishes, and `usd` starts again from 0 (seen 2026-11-26 14:37). For history, use `journal.jsonl` and a job's first `start <label>` line in `run.log`.
7. **The spend is understated while jobs run**: a job is billed only when it ends (an 11-hour Fable job shows $0 until then), and a killed job records $0 or nothing (2026-11-25 03:25, 2026-11-26 14:37). Say so in the update. Anything else that writes to the spend log must stamp local time as `YYYY-MM-DD HH:MM:SS`: keystatus compares the stamps as text, so a line stamped in UTC (two of Riverheart's self-test lines, 2026-11-24) lands in the wrong hour.
8. **83-byte `.err` files** saying `[claude-code:unrecognized_model] {"model":"claude-fable-5-2",...}` come with every Fable job and are harmless: the job's `modelUsage` shows Fable did the work (19 of 55 raw files, 2026-11-26).
9. **Subagents inside a Fable job run on Opus**: one Fable job's 4 subagents cost $91.31 on Opus beside its $214.80 on Fable (2026-11-25).
10. **`num_turns` and `duration_ms` undercount**: a job woken by a background task reports only its last stretch (one that ran 5 h 41 min and cost $51.90 showed 4 turns and half a minute, 2026-11-25), and even a job that ended in one go showed 58.5 min for 80 min of wall time (2026-11-26). `total_cost_usd` covers the whole job; take times from `run.log`.
11. **Many jobs on one Mac slow each other's timing tests.** With 11 or 12 jobs the load reached 10 to 14 on this 18-core Mac, and two timing tests failed (40.4 ms against a 40 ms bar at load 14; a sound-timing test at 10.5), then passed at lower load (2026-11-25). Run a failed speed or timing check once more when `sysctl -n vm.loadavg` is under 8 before calling it slow; slow frames that come back at load 3 to 4 are real. No disk, git-lock or API rate-limit trouble was seen.
12. **A game tool's default port can be a lane's port**: Riverheart's perf probe defaulted to the stage lane's port, so merges had to pass another (2026-11-25). Check every tool's default against the port table.
13. **Docs drift while jobs run**: Riverheart's architecture file listed only some of the ports and said the gate took "about 10 seconds"; the full gate took about 5.5 minutes by Build 4 (2026-11-26). Time it and fix the file in the next build.
14. **Lanes started before what they depend on** build on stand-ins, and joining them costs: Riverheart's Build 2 took 4 h 50 min and 993 turns (2026-11-25). Start the parts others build on first (`references/build-loop.md` part 2).
15. **A long Fable lane holds up a round and commits late**: one fix lane ran 8 h 26 min; another made its first commit after 5 h 18 min and missed the next build (2026-11-25 and 26).
16. **jobwatch exits after every event and on every restart** (printing "RUN gone"): start it again with the printed LINES.
17. **A dry run on the live out folder rewrites its `status.json`.** Dry-run on a copy: `mkdir -p $S/out && cp OUT/journal.jsonl $S/out/`.
18. **An unreadable live-notes file** makes the runner start jobs with no notes at all ("live notes unreadable, none added"; read in the code, not seen happen). Write it atomically (Step 8).
19. **Labels are the only key**: a finished label's changed prompt is ignored, and two calls with one label share one result.
20. **The guard still blocks some commands under bypassPermissions**: 3 denials in 45 Riverheart jobs, such as `rm -f frames4/*` and an edit made with a python heredoc. The jobs found other ways.
21. **The lead committing to main while lanes branch from it** gives them different starting points (a docs commit at 14:28 after lanes branched at 14:26, 2026-11-26; harmless there, docs only). Commit to main between rounds.
22. **A commit's trailer doesn't say which model made it.** Riverheart's characters lane ran on Fable 5.2, and its commits say "Claude Opus 5.5" "because the team's rule gives that line" (`~/ai-runs/riverheart/wed/notes/monday-characters.md`, 2026-11-26). To know which model made a commit, read the run's `run.log` (`start <label> on <model>`) or the job's notes, not the trailer.

### What doesn't carry over from app runs

The second half of this file is about the app's Workflow tool. On the key:
- No prefix replay: results are reused by label, so regrouping calls or editing a finished prompt redoes nothing.
- Any process can restart the runner (no "only the thread that started it", no TaskStop): jobs stop when their processes are stopped.
- No 5-hour or weekly limits, and no restart-after-limit cron. Riverheart's hourly check only made sure the runner was alive.
- `--max` sets how many run at once, not the app's min(16, CPUs − 2). Riverheart ran up to 12 after its user said "RUN AS MANY AS NEEDED THAT DON'T OVER LAP EACH OTHER" (2026-11-24).
- `Date.now()` works in a wfrun script (but then the script won't run in the app).
- status.py, watch.py, journal.py and newstarts.py read the app's journals. For key runs, use `status.json`, `run.log`, `journal.jsonl`, jobwatch.py and keystatus.py.

Still true on the key: a stop doesn't end the background processes a job started (stop each whole process tree); a cut-off job's partial work needs a note for its next start; foreground `sleep` is blocked in the lead's thread; and a fork of the lead's thread gets its own copy of the thread's cron.

### Scripts for key runs

| Script | What it does | Proven |
|---|---|---|
| `wfrun.mjs` | The runner (above) | Riverheart's original: 82 jobs, 0 failed (2026-11-24 to 26); this copy: selftest |
| `keyrun.py` | `start` detached, `restart` with adopt (`--kill`, `--free-port`), `after LABEL`, `ps` | Made from Riverheart's start-demo.py, restart-demo.py, restart-layout.py and start-extra.py (8 restarts that took jobs over; one partial restart); this copy: selftest |
| `jobwatch.py` | Exits on each finished job or problem, for a background watch | Riverheart (2026-11-24 to 26); selftest |
| `keystatus.py` | The update's facts: runner, jobs, finishes, spend, new media | Made from Riverheart's hourly.py (run every hour from 2026-11-24); selftest |
| `gate_queue.py` | The full gate, one commit at a time, in its own copy, while the build merges (`references/build-loop.md` part 3) | Riverheart's Build 4: 16 of 16 green (2026-11-26); selftest |
| `limitwatch.py` | Exits when an app run's agents hit a usage limit | Caught the weekly Fable limit once (2026-11-24); selftest |
| `failover.py` | Moves an app run's unfinished calls onto the key after a limit | Selftest only (To try) |
| `continue.mjs` | Writes a continuation of an app Workflow script by label | Selftest only (To try) |
| `selftest.py` | Tests all of the above with a fake claude and a fake key | 10 of 10 pass (2026-11-26) |

### To try (not yet proven)

- **failover.py**: it watched one Riverheart run once (2026-11-24 22:03), and that run finished in the app first.
- **`--journal`**, to carry an app run's finished calls onto the key: only dry-run, on three of Riverheart's app journals.
- **continue.mjs**: made two continuations of Riverheart scripts; neither was started as a run. It reads only the app's journals.
- **A fix loop that stops when nothing is left**: it never did (98 findings, then 95, then 65).
- Ideas not in any script yet: flag answers that start "Not finished"; write a spend line for killed jobs; read each job's real start time from `run.log` in keystatus.

## Runs in the app's Workflow tool

### How resume really works

Seen in the journals on 2026-10-30 and 2026-11-01:

- `Workflow({scriptPath, resumeFromRunId})` replays from cache only the longest unchanged prefix of agent() calls. The first call that changed, failed or never finished runs live, and so does every call after it, even ones that had finished. (The tool's own description says only edited calls re-run; the journals show otherwise.)
- A call's cache key depends on its prompt, its options and its place inside its parallel() group. Regrouping a step that already ran (for example, turning `parallel(items.map(...))` into a few-at-a-time loop) gives every item except the first a new key, so finished work runs again.
- A later call's key also changes when an earlier call's result changes, even if its own prompt didn't: on 2026-11-03, after a resume finished calls that a usage limit had failed, the calls after them (polish: Champ and polish: Boing, critic: motion r1) had new keys with unchanged prompts. So a run resumed more than once holds old keys for the same step. A key with a 'failed' line and a later 'result' line is reused (critic: asset r1, 2026-11-03).
- journal.py judges each step by its latest version: a call that didn't finish and whose label comes back later under a new key is superseded. Before 2026-11-03 it counted only a later finished call, so it warned that the Kit harness and Tassel resumes would redo finished calls; both resumes started only the cut-off call (checked with newstarts.py). When unsure, run newstarts.py in the background before the resume and stop the run at once if a finished step starts.
- Only the thread that started a run can resume it. Stop it first (TaskStop), then resume.
- A usage limit records 'failed' for the agents in flight. TaskStop records nothing, so those agents keep a 'started' line with no end.
- Seen 2026-11-13 (Hey Doodle build): a 5-hour limit recorded no 'failed' line. The agents in flight ended with the text "You've hit your 5-hour limit · resets 7:50am", the runs kept their task ids and kept waiting, and at the reset each workflow started every cut-off call again by itself, under the same key with a new agentId, from the start of that step and with no note of the partial work. Nothing needed a resume. The restart cron's prompts queued during the limit and arrived together after it. To see which steps started twice, list each label's 'started' lines in the journal.
- The run's journal is `~/.claude/projects/<project>/<session>/subagents/workflows/<runId>/journal.jsonl`: one JSON line per started, result or failed event, with the call's key, label and agentId. The script each invocation used is saved in `<session>/workflows/scripts/`.

Before any resume, run `scripts/journal.py <run dir>`. It lists the calls in order and says which finished calls a resume would redo.

If a resume would redo finished calls and that costs credits (Tripo models, images) or hours, write a continuation script instead. Copy the script, replace each finished call after the cut with its saved result as a constant (from the journal's 'result' line), keep the unfinished calls as they were, and start it as a new run. Aetherwild's Gearlings did this on 2026-10-31 to keep ten finished Tripo models.

### Pacing

- Count every Claude helper across all runs, the side chats' runs included: status.py prints the total, and a peer session's journals are in its own session folder. On 2026-10-31, twenty Claude agents at once used a 5-hour window in about three hours.
- Pace to the number the user approved. On 2026-11-01 the user said yes to about six Claude helpers at once across all runs, most important work first. In the same answer, Grok, Kimi, Gemini and Codex took the checks and research, Devin took building jobs, and Claude kept the visual work and every final check. Other companies' AIs don't use Claude's room (the `ai-team` skill runs them).
- In a workflow script, pace only steps that haven't run yet, and keep the exact original form (prompt, options and grouping) for everything that already ran. Save a copy of the script before editing.

  ```js
  const inChunks = async (items, n, fn) => { const out = []; for (let i = 0; i < items.length; i += n) out.push(...await parallel(items.slice(i, i + n).map(x => () => fn(x)))); return out }
  // A review loop whose round 2 already ran keeps round 2's form and paces round 3 on:
  reviews = await (round + 1 >= 3 ? inChunks(LENSES, 2, l => agent(PROMPT, OPTS)) : parallel(LENSES.map(l => () => agent(PROMPT, OPTS))))
  ```

### Switching a running workflow to its paced script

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

### Status and automatic restart

- `scripts/status.py RUNS_JSON` prints one line per run: WORKING, STOPPED-AFTER-FAILURE (a limit or an error stopped it) or IDLE-OR-DONE, with live agents, the last three steps and how old the journal is, then the total working. `nerdy ai-accounts status claude` doesn't measure Claude's room: it showed 100% right after a limit.
- Peer sessions' runs stop at limits too, and they stay stopped until that session restarts them. After a limit, check their journals and tell the session.
- A run that has to wait for a free slot goes into runs.json with `"queued": N` (lower starts first) and `"script"`, and no `run` or `task` yet; status.py prints it as QUEUED and counts no helper. The restart check starts the lowest number with `Workflow({scriptPath})` once the working total is under the agreed pace, then writes the new run and task ids into its entry and removes `queued`.
- Automatic restart: a CronCreate job in the thread that owns the runs, for example every 30 minutes. It lasts only for that thread's session and ends after 7 days, so renew it. A prompt that worked:

  > Scheduled check (automatic restart; the user said yes to it on DATE). Run `/opt/homebrew/bin/python3 -I ~/.claude/skills/studio-runs/scripts/status.py RUNS_JSON`. If a run has stopped because a usage limit cut it off (its task notification says "hit your ... limit", or status shows STOPPED-AFTER-FAILURE with no notification of a normal finish) and Claude has room again, check what a resume would redo with journal.py, then restart it with Workflow({scriptPath, resumeFromRunId}) from that entry, or with a continuation script if finished paid work would be redone. Write the new task id into runs.json and restart watch.py in the background if any entry still has swapped false. If nothing stopped, end the turn with one short line.

### Pausing everything

When the user says to pause (done on 2026-11-02 and 2026-11-03, about 15 minutes each):

1. Delete the restart cron first (CronDelete), so a check can't restart what you stop, and check every fork of the thread for a copy (see Pitfalls).
2. Stop the background waiters, then each run's task with TaskStop. journal.py then shows each run's cut-off step as 'started' with no end: add those agent ids to the entry's `stopped_agents`, and a `paused` field.
3. Look with `ps` for jobs the stopped agents started in the background (see Pitfalls), and for sandboxed helpers' Blender jobs, and stop each whole process tree.
4. Write a note for each cut-off agent from its transcript (the files it changed, its last commands and messages), and put a note on that step's prompt; a critic that wrote nothing needs none. Copy anything the agents keep in the session's scratchpad somewhere lasting, because macOS can clear it.
5. Write a checklist for resuming (what stopped where, the order, the exact commands), commit the project's state file, and back up unfinished work the way the project does.

To resume: journal.py and newstarts.py for each run, as after a limit, then recreate the cron.

### Pitfalls in app runs

- Foreground `sleep` is blocked in Claude Code. Wait with a background command that exits when the condition holds (watch.py, newstarts.py), or with Monitor (30 minutes at most).
- The Bash safety check can refuse a command it can't read, such as one with zsh-only syntax like `${(@f)$(...)}` spread over several lines. Split it, or have Python write a small launcher script with `shlex.quote` and run that.
- Workflow scripts can't call `Date.now()`, `Math.random()` or `new Date()`. Pass timestamps in through `args`.
- A workflow runs at most min(16, CPUs − 2) agents at once; extra calls queue.
- journal.py orders calls by when they first started, across every version of the script, so a call that only an older version made (one stopped while switching scripts, in `stopped_agents`) can show as the cut although the current script never makes it. On 2026-11-01 it flagged the export run that way, and the resume redid nothing. Settle such a flag with newstarts.py during the resume: the first new start must be the step that was cut off.
- An agent that a limit cuts off after hours of work leaves it in its scratch folder. Before resuming, read its transcript (`agent-<id>.jsonl` in the run's folder: its own narration and the files it wrote), and add a note to that step's prompt, only for that round, saying where the partial work is. On 2026-11-01 the feet fix had worked 3.6 hours in `fix-1/` without copying anything into the repo.
- TaskStop and usage limits end an agent, not the background jobs it started (`nohup`, `&`, a test sequence). On 2026-11-03 the kit harness's end-to-end check kept running after the 03:42 limit, and its Chrome run sequence after the pause, each until the lead stopped it. After any stop, look for them with `ps` and stop each whole process tree, so they don't run on and write half a result.
- A session forked from the thread that owns a CronCreate job gets its own copy of the job (same id), which keeps firing after the owner deletes its job (seen 2026-11-02). When pausing or deleting a cron, run CronList in every fork too and delete the copy there. A fork made before the job existed has no copy.
