// TEST FIXTURE ONLY: the probe unit's fake build. It gives window.__m1 (kit/harness/DESIGN.md §4) on a
// kinematic stand-in of the placeholder world (fixtures/placeholder/anchors.json, as kit data gives it), with
// the roost math from roost-core itself (/m1-kit/roost-core.mjs). Flat ground, a terrace 1.5 m down to the
// south-east, the bakery's roof 3.6 m up with the trellis on its east wall, the collision post, a wall, a
// pushable barrel, and the island's edge to the south and east. It draws a cleared frame through WebGPU, or
// WebGL2 (?m1-gpu=webgl2, or when WebGPU is missing), at most one frame per 15 ms of rAF time.
//
// Test switches (besides the spec's and the probe's): ?m1-gpu=webgl2, ?m1-recover=reload, ?fake-hook=old
// (a wrong hook version), ?fake-hook-ms=N (the hook appears N ms late), ?fake-block=start (a wall across the
// way from the start to the roost), ?fake-reload=1 (one reload of its own, 3 s after the start),
// ?fake-record=1 (every input event the page gets, kept in window.__fake.dom), ?fake-caption=shadow (the
// caption inside a closed shadow root). window.__fake also keeps each keydown with the frame it came in.
import * as RC from '/m1-kit/roost-core.mjs';

const q = new URLSearchParams(location.search);
const route = q.get('route');
const tier = q.get('tier') === 'lowest' ? 'lowest' : 'top';
const captionsHidden = q.get('captions') === 'hide';
const touchRun = q.get('m1-input') === 'touch' || /touch|targets/.test(route ?? '');
const kit = await (await fetch('/m1-kit/kit-data.json', { cache: 'no-store' })).json();
const N = kit.n;
const A = (id) => (kit.anchors[`anchor.${id}`] ?? kit.anchors[id]).p;
const RUN = 4;
const WALK = 1.6;
const CLIMB = 1.6;
const GRAVITY = 14;
const JUMP_V = 5;
const PLAYER_R = 0.25;
const ROOF = { x0: -26, x1: -21.6, z0: -2.5, z1: 3, y: 3.6 };
const TRELLIS = { x: -21.2, z0: 0.3, z1: 1.7 };
const TERRACE = { x0: 14, x1: 23, z0: -30, z1: -16, y: -1.5 };
const ISLAND = { x0: -40, x1: 23, z0: -34, z1: 24 };
const ROOST_BOX = { x0: -1.6, x1: 1.6, z0: -0.8, z1: 0.2 };
const WALL = { x0: -31.5, x1: -30.5, z0: -10, z1: 10 };
const BLOCK = q.get('fake-block') === 'start' ? { x0: -7, x1: 7, z0: 6.5, z1: 7.5 } : null;
const POST = A('collision_post');
const HOME_IDS = kit.ids.groups.home;

