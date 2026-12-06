// The run's frame loop (DESIGN.md §5.4, §5.5 "Right after a frame", §5.8): what drawn() does in each mode,
// the state reads and event drains, the frames ring, the waits sequences make, the press queued right after
// a drawn frame, and the two clocks: page time, and piece time while the probe steps the piece.

import {
  EVENT_HISTORY,
  FRAME_RING,
  FRAMES_POST_MS,
  FROM_REST_WAIT_MS,
  LOG_EVERY_KIND,
  MEASURE_DRAIN_MS,
  MEASURE_READ_MS,
  STEP_DRAW_TIMEOUT_MS,
} from './consts.ts';
import type { Clock } from './input.ts';
import type { Poster } from './post.ts';
import type { HookEvent, HookState, ModeName, SeenEvent } from './types.ts';
import type { Hook } from './types.ts';
import { errText, isObj, isV3, nowMs, realSleep, round3, safeJson, stepMs, turnDeg } from './util.ts';
import type { Page } from './wrap.ts';

/** One state() read: the probe's drawn count n, when it was read (page time) and the state as plain JSON. */
export interface Read {
  n: number;
  t: number;
  s: HookState;
}

export interface FramePress {
  fromRest: boolean;
  queuedAt: number; // page time
  /** Sends the press. `moving` is true when it waited 2 s for a frame at rest and goes anyway. */
  send(n: number, moving: boolean, read: Read | null): void;
}

type ReadWaiter = { fn: (r: Read | null) => void; timer: ReturnType<typeof setTimeout> | null };
type EventWaiter = { pred: (e: HookEvent) => boolean; from: number; fn: (ev: SeenEvent | null) => void; timer: ReturnType<typeof setTimeout> | null };

export interface RuntimeOptions {
  mode: ModeName;
  page: Page;
  poster: Poster;
  log: (level: string, msg: unknown) => void;
}

/** The run clock for real time: page time and setTimeout. */
export class RealClock implements Clock {
  readonly stepped = false;
  now(): number {
    return nowMs();
  }
  sleep(ms: number): Promise<void> {
    return realSleep(ms);
  }
}

export class Runtime {
  readonly mode: ModeName;
  readonly page: Page;
  readonly poster: Poster;
  private logFn: (level: string, msg: unknown) => void;
  hook: Hook | null = null;
  clock: Clock & { stepped: boolean } = new RealClock();

  /** drawn() calls in this page. */
  n = 0;
  /** The page time of the last drawn() call. */
  lastDrawnAt = -Infinity;
  /** The rAF time (page ms) of the last drawn frame that had one: drawn(rafAt) gives no time before it. */
  private lastRaf = -Infinity;
  /** drawn(rafAt) calls whose time the probe took (a worker's frame), and those it didn't (§5.1, gap 14). */
  rafAtUsed = 0;
  rafAtIgnored = 0;
  /** Called with each drawn frame's n, rAF time (or null) and call time (the builder check's frames). */
  frameListeners: ((n: number, raf: number | null, call: number) => void)[] = [];
  private ring = new Float64Array(FRAME_RING * 3);
  private ringLen = 0;
  private framesPostedAt = nowMs();
  private framesTimer: ReturnType<typeof setInterval> | null = null;

  read: Read | null = null;
  prev: Read | null = null;
  private lastReadAt = -Infinity;
  private lastDrainAt = -Infinity;
  private readQueuedFor = -1;
  private coreText: string | null = null;
  private coreObj: unknown = null;
  reads = 0;

  /** Post state lines (check, capture, and measure's post walk). */
  postStates: boolean;
  /** While above 0, read every drawn frame even in measure. */
  forceReads = 0;
  /** Thresholds for a frame at rest: g10_move_m and g10_turn_deg, from kit data. */
  rest = { move_m: 0.001, turn_deg: 0.5 };

  events: SeenEvent[] = [];
  eventCount = 0;
  private eventWaiters: EventWaiter[] = [];
  private readWaiters: ReadWaiter[] = [];
  private drawnWaiters: ReadWaiter[] = [];
  readListeners: ((r: Read) => void)[] = [];
  eventListeners: ((ev: SeenEvent) => void)[] = [];

  private presses: FramePress[] = [];
  private pressChannel = new MessageChannel();
  private pressQueued = false;
  private pressFrame = 0;

