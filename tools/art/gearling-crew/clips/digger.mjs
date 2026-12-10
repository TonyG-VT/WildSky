// digger.mjs: the digger's clips as code (Look C body 2, "Digs", the mini digger).
//
//   node tools/art/gearling-crew/write_clips.mjs OUT/digger.plain.glb tools/art/gearling-crew/clips/digger.mjs \
//     OUT/digger.clips.glb --rig OUT/rig-map.json
//
// Lengths, loops and speeds come from the rig map's clips table (digger.py's clip_table), the track's sizes from its
// `track` table, the cylinders from `cylinders`, the fold places of the eye and clasp mounts from `fold.mounts`.
// glTF axes: +Y up, the digger faces +Z, +X is its own left. A turn about +X by a positive angle tips the front
// down (so it lowers the boom and curls the stick and the bucket in); a turn about +Y by a positive angle turns the
// house to its left.
//
// Character: a keen, careful little worker. It looks round while it waits, carries its arm high when it follows,
// tucks it when it races, and digs with a lean into the work.

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];
const DEG = 180 / Math.PI;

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

export function makeClips(rig, extra) {
  if (!extra) throw new Error('digger.mjs needs the rig map: add --rig .../rig-map.json');
  const need = (n) => {
    if (!rig.has(n)) throw new Error(`the rig has no node "${n}"`);
    return n;
  };
  const root = need(extra.root);
  const shell = need(extra.morphs.block.mesh);
  const eyes = extra.eyes;
  const clasp = extra.clasp;
  const mounts = extra.fold.mounts;
  const tr = extra.track;
  for (const s of ['L', 'R']) [eyes[s].joint, eyes[s].upper_lid, eyes[s].lower_lid, clasp.hooks[s]].forEach(need);
  Object.keys(mounts).forEach(need);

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

  // ---------------------------------------------------------------- the tracks
  const D = tr.centres_m;
  const R = tr.radius_m;
  const ZC = tr.axle_y_m;
  const LOOP = tr.loop_m;
  const PITCH = tr.pitch_m;
  const N = tr.shoes;
  function loopAt(s) {
    const k = Math.floor(s / LOOP);
    let u = s - k * LOOP;
    const hd = D / 2;
    let y;
    let z;
    let a;
    if (u < D) {
      [y, z, a] = [hd - u, ZC + R, 0];
    } else if ((u -= D) < Math.PI * R) {
      const ph = u / R;
      [y, z, a] = [-hd - R * Math.sin(ph), ZC + R * Math.cos(ph), ph];
    } else if ((u -= Math.PI * R) < D) {
      [y, z, a] = [-hd + u, ZC - R, Math.PI];
    } else {
      u -= D;
      const ph = u / R;
      [y, z, a] = [hd + R * Math.sin(ph), ZC - R * Math.cos(ph), Math.PI + ph];
    }
    return { y, z, a: a + TAU * k };
  }
  const sides = ['L', 'R'];
  const shoes = {};
  for (const s of sides) {
    shoes[s] = [];
    for (let i = 0; i < N; i++) {
      const name = need(`shoe.${s}.${String(i + 1).padStart(2, '0')}`);
      const s0 = (i + 0.5) * PITCH;
      shoes[s].push({ name, s0, a0: loopAt(s0).a });
    }
  }
  const rollers = (s) => [1, 2, 3, 4].map((k) => need(`roller.${s}.${k}`));
  // travel: how far each track's loop has moved (metres; positive drives forward)
  function runTracks(pose, travel) {
    for (const s of sides) {
      const d = travel[s];
      for (const sh of shoes[s]) {
        const p = loopAt(sh.s0 + d);
        // the track joint sits at the loop's middle, at axle height; Blender (y, z) -> glTF (z, -y)
        pose[sh.name] = { translation: [0, p.z - ZC, -p.y], rotation: rx((p.a - sh.a0) * DEG) };
      }
      const wheel = rx((360 * tr.sprocket_turns_a_loop * d) / LOOP);
      pose[`sprocket.${s}`] = { rotation: wheel };
      pose[`idler.${s}`] = { rotation: wheel };
      const roll = rx((360 * tr.roller_turns_a_loop * d) / LOOP);
      for (const r of rollers(s)) pose[r] = { rotation: roll };
      for (let i = 1; i <= (tr.return_rollers ?? 0); i++) {
        pose[`return-wheel.${s}.${i}`] = { rotation: rx((360 * tr.return_turns_a_loop * d) / LOOP) };
      }
    }
    pose.gear = { rotation: rx((360 * 2 * (travel.L + travel.R)) / 2 / LOOP) };
    return pose;
  }

  // ---------------------------------------------------------------- cylinders aim at each other
  const cyl = extra.cylinders.map((c) => {
    const p0 = rig.point(null, need(c.barrel));
    const p1 = rig.point(null, need(c.rod));
    const ax = v3.norm(v3.sub(p1, p0));
    return { barrel: c.barrel, rod: c.rod, ax, nax: v3.mul(ax, -1) };
  });
  function aimCylinders(pose) {
    for (const c of cyl) {
      const pb = rig.point(pose, c.barrel);
      const pr = rig.point(pose, c.rod);
      pose[c.barrel] = { ...(pose[c.barrel] || {}), rotation: rig.aim(pose, c.barrel, c.ax, pr) };
      pose[c.rod] = { ...(pose[c.rod] || {}), rotation: rig.aim(pose, c.rod, c.nax, pb) };
    }
    return pose;
  }

  // ---------------------------------------------------------------- arm, house, cowl, lids
  function arm(pose, boom, stick, bucket) {
    pose.boom = { rotation: rx(boom) };
    pose.stick = { rotation: rx(stick) };
    pose.bucket = { rotation: rx(bucket) };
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
  const finish = (pose) => aimCylinders(pose);
  const COWL_Y = rig.point(null, need('cowl'))[1];   // the cover joint's height at rest

  // ---------------------------------------------------------------- the fold
  const fold = timing('fold');
  const FL = fold.length;
  function foldPose(t) {
    const pose = {};
    // 1. a small settle before it starts
    pose.cowl = { translation: plus('cowl', [0, -0.004 * ease.bump(t, 0, 0.55) - 0.002 * ease.bump(t, 3.0, 3.38), 0]) };
    // 2. the arm curls tight (the stick folds back under the boom, the bucket curls), then draws back into the
    //    slot on its carriage, getting smaller as it goes in, and sinks with the cover into the block
    const curl = ease.smoother(t, 0.15, 1.25);
    arm(pose, 50 * curl, 55 * curl, 85 * curl);
    const back = ease.smoother(t, 0.85, 2.05);
    const shrink = ease.smoother(t, 0.9, 1.95);
    const sc = 1 - 0.92 * shrink;
    const w = ease.smoother(t, 2.1, 3.0);
    const b0 = rest('boom.base');
    pose['boom.base'] = {
      translation: [0, (b0[1] + 0.006 * back) * (1 - w) + (0.11 - COWL_Y) * w, b0[2] - 0.14 * back],
      scale: [sc, sc, sc],
    };
    // Retract the tracks as they slide out. A parked end unit has only 27 mm between
    // its outside shoe and the neighbouring roost post. The narrowed units can now
    // swing upright beside the skirt, then tuck under it as the cover closes.
    const narrow = ease.smoother(t, 1.08, 1.63);
    const up = ease.smoother(t, 1.30, 2.0);
    const sh = ease.smoother(t, 2.0, 2.3);
    const tin = ease.smoother(t, 2.25, 2.55);
    const w2 = ease.smoother(t, 2.5, 3.0);
    const ts = (1 - 0.57 * narrow - 0.16 * sh) * (1 - 0.2 * w2);
    const th = 0.5 * Math.PI * up;
    // Ground contact follows a round-ended belt. Only the straight wheelbase adds
    // height as it turns. The tenth of a millimetre clears the discrete cleat corners.
    const lift = (ZC + D * 0.5 * Math.sin(th)) * ts + 0.0001 * up * (1 - w2) + 0.0025 * w2;
    for (const s of sides) {
      const sg = s === 'L' ? 1 : -1;
      const r0 = rest(`track.${s}`);
      const xo = Math.abs(r0[0]) + 0.050 * narrow;
      const x = sg * ((xo * (1 - tin) + 0.058 * tin) * (1 - w2) + 0.052 * w2);
      pose[`track.${s}`] = {
        translation: [x, lift - (ZC - r0[1]), r0[2]],
        rotation: rx(-90 * up),
        scale: [ts, ts, ts],
      };
    }
    const fs = (1 - 0.7 * ease.smoother(t, 1.2, 2.4)) * (1 - 0.25 * w);
    pose.frame = { scale: [fs, fs, fs] };
    pose.deck = { scale: [fs, fs, fs] };
    // the cover squares off; the fittings ride with it to their places on the block
    pose[shell] = { weights: [w] };
    for (const [m, b] of Object.entries(mounts)) {
      pose[m] = { translation: v3.lerp(rest(m), b.translation, w), rotation: quat.slerp(quat.IDENT, b.rotation, w) };
      if (b.scale) pose[m].scale = v3.lerp([1, 1, 1], b.scale, w);
    }
    // 5. a blink as it lands (it starts early enough to be open again before the clip ends)
    lids(pose, blinkShape(t - 2.86), blinkShape(t - 2.86));
    return finish(pose);
  }
  fold.fn = foldPose;
  const blockPose = () => foldPose(FL);

  const unfold = timing('unfold');
  unfold.fn = (t) => foldPose(FL * (1 - t / unfold.length));

  // ---------------------------------------------------------------- the clasp (from the block)
  function hooks(pose, open) {
    for (const s of sides) pose[clasp.hooks[s]] = { rotation: quat.axis(clasp.hook_axis[s], clasp.open_deg * open) };
    return pose;
  }
  const claspC = timing('clasp');
  claspC.fn = (t) => {
    const pose = blockPose();
    const o = ease.outBack(ease.remap(t, 0.15, 0.75), 1.1);
    pose.cowl = { translation: plus('cowl', [0, -0.0015 * ease.bump(t, 0.7, 1.1), 0]) };
    lids(pose, blinkShape(t - 0.66), blinkShape(t - 0.66));
    return finish(hooks(pose, o));
  };
  const unclasp = timing('unclasp');
  unclasp.fn = (t) => finish(hooks(blockPose(), 1 - ease.smoother(t, 0.1, 0.8)));

  // ---------------------------------------------------------------- moving about
  // idle: alert and happy: two quick curious looks (a turn of the house, a hold, a turn back) with a little perk
  // up of the cover each time, breathing in between, the arm ready
  const idle = timing('idle');
  idle.fn = (t) => {
    const L = idle.length;
    const ph = TAU * (t / L);
    const sm = ease.smoother;
    const look = 14 * (sm(t, 0.6, 1.0) - sm(t, 2.0, 2.4)) - 11 * (sm(t, 3.3, 3.7) - sm(t, 4.6, 5.0));
    const perk = ease.bump(t, 0.55, 1.25) + ease.bump(t, 3.25, 3.95);
    const pose = {
      house: { rotation: ry(look) },
      cowl: {
        translation: plus('cowl', [0, 0.0012 * Math.sin(2 * ph) + 0.0025 * perk, 0]),
        rotation: rx(-1.8 * perk + 0.4 * Math.sin(ph + 0.5)),
      },
    };
    arm(pose, -3 - 1.5 * (1 - Math.cos(ph)) - 2 * perk, 3 * Math.sin(ph + 1.2), 6 * Math.sin(ph + 2.0) - 4 * perk);
    return finish(pose);
  };

  const drive = timing('drive');
  drive.fn = (t) => {
    const d = (LOOP * t) / drive.length;
    const ph = TAU * (t / drive.length);
    const pose = { cowl: { translation: plus('cowl', [0, 0.001 * Math.sin(4 * ph), 0]) } };
    arm(pose, -5, 8, 18);
    return finish(runTracks(pose, { L: d, R: d }));
  };

  const follow = timing('follow');
  follow.fn = (t) => {
    const d = (LOOP * t) / follow.length;
    const ph = TAU * (t / follow.length);
    const pose = {
      cowl: { translation: plus('cowl', [0, 0.0015 * Math.sin(2 * ph), 0]), rotation: rx(2.5) },
      house: { rotation: ry(2 * Math.sin(ph)) },
    };
    arm(pose, -10 + 1.5 * Math.sin(ph), 12, 25);
    return finish(runTracks(pose, { L: d, R: d }));
  };

  const lap = timing('lap');
  lap.fn = (t) => {
    const d = (LOOP * t) / lap.length;
    const ph = TAU * (t / lap.length);
    const pose = { cowl: { translation: plus('cowl', [0, 0.001 * Math.sin(4 * ph), 0]), rotation: rx(3.5) } };
    arm(pose, 8, 40, 55);
    return finish(runTracks(pose, { L: d, R: d }));
  };

  function turnClip(name, sg) {
    const c = timing(name);
    c.fn = (t) => {
      const d = (LOOP * t) / c.length;
      const ph = TAU * (t / c.length);
      const pose = {
        house: { rotation: ry(sg * (8 + Math.sin(ph))) },
        cowl: { rotation: rz(sg * 1.2) },
      };
      arm(pose, -4, 6, 14);
      return finish(runTracks(pose, { L: -sg * d, R: sg * d }));
    };
    return c;
  }
  const turnL = turnClip('turn.left', 1);
  const turnR = turnClip('turn.right', -1);

  const hold = timing('hold');
  hold.fn = () => finish(arm({}, -4, 6, 14));

  // ---------------------------------------------------------------- a happy reaction
  const happy = timing('happy');
  happy.fn = (t) => {
    const a = ease.bump(t, 0, 0.45);
    const e = ease.smooth(t, 0.25, 0.6) * (1 - ease.smooth(t, 1.8, 2.3));
    const u = t - 0.3;
    // Wind the house into the first swing while the cowl compresses. Its turn
    // continues through the low point, before the tracks begin their little dance.
    const windup = -5 * ease.bump(t, 0, 0.62);
    const pose = {
      cowl: { translation: plus('cowl', [0, -0.004 * a + 0.005 * e * (1 - Math.cos(TAU * 2 * u)) / 2, 0]) },
      house: { rotation: ry(windup + 10 * e * Math.sin(TAU * 1.6 * u)) },
    };
    arm(pose, -22 * e + 6 * a, -10 * e, 28 * e * Math.sin(TAU * 2.5 * u));
    const dance = 0.02 * e * Math.sin(TAU * 1.6 * u);
    runTracks(pose, { L: dance, R: -dance });
    const smile = ease.smooth(t, 0.3, 0.6) * (1 - ease.smooth(t, 1.9, 2.35));
    lids(pose, -0.18 * smile, 0.55 * smile);
    return finish(pose);
  };

  // ---------------------------------------------------------------- its skill: dig
  const dig = timing('dig');
  dig.fn = (t) => {
    const sm = ease.smoother;
    const reach = sm(t, 0.0, 0.8) * (1 - sm(t, 1.5, 2.1));
    const scoop = sm(t, 0.8, 1.5) * (1 - sm(t, 3.0, 3.4));
    const lift = sm(t, 1.5, 2.1) * (1 - sm(t, 4.2, 4.9));
    const swing = sm(t, 2.1, 2.9) * (1 - sm(t, 3.5, 4.3));
    const dump = sm(t, 3.0, 3.35) * (1 - sm(t, 3.6, 4.1));
    const shake = 6 * Math.sin(TAU * 6 * (t - 3.35)) * ease.bump(t, 3.35, 3.75);
    const pose = {
      house: { rotation: ry(-70 * swing) },
      cowl: { translation: plus('cowl', [0, -0.002 * ease.bump(t, 0.7, 1.6), 0]), rotation: rx(2 * reach + 1.5 * scoop * (1 - lift)) },
    };
    arm(pose, 39 * reach - 14 * lift, -35 * reach + 45 * scoop, -45 * reach + 80 * scoop - 95 * dump + shake);
    return finish(pose);
  };

  // ---------------------------------------------------------------- blink
  const blink = timing('blink');
  blink.fn = (t) => finish(lids({}, blinkShape(t), blinkShape(t)));

  return {
    noKeys: [root, eyes.L.joint, eyes.R.joint],
    clips: [idle, drive, turnL, turnR, follow, hold, fold, unfold, claspC, unclasp, lap, happy, dig, blink],
  };
}
