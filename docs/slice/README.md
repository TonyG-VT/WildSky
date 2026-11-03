# The slice contract

The slice is Aetherwild's first playable part: Highwind Haven and Meadowwake (milestone M3 in `docs/plan.md`). `contract.yaml` is the one binding description of it: every mission's place, numbers, allowed actions, help, completion, evidence and save behavior, and the rules all missions share. The plan says: "One slice contract binds everyone."

## What wins

The plan the user approved (`docs/plan.md`) and the user's own words (`docs/decisions.md`) win over the contract. The contract wins over everything else: briefs, the director sections and reviews in `docs/background/`, asset lists and tests. Where none of these settles what the game is or how it works, the lead asks the user, with a recommendation.

## The files

| File | What | Edited by |
|---|---|---|
| `contract.yaml` | The contract | The lead only |
| `../learning/ixl-groups.yaml` | IXL's 41 first-grade groups in our own words, with their Common Core, Texas and Florida codes | The lead only |
| `generated/overview.md` | One page: the missions in order, with place, station and skills | Generated |
| `generated/assets.md` | Every character, creature, prop, counted object, piece of scenery and sound the slice needs, marked hero or scenery | Generated |
| `generated/acceptance.md` | Every test a mission must pass to count as done, each with its kind of evidence | Generated |
| `../learning/ixl-checklist.md` | The IXL checklist: each group's standards, which sets make it grade 1 core, and where it is in the game | Generated |
| `../../tools/slice/contract.mjs` | The check and the generator | The lead only |

## Commands

