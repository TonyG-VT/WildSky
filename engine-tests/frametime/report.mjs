// Reads a run's folder (run-chrome.mjs or run-safari.mjs) and works out every mark of PASS-MARKS.md from what the
// page and the samplers recorded, into summary.json and summary.md in the same folder.
//
//   node engine-tests/frametime/report.mjs RUN_DIR [RUN_DIR...]
//
// GPU time per frame, the kit's method (BOC-71): the rise of the browser's graphics process's GPU time
// (gpu.ndjson, 20 samples a second) over each sample interval, over the page's drawn frames in it (their wall
// times come from the page); median and 95th percentile over the intervals that hold a drawn frame, and the
// whole window's total over its frames.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';

const readLines = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
const dec = (b64, T) => { const buf = Buffer.from(b64, 'base64'); return new T(buf.buffer, buf.byteOffset, buf.byteLength / T.BYTES_PER_ELEMENT); };
const q = (arr, p) => { if (!arr.length) return null; const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 100) / 100);
const pct = (v) => (v === null || v === undefined ? null : Math.round(v * 10000) / 100);

function gpuPerFrame(samples, walls, pids) {
    // samples: [{ t, ns: { pid: ns } }], walls: frame wall times (ms) in order
    const S = samples.filter((s) => s.ns).map((s) => ({ t: s.t, ns: pids.reduce((a, p) => a + (s.ns[String(p)] || 0), 0) }));
    if (S.length < 2 || walls.length < 2) return null;
    const lo = walls[0], hi = walls[walls.length - 1];
    const per = [];
    let totalNs = 0, totalFrames = 0, j = 0;
    for (let i = 0; i + 1 < S.length; i++) {
        const a = S[i], b = S[i + 1];
        if (b.t <= lo || a.t >= hi) continue;
        while (j < walls.length && walls[j] < a.t) j++;
        let k = j, n = 0;
        while (k < walls.length && walls[k] < b.t) { n++; k++; }
        const dns = b.ns - a.ns;
        if (n > 0 && dns >= 0) { per.push(dns / n / 1e6); totalNs += dns; totalFrames += n; }
    }
    if (!per.length) return null;
    return { intervals: per.length, p50: r2(q(per, 0.5)), p95: r2(q(per, 0.95)), mean_over_window: r2(totalNs / totalFrames / 1e6) };
}

function windowRow(w, gpuSamples, gpuPids) {
    let walls = w.raw ? Array.from(dec(w.raw.walls, Float64Array)) : [];
    if (!walls.length && w.startWall && w.endWall && w.frames) {
        const step = (w.endWall - w.startWall) / w.frames;
        walls = Array.from({ length: w.frames }, (_, i) => w.startWall + (i + 0.5) * step);
        w.walls_estimated = true;
    }
    return {
        name: w.name,
        frames: w.frames,
        seconds: w.seconds,
        cap_ms: w.cap ?? null,
        p50: r2(w.interval.p50), p95: r2(w.interval.p95), p99: r2(w.interval.p99), max: r2(w.interval.max),
        under17: pct(w.gate.under17), under20: pct(w.gate.under20), over33: w.gate.over33, over50: w.gate.over50,
        raw_pass: w.gate.pass,
        refresh_ms: w.snapped ? r2(w.snapped.refresh_ms) : null,
        on_time: w.snapped ? pct(w.snapped.on_time) : null,
        one_missed: w.snapped ? pct(w.snapped.one_missed) : null,
        more_missed: w.snapped ? pct(w.snapped.more_missed) : null,
        snapped_pass: w.snapped ? w.snapped.on_time >= 0.99 : null,
        cpu_p50: r2(w.cpu.p50), cpu_p95: r2(w.cpu.p95),
        gpu_timestamp: w.gpu ? { p50: r2(w.gpu.p50), p95: r2(w.gpu.p95), mean: r2(w.gpu.mean), n: w.gpu.n } : null,
        gpu_passes: w.gpuPasses || null,
        gpu_process: gpuPerFrame(gpuSamples, walls, gpuPids),
        on_screen: w.on_screen ? { all: w.on_screen.all_inside_every_check, checks: w.on_screen.checks, missing: w.on_screen.missing } : null,
        tier: w.tier || null,
        walls_estimated: !!w.walls_estimated
    };
}

