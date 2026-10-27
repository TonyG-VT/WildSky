# Unresolved technical risks

Each risk: what could go wrong, how likely and how bad, what's being done, and when it's checked. Newest changes on top of each entry. Closed risks move to the bottom with the date and the evidence that closed them.

## Open

### Devices and performance

- **5. The graphics device can be lost mid-mission** (changed 2026-10-26: this was "WebGPU isn't on many school devices"; the game now targets WebGPU on modern machines, and nothing has to work on WebGL2). If it's lost, the game must recover at a safe spot. Checked in M1 and every milestone.
- **7. Safari can clear saved data** after a week without a visit, on any machine that runs Safari (changed 2026-10-26: adding the game to an iPad's Home Screen is no longer a goal). Mitigation: save codes and QR cards.
- **20. This Mac is far stronger than most modern machines** (added 2026-10-26). Speed is measured on it because it's the only machine we have: an Apple M5 Max with a 40-core GPU and 128 GB of memory. So its numbers show trends, not what an average laptop gets. Mitigation: quality tiers and the governor stay, because modern machines differ in power, and every benchmark report also records the lowest quality tier's GPU time per frame on this Mac, as the stand-in for weaker modern machines. The limit for that number is set from the M1 builds.

### Engine choice

- **8. The engine-free TypeScript packages and Unity or Godot** (changed 2026-10-26: this was weighed in M1's risk score, and M1 no longer has one). Unity's and Godot's web builds can call JavaScript, but the packages' exact-replay rules then have to hold across the bridge, or the packages need a C# or GDScript twin that passes the same golden cases. A twin is in the plan if Unity wins.
- **9. A fair comparison across the engine teams** (changed 2026-10-26: this was five builders; plain three.js is out, and the line-up isn't settled). Different AIs build different engines. Mitigation: one frozen spec and kit for the shared piece of the opening, the same assets and routes, the same benchmark report, comparison at equal completeness, blind visual ranking, a fresh agent for the speed tasks, a scoring sheet with its weights fixed before the builds start, and no builder judges its own engine.
- **21. The engine line-up isn't settled yet** (added 2026-10-26). The engine teams' briefs wait for the side chat's engine research. It's checking Unity 6.6's web builds, Babylon.js, PlayCanvas, Godot 4.7's web builds and Needle Engine, plus a wider sweep such as Cocos Creator, Galacean, Wonderland, Bevy, LayaAir and Defold. So far: Godot 4.7.2's web export uses only WebGL2, with no WebGPU, and Unity 6.6's web support has WebGPU code. Plain three.js is out ("we should use a Game engine so we don't have to built that part from scratch", `docs/decisions.md`), and Unreal stays out (no official web export). Meanwhile the engine-free M1 prep goes ahead: the spec for the shared piece of the opening, the scoring sheet and the shared assets.

### Content and learning

- **10. AI-made animation may not be good enough for the main characters.** The M2 animation check decides; a human animator who works in Blender is the fallback, which needs the user's yes (money).
- **11. Spoken numbers can be misheard** ("fourteen" and "forty", "fifteen" and "fifty"), and pauses can make a sentence sound like the wrong math. Mitigation: speech-to-text checks of every line, timing checks around "plus" and "equals", the K–2 teacher's spot checks.
- **12. Exact replay across browsers** (changed 2026-10-26: Firefox's engine joins Chrome's and Safari's, to match the new math gate). Mitigation: whole-number arithmetic and lookup tables only in the math, quest and learning packages; golden cases run in Chrome's, Safari's and Firefox's engines on every merge.
- **22. Our own grass has to tell separate islands apart** (added 2026-10-26). The game gets its own grass that works the way Grassworks does, built in whichever engine wins; `vendor/grassworks/` stays in the repo as the reference to learn from. Grassworks gets the ground's height from a single 8-bit map, made by looking straight down at one mesh, so it can't tell separate islands, or an island and the gap below it, apart. Our version must fix that, plus two more flaws: trampled grass falls in random directions and springs straight back, leaving no trails; and blades don't tilt on slopes. Nothing in Grassworks needs WebGPU, so any candidate engine can rebuild it.

### Studio setup

- **14. Git LFS budget** (changed 2026-10-26: the M1 build-off's shared Tripo models, textures and sounds are made now, so large files start arriving in M1, not M2). Pushes of large files stop after GitHub's free 10 GB unless the user adds billing and unticks "Stop usage" (plan step 7).
- **17. The Tripo Blender add-on's old API shuts off on 2026-10-31 at 16:00 UTC.** Its own panel tools stop and Blender can pause up to a minute on opening files; the Blender connector and `tripo_make` keep working.
- **18. Helper AIs can be tricked by what they read.** Mitigation: the safety guard; the helper sandbox for helpers without their own (tested with 58 checks and a headless Kimi gate), which closes the home folder, the Keychain, the clipboard, the screen, other apps and local servers; no connectors in helper runs, with each helper's switches tested in the smoke tests (2026-10-26: Codex had 45 plugins on, Gmail, Outlook and Vercel among them, and Grok and Devin read Claude's own connectors, Tripo and Blender included; `docs/runbooks/helpers.md`); read-only research agents; helper work reaches `main` only through a squash merge whose commit runs the commit check, git's own merge commits stop for that check, helper clones run no hooks and get no links out of their `node_modules`, and the push check scans every pushed commit (2026-10-26). Still open: the sandbox leaves the internet reachable, so a tricked helper could send out its own clone or its own sign-in; helpers with sandboxes of their own (Codex, Gemini, Grok, Devin, Claude) rely on those. Grok's and Gemini's own outward tools (Grok's feedback sender, Gemini's message sender) aren't blocked yet, and a new kind of connector an app adds later could slip past Grok's and Devin's switches.
- **19. Usage limits.** When any AI hits its limit, its work moves to another and the user is told, so they can buy more ("i'll buy more! So Use it!").

## Closed

- **3. The download budget is tight on slow school Wi-Fi** (closed 2026-10-27). The user dropped every download limit (`docs/decisions.md`), so there's no budget to miss. The download size and the wait before play are still measured and reported.
- **1. School Chromebooks may not hold 30 fps** (closed 2026-10-26). No Chromebooks are bought, and old devices such as school Chromebooks aren't goals any more (`docs/decisions.md`). If Nerdy later wants classroom play on Chromebooks, a lighter version can be added then.
- **2. iPads reload the tab under memory pressure** (closed 2026-10-26). No iPads are bought, so the iPad 9 and iPad 7 memory budgets and iPad crash-and-reload recovery are no longer goals (`docs/decisions.md`). The no-reload runs stay in the gates.
- **4. School-managed Chromebooks may switch graphics features off** (closed 2026-10-26). No Chromebooks are targets, and nothing has to work on WebGL2 (`docs/decisions.md`).
- **6. Grassworks' cost on school devices is unknown** (closed 2026-10-26). School devices aren't targets, and plain three.js is out. Grassworks is now the reference for the game's own grass (risk 22); the user's words are in `docs/decisions.md`.
- **13. Xcode's license wasn't accepted** (closed 2026-10-26). Homebrew didn't run, Apple's git ran only with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`, and the iPad and iPhone simulators weren't installed. The user accepted it: git and `otool` now run without `DEVELOPER_DIR`, Homebrew installed ffmpeg 9.0.2, and the iOS 27.0 and 27.1 simulator runtimes are installed, with 43 iPad models (`docs/test-results.md`).
- **15. The test devices haven't arrived** (closed 2026-10-26). None are bought: speed is measured on this Mac (`docs/decisions.md`).
- **16. The OpenRouter key wasn't saved** (closed 2026-10-26). It's in the Keychain item `openrouter-api-key` now, and OpenRouter accepts it (`docs/decisions.md`).
