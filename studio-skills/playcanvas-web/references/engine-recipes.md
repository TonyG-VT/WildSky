# Engine recipes (PlayCanvas used from code)

Read this when you write the engine side of a game: booting, the device, shaders, loading, the clock hookups, the cover and warm-up, readings, recovery and memory. Every recipe ran in Riverheart on PlayCanvas 2.24.0 (pinned; revision 0d07e10). `R/` is `~/Code/nerdy-games/riverheart/`. Code that imports a game is described, not copied: open the file named.

Contents: 1 Boot · 2 Device choice · 3 Camera frame and own shaders · 4 Models · 5 Textures, sound, physics, particles · 6 Engine on the game clock · 7 Cover and warm-up · 8 Readings · 9 Device loss · 10 Memory

## 1. Boot a lean app

`R/src/stage/boot.ts` (24 Nov):

```ts
import { AppBase, AppOptions, CameraComponentSystem, ContainerHandler, DEVICETYPE_WEBGL2, DEVICETYPE_WEBGPU,
    FILLMODE_FILL_WINDOW, LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO, TextureHandler,
    createGraphicsDevice } from 'playcanvas';

const deviceTypes = requested === 'webgpu' ? [DEVICETYPE_WEBGPU]
    : requested === 'webgl2' ? [DEVICETYPE_WEBGL2] : [DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2];
const device = await createGraphicsDevice(canvas, {
    deviceTypes, antialias: false /* the camera frame multisamples */, alpha: false, powerPreference: 'high-performance' });
device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, tierMaxPixelRatio);
const options = new AppOptions();
options.graphicsDevice = device;
options.componentSystems = [RenderComponentSystem, CameraComponentSystem, LightComponentSystem];
options.resourceHandlers = [TextureHandler, ContainerHandler];
const app = new AppBase(canvas);
app.init(options);
app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
app.setCanvasResolution(RESOLUTION_AUTO);
window.addEventListener('resize', () => app.resizeCanvas());
```

- `AppBase` takes only the parts you list, so the bundle keeps only those: the engine's part of Riverheart's first page was about 265 KB Brotli, against 583 KB for the whole engine (`R/ENGINE-CHECK.md`, Load size).
- Each extra part needs its pieces listed (`R/ENGINE-CHECK.md`, "What the lanes must do"): sound `AudioHandler`, a `SoundManager` (`options.soundManager`) and `SoundComponentSystem`; particles `ParticleSystemComponentSystem`; physics `RigidBodyComponentSystem` and `CollisionComponentSystem`, plus Ammo (section 5).
- Before booting, `R/src/main.ts` tests `canvas.getContext('webgl2')` and `'gpu' in navigator`. With neither it shows a plain message; if `boot()` throws it shows another. Without this the page stays blank.
- The engine test pages load the engine's own ES build (`/engine/playcanvas.mjs` from `node_modules/playcanvas/build/`), the same code the game ships (`R/test/browser/engine/pages/common.js`). `scripts/engine-probe.mjs` does the same.

## 2. Device choice

`createGraphicsDevice` (`node_modules/playcanvas/build/playcanvas/src/platform/graphics/graphics-device-create.js`, 2.24.0):
- tries the listed types in order; tries WebGPU only when the canvas's window has `navigator.gpu`;
- pushes `DEVICETYPE_WEBGL2` onto the array you pass when it isn't there (it changes your array: `engine-probe.mjs` printed "list after the call: webgpu,webgl2" for `[DEVICETYPE_WEBGPU]`, 2026-11-26);
- reports each failed try only with `console.log`, then rejects with the AggregateError "Failed to create a graphics device" if every type fails.
- WebGPU "can't start" when there is no adapter ("Unable to retrieve a WebGPU adapter"), when `requestDevice()` fails, or on Imagination PowerVR chips, which 2.24.0 refuses on purpose (`webgpu/webgpu-graphics-device.js` line 273).
- It never switches path later: a WebGPU device that runs slowly or holds too much memory stays WebGPU, and a lost WebGPU device is rebuilt as WebGPU (`IPAD-TARGET.md` part 5).

A page that must run on one path checks what it got: `if (device.deviceType !== want) throw new Error(...)` (`R/test/browser/engine/pages/common.js`). A game that wants a path per device writes its own rule before calling `createGraphicsDevice`; which devices get which path is the game's call (the user's, or the approved plan's). An iPad's Safari says it is a Mac: "A Mac-looking browser with a touch screen (`navigator.maxTouchPoints > 1`) is an iPad" (`IPAD-TARGET.md` part 5, [proposal], not built).

