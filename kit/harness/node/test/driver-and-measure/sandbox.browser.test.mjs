// Chrome's own OS sandbox stays on (kit/harness/DESIGN.md §7.1; review finding SEC-1, 2026-11-05): for every
// kind of Chrome launch the harness makes (the builder check's, a measured job's, G6's crashable runs', Playwright's
// Chromium chosen with --browser chromium, and the Chromium fallback when Google Chrome can't start), chrome://version
// names no --no-sandbox, and every renderer, GPU, network and storage process Chrome lists runs inside a macOS
// sandbox (sandbox_check = 1, or Chrome's --seatbelt-client on its command line). WebGPU and WebGL2 still draw on the
// Apple GPU, and SwiftShader's software fallback is off.
//
// The pages are answered by Playwright's route (no server, no connection), at an http://127.0.0.1 address on the
// test ports, so they are secure contexts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { launch, chromeProcesses, headlessChromeUserAgent, harnessSandboxed, LaunchError } from '../../driver/launch.mjs';
import { startGuardProxy } from '../../server/proxy.mjs';
import { TOOLS } from '../../driver/defaults.mjs';
import { sandboxOk } from '../../lib/sandbox.mjs';
import { scratch, kitFiles, PORT } from './helpers.mjs';

let s;
let kit;
test.before(async () => {
  s = scratch('sandbox');
  ({ kit } = await kitFiles(s.dir));
});
test.after(() => s.remove());

const PAGE = `http://127.0.0.1:${PORT.spare}/sandbox.html`;

function askKernel(pids) {
  return JSON.parse(execFileSync(TOOLS.python, ['-I', TOOLS.sandbox, ...pids.map(String)], { encoding: 'utf8' }));
}
function commandLine(pid) {
  try { return execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }); } catch { return ''; }
}

async function proveSandboxed(handle) {
  await handle.context.route(`http://127.0.0.1:${PORT.spare}/**`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>sandbox</title><canvas></canvas>' }));
  await handle.page.goto(PAGE);
  const gpu = await handle.page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    const d = a ? await a.requestDevice() : null;
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return { adapter: !!a, device: !!d, vendor: a?.info?.vendor ?? null, fallback: a?.info?.isFallbackAdapter ?? null, gl: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null };
  });
  const v = await handle.context.newPage();
  await v.goto('chrome://version');
  const cmd = await v.evaluate(() => document.getElementById('command_line')?.textContent ?? '');
  await v.close();
  const procs = await chromeProcesses(handle);
  const must = procs.filter((p) => p.type === 'renderer' || /^gpu$/i.test(p.type) || /NetworkService|StorageService/.test(p.type));
  const answer = askKernel(must.map((p) => p.pid));
  const outside = must.filter((p) => answer[String(p.pid)] !== 1 && !/--seatbelt-client=/.test(commandLine(p.pid)));
  return { gpu, cmd, procs, must, outside };
}

function common(label, r, handle) {
  assert.ok(!/(^|\s)--no-sandbox(\s|$)/.test(r.cmd), `${label}: chrome://version names --no-sandbox`);
  assert.ok(!/--enable-unsafe-swiftshader/.test(r.cmd), `${label}: SwiftShader's fallback is still allowed`);
  assert.ok(r.must.some((p) => p.type === 'renderer'), `${label}: no renderer listed`);
  assert.ok(r.must.some((p) => /^gpu$/i.test(p.type)), `${label}: no GPU process listed`);
  assert.ok(r.must.some((p) => /NetworkService/.test(p.type)), `${label}: no network service listed`);
  assert.deepEqual(r.outside, [], `${label}: processes outside any sandbox`);
  assert.deepEqual(handle.sandbox && { chrome: handle.sandbox.chrome, harness_sandboxed: handle.sandbox.harness_sandboxed }, { chrome: true, harness_sandboxed: false });
  assert.ok(handle.sandbox.children.checked >= 3 && handle.sandbox.children.unsandboxed.length === 0, `${label}: launch()'s own proof: ${JSON.stringify(handle.sandbox.children)}`);
  assert.equal(sandboxOk({ name: handle.name, sandbox: handle.sandbox }), true);
  assert.equal(r.gpu.adapter && r.gpu.device, true, `${label}: no WebGPU device: ${JSON.stringify(r.gpu)}`);
  assert.equal(r.gpu.vendor, 'apple');
  assert.notEqual(r.gpu.fallback, true, `${label}: WebGPU gave a fallback adapter`);
  assert.match(String(r.gpu.gl), /Apple/, `${label}: WebGL2 isn't on the Apple GPU: ${r.gpu.gl}`);
  assert.doesNotMatch(String(r.gpu.gl), /SwiftShader/i);
}

