# The M1 build-off kit

This folder is the kit for M1, the engine build-off. Every engine team builds from it, and every build is judged by it. It names no engine and no builder on purpose: every team gets the same words, and the critics judge the builds without knowing which engine made which.

This version is the kit cut to the minimum. On 2026-11-06 the user said: "The fine tuning should happen in the real game / Do the minimum needed to make a well-thought-out game engine selection". The lead's rulings of that day keep what tells engines apart for this game and leave the rest to the real game. The test measures the engines, not the shared assets: every build uses those as they are.

## What M1 is

- 72 hours of building for each team, then the judging, on this Mac (an Apple M5 Max). The pick is due about 2026-11-14.
- Every engine team builds the same real piece of the game's opening: Rafi's roost, with its Gearlings, Tassel, Plum's bakery, the grass and the sky. Every team uses a game engine (the user: "we should use a Game engine so we don't have to built that part from scratch").
- In the piece, 3 Gearlings are home and 7 have run off: 2 on Plum's roof (climb the brass-rung trellis), 1 in a barrel by the dock (push the barrel) and 4 in the long grass (walk near them and they follow). The child leads them home until all ten perches are full. Rafi chalks a tally mark for each one. Then come ten counting chimes and the low bell of ten, and Rafi cheers.
- Plum's bakery can be walked into: a yard inside a low wall, a door that stands open or opens as the player comes near (each build's choice), and one room inside, where the light changes and the camera has to work in a small space. The trellis up the wall that faces the yard is built to the exact numbers the Skywright's climb was made for.
- Tassel follows the child, points the way to the nearest runaway when called (with its tail, and a ripple through the grass), and brings the child back after a fall. Rafi stands by the roost, chalks the tally and cheers. Tassel's help ladder and every voice line and caption are out of M1; the chimes, the bell, the Gearlings' chirps and the wind stay.
- The builds are judged on four things, with weights fixed before the builds start: visuals 30, feel 30, team speed 25 and load time 15, out of 100.
- The winner's build becomes the start of the game.
- This Mac is far stronger than most computers, so its speed numbers show trends only. Every build also records how hard its lightest version works the graphics chip, as a stand-in for weaker machines, with no limit set; it breaks ties.

## How the build-off runs

1. **One review, then the freeze.** Another company's model reviewed this kit once, for S1s only: anything that makes a build impossible or the comparison unfair. It found one, which the lead fixed, and both files became version 1.0.0, frozen, before any team got its brief. Every other finding goes on a list for the real game, never into the test.
2. **The rest of the kit.** The lead adds the shared models and sounds (`assets/`), a small module every build uses for the roost's numbers and for where Tassel points (`roost-core/`), the measuring tools (`harness/`), and the fixed camera paths and the spots, solids and walks the movement and contact measures use (`routes/`). The shared assets are exported from what exists, as it is: their known flaws are listed in the manifest's notes, and nobody fixes them for M1. No character or prop has to pass a quality gate first. The proofs listed in `m1-roost.yaml` (`proofs_before_1_0_0`) show that the measuring works, each before its step is first used: the measuring tools on their stub page, the roost module in three browsers' engines, Safari's engine drawing with WebGPU under the test tools, every team's setup and sandbox, the critics' channels, and the shared assets loading. The files for the speed tasks stay sealed, outside the repo, until the deadline; the lead proves their checks on the stub page during the building, and only after the deadline do they go into `tasks/`, in the speed runs' own copies of the builds, never in the repo.
3. **Building, 72 hours for each team.** On 2026-11-07 the shared assets go into the kit, the briefs go out and four teams start; the fifth starts on 2026-11-08 from 03:00. Each team builds the piece in its own copy of the repo, from the same spec and the same files, for 72 hours from its own start. Two teams have a go/no-go at hour 24, which their briefs give. Teams can run the measuring tools on their own build in Chrome as often as they like, except while the lead's Safari reports run. At hour 36 of each team's building, the lead runs Safari's part of the measuring on that team's latest commit and gives the team its report, once; every team stops its builds and test runs from an hour the briefs name until the lead says the round is over.
4. **The deadline.** Each team's deadline is hour 72 of its own building, and its last commit before then is its build. The speed tasks stay sealed until the last team's deadline.
5. **Gates.** Every build must pass every gate, or it's out. In short: the roost plays from start to finish in every order of the runaways, each reached the way the piece says (climbing, pushing, walking near), and always ends with all ten perched, the tally and its number at 10, the ten chimes, the bell and Rafi's cheer; it plays by touch, by keyboard and mouse, and by controller; the camera works on its own; the frame rate stays smooth in Chrome and Safari, in play and in the busiest moment, on whichever graphics path the engine draws with (WebGPU, or WebGL2 for an engine that has only that); nothing crashes in a 30-minute run, and when the graphics device is lost the game recovers, inside the page or by one reload it starts itself, with no error shown and the roost unchanged; the roost's math gives the same answers in Chrome's, Safari's and Firefox's engines; it makes no calls to other sites; controls answer in the first frame drawn after the input, the camera keeps the child in view (inside the bakery too), and every fall returns within 2 seconds; and no engine logo or splash screen shows. There's no download limit: the user dropped it on 2026-10-27. A team whose build fails a gate gets the same 24 hours as every other such team to fix only that, then the full gate check again.

   Movement and contact are measured, not gated. The measuring tools report each build's run and walk speeds, jump, mantles, steps, slopes and drops against the ranges every build tunes to (run 3.5 to 5.0 m/s, jump 0.7 to 1.0 m, auto-mantle 0.5 to 1.3 m, step-up 0.3 m, slopes to 35 degrees, drops to 4 m), and check the 2 mm contact numbers. They count inside the feel score: a run in which the player passes through something solid or gets stuck fails a feel checklist item, with the run's evidence, and never knocks a build out.
