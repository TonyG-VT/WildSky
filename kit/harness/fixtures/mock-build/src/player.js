// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's player. A capsule of the player's size that
// moves against the collision world (collide.js): it walks, runs, jumps (with the coyote and buffered jumps),
// climbs the stand-in trellis, auto-mantles onto the roof and onto the ground's ledges, climbs down, falls and
// comes back to safe ground, walks where a touch says (BOC-16) and walks puppet walks (test_hook.functions),
// and it reports the 32 vis points on its body. The faults that act on it (?m1-fault=<name>) are marked FAULT
// where they act. Not an example of good work: it exists so the harness has a build to prove itself on.

import { add, clamp, facingOf, groundDist, norm2, unproject } from './util.js';

const RUN = 4.0; // m/s (player.movement.run_speed_m_per_s, 3.5 to 5.0)
const WALK = 1.8; // about half the run speed or less
const GRAVITY = 20;
const JUMP_V = 6; // a 0.9 m jump at GRAVITY (jump_height_m, 0.7 to 1.0)
const CLIMB = 1.5;
export const STEP_UP = 0.3; // player.movement.step_up_m.max
const SNAP_DOWN = 0.35;
const FALL_RETURN_MS = 1500; // within fall_ms (tassel.fall_return)
// The 32 vis points: four rings of eight, inside the part of the capsule the collisions keep clear of every
// solid (from the step-up height plus the radius to the height less the radius), so they never touch one.
const VIS_RINGS = [0.56, 0.71, 0.86, 0.99];
const VIS_R = 0.24;
const MANTLE_MAX = 1.1; // the highest ledge of the ground the player auto-mantles (auto_mantle_ledge_m, 0.5 to 1.3)
const MANTLE_RISE = 3.5; // m/s up the ledge's face
const MANTLE_IN = 0.3; // how far onto the ledge the mantle ends, past the capsule's radius
const MANTLE_IN_MS = 160;
const FROZEN_START_MS = 5000; // FAULT frozen-start: how long the player walks nowhere after the start control

/**
 * ctx: { world, coll, faults, queue(type, fields), camera() (the camera on screen: { position, target, fov }),
 * aspect(), rayTri, onFallReturn() (the piece puts its followers back beside the player) }. The piece hands
 * the player its world state with bind(W) whenever it makes a new one.
 */
