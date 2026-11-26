#!/usr/bin/env node
/**
 * Clips as code for node models (rigid parts on joints, no skeleton): each clip is a function of time that
 * returns a pose, sampled at --fps keys a second and written into a GLB as glTF node animation.
 *
 *   node sample_clips.mjs IN.glb CLIPS.mjs OUT.glb [--fps 30] [--tolerance 1e-4] [--keep] [--modules DIR]
 *                        [--max-deg 0.05] [--max-units 3e-4]
 *
 * CLIPS.mjs exports CLIPS, a list of { name, length (seconds), loop (true/false), fn(t) }, where fn(t) returns
 *   { <node name>: { rotation: [x, y, z, w], translation: [x, y, z], scale: [x, y, z] } }  (any of the three).
 * Every sample of a clip must set the same nodes and paths: a joint that one key sets and the next doesn't would
 * hold a stale value in the engine.
 *   - The last key sits exactly at the clip's length; a looping clip's last key is its pose at t = 0, so the
 *     loop join can't pop.
 *   - Quaternions are normalized and kept on one side of the sphere from key to key (no spin the long way).
 *   - Old animations are removed (--keep keeps them), then gltf-transform's resample (--tolerance) thins keys
 *     and prune drops what nothing uses. Each animation's extras get { length, loop }.
 *   - It then reads OUT.glb back and checks every channel against fn at every sample time; it prints the worst
 *     rotation (degrees) and translation/scale error and exits 1 if they pass --max-deg (0.05) or --max-units
 *     (3 x tolerance): resample may leave an error a little over its tolerance (1.3e-4 at 1e-4 in the self-test).
 * --modules: the folder that holds @gltf-transform/{core,extensions,functions} (default: fnm's global
 * node_modules on this Mac: the gltf-transform CLI's own copy, @gltf-transform/cli/node_modules).
 *
 * From: ~/ai-runs/riverheart/art/thimblings/anim/make_clips.mjs (Riverheart, 2026-11-24), made general for the
 * character-motion skill (2026-11-26): any GLB, any clips file, the read-back check added.
 */
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const argv = process.argv.slice(2);
const pos = [], opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--keep") opt.keep = true;
  else if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = argv[++i];
  else pos.push(argv[i]);
}
if (pos.length < 3) {
  console.error("usage: node sample_clips.mjs IN.glb CLIPS.mjs OUT.glb [--fps 30] [--tolerance 1e-4] [--keep] [--modules DIR]");
  process.exit(2);
}
const [inFile, clipsFile, outFile] = pos.map((p) => resolve(p));
const FPS = Number(opt.fps ?? 30);
const TOL = Number(opt.tolerance ?? 1e-4);
const MODULES = opt.modules ?? join(homedir(), ".local/share/fnm/node-versions/v22.18.0/installation/lib/node_modules/@gltf-transform/cli/node_modules");
const require = createRequire(join(MODULES, "/"));
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { resample, prune } = require("@gltf-transform/functions");
const { CLIPS } = await import(pathToFileURL(clipsFile).href);

const TYPE = { rotation: "VEC4", translation: "VEC3", scale: "VEC3" };
const norm = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };

function sample(clip) {
  const n = Math.ceil(clip.length * FPS - 1e-6);
  const times = new Float32Array(n + 1);
  const poses = [];
  for (let i = 0; i <= n; i++) {
    times[i] = Math.min(clip.length, i / FPS);
    poses.push(clip.fn(clip.loop && i === n ? 0 : Math.min(clip.length, i / FPS)));
  }
  const tracks = {};
  const shape = (p) => Object.keys(p).sort().flatMap((node) => Object.keys(p[node]).sort().map((path) => `${node}.${path}`)).join(",");
  const first = shape(poses[0]);
  poses.forEach((p, i) => {
    if (shape(p) !== first) throw new Error(`${clip.name}: key ${i} sets ${shape(p)}, key 0 sets ${first}`);
  });
  for (const node of Object.keys(poses[0])) {
    for (const path of Object.keys(poses[0][node])) {
      const size = path === "rotation" ? 4 : 3;
      const arr = new Float32Array((n + 1) * size);
      let prev = null;
      poses.forEach((p, i) => {
        let v = p[node][path];
        if (path === "rotation") {
          v = norm(v);
          if (prev && v[0] * prev[0] + v[1] * prev[1] + v[2] * prev[2] + v[3] * prev[3] < 0) v = v.map((x) => -x);
          prev = v;
        }
        arr.set(v, i * size);
      });
      tracks[`${node}.${path}`] = { node, path, arr };
    }
  }
  return { times, tracks, poses };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inFile);
