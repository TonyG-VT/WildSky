/**
 * The game clock: the one source of game time for animation, voice and replays.
 *
 * - Game time moves only through `step()`/`advance()` (ordinary time: real time scaled by
 *   speed, stopped by pause), `seek()` forward (a skip: events run flagged `seeking`) and
 *   rewinds. Nothing here reads wall time; `driver.ts` feeds real time in, from
 *   requestAnimationFrame in a browser or by hand in Node.
 * - Everything scheduled is pinned to game time. Moving forward, due events fire in time
 *   order (ties in creation order) with `now` equal to each event's time, so results never
 *   depend on frame rate.
 * - A rewind puts the clock's schedule back exactly as it was at the target: things made after
 *   it are dropped (whatever made them makes them again on the way forward), things made before
 *   it get back every event after it, even if they had finished or been cancelled since, and
 *   tweens show their values for the target. Moving forward again replays the same events at
 *   the same times. Items made with `onRewind: "cancel"` just end.
 */
import { checkDuration, checkFunction, checkSpeed, checkTime } from "./checks.ts";
import { ClockCancelledError, ClockLoopError, type CancelReason } from "./errors.ts";
import { MinHeap } from "./heap.ts";
import { RepeatItem, TimerItem, WaitItem, type Host, type Item } from "./items.ts";
import { Outcome } from "./outcome.ts";
import { checkSteps, SequenceItem } from "./sequence.ts";
import { checkClipSpec, checkTweenSpec, ClipItem, ClipSpan, TweenItem, TweenSpan, type Span } from "./spans.ts";
import type {
  CancelOptions,
  ClipHandle,
  ClipSpec,
  ClipStopReason,
  ClockEventName,
  ClockEvents,
  ClockListener,
  ClockMark,
  ClockOptions,
  FireInfo,
  Handle,
  ItemState,
  PendingItem,
  RepeatInfo,
  RepeatOptions,
  RewindPolicy,
  ScheduleOptions,
  SequenceHandle,
  SequenceOptions,
  Step,
  TweenCause,
  TweenHandle,
  TweenSpec,
  WaitOptions,
} from "./types.ts";

/** Five minutes of game time. */
export const DEFAULT_HISTORY_MS = 300_000;

const EVENT_NAMES: readonly ClockEventName[] = ["paused", "resumed", "speed", "seeking", "seeked", "rewinding", "rewound", "tick", "fired"];

interface Entry {
  readonly t: number;
  readonly id: number;
  readonly gen: number;
  readonly item: Item;
}

const entryLess = (a: Entry, b: Entry): boolean => a.t < b.t || (a.t === b.t && a.id < b.id);

/** A jump target: a game time and a happening number (Infinity: the end of that instant). */
interface Target {
  readonly time: number;
  readonly seq: number;
}

/** A rewind that happened at happening `seq`, back to the moment (time, tseq). */
interface RewindRecord {
  readonly seq: number;
  readonly time: number;
  readonly tseq: number;
}

/** Is the moment (aTime, aSeq) later than (bTime, bSeq)? */
function later(aTime: number, aSeq: number, bTime: number, bSeq: number): boolean {
  return aTime > bTime || (aTime === bTime && aSeq > bSeq);
}

/** Orders two moments on the timeline: negative if `a` is earlier, positive if later, 0 if the same. */
export function compareMarks(a: ClockMark, b: ClockMark): number {
  if (a.time !== b.time) return a.time < b.time ? -1 : 1;
  if (a.seq === b.seq) return 0;
  return a.seq < b.seq ? -1 : 1;
}

function spanOrder(a: Span, b: Span): number {
  return a.start - b.start || a.serial - b.serial;
}

function stateOf(item: Item): ItemState {
  switch (item.status) {
    case "live":
      return item.cursor === 0 ? "pending" : "running";
    case "done":
      return "done";
    case "cancelled":
      return "cancelled";
    case "dropped":
      return "dropped";
  }
}

function checkPolicy(policy: RewindPolicy | undefined): RewindPolicy {
  if (policy === undefined) return "replay";
  if (policy !== "replay" && policy !== "cancel") throw new RangeError(`onRewind must be "replay" or "cancel", got ${String(policy)}`);
  return policy;
}

function checkLabel(label: string | undefined): string | undefined {
  if (label !== undefined && typeof label !== "string") throw new TypeError("label must be a string");
  return label;
}

