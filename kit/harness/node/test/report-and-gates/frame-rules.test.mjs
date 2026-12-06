// The frame rules on made-up warm and gpu runs (kit/harness/DESIGN.md §9.1, §9.3; review findings, 2026-11-05):
// intervals between distinct rAF timestamps, a second drawn() at a timestamp (same_raf) and one outside a rAF
// callback (outside_raf) counted, the frame cap checked in every repetition of every measured phase, G4's shares
// needing the lead when they pass with the cap broken and still failing when they fail, and a failed frame
// cross-check needing the lead and flagging measured.yaml. Every number comes from kit data made from the repo's YAML.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { frameStats, intervalsIn, shareKeys } from '../../report/frames.mjs';
import { runReport } from '../../report/report.mjs';
import { round } from '../../report/util.mjs';
import { BUILD, gpuRun, intervals, kitData, readJson, scratch, warmRun, writeKit } from './fixtures.mjs';

const TEAM = 'build:\n  graphics_api:\n    chrome: WebGPU\n    safari: WebGPU\n';

let tmp;
before(() => {
  tmp = scratch('frame-rules');
});
after(() => tmp?.remove());

/** A fresh folder of made-up runs, the kit data and a team report. */
async function setup(name) {
  const root = join(tmp.dir, name);
  const kit = await writeKit(root);
  const team = join(root, 'm1-report.yaml');
  writeFileSync(team, TEAM);
  const out = join(root, 'out');
  const report = () => runReport({ build: BUILD, runDirs: [join(root, 'runs', BUILD)], teamReport: team, allowTest: true, out, kitData: kit.path, judging: null, log: () => {} });
  const g4 = (id) => readJson(join(out, 'gates', 'G4-frame-rate.json')).checks.find((c) => c.id === id);
  const extra = (key) => readJson(join(out, `${key}.json`));
  return { root: join(root, 'runs'), kit, out, report, g4, extra };
}

const steady = (n = 300) => ({ r7: intervals(n), r9: intervals(n), r9last: intervals(n) });
const three = (fn) => [fn(), fn(), fn()];

describe('frame intervals between distinct rAF timestamps (§9.1)', () => {
  test('a second drawn() at a timestamp is same_raf, and one outside rAF is outside_raf and leaves its time in the next interval', () => {
    const w = { load: 1, start: 0, end: 1000 };
    const f = (raf, call) => ({ load: 1, raf, call });
    const r = intervalsIn([f(10, 10.5), f(10, 11), f(26.7, 27), f(null, 35), f(60, 60.4), f(60, 60.9), f(76.7, 77)], w);
    assert.deepEqual(r.intervals.map((x) => round(x, 3)), [16.7, 33.3, 16.7]);
    assert.equal(r.sameRaf, 2);
    assert.equal(r.outside, 1);
    assert.equal(r.callIntervals.length, 6);
  });

  test('with no rAF timestamp at all there is no interval, and the call times are kept as evidence only', async () => {
    const kit = await kitData();
    const keys = shareKeys(kit);
    const r = intervalsIn([10, 26.7, 43.4].map((call) => ({ load: 1, raf: null, call })), { load: 1, start: 0, end: 1000 });
    assert.deepEqual(r.intervals, []);
    assert.equal(r.outside, 3);
    const st = frameStats(r.intervals, kit, r);
    assert.equal(st.n, 0);
    assert.equal(st[keys.g4a], null);
    assert.equal(st[keys.cap], null);
    assert.equal(st.outside_raf, 3);
    assert.deepEqual(st.call_times, { n: 2, p50: 16.7, p95: 16.7, p99: 16.7 });
  });
});

