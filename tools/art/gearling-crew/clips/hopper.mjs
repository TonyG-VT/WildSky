// gearling.05 hopper: planted four-leg gait, attached coil springs and the shared block fold.
// Every animated mesh point remains rigid on one joint; springs use their own aimed axial-scale joints.

import { ease, quat, v3 } from './lib.mjs';

const TAU = 2 * Math.PI;
const IDENT = [0, 0, 0, 1];
const UP = [0, 1, 0];
const WORKING_CLIPS = new Set(['idle', 'drive', 'turn.left', 'turn.right', 'follow', 'hold', 'lap', 'happy', 'jump', 'blink']);
const TARGETS = new WeakMap();

export function makeClips(rig, extra) {
  if (!extra) throw new Error('hopper.mjs needs rig-map.json: add --rig RIG-MAP.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`the hopper rig has no node "${name}"`);
    return name;
  };
  const root = need(extra.root);
  const body = need('body');
  const chassis = need('chassis');
  const cowl = need('cowl');
  const shell = need(extra.morphs.block.mesh);
  const eyes = [extra.eyes.L, extra.eyes.R];
  for (const e of eyes) [e.joint, e.upper_lid, e.lower_lid, e.mount].forEach(need);
  for (const l of extra.legs) [l.swivel, l.hip, l.knee, l.foot, l.spring].forEach(need);
  const mounts = extra.fold?.mounts;
  if (!mounts) throw new Error('the hopper rig map needs extra.fold.mounts');

  const timing = (name) => {
    const c = extra.clips?.[name];
    if (!c) throw new Error(`the hopper rig map has no clip "${name}"`);
    const { length, loop, ...fields } = c;
    return { name, length, loop, extras: fields };
  };
  const moved = (name, offset) => {
    const r = rig.rest(name).translation;
    return [r[0] + offset[0], r[1] + offset[1], r[2] + offset[2]];
  };
  const turned = (name, axis, degrees) => quat.mul(rig.rest(name).rotation, quat.axis(axis, degrees));
  const bodyRest = rig.rest(body).translation;
  const restTargets = Object.fromEntries(extra.legs.map((l) => [l.name, rig.point(null, l.foot)]));

  const records = extra.legs.map((l, index) => {
    const H = rig.point(null, l.hip);
    const K = rig.point(null, l.knee);
    const A = rig.point(null, l.foot);
    const r1 = v3.sub(K, H);
    const r2 = v3.sub(A, K);
    const e1 = v3.norm(r1);
    const axis = v3.norm(v3.cross(r1, r2));
    const e2 = v3.norm(v3.cross(axis, e1));
    const radial = v3.norm([r1[0], 0, r1[2]]);
    const delta = Math.atan2(v3.dot(r2, e2), v3.dot(r2, e1));
    return {
      ...l, index, H, A, r1, r2, e1, e2, axis, radial, delta,
      L1: v3.len(r1), L2: v3.len(r2),
      Hbody: rig.toLocal(null, body, H),
      elbowSign: delta < 0 ? -1 : 1,
      sx: Math.sign(A[0]), sz: Math.sign(A[2]),
      phase: (l.name === 'fl' || l.name === 'br') ? 0 : 0.5,
    };
  });

  function solveLeg(rec, pose, target) {
    const targetBody = rig.toLocal(pose, body, target);
    const d = v3.sub(targetBody, rec.Hbody);
    let planar = [d[0], 0, d[2]];
    if (v3.len(planar) < 1e-9) planar = rec.radial;
    let planeNormal = v3.norm(v3.cross(UP, v3.norm(planar)));
    if (v3.dot(planeNormal, rec.axis) < 0) planeNormal = v3.mul(planeNormal, -1);
    const swivel = quat.fromTo(rec.axis, planeNormal);
    const local = quat.rotate(quat.inv(swivel), d);
    const x = v3.dot(local, rec.e1);
    const y = v3.dot(local, rec.e2);
    const distance = Math.max(1e-8, Math.hypot(x, y));
    const theta = Math.atan2(y, x);
    const c2 = ease.clamp((distance * distance - rec.L1 * rec.L1 - rec.L2 * rec.L2) / (2 * rec.L1 * rec.L2), -1, 1);
    const lowerAngle = rec.elbowSign * Math.acos(c2);
    const beta = lowerAngle - rec.delta;
    const alpha = theta - Math.atan2(rec.L2 * Math.sin(lowerAngle), rec.L1 + rec.L2 * Math.cos(lowerAngle));
    pose[rec.swivel] = { rotation: swivel };
    pose[rec.hip] = { rotation: quat.axis(rec.axis, alpha * 180 / Math.PI) };
    pose[rec.knee] = { rotation: quat.axis(rec.axis, beta * 180 / Math.PI) };
    pose[rec.foot] = { rotation: quat.inv(rig.rotation(pose, rec.knee)) };
  }

  function solveSpring(rec, pose) {
    const topWorld = rig.point(pose, rec.hip, rec.spring_top_local);
    const bottomWorld = rig.point(pose, rec.knee, rec.spring_bottom_local);
    const top = rig.toLocal(pose, body, topWorld);
    const bottom = rig.toLocal(pose, body, bottomWorld);
    const direction = v3.sub(top, bottom);
    const length = Math.max(1e-8, v3.len(direction));
    pose[rec.spring] = {
      translation: bottom,
      rotation: quat.fromTo(UP, direction),
      scale: [1, length / rec.spring_rest_length_m, 1],
    };
  }

  function solveWorking(pose, targets = restTargets) {
    TARGETS.set(pose, targets);
    for (const rec of records) solveLeg(rec, pose, targets[rec.name]);
    for (const rec of records) solveSpring(rec, pose);
    return pose;
  }

  function bodyPose(dy = 0, rotation = IDENT, cowlRotation = IDENT) {
    const pose = {
      [body]: { translation: moved(body, [0, dy, 0]), rotation },
    };
    if (quat.angle(cowlRotation, IDENT) > 1e-10) pose[cowl] = { rotation: cowlRotation };
    return pose;
  }

  function lids(pose, shut) {
    for (const e of eyes) {
      pose[e.upper_lid] = { rotation: turned(e.upper_lid, e.lid_axis, e.upper_shut_deg * shut) };
      pose[e.lower_lid] = { rotation: turned(e.lower_lid, e.lid_axis, e.lower_shut_deg * shut) };
    }
    return pose;
  }

  function stepTarget(rec, phase, stride, lift, direction) {
    const p = ((phase % 1) + 1) % 1;
    const stance = 0.62;
    const rest = restTargets[rec.name];
    let along;
    let height = 0;
    if (p < stance) {
      along = 0.5 - p / stance;
    } else {
      const u = (p - stance) / (1 - stance);
      along = -0.5 + ease.smoother(u, 0, 1);
      height = lift * Math.sin(Math.PI * u) ** 2;
    }
    return [
      rest[0] + direction[0] * stride * along,
      rest[1] + height,
      rest[2] + direction[2] * stride * along,
    ];
  }

  function gait(name, stride, lift, bob, turn = 0) {
    const clip = timing(name);
    clip.fn = (rawT) => {
      const t = clip.loop && rawT === clip.length ? 0 : rawT;
      const phase = t / clip.length;
      const wave = Math.sin(TAU * phase);
      const dy = bob * (0.5 - 0.5 * Math.cos(2 * TAU * phase));
      const rotation = quat.euler(1.2 * wave, turn * 8 * wave, (turn ? 1.0 : 1.8) * Math.sin(2 * TAU * phase));
      const cowlRotation = quat.euler(-1.5 * wave, turn * 2.5 * wave, -1.2 * wave);
      const pose = bodyPose(dy, rotation, cowlRotation);
      const targets = {};
      for (const rec of records) {
        const direction = turn ? v3.norm([rec.A[2], 0, -rec.A[0]]) : [0, 0, 1];
        targets[rec.name] = stepTarget(rec, phase + rec.phase, stride, lift,
          turn ? v3.mul(direction, turn) : direction);
      }
      return solveWorking(pose, targets);
    };
    return clip;
  }

  const idle = timing('idle');
  idle.fn = (rawT) => {
    const t = rawT === idle.length ? 0 : rawT;
    const p = t / idle.length;
    const dy = 0.003 * Math.sin(TAU * p) + 0.0012 * Math.sin(2 * TAU * p);
    const pose = bodyPose(dy, quat.euler(0.4 * Math.sin(TAU * p), 0, 0.6 * Math.sin(TAU * p)),
      quat.euler(1.0 * Math.sin(TAU * p), 0, 0));
    solveWorking(pose);
    return lids(pose, 0.16 * ease.bump(t, 0.85, 1.15));
  };

  const drive = gait('drive', 0.030, 0.018, 0.002);
  const left = gait('turn.left', 0.038, 0.020, 0.004, 1);
  const right = gait('turn.right', 0.038, 0.020, 0.004, -1);
  const follow = gait('follow', 0.026, 0.024, 0.005);
  const lap = gait('lap', 0.026, 0.022, 0.004);

  const hold = timing('hold');
  hold.fn = () => ({});

  const happy = timing('happy');
  happy.fn = (rawT) => {
    const t = rawT === happy.length ? 0 : rawT;
    const p = t / happy.length;
    const bounce = 0.5 - 0.5 * Math.cos(2 * TAU * p);
    const pose = bodyPose(0.006 * bounce,
      quat.euler(-2.0 * bounce, 0, 2.2 * Math.sin(TAU * p)),
      quat.euler(-3.0 * bounce, 4.0 * Math.sin(TAU * p), 2.0 * Math.sin(TAU * p)));
    return solveWorking(pose);
  };

  const jump = timing('jump');
  jump.fn = (t) => {
    let dy = 0;
    let footLift = 0;
    let pitch = 0;
    if (t < 0.40) {
      const u = ease.smoother(t, 0, 0.40);
      dy = -0.055 * u;
      pitch = -7 * u;
    } else if (t < 0.52) {
      const u = ease.smoother(t, 0.40, 0.52);
      dy = -0.055 + 0.061 * u;
      pitch = -7 + 14 * u;
    } else if (t < 1.08) {
      const u = (t - 0.52) / 0.56;
      const arc = Math.sin(Math.PI * u);
      dy = 0.006 * (1 - u) + 0.170 * arc;
      footLift = 0.215 * arc;
      pitch = 7 * (1 - u) - 3 * arc;
    } else if (t < 1.30) {
      const u = ease.smoother(t, 1.08, 1.30);
      dy = -0.045 * u;
      pitch = 5 * u;
    } else {
      const u = ease.smoother(t, 1.30, jump.length);
      dy = -0.045 * (1 - u) + 0.004 * Math.sin(Math.PI * u);
      pitch = 5 * (1 - u);
    }
    const pose = bodyPose(dy, quat.euler(pitch, 0, 0), quat.euler(-0.35 * pitch, 0, 0));
    const targets = Object.fromEntries(records.map((rec) => [rec.name,
      [restTargets[rec.name][0], restTargets[rec.name][1] + footLift, restTargets[rec.name][2]]]));
    return solveWorking(pose, targets);
  };

  const blink = timing('blink');
  blink.fn = (t) => lids({}, ease.bump(t, 0.025, blink.length - 0.025));

  const fold = timing('fold');
  function foldPose(t) {
    const w = ease.smoother(t, 1.15, 2.15);
    const pose = bodyPose(-0.018 * ease.bump(t, 0, 0.55));
    pose[shell] = { weights: [w] };

    for (const rec of records) {
      const curl = ease.smoother(t, 0.20 + rec.index * 0.03, 1.00 + rec.index * 0.03)
        * (1 - ease.smoother(t, 1.10, 1.70));
      const shrink = ease.smoother(t, 0.72, 1.70);
      const blockHip = [rec.sx * 0.045, 0.105, rec.sz * 0.035];
      pose[rec.swivel] = { rotation: quat.axis(UP, rec.sx * 10 * curl) };
      pose[rec.hip] = {
        translation: ease.lerp(rig.rest(rec.hip).translation, v3.sub(blockHip, rec.H), shrink),
        rotation: quat.axis(rec.axis, 58 * curl),
        scale: [1, 1, 1].map((s) => s + (0.02 - s) * shrink),
      };
      pose[rec.knee] = { rotation: quat.axis(rec.axis, -96 * curl) };
      pose[rec.foot] = { rotation: quat.axis(rec.axis, 32 * curl) };
    }

    const shrinkChassis = ease.smoother(t, 0.76, 1.70);
    pose[chassis] = {
      translation: ease.lerp(rig.rest(chassis).translation, v3.sub([0, 0.1, 0], bodyRest), shrinkChassis),
      scale: [1, 1, 1].map((s) => s + (0.02 - s) * shrinkChassis),
    };
    for (const rec of records) {
      solveSpring(rec, pose);
      const shrink = ease.smoother(t, 0.72, 1.70);
      const current = pose[rec.spring];
      const blockSpring = v3.sub([rec.sx * 0.035, 0.09, rec.sz * 0.025], bodyRest);
      pose[rec.spring] = {
        translation: ease.lerp(current.translation, blockSpring, shrink),
        rotation: quat.slerp(current.rotation, IDENT, shrink),
        scale: ease.lerp(current.scale, [0.02, 0.02, 0.02], shrink),
      };
    }
    for (const [name, target] of Object.entries(mounts)) {
      const rest = rig.rest(name);
      pose[name] = {
        translation: ease.lerp(rest.translation, target.translation, w),
        rotation: quat.slerp(rest.rotation, target.rotation ?? IDENT, w),
      };
    }
    return lids(pose, ease.bump(t, 0.04, 0.36));
  }
  fold.fn = foldPose;

  const unfold = timing('unfold');
  unfold.fn = (t) => {
    if (t === unfold.length) return {};
    return foldPose(fold.length * (1 - t / unfold.length));
  };

  function blockWithHooks(open) {
    const pose = foldPose(fold.length);
    for (const side of ['L', 'R']) {
      const hook = extra.clasp.hooks[side];
      pose[hook] = { rotation: turned(hook, extra.clasp.hook_axis[side], extra.clasp.open_deg * open) };
    }
    return pose;
  }

  const clasp = timing('clasp');
  clasp.fn = (t) => blockWithHooks(ease.smoother(t, 0.05, 0.65));
  const unclasp = timing('unclasp');
  unclasp.fn = (t) => blockWithHooks(1 - ease.smoother(t, 0.05, 0.65));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [idle, drive, left, right, follow, hold, fold, unfold, clasp, unclasp, lap, happy, jump, blink],
  };
}