// ---- what the tests read back --------------------------------------------------------------------------
const fake = { dom: [], keys: [], stateFrame: -1 };
window.__fake = fake;
const REC_TYPES = ['pointerover', 'pointerenter', 'pointermove', 'pointerdown', 'pointerup', 'pointerout', 'pointerleave', 'pointercancel',
  'mouseover', 'mouseenter', 'mousemove', 'mousedown', 'mouseup', 'mouseout', 'mouseleave', 'click', 'dblclick', 'auxclick', 'contextmenu',
  'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'keypress', 'keyup', 'gamepadconnected'];
function describeEvent(e) {
  const t = e.target;
  const d = { type: e.type, trusted: e.isTrusted, target: t && t.id ? t.id : t && t.nodeName ? t.nodeName : String(t), t: performance.now(), frame: frameNo,
    bubbles: e.bubbles, cancelable: e.cancelable, composed: e.composed };
  for (const k of ['pointerType', 'pointerId', 'isPrimary', 'button', 'buttons', 'pressure', 'width', 'height', 'detail', 'clientX', 'clientY',
    'key', 'code', 'keyCode', 'which', 'charCode', 'location', 'repeat', 'shiftKey']) if (k in e) d[k] = e[k];
  if ('touches' in e) d.touches = e.touches.length;
  if ('changedTouches' in e && e.changedTouches.length) {
    const c = e.changedTouches[0];
    d.touch = { identifier: c.identifier, radiusX: c.radiusX, radiusY: c.radiusY, force: c.force, clientX: c.clientX, clientY: c.clientY };
  }
  if (e.type === 'gamepadconnected') d.gamepad = e.gamepad ? e.gamepad.id : null;
  return d;
}
if (q.get('fake-record') === '1') {
  // Each element an input can go to keeps what is dispatched to it, at the target: boundary events such as
  // mouseenter reach no listener on an ancestor, so a listener on window would miss the trusted ones.
  const record = (el) => {
    for (const type of REC_TYPES) el.addEventListener(type, (e) => (e.target === el ? fake.dom.push(describeEvent(e)) : null), { passive: true });
  };
  for (const el of [window, document.documentElement, document.body, ...document.querySelectorAll('#view, #start, .btn')]) record(el);
}

// ---- the drawing ----------------------------------------------------------------------------------------
const canvas = document.getElementById('view');
const renderSize = tier === 'top' ? [N.render_top_w, N.render_top_h] : [N.render_low_w, N.render_low_h];
canvas.width = renderSize[0];
canvas.height = renderSize[1];
let gfx = null; // { kind, draw(color), lose() }
let deviceLost = false;
let frameNo = 0;
let lastDrawTs = null;
const pendingEvents = [];
const events = [];

async function makeWebGpu() {
  if (!navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  if (!ctx) return null;
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const g = {
    kind: 'webgpu',
    device,
    draw(c) {
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: { r: c[0], g: c[1], b: c[2], a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
      pass.end();
      device.queue.submit([enc.finish()]);
    },
    lose() {
      device.destroy();
    },
  };
  device.lost.then(() => onDeviceLost(g));
  return g;
}

function makeWebGl2() {
  const gl = canvas.getContext('webgl2');
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_lose_context');
  const g = {
    kind: 'webgl2',
    gl,
    draw(c) {
      gl.clearColor(c[0], c[1], c[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    lose() {
      if (ext) ext.loseContext();
    },
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onDeviceLost(g);
  });
  canvas.addEventListener('webglcontextrestored', () => onDeviceRestored());
  g.restore = () => ext && ext.restoreContext();
  return g;
}

async function makeGfx() {
  if (q.get('m1-gpu') !== 'webgl2') {
    try {
      const g = await makeWebGpu();
      if (g) return g;
    } catch {
      /* fall back */
    }
  }
  return makeWebGl2();
}

function onDeviceLost(g) {
  if (deviceLost || gfx !== g) return;
  deviceLost = true;
  pushEventNow({ type: 'device-lost', frame: frameNo, time_ms: performance.now() });
  if (q.get('m1-recover') === 'reload') {
    saveSnapshot();
    setTimeout(() => location.reload(), 400);
    return;
  }
  setTimeout(async () => {
    if (g.kind === 'webgl2' && g.restore) {
      g.restore();
      return;
    }
    gfx = await makeGfx();
    onDeviceRestored();
  }, 300);
}

function onDeviceRestored() {
  deviceLost = false;
  queueEvent('device-restored', {});
}

// ---- the world -------------------------------------------------------------------------------------------
const W = {
  started: false,
  done: false,
  t: 0, // piece time, whole ms
  p: [...A('player_start')],
  v: [0, 0, 0],
  facing: 180,
  grounded: true,
  climbing: false,
  onRoof: false,
  falling: null, // { until }
  lastSafe: [...A('player_start')],
  airSince: null,
  jumpQueuedAt: null,
  barrel: [...A('barrel')],
  barrelMoved: false,
  gearlings: {},
  followers: [],
  homeQueue: [],
  nextHopAt: null,
  ending: null,
  framing: null, // { until }
  framingDone: false,
  helpLevel: 0,
  offer: false,
  goalAt: null,
  line: null,
  camera: { mode: 'auto', samples: [], from: 0 },
  puppet: null,
  touchTarget: null,
  lastInput: 'keys',
};
let roost = null;
let roostCalls = [];
let roostId = 0;

function gearlingHome(id) {
  if (id === 'gearling.06') return [...A('barrel')];
  const a = kit.anchors[`anchor.${id}`];
  return a ? [...a.p] : [0, 0, -10];
}

function newRoost(offers) {
  roostId++;
  const perches = kit.perch_spots.map((s) => ({ x: Math.round(s[0] * 1000), z: Math.round(s[2] * 1000) }));
  const tb = A('trellis_bottom');
  const r = RC.createRoost({
    perchCount: 10,
    homeAtStart: HOME_IDS,
    places: { roost: { x: 0, z: 0 }, trellis_bottom: { x: Math.round(tb[0] * 1000), z: Math.round(tb[2] * 1000) }, perches },
    t: W.t,
    offers,
    onCall: (e) => queueEvent('roost-core-call', { roost: e.roost, seq: e.seq, t: e.t, call: e.call, args: e.args, answer: e.answer }),
  });
  roostCalls = [];
  return r;
}

function call(name, ...args) {
  if (name !== 'advance' && name !== 'askWay' && name !== 'helpTarget') roostCalls.push([name, args]);
  return roost[name](...args);
}

/** A voice line through roost-core's say(): it starts now when nothing is playing, else it waits its turn. */
function sayLine(id) {
  const v = kit.lines[id]?.variants?.[0];
  const ans = call('say', id, v ? v.length_ms : 1000);
  if (ans && ans.ok && ans.starts_at !== null) {
    W.line = id;
    queueEvent('line-start', { line: id, variant: 1 });
  }
}

function resetWorld(setupName) {
  const s = kit.setups[setupName];
  W.t = 0;
  W.done = false;
  W.ending = null;
  W.v = [0, 0, 0];
  W.grounded = true;
  W.climbing = false;
  W.onRoof = false;
  W.falling = null;
  W.airSince = null;
  W.jumpQueuedAt = null;
  W.barrel = [...A('barrel')];
  W.barrelMoved = false;
  W.followers = [];
  W.homeQueue = [];
  W.nextHopAt = null;
  W.framing = null;
  W.framingDone = setupName !== 'start';
  W.helpLevel = 0;
  W.offer = false;
  W.goalAt = null;
  W.line = null;
  W.puppet = null;
  W.touchTarget = null;
  W.camera = { mode: 'auto', samples: [], from: 0 };
  W.gearlings = {};
  for (const id of kit.ids.gearlings) {
    W.gearlings[id] = HOME_IDS.includes(id) ? { state: 'perched', perch: `perch.${id.slice(-2)}`, p: perchPos(`perch.${id.slice(-2)}`) } : { state: 'lost', perch: null, p: gearlingHome(id) };
  }
  roost = newRoost(s.offers);
  const place = {
    start: [A('player_start'), 180],
    'at-roost': [[0, 0, 4], 180],
    'at-roost-help': [[0, 0, 4], 180],
    'grass-four-following': [A('grass_near'), faceTo(A('grass_near'), A('grass_far'))],
    'all-following': [A('grass_far'), faceTo(A('grass_far'), A('grass_near'))],
    'seven-at-roost': [[0, 0, 6], 180],
    'edge-walk': [A('edge_walk_start'), faceTo(A('edge_walk_start'), A('edge_walk_end'))],
  }[setupName];
  W.p = [place[0][0], groundY(place[0][0], place[0][2]), place[0][2]];
  W.facing = place[1];
  W.lastSafe = [...W.p];
  if (setupName !== 'start') {
    call('reachRoost');
    for (const id of s.followers) {
      call('follow', id);
      W.gearlings[id].state = 'following';
      W.followers.push(id);
      if (id === 'gearling.06') W.barrelMoved = true;
    }
  }
  placeFollowers();
}

function faceTo(a, b) {
  return (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI;
}

function perchPos(perch) {
  const k = kit.ids.perches.indexOf(perch);
  const s = kit.perch_spots[k] ?? [0, 1, 0];
  return [s[0], s[1], s[2]];
}

function groundY(x, z) {
  if (x >= TERRACE.x0 && x <= TERRACE.x1 && z >= TERRACE.z0 && z <= TERRACE.z1) return TERRACE.y;
  return 0;
}

const inBox = (b, x, z, pad = 0) => x >= b.x0 - pad && x <= b.x1 + pad && z >= b.z0 - pad && z <= b.z1 + pad;
const onIsland = (x, z) => inBox(ISLAND, x, z);

/** Whether the player's feet may stand at (x, z) at height y: the solids, with the player's radius. */
function free(x, z, y) {
  if (Math.hypot(x - POST[0], z - POST[2]) < 0.3 + PLAYER_R) return false;
  if (inBox(WALL, x, z, PLAYER_R)) return false;
  if (BLOCK && inBox(BLOCK, x, z, PLAYER_R)) return false;
  if (y < 1 && inBox(ROOST_BOX, x, z, PLAYER_R)) return false;
  if (y < ROOF.y - 0.3 && inBox(ROOF, x, z, PLAYER_R) && !W.climbing) return false;
  return true;
}

function placeFollowers() {
  const f = (W.facing * Math.PI) / 180;
  const back = [-Math.sin(f), -Math.cos(f)];
  W.followers.forEach((id, i) => {
    const d = N.setup_back_m + i * N.setup_gap_m;
    const x = W.p[0] + back[0] * d;
    const z = W.p[2] + back[1] * d;
    W.gearlings[id].p = [x, W.onRoof ? ROOF.y : groundY(x, z), z];
  });
}

// ---- events ----------------------------------------------------------------------------------------------
function queueEvent(type, fields) {
  pendingEvents.push({ type, ...fields, time_ms: performance.now() });
}
function pushEventNow(e) {
  events.push(e);
}

// ---- input -------------------------------------------------------------------------------------------------
const held = new Set();
const presses = [];
const keyAction = (code) => {
  for (const [action, codes] of Object.entries(kit.inputs.keys)) if (codes.includes(code)) return action;
  return null;
};
window.addEventListener('keydown', (e) => {
  W.lastInput = 'keys';
  held.add(e.code);
  if (e.repeat) return;
  fake.keys.push({ code: e.code, frame: frameNo, state_frame: fake.stateFrame, t: performance.now() });
  if (!W.started) return startPiece();
  const a = keyAction(e.code);
  if (a && !a.startsWith('move_') && a !== 'walk') presses.push(a);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
document.getElementById('start').addEventListener('pointerdown', () => startPiece());
canvas.addEventListener('pointerdown', (e) => {
  W.lastInput = e.pointerType === 'touch' ? 'touch' : 'mouse';
  if (!W.started) return startPiece();
  if (e.pointerType === 'touch') touchGround(e.clientX, e.clientY);
});
for (const b of document.querySelectorAll('.btn')) {
  b.addEventListener('pointerdown', (e) => {
    W.lastInput = 'touch';
    e.stopPropagation();
    presses.push(b.dataset.does);
  });
}
let padButtons = [];
function readPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = pads && pads[0];
  if (!pad) return [0, 0];
  const now = pad.buttons.map((b) => b.pressed);
  now.forEach((down, i) => {
    if (down && !padButtons[i]) {
      W.lastInput = 'pad';
      if (!W.started) startPiece();
      else {
        const a = Object.entries(kit.inputs.pad).find(([, b]) => b === i);
        if (a) presses.push(a[0]);
      }
    }
  });
  padButtons = now;
  if (Math.hypot(pad.axes[0], pad.axes[1]) > 0.15) W.lastInput = 'pad';
  return [pad.axes[0], pad.axes[1]];
}

function startPiece() {
  if (W.started || !world.ready) return;
  W.started = true;
  document.getElementById('start').classList.add('gone');
  queueEvent('start', {});
  setTimeout(() => {
    performance.mark('m1:first-play');
    queueEvent('first-play', {});
  }, 50);
  if (q.get('fake-reload') === '1') setTimeout(() => location.reload(), 3000);
}

/** The camera's ground basis: forward and right, flattened. */
function camBasis() {
  const c = cameraNow();
  const f = norm2([c.target[0] - c.position[0], c.target[2] - c.position[2]]);
  return { f, r: [-f[1], f[0]] };
}
function norm2(v) {
  const l = Math.hypot(v[0], v[1]);
  return l > 1e-9 ? [v[0] / l, v[1] / l] : [0, 0];
}

/** A touch on the ground: walk there; on the trellis: climb; on the barrel: push it; the yard below the roof: climb down. */
function touchGround(x, y) {
  const c = cameraNow();
  const proj = (p) => project(c, p);
  const tb = A('trellis_bottom');
  const tt = A('trellis_top');
  const a = proj(tb);
  const b = proj(tt);
  if (a && b && distToSeg([x, y], [a.x, a.y], [b.x, b.y]) < 70) {
    W.touchTarget = W.onRoof ? { kind: 'down' } : { kind: 'trellis' };
    return;
  }
  const br = proj([W.barrel[0], 0.5, W.barrel[2]]);
  if (br && Math.hypot(br.x - x, br.y - y) < 70 && !W.onRoof) {
    const d = norm2([W.barrel[0] - W.p[0], W.barrel[2] - W.p[2]]);
    W.touchTarget = { kind: 'point', p: [W.barrel[0] + d[0] * 3, 0, W.barrel[2] + d[1] * 3] };
    return;
  }
  const hit = unprojectGround(c, x, y, W.onRoof ? ROOF.y : W.p[1]);
  if (!hit) return;
  if (W.onRoof && !inBox(ROOF, hit[0], hit[2])) {
    const g = unprojectGround(c, x, y, 0);
    W.touchTarget = { kind: 'down', then: g };
    return;
  }
  W.touchTarget = { kind: 'point', p: hit };
}

function distToSeg(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] * ab[0] + ab[1] * ab[1] || 1)));
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t);
}

// ---- the camera -------------------------------------------------------------------------------------------
function cameraNow() {
  const cam = W.camera;
  if (cam.mode === 'play' && cam.samples.length) {
    const t = W.t - cam.from;
    const s = cam.samples;
    if (t <= s[0].t_ms) return { position: s[0].position, target: s[0].target, fov: s[0].fov };
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i].t_ms) {
        const k = (t - s[i - 1].t_ms) / (s[i].t_ms - s[i - 1].t_ms || 1);
        const mix = (a, b) => a.map((v, j) => v + (b[j] - v) * k);
        return { position: mix(s[i - 1].position, s[i].position), target: mix(s[i - 1].target, s[i].target), fov: s[i - 1].fov + (s[i].fov - s[i - 1].fov) * k };
      }
    }
    const l = s[s.length - 1];
    return { position: l.position, target: l.target, fov: l.fov };
  }
  if (W.framing) return { position: [0, 2.4, 7], target: [0, 0.8, 0], fov: 50 };
  return { position: [W.p[0], W.p[1] + 3.2, W.p[2] + 6], target: [W.p[0], W.p[1] + 1, W.p[2]], fov: 55 };
}

