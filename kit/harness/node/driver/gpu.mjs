// GPU time per frame and the frame cross-check (kit/harness/DESIGN.md §7.5; measurement.gpu_time, gap 26;
// measurement.frame_times, gap 29).
//
// The method is chosen once, with `m1 gpu-method`, into H/gpu-method.json { method, decided, by, evidence }:
//   xctrace           xcrun xctrace record --template 'Metal System Trace' --all-processes over each R9 phase,
//                     exported (table metal-gpu-intervals) and filtered to the browser's GPU process: the GPU's busy
//                     time in each frame interval. NOT VERIFIED on this Mac: recording needs the admin right
//                     com.apple.dt.instruments.process.analysis, which asks for a password on every recording, so
//                     no recording was ever made (see probeMethod).
//   gpu-process-time  the GPU process's own GPU time: the sum of AppUsage[].accumulatedGPUTime over its IOKit user
//                     clients (AGXDeviceUserClient), read by macos/gpuproc.py at GAPS.gpuproc_hz through each R9
//                     phase with no permission; the rise over each sample interval, over the build's drawn frames in
//                     it. GPU-side, so render size and shader cost show, the browser's own compositing included, as
//                     the spec says of xctrace. The spec's method when Instruments can't record without a password
//                     (measurement.gpu_time in kit 1.0.0, BOC-71; gap 26 settled), so probeMethod picks it then.
//   chrome-trace      Chrome's own trace (categories gpu, disabled-by-default-gpu.service, viz,
//                     disabled-by-default-devtools.timeline.frame, plus toplevel for the tasks): the GPU process's
//                     task time in each frame interval. It measures the GPU process's CPU work, not the GPU's own
//                     time, so the spec uses Chrome's trace only for the frame cross-check (measurement.frame_times).
//                     As a method it stays for the harness's tests (`m1 gpu-method --set chrome-trace`); the report
//                     and the decision record use the method the spec names. The gpu job records gpu-process-time
//                     beside it (gpu.json phases[].also).
//   iokit             gpustat.py at 20 Hz: the device's utilisation × the frame interval. For the harness's tests
//                     only, as chrome-trace is.
// Every method splits its time at the build's own frames, the probe's drawn() calls (stream frames, [n, raf_ts,
// call_ts]), one frame per distinct rAF timestamp as the report counts them (§9.1): the trace's presented frames
// (PipelineReporter, trace.mjs) only cross-check them, so extra compositor frames can't cut a build's GPU time per
// frame (review findings, 2026-11-05). The check passes when the counts are within 1% and the p95 intervals within
// 1 ms (GAPS.crossCheck); a failed check never voids a run (the build causes it, §7.9): the report shows it to the
// lead.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { TOOLS, GAPS } from './defaults.mjs';
import { run, ndjsonChild as spawnNdjson } from './proc.mjs';
import { cut, isoNow } from '../lib/util.mjs';

export const METHODS = Object.freeze(['xctrace', 'gpu-process-time', 'chrome-trace', 'iokit']);

// ---- the method file ----------------------------------------------------------------------------------

export function readMethod(path) {
  if (!existsSync(path)) {
    const err = new Error(`no GPU method chosen: ${path} is missing (run \`m1 gpu-method --probe\` first, DESIGN.md §7.5)`);
    err.code = 'NO_METHOD';
    throw err;
  }
  const m = JSON.parse(readFileSync(path, 'utf8'));
  if (!METHODS.includes(m.method)) throw new Error(`${path} names the method ${JSON.stringify(m.method)}, not one of ${METHODS.join(', ')}`);
  return m;
}

export function writeMethod(path, { method, by, evidence = null }) {
  if (!METHODS.includes(method)) throw new RangeError(`method must be one of ${METHODS.join(', ')}`);
  mkdirSync(dirname(path), { recursive: true });
  const body = { method, decided: isoNow(), by, evidence };
  writeFileSync(path, JSON.stringify(body, null, 2) + '\n');
  return body;
}

// `security authorizationdb read <right>` prints a plist; this reads the keys that matter.
export function parseRight(plist) {
  const get = (key) => {
    const m = new RegExp(`<key>${key}</key>\\s*<(true|false|string|integer)\\s*/?>([^<]*)`).exec(plist);
    if (!m) return null;
    if (m[1] === 'true') return true;
    if (m[1] === 'false') return false;
    if (m[1] === 'integer') return Number(m[2]);
    return m[2];
  };
  return { class: get('class'), rule: get('rule'), group: get('group'), 'authenticate-user': get('authenticate-user'), shared: get('shared'), timeout: get('timeout'), identifier: get('identifier') };
}