export function createPlayer(ctx) {
  const { world, coll, faults, queue } = ctx;
  const N = world.n;
  const A = (id) => world.anchors[`anchor.${id}`].p;
  const PR = world.shapes.player.r;
  const PH = world.shapes.player.h;
  const tr = world.trellis;
  const into = tr.into; // [x, z]
  // where the player hangs on the trellis: its feet 0.15 m out from the face, on the trellis's middle line,
  // so its ground position stays within the bot's 0.3 m of the line between the trellis anchors (§5.6)
  const climbX = tr.face - into[0] * 0.15;
  const climbZ = (tr.z0 + tr.z1) / 2;
  // where it stands on the ground at the trellis's foot, just clear of the panel
  const standX = tr.face - into[0] * (PR + 0.005);
  // how far out from the trellis's face p stands (the stand-in trellis faces along x: into is [±1, 0])
  const offFace = (p) => (p[0] - tr.face) * -into[0];
  const atTrellisFoot = (p) => W.on !== 'roof' && offFace(p) > -0.05 && offFace(p) < PR + 0.15 && p[2] > tr.z0 + 0.1 && p[2] < tr.z1 - 0.1 && p[1] < tr.y0 + 0.5;
  const roof = world.roof;

  /** The piece's world state (piece.js freshWorld()), shared with the piece. */
  let W = null;

  function bind(w) {
    W = w;
  }

  function standOn(surface) {
    W.standId = surface ? surface.solid.id : null;
    W.on = surface ? (surface.solid.role === 'ground' ? 'ground' : surface.solid.id === 'bakery-roof' ? 'roof' : 'solid') : null;
  }

  // ---- input wishes ----------------------------------------------------------------------------------------

  /** The camera's ground forward and right (BOC-16: moves are relative to the camera). */
  function camGround() {
    const c = ctx.camera();
    const [fx, fz] = norm2(c.target[0] - c.position[0], c.target[2] - c.position[2]);
    return { f: [fx, fz], r: [-fz, fx] };
  }

  /** The way and speed this frame's input asks the player to move: input is input.js's take(). */
  function wishFrom(input) {
    if (W.puppet) return null;
    const { f, r } = camGround();
    let d = [0, 0];
    let speed = 0;
    const k = input.keys;
    const fw = (k.has('move_forward') ? 1 : 0) - (k.has('move_back') ? 1 : 0);
    const rt = (k.has('move_right') ? 1 : 0) - (k.has('move_left') ? 1 : 0);
    if (fw || rt) {
      d = [f[0] * fw + r[0] * rt, f[1] * fw + r[1] * rt];
      speed = k.has('walk') ? WALK : RUN;
      W.touch = null;
    } else if (Math.hypot(input.stick[0], input.stick[1]) > 0.15) {
      const [sx, sy] = input.stick;
      d = [r[0] * sx - f[0] * sy, r[1] * sx - f[1] * sy];
      speed = RUN * Math.min(1, Math.hypot(sx, sy));
      W.touch = null;
    } else if (W.touch) {
      const tw = touchWish();
      if (tw) {
        d = tw;
        speed = WALK; // touch has no run (BOC-16)
      }
    }
    const l = Math.hypot(d[0], d[1]);
    return l > 1e-6 ? { d: [d[0] / l, d[1] / l], speed } : { d: [0, 0], speed: 0 };
  }

  /** Touch: walking to a tapped point, the trellis, the barrel, or down from the roof (BOC-16). */
  function touchWish() {
    const t = W.touch;
    const here = W.p;
    const toward = (p) => {
      const d = [p[0] - here[0], p[2] - here[2]];
      return Math.hypot(d[0], d[1]) < 0.15 ? null : d;
    };
    if (t.kind === 'point') {
      if (groundDist(here, t.p) < 0.3) {
        W.touch = null;
        return null;
      }
      return steerAround(toward(t.p));
    }
    if (t.kind === 'trellis') {
      if (W.on === 'roof' && !W.climbing) {
        W.touch = null;
        return null;
      }
      if (W.climbing) return into;
      const foot = [standX, 0, clamp(here[2], tr.z0 + 0.25, tr.z1 - 0.25)];
      if (atTrellisFoot(here)) return into;
      return steerAround(toward(foot)) ?? into;
    }
    if (t.kind === 'down') {
      if (W.climbing) return [-into[0], -into[1]];
      if (W.on !== 'roof') {
        W.touch = t.then ? { kind: 'point', p: t.then, blockedMs: 0, dodge: 0 } : null;
        return null;
      }
      const edge = [tr.wall + into[0] * 0.3, roof.y, (tr.z0 + tr.z1) / 2];
      if (groundDist(here, edge) < 0.2) return [-into[0], -into[1]];
      return toward(edge) ?? [-into[0], -into[1]];
    }
    if (t.kind === 'barrel') {
      const b = A('barrel');
      if (W.barrel.tipped && groundDist(here, b) > 1.6) {
        W.touch = null;
        return null;
      }
      if (W.barrel.tipped) {
        W.touch = null;
        return null;
      }
      return toward(b);
    }
    return null;
  }

  /** Finding the way around things, simply: when the straight way is blocked, try to one side for a while. */
  function steerAround(d) {
    if (!d) return null;
    const t = W.touch;
    if (t.dodge > 0) {
      t.dodge -= 1;
      const a = (t.side * 60 * Math.PI) / 180;
      return [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];
    }
    return d;
  }

  // ---- jumping, walking, mantling, climbing and falling ----------------------------------------------------

  function pressJump() {
    if (W.climbing || W.falling || W.mantle) return;
    const coyote = !W.grounded && !W.leftByJump && W.leftGroundAt !== null && W.t - W.leftGroundAt <= N.jump_grace_ms;
    if (W.grounded || coyote) jump();
    else W.jumpQueuedAt = W.t;
  }

  function jump() {
    W.grounded = false;
    W.jumping = true;
    W.leftByJump = true;
    W.leftGroundAt = W.t;
    W.v[1] = JUMP_V;
    W.jumpQueuedAt = null;
    queue('jump-start');
  }

  /** Moves the player on by dt seconds: wish is wishFrom()'s answer (null while a puppet walk drives it). */
  function movePlayer(dt, wish) {
    if (W.falling) {
      W.v[1] -= GRAVITY * dt;
      W.p = [W.p[0] + W.v[0] * dt, W.p[1] + W.v[1] * dt, W.p[2] + W.v[2] * dt];
      // falling past the island's side, the body keeps clear of it as it does walking (vis points, G15)
      const r = coll.pushOut(W.p, PR, PH, STEP_UP);
      W.p[0] = r.x;
      W.p[2] = r.z;
      W.moveDir = [0, 0];
      if (W.t >= W.falling.returnAt) fallReturn();
      return;
    }
    if (W.mantle) {
      mantleStep(dt);
      return;
    }
    let move = [0, 0];
    let speed = 0;
    if (W.puppet) {
      const pm = puppetWish(dt);
      move = pm.d;
      speed = pm.speed;
    } else if (wish) {
      move = wish.d;
      speed = wish.speed;
    }
    if (faults.has('frozen-start') && W.byStartControl && W.t < FROZEN_START_MS) {
      // FAULT frozen-start: for 5 s after the start control the player walks nowhere (keys, stick, touch or puppet
      // walk); a puppet walk's schedule runs on without it, so the walk settles 'blocked'
      move = [0, 0];
      speed = 0;
    }
    W.moveDir = speed > 0 ? [...move] : [0, 0];
    const intoDot = move[0] * into[0] + move[1] * into[1];
    if (W.climbing) {
      climb(dt, intoDot);
      return;
    }
    if (speed > 0 && W.grounded && !faults.has('no-reach')) {
      // FAULT no-reach: the trellis can't be climbed
      const atFoot = atTrellisFoot(W.p);
      const atTop = W.on === 'roof' && Math.abs(W.p[0] - tr.wall) < 0.45 && W.p[2] > tr.z0 + 0.15 && W.p[2] < tr.z1 - 0.15;
      if (atFoot && intoDot > 0.5) {
        W.climbing = true;
        W.grounded = false;
        W.p[0] = climbX;
        W.p[2] = climbZ;
        W.facing = facingOf(into[0], into[1]);
        W.v = [0, 0, 0];
        return;
      }
      if (atTop && intoDot < -0.5) {
        W.climbing = true;
        W.grounded = false;
        W.p = [climbX, tr.y1 - 0.15, climbZ];
        W.facing = facingOf(into[0], into[1]);
        W.v = [0, 0, 0];
        return;
      }
    }
    const vx = move[0] * speed;
    const vz = move[1] * speed;
    if (speed > 0) W.facing = facingOf(move[0], move[1]);
    const from = [...W.p];
    const dist = Math.hypot(vx, vz) * dt;
    const sub = Math.max(1, Math.ceil(dist / 0.08));
    let blockedBy = null;
    // rising in a jump, the whole capsule meets the solids: with the step-up's lift the feet would go into a solid
    // whose top is within a step above them (the yard's low wall, as a jump carries the player at it) and stay
    // there until the landing; on the ground or on the way down the lift lets them step up, or land on the lip
    const lift = !W.grounded && W.v[1] > 0 ? 0 : STEP_UP;
    for (let s = 0; s < sub; s++) {
      const nx = W.p[0] + (vx * dt) / sub;
      const nz = W.p[2] + (vz * dt) / sub;
      const r = coll.pushOut([nx, W.p[1], nz], PR, PH, lift);
      if (r.moved) blockedBy = r;
      W.p[0] = r.x;
      W.p[2] = r.z;
      if (W.grounded) {
        const g = groundUnder(W.p, W.p[1] + STEP_UP, W.p[1] - SNAP_DOWN);
        if (g) {
          W.p[1] = g.y;
          standOn(g);
        } else {
          W.grounded = false;
          W.leftGroundAt = W.t;
          W.leftByJump = false;
          W.v[1] = 0;
          standOn(null);
        }
      }
    }
    if (!W.grounded) {
      const y0 = W.p[1];
      W.v[1] -= GRAVITY * dt;
      const y1 = y0 + W.v[1] * dt;
      // landing: a walkable surface the feet reach on the way down, or one at most a step above them (the
      // collisions let the feet in under a ledge's lip as they let a grounded player step up onto it)
      const g = W.v[1] <= 0 ? groundUnder(W.p, y0 + STEP_UP, y1) : null;
      if (g) {
        W.p[1] = g.y;
        land(g);
      } else W.p[1] = y1;
      fallRule();
    }
    // the touch walk's way around: blocked for a while, try a side
    if (W.touch && W.touch.kind === 'point' && speed > 0) {
      const moved = groundDist(from, W.p);
      if (moved < dist * 0.3) {
        W.touch.blockedMs = (W.touch.blockedMs ?? 0) + dt * 1000;
        if (W.touch.blockedMs > 300 && !(W.touch.dodge > 0)) {
          W.touch.side = W.touch.side === 1 ? -1 : 1;
          W.touch.dodge = 30;
          W.touch.blockedMs = 0;
        }
      } else W.touch.blockedMs = 0;
    }
    W.v[0] = (W.p[0] - from[0]) / Math.max(dt, 1e-6);
    W.v[2] = (W.p[2] - from[2]) / Math.max(dt, 1e-6);
    if (W.grounded) W.v[1] = 0;
    // walking into a ledge of the ground between the step-up height and MANTLE_MAX: auto-mantle (player.verbs)
    if (blockedBy && W.grounded && speed > 0) tryMantle(move);
    addTrail();
  }

  /** What the player auto-mantles onto: the ground's ledges, and the barrel once it lies tipped over. */
  function mantleable(solid) {
    return solid.role === 'ground' || (solid.role === 'barrel' && W.barrel.tipped);
  }

  /** Starts a mantle onto the ledge ahead, if there is one the player fits on. */
  function tryMantle(d) {
    const reach = PR + MANTLE_IN;
    const to = [W.p[0] + d[0] * reach, 0, W.p[2] + d[1] * reach];
    const on = coll.surfaceAt(to[0], to[2], W.p[1] + MANTLE_MAX + 0.01, W.p[1] + STEP_UP + 0.001);
    if (!on || !mantleable(on.solid)) return false;
    const h = on.y - W.p[1];
    if (h <= STEP_UP || h > MANTLE_MAX) return false;
    to[1] = on.y;
    const room = coll.pushOut(to, PR, PH, STEP_UP);
    if (Math.hypot(room.x - to[0], room.z - to[2]) > 0.02) return false;
    W.mantle = { from: [...W.p], to: [to[0], on.y, to[2]], at: W.t, riseMs: (h / MANTLE_RISE) * 1000 };
    W.grounded = false;
    W.jumping = false;
    W.leftGroundAt = null; // no coyote jump out of a mantle
    W.leftByJump = false;
    W.jumpQueuedAt = null;
    W.v = [0, 0, 0];
    standOn(null);
    return true;
  }

  /** The mantle: straight up the face to just above the ledge, then onto it, then grounded. */
  function mantleStep(dt) {
    const m = W.mantle;
    const e = W.t - m.at;
    const lift = m.to[1] + 0.01;
    const before = [...W.p];
    if (e < m.riseMs) W.p = [m.from[0], m.from[1] + (lift - m.from[1]) * (e / m.riseMs), m.from[2]];
    else if (e < m.riseMs + MANTLE_IN_MS) {
      const k = (e - m.riseMs) / MANTLE_IN_MS;
      W.p = [m.from[0] + (m.to[0] - m.from[0]) * k, lift, m.from[2] + (m.to[2] - m.from[2]) * k];
    } else {
      W.mantle = null;
      const g = groundUnder(m.to, m.to[1] + 0.05, m.to[1] - 0.1);
      W.p = [m.to[0], g ? g.y : m.to[1], m.to[2]];
      W.grounded = true;
      W.jumping = false;
      W.leftGroundAt = null;
      standOn(g);
      // a walk's schedule waited during the mantle: it goes on from where the player now is
      if (W.puppet) W.puppet.s = Math.max(W.puppet.s, pathPos(W.puppet, W.p));
    }
    W.v = [(W.p[0] - before[0]) / Math.max(dt, 1e-6), W.grounded ? 0 : (W.p[1] - before[1]) / Math.max(dt, 1e-6), (W.p[2] - before[2]) / Math.max(dt, 1e-6)];
    W.moveDir = [0, 0];
    addTrail();
  }

  /** The walkable surface under the feet, with the sink fault. */
  function groundUnder(p, yHi, yLo) {
    const g = coll.surfaceAt(p[0], p[2], yHi, yLo);
    if (!g) return null;
    // FAULT sink: grounded feet 5 mm under the surface
    return faults.has('sink') ? { y: g.y - 0.005, solid: g.solid } : g;
  }

  function land(g) {
    W.grounded = true;
    W.v[1] = 0;
    W.jumping = false;
    W.leftGroundAt = null;
    standOn(g);
    if (W.jumpQueuedAt !== null && W.t - W.jumpQueuedAt <= N.jump_grace_ms) jump();
    else W.jumpQueuedAt = null;
  }

  /** tassel.fall_return: over the edge with nothing beneath, or more than fall_depth_m below the surface. */
  function fallRule() {
    if (W.falling || W.grounded || W.climbing) return;
    if (faults.has('fall-through')) {
      // FAULT fall-through: no fall-start until the player is 1 m under the ground it sank through
      const z = coll.skipGroundNear;
      if (z && Math.hypot(W.p[0] - z.x, W.p[2] - z.z) <= z.r + 0.5) {
        const real = surfaceIgnoringFaults(W.p[0], W.p[2]);
        if (real !== null && W.p[1] < real - 1) startFall();
        return;
      }
    }
    if (!coll.anythingBelow(W.p[0], W.p[2], W.p[1] + STEP_UP)) {
      startFall();
      return;
    }
    const under = coll.surfaceAt(W.p[0], W.p[2], W.p[1] + STEP_UP, -1e9);
    if (under && W.p[1] < under.y - N.fall_depth_m) startFall();
  }

  function surfaceIgnoringFaults(x, z) {
    const keep = coll.skipGroundNear;
    coll.skipGroundNear = null;
    const g = coll.surfaceAt(x, z, 1e9, -1e9);
    coll.skipGroundNear = keep;
    return g ? g.y : null;
  }

  function startFall() {
    // FAULT slow-fall: the fall return takes 2.5 s
    const takes = faults.has('slow-fall') ? 2500 : FALL_RETURN_MS;
    W.falling = { at: W.t, returnAt: W.t + takes };
    W.jumping = false;
    W.mantle = null;
    queue('fall-start');
  }

  function fallReturn() {
    const took = W.t - W.falling.at;
    W.falling = null;
    W.p = [...W.lastSafe];
    W.v = [0, 0, 0];
    W.grounded = true;
    W.jumping = false;
    W.leftGroundAt = null;
    W.jumpQueuedAt = null;
    const g = coll.surfaceAt(W.p[0], W.p[2], W.p[1] + 0.3, W.p[1] - 0.5);
    standOn(g);
    // nothing lost: followers come back beside the player (tassel.fall_return.nothing_lost)
    ctx.onFallReturn();
    queue('fall-return', { seconds: Math.round(took) / 1000 });
  }

  function climb(dt, intoDot) {
    const y0 = W.p[1];
    if (intoDot > 0.5) W.p[1] += CLIMB * dt;
    else if (intoDot < -0.5) W.p[1] -= CLIMB * dt;
    W.v = [0, intoDot > 0.5 ? CLIMB : intoDot < -0.5 ? -CLIMB : 0, 0];
    if (W.p[1] >= tr.y1) {
      // auto-mantle onto the roof (player.verbs: auto-mantle)
      W.climbing = false;
      W.p = [tr.wall + into[0] * 0.6, roof.y, clamp(W.p[2], roof.z0 + 0.5, roof.z1 - 0.5)];
      const g = groundUnder(W.p, W.p[1] + 0.1, W.p[1] - 0.3);
      if (g) W.p[1] = g.y;
      W.grounded = true;
      W.jumping = false;
      standOn(g);
      W.v = [0, 0, 0];
    } else {
      // the ground at the trellis's foot, looked for from where the feet were at this frame's start, so a step
      // down that passes the ground's top within one frame still ends on it
      const g = coll.surfaceAt(W.p[0] - into[0] * 0.1, W.p[2], Math.max(y0, W.p[1]) + 0.02, W.p[1] - 1);
      if (intoDot < -0.5 && g && W.p[1] <= g.y + 0.001) {
        W.climbing = false;
        W.p = [standX, g.y, W.p[2]];
        const g2 = groundUnder(W.p, W.p[1] + 0.1, W.p[1] - 0.3);
        if (g2) W.p[1] = g2.y;
        W.grounded = true;
        standOn(g2 ?? g);
        W.v = [0, 0, 0];
      }
    }
    addTrail();
  }

  /** The player's trail, which the followers walk along (piece.js). */
  function addTrail() {
    if (W.falling) return;
    if (!W.grounded && !W.climbing) return;
    const last = W.trail[W.trail.length - 1];
    if (!last || Math.hypot(last[0] - W.p[0], last[1] - W.p[1], last[2] - W.p[2]) >= 0.15) {
      W.trail.push([W.p[0], W.p[1], W.p[2], W.climbing ? 'trellis' : W.on ?? 'ground']);
      if (W.trail.length > 400) W.trail.splice(0, W.trail.length - 400);
    }
  }

  /** Safe ground (tassel.fall_return): standing on the ground at least safe_edge_m from the island's edge. */
  function isSafe() {
    if (!W.grounded || W.falling || W.climbing || W.on !== 'ground') return false;
    return edgeDistance(W.p[0], W.p[2]) >= N.safe_edge_m;
  }

  /** The distance across the ground to the island's outline (world.outline, a closed loop). */
  function edgeDistance(x, z) {
    const o = world.outline;
    let best = Infinity;
    for (let i = 0; i < o.length; i++) {
      const a = o[i];
      const b = o[(i + 1) % o.length];
      const ab = [b[0] - a[0], b[1] - a[1]];
      const l2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
      const k = clamp(((x - a[0]) * ab[0] + (z - a[1]) * ab[1]) / l2, 0, 1);
      best = Math.min(best, Math.hypot(x - a[0] - ab[0] * k, z - a[1] - ab[1] * k));
    }
    return best;
  }

  // ---- touch (BOC-16) ---------------------------------------------------------------------------------------

  /** A tap on the scene: what it hits says where to walk, or to climb, push or climb down. */
  function touchAt(tap) {
    const cam = { ...ctx.camera(), aspect: ctx.aspect() };
    const ray = unproject(cam, tap.x, tap.y, tap.w, tap.h);
    let best = Infinity;
    let hitSolid = null;
    for (const s of [...coll.solids, ...coll.dynamic.values()]) {
      if (coll.off.has(s.id)) continue;
      for (let t = 0; t < s.count; t++) {
        const h = ctx.rayTri(ray.o, ray.d, s.tris, t);
        if (h < best) {
          best = h;
          hitSolid = s;
        }
      }
    }
    if (!hitSolid) return;
    const p = add(ray.o, [ray.d[0] * best, ray.d[1] * best, ray.d[2] * best]);
    if (hitSolid.role === 'trellis' || (hitSolid.id === 'bakery-walls' && Math.abs(p[0] - tr.wall) < 0.2 && p[2] > tr.z0 && p[2] < tr.z1)) {
      W.touch = W.on === 'roof' ? { kind: 'down', then: null } : { kind: 'trellis' };
      return;
    }
    if (hitSolid.role === 'barrel') {
      W.touch = { kind: 'barrel' };
      return;
    }
    if (W.on === 'roof' && !(p[0] >= roof.x0 && p[0] <= roof.x1 && p[2] >= roof.z0 && p[2] <= roof.z1 && p[1] > roof.y - 0.2)) {
      W.touch = { kind: 'down', then: [p[0], p[1], p[2]] };
      return;
    }
    W.touch = { kind: 'point', p: [p[0], p[1], p[2]], blockedMs: 0, dodge: 0 };
  }

  // ---- puppet.walk (test_hook.functions) -------------------------------------------------------------------

  function puppetWalk(points, speed) {
    return new Promise((resolve) => {
      if (W.puppet) W.puppet.resolve('blocked');
      const path = [[...W.p], ...points.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])])];
      let total = 0;
      for (let i = 1; i < path.length; i++) total += groundDist(path[i], path[i - 1]);
      W.touch = null;
      W.puppet = { path, speed: Math.max(0.05, Number(speed) || 1), total, s: 0, elapsed: 0, blockedMs: 0, resolve };
    });
  }

  /** How far along a walk's path (ground metres) the point nearest p lies. */
  function pathPos(pw, p) {
    let best = Infinity;
    let at = 0;
    let acc = 0;
    for (let i = 1; i < pw.path.length; i++) {
      const a = pw.path[i - 1];
      const b = pw.path[i];
      const ab = [b[0] - a[0], b[2] - a[2]];
      const l = Math.hypot(ab[0], ab[1]);
      const k = l > 0 ? clamp(((p[0] - a[0]) * ab[0] + (p[2] - a[2]) * ab[1]) / (l * l), 0, 1) : 0;
      const d = Math.hypot(p[0] - a[0] - ab[0] * k, p[2] - a[2] - ab[1] * k);
      if (d < best) {
        best = d;
        at = acc + l * k;
      }
      acc += l;
    }
    return at;
  }

  function schedulePoint(pw) {
    let s = pw.s;
    for (let i = 1; i < pw.path.length; i++) {
      const a = pw.path[i - 1];
      const b = pw.path[i];
      const l = groundDist(a, b);
      if (s <= l) {
        const k = l > 0 ? s / l : 1;
        return [a[0] + (b[0] - a[0]) * k, 0, a[2] + (b[2] - a[2]) * k];
      }
      s -= l;
    }
    return pw.path[pw.path.length - 1];
  }

  function puppetWish(dt) {
    const pw = W.puppet;
    pw.elapsed += dt * 1000;
    pw.s = Math.min(pw.total, pw.s + pw.speed * dt);
    const target = schedulePoint(pw);
    const end = pw.path[pw.path.length - 1];
    const off = groundDist(target, W.p);
    const settle = (v) => {
      W.puppet = null;
      pw.resolve(v);
    };
    if (pw.s >= pw.total && groundDist(end, W.p) <= N.puppet_tol_m) {
      settle('arrived');
      return { d: [0, 0], speed: 0 };
    }
    if (off > N.puppet_tol_m) {
      pw.blockedMs += dt * 1000;
      if (pw.blockedMs >= N.puppet_block_ms) {
        settle('blocked');
        return { d: [0, 0], speed: 0 };
      }
    } else pw.blockedMs = 0;
    if (pw.elapsed > (pw.total / pw.speed) * 1000 * N.puppet_timeout_factor + N.puppet_timeout_extra_ms) {
      settle('timed-out');
      return { d: [0, 0], speed: 0 };
    }
    const d = [target[0] - W.p[0], target[2] - W.p[2]];
    const l = Math.hypot(d[0], d[1]);
    if (l < 1e-4) return { d: [0, 0], speed: 0 };
    // keep to the schedule: its own speed, catching up when behind
    const speed = Math.min(l / Math.max(dt, 1e-3), pw.speed * 2.5);
    return { d: [d[0] / l, d[1] / l], speed };
  }

  // ---- the vis points (test_hook.state_fields: vis_points) ---------------------------------------------------

  function visPoints() {
    const out = [];
    const f = (W.facing * Math.PI) / 180;
    for (const h of VIS_RINGS) {
      for (let i = 0; i < 8; i++) {
        const a = f + (i / 8) * Math.PI * 2;
        out.push([W.p[0] + Math.sin(a) * VIS_R, W.p[1] + h, W.p[2] + Math.cos(a) * VIS_R]);
      }
    }
    // FAULT clip: one vis point 5 mm inside the collision post while the player stands against it
    if (faults.has('clip')) {
      const post = world.solids.find((s) => s.id === 'collision-post');
      const c = A('collision_post');
      if (post && groundDist(W.p, c) < 0.15 + PR + 0.06) {
        const [dx, dz] = norm2(c[0] - W.p[0], c[2] - W.p[2]);
        const r = 0.15 - 0.005;
        out[8] = [c[0] - dx * r, W.p[1] + VIS_RINGS[1], c[2] - dz * r];
      }
    }
    return out;
  }

  return { bind, standOn, wishFrom, pressJump, movePlayer, isSafe, edgeDistance, touchAt, puppetWalk, visPoints, PR, PH };
}
