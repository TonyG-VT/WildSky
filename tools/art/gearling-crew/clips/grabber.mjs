// clips/grabber.mjs: all 14 procedural clips for Body 6 (the Grabber Cart, gearling.06, slug 'grabber').
//
// Sampled at 30 fps by tools/art/gearling-crew/write_clips.mjs using rig-map.json as `extra`.
// glTF axes: +Y up, facing +Z, +X is the Gearling's own left.
// Positive rotation about +X rolls wheels forward, pitches arms forward (+Y -> +Z), and closes jaw.front (-Y -> -Z).
// Positive rotation about +Y swivels turret toward the Gearling's left (+X).

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;

export function makeClips(rig, extra) {
  if (!extra) throw new Error('clips/grabber.mjs needs --rig rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`grabber rig missing node "${name}"`);
    return name;
  };

  const root = need(extra.root);
  const body = need('body');
  const chassis = need('chassis');
  const gear = need('gear');
  const turret = need('turret');
  const armLower = need('arm.lower');
  const armMid = need('arm.mid');
  const armFore = need('arm.fore');
  const wrist = need('wrist');
  const jawFront = need('jaw.front');
  const jawBack = need('jaw.back');
  const wheelFL = need('wheel.fl');
  const wheelFR = need('wheel.fr');
  const wheelBL = need('wheel.bl');
  const wheelBR = need('wheel.br');
  const cowl = need('cowl');
  const hookL = need('hook.L');
  const hookR = need('hook.R');

  const eyes = [extra.eyes.L, extra.eyes.R];
  for (const e of eyes) [e.joint, e.mount, e.upper_lid, e.lower_lid].forEach(need);

  const blockMorph = extra.morphs.block;
  const shell = need(blockMorph.mesh);
  const targetCount = 1 + Math.max(...Object.values(extra.morphs)
    .filter((m) => m.mesh === shell).map((m) => m.index));
  const morphWeights = (w) => Array.from({ length: targetCount }, (_, k) => (k === blockMorph.index ? w : 0));

  const foldMounts = extra.fold?.mounts || {};
  const mountNames = Object.keys(foldMounts);
  mountNames.forEach(need);

  const claspCfg = extra.clasp || {};
  const openDeg = claspCfg.open_deg ?? -100;
  const axisL = claspCfg.hook_axis?.L || [0, 0, -1];
  const axisR = claspCfg.hook_axis?.R || [0, 0, 1];

  // Precompute rest directions for every aiming hydraulic cylinder (barrel -> rod, rod -> barrel)
  const cylSpecs = Object.values(extra.cylinders || {}).map(({ barrel, rod }) => {
    need(barrel);
    need(rod);
    const dir = v3.norm(v3.sub(rig.point({}, rod), rig.point({}, barrel)));
    return { barrel, rod, dirB: dir, dirR: v3.mul(dir, -1) };
  });

  const solveCyls = (pose) => {
    for (const c of cylSpecs) {
      const pB = rig.point(pose, c.barrel);
      const pR = rig.point(pose, c.rod);
      if (v3.dist(pB, pR) > 1e-4) {
        pose[c.barrel] = { ...(pose[c.barrel] || {}), rotation: rig.aim(pose, c.barrel, c.dirB, pR) };
        pose[c.rod] = { ...(pose[c.rod] || {}), rotation: rig.aim(pose, c.rod, c.dirR, pB) };
      }
    }
    return pose;
  };

  const timing = (name) => {
    const c = extra.clips?.[name];
    if (!c) throw new Error(`rig-map.json missing clip "${name}"`);
    const { length, loop, ...fields } = c;
    return { name, length, loop, extras: fields };
  };

  const moved = (n, off) => {
    const r = rig.rest(n).translation;
    return [r[0] + off[0], r[1] + off[1], r[2] + off[2]];
  };
  const turned = (n, axis, deg) => quat.mul(rig.rest(n).rotation, quat.axis(axis, deg));
  const scaled = (n, s) => {
    const r = rig.rest(n).scale;
    const sv = Array.isArray(s) ? s : [s, s, s];
    return [r[0] * sv[0], r[1] * sv[1], r[2] * sv[2]];
  };

  const setLids = (pose, upperShut, lowerShut = upperShut) => {
    for (const e of eyes) {
      if (upperShut !== 0) pose[e.upper_lid] = { rotation: turned(e.upper_lid, e.lid_axis, e.upper_shut_deg * upperShut) };
      if (lowerShut !== 0) pose[e.lower_lid] = { rotation: turned(e.lower_lid, e.lid_axis, e.lower_shut_deg * lowerShut) };
    }
    return pose;
  };

  const setJaws = (pose, closeDeg) => {
    // Positive closeDeg closes tips together; negative opens jaws wide
    pose[jawFront] = { rotation: turned(jawFront, [1, 0, 0], closeDeg) };
    pose[jawBack] = { rotation: turned(jawBack, [1, 0, 0], -closeDeg) };
  };

  const blinkEnv = (t, t0) => {
    const u = t - t0;
    if (u <= 0 || u >= 0.30) return 0;
    if (u < 0.07) return ease.inQuad(u / 0.07);
    if (u < 0.10) return 1;
    return 1 - ease.outQuad((u - 0.10) / 0.20);
  };

  // Shared fold evaluator: t in [0, foldLen], 0 = rest working body, foldLen = exact 20 cm folded block.
  const foldClip = timing('fold');
  const foldLen = foldClip.length;

  const evalFold = (t) => {
    const pose = {};
    const b = Math.max(blinkEnv(t, 0.05), blinkEnv(t, 2.26));
    if (b > 0) setLids(pose, b);

    // 1. Pincer jaws clamp shut and 3-stage arm curls tightly down over deck (0.15..1.30s)
    const uCurl = ease.smoother(t, 0.15, 1.30);
    const uArmShrink = ease.smoother(t, 0.65, 1.75);
    setJaws(pose, 16 * uCurl);
    pose[armLower] = { rotation: turned(armLower, [1, 0, 0], 46 * uCurl) };
    pose[armMid] = { rotation: turned(armMid, [1, 0, 0], 34 * uCurl) };
    pose[armFore] = { rotation: turned(armFore, [1, 0, 0], 40 * uCurl) };
    pose[wrist] = { rotation: turned(wrist, [1, 0, 0], -25 * uCurl) };
    pose[turret] = {
      translation: v3.lerp(rig.rest(turret).translation, [0, -0.02, 0.0], uArmShrink),
      scale: scaled(turret, ease.lerp(1.0, 0.50, uArmShrink)),
    };

    // 2. Chassis shrinks neatly into cube core (0.75..1.90s)
    const uCh = ease.smoother(t, 0.75, 1.90);
    pose[chassis] = {
      translation: v3.lerp(rig.rest(chassis).translation, [0, 0.0, 0.0], uCh),
      scale: scaled(chassis, ease.lerp(1.0, 0.22, uCh)),
    };

    // 3. All 4 spoked wheels fold inward under deck and tuck deeply inside cube (0.65..1.85s)
    const uWh = ease.smoother(t, 0.65, 1.80);
    const uWhTuck = ease.smoother(t, 0.85, 1.92);
    const tuckWheel = (w, tx, tz, rollDir) => {
      pose[w] = {
        translation: v3.lerp(rig.rest(w).translation, [tx, 0.0, tz], uWhTuck),
        rotation: turned(w, [0, 0, 1], rollDir * 82 * uWh),
        scale: scaled(w, ease.lerp(1.0, 0.22, uWhTuck)),
      };
    };
    tuckWheel(wheelFL, 0.024, 0.024, 1);
    tuckWheel(wheelFR, -0.024, 0.024, -1);
    tuckWheel(wheelBL, 0.024, -0.024, 1);
    tuckWheel(wheelBR, -0.024, -0.024, -1);

    // 4. Cowl squares off (block 0 -> 1) and settles to floor while mounts track rigidly (1.15..2.30s)
    const uBlk = ease.smoother(t, 1.15, 2.30);
    const lift = 0.016 * ease.bump(t, 0.65, 1.75);
    if (lift > 1e-6) pose[cowl] = { translation: moved(cowl, [0, lift, 0]) };
    pose[shell] = { weights: morphWeights(uBlk) };

    for (const mn of mountNames) {
      const target = foldMounts[mn];
      const r = rig.rest(mn);
      pose[mn] = {
        translation: v3.lerp(r.translation, target.translation, uBlk),
        rotation: quat.slerp(r.rotation, target.rotation, uBlk),
      };
    }

    // 5. Gentle settle thud at end of fold
    const s = ease.bump(t, 2.25, 2.48);
    if (s > 1e-6) pose[body] = { scale: [1 + 0.015 * s, 1 - 0.024 * s, 1 + 0.015 * s] };

    return solveCyls(pose);
  };

  // --- 1. idle (3.6s loop): bright, happy, alert cart bounce, perked chin, turret curiosity scan & playful pincer clap
  const idle = timing('idle');
  idle.fn = (t) => {
    const p = t / idle.length;
    const bob = 0.0040 * (1 - Math.cos(TAU * 2 * p)) * 0.5;
    const pitch = -1.5 + 1.3 * Math.sin(TAU * 2 * p);
    const roll = 2.0 * Math.sin(TAU * p);
    const snap = -14 * ease.bump(t, 1.35, 1.72) + 14 * ease.bump(t, 1.72, 2.06)
      - 10 * ease.bump(t, 2.18, 2.48) + 12 * ease.bump(t, 2.48, 2.78);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(pitch, 0, roll) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(pitch, 0, roll) },
      [turret]: { rotation: turned(turret, [0, 1, 0], 16 * Math.sin(TAU * p)) },
      [armLower]: { rotation: turned(armLower, [1, 0, 0], 4.0 * Math.sin(TAU * p + 0.4)) },
      [armMid]: { rotation: turned(armMid, [1, 0, 0], -5.0 * Math.sin(TAU * p + 0.4)) },
      [armFore]: { rotation: turned(armFore, [1, 0, 0], 3.5 * Math.sin(TAU * p + 0.8)) },
    };
    setJaws(pose, snap);
    return solveCyls(pose);
  };

  // --- 2. drive (1.0s loop): 4 wheels turn 360°, differential gear 720°, lively arm inertia
  const drive = timing('drive');
  drive.fn = (t) => {
    const p = t / drive.length;
    const bob = 0.0032 * Math.sin(TAU * 2 * p);
    const sway = 1.5 * Math.sin(TAU * p);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(1.4, 0, sway) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(1.4, 0, sway) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [armLower]: { rotation: turned(armLower, [1, 0, 0], -4 + 2.5 * Math.cos(TAU * 2 * p)) },
      [armMid]: { rotation: turned(armMid, [1, 0, 0], 4 - 2.5 * Math.cos(TAU * 2 * p)) },
      [wrist]: { rotation: turned(wrist, [1, 0, 0], 5 * Math.sin(TAU * 2 * p - 0.6)) },
    };
    setJaws(pose, 4 * Math.sin(TAU * p));
    return solveCyls(pose);
  };

  // --- 3 & 4. turn.left / turn.right (1.2s loop): differential tank steer, turret leads turn
  const makeTurn = (name, dir) => {
    const c = timing(name);
    c.fn = (t) => {
      const p = t / c.length;
      const bob = 0.002 * Math.sin(TAU * 2 * p);
      const pose = {
        [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [0, 0, 1], -3.0 * dir) },
        [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: turned(cowl, [0, 0, 1], -3.0 * dir) },
        [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], -360 * dir * p) },
        [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], -360 * dir * p) },
        [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * dir * p) },
        [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * dir * p) },
        [gear]: { rotation: turned(gear, [1, 0, 0], 360 * p) },
        [turret]: { rotation: turned(turret, [0, 1, 0], 20 * dir) },
      };
      return solveCyls(pose);
    };
    return c;
  };
  const turnLeft = makeTurn('turn.left', 1);
  const turnRight = makeTurn('turn.right', -1);

  // --- 5. follow (0.6s loop): eager brisk scurry following the child, jaws snapping happily
  const follow = timing('follow');
  follow.fn = (t) => {
    const p = t / follow.length;
    const bob = 0.0045 * Math.sin(TAU * 2 * p);
    const lean = 3.0 + 1.4 * Math.sin(TAU * 2 * p - 0.5);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(lean, 0, 2.0 * Math.sin(TAU * p)) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(lean, 0, 2.0 * Math.sin(TAU * p)) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [armLower]: { rotation: turned(armLower, [1, 0, 0], 5 + 3 * Math.sin(TAU * 2 * p - 0.5)) },
      [armMid]: { rotation: turned(armMid, [1, 0, 0], -6 - 3 * Math.sin(TAU * 2 * p - 0.8)) },
    };
    setJaws(pose, -6 + 10 * Math.sin(TAU * p));
    return solveCyls(pose);
  };

  // --- 6. hold (1.0s loop): dead still for counting
  const hold = timing('hold');
  hold.fn = () => ({});

  // --- 7 & 8. fold / unfold
  foldClip.fn = evalFold;
  const unfoldClip = timing('unfold');
  unfoldClip.fn = (t) => evalFold(foldLen * (1 - t / unfoldClip.length));

  // --- 9 & 10. clasp / unclasp
  const blockBase = () => evalFold(foldLen);
  const claspClip = timing('clasp');
  claspClip.fn = (t) => {
    const pose = blockBase();
    const u = ease.smoother(t, 0.12, 0.88);
    pose[hookL] = { rotation: turned(hookL, axisL, openDeg * u) };
    pose[hookR] = { rotation: turned(hookR, axisR, openDeg * u) };
    return pose;
  };
  const unclaspClip = timing('unclasp');
  unclaspClip.fn = (t) => {
    const pose = blockBase();
    const u = 1 - ease.smoother(t, 0.12, 0.88);
    pose[hookL] = { rotation: turned(hookL, axisL, openDeg * u) };
    pose[hookR] = { rotation: turned(hookR, axisR, openDeg * u) };
    return pose;
  };

  // --- 11. lap (0.4s loop): fast zippy bead-wheel sprint, arm tucked forward
  const lap = timing('lap');
  lap.fn = (t) => {
    const p = t / lap.length;
    const bob = 0.004 * Math.sin(TAU * 2 * p);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [1, 0, 0], 4.2) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: turned(cowl, [1, 0, 0], 4.2) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [armLower]: { rotation: turned(armLower, [1, 0, 0], 14) },
      [armMid]: { rotation: turned(armMid, [1, 0, 0], -8) },
    };
    setJaws(pose, 14);
    return solveCyls(pose);
  };

  // --- 12. happy (1.8s once): two joyful hops + high cheering arm + double pincer clap!
  const happy = timing('happy');
  happy.fn = (t) => {
    const pose = {};
    const hop1 = ease.bump(t, 0.18, 0.70);
    const hop2 = ease.bump(t, 0.86, 1.38);
    const airY = 0.040 * hop1 + 0.032 * hop2;
    const pitchBody = -12 * hop1 - 10 * hop2 + 4 * ease.bump(t, 0.04, 0.20) + 4 * ease.bump(t, 0.68, 0.88);
    const yawBody = 9 * Math.sin(TAU * ease.remap(t, 0.18, 1.45)) * ease.bump(t, 0.15, 1.55);
    pose[body] = {
      translation: moved(body, [0, airY, 0]),
      rotation: quat.euler(pitchBody, yawBody, 0),
    };
    const cheer = ease.bump(t, 0.14, 1.58);
    pose[turret] = { rotation: turned(turret, [0, 1, 0], 18 * Math.sin(TAU * 1.5 * ease.remap(t, 0.20, 1.48)) * cheer) };
    pose[armLower] = { rotation: turned(armLower, [1, 0, 0], -16 * cheer) };
    pose[armMid] = { rotation: turned(armMid, [1, 0, 0], -18 * cheer) };
    pose[armFore] = { rotation: turned(armFore, [1, 0, 0], -22 * cheer) };
    // Double cheerful pincer clap!
    const clap = -24 * ease.bump(t, 0.22, 0.45) + 18 * ease.bump(t, 0.44, 0.68)
      - 24 * ease.bump(t, 0.78, 1.02) + 18 * ease.bump(t, 1.00, 1.30);
    setJaws(pose, clap);
    const smile = ease.bump(t, 0.14, 1.60);
    if (smile > 0) setLids(pose, 0.15 * smile, 0.55 * smile);
    return solveCyls(pose);
  };

  // --- 13. grip (2.8s once): signature skill — reach forward & down, open wide, clamp tight, hoist proudly, return
  const grip = timing('grip');
  grip.fn = (t) => {
    const pose = {};
    // Phase 1 (0.0..0.85s): reach forward & down, open jaws wide
    // Phase 2 (0.85..1.20s): crisp hydraulic clamp shut with chassis recoil dip
    // Phase 3 (1.20..2.15s): hoist gripped object proudly up and tilt slightly left to inspect
    // Phase 4 (2.15..2.80s): set down & return cleanly to rest
    const uReach = ease.smoother(t, 0.08, 0.78) * (1 - ease.smoother(t, 1.18, 1.85));
    const uLift = ease.smoother(t, 1.15, 1.80) * (1 - ease.smoother(t, 2.20, 2.75));
    const clampDip = -0.008 * ease.bump(t, 0.85, 1.20);
    const pitchCh = 4.0 * uReach - 4.5 * uLift;

    pose[chassis] = {
      translation: moved(chassis, [0, clampDip, 0]),
      rotation: turned(chassis, [1, 0, 0], pitchCh),
    };
    pose[cowl] = {
      translation: moved(cowl, [0, clampDip, 0]),
      rotation: turned(cowl, [1, 0, 0], pitchCh),
    };

    pose[turret] = { rotation: turned(turret, [0, 1, 0], 14 * ease.bump(t, 1.35, 2.35)) };
    pose[armLower] = { rotation: turned(armLower, [1, 0, 0], 24 * uReach - 18 * uLift) };
    pose[armMid] = { rotation: turned(armMid, [1, 0, 0], 16 * uReach - 14 * uLift) };
    pose[armFore] = { rotation: turned(armFore, [1, 0, 0], -18 * uReach - 10 * uLift) };
    pose[wrist] = { rotation: turned(wrist, [1, 0, 0], -14 * uReach + 24 * uLift) };

    // Jaws open wide on approach (-28°), snap firmly shut at 0.88..1.05s (+18°), hold through lift, release cleanly at end
    let jawDeg = 0;
    if (t < 0.82) jawDeg = -28 * ease.smoother(t, 0.12, 0.70);
    else if (t < 1.06) jawDeg = ease.lerp(-28, 18, ease.smoother(t, 0.82, 1.04));
    else if (t < 2.25) jawDeg = 18;
    else jawDeg = ease.lerp(18, 0, ease.smoother(t, 2.25, 2.72));
    setJaws(pose, jawDeg);

    // Focused slight squint while clamping
    const focus = 0.24 * ease.bump(t, 0.72, 1.85);
    if (focus > 0) setLids(pose, focus, focus * 0.5);
    pose[gear] = { rotation: turned(gear, [1, 0, 0], 240 * ease.smoother(t, 0.15, 2.55)) };
    return solveCyls(pose);
  };

  // --- 14. blink (0.30s once)
  const blink = timing('blink');
  blink.fn = (t) => setLids({}, blinkEnv(t, 0.0));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [
      idle, drive, turnLeft, turnRight, follow, hold,
      foldClip, unfoldClip, claspClip, unclaspClip,
      lap, happy, grip, blink,
    ],
  };
}
