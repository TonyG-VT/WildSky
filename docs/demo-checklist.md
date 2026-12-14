# Aetherwild's playable demo: the one checklist

Every job reads this first. It's made from the user's direction (`docs/direction.md`) and the design they approved on 2026-12-06 ("Yes, start it": `docs/superpowers/specs/2026-12-05-playable-demo-design.md`). Each item's source is in brackets: [D§n] is the direction's section n, [P§n] the design's part n, [user date] the user's own words in `docs/decisions.md`.

**How to use it.** If your job seems to need something that isn't here, don't build it: put it under problems for the lead. An item is ticked only with evidence beside it: a film and its time, a picture, or a test result (command and output), and which copy it was. The lead ticks items; jobs report the evidence. Every piece and its owner is in `~/Code/nerdy-games/docs/aetherwild-demo/pieces.md`; this page is what "done" means for each part.

**The order** [P§5]: look check 1, Copy A (the lesson), look check 2 (the style lock), Copy B (the whole way through), Copy C (the CTO's). No dates: the work runs 24/7 within the Claude accounts' limits until it's done [user 2026-12-06]. While a review waits, everything that doesn't depend on it keeps going.

## Rules that hold everywhere

- [ ] No copy goes to the CTO with a known rough spot; a round is clean when nothing blocks, nothing must be fixed and nothing a player would notice is left [D§1].
- [ ] Every part judged like a critic, beside the best finished work (the instructors' courses; the approved style frames and cast picture) [D§1, user 2026-12-05].
- [ ] Characters, creatures and everything used, touched or seen up close end up the studio's own, edited in Blender from the best base (free premade, Tripo, existing pieces, course builds) or built from scratch; paid models only after the user's yes [user 2026-12-05, 2026-12-06; P§2, P§10].
- [ ] Nothing on the Anthropic key without the user's yes [D§9 step 12].
- [ ] No new names but the ones the user approves at look check 1 [D§9 step 8].
- [ ] Every word a player hears or reads passes the story room's checks and the slop check [D§9 step 8, P§8].
- [ ] Every film anyone sees passes the shake check (`build-checks` skill, `shake.py`) [user 2026-12-05].
- [ ] Each finished course-lesson piece passed by the user before it enters the game [user 2026-12-05, P§10].
- [ ] The rules stay plain code the engine can't reach, with tests in Node [P§11].
- [ ] WebGPU only: test runs fail if `device.isWebGPU` is false [D§8, P§11].
- [ ] No calls to any other site [D§8].

## Before Copy A

- [ ] Everything that existed only on this Mac is saved to GitHub (after the .blend key check, gitleaks and the kit's secrecy scan); the export tool's fixes committed; the M1 tools load the game's own copies; Kimi's climb round 8b reviewed and brought in [D§9 step 4; job 1].
- [ ] Engine proof 1, characters: pass marks set first; pass, or the Babylon.js 9.34 fallback started [D§9 step 6; job 2].
- [ ] Engine proof 2, movement, the moving ferry deck included [D§9 step 6; job 3].
- [ ] Engine proofs 3 and 4: walking in from a cold cache with no stall; three lost graphics devices per browser, recovering at a safe spot [job 4].
- [ ] Engine proof 5: 60 frames a second in the busiest scene for 30 minutes, Chrome then Safari; the lowest tier's GPU time recorded [job 5].
- [ ] The game's base from Riverheart's `build/b9-10`, renamed, with the gate command [D§9 step 5; job 6].
- [ ] The base-body trial's verdict, with pictures and a short film [user 2026-12-06; job 19a].
- [ ] The free-model scout's list [job 19b].

## Gearlings (the user, 8 December)

- [x] Redesigned as Rafi's clockwork crew: the child works out the math and the Gearlings carry it out, in every kind of math; each has its own body, colour, face and skill, the same clasps and sockets, and one fold into the same 20 cm block, the world's unit; ten link into a wheel (docs/decisions.md, 2026-12-08).
- [x] The look: Look C, little machines (the user: "Go with Look C"; ~/ai-runs/aetherwild-demo/look/gearlings-v2/look-C.png).
- [ ] The ten built in 3D, the digger first, each with real 3D eyes and lids, working parts, the fold, its clasps and every move; passed by the user (jobs gearling-digger, then gearling-models-a, -b and -c).
- [ ] At the roost each Gearling parks on its pad and folds into its block: a full roost is ten blocks in two rows of five (the user approved, 2026-12-08).
- [ ] Ramps, the crawler's winch or the hopper's jump wherever a wheel can't go.
- [ ] Names for the ten, after the look (the user: "Their names can change").

## Fable jobs (the user, 8 December)

- [ ] Rafi's talking face (real eyes, lids, teeth, tongue, jaw, mouth shapes, expressions), proven in the game; its recipe for the others (job rafi-face).
- [ ] Captain Gale, Mara, Bea, Orin and Plum in 3D with fingers, talking faces and moves (jobs cast-gale-mara-bea, cast-orin-plum).
- [ ] Tassel in 3D from the passed look (job tassel).
- [ ] The child's moves: pick up, carry, place, push, pull, climb a ladder, hands that grip (job child-moves).
- [ ] The great tree, its piece on Highwind Haven and its roots: three pictures for the user to pick from (job great-tree-look).
- [ ] The first-grade gameplay design and build plan redrawn from the story, for the user's yes (job g1-redraw).

## Look check 1 (one message to the user)

- [x] Sent 11:20 AM and again about 3:50 PM; the user's answers are in docs/decisions.md (2026-12-06): a grander windmill and watermill (E's mill, D's fall, magic water from within the island), a fifth look (A, blonde braids), the ferry redesigned (C1, flying bow first), voices picked for Gale, Mara, Plum, Orin, Bea and Rafi (Chutki), Tassel recast, Ivy added to the names. The user, about 4:30 PM: "Sure, that works as an opening shot, but again, I don't know why you're so set in stone with me needing to approve this picture (when the opening shot probably isn't going to be static and needs to move, like we learned in this AI game studio for proper shots)." Then: "I never said, \"Don't show me pictures of what to approve in looks and things like that.\" I just said, \"You're approving the opening scene in motion.\" A picture doesn't capture that." Looks keep going to the user as pictures for pass or fail, and the opening scene is approved in motion. How other moving scenes come to the user is not decided: the studio thread asked the user at about 4:45 PM, after the user wrote: "Have no idea what it means or why scenes are approved in Motion, so I need an explanation of that because it just started taking my words and automatically making decisions without checking." The opening shot moves: it starts behind Gale at the wheel and glides forward down the deck to the child at the bow as the islands come into view (guide: ~/ai-runs/aetherwild-demo/look/frames3/sheet-in/A1-from-behind-Gale.jpg), with smooth, eased moves (movement-and-camera skill).

- [ ] Two style frames: the ferry at dawn, the roost by day [D§7; job 9].
- [ ] The cast picture: four Skywright looks (two girls, two boys), Tassel, Rafi, the ten Gearlings with their names, Captain Gale, Mara, Plum, Orin, Bea, and the few background people [D§4, D§7; job 9].
- [ ] Where Gale's ferry docks each morning, and Tassel's tail length, settled in the cast picture [D§4].
- [ ] The town map [D§7; jobs 9, 12].
- [ ] About eight names for the child to pick from [D§4].
- [ ] One listening file of voices to pick from, each speaking part with two or three truly different options [D§7; job 10].
- [ ] The story and the whole script from the story room, every suggestion in one numbered list [P§8; job 7].
- [ ] The lesson and how it plays, in plain words [D§7, P§7].

## Copy A: the lesson (Rafi's roost alone, built pieces as stand-ins, labelled)

- [ ] Rafi's three: the child counts them; Rafi waits however long it takes [P§7].
- [ ] Finding the seven: two up the brass-rung trellis on Plum's roof, one in the barrel (push it), four in the long grass (walk near and they follow), in any order [D§5].
- [ ] Followers keep up at a run and never vanish or jump [D§6].
- [ ] Counting them up: start from Rafi's number, tap each newcomer, each hops to its numbered perch; starting again from one bumps perch 1; counting one twice finds a gap; past ten there's no perch; a miss ends that count [P§7].
- [ ] Counted Gearlings hold perfectly still while counted; a glint shows who's been counted [P§7].
- [ ] The cover over the top row at five, chalked 5 [P§7].
- [ ] The count of ten rings the bell of ten; Rafi cheers [P§7].
- [ ] The jolt and the check: the brass bell bar on the roost (numbers with dots under them), too few leaves one waiting, too many rings for nobody, tries again until right; the first answer is the evidence [P§7].
- [ ] The last two, Rafi remembers what the child did, and he still knows after closing and reopening [D§5, P§7].
- [ ] Rafi's tally: marks in fives with the number underneath, never disagreeing even for a moment [D§5].
- [ ] Tassel's help only when stuck, the child choosing to take it, every level and timing in the contract, never saying the answer or "wrong", no arrow on screen [D§5].
- [ ] The sound-off version plays all the way through [D§5, D§6].
- [ ] Every Gearling saved the moment it perches; followers return to where they were found if the game closes [D§5].
- [ ] The camera frames all ten perches with nothing blocking them, Rafi included [D§6].
- [ ] Climbing the trellis, pushing the barrel, jumping, climbing onto ledges, and a fall returned by Tassel's thread within 2 seconds [D§6].
- [ ] Real eyes and a rigged face proven on the stand-ins, the whole face moving as they talk, listen and react; mouths timed to every line [user 2026-12-05; job 11].
- [ ] Rafi's chalk stick, a chalk mark fast enough for landings about 1.5 s apart, his arm clear of his head, a spot that doesn't hide the tally [D§4; job 11].
- [ ] The long grass hides the four and ripples toward a goal when the child asks the way [D§5; job 13].
- [ ] The menu: pause, separate volumes, captions on or off and bigger, full screen, back to the last safe spot, quit; the grown-up step [D§6].
- [ ] The extras that fit Copy A (part 9's 1, 2, 4 and 5) [P§9].
- [ ] Frozen, the full gate passed, films made (a full play with sound, Tassel helping a stuck child, the sound off), the build report written, a check round and a look round clean, the user's listening file [D§9 step 7].

## Look check 2: the style lock

- [ ] A few finished pieces in the game under five lights (dawn on the ferry, day in town, indoors, golden hour, dusk), the pilot character among them; the rest of the art starts after the user's yes [D§7, P§5].

## Copy B and Copy C: the whole demo

- [ ] The title screen is the game itself: the ferry at dawn behind "Aetherwild", one big start button that also starts the sound [D§3].
- [ ] Picking a look (first tap waves and says hi, second picks) and a name (Tassel asks on the ferry; first tap says it, second picks) [D§3, D§4, P§14].
- [ ] Dawn on Captain Gale's sky-ferry: deck and cabin to walk while it sails; islands and threads of light glimpsed through cloud [D§3].
- [ ] Tassel's entrance: the gust, the tangle of glowing thread, "Oh! The whole loom's in a tangle!", names traded [D§3].
- [ ] Docking at Highwind Haven: over the plank gap, up the crates, down the grassy bank; the windmill leaning and jerking, Orin's tower stuttering, Plum's cold chimney, Bea's tilted scale; Rafi runs up [D§3].
- [ ] Mara on the windmill's scaffold; Plum, Orin and Bea at their troubles, each with a short line the first time the child comes close; a few background people, each different [D§3].
- [ ] The ferry's cabin and Plum's bakery walked into; other doors shut, windows lit [D§3].
- [ ] The ending: the windmill groans and lurches, the camera eases toward it (8 seconds at most, skippable), the end card with keep exploring or back to the title [D§3].
- [ ] Every speaker on screen with a moving mouth and real eyes, every line voiced whole and captioned, each word lit as it's said [D§7, user 2026-12-05].
- [ ] Voices all truly different, from the user's picks [D§7].
- [ ] The music: the Haven theme out of tune under the windmill's drone, the title's and the end card's music, the Gearlings' ticking joining at ten [D§7].
- [ ] Every sound from the direction's list, through blind listening rounds [D§7].
- [ ] All eight extras the user approved [P§9].
- [ ] Saves at the look, the name, docking, each perch, all ten home and the end card; a newer copy opens an older save; Chrome and Safari keep their own [D§6].
- [ ] The grown-up page: plain facts of what the child did and the help used, never speed, percentages or comparisons, and which copy this is [D§8].
- [ ] Loading picture from the first moment; nothing freezes when a new place appears; the first load measured on 25 Mbps and 7.2 Mbps [D§8].
- [ ] A plain message for a browser that can't run it; a plain picture and a try-again when loading or the graphics fail [D§8].
- [ ] Every gate in `docs/performance.md` as it applies to the demo: frame rate, the busiest scene with everyone on screen, stability with a lost device, math, network, feel, characters, movement, world [D§10].
- [ ] Runs well in Safari too (the CTO may open the link there) [P§2].
- [ ] Every route played: the groups in every order, each step of help, the sound off, closing and reopening at every save point [D§10].
- [ ] A check round and a look round clean; every merge reviewed by another company's model [D§9 step 7].
- [ ] The contract's acceptance tests for the arrival and the roost, changed only where the direction and design say [D§10].
- [ ] The lead plays it from start to end [D§10].
- [ ] The user's listen, then the user's play, then one more fix round [D§9 step 5, D§10].

## What the user gets with the CTO's copy

- [ ] The Netlify upload, at the user's word [user 2026-12-05].
- [ ] Exact steps to start it (the mouse or menu way first, keys named as on a normal keyboard) [D§10].
- [ ] A one-page card for whoever shows it: starting, the keys, skipping ahead, starting over [D§10].
- [ ] The films (a full play, Tassel helping, the sound off) and the one-page note written as vision, not status, up to sixth grade [D§8].
- [ ] Each copy's build report, what came from the library and what was added, which skills grew, what ran on Fable, and what it cost on the key (nothing planned) [D§10].
- [ ] Everything committed and pushed [D§9 step 10].
