// gearling.08 paddle boat: all clips are sampled as code at 30 fps by write_clips.mjs.
// Root gearling.08 and eye.L/R are deliberately never keyed. The engine owns travel and eye aim.

import { ease, quat } from './lib.mjs';

const TAU = 2 * Math.PI;

export function makeClips(rig, extra) {
  if (!extra) throw new Error('boat.mjs needs rig-map.json: add --rig engine-tests/gearlings/models/boat/rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`the boat rig has no node "${name}"`);
    return name;
  };
  const root = need(extra.root);
  const body = need('body');
  const cowl = need('cowl');
  const paddles = [need('paddle.L'), need('paddle.R')];
  const propeller = need('propeller');
  const rudder = need('rudder');
  const eyes = [extra.eyes.L, extra.eyes.R];
  for (const eye of eyes) [eye.joint, eye.upper_lid, eye.lower_lid].forEach(need);
  const hooks = [need(extra.clasp.hooks.L), need(extra.clasp.hooks.R)];
  const block = extra.morphs?.block;
  if (!block) throw new Error('the rig map has no morphs.block');
  const shell = need(block.mesh);
  const targets = 1 + Math.max(...Object.values(extra.morphs).filter((m) => m.mesh === shell).map((m) => m.index));
  const weights = (w) => Array.from({ length: targets }, (_, k) => (k === block.index ? w : 0));
  if (!extra.fold?.mounts || !extra.fold?.parts) throw new Error('the rig map needs fold.mounts and fold.parts');
  for (const name of [...Object.keys(extra.fold.mounts), ...Object.keys(extra.fold.parts)]) need(name);

  const timing = (name) => {
    const c = extra.clips?.[name];
    if (!c) throw new Error(`the rig map has no clip "${name}"`);
    const { length, loop, ...fields } = c;
    return { name, length, loop, extras: fields };
  };
  const moved = (name, offset) => {
    const r = rig.rest(name).translation;
    return [r[0] + offset[0], r[1] + offset[1], r[2] + offset[2]];
  };
  const turned = (name, axis, degrees) => quat.mul(rig.rest(name).rotation, quat.axis(axis, degrees));
  const lids = (pose, shut) => {
    for (const eye of eyes) {
      pose[eye.upper_lid] = { rotation: turned(eye.upper_lid, eye.lid_axis, eye.upper_shut_deg * shut) };
      pose[eye.lower_lid] = { rotation: turned(eye.lower_lid, eye.lid_axis, eye.lower_shut_deg * shut) };
    }
    return pose;
  };
  const bob = (pose, phase, height = 0.002, roll = 0.6, pitch = 0.0) => {
    pose[body] = {
      translation: moved(body, [0, height * Math.sin(TAU * 2 * phase), 0]),
      rotation: quat.mul(turned(body, [0, 0, 1], roll * Math.sin(TAU * phase)),
                         turned(body, [1, 0, 0], pitch * Math.sin(TAU * phase))),
    };
    return pose;
  };
  const wheels = (pose, leftDegrees, rightDegrees) => {
    pose[paddles[0]] = { rotation: turned(paddles[0], [1, 0, 0], leftDegrees) };
    pose[paddles[1]] = { rotation: turned(paddles[1], [1, 0, 0], rightDegrees) };
    return pose;
  };

  const idle = timing('idle');
  idle.fn = (t) => {
    const phase = t / idle.length;
    const pose = bob({}, phase, 0.0015, 0.55, 0.25);
    pose[cowl] = {
      translation: moved(cowl, [0, 0.0012 * Math.sin(TAU * phase), 0]),
      rotation: turned(cowl, [0, 0, 1], 0.35 * Math.sin(TAU * phase)),
    };
    return lids(pose, 0.55 * ease.bump(t, 0.42 * idle.length, 0.52 * idle.length));
  };

  const drive = timing('drive');
  drive.fn = (t) => {
    const phase = t / drive.length;
    const pose = bob({}, phase, 0.0010, 0.30, 0.20);
    pose[propeller] = { rotation: turned(propeller, [0, 0, -1], 360 * phase) };
    return wheels(pose, 360 * phase, 360 * phase);
  };

  const makeTurn = (name, sign) => {
    const clip = timing(name);
    clip.fn = (t) => {
      const phase = t / clip.length;
      const pose = { [rudder]: { rotation: turned(rudder, [0, 1, 0], sign * 22) } };
      return wheels(pose, -sign * 360 * phase, sign * 360 * phase);
    };
    return clip;
  };
  const turnLeft = makeTurn('turn.left', 1);
  const turnRight = makeTurn('turn.right', -1);

  const follow = timing('follow');
  follow.fn = (t) => {
    const phase = t / follow.length;
    const pose = bob({}, phase, 0.0014, 0.45, 0.15);
    pose[rudder] = { rotation: turned(rudder, [0, 1, 0], 5 * Math.sin(TAU * phase)) };
    return wheels(pose, 360 * phase, 360 * phase);
  };

  const hold = timing('hold');
  hold.fn = () => ({});

  const fold = timing('fold');
  const foldPose = (t) => {
    const shrink = ease.smoother(t, 0.15, 1.25);
    const tuck = ease.smoother(t, 0.75, 2.15);
    const w = ease.smoother(t, 1.55, 3.55);
    const pose = { [shell]: { weights: weights(w) } };
    for (const [name, target] of Object.entries(extra.fold.parts)) {
      const rest = rig.rest(name);
      const scale = 1 + (target.scale[0] - 1) * shrink;
      pose[name] = {
        translation: ease.lerp(rest.translation, target.translation, tuck),
        scale: rest.scale.map((s) => s * scale),
      };
    }
    for (const [name, target] of Object.entries(extra.fold.mounts)) {
      const rest = rig.rest(name);
      pose[name] = {
        translation: ease.lerp(rest.translation, target.translation, w),
        rotation: quat.slerp(rest.rotation, target.rotation ?? [0, 0, 0, 1], w),
      };
    }
    const settle = Math.sin(Math.PI * tuck);
    wheels(pose, 35 * settle, -35 * settle);
    pose[rudder] = { rotation: turned(rudder, [0, 1, 0], -24 * settle) };
    const shut = ease.bump(t, 0.0, 0.45) + 0.65 * ease.bump(t, 3.50, fold.length);
    return lids(pose, shut);
  };
  fold.fn = foldPose;

  const unfold = timing('unfold');
  unfold.fn = (t) => foldPose(fold.length * (1 - t / unfold.length));

  const clasp = timing('clasp');
  clasp.fn = (t) => {
    const pose = foldPose(fold.length);
    const angle = extra.clasp.open_deg * ease.smoother(t, 0, clasp.length);
    for (const hook of hooks) pose[hook] = { rotation: turned(hook, extra.clasp.hook_axis[hook.endsWith('.L') ? 'L' : 'R'], angle) };
    return pose;
  };
  const unclasp = timing('unclasp');
  unclasp.fn = (t) => {
    const pose = foldPose(fold.length);
    const angle = extra.clasp.open_deg * (1 - ease.smoother(t, 0, unclasp.length));
    for (const hook of hooks) pose[hook] = { rotation: turned(hook, extra.clasp.hook_axis[hook.endsWith('.L') ? 'L' : 'R'], angle) };
    return pose;
  };

  const lap = timing('lap');
  lap.fn = (t) => {
    const phase = t / lap.length;
    const pose = bob({}, phase, 0.0018, 0.55, 0.35);
    pose[propeller] = { rotation: turned(propeller, [0, 0, -1], 720 * phase) };
    return wheels(pose, 360 * phase, 360 * phase);
  };

  const happy = timing('happy');
  happy.fn = (t) => {
    const phase = t / happy.length;
    const pose = bob({}, phase, 0.004, 1.4, 0.7);
    pose[propeller] = { rotation: turned(propeller, [0, 0, -1], 720 * phase) };
    pose[rudder] = { rotation: turned(rudder, [0, 1, 0], 14 * Math.sin(TAU * 2 * phase)) };
    wheels(pose, 8 * Math.sin(TAU * phase), -8 * Math.sin(TAU * phase));
    return lids(pose, 0.18 + 0.10 * Math.sin(TAU * phase));
  };

  const swim = timing('swim');
  swim.fn = (t) => {
    const phase = t / swim.length;
    const stroke = phase - 0.55 * Math.sin(TAU * phase) / TAU;
    const pose = {
      [body]: {
        translation: moved(body, [0, 0.0035 * Math.sin(TAU * phase - Math.PI / 2), 0]),
        rotation: quat.mul(turned(body, [0, 0, 1], 0.8 * Math.sin(TAU * phase)),
                           turned(body, [1, 0, 0], -1.4 * Math.sin(TAU * phase))),
      },
      [cowl]: { rotation: turned(cowl, [1, 0, 0], -1.0 * Math.sin(TAU * phase)) },
      [propeller]: { rotation: turned(propeller, [0, 0, -1], 1440 * phase) },
      [rudder]: { rotation: turned(rudder, [0, 1, 0], 4 * Math.sin(TAU * phase)) },
    };
    return wheels(pose, 360 * stroke, 360 * stroke);
  };

  const blink = timing('blink');
  blink.fn = (t) => lids({}, ease.bump(t, 0, blink.length));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [idle, drive, turnLeft, turnRight, follow, hold, fold, unfold, clasp, unclasp, lap, happy, swim, blink],
  };
}