function viewBasis(c) {
  const f = norm3(sub(c.target, c.position));
  const r = norm3(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { f, r, u };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}
function project(c, p) {
  const { f, r, u } = viewBasis(c);
  const d = sub(p, c.position);
  const z = dot(d, f);
  if (z <= 0.05) return null;
  const t = Math.tan((c.fov * Math.PI) / 360);
  const aspect = window.innerWidth / window.innerHeight;
  const nx = dot(d, r) / (z * t * aspect);
  const ny = dot(d, u) / (z * t);
  return { x: ((nx + 1) / 2) * window.innerWidth, y: ((1 - ny) / 2) * window.innerHeight };
}
function unprojectGround(c, x, y, h) {
  const { f, r, u } = viewBasis(c);
  const t = Math.tan((c.fov * Math.PI) / 360);
  const aspect = window.innerWidth / window.innerHeight;
  const nx = (x / window.innerWidth) * 2 - 1;
  const ny = 1 - (y / window.innerHeight) * 2;
  const dir = norm3([f[0] + r[0] * nx * t * aspect + u[0] * ny * t, f[1] + r[1] * nx * t * aspect + u[1] * ny * t, f[2] + r[2] * nx * t * aspect + u[2] * ny * t]);
  if (Math.abs(dir[1]) < 1e-6) return null;
  const k = (h - c.position[1]) / dir[1];
  if (k <= 0) return null;
  return [c.position[0] + dir[0] * k, h, c.position[2] + dir[2] * k];
}

// ---- one step of the piece ---------------------------------------------------------------------------------
function moveWish(stick) {
  const { f, r } = camBasis();
  if (W.puppet) return null;
  let d = [0, 0];
  let walk = false;
  if (W.lastInput === 'pad' || Math.hypot(stick[0], stick[1]) > 0.15) {
    if (Math.hypot(stick[0], stick[1]) > 0.15) {
      d = [r[0] * stick[0] - f[0] * stick[1], r[1] * stick[0] - f[1] * stick[1]];
      walk = Math.hypot(stick[0], stick[1]) < 0.6;
      W.touchTarget = null;
    }
  }
  const k = kit.inputs.keys;
  const has = (a) => (k[a] ?? []).some((c) => held.has(c));
  if (has('move_forward') || has('move_back') || has('move_left') || has('move_right')) {
    const fw = (has('move_forward') ? 1 : 0) - (has('move_back') ? 1 : 0);
    const rt = (has('move_right') ? 1 : 0) - (has('move_left') ? 1 : 0);
    d = [f[0] * fw + r[0] * rt, f[1] * fw + r[1] * rt];
    walk = has('walk');
    W.touchTarget = null;
  }
  if (W.touchTarget) {
    const tt = W.touchTarget;
    if (tt.kind === 'trellis') {
      const tb = A('trellis_bottom');
      const tgt = W.climbing ? [tb[0] - 1, 0, tb[2]] : [tb[0] + 0.3, 0, tb[2]];
      d = [tgt[0] - W.p[0], tgt[2] - W.p[2]];
      if (Math.hypot(d[0], d[1]) < 0.35 && !W.climbing) d = [-1, 0];
      if (W.onRoof) W.touchTarget = null;
    } else if (tt.kind === 'down') {
      if (!W.onRoof && !W.climbing) {
        W.touchTarget = tt.then ? { kind: 'point', p: tt.then } : null;
      } else d = W.climbing ? [1, 0] : [TRELLIS.x + 0.6 - W.p[0], 1 - W.p[2]];
    } else if (tt.kind === 'point') {
      d = [tt.p[0] - W.p[0], tt.p[2] - W.p[2]];
      if (Math.hypot(d[0], d[1]) < 0.3) {
        W.touchTarget = null;
        d = [0, 0];
      }
    }
    walk = true; // touch has no run (BOC-16)
  }
  const l = Math.hypot(d[0], d[1]);
  return l > 1e-6 ? { d: [d[0] / l, d[1] / l], speed: walk ? WALK : RUN } : { d: [0, 0], speed: 0 };
}

function stepPiece(ms) {
  const dt = ms / 1000;
  W.t += ms;
  const stick = readPad();
  if (!W.started) return;
  // presses
  for (const a of presses.splice(0)) doPress(a);
  // the framing
  if (W.framing && W.t >= W.framing.until) endFraming(false);
  // falling off the island
  if (W.falling) {
    W.p[1] -= 6 * dt;
    if (W.t >= W.falling.until) {
      W.p = [...W.lastSafe];
      W.v = [0, 0, 0];
      W.falling = null;
      W.grounded = true;
      queueEvent('fall-return', { seconds: N.fall_ms / 1000 });
    }
    afterMove();
    return;
  }
  const wish = moveWish(stick);
  let move = [0, 0];
  if (W.puppet) move = puppetMove(dt);
  else if (wish) move = [wish.d[0] * wish.speed * dt, wish.d[1] * wish.speed * dt];
  // climbing the trellis
  const into = [-1, 0];
  const atTrellis = Math.abs(W.p[0] - (TRELLIS.x + 0.45)) < 0.5 && W.p[2] >= TRELLIS.z0 && W.p[2] <= TRELLIS.z1;
  const wishDot = wish && wish.speed > 0 ? wish.d[0] * into[0] + wish.d[1] * into[1] : 0;
  if (!W.climbing && !W.onRoof && W.grounded && atTrellis && wishDot > 0.5) {
    W.climbing = true;
    W.p[0] = TRELLIS.x + 0.35;
  }
  if (!W.climbing && W.onRoof && W.p[0] > ROOF.x1 - 0.35 && W.p[2] >= TRELLIS.z0 && W.p[2] <= TRELLIS.z1 && wishDot < -0.5) {
    W.climbing = true;
    W.onRoof = false;
    W.p[0] = TRELLIS.x + 0.35;
    W.p[1] = A('trellis_top')[1] - 0.1;
  }
  if (W.climbing) {
    W.grounded = false;
    if (wishDot > 0.5) W.p[1] += CLIMB * dt;
    else if (wishDot < -0.5) W.p[1] -= CLIMB * dt;
    if (W.p[1] >= A('trellis_top')[1]) {
      // auto-mantle onto the roof
      W.climbing = false;
      W.onRoof = true;
      W.grounded = true;
      W.p = [ROOF.x1 - 0.6, ROOF.y, Math.min(Math.max(W.p[2], ROOF.z0 + 0.5), ROOF.z1 - 0.5)];
    } else if (W.p[1] <= 0) {
      W.climbing = false;
      W.grounded = true;
      W.p = [TRELLIS.x + 0.9, 0, W.p[2]];
    }
    afterMove();
    return;
  }
  // walking, with the solids
  const nx = W.p[0] + move[0];
  const nz = W.p[2] + move[1];
  if (Math.hypot(move[0], move[1]) > 1e-9) W.facing = (Math.atan2(move[0], move[1]) * 180) / Math.PI;
  pushBarrel(nx, nz, move);
  if (free(nx, nz, W.p[1])) {
    W.p[0] = nx;
    W.p[2] = nz;
  } else if (free(nx, W.p[2], W.p[1])) W.p[0] = nx;
  else if (free(W.p[0], nz, W.p[1])) W.p[2] = nz;
  W.v = [move[0] / dt, W.v[1], move[1] / dt];
  // the roof's edge (not the trellis): step off it
  if (W.onRoof && !inBox(ROOF, W.p[0], W.p[2])) {
    W.onRoof = false;
    W.grounded = false;
    W.airSince = W.t;
  }
  // heights: ground, terrace, air
  const floor = W.onRoof ? ROOF.y : groundY(W.p[0], W.p[2]);
  if (W.grounded && !W.onRoof && W.p[1] > floor + 0.01) {
    W.grounded = false;
    W.airSince = W.t;
  }
  if (!W.grounded) {
    W.v[1] -= GRAVITY * dt;
    W.p[1] += W.v[1] * dt;
    if (W.p[1] <= floor) {
      W.p[1] = floor;
      W.v[1] = 0;
      W.grounded = true;
      W.airSince = null;
      if (W.jumpQueuedAt !== null && W.t - W.jumpQueuedAt <= N.jump_grace_ms) jump();
      W.jumpQueuedAt = null;
    }
  } else W.p[1] = floor;
  // off the island
  if (!onIsland(W.p[0], W.p[2]) && !W.onRoof) {
    W.falling = { until: W.t + N.fall_ms };
    W.grounded = false;
    queueEvent('fall-start', {});
  } else if (W.grounded && !W.onRoof && inBox(ISLAND, W.p[0], W.p[2], -N.safe_edge_m)) W.lastSafe = [...W.p];
  afterMove();
}

function pushBarrel(nx, nz, move) {
  const d = Math.hypot(nx - W.barrel[0], nz - W.barrel[2]);
  if (d < 0.5 + PLAYER_R && Math.hypot(move[0], move[1]) > 1e-9) {
    W.barrel[0] += move[0] * 0.6;
    W.barrel[2] += move[1] * 0.6;
    if (!W.barrelMoved && Math.hypot(W.barrel[0] - A('barrel')[0], W.barrel[2] - A('barrel')[2]) > 1) W.barrelMoved = true;
  }
}

function jump() {
  W.grounded = false;
  W.onRoof = W.onRoof && false;
  W.v[1] = JUMP_V;
  W.airSince = W.t;
  queueEvent('jump-start', {});
}

function doPress(a) {
  if (a === 'jump') {
    if (W.climbing || W.falling) return;
    if (W.grounded || (W.airSince !== null && W.t - W.airSince <= N.jump_grace_ms && W.v[1] <= 0)) jump();
    else W.jumpQueuedAt = W.t;
  } else if (a === 'skip_camera_help') {
    if (W.framing) endFraming(true);
  } else if (a === 'call_tassel') {
    const ans = call('askWay', where());
    if (ans.ok) {
      W.goalAt = [ans.at.x / 1000, 0, ans.at.z / 1000];
      queueEvent('ask-way', { goal: ans.goal });
    }
  } else if (a === 'tap_tassel') {
    const ans = call('tapTassel', where());
    if (ans.ok) {
      W.helpLevel = ans.level;
      W.offer = false;
      queueEvent('help-level', { level: ans.level, took_offer: ans.took_offer });
    }
  }
}

function where() {
  const lost = {};
  for (const [id, g] of Object.entries(W.gearlings)) if (g.state === 'lost') lost[id] = { x: Math.round(g.p[0] * 1000), z: Math.round(g.p[2] * 1000) };
  return { player: { x: Math.round(W.p[0] * 1000), z: Math.round(W.p[2] * 1000), on: W.climbing ? 'trellis' : W.onRoof ? 'roof' : 'ground' }, lost };
}

function endFraming(skipped) {
  W.framing = null;
  W.framingDone = true;
  queueEvent('framing-end', { skipped });
}

function puppetMove(dt) {
  const pw = W.puppet;
  pw.elapsed += dt * 1000;
  pw.s = Math.min(pw.total, pw.s + pw.speed * dt);
  let s = pw.s;
  let target = pw.path[pw.path.length - 1];
  for (let i = 1; i < pw.path.length; i++) {
    const a = pw.path[i - 1];
    const b = pw.path[i];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (s <= l) {
      const k = l > 0 ? s / l : 1;
      target = [a[0] + (b[0] - a[0]) * k, 0, a[2] + (b[2] - a[2]) * k];
      break;
    }
    s -= l;
  }
  const off = Math.hypot(target[0] - W.p[0], target[2] - W.p[2]);
  const end = pw.path[pw.path.length - 1];
  const settle = (v) => {
    W.puppet = null;
    pw.resolve(v);
  };
  if (pw.s >= pw.total && Math.hypot(end[0] - W.p[0], end[2] - W.p[2]) <= N.puppet_tol_m) settle('arrived');
  else if (off > N.puppet_tol_m) {
    pw.blockedFor += dt * 1000;
    if (pw.blockedFor >= N.puppet_block_ms) settle('blocked');
  } else pw.blockedFor = 0;
  if (W.puppet && pw.elapsed > (pw.total / pw.speed) * 1000 * N.puppet_timeout_factor + N.puppet_timeout_extra_ms) settle('timed-out');
  return [target[0] - W.p[0], target[2] - W.p[2]];
}

function afterMove() {
  // follow, go home, land
  const begun = roost.snapshot().begun;
  if (!begun && Math.hypot(W.p[0], W.p[2]) <= N.reach_m) {
    call('reachRoost');
    queueEvent('reach-roost', {});
    queueEvent('framing-start', {});
    W.framing = { until: W.t + N.framing_max_ms };
    sayLine('line.rafi.roost.intro');
  }
  if (begun) {
    for (const [id, g] of Object.entries(W.gearlings)) {
      if (g.state !== 'lost') continue;
      if (id === 'gearling.06' && !W.barrelMoved) continue;
      if (Math.hypot(g.p[0] - W.p[0], g.p[2] - W.p[2]) <= N.follow_m && Math.abs(g.p[1] - W.p[1]) < 1.5) {
        const ans = call('follow', id);
        if (ans.ok) {
          g.state = 'following';
          W.followers.push(id);
          queueEvent('follow', { gearling: id });
          queueEvent('chirp', { gearling: id });
        }
      }
    }
  }
  if (W.followers.length && Math.hypot(W.p[0], W.p[2]) <= N.home_m && !W.onRoof) {
    const ans = call('goHome');
    if (ans.ok) {
      for (const h of ans.home) {
        W.gearlings[h.gearling].state = 'going-home';
        W.gearlings[h.gearling].perch = h.perch;
        W.homeQueue.push(h.gearling);
        queueEvent('going-home', { gearling: h.gearling, perch: h.perch });
      }
      W.followers = [];
      if (W.nextHopAt === null) W.nextHopAt = W.t + N.hop_ms;
    }
  }
  if (W.homeQueue.length && W.nextHopAt !== null && W.t >= W.nextHopAt) {
    const id = W.homeQueue.shift();
    const ans = call('landed', id);
    const g = W.gearlings[id];
    g.state = 'perched';
    g.p = perchPos(g.perch);
    queueEvent('perch', { gearling: id, perch: g.perch });
    if (ans.ok) {
      queueEvent('tally', { marks: ans.tally, number: ans.tally });
      if (ans.found) {
        const line = { roof: 'line.rafi.roost.found-roof', barrel: 'line.rafi.roost.found-barrel', 'long-grass': 'line.rafi.roost.found-grass' }[ans.found];
        sayLine(line);
      }
      if (ans.done) W.ending = { at: W.t, chimes: 0, bell: false, cheer: false };
    }
    W.nextHopAt = W.homeQueue.length ? W.t + N.hop_ms : null;
  }
  if (W.ending && !W.done) {
    const e = W.ending;
    while (e.chimes < 10 && W.t >= e.at + N.chime1_ms + e.chimes * N.chime_gap_ms) queueEvent('chime', { n: ++e.chimes });
    const bellAt = e.at + N.chime1_ms + 9 * N.chime_gap_ms + N.bell_ms;
    if (e.chimes === 10 && !e.bell && W.t >= bellAt) {
      e.bell = true;
      queueEvent('bell', {});
    }
    if (e.bell && !e.cheer && W.t >= bellAt + N.cheer_ms) {
      e.cheer = true;
      queueEvent('cheer', {});
      sayLine('line.rafi.roost.cheer');
      W.done = true;
      queueEvent('done', {});
    }
  }
  placeFollowers();
  // roost-core's clock, with quiet while jumping, climbing or falling (tassel.quiet_during)
  const quiet = !W.grounded || W.climbing || !!W.falling;
  const adv = call('advance', W.t, quiet);
  if (adv.ok) {
    for (const ev of adv.events) {
      if (ev.type === 'line-start') {
        W.line = ev.line;
        queueEvent('line-start', { line: ev.line, variant: 1 });
      } else if (ev.type === 'line-end') {
        if (W.line === ev.line) W.line = null;
        queueEvent('line-end', { line: ev.line });
      } else if (ev.type === 'line-pause') {
        W.line = null;
        queueEvent('line-pause', { line: ev.line });
      } else if (ev.type === 'line-resume') {
        W.line = ev.line;
        queueEvent('line-resume', { line: ev.line });
      } else if (ev.type === 'help-offer') {
        W.offer = true;
        queueEvent('help-offer', { level: ev.level });
      } else if (ev.type === 'offer-declined') {
        W.offer = false;
        queueEvent('offer-declined', {});
      }
    }
  }
  if (W.helpLevel >= 5 && W.t % 500 < 20) call('helpTarget', where());
}

// ---- state() --------------------------------------------------------------------------------------------
/** The tally marks on the chalk board, in fives (the fifth across the four), each a small quad. */
function tallyMarks(count) {
  const cb = A('chalk_board');
  const out = [];
  for (let i = 0; i < count; i++) {
    const group = Math.floor(i / 5);
    const k = i % 5;
    const x = cb[0] - 0.3 + group * 0.35 + (k < 4 ? k * 0.06 : 0.09);
    const y = cb[1] + 1.2;
    const w = k < 4 ? 0.02 : 0.24;
    const h = k < 4 ? 0.2 : 0.02;
    const yy = k < 4 ? y : y + 0.09;
    const xx = k < 4 ? x : x - 0.12;
    const z = cb[2] + 0.05;
    out.push({ id: `tally.${String(i + 1).padStart(2, '0')}`, corners: [[xx, yy, z], [xx + w, yy, z], [xx + w, yy + h, z], [xx, yy + h, z]] });
  }
  return out;
}

function visPoints() {
  const out = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    out.push([W.p[0] + Math.cos(a) * PLAYER_R, W.p[1] + 0.15 + k * 0.33, W.p[2] + Math.sin(a) * PLAYER_R]);
  }
  return out;
}

