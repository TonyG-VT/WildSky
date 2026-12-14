// standin-test.mjs: test clips for the Gearling stand-in (engine-tests/gearlings/models/standin/),
// used by write_clips.mjs --selftest to exercise every rule on a real skinned file. The motions are
// test amounts picked to hit the rules (a loop with a bob and a lid move, a loop with whole turns,
// a scale and a morph target going 0 to 1 and back); they are not any Gearling's clips.
//
//   node tools/art/gearling-crew/write_clips.mjs engine-tests/gearlings/models/standin/standin.plain.glb \
//     tools/art/gearling-crew/clips/standin-test.mjs OUT.glb \
//     --rig engine-tests/gearlings/models/standin/rig-map.json
//
// Lengths, loops and the other clip fields (ground_speed_mps, starts_in, ends_in) come from the rig
// map's clips table, so the file and the map agree. Node names come from the rig map too.

import { ease, quat } from './lib.mjs';

const TAU = 2 * Math.PI;

export function makeClips(rig, extra) {
  if (!extra) throw new Error('standin-test.mjs needs the stand-in rig map: add --rig engine-tests/gearlings/models/standin/rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`the rig has no node "${name}"`);
    return name;
  };
  const root = need(extra.root);
  const eyes = [extra.eyes.L, extra.eyes.R];
  for (const e of eyes) [e.joint, e.upper_lid, e.lower_lid].forEach(need);
  const block = extra.morphs.block;
  const shell = need(block.mesh);
  // The shell's morph target count: one more than the highest index the map names on that mesh.
  const targets = 1 + Math.max(...Object.values(extra.morphs).filter((m) => m.mesh === shell).map((m) => m.index));
  const weights = (w) => Array.from({ length: targets }, (_, k) => (k === block.index ? w : 0));

  const timing = (name) => {
    const c = extra.clips?.[name];
    if (!c) throw new Error(`the rig map has no clip "${name}"`);
    const { length, loop, ...fields } = c;
    return { name, length, loop, extras: fields };
  };

  const mounts = [need('eye-mount.L'), need('eye-mount.R')];
  const pads = rig.names.filter((n) => n.startsWith('pad.'));
  if (pads.length === 0) throw new Error('the rig has no pad.* nodes');
  const shrink = [...mounts, need('boom'), ...pads];
  const body = need('body');
  const cowl = need('cowl');
  const boom = need('boom');

  // Rest plus an offset; rest turned about an axis in the node's own frame.
  const moved = (n, off) => {
    const r = rig.rest(n).translation;
    return [r[0] + off[0], r[1] + off[1], r[2] + off[2]];
  };
  const turned = (n, axis, deg) => quat.mul(rig.rest(n).rotation, quat.axis(axis, deg));

  // Both eyes' lids: 0 open (rest), 1 shut.
  const lids = (pose, shut) => {
    for (const e of eyes) {
      pose[e.upper_lid] = { rotation: turned(e.upper_lid, e.lid_axis, e.upper_shut_deg * shut) };
      pose[e.lower_lid] = { rotation: turned(e.lower_lid, e.lid_axis, e.lower_shut_deg * shut) };
    }
    return pose;
  };

  // idle: a loop. The body bobs twice a cycle, the cowl and the eye mounts sway once, and the lids
  // half close and open again between 40% and 50% of the loop.
  const idle = timing('idle');
  idle.fn = (t) => {
    const phase = t / idle.length;
    const pose = {
      [body]: { translation: moved(body, [0, 0.004 * Math.sin(TAU * 2 * phase), 0]) },
      [cowl]: { rotation: turned(cowl, [1, 0, 0], 2 * Math.sin(TAU * phase)) },
      [mounts[0]]: { rotation: turned(mounts[0], [0, 1, 0], 3 * Math.sin(TAU * phase)) },
      [mounts[1]]: { rotation: turned(mounts[1], [0, 1, 0], -3 * Math.sin(TAU * phase)) },
    };
    return lids(pose, 0.5 * ease.bump(t, 0.4 * idle.length, 0.5 * idle.length));
  };

  // drive: a loop. Every pad makes one whole turn about X per loop (360 degrees, so the loop
  // closes on a whole turn), the body bobs and the boom sways.
  const drive = timing('drive');
  drive.fn = (t) => {
    const phase = t / drive.length;
    const pose = {
      [body]: { translation: moved(body, [0, 0.002 * Math.sin(TAU * 2 * phase), 0]) },
      [boom]: { rotation: turned(boom, [0, 1, 0], 2 * Math.sin(TAU * phase)) },
    };
    for (const p of pads) pose[p] = { rotation: turned(p, [1, 0, 0], 360 * phase) };
    return pose;
  };

  // fold: the lids shut, then the mounts, boom and pads shrink to 40%, then the shell's block
  // target goes 0 to 1. Ends folded.
  const fold = timing('fold');
  const foldPose = (t) => {
    const s = 1 - 0.6 * ease.smoother(t, 0.4, 1.4);
    const pose = lids({}, ease.smooth(t, 0, 0.4));
    for (const n of shrink) pose[n] = { scale: rig.rest(n).scale.map((x) => x * s) };
    pose[shell] = { weights: weights(ease.smooth(t, 1.0, 2.4)) };
    return pose;
  };
  fold.fn = foldPose;

  // unfold: fold played backwards, at unfold's own length.
  const unfold = timing('unfold');
  unfold.fn = (t) => foldPose(fold.length * (1 - t / unfold.length));

  return { noKeys: [root, eyes[0].joint, eyes[1].joint], clips: [idle, drive, fold, unfold] };
}
