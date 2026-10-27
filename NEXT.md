# Next

Read this first when picking the work up (a new thread, or `/loop`). Then `CLAUDE.md`, `docs/plan.md` (its first section, "Changes since your approval", wins over the rest of it) and `docs/backlog.md`. Update this file at the end of every working session.

## Running now (resumed 2026-10-26, about 22:45)

The user paused the work at about 19:25 and had the background jobs stopped at about 19:35, then said: "We can pick up where we left off with everything / I have plenty of credits to keep working". The seven workflows resumed in this thread at about 22:45, from where they stopped; a new thread would restart them instead. Their work is in `~/ai-runs/<job>/`, unchecked until the lead verifies it:

- the kit draft's last revision (`kit/`);
- the web export tool (`export-test`);
- the hands (`hands`) and the feet (`feet`);
- the Gearlings (`gearlings`) and Tassel (`tassel`).

Started at about 22:55, against the kit's 0.10.0 draft: roost-core and the measuring harness (`kit/roost-core/`, `kit/harness/`, scratch in `~/ai-runs/harness/`), with a stand-in build to test the harness on, then a Codex review and fixes. The camera routes (`kit/routes/`) and the five speed tasks (`kit/tasks/`) wait for the kit's 1.0.0 and the ground asset.

Found since the backlog was written, for the kit's 1.0.0 fix (next action 1):

- The kit's references to the slice contract move to 1.3.0, which changes only the mastery rules (nothing in the roost piece).
- Perches at least 0.45 m deep: a perched Gearling takes up to 0.40 m, and the draft says 0.3.
- A roost frame about 4.2 m wide, to fit the perch span. Tripo's is 2.6 m.
- The Gearling files exactly as `tools/art/gearling_kit.py` writes them: its part names, axes and root extras.
- The PalmSocket and PinchSocket bones from `tools/art/hands.py`.
- Tassel exactly as `tools/art/tassel_kit.py` builds it.
- The walkable bakery, built the way the side chat's comparison picks. Its Tripo tests (`~/ai-runs/buildings-research/contact-sheet.png`) pointed to an outside made in parts with real door and window openings and the inside rooms as separate models, joined in Blender; five AIs are now comparing that with every alternative, and Devin is building the bakery three ways. This waits for the side chat's approach.

## Where things stand (2026-10-26, evening)