function touchTargets() {
  const out = [];
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height];
  };
  const startEl = document.getElementById('start');
  if (!W.started && world.ready) out.push({ does: 'start', rect: rectOf(startEl) });
  const bar = document.getElementById('buttons');
  bar.classList.toggle('touch', W.started && (W.lastInput === 'touch' || touchRun));
  for (const b of document.querySelectorAll('.btn')) {
    const does = b.dataset.does;
    b.classList.toggle('off', does === 'skip_camera_help' && !W.framing);
    if (bar.classList.contains('touch') && !b.classList.contains('off')) out.push({ does, rect: rectOf(b) });
  }
  return out;
}

function state() {
  fake.stateFrame = frameNo;
  const c = cameraNow();
  const f = (W.facing * Math.PI) / 180;
  const right = [Math.cos(f), 0, -Math.sin(f)];
  const tassel = [W.p[0] + right[0] * N.setup_tassel_m, W.p[1] + 1.4, W.p[2] + right[2] * N.setup_tassel_m];
  const tail = W.goalAt ? norm3([W.goalAt[0] - tassel[0], 0, W.goalAt[2] - tassel[2]]) : [0, -1, 0];
  return {
    frame: frameNo,
    time_ms: performance.now(),
    tier,
    started: W.started,
    done: W.done,
    ready: { collisions: world.ready, sounds: world.ready, assets: world.ready },
    player: { position: [...W.p], facing: W.facing, velocity: [...W.v], grounded: W.grounded, climbing: W.climbing, falling: !!W.falling, safe: W.grounded && !W.falling && inBox(ISLAND, W.p[0], W.p[2], -N.safe_edge_m) },
    camera: { position: c.position, target: c.target, up: [0, 1, 0], fov: c.fov, aspect: window.innerWidth / window.innerHeight, near: 0.1, help: !!W.framing },
    vis_points: visPoints(),
    bodies: [
      { id: 'tassel', position: tassel, facing: W.facing },
      { id: 'rafi', position: A('rafi'), facing: 0 },
      ...kit.ids.gearlings.map((id) => ({ id, position: [...W.gearlings[id].p], facing: 0 })),
    ],
    touch_targets: touchTargets(),
    tassel: { position: tassel, tail, help_level: W.helpLevel, offer: W.offer, speaking: !!W.line && W.line.startsWith('line.tassel') },
    wind: { direction: [Math.cos(2.1), 0, Math.sin(2.1)], strength: 0.5 + 0.3 * Math.sin(W.t / 4000) },
    gearlings: kit.ids.gearlings.map((id) => ({ id, state: W.gearlings[id].state, perch: W.gearlings[id].perch, position: [...W.gearlings[id].p], key_angle: (W.t / 10) % 360 })),
    perches: kit.ids.perches.map((id) => {
      const full = Object.values(W.gearlings).some((g) => g.state === 'perched' && g.perch === id);
      return { id, full, glowing: full };
    }),
    tally: (() => {
      const snap = roost.snapshot();
      return { marks: snap.tally, number: snap.tally, drawn: tallyMarks(snap.tally) };
    })(),
    line: { id: W.line, caption: !!W.line && !captionsHidden },
    render_size: [canvas.width, canvas.height],
    roost_core: roost.snapshot(),
  };
}

