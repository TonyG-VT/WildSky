# The game's shell: how the parts plug in

Aetherwild's page, made from Riverheart's last copy (`build/b9-10`) with Aetherwild's own names. It holds what every part of the demo shares: the game clock, the save, the settings, the sound, the captions, the places, the menu, the grown-up step, the presenter's keys, the loading page, the start screen, the plain messages and the test hooks. The demo's places, lesson, characters and sounds plug into it; they don't change it.

## Running it

- `npm run dev` serves it on 127.0.0.1 (port `AW_PORT`, default 5400). `npm run build` writes `dist/`.
- `npm run gate` runs every check (below); `npm run gate:quick` leaves out the build and the browser checks and says it isn't a full gate.
- It draws only with WebGPU. A browser without it gets a plain message naming Google Chrome and Safari; the engine's quiet fall back to WebGL2 is refused the same way.

## Where things are

| Folder | What | May import the engine |
|---|---|---|
| `src/core/` | the save and its versions, settings, volumes, places, safe spot, presenter keys, screen words, the grown-up question: plain code, compiled strictly with no page and no engine | no |
| `src/page/` | the browser's storage for the save (IndexedDB `aetherwild`) and settings (`aetherwild.settings`), full screen, error capture, the test hooks | no |
| `src/audio/` | the sound director, the mixer (`mixer.ts`, a fork of rh-sound-mixer@1.0.0 that says when a sound has ended), and the voice index (`aetherwild/voice-index/1`) with its check | no |
| `src/captions/` | the caption card (a fork of the library's, with `aw-` names and Bigger captions), the reading speaker (`speaker.ts`, a fork of rh-captions@1.0.0's that drops a line whose recording arrives after a newer one was asked for) and its wiring | no |
| `src/ui/save-notice.ts` | the notice that tells the family when play isn't being saved | no |
| `src/ui/` | the start screen, the menu and its sliders, the grown-up step and page, the plain messages | no |
| `src/stage/` | the engine: WebGPU-only start, the loading cover, decoders, frames on the game clock, lost-device watch, shader warm-up, the shell's stand-in view | yes |
| `src/game/` | where the game's parts plug in: `index.ts` (`mountGame`) and the `Shell` type | yes |
| `src/world/`, `src/actors/`, `src/render/` | free for the parts that draw | yes |
| `library/` | the library's copies (`library use`; `library.lock.json`): the game clock, lines, captions, voice lookup, mixer, gate. Never edited: a changed copy is a fork outside `library/` | |
| `tools/game/` | the gate's own checks: names, words, packages, and copies of the studio's engine-boundary and timer lints | |

## Plugging a part in (`src/game/index.ts`)

`mountGame(shell)` runs before the first picture, behind the loading cover. A part uses:

