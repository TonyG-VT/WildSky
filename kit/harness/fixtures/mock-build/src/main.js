// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's page. Not an example of good work: it
// exists so the harness has a build to prove itself on. It publishes window.__m1 (kit/m1-roost.yaml
// test_hook; hook.js) as soon as it has its world, draws through WebGPU (or WebGL2: when WebGPU is missing, or
// with ?m1-gpu=webgl2; gpu.js), at most one frame per frame_cap_ms of rAF time, and calls the probe's drawn()
// last in every drawn frame, after the frame went to the GPU. state() is the state of the last frame drawn.
// Under ?route=golden it runs the golden job through roost-core and draws nothing.
//
// The parts: world.js (world.json, the collisions and what is drawn), player.js (the player's capsule),
// piece.js (the roost, the Gearlings, Tassel, the lines and the camera), input.js, captions.js, audio.js,
// hook.js and faults.js. This file starts the page, runs the frame loop, shows the start screen and the
// fixture label, and loses and recovers the graphics device.
//
// Its own switches, besides the spec's and the harness's: ?m1-gpu=webgl2, ?m1-recover=reload (recover a lost
// device by one reload of the same URL, from a sessionStorage snapshot) and ?m1-fault=<name> (one of
// DESIGN.md §11's faults; faults.js lists them, and each is marked FAULT where it acts).

import * as RC from '../roost-core.mjs';
import { createSound } from './audio.js';
import { createCaptions } from './captions.js';
import { rayTri } from './collide.js';
import * as F from './faults.js';
import { makeRenderer, makeWebGpu, MeshBuilder } from './gpu.js';
import { createClock, createHook, stateOf } from './hook.js';
import { createInput } from './input.js';
import { createPiece } from './piece.js';
import * as SH from './shapes.js';
import { lookAt, mul4, perspective, project } from './util.js';
import { drawMovers, loadWorld, makeCollisions, staticMesh } from './world.js';

const q = new URLSearchParams(location.search);
const route = q.get('route');
const golden = route === 'golden';
const tier = q.get('tier') === 'lowest' ? 'lowest' : 'top';
const captionsHidden = q.get('captions') === 'hide';
const muted = q.get('sound') === 'mute';
const seedText = q.get('seed');
const seed = seedText !== null && /^-?\d+$/.test(seedText) ? Number(seedText) : 1;
const recoverByReload = q.get('m1-recover') === 'reload';
const faults = F.readFaults(q);
const webgl2Only = q.get('m1-gpu') === 'webgl2' || faults.has('no-webgpu'); // FAULT no-webgpu: WebGL2 while the report says WebGPU
const SNAP_KEY = `m1mock.snapshot:${location.pathname}${location.search}`;
const RELOADED_KEY = `m1mock.fault-reloaded:${location.pathname}${location.search}`;
const NEAR = 0.1;
const FAR = 5000;
const SKY = [0.6, 0.74, 0.88];
// A recovery by reload waits this long after the loss (TEST VALUE). At 400 ms, a loading loss in WebKit
// reloaded the page before the probe had posted anything from it, its pagehide post included, so the run
// lost its first load's lines (the loss's before and lost edges, device-lost); that's the probe's, reported
// with the mock-build unit.
const RELOAD_DELAY_MS = 1500;
// The probe looks for window.__m1 every 50 ms (probe/src/consts.ts, HOOK_POLL_MS) and reads state().ready at
// m1:first-play from the hook it has found by then (probe/src/index.ts). This fixture is fast enough to reach
// first play within 50 ms of setting its hook, and load-check then records no ready flags, so it draws its
// first frame no sooner than this after setting the hook (TEST VALUE; the race is the probe's, reported with
// the mock-build unit).
const HOOK_HEAD_START_MS = 80;

// ---- the page's running state (declared first: input can arrive while the page is still loading) ---------
const events = [];
let frameNo = 0;
let frameState = null;
let touchTargets = [];
const marks = { fif: false, firstPlay: false };
let startedHere = false; // the start control was used in this page (m1:first-play comes only after it)
const clock = createClock();
let gfx = null;
let lost = false;
let showError = false;
let loseWhenReady = false;
let piece = null;

// ---- golden (?route=golden): the roost math alone, drawing nothing (test_hook.switches) ------------------
if (golden) {
  (async () => {
    const probe = window.__m1probe;
    if (!probe || typeof probe.golden !== 'function') return;
    const job = await probe.golden();
    const result = RC.runJob(job);
    if (faults.has('bad-golden')) F.changeOneGoldenAnswer(result); // FAULT bad-golden: one golden answer changed
    probe.goldenDone(result);
  })();
}

