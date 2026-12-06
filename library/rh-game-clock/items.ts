/**
 * What the clock schedules. Every item is a fixed list of events at game times (one for a
 * timer, a series for a repeat, start and end for a tween or clip, a laid-out list for a
 * sequence). The item knows how many of them have fired (`cursor`) and the happening number
 * each fired at, so the clock can put it back to any earlier moment exactly.
 */
import type { CancelReason } from "./errors.ts";
import { Outcome } from "./outcome.ts";
import type { Span } from "./spans.ts";
import type { FiredEventName, FireInfo, ItemKind, RepeatInfo, RewindPolicy } from "./types.ts";

/** The part of the clock that items and spans see. */
export interface Host {
  readonly now: number;
  readonly seeking: boolean;
  /** The earliest game time a rewind may still go back to. */
  readonly earliest: number;
  /** A clock-wide counter for ids and span order. */
  nextId(): number;
  /** Numbers a happening (made, fired, cancelled). */
  nextSeq(): number;
  /** Runs user code; an error is reported to the clock instead of breaking the item. */
  guard(fn: () => void): void;
  spanStarted(span: Span): void;
  spanEnded(span: Span): void;
}

export type Status = "live" | "done" | "cancelled" | "dropped";

const NO_SPANS: readonly Span[] = Object.freeze([]);

export abstract class Item {
  protected readonly host: Host;
  readonly kind: ItemKind;
  readonly label: string | undefined;
  readonly policy: RewindPolicy;
  readonly id: number;
  /** Game time and happening number when it was made. */
  readonly born: number;
  readonly bornSeq: number;
  status: Status = "live";
  /** Events fired so far; event `cursor` is the next one. */
  cursor = 0;
  /** Game time of event `cursor`, or Infinity when none is left (or it is not live). */
  next = Number.POSITIVE_INFINITY;
  /** Changes whenever `next` or `status` changes, so stale heap entries can be skipped. */
  gen = 0;
  /** Where it ended (finished or cancelled), for the history's order. */
  endTime = Number.NaN;
  endSeq = Number.NaN;
  cancelReason: CancelReason | undefined;
  /** Cancelled for good, or let go: never restored. */
  forever = false;
  /** The current run's result, for items with a `done` promise. */
  outcome: Outcome | undefined;
  /** Happening numbers of fired events, for events from index `seqBase` on. */
  private seqs: number[] = [];
  private seqBase = 0;

  protected constructor(
    host: Host,
    kind: ItemKind,
    label: string | undefined,
    policy: RewindPolicy,
  ) {
    this.host = host;
    this.kind = kind;
    this.label = label;
    this.policy = policy;
    this.id = host.nextId();
    this.born = host.now;
    this.bornSeq = host.nextSeq();
  }

  /** How many events it has (Infinity for an endless repeat); always at least 1. */
  abstract get count(): number;
  /** Game time of event `i`; non-decreasing in `i`. */
  abstract timeOf(i: number): number;
  /** The first event index whose time is >= t (`count` if none). */
  abstract indexAtOrAfter(t: number): number;
  /** Runs event `i`, due at `due` (=== host.now). */
  protected abstract run(i: number, due: number): FiredEventName;
  /** Brings internal flags in line with `cursor` after a restore. */
  protected sync(): void {}

  spans(): readonly Span[] {
    return NO_SPANS;
  }

  /** Subclasses call this once their event times are set. */
  protected arm(): void {
    this.next = this.timeOf(0);
    this.gen += 1;
  }

  /** Fires event `cursor` (the clock has set its time to `next`). */
  fire(): FiredEventName {
    const i = this.cursor;
    const due = this.next;
    const seq = this.host.nextSeq();
    this.seqs.push(seq);
    this.cursor = i + 1;
    this.gen += 1;
    if (this.cursor >= this.count) {
      this.status = "done";
      this.next = Number.POSITIVE_INFINITY;
      this.endTime = due;
      this.endSeq = seq;
    } else {
      this.next = this.timeOf(this.cursor);
    }
    return this.run(i, due);
  }

  private seqAt(i: number): number {
    return this.seqs[i - this.seqBase] ?? Number.NEGATIVE_INFINITY;
  }

