# Check jobs and look jobs: what they do and what makes their findings useful

Read this when writing the brief for a job that checks a build or judges its picture, or when turning their findings into fix work. It is what Riverheart's three check-and-fix rounds proved (Builds 2, 3 and 4, 2026-11-25 to 26). How the rounds themselves run (owners, lanes, merges, the loop's code) is the studio-runs skill's `references/build-loop.md`; this file is about the checking. `W` is `~/ai-runs/riverheart/wed`, `RAW` is `~/ai-runs/riverheart/wfrun/demo/out/raw`.

## Contents
1. The two jobs
2. The findings' shape
3. What made a finding actionable, and what didn't
4. AI film watching: claims to verify
5. What they found and cost
6. A bar to judge the picture against

## 1. The two jobs

Riverheart ran one check job and one look job per build, at the same time, both read only (`~/ai-runs/riverheart/demo/demo.js`, checkPrompt and lookPrompt). Each worked on the frozen build, in its own folder, on its own port.

**The check job plays the build** and finds what's wrong as it plays:
1. Plays it as a person would, by every control the game has (Riverheart: walking by clicks and by the arrow keys, answering in the world), and runs the gate, the bots, the by-hand walk at each setting (Riverheart: each reading level), the speed probe, and the build's film.
2. Goes down the approved plan and the build checklist item by item: what doesn't work, is rough, or is missing.
3. Gives the film to a second AI to watch and listen to (section 4), and checks each claim before keeping it.
4. Takes its own settled pictures where the walk's pictures can't judge framing (SKILL.md, step 7). Riverheart's check3 and check4 used `W/check4/scripts/settled-walk.mjs`.

**The look job judges the picture** against the approved look (the painting, the picked idea picture, the visual bar):
1. Watches the film at full speed and then frame by frame (`scripts/frames.py`), not only the stills.
2. Looks at every chapter's pictures beside the approved painting, and takes more pictures at full size where it needs a closer look.
3. Ends with the user's own test for the look, if the user set one (Riverheart's: "I want the CTO to say this is the game we need to build to teach children math!", 2026-11-24 ~23:05, `~/Code/nerdy-games/docs/decisions.md`). Whatever stops that is a must.

Riverheart ran the check on Opus and the look on Fable, both at max effort; the look job was the more expensive (section 5). The model choice follows the user's standing rules in the studio's CLAUDE.md, not this skill.

## 2. The findings' shape

Both returned the same JSON (demo.js, `FIXES`):

```js
{ summary: 'What you checked and what you found, in plain words, under 150 words',
  fixes: [{ owner: <one of the owners table's keys>,            // an enum, so a finding can't go to nobody
            what:  'The problem and the fix wanted, in one or two plain sentences',
            where: 'Chapter and beat, file, or screenshot path',
            must:  true }] }                                    // the game's own bar for a must, written into the schema
```
- "No more than 12 per owner, most important first. If nothing matters, return no fixes."
- `must` was defined in the schema and the prompt with the user's goal for that build (Riverheart: "the CTO would notice it, or it breaks the demo"; the look job added "or it's clearly off the painting"). For another game, take the bar from the user's words or the approved plan, or ask.
- Round 1 fixed everything found; later rounds fixed only the musts (studio-runs, build-loop.md).

## 3. What made a finding actionable, and what didn't

Actionable (the fix lanes fixed these in one round):
- **One owner** from the table, who owns every file the fix needs.
- **The problem and the wanted result** in one or two sentences ("Bring the camera low beside her as in the painting, so the ferry, seats and riders are big", look2, RAW/look2.1.json).
- **A where a lane can go straight to:** film times ("film 0:42-0:58, 1:10-2:27"), picture paths, and file and symbol, sometimes the cause ("viewFor() (src/player/views.ts) gets 'pebble' from answerWay()", W/notes/check3.md).
- **Numbers against the bar** where there is one: pixels, percent bright, seconds ("the ferry is about 230 px long").

Not actionable (came back, or never got fixed):
- **Problems that cross owners.** Her body or the camera covered what the child counts in every build: check2's must on the view from above her head and her arm over the slate's numbers (RAW/check2.1.json), look3's must on her hand covering the horn (RAW/look3.1.json, owner stage), check4's must that "only her boots, knees and sweater hem show" in the numbers views (RAW/check4.1.json). No owner had her spot, the pieces and the camera together. The work-spots skill covers laying such a spot out; route such a finding to a job that owns all three, or split it into one item per owner with the joint result written in each.
- **An owner that isn't in this round:** items "for lane/body" when that lane wasn't merging.
- **Known unfixables reported again:** her sun shadow (tried: bias, map count, distance and a fresh sun; BUILD-2 to BUILD-4 "What's left") and the same speed stalls, every round. Give the check jobs a "known, not this round" list to read (see To try in SKILL.md).
- **Design calls** ("for the lead to settle"): these go to the lead, and to the user if they touch what the game is.
- **Unchecked AI claims** (section 4).
- **Polish after round 1:** not routed, so it came back in every report (BUILD-4.md, "What's left", item 8, "Still as Build 3 listed them").

