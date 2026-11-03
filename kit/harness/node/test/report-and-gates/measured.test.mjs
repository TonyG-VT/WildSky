// The report's measured fields (DESIGN §9.4): measured.yaml's shape, the field list read from the YAML at run time,
// and --write's merge into the team's m1-report.yaml, which keeps the team's fields, values and comments.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { MARK, MEASURED, mergeIntoTeamReport } from '../../report/measured.mjs';
import { runReport } from '../../report/report.mjs';
import { DEFAULT_SPEC, loadSpec } from '../../report/spec.mjs';
import { BUILD, downloadRun, gpuRun, intervals, scratch, warmRun, writeKit } from './fixtures.mjs';

let tmp;
let kit;
let runs;
before(async () => {
  tmp = scratch('measured');
  kit = await writeKit(tmp.dir);
  runs = join(tmp.dir, 'runs');
  const steady = () => ({ r7: intervals(200), r9: intervals(200), r9last: intervals(200) });
  warmRun(runs, kit, { reps: [steady(), steady(), steady()] });
  gpuRun(runs, kit, { tier: 'top', medians: [1.0, 1.01, 1.02] });
  gpuRun(runs, kit, { tier: 'lowest', medians: [2.0, 2.01, 2.02] });
  for (const [i, t] of [0.5, 0.51, 0.505].entries()) downloadRun(runs, kit, { speed: 'fast', rep: i + 1, ttfp: t });
  for (const [i, t] of [1.0, 1.02, 1.01].entries()) downloadRun(runs, kit, { speed: 'slow', rep: i + 1, ttfp: t });
});
after(() => tmp?.remove());

const TEAM = `# The team's report (a made-up one for the tests).
build:
  engine: test engine 1.0 # the team's own comment
  graphics_api:
    chrome: WebGPU
    safari: WebGPU
# the team timed it by hand
time_to_first_play_s:
  mbps_25: 0.4 # our stopwatch
# left for the harness
memory_mb:
known_gaps:
  - "none: a made-up build"
hours_spent: 3
`;

function report(team, extra = {}) {
  return runReport({ build: BUILD, runDirs: [join(runs, BUILD)], teamReport: team, allowTest: true, out: join(tmp.dir, 'out'), kitData: kit.path, judging: null, log: () => {}, ...extra });
}

describe("measured.yaml's shape", () => {
  test('the fields the spec lists, in the shape §9.4 gives', async () => {
    const team = join(tmp.dir, 'team-shape.yaml');
    writeFileSync(team, TEAM);
    const res = await report(team);
    const spec = loadSpec();
    const listed = spec.reportFields.map((f) => f.field);
    const want = MEASURED.filter((f) => listed.includes(f));
    assert.deepEqual(Object.keys(res.measured), want);
    const doc = YAML.parse(readFileSync(join(tmp.dir, 'out', 'measured.yaml'), 'utf8'));
    assert.deepEqual(Object.keys(doc), want);
    assert.deepEqual(Object.keys(doc.conditions), ['date', 'power', 'energy_mode', 'displays', 'warm_up_minutes', 'tabs_open', 'browsers', 'idle_before_runs', 'safari_60fps']);
    assert.deepEqual(Object.keys(doc.conditions.idle_before_runs[0]), ['run', 'cpu', 'gpu']);
    assert.equal(doc.conditions.energy_mode, 'automatic');
    assert.equal(doc.conditions.tabs_open, kit.data.n.tabs);
    assert.deepEqual(Object.keys(doc.build_size), ['disk_bytes', 'network_bytes']);
    assert.deepEqual(Object.keys(doc.time_to_first_play_s), ['mbps_25', 'mbps_7_2']);
    assert.deepEqual(Object.keys(doc.time_to_first_play_s.mbps_25), ['median', 'runs']);
    assert.equal(doc.bytes_before_first_interactive_frame, 300000);
    assert.equal(doc.bytes_before_first_play, 301000);
    assert.equal(doc.engine_runtime_bytes, 120000);
    assert.deepEqual(Object.keys(doc.frame_times_ms), ['chrome', 'safari']);
    assert.deepEqual(Object.keys(doc.frame_times_ms.chrome), ['R7', 'R9_last_15s']);
    for (const k of ['p50', 'p95', 'p99']) assert.equal(typeof doc.frame_times_ms.chrome.R7[k], 'number');
    assert.deepEqual(doc.frame_times_ms.safari, { R7: {}, R9_last_15s: {} });
    for (const f of ['gpu_time_per_frame_ms_lowest_tier', 'gpu_time_per_frame_ms_top_tier']) for (const k of ['median', 'p95', 'method']) assert.ok(k in doc[f], `${f}.${k}`);
    assert.deepEqual(Object.keys(doc.device_loss_recovery), ['chrome', 'webkit', 'safari']);
    assert.deepEqual(Object.keys(doc.memory_mb), ['chrome', 'safari']);
    assert.deepEqual(Object.keys(doc.memory_mb.chrome), ['tab', 'gpu']);
    assert.deepEqual(doc.memory_mb.chrome.gpu, { resident: 700, peak: 760 });
    assert.deepEqual(Object.keys(doc.gates), spec.gateIds);
    for (const g of Object.values(doc.gates)) assert.deepEqual(Object.keys(g), ['result', 'evidence']);
    assert.equal(doc.raw_reports.length, 9);
  });

  test("a field the spec no longer lists isn't written, and the report says so", async () => {
    const text = readFileSync(DEFAULT_SPEC, 'utf8');
    const cut = text.replace(/\n {4}- field: memory_mb\n {6}what: [^\n]*\n/, '\n');
    assert.notEqual(cut, text, 'the spec copy lost its memory_mb field');
    const yaml = join(tmp.dir, 'm1-roost-without-memory.yaml');
    writeFileSync(yaml, cut);
    const team = join(tmp.dir, 'team-cut.yaml');
    writeFileSync(team, TEAM);
    const res = await report(team, { yaml, write: true });
    assert.ok(!('memory_mb' in res.measured));
    assert.ok(res.problems.some((p) => /no longer lists memory_mb/.test(p)));
    // the team's own memory_mb (empty) stays as it was
    const after = YAML.parse(readFileSync(team, 'utf8'));
    assert.equal(after.memory_mb, null);
  });
});

