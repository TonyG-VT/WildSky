# Unresolved technical risks

Each risk: what could go wrong, how likely and how bad, what's being done, and when it's checked. Newest changes on top of each entry. Closed risks move to the bottom with the date and the evidence that closed them.

## Open

### Devices and performance

1. **School Chromebooks may not hold 30 fps.** The Lenovo 100e Gen 4 (MediaTek Kompanio 520/528) and Intel N100/N4500 Chromebooks have weak graphics and often only the older WebGL2 path. Likely, and it's a gate. Mitigation: quality tiers with the same moments, a governor, impostors and distance animation LOD, and wonder from composition and music, not just effects. Checked in the M1 entry tests on the real devices.
2. **iPads reload the tab under memory pressure.** The iPad 9 and iPad 7 have 3 GB of memory, and Safari kills heavy tabs. Likely, and a reload in front of a child is bad. Mitigation: two memory budgets (resident and peak), loads that wait, restart one tier lower at a safe spot, 30- and 60-minute runs. Checked in M1 (30 min) and M3 (60 min).
3. **The download budget is tight on slow school Wi-Fi.** 20 MB before first play in 30 s at 7.2 Mbps leaves little margin. Mitigation: physics and pathfinding after the first frame, byte budgets per chunk checked on every merge, pre-loading before class. Checked in M1.
4. **School-managed Chromebooks may switch graphics features off** (WebGPU, sometimes hardware acceleration) or block the local test certificate. Mitigation: ask Nerdy to lend a managed Chromebook during M1; meanwhile test consumer Chromebooks with WebGPU switched off. The WebGL2 path must be complete.
5. **WebGPU isn't on many school devices.** Everything must work on WebGL2, and the game must recover from a lost graphics device mid-mission. Checked in M1 and every milestone.
6. **Grassworks' cost on school devices is unknown.** It targets WebGPU. Checked in the three.js entry test; other engines need their own grass.
7. **Safari can clear saved data** after a week without a visit when the game isn't on the Home Screen. Mitigation: Home Screen install, save codes and QR cards.

### Engine choice

8. **The engine-free TypeScript packages and Unity or Godot.** Unity's and Godot's web builds can call JavaScript, but the packages' exact-replay rules then have to hold across the bridge, or the packages need a C# or GDScript twin that passes the same golden cases. Weighed in the M1 risk score; a twin is in the plan if Unity wins.
9. **A fair comparison across five builders.** Different AIs build different engines. Mitigation: one frozen spec and kit, the same assets and routes, the same benchmark report, comparison at equal completeness, blind visual ranking, a fresh agent for the speed tasks, and a scoring sheet fixed before the builds start.

### Content and learning

10. **AI-made animation may not be good enough for the main characters.** The M2 animation check decides; a human animator who works in Blender is the fallback, which needs the user's yes (money).
11. **Spoken numbers can be misheard** ("fourteen" and "forty", "fifteen" and "fifty"), and pauses can make a sentence sound like the wrong math. Mitigation: speech-to-text checks of every line, timing checks around "plus" and "equals", the K–2 teacher's spot checks.
12. **Exact replay across browsers.** Mitigation: whole-number arithmetic and lookup tables only in the math, quest and learning packages; golden cases run in Chrome's and Safari's engines on every merge.

### Studio setup

14. **Git LFS budget.** Pushes of large files stop after GitHub's free 10 GB unless the user adds billing and unticks "Stop usage" (plan step 7). Large assets don't start before M2.
15. **The test devices haven't arrived.** The M1 speed gates need them (plan step 6).
16. **The OpenRouter key isn't saved yet** (plan step 3). Live Tassel tests and the extra AI critics wait for it.
17. **The Tripo Blender add-on's old API shuts off on 2026-10-31 at 16:00 UTC.** Its own panel tools stop and Blender can pause up to a minute on opening files; the Blender connector and `tripo_make` keep working.
18. **Helper AIs can be tricked by what they read.** Mitigation: the safety guard; the helper sandbox for helpers without their own (tested with 49 checks and a headless Kimi gate), which closes the home folder, the Keychain, the clipboard, the screen, other apps and local servers; no connectors in helper runs, with each helper's switches tested in the smoke tests (2026-10-26: Codex had 45 plugins on, Gmail, Outlook and Vercel among them, and Grok and Devin read Claude's own connectors, Tripo and Blender included; `docs/runbooks/helpers.md`); read-only research agents; helper work reaches `main` only through a squash merge whose commit runs the commit check, git's own merge commits stop for that check, helper clones run no hooks and get no links out of their `node_modules`, and the push check scans every pushed commit (2026-10-26). Still open: the sandbox leaves the internet reachable, so a tricked helper could send out its own clone or its own sign-in; helpers with sandboxes of their own (Codex, Gemini, Grok, Devin, Claude) rely on those. Grok's and Gemini's own outward tools (Grok's feedback sender, Gemini's message sender) aren't blocked yet, and a new kind of connector an app adds later could slip past Grok's and Devin's switches.
19. **Usage limits.** When any AI hits its limit, its work moves to another and the user is told, so they can buy more ("i'll buy more! So Use it!").

## Closed

13. **Xcode's license wasn't accepted** (closed 2026-10-26). Homebrew didn't run, Apple's git ran only with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`, and the iPad and iPhone simulators weren't installed. The user accepted it: git and `otool` now run without `DEVELOPER_DIR`, Homebrew installed ffmpeg 9.0.2, and the iOS 27.0 and 27.1 simulator runtimes are installed, with 43 iPad models (`docs/test-results.md`).
