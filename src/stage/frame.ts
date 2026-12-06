// The engine on the game clock (the playcanvas-web skill, step 6): each engine frame steps the one game
// clock by the real time since the last frame (at most 100 ms, so a hidden tab doesn't burst forward), and
// the engine's own time (animation, particles, scripts) is the game clock's: each engine update is handed
// the game time that passed since the last one, so it stops while the clock is paused (the menu), speeds up
// with it (bots), and follows a manual advance or a jump exactly. With ?still=1 the frames don't step the
// clock: a check steps it, and the engine moves only that far (the outside review, 2026-12-06: before, the
// engine went on animating by real time in ?still=1, so two pictures at one game time showed two poses).
//
// It also reads the engine for the test hooks: what a frame cost, and a sample of frame times over some
// seconds, with the GPU timer on only while sampling (the playcanvas-web skill, pitfall 15).
import type { AppBase } from 'playcanvas';
import type { GameClock } from '../../library/rh-game-clock/index.ts';

export interface Sample {
    readonly seconds: number;
    readonly frames: number;
    readonly fps: number;
    readonly frameMsAvg: number;
    readonly frameMsP95: number;
    readonly frameMsMax: number;
    /** Frames over 50 ms. */
    readonly longFrames: number;
    readonly cpuMsAvg: number;
    readonly gpuMsAvg: number | null;
    readonly gpuSamples: number;
}

export interface Frames {
    /** Resolves after `n` more frames have been drawn. */
    waitFrames(n: number): Promise<void>;
    /** Resolves once the next frame has been drawn. */
    nextFrame(): Promise<void>;
    /** Calls back after every drawn frame. Returns the function that stops it. */
    onFrame(cb: () => void): () => void;
    /** Frame times over `seconds` of real time. */
    sample(seconds: number): Promise<Sample>;
    /** How many frames have been drawn. */
    count(): number;
}

const MAX_STEP_MS = 100;
const round = (v: number): number => Math.round(v * 100) / 100;
function percentile(values: readonly number[], p: number): number {
    if (values.length === 0) return 0;
    const s = [...values].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

export function driveClock(app: AppBase, clock: GameClock, options: { readonly still?: boolean } = {}): Frames {
    const still = options.still ?? false;
    const syncTime = (): void => { app.timeScale = clock.paused ? 0 : clock.speed; };
    clock.on('paused', syncTime);
    clock.on('resumed', syncTime);
    clock.on('speed', syncTime);
    syncTime();
    app.on('frameupdate', (ms: number) => {
        if (!still) clock.step(Math.max(0, Math.min(MAX_STEP_MS, ms)));
    });
    // The engine's update gets the game time since its last update, in place of the real time PlayCanvas
    // measured (its tick reads the time before 'frameupdate' steps the clock, so the clock can't set it
    // there). A clock that went back (a rewind) moves the engine by nothing.
    let engineAt = clock.now;
    const engineUpdate = app.update.bind(app);
    app.update = (_realDt: number): void => {
        const now = clock.now;
        const gameDt = Math.max(0, now - engineAt) / 1000;
        engineAt = now;
        engineUpdate(gameDt);
    };

    const callbacks = new Set<() => void>();
    let frames = 0;
    app.on('frameend', () => {
        frames++;
        for (const cb of [...callbacks]) cb();
    });
    const onFrame = (cb: () => void): (() => void) => {
        callbacks.add(cb);
        return () => { callbacks.delete(cb); };
    };
    const waitFrames = (n: number): Promise<void> => new Promise<void>((resolve) => {
        let left = Math.max(1, Math.floor(n));
        const stop = onFrame(() => { if (--left <= 0) { stop(); resolve(); } });
    });

    return {
        waitFrames,
        nextFrame: () => waitFrames(1),
        onFrame,
        count: () => frames,
        sample(seconds) {
            const device = app.graphicsDevice as unknown as { gpuProfiler?: { enabled: boolean; frameTime: number } };
            const profiler = device.gpuProfiler;
            const wasOn = profiler?.enabled ?? false;
            if (profiler) profiler.enabled = true;
            return new Promise<Sample>((resolve) => {
                const times: number[] = [], cpu: number[] = [], gpu: number[] = [];
                const start = performance.now();
                let last = start;
                const stop = onFrame(() => {
                    const now = performance.now();
                    times.push(now - last);
                    last = now;
                    const f = app.stats.frame;
                    cpu.push(f.updateTime + f.renderTime);
                    const g = profiler?.frameTime;
                    if (typeof g === 'number' && g > 0) gpu.push(g);
                    if (now - start < seconds * 1000) return;
                    stop();
                    if (profiler) profiler.enabled = wasOn;
                    const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
                    resolve({
                        seconds: round((now - start) / 1000),
                        frames: times.length,
                        fps: round(1000 / Math.max(0.001, avg)),
                        frameMsAvg: round(avg),
                        frameMsP95: round(percentile(times, 95)),
                        frameMsMax: round(Math.max(0, ...times)),
                        longFrames: times.filter((t) => t > 50).length,
                        cpuMsAvg: round(cpu.reduce((a, b) => a + b, 0) / Math.max(1, cpu.length)),
                        gpuMsAvg: gpu.length > 0 ? round(gpu.reduce((a, b) => a + b, 0) / gpu.length) : null,
                        gpuSamples: gpu.length
                    });
                });
            });
        }
    };
}