describe("--write: the merge into the team's m1-report.yaml", () => {
  test("keeps the team's fields, values and comments, and marks the harness's", async () => {
    const team = join(tmp.dir, 'team-merge.yaml');
    writeFileSync(team, TEAM);
    const res = await report(team, { write: true });
    assert.ok(res.problems.some((p) => /kept as team_<field>/.test(p)));
    const text = readFileSync(team, 'utf8');
    // the team's own comments and fields, word for word
    assert.ok(text.startsWith("# The team's report (a made-up one for the tests).\n"));
    assert.match(text, /engine: test engine 1\.0 # the team's own comment/);
    assert.match(text, /known_gaps:\n {2}- "none: a made-up build"/);
    assert.match(text, /hours_spent: 3/);
    // the team's own number moved to team_<field>, with its comments
    assert.match(text, /# the team timed it by hand\nteam_time_to_first_play_s:\n {2}mbps_25: 0\.4 # our stopwatch/);
    // the field the team left empty is filled, and keeps the team's comment above the harness's mark
    assert.match(text, new RegExp(`# left for the harness\\n# ${MARK.replace(/[()]/g, '\\$&')}\\nmemory_mb:\\n {2}chrome:`));
    const doc = YAML.parse(text);
    assert.equal(doc.time_to_first_play_s.mbps_25.median, 0.505);
    assert.deepEqual(doc.team_time_to_first_play_s, { mbps_25: 0.4 });
    assert.equal(doc.build.graphics_api.chrome, 'WebGPU');
    for (const f of Object.keys(res.measured)) assert.ok(f in doc, f);
    // a second --write replaces only the harness's own fields
    await report(team, { write: true });
    assert.equal(readFileSync(team, 'utf8'), text);
  });

  test("a later --write doesn't take the harness's earlier values for the team's", () => {
    const team = join(tmp.dir, 'team-twice.yaml');
    writeFileSync(team, 'known_gaps: []\n');
    mergeIntoTeamReport(team, { build_size: { disk_bytes: 1, network_bytes: 2 } });
    const r = mergeIntoTeamReport(team, { build_size: { disk_bytes: 3, network_bytes: 4 } }, { build_size: ['5% rule: a flag'] });
    assert.deepEqual(r.kept, []);
    const text = readFileSync(team, 'utf8');
    assert.ok(!text.includes('team_build_size'));
    assert.match(text, /# measured by the harness \(m1 report\)\n# 5% rule: a flag\nbuild_size:\n {2}disk_bytes: 3/);
  });

  test("a team report that isn't YAML is refused, untouched", () => {
    const team = join(tmp.dir, 'team-bad.yaml');
    writeFileSync(team, 'build: [unclosed\n');
    assert.throws(() => mergeIntoTeamReport(team, { gates: {} }), /isn't valid YAML/);
    assert.equal(readFileSync(team, 'utf8'), 'build: [unclosed\n');
  });
});