// Whether a right lets a recording start with nobody at the keyboard: an `allow` rule, or a user right that
// asks for no authentication.
export function rightIsSilent(right) {
  if (!right) return false;
  if (right.rule === 'allow' || right.class === 'allow') return true;
  if (right.class === 'user' && right['authenticate-user'] === false) return true;
  return false;
}

// Decides the method from what this Mac allows, reading only (no recording is ever started, so no prompt can
// appear): xctrace needs Developer Mode for the task port and the Instruments analysis right that Metal System
// Trace's kernel trace uses; each must start without asking for a password.
export async function probeMethod() {
  const ev = { checked: isoNow() };
  const sh = async (cmd, args) => {
    try {
      const r = await run(cmd, args, { timeout_ms: 30_000 });
      return { code: r.code, out: (r.stdout + r.stderr).trim() };
    } catch (err) {
      return { code: -1, out: String(err.message || err) };
    }
  };
  const xc = await sh(TOOLS.xcrun, ['--find', 'xctrace']);
  ev.xctrace = xc.code === 0 ? xc.out.split('\n').pop() : null;
  const ver = ev.xctrace ? await sh(TOOLS.xcrun, ['xctrace', 'version']) : null;
  ev.xctrace_version = ver ? cut(ver.out, 200) : null;
  const dts = await sh(TOOLS.devToolsSecurity, ['-status']);
  ev.devtools_security = cut(dts.out, 300);
  ev.developer_mode = /enabled/i.test(dts.out) && !/disabled/i.test(dts.out);
  const rights = {};
  for (const name of ['system.privilege.taskport', 'com.apple.dt.instruments.process.analysis']) {
    const r = await sh(TOOLS.security, ['authorizationdb', 'read', name]);
    rights[name] = r.code === 0 || /<plist/.test(r.out) ? parseRight(r.out) : { missing: true, out: cut(r.out, 200) };
  }
  ev.rights = rights;
  const analysis = rights['com.apple.dt.instruments.process.analysis'];
  const silent = ev.developer_mode && rightIsSilent(analysis);
  // the GPU-side fallback: the GPU processes' own GPU time from IOKit, read with no permission (gpuproc.py list)
  const gp = await sh(TOOLS.python, ['-I', TOOLS.gpuproc, 'list']);
  let gpList = null;
  try { gpList = gp.code === 0 ? JSON.parse(gp.out) : null; } catch { gpList = null; }
  ev.gpuproc = Array.isArray(gpList) ? { processes: gpList.length, with_gpu_time: gpList.filter((x) => x.ns > 0).length } : { error: cut(gp.out, 300) };
  const gpOk = Array.isArray(gpList) && gpList.some((x) => x.ns > 0);
  // measurement.gpu_time (kit 1.0.0): when Instruments can't record without a password, the GPU time macOS counts
  // for Chrome's GPU process, for every build alike; Chrome's own trace serves only the frame cross-check
  const fallback = 'gpu-process-time';
  const fallbackWhy = "so the method is the GPU time macOS counts for Chrome's GPU process, read from IOKit with no permission (gpu-process-time, macos/gpuproc.py), as measurement.gpu_time says for that case; Chrome's own trace serves only the frame cross-check (measurement.frame_times)."
    + (gpOk ? '' : ` Warning: gpuproc.py found no process with GPU time just now (${JSON.stringify(ev.gpuproc).slice(0, 200)}), so check that a gpu run's gpu.json has its GPU process samples.`);
  let method, why;
  if (!ev.xctrace) {
    method = fallback;
    why = `xctrace is not installed, ${fallbackWhy}`;
  } else if (!silent) {
    method = fallback;
    why = [
      ev.developer_mode ? null : 'Developer Mode is off (DevToolsSecurity -status)',
      rightIsSilent(analysis) ? null : `the right com.apple.dt.instruments.process.analysis asks an administrator for a password${analysis && analysis.shared === false ? ' on every recording (shared: false)' : ''}`,
    ].filter(Boolean).join('; ') + `. Metal System Trace over all processes would put a macOS password prompt in front of every recording, ${fallbackWhy}`;
  } else {
    method = 'xctrace';
    why = 'Developer Mode is on and the Instruments analysis right needs no password';
  }
  return { method, why, evidence: ev };
}