/**
 * A run whose page never sent its final report (it was reloaded or stopped): its windows come from the reports it
 * sent as it went (window.jsonl, segment.jsonl) and their times from phase.jsonl; the soak from progress.jsonl, up to
 * the first sign of a second start.
 */
function partialFinal(dir) {
    const header = readLines(join(dir, 'header.jsonl'));
    const phases = readLines(join(dir, 'phase.jsonl'));
    if (!header.length || !phases.length) return null;
    // the first pass: everything before the second 'warm'
    const warms = phases.filter((p) => p.name === 'warm');
    const cut = warms.length > 1 ? warms[1].t : Infinity;
    const first = phases.filter((p) => p.t < cut);
    const segs = readLines(join(dir, 'segment.jsonl')).filter((x) => x.startWall < cut);
    const wins = readLines(join(dir, 'window.jsonl'));
    const prog = readLines(join(dir, 'progress.jsonl')).filter((b) => b.t < cut);
    const phaseAt = (name) => first.find((p) => p.name === name);
    const fromWindow = (name) => {
        const seg = segs.find((x) => x.name === name);
        if (seg) return seg;
        const w = wins.find((x) => x.name === name && (phaseAt(name)?.t ?? Infinity) < cut);
        const p = phaseAt(name);
        if (!w || !p) return null;
        const idx = first.indexOf(p);
        const end = first[idx + 1]?.t ?? (p.t + (p.seconds || 60) * 1000);
        return { name, startWall: p.t, endWall: end, seconds: (end - p.t) / 1000, frames: w.interval.n, interval: w.interval, gate: w.gate, snapped: w.snapped, cpu: w.cpu, on_screen: w.on_screen, cap: name.startsWith('U') ? null : 15 };
    };
    const names = first.map((p) => p.name);
    return {
        ...header[0],
        partial: true,
        reloaded_at: Number.isFinite(cut) ? cut : null,
        phases: [],
        soak_blocks: prog,
        windows: names.filter((n) => /^W\d$/.test(n)).map(fromWindow).filter(Boolean),
        windows_every_callback: names.filter((n) => /^U\d$/.test(n)).map(fromWindow).filter(Boolean),
        gpu: segs.filter((x) => x.name.startsWith('G-')),
        windows_lowest: segs.filter((x) => x.name === 'W-lowest'),
        events: first.map((p) => ({ ...p, what: 'phase' })),
        gaps: [], errors: [], lost: 0, finished: Number.isFinite(cut) ? cut : first[first.length - 1].t
    };
}

function memorySummary(mem, fromT, toT, gpuType, tabType) {
    const inRange = mem.filter((m) => m.t >= fromT && m.t <= toT && m.procs && m.procs.length);
    if (!inRange.length) return null;
    const pick = (m, type, biggest) => {
        const c = m.procs.filter((p) => p.type === type && p.footprint);
        if (!c.length) return null;
        return biggest ? c.reduce((a, b) => (b.footprint > a.footprint ? b : a)) : c[0];
    };
    const last = inRange[inRange.length - 1];
    const tabs = inRange.map((m) => pick(m, tabType, true)).filter(Boolean);
    const gpus = inRange.map((m) => pick(m, gpuType, true)).filter(Boolean);
    const MB = (b) => (b ? Math.round(b / 1e6) : null);
    return {
        samples: inRange.length,
        tab_resident_mb: MB(pick(last, tabType, true)?.footprint), tab_peak_mb: MB(Math.max(...tabs.map((p) => p.footprint))),
        gpu_process_resident_mb: MB(pick(last, gpuType, true)?.footprint), gpu_process_peak_mb: MB(Math.max(...gpus.map((p) => p.footprint))),
        tab_pid: pick(last, tabType, true)?.pid ?? null, gpu_pid: pick(last, gpuType, true)?.pid ?? null
    };
}

