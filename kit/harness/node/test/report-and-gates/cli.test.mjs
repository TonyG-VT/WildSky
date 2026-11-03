// The report-and-gates unit's commands through bin/m1.mjs (kit/harness/DESIGN.md §12): list flags, wrong usage
// (exit 2), test runs only with --allow-test, the stand-in scene only for test runs, and the exit codes 0, 1
// and 3. Each command runs as its own process, as the lead runs it.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spreadLists } from '../../report/cli.mjs';
import { NODE_DIR } from '../../lib/paths.mjs';
import { BUILD, endLine, madeUpWorld, scratch, stateLines, writeKit, writeRun } from './fixtures.mjs';

let tmp;
let kit;
let runs;
let team;
let world;
before(async () => {
  tmp = scratch('cli');
  kit = await writeKit(tmp.dir);
  runs = join(tmp.dir, 'runs');
  const state = stateLines(10, (i) => ({ player: { position: [i * 0.1, 0, 12], grounded: true, facing: 0 }, vis_points: [[i * 0.1, 0.6, 12]], render_size: [1920, 1080], tier: 'top' }));
  writeRun(runs, { job: 'check', sequence: 'g3-skip', kit, mode: 'check' }, { 'probe/state.ndjson': state, 'probe/end.ndjson': [endLine({ sequence: 'g3-skip', mode: 'check' })] });
  team = join(tmp.dir, 'm1-report.yaml');
  writeFileSync(team, 'build:\n  engine: made up\n');
  world = join(tmp.dir, 'world.json');
  writeFileSync(world, JSON.stringify(madeUpWorld()));
});
after(() => tmp?.remove());

