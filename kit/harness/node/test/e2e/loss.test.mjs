// G6 on the mock build (kit/harness/DESIGN.md §5.7, §9.3, §11, §14): every device loss recovers and passes
// G6 in Chrome and WebKit, on WebGPU and on WebGL2, inside the page and with ?m1-recover=reload, at each of
// the three moments; in Chrome through a real GPU process crash (the driver's crash-gpu, as CDP
// Browser.crashGpuProcess), in WebKit through __m1.loseDevice(). no-recover, reload-twice, lost-roost and
// error-text each fail G6. The soak passes G6 and G4's shares, reload fails the soak and slow fails G4.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

const MOMENTS = ['load', 'follow', 'chimes'];
const PATHS = ['webgpu', 'webgl2'];
const WAYS = ['in-page', 'reload'];

function lossRuns(browser) {
  const specs = [];
  for (const moment of MOMENTS) for (const gpu of PATHS) for (const way of WAYS) specs.push({ moment, gpu, way });
  // the chimes runs play longest, so they go first
  specs.sort((a, b) => (b.moment === 'chimes') - (a.moment === 'chimes'));
  return specs.map((spec) => async (port) => {
    const query = { ...(spec.gpu === 'webgl2' ? { 'm1-gpu': 'webgl2' } : {}), ...(spec.way === 'reload' ? { 'm1-recover': 'reload' } : {}) };
    const r = await mockRun(`g6-loss-${spec.moment}`, { port, browser, crash: browser === 'chrome', query, label: `g6-${browser}-${spec.moment}-${spec.gpu}-${spec.way}` });
    return { ...r, spec };
  });
}

function assertRecovered(r, browser) {
  ok(r);
  const { moment, gpu, way } = r.spec;
  const what = `${browser} ${moment} ${gpu} ${way}`;
  assert.ok(C.runEnded(r.run).pass, `${what}: ${told(C.runEnded(r.run), r)}`);
  const g6 = C.g6Loss(r.run, F.kit, { moment });
  assert.ok(g6.pass, `${what}: ${told(g6, r)}`);
  assert.equal(g6.info.way, way, `${what}: recovered ${g6.info.way}`);
  assert.equal(r.end.summary.loss.way, way, `${what}: the probe says ${r.end.summary.loss.way}`);
  const paths = new Set(r.run.graphics.filter((g) => g.kind === 'path').map((g) => g.path));
  assert.deepEqual([...paths], [gpu], `${what}: graphics paths ${[...paths]}`);
  if (browser === 'chrome') {
    assert.equal(r.end.summary.driver, true, `${what}: the probe saw the driver`);
    assert.ok(r.seen.some((x) => x.type === 'crash-gpu'), `${what}: the loss came through crash-gpu (${JSON.stringify(r.seen)})`);
  }
  // the build's own record of it: one device-lost, then a device-restored
  const types = r.run.events.map((e) => e.type);
  assert.equal(types.filter((t) => t === 'device-lost').length, 1, `${what}: ${types.join(' ')}`);
  assert.ok(types.includes('device-restored'), `${what}: no device-restored`);
}

test('every loss recovers and passes G6 in Chrome, through a GPU process crash', async () => {
  const runs = await onPorts(lossRuns('chrome'));
  for (const r of runs) assertRecovered(r, 'chrome');
  for (const r of runs) r.remove();
});

test('every loss recovers and passes G6 in WebKit, through loseDevice()', async () => {
  const runs = await onPorts(lossRuns('webkit'));
  for (const r of runs) assertRecovered(r, 'webkit');
  for (const r of runs) r.remove();
});

test('no-recover, reload-twice, lost-roost and error-text each fail G6', async () => {
  const [never, twice, lostRoost, errorText] = await onPorts([
    (port) => mockRun('g6-loss-follow', { port, query: { 'm1-fault': 'no-recover' }, label: 'no-recover' }),
    (port) => mockRun('g6-loss-follow', { port, query: { 'm1-fault': 'reload-twice' }, label: 'reload-twice' }),
    (port) => mockRun('g6-loss-chimes', { port, query: { 'm1-fault': 'lost-roost', 'm1-recover': 'reload' }, label: 'lost-roost' }),
    (port) => mockRun('g6-loss-follow', { port, query: { 'm1-fault': 'error-text' }, label: 'error-text' }),
  ]);
  const fails = (r, moment, re) => {
    ok(r);
    const g6 = C.g6Loss(r.run, F.kit, { moment });
    assert.equal(g6.pass, false, told(g6, r));
    assert.ok(g6.fails.some((f) => re.test(f)), told(g6, r));
  };
  fails(never, 'follow', /never recovered/);
  fails(twice, 'follow', /more than one reload/);
  fails(lostRoost, 'chimes', /the tally changed: 10\/10 → 3\/3/);
  fails(errorText, 'follow', /new visible text after the loss: Graphics error/);
  for (const r of [never, twice, lostRoost, errorText]) r.remove();
});

test('the soak passes G6 and G4 shares in every measured phase; reload fails the soak and slow fails G4', async () => {
  // one at a time: G4's shares are frame timing
  const [soak, reload, slow] = await onPorts(
    [
      (port) => mockRun('warm-measure', { port, query: { 'm1-hz': 60 }, more: { repeats: 1 }, ms: 600_000 }),
      (port) => mockRun('warm-measure', { port, query: { 'm1-hz': 60, 'm1-fault': 'reload' }, more: { repeats: 0 }, label: 'warm-reload' }),
      (port) => mockRun('warm-measure', { port, query: { 'm1-hz': 60, 'm1-fault': 'slow' }, more: { repeats: 0 }, label: 'warm-slow' }),
    ],
    1,
  );
  ok(soak);
  for (const c of [C.runEnded(soak.run), C.g6Soak(soak.run)]) assert.ok(c.pass, told(c, soak));
  const phases = [...new Set(soak.run.phases.filter((p) => p.edge === 'start' && p.name !== 'burst').map((p) => p.name))];
  for (const want of ['soak', 'R7-playthrough#1', 'R9-busiest#1']) assert.ok(phases.includes(want), `phase ${want} in ${phases}`);
  for (const phase of phases) {
    const g4 = C.g4Shares(soak.run, F.kit, phase);
    assert.ok(g4.pass, `${phase}: ${told(g4, soak)}`);
  }
  assert.ok(soak.end.summary.window.raf_hz > 59 && soak.end.summary.window.raf_hz < 61, JSON.stringify(soak.end.summary.window));
  ok(reload);
  const s6 = C.g6Soak(reload.run);
  assert.equal(s6.pass, false, told(s6, reload));
  assert.ok(s6.fails.some((f) => /2 page loads/.test(f)), told(s6, reload));
  ok(slow);
  assert.ok(C.g6Soak(slow.run).pass, told(C.g6Soak(slow.run), slow));
  const g4 = C.g4Shares(slow.run, F.kit, 'soak');
  assert.equal(g4.pass, false, told(g4, slow));
  for (const r of [soak, reload, slow]) r.remove();
});
