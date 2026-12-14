// finish-test.mjs: two test clips for crew_finish's test body (tools/art/gearling-crew/test_body.py), used to
// prove that a file crew_finish wrote takes clips and goes through the web copy with them. `spin` turns every
// wheel.* joint one whole turn about its own X axis (a loop); `fold` takes the shell's block morph from 0 to 1
// (not a loop). Test amounts picked to hit write_clips' rules; they are not any Gearling's clips.
//
//   node tools/art/gearling-crew/write_clips.mjs OUT/testbody.plain.glb \
//     tools/art/gearling-crew/clips/finish-test.mjs OUT/testbody.clips.glb --rig OUT/rig-map.json
//
// Node and morph names come from the rig map crew_finish wrote beside the file (root, morphs.block), so the
// same module works on the full and the lite copy.

import { ease, quat } from './lib.mjs';

export function makeClips(rig, extra) {
  if (!extra) throw new Error('finish-test.mjs needs the rig map: add --rig OUT/rig-map.json');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`the rig has no node "${name}"`);
    return name;
  };
  const root = need(extra.root);
  const wheels = rig.names.filter((n) => n.startsWith('wheel.'));
  if (wheels.length === 0) throw new Error('the rig has no wheel.* nodes');
  const block = extra.morphs?.block;
  if (!block) throw new Error('the rig map has no morphs.block');
  const shell = need(block.mesh);
  // The shell's morph target count: one more than the highest index the map names on that mesh.
  const targets = 1 + Math.max(...Object.values(extra.morphs).filter((m) => m.mesh === shell).map((m) => m.index));
  const weights = (w) => Array.from({ length: targets }, (_, k) => (k === block.index ? w : 0));
  const turned = (n, axis, deg) => quat.mul(rig.rest(n).rotation, quat.axis(axis, deg));

  // spin: a loop, one second. Every wheel makes one whole turn about X (360 degrees: a whole turn closes).
  const spin = { name: 'spin', length: 1.0, loop: true };
  spin.fn = (t) => Object.fromEntries(wheels.map((w) => [w, { rotation: turned(w, [1, 0, 0], (360 * t) / spin.length) }]));

  // fold: not a loop, 0.8 seconds (24 frames at 30 fps). The block weight eases from 0 to 1 and ends folded.
  const fold = { name: 'fold', length: 0.8, loop: false };
  fold.fn = (t) => ({ [shell]: { weights: weights(ease.smooth(t, 0, fold.length)) } });

  return { noKeys: [root], clips: [spin, fold] };
}
