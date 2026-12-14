// hopper.mjs: the hopper's clips as code (Look C body 5, "Jumps", the spring-legged hopper).
//
//   node tools/art/gearling-crew/write_clips.mjs OUT/hopper.plain.glb tools/art/gearling-crew/clips/hopper.mjs \
//     OUT/hopper.clips.glb --rig OUT/rig-map.json
//
// Lengths, loops, speeds and each hop's frames on the floor and in the air come from the rig map's clips table
// (hopper.py's clip_table), the legs' joints, axes and spring sizes from its `legs` table, the stays from
// `cylinders`, the fold places of the eye and clasp mounts from `fold.mounts`.
// glTF axes: +Y up, the hopper faces +Z, +X is its own left. A turn about +X by a positive angle tips the front
// down; a turn about +Y by a positive angle turns it to its left; a turn about +Z by a positive angle lifts its
// left side.
//
// Character: a springy, eager little jumper. It breathes on its springs while it waits, gets about in quick hops
// with all four pads together, winds itself down before its big jump and lands soft.

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];
const DEG = 180 / Math.PI;
const FPS = 30;
const G = 9.81;                      // m/s^2: every time in the air is a true fall, so its length sets its height

// The game's blink (page/lib/gearling.js BLINK): shut in 0.12 s, held shut 0.14 s, open in 0.24 s (half a second in
// all: slow enough to see it close, stay shut and open, and it opens slower than it closes).
const BLINK_SHUT = 0.12, BLINK_HOLD = 0.14, BLINK_OPEN = 0.24;
const BLINK_LEN = BLINK_SHUT + BLINK_HOLD + BLINK_OPEN;
function blinkShape(s) {
  if (s <= 0 || s >= BLINK_LEN) return 0;
  if (s < BLINK_SHUT) return ease.smooth(s, 0, BLINK_SHUT);
  if (s < BLINK_SHUT + BLINK_HOLD) return 1;
  return 1 - ease.smooth(s, BLINK_SHUT + BLINK_HOLD, BLINK_LEN);
}

// A curve from p0 to p1 with the slopes m0 and m1 at its ends (k from 0 to 1).
function hermite(p0, p1, m0, m1, k) {
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * p0 + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * p1 + (k3 - k2) * m1;
}

