// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's piece: the roost, the Gearlings, Tassel,
// Rafi's tally, the chimes, the bell and the cheer, the camera and the parts of state() they own. The roost's
// numbers and the way Tassel points come from roost-core, through the calls builds make (roost_core.interface:
// createRoost with offers false, follow, goHome, landed, snapshot, reachRoost and askWay; the setups from
// roost-core's SETUPS); the player is player.js's capsule. It plays no lines and shows no captions (the lead's
// rulings M2 to M4). Everything state() reports is read from the running piece. The faults (?m1-fault=<name>,
// DESIGN.md §11) are marked FAULT where they act. Not an example of good work: it exists so the harness has a
// build to prove itself on.

import { createPlayer } from './player.js';
import { add, clamp, cross, dirOf, dot, facingOf, groundDist, len, lerp3, norm, norm2, rightOf, seeded, sub } from './util.js';

const FOLLOW_SPEED = 6;
const FOLLOW_SPREAD_M = 3; // the followers' line, first to last, while following: at most 1.5 m + 3 m back
const HOP_ARC = 1.2;
const CHALK_TURN_MS = 800;
const ASK_POINT_MS = 4000; // the tail points at the goal this long after an ask (K14 reads 3 s)
const ROOF_FAULT_M = 4.5; // FAULT roof-from-ground: the roof pair follow from the ground this far away, across it
const CAM_DIST = 5.5;
const CAM_UP = 1.8;
const CAM_LOOK = 1.0;
const CAM_FOV = 55;
const CAM_NEAR = 0.1; // main.js's NEAR
const CAM_SHARE = 0.6; // the chase camera keeps to its side while it sees this share of the player's vis points
const CAM_SWINGS = [40, -40, 80, -80, 120, -120, 180]; // the sides it tries when it doesn't, in degrees round the player
const CAM_SWING_GAIN = 0.1; // a side has to see this much more to be worth the swing, while this one sees CAM_MIN_SHARE
const CAM_MIN_SHARE = 0.35;
const FRAMING_LEAVE_M = 7; // the framing ends early once the player is this far from the roost
const FRAMING_INSIDE_MS = 100; // the framing ends this long before framing_max_ms
const STATION = { pos: [1.0, 10, 14], target: [0.3, 0.6, 0], fov: 50 }; // from anchor.roost (camera.station)

// The wind's gust curve (sky.wind). kit/assets/wind.json isn't in the kit data yet, so this stand-in (TEST
// VALUES) has the shape sky.wind gives it: lulls about 0.3 and gusts peaking between 0.7 and 1.0 every 6 to
// 12 s, ten samples a second, looping every 60 s, from the piece's clock 0 (the start control or the last
// setup, which is where W.t starts).
const GUSTS = [[4, 0.85], [12, 0.72], [21, 0.95], [29, 0.78], [38, 0.9], [47, 0.74], [55, 0.88]]; // [s into the loop, peak]
const GUST_HALF_S = 2;
const LULL = 0.3;

function gustAt(s) {
  let v = LULL;
  for (const [c, peak] of GUSTS) {
    for (const loop of [-60, 0, 60]) {
      const d = Math.abs(s - (c + loop));
      if (d < GUST_HALF_S) v = Math.max(v, LULL + (peak - LULL) * 0.5 * (1 + Math.cos((Math.PI * d) / GUST_HALF_S)));
    }
  }
  return v;
}

/** The curve at the piece's time tMs: its 10 Hz samples, straight between them. */
function windStrength(tMs) {
  const s = ((tMs / 1000) % 60 + 60) % 60;
  const i = Math.floor(s * 10);
  const k = s * 10 - i;
  const a = gustAt(i / 10);
  const b = gustAt(((i + 1) % 600) / 10);
  return a + (b - a) * k;
}

