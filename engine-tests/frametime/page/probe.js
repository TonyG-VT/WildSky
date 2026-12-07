// The frame recorder. It wraps the engine's own tick, so it sees every requestAnimationFrame callback the
// engine gets, and:
//   - applies the kit's frame cap (BOC-59): a frame is drawn only in a callback whose timestamp is at least
//     15 ms after that of the last drawn frame, so the page draws at most 60 a second on any display;
//   - records each drawn frame's interval (between rAF timestamps of drawn frames: the frame time the gate
//     counts), the tick's main-thread time (update plus render submission), its wall-clock time (for lining
//     it up with the GPU time macOS counts outside the browser), and, when the GPU timer is on, the engine's
//     WebGPU timestamp-query frame time and each render pass's time;
//   - notes every gap of more than a second between drawn frames (mark F5).
// The GPU timer costs a little every frame (playcanvas-web, pitfall 15): it is switched on only in the
// segments that ask for it.

export function stats(values) {
    const n = values.length;
    if (n === 0) return { n: 0 };
    const s = Float64Array.from(values).sort();
    const q = (p) => s[Math.min(n - 1, Math.floor(p * n))];
    let sum = 0;
    for (const v of s) sum += v;
    return { n, mean: sum / n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[n - 1], min: s[0] };
}

/** The gate's test on frame intervals: 95% under 17 ms and 99% under 20 ms. */
export function gate(intervals) {
    const n = intervals.length;
    if (n === 0) return { n: 0, under17: 0, under20: 0, pass: false };
    let u17 = 0, u20 = 0, over33 = 0, over50 = 0;
    for (const v of intervals) {
        if (v < 17) u17++;
        if (v < 20) u20++;
        if (v > 33.4) over33++;
        if (v > 50.5) over50++;
    }
    const under17 = u17 / n, under20 = u20 / n;
    return { n, under17, under20, over33, over50, pass: under17 >= 0.95 && under20 >= 0.99 };
}

export class Probe {
    constructor(app, device) {
        this.app = app;
        this.device = device;
        this.cap = true;
        this.capMs = 15;
        this.lastDrawnTs = null;
        this.lastRafTs = null;
        this.drawnCount = 0;
        this.rafCount = 0;
        this.gaps = [];
        this.seg = null;
        this.block = { intervals: [], cpu: [] };
        this.rafIntervals = [];       // every callback's interval, for the display's refresh rate (first 600)
        this.lastRv = -1;
        this.onDrawnHooks = [];
    }

    wall(ts) {
        return performance.timeOrigin + ts;
    }

    install() {
        const app = this.app;
        app.autoRender = false;
        const engineTick = app.tick;
        app.tick = (timestamp, xrFrame) => {
            const ts = typeof timestamp === 'number' ? timestamp : performance.now();
            const draw = !this.cap || this.lastDrawnTs === null || ts - this.lastDrawnTs >= this.capMs;
            app.renderNextFrame = draw;
            const t0 = performance.now();
            engineTick(timestamp, xrFrame);
            const cpu = performance.now() - t0;
            this.rafCount++;
            if (this.lastRafTs !== null && this.rafIntervals.length < 600) this.rafIntervals.push(ts - this.lastRafTs);
            this.lastRafTs = ts;
            if (this.seg) { this.seg.cbTs.push(ts); this.seg.cbDrawn.push(draw ? 1 : 0); }
            if (draw) this.onDrawn(ts, cpu);
        };
    }

    onDrawn(ts, cpu) {
        this.drawnCount++;
        const gp = this.device.gpuProfiler;
        let gpu = null;
        if (this.seg && this.seg.gpuOn && gp) {
            const rv = gp.renderVersion;
            if (rv !== this.lastRv && gp.frameTime !== undefined) {
                this.lastRv = rv;
                gpu = gp.frameTime;
                const { names, times } = gp.passTimingsInOrder;
                for (let i = 0; i < names.length; i++) {
                    const p = this.seg.passes.get(names[i]) || { sum: 0, n: 0 };
                    p.sum += times[i];
                    p.n++;
                    this.seg.passes.set(names[i], p);
                }
            }
        }
        if (this.lastDrawnTs !== null) {
            const iv = ts - this.lastDrawnTs;
            if (iv > 1000) this.gaps.push({ wall: Math.round(this.wall(ts)), ms: Math.round(iv), phase: this.phaseName || null });
            this.block.intervals.push(iv);
            this.block.cpu.push(cpu);
            if (this.seg) {
                this.seg.intervals.push(iv);
                this.seg.cpu.push(cpu);
                this.seg.walls.push(this.wall(ts));
                if (gpu !== null) this.seg.gpu.push(gpu);
            }
        }
        this.lastDrawnTs = ts;
        for (const h of this.onDrawnHooks) h(ts);
    }