  /**
   * Puts the item back as it was at the moment (t, s): events before t, and events at t that
   * fired at or before happening s, stay fired; every later one is pending again.
   */
  restoreTo(t: number, s: number): void {
    let c = Math.min(this.indexAtOrAfter(t), this.cursor);
    while (c < this.cursor && this.timeOf(c) === t && this.seqAt(c) <= s) c += 1;
    this.cursor = c;
    this.seqs.length = Math.max(0, c - this.seqBase);
    this.gen += 1;
    if (c < this.count) {
      this.status = "live";
      this.next = this.timeOf(c);
      this.endTime = Number.NaN;
      this.endSeq = Number.NaN;
      this.cancelReason = undefined;
    } else {
      this.status = "done";
      this.next = Number.POSITIVE_INFINITY;
    }
    this.sync();
  }

  /** Forgets the happening numbers of events before `time` (nothing can rewind there any more). */
  protected pruneSeqsBefore(time: number): void {
    const k = Math.min(this.indexAtOrAfter(time), this.cursor);
    const drop = k - this.seqBase;
    if (drop <= 0) return;
    this.seqs.splice(0, drop);
    this.seqBase = k;
  }
}

/** `at()` and `after()`: one event, then done. */
export class TimerItem extends Item {
  private readonly due: number;
  private readonly callback: (info: FireInfo) => void;

  constructor(
    host: Host,
    due: number,
    callback: (info: FireInfo) => void,
    label: string | undefined,
    policy: RewindPolicy,
  ) {
    super(host, "timer", label, policy);
    this.due = due;
    this.callback = callback;
    this.arm();
  }

  get count(): number {
    return 1;
  }

  timeOf(): number {
    return this.due;
  }

  indexAtOrAfter(t: number): number {
    return this.due >= t ? 0 : 1;
  }

  protected run(_i: number, due: number): FiredEventName {
    const info: FireInfo = { due, seeking: this.host.seeking };
    this.host.guard(() => this.callback(info));
    return "timer";
  }
}

/** `wait()` and `waitUntil()`: one event that resolves a promise. A settled promise cannot be undone, so waits are never restored. */
export class WaitItem extends Item {
  private readonly due: number;

  constructor(
    host: Host,
    due: number,
    label: string | undefined,
    policy: RewindPolicy,
  ) {
    super(host, "wait", label, policy);
    this.due = due;
    this.outcome = new Outcome();
    this.arm();
  }

  get count(): number {
    return 1;
  }

  timeOf(): number {
    return this.due;
  }

  indexAtOrAfter(t: number): number {
    return this.due >= t ? 0 : 1;
  }

  protected run(_i: number, due: number): FiredEventName {
    this.outcome?.resolve(due);
    return "wait";
  }
}

/** `every()`: calls at origin, origin + interval, origin + 2 * interval, ... */
export class RepeatItem extends Item {
  private readonly origin: number;
  private readonly interval: number;
  private readonly times: number;
  private readonly callback: (info: RepeatInfo) => void;

  constructor(
    host: Host,
    origin: number,
    interval: number,
    times: number,
    callback: (info: RepeatInfo) => void,
    label: string | undefined,
    policy: RewindPolicy,
  ) {
    super(host, "repeat", label, policy);
    this.origin = origin;
    this.interval = interval;
    this.times = times;
    this.callback = callback;
    this.arm();
  }

  get count(): number {
    return this.times;
  }

  /** Always this formula (never a running sum), so every caller gets the same float. */
  timeOf(i: number): number {
    return this.origin + i * this.interval;
  }

  indexAtOrAfter(t: number): number {
    if (t <= this.origin) return 0;
    let k = Math.ceil((t - this.origin) / this.interval);
    while (k > 0 && this.timeOf(k - 1) >= t) k -= 1;
    while (this.timeOf(k) < t) k += 1;
    return Math.min(k, this.times);
  }

  protected run(i: number, due: number): FiredEventName {
    const info: RepeatInfo = { due, seeking: this.host.seeking, count: i + 1 };
    this.host.guard(() => this.callback(info));
    if (i % 512 === 511) this.pruneSeqsBefore(this.host.earliest);
    return "repeat";
  }
}