- `npm run slice:check` lists every problem in the contract and the groups file, including generated files that are out of date. The commit check runs it on any commit that touches `docs/slice/`, `docs/learning/` or `tools/slice/`, on the files as the commit will hold them, and blocks the commit if it fails.
- `npm run slice:generate` remakes the generated files, then checks.
- `node tools/slice/contract.mjs selftest` plants known mistakes (sums that don't add up, a missing part, a skill graded only once, a help line that gives a number away, and so on) and confirms the check catches every one, then tests the out-of-date check and the scan for missing values in the generated files. Run it after any change to the check.

The `checks` list at the end of `contract.yaml` says everything the check enforces.

## Changing the contract

1. Edit `contract.yaml` or `../learning/ixl-groups.yaml`.
2. Raise `version`: the first number when the change alters what a child does, the second when it adds something, the third for wording only.
3. Run `npm run slice:generate` and fix anything it reports.
4. Commit the sources and the generated files together. Every team works from the new version at once.

Values under `tune` are starting values. Each one changes only through the contract, after the test named next to it.

## Reading a mission

- `station`: the system, the verb (what the child does) and the kind of math. No two stations share any of the three, or a word in the system or verb.
- `same_station_as`: a mission back at an earlier station (the mill's gate, and Mara's bigger repairs at the windmill) names that station instead of having its own.
- `skills`: the skills the mission uses, and for each the exact moment it's graded, or "never" when the mission is practice for it.
- `numbers.first_play`: the quantities on first play. The check proves they have the right shape (whole numbers where counts go, every part present), add up, and keep the plan's own numbers.
- `numbers.generator` and `revisits`: what later visits can generate, and the story reason each visit gives.
- `numbers.families` (the town questions): one family per asker, with the skills it grades, the mission after which the asker starts asking, its situations, its questions (no digits: every number comes from the world), its range, where the child answers, what the world then does, and its three pictures.
- `counted` and `machine_numbers`: what the child counts (each object placed by code, in exact numbers), and how the machine shows its numbers.
- `world_response`: what the world does with too few, exactly right and too many, or with a mismatch. The world is always honest, with no buzzers.
- `help`: Tassel's help, levels 2 to 6, for this mission. Level 1 is the world itself.
- `errors`: the likely mistakes the mission recognizes, by code (defined under `errors`).
- `heard`: lines the child hears, each starting with its speaker. Lines hold no digits; a number a line says is voiced whole from the math engine's numbers.
- `how_did_you_know`: the three pictures the child picks from when Tassel asks "How did you know?" after a graded repair, or "per question family" on the town questions, where each family has its own.
- `tests`: the mission's own tests. Every mission also gets the standard tests in `generated/acceptance.md`.

## Walk-in places

`walk_in` lists the places the child walks into and explores. Each sits at one place from `places` or on one creature (the giant), never both. `walk_in_rule` says what stays outside only. The list adds places to explore and changes no mission. How each place is built (its doors, its inside, the camera indoors) comes from the research on walk-in places.

## History

Version 0.9.0 was written on 2026-10-26 from the approved plan, folding in the directors' sections and the five reviews in `docs/background/`.

Version 1.4.1 (2026-10-30) lets the slice gate test (`slice.GATES`) measure on whichever graphics path the engine draws with: WebGPU, or WebGL2 for an engine that has only that (Claude's choice, 2026-10-27, `../performance.md`). No mission changes. It is the binding version now.

Version 1.4.0 (2026-10-27) drops the download limits, with the user's words that day ("Yes: drop the 20 MB limit and the 20- and 30-second wait limits too. Keep measuring the wait, and faster loading can still earn some points in the engine score.", `../decisions.md`). The `arrival-first-play` test now measures and reports the time to first play, with no limit, and `slice.GATES` no longer lists download and first play among the gates. No mission changes. It was the binding version until 1.4.1.

Version 1.3.0 (2026-10-26) settles the mastery proposal with the user's answer that day ("Yes: after two missed checks in a row, an independent or secure skill drops back to applied. The child never sees it.", `../decisions.md`). `mastery.demotion` now says that 2 missed checks in a row move an independent or secure skill back to applied and clear its streak, unseen by the child; a check is missed when its credit is under 10. No mission changes.

Version 1.2.0 (2026-10-26) adds the places the child walks into and explores, which the user picked that day ("Use your recommended list of places I can walk into", `../decisions.md`). `walk_in` lists the nine, and `walk_in_rule` says everything else is outside only, with lit rooms showing through the windows. The asset list gains a table of them, since each needs its inside built as well as its outside, and a new test, `slice.WALK-IN`, has bots walk into each place and checks the camera indoors. No mission changes; the self-test plants 91 mistakes.

Version 1.1.0 (2026-10-26) follows the user's words that day (`../decisions.md`). Each Gearling has its own shape, colors, wind-up key and personality, at counting stations too, and each still counts as one. With no Chromebooks or iPads bought, the device tests measure on this Mac (`slice.IPAD-60` became `slice.RUN-60`, and `crest-school-device` became `crest-frame-rate`), the wonder moments are captured at the top and the lowest quality tiers, and nothing has to work on the older graphics path (WebGL2). The golden math cases (`slice.MATH-RANDOM`) also run in Firefox's engine, to match the plan's new math gate. Before it went to any team, a Codex review and the Gearling designs brought these changes:

- Each empty perch shows a faint wind-up-key outline (the one thing all ten Gearlings share), not a Gearling outline.
- The phone go/no-go report uses Xcode's iPhone simulator and browser emulation of an Android phone, layout and controls only (`slice.PHONES`), as the plan's changes say.
- A Muddler's shout is the one line whose number is wrong on purpose: it comes from the math engine and must differ from the true count. Any number word can be shouted ("Twelve! No, forty!", the plan's example); the voice check tells "fourteen" from "forty" and "fifteen" from "fifty".
- Moving a skill back to applied after two failed checks is a proposal for the user to decide, since the plan doesn't say a stage can move back. Until then, stages only move forward. (The user said yes: version 1.3.0.)

Version 1.0.0 (2026-10-26) was the first binding version. Codex (GPT-6 Astra) reviewed 0.9.0 and the check's code, Gemini 4 Argon High and Grok 4.7 reviewed the contract, and a fresh Claude critic checked it against the plan. Their findings are folded in:

- Every attempt is one saved transaction: its plan, the world's change and its record land together.
- Muddlers take only spare loose beads, which always land in their nest.
- An open town question holds still; a dropped one comes back fresh, with the world's numbers then.
- The shared wind keeps what each side got, gusts are unlimited, and S6 is graded only on gusts whose two needs make exactly 10.
- The mill is two missions, the bucket lift and the sluice gate, and the gate takes a three-picture prediction.
- Mara's bigger repairs (the tail vane, the great hub, the great sails) come the day after the Windwell wakes, and their song brings the giant, where the story finishes.
- Too many never finishes a repair: extras tangle, bunch or hang on the rim until the child takes them off.
- S9 is graded only on adding, taking-away and comparing questions, and error codes name what the child did, counting only once their pattern repeats.
- The check proves the shape of every mission's numbers, the plan's own numbers, every list, the question families and every value the generated files use; its self-test plants 86 mistakes.