function summarize(dir) {
    const run = existsSync(join(dir, 'run.json')) ? JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) : {};
    const final = readLines(join(dir, 'final.jsonl'))[0] || partialFinal(dir);
    const failed = readLines(join(dir, 'failed.jsonl'))[0] || null;
    const gpuLines = readLines(join(dir, 'gpu.ndjson'));
    const gpuSamples = gpuLines.filter((l) => l.t && l.ns);
    const gpuPids = gpuSamples.length ? Object.keys(gpuSamples[0].ns).map(Number) : [];
    const mem = readLines(join(dir, 'memory.ndjson'));
    const load = readLines(join(dir, 'load.ndjson'));
    const gpustat = readLines(join(dir, 'gpustat.ndjson')).filter((l) => l.t);
    const isSafari = run.browser === 'safari';
    const out = { run: basename(dir), browser: run.browser_version || (isSafari ? `Safari ${run.safari_version}` : run.browser), headless: !!run.headless, price: !!run.price, conditions_before: run.conditions_before, conditions_after: run.conditions_after, window: run.window || null, outside_requests: run.outside_requests || [], page_errors: run.page_errors || [] };
    if (failed) out.failed = failed.error;
    if (!final) { out.complete = false; return out; }
    out.complete = !final.partial;
    if (final.partial) { out.partial = true; out.reloaded_at = final.reloaded_at; }
    out.device = final.device;
    out.env = final.env;
    out.env_after_soak = final.env_after_soak || null;
    out.counts = final.counts;
    out.load_seconds = final.load_seconds;
    const loads = load.filter((l) => l.loadavg).map((l) => l.loadavg[0]);
    out.load = { start: loads[0] ?? null, median: r2(q(loads, 0.5)), max: r2(Math.max(...loads)), end: loads[loads.length - 1] ?? null, samples: loads.length };
    // the chip's utilisation and the other processes' GPU time over the run, so a reader sees the contention
    const util = gpustat.map((g) => g.device).filter((v) => v !== null && v !== undefined);
    out.gpu_device_utilisation = { median: r2(q(util, 0.5)), p95: r2(q(util, 0.95)) };
    if (load.length >= 2) {
        const a = new Map(load[0].gpu_procs.map(([pid, name, ns]) => [pid, { name, ns }]));
        const b = load[load.length - 1].gpu_procs;
        const secs = (load[load.length - 1].t - load[0].t) / 1000;
        out.other_gpu_users = b.map(([pid, name, ns]) => ({ pid, name, gpu_seconds: r2((ns - (a.get(pid)?.ns ?? ns)) / 1e9), share: r2((ns - (a.get(pid)?.ns ?? ns)) / 1e9 / secs * 100) }))
            .filter((e) => e.gpu_seconds > 1 && !gpuPids.includes(e.pid)).sort((x, y) => y.gpu_seconds - x.gpu_seconds).slice(0, 8);
    }
    if (run.price) {
        out.configs = final.configs.map((c) => windowRow(c, gpuSamples, gpuPids));
        return out;
    }
    const soakPhase = final.events.find((e) => e.what === 'phase' && e.name === 'soak');
    const soakStart = soakPhase ? soakPhase.t : null;
    out.soak = final.phases.find((p) => p.name === 'soak') ? { seconds: r2(final.phases.find((p) => p.name === 'soak').seconds), frames: final.phases.find((p) => p.name === 'soak').frames } : (final.partial ? { seconds: (final.soak_blocks.length * 60), frames: final.soak_blocks.reduce((a, b) => a + b.frames, 0), from_progress: true } : null);
    // the soak, five minutes at a time (shares weighted by frames; percentiles: the minutes' median)
    const blocks = final.soak_blocks || [];
    out.soak_by_5_min = [];
    for (let m = 0; m < blocks.length; m += 5) {
        const bs = blocks.slice(m, m + 5);
        const n = bs.reduce((a, b) => a + b.frames, 0);
        const w = (f) => bs.reduce((a, b) => a + (f(b) || 0) * b.frames, 0) / n;
        out.soak_by_5_min.push({ minutes: `${bs[0].minute - 1}-${bs[bs.length - 1].minute}`, frames: n, under17: pct(w((b) => b.gate.under17)), under20: pct(w((b) => b.gate.under20)), on_time: pct(w((b) => b.snapped?.on_time)), p95_median: r2(q(bs.map((b) => b.interval.p95), 0.5)), p99_max: r2(Math.max(...bs.map((b) => b.interval.p99))), max: r2(Math.max(...bs.map((b) => b.interval.max))), cpu_p95_median: r2(q(bs.map((b) => b.cpu.p95), 0.5)) });
    }
    out.windows = final.windows.map((w) => windowRow(w, gpuSamples, gpuPids));
    out.windows_every_callback = (final.windows_every_callback || []).map((w) => windowRow(w, gpuSamples, gpuPids));
    out.gpu = final.gpu.map((w) => windowRow(w, gpuSamples, gpuPids));
    out.windows_lowest = (final.windows_lowest || []).map((w) => windowRow(w, gpuSamples, gpuPids));
    out.on_screen_framings = final.on_screen?.framings ? Object.fromEntries(Object.entries(final.on_screen.framings).map(([k, v]) => [k, v.filter((c) => !c.inside).map((c) => c.id)])) : null;
    const gapsAfter = (final.gaps || []).filter((g) => soakStart && g.wall >= soakStart);
    out.f5 = { gaps_over_1s_from_soak: gapsAfter, gaps_before_soak: (final.gaps || []).filter((g) => !soakStart || g.wall < soakStart), page_errors: final.errors.length, error_list: final.errors.slice(0, 10), lost_devices: final.lost, visibility_changes: final.events.filter((e) => e.what === 'visibility'), drawn: final.drawn, callbacks: final.rafs };
    out.f5.pass = gapsAfter.length === 0 && final.errors.length === 0 && final.lost === 0 && out.f5.visibility_changes.length === 0 && (out.soak?.seconds ?? 0) >= 1790;
    const firstW = final.events.find((e) => e.what === 'phase' && e.name === 'W1');
    const end = final.finished;
    out.memory = memorySummary(mem, soakStart ?? 0, end ?? Infinity, isSafari ? 'gpu' : 'gpu-process', isSafari ? 'webcontent' : 'renderer');
    out.memory_windows_start = firstW ? firstW.t : null;
    out.marks = {
        frame_rate: { windows: out.windows.map((w) => ({ name: w.name, raw_pass: w.raw_pass, under17: w.under17, under20: w.under20, on_time: w.on_time })), raw_pass_all: out.windows.every((w) => w.raw_pass), snapped_pass_all: out.windows.every((w) => w.snapped_pass), every_callback_raw_pass_all: out.windows_every_callback.length ? out.windows_every_callback.every((w) => w.raw_pass) : null, every_callback_snapped_pass_all: out.windows_every_callback.length ? out.windows_every_callback.every((w) => w.snapped_pass) : null },
        webgpu: { pass: !!(final.device?.isWebGPU), adapter: final.device?.adapter },
        on_screen: { pass: [...out.windows, ...out.windows_every_callback].every((w) => w.on_screen?.all) },
        thirty_minutes: { pass: out.f5.pass }
    };
    return out;
}