export class GameClock {
  private time: number;
  private rate: number;
  private readonly pauses = new Set<string>();
  private isSeeking = false;
  private jumps = 0;
  private idCounter = 0;
  private seqCounter = 0;
  private earliestTime: number;
  private readonly historyMs: number;
  private readonly maxEventsPerInstant: number;
  private readonly onError: ((error: unknown) => void) | undefined;
  private readonly live = new Set<Item>();
  private readonly heap = new MinHeap<Entry>(entryLess);
  /** Finished or cancelled "replay" items a rewind may bring back, in the order they ended. */
  private readonly history: Item[] = [];
  /** Spans whose start has fired and end has not, in live items. */
  private readonly running = new Set<Span>();
  /** Clips whose sink was told to play and not yet to stop. */
  private readonly playing = new Set<ClipSpan>();
  private readonly listeners = new Map<ClockEventName, Set<(event: never) => void>>();
  private readonly handles = new WeakMap<object, Item>();
  private readonly jumpQueue: Target[] = [];
  /** Rewinds that may make a mark stale: targets rise from bottom to top. */
  private readonly rewinds: RewindRecord[] = [];
  /** Marks made before this happening are refused: a rewind since went back past them, to a time now forgotten. */
  private staleBefore = 0;
  private readonly errors: unknown[] = [];
  private depth = 0;
  private instant = Number.NaN;
  private instantCount = 0;
  private halted = false;
  private jumpKind: "none" | "seek" | "rewind" = "none";
  private rateChanged = false;
  private isDisposed = false;
  private readonly host: Host;

  constructor(options: ClockOptions = {}) {
    this.time = options.start ?? 0;
    checkTime(this.time, "start");
    this.rate = options.speed ?? 1;
    checkSpeed(this.rate);
    if (options.paused === true) this.pauses.add("default");
    this.historyMs = options.history ?? DEFAULT_HISTORY_MS;
    if (typeof this.historyMs !== "number" || Number.isNaN(this.historyMs) || this.historyMs < 0) {
      throw new RangeError(`history must be a number >= 0 (or Infinity), got ${String(this.historyMs)}`);
    }
    this.maxEventsPerInstant = options.maxEventsPerInstant ?? 10_000;
    if (!Number.isInteger(this.maxEventsPerInstant) || this.maxEventsPerInstant < 1) throw new RangeError("maxEventsPerInstant must be a whole number >= 1");
    if (options.onError !== undefined) checkFunction(options.onError, "onError");
    this.onError = options.onError;
    this.earliestTime = this.time;
    for (const name of EVENT_NAMES) this.listeners.set(name, new Set());
    const self = this;
    this.host = {
      get now() {
        return self.time;
      },
      get seeking() {
        return self.isSeeking;
      },
      get earliest() {
        return self.earliestTime;
      },
      nextId: () => ++self.idCounter,
      nextSeq: () => ++self.seqCounter,
      guard: (fn) => self.guard(fn),
      spanStarted: (span) => {
        if (span.owner.status === "live") self.running.add(span);
      },
      spanEnded: (span) => {
        self.running.delete(span);
      },
    };
  }

  // ---- state ---------------------------------------------------------------

  /** Current game time in ms. */
  get now(): number {
    return this.time;
  }

  /** Game ms per real ms. */
  get speed(): number {
    return this.rate;
  }

  get paused(): boolean {
    return this.pauses.size > 0;
  }

  /** Who is holding the clock paused (the default reason is "default"). */
  get pauseReasons(): readonly string[] {
    return [...this.pauses];
  }

  /** True while a forward seek is running its events. */
  get seeking(): boolean {
    return this.isSeeking;
  }

  /** Counts seeks and rewinds; async code can compare it before and after an await to notice a jump. */
  get epoch(): number {
    return this.jumps;
  }

  /** The earliest game time a rewind can still go back to. */
  get earliest(): number {
    return this.earliestTime;
  }

  get disposed(): boolean {
    return this.isDisposed;
  }

  /** The moment now, after everything that has happened so far; `rewindTo(mark)` comes back here exactly. */
  mark(): ClockMark {
    return Object.freeze({ time: this.time, seq: this.seqCounter });
  }

  // ---- pause, speed --------------------------------------------------------

  /** Pauses game time. Reasons stack: the clock runs again only when every reason is resumed. */
  pause(reason = "default"): void {
    if (typeof reason !== "string") throw new TypeError("pause reason must be a string");
    if (this.pauses.has(reason)) return;
    const wasPaused = this.paused;
    this.pauses.add(reason);
    if (!wasPaused) this.operation(() => this.emit("paused", { now: this.time, reason }));
  }

  resume(reason = "default"): void {
    if (typeof reason !== "string") throw new TypeError("pause reason must be a string");
    if (!this.pauses.delete(reason)) return;
    if (this.pauses.size === 0) this.operation(() => this.emit("resumed", { now: this.time, reason }));
  }

  /** Lifts every pause reason. */
  resumeAll(): void {
    if (this.pauses.size === 0) return;
    const last = [...this.pauses].pop() ?? "default";
    this.pauses.clear();
    this.operation(() => this.emit("resumed", { now: this.time, reason: last }));
  }

