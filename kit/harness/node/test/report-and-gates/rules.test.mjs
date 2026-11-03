// §9.1's rules on made-up run folders: nearest-rank percentiles, medians, the 5% rule (a rerun due, the median of
// every run once the reruns are spent, too few repetitions, Safari's reruns left to the lead) and G4's shares,
// which pass, fail or wait for a rerun. Every number comes from kit data made from the repo's YAML.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { frameStats, phaseWindows, shareKeys } from '../../report/frames.mjs';
import { runReport } from '../../report/report.mjs';
import { median, percentile, spread } from '../../report/util.mjs';
import { BUILD, downloadRun, gpuRun, intervals, readJson, scratch, warmRun, writeKit } from './fixtures.mjs';

const TEAM = 'build:\n  graphics_api:\n    chrome: WebGPU\n    safari: WebGPU\n';

let tmp;
before(() => {
  tmp = scratch('rules');
});
after(() => tmp?.remove());

/** A fresh folder of made-up runs, the kit data and a team report; gives { root, kit, report(extra) }. */
async function setup(name, mutateKit = null) {
  const root = join(tmp.dir, name);
  const kit = await writeKit(root, mutateKit);
  const team = join(root, 'm1-report.yaml');
  writeFileSync(team, TEAM);
  const report = (extra = {}) =>
    runReport({ build: BUILD, runDirs: [join(root, 'runs', BUILD)], teamReport: team, allowTest: true, out: join(root, 'out'), kitData: kit.path, judging: null, log: () => {}, ...extra });
  return { root: join(root, 'runs'), kit, report, out: join(root, 'out'), team };
}

const steady = (n = 300) => ({ r7: intervals(n), r9: intervals(n), r9last: intervals(n) });

describe('nearest-rank percentiles, medians and the spread', () => {
  test('nearest rank counts from 1 over sorted values', () => {
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.equal(percentile(v, 50), 5);
    assert.equal(percentile(v, 95), 10);
    assert.equal(percentile(v, 99), 10);
    assert.equal(percentile([1, 2, 3, 4], 50), 2);
    assert.equal(percentile([7], 99), 7);
    assert.equal(percentile([], 50), null);
  });
  test('the median of an even count is the mean of the middle two', () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
    assert.equal(median([]), null);
  });
  test('the spread is (max − min) / median', () => {
    assert.equal(spread([1, 1.1, 1.05]), (1.1 - 1) / 1.05);
    assert.equal(spread([2]), 0);
  });
  test("frame shares count intervals strictly under the spec's limits", async () => {
    const { data } = await writeKit(join(tmp.dir, 'kit-only'));
    const keys = shareKeys(data);
    assert.equal(keys.g4a, `under_${data.n.g4_17_ms}`);
    const s = frameStats([16, 16.9999, data.n.g4_17_ms, 19.9, data.n.g4_20_ms], data);
    assert.equal(s[keys.g4a], 0.4); // 17.000 itself isn't under 17
    assert.equal(s[keys.g4b], 0.8);
    assert.equal(s.p50, data.n.g4_17_ms);
  });
  test('a phase with no end runs to the last frame of its load', () => {
    const w = phaseWindows([{ t: 10, name: 'soak', edge: 'start', load: 1 }], [{ n: 1, raf: 12, call: 12, load: 1 }, { n: 2, raf: 40, call: 40, load: 1 }]);
    assert.equal(w[0].end, 40);
    assert.equal(w[0].open, true);
  });
});