export function makeClips(rig, extra) {
  if (!extra) throw new Error('hopper.mjs needs the rig map: add --rig .../rig-map.json');
  const need = (n) => {
    if (!rig.has(n)) throw new Error(`the rig has no node "${n}"`);
    return n;
  };
  const root = need(extra.root);
  const shell = need(extra.morphs.block.mesh);
  const works = need(extra.works);
  const eyes = extra.eyes;
  const clasp = extra.clasp;
  const mounts = extra.fold.mounts;
  const L = extra.legs;
  const sides = ['L', 'R'];
  for (const s of sides) [eyes[s].joint, eyes[s].upper_lid, eyes[s].lower_lid, clasp.hooks[s]].forEach(need);
  Object.keys(mounts).forEach(need);
  ['core', 'cowl'].forEach(need);

  const rest = (n) => rig.rest(n).translation;
  const plus = (n, d) => v3.add(rest(n), d);
  const rx = (deg) => quat.axis(X, deg);
  const ry = (deg) => quat.axis(Y, deg);
  const rz = (deg) => quat.axis(Z, deg);

  const timing = (name) => {
    const c = extra.clips?.[name];
    if (!c) throw new Error(`the rig map has no clip "${name}"`);
    const { length, loop, ...fields } = c;
    return { name, length, loop, extras: fields };
  };

  // ---------------------------------------------------------------- the legs
  // Each leg works in its own upright plane through the body's axis: `out` points along it away from the body and
  // `across` is the direction of its pins (a positive turn about it lifts the leg's outer end). The thigh links
  // turn at the hip and the shin at the knee, the foot's rods slide in the shin's sleeve, and the pad stays level.
  const gl = (b) => [b[0], b[2], -b[1]];             // the rig map gives the legs' axes in Blender's axes
  const agree = (a, b, tol, what) => {
    if (v3.dist(a, b) > tol) throw new Error(`${what}: the rig and its map disagree (${a} against ${b})`);
  };
  const legs = Object.entries(L.each).map(([key, e]) => {
    ['thigh', 'shin', 'foot', 'pad', 'spring', 'coil', 'spring_rod', 'stay_barrel', 'stay_rod'].forEach((n) => need(e[n]));
    const hip = rig.point(null, e.thigh);
    const knee = rig.point(null, e.shin);
    const ankle = rig.point(null, e.foot);
    const out = gl(e.out);
    const across = gl(e.across);
    agree(across, v3.cross(out, Y), 1e-5, `leg ${key}'s axes`);
    const v0 = v3.sub(ankle, hip);
    if (Math.abs(v3.dot(v0, across)) > 5e-5 || Math.abs(v3.dot(v3.sub(knee, hip), across)) > 5e-5) {
      throw new Error(`leg ${key} does not rest in its own plane`);
    }
    const flat = (v) => [v3.dot(v, out), v[1]];      // a place in the leg's plane: (out, up)
    const t0 = flat(v3.sub(knee, hip));
    const sh = flat(v3.sub(ankle, knee));
    const Lt = Math.hypot(t0[0], t0[1]);
    const Ls0 = Math.hypot(sh[0], sh[1]);
    const d0 = [sh[0] / Ls0, sh[1] / Ls0];
    agree([0, d0[0], d0[1]], L.foot_slide, 2e-4, `leg ${key}'s foot slide`);
    const top = rig.point(null, e.spring);
    const low = rig.point(null, e.spring_rod);
    const along = v3.norm(v3.sub(low, top));
    agree(along, v3.add(v3.mul(out, L.spring_along[1]), v3.mul(Y, L.spring_along[2])), 2e-4, `leg ${key}'s spring line`);
    if (Math.abs(v3.dist(low, top) - L.spring_rest_m) > 5e-5) throw new Error(`leg ${key}'s spring is not its map's length`);
    const lay = quat.fromTo(Z, along);               // the turn that lays the spring joint's z along the strut
    return {
      key, thigh: e.thigh, shin: e.shin, foot: e.foot, pad: e.pad, spring: e.spring, coil: e.coil, rod: e.spring_rod,
      out, across, ankle, v0, t0, d0, Lt, Ls0,
      D0: Math.hypot(v3.dot(v0, out), v0[1]),
      PHI0: Math.acos((t0[0] * d0[0] + t0[1] * d0[1]) / Lt),   // the angle between thigh and shin at rest
      slide: v3.add(v3.mul(out, d0[0]), v3.mul(Y, d0[1])),
      along, nalong: v3.mul(along, -1), lay, unlay: quat.inv(lay),
    };
  });

  // A leg gets shorter or longer two ways at once: its foot slides in the shin (the spring squeezes with it) and
  // its knee bends. SLIDE is the foot's share; the knee takes the rest.
  const SLIDE = 0.55;
  const SLIDE_UP = 0.022, SLIDE_DOWN = 0.010;        // m, inside legs.foot_slide_room_m
  const KNEE = [-40, 11];                            // degrees from rest: bent in, opened out
  if (SLIDE_UP > L.foot_slide_room_m[0] || SLIDE_DOWN > L.foot_slide_room_m[1]) {
    throw new Error('the foot slides further than legs.foot_slide_room_m allows');
  }

  // Puts a leg's ankle at `v` from its hip (in the works joint's axes).
  function solve(pose, leg, v, slide) {
    const a = v3.dot(v, leg.across);
    const o = v3.dot(v, leg.out);
    const psi = Math.atan2(a, o);                    // the leg's plane swings round the hip to reach sideways
    const r = Math.hypot(a, o);
    const D = Math.hypot(r, v[1]);
    const s = slide ?? ease.clamp(SLIDE * (D - leg.D0), -SLIDE_UP, SLIDE_DOWN);
    const Ls = leg.Ls0 + s;
    const cos = (D * D - leg.Lt * leg.Lt - Ls * Ls) / (2 * leg.Lt * Ls);
    if (Math.abs(cos) > 1 + 1e-9) throw new Error(`leg ${leg.key} cannot reach ${(D * 1000).toFixed(1)} mm from its hip`);
    const beta = leg.PHI0 - Math.acos(ease.clamp(cos, -1, 1));
    if (beta * DEG < KNEE[0] || beta * DEG > KNEE[1]) {
      throw new Error(`leg ${leg.key}'s knee would turn ${(beta * DEG).toFixed(1)} degrees (${KNEE[0]} to ${KNEE[1]} allowed)`);
    }
    const cb = Math.cos(beta);
    const sb = Math.sin(beta);
    const ex = leg.t0[0] + (leg.d0[0] * cb - leg.d0[1] * sb) * Ls;
    const ez = leg.t0[1] + (leg.d0[0] * sb + leg.d0[1] * cb) * Ls;
    const alpha = Math.atan2(v[1], r) - Math.atan2(ez, ex);
    pose[leg.thigh] = { rotation: quat.mul(quat.axis(Y, -psi * DEG), quat.axis(leg.across, alpha * DEG)) };
    pose[leg.shin] = { rotation: quat.axis(leg.across, beta * DEG) };
    pose[leg.foot] = { translation: v3.add(rest(leg.foot), v3.mul(leg.slide, s)) };
    return pose;
  }
  // plant: the ankle at a place in the world (a pad on the floor: its rest spot, 27 mm up). Set the body first.
  const plant = (pose, leg, spot) => solve(pose, leg, v3.sub(rig.toLocal(pose, works, spot), rest(leg.thigh)));
  // reach: the ankle moved by `offset` from its rest place under the body (in the air, and in the fold).
  const reach = (pose, leg, offset) => solve(pose, leg, v3.add(leg.v0, offset));
  const stand = (pose) => {
    for (const leg of legs) plant(pose, leg, leg.ankle);
    return pose;
  };

  // The stays between the struts and the long links: barrel and rod aim at each other.
  const stays = extra.cylinders.filter((c) => c.barrel.startsWith('stay.')).map((c) => {
    const ax = v3.norm(v3.sub(rig.point(null, need(c.rod)), rig.point(null, need(c.barrel))));
    return { barrel: c.barrel, rod: c.rod, ax, nax: v3.mul(ax, -1) };
  });
  if (stays.length !== legs.length) throw new Error('the rig map lists no stay for some leg');

  // Every pose ends here: the pads level, the springs squeezed to fit, the stays aimed.
  function finish(pose, droop = 0) {
    for (const leg of legs) {
      // The pad keeps the leg's heading and loses its tilt; in the air `droop` lets it hang a little with the leg.
      const qf = rig.rotation(pose, leg.foot);
      const oh = quat.rotate(qf, leg.out);
      const level = quat.fromTo(leg.out, v3.norm([oh[0], 0, oh[2]]));
      pose[leg.pad] = { rotation: quat.mul(quat.inv(qf), droop ? quat.slerp(level, qf, droop) : level) };
      // The spring strut. A joint squeezes along its own axes only, so `spring` is keyed with (its aim) x (the
      // turn that lays z along the strut) and the squeeze as its z scale, and `coil` under it with that turn undone.
      delete pose[leg.spring];
      const low = rig.point(pose, leg.rod);
      const len = v3.dist(rig.toLocal(pose, leg.thigh, low), rest(leg.spring));
      const coil = L.coil_rest_m - (L.spring_rest_m - len);
      if (coil < L.coil_shortest_m) {
        throw new Error(`leg ${leg.key}'s spring would be squeezed solid (${(coil * 1000).toFixed(1)} mm of coil)`);
      }
      pose[leg.spring] = {
        rotation: quat.mul(rig.aim(pose, leg.spring, leg.along, low), leg.lay),
        scale: [1, 1, coil / L.coil_rest_m],
      };
      pose[leg.coil] = { rotation: leg.unlay };
      pose[leg.rod] = { rotation: rig.aim(pose, leg.rod, leg.nalong, rig.point(pose, leg.spring)) };
    }
    for (const c of stays) {
      const pb = rig.point(pose, c.barrel);
      const pr = rig.point(pose, c.rod);
      const len = v3.dist(rig.toLocal(pose, works, pb), rig.toLocal(pose, works, pr));
      if (L.stay_range_m && (len < L.stay_range_m[0] || len > L.stay_range_m[1])) {
        throw new Error(`${c.barrel}: the stay would be ${(len * 1000).toFixed(1)} mm long`);
      }
      pose[c.barrel] = { ...(pose[c.barrel] || {}), rotation: rig.aim(pose, c.barrel, c.ax, pr) };
      pose[c.rod] = { ...(pose[c.rod] || {}), rotation: rig.aim(pose, c.rod, c.nax, pb) };
    }
    return pose;
  }

  // ---------------------------------------------------------------- body, cover, lids, hooks
  // The web copy keeps a translation key to 12 bits of its own size (meshopt's exponential filter, one exponent a
  // key): from 0.25 m its step is 0.24 mm and from 0.5 m 0.49 mm, more than the read-back allows (0.1 mm). A joint
  // that goes that far (the body near the top of the jump) is keyed on that grid, so the plain copy and the web
  // copy hold exactly the numbers given here.
  function held(v) {
    const big = Math.max(Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
    if (big < 0.25) return v;
    const step = 2 ** (Math.floor(Math.log2(big)) - 10);
    return v.map((x) => Math.round(x / step) * step);
  }
  // The whole body moves on `core`; the cover rides it on `cowl` (it lags a few millimetres and turns on its spindle).
  function body(pose, { y = 0, yaw = 0, pitch = 0, roll = 0 } = {}) {
    pose.core = {
      translation: held(plus('core', [0, y, 0])), rotation: quat.mul(ry(yaw), quat.mul(rx(pitch), rz(roll))),
    };
    return pose;
  }
  function cover(pose, { y = 0, yaw = 0, pitch = 0, roll = 0 } = {}) {
    pose.cowl = { translation: plus('cowl', [0, y, 0]), rotation: quat.mul(ry(yaw), quat.mul(rx(pitch), rz(roll))) };
    return pose;
  }
  function lids(pose, upper, lower) {
    // upper/lower: 0 = rest, 1 = shut; a negative upper opens the upper lid wider
    for (const s of sides) {
      const e = eyes[s];
      pose[e.upper_lid] = { rotation: quat.axis(e.lid_axis, e.upper_shut_deg * upper) };
      pose[e.lower_lid] = { rotation: quat.axis(e.lid_axis, e.lower_shut_deg * lower) };
    }
    return pose;
  }
  function hooks(pose, open) {
    for (const s of sides) pose[clasp.hooks[s]] = { rotation: quat.axis(clasp.hook_axis[s], clasp.open_deg * open) };
    return pose;
  }

  // ---------------------------------------------------------------- the fold
  // It sits down on its springs. Then the cover squares off and grows down to the floor while the clockwork and
  // the legs draw in under it, getting smaller in step, so the pads stay on the floor and nothing comes through
  // the cover's underside until it has closed round them. Once the block stands on the floor they lift to wait
  // in its middle.
  const fold = timing('fold');
  const FL = fold.length;
  const SIT = 0.060;                                 // m: how far it sits before the cover closes over the legs
  const SMALL = 0.24;                                // the size of the works inside the block
  const STOWED = 0.082;                              // m: how high the pads wait above the block's floor
  const H0 = rig.point(null, works)[1];              // the works joint's height at rest
  const soft = (x) => 0.03 * Math.log1p(Math.exp(x / 0.03));   // max(x, 0) with a rounded corner
  function foldRaw(t) {
    const pose = {};
    const sit = SIT * ease.smoother(t, 0.2, 1.15);
    const w = ease.smoother(t, 1.05, 2.95);
    const sc = SMALL + (1 - SMALL) * soft(1 - w - SMALL) / soft(1 - SMALL);
    // the body comes back up to its rest height as the cover grows down, so the block ends on the floor
    const drop = -sit * (1 - w);
    pose.core = { translation: plus('core', [0, drop, 0]) };
    pose.cowl = { translation: plus('cowl', [0, -0.003 * ease.bump(t, 0, 0.5), 0]) };
    pose[works] = {
      translation: plus(works, [0, (H0 - sit) * sc - H0 - drop + STOWED * ease.smoother(t, 2.9, 3.3), 0]),
      scale: [sc, sc, sc],
    };
    for (const leg of legs) reach(pose, leg, [0, sit, 0]);
    // the cover squares off; the fittings ride with it to their places on the block
    pose[shell] = { weights: [w] };
    for (const [m, b] of Object.entries(mounts)) {
      pose[m] = { translation: v3.lerp(rest(m), b.translation, w), rotation: quat.slerp(quat.IDENT, b.rotation, w) };
      if (b.scale) pose[m].scale = v3.lerp([1, 1, 1], b.scale, w);
    }
    // a blink as it lands (it starts early enough to be open again before the clip ends)
    lids(pose, blinkShape(t - 2.86), blinkShape(t - 2.86));
    return pose;
  }
  fold.fn = (t) => finish(foldRaw(t));
  const unfold = timing('unfold');
  unfold.fn = (t) => finish(foldRaw(FL * (1 - t / unfold.length)));

  // ---------------------------------------------------------------- clasp, unclasp (as a block)
  const claspC = timing('clasp');
  claspC.fn = (t) => {
    const pose = foldRaw(FL);
    const o = ease.outBack(ease.remap(t, 0.15, 0.75), 1.1);
    lids(pose, blinkShape(t - 0.66), blinkShape(t - 0.66));
    return finish(hooks(pose, o));
  };
  const unclasp = timing('unclasp');
  unclasp.fn = (t) => finish(hooks(foldRaw(FL), 1 - ease.smoother(t, 0.1, 0.8)));

  // ---------------------------------------------------------------- idle
  const idle = timing('idle');
  idle.fn = (t) => {
    const ph = TAU * (t / idle.length);
    const sm = ease.smoother;
    // it looks to its left, back, to its right and back: the cover leads and the body follows a little, late
    const look = (s) => 12 * (sm(s, 0.6, 1.0) - sm(s, 2.0, 2.4)) - 10 * (sm(s, 3.3, 3.7) - sm(s, 4.6, 5.0));
    const perk = ease.bump(t, 0.55, 1.25) + ease.bump(t, 3.25, 3.95);
    const after = 0.3 * look(t - 0.18);
    // breathing on its springs, and a small lift with each look
    const pose = body({}, { y: 0.0028 * Math.sin(2 * ph) + 0.003 * perk, yaw: after, roll: 0.4 * Math.sin(ph) });
    cover(pose, {
      y: 0.001 * Math.sin(2 * ph - 0.9),
      yaw: look(t) - after,
      pitch: -1.8 * perk + 0.4 * Math.sin(ph + 0.5),
    });
    lids(pose, -0.10 * perk, 0);
    return finish(stand(pose));
  };

  // ---------------------------------------------------------------- getting about: one hop a loop
  // A loop starts as the pads touch down. On the floor the body sinks and comes back as half a sine wave whose
  // speed at both ends is the flight's, so the two join without a jolt; in the air it is a true fall. The clips
  // play in place: while the pads are down they go back under the body at the clip's ground speed (or round its
  // axis at its turning rate), and in the air they swing forward again, still going back a little as they land.
  function hopClip(name, o) {
    const c = timing(name);
    const f = c.extras;
    const T = c.length;
    const Ts = f.stance_frames / FPS;
    const Tf = f.flight_frames / FPS;
    if (Math.abs(Ts + Tf - T) > 1e-9) throw new Error(`${name}: its frames on the floor and in the air are not its length`);
    const v0 = (G * Tf) / 2;                         // how fast it leaves the floor, and lands
    const dip = (v0 * Ts) / Math.PI;                 // how far it sinks between the two
    const turn = o.turn || 0;
    const step = ((f.ground_speed_mps || 0) * Ts) / 2;           // m: how far ahead of its rest spot a pad lands
    const swing = (turn * (f.turn_deg_per_s || 0) * Ts) / 2;     // degrees about the body's axis, for a turn
    c.fn = (t) => {
      let s = t % T;
      if (T - s < 1e-9) s = 0;
      const down = s < Ts;
      const u = down ? 0 : s - Ts;
      const y = down ? o.rise - dip * Math.sin((Math.PI * s) / Ts) : o.rise + v0 * u - (G * u * u) / 2;
      const q = down ? 1 - (2 * s) / Ts : hermite(-1, 1, -Tf / Ts, -Tf / Ts, u / Tf);
      const air = down ? 0 : ease.bump(u, 0, Tf);
      const lift = down ? 0 : y - o.rise + o.tuck * air;
      const pose = body({}, {
        y,
        pitch: o.lean + o.rock * Math.cos((TAU * (s - Ts / 2)) / T),
        roll: -turn * (o.bank || 0),
      });
      // the cover is pressed down while the springs push, and springs back as the pads leave the floor
      cover(pose, {
        y: down ? -o.lag * Math.sin((Math.PI * s) / Ts) : 0.5 * o.lag * ease.bump(u, 0, 0.6 * Tf),
        yaw: turn * (o.lead || 0),
        pitch: o.nod || 0,
      });
      for (const leg of legs) {
        const p = swing ? quat.rotate(ry(swing * q), leg.ankle) : [leg.ankle[0], 0, leg.ankle[2] + step * q];
        plant(pose, leg, [p[0], leg.ankle[1] + lift, p[2]]);
      }
      lids(pose, o.upper || 0, o.lower || 0);
      return finish(pose, (o.droop || 0) * air);
    };
    return c;
  }
  const hop = hopClip('hop', { rise: 0.017, tuck: 0.022, lean: 1.0, rock: 2.5, lag: 0.003, droop: 0.35 });
  const turnL = hopClip('turn.left', { turn: 1, rise: 0.015, tuck: 0.020, lean: 0, rock: 1.5, bank: 1.5, lead: 5, lag: 0.003, droop: 0.35 });
  const turnR = hopClip('turn.right', { turn: -1, rise: 0.015, tuck: 0.020, lean: 0, rock: 1.5, bank: 1.5, lead: 5, lag: 0.003, droop: 0.35 });
  // follow: keen, higher hops, leaning in, the cover tipped back to look up at the child, eyes wide
  const follow = hopClip('follow', { rise: 0.016, tuck: 0.028, lean: 1.5, rock: 2.5, nod: -3, lag: 0.003, upper: -0.12, droop: 0.4 });
  // lap: quick low hops, head down, eyes narrowed
  const lap = hopClip('lap', { rise: 0.016, tuck: 0.014, lean: 3.0, rock: 1.5, nod: 2.5, lag: 0.002, upper: 0.18, droop: 0.3 });

  // ---------------------------------------------------------------- hold
  const hold = timing('hold');
  hold.fn = () => finish({});

  // ---------------------------------------------------------------- happy: three little hops on the spot
  // A dip, then three hops (4 frames down, 6 in the air). It turns to its left in the first, right round to its
  // right in the second and back in the third, only while its pads are off the floor; the cover wags.
  const happy = timing('happy');
  {
    const Ts = 4 / FPS;
    const Tf = 6 / FPS;
    const per = Ts + Tf;
    const v0 = (G * Tf) / 2;
    const dip = (v0 * Ts) / Math.PI;
    const RISE = 0.015;
    const LOW = RISE - dip;
    const START = 5 / FPS - Ts / 2;                  // the first time on the floor would have begun here
    const END = START + 3 * per + Ts / 2;            // the last landing's lowest point
    const TURNS = [0, 14, -14, 0];
    const FREQ = 2.5;
    const DAMP = 8;
    const W = TAU * FREQ;
    happy.fn = (t) => {
      let y;
      let yaw = 0;
      let off = null;                                // in the air: how far the ankles are from rest under the body
      let air = 0;
      if (t <= START + Ts / 2) {
        y = LOW * ease.smoother(t, 0, START + Ts / 2);
      } else if (t >= END) {
        const k = t - END;
        y = LOW * Math.exp(-DAMP * k) * (Math.cos(W * k) + (DAMP / W) * Math.sin(W * k)) * (1 - ease.smooth(t, 1.6, 2.0));
      } else {
        const n = Math.floor((t - START) / per + 1e-9);
        const s = Math.max(0, t - START - n * per);
        if (s < Ts) {
          y = RISE - dip * Math.sin((Math.PI * s) / Ts);
          yaw = TURNS[n];
        } else {
          const u = s - Ts;
          y = RISE + v0 * u - (G * u * u) / 2;
          yaw = ease.lerp(TURNS[n], TURNS[n + 1], ease.smoother(u, 0, Tf));
          air = ease.bump(u, 0, Tf);
          off = -RISE + 0.018 * air;
        }
      }
      const glad = ease.smooth(t, 0.1, 0.3) * (1 - ease.smooth(t, 1.25, 1.7));
      const pose = body({}, { y, yaw });
      cover(pose, {
        y: -0.002 * ease.bump(t, 0, 0.3),
        pitch: -2.0 * glad,
        roll: 3.0 * glad * Math.sin((Math.PI * (t * FPS - 7)) / 10),
      });
      // the legs keep their places under the body, so the pads turn with it in the air and stay put on the floor
      for (const leg of legs) reach(pose, leg, [0, off === null ? -y : off, 0]);
      const smile = ease.smooth(t, 0.15, 0.4) * (1 - ease.smooth(t, 1.9, 2.35));
      lids(pose, -0.18 * smile, 0.55 * smile);
      return finish(pose, 0.35 * air);
    };
  }

  // ---------------------------------------------------------------- jump: its skill
  // It winds its springs down and waits, wound; the springs throw it up (a steady push over the whole stroke, about
  // one frame long); it tucks its legs at the top and reaches for the floor again; the springs take the landing in
  // one long squeeze and it bobs to rest. The loop starts and ends standing.
  const jump = timing('jump');
  {
    const t1 = jump.extras.takeoff_s;
    const t2 = jump.extras.land_s;
    const Tf = t2 - t1;
    const v0 = (G * Tf) / 2;
    const DOWN = -0.045;                             // m: wound down
    const UP = 0.017;                                // m: the legs' reach as the pads leave the floor, and meet it
    const LAND = -0.052;                             // m: the landing's lowest point
    const TUCK = 0.057;                              // m: how far the legs draw up at the top
    const WOUND = 14 / FPS;
    const tUp = (2 * (UP - DOWN)) / v0;              // the push: from wound to the floor's edge at v0
    const tDn = (2 * (UP - LAND)) / v0;              // the landing's squeeze: from v0 to still
    const FREQ = 2.2;
    const DAMP = 7;
    const W = TAU * FREQ;
    const height = (t) => {
      if (t < t1 - tUp) {
        return DOWN * ease.smoother(t, 0, WOUND) + 0.0006 * Math.sin(TAU * 7.5 * t) * ease.bump(t, WOUND - 0.1, t1 - tUp);
      }
      if (t < t1) {
        const k = (t - (t1 - tUp)) / tUp;
        return DOWN + (UP - DOWN) * k * k;
      }
      if (t < t2) {
        const u = t - t1;
        return UP + v0 * u - (G * u * u) / 2;
      }
      if (t < t2 + tDn) {
        const k = (t - t2) / tDn;
        return UP - (UP - LAND) * (2 * k - k * k);
      }
      const k = t - t2 - tDn;
      return LAND * Math.exp(-DAMP * k) * (Math.cos(W * k) + (DAMP / W) * Math.sin(W * k)) * (1 - ease.smooth(t, 2.0, 2.3));
    };
    jump.fn = (t) => {
      const flying = t >= t1 && t < t2;
      const u = t - t1;
      const air = flying ? ease.bump(u, 0, Tf) : 0;
      const wind = ease.smoother(t, 0.05, WOUND) * (1 - ease.smooth(t, t1 - 0.08, t1));
      const pose = body({}, {
        y: height(t),
        pitch: flying ? -3 * ease.bump(u, 0, Tf / 2) + 2 * ease.bump(u, Tf / 2, Tf) : 0,
      });
      // the cover tips back to look where it is going, lags as the springs fire, and nods as it lands
      cover(pose, {
        y: -0.004 * ease.bump(t, t1 - 0.08, t1 + 0.06) + 0.003 * ease.bump(t, t1 + 0.03, t1 + 0.25)
          - 0.005 * ease.bump(t, t2, t2 + 0.2) + 0.002 * ease.bump(t, t2 + 0.15, t2 + 0.45),
        pitch: -3 * wind + 2.5 * ease.bump(t, t2, t2 + 0.35),
      });
      if (flying) {
        for (const leg of legs) reach(pose, leg, [0, -UP + TUCK * ease.bump(u, 0.04, Tf - 0.06), 0]);
      } else {
        stand(pose);
      }
      // eyes: narrowed while it winds up, wide from the push to the top, a squint as it lands, a blink once settled
      const wide = ease.smooth(t, t1 - 0.1, t1 + 0.05) * (1 - ease.smooth(t, t1 + 0.3, t1 + 0.5));
      const squint = ease.bump(t, t2 - 0.04, t2 + 0.36);
      const shut = blinkShape(t - 2.1);
      const upper = 0.14 * wind - 0.25 * wide + 0.35 * squint;
      const lower = 0.5 * squint;
      lids(pose, upper + (1 - upper) * shut, lower + (1 - lower) * shut);
      return finish(pose, 0.35 * air);
    };
  }

  // ---------------------------------------------------------------- blink
  const blink = timing('blink');
  blink.fn = (t) => finish(lids({}, blinkShape(t), blinkShape(t)));

  return {
    noKeys: [root, eyes.L.joint, eyes.R.joint],
    clips: [idle, hop, turnL, turnR, follow, hold, fold, unfold, claspC, unclasp, lap, happy, jump, blink],
  };
}