  /** Game ms per real ms: 2 runs twice as fast, 0 holds time still. */
  setSpeed(speed: number): void {
    checkSpeed(speed);
    if (speed === this.rate) return;
    const from = this.rate;
    this.rate = speed;
    this.operation(() => {
      this.rateChanged = true;
      this.emit("speed", { now: this.time, from, to: speed });
    });
  }

  // ---- ordinary time ---------------------------------------------------------

  /**
   * Real time passes by `realMs`: game time moves by realMs * speed unless paused, and due
   * events fire in order, each at its own time. `step(0)` runs what is due now. This is how
   * the driver, tests and bots move the clock.
   */
  step(realMs: number): void {
    checkDuration(realMs, "realMs");
    this.refuseInside("step");
    if (this.isDisposed) return;
    this.operation(() => this.flow(realMs, undefined));
  }

  /** Lets `gameMs` of game time pass as ordinary time (not a seek), whatever the speed. Does nothing while paused. */
  advance(gameMs: number): void {
    checkDuration(gameMs, "gameMs");
    this.advanceTo(this.time + gameMs);
  }

  /** Lets game time run on to `t` as ordinary time (not a seek). Does nothing while paused. */
  advanceTo(t: number): void {
    checkTime(t, "time");
    if (t < this.time) throw new RangeError(`advanceTo(${t}) is in the past (now ${this.time}); use seek() to go back`);
    this.refuseInside("advanceTo");
    if (this.isDisposed) return;
    this.operation(() => this.flow(undefined, t));
  }

  // ---- jumps -----------------------------------------------------------------

  /**
   * Jumps game time to `t`. Forward runs every event on the way, in order, with `seeking` true.
   * Back is a rewind to the end of instant `t`: everything that happened at `t` stays done.
   * Works while paused. Called from a callback or listener, it happens right after that
   * callback returns, and the step that ran it stops there.
   */
  seek(t: number): void {
    checkTime(t, "seek time");
    if (this.isDisposed) return;
    if (t < this.time && t < this.earliestTime) throw this.horizonError(t);
    if (this.depth > 0 && t === this.time && this.jumpQueue.length === 0) return;
    this.requestJump({ time: t, seq: Number.POSITIVE_INFINITY });
  }

  /** Jumps forward by `ms` (a seek). */
  skip(ms: number): void {
    checkDuration(ms, "skip");
    this.seek(this.time + ms);
  }

  /** Jumps back by `ms`. */
  rewind(ms: number): void {
    checkDuration(ms, "rewind");
    this.seek(this.time - ms);
  }

  /**
   * Rewinds to a mark (`clock.mark()`), or to just after a handle's item was made, so that
   * item plays again from its first event. Throws RangeError for a mark in the future, before
   * `earliest`, or made stale by a rewind that went back past it since.
   *
   * A mark taken inside a callback (or the handle of an item made inside one) lands in the
   * middle of that callback: the callback does not run again, so whatever it did after that
   * point is not redone. Marks taken between frames and items made by game code are clean.
   */
  rewindTo(target: ClockMark | { readonly mark: ClockMark }): void {
    if (typeof target !== "object" || target === null) throw new TypeError("rewindTo needs a mark or a handle");
    const item = this.handles.get(target);
    const mark = "mark" in target ? target.mark : target;
    if (typeof mark !== "object" || mark === null) throw new TypeError("rewindTo needs a mark or a handle");
    checkTime(mark.time, "mark time");
    if (typeof mark.seq !== "number" || Number.isNaN(mark.seq)) throw new TypeError("mark seq must be a number");
    if (this.isDisposed) return;
    if (item !== undefined && item.status === "dropped") throw new RangeError(`item ${item.label === undefined ? item.id : `"${item.label}"`} was dropped by a rewind; its moment is gone`);
    const problem = this.markProblem(mark);
    if (problem !== undefined) throw problem;
    this.requestJump({ time: mark.time, seq: mark.seq });
  }

  // ---- scheduling ------------------------------------------------------------

  /** Calls `callback` at game time `t` (now, if `t` has passed). */
  at(t: number, callback: (info: FireInfo) => void, options: ScheduleOptions = {}): Handle {
    checkTime(t, "time");
    checkFunction(callback, "callback");
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    this.refuseDisposed();
    const item = this.add(new TimerItem(this.host, Math.max(t, this.time), callback, label, policy));
    return this.handle<Handle>(item);
  }

  /** Calls `callback` after `ms` of game time. */
  after(ms: number, callback: (info: FireInfo) => void, options: ScheduleOptions = {}): Handle {
    checkDuration(ms, "delay");
    return this.at(this.time + ms, callback, options);
  }

