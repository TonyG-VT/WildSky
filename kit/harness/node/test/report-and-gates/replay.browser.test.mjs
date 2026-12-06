// pages/replay.html in real browsers (kit/harness/DESIGN.md §7.7; gates, G8-math): the build server serves it
// as /m1-kit/pages/replay.html?m1-run=<id>, it runs the job set for the run through roost-core and posts env,
// golden and end as the probe does, and m1 report's G8 replay check passes on what it posted, in Chrome
// (channel chrome, headless, a fresh temporary profile), WebKit and Firefox. Then its failure paths in Chrome:
// the job or roost-core out of reach (void: the harness's fault), runJob throwing (an error for the lead), and
// a run the server doesn't know. The server listens on port 9458 (M1_TEST_PORT_REPLAY moves it), with the
// mkcert certificate in H/certs.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { startBuildServer } from '../../server/build-server.mjs';
import { compareGolden, loadRoostCore, makeJob, readGoldenCases } from '../../report/golden-job.mjs';
import { runReport } from '../../report/report.mjs';
import { ensureCerts } from '../server/helpers.mjs';
import { BUILD, scratch, writeKit, writeRun } from './fixtures.mjs';

const PORT = Number(process.env.M1_TEST_PORT_REPLAY ?? 9458);
const LAUNCH = {
  chrome: () => chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true, args: ['--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check'] }),
  webkit: () => webkit.launch({ headless: true }),
  firefox: () => firefox.launch({ headless: true }),
};

let tmp;
let server;
let kit;
let job;
let expected;
let jobPath;
let runsRoot;
const browsers = [];

before(async () => {
  tmp = scratch('replay');
  await ensureCerts();
  kit = await writeKit(tmp.dir);
  const staged = join(tmp.dir, 'staged');
  mkdirSync(staged, { recursive: true });
  writeFileSync(join(staged, 'index.html'), '<!doctype html><title>a stand-in build</title><p>nothing here: the replay page loads no build</p>\n');
  server = await startBuildServer({ name: 'replay-test', staged, plain: true, port: PORT, kitDataPath: kit.path, log: join(tmp.dir, 'server.ndjson') });
  const { core } = await loadRoostCore();
  const made = makeJob({ build: BUILD, goldenCases: readGoldenCases().cases, logs: [], core });
  job = made.job;
  expected = made.expected;
  jobPath = join(tmp.dir, 'job.json');
  writeFileSync(jobPath, `${JSON.stringify(job)}\n`);
  writeFileSync(`${jobPath}.expected.json`, `${JSON.stringify(expected)}\n`);
  runsRoot = join(tmp.dir, 'runs');
});

after(async () => {
  for (const b of browsers) await b.close().catch(() => {});
  if (server) await server.close();
  tmp?.remove();
});

let count = 0;
/**
 * A replay run as m1 run golden makes one: a golden run folder whose run.json names the job file, then the
 * replay's own folder (run.json with replay_of), registered with the server, the job set for it, and the page
 * opened. Resolves once its end line is posted: { id, dir, end, page }. route: { url pattern: fulfil options }.
 */