  private logged = new Map<string, number>();

  constructor(opts: RuntimeOptions) {
    this.mode = opts.mode;
    this.page = opts.page;
    this.poster = opts.poster;
    this.logFn = opts.log;
    this.postStates = opts.mode !== 'measure';
    this.pressChannel.port1.onmessage = () => this.runPresses();
    // frames go out every 10 s even when the build draws nothing for a while
    this.framesTimer = setInterval(() => {
      if (nowMs() - this.framesPostedAt >= FRAMES_POST_MS) this.postFrames();
    }, FRAMES_POST_MS);
  }

  /** A probe note, at most LOG_EVERY_KIND times per kind in a page. */
  note(kind: string, msg: unknown, level = 'probe'): void {
    const k = (this.logged.get(kind) ?? 0) + 1;
    this.logged.set(kind, k);
    if (k <= LOG_EVERY_KIND) this.logFn(level, k === LOG_EVERY_KIND ? { kind, msg, last_of_kind: true } : { kind, msg });
  }

  // ---- drawn() --------------------------------------------------------------------------------------------

  /**
   * What window.__m1probe.drawn(rafAt?) does while a route is set (§5.1). The frame's time is the rAF timestamp of the
   * callback it runs in. A build that draws in a worker (its canvas transferred, so the page's path is worker) calls
   * drawn(performance.timeOrigin + ts) on the main thread for each frame, ts being the worker's own rAF timestamp:
   * outside a main-thread rAF callback, and only then, that time is the frame's, when it is a finite time no later than
   * now and no earlier than the last drawn frame's (gap 14; review finding, 2026-11-05). Every other rafAt is ignored,
   * so a main-thread build can't name its own frame times.
   */
  drawn(rafAt?: unknown): void {
    const callTs = nowMs();
    let raf = this.page.rafTs();
    if (rafAt !== undefined) {
      const t = typeof rafAt === 'number' ? rafAt - performance.timeOrigin : Number.NaN;
      if (raf === null && this.page.path() === 'worker' && Number.isFinite(t) && t <= callTs + 0.001 && t >= this.lastRaf) {
        raf = Math.min(t, callTs);
        this.rafAtUsed++;
      } else {
        this.rafAtIgnored++;
        this.note('drawn-raf-at-ignored', { given: typeof rafAt === 'number' ? round3(rafAt) : typeof rafAt, in_raf: raf !== null, path: this.page.path(), last_raf: Number.isFinite(this.lastRaf) ? round3(this.lastRaf) : null, call: round3(callTs) });
      }
    }
    if (raf !== null && raf > this.lastRaf) this.lastRaf = raf;
    const n = ++this.n;
    for (const fn of this.frameListeners) {
      try {
        fn(n, raf, callTs);
      } catch {
        /* the probe's own listener */
      }
    }
    this.lastDrawnAt = callTs;
    const i = (this.ringLen % FRAME_RING) * 3;
    this.ring[i] = n;
    this.ring[i + 1] = raf === null ? Number.NaN : raf;
    this.ring[i + 2] = callTs;
    this.ringLen++;
    if (this.ringLen >= FRAME_RING || callTs - this.framesPostedAt >= FRAMES_POST_MS) this.postFrames();
    const wantRead =
      this.hook !== null &&
      (this.mode !== 'measure' ||
        this.forceReads > 0 ||
        callTs - this.lastReadAt >= MEASURE_READ_MS ||
        callTs - this.lastDrainAt >= MEASURE_DRAIN_MS ||
        this.presses.length > 0);
    if (wantRead && this.readQueuedFor !== n) {
      this.readQueuedFor = n;
      queueMicrotask(() => this.afterDrawn(n, callTs, true));
    } else if (this.drawnWaiters.length) {
      queueMicrotask(() => this.afterDrawn(n, callTs, false));
    }
    if (this.presses.length) {
      this.pressFrame = n;
      if (!this.pressQueued) {
        this.pressQueued = true;
        this.pressChannel.port2.postMessage(0);
      }
    }
  }

