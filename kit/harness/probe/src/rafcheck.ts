// The check runs' frame-rate rule (DESIGN.md §5.4; the lead's addendum for kit 1.0.0, 2026-11-06): the
// frame-rate part of the window check, over the whole run. From the build's first interactive frame
// (m1:first-interactive-frame) to the end of the load, the probe counts the browser's own requestAnimationFrame
// callbacks through the page's unwrapped rAF, whether or not the build drew. Where the rate over the trailing
// half second stays below the window check's floor (m1-hz less 3%) for more than one second, that stretch is
// logged (log stream, kind raf-slow) and kept in the end line's summary.raf_check. The driver decides what it
// means (§7.9): the run is void when its conditions show other work on the Mac during the stretch, and on an idle
// Mac the slow rate counts against the build. RafCheck itself is pure counting, tested in Node.

import { RAF_CHECK_MAX_STRETCHES, RAF_CHECK_SLOW_MS, RAF_CHECK_WINDOW_MS, WINDOW_RAF_TOLERANCE } from './consts.ts';
import { round3 } from './util.ts';

export interface SlowStretch {
  /** Page ms when the trailing count first fell below the floor. */
  from_ms: number;
  /** Page ms when it came back, or when the load ended (open). */
  to_ms: number;
  ms: number;
  wall_from: number;
  wall_to: number;
  /** The lowest rate over the trailing window within the stretch. */
  min_hz: number;
  /** Still below the floor when the load ended (the end of the run, or a pagehide). */
  open: boolean;
}

export interface RafCheckSummary {
  expect_hz: number;
  floor_hz: number;
  window_ms: number;
  slow_ms: number;
  /** Page ms counting began at (when the probe saw m1:first-interactive-frame), or null when it never began. */
  from_ms: number | null;
  to_ms: number | null;
  callbacks: number;
  slow_count: number;
  longest_ms: number;
  /** The first RAF_CHECK_MAX_STRETCHES stretches. */
  slow: SlowStretch[];
}

export interface RafCheckOptions {
  windowMs?: number;
  slowMs?: number;
  /** Page ms to wall ms (performance.timeOrigin + t in the page). */
  wallOf?: (t: number) => number;
  /** Each stretch, as it closes. */
  onStretch?: (s: SlowStretch) => void;
}

export class RafCheck {
  readonly expectHz: number;
  readonly floorHz: number;
  readonly windowMs: number;
  readonly slowMs: number;
  /** The callbacks the trailing window must hold to be at or above the floor. */
  private readonly need: number;
  private readonly wallOf: (t: number) => number;
  private readonly onStretch: (s: SlowStretch) => void;
  private times: number[] = [];
  private head = 0;
  private startAt: number | null = null;
  private closedAt: number | null = null;
  private armed = false;
  private slowSince: number | null = null;
  private minCount = 0;
  callbacks = 0;
  slowCount = 0;
  longestMs = 0;
  stretches: SlowStretch[] = [];

  constructor(expectHz: number, opts: RafCheckOptions = {}) {
    this.expectHz = expectHz;
    this.floorHz = expectHz * (1 - WINDOW_RAF_TOLERANCE);
    this.windowMs = opts.windowMs ?? RAF_CHECK_WINDOW_MS;
    this.slowMs = opts.slowMs ?? RAF_CHECK_SLOW_MS;
    this.need = (this.floorHz * this.windowMs) / 1000;
    this.wallOf = opts.wallOf ?? ((t) => t);
    this.onStretch = opts.onStretch ?? (() => {});
  }

  /** Counting begins at page time t. The rate is judged once a whole window has passed. */
  begin(t: number): void {
    if (this.startAt === null && this.closedAt === null) this.startAt = t;
  }

  get running(): boolean {
    return this.startAt !== null && this.closedAt === null;
  }

  /** One rAF callback, at its timestamp (page ms). */
  tick(ts: number): void {
    if (!this.running || ts < (this.startAt as number)) return;
    this.callbacks++;
    this.advance(ts);
    this.times.push(ts);
    this.judge(ts);
  }

  /** Counting ends at page time t; a stretch still below the floor then closes there, open. */
  close(t: number): void {
    if (!this.running) return;
    const end = Math.max(t, this.startAt as number);
    this.advance(end);
    if (this.slowSince !== null) this.endStretch(end, true);
    this.closedAt = end;
  }

  summary(): RafCheckSummary {
    return {
      expect_hz: this.expectHz,
      floor_hz: round3(this.floorHz),
      window_ms: this.windowMs,
      slow_ms: this.slowMs,
      from_ms: this.startAt === null ? null : round3(this.startAt),
      to_ms: this.closedAt === null ? null : round3(this.closedAt),
      callbacks: this.callbacks,
      slow_count: this.slowCount,
      longest_ms: round3(this.longestMs),
      slow: this.stretches.slice(),
    };
  }

  private count(): number {
    return this.times.length - this.head;
  }

  // Each callback leaves the trailing window windowMs after its timestamp; those up to t leave in order.
  private advance(t: number): void {
    while (this.head < this.times.length && this.times[this.head] + this.windowMs <= t) {
      const at = this.times[this.head] + this.windowMs;
      this.arm(at);
      this.head++;
      this.judge(at);
    }
    this.arm(t);
    if (this.head > 4096) {
      this.times = this.times.slice(this.head);
      this.head = 0;
    }
  }

  // The window is full once a whole window has passed since counting began; it is judged from then on.
  private arm(t: number): void {
    if (this.armed) return;
    const at = (this.startAt as number) + this.windowMs;
    if (t < at) return;
    this.armed = true;
    this.judge(at);
  }

  private judge(t: number): void {
    if (!this.armed) return;
    const n = this.count();
    if (n < this.need) {
      if (this.slowSince === null) {
        this.slowSince = t;
        this.minCount = n;
      } else if (n < this.minCount) this.minCount = n;
    } else if (this.slowSince !== null) this.endStretch(t, false);
  }

  private endStretch(t: number, open: boolean): void {
    const from = this.slowSince as number;
    this.slowSince = null;
    const ms = t - from;
    if (ms <= this.slowMs) return;
    this.slowCount++;
    if (ms > this.longestMs) this.longestMs = ms;
    const s: SlowStretch = {
      from_ms: round3(from),
      to_ms: round3(t),
      ms: round3(ms),
      wall_from: round3(this.wallOf(from)),
      wall_to: round3(this.wallOf(t)),
      min_hz: round3((this.minCount * 1000) / this.windowMs),
      open,
    };
    if (this.stretches.length < RAF_CHECK_MAX_STRETCHES) {
      this.stretches.push(s);
      this.onStretch(s);
    }
  }
}

/** The check's own loop, through the page's unwrapped requestAnimationFrame, until the check closes. */
export function runRafCheck(check: RafCheck, raf: (cb: FrameRequestCallback) => number): void {
  const loop = (ts: number): void => {
    if (!check.running) return;
    check.tick(ts);
    raf(loop);
  };
  raf(loop);
}
