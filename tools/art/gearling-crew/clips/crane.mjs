// clips/crane.mjs: all 14 procedural clips for Body 10 (the Crane, gearling.10, slug 'crane').
//
// Sampled at 30 fps by tools/art/gearling-crew/write_clips.mjs using rig-map.json as `extra`.
// glTF axes: +Y up, facing +Z, +X is the Gearling's own left.
// Positive rotation about +X rolls wheels forward and pitches booms forward (+Y -> +Z).
// Positive rotation about +Y slews upper house & cowl toward the Gearling's left (+X).
// Positive rotation about +Z lifts outrigger.L upward off the ground (negative lifts outrigger.R).

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;

export function makeClips(rig, extra) {
  if (!extra) throw new Error('clips/crane.mjs needs --rig rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`crane rig missing node "${name}"`);
    return name;
  };

  const root = need(extra.root);
  const body = need('body');
  const chassis = need('chassis');
  const gear = need('gear');
  const outL = need('outrigger.L');
  const footL = need('foot.L');
  const outR = need('outrigger.R');
  const footR = need('foot.R');
  const house = need('house');
  const winch = need('winch');
  const cableRear = need('cable.rear');
  const boomLower = need('boom.lower');
  const boomUpper = need('boom.upper');
  const pulleyTip = need('pulley.tip');
  const hookPivot = need('hook.pivot');
  const cableDrop = need('cable.drop');
  const hookBlock = need('hook.block');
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

  const dropLen = extra.crane?.drop_len_m ?? 0.160;

  // Rear cable aims cleanly from elbow pulley top (cable.rear) straight onto winch drum front-top tangent
  const winchTopWorld0 = v3.add(rig.point({}, winch), [0, 0.044, 0.012]);
  const winchTopInHouse = rig.toLocal({}, house, winchTopWorld0);
  const rearDir0 = v3.norm(v3.sub(winchTopWorld0, rig.point({}, cableRear)));

  const solveRearCable = (pose) => {
    const target = rig.point(pose, house, winchTopInHouse);
    const origin = rig.point(pose, cableRear);
    if (v3.dist(origin, target) > 1e-4) {
      pose[cableRear] = { ...(pose[cableRear] || {}), rotation: rig.aim(pose, cableRear, rearDir0, target) };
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

  const setOutriggers = (pose, liftDeg) => {
    if (Math.abs(liftDeg) < 1e-6) return;
    pose[outL] = { rotation: turned(outL, [0, 0, 1], liftDeg) };
    pose[footL] = { rotation: turned(footL, [0, 0, 1], -liftDeg) };
    pose[outR] = { rotation: turned(outR, [0, 0, 1], -liftDeg) };
    pose[footR] = { rotation: turned(footR, [0, 0, 1], liftDeg) };
  };

  const setHook = (pose, boomSumDeg, dropScale, swayDeg = 0) => {
    pose[hookPivot] = { rotation: turned(hookPivot, [1, 0, 0], -boomSumDeg + swayDeg) };
    pose[cableDrop] = { scale: [1, dropScale, 1] };
    pose[hookBlock] = { translation: moved(hookBlock, [0, -dropLen * (dropScale - 1), 0]) };
  };

  const blinkEnv = (t, t0) => {
    const u = t - t0;
    if (u <= 0 || u >= 0.30) return 0;
    if (u < 0.07) return ease.inQuad(u / 0.07);
    if (u < 0.10) return 1;
    return 1 - ease.outQuad((u - 0.10) / 0.20);
  };

  // Shared fold evaluator: t in [0, foldLen], 0 = working crane, foldLen = exact 20 cm folded block.
  const foldClip = timing('fold');
  const foldLen = foldClip.length;

  const evalFold = (t) => {
    if (t <= 1e-6) return {};
    const pose = {};
    const b = Math.max(blinkEnv(t, 0.05), blinkEnv(t, 2.26));
    if (b > 0) setLids(pose, b);

    // 1. Hoist hook tight up, retract side outriggers, fold 2-stage lattice boom down tight (0.15..1.35s)
    const uHoist = ease.smoother(t, 0.12, 0.85);
    const uBoom = ease.smoother(t, 0.22, 1.35);
    const uOut = ease.smoother(t, 0.15, 0.95);
    const uHouseShrink = ease.smoother(t, 0.65, 1.75);

    const aLow = 58 * uBoom;
    const aUp = 112 * uBoom;
    const dropS = ease.lerp(1.0, 0.28, uHoist);
    pose[boomLower] = { rotation: turned(boomLower, [1, 0, 0], aLow) };
    pose[boomUpper] = { rotation: turned(boomUpper, [1, 0, 0], aUp) };
    pose[winch] = { rotation: turned(winch, [1, 0, 0], 420 * uHoist) };
    pose[pulleyTip] = { rotation: turned(pulleyTip, [1, 0, 0], -360 * uHoist) };
    setHook(pose, aLow + aUp, dropS, 0);
    setOutriggers(pose, 66 * uOut);

    pose[house] = {
      translation: v3.lerp(rig.rest(house).translation, [0, -0.02, 0.0], uHouseShrink),
      scale: scaled(house, ease.lerp(1.0, 0.24, uHouseShrink)),
    };

    // 2. Chassis shrinks deeply inside the 20 cm cube (0.75..1.90s)
    const uCh = ease.smoother(t, 0.75, 1.90);
    pose[chassis] = {
      translation: v3.lerp(rig.rest(chassis).translation, [0, 0.0, 0.0], uCh),
      scale: scaled(chassis, ease.lerp(1.0, 0.18, uCh)),
    };

    // 3. All 4 spoked wheels fold inward under chassis and tuck into cube center (0.65..1.85s)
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

    // 4. Cowl squares off (block 0 -> 1) and sits on floor while mounts track rigidly (1.15..2.30s)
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

    const s = ease.bump(t, 2.25, 2.48);
    if (s > 1e-6) pose[body] = { scale: [1 + 0.015 * s, 1 - 0.024 * s, 1 + 0.015 * s] };

    return solveRearCable(pose);
  };

  // --- 1. idle (3.6s loop): cheerful braced stance (outriggers down), curious turntable look, buoyant lift & hook sway
  const idle = timing('idle');
  idle.fn = (t) => {
    const p = t / idle.length;
    const bob = 0.0038 * (1 - Math.cos(TAU * 2 * p)) * 0.5;
    const pitch = -2.2 + 1.1 * Math.sin(TAU * 2 * p);
    const slew = 14 * Math.sin(TAU * p);
    const aLow = 2.4 * Math.sin(TAU * 2 * p);
    const aUp = -3.2 * Math.sin(TAU * 2 * p + 0.3);
    const sway = 5.0 * Math.sin(TAU * p - 0.7);
    const pose = {
      [house]: { translation: moved(house, [0, bob, 0]), rotation: quat.euler(pitch, slew, 0) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(pitch, slew, 0) },
      [boomLower]: { rotation: turned(boomLower, [1, 0, 0], aLow) },
      [boomUpper]: { rotation: turned(boomUpper, [1, 0, 0], aUp) },
    };
    setHook(pose, aLow + aUp + pitch, 1.0, sway);
    return solveRearCable(pose);
  };

  // --- 2. drive (1.0s loop): outriggers retracted clear, 4 wheels turn 360°, hook tucked & swinging gently
  const drive = timing('drive');
  drive.fn = (t) => {
    const p = t / drive.length;
    const bob = 0.0028 * Math.sin(TAU * 2 * p);
    const sway = 1.4 * Math.sin(TAU * p);
    const aLow = -4 + 1.5 * Math.cos(TAU * 2 * p);
    const aUp = 4 - 1.5 * Math.cos(TAU * 2 * p);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(1.2, 0, sway) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(1.2, 0, sway) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [boomLower]: { rotation: turned(boomLower, [1, 0, 0], aLow) },
      [boomUpper]: { rotation: turned(boomUpper, [1, 0, 0], aUp) },
    };
    setOutriggers(pose, 48);
    setHook(pose, aLow + aUp + 1.2, 0.72, 6 * Math.sin(TAU * p - 0.5));
    return solveRearCable(pose);
  };

  // --- 3 & 4. turn.left / turn.right (1.2s loop): outriggers retracted, differential wheels, house leads turn
  const makeTurn = (name, dir) => {
    const c = timing(name);
    c.fn = (t) => {
      const p = t / c.length;
      const bob = 0.002 * Math.sin(TAU * 2 * p);
      const pose = {
        [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [0, 0, 1], -2.8 * dir) },
        [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(0, 14 * dir, -2.8 * dir) },
        [house]: { rotation: turned(house, [0, 1, 0], 14 * dir) },
        [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], -360 * dir * p) },
        [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], -360 * dir * p) },
        [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * dir * p) },
        [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * dir * p) },
        [gear]: { rotation: turned(gear, [1, 0, 0], 360 * p) },
      };
      setOutriggers(pose, 48);
      setHook(pose, 0, 0.72, 5 * Math.sin(TAU * p));
      return solveRearCable(pose);
    };
    return c;
  };
  const turnLeft = makeTurn('turn.left', 1);
  const turnRight = makeTurn('turn.right', -1);

  // --- 5. follow (0.6s loop): brisk travel with retracted outriggers & hoisted hook
  const follow = timing('follow');
  follow.fn = (t) => {
    const p = t / follow.length;
    const bob = 0.004 * Math.sin(TAU * 2 * p);
    const lean = 2.6 + 1.2 * Math.sin(TAU * 2 * p - 0.5);
    const aLow = -6 + 2 * Math.sin(TAU * 2 * p);
    const aUp = 8 - 2 * Math.sin(TAU * 2 * p);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: quat.euler(lean, 0, 1.8 * Math.sin(TAU * p)) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: quat.euler(lean, 0, 1.8 * Math.sin(TAU * p)) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [boomLower]: { rotation: turned(boomLower, [1, 0, 0], aLow) },
      [boomUpper]: { rotation: turned(boomUpper, [1, 0, 0], aUp) },
    };
    setOutriggers(pose, 52);
    setHook(pose, aLow + aUp + lean, 0.65, 8 * Math.sin(TAU * p - 0.4));
    return solveRearCable(pose);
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

  // --- 11. lap (0.4s loop): fast bead-wheel sprint, outriggers high, hook hoisted tight
  const lap = timing('lap');
  lap.fn = (t) => {
    const p = t / lap.length;
    const bob = 0.0038 * Math.sin(TAU * 2 * p);
    const pose = {
      [chassis]: { translation: moved(chassis, [0, bob, 0]), rotation: turned(chassis, [1, 0, 0], 3.8) },
      [cowl]: { translation: moved(cowl, [0, bob, 0]), rotation: turned(cowl, [1, 0, 0], 3.8) },
      [wheelFL]: { rotation: turned(wheelFL, [1, 0, 0], 360 * p) },
      [wheelFR]: { rotation: turned(wheelFR, [1, 0, 0], 360 * p) },
      [wheelBL]: { rotation: turned(wheelBL, [1, 0, 0], 360 * p) },
      [wheelBR]: { rotation: turned(wheelBR, [1, 0, 0], 360 * p) },
      [gear]: { rotation: turned(gear, [1, 0, 0], 720 * p) },
      [boomLower]: { rotation: turned(boomLower, [1, 0, 0], -8) },
      [boomUpper]: { rotation: turned(boomUpper, [1, 0, 0], 10) },
    };
    setOutriggers(pose, 55);
    setHook(pose, 5.8, 0.52, -10);
    return solveRearCable(pose);
  };

  // --- 12. happy (1.8s once): joyful hops (outriggers flick up during hop), proud boom cheer & hook dance!
  const happy = timing('happy');
  happy.fn = (t) => {
    const pose = {};
    const hop1 = ease.bump(t, 0.18, 0.70);
    const hop2 = ease.bump(t, 0.86, 1.38);
    const airY = 0.036 * hop1 + 0.028 * hop2;
    const pitchBody = -10 * hop1 - 8 * hop2 + 3.5 * ease.bump(t, 0.04, 0.20) + 3.5 * ease.bump(t, 0.68, 0.88);
    const slew = 16 * Math.sin(TAU * 1.5 * ease.remap(t, 0.18, 1.50)) * ease.bump(t, 0.14, 1.60);
    pose[body] = {
      translation: moved(body, [0, airY, 0]),
      rotation: turned(body, [1, 0, 0], pitchBody),
    };
    pose[house] = { rotation: turned(house, [0, 1, 0], slew) };
    pose[cowl] = { rotation: turned(cowl, [0, 1, 0], slew) };
    const aLow = -10 * (hop1 + hop2 * 0.8);
    const aUp = -14 * (hop1 + hop2 * 0.8);
    pose[boomLower] = { rotation: turned(boomLower, [1, 0, 0], aLow) };
    pose[boomUpper] = { rotation: turned(boomUpper, [1, 0, 0], aUp) };
    setOutriggers(pose, 32 * Math.max(hop1, hop2));
    setHook(pose, aLow + aUp + pitchBody, 1.0 - 0.22 * ease.bump(t, 0.20, 1.45),
      14 * Math.sin(TAU * 2 * ease.remap(t, 0.18, 1.60)) * ease.bump(t, 0.15, 1.72));
    pose[winch] = { rotation: turned(winch, [1, 0, 0], 180 * ease.bump(t, 0.20, 1.45)) };
    const smile = ease.bump(t, 0.14, 1.60);
    if (smile > 0) setLids(pose, 0.15 * smile, 0.55 * smile);
    return solveRearCable(pose);
  };

  // --- 13. lift (3.0s once): signature skill — brace outriggers, lower hook, catch, heavy hoist, slew & return
  const lift = timing('lift');
  lift.fn = (t) => {
    const pose = {};
    // Phase 1 (0.0..0.95s): lower boom slightly & unspool winch so hook drops smoothly near floor
    // Phase 2 (0.95..1.95s): winch winds up with weighty tilt, boom elevates, drop cable hoists load high
    // Phase 3 (1.65..2.45s): house + cowl slew +26° left to swing heavy load cleanly
    // Phase 4 (2.45..3.00s): return cleanly to rest
    let dropS = 1.0;
    let winchDeg = 0;
    if (t < 0.90) {
      const u = ease.smoother(t, 0.10, 0.85);
      dropS = ease.lerp(1.0, 1.62, u);
      winchDeg = -520 * u;
    } else if (t < 1.15) {
      dropS = 1.62;
      winchDeg = -520;
    } else if (t < 2.15) {
      const u = ease.smoother(t, 1.15, 1.98);
      dropS = ease.lerp(1.62, 0.62, u);
      winchDeg = ease.lerp(-520, 320, u);
    } else {
      const u = ease.smoother(t, 2.25, 2.92);
      dropS = ease.lerp(0.62, 1.0, u);
      winchDeg = ease.lerp(320, 0, u);
    }

    const aLow = 6 * ease.bump(t, 0.10, 1.18) - 10 * ease.bump(t, 1.20, 2.75);
    const aUp = 8 * ease.bump(t, 0.12, 1.18) - 12 * ease.bump(t, 1.20, 2.75);
    const slew = 26 * ease.smoother(t, 1.55, 2.15) * (1 - ease.smoother(t, 2.38, 2.95));
    const strainDip = -0.006 * ease.bump(t, 1.12, 1.55);
    const strainPitch = 2.6 * ease.bump(t, 1.12, 1.65);

    pose[chassis] = {
      translation: moved(chassis, [0, strainDip, 0]),
      rotation: turned(chassis, [1, 0, 0], strainPitch),
    };
    pose[house] = { rotation: turned(house, [0, 1, 0], slew) };
    pose[cowl] = {
      translation: moved(cowl, [0, strainDip, 0]),
      rotation: quat.euler(strainPitch, slew, 0),
    };
    pose[boomLower] = { rotation: turned(boomLower, [1, 0, 0], aLow) };
    pose[boomUpper] = { rotation: turned(boomUpper, [1, 0, 0], aUp) };
    pose[winch] = { rotation: turned(winch, [1, 0, 0], winchDeg) };
    pose[pulleyTip] = { rotation: turned(pulleyTip, [1, 0, 0], -winchDeg * 0.85) };

    const sway = 6.5 * Math.sin(TAU * 1.5 * ease.remap(t, 1.10, 2.90)) * ease.bump(t, 1.05, 2.95);
    setHook(pose, aLow + aUp + strainPitch, dropS, sway);

    // Focused determined squint during heavy hoist
    const focus = 0.25 * ease.bump(t, 1.05, 2.10);
    if (focus > 0) setLids(pose, focus, focus * 0.5);

    return solveRearCable(pose);
  };

  // --- 14. blink (0.30s once)
  const blink = timing('blink');
  blink.fn = (t) => setLids({}, blinkEnv(t, 0.0));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [
      idle, drive, turnLeft, turnRight, follow, hold,
      foldClip, unfoldClip, claspClip, unclaspClip,
      lap, happy, lift, blink,
    ],
  };
}
