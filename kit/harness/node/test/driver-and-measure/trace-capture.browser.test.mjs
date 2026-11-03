// Chrome's trace and the capture's stills against a WebGPU page of the tests' own (fixtures/webgpu-page/),
// served by the real build server (plain: true) to Google Chrome launched as the driver launches it, headless:
// - the trace's presented frames are the page's own requestAnimationFrame times (the frame cross-check of
//   §7.5 passes, and each frame lines up with a rAF time);
// - the GPU process's tasks (the chrome-trace GPU method) are found inside the traced window;
// - stills at the capture scales come out 1920 x 1080 and 3200 x 1800 and show what the page drew.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync, statSync } from 'node:fs';
import { startBuild } from '../../driver/servers.mjs';
import { launch, pageWindow } from '../../driver/launch.mjs';
import { startTrace, alignment, presentedFrames, gpuProcessTasks } from '../../driver/trace.mjs';
import { crossCheck, perFrame, busyWithin, median, percentile } from '../../driver/gpu.mjs';
import { shot, pngSize } from '../../driver/capture.mjs';
import { TRACE } from '../../driver/defaults.mjs';
import { scratch, kitFiles, ensureCerts, PORT, FFMPEG } from './helpers.mjs';

const PAGE_DIR = join(import.meta.dirname, 'fixtures', 'webgpu-page');
const s = scratch('trace');
let server = null, handle = null, kit = null, page = null;

test.before(async () => {
  const certDir = await ensureCerts();
  const files = await kitFiles(s.dir);
  kit = files.kit;
  server = await startBuild({ name: 'webgpu', staged: PAGE_DIR, port: PORT.a, certDir, kitDataPath: files.kitPath, plain: true, logDir: s.dir });
  handle = await launch({ browser: 'chrome', runId: 'trace-test', profilesDir: join(s.dir, 'profiles'), kit, headed: false });
  page = handle.page;
  await page.goto(`${server.origin}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__status !== 'starting' && window.__frames.length > 30, null, { timeout: 30_000 });
  assert.equal(await page.evaluate(() => window.__status), 'running', 'the page draws with WebGPU');
});

test.after(async () => {
  if (handle) await handle.close();
  if (server) await server.close();
  s.remove();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('headless Chrome gets the kit\'s window: the page is its CSS size at its pixel ratio', async () => {
  const w = await pageWindow(page);
  assert.deepEqual([...w.inner, w.dpr], [kit.window.w, kit.window.h, kit.window.dpr]);
  assert.equal(handle.name, 'chrome', 'Google Chrome as installed (not the fallback)');
});

test('the trace\'s presented frames are the page\'s rAF times: the cross-check passes', async () => {
  const tracer = await startTrace(handle.context, page, { categories: TRACE.frames });
  await sleep(3000);
  const gz = join(s.dir, 'frames.json.gz');
  const trace = await tracer.stop(gz);
  assert.equal(trace.data_loss, false);
  assert.ok(existsSync(gz) && statSync(gz).size === trace.gz_bytes, 'the compressed trace is kept as read');
  const align = alignment(trace);
  // The frames of the last two frame times before the end mark may not be presented yet when tracing stops
  // (seen on this Mac: one or two frames, always at the very end), so the 3 s window here ends 50 ms early; a
  // gpu run's phases are long enough that those frames don't matter.
  const w0 = align.window[0], w1 = align.window[1] - 50;
  const traced = presentedFrames(trace, align, w0, w1);
  const rafs = (await page.evaluate(() => window.__frames)).filter((t) => t >= w0 && t <= w1);
  assert.ok(traced.length >= 120, `${traced.length} frames in 3 s`);
  const unmatched = rafs.filter((r) => !traced.some((t) => Math.abs(t - r) < 1)).map((r) => [Math.round(r - w0), Math.round(w1 - r)]);
  const cc = crossCheck(traced, rafs);
  assert.equal(cc.pass, true, `${JSON.stringify(cc)} unmatched rAFs [ms after start, ms before end]: ${JSON.stringify(unmatched)}`);
  // frame by frame: each traced frame starts at a rAF time
  const diffs = traced.map((t) => Math.min(...rafs.map((r) => Math.abs(r - t))));
  assert.ok(median(diffs) < 0.1, `median distance to a rAF time ${median(diffs)} ms`);
  assert.ok(percentile(diffs, 95) < 1, `95th percentile ${percentile(diffs, 95)} ms`);
});

test('the GPU process\'s tasks fall inside the traced window, and give a time per frame', async () => {
  const tracer = await startTrace(handle.context, page, { categories: TRACE.gpu });
  await sleep(2000);
  const trace = await tracer.stop(null);
  const align = alignment(trace);
  const [w0, w1] = align.window;
  const tasks = gpuProcessTasks(trace, align).filter(([a, b]) => b > w0 && a < w1);
  assert.ok(tasks.length > 50, `${tasks.length} GPU-process tasks in 2 s`);
  assert.ok(tasks.every(([, , thread]) => !/^Chrome_ChildIOThread$/.test(thread)), 'the IO thread is left out');
  const frames = presentedFrames(trace, align, w0, w1);
  const per = perFrame(frames, tasks.map(([a, b]) => [a, b]), { union: true });
  assert.equal(per.length, frames.length - 1);
  const m = median(per);
  assert.ok(m > 0 && m < 16.7, `median GPU-process time per frame ${m} ms`);
  const busy = busyWithin(tasks.map(([a, b]) => [a, b]), w0, w1);
  assert.ok(busy > 0 && busy < w1 - w0, `busy ${busy} ms of ${w1 - w0}`);
});

function pixel(png, x, y) {
  const [w] = pngSize(png);
  const raw = execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: png, maxBuffer: 64e6 });
  const i = (y * w + x) * 3;
  return [raw[i], raw[i + 1], raw[i + 2]];
}

test('stills at the capture scales: 1920 x 1080 for the video and 3200 x 1800 for the stills, of what the page drew', async () => {
  const cdp = await handle.context.newCDPSession(page);
  try {
    const video = await shot(cdp, kit, 1920 / kit.window.w);
    const still = await shot(cdp, kit, kit.window.dpr);
    assert.deepEqual(pngSize(video), [1920, 1080]);
    assert.deepEqual(pngSize(still), [kit.window.w * kit.window.dpr, kit.window.h * kit.window.dpr]);
    const near = (got, want) => got.every((v, i) => Math.abs(v - want[i]) <= 3);
    const ground = [26, 51, 102], tri = [230, 153, 51];
    for (const png of [video, still]) {
      const [w, h] = pngSize(png);
      assert.ok(near(pixel(png, 4, 4), ground), `corner ${pixel(png, 4, 4)} is the blue ground`);
      assert.ok(near(pixel(png, w >> 1, h >> 1), tri), `centre ${pixel(png, w >> 1, h >> 1)} is the triangle`);
    }
  } finally {
    await cdp.detach().catch(() => {});
  }
});
