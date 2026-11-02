# Architecture

Status: planned (2026-10-26). The engine is chosen in M1 from working builds run on this Mac: every engine team builds the same real piece of the opening (Rafi's roost with its Gearlings, Tassel, grass and sky), and the winner's build becomes the start of the game. This document is then updated with the winner and its decision record. The approved plan (`docs/plan.md`, with the "Changes since your approval" list at its top, which wins where the plan's body differs) is the source; this file is the working version.

## Shape

- **Language:** TypeScript for everything that isn't engine-specific. If the winning engine works in another language (C# in Unity, GDScript or C# in Godot, C++ in Flax), the engine-free packages may get a twin in that language, which must pass the same golden test cases in every browser engine. In M1, any build may ship its own port of the roost module on those terms (the kit's OQ-12, settled by the lead on 2026-10-27).
- **Engine-free packages** (`packages/`, from M1), each behind a small interface the engine calls:
  - `math`: task generators (seeded), deterministic checkers that name the likely misconception, quantities.
  - `learning`: the six mastery stages, evidence, the help ladder, difficulty that adapts to each child.
  - `world`: the simulation of beads, wind and machines (the "always honest" rules: every amount does exactly what that amount would do).
  - `quests`: mission state, driven by the slice contract.
  - `dialogue`: line selection from pre-made, checked lines; Tassel's timings as data.
  - `saves`: atomic saves, profiles, save codes and QR cards.
  - `telemetry`: on the device only until sign-off.
- **Content is data:** lessons, missions and islands are data files, validated against the slice contract's schema. New islands add data, not code.
- **The engine layer** renders, animates, plays sound, runs physics and takes input. It never decides a math result.

## Exact replay

The game's math, quest state and learning model must replay exactly in every browser (Chrome's, Safari's and Firefox's engines, and C# if Unity wins). Their arithmetic uses whole numbers and lookup tables only, never the browser's floating-point math functions (`Math.exp`, `Math.sin` and the like can differ in the last digit between engines). Visual physics doesn't need to replay exactly.

Every math interaction is all-or-nothing: the world's change and the learning record are saved together, so a reload can never give credit without the repair, or the repair twice.

## Quality tiers and performance

- The game targets current browsers (Chrome, Edge, Safari, Firefox) on modern machines. Old devices (school Chromebooks, older iPads) aren't goals, and neither is supporting the older graphics path (WebGL2), though an engine that draws only through it in current browsers can enter M1 and meets the same gates (2026-10-27).
- Tier detection on the device: graphics features plus a 2–3 second test. No fingerprinting, nothing sent.
- A governor watches graphics and processor load and lowers resolution, shadows, grass, clouds and distant animation to hold the frame rate.
- Memory has two budgets: what stays loaded, and the short peaks while moving between areas. A load that would overflow waits.
- If the graphics device is lost mid-mission, the game recovers at a safe spot.
- Downloads: physics and pathfinding load after the first frame. Every download chunk's size is measured and reported on each merge (there's no download limit: the user, 2026-10-27). Before a class session, each device pre-loads the game.
- Busy scenes: simpler animation in the distance, Gearlings built from rigid parts that code moves, and shared crowd animation for herds, flat stand-ins far away.
- The gate table is in `docs/performance.md`. Speed is measured on this Mac (an Apple M5 Max), which is far stronger than most modern machines, so its numbers show trends, not what an average laptop gets.

## Assets

- **3D:** Tripo v3.1 (top quality for characters, interactive objects and interactive buildings; scenery can be lighter, procedural or reused) → headless Blender scripts (cleanup, levels of detail, collision, attachment points, a shared skeleton) → compression for the web (glTF, meshopt, KTX2 textures). Lighter versions for the lower quality tiers come from the same Tripo source.
- **Counted objects** (ten-frames, braces, crates, beads) are generated in code with tested exact counts, so an AI-made mesh can never show the wrong number.
- **Animation:** recorded motion capture from ActorCore and MoCap Online, worked on in Cascadeur and moved onto our characters with Auto-Rig Pro (the user bought these on 2026-11-01; `docs/plan.md`, Changes since your approval), alongside Tripo presets, Blender keyframes and in-engine procedural motion. Clockwork creatures are rigid parts that walk procedurally. Faces swap eye and mouth textures in time with the voice.
- **Audio:** every sound has a stable ID in a manifest that records the prompt, voice and model version, so it can be remade or swapped without code changes. ElevenLabs makes voices, music and effects; counting chimes are generated in code.
- **Provenance:** model versions (Tripo, ElevenLabs, image models) are pinned; every asset records where it came from; a test set is re-run after any vendor update.

## Saves and players

- A picture profile per child on a shared device (no names), each with its own learning record; a teacher class mode lists the profiles.
- Saves are atomic, written constantly, and survive game updates.
- Safari's storage clean-up can delete the game's saves after 7 days without a visit, on any machine that runs Safari. A save code or QR card restores progress anywhere.
- Linking to real accounts and cloud saves come only after Nerdy's sign-off.

## Live Tassel (built in M3, off for children until the user switches it on)

- A gateway server on this Mac holds every key; the browser build holds none.
- Which AI provider live Tassel uses is open. What it costs to run matters, because Nerdy would pay for it while children play, so the options are being researched with the cost per child per hour.
- Push-to-talk only. Speech becomes text on the server and the audio is deleted at once.
- The AI never states its own amounts: a number check covers numerals, number words, ordinals, fractions, quantity words ("pair", "both", "none") and sound-alikes ("for/four", "won/one"). Every amount in a reply must come from the math engine and match the world.
- Each reply is also checked for length, reading level and safety, then voiced with ElevenLabs and captioned. Interruptions, slow replies and outages fall back to a pre-made line. A kill switch and a suite of tricky test requests run on every change.

## Data

Child builds make no network calls until sign-off (a content security policy, plus tests that fail on any outside request). Learning data stays on the device. After sign-off, data goes only to a locked-down analytics project; analysis runs there, and only totals that can't identify anyone leave it.
