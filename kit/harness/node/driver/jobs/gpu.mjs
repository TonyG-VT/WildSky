// m1 run gpu (kit/harness/DESIGN.md §7.5; measurement.gpu_time, gap 26; gates.no_g13): headed Chrome with the
// other tabs, gpu-r9 at the top tier (burst, soak, R7 once, R9 three times), then the same tab sent to
// ?tier=lowest&route=gpu-r9-lowest (one unmeasured R9 to warm that tier, then R9 three times), a run of its own with
// its own folder.
//
// Each R7 and R9 phase is traced from the probe's phase start to its end (the probe waits for the driver's
// answer at each, so the trace covers the phase): frames for the cross-check, and with chrome-trace the GPU
// process's tasks. With gpu-process-time (and beside chrome-trace), gpuproc.py samples the GPU process's own GPU time
// at GAPS.gpuproc_hz over each R9 phase; with iokit, gpustat.py samples at 20 Hz; with xctrace (unverified), a
// Metal System Trace records each R9 phase. Every method splits its time at the build's own drawn frames (gpu.mjs
// probeFrames; review findings, 2026-11-05). gpu.json (m1-gpu/1) then holds:
//   phases       GPU time per frame for each R9 phase (R9-busiest#k, R9-last15#k):
//                { tier, median, p95, n, method, traced_in, frames_by, cross_check, also? }, cross_check being that
//                window's { pass, trace_frames, probe_frames, count_share, p95_diff_ms } and also chrome-trace's
//                gpu-process-time beside it
//   traces       each traced phase (R7-playthrough#k, R9-busiest#k): { trace_file, events, data_loss, error,
//                window_ms, cross_check }, the cross-check being trace frames against the probe's (§7.5, gap 29),
//                with coverage: the share of the phase's frames inside the traced window
//   cross_check  { phases, pass, failed?, uncovered? }: every traced phase's check passed; failed lists those that
//                didn't (the report shows them to the lead, and nothing is voided: the build causes them, §7.9);
//                uncovered lists each phase its trace saw under GAPS.traceCover of, or not at all, and voids the run
//                (a harness fault, Integration item 14)
// and trace-<phase>.json.gz keeps each trace.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAPS, TOOLS, TRACE } from '../defaults.mjs';
import { startTrace, alignment, presentedFrames, gpuProcessTasks } from '../trace.mjs';
import { readMethod, phaseWindows, probeFrames, probeFrameTimes, crossCheck, perFrame, perFrameIokit, perFrameGpuProc, watchGpuProc, summary, startXctrace, exportXctrace, parseGpuIntervals, xctraceStartWall } from '../gpu.mjs';
import { ndjsonChild } from '../proc.mjs';
import { chromeProcesses } from '../launch.mjs';
import { readStream, withRetries, closeKept } from './session.mjs';

const R7 = /^R7-playthrough#\d+$/;
const R9 = /^R9-busiest#\d+$/;
const fileName = (phase) => `trace-${phase.replace(/[^A-Za-z0-9._-]+/g, '-')}.json.gz`;
// Chrome names its GPU process 'GPU' in SystemInfo.getProcessInfo (review finding, 2026-11-05)
const isGpuProcess = (x) => /^gpu$/i.test(String(x?.type ?? ''));
async function gpuPidOf(r) {
  try { return (await chromeProcesses(r.handle)).find(isGpuProcess)?.pid ?? null; } catch { return null; }
}
const cc = (c) => (c ? { pass: c.pass, trace_frames: c.trace_frames, probe_frames: c.probe_frames, count_share: c.count_share, p95_diff_ms: c.p95_diff_ms } : null);