// ---- numbers -------------------------------------------------------------------------------------------

// Nearest rank, as the report counts (§9.1).
export function percentile(values, p) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * v.length));
  return v[Math.min(v.length, rank) - 1];
}
export const median = (values) => percentile(values, 50);
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);

export function intervals(times) {
  const out = [];
  for (let i = 1; i < times.length; i++) out.push(times[i] - times[i - 1]);
  return out;
}

// The build's frames (page ms) inside [from, to], as the report counts them (§9.1, frames.mjs): one frame per
// distinct rAF timestamp of its drawn() calls, a further call at a timestamp already drawn at, or one with no rAF
// time (outside a rAF callback), being no frame. A window none of whose calls had a rAF time (a worker build that
// passes no time, gap 53) falls back to the calls' own times, so its GPU time is still split: { times, by }.
export function probeFrames(frameRows, from, to) {
  const raf = [];
  const call = [];
  for (const row of frameRows) {
    if (!Array.isArray(row)) continue;
    const r = row[1];
    const c = row[2];
    const at = typeof r === 'number' ? r : c;
    if (typeof at !== 'number' || at < from || at > to) continue;
    if (typeof r === 'number') raf.push(r);
    else if (typeof c === 'number') call.push(c);
  }
  if (!raf.length) return { times: call.sort((a, b) => a - b), by: call.length ? 'call' : 'none' };
  raf.sort((a, b) => a - b);
  const times = [];
  for (const t of raf) if (!times.length || t > times[times.length - 1]) times.push(t);
  return { times, by: 'raf' };
}
export const probeFrameTimes = (frameRows, from, to) => probeFrames(frameRows, from, to).times;

// Phase windows from the probe's phases stream: Map(name → [start_ms, end_ms]).
export function phaseWindows(phaseRows) {
  const open = new Map(), out = new Map();
  for (const p of phaseRows) {
    if (!p || typeof p.name !== 'string' || typeof p.t !== 'number') continue;
    if (p.edge === 'start') open.set(p.name, p.t);
    else if (p.edge === 'end' && open.has(p.name)) {
      out.set(p.name, [open.get(p.name), p.t]);
      open.delete(p.name);
    }
  }
  return out;
}

// The cross-check of §7.5 over one window.
export function crossCheck(traceTimes, probeTimes, tol = GAPS.crossCheck) {
  const tn = traceTimes.length, pn = probeTimes.length;
  const tp95 = percentile(intervals(traceTimes), 95), pp95 = percentile(intervals(probeTimes), 95);
  const countShare = pn ? Math.abs(tn - pn) / pn : null;
  const p95Diff = tp95 != null && pp95 != null ? Math.abs(tp95 - pp95) : null;
  const countOk = countShare != null && countShare <= tol.count_share;
  const p95Ok = p95Diff != null && p95Diff <= tol.p95_ms;
  return {
    trace_frames: tn, probe_frames: pn, count_share: r3(countShare), count_ok: countOk,
    trace_p95_ms: r3(tp95), probe_p95_ms: r3(pp95), p95_diff_ms: r3(p95Diff), p95_ok: p95Ok,
    pass: countOk && p95Ok, tolerance: tol,
  };
}

// Busy time of [start, end] intervals inside [a, b], with overlapping intervals counted once.
export function busyWithin(spans, a, b) {
  const parts = [];
  for (const [s, e] of spans) {
    if (e <= a || s >= b) continue;
    parts.push([Math.max(s, a), Math.min(e, b)]);
  }
  parts.sort((x, y) => x[0] - y[0]);
  let total = 0, cs = null, ce = null;
  for (const [s, e] of parts) {
    if (cs === null) { cs = s; ce = e; continue; }
    if (s <= ce) ce = Math.max(ce, e);
    else { total += ce - cs; cs = s; ce = e; }
  }
  if (cs !== null) total += ce - cs;
  return total;
}

// Sum of [start, end] task durations inside [a, b] (tasks on several threads add up: the GPU process's task
// time, chrome-trace).
export function taskTimeWithin(spans, a, b) {
  let total = 0;
  for (const [s, e] of spans) {
    if (e <= a || s >= b) continue;
    total += Math.min(e, b) - Math.max(s, a);
  }
  return total;
}

