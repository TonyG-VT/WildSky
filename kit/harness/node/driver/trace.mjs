// Chrome's own trace, for the frame cross-check and the chrome-trace GPU method (kit/harness/DESIGN.md §7.5).
//
// Ties to page time: right after Tracing.start the driver sets a performance mark in the build's page and
// reads its startTime; the same mark shows in the trace (blink.user_timing) with its trace timestamp, in
// the build's renderer process. So offset = mark.ts / 1000 - mark.startTime, exactly, and the mark's pid is
// the build's renderer. A second mark goes in just before Tracing.end; the two bound the traced window.
//
// Frames: PipelineReporter slices in the build's renderer whose state is presented
// (STATE_PRESENTED_ALL or STATE_PRESENTED_PARTIAL). Each starts at its frame's begin time, which is the
// rAF timestamp the probe records for that frame (within a few microseconds, checked on this Mac at 60 Hz
// headless and 120 Hz headed on 2026-10-27).
import { gunzipSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
import { WAITS, TRACE } from './defaults.mjs';

let syncCounter = 0;

async function mark(cdp, name) {
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(() => { performance.mark(${JSON.stringify(name)}); const e = performance.getEntriesByName(${JSON.stringify(name)}, 'mark'); const v = e[e.length - 1].startTime; performance.clearMarks(${JSON.stringify(name)}); return v; })()`,
    returnByValue: true,
  });
  if (r.exceptionDetails) throw new Error(`sync mark failed: ${r.exceptionDetails.text}`);
  return r.result.value;
}

async function readStream(cdp, handle) {
  const parts = [];
  for (;;) {
    const r = await cdp.send('IO.read', { handle, size: 1 << 22 });
    if (r.data) parts.push(Buffer.from(r.data, r.base64Encoded ? 'base64' : 'utf8'));
    if (r.eof) break;
  }
  await cdp.send('IO.close', { handle }).catch(() => {});
  return Buffer.concat(parts);
}

// Starts a trace over the whole browser. Returns { stop(): Promise<Trace> } where Trace is
// { events, sync: { start: {name, page_ms}, end: {name, page_ms} }, data_loss, gz: Buffer }.
export async function startTrace(context, page, { categories, bufferKb = 1 << 20 } = {}) {
  const cdp = await context.newCDPSession(page);
  const k = ++syncCounter;
  await cdp.send('Tracing.start', {
    traceConfig: { includedCategories: categories, excludedCategories: ['*'], recordMode: 'recordUntilFull', traceBufferSizeInKb: bufferKb },
    transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'gzip',
  });
  const start = { name: `m1:driver-sync:${process.pid}:${k}:start`, page_ms: null };
  start.page_ms = await mark(cdp, start.name);
  return {
    async stop() {
      const end = { name: `m1:driver-sync:${process.pid}:${k}:end`, page_ms: null };
      try { end.page_ms = await mark(cdp, end.name); } catch { end.page_ms = null; }
      const complete = new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('trace never completed')), WAITS.trace_end_ms);
        cdp.once('Tracing.tracingComplete', (e) => { clearTimeout(t); resolve(e); });
      });
      await cdp.send('Tracing.end');
      const done = await complete;
      const gz = done.stream ? await readStream(cdp, done.stream) : Buffer.alloc(0);
      await cdp.detach().catch(() => {});
      const parsed = gz.length ? JSON.parse(gunzipSync(gz).toString('utf8')) : { traceEvents: [] };
      const events = Array.isArray(parsed) ? parsed : parsed.traceEvents || [];
      return { events, sync: { start, end }, data_loss: Boolean(done.dataLossOccurred), gz };
    },
  };
}

// Process and thread names from the trace's metadata events.
export function names(events) {
  const proc = new Map(), thread = new Map();
  for (const e of events) {
    if (e.ph !== 'M') continue;
    if (e.name === 'process_name') proc.set(e.pid, e.args?.name);
    else if (e.name === 'thread_name') thread.set(`${e.pid}:${e.tid}`, e.args?.name);
  }
  return { proc, thread };
}

// The page-time mapping from the sync marks: { offset_ms, renderer_pid, window: [start_ms, end_ms] }.
export function alignment(trace) {
  const s = trace.events.find((e) => e.name === trace.sync.start.name && e.cat && e.cat.includes('blink.user_timing'));
  if (!s) throw new Error('the sync mark is missing from the trace (blink.user_timing not recorded?)');
  const offset_ms = s.ts / 1000 - trace.sync.start.page_ms;
  return { offset_ms, renderer_pid: s.pid, window: [trace.sync.start.page_ms, trace.sync.end.page_ms] };
}

// Presented frames of the build's renderer, as page ms of their begin times, inside [from, to].
export function presentedFrames(trace, align, from = -Infinity, to = Infinity) {
  const out = [];
  for (const e of trace.events) {
    if (e.name !== 'PipelineReporter' || e.ph !== 'b' || e.pid !== align.renderer_pid) continue;
    const st = e.args?.frame_reporter?.state || e.args?.chrome_frame_reporter?.state;
    if (st !== 'STATE_PRESENTED_ALL' && st !== 'STATE_PRESENTED_PARTIAL') continue;
    const t = e.ts / 1000 - align.offset_ms;
    if (t >= from && t <= to) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

// Top-level tasks of the GPU process, as [start_ms, end_ms, thread] in page ms. With byRenderer, GPUTask
// events attributed to that renderer instead.
export function gpuProcessTasks(trace, align, { byRenderer = null } = {}) {
  const { proc, thread } = names(trace.events);
  const gpuPids = new Set([...proc].filter(([, n]) => /^GPU Process$/i.test(n || '')).map(([pid]) => pid));
  const out = [];
  for (const e of trace.events) {
    if (e.ph !== 'X' || !gpuPids.has(e.pid) || !(e.dur > 0)) continue;
    const tn = thread.get(`${e.pid}:${e.tid}`) || String(e.tid);
    if (byRenderer != null) {
      if (e.name !== 'GPUTask' || e.args?.data?.renderer_pid !== byRenderer) continue;
    } else {
      if (e.name !== 'ThreadControllerImpl::RunTask' && e.name !== 'ThreadPool_RunTask') continue;
      if (TRACE.quietThreads.some((re) => re.test(tn))) continue;
    }
    const s = e.ts / 1000 - align.offset_ms;
    out.push([s, s + e.dur / 1000, tn]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

export async function saveGz(path, trace) {
  await writeFile(path, trace.gz);
}
