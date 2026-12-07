// One number that glides on the game clock: every control of the sky (the time of day, the veil over the far
// islands, each thread's slack) is one of these, so none of them ever snaps on screen. Engine-free and clock-free:
// every answer is a function of the game time handed in (the game-mechanics skill: one clock, no timers).
import { clamp01, lerp, smoother } from './vec.ts';

export class Glide {
    private from: number;
    private to: number;
    private startMs = 0;
    private durationMs = 0;
    private readonly lo: number;
    private readonly hi: number;

    /** A value between `lo` and `hi` (default 0 to 1), starting at `initial`. */
    constructor(initial: number, lo = 0, hi = 1) {
        this.lo = lo;
        this.hi = hi;
        this.from = this.fit(initial);
        this.to = this.from;
    }

    private fit(v: number): number {
        if (!Number.isFinite(v)) throw new Error(`glide: ${String(v)} is not a number`);
        return this.lo === 0 && this.hi === 1 ? clamp01(v) : Math.min(this.hi, Math.max(this.lo, v));
    }

    /** The value at game time `nowMs`. */
    valueAt(nowMs: number): number {
        if (this.durationMs <= 0 || nowMs >= this.startMs + this.durationMs) return this.to;
        if (nowMs <= this.startMs) return this.from;
        return lerp(this.from, this.to, smoother((nowMs - this.startMs) / this.durationMs));
    }

    /** True while a glide is under way at `nowMs`. */
    gliding(nowMs: number): boolean {
        return this.durationMs > 0 && nowMs >= this.startMs && nowMs < this.startMs + this.durationMs;
    }

    /** Where it is heading (the end of a glide, or the value itself). */
    target(): number {
        return this.to;
    }

    /** Sets the value at once (for a jump nobody sees: a place opening, a saved game coming back). */
    set(value: number): void {
        this.from = this.fit(value);
        this.to = this.from;
        this.durationMs = 0;
    }

    /**
     * Glides from wherever the value is at `nowMs` to `value` over `seconds` of game time, easing in and out
     * (no jolt at either end). A glide started during another carries on from where that one had got to.
     */
    glideTo(value: number, seconds: number, nowMs: number): void {
        const here = this.valueAt(nowMs);
        this.from = here;
        this.to = this.fit(value);
        this.startMs = nowMs;
        this.durationMs = Math.max(0, seconds * 1000);
        if (this.durationMs === 0) this.from = this.to;
    }
}
