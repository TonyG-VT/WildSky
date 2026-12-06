// m1 report on real run folders of the stand-in build (the mock build, TEST VALUES; kit/harness/DESIGN.md §11):
// runs made with m1 run (check all, load-check, golden, warm, gpu, download, two captures, then golden with a job
// made from them), most recently on 2026-11-06 after the review fixes, kept in H/rg/runs/mock with the kit data
// they were served and the stand-in world. It skips when those folders aren't there. It checks the picture those
// runs give: what the harness can decide passes, what needs the lead's Safari runs and eyes says so, and the GPU
// reruns the 5% rule asks for are due.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { runReport } from '../../report/report.mjs';
import { defaults } from '../../lib/paths.mjs';
import { scratch } from './fixtures.mjs';

const RG = join(defaults().home, 'rg');
const RUNS = join(RG, 'runs', 'mock');
const WORLD = join(RG, 'mock-staged', 'world.json');
const KIT = join(RG, 'kit-data.json');
const TEAM = join(RG, 'mock-staged', 'm1-report.yaml');
const have = [RUNS, WORLD, KIT, TEAM].every((p) => existsSync(p));
const skip = have ? false : `the stand-in build's runs aren't in ${RG} (made with m1 run, most recently on 2026-11-06)`;

let tmp;
let res;
let out;
before(async () => {
  if (!have) return;
  tmp = scratch('standin');
  out = join(tmp.dir, 'out');
  const judging = join(tmp.dir, 'judging');
  if (existsSync(join(RG, 'judging'))) cpSync(join(RG, 'judging'), judging, { recursive: true });
  const team = join(tmp.dir, 'm1-report.yaml');
  cpSync(TEAM, team);
  res = await runReport({ build: 'mock', runDirs: [RUNS], teamReport: team, allowTest: true, out, kitData: KIT, standInScene: WORLD, judging, write: true, log: () => {} });
});
after(() => tmp?.remove());

const gate = (prefix) => {
  const id = Object.keys(res.gates).find((k) => k.startsWith(prefix));
  return JSON.parse(readFileSync(res.gates[id].evidence, 'utf8'));
};

describe("the stand-in build's own runs", { skip }, () => {
  test('what the harness can decide passes: G1, G2, G3, G9 and the spec\'s own rules', () => {
    for (const g of ['G1-', 'G2-', 'G3-', 'G9-']) assert.equal(gate(g).result, 'pass', `${g} ${JSON.stringify(gate(g).checks.filter((c) => c.result !== 'pass').slice(0, 3))}`);
    for (const c of ['render-size', 'captions', 'k10', 'k13', 'k14', 'k19']) assert.equal(res.checks[c].result, 'pass', c);
    assert.equal(res.extras['frame-cap'].result, 'pass');
  });

  test('G8: the golden cases and their replay through roost-core pass in Chrome, WebKit and Firefox', () => {
    const g8 = gate('G8-');
    for (const b of ['chrome', 'webkit', 'firefox']) {
      for (const id of [`${b} golden: golden`, `${b} replay: replay`]) {
        const c = g8.checks.find((x) => x.id === id);
        assert.ok(c, id);
        assert.equal(c.result, 'pass', `${id}: ${JSON.stringify(c.why)}`);
      }
    }
    assert.ok(g8.checks.some((c) => /^g1-.* chrome: node-replay$/.test(c.id) && c.result === 'pass'), 'the g1 runs\' logs replay in roost-core');
  });

  test("what needs the lead says exactly what is missing: Safari's runs, the eyes, the reviews", () => {
    const g4 = gate('G4-');
    assert.equal(g4.result, 'needs-lead');
    assert.ok(g4.needs_lead.some((n) => /safari/i.test(n.id) || /Safari/.test(String(n.why))));
    const g6 = gate('G6-');
    assert.ok(g6.needs_lead.some((n) => n.id === 'safari losses'));
    const g10 = gate('G10-');
    assert.ok(g10.needs_lead.some((n) => n.id === 'the view: sample frames'));
    for (const b of ['chrome', 'webkit']) assert.equal(g10.checks.find((c) => c.id === `${b}: the response`).result, 'pass');
    const g15 = gate('G15-');
    assert.deepEqual(g15.needs_lead.map((n) => n.id), ['visual review']);
    assert.ok(g15.checks.filter((c) => c.id !== 'visual review').every((c) => c.result === 'pass'));
  });

  test('G14 passes with the recorded review verdicts, and every every-frame check passes', () => {
    const g14 = gate('G14-');
    assert.equal(g14.result, 'pass', JSON.stringify(g14.needs_lead));
    assert.ok(g14.checks.filter((c) => /feet (in|through) solids$/.test(c.id)).length >= 10);
  });

  test("the 5% rule's GPU reruns are due, flagged on the fields they feed, and the team's own values are kept", () => {
    assert.ok(res.reruns.due.some((d) => d.job === 'gpu'));
    assert.ok(res.flags.gpu_time_per_frame_ms_top_tier?.some((l) => /^5% rule: .*rerun 1 of 2 is due/.test(l)));
    assert.equal(res.code, 3);
    const doc = YAML.parse(readFileSync(join(tmp.dir, 'm1-report.yaml'), 'utf8'));
    assert.equal(doc.test_fixture, true);
    assert.equal(doc.build.graphics_api.chrome, 'WebGPU');
    assert.equal(typeof doc.time_to_first_play_s.mbps_25.median, 'number');
    assert.equal(doc.raw_reports.length, res.measured.raw_reports.length);
  });
});