// ---- the frame loop -----------------------------------------------------------------------------------------
const world = { ready: false };
let paused = false;
let stepQueue = [];
let lastSimTs = null;
const captionEl = (() => {
  const plain = document.getElementById('caption');
  if (q.get('fake-caption') !== 'shadow') return plain;
  // the same caption inside a closed shadow root (CSSOM styles: the page's CSP allows no inline style)
  const host = document.createElement('div');
  host.id = 'caption-host';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'closed' });
  const el = document.createElement('div');
  el.hidden = true;
  const cs = getComputedStyle(plain);
  for (const k of ['position', 'left', 'bottom', 'max-width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'color',
    'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'text-align', 'pointer-events']) {
    el.style.setProperty(k, cs.getPropertyValue(k));
  }
  // the hidden caption has no box, so its computed transform is lost: fake.css's centring, set as written there
  el.style.setProperty('transform', 'translateX(-50%)');
  root.appendChild(el);
  plain.remove();
  return el;
})();

function drawFrame() {
  frameNo++;
  for (const e of pendingEvents.splice(0)) events.push({ ...e, frame: frameNo });
  const sky = W.done ? [0.95, 0.85, 0.55] : [0.49, 0.58 + (W.p[2] % 10) / 200, 0.66];
  if (gfx && !deviceLost) gfx.draw(sky);
  if (W.line && !captionsHidden) {
    const v = kit.lines[W.line]?.variants?.[0];
    captionEl.textContent = v ? v.caption : '';
    captionEl.hidden = !v;
  } else captionEl.hidden = true;
  if (frameNo === 1 || !marks.fif) {
    if (world.ready && !marks.fif) {
      marks.fif = true;
      performance.mark('m1:first-interactive-frame');
    }
  }
  window.__m1probe?.drawn();
}
const marks = { fif: false };