export function gpuHooks(method) {
  return {
    async onPhase(r, m) {
      const traced = R7.test(m.name) || R9.test(m.name);
      if (!traced) return { ok: true };
      r.gpu ??= { phases: {}, method: method.method };
      if (m.edge === 'start') {
        // Chrome runs one trace at a time: an earlier phase's trace still closing (its Tracing.end outlasting the
        // probe's wait for the answer) closes first, or Tracing.start fails with "Tracing has already been started"
        // and the phase gets no trace (Changes during build, Integration item 10)
        await Promise.all(Object.values(r.gpu.phases).map((q) => q.ending).filter(Boolean));
        const r9 = R9.test(m.name);
        const categories = r9 && method.method === 'chrome-trace' ? TRACE.gpu : TRACE.frames;
        const p = { name: m.name, categories, tracer: null, iokit: null, xctrace: null, error: null };
        r.gpu.phases[m.name] = p;
        try { p.tracer = await startTrace(r.handle.context, r.page, { categories }); } catch (err) { p.error = `trace: ${String(err.message || err).slice(0, 300)}`; }
        if (r9 && method.method === 'iokit') {
          p.samples = [];
          p.iokit = ndjsonChild(TOOLS.python, ['-I', TOOLS.gpustat, '--hz', String(GAPS.iokit_hz), '--seconds', '0'], (l) => { if (typeof l.device === 'number') p.samples.push({ wall_ms: l.t, device: l.device }); });
        }
        if (r9 && (method.method === 'gpu-process-time' || method.method === 'chrome-trace')) {
          // the GPU process's own GPU time (gpuproc.py): the method itself, or recorded beside chrome-trace
          const pid = await gpuPidOf(r);
          if (pid == null) p.gpuprocError = 'no GPU process listed (SystemInfo.getProcessInfo)';
          else {
            try { p.gpuproc = await watchGpuProc(pid, { hz: GAPS.gpuproc_hz }); } catch (err) { p.gpuprocError = `gpuproc: ${String(err.message || err).slice(0, 300)}`; }
          }
        }
        if (r9 && method.method === 'xctrace') {
          r.gpu.gpuPid = await gpuPidOf(r);
          p.xctracePath = join(r.dir, `xctrace-${m.name.replace(/[^A-Za-z0-9._-]+/g, '-')}.trace`);
          p.xctrace = startXctrace(p.xctracePath, { log: (l) => r.notes.push(l.msg) });
        }
        return { ok: true };
      }
      const p = r.gpu.phases[m.name];
      if (!p) return { ok: true };
      // the traced window closes now (Tracing.end, tracingComplete); the stream is read after the probe has
      // its answer, so a long read never holds the route (the probe waits DRIVER_WAIT_MS at most)
      if (p.tracer) {
        const tracer = p.tracer;
        p.tracer = null;
        // files() waits for this too: under load Tracing.end can outlast the probe's wait for the answer, and the
        // run can end meanwhile (Changes during build, Integration item 10)
        p.ending = (async () => {
          try {
            const ended = await tracer.end();
            p.data_loss = ended.data_loss;
            p.sync = ended.sync;
            const file = fileName(m.name);
            p.reading = ended.read(join(r.dir, file)).then((trace) => {
              const align = alignment(trace);
              p.frames = presentedFrames(trace, align);
              p.tasks = method.method === 'chrome-trace' && R9.test(m.name) ? gpuProcessTasks(trace, align).map(([s, e]) => [s, e]) : null;
              p.window = align.window;
              p.trace_file = file;
              p.events = { lines: trace.lines, kept: trace.kept, gz_bytes: trace.gz_bytes };
            }).catch((err) => { p.error = `trace: ${String(err.message || err).slice(0, 300)}`; });
          } catch (err) {
            p.error = `trace: ${String(err.message || err).slice(0, 300)}`;
          }
        })();
        await p.ending;
      }
      if (p.gpuproc && !p.gpuprocDone) { await p.gpuproc.stop(); p.gpuprocDone = true; }
      if (p.iokit) { await p.iokit.stop(); p.iokit = null; }
      if (p.xctrace) { p.xctraceResult = await p.xctrace.stop(); p.xctrace = null; }
      return { ok: true };
    },
    async files(r) {
      // the phase ends still closing their traces, the trace reads still running, and any trace a run left open
      // (a run that ended inside a phase)
      await Promise.all(Object.values(r.gpu?.phases ?? {}).map((p) => p.ending).filter(Boolean));
      for (const p of Object.values(r.gpu?.phases ?? {})) {
        if (p.gpuproc && !p.gpuprocDone) { await p.gpuproc.stop(); p.gpuprocDone = true; }
        if (p.tracer) {
          try { const e = await p.tracer.end(); p.data_loss = e.data_loss; p.reading = e.read(null).then(() => null); } catch (err) { p.error = p.error ?? `trace: ${String(err.message || err).slice(0, 300)}`; }
          p.tracer = null;
          p.error = p.error ?? 'the phase never ended';
        }
      }
      await Promise.all(Object.values(r.gpu?.phases ?? {}).map((p) => p.reading).filter(Boolean));
      const phases = await readStream(r.dir, 'phases');
      const frames = await readStream(r.dir, 'frames');
      const win = phaseWindows(phases);
      const out = { format: 'm1-gpu/1', run: r.id, method: method.method, method_decided: method.decided ?? null, tier: r.spec.tier, tolerance: GAPS.crossCheck, phases: {}, traces: {} };
      const timeOrigin = r.timeOrigin;
      // the traced phases the trace didn't cover (Changes during build, Integration item 14)
      const uncovered = [];
      for (const [name, p] of Object.entries(r.gpu?.phases ?? {})) {
        const w = win.get(name);
        const entry = { trace_file: p.trace_file ?? null, events: p.events ?? null, data_loss: p.data_loss ?? null, error: p.error, window_ms: w ?? null };
        // the frames both saw: the phase's window cut to the traced one (the sync marks), §7.5
        const cutTo = (ww) => (ww && p.window && p.window[0] != null && p.window[1] != null ? [Math.max(ww[0], p.window[0]), Math.min(ww[1], p.window[1])] : ww);
        if (w && p.frames) {
          const cw = cutTo(w);
          const tf = p.frames.filter((t) => t >= cw[0] && t <= cw[1]);
          const pf = probeFrameTimes(frames, cw[0], cw[1]);
          if (!pf.length && phaseHasCalls(frames, cw)) entry.worker_note = "the build's drawn() calls had no rAF time here: Chrome's trace may not see a canvas drawn in a worker (gap 53)";
          // how much of the phase the trace saw: the probe's frames inside the traced window, as a share of the
          // phase's. A trace that starts late (the earlier phase's Tracing.end outlasting the gap between them)
          // measures only the rest of the phase, and the cross-check alone, cut to the traced window, can't see it.
          const phaseFrames = probeFrameTimes(frames, w[0], w[1]).length;
          const coverage = phaseFrames ? Math.round((pf.length / phaseFrames) * 1000) / 1000 : null;
          entry.cross_check = { ...crossCheck(tf, pf), window_ms: cw, traced_ms: p.window ?? null, phase_frames: phaseFrames, coverage };
          if (coverage !== null && coverage < GAPS.traceCover) {
            entry.cross_check.pass = false;
            uncovered.push(`${name}'s trace saw ${pf.length} of the phase's ${phaseFrames} frames (${Math.round(coverage * 1000) / 10}%, traced from ${Math.round(cw[0] - w[0])} ms after its start)`);
          }
        } else if (w) {
          uncovered.push(`${name} has no trace (${p.error ?? 'no frames in it'})`);
        }
        if (R9.test(name) && w) {
          const k = name.split('#')[1];
          const sub = { [name]: w };
          const last = win.get(`R9-last15#${k}`);
          if (last) sub[`R9-last15#${k}`] = last;
          const gpuMs = {};
          entry.gpu_ms = gpuMs;
          for (const [label, ww0] of Object.entries(sub)) {
            const ww = method.method === 'chrome-trace' ? cutTo(ww0) : ww0;
            const fr = probeFrames(frames, ww[0], ww[1]);
            const pf = fr.times;
            // the trace's frames only cross-check the build's (review findings, 2026-11-05)
            const cwl = cutTo(ww0);
            const check = p.frames ? crossCheck(p.frames.filter((t) => t >= cwl[0] && t <= cwl[1]), probeFrameTimes(frames, cwl[0], cwl[1])) : null;
            const gp = p.gpuproc && timeOrigin != null ? (() => {
              const g = perFrameGpuProc(pf, p.gpuproc.samples.filter((x) => x.wall_ms - timeOrigin >= ww0[0] && x.wall_ms - timeOrigin <= ww0[1]), timeOrigin);
              return { ...summary(g.values, 'gpu-process-time'), mean: g.mean == null ? null : Math.round(g.mean * 1000) / 1000, samples: p.gpuproc.samples.length, pid: p.gpuproc.pid, clients: p.gpuproc.clients, ...(p.gpuproc.error ? { error: p.gpuproc.error } : {}) };
            })() : null;
            if (method.method === 'chrome-trace' && p.tasks) {
              entry.gpu_ms[label] = summary(perFrame(pf, p.tasks), 'chrome-trace');
              entry.gpu_ms[label].also = gp ? { 'gpu-process-time': gp } : { 'gpu-process-time': { error: p.gpuprocError ?? 'no samples' } };
            } else if (method.method === 'gpu-process-time' && gp) {
              entry.gpu_ms[label] = gp;
            } else if (method.method === 'iokit' && p.samples && timeOrigin != null) {
              entry.gpu_ms[label] = { ...summary(perFrameIokit(pf, p.samples, timeOrigin), 'iokit'), samples: p.samples.length };
            } else if (method.method === 'xctrace' && p.xctracePath) {
              try {
                const xml = await exportXctrace(p.xctracePath);
                const startWall = await xctraceStartWall(p.xctracePath);
                const gpuPid = (r.gpu.gpuPid ?? null);
                const rows = parseGpuIntervals(xml).filter((x) => gpuPid == null || x.pid === gpuPid);
                const spans = rows.map((x) => [startWall + x.start_ns / 1e6 - timeOrigin, startWall + (x.start_ns + x.dur_ns) / 1e6 - timeOrigin]);
                entry.gpu_ms[label] = { ...summary(perFrame(pf, spans, { union: true }), 'xctrace'), intervals: rows.length, unverified: true };
              } catch (err) {
                entry.gpu_ms[label] = { median: null, p95: null, n: 0, method: 'xctrace', error: String(err.message || err).slice(0, 300), recording: p.xctraceResult ?? null };
              }
            } else {
              entry.gpu_ms[label] = { median: null, p95: null, n: 0, method: method.method, error: (method.method === 'gpu-process-time' ? p.gpuprocError : null) ?? p.error ?? 'no data' };
            }
            entry.gpu_ms[label].frames_by = fr.by;
            entry.gpu_ms[label].cross_check = cc(check);
          }
        }
        // GPU time per frame, by R9 phase, at the top of the file (the report reads phases); the trace's own
        // record goes under traces
        for (const [label, g] of Object.entries(entry.gpu_ms ?? {})) out.phases[label] = { tier: r.spec.tier, ...g, traced_in: name };
        delete entry.gpu_ms;
        out.traces[name] = entry;
      }
      const checks = Object.values(out.traces).map((e) => e.cross_check).filter(Boolean);
      out.cross_check = { phases: checks.length, pass: checks.length > 0 && checks.every((c) => c.pass) };
      // a failed check is the build's (its frames against Chrome's): shown to the lead, never a void (§7.9)
      const failed = Object.entries(out.traces).filter(([, e]) => e.cross_check && !e.cross_check.pass).map(([name, e]) => ({ phase: name, ...cc(e.cross_check), ...(e.worker_note ? { note: e.worker_note } : {}) }));
      if (failed.length) out.cross_check.failed = failed;
      if (uncovered.length) {
        out.cross_check.uncovered = uncovered;
        // a phase its trace didn't cover is a harness or machine fault, so the run is void and runs again (§7.9)
        r.voidWhy = `trace: ${uncovered.join('; ')}`.slice(0, 500);
      }
      writeFileSync(join(r.dir, 'gpu.json'), JSON.stringify(out, null, 2) + '\n');
      r.files.gpu = 'gpu.json';
      r.gpuSummary = out;
    },
  };
}