const root = doc.getRoot();
const buffer = root.listBuffers()[0] ?? doc.createBuffer();
const nodeNamed = (name) => {
  const found = root.listNodes().filter((x) => x.getName() === name);
  if (found.length !== 1) throw new Error(`${found.length} nodes named ${name} in ${inFile}`);
  return found[0];
};
if (!opt.keep) for (const a of root.listAnimations()) a.dispose();
const sampled = CLIPS.map((clip) => ({ clip, ...sample(clip) }));
for (const s of sampled) {
  const anim = doc.createAnimation(s.clip.name).setExtras({ length: s.clip.length, loop: !!s.clip.loop });
  const input = doc.createAccessor(`${s.clip.name}_t`).setType("SCALAR").setArray(s.times.slice()).setBuffer(buffer);
  for (const { node, path, arr } of Object.values(s.tracks)) {
    const output = doc.createAccessor(`${s.clip.name}_${node}_${path}`).setType(TYPE[path]).setArray(arr.slice()).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
    const channel = doc.createAnimationChannel().setTargetNode(nodeNamed(node)).setTargetPath(path).setSampler(sampler);
    anim.addSampler(sampler).addChannel(channel);
  }
}
await doc.transform(resample({ tolerance: TOL }), prune({ keepLeaves: true, keepAttributes: true }));
await io.write(outFile, doc);

// Read it back and check every channel against the clip functions at every sample time.
const back = await io.read(outFile);
let worstDeg = 0, worstUnits = 0, keys = 0, raw = 0;
const slerp = (a, b, k) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map((x) => -x) : b;
  d = Math.abs(d);
  if (d > 0.9995) return norm(a.map((x, i) => x + (bb[i] - x) * k));
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((x, i) => (x * Math.sin((1 - k) * th) + bb[i] * Math.sin(k * th)) / s);
};
for (const s of sampled) {
  const anim = back.getRoot().listAnimations().find((a) => a.getName() === s.clip.name);
  if (!anim) throw new Error(`clip ${s.clip.name} missing after write`);
  for (const ch of anim.listChannels()) {
    const node = ch.getTargetNode().getName(), path = ch.getTargetPath();
    const sm = ch.getSampler(), t = sm.getInput().getArray(), v = sm.getOutput().getArray();
    const size = path === "rotation" ? 4 : 3;
    keys += t.length;
    raw += s.times.length;
    for (let i = 0; i < s.times.length; i++) {
      const at = s.times[i];
      let j = 0;
      while (j < t.length - 2 && t[j + 1] <= at) j++;
      const k = t.length < 2 ? 0 : Math.min(1, Math.max(0, (at - t[j]) / (t[j + 1] - t[j] || 1)));
      const a = Array.from(v.slice(j * size, j * size + size)), b = Array.from(v.slice((j + 1) * size, (j + 1) * size + size));
      const got = t.length < 2 ? a : path === "rotation" ? slerp(a, b, k) : a.map((x, q) => x + (b[q] - x) * k);
      const want = s.tracks[`${node}.${path}`].arr.slice(i * size, i * size + size);
      if (path === "rotation") {
        const d = Math.abs(got[0] * want[0] + got[1] * want[1] + got[2] * want[2] + got[3] * want[3]);
        worstDeg = Math.max(worstDeg, (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI);
      } else {
        worstUnits = Math.max(worstUnits, ...got.map((x, q) => Math.abs(x - want[q])));
      }
    }
  }
}
const MAX_DEG = Number(opt["max-deg"] ?? 0.05), MAX_UNITS = Number(opt["max-units"] ?? 3 * TOL);
const ok = worstDeg <= MAX_DEG && worstUnits <= MAX_UNITS;
console.log(`sample_clips: ${sampled.length} clips into ${outFile}; ${raw} keys sampled, ${keys} kept; read back: worst ${worstDeg.toFixed(4)} deg, ${worstUnits.toExponential(1)} units: ${ok ? "ok" : "TOO FAR"}`);
process.exit(ok ? 0 : 1);