describe('the frame cap and G4 (quality_tiers.frame_cap; gap 21)', () => {
  test('an uncapped build (8.33 ms frames) fails the frame cap, and its passing shares in that browser need the lead', async () => {
    const s = await setup('uncapped');
    const fast = () => ({ r7: intervals(300, { fastMs: 8.333 }), r9: intervals(300, { fastMs: 8.333 }), r9last: intervals(300, { fastMs: 8.333 }) });
    warmRun(s.root, s.kit, { reps: three(fast) });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(steady) });
    const res = await s.report();
    assert.equal(res.extras['frame-cap'].result, 'fail');
    const cap = s.extra('frame-cap').checks[0];
    assert.match(cap.why, /the build broke the frame cap/);
    const want = ['R7-playthrough', 'R9-busiest', 'R9-last15'].flatMap((p) => [1, 2, 3].map((k) => `chrome ${p}#${k}`)).sort();
    assert.deepEqual(cap.values.breaches.map((b) => `${b.browser} ${b.phase}`).sort(), want);
    for (const b of cap.values.breaches) assert.equal(b.under, b.n, 'every interval under the cap');
    const c = s.g4('chrome: R7 shares');
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /the frame cap is broken in chrome \(9 warm phase\(s\), frame-cap\.json\)/);
    assert.equal(c.values.frame_cap_breaches, 9);
    assert.equal(s.g4('safari: R7 shares').result, 'pass');
  });

  test('one repetition that breaks the cap fails it, though the median share under the cap is 0', async () => {
    const s = await setup('one-rep');
    const bad = { r7: intervals(300), r9: intervals(300, { slow: 10, slowMs: 8 }), r9last: intervals(300) };
    warmRun(s.root, s.kit, { reps: [steady(), steady(), bad] });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(steady) });
    const res = await s.report();
    assert.equal(res.extras['frame-cap'].result, 'fail');
    const cap = s.extra('frame-cap').checks[0];
    // R9-busiest#3 holds its own 300 frames and R9-last15#3's 300: 599 intervals, 10 of them at 8 ms
    assert.deepEqual(cap.values.breaches.map((b) => [b.browser, b.phase, b.under, b.n]), [['chrome', 'R9-busiest#3', 10, 599]]);
    assert.equal(cap.values.browsers.chrome['R9-busiest'].median, 0);
    assert.equal(s.g4('chrome: R7 shares').result, 'needs-lead');
    assert.equal(s.g4('safari: R7 shares').result, 'pass');
  });

  test('two drawn() calls a rAF tick: the shares are one frame a tick, same_raf counts the rest, and the passing shares need the lead', async () => {
    const s = await setup('same-raf');
    const twice = (frames) => {
      const out = [];
      for (const [, raf, call] of frames) out.push([out.length + 1, raf, call], [out.length + 2, raf, call + 0.2]);
      return out;
    };
    const r7 = () => ({ r7: intervals(300, { slow: 3, slowMs: 18 }), r9: intervals(300), r9last: intervals(300) });
    warmRun(s.root, s.kit, { reps: three(r7), rows: twice });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(r7) });
    const res = await s.report();
    const keys = shareKeys(s.kit.data);
    const c = s.g4('chrome: R7 shares');
    const safari = s.g4('safari: R7 shares');
    // the shares of the same frames drawn once a tick (Safari's runs here): 296 of 299 intervals under 17 ms
    assert.equal(c.values[keys.g4a], round(296 / 299, 6));
    assert.equal(c.values[keys.g4a], safari.values[keys.g4a]);
    assert.equal(c.values[keys.g4b], safari.values[keys.g4b]);
    assert.equal(c.values.same_raf, 900);
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /900 drawn\(\) call\(s\) at a timestamp already drawn at and 0 outside a rAF callback/);
    assert.equal(safari.result, 'pass');
    assert.equal(res.extras['frame-cap'].result, 'fail');
    const cap = s.extra('frame-cap').checks[0];
    assert.ok(cap.values.breaches.every((b) => b.browser === 'chrome' && b.under === 0 && b.same_raf > 0));
  });

  test('a frame drawn outside rAF leaves its time in the next interval, so slow frames still fail the shares', async () => {
    const s = await setup('outside');
    // every 25th drawn() comes from a timer, with no rAF timestamp: the frames either side are 33.3 ms apart
    const outside = (frames) => frames.map(([n, raf, call]) => (n % 25 === 0 ? [n, null, call] : [n, raf, call]));
    warmRun(s.root, s.kit, { reps: three(steady), rows: outside });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(steady) });
    const res = await s.report();
    const keys = shareKeys(s.kit.data);
    const c = s.g4('chrome: R7 shares');
    assert.equal(c.result, 'fail');
    assert.ok(c.values.outside_raf >= 30, `outside_raf ${c.values.outside_raf}`);
    assert.ok(c.values[keys.g4b] < s.kit.data.n.g4_20_share, `${keys.g4b} ${c.values[keys.g4b]}`);
    assert.match(c.note, /outside a rAF callback/);
    assert.match(c.note, /the shares fail as measured/);
    assert.equal(s.g4('safari: R7 shares').result, 'pass');
    assert.equal(res.extras['frame-cap'].result, 'fail');
  });

  test('no drawn() call inside a rAF callback: no measurable interval, the call times kept as evidence, and G4 needs the lead', async () => {
    const s = await setup('no-raf');
    warmRun(s.root, s.kit, { reps: three(steady), rows: (frames) => frames.map(([n, , call]) => [n, null, call]) });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(steady) });
    await s.report();
    const c = s.g4('chrome: R7 shares');
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /no measurable frame intervals in chrome over R7-playthrough/);
    // a phase ends at its last frame's rAF time, so its last call (half a millisecond later) falls outside it
    assert.equal(c.values.outside_raf, 3 * 299);
    assert.equal(c.values.frame_rules.length, 3);
    for (const r of c.values.frame_rules) {
      assert.equal(r.n, 0);
      assert.equal(r.call_times.n, 298);
      assert.ok(Math.abs(r.call_times.p50 - 16.667) < 0.01, `p50 ${r.call_times.p50}`);
    }
  });
});