6. **Judging, after the last deadline, in a fixed order and as long as it takes:** the gates, the fix window only if a build needs it, the measurements and captures, the checklist, the critics and the speed tasks. Nothing is cut to save time, and nothing is scored until every build has all of its runs.
   - Visuals: Gemini, Grok and fresh Claude critics rank the builds' stills, and the critics whose apps can watch video rank the videos for how things move, without knowing which engine made which. They also say whether each gap between builds is small or large. On each camera path, only the builds that pass the checklist items for what it shows are ranked; the others get nothing for that path.
   - Feel: a fixed checklist of 23 items, plus critics' scores for movement, the camera, Tassel and the Gearlings, from the playthrough and the walk through the bakery. What the measuring tools measure is never sent to critics. Items that need eyes are judged by two critics from different companies, or by two sessions from one company when only its app can take the material, and a third critic settles any disagreement; the lead never decides one. An item is left out for every build only when no company's critics can judge it for every build, after up to four tries for each session.
   - Team speed: one fresh AI that built none of the builds does the same five small tasks in each build, twice each. The tasks stay sealed, outside the repo, until the deadline, so no team can prepare for them; once the lead has proven their checks, during the building, the scoring sheet carries the sealed file's fingerprint (its SHA-256), so anyone can check afterwards that they never changed. Each run works in a sandbox that can't reach the sealed tasks, and one company whose app can watch video reviews every run. A build with a feature the spec neither asks for nor allows is thrown out. Faster scores higher.
   - Load time: points for reaching first play faster, compared with the fastest build whose first-play check passes. There's no time limit.
