/**
 * Public types for the game clock. Every time is game time in milliseconds unless its name says real.
 */
import type { Easing, EasingName } from "./easing.ts";

/**
 * What a rewind does to a scheduled thing.
 * - "replay" (default): it goes back with the clock. Made after the rewind's target, it is
 *   dropped (whatever made it makes it again on the way forward); made at or before it, it is
 *   put back exactly as it was there, even if it had finished or been cancelled since, so its
 *   later events play again.
 * - "cancel": any rewind ends it (reason "rewound"), and nothing brings it back.
 */
export type RewindPolicy = "replay" | "cancel";

export type ItemKind = "timer" | "repeat" | "wait" | "tween" | "clip" | "sequence";

/** pending: nothing has fired yet; running: some events have fired; then done, cancelled, or dropped by a rewind. */
export type ItemState = "pending" | "running" | "done" | "cancelled" | "dropped";

/**
 * A point on the clock's timeline: a game time and how far into that instant. Happenings
 * (things made, events fired, cancels) are numbered in order, and a mark sits just after
 * happening `seq`. `clock.mark()` gives the current one; every handle's `mark` is the moment
 * just after it was made.
 */
export interface ClockMark {
  readonly time: number;
  readonly seq: number;
}

/** Passed to every timer, repeat, sequence call and start/end callback. */
export interface FireInfo {
  /** Game time the event was due; equal to `clock.now` while the callback runs. */
  readonly due: number;
  /** True while the clock fast-forwards through a seek: keep state right, skip sounds. */
  readonly seeking: boolean;
}

export interface RepeatInfo extends FireInfo {
  /** Which call this is, from 1. After a rewind the count goes back with the clock. */
  readonly count: number;
}

export interface ScheduleOptions {
  /** Shown by `clock.pending()` and traces, for debugging, bots and the x-ray. */
  readonly label?: string;
  /** Default "replay". */
  readonly onRewind?: RewindPolicy;
}

export interface RepeatOptions extends ScheduleOptions {
  /** Stop after this many calls (a whole number >= 1; default Infinity: until cancelled). */
  readonly times?: number;
  /** Game ms before the first call (default: the interval, like setInterval). */
  readonly delay?: number;
}