  /** Calls `callback` every `ms` of game time, first after `delay` (default `ms`). */
  every(ms: number, callback: (info: RepeatInfo) => void, options: RepeatOptions = {}): Handle {
    checkTime(ms, "interval");
    if (!(ms > 0)) throw new RangeError("interval must be > 0");
    checkFunction(callback, "callback");
    const times = options.times ?? Number.POSITIVE_INFINITY;
    if (!(times === Number.POSITIVE_INFINITY || (Number.isInteger(times) && times >= 1))) throw new RangeError("times must be a whole number >= 1");
    const delay = options.delay ?? ms;
    checkDuration(delay, "delay");
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    this.refuseDisposed();
    const origin = this.time + delay;
    if (origin + ms === origin) throw new RangeError(`interval ${ms} is too small to tell apart at game time ${origin}`);
    const item = this.add(new RepeatItem(this.host, origin, ms, times, callback, label, policy));
    return this.handle<Handle>(item);
  }

  /** Resolves with the due time after `ms` of game time; rejects with ClockCancelledError if cancelled. */
  wait(ms: number, options: WaitOptions = {}): Promise<number> {
    checkDuration(ms, "wait");
    return this.waitUntil(this.time + ms, options);
  }

  /**
   * Resolves with `t` when game time reaches `t` (at once if it has). A rewind to before the
   * wait was made rejects it (reason "rewound"). For drift-free async chains, keep your own
   * time: `t = await clock.waitUntil(t + 350)`.
   */
  waitUntil(t: number, options: WaitOptions = {}): Promise<number> {
    checkTime(t, "time");
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    if (this.isDisposed) return Promise.reject(new ClockCancelledError("disposed", label));
    const signal = options.signal;
    if (signal?.aborted === true) return Promise.reject(new ClockCancelledError("aborted", label));
    if (t <= this.time) return Promise.resolve(t);
    const item = this.add(new WaitItem(this.host, t, label, policy));
    const promise = (item.outcome as Outcome).promise;
    if (signal !== undefined) {
      const onAbort = (): void => this.operation(() => this.cancelItem(item, "aborted", true));
      signal.addEventListener("abort", onAbort);
      const cleanup = (): void => signal.removeEventListener("abort", onAbort);
      promise.then(cleanup, cleanup);
    }
    return promise;
  }

  /** Tweens a number on game time; `onUpdate` gets its value at every step, seek and rewind while it runs. */
  tween(spec: TweenSpec, options: ScheduleOptions = {}): TweenHandle {
    checkTweenSpec(spec);
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    this.refuseDisposed();
    const item = this.add(new TweenItem(this.host, spec, this.time + (spec.delay ?? 0), label, policy));
    const span = item.span;
    return this.handle<TweenHandle>(item, {
      start: { value: span.start, enumerable: true },
      end: { value: span.end, enumerable: true },
      value: { value: () => span.valueAt(this.time) },
      done: { get: () => (item.outcome as Outcome).promise },
    });
  }

  /** A stretch of game time that media plays along with; see ClipSpec. */
  clip(spec: ClipSpec, options: ScheduleOptions = {}): ClipHandle {
    checkClipSpec(spec);
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    this.refuseDisposed();
    const item = this.add(new ClipItem(this.host, spec, this.time + (spec.delay ?? 0), label, policy));
    const span = item.span;
    return this.handle<ClipHandle>(item, {
      start: { value: span.start, enumerable: true },
      end: { value: span.end, enumerable: true },
      playing: { get: () => span.playing, enumerable: true },
      offset: { value: () => span.offsetAt(this.time) },
      done: { get: () => (item.outcome as Outcome).promise },
    });
  }

  /** Runs steps with fixed durations on game time. */
  sequence(steps: readonly Step[], options: SequenceOptions = {}): SequenceHandle {
    const delay = options.delay ?? 0;
    checkDuration(delay, "sequence delay");
    if (options.onComplete !== undefined) checkFunction(options.onComplete, "onComplete");
    const label = checkLabel(options.label);
    const policy = checkPolicy(options.onRewind);
    checkSteps(steps);
    this.refuseDisposed();
    const item = new SequenceItem(this.host, steps, this.time + delay, options.onComplete, label, policy);
    this.add(item);
    return this.handle<SequenceHandle>(item, {
      start: { value: item.start, enumerable: true },
      end: { value: item.end, enumerable: true },
      duration: { value: item.duration, enumerable: true },
      done: { get: () => (item.outcome as Outcome).promise },
    });
  }

  // ---- listeners and inspection ----------------------------------------------

  /** Listens for a clock event; returns a function that stops listening. */
  on<K extends ClockEventName>(name: K, listener: ClockListener<K>): () => void {
    const set = this.listeners.get(name);
    if (set === undefined) throw new RangeError(`unknown clock event "${String(name)}"`);
    checkFunction(listener, "listener");
    set.add(listener as (event: never) => void);
    return () => this.off(name, listener);
  }

  off<K extends ClockEventName>(name: K, listener: ClockListener<K>): void {
    this.listeners.get(name)?.delete(listener as (event: never) => void);
  }

  /** Game time of the next event, or Infinity. */
  nextEventTime(): number {
    return this.peekLive()?.t ?? Number.POSITIVE_INFINITY;
  }