## 4. AI film watching: claims to verify

Riverheart's check jobs gave the whole film to Gemini through the ai-team skill (check2, check3, check4). How it ran (W/check3/gemini/, W/notes/check3.md):
- The film scaled to 960x540 for upload, with the approved painting beside it in the same folder, and `prompt.md`.
- The prompt: no shell commands or sub-agents for Gemini; the files; what the game is (written by the job from the plan); where things are in the film (chapter times); what is on purpose (planted moments); what is already known, "so only mention these if you see something new about them"; then "Watch the whole film at normal speed with the sound on" and answer in order: **PROBLEMS** (m:ss, what you see or hear, why it matters, MUST or POLISH, with a list of what to look for), **LOOK** (how close to the painting, three biggest differences with times), **THE USER'S TEST** (yes or no first, then the five changes that would most move the answer). "Be specific and honest. Quote times for everything. If you are not sure what you saw, say so."
- Every claim was checked against full-size frames before it was kept. Dropped as wrong: "two Ripples", "ferry on dry stone", "frames held by Thimblings" (W/notes/check2.md); gate clipping, "bloom turns her solid yellow", girl's lines in the wrong voice (W/notes/check3.md); "only 2 riders for 10 + 3" (3 were there), "the pebble teleporting" (her hand carries it) (W/notes/check4.md).
- Two checks disagreed on the same moment: check3 dropped "walking through the boulder (2:44, 3:09): frames show her passing beside/in front" (W/notes/check3.md), and check4 made it a must ("She walks straight through a big pale boulder at the water's edge, both ways", film 2:43-2:45 and 3:06-3:07, RAW/check4.1.json). Where checks disagree, pull a strip (`frames.py strip`) of the moment at 8 frames a second and crop to the contact, and put the strip's path in the finding.
- A spoken-word claim was settled with a smaller question: check4 gave Gemini Bea's number clips alone (W/check4/gemini-11/), found "eleven" said normally, and dropped the film's claim (W/notes/check4.md). Tried once.
- Build 5 (W/check5/gemini/, W/notes/check5.md, 2026-11-27): the 720p film (74 MB, 11 min 32 s, with sound) and the painting, the prompt saying "run no shell commands, start no sub-agents, and do the watching and listening yourself in this one turn". About 11 minutes, one turn, 25k characters. About a third of its morning claims were wrong against full-size frames ("No family things in the seats, nothing drops in": six were there and four dropped in, only too small and gold on gold; "Stones jump onto the slate with no hand": her hand reaches), yet its "can't tell" claims pointed at real readability problems. Check each claim on a full-size frame, cropped and enlarged, before passing it on: `ffmpeg -ss T -i FILM -frames:v 1 OUT.png`, then `-vf "crop=W:H:X:Y,scale=..."`; list the claims found wrong, with their pictures, in the notes (check5's "Gemini claims I checked and found wrong").

## 5. What they found and cost

From RAW `*.1.json` (structured_output, total_cost_usd and duration_ms):

| Job | Found | Musts | Cost | Time |
|---|---|---|---|---|
| check2 (Opus) | 41 | 26 | $12.03 | 39 min |
| look2 (Fable) | 57 | 32 | $34.02 | 81 min |
| check3 (Opus) | 39 | 18 | $16.39 | 62 min |
| look3 (Fable) | 56 | 23 | $26.60 | 62 min |
| check4 (Opus) | 34 | 15 | $17.93 | 46 min |
| look4 (Fable) | 31 | 8 | $23.06 | 52 min |
| check5 (Opus) | 33 | 11 | $13.75 | 40 min |
| look5 (Fable) | 48 | 14 | not in the run's journal yet at 01:10 | 73 min |

- The two lists were joined as they were, with no dedup (demo.js line 512: the check's fixes, then the look's, keeping only known owners), so one problem could reach its owner twice.
- check3 and look3 each hit the 12-per-owner cap for the camera's owner (player: 12 and 12), so lower items in that owner's list were never written. When an owner hits the cap, ask that job for the rest, or give that owner two rounds.
- The musts fell from 58 (Build 2) to 23 (Build 4), and the loop never reached "nothing left" (studio-runs, build-loop.md).

## 6. A bar to judge the picture against

If the game has an approved look (the user's call), the look job needs it written as a bar: a short list of what makes or breaks the picture, each item with a crop of the approved art that shows it, a way to check it, and an owner. Riverheart's is `W/visual-bar.md` (its items each carry a crop in `W/visual-bar/`, a check such as "Film F2, F5, F6, frame by frame: no frame where a pose jumps", and the owners). Its "How to check" part set where checks run: "Every check is made on the game's own page (not a test page), in Chrome on this Mac, at 1920x1080." The light and contrast numbers in such a bar are the look-and-light skill's.