// GPU ms per frame from frame times and spans: per interval [f_i, f_i+1), busy (xctrace, union) or task
// time (chrome-trace, sum).
export function perFrame(frameTimes, spans, { union = false } = {}) {
  const out = [];
  for (let i = 1; i < frameTimes.length; i++) {
    const a = frameTimes[i - 1], b = frameTimes[i];
    out.push(union ? busyWithin(spans, a, b) : taskTimeWithin(spans, a, b));
  }
  return out;
}

// GPU ms per frame from IOKit samples: utilisation (the sample nearest each frame's middle) × the interval.
// samples: [{ wall_ms, device }]; frame times in page ms; timeOrigin maps page ms to wall ms.
export function perFrameIokit(frameTimes, samples, timeOrigin) {
  const s = samples.filter((x) => typeof x.device === 'number').sort((a, b) => a.wall_ms - b.wall_ms);
  const out = [];
  let j = 0;
  for (let i = 1; i < frameTimes.length; i++) {
    const mid = timeOrigin + (frameTimes[i - 1] + frameTimes[i]) / 2;
    while (j + 1 < s.length && Math.abs(s[j + 1].wall_ms - mid) <= Math.abs(s[j].wall_ms - mid)) j++;
    if (!s.length) { out.push(null); continue; }
    out.push((s[j].device / 100) * (frameTimes[i] - frameTimes[i - 1]));
  }
  return out;
}

// GPU ms per frame from the GPU process's GPU time (gpu-process-time): for each interval between consecutive samples,
// the counter's rise over the build's frames in it; an interval with no frame carries its rise into the next, so no
// GPU time is dropped. samples: [{ wall_ms, ns }]; frame times in page ms; timeOrigin maps page ms to wall ms.
// Gives { values, mean } (mean: the whole rise over every frame the samples span).
export function perFrameGpuProc(frameTimes, samples, timeOrigin) {
  const s = samples.filter((x) => typeof x.ns === 'number' && typeof x.wall_ms === 'number').sort((a, b) => a.wall_ms - b.wall_ms);
  const values = [];
  if (s.length < 2) return { values, mean: null };
  const f = [...frameTimes].sort((a, b) => a - b);
  let j = 0;
  let carry = 0;
  let total = 0;
  let frames = 0;
  // frames before the first sample belong to no interval
  const first = s[0].wall_ms - timeOrigin;
  while (j < f.length && f[j] < first) j++;
  for (let i = 1; i < s.length; i++) {
    const b = s[i].wall_ms - timeOrigin;
    let k = 0;
    while (j < f.length && f[j] < b) { j++; k++; }
    const rise = Math.max(0, s[i].ns - s[i - 1].ns) / 1e6 + carry;
    if (!k) { carry = rise; continue; }
    carry = 0;
    values.push(rise / k);
    total += rise;
    frames += k;
  }
  return { values, mean: frames ? total / frames : null };
}

// Starts gpuproc.py watching one process's GPU time at hz; resolves once its first sample is in (or after
// wait_ms). Gives { samples, clients, stop() }; samples are { wall_ms, ns }.
export async function watchGpuProc(pid, { hz, wait_ms = 2000, ndjsonChild = spawnNdjson }) {
  const w = { pid, samples: [], clients: null, error: null };
  let first;
  const got = new Promise((res) => { first = res; });
  w.child = ndjsonChild(TOOLS.python, ['-I', TOOLS.gpuproc, 'watch', '--hz', String(hz), '--pid', String(pid)], (l) => {
    if (typeof l.clients === 'number') { w.clients = l.clients; return; }
    const ns = l?.ns?.[String(pid)];
    if (typeof l.t === 'number' && typeof ns === 'number') { w.samples.push({ wall_ms: l.t, ns }); first(); }
  });
  const timer = new Promise((res) => setTimeout(res, wait_ms));
  await Promise.race([got, timer]);
  if (!w.samples.length) w.error = `gpuproc.py gave no sample within ${wait_ms} ms${w.child.stderr() ? `: ${cut(w.child.stderr(), 200)}` : ''}`;
  w.stop = async () => { await w.child.stop(); return w; };
  return w;
}

export function summary(values, method) {
  const v = values.filter((x) => Number.isFinite(x));
  return { median: r3(median(v)), p95: r3(percentile(v, 95)), n: v.length, method };
}

// ---- xctrace (unverified: see the header) ---------------------------------------------------------------