function loop(ts) {
  requestAnimationFrame(loop);
  if (!world.ready || deviceLost) return;
  if (paused) {
    const ms = stepQueue.shift();
    if (ms === undefined) return;
    stepPiece(ms);
    drawFrame();
    return;
  }
  if (lastDrawTs !== null && ts - lastDrawTs < N.frame_cap_ms) return;
  const ms = lastSimTs === null ? 16 : Math.max(1, Math.min(100, Math.round(ts - lastSimTs)));
  lastSimTs = ts;
  lastDrawTs = ts;
  stepPiece(ms);
  drawFrame();
}

// ---- the hook --------------------------------------------------------------------------------------------
const hook = {
  version: q.get('fake-hook') === 'old' ? '0.0.0-old' : kit.hook_version,
  state,
  events,
  setup(name) {
    if (!kit.setups[name]) throw new Error(`no setup ${name}`);
    resetWorld(name);
    W.started = true;
    document.getElementById('start').classList.add('gone');
  },
  reset() {
    resetWorld('start');
    W.started = false;
    document.getElementById('start').classList.remove('gone');
  },
  pause() {
    paused = true;
    stepQueue = [];
  },
  resume() {
    paused = false;
    lastSimTs = null;
    lastDrawTs = null;
  },
  step(ms) {
    if (!paused) throw new Error('step() while not paused');
    stepQueue.push(ms);
  },
  loseDevice() {
    if (gfx) gfx.lose();
  },
  camera: {
    play(samples) {
      W.camera = { mode: 'play', samples: [...samples].sort((a, b) => a.t_ms - b.t_ms), from: W.t };
    },
    auto() {
      W.camera = { mode: 'auto', samples: [], from: W.t };
    },
  },
  puppet: {
    walk(points, speed) {
      return new Promise((resolve) => {
        if (W.puppet) W.puppet.resolve('blocked');
        const path = [[...W.p], ...points.map((p) => [p[0], p[1], p[2]])];
        let total = 0;
        for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]);
        W.touchTarget = null;
        W.puppet = { path, speed, total, s: 0, elapsed: 0, blockedFor: 0, resolve };
      });
    },
  },
};