- **M0 (studio setup) is done.** Every gate passed (`docs/verified.md`, `docs/test-results.md`): the safety guard, tested live in Bypass mode; the repo with its commit and push checks, pushed to `origin`; the helper sandbox (49 checks); the free tools; every helper finished a trivial job in its own clone with no connectors loaded (`docs/runbooks/helpers.md` has each helper's tested command and switches); and a fresh Claude picked the work up correctly from this file. The user said to keep the commit and push checks as they are and stop working on them. The M0 update went to the user on 2026-10-26.
- **The user changed course after approving the plan** (`docs/decisions.md`; the plan's change list has each change). No Chromebooks or iPads are bought: the game targets current browsers with WebGPU on modern machines, and old devices and the older graphics path (WebGL2) aren't goals. Speed is measured on this Mac, an M5 Max far stronger than most modern machines, so its numbers show trends. Plain three.js is out (the user wants a game engine), and Grassworks is a reference for our own grass. OpenRouter is only for what the subscriptions don't cover. Live Tassel's AI provider is open again. The Gearlings get variety everywhere, characters get natural hands and fingers, and models are split into parts so feet and boots move naturally. Claude cut M1 to about 1 week, on this Mac.
- **Places you walk into:** the user said some buildings and large objects must be places to enter and explore, and picked nine (the plan's change list names them). Plum's bakery becomes walkable in M1's roost piece, so every engine is judged on interiors. The side chat is researching how they're built (Tripo and Blender, each engine, the camera indoors for six-year-olds, moving things you walk on), and its approach decides how. The slice contract lists them (since version 1.2.0), with their insides in its asset list. The building models made so far are outside shells: they stay as references and far-away versions.
- **The slice contract is binding at version 1.3.0.** `docs/slice/README.md` lists what changed in each version.
- **Skills can move back a stage.** The user said: "Yes: after two missed checks in a row, an independent or secure skill drops back to applied. The child never sees it." The contract took it in as 1.3.0 (`mastery.demotion`).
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

1. **Fix the kit as 1.0.0.** Once the drafter's last revision is done, Codex (read-only) and Gemini (plan mode) each review `kit/m1-roost.yaml` and `kit/m1-scoring.yaml` with `~/ai-runs/kit-review-1/prompt.md`. The lead checks every finding, then fixes both with the fold-ins `docs/backlog.md` lists (M1, "Kit review") and the ones above, the walkable bakery among them once the side chat's approach to walk-in places arrives. This comes before any builder gets a brief.
2. **Verify the shared characters, the Gearlings and Tassel:** close-up renders of the hands, the foot check on every walk and run, the Gearlings' parts and counting poses, and a review by another company's model.
3. **Make the kit's shared code and files,** each verified: the counting module every build uses (`kit/roost-core/`), the measuring tools (`kit/harness/`), the fixed camera routes (`kit/routes/`), and the five speed tasks' files and checks (`kit/tasks/`).
4. **Make the kit's assets:** the props as game files, the bakery's inside, the haven ground, the islet, the far islands, the small textures, and Rafi's and Tassel's lines, all exported into `kit/assets/` with its `manifest.json`, within the kit's download budget.
5. **Each builder's command mode is tested** (`docs/runbooks/helpers.md`, "Build and test runs"). Claude can install, build and browser-test; Devin builds and browser-tests once its packages are installed for it (smart mode won't install them). Codex can't start a browser or Unity inside its sandbox, so a Codex team's browser tests and Unity builds need a runner outside it. Kimi works on a software GPU in the studio sandbox; Godot's export there needed one sandbox rule, now made and tested (a sandboxed export starts in Chromium), because the side chat's draft line-up gives Godot a day-1 go/no-go. A Codex or Kimi team's real-browser checks need the harness's check for sandboxed builders (`docs/backlog.md`), to be added once the harness job is verified. Weigh this when assigning teams.
6. **When the side chat's engine research arrives:** settle the engine line-up, write each team's brief, then run the build-off on this Mac (M1 is about 1 week in all), each team in its own helper clone. No team starts before steps 1 to 5 are done. No builder judges its own engine. The winner's build becomes the start of the game, and work goes straight on into the slice.

## Waiting on the user

- Git LFS billing (step 7 in the plan's "What I need from you"), before the art passes GitHub's free 10 GB. `art/` is about 1.6 GB now. Not urgent.
- App and site permissions (step 9), as they come up.
- The `/loop` test waits for the user to start a loop (`/loop Continue Aetherwild from the backlog`).

The side chat is researching the engine line-up, the options for live Tassel's AI provider (with each option's cost per child per hour), and how to build the walk-in places. Live Tassel is M3 work, with nothing to build for it now. Its Claude workflows stopped part-way twice at the account's limits (about 19:30 and 23:30), so at about 23:50 it moved the research to the other AIs (`~/ai-runs/`): the same walk-in brief to Codex, Gemini, Grok, Devin and Kimi to compare (the user: "If Tripo is not the right choice to build interactive, explorable buildings. Then we can research and use whatever is necessary. Again, we're not limited by anything. We need the best"), Devin building Plum's bakery three ways in Blender (`.helpers/bld-proto`), and the engine checks it couldn't finish (feasibility and the 5 MB gate, hands and feet per engine, a devil's advocate). Early sizes: a minimal Unity 6.6 WebGPU build is about 7.6 MB before its first frame and a bare Godot 4.7.2 one about 6.9 MB (Brotli), both over the 5 MB first-frame gate; Codex is checking whether stripped builds fit. Its Tripo building tests are done (`~/ai-runs/buildings-research/`).

Remind the user only when a step becomes the blocker.