  /** Everything still scheduled, soonest first. */
  pending(): PendingItem[] {
    return [...this.live]
      .filter((item) => item.next !== Number.POSITIVE_INFINITY)
      .sort((a, b) => a.next - b.next || a.id - b.id)
      .map((item) => ({ id: item.id, kind: item.kind, label: item.label, next: item.next, born: item.born }));
  }

  /**
   * Cancels everything scheduled, on the timeline: a rewind to before now brings it back. With
   * `forever`, nothing scheduled or finished so far comes back on any rewind (a clean slate).
   */
  cancelAll(options: CancelOptions = {}): void {
    const forever = options.forever === true;
    if (this.isDisposed) return;
    this.operation(() => {
      for (const item of [...this.live]) this.cancelItem(item, "cancelled", forever);
      if (forever) this.forgetHistory();
    });
  }

  /**
   * Lets go of the past before `before` (default now): rewinding there is refused afterwards,
   * and what finished earlier can be garbage-collected. The `history` option does this by itself.
   */
  forget(before: number = this.time): void {
    checkTime(before, "before");
    const h = Math.min(before, this.time);
    if (!(h > this.earliestTime)) return;
    this.earliestTime = h;
    let k = 0;
    while (k < this.history.length && (this.history[k] as Item).endTime < h) k += 1;
    if (k > 0) this.history.splice(0, k);
    // A rewind to a time now out of reach only still says that every mark made before it is stale.
    const stack = this.rewinds;
    let r = 0;
    while (r < stack.length && (stack[r] as RewindRecord).time < h) r += 1;
    if (r > 0) {
      this.staleBefore = Math.max(this.staleBefore, (stack[r - 1] as RewindRecord).seq);
      stack.splice(0, r);
    }
  }

  /** Cancels everything for good (waits reject with reason "disposed"), drops all listeners and refuses new work. */
  dispose(): void {
    if (this.isDisposed) return;
    this.operation(() => {
      for (const item of [...this.live]) this.cancelItem(item, "disposed", true);
      this.forgetHistory();
      this.halted = true;
    });
    this.isDisposed = true;
    for (const set of this.listeners.values()) set.clear();
    this.running.clear();
    this.playing.clear();
    this.heap.reset([]);
    this.rewinds.length = 0;
  }

  // ---- internals: items ------------------------------------------------------

  private refuseInside(name: string): void {
    if (this.depth > 0) throw new Error(`${name}() cannot run inside a clock callback or listener; use seek() or schedule it`);
  }

  private refuseDisposed(): void {
    if (this.isDisposed) throw new Error("the clock is disposed");
  }

  private horizonError(t: number): RangeError {
    return new RangeError(`cannot rewind to ${t}: the clock keeps history back to ${this.earliestTime} (see the history option)`);
  }

  private add<T extends Item>(item: T): T {
    this.live.add(item);
    this.pushEntry(item);
    return item;
  }

  private handle<H extends Handle>(item: Item, extra: PropertyDescriptorMap = {}): H {
    const clock = this;
    const handle = {} as H;
    Object.defineProperties(handle, {
      id: { value: item.id, enumerable: true },
      kind: { value: item.kind, enumerable: true },
      label: { value: item.label, enumerable: true },
      born: { value: item.born, enumerable: true },
      mark: { value: Object.freeze({ time: item.born, seq: item.bornSeq }), enumerable: true },
      state: { get: () => stateOf(item), enumerable: true },
      active: { get: () => item.status === "live", enumerable: true },
      next: { get: () => (item.status === "live" ? item.next : Number.POSITIVE_INFINITY), enumerable: true },
      cancel: { value: (options: CancelOptions = {}) => clock.cancelFromHandle(item, options) },
      ...extra,
    });
    Object.freeze(handle);
    this.handles.set(handle, item);
    return handle;
  }

  private cancelFromHandle(item: Item, options: CancelOptions): void {
    if (typeof options !== "object" || options === null) throw new TypeError("cancel options must be an object");
    if (this.isDisposed) return;
    const forever = options.forever === true;
    this.operation(() => this.cancelItem(item, "cancelled", forever));
  }

  private pushEntry(item: Item): void {
    if (item.status === "live" && item.next !== Number.POSITIVE_INFINITY) this.heap.push({ t: item.next, id: item.id, gen: item.gen, item });
  }

  private peekLive(): Entry | undefined {
    for (;;) {
      const top = this.heap.peek();
      if (top === undefined) return undefined;
      if (top.item.status === "live" && top.gen === top.item.gen) return top;
      this.heap.pop();
    }
  }

  /** A finished or cancelled item goes to the history if a rewind may bring it back. */
  private retire(item: Item): void {
    for (const span of item.spans()) this.running.delete(span);
    if (item.policy === "replay" && item.kind !== "wait" && !item.forever && !this.isDisposed) this.pushHistory(item);
  }