// ---- the reload recovery (?m1-recover=reload) -------------------------------------------------------------
function saveSnapshot() {
  const snap = { W: { ...W, puppet: null, camera: { mode: 'auto', samples: [], from: 0 } }, calls: roostCalls, frameNo };
  sessionStorage.setItem('fake.snapshot', JSON.stringify(snap));
}

function restoreSnapshot() {
  const raw = sessionStorage.getItem('fake.snapshot');
  if (!raw) return false;
  sessionStorage.removeItem('fake.snapshot');
  const snap = JSON.parse(raw);
  Object.assign(W, snap.W);
  const offers = kit.setups.start.offers;
  roost = newRoost(offers);
  for (const [name, args] of snap.calls) roost[name](...args);
  roostCalls = snap.calls;
  return true;
}

// ---- start -------------------------------------------------------------------------------------------------
resetWorld('start');
const restored = restoreSnapshot();
if (restored) document.getElementById('start').classList.add('gone');
gfx = await makeGfx();
world.ready = true;
const hookMs = Number(q.get('fake-hook-ms')) || 0;
const publish = () => {
  window.__m1 = hook;
};
if (hookMs > 0) setTimeout(publish, hookMs);
else publish();
if (restored) queueEvent('device-restored', {});
requestAnimationFrame(loop);

if (route === 'golden') {
  const job = await window.__m1probe.golden();
  window.__m1probe.goldenDone(RC.runJob(job));
}
