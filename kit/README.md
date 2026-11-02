# The M1 build-off kit

This folder is the frozen kit for M1, the engine build-off. Every engine team builds from it, and every build is judged by it. It names no engine and no builder on purpose: every team gets the same words, and the critics judge the builds without knowing which engine made which.

## What M1 is

- About a week of building, then the judging, on this Mac (an Apple M5 Max).
- Every engine team builds the same real piece of the game's opening: Rafi's roost, with its Gearlings, Tassel, the grass and the sky. Every team uses a game engine (the user: "we should use a Game engine so we don't have to built that part from scratch").
- In the piece, 3 Gearlings are home and 7 have run off: 2 on Plum's roof (climb the brass-rung trellis), 1 in a barrel by the dock (push the barrel) and 4 in the long grass (walk near them and they follow). The child leads them home until all ten perches are full. Rafi chalks a tally mark for each one. Then come ten counting chimes and the low bell of ten, and Rafi cheers.
- The builds are judged on four things, with weights fixed before the builds start: visuals 30, feel 30, team speed 25 and load time 15, out of 100.
- The winner's build becomes the start of the game.
- This Mac is far stronger than most computers, so its speed numbers show trends only. Every build also records how hard its lightest version works the graphics chip, as a stand-in for weaker machines, with no limit set; it breaks ties.

## How the build-off runs