  /**
   * Files an ended item in the history in timeline order of its end. An item that finished
   * reaches here after its callback ran, so things its callback ended may already be filed
   * after it; it goes in before them.
   */
  private pushHistory(item: Item): void {
    const history = this.history;
    let i = history.length;
    while (i > 0) {
      const prev = history[i - 1] as Item;
      if (!later(prev.endTime, prev.endSeq, item.endTime, item.endSeq)) break;
      i -= 1;
    }
    if (i === history.length) history.push(item);
    else history.splice(i, 0, item);
  }

  private forgetHistory(): void {
    for (const item of this.history) item.forever = true;
    this.history.length = 0;
  }

  private cancelItem(item: Item, reason: CancelReason, forever: boolean): void {
    if (item.status !== "live") {
      // A finished or cancelled item can still be let go for good, so no rewind brings it back.
      if (forever && !item.forever) {
        item.forever = true;
        const at = this.history.indexOf(item);
        if (at >= 0) this.history.splice(at, 1);
      }
      return;
    }
    const seq = this.host.nextSeq();
    item.status = "cancelled";
    item.cancelReason = reason;
    item.next = Number.POSITIVE_INFINITY;
    item.gen += 1;
    item.endTime = this.time;
    item.endSeq = seq;
    item.forever = forever || item.policy === "cancel" || item.kind === "wait";
    this.live.delete(item);
    for (const span of item.spans()) {
      this.running.delete(span);
      if (span instanceof ClipSpan && span.playing) this.stopClip(span, reason === "rewound" ? "rewind" : "cancelled");
    }
    item.outcome?.reject(new ClockCancelledError(reason, item.label));
    if (!item.forever) this.pushHistory(item);
  }

  /** A rewind went back to before this live item was made. */
  private dropItem(item: Item, unapply: TweenSpan[]): void {
    for (const span of item.spans()) {
      if (span instanceof TweenSpan && span.started) unapply.push(span);
      this.running.delete(span);
    }
    item.status = "dropped";
    item.next = Number.POSITIVE_INFINITY;
    item.gen += 1;
    this.live.delete(item);
    item.outcome?.reject(new ClockCancelledError("rewound", item.label));
  }

  /** Puts an item back as it was at (t, s); tweens it moves back to before their start show `from` again. */
  private restoreItem(item: Item, t: number, s: number, unapply: TweenSpan[]): void {
    const spans = item.spans();
    const wasStarted = spans.map((span) => span.started);
    item.restoreTo(t, s);
    spans.forEach((span, i) => {
      if (span instanceof TweenSpan && wasStarted[i] === true && !span.started) unapply.push(span);
    });
  }

  // ---- internals: moving time ------------------------------------------------

  private requestJump(target: Target): void {
    if (this.depth > 0) {
      this.jumpQueue.push(target);
      return;
    }
    this.operation(() => this.runJump(target));
  }

  private runJump(target: Target): void {
    if (target.seq === Number.POSITIVE_INFINITY) {
      if (target.time > this.time) this.jumpForward(target.time);
      else if (target.time < this.time) {
        if (target.time < this.earliestTime) this.report(this.horizonError(target.time));
        else this.jumpBack(target.time, target.seq);
      }
      return;
    }
    const problem = this.markProblem(target);
    if (problem !== undefined) {
      this.report(problem);
      return;
    }
    if (later(this.time, this.seqCounter, target.time, target.seq)) this.jumpBack(target.time, target.seq);
  }