function m1(...args) {
  const r = spawnSync(process.execPath, [join(NODE_DIR, 'bin', 'm1.mjs'), ...args], { encoding: 'utf8', cwd: NODE_DIR, env: { ...process.env, M1_HOME: join(tmp.dir, 'home') } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

describe('spreadLists: --runs A B C', () => {
  test('bare values after a list flag each become one more of it; other flags are left alone', () => {
    assert.deepEqual(spreadLists(['--runs', 'a', 'b', 'c', '--build', 'x']), ['--runs', 'a', '--runs', 'b', '--runs', 'c', '--build', 'x']);
    assert.deepEqual(spreadLists(['--runs=a', 'b']), ['--runs=a', '--runs', 'b']);
    assert.deepEqual(spreadLists(['--peers', 'p1', 'p2', '--write', '--letter', 'A', 'B']), ['--peers', 'p1', '--peers', 'p2', '--write', '--letter', 'A', '--letter', 'B']);
    assert.deepEqual(spreadLists(['--build', 'x', 'y']), ['--build', 'x', 'y']);
    assert.deepEqual(spreadLists([]), []);
  });
});

describe('wrong usage exits 2 and says how', () => {
  test('m1 report needs --build, --runs and a --team-report that exists', () => {
    for (const args of [
      ['report', '--runs', runs, '--team-report', team],
      ['report', '--build', BUILD, '--team-report', team],
      ['report', '--build', BUILD, '--runs', runs],
      ['report', '--build', BUILD, '--runs', runs, '--team-report', join(tmp.dir, 'missing.yaml')],
    ]) {
      const r = m1(...args);
      assert.equal(r.code, 2, `${args.join(' ')}: ${r.err}`);
      assert.match(r.err, /usage: m1 report --build NAME/);
    }
  });

  test("--stand-in-scene is the harness's own: m1 report needs --allow-test with it, m1 analyze test runs", () => {
    const r = m1('report', '--build', BUILD, '--runs', runs, '--team-report', team, '--stand-in-scene', world);
    assert.equal(r.code, 2);
    assert.match(r.err, /--stand-in-scene is for the harness's own tests: it needs --allow-test/);
    const real = join(tmp.dir, 'real-runs');
    const run = writeRun(real, { job: 'check', sequence: 'g3-skip', kit, test: false }, { 'probe/end.ndjson': [endLine({ sequence: 'g3-skip' })] });
    const a = m1('analyze', '--run', run.dir, '--kit-data', kit.path, '--stand-in-scene', world);
    assert.equal(a.code, 2);
    assert.match(a.err, /--stand-in-scene is for test runs only/);
  });

  test("--chromium-as-chrome and --webkit-as-safari are the harness's own: m1 report needs --allow-test with them", () => {
    for (const flag of ['--chromium-as-chrome', '--webkit-as-safari']) {
      const r = m1('report', '--build', BUILD, '--runs', runs, '--team-report', team, flag);
      assert.equal(r.code, 2, `${flag}: ${r.err}`);
      assert.match(r.err, new RegExp(`${flag} is for the harness's own tests: it needs --allow-test`));
    }
  });

  test('the other commands refuse what they cannot take', () => {
    const cases = [
      [['analyze'], /give --run DIR or --all DIR/],
      [['golden-job', '--build', BUILD, '--out', join(tmp.dir, 'job.json')], /--runs is required/],
      [['letters', '--pack', 'nonsense', '--builds', `a=${runs}`, '--out', tmp.dir, '--judging', join(tmp.dir, 'j')], /--pack is one of/],
      [['letters', '--pack', 'gate', '--builds', 'nodir', '--out', tmp.dir, '--judging', join(tmp.dir, 'j')], /--builds takes NAME=DIR pairs/],
      [['verdict', '--pack', 'p', '--letter', 'A', '--critic', 'c', '--result', 'pass', '--gate', 'G14'], /--gate needs --line N/],
      [['verdict', '--pack', 'p', '--critic', 'c', '--set-aside', '--line', '2'], /give one --letter/],
      [['verdict', '--pack', 'p', '--letter', 'A', 'B', '--critic', 'c', '--result', 'pass'], /one --letter a verdict/],
    ];
    for (const [args, why] of cases) {
      const r = m1(...args);
      assert.equal(r.code, 2, `${args.join(' ')}: ${r.err}`);
      assert.match(r.err, why);
    }
  });
});

describe('what the commands give', () => {
  test('test runs are refused without --allow-test (exit 1), and with it the report exits 3 while the lead is needed', () => {
    const refused = m1('report', '--build', BUILD, '--runs', join(runs, BUILD), '--team-report', team, '--kit-data', kit.path, '--out', join(tmp.dir, 'out-refused'));
    assert.equal(refused.code, 1);
    assert.match(refused.err, /m1 report takes them only with --allow-test/);
    // a folder above the build's runs folder holds no run folders itself
    const above = m1('report', '--build', BUILD, '--runs', runs, '--team-report', team, '--kit-data', kit.path, '--allow-test', '--out', join(tmp.dir, 'out-above'));
    assert.equal(above.code, 1);
    assert.match(above.err, /no run folders under .*: --runs takes run folders, or folders of them such as H\/runs\/<build>/);
    const out = join(tmp.dir, 'out');
    const r = m1('report', '--build', BUILD, '--runs', join(runs, BUILD), '--team-report', team, '--kit-data', kit.path, '--out', out, '--judging', join(tmp.dir, 'judging'), '--allow-test', '--stand-in-scene', world);
    assert.equal(r.code, 3, r.err);
    assert.match(r.out, /^m1 report synth: 1 runs counted/);
    assert.match(r.out, /needs-lead +G14-movement/);
    for (const f of ['gates.json', 'checks.json', 'reruns.json', 'measured.yaml']) assert.ok(existsSync(join(out, f)), f);
    // without --write the team's report is left as it was
    assert.equal(readFileSync(team, 'utf8'), 'build:\n  engine: made up\n');
  });

  test('m1 analyze writes metrics.json beside each run; m1 golden-job writes the job and its answers', () => {
    const a = m1('analyze', '--all', join(runs, BUILD), '--kit-data', kit.path, '--stand-in-scene', world);
    assert.ok([0, 1].includes(a.code), a.err);
    assert.match(a.out, /\d+ pass, \d+ fail, \d+ need the lead → .*metrics\.json/);
    const job = join(tmp.dir, 'job.json');
    const g = m1('golden-job', '--build', BUILD, '--runs', join(runs, BUILD), '--out', job);
    assert.equal(g.code, 0, g.err);
    assert.match(g.out, /^golden job synth-[0-9a-f]{12}: \d+ golden case\(s\), 0 log\(s\) from 0 run\(s\)/);
    const j = JSON.parse(readFileSync(job, 'utf8'));
    const e = JSON.parse(readFileSync(`${job}.expected.json`, 'utf8'));
    assert.equal(j.format, 'm1-golden-job/1');
    assert.equal(e.job, j.id);
    assert.equal(e.cases.length, j.cases.length);
    assert.ok(j.cases.every((c) => c.steps.every((s) => !('answer' in s))), 'the job carries no answers');
  });
});

describe('the test-only browser aliases (integration, 2026-11-03)', () => {
  test('Chromium is read as Chrome; WebKit as Safari only for the Safari stand-in runs', async () => {
    const { aliasBrowsers } = await import('../../report/report.mjs');
    const metas = [
      { id: 'a', browser: 'chromium', meta: {} },
      { id: 'b', browser: 'webkit', meta: { stand_in_for: 'safari' } },
      { id: 'c', browser: 'webkit', meta: { stand_in_for: null } },
      { id: 'd', browser: 'chrome', meta: {} },
      { id: 'e', browser: 'firefox', meta: {} },
    ];
    assert.deepEqual(aliasBrowsers(metas, { chromium: 'chrome', webkit: 'safari' }), { chrome: 1, safari: 1 });
    assert.deepEqual(metas.map((m) => [m.id, m.browser, m.browserRan ?? null]), [['a', 'chrome', 'chromium'], ['b', 'safari', 'webkit'], ['c', 'webkit', null], ['d', 'chrome', null], ['e', 'firefox', null]]);
    const only = [{ id: 'f', browser: 'webkit', meta: { stand_in_for: 'safari' } }];
    assert.deepEqual(aliasBrowsers(only, { chromium: 'chrome' }), {}, 'no --webkit-as-safari: the stand-in stays WebKit');
    assert.equal(only[0].browser, 'webkit');
  });
});