describe('the 5% rule on made-up runs', () => {
  test('steady repetitions: no rerun, medians of three, and G4 passes in Chrome', async () => {
    const s = await setup('steady');
    warmRun(s.root, s.kit, { reps: [steady(), steady(), steady()] });
    gpuRun(s.root, s.kit, { tier: 'top', medians: [1.0, 1.01, 1.02] });
    gpuRun(s.root, s.kit, { tier: 'lowest', medians: [2.0, 2.02, 2.04] });
    for (const [i, t] of [0.5, 0.51, 0.505].entries()) downloadRun(s.root, s.kit, { speed: 'fast', rep: i + 1, ttfp: t });
    for (const [i, t] of [1.0, 1.02, 1.01].entries()) downloadRun(s.root, s.kit, { speed: 'slow', rep: i + 1, ttfp: t });
    const res = await s.report();
    const reruns = readJson(join(s.out, 'reruns.json'));
    assert.deepEqual(reruns.due, []);
    assert.deepEqual(reruns.lead, []);
    assert.equal(reruns.format, 'm1-reruns/1');
    const m = res.measured;
    assert.equal(m.time_to_first_play_s.mbps_25.median, 0.505);
    assert.deepEqual(m.time_to_first_play_s.mbps_25.runs, [0.5, 0.51, 0.505]);
    assert.equal(m.time_to_first_play_s.mbps_7_2.median, 1.01);
    assert.equal(m.gpu_time_per_frame_ms_top_tier.median, 1.01);
    assert.equal(m.gpu_time_per_frame_ms_lowest_tier.median, 2.02);
    assert.equal(m.frame_times_ms.chrome.R7.p50, 16.667);
    assert.equal(m.memory_mb.chrome.tab.resident, 150);
    const g4 = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    const chrome = g4.checks.find((c) => c.id === 'chrome: R7 shares');
    assert.equal(chrome.result, 'pass');
    assert.equal(chrome.values.repetitions, 3);
    assert.equal(g4.checks.find((c) => c.id === 'chrome: graphics path').result, 'pass');
    // no warm run in Safari: the gate waits for the lead's Safari runs, and says so
    assert.equal(g4.result, 'needs-lead');
    assert.match(g4.checks.find((c) => c.id === 'safari: R7 shares').why, /no warm run in safari/);
    assert.ok(!readFileSync(join(s.out, 'measured.yaml'), 'utf8').includes('5% rule'));
  });

  test('a spread over 5% makes the whole job due again, and the report exits 3', async () => {
    const s = await setup('spread');
    gpuRun(s.root, s.kit, { tier: 'top', medians: [1.0, 1.2, 1.1] });
    const res = await s.report();
    assert.equal(res.code, 3);
    const reruns = readJson(join(s.out, 'reruns.json'));
    assert.equal(reruns.due.length, 1);
    assert.equal(reruns.due[0].job, 'gpu');
    assert.equal(reruns.due[0].rerun_of, '5% rule: gpu rerun 1');
    const m = reruns.measures.find((x) => x.id === 'gpu top R9-busiest median');
    assert.equal(m.rerun_due, true);
    assert.equal(m.spread, Math.round(((1.2 - 1.0) / 1.1) * 1e6) / 1e6);
    const text = readFileSync(join(s.out, 'measured.yaml'), 'utf8');
    const doc = YAML.parseDocument(text);
    const pair = doc.contents.items.find((p) => p.key.value === 'gpu_time_per_frame_ms_top_tier');
    assert.match(pair.key.commentBefore, /5% rule: gpu top R9-busiest median: spread 18\.2% over 5%: rerun 1 of 2 is due/);
  });

  test('still over after the reruns allowed: no rerun due, and the median of every run stands', async () => {
    const s = await setup('spent');
    gpuRun(s.root, s.kit, { tier: 'top', medians: [1.0, 1.2, 1.1] });
    gpuRun(s.root, s.kit, { tier: 'top', medians: [1.0, 1.3, 1.1], rerun_of: '5% rule: gpu rerun 1' });
    gpuRun(s.root, s.kit, { tier: 'top', medians: [0.9, 1.2, 1.0], rerun_of: '5% rule: gpu rerun 2' });
    const res = await s.report();
    const reruns = readJson(join(s.out, 'reruns.json'));
    assert.deepEqual(reruns.due, []);
    assert.equal(reruns.done.length, 2);
    const m = reruns.measures.find((x) => x.id === 'gpu top R9-busiest median');
    assert.equal(m.over_after_reruns, true);
    assert.equal(m.rerun_due, false);
    assert.equal(m.reps.length, 9);
    assert.equal(m.median, median([1.0, 1.2, 1.1, 1.0, 1.3, 1.1, 0.9, 1.2, 1.0]));
    assert.equal(res.measured.gpu_time_per_frame_ms_top_tier.median, 1.1);
    assert.equal(res.measured.gpu_time_per_frame_ms_top_tier.repetitions, 9);
    assert.match(res.flags.gpu_time_per_frame_ms_top_tier[0], /after 2 rerun\(s\): the median of every run stands/);
  });

  test('too few repetitions are flagged, and G4 waits for the rest', async () => {
    const s = await setup('few');
    downloadRun(s.root, s.kit, { speed: 'fast', rep: 1, ttfp: 0.5 });
    downloadRun(s.root, s.kit, { speed: 'fast', rep: 2, ttfp: 0.5 });
    warmRun(s.root, s.kit, { reps: [steady(), steady()] });
    const res = await s.report();
    assert.match(res.flags.time_to_first_play_s[0], /only 2 of 3 repetitions/);
    const g4 = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    const c = g4.checks.find((x) => x.id === 'chrome: R7 shares');
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /only 2 R7-playthrough repetitions/);
  });

  test('a Safari spread goes to the lead, not to m1 rotate', async () => {
    const s = await setup('safari');
    const jumpy = { r7: intervals(300, { slow: 30 }), r9: intervals(300), r9last: intervals(300) };
    warmRun(s.root, s.kit, { browser: 'safari', reps: [steady(), jumpy, steady()] });
    await s.report();
    const reruns = readJson(join(s.out, 'reruns.json'));
    assert.deepEqual(reruns.due, []);
    assert.equal(reruns.lead.length, 1);
    assert.equal(reruns.lead[0].browser, 'safari');
    assert.equal(reruns.lead[0].job, 'warm');
    const g4 = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    const c = g4.checks.find((x) => x.id === 'safari: R7 shares');
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /a rerun is due under the 5% rule/);
  });
});