test('the harness itself runs in no sandbox here, and macos/sandbox.py tells a sandboxed process from one that is not', () => {
  assert.equal(harnessSandboxed(), false);
  assert.deepEqual(JSON.parse(execFileSync(TOOLS.python, ['-I', TOOLS.sandbox, 'self'], { encoding: 'utf8' })), { self: 0, parent: 0 });
  // under sandbox-exec (an allow-everything profile: it changes nothing but puts the process in a sandbox)
  const inside = JSON.parse(execFileSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', TOOLS.python, '-I', TOOLS.sandbox, 'self'], { encoding: 'utf8' }));
  assert.equal(inside.self, 1);
});

test("the builder check's launch: headless Chrome behind the guard proxy, with the probe's user agent, sandboxed", async () => {
  const proxy = await startGuardProxy({ port: PORT.proxy, allow: [`localhost:${PORT.a}`] });
  let h = null;
  try {
    const ua = await headlessChromeUserAgent('chrome');
    assert.match(ua, /\bChrome\/\d/);
    h = await launch({ browser: 'chrome', runId: 'sandbox-bc', profilesDir: join(s.dir, 'profiles'), kit, headed: false, measured: false, crashable: false, proxy: { url: proxy.url, allow: proxy.allow }, userAgent: ua });
    assert.equal(h.name, 'chrome');
    const r = await proveSandboxed(h);
    common('builder check', r, h);
    assert.ok(!/--enable-unsafe-webgpu/.test(r.cmd), 'Google Chrome runs without --enable-unsafe-webgpu');
  } finally {
    if (h) await h.close();
    await proxy.close();
  }
});

test("a measured job's launch: Playwright's anti-throttling switches off as well, sandboxed", async () => {
  const h = await launch({ browser: 'chrome', runId: 'sandbox-measured', profilesDir: join(s.dir, 'profiles'), kit, headed: false, measured: true });
  try {
    const r = await proveSandboxed(h);
    common('measured', r, h);
    assert.ok(!/--disable-renderer-backgrounding/.test(r.cmd), 'a measured run keeps a Playwright anti-throttling switch');
  } finally {
    await h.close();
  }
});

test("G6's crashable launch: the GPU-process crash switches, sandboxed", async () => {
  const h = await launch({ browser: 'chrome', runId: 'sandbox-crashable', profilesDir: join(s.dir, 'profiles'), kit, headed: false, crashable: true });
  try {
    const r = await proveSandboxed(h);
    common('crashable', r, h);
    assert.match(r.cmd, /--disable-gpu-process-crash-limit/);
  } finally {
    await h.close();
  }
});

test("Playwright's Chromium (--browser chromium), with --enable-unsafe-webgpu, sandboxed", async () => {
  const h = await launch({ browser: 'chromium', runId: 'sandbox-chromium', profilesDir: join(s.dir, 'profiles'), kit, headed: false });
  try {
    assert.equal(h.name, 'chromium');
    const r = await proveSandboxed(h);
    common('chromium', r, h);
    assert.match(r.cmd, /--enable-unsafe-webgpu/);
  } finally {
    await h.close();
  }
});

test("the Chromium fallback, when Google Chrome can't start: sandboxed too, never --no-sandbox", async () => {
  const notes = [];
  const h = await launch({ browser: 'chrome', chromeChannel: 'chrome-canary', runId: 'sandbox-fallback', profilesDir: join(s.dir, 'profiles'), kit, headed: false, log: (l) => notes.push(l.msg) });
  try {
    assert.equal(h.name, 'chromium');
    assert.equal(h.fallback_from, 'chrome');
    assert.ok(notes.some((n) => /using Playwright's Chromium/.test(n)));
    const r = await proveSandboxed(h);
    common('fallback', r, h);
  } finally {
    await h.close();
  }
});

test('launch() refuses switches that turn the sandbox off', async () => {
  await assert.rejects(launch({ browser: 'chrome', runId: 'sandbox-refused', profilesDir: join(s.dir, 'profiles'), kit, extraArgs: ['--no-sandbox'] }), (err) => err instanceof LaunchError && err.why === 'usage');
  await assert.rejects(launch({ browser: 'chromium', runId: 'sandbox-refused2', profilesDir: join(s.dir, 'profiles'), kit, extraArgs: ['--disable-gpu-sandbox'] }), (err) => err instanceof LaunchError && err.why === 'usage');
});

test('sandboxOk: what the report and the builder check accept', () => {
  assert.equal(sandboxOk({ name: 'chrome', sandbox: { chrome: true, harness_sandboxed: false } }), true);
  assert.equal(sandboxOk({ name: 'chromium', sandbox: { chrome: false, harness_sandboxed: true } }), true);
  assert.equal(sandboxOk({ name: 'chrome', sandbox: { chrome: false, harness_sandboxed: false } }), false);
  assert.equal(sandboxOk({ name: 'chrome' }), false, 'a run from before the sandbox was recorded');
  assert.equal(sandboxOk({ name: 'webkit' }), true);
  assert.equal(sandboxOk({ name: 'safari' }), true);
});
