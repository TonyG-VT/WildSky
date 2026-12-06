/**
 * Spans: stretches of game time with a start and an end event. A tween's value is a pure
 * function of game time, so any jump just asks it for the value at the new time. A clip
 * follows a piece of media: the clock tells its sink when to play from which offset and
 * when to go silent.
 */
import { checkDuration, checkFunction } from "./checks.ts";
import { resolveEasing, type Easing } from "./easing.ts";
import { Item, type Host } from "./items.ts";
import { Outcome } from "./outcome.ts";
import type { ClipSpec, FiredEventName, FireInfo, RewindPolicy, TweenCause, TweenSpec } from "./types.ts";

export function checkTweenSpec(spec: TweenSpec, where = "tween"): void {
  if (typeof spec !== "object" || spec === null) throw new TypeError(`${where} needs a spec object`);
  checkDuration(spec.duration, `${where} duration`);
  checkDuration(spec.delay ?? 0, `${where} delay`);
  for (const key of ["from", "to"] as const) {
    const v = spec[key];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v))) throw new RangeError(`${where} ${key} must be a finite number`);
  }
  resolveEasing(spec.ease);
  checkFunction(spec.onUpdate, `${where} onUpdate`);
}

export function checkClipSpec(spec: ClipSpec, where = "clip"): void {
  if (typeof spec !== "object" || spec === null) throw new TypeError(`${where} needs a spec object`);
  checkDuration(spec.duration, `${where} duration`);
  checkDuration(spec.delay ?? 0, `${where} delay`);
  checkFunction(spec.play, `${where} play`);
  checkFunction(spec.stop, `${where} stop`);
}

export abstract class Span {
  readonly owner: Item;
  readonly start: number;
  readonly end: number;
  /** Clock-wide creation order: among spans starting together, the later-made one is applied last. */
  readonly serial: number;
  protected readonly host: Host;
  /** Its start event has fired (and, for `ended`, its end event). */
  started = false;
  ended = false;
  /** Indices of its start and end events in its owner's event list. */
  startIndex = 0;
  endIndex = 1;

  constructor(owner: Item, start: number, end: number, serial: number, host: Host) {
    this.owner = owner;
    this.start = start;
    this.end = end;
    this.serial = serial;
    this.host = host;
  }

  abstract begin(due: number): void;
  abstract finish(due: number): void;
}

export class TweenSpan extends Span {
  readonly spec: TweenSpec;
  readonly from: number;
  readonly to: number;
  private readonly ease: Easing;

  constructor(owner: Item, start: number, end: number, serial: number, host: Host, spec: TweenSpec) {
    super(owner, start, end, serial, host);
    this.spec = spec;
    this.from = spec.from ?? 0;
    this.to = spec.to ?? 1;
    this.ease = resolveEasing(spec.ease);
  }

  progressAt(time: number): number {
    if (time >= this.end) return 1;
    if (time <= this.start) return 0;
    return (time - this.start) / (this.end - this.start);
  }

  valueAt(time: number): number {
    const p = this.progressAt(time);
    if (p >= 1) return this.to;
    if (p <= 0) return this.from;
    return this.from + (this.to - this.from) * this.ease(p);
  }

  /** Calls onUpdate with the value for `time`. */
  apply(time: number, cause: TweenCause): void {
    const value = this.valueAt(time);
    const progress = this.progressAt(time);
    this.host.guard(() => this.spec.onUpdate(value, { time, progress, cause }));
  }

  /** A rewind put it back to before its start: it shows its `from` value again. */
  unapply(time: number): void {
    const value = this.from;
    this.host.guard(() => this.spec.onUpdate(value, { time, progress: 0, cause: "rewind" }));
  }

  begin(due: number): void {
    this.started = true;
    this.host.spanStarted(this);
    const onStart = this.spec.onStart;
    if (onStart !== undefined) {
      const info: FireInfo = { due, seeking: this.host.seeking };
      this.host.guard(() => onStart(info));
    }
    this.apply(due, "start");
  }

  finish(): void {
    this.ended = true;
    this.host.spanEnded(this);
    this.apply(this.end, "end");
    const onComplete = this.spec.onComplete;
    if (onComplete !== undefined) {
      const info: FireInfo = { due: this.end, seeking: this.host.seeking };
      this.host.guard(() => onComplete(info));
    }
  }
}

export class ClipSpan extends Span {
  readonly spec: ClipSpec;
  /** Between a play call and the next stop call. */
  playing = false;

  constructor(owner: Item, start: number, end: number, serial: number, host: Host, spec: ClipSpec) {
    super(owner, start, end, serial, host);
    this.spec = spec;
  }

  /** Where in the media game time `time` falls, from 0 to the duration. */
  offsetAt(time: number): number {
    return Math.min(Math.max(time - this.start, 0), this.end - this.start);
  }

  begin(due: number): void {
    this.started = true;
    this.host.spanStarted(this);
    const onStart = this.spec.onStart;
    if (onStart !== undefined) {
      const info: FireInfo = { due, seeking: this.host.seeking };
      this.host.guard(() => onStart(info));
    }
  }

  finish(): void {
    this.ended = true;
    this.host.spanEnded(this);
    const onEnd = this.spec.onEnd;
    if (onEnd !== undefined) {
      const info: FireInfo = { due: this.end, seeking: this.host.seeking };
      this.host.guard(() => onEnd(info));
    }
  }
}

/** An item that is one span: a start event and an end event. */
abstract class SpanItem<S extends Span> extends Item {
  abstract readonly span: S;
  private spanList: readonly Span[] = [];

  get count(): number {
    return 2;
  }

  timeOf(i: number): number {
    return i === 0 ? this.span.start : this.span.end;
  }

  indexAtOrAfter(t: number): number {
    if (t <= this.span.start) return 0;
    return t <= this.span.end ? 1 : 2;
  }

  protected run(i: number, due: number): FiredEventName {
    if (i === 0) {
      this.span.begin(due);
      return "start";
    }
    this.span.finish(due);
    this.outcome?.resolve(this.span.end);
    return "end";
  }

  protected override sync(): void {
    this.span.started = this.cursor > 0;
    this.span.ended = this.cursor > 1;
  }

  override spans(): readonly Span[] {
    if (this.spanList.length === 0) this.spanList = Object.freeze([this.span]);
    return this.spanList;
  }
}

/** `clock.tween()`. */
export class TweenItem extends SpanItem<TweenSpan> {
  readonly span: TweenSpan;

  constructor(host: Host, spec: TweenSpec, start: number, label: string | undefined, policy: RewindPolicy) {
    super(host, "tween", label, policy);
    this.span = new TweenSpan(this, start, start + spec.duration, host.nextId(), host, spec);
    this.outcome = new Outcome();
    this.arm();
  }
}

/** `clock.clip()`. */
export class ClipItem extends SpanItem<ClipSpan> {
  readonly span: ClipSpan;

  constructor(host: Host, spec: ClipSpec, start: number, label: string | undefined, policy: RewindPolicy) {
    super(host, "clip", label, policy);
    this.span = new ClipSpan(this, start, start + spec.duration, host.nextId(), host, spec);
    this.outcome = new Outcome();
    this.arm();
  }
}