  private afterDrawn(n: number, callTs: number, doRead: boolean): void {
    let r: Read | null = null;
    if (doRead) {
      const measureRead = this.mode !== 'measure' || this.forceReads > 0 || callTs - this.lastReadAt >= MEASURE_READ_MS || this.presses.length > 0;
      if (measureRead) r = this.readState(n);
      const drain = this.mode !== 'measure' || callTs - this.lastDrainAt >= MEASURE_DRAIN_MS;
      if (drain) this.drain();
    }
    for (const w of this.drawnWaiters.splice(0)) {
      if (w.timer) clearTimeout(w.timer);
      w.fn(r ?? (this.read && this.read.n === n ? this.read : null));
    }
  }

  /** Reads state() now, for drawn frame n. Posts it when state lines are on. */
  readState(n: number): Read | null {
    const hook = this.hook;
    if (!hook) return null;
    const t = nowMs();
    this.lastReadAt = t;
    let s: unknown;
    try {
      s = hook.state();
    } catch (err) {
      this.note('state-threw', errText(err), 'error');
      return null;
    }
    if (!isObj(s)) {
      this.note('state-not-object', typeof s, 'error');
      return null;
    }
    let coreText: string | null;
    try {
      coreText = safeJson((s as Record<string, unknown>).roost_core);
    } catch {
      coreText = null;
    }
    const coreChanged = coreText !== this.coreText;
    const rest = { ...(s as Record<string, unknown>), roost_core: undefined };
    const restText = safeJson(rest);
    if (restText === null) {
      this.note('state-not-json', 'state() is not JSON', 'error');
      return null;
    }
    if (coreChanged) {
      this.coreText = coreText;
      try {
        this.coreObj = coreText === null ? null : JSON.parse(coreText);
      } catch {
        this.coreObj = null;
      }
    }
    let parsed: HookState;
    try {
      parsed = JSON.parse(restText) as HookState;
    } catch {
      return null;
    }
    parsed.roost_core = this.coreObj;
    if (this.postStates) {
      const sText = coreChanged && coreText !== null ? `${restText.slice(0, -1)}${restText.length > 2 ? ',' : ''}"roost_core":${coreText}}` : restText;
      this.poster.raw('state', `{"n":${n},"t":${round3(t)},"s":${sText}}`);
    }
    const r: Read = { n, t, s: parsed };
    this.prev = this.read;
    this.read = r;
    this.reads++;
    for (const w of this.readWaiters.splice(0)) {
      if (w.timer) clearTimeout(w.timer);
      w.fn(r);
    }
    for (const fn of this.readListeners) {
      try {
        fn(r);
      } catch (err) {
        this.note('read-listener', errText(err));
      }
    }
    return r;
  }

  /** Takes every entry out of __m1.events (splice(0, n)) and posts them on stream events. */
  drain(): number {
    const hook = this.hook;
    if (!hook) return 0;
    this.lastDrainAt = nowMs();
    let list: unknown;
    try {
      list = hook.events;
    } catch (err) {
      this.note('events-threw', errText(err), 'error');
      return 0;
    }
    if (!Array.isArray(list)) {
      this.note('events-not-array', typeof list, 'error');
      return 0;
    }
    if (!list.length) return 0;
    let taken: unknown[];
    try {
      taken = list.splice(0, list.length);
    } catch (err) {
      this.note('events-splice', errText(err), 'error');
      return 0;
    }
    const t = this.clock.now();
    for (const raw of taken) {
      const text = safeJson(raw) ?? '{"unserializable":true}';
      this.poster.raw('events', text);
      let e: HookEvent;
      try {
        const v = JSON.parse(text);
        e = isObj(v) && typeof v.type === 'string' ? (v as HookEvent) : { type: '(malformed)', value: v };
      } catch {
        e = { type: '(malformed)' };
      }
      const ev: SeenEvent = { e, idx: this.eventCount++, n: this.n, t };
      this.events.push(ev);
      for (const fn of this.eventListeners) {
        try {
          fn(ev);
        } catch (err) {
          this.note('event-listener', errText(err));
        }
      }
      for (let i = this.eventWaiters.length - 1; i >= 0; i--) {
        const w = this.eventWaiters[i];
        if (ev.idx >= w.from && w.pred(e)) {
          this.eventWaiters.splice(i, 1);
          if (w.timer) clearTimeout(w.timer);
          w.fn(ev);
        }
      }
    }
    if (this.events.length > EVENT_HISTORY) this.events.splice(0, this.events.length - EVENT_HISTORY);
    return taken.length;
  }