function md(s) {
    const lines = [];
    lines.push(`### ${s.run}: ${s.browser}${s.headless ? ' (headless)' : ''}${s.price ? ', pricing' : ''}`);
    if (!s.complete && !s.partial) { lines.push(`Incomplete${s.failed ? `: ${s.failed}` : ''}.`); return lines.join('\n'); }
    if (s.partial) lines.push(`PARTIAL: the page was loaded again at ${new Date(s.reloaded_at).toLocaleTimeString('en-US')}, before its final report; what it had sent by then is below (frame times without each frame's own time are spread evenly over their window for the GPU reading).`);
    lines.push(`Adapter ${s.device.adapter}; WebGPU ${s.device.isWebGPU}; canvas ${s.env.canvas_px?.join(' x ')} px (${s.env.canvas_css?.join(' x ')} CSS px at pixel ratio ${s.env.devicePixelRatio}); screen ${s.env.screen?.join(' x ')}; display refresh ${r2(s.env_after_soak?.refresh_ms ?? s.env.refresh_ms)} ms. Load average ${s.load.start} at the start, median ${s.load.median}, highest ${s.load.max}. Graphics chip busy (whole Mac): median ${s.gpu_device_utilisation.median}%.`);
    if (s.price) {
        lines.push('', '| Config | GPU ms (timestamps) median / p95 | GPU ms (process) median / p95 | frame ms median | CPU ms median |', '|---|---|---|---|---|');
        for (const c of s.configs) lines.push(`| ${c.name} | ${c.gpu_timestamp?.p50} / ${c.gpu_timestamp?.p95} | ${c.gpu_process?.p50 ?? '-'} / ${c.gpu_process?.p95 ?? '-'} | ${c.p50} | ${c.cpu_p50} |`);
        return lines.join('\n');
    }
    lines.push('', '| Window | frames | p50 / p95 / p99 / max ms | under 17 ms | under 20 ms | raw mark | on time (whole refreshes) | GPU ms (process) median / p95 | CPU ms p95 | everyone on screen |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const w of [...s.windows, ...s.windows_every_callback, ...s.windows_lowest]) {
        lines.push(`| ${w.name}${w.cap_ms ? ` (cap ${w.cap_ms} ms)` : ' (every callback)'} | ${w.frames} | ${w.p50} / ${w.p95} / ${w.p99} / ${w.max} | ${w.under17}% | ${w.under20}% | ${w.raw_pass ? 'pass' : 'fail'} | ${w.on_time}% | ${w.gpu_process?.p50 ?? '-'} / ${w.gpu_process?.p95 ?? '-'} | ${w.cpu_p95} | ${w.on_screen ? (w.on_screen.all ? 'yes' : `NO (${w.on_screen.missing.join(', ')})`) : '-'} |`);
    }
    lines.push('', '| GPU window | tier (render px, MSAA, shadows) | GPU ms (WebGPU timestamps) median / p95 | GPU ms (process, macOS) median / p95 | per pass (ms) |', '|---|---|---|---|---|');
    for (const g of s.gpu) lines.push(`| ${g.name} | ${g.tier?.tier} (${g.tier?.render_px?.join(' x ')}, ${g.tier?.msaa}x, ${g.tier?.shadow?.cascades} x ${g.tier?.shadow?.resolution}) | ${g.gpu_timestamp?.p50} / ${g.gpu_timestamp?.p95} | ${g.gpu_process?.p50 ?? '-'} / ${g.gpu_process?.p95 ?? '-'} | ${Object.entries(g.gpu_passes || {}).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
    lines.push('', '| Soak minutes | frames | under 17 ms | under 20 ms | on time | p95 (median minute) | worst p99 | longest |', '|---|---|---|---|---|---|---|---|');
    for (const b of s.soak_by_5_min) lines.push(`| ${b.minutes} | ${b.frames} | ${b.under17}% | ${b.under20}% | ${b.on_time}% | ${b.p95_median} | ${b.p99_max} | ${b.max} |`);
    lines.push('', `Thirty minutes: soak ${s.soak?.seconds} s; gaps over 1 s from the soak on: ${s.f5.gaps_over_1s_from_soak.length}; page errors ${s.f5.page_errors}; lost devices ${s.f5.lost_devices}; visibility changes ${s.f5.visibility_changes.length}.`);
    if (s.memory) lines.push(`Memory (footprint): the page's process ${s.memory.tab_resident_mb} MB at the end, peak ${s.memory.tab_peak_mb} MB; the graphics process ${s.memory.gpu_process_resident_mb} MB at the end, peak ${s.memory.gpu_process_peak_mb} MB.`);
    if (s.other_gpu_users?.length) lines.push(`Other processes using the graphics chip during the run: ${s.other_gpu_users.map((e) => `${e.name} ${e.share}%`).join(', ')}.`);
    return lines.join('\n');
}

const dirs = process.argv.slice(2);
if (!dirs.length) { console.error('usage: node report.mjs RUN_DIR [RUN_DIR...]'); process.exit(2); }
for (const d of dirs) {
    const s = summarize(d);
    writeFileSync(join(d, 'summary.json'), JSON.stringify(s, null, 2));
    const text = md(s);
    writeFileSync(join(d, 'summary.md'), text + '\n');
    console.log(text + '\n');
}
