# Technical director's section

Written on 2026-10-26 by a Claude agent (Opus 5.5, max) while the plan was being made, and saved here as a record. History only: where it differs from `docs/plan.md` (approved 2026-10-26) or the slice contract, those win.

---

SUMMARY:
The engine will be chosen by building the same Skyloom Test Island four times. Each build is a separate lane: three.js with Grassworks, Babylon.js, PlayCanvas and Unity 6.6 Web. Godot gets a one-day probe instead, and Unreal is excluded as the browser client, with a written condition under which it comes back. Every lane gets the same lane kit (assets, maps, routes, rules) and outputs the same JSON benchmark report. Each one is measured on the same real devices across four quality tiers, on both WebGPU and WebGL2. Seven hard gates remove lanes: 30 fps on school hardware, no iPad reloads, at most 20 MB before first play, WebGL2 parity, exact math, no third-party network calls, and movement and camera acceptance. A weighted score then ranks the lanes that pass. The Technical Director (TD) makes the call, and shows the owner a side-by-side video only if the trade-off is one a child would feel. Grassworks' license is respected through a private submodule that holds only the Build Files, separate clean-room repos for the other lanes, and an audit. The architecture is a TypeScript monorepo. Learning, simulation, content schemas, quests, dialogue, saves and telemetry live in pure packages with no engine code, and the engine sits behind small interface contracts, so new lessons and islands are data files only. Quality tiers come from feature detection plus a short benchmark, with no fingerprinting and nothing sent anywhere; a dynamic-resolution governor and hard memory and download budgets target 4 GB Chromebooks and 3 GB iPads. 3D assets come only from Tripo and Blender, through headless scripts and gltf-transform; math-critical objects are generated in code, and missing animations are filled procedurally. Audio goes through a cue list whose sources can be swapped. Telemetry is left out of the build until Nerdy's privacy sign-off, and any live AI goes through a server-side gateway with written fallback lines, so keys never reach the browser. From the owner the plan needs: approval of the private repos, a Mac password typed for three setup steps, the device lab, GitHub billing, and the Unity and PlayCanvas licenses.