describe("G4's shares and graphics path", () => {
  test('shares under the limits fail the gate', async () => {
    const s = await setup('slow');
    const slow = () => ({ r7: intervals(300, { slow: 30 }), r9: intervals(300), r9last: intervals(300) });
    warmRun(s.root, s.kit, { reps: [slow(), slow(), slow()] });
    warmRun(s.root, s.kit, { browser: 'safari', reps: [steady(), steady(), steady()] });
    await s.report();
    const g4 = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    assert.equal(g4.result, 'fail');
    const c = g4.checks.find((x) => x.id === 'chrome: R7 shares');
    assert.equal(c.result, 'fail');
    // 300 frames give 299 intervals inside the phase, 30 of them at 25 ms
    assert.equal(c.values[`under_${s.kit.data.n.g4_17_ms}`], Math.round((269 / 299) * 1e6) / 1e6);
    assert.ok(c.values[`under_${s.kit.data.n.g4_17_ms}`] < s.kit.data.n.g4_17_share);
    assert.equal(g4.checks.find((x) => x.id === 'safari: R7 shares').result, 'pass');
  });

  test('both browsers steady and WebGPU as the team says: G4 passes', async () => {
    const s = await setup('pass');
    warmRun(s.root, s.kit, { reps: [steady(), steady(), steady()] });
    warmRun(s.root, s.kit, { browser: 'safari', reps: [steady(), steady(), steady()] });
    await s.report();
    const gates = readJson(join(s.out, 'gates.json'));
    assert.equal(gates.gates['G4-frame-rate'].result, 'pass');
    assert.equal(gates.graphics_path.chrome, 'webgpu');
    assert.equal(gates.format, 'm1-gates/1');
  });

  test('a path other than the one the team names fails; WebGL2 needs the lead', async () => {
    const s = await setup('path');
    warmRun(s.root, s.kit, { reps: [steady(), steady(), steady()], path: 'webgl2' });
    await s.report();
    const g4 = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    const c = g4.checks.find((x) => x.id === 'chrome: graphics path');
    assert.equal(c.result, 'fail');
    assert.match(c.why, /the probe recorded webgl2; the team report names WebGPU/);
    writeFileSync(s.team, TEAM.replace('chrome: WebGPU', 'chrome: WebGL2'));
    await s.report();
    const again = readJson(join(s.out, 'gates', 'G4-frame-rate.json'));
    assert.equal(again.checks.find((x) => x.id === 'chrome: graphics path').result, 'needs-lead');
  });
});