1. **Review.** Codex, Gemini and a Claude red team review this kit, and the lead corrects what they find.
2. **The rest of the kit.** The lead adds the shared models and sounds (`assets/`), a small module every build uses for the roost's numbers, Tassel's help and the order of the voice lines (`roost-core/`), the measuring tools (`harness/`), and the fixed camera paths and the spots, solids, walks and moments the movement and contact gates use (`routes/`). Every character in the kit passes the characters gate, and every prop, the ground and the bakery pass the world gate, before any team gets them. The files for the speed tasks stay out of the kit, sealed and outside the repo, until the deadline; only then do they go into `tasks/`, in the speed runs' own copies of the builds, never in the repo. Once the proofs listed in `m1-roost.yaml` (`proofs_before_1_0_0`) pass, the lead fixes both files as version 1.0.0.
3. **Building, about a week.** Each team gets a brief and builds the piece in its own copy of the repo, from the same spec and the same files. Teams can run the measuring tools on their own build in Chrome as often as they like, except while the lead's Safari reports run. At the ends of days 3 and 6, the lead runs Safari's part of the measuring on every team's latest commit and gives each team its report at the same moment; every team stops its builds and test runs from an hour the briefs name until the lead says the round is over.
4. **The deadline.** It's the same moment for every team. Each team's last commit before it is its build.
5. **Gates.** Every build must pass every gate, or it's out. In short: the roost plays from start to finish with the runaways found in any order and always ends at ten, with Rafi's tally keeping step and every counted thing in view; it plays by touch, by keyboard and mouse, and by controller; the camera works on its own; Tassel's help works all the way up to "together"; the frame rate stays smooth in Chrome and Safari, on whichever graphics path the engine draws with (WebGPU, or WebGL2 for an engine that has only that); nothing crashes, and when the graphics device is lost the game recovers, inside the page or by one reload it starts itself, with no error shown and the roost unchanged; the roost's math gives the same answers in Chrome's, Safari's and Firefox's engines; it makes no calls to other sites; controls answer in the first frame drawn after the input, the camera keeps the child in view, every fall returns within 2 seconds and jumps are forgiving; no engine logo or splash screen shows; the player reaches every spot the piece invites it to, never passes through a solid and is never trapped; and nothing passes into anything else in the engine unless it is meant to (planted feet, hands meeting what they hold, nothing sinking or floating). Those last two gates each have a Claude visual review, by fresh Claude critics, never the lead. There's no download limit: the user dropped it on 2026-10-27. A team whose build fails a gate gets the same 24 hours as every other such team to fix only that, then the full gate check again.
6. **Judging, after the deadline, in a fixed order and as long as it takes** (the lead's estimate: about five to seven days on this Mac, most of it the team-speed runs). Nothing is cut to save time, and nothing is scored until every build has all of its runs.
   - Visuals: Gemini, Grok and fresh Claude critics rank the builds' stills, and the critics whose apps can watch video rank the videos for how things move, without knowing which engine made which. They also say whether each gap between builds is small or large. On each camera path, only the builds that pass the checklist items for what it shows are ranked; the others get nothing for that path.
   - Feel: a fixed checklist of 23 items, plus critics' scores for movement, the camera, Tassel and the Gearlings. What the measuring tools measure is never sent to critics. Items that need eyes are judged by two critics from different companies, or by two sessions from one company when only its app can take the material, and a third critic settles any disagreement; the lead never decides one. An item is left out for every build only when no company's critics can judge it for every build, after up to four tries for each session.
   - Team speed: one fresh AI that built none of the builds does the same five small tasks in each build, twice each. The tasks stay sealed, outside the repo, until the deadline, so no team can prepare for them; from 1.0.0 the scoring sheet carries the sealed file's fingerprint (its SHA-256), so anyone can check afterwards that they never changed. Each run works in a sandbox that can't reach the sealed tasks, and one company whose app can watch video reviews every run. A build with a feature the spec neither asks for nor allows is thrown out. Faster scores higher.
   - Load time: points for reaching first play faster, compared with the fastest build whose first-play check passes. There's no time limit.
7. **The winner.** The highest total wins. Totals within 2 points are a tie (4 points if the teams weren't staffed the same way), broken by feel, then by how little graphics work the build's lightest version needs on this Mac (the stand-in for weaker machines), then by visuals. With three or more tied, each step drops every build the step's best leads by its margin; if more than one is left after visuals, the lead decides and writes down why.
8. **The user's look.** If the top two differ in a way a child would feel, the user gets a short side-by-side video and the builds to try, as an update. Nothing waits on it.
9. **The record.** The lead writes a decision record with every team's report, every score and how it was added up.

## The two files

- `m1-roost.yaml` is the spec: what every team builds, what's in and out of the piece, the shared files, the test hook the measuring tools use, the camera paths for judging, how builds are measured, the report each team writes, and the gates.
- `m1-scoring.yaml` is the scoring sheet: the weights, how each of the four is measured and turned into points, the tie-breaks, and what gets a build thrown out.

## How to read them

Each item in the files says where it comes from:

- `contract:` points into the slice contract (`docs/slice/contract.yaml`), the game's own rules. The kit repeats them and never changes them.
- `says:` gives the exact words of the contract, the plan or the user, or of the gate table (`docs/performance.md`), and names its source when it isn't the contract.
- `gate:` is a row of the gate table in `docs/performance.md`, or a list of rows.
- `tests:` names the contract's acceptance tests (`docs/slice/generated/acceptance.md`).
- `build_off_choice:` (BOC-01 to BOC-101), always with a `why:`, is a choice made only so every team builds and is measured the same way. It holds for M1 only. It is never a game rule. The numbers are labels, not an order.
- `open_question:` (OQ-01 to OQ-14) is something the contract doesn't settle. The build-off choice next to it holds for M1. The lead settles the question for the game, and asks the user where it's about what the game is or how it works. A settled question keeps its id: `settled:` takes the place of `meanwhile:` and says how it was settled, and the items it touches point to it with `settled_question:`.

When the winner's build goes on into the game, the lead lists every build-off choice in it, takes out the pieces that exist only for testing (the islet and the collision post), and settles the rest through the slice contract, asking the user wherever one is about what the game is or how it works.

The files are written so that older and newer YAML readers read them the same way.

## Who changes them

Only the lead changes these two files. Every change gets a new version number, is listed at the bottom of the file, and goes to every team at the same time, in the same words.

Once the builds start, the scoring rules never change: not the weights, the formulas, the gates, the tie-breaks or the rules for throwing a build out. If a measuring step proves impossible before any build has been measured, the lead swaps in the nearest equivalent and tells every team at once.

## Status

Version 0.12.0, the fourth draft, after the review of 0.10.0 by Codex, Gemini and a Claude red team and four rounds of checks of 0.11.0. The lead fixes both files as 1.0.0 before any team gets its brief, once the proofs listed in `m1-roost.yaml` (`proofs_before_1_0_0`) pass.

## Open questions for the lead

1. Is asking Tassel the way the same button as tapping Tassel for more help? For M1 they're two.
2. Do the counting chimes play only at the end, or also one as each Gearling lands? For M1, only at the end.
3. What counts as progress at the roost, when the first unprompted help may come, what a later offer or a tap climbs from, how long a help offer stays open, and how long a help level lasts. For M1: progress is a Gearling starting to follow or landing; nothing unprompted in the first 8 seconds at the roost; help only climbs, from the highest level used so far; an offer stays 10 seconds; the first two levels play once and the last three stay on.
4. Can an engine that draws only with the older graphics path (WebGL2) enter? **Settled:** yes. It meets the same gates on WebGL2, which counts only for an engine that has no WebGPU web export.
5. The busiest-scene gate names townsfolk and a herd, which this piece doesn't have. **Settled:** for M1 it uses this piece's busiest moment (the ten Gearlings, Tassel, Rafi and the player); townsfolk and a herd come in M3.
6. What undo and reset mean at the roost. They're out of M1.
7. The numbers for the jump-forgiveness tests. For M1, 0.15 seconds each way.
8. Is the number under Rafi's tally the count of Gearlings home, and are fives drawn as four marks with a fifth across? For M1, yes to both.
9. The stability gate's 30-minute run has fast travel between areas while it rains, and this piece has neither. **Settled:** for M1, the 30-minute run plays the piece with its voice lines and jumps between far-apart spots instead.
10. What is the roost's "station camera", the one every counted thing must be visible from? For M1, the roost framing's last view and the camera while the chimes play.
11. When the graphics device is lost, must the game recover in the same page, or may it reload itself? **Settled:** either way: inside the page, or by one reload the game starts itself, back at a safe spot with the roost unchanged and no error shown. The recovery time is measured and reported, with no limit.
12. May a build use the roost module rewritten in its engine's own language? **Settled:** yes, if it passes the same golden cases in all three browsers' engines.
13. How is Plum's walkable bakery built and checked in this piece? It waits for the side chat's research; until then the bakery is its outside, its roof, the trellis and its yard.
14. When a jump, a climb, a fall or the count interrupts one of Tassel's lines, should the line pause and pick up where it stopped, stop for good, or start again? For M1 it pauses and resumes. This one goes to the user before M2.