/** Structural match for AbortSignal, so the clock needs no DOM or Node types. */
export interface CancelSignal {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

export interface WaitOptions extends ScheduleOptions {
  /** Aborting it cancels the wait, which then rejects with ClockCancelledError (reason "aborted"). */
  readonly signal?: CancelSignal;
}

export interface CancelOptions {
  /**
   * Default false: the cancel is on the timeline, so a rewind to before it brings the item back
   * (and a replayed callback that cancelled it cancels it again). True: gone for good; no rewind
   * brings it back. Use it when what the item drives is destroyed. Also works on a finished item.
   */
  readonly forever?: boolean;
}

/** Returned by everything the clock schedules. */
export interface Handle {
  readonly id: number;
  readonly kind: ItemKind;
  readonly label: string | undefined;
  /** Game time it was made. */
  readonly born: number;
  /** The moment just after it was made: `clock.rewindTo(handle)` goes back there. */
  readonly mark: ClockMark;
  readonly state: ItemState;
  /** True while it has events still to fire and is not cancelled or dropped. */
  readonly active: boolean;
  /** Game time of its next event; Infinity when none is left. */
  readonly next: number;
  cancel(options?: CancelOptions): void;
}

/** Why a tween's onUpdate ran. "rewind" also covers a tween put back to before its start (it gets its `from`). */
export type TweenCause = "start" | "frame" | "end" | "seek" | "rewind";

export interface TweenUpdateInfo {
  /** Game time the value belongs to. */
  readonly time: number;
  /** 0 to 1, before easing. */
  readonly progress: number;
  readonly cause: TweenCause;
}

export interface TweenSpec {
  /** Game ms from start to end; 0 jumps straight to `to`. */
  readonly duration: number;
  /** Default 0. */
  readonly from?: number;
  /** Default 1. */
  readonly to?: number;
  /** Game ms before it starts (default 0). In a sequence, counted from the step's place. */
  readonly delay?: number;
  /** An easing function or a name from `easings` (default "linear"). */
  readonly ease?: Easing | EasingName;
  readonly onStart?: (info: FireInfo) => void;
  /** Gets the value for game time `info.time`: a tween's value is a pure function of game time. */
  readonly onUpdate: (value: number, info: TweenUpdateInfo) => void;
  readonly onComplete?: (info: FireInfo) => void;
}

export interface TweenHandle extends Handle {
  readonly start: number;
  readonly end: number;
  /** Its value at the clock's current time. */
  value(): number;
  /** Resolves with the end time when this run completes; rejects with ClockCancelledError if it stops early. */
  readonly done: Promise<number>;
}

/** Why a clip was told to go silent. */
export type ClipStopReason = "ended" | "paused" | "speed" | "seek" | "rewind" | "cancelled";

/**
 * A stretch of game time that a piece of media (a voice line, music) plays along with. The clock
 * calls `play` whenever the media should be heard from a given offset (it starts, the clock resumes,
 * a jump lands inside it, the speed changes) and `stop` whenever it should go silent. The clock
 * calls these at the end of each step or jump, with the offset for the clock's time then.
 */
export interface ClipSpec {
  /** Game ms the clip lasts on the timeline (the media's length). */
  readonly duration: number;
  /** Game ms before it starts (default 0). In a sequence, counted from the step's place. */
  readonly delay?: number;
  /** Start, or jump, playing from `offsetMs` into the media at `rate` (the clock's speed). May come while already playing. */
  readonly play: (offsetMs: number, rate: number) => void;
  /** Go silent. Comes only after a play. */
  readonly stop: (reason: ClipStopReason) => void;
  readonly onStart?: (info: FireInfo) => void;
  readonly onEnd?: (info: FireInfo) => void;
}

export interface ClipHandle extends Handle {
  readonly start: number;
  readonly end: number;
  /** True between a play call and the next stop call. */
  readonly playing: boolean;
  /** Where in the media the clock is now, from 0 to the duration. */
  offset(): number;
  /** Resolves with the end time when this run completes; rejects with ClockCancelledError if it stops early. */
  readonly done: Promise<number>;
}

/** One step of a sequence. Durations are fixed, so a sequence can be seeked and rewound exactly. */
export type Step =
  | { readonly wait: number }
  | { readonly call: (info: FireInfo) => void }
  | { readonly tween: TweenSpec }
  | { readonly clip: ClipSpec }
  | { readonly serial: readonly Step[] }
  | { readonly parallel: readonly Step[] };

export interface SequenceOptions extends ScheduleOptions {
  /** Game ms before the first step (default 0). */
  readonly delay?: number;
  readonly onComplete?: (info: FireInfo) => void;
}

export interface SequenceHandle extends Handle {
  readonly start: number;
  readonly end: number;
  readonly duration: number;
  /** Resolves with the end time when this run completes; rejects with ClockCancelledError if it stops early. */
  readonly done: Promise<number>;
}

/** One entry of `clock.pending()`. */
export interface PendingItem {
  readonly id: number;
  readonly kind: ItemKind;
  readonly label: string | undefined;
  readonly next: number;
  readonly born: number;
}

export interface JumpEvent {
  readonly from: number;
  readonly to: number;
}

/** A backward jump. */
export interface RewindEvent extends JumpEvent {
  /**
   * The exact moment rewound to. A game that keeps its own state restores it to here: what it
   * noted with `clock.mark()` later than this (see `compareMarks`) is undone; the rest stays.
   */
  readonly mark: ClockMark;
}

/** Names of the events a scheduled item fires, as `fired` reports them. */
export type FiredEventName = "timer" | "repeat" | "wait" | "call" | "start" | "end" | "done";

/** Everything the clock tells its listeners. */
export interface ClockEvents {
  /** The clock went from running to paused. */
  paused: { readonly now: number; readonly reason: string };
  /** The last pause reason was lifted. */
  resumed: { readonly now: number; readonly reason: string };
  speed: { readonly now: number; readonly from: number; readonly to: number };
  /** Before a forward jump runs its events (now === from): stop sounds that would play over the skip. */
  seeking: JumpEvent;
  /** After a forward jump (now === to): re-sync voice and animation to `to`. */
  seeked: JumpEvent;
  /**
   * During a backward jump: the clock is at `to` and its schedule is back as it was there, but
   * running tweens have not re-applied their values yet. Restore your own state for `to` here.
   */
  rewinding: RewindEvent;
  /** After a backward jump: re-sync voice and animation to `to`. */
  rewound: RewindEvent;
  /** Ordinary time passed (a step or advance, not a jump). `dt` is game ms, `realDt` real ms. */
  tick: { readonly now: number; readonly dt: number; readonly realDt: number };
  /** A scheduled item's event ran, after its callbacks. For traces, bots and the x-ray. */
  fired: {
    readonly now: number;
    readonly id: number;
    readonly kind: ItemKind;
    readonly label: string | undefined;
    readonly event: FiredEventName;
    readonly seeking: boolean;
  };
}

export type ClockEventName = keyof ClockEvents;
export type ClockListener<K extends ClockEventName> = (event: ClockEvents[K]) => void;

export interface ClockOptions {
  /** Game time to start at (default 0). */
  readonly start?: number;
  /** Starting speed (default 1). */
  readonly speed?: number;
  /** Start paused, with pause reason "default" (default false). */
  readonly paused?: boolean;
  /**
   * Game ms of the past kept for rewinds (default 300000, five minutes; Infinity keeps all).
   * Rewinding further back throws RangeError. What finished longer ago is let go, so its
   * callbacks can be garbage-collected.
   */
  readonly history?: number;
  /** Most events allowed at one game time in one call before the clock reports ClockLoopError (default 10000). */
  readonly maxEventsPerInstant?: number;
  /** Where errors thrown by callbacks, listeners and clip sinks go. By default the public call that ran them rethrows. */
  readonly onError?: (error: unknown) => void;
}