export function auditClips(rig, extra) {
  const spec = makeClips(rig, extra);
  let maxSpringMm = 0;
  let maxFootLevelDeg = 0;
  let maxTargetMm = 0;
  let minFootY = Infinity;
  let maxStationaryFootMm = 0;
  let frames = 0;
  const byClip = {};
  for (const clip of spec.clips) {
    let clipTargetMm = 0;
    const n = Math.round(clip.length * 30);
    for (let i = 0; i <= n; i++) {
      const pose = clip.fn(clip.length * i / n);
      frames++;
      if (!WORKING_CLIPS.has(clip.name)) continue;
      const targets = TARGETS.get(pose);
      for (const rec of extra.legs) {
        const top = rig.point(pose, rec.hip, rec.spring_top_local);
        const bottom = rig.point(pose, rec.knee, rec.spring_bottom_local);
        const springTop = rig.point(pose, rec.spring, [0, rec.spring_rest_length_m, 0]);
        const springBottom = rig.point(pose, rec.spring, [0, 0, 0]);
        maxSpringMm = Math.max(maxSpringMm, 1000 * v3.dist(top, springTop), 1000 * v3.dist(bottom, springBottom));
        maxFootLevelDeg = Math.max(maxFootLevelDeg, quat.angle(rig.rotation(pose, rec.foot), IDENT));
        const foot = rig.point(pose, rec.foot);
        const target = targets?.[rec.name] ?? rig.point(null, rec.foot);
        clipTargetMm = Math.max(clipTargetMm, 1000 * v3.dist(foot, target));
        maxTargetMm = Math.max(maxTargetMm, 1000 * v3.dist(foot, target));
        minFootY = Math.min(minFootY, foot[1]);
        if (clip.name === 'idle' || clip.name === 'happy') {
          maxStationaryFootMm = Math.max(maxStationaryFootMm, 1000 * v3.dist(foot, rig.point(null, rec.foot)));
        }
      }
    }
    byClip[clip.name] = clipTargetMm;
  }
  const unfold = spec.clips.find((c) => c.name === 'unfold');
  const unfoldEnd = unfold.fn(unfold.length);
  const hold = spec.clips.find((c) => c.name === 'hold');
  const fold = spec.clips.find((c) => c.name === 'fold');
  const foldEnd = fold.fn(fold.length);
  const hookNames = new Set(Object.values(extra.clasp.hooks));
  let hooksOnly = true;
  let blockOne = true;
  for (const name of ['clasp', 'unclasp']) {
    const clip = spec.clips.find((c) => c.name === name);
    const first = clip.fn(0);
    for (let i = 0; i <= Math.round(clip.length * 30); i++) {
      const pose = clip.fn(clip.length * i / Math.round(clip.length * 30));
      blockOne = blockOne && pose[extra.morphs.block.mesh].weights[extra.morphs.block.index] === 1;
      for (const node of rig.names) {
        if (hookNames.has(node)) continue;
        hooksOnly = hooksOnly && JSON.stringify(rig.local(first, node)) === JSON.stringify(rig.local(pose, node));
      }
    }
  }
  return {
    clips: spec.clips.map((c) => c.name), sampled_frames: frames,
    max_spring_attachment_error_mm: maxSpringMm,
    max_foot_target_error_mm: maxTargetMm,
    foot_target_error_mm_by_clip: byClip,
    max_foot_level_error_deg: maxFootLevelDeg,
    minimum_working_foot_pivot_y_m: minFootY,
    max_idle_happy_foot_drift_mm: maxStationaryFootMm,
    unfold_end_is_empty_rest_pose: Object.keys(unfoldEnd).length === 0,
    hold_is_empty_rest_pose_at_all_frames: [0, 0.25, 0.5].every((t) => Object.keys(hold.fn(t)).length === 0),
    fold_end_block_weight: foldEnd[extra.morphs.block.mesh].weights[extra.morphs.block.index],
    fold_end_max_leg_chassis_scale: Math.max(foldEnd.chassis.scale[0], ...extra.legs.map((l) => foldEnd[l.hip].scale[0])),
    rig_clip_table_matches: spec.clips.every((c) => c.length === extra.clips[c.name].length
      && c.loop === extra.clips[c.name].loop
      && c.extras.starts_in === extra.clips[c.name].starts_in
      && c.extras.ends_in === extra.clips[c.name].ends_in),
    eye_joints_unkeyed: spec.noKeys.includes(extra.eyes.L.joint) && spec.noKeys.includes(extra.eyes.R.joint),
    root_unkeyed: spec.noKeys.includes(extra.root),
    block_hook_clips_only_hooks_move: hooksOnly,
    block_hook_clips_block_weight_one: blockOne,
  };
}