- `shell.places.add({ id, enter, leave, menu })` and `shell.firstPlace(id)`: its place, and where a new player starts. `start` is the title. Play moves with `shell.places.go(id)`; a move is saved, so a reopened game carries on there. A move counts only once the place's `enter()` has finished: until then `places.current()` is still the place play is leaving (`places.going()` says where it is going). When `enter()` throws, the place's `leave()` is called so it can tidy up, play goes back where it was (or to the title), `go()` rejects with the place's error, and the next `go()` to it runs `enter()` again. Start and the grown-ups' skip show the plain "didn't finish loading" message, whose Try again tries the move once more.
- `shell.save` exposes `current()`, `write(change)`, `section(name)`, `setSection(name, json)`, `markSafeSpot(spot)`, `health()` and `onHealth(fn)`. Checkpoints reach storage in order. Await each write to learn whether it committed. A failed checkpoint rejects and shows a notice. New Player publishes its identity after the reset commits. The store checks the prior player and revision in the transaction that writes the next checkpoint. An idle older window closes its connection on a database upgrade and prompts for a reload. An opening read failure preserves the slot for Try again. An unreadable envelope or section is backed up before the affected part restarts. `?fresh=1` is a memory-only test visit. See the migration and recovery procedure in the [README](../README.md#save-formats-and-recovery).
- `shell.safeSpots.onReturn(handler)`: the way to put the child back on the last safe spot (the menu's "Back to safe ground" shows once there is one and a spot is marked).
- `shell.sound`: `play(url, kind)`, `clip(url, kind, { loop })` on the game clock (a loop plays until its handle is cancelled, and picks up at the right place in the recording after a pause or a jump), `useVoices({ index, fileUrl })`, `off()` for the sound-off version of play. Kinds are `music`, `voice` and `sound`; each has its own volume in the menu. A line recorded for each Skywright look (the voice index's `alt`, keyed by look id) plays the recording for the look in the save. A sound that ends by itself is let go of (`sound().live` counts what a volume change still reaches).
- `shell.captions`: `add(linesFile)` in Riverheart's lines format, `say(id, values)`, `setNames(names)`, `onLine(listener)` (who speaks and for how long, for mouths). The newest line wins: a line whose recording is still being read when a newer one is asked for is dropped (its `say()` resolves without showing or playing it).
- `shell.stage`: `app`, `device`, `camera`, `frames`, `deviceWatch.onRestored(cb)`, and `warm(materials, hidden)` for the shader warm-up behind the cover.
- `shell.grownUpFacts(provider)`, `shell.startNote(text)`, `shell.hook(name, value)`, `shell.events.on('new-player' | 'quit' | 'menu-open' | 'menu-close' | 'skip-to-roost', ...)`.
- `shell.clock`: the one game clock. No `setTimeout`, `setInterval`, `requestAnimationFrame` or `Date` in `src/` (the gate's timer step). The engine's own time (animation, particles, scripts) is the clock's: each engine update is handed the game time since the last one, so a pause stops it, a manual advance moves it exactly as far, and with `?still=1` it moves only when a check steps the clock.

## Test switches and hooks

Switches (`src/core/params.ts`): `?fresh=1`, `?save=memory`, `?bot=1`, `?seed=N`, `?speed=N`, `?still=1`, `?place=<id>`, `?tier=high|low`.

`window.__game` (version 1, `src/page/hooks.ts`): `ready`, `errors`, `build`, `device()` (`isWebGPU`), the clock (`now`, `pause`, `resume`, `speed`, `advance`, `waitFrames`, `sample`), `place`, `go`, `save` (with `health()` and `notice()`), `settings`, `sound()`, `captions()`, `say`, `addLines`, `menu`, `grownUp`, `presenter`, `start`, `safeSpot`, `events`, and each part's own hooks.

## The presenter's keys

Ctrl + Alt + N starts over as a new player, Ctrl + Alt + R skips ahead to the roost (once the game has one), Ctrl + Alt + G opens the grown-up page. On this Mac, Alt is the Option key.

## The gate's steps

typecheck, tests (Node), packages (each workspace package's own tests), boundary, timers, words (natural-lines' two scripts on every screen word), library (`library check` and the lock audit), slice (the contract's check), repo-checks (the commit checks on every file and the safety guard's tests), then the full steps: build, names (no Riverheart identifier, retired companion name or IXL name in the source or the build), browser (Chromium and WebKit, from the built page with no server). Add a step to `gate.json` when a part brings a check of its own.

## Decoders

`public/vendor/basis/` holds the Basis Universal transcoder from PlayCanvas's own repo at v2.24.0 (`examples/assets/wasm/`; by way of Riverheart's `test/browser/engine/vendor/basis/`): `basis.wasm.js` 60,106 bytes, sha256 `82143c21…`; `basis.wasm.wasm` 611,602 bytes, sha256 `70ed1e72…`. The meshopt decoder comes from the `meshoptimizer` package. When the engine moves to another version, take both files from that version's tag.

The game loads the crew kit’s GLBs unchanged, including their KTX2 textures. The vendor’s JS normally builds functions from strings at startup. The page’s content security policy blocks that in the worker. In development and production, `tools/morning/basis-static.mjs` supplies `vendor/basis/basis-static.js` with equivalent closures for those bindings. The original WebAssembly file is unchanged. The build checks the source JS hash before applying the substitutions. When updating Basis, check whether the new version already works without generating JS. Test a fresh visit to `?place=mill-morning&fresh=1&gearlings=10` on both tiers and check that the loading screen clears and the browser logs no worker errors.