7. **The winner.** The highest total wins. Totals within 2 points are a tie (4 points if the teams weren't staffed the same way), broken by feel, then by how little graphics work the build's lightest version needs on this Mac (the stand-in for weaker machines), then by visuals. With three or more tied, each step drops every build the step's best leads by its margin; if more than one is left after visuals, the lead decides and writes down why.
8. **The user's look.** If the top two differ in a way a child would feel, the user gets a short side-by-side video and the builds to try, as an update. Nothing waits on it.
9. **The record.** The lead writes a decision record with every team's report, every score and how it was added up.

## The two files

- `m1-roost.yaml` is the spec: what every team builds, what's in and out of the piece, the shared files, the test hook the measuring tools use, the camera paths for judging, how builds are measured, the report each team writes, and the gates.
- `m1-scoring.yaml` is the scoring sheet: the weights, how each of the four is measured and turned into points (the movement and contact measures among them, inside feel), the tie-breaks, and what gets a build thrown out.

## How to read them

Each item in the files says where it comes from:

- `contract:` points into the slice contract (`docs/slice/contract.yaml`), the game's own rules. The kit repeats them and never changes them.
- `says:` gives the exact words of the contract, the plan or the user, or of the gate table (`docs/performance.md`), and names its source when it isn't the contract.
- `gate:` is a row of the gate table in `docs/performance.md`, or a list of rows.
- `tests:` names the contract's acceptance tests (`docs/slice/generated/acceptance.md`).
- `build_off_choice:` (BOC-01 to BOC-104), always with a `why:`, is a choice made only so every team builds and is measured the same way. It holds for M1 only. It is never a game rule. The numbers are labels, not an order.
- `open_question:` (OQ-02 and OQ-04 to OQ-13; the others went with what they asked about) is something the contract doesn't settle. The build-off choice next to it holds for M1. The lead settles the question for the game, and asks the user where it's about what the game is or how it works. A settled question keeps its id: `settled:` takes the place of `meanwhile:` and says how it was settled, and the items it touches point to it with `settled_question:`.

When the winner's build goes on into the game, the lead lists every build-off choice in it, takes out the pieces that exist only for testing (the islet and the collision post), and settles the rest through the slice contract, asking the user wherever one is about what the game is or how it works.

The files are written so that older and newer YAML readers read them the same way.

## Who changes them

Only the lead changes these two files. Every change gets a new version number, is listed at the bottom of the file, and goes to every team at the same time, in the same words.

Once the builds start, the scoring rules never change: not the weights, the formulas, the gates, the tie-breaks or the rules for throwing a build out. If a measuring step proves impossible before any build has been measured, the lead swaps in the nearest equivalent and tells every team at once. The one thing written in after the start is the sealed file's fingerprint, once the lead has proven the speed tasks' checks.

## Status

Version 1.0.0, frozen on 2026-11-06: the fourth draft, 0.12.0, cut to the minimum by the lead's rulings of 2026-11-06 (M1 to M14), then fixed after its one review by another company's model, for S1s only. From day 0, when the briefs go out, only wording changes and the swap of a measuring step that proves impossible before any build is measured are allowed. The changes entry at the bottom of each file names everything that was cut and the ruling that cut it.

## Open questions for the lead

- **OQ-02.** Do the counting chimes play only at the end, or also one as each Gearling lands? For M1, only at the end.
- **OQ-04.** Can an engine that draws only with the older graphics path (WebGL2) enter? **Settled:** yes. It meets the same gates on WebGL2, which counts only for an engine that has no WebGPU web export.
- **OQ-05.** The busiest-scene gate names townsfolk and a herd, which this piece doesn't have. **Settled:** for M1 it uses this piece's busiest moment (the ten Gearlings, Tassel, Rafi and the player); townsfolk and a herd come in M3.
- **OQ-06.** What undo and reset mean at the roost. They're out of M1.
- **OQ-07.** The numbers for the jump-forgiveness tests. For M1, 0.15 seconds each way. The tests are now on the feel checklist, not in a gate.
- **OQ-08.** Is the number under Rafi's tally the count of Gearlings home, and are fives drawn as four marks with a fifth across? For M1, yes to both.
- **OQ-09.** The stability gate's 30-minute run has fast travel between areas while it rains, and this piece has neither. **Settled:** for M1, the 30-minute run plays the piece and jumps between far-apart spots instead.
- **OQ-10.** What is the roost's "station camera", the one every counted thing must be visible from? For M1, the roost framing's last view and the camera while the chimes play.
- **OQ-11.** When the graphics device is lost, must the game recover in the same page, or may it reload itself? **Settled:** either way: inside the page, or by one reload the game starts itself, back at a safe spot with the roost unchanged and no error shown. The recovery time is measured and reported, with no limit.
- **OQ-12.** May a build use the roost module rewritten in its engine's own language? **Settled:** yes, if it passes the same golden cases in all three browsers' engines.
- **OQ-13.** How is Plum's walkable bakery built and checked in this piece? **Settled** by the lead's ruling M1: it is build C of the bakery prototype, with its yard, the trellis and the roof's walkable part; it is one room, so nothing has to hide or load; its door stands open or opens as the player comes near; and indoors the light changes and the camera works in the small room.

OQ-01, OQ-03 and OQ-14 asked about Tassel's help and its lines, which are out of M1. They go to the real game with them.
