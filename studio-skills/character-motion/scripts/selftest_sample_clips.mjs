#!/usr/bin/env node
/**
 * Self-test for sample_clips.mjs: builds a made-up node model (body > arm > hand, with a small box mesh),
 * writes two clips as functions of time, runs sample_clips.mjs and checks the result. Runs offline.
 *   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node selftest_sample_clips.mjs OUT_FOLDER
 * It must end with "selftest passed" (exit 0).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? "/tmp/sample-clips-selftest");
mkdirSync(out, { recursive: true });
const require = createRequire(join(homedir(), ".local/share/fnm/node-versions/v22.18.0/installation/lib/node_modules/@gltf-transform/cli/node_modules", "/"));
const { Document, NodeIO } = require("@gltf-transform/core");
const fails = [];
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " - " + detail : ""}`); if (!ok) fails.push(name); };

// A model: three nodes and a box.
const doc = new Document();
const buf = doc.createBuffer();
const pos = doc.createAccessor().setType("VEC3").setBuffer(buf).setArray(new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0, 0, 0, 0.1]));
const idx = doc.createAccessor().setType("SCALAR").setBuffer(buf).setArray(new Uint16Array([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]));
const mesh = doc.createMesh("box").addPrimitive(doc.createPrimitive().setAttribute("POSITION", pos).setIndices(idx));
const hand = doc.createNode("hand").setTranslation([0, -0.3, 0]).setMesh(mesh);
const arm = doc.createNode("arm").setTranslation([0.2, 0.9, 0]).addChild(hand);
const body = doc.createNode("body").setTranslation([0, 0.2, 0]).addChild(arm);
doc.createScene("scene").addChild(body);
const io = new NodeIO();
await io.write(join(out, "model.glb"), doc);

// Clips as functions of time.
writeFileSync(join(out, "clips.mjs"), `
const D = Math.PI / 180;
const qz = (deg) => [0, 0, Math.sin(deg * D / 2), Math.cos(deg * D / 2)];
const qx = (deg) => [Math.sin(deg * D / 2), 0, 0, Math.cos(deg * D / 2)];
export const CLIPS = [
  { name: 'wave', length: 2, loop: true, fn: (t) => ({
      arm: { rotation: qz(150 + 25 * Math.sin(2 * Math.PI * t / 2)) },
      hand: { rotation: qx(10 * Math.sin(4 * Math.PI * t / 2)) },
      body: { translation: [0, 0.2 + 0.01 * Math.sin(2 * Math.PI * t / 2), 0] } }) },
  { name: 'turn', length: 0.7, loop: false, fn: (t) => ({
      // through 180 degrees and past, to prove the keys stay on one side of the sphere
      arm: { rotation: qz(-200 * Math.min(1, t / 0.7)) },
      hand: { rotation: qx(0) },
      body: { translation: [0, 0.2, 0] } }) },
];
`);
const node = process.execPath;
let r = spawnSync(node, [join(here, "sample_clips.mjs"), join(out, "model.glb"), join(out, "clips.mjs"), join(out, "model.anim.glb")], { encoding: "utf8" });
console.log(r.stdout.trim(), r.stderr.trim());
check("sample_clips ran and its read-back passed", r.status === 0);

const back = await io.read(join(out, "model.anim.glb"));
const anims = back.getRoot().listAnimations();
check("two clips written", anims.length === 2, anims.map((a) => a.getName()).join(", "));
const wave = anims.find((a) => a.getName() === "wave");
check("extras carry length and loop", wave?.getExtras()?.length === 2 && wave?.getExtras()?.loop === true);
const before = fails.length;
for (const a of anims) {
  for (const ch of a.listChannels()) {
    const t = ch.getSampler().getInput().getArray(), v = ch.getSampler().getOutput().getArray();
    const len = a.getExtras().length, size = ch.getTargetPath() === "rotation" ? 4 : 3;
    if (Math.abs(t[t.length - 1] - len) > 1e-6) check(`${a.getName()} ${ch.getTargetNode().getName()} ends at the clip length`, false, String(t[t.length - 1]));
    if (a.getExtras().loop) {
      const first = v.slice(0, size), last = v.slice(v.length - size);
      const same = first.every((x, i) => Math.abs(x - last[i]) < 1e-6);
      if (!same) check(`${a.getName()} ${ch.getTargetNode().getName()} loop join`, false);
    }
    if (ch.getTargetPath() === "rotation") {
      for (let i = 1; i < v.length / 4; i++) {
        const d = v[i * 4] * v[i * 4 - 4] + v[i * 4 + 1] * v[i * 4 - 3] + v[i * 4 + 2] * v[i * 4 - 2] + v[i * 4 + 3] * v[i * 4 - 1];
        if (d < 0) { check(`${a.getName()} ${ch.getTargetNode().getName()} quaternions on one side`, false, `key ${i}`); break; }
      }
    }
  }
}
check("every channel ends at its clip length, loops join, quaternions stay on one side", fails.length === before);

// A clip whose keys set different joints must be refused.
writeFileSync(join(out, "bad.mjs"), `export const CLIPS = [{ name: 'bad', length: 0.2, loop: false, fn: (t) => (t < 0.1 ? { arm: { rotation: [0, 0, 0, 1] } } : { hand: { rotation: [0, 0, 0, 1] } }) }];`);
r = spawnSync(node, [join(here, "sample_clips.mjs"), join(out, "model.glb"), join(out, "bad.mjs"), join(out, "bad.glb")], { encoding: "utf8" });
check("a clip that sets different joints from key to key is refused", r.status !== 0 && /sets/.test(r.stderr), r.stderr.split("\n").find((l) => l.startsWith("Error:")) ?? "");
console.log(fails.length ? `selftest FAILED: ${fails.join(", ")}` : "selftest passed");
process.exit(fails.length ? 1 : 0);
