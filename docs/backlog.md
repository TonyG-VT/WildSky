# Backlog

Prioritized, top first within each milestone. A task is done only when it's verified (`docs/verified.md`). The milestone gates are in `docs/plan.md` (its "Changes since your approval" list wins where they differ), and the gate table is in `docs/performance.md`.

## M0: studio setup (target Oct 27–29)

Done:
- [x] The user's words logged (`docs/decisions.md`, and the studio's log)
- [x] Safety guard written and tested in Bypass mode
- [x] The brief's three files copied in, with text copies
- [x] Repo started; commit and push checks
- [x] First push to `origin` (TonyG-VT/Aetherwild)
- [x] Gate: the commit check blocks a test file containing a fake key
- [x] Helper sandbox (macOS sandbox-exec), its 49-check test, and the gate: headless Kimi can't read a planted fake secret
- [x] Each helper's own connectors checked (findings in `NEXT.md`)
- [x] Free tools: gitleaks, mkcert, Git LFS (with its hooks), KTX-Software, the npm tools (gltf-transform, gltfpack, Playwright and its browsers, TypeScript), Godot 4.7.2 with web export templates
- [x] The four director sections and five reviews saved in `docs/background/`
- [x] The clean IXL checklist, `docs/learning/ixl-checklist.md` (letters A–OO, all 41 groups), made from `docs/learning/ixl-groups.yaml` and the contract
- [x] The slice contract: 0.9.0 reviewed by Codex (contract and check code), Gemini, Grok and a fresh Claude critic; 1.0.0 binding, with its check (86 planted mistakes) and the commit check's slice part
- [x] First concept look at Tassel and the Miscount (`docs/concepts/2026-10-26/`), and the Tripo DCC bridge write-up (`docs/security/tripo-dcc-bridges.md`)
- [x] Every helper (Codex, Claude, Gemini, Grok, Devin, and Kimi in its sandbox) finished a trivial job in its own clone, with its connector switches tested; `docs/runbooks/helpers.md`, `tools/helpers/`
- [x] The user's steps handed over: a Terminal tab waits for the OpenRouter key. `safaridriver --enable` and `mkcert -install` change security settings, so they went to the user as commands to run themselves, and so did the BrowserStack Keychain commands (for after buying)

- [x] Gate: a fresh thread picks up correctly from `NEXT.md` (a cold-start Claude named the right next action; the gaps it found are fixed)
- [x] The push check scans every pushed commit; helper work is squash-merged; a merge hook; helper clones get `node_modules` and a working git; the findings of Codex's four reviews of the check (15, 9, 9 and 5) fixed. Then the user said to keep the check as it is and stop working on it (2026-10-26)

- [x] ffmpeg 9.0.2 through Homebrew, once the user accepted Xcode's license
- [x] The user's steps on 2026-10-26: the OpenRouter key is saved and works, and mkcert's root certificate is installed. No test devices are bought, and Safari's remote automation and BrowserStack are dropped as not needed

To do:
- [ ] A `/loop` test: waits for the user to start a loop (`/loop Continue Aetherwild from the backlog`)

## M1: engine comparison (about 1 week of building on this Mac, then about five to seven days of judging)

Every engine team builds the same real piece of the opening: Rafi's roost with its Gearlings, Tassel, grass and sky. The builds are judged on visuals, feel, team speed and load time. The winner's build becomes the start of the game, and work goes straight on into the slice. Plain three.js is out (the user wants a game engine), and Unreal stays out (no official web export). The spec, the scoring sheet and the shared assets need no engine, so they can start now; the engine teams' briefs wait for the side chat's engine research.