  /** Posts the frames ring on stream frames: [n, raf_ts | null, call_ts]. */
  postFrames(): void {
    const count = Math.min(this.ringLen, FRAME_RING);
    const start = this.ringLen - count;
    for (let k = start; k < this.ringLen; k++) {
      const i = (k % FRAME_RING) * 3;
      const raf = this.ring[i + 1];
      this.poster.raw('frames', `[${this.ring[i]},${Number.isNaN(raf) ? 'null' : round3(raf)},${round3(this.ring[i + 2])}]`);
    }
    this.ringLen = 0;
    this.framesPostedAt = nowMs();
  }

  stop(): void {
    if (this.framesTimer) clearInterval(this.framesTimer);
    this.framesTimer = null;
    this.postFrames();
  }

  // ---- waits ----------------------------------------------------------------------------------------------

  /** The next state read (any drawn frame that is read), or null after realMs of page time. */
  nextRead(realMs = 60_000): Promise<Read | null> {
    return new Promise((resolve) => {
      const w: ReadWaiter = { fn: resolve, timer: null };
      w.timer = setTimeout(() => {
        const i = this.readWaiters.indexOf(w);
        if (i >= 0) this.readWaiters.splice(i, 1);
        resolve(null);
      }, realMs);
      this.readWaiters.push(w);
    });
  }

  /** The next drawn frame, with its read if it was read; null after realMs of page time. */
  nextDrawn(realMs = 60_000): Promise<Read | null> {
    return new Promise((resolve) => {
      const w: ReadWaiter = { fn: resolve, timer: null };
      w.timer = setTimeout(() => {
        const i = this.drawnWaiters.indexOf(w);
        if (i >= 0) this.drawnWaiters.splice(i, 1);
        resolve(null);
      }, realMs);
      this.drawnWaiters.push(w);
    });
  }

  /**
   * The first event matching pred among those drained from index `from` on (already drained ones count), or
   * null after realMs of page time.
   */
  waitEvent(pred: (e: HookEvent) => boolean, from: number, realMs: number): Promise<SeenEvent | null> {
    for (const ev of this.events) if (ev.idx >= from && pred(ev.e)) return Promise.resolve(ev);
    return new Promise((resolve) => {
      const w: EventWaiter = { pred, from, fn: resolve, timer: null };
      w.timer = setTimeout(() => {
        const i = this.eventWaiters.indexOf(w);
        if (i >= 0) this.eventWaiters.splice(i, 1);
        resolve(null);
      }, realMs);
      this.eventWaiters.push(w);
    });
  }

  /** Events drained from index `from` on that match pred. */
  eventsSince(from: number, pred: (e: HookEvent) => boolean = () => true): SeenEvent[] {
    return this.events.filter((ev) => ev.idx >= from && pred(ev.e));
  }

  // ---- presses right after a frame (§5.5) ----------------------------------------------------------------

  /** Queues a press for the task right after the next drawn frame's read; resolves once it is sent. */
  afterFrame(fromRest: boolean, send: (n: number, moving: boolean, read: Read | null) => void): Promise<number> {
    return new Promise((resolve) => {
      this.presses.push({
        fromRest,
        queuedAt: nowMs(),
        send: (n, moving, read) => {
          send(n, moving, read);
          resolve(n);
        },
      });
    });
  }

  /** Drops the presses still queued (their waits never resolve; the caller has given up on them). */
  cancelPresses(): void {
    this.presses.splice(0);
  }

  /** Whether drawn frame n was at rest against the frame before: moved ≤ g10_move_m, turned ≤ g10_turn_deg. */
  atRest(): boolean {
    const a = this.prev;
    const b = this.read;
    if (!a || !b || b.n !== this.pressFrame || a.n !== b.n - 1) return false;
    const pa = a.s?.player?.position;
    const pb = b.s?.player?.position;
    if (!isV3(pa) || !isV3(pb)) return false;
    const moved = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const fa = a.s.player.facing;
    const fb = b.s.player.facing;
    if (typeof fa !== 'number' || typeof fb !== 'number') return false;
    return moved <= this.rest.move_m && turnDeg(fa, fb) <= this.rest.turn_deg;
  }