export function createPiece(world, coll, RC, opts) {
  const { faults, seed, onCallEvent } = opts;
  const N = world.n;
  const ids = world.ids;
  const A = (id) => world.anchors[`anchor.${id}`].p;
  const shapes = world.shapes;
  const rnd = seeded(seed);
  const wanderPhase = Object.fromEntries(ids.gearlings.map((id) => [id, rnd() * Math.PI * 2]));
  const into = world.trellis.into; // [x, z], the way into the stand-in trellis
  // Tassel's height beside the player, "at head height" (setups.every_setup_but_start): the middle of the
  // player's head, 0.15 m under the top of its capsule (TEST VALUE)
  const TASSEL_UP = shapes.player.h - 0.15;
  const groupOf = (id) => Object.entries(ids.groups).find(([, list]) => list.includes(id))?.[0] ?? null;

  /** Events waiting for the next drawn frame (event_format: frame is the first drawn frame showing it). */
  const pending = [];
  const queue = (type, fields = {}) => pending.push({ type, ...fields, time_ms: performance.now() });

  let roost = null;
  // the current roost's log as roost-core hands it to onCall (every call but snapshot), which replays the
  // roost exactly (roost_core.rules): kept for the reload snapshot
  let roostCalls = [];
  let roostOffers = false;
  let roostT0 = 0;
  let W = null;

  /** The player (player.js), which shares W with the piece. */
  const player = createPlayer({
    world,
    coll,
    faults,
    queue,
    camera: () => cameraNow(),
    aspect: opts.aspect,
    rayTri: opts.rayTri,
    onFallReturn: () => {
      lineUpFollowers();
      W.cam.dir = null;
      W.cam.last = null;
    },
  });
  const PR = player.PR;

  function setW(v) {
    W = v;
    player.bind(v);
  }

  function call(name, ...args) {
    return roost[name](...args);
  }

  function newRoost(offers, t) {
    const perches = world.perch_spots.map((s) => ({ x: Math.round(s[0] * 1000), z: Math.round(s[2] * 1000) }));
    const r0 = A('roost');
    const tb = A('trellis_bottom');
    roostCalls = [];
    roostOffers = offers;
    roostT0 = t;
    roost = RC.createRoost({
      perchCount: ids.perches.length,
      homeAtStart: [...ids.groups.home],
      places: { roost: { x: Math.round(r0[0] * 1000), z: Math.round(r0[2] * 1000) }, trellis_bottom: { x: Math.round(tb[0] * 1000), z: Math.round(tb[2] * 1000) }, perches },
      t,
      offers,
      onCall: (e) => {
        if (e.call !== 'createRoost') roostCalls.push([e.call, e.args]);
        onCallEvent(e);
      },
    });
  }

  // ---- the world's state ---------------------------------------------------------------------------------

  function freshWorld() {
    return {
      started: false,
      done: false,
      t: 0,
      p: [...A('player_start')],
      v: [0, 0, 0],
      facing: world.anchors['anchor.player_start'].yaw,
      grounded: true,
      on: 'ground', // the solid role under the feet: ground, roof, solid
      standId: 'haven-ground',
      climbing: false,
      mantle: null, // { from, to, at, riseMs }
      moveDir: [0, 0], // the way the player was asked to move this frame (keys, stick, touch or puppet)
      falling: null, // { at, returnAt }
      jumping: false,
      jumpedAt: null,
      leftGroundAt: null,
      leftByJump: false,
      jumpQueuedAt: null,
      safe: true,
      lastSafe: [...A('player_start')],
      framing: null, // { at, until }
      framingDone: false,
      gearlings: {},
      followers: [],
      homeQueue: [], // going home, in landing order
      hop: null, // { id, from, to, at }
      barrel: { tipped: false, dir: [0, 1], pushMs: 0 },
      nuggetOut: null, // { at, from, to }
      tally: { marks: 3, number: 3, pending: [] },
      chalkAt: null,
      ending: null, // { first, chimes, bellAt, bellRung, cheerAt, countTo }: from the tally event of the tenth mark
      tassel: { p: null, tail: [0, -1, 0], askUntil: 0, askAt: null },
      cam: { mode: 'auto', samples: [], from: 0, dir: null, last: null },
      camNow: null, // the camera of the frame the last step made
      puppet: null,
      touch: null,
      trail: [],
      lastInput: 'keys',
    };
  }

  function placeGearlingsAtStart() {
    W.gearlings = {};
    for (const id of ids.gearlings) {
      const home = ids.groups.home.includes(id);
      const perch = home ? ids.perches[ids.groups.home.indexOf(id)] : null;
      W.gearlings[id] = {
        state: home ? 'perched' : 'lost',
        perch,
        p: home ? perchSpot(perch) : waitSpot(id),
        facing: 0,
        key: 0,
      };
    }
  }

  function perchSpot(perch) {
    const s = world.perch_spots[ids.perches.indexOf(perch)];
    return [s[0], s[1], s[2]];
  }

  function waitSpot(id) {
    if (groupOf(id) === 'barrel') return [...A('barrel')];
    const a = world.anchors[`anchor.${id}`];
    return a ? [...a.p] : [...A('roost')];
  }

  /** setup(name) and reset() (setups.every_setup_but_start; gap 12: reset is just after the start control). */
  function resetTo(name, keepRoost = false) {
    const setup = RC.SETUPS[name];
    if (!setup) throw new Error(`no setup ${name}`);
    // a walk still going ends with its world (the setup moves the player)
    if (W && W.puppet) {
      const pw = W.puppet;
      W.puppet = null;
      pw.resolve('blocked');
    }
    const keepLast = W ? W.lastInput : 'keys';
    setW(freshWorld());
    W.lastInput = keepLast;
    W.started = true;
    if (!keepRoost) newRoost(setup.offers, 0);
    placeGearlingsAtStart();
    for (const [cname, ...args] of setup.calls) roost.call(cname, args);
    const followers = world.setups[name]?.followers ?? [];
    const pose = {
      start: [A('player_start'), world.anchors['anchor.player_start'].yaw],
      'at-roost': [[0, 0, 4], 180],
      'grass-four-following': [A('grass_near'), facingOf(A('grass_far')[0] - A('grass_near')[0], A('grass_far')[2] - A('grass_near')[2])],
      'all-following': [A('grass_far'), facingOf(A('grass_near')[0] - A('grass_far')[0], A('grass_near')[2] - A('grass_far')[2])],
      'seven-at-roost': [[0, 0, 6], 180],
      'edge-walk': [A('edge_walk_start'), facingOf(A('edge_walk_end')[0] - A('edge_walk_start')[0], A('edge_walk_end')[2] - A('edge_walk_start')[2])],
    }[name];
    const ground = coll.surfaceAt(pose[0][0], pose[0][2], pose[0][1] + 1, pose[0][1] - 1);
    W.p = [pose[0][0], ground ? ground.y : pose[0][1], pose[0][2]];
    W.facing = pose[1];
    W.lastSafe = [...W.p];
    player.standOn(ground);
    if (name !== 'start') W.framingDone = true;
    for (const id of followers) {
      W.gearlings[id].state = 'following';
      W.followers.push(id);
      if (groupOf(id) === 'barrel') {
        W.barrel.tipped = true;
        W.barrel.dir = [1, 0];
      }
    }
    lineUpFollowers();
    W.tassel.p = tasselHome();
    W.cam.dir = (() => {
      const [fx, fz] = dirOf(W.facing);
      return [-fx, -fz];
    })();
    syncBarrel();
    W.safe = player.isSafe();
  }

  /**
   * The start control: the piece's clock starts at 0, with the roost the page made for it (offers off, clock 0,
   * no calls yet), or a new one if that roost has been used.
   */
  function startPiece() {
    resetTo('start', roostCalls.length === 0 && roostT0 === 0 && roostOffers === RC.SETUPS.start.offers);
    W.byStartControl = true; // this world began at the start control, not a setup (FAULT frozen-start, player.js)
  }

  function lineUpFollowers() {
    const [fx, fz] = dirOf(W.facing);
    W.trail = [];
    W.followers.forEach((id, i) => {
      const d = N.setup_back_m + i * N.setup_gap_m;
      const x = W.p[0] - fx * d;
      const z = W.p[2] - fz * d;
      const g = coll.surfaceAt(x, z, W.p[1] + 1, W.p[1] - 2);
      W.gearlings[id].p = [x, g ? g.y : W.p[1], z];
      W.gearlings[id].facing = W.facing;
    });
    // a trail behind the player, so followers keep their places when it moves off
    for (let d = 8; d >= 0; d -= 0.25) W.trail.push([W.p[0] - fx * d, W.p[1], W.p[2] - fz * d, 'ground']);
  }

  function tasselHome() {
    const [rx, rz] = rightOf(W.facing);
    const near = W.tassel.askUntil > W.t ? 1.0 : N.setup_tassel_m;
    let p = [W.p[0] + rx * near, W.p[1] + TASSEL_UP, W.p[2] + rz * near];
    // never inside a solid (tassel.following): come in toward the player until clear
    for (let k = 0; k < 6 && coll.insideSolid(p, 0.08, { skip: new Set(['perch']) }); k++) p = lerp3(p, [W.p[0], W.p[1] + TASSEL_UP, W.p[2]], 0.35);
    return p;
  }

  // ---- one step of the piece ----------------------------------------------------------------------------

  /** Moves the piece on by ms. input: { keys: Set<action>, stick, presses: [action], taps: [{x, y, w, h}] } */
  function step(ms, input) {
    if (!W.started) return;
    const dt = ms / 1000;
    W.t += ms;
    const t = W.t;
    let ask = false;
    for (const a of input.presses) {
      if (a === 'jump') player.pressJump();
      else if (a === 'skip_camera_help') {
        if (W.framing) endFraming(true);
      } else if (a === 'call_tassel') ask = true;
    }
    for (const tap of input.taps) player.touchAt(tap);
    if (W.framing && (t >= W.framing.until || groundDist(W.p, A('roost')) > FRAMING_LEAVE_M)) endFraming(false);

    const wish = player.wishFrom(input);
    player.movePlayer(dt, wish);
    pushBarrel(dt);
    moveGearlings(dt);
    roostRules();
    ending();
    if (ask) askWay();
    moveTassel(dt);
    W.safe = player.isSafe();
    if (W.safe) W.lastSafe = [...W.p];
    W.camNow = viewNow(true);
  }

  // ---- the barrel (gearlings.follow.barrel) ------------------------------------------------------------

  function syncBarrel() {
    const b = world.barrel;
    if (!W.barrel.tipped) coll.setDynamic('barrel', { id: 'barrel', node: 'barrel.collision', role: 'barrel', tris: opts.shapes.cylinder(b.at[0], b.at[2], b.r, b.at[1], b.at[1] + b.h, 16) });
    else coll.setDynamic('barrel', { id: 'barrel', node: 'barrel.collision', role: 'barrel', tris: opts.shapes.lyingCylinder([b.at[0], b.at[1] + b.r, b.at[2]], W.barrel.dir, b.r, b.h / 2, 16) });
  }

  function pushBarrel(dt) {
    if (W.barrel.tipped || W.climbing || !W.grounded) return;
    const b = world.barrel.at;
    const d = groundDist(W.p, b);
    const dir = norm2(b[0] - W.p[0], b[2] - W.p[2]);
    const m = W.moveDir;
    const toward = m[0] * dir[0] + m[1] * dir[1];
    if (d < world.barrel.r + PR + 0.06 && toward > 0.5) {
      W.barrel.pushMs += dt * 1000;
      if (W.barrel.pushMs >= 250) {
        W.barrel.tipped = true;
        W.barrel.dir = dir;
        syncBarrel();
        const out = [b[0] + dir[0] * (world.barrel.h / 2 + 0.6), b[1], b[2] + dir[1] * (world.barrel.h / 2 + 0.6)];
        // Nugget rolls out beside the tipped barrel (gearlings.follow.barrel)
        const side = [-dir[1], dir[0]];
        const to = [out[0] + side[0] * 0.6, b[1], out[2] + side[1] * 0.6];
        const g = coll.surfaceAt(to[0], to[2], b[1] + 0.5, b[1] - 1);
        W.nuggetOut = { at: W.t, from: [...b], to: [to[0], g ? g.y : b[1], to[2]] };
      }
    } else W.barrel.pushMs = 0;
  }

  // ---- the Gearlings -----------------------------------------------------------------------------------

  /** A point on the trail, `back` metres behind the newest crumb. */
  function trailPoint(back) {
    let need = back;
    const tl = W.trail;
    let prev = [W.p[0], W.p[1], W.p[2]];
    for (let i = tl.length - 1; i >= 0; i--) {
      const c = tl[i];
      const l = Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]);
      if (l >= need) {
        const k = need / (l || 1);
        return [prev[0] + (c[0] - prev[0]) * k, prev[1] + (c[1] - prev[1]) * k, prev[2] + (c[2] - prev[2]) * k];
      }
      need -= l;
      prev = c;
    }
    return prev;
  }

  function moveGearlings(dt) {
    const t = W.t;
    const playerUp = W.climbing || W.on === 'roof';
    const tb = A('trellis_bottom');
    W.followers.forEach((id, i) => {
      const g = W.gearlings[id];
      let target;
      if (playerUp && g.p[1] < tb[1] + 1) {
        // followers on the ground wait near the trellis's foot (gearlings.following), inside the yard's low wall
        target = [tb[0] - into[0] * (1.4 + 0.6 * (i % 3)), tb[1], tb[2] + 1.2 + 0.55 * Math.floor(i / 3)];
        const s = coll.surfaceAt(target[0], target[2], tb[1] + 1, tb[1] - 1);
        if (s) target[1] = s.y;
      } else {
        // along the player's trail, the first setup_back_m back and the rest closer than the setups' line, so
        // the group stays within about 1 to 5 m of the player (gearlings.following, BOC-32)
        const gap = Math.min(N.setup_gap_m, FOLLOW_SPREAD_M / Math.max(1, W.followers.length - 1));
        target = trailPoint(N.setup_back_m + i * gap);
      }
      const d = sub(target, g.p);
      const l = len(d);
      const stepLen = Math.min(l, FOLLOW_SPEED * dt);
      if (l > 1e-6) {
        g.p = add(g.p, [(d[0] / l) * stepLen, (d[1] / l) * stepLen, (d[2] / l) * stepLen]);
        if (stepLen > 1e-4) g.facing = facingOf(d[0], d[2]);
        g.key += stepLen * 120;
      }
    });
    // waiting runaways: the long-grass four wander within about 2 m (BOC-30); Nugget waits in the barrel
    for (const id of ids.gearlings) {
      const g = W.gearlings[id];
      if (g.state !== 'lost') continue;
      const grp = groupOf(id);
      if (grp === 'long-grass') {
        const a = world.anchors[`anchor.${id}`].p;
        const ph = wanderPhase[id];
        const p = [a[0] + Math.sin(t / 3100 + ph) * 1.2, a[1], a[2] + Math.cos(t / 3700 + ph * 1.3) * 1.2];
        const s = coll.surfaceAt(p[0], p[2], a[1] + 0.5, a[1] - 0.5);
        if (s) p[1] = s.y;
        g.key += groundDist(g.p, p) * 120;
        if (groundDist(g.p, p) > 1e-4) g.facing = facingOf(p[0] - g.p[0], p[2] - g.p[2]);
        g.p = p;
      } else if (grp === 'barrel') {
        if (W.nuggetOut) {
          const k = clamp((t - W.nuggetOut.at) / 600, 0, 1);
          g.p = lerp3(W.nuggetOut.from, W.nuggetOut.to, k);
          g.key += k < 1 ? 5 : 0;
        } else g.p = [...world.barrel.at];
      }
    }
    // the hop home: hop_ms from setting off to landing (BOC-35)
    if (W.hop) {
      const h = W.hop;
      const g = W.gearlings[h.id];
      const k = clamp((t - h.at) / N.hop_ms, 0, 1);
      const p = lerp3(h.from, h.to, k);
      p[1] += Math.sin(k * Math.PI) * HOP_ARC;
      g.p = p;
      g.key += 6;
      g.facing = 0;
    }
  }

  function where() {
    const lost = {};
    for (const id of ids.gearlings) {
      const g = W.gearlings[id];
      if (g.state === 'lost') lost[id] = { x: Math.round(g.p[0] * 1000), z: Math.round(g.p[2] * 1000) };
    }
    const on = W.climbing ? 'trellis' : W.on === 'roof' ? 'roof' : 'ground';
    return { player: { x: Math.round(W.p[0] * 1000), z: Math.round(W.p[2] * 1000), on }, lost };
  }

  // ---- the roost's rules -------------------------------------------------------------------------------

  function roostRules() {
    const t = W.t;
    const snap = roost.snapshot();
    // reaching the roost (camera.roost_framing.reaching, BOC-18)
    if (!snap.begun && groundDist(W.p, A('roost')) <= N.reach_m && !W.climbing) {
      const a = call('reachRoost');
      if (a.ok) {
        queue('reach-roost');
        if (!W.framingDone) {
          // a little inside camera.roost_framing's "at most 3 seconds": timed to the limit itself, its end lands on the
          // first frame at or after it, and the page's clock measured 3000.4 ms in Playwright's Chromium (Changes during
          // build, Integration item 12)
          W.framing = { at: t, until: t + N.framing_max_ms - FRAMING_INSIDE_MS };
          W.framingDone = true;
          queue('framing-start');
        }
      }
    }
    const begun = roost.snapshot().begun;
    // following (BOC-31): within follow_m and reachable; the roof pair only from the roof; Nugget once out
    if (begun) {
      for (const id of ids.gearlings) {
        const g = W.gearlings[id];
        if (g.state !== 'lost') continue;
        const grp = groupOf(id);
        if (grp === 'barrel' && !(W.nuggetOut && t - W.nuggetOut.at >= 600)) continue;
        if (W.climbing || W.falling) continue;
        if (grp === 'roof' && faults.has('roof-from-ground')) {
          // FAULT roof-from-ground: the roof pair follow the player from the ground below them, not the roof
          if (!(W.on === 'ground' && W.grounded) || groundDist(W.p, g.p) > ROOF_FAULT_M) continue;
        } else {
          if (grp === 'roof' && !(W.on === 'roof' && W.grounded)) continue;
          if (groundDist(W.p, g.p) > N.follow_m || Math.abs(W.p[1] - g.p[1]) > 1.2) continue;
        }
        const a = call('follow', id);
        if (a.ok) {
          g.state = 'following';
          W.followers.push(id);
          queue('follow', { gearling: id });
          queue('chirp', { gearling: id });
        }
      }
    }
    // going home (BOC-35): within home_m of the roost on the ground, with followers
    if (W.followers.length && groundDist(W.p, A('roost')) <= N.home_m && W.on === 'ground' && !W.climbing && !W.falling) {
      const a = call('goHome');
      if (a.ok) {
        for (const h of a.home) {
          const g = W.gearlings[h.gearling];
          g.state = 'going-home';
          g.perch = h.perch;
          W.homeQueue.push(h.gearling);
          queue('going-home', { gearling: h.gearling, perch: h.perch });
        }
        W.followers = W.followers.filter((id) => W.gearlings[id].state === 'following');
      }
    }
    if (!W.hop && W.homeQueue.length) {
      const id = W.homeQueue[0];
      W.hop = { id, from: [...W.gearlings[id].p], to: perchSpot(W.gearlings[id].perch), at: t };
    }
    if (W.hop && t - W.hop.at >= N.hop_ms) {
      const id = W.homeQueue.shift();
      const g = W.gearlings[id];
      W.hop = null;
      const a = call('landed', id);
      g.p = perchSpot(g.perch);
      g.facing = 0;
      if (a.ok) {
        g.state = 'perched';
        queue('perch', { gearling: id, perch: g.perch });
        queue('chirp', { gearling: id });
        chalk(a.tally);
      }
      if (W.homeQueue.length) W.hop = { id: W.homeQueue[0], from: [...W.gearlings[W.homeQueue[0]].p], to: perchSpot(W.gearlings[W.homeQueue[0]].perch), at: t };
    }
    // the tally's lag (FAULT tally-lag)
    for (const p of [...W.tally.pending]) {
      if (t >= p.at) {
        W.tally.pending.splice(W.tally.pending.indexOf(p), 1);
        setTally(p.n);
      }
    }
  }

  /** Rafi chalks the mark as its Gearling lands (BOC-39): marks and number change in the same frame. */
  function chalk(n) {
    W.chalkAt = W.t;
    if (faults.has('tally-lag')) {
      // FAULT tally-lag: each tally event 1.5 s late
      W.tally.pending.push({ at: W.t + 1500, n });
      return;
    }
    setTally(n);
  }

  function setTally(n) {
    W.tally.marks = n;
    if (faults.has('tally-wrong') && n === 5) {
      // FAULT tally-wrong: the number lags the marks by one frame, at the fifth mark
      W.tally.numberNext = n;
    } else W.tally.number = n;
    queue('tally', { marks: n, number: n });
    // the ending's times, all from this tally event's piece time (audio.counting_chimes.timing, BOC-48): chime 1
    // chime1_ms after it, the chimes chime_gap_ms apart, bell.ten bell_ms after chime 10, the cheer cheer_ms after
    // bell.ten; the count lasts from chime 1 until bell.ten has rung out (gearlings.on_the_perch, BOC-27)
    if (n === ids.perches.length && !W.ending) {
      const first = W.t + N.chime1_ms;
      const bellAt = first + 9 * N.chime_gap_ms + N.bell_ms;
      W.ending = { first, chimes: 0, bellAt, bellRung: false, cheerAt: bellAt + N.cheer_ms, countTo: bellAt + (world.sound_ms['bell.ten'] ?? 0) };
    }
  }

  function ending() {
    const e = W.ending;
    if (!e || W.done) return;
    const t = W.t;
    while (e.chimes < 10 && t >= e.first + e.chimes * N.chime_gap_ms) {
      e.chimes++;
      // FAULT skip-chime: chime 7 never sounds (9 chimes)
      if (!(faults.has('skip-chime') && e.chimes === 7)) queue('chime', { n: e.chimes });
    }
    if (!e.bellRung && t >= e.bellAt) {
      e.bellRung = true;
      queue('bell');
    }
    if (e.bellRung && t >= e.cheerAt) {
      // Rafi cheers (rafi.cheer): the roost is done
      queue('cheer');
      W.done = true;
      queue('done');
    }
  }

  // ---- Tassel ---------------------------------------------------------------------------------------------

  function askWay() {
    const a = call('askWay', where());
    if (!a.ok) return;
    W.tassel.askUntil = W.t + ASK_POINT_MS;
    W.tassel.askAt = [a.at.x / 1000, 0, a.at.z / 1000];
    W.tassel.p = tasselHome(); // Tassel comes to the child at once: part of its answer shows this frame
    pointTail(W.tassel.askAt);
    queue('ask-way', { goal: a.goal });
  }

  function pointTail(at) {
    const p = W.tassel.p ?? tasselHome();
    const [x, z] = norm2(at[0] - p[0], at[2] - p[2]);
    W.tassel.tail = x === 0 && z === 0 ? [0, -1, 0] : [x, 0, z];
  }

  /** The wind at the player (sky.wind): along anchor.wind's -Z, its strength from windStrength(). */
  function wind() {
    const yaw = world.anchors['anchor.wind']?.yaw ?? 0;
    const [x, z] = dirOf(yaw); // the node's +Z; its -Z points the way the wind blows (layout.anchors)
    return { direction: [-x, 0, -z], strength: Math.round(windStrength(W.t) * 1e6) / 1e6 };
  }

  function moveTassel(dt) {
    const T = W.tassel;
    const target = tasselHome();
    if (!T.p) T.p = target;
    const d = sub(target, T.p);
    const l = len(d);
    const stepLen = Math.min(l, 9 * dt);
    if (l > 1e-6) T.p = add(T.p, [(d[0] / l) * stepLen, (d[1] / l) * stepLen, (d[2] / l) * stepLen]);
    if (T.askUntil > W.t && T.askAt) pointTail(T.askAt);
    else T.tail = norm(wind().direction); // between asks the tail streams with the wind (tassel.tail)
  }

  // ---- the framing and the camera --------------------------------------------------------------------------

  function endFraming(skipped) {
    W.framing = null;
    queue('framing-end', { skipped });
  }

  function stationView() {
    const r = A('roost');
    return { position: add(r, STATION.pos), target: add(r, STATION.target), fov: STATION.fov };
  }

  /** The count (gearlings.on_the_perch.count_in_progress): from chime 1 until bell.ten has rung out. */
  function counting() {
    return !!W.ending && W.t >= W.ending.first && W.t < W.ending.countTo;
  }

  /** The camera of the last frame stepped (the one on screen): { position, target, fov, help }. */
  function cameraNow() {
    return W.camNow ?? viewNow(false);
  }

  /** Works the camera out for this frame; commit moves the chase camera on (once a step). */
  function viewNow(commit) {
    const c = W.cam;
    if (c.mode === 'play' && c.samples.length) {
      const tt = W.t - c.from;
      const s = c.samples;
      let out = s[s.length - 1];
      if (tt <= s[0].t_ms) out = s[0];
      else {
        for (let i = 1; i < s.length; i++) {
          if (tt <= s[i].t_ms) {
            const k = (tt - s[i - 1].t_ms) / (s[i].t_ms - s[i - 1].t_ms || 1);
            out = { position: lerp3(s[i - 1].position, s[i].position, k), target: lerp3(s[i - 1].target, s[i].target, k), fov: s[i - 1].fov + (s[i].fov - s[i - 1].fov) * k };
            break;
          }
        }
      }
      return { position: [...out.position], target: [...out.target], fov: out.fov, help: !!W.framing };
    }
    if (W.framing) return { ...stationView(), help: true };
    if (counting() && groundDist(W.p, A('roost')) <= N.station_m) return { ...stationView(), help: false };
    return chase(commit);
  }

  /** The moving bodies' bounds, [lo, hi] boxes: each Gearling's box, and the boxes round the Tassel and Rafi capsules. */
  function bodyBoxes() {
    const boxes = [];
    const gb = world.gearling_box;
    if (gb) for (const id of ids.gearlings) boxes.push([add(W.gearlings[id].p, gb.lo), add(W.gearlings[id].p, gb.hi)]);
    for (const [shape, p] of [
      [shapes.tassel, W.tassel.p ?? tasselHome()],
      [shapes.rafi, A('rafi')],
    ]) {
      if (!shape) continue;
      const y0 = shape.base === 'centre' ? p[1] - shape.h / 2 : p[1];
      boxes.push([
        [p[0] - shape.r, y0, p[2] - shape.r],
        [p[0] + shape.r, y0 + shape.h, p[2] + shape.r],
      ]);
    }
    return boxes;
  }

  /**
   * The nearest t (0 ≤ t < tMax) at which the ray o + t·d meets one of boxes (bodyBoxes()), or Infinity; 0
   * when o is inside one (G10's view counts a point seen from inside a Gearling's box as hidden).
   */
  function bodyRay(o, d, tMax, boxes) {
    let best = Infinity;
    for (const [lo, hi] of boxes) {
      let t0 = 0;
      let t1 = tMax;
      for (let k = 0; k < 3 && t0 <= t1; k++) {
        if (Math.abs(d[k]) < 1e-12) {
          if (o[k] < lo[k] || o[k] > hi[k]) t0 = Infinity;
          continue;
        }
        let a = (lo[k] - o[k]) / d[k];
        let b = (hi[k] - o[k]) / d[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
      }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    return best;
  }

  /**
   * The share of the player's vis points (pts) that a camera at pos looking at target sees, worked out the way
   * G10's view counts them (DESIGN.md §9.2): inside the view, past the near plane, and with no solid and no
   * moving body (boxes) on the line to it.
   */
  function shareSeen(pos, target, pts, boxes) {
    const f = norm(sub(target, pos));
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const tanY = Math.tan((CAM_FOV / 2) * (Math.PI / 180));
    const tanX = tanY * opts.aspect();
    let seen = 0;
    for (const p of pts) {
      const v = sub(p, pos);
      const z = dot(v, f);
      if (!(z > CAM_NEAR) || Math.abs(dot(v, r)) > z * tanX || Math.abs(dot(v, u)) > z * tanY) continue;
      const dist = len(v);
      const d = [v[0] / dist, v[1] / dist, v[2] / dist];
      const maxT = dist - 0.02;
      if (maxT > 0 && (coll.ray(pos, d, maxT) < maxT || bodyRay(pos, d, maxT, boxes) < maxT)) continue;
      seen++;
    }
    return seen / pts.length;
  }

  /**
   * The chase camera: trails behind the player, turning as the player walks round it, and comes in in front
   * of any solid on its line to the player's look point (not in front of a moving body: a Gearling hopping
   * past would pull it in against the player). It keeps to its side while it sees CAM_SHARE of the player's
   * vis points, counted as G10's view counts them, with the solids and the moving bodies (Gearlings, Tassel,
   * Rafi) as occluders. When it sees less, it swings round the player to the first side that sees CAM_SHARE,
   * or else to the side that sees the most.
   */
  function chase(commit) {
    const c = W.cam;
    const target = [W.p[0], W.p[1] + CAM_LOOK, W.p[2]];
    let dir = c.dir;
    if (!dir) {
      const [fx, fz] = dirOf(W.facing);
      dir = [-fx, -fz];
    }
    if (c.last) {
      const d = norm2(c.last[0] - target[0], c.last[2] - target[2]);
      if (d[0] || d[1]) dir = d;
    }
    const pts = player.visPoints();
    const boxes = bodyBoxes();
    const skip = { skip: new Set(['trellis']) };
    // a camera on side d of the player, in front of any solid on its line to the look point, and what it sees
    const place = (d) => {
      const v = [d[0] * CAM_DIST, CAM_UP, d[1] * CAM_DIST];
      const full = len(v);
      const u = [v[0] / full, v[1] / full, v[2] / full];
      const hit = coll.ray(target, u, full, skip);
      const k = hit < full ? Math.max(0.6, hit - 0.3) : full;
      const pos = add(target, [u[0] * k, u[1] * k, u[2] * k]);
      const g = coll.surfaceAt(pos[0], pos[2], pos[1] + 0.4, -1e9);
      if (g && pos[1] < g.y + 0.4) pos[1] = g.y + 0.4;
      return { d, pos, share: shareSeen(pos, target, pts, boxes) };
    };
    const here = place(dir);
    let best = here;
    if (here.share < CAM_SHARE) {
      for (const deg of CAM_SWINGS) {
        const r = (deg * Math.PI) / 180;
        const side = place([dir[0] * Math.cos(r) - dir[1] * Math.sin(r), dir[0] * Math.sin(r) + dir[1] * Math.cos(r)]);
        if (side.share > best.share) best = side;
        if (side.share >= CAM_SHARE) break;
      }
      if (best.share < CAM_SHARE && here.share >= CAM_MIN_SHARE && best.share < here.share + CAM_SWING_GAIN) best = here;
    }
    if (commit) {
      c.dir = best.d;
      c.last = [target[0] + best.d[0] * CAM_DIST, target[1] + CAM_UP, target[2] + best.d[1] * CAM_DIST];
    }
    return { position: best.pos, target, fov: CAM_FOV, help: false };
  }

  /** The tally's marks as drawn on the board (world.js draws them): four upright and the fifth across, in fives. */
  function tallyMarks() {
    const area = world.tally_area;
    const c = area.centre;
    const out = [];
    const w = 0.025;
    const h = 0.2;
    for (let i = 0; i < W.tally.marks; i++) {
      const group = Math.floor(i / 5);
      const k = i % 5;
      const gx = c[0] - area.w / 2 + 0.06 + group * 0.22;
      const y0 = c[1] - h / 2;
      const z = c[2];
      let corners;
      if (k < 4) {
        const x = gx + k * 0.04;
        corners = [[x, y0, z], [x + w, y0, z], [x + w, y0 + h, z], [x, y0 + h, z]];
      } else {
        // the fifth across the four
        const x0 = gx - 0.02;
        const x1 = gx + 0.16;
        corners = [[x0, y0 + 0.08, z], [x1, y0 + 0.11, z], [x1, y0 + 0.11 + w, z], [x0, y0 + 0.08 + w, z]];
      }
      out.push({ id: ids.tally[i], corners: corners.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)) });
    }
    return out;
  }

  function rafiFacing() {
    const r = A('rafi');
    const cb = world.tally_area.centre;
    if (W.chalkAt !== null && W.t - W.chalkAt < CHALK_TURN_MS) return facingOf(cb[0] - r[0], cb[2] - r[2]);
    return world.anchors['anchor.rafi'].yaw;
  }

  return {
    get W() {
      return W;
    },
    set W(v) {
      setW(v);
    },
    get roost() {
      return roost;
    },
    get roostCalls() {
      return roostCalls;
    },
    get roostOffers() {
      return roostOffers;
    },
    get roostT0() {
      return roostT0;
    },
    pending,
    queue,
    freshWorld,
    resetTo,
    startPiece,
    step,
    cameraNow,
    puppetWalk: (points, speed) => player.puppetWalk(points, speed),
    placeGearlingsAtStart,
    syncBarrel,
    visPoints: () => player.visPoints(),
    tallyMarks,
    rafiFacing,
    wind,
    where,
    edgeDistance: (x, z) => player.edgeDistance(x, z),
    /**
     * Rebuilds the roost from a reload snapshot by replaying its log into a new roost, whose own log (and
     * roost-core-call events, in the reloaded page) starts again from its createRoost.
     */
    replayRoost(calls, offers, t0 = 0) {
      newRoost(offers, t0);
      for (const [name, args] of calls) roost.call(name, args);
    },
    newRoost,
    /** The parts of state() the piece owns. */
    pieceState() {
      const c = cameraNow();
      const tasselP = W.tassel.p ?? tasselHome();
      const snap = roost.snapshot();
      const marks = W.tally.marks;
      let number = W.tally.number;
      if (W.tally.numberNext !== undefined) {
        // FAULT tally-wrong: shown one frame behind
        number = W.tally.number;
        W.tally.number = W.tally.numberNext;
        delete W.tally.numberNext;
      }
      return {
        started: W.started,
        done: W.done,
        player: { position: [...W.p], facing: W.facing, velocity: [...W.v], grounded: W.grounded, climbing: W.climbing, falling: !!W.falling, safe: W.safe },
        camera: c,
        vis_points: player.visPoints(),
        bodies: [
          { id: 'tassel', position: [...tasselP], facing: W.facing },
          { id: 'rafi', position: [...A('rafi')], facing: rafiFacing() },
          ...ids.gearlings.map((id) => ({ id, position: [...W.gearlings[id].p], facing: W.gearlings[id].facing })),
        ],
        tassel: { position: [...tasselP], tail: [...W.tassel.tail] },
        wind: wind(),
        gearlings: ids.gearlings.map((id) => {
          const g = W.gearlings[id];
          return { id, state: g.state, perch: g.state === 'going-home' || g.state === 'perched' ? g.perch : null, position: [...g.p], key_angle: Math.round((g.key % 360) * 1e3) / 1e3 };
        }),
        perches: ids.perches.map((id) => {
          const full = ids.gearlings.some((g) => W.gearlings[g].state === 'perched' && W.gearlings[g].perch === id);
          return { id, full, glowing: !full };
        }),
        tally: { marks, number },
        roost_core: snap,
      };
    },
  };
}