- [ ] The shared kit: the spec for the shared opening piece, as files in `kit/` that the builds and the judging read (`kit/m1-roost.yaml`, the 0.12.0 draft); shared assets (`kit/assets/`); the counting module every build uses (`kit/roost-core/`); the measuring tools (`kit/harness/`: frame times, memory, downloads) and the report format; the routes (`kit/routes/`: the camera routes, and the spots, solids, walks and moments the movement and contact gates use); the five speed tasks' files, checks and reference versions, kept outside the repo beside the sealed file until the deadline. Every report also records the lowest quality tier's GPU time per frame. All of it is verified before any team gets a brief
- [ ] The scoring sheet, fixed before the builds start: visuals, feel, team speed and load time, with their weights
- [ ] Kit review: the drafter's `kit/m1-roost.yaml` and `kit/m1-scoring.yaml` reviewed by Codex, Gemini and a Claude red team (0.10.0), fixed as 0.11.0 and 0.12.0, then fixed as 1.0.0 once the proofs pass. Fold in: the empty-perch key outline, equal walk and lap times, the roof pair's way down, Boing's spot on the bakery's stone roof top, the perch size the Gearling lineup asks for, the Gearlings' part and extras spec, the hands and feet notes for engines, and Plum's bakery made walkable (doors, the camera indoors, changing light, hiding and loading rooms), built the way the side chat's research on walk-in places says
- [x] The slice contract marks the nine walk-in places (version 1.2.0), with their insides in the asset list
- [ ] Shared characters: Rafi and the Skywright with natural hands (finger bones, resting curl, grips) and natural feet (segmented boots, planted feet, heel-to-toe walks), checked by close-up renders and the foot check
- [ ] The ten Gearlings (`docs/concepts/2026-10-26/gearlings.md`): Tripo models split into parts, built into game files with pivots, personality values and chirps (`art/3d/gearlings/`)
- [ ] Props as game files: real sizes, floor pivots, the kit's markers (perch spots, the trellis's climb face, the roof's walkable corners, collision); the barrel hollowed so Nugget fits inside; closed meshes (on 2026-11-03, six of the roost's seven Tripo props had small holes, loose pieces and edges shared by more than two faces; only the barrel was closed), with the world checker's mesh findings as the test
- [ ] The web export: KTX2 textures and meshopt meshes, with each file's size reported (there's no download limit)
- [ ] Character checks (the characters gate, 2026-11-01): automated checks on every clip (joint placement and limits, hands meeting gripped and pushed surfaces, no mesh passing into mesh, rigid parts staying rigid, no pops between clips; the foot check for feet) plus Claude's close-up review; every kit character passes before the kit's 1.0.0
- [ ] World checks (the world gate): a Blender tool run on every scene and prop before export (seams, overlaps, floating and sinking, door and window fit, real sizes) and, in each engine build, the in-engine contact checks (the kit's G15)
- [ ] Movement checks in every build (the movement gate): a collision sweep, a bot that reaches every intended spot with each verb, stuck spots, pits and fall-throughs; part of the harness
- [ ] Animation sources and using items: the motion tools are bought (2026-11-01), and the first proof, the Skywright's trellis climb from MoCap Online's Ladder Pro pack, is running (`NEXT.md`); picking up, carrying, placing, pushing, pulling, cranking and climbing done with hands that meet what they use
- [ ] A motion source for the contract's auto-mantle verb onto a ledge with nothing to hold (the trellis's top now has handholds and its own step-off and step-on, from Ladder Pro, so it doesn't cover this): pick one from ActorCore's children's packs or other capture, fitted with the motion proof's tools
- [ ] Captured locomotion: fit Mobility Pro's walks, runs, jumps, starts and stops and turns in place (`MOB1_Stand_Rlx_Turn_In_Place_*`) onto the Skywright and Rafi with the motion proof's tools, run them through `feet.py` and the foot check, and compare each with its Tripo clip side by side (renders and numbers); the better one ships. Mobility Pro is a grown-up's capture, so the fit also checks a 6- or 7-year-old's look, as the ActorCore fit test does
- [x] Each builder's command mode tested before its brief (`docs/runbooks/helpers.md`, "Build and test runs"): Claude and Devin build and test; Codex builds but can't start a browser or Unity in its sandbox; Kimi builds and tests on a software GPU in the studio sandbox
- [x] The sandbox rule for Godot's `project.binary` temp file: `tools/sandbox/test.sh` passes, and a sandboxed export makes a build that starts
- [ ] The harness's check for sandboxed builders (a Codex or Kimi team can't start a real browser): serve the team's static build from its clone, open it in Chrome on the real GPU, run fixed checks (load, first frame, console errors, a screenshot, a short route through the test hook) and write the results back into the clone. No code the team wrote runs outside its sandbox, apart from its page inside the browser
- [ ] The engine line-up, from the side chat's engine research
- [ ] A brief for each engine team. No builder judges its own engine
- [ ] No builder can read the secret speed tasks before the deadline. The sealed task file (`~/ai-runs/kit-sealed/`), the kit's old drafts and reviews (`~/ai-runs/kit-review-1/`, `~/ai-runs/kit-fix-1/`), the lead's harness home (`~/ai-runs/harness/`), the workflow script backups (`~/ai-runs/pace/script-backups/`), the lead's and the workflow agents' transcripts (`~/.claude/projects/-Users-tony-guillaro-Code-nerdy-games/`) and the session scratch folders (`/private/tmp/claude-502/-Users-tony-guillaro-Code-nerdy-games/`) hold them or hints of them, and a builder outside the studio sandbox can read most of this Mac's disk (Codex's own sandbox limits writing, not reading). Before any team starts, every builder works under read denials for all of them (the studio sandbox, or a profile with the same denials; `kit/m1-roost.yaml`, `proofs_before_1_0_0`), tested with a planted secret in each
- [ ] The build-off: every team builds the piece in its own helper clone, measured on this Mac. It's an M5 Max, far stronger than most modern machines, so its numbers show trends, not what an average laptop gets
- [ ] Blind visual ranking (Gemini, Grok, fresh Claude critics); five speed tasks by one fresh agent in every engine
- [ ] Decision record with every report; the lowest tier's GPU time measured with no limit (it breaks ties between builds, 2026-10-30); re-estimate M2 and M3 from the measured pace

## M2: core feel (about 3–4 weeks)

The opening end to end (roost, windmill, beads, bridge); movement, camera and Tassel at their tests; one perfect minute at final quality, and its lowest-tier version; the animation check; the pipeline's hard cases; the layered music fits its memory budget and stays in sync; style locked; the privacy pack ready for the user to send.

- [ ] Before the style lock: islands A and C redone with the tall rocky undersides of their references, and island C's tree canopy (the M1 copies are fine as distant scenery)
- [ ] Scenery split into modular pieces with Tripo's segmentation where it helps loading and drawing (the user's words on segmentation)
- [ ] The insides of the walk-in places the opening uses, built the way the side chat's research says. The outside-shell models made so far stay as references and far-away versions
- [ ] Life in every character: idles, mannerisms and the townsfolk's routines with natural motion; secondary motion (Tassel's tail, cloth, bags, bells); lip-sync to the ElevenLabs lines

## M3: vertical slice (about 8–12 weeks)

Highwind Haven and Meadowwake: all eight wonder moments in real play on this Mac, at the top and lowest quality tiers; adults new to the game finish without help; 200 randomized bot runs with 0 stuck states; zero math errors in a full audit; a 60-minute run with no reloads; live Tassel passes adult tests; phone go/no-go report, made with Xcode's iPhone simulator and browser device emulation (layout and controls only, no speed numbers, since no phones are bought).

- [ ] The insides of the other walk-in places (the plan's change list names all nine)
