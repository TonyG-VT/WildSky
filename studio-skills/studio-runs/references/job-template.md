# A build job's prompt: the parts that worked

From Riverheart's run script (`~/ai-runs/riverheart/demo/demo.js`, 2026-11-24 to 26). About 60 jobs ran from it on the key, many at once, and four builds merged their work. The rules below are the ones every job got (the `Rules for every agent` block), with Riverheart's names replaced by `<placeholders>`. What a game is and how it works never goes in this template: that comes from the user's words and the plan they approved, which the reading list points to.

## The order of a job's prompt

1. **Who and when**: one paragraph: the team, the game's working name, the deadline the user set, that the job runs headless on the key beside other jobs.
2. **What changed lately** (only if the plan changed): the user's newest words, word for word, and which plan file now wins.
3. **Read these first, in this order**: the plan the user approved (it wins where others disagree), the words rule (`NATURAL-SPEECH.md` or the game's own), the build checklist (below), the last build's report, the architecture file (folders and their owners, commands, ports), the finished lanes' answers and notes.
4. **The user's words that shape this work**, word for word, with dates.
5. **The lead's rulings** on the last build, numbered: settled, "build on them, don't reopen them".
6. **Rules for every agent** (below).
7. **Your lane**: the lane name, worktree path, port, notes file, done file; then YOUR JOB as numbered steps; then "Check once:" with the exact screenshots, films or tests to make and where; then "Gate green, commit on lane/<lane> as you go."
8. A JSON schema for the answer (`OUT` or `FIXES`, below), passed as the call's `schema`.

## Rules for every agent (general form)

- In this headless job, ending your turn ends your job: the harness then asks for your final answer, even if you only meant to wait for something. So never end your turn while work remains: run long commands in the foreground with a long timeout (up to 10 minutes a command; split longer work, or start it in the background and check on it with short foreground commands while you keep working), and end your turn only when your whole job is done and your answer is ready. (The lead's note of 2026-11-25 03:24, after two jobs were cut off that way while a check ran in the background; all 33 jobs that finished after it ended in one go. The studio's skills job hit the same thing on 2026-11-26.)
- Don't wait inside your job for another job's file: the lead's script waits for it before starting you (`waitFiles`). (A job told to watch for another job's done file gave up after its two-hour watch, 2026-11-25 03:50, and its part had to be joined in the next build.)
- Quality and speed: build it well and fast. Check your own work once (tests, the gate, one look at a screenshot next to the reference picture); no review panels, no repeated review rounds. The lead runs the reviews between builds.
- The visual bar (if the game has one): `<bar file>` lists the details that make or break the picture. Every job that changes or checks what's on screen reads it first and checks its own work against it.
- The time frame: `<the plan's dates>`. Do the most telling things first, and stop adding once your part is clearly good: nothing you add may put the time frame at risk.
- Test only where the user said (for Riverheart: "Chrome on this Mac"; Playwright's Chromium is fine). Other jobs share this Mac, so a speed number can read low while they run: if a speed check fails, run it once more when the load is lower (`sysctl -n vm.loadavg` under 8) before you call it slow.
- Blank canvas: what the game is and how it works comes only from the user's words, the approved design and plan, and the rulings above. Never invent new game rules, characters or story. Where something is unsettled, use the design's or plan's recommendation; if there is none, choose the smallest neutral option and list it under problems for the lead. Never ask the user anything.
- Your lane: make its worktree with `git -C <repo> worktree add <helpers>/<game>-<lane> -B lane/<lane> main` and run `npm ci` there (Node needs `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`). If the branch `lane/<lane>` already has commits that main doesn't, don't use `-B`: add the worktree on the existing branch. Work only in that worktree and in the files your job says you own; other jobs own the rest at the same time. Gate green before each commit; commit on your lane's branch as you go. Never merge into main unless your job is a merge.
- Restarts: if your worktree already exists, an earlier start of this same job was cut off. Read your notes file and git log there, and carry on from where it stopped. Never start over, and never reset a branch that has commits of its own.
- Notes: keep `<notes>/<lane>.md` short and current (done, next, choices made), so a restart can pick up. End them with a part called "Know-how": what worked, what to watch out for, and the checks that prove it (the user's rule from 2026-11-26, so the skills job can fold it into the studio's skills). Of the 14 jobs that finished between 16:54 on 2026-11-26 and 01:08 on 11-27, 11 wrote one. Two (the camera and places lanes) had started at 14:26 and 14:37, before the rule went into the job words at 15:27, and a running job never sees a new note (SKILL.md, pitfall 5); the third, Build 5's look job, left its notes at its plan, so only its answer's findings could be used. The skills job's rerun folded the 11 in, and the look job's measured findings as pitfalls. When you finish, write your final answer as JSON to `<done>/<lane>.json` (mkdir -p first).
- Before you build, read the studio's skills for your kind of work (`~/Code/nerdy-games/docs/skills.md` lists them).
- Git: in the game's repo and its worktrees only. Local commits only: never push, never add a remote, never touch another repo; the lead pushes. Run `~/.local/bin/gitleaks protect --staged --no-banner` before each commit and never use `--no-verify`. Never commit .blend files. Commit messages end with a blank line and the co-author line.
- Keys: never print or open a key file. ElevenLabs only as the elevenlabs skill says: check the balance before a batch, never upgrade, top up or buy credits, and if the balance won't cover the job, say so under problems instead of stopping halfway. OpenRouter only as the studio's CLAUDE.md says (its OpenAI image models answered HTTP 403 on this account in November 2026, so use Google's models there).
- Helpers: the ai-team skill runs Codex, Gemini, Grok, Kimi and Devin; use them where they speed things up.
- Other games' folders and `~/.claude/skills` hold the studio's know-how: read freely, never modify another game.
- Dev servers: bind 127.0.0.1 and use only your lane's port. Several jobs run at once, so stop only processes you started, by their process id: never pkill or killall by name (node, chrome, vite, Blender).
- Screenshots and films: where your job says, at 1920x1080, with plain names: the lead shows the user each one as soon as your job finishes.
- Anything written for the user is in plain words. Your final answer is data for the lead, not a message to the user.
- Working beside other lanes: write what you need from another lane and what you give it (an API, a name, a file) early and plainly at the top of your notes, read the notes of the lanes you depend on as you go, and until their part lands use a simple stand-in behind the same API. You may add the few lines that plug your part into the game's entry file: keep them small and additive, and list them in your notes, so the merge can join them.
- Don't change another lane's behaviour from your lane: give the new piece and ask the owning lane to call it. (Riverheart's cinema lane re-routed the lessons lane's call inside the cinema, and the lessons lane's tests went red: `wed/notes/monday-cinema.md`, 2026-11-26.)

Rules that jobs found for themselves in Riverheart's Build 5 round (2026-11-26), worth giving every job that shares the Mac and the repo:
- Never a bare `git stash`: the stash is shared across all worktrees of a repo. Use a WIP commit on your branch (`wed/notes/monday-characters.md`).
- One heavy browser run at a time (gate, walk, pose or film), the gate only while `sysctl -n vm.loadavg` is under 8, and no source edits while your gate runs (`wed/notes/body.md`).
- A script that imports `sharp` or `playwright` must live inside the worktree, where its `node_modules` is (`monday-characters.md`).
- Foreground `sleep` is blocked in these jobs: wait with `timeout N bash -c 'until <condition>; do sleep 5; done'`, or start the work with `nohup ... &` and poll (`build5.md`, `story-retake.md`).
- zsh: quote globs (an unmatched one stops the whole line), print `'-----'` rather than `====`, read a pipe's first exit code as `${pipestatus[1]}`, and split a variable into words with `${=VAR}` (`monday-characters.md`).
- The shell's working folder goes back to where the job started after every command: use absolute paths (`wed/notes/check5.md`, 2026-11-27).

## The answer schemas

A building job answers with `OUT`; a check job with `FIXES`, so each finding already says who fixes it:

```js
const OUT = { type: 'object', properties: {
  summary: { type: 'string', description: 'What you did and what now works, in plain words, under 180 words' },
  commit: { type: 'string', description: 'Branch and commit hash, or empty' },
  files: { type: 'array', items: { type: 'string' }, description: 'Key files or folders made, screenshots and films first' },
  problems: { type: 'array', items: { type: 'string' }, description: "What is not done, broken, guessed, off the checklist, or needs the lead or another part's owner" },
}, required: ['summary', 'problems'] }

const FIXES = { type: 'object', properties: {
  summary: { type: 'string', description: 'What you checked and what you found, in plain words, under 150 words' },
  fixes: { type: 'array', items: { type: 'object', properties: {
    owner: { type: 'string', enum: Object.keys(OWNERS) },
    what: { type: 'string', description: 'The problem and the fix wanted, in one or two plain sentences' },
    where: { type: 'string', description: 'Chapter and beat, file, or screenshot path' },
    must: { type: 'boolean', description: 'true if the audience would notice it or it breaks the build; false if it is polish' },
  }, required: ['owner', 'what', 'must'] } },
}, required: ['summary', 'fixes'] }
```

`OWNERS` maps each lane to the model that fixes its part, its port and the folders it owns (one sentence each). Riverheart's had eleven: stage, player, lessons, story, cinema, sound, math, land, places, characters, tools. The `owns` sentences also go into the architecture file, so a merge resolves a conflict by asking who owns the folder.

## The build checklist

One page, read before any work, of exactly what the next showing needs, each item with its source in brackets ([user] or the approved plan's part), plus what is not being built now. "If your job seems to need something that isn't on this page, don't build it. Put it under problems for the lead." When the plan changes, a dated section at the top says what changed and that it wins over older lines. Riverheart's is `~/Code/nerdy-games/riverheart/docs/BUILD-CHECKLIST.md`; the user asked for it on 2026-11-24: "Also, are you needing to devise a plan to keep you on track and make sure we are building exactly what is needed, and you don't go off track and think it's something else?"