## 3. Camera frame and own shaders

- Post effects: `const frame = new CameraFrame(app, camera.camera)`; `frame.rendering.samples` (multisampling), `frame.rendering.renderTargetScale`, `frame.rendering.toneMapping`, `frame.bloom.intensity`, `frame.dof`, `frame.ssao`, then `frame.update()`; own full-screen passes with `frame.addEffect(...)` (Riverheart's painted finish and grain, `R/ENGINE-CHECK.md`).
- The HDR target: the camera frame picks the first renderable format of RG11B10F, RGBA16F, RGBA32F, and falls back to RGBA8 when none is (`extras/render-passes/camera-frame.js` lines 20 and 180). Bloom runs only when the format isn't RGBA8 (`extras/effects/bloom/bloom-effect.js` line 25). RG11B10F on WebGL2 needs `EXT_color_buffer_float` (`IPAD-TARGET.md` part 5). Read it with `pixelFormatInfo.get(frame.hdrFormat)?.name` (`R/src/stage/stage.ts` line 353); all four browser and path pairs on this Mac gave RG11B10F (`engine-probe.mjs`, 2026-11-26).
- Own shader code goes into the engine's lit material through its user hooks, in both languages side by side, and the engine picks the language (`R/src/render/chunks.ts`):

```ts
const glsl = material.getShaderChunks(SHADERLANGUAGE_GLSL);
const wgsl = material.getShaderChunks(SHADERLANGUAGE_WGSL);
glsl.set('litUserDeclarationPS', declGLSL); wgsl.set('litUserDeclarationPS', declWGSL);
glsl.set('litUserCodePS', codeGLSL);        wgsl.set('litUserCodePS', codeWGSL);
glsl.set('litUserMainEndPS', endGLSL);      wgsl.set('litUserMainEndPS', endWGSL);
// vertex side: litUserDeclarationVS, litUserCodeVS, litUserMainEndVS; or replace a named chunk such as lightDiffuseLambertPS
material.shaderChunksVersion = '2.24';   // the engine version the chunks were written for
material.update();
```

- Colour-only code is wrapped so the shadow, picking and depth passes skip it: `#if !defined(SHADOW_PASS) && !defined(PICK_PASS) && !defined(PREPASS_PASS)` (chunks.ts lines 201 and 233).
- A list of materials kept for later changes holds them through `WeakRef`, so it never keeps a freed chapter's materials alive (chunks.ts line 58).
- `?shadertag=N` adds a tiny constant (N × 1e-7, valid in GLSL and WGSL) to every own shader, so the browser has never seen them and must build them again: the way to time a warm-up with nothing cached (chunks.ts lines 13-19).
- Shader rules: the hash without `sin` (GLSL `float rhHash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`, WGSL the same with `var q`, chunks.ts lines 174 and 187); `smoothstep(low, high, x)` with the low edge first; no colour shader that only discards on WebGL2 (Pitfalls in SKILL.md).
- Soft (PCSS) sun shadows: `light.penumbraSize = 0.02; light.penumbraFalloff = 1.5` (`R/src/stage/look-rig.ts` lines 81-84: "PCSS reads penumbraSize as a share of the shadow depth range: the default of 1 blurs the shadows away entirely"). The look itself is look-and-light's.

## 4. Models

- Make them meshopt-compressed glb with glTF-Transform: `doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high' }))` after `await MeshoptEncoder.ready` and `new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })` (`R/tools/assets/make-ferry.mjs` lines 145-155; @gltf-transform 4.5.1, meshoptimizer 1.3.0). The test model went from 94,720 to 28,172 bytes. Build 4's 20 models all use `EXT_meshopt_compression` and `KHR_mesh_quantization` (checked 2026-11-26).
- Call `meshoptInitialize({ decoder: MeshoptDecoder })` once, before the first load (`import { MeshoptDecoder } from 'meshoptimizer/decoder'`; `R/src/actors/load.ts` line 27).
- The plain loader (`R/src/actors/load.ts`): load each file once with `app.assets.loadFromUrl(url, 'container', cb)`, make each copy with `asset.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true })`, and find parts with a `need(root, name)` that throws naming the missing part, so a renamed node fails loudly instead of drawing nothing.
- The checking loader (`R/src/stage/set/props.ts` lines 33-42): fetch the file to an ArrayBuffer, read its `extensionsUsed` (`glbExtensions` in `R/src/stage/device-info.ts`: magic 0x46546c67 at byte 0, JSON length at byte 12, JSON from byte 20), make a Blob URL, `app.assets.loadFromUrlAndFilename(blobUrl, name + '.glb', 'container', cb)`, revoke the URL, then take `resource.animations`.
- A clip posed by game time, not the engine's clock (props.ts `PropClip`): `new AnimEvaluator(new DefaultAnimBinder(root))`, `new AnimClip(track, 0, 1, false, false)`; `at(seconds)` sets `clip.time`, calls `evaluator.update(0)`, then sets each node's local position again so the engine sees it moved.
- Textures inside a glb as PNG or JPEG are decoded to full size on the graphics chip. Build 4's models carry PNG (19 files) and JPEG (3), no KTX2, and the iPad study counted 213 MB for ten 2048 × 2048 character textures (`IPAD-GAP.md` part 3, Memory).

## 5. Textures, sound, physics, particles (`R/ENGINE-CHECK.md`, "The parts the first check didn't test", 24 Nov evening; Chromium only)

- **KTX2 (Basis).** Serve `basis.wasm.js` and `basis.wasm.wasm` (0.67 MB; from `playcanvas/engine` v2.24.0 `examples/assets/wasm/`, SHA-256s in `R/test/browser/engine/vendor/README.md`) and call `basisInitialize({ glueUrl, wasmUrl, numWorkers: 2 })` before any KTX2 load (`R/test/browser/engine/pages/ktx2.js` line 9). ETC1S arrived as ETC2 and UASTC as ASTC 4x4, both still compressed on the chip. A colour KTX2 loaded on its own needs `{ srgb: true }`; inside a glTF it is set by itself. A model made "gltf-transform etc1s, then meshopt" loaded and drew the same.
- **Colour tables.** Unreal's layout only: 256 × 16, 16 slices along blue, red across, green down, top row green 0. Load as sRGB, no mipmaps, linear filtering. HALD and Unity tables won't work.
- **Grain.** 2.24.0 has none of its own; an own camera-frame effect (GLSL and WGSL) passed.
- **Sound on the game clock.** On play: `stop()`, `pitch = rate`, `currentTime = offset`, `play()`; on stop: `stop()` (`pages/sound.js` lines 58-65). It stayed within 10 ms of the clock, went silent on pause, followed double speed and a rewind.
- **Physics (Ammo) on the game clock** (`pages/physics.js` lines 8-25): `pc.WasmModule.setConfig('Ammo', { glueUrl, wasmUrl })`; `window.Ammo = await new Promise((r) => pc.WasmModule.getInstance('Ammo', r))`; `app.systems.rigidbody.onLibraryLoaded()`; `timeScale = 0`; each frame `physics.step(step)` with the game clock's step. Ammo's two files are 1.2 MB and not in the npm package.
- **Particles on the game clock** (`pages/particles.js` lines 55-66): `ps.pause()`, then each frame `ps.emitter.addTime(step, false); ps.emitter.finishFrame()`.

## 6. The engine on the game clock

One game clock, stepped by the engine's own frame (`R/src/stage/stage.ts` lines 244-255):

```ts
app.on('update', (dt) => { const before = clock.now; clock.step(dt * 1000); stage.frame(clock.now, (clock.now - before) / 1000); });
const nextFrame = () => new Promise<void>((r) => app.once('frameend', () => r()));
```

- The engine clamps `dt` to `app.maxDeltaTime`, 0.1 s by default (`framework/app-base.js` lines 87 and 117), so one long frame moves game time by 100 ms at most, and no frames run while the device is lost, so the clock stops by itself.
- Wait for engine frames with `frameend`, never with timers. The clock itself (pause, speed, rewind, test clock) and the timer lint are game-mechanics'; the page's test switches (`?fresh=1`, `?save=memory`, `?bot=1`, `?speed=`, `?device=`, `&still=1`) are build-checks'.

## 7. Cover and warm-up

In this order (`R/src/stage/stage.ts`, `R/src/main.ts`):
1. `raiseCover()` (`R/src/stage/cover.ts`): a fixed div, `z-index: 1000`, opacity 1, `transition: opacity 0.3s`, `pointer-events: none`; `lift()` sets opacity 0 and removes it on `transitionend`, so no timer.
2. `new ShaderWarmup(app, camera)` (`R/src/render/warmup.ts`, imports only the engine): a rack 6 m in front of the camera; `addMaterial(m)` adds a small sphere per material that casts and receives shadows (it skips vertex-colour materials); `addHidden(entity)` switches hidden things on for the warm-up only; `run()` draws until 3 frames in a row take under 34 ms (at least 6 frames, at most 900), then hides them again and destroys the rack. It returns frames, ms, the slowest frame, proxies, and whether it settled.
3. Rehearse: spawn one of every kind of object, set every look each can take, show every camera pose for one frame each.
4. `cover.thin()` (opacity 0.985: "a sheet that hides it all spares the page drawing it"), then `warmPage(nextFrame)` (`R/src/stage/page-warmup.ts`): under the cover it draws a swatch of every stylesheet rule that uses box-shadow, filter, backdrop-filter, background-image, text-shadow, mask-image, clip-path, animation-name or border-image-source, blurs of 1 to 64 px plain and inside a rounded clip, 48 lit words and every icon, while `frames < 80 || quick < 3`, for at most 150 frames. Why: Chrome builds a drawing pipeline the first time each kind of CSS drawing appears, which stalls frames by up to about a fifth of a second.
5. `cover.lift()`, then `ready = true`.

## 8. Readings inside the page

- GPU ms: `device.gpuProfiler.enabled = true`, then `device.gpuProfiler.frameTime` each frame. It is `undefined` until valid and where there is no timer (WebKit's WebGL2) (`platform/graphics/gpu-profiler.js` line 37).
- CPU ms: `app.stats.frame.updateTime + app.stats.frame.renderTime`.
- What the device holds: `device.textures.size`, `device.targets.size`, `device.buffers.size`, `device.shaders.length`, and `device._vram` split into `tex`, `vb`, `ib`, `ub`, `sb` (`graphics-device.js` line 151); per texture `_gpuSize`, `width`, `height` (the iPad study's `ipad-check.mjs` line 90 lists them biggest first). Screen-size targets with multisampling aren't all counted by the engine.
- A `sample(seconds)` hook (`R/src/core/hooks.ts` lines 125-160) returns fps, frame ms average, 95th percentile and worst, frames over a limit, CPU and GPU ms average and 95th percentile, and how many GPU samples there were. Expose the device to tests only behind a debug switch (Riverheart's `?debug=1` puts it on `window.__rh`).

## 9. Device loss

- Listen with `device.on('devicerestored', ...)` and remake everything drawn on the graphics chip once (a sky, a baked texture): Riverheart re-applies its look there (`R/src/stage/stage.ts` line 240). The engine restores what it has a copy of; it has none of what the GPU drew.
- Also listen for `devicerestorefailed` and for a device lost too long: the plan was to reload at the saved place (`R/ENGINE-CHECK.md`, "What the lanes must do"; not built, see To try).
- The test (`R/test/browser/engine/recovery.browser.test.ts`): a 640 × 360 page, each path in its own browser; CDP `Browser.crashGpuProcess`; wait up to 15 s for `devicerestored` or `devicerestorefailed`; pass when the events are exactly `['devicelost','devicerestored']`, no errors, the clock at the same step and time, and after the remake the picture's mean change under 0.5 and fewer than 0.002 of the pixels changed (a channel gap over 8 counts as changed).

## 10. Memory

- Free a chapter: destroy its entities, then for each of its assets `asset.unload()` and `app.assets.remove(asset)` (`R/ENGINE-CHECK.md`, memory row).
- PlayCanvas 2.24.0 skinned meshes with more than one primitive: call `evenSkinCounts(root)` right after each model is made (`R/src/render/skin-counts.ts`, commit 15b6fc0, 25 Nov 02:22). It returns at once on any other engine version, because "there the memory test says whether models still leak".
- The engine test (`R/test/browser/engine/memory.browser.test.ts`): 5 warm-up rounds of loading and unloading what a chapter loads (a model, a KTX2, an MP3), then 15 more must leave textures, buffers, targets, shaders and `_vram` exactly where they were, and the heap (CDP `HeapProfiler.collectGarbage` twice, then `Runtime.getHeapUsage`) must grow by less than 64 KB a round. The built-game test: 4 cycles through every chapter; the engine counts flat, at most 50 more DOM nodes and 10 more listeners (CDP `Memory.getDOMCounters`).
- The heap finder (`R/checks/stage/heap.mjs`): two `HeapProfiler.takeHeapSnapshot`s around N cycles, compared by kind, with the shortest chains that still hold each kind. Against a dev server the class names read as in the source; `--built 1` reads the built game through a route. The memory test found the two leaks closed in 15b6fc0 (the bone textures and the material list); heap.mjs came in the same commit to show what holds what is left.