    /** The display's refresh interval, from the median of every callback's interval so far (ms). */
    refreshMs() {
        return this.rafIntervals.length ? stats(this.rafIntervals).p50 : null;
    }

    startSegment(name, { gpu = false } = {}) {
        if (this.seg) this.endSegment();
        const gp = this.device.gpuProfiler;
        this.seg = { name, gpuOn: gpu && !!gp, cap: this.cap, capMs: this.capMs, startWall: Date.now(), startPerf: performance.now(), intervals: [], cpu: [], walls: [], gpu: [], passes: new Map(), cbTs: [], cbDrawn: [], drawnAtStart: this.drawnCount };
        if (gp) gp.enabled = gpu;
        this.lastRv = -1;
    }

    endSegment() {
        const s = this.seg;
        if (!s) return null;
        this.seg = null;
        const gp = this.device.gpuProfiler;
        if (gp) gp.enabled = false;
        s.endWall = Date.now();
        s.seconds = (performance.now() - s.startPerf) / 1000;
        return s;
    }

    /** A segment's numbers for the report (raw arrays only where asked: the measured windows). */
    summary(s, { raw = false } = {}) {
        const passes = {};
        for (const [name, p] of s.passes) passes[name] = Math.round((p.sum / p.n) * 1000) / 1000;
        const out = {
            name: s.name,
            startWall: s.startWall,
            endWall: s.endWall,
            seconds: Math.round(s.seconds * 100) / 100,
            frames: s.intervals.length,
            interval: stats(s.intervals),
            gate: gate(s.intervals),
            cpu: stats(s.cpu),
            gpu: s.gpuOn ? stats(s.gpu) : null,
            gpuPasses: s.gpuOn ? passes : null,
            cap: s.cap ? s.capMs : null,
            callbacks: s.cbTs.length,
            snapped: snapped(s.intervals, s.cbTs)
        };
        if (raw) {
            out.raw = {
                intervals: encode(Float32Array.from(s.intervals)),
                cpu: encode(Float32Array.from(s.cpu)),
                walls: encode(Float64Array.from(s.walls)),
                gpu: s.gpuOn ? encode(Float32Array.from(s.gpu)) : null,
                cb_ts: encode(Float64Array.from(s.cbTs)),
                cb_drawn: encode(Uint8Array.from(s.cbDrawn))
            };
        }
        return out;
    }

    /** The numbers since the last call (for the progress reports), then starts a new block. */
    takeBlock() {
        const b = this.block;
        this.block = { intervals: [], cpu: [] };
        return { frames: b.intervals.length, interval: stats(b.intervals), gate: gate(b.intervals), snapped: snapped(b.intervals, null, this.refreshMs()), cpu: stats(b.cpu) };
    }
}

/**
 * The same intervals counted in whole display refreshes, so the browser's own timestamp wobble doesn't count
 * but every missed refresh does: refresh = the median interval between all the segment's callbacks (or the one
 * given); each drawn interval is k = round(interval / refresh) refreshes. on_time: the share with k = 1.
 */
export function snapped(intervals, cbTs, refreshGiven = null) {
    let refresh = refreshGiven;
    if (cbTs && cbTs.length > 2) {
        const d = [];
        for (let i = 1; i < cbTs.length; i++) d.push(cbTs[i] - cbTs[i - 1]);
        refresh = stats(d).p50;
    }
    if (!refresh || !intervals.length) return null;
    let k1 = 0, k2 = 0, k3 = 0;
    for (const v of intervals) {
        const k = Math.max(1, Math.round(v / refresh));
        if (k === 1) k1++; else if (k === 2) k2++; else k3++;
    }
    const n = intervals.length;
    return { refresh_ms: refresh, n, on_time: k1 / n, one_missed: k2 / n, more_missed: k3 / n };
}

/** Base64 of a typed array's bytes (little-endian, as the browser holds them). */
export function encode(typed) {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(bin);
}
