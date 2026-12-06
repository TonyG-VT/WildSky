// The measured jobs end to end (kit/harness/DESIGN.md §7.2 to §7.5), through `m1 run` as the lead runs it, on
// the mock build served by the real build server with the real probe. Headed jobs run headless here
// (--headless: a test run, m1-hz 60, never a measurement); tools/test.mjs runs them one file at a time.
// Placeholder kit data and --test-overrides make every run test: true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scratch, kitFiles, mockBuild, commonFlags, m1, runsOf, readJson, readNdjson, ensureCerts, PORT } from './helpers.mjs';
import { pngSize } from '../../driver/capture.mjs';

const s = scratch('measured');
let flags = null, staged = null, kit = null;
const methodPath = join(s.dir, 'gpu-method.json');

test.before(async () => {
  await ensureCerts();
  const k = await kitFiles(s.dir);
  kit = k.kit;
  flags = commonFlags(s.dir, k);
  staged = await mockBuild();
});
test.after(() => s.remove());

const build = () => ['--build', 'mock', '--staged', staged, '--port', String(PORT.a)];
const runsFor = (job) => runsOf(s.dir, 'mock').filter((r) => r.json.job === job);
const okRun = (r) => {
  assert.equal(r.json.result, 'ok', `${r.json.id}: ${r.json.why}`);
  assert.equal(r.json.test, true);
  assert.equal(r.json.format, 'm1-run/1');
};

test('m1 gpu-method --probe decides without recording, and says why', async () => {
  const res = await m1(['gpu-method', '--probe', '--out', methodPath]);
  assert.equal(res.code, 0, res.out);
  const m = readJson(methodPath);
  // measurement.gpu_time (kit 1.0.0): xctrace when Instruments records without a password, else the GPU time macOS
  // counts for Chrome's GPU process; the probe picks nothing else (chrome-trace and iokit are --set test options)
  assert.ok(['xctrace', 'gpu-process-time'].includes(m.method), m.method);
  assert.equal(m.by, 'm1 gpu-method --probe');
  assert.ok(m.evidence && typeof m.evidence.why === 'string' && m.evidence.rights);
  // without Developer Mode xctrace would prompt, so gpu-process-time, whatever gpuproc.py finds just now (a
  // warning in why when it finds no process with GPU time)
  const gpOk = (m.evidence.gpuproc?.with_gpu_time ?? 0) > 0;
  if (!m.evidence.developer_mode) {
    assert.equal(m.method, 'gpu-process-time', JSON.stringify(m.evidence.gpuproc));
    assert.equal(/Warning: gpuproc\.py found no process with GPU time/.test(m.evidence.why), !gpOk, m.evidence.why);
  }
});