// ---- a reload's snapshot (the reload recovery, and the reload fault) ------------------------------------------
function readSnapshot() {
  try {
    const raw = sessionStorage.getItem(SNAP_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSnapshot(s) {
  try {
    sessionStorage.setItem(SNAP_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

function saveSnapshot(why) {
  const W = piece.W;
  return writeSnapshot({
    format: 'm1-mock-snapshot/1',
    why,
    reloads: 1,
    W: { ...W, puppet: null, touch: null, cam: { mode: 'auto', samples: [], from: 0, dir: W.cam.dir, last: null }, camNow: null },
    calls: piece.roostCalls,
    offers: piece.roostOffers,
    t0: piece.roostT0,
  });
}

// FAULT reload-twice: the page a loss reloaded reloads once more before it recovers
const earlySnap = golden ? null : readSnapshot();
if (earlySnap && earlySnap.why === 'loss' && faults.has('reload-twice') && (earlySnap.reloads ?? 1) < 2) {
  earlySnap.reloads = 2;
  writeSnapshot(earlySnap);
  location.reload();
  await new Promise(() => {}); // this page goes no further
}

const world = await loadWorld();
const N = world.n;

// ---- the page's parts ---------------------------------------------------------------------------------------
const els = {
  canvas: document.getElementById('view'),
  label: document.getElementById('fixture-label'),
  start: document.getElementById('start'),
  buttons: document.getElementById('buttons'),
  skip: document.getElementById('btn-skip'),
  tasselArea: document.getElementById('tassel-area'),
  caption: document.getElementById('caption'),
  error: document.getElementById('error-text'),
};
const renderSize = tier === 'top' ? [N.render_top_w, N.render_top_h] : [N.render_low_w, N.render_low_h];
els.canvas.width = renderSize[0];
els.canvas.height = renderSize[1];
const captions = createCaptions(els.caption, world, { hidden: captionsHidden, faults });
const sound = createSound({ muted });

// ---- the collision world and the piece ----------------------------------------------------------------------
const coll = makeCollisions(world, faults);
piece = createPiece(world, coll, RC, {
  faults,
  captionsHidden,
  seed,
  shapes: SH,
  rayTri,
  aspect: () => innerWidth / innerHeight,
  onCallEvent: (e) => piece.queue('roost-core-call', { roost: e.roost, seq: e.seq, t: e.t, call: e.call, args: e.args, answer: e.answer }),
});

function pushEvent(e) {
  events.push(e);
  // without a route nobody reads the events (gap 15): keep the array from growing without end
  if (route === null && events.length > 4000) events.splice(0, events.length - 2000);
}

// The piece before the start control: the start setup's world, not started yet, and the roost the start
// control will use (made now, with offers on, at the piece's clock 0).
piece.W = piece.freshWorld();
piece.newRoost(true, 0);
piece.placeGearlingsAtStart();
piece.syncBarrel();

let restoredFrom = null;
if (earlySnap) {
  try {
    sessionStorage.removeItem(SNAP_KEY);
  } catch {
    /* nothing to remove */
  }
  const W = earlySnap.W;
  if (W.countQuiet) W.countQuiet = W.countQuiet.map((v) => (v === null ? 1e15 : v));
  piece.W = W;
  if (earlySnap.why === 'loss' && faults.has('lost-roost')) {
    // FAULT lost-roost: after a recovery by reload, the roost starts again (the tally back at 3)
    piece.newRoost(earlySnap.offers, Math.round(W.t));
    piece.roost.reachRoost();
    piece.placeGearlingsAtStart();
    Object.assign(W, { followers: [], homeQueue: [], hop: null, tally: { marks: 3, number: 3, pending: [] }, foundAsks: [], ending: null, countQuiet: null, line: null, done: false });
    W.barrel = { tipped: false, dir: [0, 1], pushMs: 0 };
    W.nuggetOut = null;
  } else piece.replayRoost(earlySnap.calls, earlySnap.offers, earlySnap.t0 ?? 0);
  piece.syncBarrel();
  restoredFrom = earlySnap.why;
}

// ---- input and the start control -------------------------------------------------------------------------------
const input = createInput({
  world,
  canvas: els.canvas,
  tasselArea: els.tasselArea,
  faults,
  started: () => piece.W.started,
  start: useStartControl,
  gesture: () => sound.gesture(),
});

/** The start control (start_screen): works from the first interactive frame on. */
function useStartControl() {
  if (piece.W.started || !marks.fif) return;
  piece.startPiece();
  startedHere = true;
  input.clear();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  piece.queue('start');
  sound.start();
  if (faults.has('brand')) F.brandTitle(world.title); // FAULT brand: an engine name in the title
  armFaultReload();
}

/** FAULT reload: one location.reload() 5 s into play (after the start control or a setup), once a session. */
function armFaultReload() {
  if (faults.has('reload')) F.armReload(RELOADED_KEY, () => saveSnapshot('fault-reload'));
}

// ---- drawing ---------------------------------------------------------------------------------------------------
const STATIC = staticMesh(world);
const dyn = new MeshBuilder(1 << 13);

// ---- losing and recovering the graphics device (test_hook.functions[loseDevice()]; gates, G6) -------------------
function onLost(g) {
  if (lost || (gfx && g !== gfx)) return;
  lost = true;
  // device-lost: pushed at once, before any reload, with the last frame drawn (event_types[device-lost])
  pushEvent({ type: 'device-lost', frame: frameNo, time_ms: performance.now() });
  if (faults.has('error-text')) showError = true; // FAULT error-text: "Graphics error" after a loss
  if (faults.has('no-recover')) return; // FAULT no-recover: the device is never restored
  if (recoverByReload || faults.has('reload-twice')) {
    // one reload of the same URL, from a snapshot (FAULT reload-twice: two)
    saveSnapshot('loss');
    setTimeout(() => location.reload(), RELOAD_DELAY_MS);
    return;
  }
  setTimeout(() => void recoverInPage(g), 300);
}

async function recoverInPage(g) {
  if (g.kind === 'webgl2') {
    // a context lost through loseContext() comes back only on request; a crashed one the browser restores
    g.restore();
    return;
  }
  for (let i = 0; i < 120; i++) {
    try {
      const next = await makeWebGpu(els.canvas, onLost);
      if (next) {
        next.setStatic(STATIC);
        gfx = next;
        restored();
        return;
      }
    } catch {
      /* try again */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

function onRestored(g) {
  // with ?m1-recover=reload the reload is the recovery: a WebGL2 context the browser gives back after a GPU
  // process crash, before the reload, is left alone (Chrome can, inside RELOAD_DELAY_MS)
  if (g !== gfx || !lost || recoverByReload || faults.has('reload-twice')) return;
  g.setStatic(STATIC);
  restored();
}

function restored() {
  lost = false;
  clock.lastSimTs = null;
  clock.lastDrawTs = null;
  piece.queue('device-restored');
}

// ---- the frame loop ------------------------------------------------------------------------------------------

function frameCamera() {
  const c = piece.cameraNow();
  const cam = { position: [...c.position], target: [...c.target], up: [0, 1, 0], fov: c.fov, aspect: innerWidth / innerHeight, near: NEAR, help: !!c.help };
  return faults.has('hide-player') ? F.hidePlayer(cam, frameNo, piece.W.p) : cam; // FAULT hide-player
}

function rectOf(el) {
  const r = el.getBoundingClientRect();
  return [r.x, r.y, r.width, r.height];
}

function updateDom(cam) {
  const W = piece.W;
  // start_screen: the plain background until the first frame; from it on, the scene, the start control
  // over it until the piece starts, and the fixture label
  if (!els.canvas.classList.contains('drawn')) els.canvas.classList.add('drawn');
  els.label.hidden = false;
  els.start.hidden = W.started;
  const touchUi = W.started && (input.touchSeen || navigator.maxTouchPoints > 0);
  els.buttons.hidden = !touchUi;
  els.skip.hidden = !W.framing;
  // Tassel's touch area follows Tassel on screen
  const tp = W.tassel.p ? project(cam, W.tassel.p, innerWidth, innerHeight) : null;
  const onScreen = !!tp && tp.x > 70 && tp.y > 70 && tp.x < innerWidth - 70 && tp.y < innerHeight - 70;
  els.tasselArea.hidden = !(touchUi && onScreen);
  if (!els.tasselArea.hidden) {
    els.tasselArea.style.left = `${Math.round(tp.x - 70)}px`;
    els.tasselArea.style.top = `${Math.round(tp.y - 70)}px`;
  }
  captions.show(W.line);
  if (showError && els.error.hidden) {
    els.error.textContent = 'Graphics error';
    els.error.hidden = false;
  }
  touchTargets = [];
  if (!W.started) touchTargets.push({ does: 'start', rect: rectOf(els.start) });
  if (touchUi) {
    for (const b of els.buttons.querySelectorAll('.btn')) if (!b.hidden) touchTargets.push({ does: b.dataset.does, rect: rectOf(b) });
    if (!els.tasselArea.hidden) touchTargets.push({ does: 'tap_tassel', rect: rectOf(els.tasselArea) });
  }
}

function buildState(cam) {
  return stateOf({ frame: frameNo, tier, ps: piece.pieceState(), cam, touchTargets, renderSize: [els.canvas.width, els.canvas.height], assets: !!gfx });
}

function frame(ms) {
  const now = input.take();
  if (piece.W.started) piece.step(ms, now);
  const cam = frameCamera();
  updateDom(cam);
  const state = buildState(cam);
  const vp = mul4(perspective(cam.fov, innerWidth / innerHeight, NEAR, FAR, gfx.zeroToOne), lookAt(cam.position, cam.target, [0, 1, 0]));
  dyn.reset();
  drawMovers(dyn, state, { world, coll, W: piece.W });
  gfx.draw(vp, dyn.view(), SKY);
  frameNo++;
  state.frame = frameNo;
  frameState = state;
  for (const e of piece.pending.splice(0)) pushEvent({ ...e, frame: frameNo });
  if (!marks.fif) {
    marks.fif = true;
    performance.mark('m1:first-interactive-frame');
    if (faults.has('outside')) F.fetchOutside(); // FAULT outside: one fetch to another origin
  }
  if (startedHere && !marks.firstPlay && piece.W.started) {
    // first play: walking with collisions, the roost's framing and lines ready, every sound (none) loaded
    marks.firstPlay = true;
    performance.mark('m1:first-play');
    pushEvent({ type: 'first-play', frame: frameNo, time_ms: performance.now() });
  }
  if (faults.has('slow')) F.busyWait(25); // FAULT slow: a busy wait in every frame
  window.__m1probe?.drawn();
}

function loop(ts) {
  requestAnimationFrame(loop);
  if (!gfx) return;
  if (lost) {
    // nothing is drawn or stepped while the device is lost, but the pad is still read, so a press made then
    // (the start control, say) is kept for the first frame after the recovery
    input.readPad();
    return;
  }
  if (clock.paused) {
    const ms = clock.steps.shift();
    if (ms === undefined) return;
    frame(ms);
    return;
  }
  if (clock.lastDrawTs !== null && ts - clock.lastDrawTs < N.frame_cap_ms) return; // the 60 fps cap (frame_cap_ms of rAF time)
  let ms = 16;
  if (clock.lastSimTs !== null) {
    const elapsed = ts - clock.lastSimTs + clock.carry;
    ms = Math.min(100, Math.max(1, Math.floor(elapsed)));
    clock.carry = elapsed > 100 ? 0 : elapsed - ms;
  } else clock.carry = 0;
  clock.lastSimTs = ts;
  clock.lastDrawTs = ts;
  frame(ms);
}

// ---- the hook (test_hook) ----------------------------------------------------------------------------------
window.__m1 = createHook({
  world,
  events,
  clock,
  piece,
  state: () => (frameState ? { ...frameState, time_ms: performance.now() } : buildState(frameCamera())),
  clearInput: () => input.clear(),
  afterSetup: armFaultReload,
  loseDevice: () => {
    if (!gfx) {
      loseWhenReady = true;
      return;
    }
    gfx.lose();
  },
});
const hookAt = performance.now();

// ---- start ----------------------------------------------------------------------------------------------------
if (restoredFrom === 'loss') piece.queue('device-restored');
if (!golden) {
  try {
    gfx = await makeRenderer(els.canvas, { webgl2Only, onLost, onRestored });
  } catch {
    gfx = null;
  }
  if (gfx) {
    gfx.setStatic(STATIC);
    if (loseWhenReady) gfx.lose();
    const wait = HOOK_HEAD_START_MS - (performance.now() - hookAt);
    if (wait > 0) await new Promise((res) => setTimeout(res, wait));
    requestAnimationFrame(loop);
  } else {
    els.error.textContent = 'No WebGPU or WebGL2 here';
    els.error.hidden = false;
  }
}
