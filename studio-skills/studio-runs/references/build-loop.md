# A build with many jobs: owners, lanes, merges, builds and fix rounds

The pattern Riverheart's demo run used on the key from 2026-11-24 22:44 to 11-27 (about 75 jobs, five builds, up to 12 jobs at once, no collisions recorded). The run script is `~/ai-runs/riverheart/demo/demo.js`; its jobs' notes are in `~/ai-runs/riverheart/wed/notes/`, their answers in `wed/done/`, the builds' reports in `~/Code/nerdy-games/riverheart/checks/build-N/BUILD-N.md`. What the game's parts are is the user's call; this is only how the work was split and joined. How to check a build is the `build-checks` skill.

## 1. Owners

Write one table of owners before any job starts. Each owner is one part of the game: the model that builds and fixes it, one port, and one sentence of the folders it owns.

```js
const OWNERS = {
  stage: { model: 'opus', port: <port>, owns: 'src/stage and src/main.ts: ...' },
  characters: { model: 'fable', port: <port>, owns: 'src/actors, content/characters, public/models/actors, ...' },
  // ... one entry per part; Riverheart had eleven, on ports 5178 to 5198
}
```

- Put the same `owns` sentences in the repo's architecture file, so a merge settles a conflict by asking who owns the folder.
- One port per owner, plus one each for merges and builds, check jobs and look jobs, all different, and outside the ports other threads use (while Riverheart's demo build held 5178 to 5199, the lead told every other job to keep out of that range: `~/Code/nerdy-games/docs/decisions.md`, 2026-11-25 17:59).
- A live note can lend a file to another owner for one round ("fix2-player gets src/props/places.ts; fix2-lessons doesn't touch it"). A long side job owns its files outright while it runs (Riverheart's live note for every job: from Build 3 on, while one job reworked a character's body, no other job was to change that character's rig, clips or arm code).
- Check the defaults of the game's own tools against the port table: Riverheart's perf probe defaulted to the stage lane's port, 5198, so merges had to pass `--port 5195` (found: wed/notes/merge-b.md, 2026-11-25).

## 2. Lanes

Each job works in its own git worktree and branch, made from main at a named build: `git -C <repo> worktree add <helpers>/<game>-<lane> -B lane/<lane> main`, then `npm ci` there. A restarted job finds its worktree and carries on (the job template's restart rule).

- Size: about 0.8 GB a worktree (234 MB of it node_modules), 3.4 GB a build copy. Riverheart had 69 worktrees and 864 GiB free (2026-11-26).
- Eleven lanes started in the same second (2026-11-25 20:40:48), each running `git worktree add` and `npm ci`: no git lock or port error in any job's notes or answer.
- Start the parts others build on first. The five lanes started at 01:05, before the real Stage and world existed, built on stand-ins ("has only run on a stand-in page", "The loops' distances are set on a stand-in layout", "When the land lane's valley arrives, merge main again", from three of their answers), and Build 2 then took 4 h 50 min and 993 turns to join them (2026-11-25). If a lane must start early, the job template's "working beside other lanes" rule (stand-ins behind the same API, needs and gives at the top of its notes) keeps the join small.
- Dependencies go in the script, not in the jobs: `a.then(r => agent(... brief(r) ...))`, `Promise.all([...]).then(...)`, or `waitFiles([file], 'deadline')` for a user's yes or another run's output. `waitFiles` waits in the runner: it polls every 60 s, costs nothing and takes no slot.
- `brief(name, result)` gives a dependent job each finished job's summary, commit and problems, or "no result (the job failed; read its notes ...)".
- **Lay out first, then build to it.** When several lanes place pieces in one spot, let one lane lay the spot out first and write a READY file, and make the others wait for it in the script: `if (LAYOUT_WAIT.includes(o)) { const miss = await waitFiles([LAYOUT_READY], LAYOUT_UNTIL); if (miss.length) log(...starts without the final layout) }`. Riverheart's camera lane wrote `demo/layout/READY` (with `layout.md`, `top-down.jpg` and `frames/`) at 17:56:50 on 2026-11-26; the stage, lessons and characters lanes started at 17:57, from main plus the camera lane's layout commit (302d066) and the story lane (`~/ai-runs/riverheart/wed/notes/monday-lessons.md`). How to lay a spot out is the work-spots skill.
- **One job owns all the words.** When the words get their own job, every other lane gets the line "Don't add or reword any words a child or grown-up hears or reads; a separate words job owns them. If your work needs new words, put them in your notes instead." (approved by Riverheart's user, `docs/decisions.md`, 2026-11-26 17:28), and the build waits for the words job's answer files (`waitFiles([WORDS_DONE, FIX_DONE], <deadline>)`). Riverheart's lessons lane then listed "Words the words job may want (I add none)".
- **Try the join before the build.** A lane that depends on others can join them all on a throwaway detached copy, check its part in the whole game, and throw the copy away: `git worktree add --detach`, merge the other lanes there, clone `node_modules` in (`cp -Rc`), run its checks, then remove the worktree. The branch never moves. Riverheart's places lane joined nine lanes this way in 15 minutes and found the only red tests the build would meet (4 in the stage's word list); its characters lane joined ten and found no errors (`wed/notes/monday-places.md` 18:55 to 19:10, `monday-characters.md`, 2026-11-26).
- **Say what you give at the top of your notes.** Riverheart's lessons lane opened its notes with "FOR THE OTHER MONDAY LANES (read this first)": one paragraph per lane on what it now does that the lane must know (a call, a CSS variable, a timing, a word). The places lane wrote a numbered list for the merge (which lines to keep from both sides, which words to add to which list).

## 3. Merges and the build job

- A merge job puts finished lanes on main in an order written in its prompt, the parts others build on first (Riverheart's Build 2: land, places, characters, then walk, cinema, inworld, story, sound3). Gate green after each merge.
- Conflicts are settled by the folder owners and the lanes' notes. Every merge choice goes under "Choices made in the merge, for the lead to confirm" in the build report (Build 2 listed 20).
- For a clash the lead already knows about, the build's live note says which side to take, for example "Where a fix and lane/bigger change the same lines, keep lane/bigger's sizes and positions and carry the fix's intent onto them".
- A side lane merges only once its done file exists ("if it is not done, leave it for the next build and say so"). When a long side lane wasn't done for Build 4, the lead's small fallback patch went in instead (`wed/notes/fix2-characters-hand-rest.patch`).
- From Build 3 the build job worked in its own copy (branch `buildN`, worktree `<helpers>/<game>-buildN`) and moved main only at the end, to a gated commit. Build 4 added a second, detached copy just for gating: the quick gate (`npm run gate -- --no-browser`, about 11 s by its steps' times) after each merge in the work copy, and the full gate (about 5.5 min) on each merge commit in the background, one at a time: `scripts/gate_queue.py` (16 of 16 green, 11:12 to 12:45 on 2026-11-26).
- Build 5 (2026-11-26 21:47 to 23:58, 2 h 11 min): 17 lanes merged in order in the build's own copy, the quick gate after each merge and after each of the build job's 8 commits, and the full gate through the queue after the first merge, the last and 5 of its commits (one background runner reads `queue.txt` and writes `done.txt` and `gate-<sha>.log`). Two browser tests were known to fail now and then: rerun a failing one alone before calling the gate red. (`~/Code/nerdy-games/riverheart/checks/build-5/BUILD-5.md`, `~/ai-runs/riverheart/wed/notes/build5.md`.)
- After the merges, the build job: the game's play-through checks (Riverheart's: the by-hand walk at each reading level and the bots), perf and the film; `npm run build`; a frozen copy of the site (`~/ai-runs/<game>/builds/build-N/`) and a git bundle (`bundles/`); chapter screenshots, a contact sheet and `BUILD-N.md`; then it moves a `demo` branch to the built commit. The lead pushes. Films stay out of git (a `.gitignore` in the build's check folder; Build 2's film was about 750 MB). Build jobs took 2 h 11 min to 4 h 50 min ($34 to $77) for Builds 2 to 4; Build 5 also took 2 h 11 min.

## 4. Check and fix rounds

The loop as it ran (from demo.js):

```js
let build = build2, n = 2
for (let r = 1; r <= 7; r++) {
  if (r > 3 && Date.now() > new Date('<cutoff>').getTime()) { log('past the cutoff: no more fix rounds'); break }
  const [chk, lk] = await parallel([
    () => agent(checkPrompt(n, build), { model: 'opus', effort: 'max', schema: FIXES, label: `check${n}` }),
    () => agent(lookPrompt(n, build), { model: 'fable', effort: 'max', schema: FIXES, label: `look${n}` }),
  ])
  const found = [...(chk?.fixes || []), ...(lk?.fixes || [])].filter(f => f && OWNERS[f.owner])
  const wanted = r === 1 ? found : found.filter(f => f.must)
  if (!wanted.length) break
  const byOwner = {}
  for (const f of wanted) (byOwner[f.owner] ||= []).push(f)
  const owners = Object.keys(byOwner)
  const fixes = await parallel(owners.map(o => () => agent(fixPrompt(r, n, o, byOwner[o]), { model: OWNERS[o].model, effort: 'max', schema: OUT, label: `fix${r}-${o}` })))
  build = await agent(buildPrompt(r, n, owners, fixes), { model: 'opus', effort: 'max', schema: OUT, label: `build${n + 1}` })
  n++
}
```

- `Date.now()` works under wfrun but not in the app's Workflow tool, so such a script runs only on the key.
- The check job plays the build and the look job judges the picture, in parallel, read only, each in a detached worktree at the build commit (`git worktree add --detach`), playing the frozen build on its own port. "No more than 12 per owner."
- A finding whose owner isn't in the table is dropped, so the FIXES schema's `owner` is an enum of the table's keys.
- Round 1 fixes everything found; later rounds fix only the musts. One fix lane per owner (`lane/fix<r>-<owner>`, from main at Build N), on that owner's model and port.
- What happened: Build 2: 98 found, 98 fixed in 11 lanes. Build 3: 95 found, 41 musts. Build 4: 65 found, 23 musts. The loop never reached "nothing left".
- A round took about 12 h from Build 2 to Build 3, because one Fable lane ran 8 h 26 min, and 6 h 13 min from Build 3 to Build 4. Checks took 39 to 62 min ($12 to $18); look jobs 52 to 81 min ($23 to $34); Opus fix lanes 28 to 166 min ($6 to $35); Fable fix lanes 69 min to 8 h 26 min ($23 to $156).
- To keep a round short, split a part that keeps running long into two owners, or let its lane merge in the next build instead of holding this one (not yet tried; the long Fable lane held Build 3).

## 5. Changing the plan while the run goes on

Done three times on 2026-11-26 (the hold, the Monday plan, the layout-first order), with no finished job redone:

1. Keep the job words the user approved in one JSON file (Riverheart's `demo/monday-words.json`: shared, every_lane, lanes `{part: [model, words]}`, the build's words, the ending's yes and no). The user sees them word for word before anything is sent (their rule of 2026-11-25 15:04: "I need to know what you're going to tell the other agents based off the intent, so I know it's correct"). Back up every edit.
2. Generate the new script from the last script as it ran, with a `swap(old, new)` that asserts the anchor appears exactly once, so a changed anchor fails loudly instead of silently doing nothing:

   ```python
   def swap(old, new, count=1):
       global src
       assert src.count(old) == count, (old[:60], src.count(old))
       src = src.replace(old, new)
   ```

   Keep every label that already ran (wfrun reuses results by label), and assert that each part's model matches the owners table.
3. Dry-run it on a copy of the live journal, never on the live out folder (a dry run rewrites `status.json`): `mkdir -p $S/out && cp <out>/journal.jsonl $S/out/ && node wfrun.mjs --dry --script NEW.js --out $S/out`. Every finished label must say `saved`, only the intended labels `WOULD RUN`, and each wait `WOULD WAIT for <file> (until <time>)`.
4. Back up the live script, copy the new one over it, and `keyrun.py restart` (with `--kill` for jobs that must start again with the new words, and a restart note for each in the live notes).

To hold part of a round while the user decides: after the round's checks, fix only the parts the pending answer doesn't touch, `waitFiles([hold-go])` before the rest, and keep the same labels so the next script reuses them (Riverheart's `make-hold.py`; its fix3-land started under the hold at 14:22:15 and the Monday script took it over at 14:26:51).