test('warm: the tab found by the burst, its resident and peak footprint, the GPU process\'s, with the other tabs open', async () => {
  const res = await m1(['run', 'warm', ...build(), ...flags, '--headless']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsFor('warm');
  assert.equal(runs.length, 1);
  const r = runs[0];
  okRun(r);
  assert.equal(r.json.sequence, 'warm-measure');
  assert.equal(r.json.harness_run.hz, 60);
  assert.equal(r.json.harness_run.other_tabs, true);
  assert.match(r.json.url, /[?&]m1-hz=60(&|$)/);
  assert.ok(r.json.notes.some((n) => /--headless/.test(n)));
  const mem = readJson(join(r.dir, 'memory.json'));
  assert.equal(mem.format, 'm1-memory/1');
  assert.equal(mem.found_by, 'burst');
  assert.ok(mem.tab.resident > 1e6 && mem.tab.peak >= mem.tab.resident, JSON.stringify(mem.tab));
  assert.ok(mem.gpu.resident > 1e6 && mem.gpu.peak >= mem.gpu.resident, JSON.stringify(mem.gpu));
  assert.equal(mem.resident_at, 'end of the measured routes');
  const lines = readNdjson(join(r.dir, 'memory.ndjson'));
  assert.ok(lines.length >= 3);
  assert.ok(lines.some((l) => l.tab && l.tab.pid === mem.tab.pid), 'rounds after the burst name the tab');
  assert.ok(lines.every((l) => l.gpu === null || l.gpu.pid === mem.gpu.pid));
  const proxy = readNdjson(join(r.dir, 'proxy.ndjson'));
  assert.ok(proxy.some((l) => l.target === `127.0.0.1:${PORT.tabs}` && l.allowed === true), 'the other tabs came from the tabs origin, through the run\'s proxy');
  assert.ok(proxy.filter((l) => l.method === 'CONNECT' && l.allowed).every((l) => [`localhost:${PORT.a}`, `127.0.0.1:${PORT.tabs}`].includes(l.target)), 'nothing else was let through');
  const cond = readJson(join(r.dir, 'conditions.json'));
  assert.equal(cond.tabs_open, true);
  assert.ok(cond.idle && typeof cond.idle.cpu === 'number');
  assert.ok(cond.during && cond.during.samples >= 1, 'the other-work watch ran');
  assert.equal(cond.browser.name, 'chrome');
});

test('gpu: both tiers, the frame cross-check passing over R7 and R9, and GPU time per frame by R9 phase', async () => {
  const res = await m1(['run', 'gpu', ...build(), ...flags, '--headless', '--gpu-method', methodPath]);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsFor('gpu');
  assert.deepEqual(runs.map((r) => [r.json.sequence, r.json.tier]), [['gpu-r9', 'top'], ['gpu-r9-lowest', 'lowest']]);
  const method = readJson(methodPath).method;
  for (const r of runs) {
    okRun(r);
    const g = readJson(join(r.dir, 'gpu.json'));
    assert.equal(g.format, 'm1-gpu/1');
    assert.equal(g.method, method);
    assert.equal(g.tier, r.json.tier);
    assert.equal(g.cross_check.pass, true, JSON.stringify(Object.fromEntries(Object.entries(g.traces).map(([k, v]) => [k, v.cross_check]))));
    assert.ok(g.traces['R9-busiest#1'], 'R9 traced');
    for (const [name, t] of Object.entries(g.traces)) {
      assert.ok(existsSync(join(r.dir, t.trace_file)) && statSync(join(r.dir, t.trace_file)).size === t.events.gz_bytes, `${name}: the trace is kept`);
      assert.equal(t.data_loss, false);
    }
    for (const phase of ['R9-busiest#1', 'R9-last15#1']) {
      const p = g.phases[phase];
      assert.ok(p, `${phase} has its GPU time`);
      assert.equal(p.tier, r.json.tier);
      assert.equal(p.method, method);
      assert.ok(p.n > 100 && p.median > 0 && p.p95 >= p.median, `${phase}: ${JSON.stringify(p)}`);
    }
    assert.equal(existsSync(join(r.dir, 'memory.json')), false, 'no memory sampling in the gpu job');
  }
  assert.ok(readJson(join(runs[0].dir, 'gpu.json')).traces['R7-playthrough#1'], 'R7 traced at the top tier');
  assert.equal(runs[1].json.after_run, runs[0].json.id, 'the lowest tier ran in the same tab, after the top tier');
});

test('download: both speeds, bytes to each mark, time to first play, the first-play check, the engine\'s own code', async () => {
  const report = join(s.dir, 'team-report.yaml');
  writeFileSync(report, 'engine_files:\n  - src/main.js\n  - src/gpu.js\n  - path: roost-core.mjs\n  - world.json\n');
  const res = await m1(['run', 'download', ...build(), ...flags, '--headless', '--reps', '1', '--team-report', report]);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsFor('download');
  assert.equal(runs.length, 2);
  const by = {};
  for (const r of runs) {
    okRun(r);
    const d = readJson(join(r.dir, 'download.json'));
    by[d.speed] = d;
    assert.equal(d.format, 'm1-download/1');
    assert.equal(d.rep, 1);
    assert.deepEqual(d.throttle, { down_bps: kit.n[`${d.speed}_down_bps`], up_bps: kit.n[`${d.speed}_up_bps`], rtt_ms: kit.n[`${d.speed}_rtt_ms`] }, 'the kit\'s speeds');
    assert.ok(d.marks_ms.first_interactive_frame > 0 && d.marks_ms.first_play >= d.marks_ms.first_interactive_frame);
    assert.equal(d.ttfp_s, Math.round(d.marks_ms.first_play) / 1000);
    assert.ok(d.bytes.first_interactive_frame > 10_000 && d.bytes.first_play >= d.bytes.first_interactive_frame && d.bytes.total >= d.bytes.first_play);
    assert.ok(d.first_play_check && Array.isArray(d.first_play_check.walks), 'the first-play check ran');
    assert.deepEqual(d.other_origins, []);
    // the engine's code among the listed files (.js, .mjs, .wasm), counted from the network log by hand
    assert.deepEqual(d.engine_files.runtime_code, ['src/main.js', 'src/gpu.js', 'roost-core.mjs']);
    const net = readNdjson(join(r.dir, 'network.ndjson'));
    const want = net.filter((x) => !x.harness && ['/src/main.js', '/src/gpu.js', '/roost-core.mjs'].includes(x.path)).reduce((a, x) => a + x.encoded_bytes, 0);
    assert.ok(want > 0);
    assert.equal(d.bytes.engine_runtime, want);
    // how each request's chunk bytes were found (driver/network.mjs chunkBytes, DESIGN.md §7.4): a request with no
    // total served as identity counts its body ('body'); this plain folder is served as is, so nothing is 'scaled'
    // by a Brotli share (review finding, 2026-11-05)
    const kinds = [...new Set(net.map((x) => x.chunk_bytes))];
    assert.ok(kinds.every((k) => ['encoded', 'shared', 'scaled', 'body', 'decoded'].includes(k)), JSON.stringify(kinds));
    assert.ok(!kinds.includes('scaled'), JSON.stringify(kinds));
    // the known file set: each build file fetched counts its size on disk (served as is: a plain folder) and
    // its response headers
    let checked = 0;
    for (const x of net.filter((y) => !y.harness && y.status === 200 && y.path && !y.cached && y.protocol === 'h2')) {
      const file = join(staged, x.path.slice(1));
      if (!existsSync(file) || !statSync(file).isFile()) continue;
      const size = statSync(file).size;
      assert.ok(x.encoded_bytes >= size && x.encoded_bytes <= size + 2000, `${x.path}: ${x.encoded_bytes} network bytes for ${size} on disk`);
      checked++;
    }
    assert.ok(checked >= 5, `${checked} files checked against their size`);
    if (d.speed === 'slow') {
      // under the slow throttle the bytes can't arrive faster than the speed allows
      const got = net.filter((y) => y.end_ms != null && !y.cached && y.encoded_bytes > 0);
      const span = Math.max(...got.map((y) => y.end_ms)) - Math.min(...got.map((y) => y.start_ms));
      const bytes = got.reduce((a, y) => a + y.encoded_bytes, 0);
      const floor = ((bytes * 8) / kit.n.slow_down_bps) * 1000;
      assert.ok(span >= 0.9 * floor, `${bytes} bytes arrived in ${span} ms; the slow speed allows no less than ${Math.round(floor)} ms`);
    }
    assert.equal(r.json.harness_run.throttle.down_bps, kit.n[`${d.speed}_down_bps`]);
    assert.equal(existsSync(join(r.dir, 'memory.json')), false, 'no memory sampling in the download job');
  }
  assert.ok(by.slow.ttfp_s > by.fast.ttfp_s, `slow ${by.slow.ttfp_s} s, fast ${by.fast.ttfp_s} s`);
});

test('load-check: the page\'s title and text, its source, and the screens before the first interactive frame', async () => {
  const res = await m1(['run', 'load-check', ...build(), ...flags, '--headless']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const [r] = runsFor('load-check');
  okRun(r);
  const page = readJson(join(r.dir, 'page.json'));
  assert.equal(page.format, 'm1-page/1');
  assert.equal(typeof page.title, 'string');
  assert.ok(Array.isArray(page.attrs));
  const html = readFileSync(join(r.dir, 'page.html'), 'utf8');
  assert.match(html, /<html/i);
  const index = readNdjson(join(r.dir, 'screens', 'index.ndjson'));
  assert.ok(index.length >= 1);
  for (const row of index) {
    const png = readFileSync(join(r.dir, row.file));
    assert.deepEqual(pngSize(png), row.size);
  }
  assert.equal(readdirSync(join(r.dir, 'screens')).filter((n) => n.endsWith('.png')).length, index.length);
});