DECISIONS:
- [owner-said] How the engine is chosen: By working prototypes: every candidate builds the identical Skyloom Test Island from one lane kit and outputs one JSON report format; hard gates first, then a weighted score; the TD decides; the owner sees a side-by-side video only when the top two differ in a way a child would feel. || Starter prompt section 5: 'Evaluate technologies through working prototypes, not assumptions', 'Make the strongest technical decision independently', and present comparable demonstrations when the differences are significant. Blueprint section 19 says the same.
- [owner-said] Candidate list: three.js, Babylon.js, PlayCanvas, Unity, Godot and Unreal are all considered. || Owner, decisions.md 2026-10-25: 'I have unity installed on the computer as well. I'm also open to Godot and Three.js' and 'PlayCanvas and Unreal Engine are also game engine options.' Babylon.js is added as the strongest other WebGPU-first web engine.
- [technical-call] Which lanes are full builds: Full lanes: three.js 0.185.1, Babylon.js 9.32, PlayCanvas 2.23.3 and Unity 6.6 Web (after a 3-day Gate 0). Godot 4.7 gets a 1-day probe, and becomes a full lane only if the probe contradicts its docs. Unreal is excluded as the browser client, with a re-entry trigger. || Godot's official docs say its web export is WebGL2-only, with no WebGPU and no C#. Unreal has no browser export, and Pixel Streaming needs a cloud GPU per child plus WebRTC, which school networks often block.
- [technical-call] three.js lane stack: Pin three 0.185.1 (WebGPURenderer and TSL shaders, with WebGL2 via forceWebGL), Grassworks 1.1.1, Rapier 0.21 KinematicCharacterController, recast-navigation 0.43.1 and three-mesh-bvh 0.9.16. || Grassworks 1.1.1 targets three 0.185. Version 0.186.1 is trialled on a branch, gated by golden-screenshot diffs.
- [technical-call] Grassworks license isolation: Private submodule repo with Build Files only, and src never committed. Lane A may read src only for integration and debugging, and those reads are logged. Lanes B-D are separate repos with clean-room grass written by agents that never saw the source. Grassworks is bundled inside game chunks only, with no public file, CDN or published source map. || Grassworks license 5.2, 5.3, 5.6, 7.1-7.3, 3.3 and 3.4.
- [technical-call] Gates and weights: Gates G1-G7 (T3 at 30 fps, zero iPad reloads, at most 20 MB before first play, WebGL2 parity, 100% math vectors, no third-party calls, movement and camera acceptance). Weights: performance 25, feel 20, visuals 20, AI-team production speed 20, load 10, risk 5. || Follows blueprint section 24's priority order: correctness and playability first, then performance, then spectacle.
- [technical-call] Fairness between lanes: A different AI builds each lane. The same helper (Codex) runs an identical five-task battery in every lane, and a blind panel ranks visuals and feel. A lane that fails a gate gets a 5-day window to show a fix. || Separates engine quality from differences in builder skill.
- [owner-said] Device scope: Mac/PC, iPads and Chromebooks in tiers T1-T3: full spectacle on strong machines, lighter but smooth on school hardware. Phones (T4) get a feasibility build in M3. || Owner's answer 'All, in quality tiers'. Phones are checked later per the owner's answer and blueprint section 20.
- [technical-call] Tier budgets and detection: The budget table in design section C. Tiers come from feature detection plus a 2-3 s micro-benchmark, never the user agent. Only the tier label is stored on the device, and there is a manual override. || Avoids fingerprinting and collects nothing before sign-off.
- [owner-said] Data collection: Telemetry ships as NullSink and RemoteSink is left out of the build until Nerdy's privacy team signs off. After that: non-identifying learning data only, sent to its own locked-down analytics project, never the company's Production PostHog. Parents and schools consent first and can see or delete the data. || Owner's answer 'Learning data, after sign-off', and 'I never said not to collect data'.
- [owner-said] Repos and hosting: Private repos on TonyG-VT. Builds are served from this Mac over local HTTPS on the same network. No Netlify. || Owner: 'My Github account for now, I will share with Nerdy/VT when its ready'.
- [owner-said] Content without code changes: Lessons and islands are data: skill node, generator config and interaction binding; island.json plus assets and quests. A CI diff check proves render and quest-runtime stay untouched. || Blueprint sections 16 and 18 (the owner's attached base concept): 'Separate educational content from renderer and quest code'; new lessons must not change rendering or movement.
- [technical-call] Architecture and language: TypeScript 7 strict pnpm monorepo. Pure engine-free packages; engine behind engine-adapter contracts; boundaries enforced by dependency-cruiser. || Works with any TypeScript engine. If Unity wins, the pure packages are ported to C# and checked against the same conformance vectors.
- [technical-call] Deterministic simulation: sim-core uses a fixed step, a seeded PRNG and exactly rounded operations only. Lint bans Math.sin/cos/tan/exp/log/pow/random there, and in-house trig replaces them. Replay hashes must match across Node, Chrome and Safari. || JavaScript engines may differ in the last bits of transcendental functions, which would break replays and tests.
- [owner-said] Live AI and keys: A server-side gateway with intent enums, approved facts, a number firewall, a ban on quest and mastery claims, and authored fallbacks. It is off by default, so authored banks run the game. Keys exist only on the server. || Rule 4. Blueprint: a 'safe AI gateway', and 'AI must not invent math facts, quest requirements or mastery judgments'. Live AI with children is undecided (B10.5), so the design works either way.
- [owner-said] 3D tools: Tripo plus Blender only. Animation gaps are filled with Tripo presets, Blender keyframes and in-engine procedural animation (IK, spring bones), with no other 3D tools. || Owner: 'I don't want to use those 3d tools, they are trash!!! I want to use Tripo Ai and Blender'.
- [owner-said] Asset quality split: Top Tripo quality for characters, interactive objects and buildings; scenery lighter, procedural or reused. || Owner's answer 'Yes, hero vs scenery', and 'top quality for the given platform ... for the things that matter'.
- [technical-call] Math-critical geometry: Ten-frames, base-ten rods, gears, balances, coins, clocks and fraction pieces are generated in code, with tests on exact counts. || An AI mesh could show the wrong count, and math correctness is blueprint priority 1.
- [technical-call] Audio sources: A cue manifest maps logical IDs to files, with build-time source adapters (ElevenLabs, placeholder, human, other) and a license-status field. The release gate blocks any cue not marked cleared. || The ElevenLabs approach for an under-18 game is undecided: its Use Policy needs approval, and Eleven Music Pro excludes studio games. Swapping vendors must not touch game code.
- [technical-call] Test tooling: Vitest and fast-check (with an independent oracle), Playwright bots, odiff or pixelmatch goldens, WebdriverIO with safaridriver for Safari on Mac and iPad, and on-device kiosk benches. || Covers math, sim, play, visuals and real-device performance.
- [technical-call] Source control: Trunk-based development; agent branches in worktrees; an owners-check against each task's file-glob manifest; Git LFS for binaries; gitleaks plus the .blend key check before every commit and in CI. || Parallel agents, large assets, and the Tripo add-on writing its key into .blend files.
- [creative-call] Companion motion: Tassel's flight is fully procedural: hover bob, banking into turns, and a verlet tassel tail that blends the sim's wind field with the goal direction, so the tail reads as the wind vane. || The owner defined Tassel and the wind-vane tail; the motion personality is ours, within that identity.
- [creative-call] Skyloom Test Island content: One floating island with grass, two tree species, a cloud sea, a waterfall, day and night, rain, a micro-town of 3 houses and 8 NPCs, and a balance-scale math machine. || Exercises every expensive system once, within the Aetherwild identity.
- [technical-call] Gemini's role: Read-only reviewer and analyst. Nothing Gemini writes ships. || The Gemini API terms bar services for under-18s, and nothing Gemini makes ships without Nerdy legal.
- [needs-owner] Unity license tier: Lane D waits until the owner confirms a license that covers Nerdy. || Unity's terms tie the tier to company revenue, so the right license depends on Nerdy.
- [needs-owner] Grassworks license for Nerdy: Before the repo is shared with Nerdy/VT, buy a Grassworks license in Nerdy's name or get Tech Redux's written authorization (only if three.js wins). || Grassworks license 3.4 and 9.3.
- [needs-owner] iPad save protection and Android/Fire scope: Both are open questions for the owner. || They change what families see and which devices are promised.

DESIGN:
# Aetherwild technical plan (Technical Director)

**Ground rules:**
- Blueprint section 24's priority order applies: safety and math correctness first, spectacle after performance and accessibility.
- Keys never go in code, docs or builds.
- Nothing is collected from children before Nerdy privacy sign-off.
- Tripo and Blender are the only 3D tools.
- The companion is Tassel, and the two Downloads images are never used.

## A. Engine decision method (M1)

**Lanes**

| Lane | Stack | Builder | Where |
|---|---|---|---|
| A | three.js 0.185.1 (WebGPURenderer and TSL; WebGL2 via forceWebGL), Grassworks 1.1.1, Rapier 0.21 KinematicCharacterController, recast-navigation 0.43.1, three-mesh-bvh 0.9.16 | Claude Opus 5.5 (max) subagents | Main repo, git worktrees |
| B | Babylon.js 9.32 (WebGPU and WebGL2), Havok 1.3.14 PhysicsCharacterController, Frame Graph, clean-room grass | Codex GPT-6 Astra (ultra) | Separate private repo |
| C | PlayCanvas 2.23.3 engine from npm, code-first, plus a 2-day Editor and MCP tooling sub-test in a private project; clean-room grass | Devin (Opus 5.5 Max) | Separate private repo |
| D | Unity 6.6 (6000.6.7f1) Web: URP, WebGPU with WebGL2 fallback, glTFast import, C# port of the rules checked against vectors, clean-room grass | Headless Claude helper with computer use for the Editor, after the Oct 31 reset | Separate private repo |
| Probe | Godot 4.7 web export | Kimi K3.1 Pro, 1 day | Scratch repo |

**Exclusions and limits**
- **Unreal is excluded as the browser client.**
  - There is no official browser export.
  - Pixel Streaming means one cloud GPU per playing child, plus WebRTC, which Epic's own docs say school networks often block.
  - It also adds input latency and moves the game off the child's device.
  - Re-entry trigger: an official Web or WebGPU export, or a toolchain shown running our island in iPad Safari. Third-party claims (SimplyStream) are UNVERIFIED.
- **Godot gets a probe, not a lane.**
  - The official 4.7 docs say web export uses only the WebGL2 Compatibility renderer, with no WebGPU and no C# on web.
  - That caps T1 visuals and fails the WebGPU half of G4.
  - The probe exports the island chunk and measures it. If the results contradict the docs, Godot becomes a full lane in week 2.
- **Unity runs a 3-day Gate 0 before its full lane.**
  - Scope: an empty URP plus WebGPU build and one island chunk. Measure Brotli size, time to interactive, iPad 9 peak memory and a 20-minute soak, WebGL2 frame rate, and IL2CPP build time.
  - Known limits to confirm: no dynamic resolution on WebGPU, no realtime GI on web, no Wasm64 in Safari, and iOS out-of-memory reloads.
  - If Gate 0 misses G2 or G3 by more than 25%, the lane stops and its data goes into the decision record.
- **Native wrappers are out.** Chromebooks and iPads must run the game in the browser.

**Lane kit.** `tools/lane-kit` exports this with no git history and no Grassworks, so every lane gets identical inputs:
- Processed glTF assets with KTX2 textures and meshopt compression.
- The island heightmap, splat map and grass-density map, plus placement JSON and navmesh settings.
- Scenario routes and recorded input logs.
- Balance-machine conformance vectors from `sim-core`.
- The movement feel spec as numbers: coyote time, jump buffer, ledge-catch radius, glide sink rate.
- `bench-probe.js`, one engine-agnostic requestAnimationFrame sampler, injected identically into every lane.
- The `aw-bench-report v1` schema (zod, with an exported JSON Schema).
- A clean-room grass spec, written in our own words from the island requirements, never from Grassworks code.

**Skyloom Test Island** (identical in every lane):
- **Terrain and nature:** one floating island with a plane-based heightfield top and a rock underside; wind-blown grass the player bends; two swaying tree species.
- **Sky and water:** sky, clouds and a cloud sea (raymarched, with a skydome fallback); animated day and night with cascaded shadows; weather from clear to rain; a water channel with a waterfall into the cloud sea.
- **Characters:** the Tripo hero with walk, run, jump and climb (Tripo presets), plus mantle and glide (procedural animation with Blender keyframes); Tassel following and pointing.
- **Camera and town:** Close, Mid and Semi-Far cameras with collision; a micro-town of 3 houses, 1 interior and 8 NPCs on a navmesh.
- **Math:** one physical math machine, a balance scale driven by the rules module.
- **Platform:** touch, keyboard and gamepad; quality tiers and dynamic resolution; WebGPU and WebGL2 (`?renderer=webgl2`); chunked streaming; save and resume; audio unlocked on the first tap.

**Scenarios.** Each scenario runs with a 10 s warm-up and a 120 s capture, repeated 3 times per tier, per backend and per device:
- S1: meadow, Mid camera, noon.
- S2: Semi-Far glide at golden hour.
- S3: village, Close camera, dusk.
- S4: 20-minute day/night soak.
- S5: machine interaction.
- Cold load at 25 Mbps / 50 ms, also reported at 7.2 Mbps / 94 ms.

**Metrics in every report:**
- **Frame timing:** frame time p50, p95, p99 and max; 1% low; % of frames over budget; hitches over 50 ms; GPU ms (timestamp-query, null where unsupported); CPU ms.
- **Load on the device:** draw calls, triangles, long tasks, and shader hitches in the first 60 s.
- **Memory:** `measureUserAgentSpecificMemory()` under COOP/COEP on Chromium; a run-in-progress marker that detects iPad reloads; Web Inspector spot checks.
- **Loading:** bytes to first frame and to first play, and the time to each.
- **Environment:** the backend actually used, and coarse adapter info.
- **Input and correctness:** input-to-frame latency from event timestamps; conformance and replay-hash results.
- **Visuals:** golden screenshots at dawn, noon, dusk and night, from 6 poses.
- **Engineering, network and license:** build times and Brotli engine size; a network log (our host only); license obligations such as a forced splash screen.

**Agent task battery.** It measures how fast an AI team works in each engine. Codex runs the same five tasks in every lane:
- Add an NPC routine.
- Add a data-only balance variant.
- Tune grass LOD for T3.
- Add a light-rain state.
- Fix a planted camera-clipping bug.

For each task the battery records wall time, iterations, build or hot-reload time, diff size and regressions.

**Hard gates**
- **G1:** T3 devices (Kompanio Chromebook, iPad 9) hold 30 fps with p95 ≤ 36 ms in S1-S3 at T3, with grass, day/night and the cloud fallback.
- **G2:** zero reloads in the 20-minute soak (iPad 9 at T3, iPad A16 at T2).
- **G3:** ≤ 5 MB before the first interactive frame. First play needs ≤ 20 MB and takes ≤ 15 s on T2 and ≤ 20 s on T3 at 25 Mbps.
- **G4:** WebGL2 runs every scenario with identical gameplay.
- **G5:** 100% of conformance vectors and replay hashes match.
- **G6:** no third-party network calls, and the license fits a private repo and a later Nerdy hand-off.
- **G7:** zero frames with the character fully hidden; fall recovery from every edge sample; coyote time and jump buffer pass.

**Score among lanes that pass** (each category 0-100, computed by script from the reports):

| Category | Weight | Measured by |
|---|---|---|
| Performance across tiers | 25% | Reports against the budgets |
| Feel and controls | 20% | G7 metrics plus a blind critic panel on recorded runs |
| Visuals | 20% | Blind pairwise ranking by Codex, Gemini, Grok and Kimi, plus the TD |
| AI-team production speed and tooling | 20% | The task battery |
| Load and footprint | 10% | Bytes and load times |
| Risk and maintainability | 5% | Review |

**Decision rule.** A lane that fails a gate is out, unless it shows a fix within 5 days. The TD picks the top score and writes `docs/decisions/0001-engine.md` with every report attached. If the top two are within 5 points, or differ in a way a child would feel, the owner first sees a 3-minute side-by-side video with the numbers (directive section 5).

**Schedule.** M0 runs Oct 27-30. M1 runs 3 weeks:
- Week 1: lane kit, Unity Gate 0, Godot probe, island blockouts.
- Week 2: full features.
- Week 3: device measurement, task battery, blind review. Decision by day 21.

Dates are targets; the exit criteria are the real gates.

**Isolation (license and fairness)**
- **Where Grassworks lives:**
  - A private submodule repo, `TonyG-VT/aetherwild-vendor-grassworks`, mounted at `vendor/grassworks`.
  - It holds only grassworks.min.js, LICENSE.pdf, README and SKILL.md.
  - `src/` is committed nowhere. Lane A may read it from the zip only for integration and debugging (license 5.6), and those reads are logged.
- **Repo separation:** lane A uses worktrees of the main repo. Lanes B-D are separate private repos seeded from the lane kit, not worktrees, because worktrees share one object store.
- **People separation:** an agent that has read Grassworks source never writes clean-room grass.
- **Audit:** grep every helper's logs for `grassworks`. The count must be zero outside lane A.
- **Shipping:** Grassworks ships only inside game chunks. Never as a separate public file, on a CDN, in an archive, or in a published source map (license 7.3).

## B. Architecture

**Language and tooling.** This assumes a TypeScript engine wins. If Unity wins, the pure packages are ported to C# behind the same contracts, and the conformance vectors carry over.

Toolchain: TypeScript 7 strict, pnpm workspaces, Vite 8, Vitest 5, fast-check 4, zod 4, dependency-cruiser 18, Biome 2, Playwright 1.64, WebdriverIO 10.

```
apps/        game  bench  content-studio (M3)
packages/    core-types learning-core sim-core content-schema quest-runtime npc-schedules
             dialogue persistence telemetry accessibility input audio platform engine-adapter
packages/game/ render  render/vegetation  physics  player  camera  animation  world  ui
services/    devhub  ai-gateway
content/     islands quests tasks skills npcs dialogue interactions events audio
assets/      source (LFS)  build (LFS)
pipeline/    blender gltf audio procedural
tests/       e2e safari perf visual        tools/   vendor/grassworks   docs/
```

**Boundaries.** The pure packages compile without DOM types. They may not import three, physics or browser APIs; dependency-cruiser fails the build if they do.
- **`sim-core`:** a fixed-step, seeded, deterministic tick over the world state. Covers the wind field, water network, power graph, balance, time and calendar, the weather state machine, the event log and a state hash. It uses only exactly rounded operations: lint bans Math.sin, cos, tan, exp, log, pow and random, and in-house trig replaces them.
- **`learning-core`:** the CCSS-tagged skill graph, deterministic generators, checkers, misconception distractors, mastery evidence, per-skill Elo and the hint policy. All arithmetic is integer or rational.
- **`quest-runtime`:** runs data-defined state machines over sim events.
- **`npc-schedules`:** maps (time, world) to intents.
- **`dialogue`:** exposes `LineProvider`, implemented by `AuthoredBankProvider` (the default) and `GatewayProvider`.
- **`persistence`:**
  - Versioned IndexedDB saves in two alternating slots, each with a checksum.
  - Autosave debounced at 2 s, plus on pagehide and visibilitychange.
  - Migrations tested with fixtures, `navigator.storage.persist()`, and export/import.
- **`telemetry`:** `NullSink` by default and `DevLocalSink` only on localhost. `RemoteSink` stays out of the build until the sign-off flag is set.
- **`platform`:** capability probe, tier selection, quality governor, service worker, asset manifest and streaming, and a memory ledger.
- **`engine-adapter` contracts:** `IRenderWorld`, `IPhysicsWorld`, `ICharacterMotor`, `ICameraRig`, `IAnimator`, `IAudioOut`, `IStorage`.
- **UI:** accessible UI is a DOM overlay (`packages/game/ui`), not text drawn on the canvas.

**Adding content without code (blueprint sections 16 and 18).**
- A new lesson is a skill node, a generator config, and a binding to an existing interaction system. The config sets variables, ranges, representations and distractors, and picks from a fixed library of generator families.
- A new island is `content/islands/<id>/island.json` plus its assets and quest files. The JSON holds the heightmap, density and splat maps, prefab placement, navmesh bake, NPC, quest and audio references, and streaming cells.
- Neither touches `render/` or `quest-runtime/`.
- The content linter resolves every reference. `quest-check` explores every quest state exhaustively, proving there are no dead or ambiguous states.

**Safe AI gateway** (works with live AI on or off):
- **Request:** the game sends only `DialogueRequest {speaker, intent (enum), approved fact IDs, slots}` to `services/ai-gateway`.
- **Generation:** the server builds the prompt from the approved knowledge base and calls a provider cleared by Nerdy legal for under-18 use.
- **Validation:** schema, length, reading level, moderation and blocklist, and a number firewall: every numeral or number word must equal a slot value. Replies may make no quest or mastery claims.
- **Fallback:** any failure, or a reply slower than 1.5 s, returns the authored line.
- **Privacy and keys:** logs hold no child identifiers. Keys live only on the server, in Keychain or environment variables.
- **Default build:** authored banks, written offline with AI help, passed through the same checks, reviewed and pre-voiced.
- **Child input:** free-text or voice input from children would be a separate adapter needing owner approval.

**Branching:**
- Trunk-based, with `main` protected.
- Agents work on `agent/<agent>-<task>` branches in worktrees under `../aw-wt/`.
- Each task has a manifest of the file globs it owns, checked by `tools/owners-check`.
- The TD merges only after `pnpm verify` passes. Milestones are tags.

**Git LFS:**
- `.gitattributes` tracks glb, bin, ktx2, png, jpg, webp, exr, hdr, blend, fbx, wav, flac, ogg, opus, m4a, mp3, mp4, mov, psd and zip.
- `.gitignore` excludes `*.blend1` and `*.blend@`.
- Agents set `lfs.fetchinclude` so they fetch only the files they need.
- Pre-commit runs gitleaks and the .blend key check; CI repeats both.

**CI.** GitHub Actions runs the CPU suites. A self-hosted runner on this Mac, labelled `gpu-mac`, runs the WebGPU suites and nightly performance jobs.

**Local HTTPS.** `services/devhub` serves builds at `https://<mac>.local:8443` with a mkcert certificate that also covers the LAN IP. It provides Brotli, COOP/COEP headers, correct MIME types for wasm and ktx2, and a bench-report receiver that writes to `perf/reports/`. HTTPS is required:
- WebGPU and service workers need a secure context.
- Unity silently drops to WebGL2 without one.

The mkcert root key never leaves this Mac.

## C. Quality tiers and budgets

| Budget | T1 Showcase | T2 Mainstream | T3 School / T4 Phone |
|---|---|---|---|
| Frame rate | 60 | 60 desktop, 30-60 iPad | 30, locked |
| Render scale (DPR) | ≤ 2 | ≤ 1.5, dynamic 0.75-1.0× | 1, dynamic 0.6-0.8× |
| Draw calls / visible triangles | ≤ 2,000 / ≤ 5M | ≤ 600 / ≤ 1.5M | ≤ 150 / ≤ 300K |
| Grass | Blades, 4 LODs | About 50% density | Billboards, low density |
| Shadows | 2-3 cascades at 2048 | 1 at 2048 | 1 at 1024, or a blob |
| Sky | Volumetric | Half-resolution volumetric | Skydome |
| Post | Bloom, AO, TAA | Bloom, FXAA | None or FXAA |
| GPU memory / max texture | ≤ 1.5 GB / 4096 | ≤ 600 MB / 2048 | ≤ 300 MB / 1024 |
| JS heap / whole tab | ≤ 500 MB | ≤ 300 MB / iPad ≤ 1 GB | ≤ 200 MB / ≤ 700 MB (T4 ≤ 1 GB) |
| Before first play | ≤ 20 MB, extras stream after | ≤ 20 MB | 15-20 MB |
| Time to first play | ≤ 10 s | ≤ 15 s | ≤ 20 s |

On every tier: ≤ 5 MB before the first interactive frame, and ≤ 250 MB streamed in total.

**Example devices per tier:**

| Tier | Devices |
|---|---|
| T1 | M5 Max Mac, discrete-GPU PCs, M-series iPad Pro and Air |
| T2 | M1-M4 MacBook Air, Iris Xe laptops, iPad (A16), iPad 10, iPad mini 6, iPad Air 4 |
| T3 | Kompanio 520/528 and N100/N4500 Chromebooks with 4 GB; iPad 9, 8 and 7 |

The iPad 7 stops at iPadOS 18, so it is WebGL2-only. WebGPU on iPad needs iPadOS 26.

**Detection without fingerprinting:**
- **Signals:** navigator.gpu, adapter features and limits, coarse adapter info, deviceMemory, hardwareConcurrency, screen size and DPR, and maxTouchPoints (to tell iPads from Macs).
- **Benchmark:** a 2-3 s offscreen micro-benchmark runs behind the loading screen. The user agent is never used.
- **Storage:** only the tier label is kept, in localStorage, and nothing is sent anywhere. Settings has a manual override.

**Governor:**
- Watch p90 frame time over a rolling 2 s window.
- Drop render scale 10% after 1 s above 1.1× the target. Raise it 5% after 3 s below 0.8×.
- If the floor holds for 10 s, step down the feature ladder: shadow cascades first, then grass density, then clouds.
- T3 is locked at 30 fps.

**iPad memory.** WebKit's tab limit is soft: about 1.5 GB on recent iPads, and lower on 3 GB models (exact ceilings UNVERIFIED). Bug 300782 causes kill-and-reload loops. Defences:
- The budgets above, with KTX2 everywhere and no PNG decoding at runtime.
- Music streamed through `<audio>` rather than decoded; a 3-minute track decodes to about 69 MB.
- Region streaming with explicit dispose.
- A memory ledger that refuses loads over budget.
- Constant autosave.

**Download and streaming.** A ≤ 5 MB shell draws the first interactive frame. Every tier reaches first play by 20 MB; higher tiers then stream extras. Assets come in per-tier variants, listed in a hashed manifest and cached by a service worker. Streaming cells load ahead along the player's travel direction.

## D. Asset pipeline

1. **Generate.**
   - Use `tripo_make` with Tripo v3.1 settings: multiview to model, detailed texture v3.5, delight on, original-image alignment, smart low-poly for props.
   - The Tripo panel's own generator uses the v2 API, which stops on 2026-10-31 at 16:00 UTC, so it is not used.
   - Hero assets get top quality; scenery is lighter, procedural or reused.
   - Raw outputs, task.json seeds and credit usage go to `assets/source` in LFS.
2. **Headless Blender.**
   - Command: `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup FILE --python SCRIPT`. `--factory-startup` loads no add-ons, so these runs never touch the Tripo key.
   - **Clean-up:** normalize to 1 m units with +Y up and a set pivot; merge by distance, fix normals, remove loose parts; check budgets and UVs; pack ORM textures.
   - **Variants:** make LOD1 and LOD2 at about 50% and 20%; add `*_COL` collision proxies and `SOCKET_*` empties.
   - **Rigging:** `vertex_group_limit_total(limit=4)` plus normalize, because three.js reads only JOINTS_0/WEIGHTS_0; at most about 70 bones; retarget onto one shared skeleton with our own bpy script.
   - **Clips and export:** split action clips, strip root motion, resample to 30 fps, then export glTF.
3. **gltf-transform 4.5.1.**
   - Dedup, prune, weld and resample.
   - KTX2: UASTC with RDO and Zstandard for normal maps and hero albedo, ETC1S for the rest. Then meshopt.
   - Build per-tier variants. CI enforces triangle budgets at LOD0:

   | Asset | Triangles at LOD0 |
   |---|---|
   | Player | 20-30k |
   | NPC | 10-18k |
   | Tassel | 6-10k |
   | Creature | 6-15k |
   | Interactive object | 1-8k |
   | Prop | 0.3-3k |

4. **Procedural math-critical geometry.**
   - Ten-frames, base-ten rods, N-tooth gears, balance pans, coins, clocks and fraction pieces are generated in code.
   - Tests count connected components, so a ten-frame always has exactly ten cells.
   - A debug overlay shows the counts.
5. **Animation gaps.** Tripo has no mantle, glide, interaction, talking or flight clips. They are filled from three sources:
   - **Tripo:** rig v3.0 presets and v1.0 emotes.
   - **Blender keyframes**, by script or by hand: lever pull, carry, additive talking gestures, glide pose.
   - **In-engine procedural animation:** two-bone IK for hands and ledges (mantle = climb clip + IK + root curve), foot IK, look-at, spring bones, and glide sway from wind and speed.
   - **Tassel** is fully procedural: hover bob, banking, and a verlet tail that blends wind with the goal direction.
   - **Faces** use eye and mouth atlas swaps with visemes from voice timestamps; hero shape keys are made in Blender.
6. **Audio with swappable sources.**
   - **Manifest:** `content/audio/cues.json` maps cue IDs to files, with vendor, model, voice, prompt, license status, loudness, loops, captions and visemes.
   - **Sources:** build-time adapters for ElevenLabs, a macOS `say` placeholder, human recording, or others. Swapping vendors means regenerating the same IDs.
   - **Processing:** ffmpeg loudnorm (voice -18 LUFS, music -20 LUFS, -1 dBTP) and AAC .m4a output.
   - **Checks:** whisper-cpp confirms spoken numbers match the script, which spells numbers as words. Captions come from timestamps.
   - **Release gate:** blocks any cue not marked cleared.

## E. Test and verification

- **Math.** Vitest and fast-check property tests run per generator family. They check:
  - answers stay in range, and there is exactly one correct answer;
  - distractors match the misconceptions they claim;
  - representation counts equal the numbers they show;
  - prerequisites form a DAG with every skill reachable;
  - hints never reveal the answer early, and mastery transitions are correct.

  An independent oracle written by Codex must agree with our checker on every case.
- **Sim.** 10,000-tick replays give identical state hashes in Node, Chrome and Safari. Further tests cover conservation (water and power), reversibility (an action then its inverse restores the hash) and composability.
- **Bots.** Playwright drives a test API, `window.__aw.test`:
  - Quest bots finish every quest.
  - A chaos bot never gets stuck and recovers in ≤ 3 s, with no console errors or NaN.
  - A fall sweep every 2 m along the navmesh edge recovers without changing progress.
  - A camera sweep finds zero fully-hidden frames. It covers a 1-2 m grid × 8 headings × 3 distances, using Rapier queries in Node and then browser confirmation.
- **Visual.** Golden screenshots are compared with odiff or pixelmatch tolerances, alongside an AI critic rubric and highlight reels for the owner.
- **Devices.**
  - Each lab device runs a kiosk page that polls devhub for jobs and posts its reports. iPads run in Guided Access with Auto-Lock off while charging; Chromebooks keep the display on.
  - USB-connected iPads and macOS Safari run WebdriverIO with safaridriver.
  - Playwright WebKit is smoke-test only.
  - Performance numbers come only from visible windows on plugged-in devices after a cool-down. Runs varying by more than 10% are rerun.
- **Milestone gate.** `pnpm gate:mX` passes when:
  - all suites are green;
  - device reports are under 24 h old;
  - at least 3 independent critics report no blockers;
  - there is a demo video, and the docs are updated.
- **UNVERIFIED until tested in M0:**
  - Headless WebGPU in Chrome on macOS. If it fails, runs go headed with background-throttling flags.
  - Grassworks under WebGL2.
  - Current iPadOS safaridriver behaviour (sources: WebKit's 2019 post and Apple docs).
  - WebGPU timestamp-query in Safari.
  - Playwright WebKit WebGPU.
  - Exact iPad memory ceilings.
  - `.local` names on ChromeOS. The certificate also covers the LAN IP as a fallback.

## F. Technical milestones

M0 Studio setup, M1 Engine comparison, M2 Core-feel prototype, and M3 Vertical slice (Highwind Haven and Meadowwake, blueprint section 20). M4 is child playtests after sign-off; M5+ is expansion. Deliverables and exit criteria are in the milestones field.

## G. Staffing and file ownership

| Area | Owner | Files |
|---|---|---|
| TD, integration, merges | Claude lead (Opus 5.5 max) | architecture, engine-adapter, core-types, CI |
| Rendering | Claude 'render' | game/render/** |
| Vegetation, wind, weather | Claude 'flora' (has never read Grassworks src) | render/vegetation/**, sim-core/wind, sim-core/weather |
| Physics, mechanisms | Codex | game/physics/**, sim-core/mechanisms/** |
| Movement, camera, input | Claude 'feel' | game/player/**, game/camera/**, input/** |
| Animation, asset pipeline, audio pipeline | Devin | game/animation/**, pipeline/**, assets/build/**, audio/** |
| Build and tooling | Kimi | tools/**, services/devhub/**, configs |
| Performance and platform | Claude 'perf'; Gemini reads bench data only | platform/**, apps/bench/**, tests/perf/** |
| QA automation | Codex; Kimi for parallel fixes | tests/**, bots |
| Learning core | Claude 'learning'; Codex writes the oracle | learning-core/** |
| Schemas, quests, NPC schedules | Claude 'systems' | content-schema, quest-runtime, npc-schedules, quest-check |
| Dialogue and gateway | Claude | dialogue/**, services/ai-gateway/** |
| Persistence and telemetry | Codex, with privacy review by Claude | persistence/**, telemetry/** |
| Accessibility and UI | Claude 'ux' | accessibility/**, game/ui/** |
| Reviewers | Gemini (architecture), Grok (critic); Codex and Claude review each other | read-only |

- **Contracts:** `engine-adapter/contracts.ts`, `core-types/events.ts` and `content-schema`. Changing any of them needs the TD.
- **Gemini:** nothing it writes ships.
- **Helpers:** each works in its own worktree or lane repo, with the roster's standard opening and closing prompt lines.
- **Capacity:** Claude's weekly room is about 50% until Oct 31, so M0 tooling goes to Codex, Kimi and Devin.

## H. Software, sign-ins, apps, sites

- **Homebrew:**
  - Formulas: git-lfs 3.8.1, mkcert 1.4.4, nss, ffmpeg, basis_universal, gitleaks, whisper-cpp, sox.
  - Casks: firefox and microsoft-edge (browser coverage), and godot (probe only).
- **Other installs:**
  - KTX-Software .pkg from Khronos's GitHub releases (needs the admin password).
  - Xcode, for the iOS Simulator.
  - The Tripo Bridge Blender add-on v1.0.34, a model-transfer channel on localhost:60600 only.
- **npm (pinned):**
  - Core: three 0.185.1, @dimforge/rapier3d-compat 0.21.0, recast-navigation and @recast-navigation/three 0.43.1, three-mesh-bvh 0.9.16.
  - Other lanes: @babylonjs/core 9.32.0 and @babylonjs/havok 1.3.14; playcanvas 2.23.3.
  - Assets: @gltf-transform/cli and core 4.5.1; meshoptimizer and gltfpack 1.3.0.
  - Build and test: vite 8.3.5, vitest 5.0.5, fast-check 4.10.2, @playwright/test 1.64.1, webdriverio 10.1.0.
  - Code quality: zod 4.6.7, dependency-cruiser 18.7.0, typescript 7.0.2, @biomejs/biome 2.6.3.
- **Sign-ins:** gh (already TonyG-VT), Unity Hub with a license that covers Nerdy, PlayCanvas on a paid plan, and an Apple ID for Xcode.
- **Desktop apps for computer use:** the Unity Editor (lane D), Blender (interactive checks only) and Safari Web Inspector. System Settings stays with the owner.
- **Sites:** threejs.org, doc.babylonjs.com, playcanvas.com, docs.unity3d.com, developers.tripo3d.ai, github.com.
- **Purchases:** listed in needs_from_owner.

### Critical files for implementation
- /Users/tony.guillaro/Code/nerdy-games/aetherwild/docs/brief/starter-prompt.md
- /Users/tony.guillaro/Code/nerdy-games/CLAUDE.md
- /Users/tony.guillaro/Code/nerdy-games/docs/decisions.md
- /Users/tony.guillaro/Downloads/Three.js-Grassworks-v1.1.1.zip (SKILL.md, LICENSE.pdf)
- /Users/tony.guillaro/.claude/skills/tripo-blender/SKILL.md