async function replayRun(browser, name, { route = {}, setJob = true, register = true } = {}) {
  count += 1;
  const golden = writeRun(runsRoot, { job: 'golden', sequence: 'golden', browser: name, kit, job_file: jobPath, mode: 'measure' }, {});
  const id = `replay-${name}-${process.pid}-${count}`;
  const run = writeRun(runsRoot, { id, job: 'golden', sequence: 'replay', browser: name, kit, replay_of: golden.id, mode: 'measure' }, {});
  if (register) server.registerRun({ id, dir: run.dir });
  if (setJob) server.setGoldenJob(id, job);
  let off = () => {};
  const ended = new Promise((resolve) => {
    off = server.onPost((runId, stream, lines) => {
      if (runId === id && stream === 'end') resolve(lines[0] ?? null);
    });
  });
  const context = await browser.newContext({ viewport: { width: kit.data.window.w, height: kit.data.window.h }, deviceScaleFactor: kit.data.window.dpr });
  const outside = [];
  await context.route('**', (r) => {
    const u = new URL(r.request().url());
    if (u.origin !== server.origin) {
      outside.push(u.href);
      return r.abort('blockedbyclient');
    }
    for (const [pattern, reply] of Object.entries(route)) if (u.pathname === pattern) return r.fulfill(reply);
    return r.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${server.origin}/m1-kit/pages/replay.html?m1-run=${encodeURIComponent(id)}`);
  let timer = null;
  const end = register ? await Promise.race([ended, new Promise((r) => (timer = setTimeout(() => r('timed out'), 60_000)))]) : null;
  clearTimeout(timer); // so a long allowance doesn't hold the test process open after
  off();
  await page.waitForFunction(() => window.__m1replay !== undefined, null, { timeout: 30_000 });
  const state = await page.evaluate(() => window.__m1replay);
  const status = await page.textContent('#status');
  await context.close();
  return { id, dir: run.dir, end, state, status, errors, outside };
}

const ndjson = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

describe('replay.html in Chrome, WebKit and Firefox', () => {
  for (const name of ['chrome', 'webkit', 'firefox']) {
    test(`${name}: the job runs through roost-core, the posts land in order, and G8's replay check passes`, async () => {
      const browser = await LAUNCH[name]();
      browsers.push(browser);
      const r = await replayRun(browser, name);
      assert.notEqual(r.end, 'timed out', 'the end line came');
      assert.deepEqual(r.errors, []);
      assert.deepEqual(r.outside, []);
      assert.equal(r.end.ok, true, JSON.stringify(r.end));
      assert.equal(r.end.void, null);
      assert.equal(r.end.summary.sequence, 'replay');
      assert.deepEqual(r.end.summary.golden, { job: job.id, cases: job.cases.length });
      assert.equal(r.end.summary.impl.name, 'roost-core');
      const env = ndjson(join(r.dir, 'probe', 'env.ndjson'));
      assert.equal(env.length, 1);
      assert.equal(env[0].page, 'replay');
      assert.equal(env[0].load, 1);
      assert.deepEqual(env[0].inner, [kit.data.window.w, kit.data.window.h]);
      const posts = ndjson(join(r.dir, 'probe', 'posts.ndjson'));
      assert.deepEqual(posts.map((p) => [p.seq, p.stream]), [[0, 'env'], [1, 'golden'], [2, 'end']]);
      const golden = ndjson(join(r.dir, 'probe', 'golden.ndjson'));
      const c = compareGolden(golden[0], expected);
      assert.equal(c.ok, true, JSON.stringify(c.mismatches));
      assert.equal(c.compared, job.cases.length);
      assert.match(r.status, /^Done: \d+ case\(s\) of job /);
      assert.equal(r.state.ok, true);
      await browser.close();
    });
  }

  test("m1 report reads the three replay runs: G8's replay check passes in each browser", async () => {
    const team = join(tmp.dir, 'team.yaml');
    writeFileSync(team, 'build: {}\n');
    const out = join(tmp.dir, 'report');
    await runReport({ build: BUILD, runDirs: [join(runsRoot, BUILD)], teamReport: team, allowTest: true, out, kitData: kit.path, judging: null, log: () => {} });
    const g8 = JSON.parse(readFileSync(join(out, 'gates', 'G8-math.json'), 'utf8'));
    for (const b of ['chrome', 'webkit', 'firefox']) {
      const c = g8.checks.find((x) => x.id === `${b} replay: replay`);
      assert.ok(c, `${b} replay: replay`);
      assert.equal(c.result, 'pass', JSON.stringify(c.why));
      assert.equal(c.values.compared, job.cases.length);
    }
  });
});

describe("replay.html's failure paths (Chrome)", () => {
  let browser;
  before(async () => {
    browser = await LAUNCH.chrome();
    browsers.push(browser);
  });

  test("the job out of reach: the run is void, the harness's fault", async () => {
    const r = await replayRun(browser, 'chrome', { route: { '/m1-kit/golden-job': { status: 500, contentType: 'text/plain', body: 'made-up failure' } } });
    assert.equal(r.end.ok, false);
    assert.match(r.end.void, /^harness: replay\.html couldn't get the job: \/m1-kit\/golden-job: HTTP 500/);
    assert.equal(r.end.error, null);
    assert.deepEqual(ndjson(join(r.dir, 'probe', 'posts.ndjson')).map((p) => p.stream), ['env', 'end']);
    assert.match(r.status, /didn't run/);
  });

  test('roost-core out of reach or without runJob: void', async () => {
    const r = await replayRun(browser, 'chrome', { route: { '/m1-kit/roost-core.mjs': { status: 200, contentType: 'text/javascript', body: 'export const nothing = 1;\n' } } });
    assert.match(r.end.void, /^harness: replay\.html couldn't load roost-core: roost-core\.mjs has no runJob/);
  });

  test("runJob throwing is an error for the lead, not void", async () => {
    const r = await replayRun(browser, 'chrome', { route: { '/m1-kit/roost-core.mjs': { status: 200, contentType: 'text/javascript', body: "export function runJob() { throw new TypeError('made up for the test'); }\n" } } });
    assert.equal(r.end.void, null);
    assert.equal(r.end.error, "replay: roost-core's runJob threw TypeError: made up for the test");
    assert.deepEqual(ndjson(join(r.dir, 'probe', 'posts.ndjson')).map((p) => p.stream), ['env', 'end']);
  });

  test("a run the server doesn't know: the page stops, says why, and posts nothing", async () => {
    const r = await replayRun(browser, 'chrome', { register: false, setJob: false });
    assert.equal(r.state.ok, false);
    assert.match(r.state.error, /post env seq 0: HTTP 404/);
    assert.match(r.status, /stopped/);
  });
});