describe("Chrome's frame cross-check (measurement.frame_times; gap 29)", () => {
  test('a failed cross-check in a gpu run needs the lead and flags the GPU field and frame_times_ms in measured.yaml', async () => {
    const s = await setup('cross');
    warmRun(s.root, s.kit, { reps: three(steady) });
    warmRun(s.root, s.kit, { browser: 'safari', reps: three(steady) });
    gpuRun(s.root, s.kit, { medians: [5, 5, 5], cross: { pass: false, failed: [{ phase: 'R9-busiest#2', trace_frames: 2600, probe_frames: 2700, count_share: 0.037, p95_diff_ms: 0.4 }] } });
    const res = await s.report();
    assert.equal(res.extras['cross-check'].result, 'needs-lead');
    const c = s.extra('cross-check').checks[0];
    assert.match(c.why, /Chrome's own frame trace disagrees with the build's drawn\(\) frames in 1 traced window\(s\)/);
    assert.deepEqual(c.values.failed.map((f) => [f.phase, f.trace_frames, f.probe_frames]), [['R9-busiest#2', 2600, 2700]]);
    const yaml = readFileSync(join(s.out, 'measured.yaml'), 'utf8');
    assert.match(yaml, /# frame cross-check failed: [^\n]*R9-busiest#2: 2600 trace frames against 2700 drawn[^\n]*\n(#[^\n]*\n)*gpu_time_per_frame_ms_top_tier:/);
    assert.match(yaml, /# Chrome's frame cross-check failed in a gpu run: [^\n]*\n(#[^\n]*\n)*frame_times_ms:/);
  });

  test('a passing cross-check passes, and measured.yaml carries no cross-check line', async () => {
    const s = await setup('cross-ok');
    warmRun(s.root, s.kit, { reps: three(steady) });
    gpuRun(s.root, s.kit, { medians: [5, 5, 5] });
    const res = await s.report();
    assert.equal(res.extras['cross-check'].result, 'pass');
    assert.doesNotMatch(readFileSync(join(s.out, 'measured.yaml'), 'utf8'), /cross-check failed/);
  });
});