  /** Why a mark cannot be rewound to, if it cannot. */
  private markProblem(mark: ClockMark): RangeError | undefined {
    if (mark.seq > this.seqCounter) return new RangeError("that mark is in the future");
    if (mark.seq < this.staleBefore) {
      return mark.time < this.earliestTime ? this.horizonError(mark.time) : new RangeError("that mark is stale: a rewind since went back past it");
    }
    // Stale if a rewind made after the mark went back to before it.
    const stack = this.rewinds;
    let lo = 0;
    let hi = stack.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((stack[mid] as RewindRecord).seq <= mark.seq) lo = mid + 1;
      else hi = mid;
    }
    const first = stack[lo];
    if (first !== undefined && later(mark.time, mark.seq, first.time, first.tseq)) {
      return new RangeError("that mark is stale: a rewind since went back past it");
    }
    // Not stale, yet after now: a made-up mark.
    if (later(mark.time, mark.seq, this.time, this.seqCounter)) return new RangeError("that mark is in the future");
    if (mark.time < this.earliestTime) return this.horizonError(mark.time);
    return undefined;
  }

  private noteRewind(t: number, s: number): void {
    const record: RewindRecord = { seq: this.host.nextSeq(), time: t, tseq: s };
    const stack = this.rewinds;
    for (;;) {
      const top = stack[stack.length - 1];
      if (top === undefined || later(t, s, top.time, top.tseq)) break;
      stack.pop();
    }
    stack.push(record);
  }

  /** Fires the heap's top entry at its time. Returns false if the loop guard stopped it. */
  private fireTop(entry: Entry): boolean {
    if (entry.t !== this.instant) {
      this.instant = entry.t;
      this.instantCount = 0;
    }
    this.instantCount += 1;
    if (this.instantCount > this.maxEventsPerInstant) {
      this.report(new ClockLoopError(`more than ${this.maxEventsPerInstant} events at game time ${entry.t}: something reschedules itself with no delay`));
      this.halted = true;
      return false;
    }
    this.heap.pop();
    const item = entry.item;
    if (entry.t > this.time) this.time = entry.t;
    const event = item.fire();
    if (item.status === "live") this.pushEntry(item);
    else if (item.status === "done") {
      this.live.delete(item);
      this.retire(item);
    }
    if ((this.listeners.get("fired")?.size ?? 0) > 0) {
      this.emit("fired", { now: entry.t, id: item.id, kind: item.kind, label: item.label, event, seeking: this.isSeeking });
    }
    return true;
  }

  /** Ordinary time: by `realMs` of real time at the clock's speed, or to the game time `gameTarget`. */
  private flow(realMs: number | undefined, gameTarget: number | undefined): void {
    if (this.paused) return;
    const start = this.time;
    let segStart = start;
    let segRate = this.rate;
    let realLeft = realMs ?? 0;
    let target = gameTarget ?? start + realLeft * segRate;
    let interrupted = false;
    for (;;) {
      if (this.paused || this.halted || this.jumpQueue.length > 0) {
        interrupted = true;
        break;
      }
      if (gameTarget === undefined && this.rate !== segRate) {
        // A callback changed the speed: the real time left runs at the new speed.
        const used = segRate > 0 ? (this.time - segStart) / segRate : 0;
        realLeft = Math.max(0, realLeft - used);
        segStart = this.time;
        segRate = this.rate;
        target = this.time + realLeft * segRate;
      }
      const top = this.peekLive();
      if (top === undefined || top.t > target) break;
      if (!this.fireTop(top)) {
        interrupted = true;
        break;
      }
    }
    if (!interrupted && target > this.time) this.time = target;
    this.updateRunning("frame");
    const realDt = realMs ?? (this.rate > 0 ? (this.time - start) / this.rate : 0);
    this.emit("tick", { now: this.time, dt: this.time - start, realDt });
  }

  private jumpForward(t: number): void {
    const from = this.time;
    // Jumps already waiting run after this one; only one asked for during it stops it early.
    const waiting = this.jumpQueue.length;
    this.jumps += 1;
    this.jumpKind = "seek";
    this.emit("seeking", { from, to: t });
    this.isSeeking = true;
    let interrupted = false;
    try {
      for (;;) {
        if (this.halted || this.jumpQueue.length > waiting) {
          interrupted = true;
          break;
        }
        const top = this.peekLive();
        if (top === undefined || top.t > t) break;
        if (!this.fireTop(top)) {
          interrupted = true;
          break;
        }
      }
      if (!interrupted) this.time = t;
    } finally {
      this.isSeeking = false;
    }
    this.updateRunning("seek");
    this.emit("seeked", { from, to: this.time });
  }

  /** Rewinds to the moment (t, s). */
  private jumpBack(t: number, s: number): void {
    const from = this.time;
    // The end of instant t is just after the latest happening so far, which is a real mark.
    const mark: ClockMark = Object.freeze({ time: t, seq: s === Number.POSITIVE_INFINITY ? this.seqCounter : s });
    this.jumps += 1;
    this.jumpKind = "rewind";
    const unapply: TweenSpan[] = [];
    for (const item of [...this.live]) {
      if (item.policy === "cancel") this.cancelItem(item, "rewound", true);
      else if (later(item.born, item.bornSeq, t, s)) this.dropItem(item, unapply);
      else if (item.kind !== "wait") this.restoreItem(item, t, s, unapply);
      // A pending wait made before the target keeps its due time.
    }
    let k = this.history.length;
    while (k > 0) {
      const ended = this.history[k - 1] as Item;
      if (!later(ended.endTime, ended.endSeq, t, s)) break;
      k -= 1;
    }
    for (const item of this.history.splice(k)) {
      if (later(item.born, item.bornSeq, t, s)) {
        for (const span of item.spans()) if (span instanceof TweenSpan && span.started) unapply.push(span);
        item.status = "dropped";
        continue;
      }
      if (item.outcome?.settled === true) item.outcome = new Outcome();
      this.restoreItem(item, t, s, unapply);
      if (item.status === "live") this.live.add(item);
      else this.pushHistory(item);
    }
    this.time = t;
    this.instant = Number.NaN;
    this.instantCount = 0;
    this.heap.reset(
      [...this.live].filter((item) => item.next !== Number.POSITIVE_INFINITY).map((item) => ({ t: item.next, id: item.id, gen: item.gen, item })),
    );
    this.running.clear();
    for (const item of this.live) for (const span of item.spans()) if (span.started && !span.ended) this.running.add(span);
    this.noteRewind(t, s);
    // Latest-starting first, so a value several tweens write ends at the earliest one's `from`.
    unapply.sort((a, b) => spanOrder(b, a));
    for (const span of unapply) span.unapply(t);
    this.emit("rewinding", { from, to: t, mark });
    this.updateRunning("rewind");
    this.emit("rewound", { from, to: t, mark });
  }

  /** Applies every running tween's value for now, earliest-starting first, so later-starting ones win. */
  private updateRunning(cause: TweenCause): void {
    if (this.running.size === 0) return;
    const tweens: TweenSpan[] = [];
    for (const span of this.running) if (span instanceof TweenSpan) tweens.push(span);
    tweens.sort(spanOrder);
    for (const tween of tweens) {
      if (tween.owner.status === "live" && tween.started && !tween.ended) tween.apply(this.time, cause);
    }
  }

  // ---- internals: clips --------------------------------------------------------

  /** Tells each clip's sink to play or go silent to match the clock now. Runs at the end of every call that moves or changes time. */
  private reconcileClips(): void {
    const candidates = new Set<ClipSpan>(this.playing);
    for (const span of this.running) if (span instanceof ClipSpan) candidates.add(span);
    if (candidates.size === 0) return;
    const audible = !this.paused && this.rate > 0 && !this.isSeeking;
    const restart = this.jumpKind !== "none" || this.rateChanged;
    for (const clip of [...candidates].sort(spanOrder)) {
      const inside = clip.owner.status === "live" && clip.started && !clip.ended;
      if (inside && audible) {
        if (!clip.playing || restart) {
          clip.playing = true;
          this.playing.add(clip);
          const offset = clip.offsetAt(this.time);
          const rate = this.rate;
          this.guard(() => clip.spec.play(offset, rate));
        }
      } else if (clip.playing) {
        this.stopClip(clip, this.stopReason(clip));
      }
    }
  }

  private stopClip(clip: ClipSpan, reason: ClipStopReason): void {
    clip.playing = false;
    this.playing.delete(clip);
    this.guard(() => clip.spec.stop(reason));
  }

  private stopReason(clip: ClipSpan): ClipStopReason {
    const owner = clip.owner;
    if (owner.status === "dropped") return "rewind";
    if (owner.status === "cancelled") return owner.cancelReason === "rewound" ? "rewind" : "cancelled";
    if (this.jumpKind === "rewind") return "rewind";
    if (this.jumpKind === "seek") return "seek";
    if (clip.ended) return "ended";
    if (!clip.started) return "rewind";
    if (this.paused) return "paused";
    if (this.rate === 0) return "speed";
    return "seek";
  }

  // ---- internals: events, errors, operations -------------------------------------

  private emit<K extends ClockEventName>(name: K, event: ClockEvents[K]): void {
    const set = this.listeners.get(name);
    if (set === undefined || set.size === 0) return;
    for (const listener of [...set]) this.guard(() => (listener as ClockListener<K>)(event));
  }

  private report(error: unknown): void {
    if (this.onError !== undefined) {
      try {
        this.onError(error);
      } catch (inner) {
        this.errors.push(inner);
      }
    } else {
      this.errors.push(error);
    }
  }

  private guard(fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.report(error);
    }
  }

  /**
   * Runs a public call. Jumps asked for inside it run after it, in order; then clips are
   * matched to the clock and old history is let go. Errors from user code are rethrown at the
   * end (one as itself, several as an AggregateError) unless `onError` takes them.
   */
  private operation(fn: () => void): void {
    const outer = this.depth === 0;
    this.depth += 1;
    if (outer) {
      this.instant = Number.NaN;
      this.instantCount = 0;
    }
    let ok = false;
    try {
      fn();
      if (outer) {
        for (let round = 0; round < 100; round += 1) {
          while (this.jumpQueue.length > 0 && !this.halted) this.runJump(this.jumpQueue.shift() as Target);
          this.reconcileClips();
          if (this.jumpQueue.length === 0 || this.halted) break;
        }
        if (Number.isFinite(this.historyMs)) this.forget(this.time - this.historyMs);
      }
      ok = true;
    } finally {
      this.depth -= 1;
      if (outer) {
        this.jumpQueue.length = 0;
        this.jumpKind = "none";
        this.rateChanged = false;
        this.halted = false;
        const errors = this.errors.splice(0);
        if (ok && errors.length === 1) throw errors[0];
        if (ok && errors.length > 1) throw new AggregateError(errors, `${errors.length} errors in clock callbacks or listeners`);
      }
    }
  }
}