  private runPresses(): void {
    this.pressQueued = false;
    const n = this.pressFrame;
    const read = this.read && this.read.n === n ? this.read : null;
    const keep: FramePress[] = [];
    const due = this.presses.splice(0);
    let sentOne = false;
    for (const p of due) {
      if (sentOne) {
        keep.push(p); // one press per frame: the next waits for the next frame
        continue;
      }
      if (!p.fromRest || this.atRest()) {
        p.send(n, false, read);
        sentOne = true;
      } else if (nowMs() - p.queuedAt >= FROM_REST_WAIT_MS) {
        p.send(n, true, read);
        sentOne = true;
      } else keep.push(p);
    }
    this.presses.unshift(...keep);
  }
}

/**
 * The stepped clock (§5.8): the probe pauses the piece and moves it on one frame at a time, so every wait,
 * hold and timer of a stepped sequence runs on piece time. Frame k moves the piece on by stepMs(k) (17, 16,
 * 17, … at 60 a second). Before it, every timer due by the frame's piece time fires and the route's inputs
 * for it are applied; after it, the probe waits for drawn(), reads state, and hands the frame to `onFrame`
 * (the capture's driver message).
 */
export class StepClock {
  readonly stepped = true;
  private rt: Runtime;
  private fps: number;
  private k = 0;
  piece = 0; // piece time of the frame being made or last made, ms
  private timers: { at: number; fn: () => void }[] = [];
  private running = false;
  private stopped = false;
  private stopFns: (() => void)[] = [];
  onFrame: ((r: Read | null, k: number, piece: number) => Promise<void>) | null = null;
  beforeStep: ((piece: number, k: number) => void) | null = null;
  failure: string | null = null;
  frames = 0;

  constructor(rt: Runtime, fps: number) {
    this.rt = rt;
    this.fps = fps;
  }

  now(): number {
    return this.piece;
  }

  sleep(ms: number): Promise<void> {
    const at = this.piece + Math.max(0, ms);
    return new Promise((resolve) => {
      this.timers.push({ at, fn: resolve });
    });
  }

  /** Restarts the frame count for a new part (each part's piece time starts again at 0 after its setup). */
  restart(): void {
    for (const t of this.timers) t.at -= this.piece; // a pending wait keeps what it has left
    this.k = 0;
    this.piece = 0;
  }

  private async fireDue(): Promise<void> {
    for (let round = 0; round < 50; round++) {
      const due = this.timers.filter((t) => t.at <= this.piece);
      if (!due.length) return;
      this.timers = this.timers.filter((t) => t.at > this.piece);
      due.sort((a, b) => a.at - b.at);
      for (const t of due) t.fn();
      await new Promise<void>((r) => setTimeout(r, 0)); // their continuations run, and may sleep again
    }
  }

  /** Makes one frame. Returns its read, or null when the step drew nothing in time. */
  async stepOnce(): Promise<Read | null> {
    const hook = this.rt.hook;
    if (!hook) return null;
    this.k++;
    const ms = stepMs(this.k, this.fps);
    this.piece += ms;
    await this.fireDue();
    if (this.beforeStep) this.beforeStep(this.piece, this.k);
    const drawn = this.rt.nextDrawn(STEP_DRAW_TIMEOUT_MS);
    const before = this.rt.n;
    try {
      hook.step(ms);
    } catch (err) {
      this.failure = `step() threw: ${errText(err)}`;
      return null;
    }
    const r = await drawn;
    if (this.rt.n === before) {
      this.failure = `step(${ms}) drew no frame within ${STEP_DRAW_TIMEOUT_MS} ms`;
      return null;
    }
    this.frames++;
    if (this.onFrame) await this.onFrame(r, this.k, this.piece);
    await new Promise<void>((res) => setTimeout(res, 0)); // the bot and the route react before the next step
    return r;
  }

  /** Runs frames until stop(). Resolves when stopped; a step that draws nothing ends it with a failure. */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (!this.stopped) {
        const r = await this.stepOnce();
        if (this.failure) break;
        void r;
      }
    } finally {
      this.running = false;
      for (const f of this.stopFns.splice(0)) f();
    }
  }

  stop(): Promise<void> {
    this.stopped = true;
    if (!this.running) return Promise.resolve();
    return new Promise((r) => this.stopFns.push(r));
  }

  get isRunning(): boolean {
    return this.running && !this.stopped;
  }
}
