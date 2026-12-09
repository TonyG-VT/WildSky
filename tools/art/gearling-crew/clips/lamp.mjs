// clips/lamp.mjs: all 14 procedural clips for Body 4 (the Lamp Carrier, gearling.04, slug 'lamp').
//
// Sampled at 30 fps by tools/art/gearling-crew/write_clips.mjs using rig-map.json as `extra`.
// glTF axes: +Y up, facing +Z, +X is the Gearling's own left.
// Positive rotation about +X rolls wheels forward and pitches noses/lamps downward.
// Positive rotation about +Y steers/swivels toward the Gearling's left (+X).

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;

export function makeClips(rig, extra) {
  if (!extra) throw new Error('clips/lamp.mjs needs --rig rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`lamp rig missing node "${name}"`);
    return name;
  };

  const root = need(extra.root);
  const body = need('body');
  const chassis = need('chassis');
  const gear = need('gear');
  const mastBase = need('mast.base');
  const mastYaw = need('mast.yaw');
  const mastPole = need('mast.pole');
  const lampPitch = need('lamp.pitch');
  const fork = need('fork');
  const wheelF = need('wheel.f');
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

  // Asymmetric natural blink shape over [t0, t0 + 0.30]: fast shut (0.07s), brief hold (0.03s), gentler open (0.20s)
  const blinkEnv = (t, t0) => {
    const u = t - t0;
    if (u <= 0 || u >= 0.30) return 0;
    if (u < 0.07) return ease.inQuad(u / 0.07);
    if (u < 0.10) return 1;
    return 1 - ease.outQuad((u - 0.10) / 0.20);
  };

  // Shared fold pose evaluator: t in [0, foldLen], 0 = rest working body, foldLen = 20 cm folded block.
  const foldClip = timing('fold');
  const foldLen = foldClip.length;

  const evalFold = (t) => {
    const pose = {};
    // 1. Settle & early blink (0..0.35s) + settle blink at end (2.28..2.58s)
    const b = Math.max(blinkEnv(t, 0.05), blinkEnv(t, 2.26));
    if (b > 0) setLids(pose, b);

    // 2. Searchlight pitches level & mast folds forward-down into cowl cavity (0.20..1.35s)
    const uMast = ease.smoother(t, 0.20, 1.35);
    const uMastShrink = ease.smoother(t, 0.55, 1.65);
    pose[mastYaw] = { rotation: turned(mastYaw, [0, 1, 0], 0) };
    pose[lampPitch] = { rotation: turned(lampPitch, [1, 0, 0], -22 * uMast) };
    pose[mastPole] = {
      rotation: turned(mastPole, [1, 0, 0], 112 * uMast),
      scale: scaled(mastPole, ease.lerp(1.0, 0.36, uMastShrink)),
    };
    pose[mastBase] = {
      translation: v3.lerp(rig.rest(mastBase).translation, [0, -0.02, 0.01], uMastShrink),
    };

    // 3. Chassis lowers into block core & shrinks cleanly inside cube (0.75..1.85s)
    const uCh = ease.smoother(t, 0.75, 1.85);
    const chRest = rig.rest(chassis).translation;
    pose[chassis] = {
      translation: v3.lerp(chRest, [0, 0.0, 0.0], uCh),
      scale: scaled(chassis, ease.lerp(1.0, 0.20, uCh)),
    };

    // 4. Wheels & front fork swing inward under skirt and retract neatly into cube center (0.65..1.80s)
    const uWh = ease.smoother(t, 0.65, 1.80);
    const uWhTuck = ease.smoother(t, 0.85, 1.90);
    pose[fork] = {
      translation: v3.lerp(rig.rest(fork).translation, [0, 0.0, 0.0], uWhTuck),
      rotation: turned(fork, [1, 0, 0], -78 * uWh),
      scale: scaled(fork, ease.lerp(1.0, 0.22, uWhTuck)),
    };
    pose[wheelBL] = {
      translation: v3.lerp(rig.rest(wheelBL).translation, [0.024, 0.0, 0.0], uWhTuck),
      rotation: turned(wheelBL, [0, 0, 1], 82 * uWh),
      scale: scaled(wheelBL, ease.lerp(1.0, 0.22, uWhTuck)),
    };
    pose[wheelBR] = {
      translation: v3.lerp(rig.rest(wheelBR).translation, [-0.024, 0.0, 0.0], uWhTuck),
      rotation: turned(wheelBR, [0, 0, 1], -82 * uWh),
      scale: scaled(wheelBR, ease.lerp(1.0, 0.22, uWhTuck)),
    };

    // 5. Cowl lifts slightly while wheels tuck, then squares off (block 0 -> 1) and sits on floor (1.15..2.30s)
    const uBlk = ease.smoother(t, 1.15, 2.30);
    const lift = 0.018 * ease.bump(t, 0.65, 1.75);
    if (lift > 1e-6) pose[cowl] = { translation: moved(cowl, [0, lift, 0]) };
    pose[shell] = { weights: morphWeights(uBlk) };

    // 6. Fitting mounts glide rigidly in lockstep with block morph weight
    for (const mn of mountNames) {
      const target = foldMounts[mn];
      const r = rig.rest(mn);
      pose[mn] = {
        translation: v3.lerp(r.translation, target.translation, uBlk),
        rotation: quat.slerp(r.rotation, target.rotation, uBlk),
      };
    }

    // 7. Gentle block settle thud on floor (2.25..2.50s -> 0 at 2.60s)
    const settleY = -0.0025 * ease.bump(t, 2.25, 2.48);
    if (Math.abs(settleY) > 1e-6) {
      pose[body] = { scale: [1 + 0.015 * ease.bump(t, 2.25, 2.48), 1 - 0.025 * ease.bump(t, 2.25, 2.48), 1 + 0.015 * ease.bump(t, 2.25, 2.48)] };
    }
    return pose;
  };

  // --- 1. idle (3.6s loop): bright, happy, alert scout breath, perked chin, curious searchlight sweep
  const idle = timing('idle');
  idle.fn = (t) => {
    const p = t / idle.length;
    const bob = 0.0044 * (1 - Math.cos(TAU * 2 * p)) * 0.5;
    const pitch = -2.4 + 1.2 * Math.sin(TAU * 2 * p);
    const roll = 2.2 * Math.sin(TAU * p);
    const scanYaw = 28 * Math.sin(TAU * p);
    const scanPitch = -6 + 5 * Math.sin(TAU * 2 * p + 0.6);
    return {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(pitch, 0, roll) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(pitch, 0, roll) },
      [mastYaw]: { rotation: turned(mastYaw, [0, 1, 0], scanYaw) },
      [lampPitch]: { rotation: turned(lampPitch, [1, 0, 0], scanPitch) },
      [fork]: { rotation: turned(fork, [0, 1, 0], 5 * Math.sin(TAU * p)) },
    };
  };

  // --- 2. drive (1.0s loop): smooth steady roll, exact full wheel turns, gentle searchlight tracking
  const drive = timing('drive');
  drive.fn = (t) => {
    const p = t / drive.length;
    const bob = 0.003 * Math.sin(TAU * 2 * p);
    const sway = 1.6 * Math.sin(TAU * p);
    return {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(1.2, 0, sway) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(1.2, 0, sway) },
      [wheelF]: { rotation: turned(wheelF, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [mastYaw]: { rotation: turned(mastYaw, [0, 1, 0], 7 * Math.sin(TAU * p)) },
      [lampPitch]: { rotation: turned(lampPitch, [1, 0, 0], 5 + 2.5 * Math.cos(TAU * 2 * p)) },
    };
  };

  // --- 3 & 4. turn.left / turn.right (1.2s loop): front fork steers into turn, differential rear wheels
  const makeTurn = (name, dir) => {
    const c = timing(name);
    c.fn = (t) => {
      const p = t / c.length;
      const bob = 0.002 * Math.sin(TAU * 2 * p);
      return {
        [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [0, 0, 1], -3.5 * dir) },
        [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: turned(cowl, [0, 0, 1], -3.5 * dir) },
        [fork]: { rotation: turned(fork, [0, 1, 0], 24 * dir) },
        [wheelF]: { rotation: turned(wheelF, [1, 0, 0], 360 * p) },
        [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], -360 * dir * p) },
        [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * dir * p) },
        [gear]: { rotation: turned(gear, [1, 0, 0], 360 * p) },
        [mastYaw]: { rotation: turned(mastYaw, [0, 1, 0], 18 * dir) },
      };
    };
    return c;
  };
  const turnLeft = makeTurn('turn.left', 1);
  const turnRight = makeTurn('turn.right', -1);

  // --- 5. follow (0.6s loop): eager brisk trot following the child, lively mast bob
  const follow = timing('follow');
  follow.fn = (t) => {
    const p = t / follow.length;
    const bob = 0.005 * Math.sin(TAU * 2 * p);
    const lean = 3.2 + 1.4 * Math.sin(TAU * 2 * p - 0.5);
    return {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(lean, 0, 2.2 * Math.sin(TAU * p)) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(lean, 0, 2.2 * Math.sin(TAU * p)) },
      [wheelF]: { rotation: turned(wheelF, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [mastPole]: { rotation: turned(mastPole, [1, 0, 0], -4 * Math.sin(TAU * 2 * p - 0.8)) },
      [lampPitch]: { rotation: turned(lampPitch, [1, 0, 0], 3 + 4 * Math.sin(TAU * 2 * p - 1.1)) },
    };
  };

  // --- 6. hold (1.0s loop): dead still for counting
  const hold = timing('hold');
  hold.fn = () => ({});

  // --- 7 & 8. fold / unfold
  foldClip.fn = evalFold;
  const unfoldClip = timing('unfold');
  unfoldClip.fn = (t) => evalFold(foldLen * (1 - t / unfoldClip.length));

  // --- 9 & 10. clasp / unclasp (in block state, hooks swing out to open_deg and back)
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

  // --- 11. lap (0.4s loop): fast zippy bead-wheel sprint
  const lap = timing('lap');
  lap.fn = (t) => {
    const p = t / lap.length;
    const bob = 0.0045 * Math.sin(TAU * 2 * p);
    return {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [1, 0, 0], 4.5) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: turned(cowl, [1, 0, 0], 4.5) },
      [wheelF]: { rotation: turned(wheelF, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [mastPole]: { rotation: turned(mastPole, [1, 0, 0], -6) },
      [lampPitch]: { rotation: turned(lampPitch, [1, 0, 0], 8) },
    };
  };

  // --- 12. happy (1.8s once): joyful little wheelie hop + searchlight proud double nod
  const happy = timing('happy');
  happy.fn = (t) => {
    const pose = {};
    // Two playful hops with squash/anticipation and parabolic air arc
    const hop1 = ease.bump(t, 0.20, 0.72);
    const hop2 = ease.bump(t, 0.88, 1.40);
    const airY = 0.042 * hop1 + 0.032 * hop2;
    const pitchBody = -16 * hop1 - 12 * hop2 + 5 * ease.bump(t, 0.04, 0.22) + 4 * ease.bump(t, 0.70, 0.90);
    const yawBody = 10 * Math.sin(TAU * ease.remap(t, 0.20, 1.45)) * ease.bump(t, 0.15, 1.55);
    pose[body] = {
      translation: moved(body, [0, airY, 0]),
      rotation: quat.euler(pitchBody, yawBody, 0),
    };
    const wSpin = 180 * ease.smoother(t, 0.20, 0.72) + 180 * ease.smoother(t, 0.88, 1.40);
    pose[wheelF] = { rotation: turned(wheelF, [1, 0, 0], wSpin) };
    pose[fork] = { rotation: turned(fork, [0, 1, 0], 18 * Math.sin(TAU * 2 * ease.remap(t, 0.20, 1.40)) * ease.bump(t, 0.18, 1.45)) };
    // Searchlight tilts up cheerfully and sweeps side to side
    const lampNod = -22 * (hop1 + hop2 * 0.85) + 10 * Math.sin(TAU * 2 * ease.remap(t, 0.25, 1.50)) * ease.bump(t, 0.2, 1.6);
    const lampYaw = 28 * Math.sin(TAU * 1.5 * ease.remap(t, 0.22, 1.52)) * ease.bump(t, 0.18, 1.65);
    pose[mastYaw] = { rotation: turned(mastYaw, [0, 1, 0], lampYaw) };
    pose[lampPitch] = { rotation: turned(lampPitch, [1, 0, 0], lampNod) };
    // Happy lid crinkle (lower lids lift gently)
    const smile = ease.bump(t, 0.15, 1.60);
    if (smile > 0) setLids(pose, 0.15 * smile, 0.55 * smile);
    return pose;
  };

  // --- 13. light (2.8s once): signature skill — braces, extends mast, sweeps bright searchlight wide, locks beam ahead
  const light = timing('light');
  light.fn = (t) => {
    const pose = {};
    const brace = ease.bump(t, 0.08, 2.65);
    const extend = ease.smoother(t, 0.15, 0.55) * (1 - ease.smoother(t, 2.30, 2.75));
    const dip = -0.008 * ease.bump(t, 0.05, 0.35);
    pose[chassis] = {
      translation: moved(chassis, [0, dip, 0]),
      rotation: turned(chassis, [1, 0, 0], -2.5 * extend),
    };
    pose[cowl] = {
      translation: moved(cowl, [0, dip, 0]),
      rotation: turned(cowl, [1, 0, 0], -2.5 * extend),
    };
    // Mast stretches subtly taller and sweeps: left (-58°) -> right (+58°) -> center beam lock (0°)
    let yaw = 0;
    if (t < 0.85) yaw = -58 * ease.smoother(t, 0.25, 0.85);
    else if (t < 1.65) yaw = ease.lerp(-58, 58, ease.smoother(t, 0.85, 1.65));
    else if (t < 2.20) yaw = ease.lerp(58, 0, ease.smoother(t, 1.65, 2.20));
    const pitch = 14 * ease.smoother(t, 0.30, 0.70) * (1 - ease.smoother(t, 2.35, 2.75))
      - 8 * ease.bump(t, 1.75, 2.35);
    pose[mastPole] = { scale: scaled(mastPole, [1.0, 1.0 + 0.08 * extend, 1.0]) };
    pose[mastYaw] = { rotation: turned(mastYaw, [0, 1, 0], yaw) };
    pose[lampPitch] = { rotation: turned(lampPitch, [1, 0, 0], pitch) };
    // Focused slight squint while illuminating target
    const focus = 0.22 * ease.bump(t, 0.40, 2.35);
    if (focus > 0) setLids(pose, focus, focus * 0.5);
    // Subtle gear hum spin during light sweep
    pose[gear] = { rotation: turned(gear, [1, 0, 0], 360 * ease.smoother(t, 0.20, 2.50)) };
    return pose;
  };

  // --- 14. blink (0.30s once)
  const blink = timing('blink');
  blink.fn = (t) => setLids({}, blinkEnv(t, 0.0));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [
      idle, drive, turnLeft, turnRight, follow, hold,
      foldClip, unfoldClip, claspClip, unclaspClip,
      lap, happy, light, blink,
    ],
  };
}
