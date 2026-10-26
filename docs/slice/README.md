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
- `node tools/slice/contract.mjs selftest` plants known mistakes (sums that don't add up, a skill graded only once, a help line that gives a number away, and so on) and confirms the check catches every one. Run it after any change to the check.

The `checks` list at the end of `contract.yaml` says everything the check enforces.

## Changing the contract

1. Edit `contract.yaml` or `../learning/ixl-groups.yaml`.
2. Raise `version`: the first number when the change alters what a child does, the second when it adds something, the third for wording only.
3. Run `npm run slice:generate` and fix anything it reports.
4. Commit the sources and the generated files together. Every team works from the new version at once.

Values under `tune` are starting values. Each one changes only through the contract, after the test named next to it.

## Reading a mission

- `station`: the system, the verb (what the child does) and the kind of math. No two stations share any of the three, or a word in the system or verb.
- `skills`: the skills the mission uses, and for each the exact moment it's graded, or "never" when the mission is practice for it.
- `numbers.first_play`: the quantities on first play. The check proves they add up.
- `counted` and `machine_numbers`: what the child counts (each object placed by code, in exact numbers), and how the machine shows its numbers.
- `world_response`: what the world does with too few, exactly right and too many, or with a mismatch. The world is always honest, with no buzzers.
- `help`: Tassel's help, levels 2 to 6, for this mission. Level 1 is the world itself.
- `errors`: the likely mistakes the mission recognizes, by code (defined under `errors`).
- `how_did_you_know`: the three pictures the child picks from when Tassel asks "How did you know?" after a graded repair.
- `tests`: the mission's own tests. Every mission also gets the standard tests in `generated/acceptance.md`.

## History

Version 0.9.0 was written on 2026-10-26 from the approved plan, folding in the directors' sections and the five reviews in `docs/background/`. Codex and Gemini review it before it becomes binding at 1.0.0.
