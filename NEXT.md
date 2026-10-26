# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` (its first section, "Changes since your approval", wins over the rest of it) and `docs/backlog.md`. Update this file at the end of every working session.

## Where things stand (2026-10-26, evening)

- **M0 (studio setup) is done.** Every gate passed (`docs/verified.md`, `docs/test-results.md`): the safety guard, tested live in Bypass mode; the repo with its commit and push checks, pushed to `origin`; the helper sandbox (49 checks); the free tools; every helper finished a trivial job in its own clone with no connectors loaded (`docs/runbooks/helpers.md` has each helper's tested command and switches); and a fresh Claude picked the work up correctly from this file. The user said to keep the commit and push checks as they are and stop working on them. The M0 update went to the user on 2026-10-26.
- **The user changed course after approving the plan** (`docs/decisions.md`; the plan's change list has each change). No Chromebooks or iPads are bought: the game targets current browsers with WebGPU on modern machines, and old devices and the older graphics path (WebGL2) aren't goals. Speed is measured on this Mac, an M5 Max far stronger than most modern machines, so its numbers show trends. Plain three.js is out (the user wants a game engine), and Grassworks is a reference for our own grass. OpenRouter is only for what the subscriptions don't cover. Live Tassel's AI provider is open again. The Gearlings get variety everywhere, characters get natural hands and fingers, and models are split into parts so feet and boots move naturally. Claude cut M1 to about 1 week, on this Mac.
- **Places you walk into:** the user said some buildings and large objects must be places to enter and explore, and picked nine (the plan's change list names them). Plum's bakery becomes walkable in M1's roost piece, so every engine is judged on interiors. The side chat is researching how they're built (Tripo and Blender, each engine, the camera indoors for six-year-olds, moving things you walk on), and its approach decides how. The slice contract doesn't mark them yet. The building models made so far are outside shells: they stay as references and far-away versions.
- **The slice contract is binding at version 1.1.0.** `docs/slice/README.md` lists what changed from 1.0.0.
- **One question waits on the user:** whether a skill can move back to "applied" after two failed checks in a row (`mastery.demotion` in the contract, written as a proposal). Until they answer, stages only move forward, as the plan describes.
- **M1 is under way, on this Mac.** The engine teams' briefs wait for the side chat's engine research. Everything that needs no engine is being made now:
  - **The kit** (`kit/`, guide in `kit/README.md`): the spec `kit/m1-roost.yaml` and the scoring sheet `kit/m1-scoring.yaml` are 0.9.0 drafts, not yet reviewed, and don't have the walkable bakery yet. Finish these; don't write a new spec. The kit's shared code and files (`kit/roost-core/`, `kit/harness/`, `kit/routes/`, `kit/tasks/`) and its assets (`kit/assets/`) don't exist yet.
  - **Which gates apply in M1:** `docs/performance.md`, "Which gates apply when". M1's busiest scene is ten Gearlings, Tassel, Rafi and the player, and its stability run has no fast travel, other areas or rain, because the roost piece has none. The townsfolk, the herd and fast travel in rain are M3's.
  - **The ten Gearlings** are designed (`docs/concepts/2026-10-26/gearlings.md`). Making their models from Tripo's segmented parts (`tools/art/gearlings/`) is under way, not finished.
  - **Rafi and the Skywright** are getting finger bones and segmented boots (`tools/art/`, `art/3d/characters/`). Tassel's model is being made too.
  - **The props** from Tripo (the roost frame, chalk board, barrel, trellis, dock and bakery) match their references. Before they go in the kit: the barrel is hollowed so Nugget fits inside, and every prop gets the kit's real size, a floor pivot and its markers. Islands A and C are redone before the style lock (M2).
  - **A web export tool** (KTX2 textures, meshopt meshes) is being written. Textures matter most: at 1024 px with ETC1S compression, the roost frame is about 1 MB.
  - **Each builder's command mode** (Codex with Unity, Kimi in the sandbox with Godot, Devin, and a Claude helper) is being tested: installing packages, building, and testing the build in a browser, in their own clones.
  - **Sound:** the counting chimes, the bell of ten and three wind loops are made (`audio/game/`, listed in `audio/manifest.yaml`, made by `tools/audio/`).
- **Not committed yet:** `art/`, `kit/` and `tools/art/` hold work in progress. Each piece is committed after the lead has verified it; the backlog says how each is checked.
- Xcode 27.1 is set up, so git, Homebrew and the iPad and iPhone simulators work. The OpenRouter key is saved and works, and mkcert's root certificate is installed, so this Mac trusts the local server. Safari's remote automation and BrowserStack are dropped: Playwright's WebKit browser and Xcode's simulators test Safari's engine.
- This thread runs in Bypass permissions mode; the plan suggested Auto.

## Next actions, in order

1. **Fix the kit as 1.0.0.** Codex reviews `kit/m1-roost.yaml` and `kit/m1-scoring.yaml` read-only, then the lead fixes both with the fold-ins `docs/backlog.md` lists (M1, "Kit review"), the walkable bakery among them once the side chat's approach to walk-in places arrives. This comes before any builder gets a brief.
2. **Mark the walk-in places in the slice contract** (its next version): the nine places, with their interiors in the asset lists.
3. **Verify the shared characters, the Gearlings and Tassel:** close-up renders of the hands, the foot check on every walk and run, the Gearlings' parts and counting poses, and a review by another company's model.
4. **Make the kit's shared code and files,** each verified: the counting module every build uses (`kit/roost-core/`), the measuring tools (`kit/harness/`), the fixed camera routes (`kit/routes/`), and the five speed tasks' files and checks (`kit/tasks/`).
5. **Make the kit's assets:** the props as game files, the bakery's inside, the haven ground, the islet, the far islands, the small textures, and Rafi's and Tassel's lines, all exported into `kit/assets/` with its `manifest.json`, within the kit's download budget.
6. **Finish testing each builder's command mode** and write the working commands into `docs/runbooks/helpers.md`. The runbook covers edit-only runs so far.
7. **When the side chat's engine research arrives:** settle the engine line-up, write each team's brief, then run the build-off on this Mac (M1 is about 1 week in all), each team in its own helper clone. No team starts before steps 1 to 6 are done. No builder judges its own engine. The winner's build becomes the start of the game, and work goes straight on into the slice.

## Waiting on the user

- The mastery question above. It doesn't block anything.
- Git LFS billing (step 7 in the plan's "What I need from you"), before the art passes GitHub's free 10 GB. `art/` is about 1.6 GB now. Not urgent.
- App and site permissions (step 9), as they come up.
- The `/loop` test waits for the user to start a loop (`/loop Continue Aetherwild from the backlog`).

The side chat is researching the engine line-up, the options for live Tassel's AI provider (with each option's cost per child per hour), and how to build the walk-in places. Live Tassel is M3 work, with nothing to build for it now.

Remind the user only when a step becomes the blocker.
