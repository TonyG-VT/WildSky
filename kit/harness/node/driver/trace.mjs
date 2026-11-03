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
import { createGunzip } from 'node:zlib';
import { createWriteStream } from 'node:fs';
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

// Reads the trace stream (gzip-compressed JSON, one event per line, as Chrome writes it) chunk by chunk:
// the compressed bytes go to gzPath as they come, and only the events `keep` wants are parsed, so a trace of
// hundreds of MB never becomes one string. keep(line) sees each raw event line first; the pids of the GPU
// process (from the metadata lines, which Chrome writes first) narrow the tasks kept to that process.
async function readTrace(cdp, handle, { gzPath = null, keepLine = defaultKeep } = {}) {
  const out = gzPath ? createWriteStream(gzPath) : null;
  const outDone = out ? new Promise((resolve, reject) => { out.on('finish', resolve); out.on('error', reject); }) : null;
  const gunzip = createGunzip();
  gunzip.setEncoding('utf8');
  const events = [];
  const gpuPids = new Set();
  let rest = '', lines = 0, kept = 0, bytes = 0, failed = null;
  const onLine = (raw) => {
    let line = raw.trim();
    if (!line.startsWith('{"')) return;
    lines++;
    if (line.endsWith(',')) line = line.slice(0, -1);
    if (!keepLine(line, gpuPids)) return;
    let e;
    try { e = JSON.parse(line); } catch { return; }
    if (e.ph === 'M' && e.name === 'process_name' && /^GPU Process$/i.test(e.args?.name || '')) gpuPids.add(e.pid);
    events.push(e);
    kept++;
  };
  gunzip.on('data', (chunk) => {
    if (failed) return;
    rest += chunk;
    let i;
    while ((i = rest.indexOf('\n')) >= 0) {
      onLine(rest.slice(0, i));
      rest = rest.slice(i + 1);
    }
    if (rest.length > 64 * 1024 * 1024) { failed = new Error('the trace stream has no line breaks'); rest = ''; }
  });
  const ended = new Promise((resolve, reject) => { gunzip.on('end', resolve); gunzip.on('error', reject); });
  try {
    for (;;) {
      const r = await cdp.send('IO.read', { handle, size: 1 << 22 });
      if (r.data) {
        const buf = Buffer.from(r.data, r.base64Encoded ? 'base64' : 'utf8');
        bytes += buf.length;
        if (out) out.write(buf);
        if (!gunzip.write(buf)) await new Promise((resolve) => gunzip.once('drain', resolve));
      }
      if (r.eof) break;
    }
    gunzip.end();
    await ended;
    if (failed) throw failed;
    if (rest) onLine(rest);
  } finally {
    if (out) out.end();
    await cdp.send('IO.close', { handle }).catch(() => {});
  }
  if (outDone) await outDone;
  return { events, lines, kept, gz_bytes: bytes };
}

// The events the driver reads: metadata, the sync marks, PipelineReporter (frames) and the GPU process's
// top-level tasks (every process's while the GPU process isn't known yet).
const TASK_NAMES = ['"name":"ThreadControllerImpl::RunTask"', '"name":"ThreadPool_RunTask"'];
export function defaultKeep(line, gpuPids) {
  if (line.includes('"ph":"M"')) return true;
  if (line.includes('m1:driver-sync:')) return true;
  if (line.includes('"name":"PipelineReporter"')) return line.includes('"ph":"b"');
  if (TASK_NAMES.some((n) => line.includes(n))) {
    if (!gpuPids.size) return true;
    const m = /"pid":(\d+)/.exec(line);
    return m ? gpuPids.has(Number(m[1])) : false;
  }
  return false;
}

// Starts a trace over the whole browser. Returns:
//   end(): sends the end mark and Tracing.end and waits for tracingComplete (the traced window is then
//     closed), resolving { sync, data_loss, read(gzPath) } where read streams the trace in (readTrace) and
//     resolves the Trace { events, sync, data_loss, lines, kept, gz_bytes, gz_path }
//   stop(gzPath): end() then read(gzPath)
export async function startTrace(context, page, { categories, bufferKb = 1 << 20 } = {}) {
  const cdp = await context.newCDPSession(page);
  const k = ++syncCounter;
  await cdp.send('Tracing.start', {
    traceConfig: { includedCategories: categories, excludedCategories: ['*'], recordMode: 'recordUntilFull', traceBufferSizeInKb: bufferKb },
    transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'gzip',
  });
  const start = { name: `m1:driver-sync:${process.pid}:${k}:start`, page_ms: null };
  start.page_ms = await mark(cdp, start.name);
  const t = {
    async end() {
      const end = { name: `m1:driver-sync:${process.pid}:${k}:end`, page_ms: null };
      try { end.page_ms = await mark(cdp, end.name); } catch { end.page_ms = null; }
      const complete = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('trace never completed')), WAITS.trace_end_ms);
        cdp.once('Tracing.tracingComplete', (e) => { clearTimeout(timer); resolve(e); });
      });
      await cdp.send('Tracing.end');
      const done = await complete;
      const sync = { start, end };
      return {
        sync,
        data_loss: Boolean(done.dataLossOccurred),
        async read(gzPath = null) {
          try {
            const r = done.stream ? await readTrace(cdp, done.stream, { gzPath }) : { events: [], lines: 0, kept: 0, gz_bytes: 0 };
            return { ...r, sync, data_loss: Boolean(done.dataLossOccurred), gz_path: gzPath };
          } finally {
            await cdp.detach().catch(() => {});
          }
        },
      };
    },
    async stop(gzPath = null) {
      const e = await t.end();
      return e.read(gzPath);
    },
  };
  return t;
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
// A frame can have two reporters, the second FORKED off the first with the same frame_sequence (seen with
// Chrome 156 on 2026-11-02: every frame of the mock had one STATE_PRESENTED_ALL and one FORKED
// STATE_PRESENTED_PARTIAL reporter at the same time), so frames are counted once per layer tree and
// frame_sequence (once per begin time when a reporter has no sequence).
export function presentedFrames(trace, align, from = -Infinity, to = Infinity) {
  const seen = new Set();
  const out = [];
  for (const e of trace.events) {
    if (e.name !== 'PipelineReporter' || e.ph !== 'b' || e.pid !== align.renderer_pid) continue;
    const fr = e.args?.frame_reporter || e.args?.chrome_frame_reporter || {};
    const st = fr.state;
    if (st !== 'STATE_PRESENTED_ALL' && st !== 'STATE_PRESENTED_PARTIAL') continue;
    const key = fr.frame_sequence != null ? `${fr.layer_tree_host_id ?? ''}:${fr.frame_source ?? ''}:${fr.frame_sequence}` : `ts:${e.ts}`;
    if (seen.has(key)) continue;
    seen.add(key);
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