// Starts a Metal System Trace recording into outPath. stop() ends it with SIGINT and resolves when xctrace has
// written the trace.
export function startXctrace(outPath, { log = () => {} } = {}) {
  const child = spawn(TOOLS.xcrun, ['xctrace', 'record', '--template', 'Metal System Trace', '--all-processes', '--no-prompt', '--output', outPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal, out: cut(out, 4000) })));
  child.on('error', (err) => log({ level: 'error', msg: `xctrace: ${err.message}` }));
  return {
    async stop() {
      if (child.exitCode === null) child.kill('SIGINT');
      const t = setTimeout(() => child.kill('SIGKILL'), 120_000);
      const r = await exited;
      clearTimeout(t);
      return r;
    },
  };
}

export async function exportXctrace(tracePath) {
  const r = await run(TOOLS.xcrun, ['xctrace', 'export', '--input', tracePath, '--xpath', '/trace-toc/run[@number="1"]/data/table[@schema="metal-gpu-intervals"]'], { timeout_ms: 600_000 });
  if (r.code !== 0) throw new Error(`xctrace export exited ${r.code}: ${cut(r.stderr, 400)}`);
  return r.stdout;
}

// A small XML reader for xctrace's exports: a tree of { name, attrs, text, kids }.
export function xmlTree(xml) {
  const root = { name: '#root', attrs: {}, text: '', kids: [] };
  const stack = [root];
  const re = /<\?[^>]*\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  const unesc = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  let m;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[6] !== undefined) { top.text += unesc(m[6]); continue; }
    if (!m[3]) continue;
    if (m[2] === '/') { if (stack.length > 1) stack.pop(); continue; }
    const attrs = {};
    for (const a of m[4].matchAll(/([\w.:-]+)="([^"]*)"/g)) attrs[a[1]] = unesc(a[2]);
    const node = { name: m[3], attrs, text: '', kids: [] };
    top.kids.push(node);
    if (m[5] !== '/') stack.push(node);
  }
  return root;
}

// Parses xctrace's export of metal-gpu-intervals into [{ start_ns, dur_ns, pid }]. The export shares values
// through id= and ref= (a ref names an element given earlier in the document); a row's columns are its child
// elements, found here by name (start-time or start, duration, process), so a reordered schema still reads.
export function parseGpuIntervals(xml) {
  const tree = xmlTree(xml);
  const byId = new Map();
  const resolve = (n) => (n.attrs.ref && byId.has(n.attrs.ref) ? byId.get(n.attrs.ref) : n);
  const index = (n) => {
    if (n.attrs.id) byId.set(n.attrs.id, n);
    for (const k of n.kids) index(k);
  };
  const out = [];
  const walk = (n) => {
    if (n.name === 'row') {
      index(n);
      const cols = n.kids.map(resolve);
      const col = (names) => cols.find((c) => names.includes(c.name));
      const st = col(['start-time', 'start']), du = col(['duration']), pr = col(['process']);
      if (st && du) {
        let pid = null;
        if (pr) {
          const pidNode = pr.kids.map(resolve).find((k) => k.name === 'pid');
          if (pidNode) pid = Number(pidNode.text.trim());
          else if (pr.attrs.fmt && /\((\d+)\)\s*$/.test(pr.attrs.fmt)) pid = Number(/\((\d+)\)\s*$/.exec(pr.attrs.fmt)[1]);
        }
        out.push({ start_ns: Number(st.text.trim()), dur_ns: Number(du.text.trim()), pid });
      }
      return;
    }
    if (n.attrs.id) byId.set(n.attrs.id, n);
    for (const k of n.kids) walk(k);
  };
  walk(tree);
  return out;
}

// The recording's start as wall ms, from the export's table of contents (<start-date>).
export async function xctraceStartWall(tracePath) {
  const r = await run(TOOLS.xcrun, ['xctrace', 'export', '--input', tracePath, '--toc'], { timeout_ms: 300_000 });
  if (r.code !== 0) throw new Error(`xctrace export --toc exited ${r.code}: ${cut(r.stderr, 400)}`);
  const m = /<start-date>([^<]+)<\/start-date>/.exec(r.stdout);
  if (!m) throw new Error('no start-date in the trace\'s table of contents');
  const t = Date.parse(m[1]);
  if (!Number.isFinite(t)) throw new Error(`unreadable start-date ${cut(m[1], 80)}`);
  return t;
}