// Whether any drawn() call (with or without a rAF time) falls inside the window.
function phaseHasCalls(frameRows, w) {
  return frameRows.some((row) => Array.isArray(row) && typeof row[2] === 'number' && row[2] >= w[0] && row[2] <= w[1]);
}

export async function gpuJob(env, o) {
  const method = readMethod(env.o.gpuMethodPath);
  const all = [];
  for (let k = 0; k <= GAPS.voidRetries; k++) {
    const top = await withRetries(env, { job: 'gpu', seq: 'gpu-r9', tier: 'top', browser: o.browser ?? 'chrome', keepBrowser: true, noMemory: true, hooks: gpuHooks(method), round: o.round ?? null, rerun_of: o.rerun_of ?? null }, { retries: 0 });
    const r1 = top.last;
    all.push(...top.runs);
    if (r1.run.json.result === 'void') {
      await closeKept(r1);
      if (k < GAPS.voidRetries) { env.say(`void: running the gpu job again (${k + 1} of ${GAPS.voidRetries})`); continue; }
      return { runs: all, void: true };
    }
    let low;
    try {
      // the same tab, sent to the lowest tier (§7.5): a run of its own
      low = await withRetries(env, { job: 'gpu', seq: 'gpu-r9-lowest', tier: 'lowest', browser: o.browser ?? 'chrome', reuse: r1, noMemory: true, hooks: gpuHooks(method), round: o.round ?? null, rerun_of: o.rerun_of ?? null, extra: { after_run: r1.id } }, { retries: 0 });
    } finally {
      await closeKept(r1);
    }
    all.push(...low.runs);
    if (low.last.run.json.result !== 'void') return { runs: all, void: false };
    if (k < GAPS.voidRetries) env.say(`void: running the gpu job again (${k + 1} of ${GAPS.voidRetries})`);
  }
  return { runs: all, void: true };
}
