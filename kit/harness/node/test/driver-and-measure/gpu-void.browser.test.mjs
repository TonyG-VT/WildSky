// A run Chrome draws in software, or with WebGL, WebGPU, GPU compositing or GPU raster unavailable, is a machine
// fault and voids (kit/harness/DESIGN.md §7.9; review finding, 2026-11-05): session.mjs reads SystemInfo.getInfo
// right after the navigation and at the run's end, keeps both answers in conditions.json (gpu) and run.json
// (browser.gpu), and throws VoidRun('gpu: ...') on launch.mjs gpuProblems. Here the real answer at the start is
// this Mac's Apple GPU in hardware, and a stand-in answer (spec.gpuInfo, the harness's own tests) of webgl
// 'unavailable_software' at the end, or a SwiftShader renderer at the start, voids the run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { gpuInfo, gpuProblems, GPU_FEATURES } from '../../driver/launch.mjs';
import { openEnv, runOnce } from '../../driver/jobs/session.mjs';
import { scratch, kitFiles, mockBuild, ensureCerts, readJson, PORT } from './helpers.mjs';

const HEALTHY = {
  feature_status: { webgl: 'enabled', webgpu: 'enabled', gpu_compositing: 'enabled', rasterization: 'enabled' },
  gl_renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Version 27.0.1 (Build 26A434))',
  devices: [],
};

test('gpuProblems: the Apple GPU in hardware gives none; software, a missing feature or another GPU each give one', () => {
  assert.deepEqual(gpuProblems(HEALTHY), []);
  assert.deepEqual(gpuProblems(null), []);
  assert.deepEqual(gpuProblems({ ...HEALTHY, feature_status: { ...HEALTHY.feature_status, webgl: 'unavailable_software' } }), ['webgl is unavailable_software']);
  assert.deepEqual(gpuProblems({ ...HEALTHY, feature_status: { ...HEALTHY.feature_status, gpu_compositing: 'disabled_software', rasterization: 'unavailable_off' } }), ['gpu_compositing is disabled_software', 'rasterization is unavailable_off']);
  assert.match(gpuProblems({ ...HEALTHY, gl_renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' })[0], /^the renderer is software: /);
  assert.match(gpuProblems({ ...HEALTHY, gl_renderer: 'ANGLE (AMD, AMD Radeon Pro 5500M OpenGL Engine)' })[0], /^the renderer isn't the Apple GPU: /);
  // a feature or renderer Chrome doesn't list gives nothing: a later Chrome may rename them
  assert.deepEqual(gpuProblems({ feature_status: { webgl: null, webgpu: 'enabled', gpu_compositing: null, rasterization: 'enabled' }, gl_renderer: null, devices: [] }), []);
});

let s, env, k;
test.before(async () => {
  await ensureCerts();
  s = scratch('gpu-void');
  k = await kitFiles(s.dir);
  const staged = await mockBuild();
  env = await openEnv({
    build: { name: 'mock', staged, port: PORT.a, page: 'index.html', plain: true },
    kitPath: k.kitPath, overridesPath: k.shortPath, runsDir: join(s.dir, 'runs'), profilesDir: join(s.dir, 'profiles'),
    lock: join(s.dir, 'machine.lock'), tabsPort: PORT.tabs, proxyPort: PORT.proxy,
    idle: { cpu_pct: 100, gpu_pct: 100, wait_s: 0, window_s: 1 }, headless: true, say: () => {},
  });
});
test.after(async () => {
  if (env) await env.close();
  s?.remove();
});

const spec = (gpu) => ({ job: 'check', seq: 'g3-skip', tier: 'top', browser: 'chrome', mode: 'check', gpuInfo: gpu });

test("this Mac's real answer passes and is kept; webgl unavailable_software at the run's end voids it", async () => {
  const seen = [];
  const r = await runOnce(env, spec(async (at, run) => {
    seen.push(at);
    if (at === 'start') return gpuInfo(run.handle);
    return { ...HEALTHY, feature_status: { ...HEALTHY.feature_status, webgl: 'unavailable_software' } };
  }));
  assert.deepEqual(seen, ['start', 'end']);
  assert.equal(r.run.json.result, 'void');
  assert.match(r.run.json.why, /^gpu: webgl is unavailable_software \(SystemInfo\.getInfo at the run's end\)/);
  const cond = readJson(join(r.dir, 'conditions.json'));
  const run = readJson(join(r.dir, 'run.json'));
  for (const g of [cond.gpu, run.browser.gpu]) {
    assert.deepEqual(Object.keys(g.start.feature_status), GPU_FEATURES);
    assert.deepEqual(gpuProblems(g.start), [], `the real answer: ${JSON.stringify(g.start)}`);
    assert.match(g.start.gl_renderer, /Apple/);
    assert.ok(g.start.devices.length >= 1);
    assert.equal(g.end.feature_status.webgl, 'unavailable_software');
  }
});

test('a SwiftShader renderer right after the navigation voids the run before the probe ends', async () => {
  const seen = [];
  const r = await runOnce(env, spec(async (at) => {
    seen.push(at);
    return { ...HEALTHY, gl_renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' };
  }));
  assert.deepEqual(seen, ['start']);
  assert.equal(r.run.json.result, 'void');
  assert.match(r.run.json.why, /^gpu: the renderer is software: .*SwiftShader.* \(SystemInfo\.getInfo at the run's start\)/);
});
