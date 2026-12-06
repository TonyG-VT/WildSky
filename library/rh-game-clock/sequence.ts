/**
 * Sequences: steps with fixed durations, laid out once as events at absolute game times.
 * Because every event's time is known up front, a sequence can be fast-forwarded, rewound
 * and replayed exactly.
 */
import { checkDuration, checkFunction } from "./checks.ts";
import { Item, type Host } from "./items.ts";
import { Outcome } from "./outcome.ts";
import { checkClipSpec, checkTweenSpec, ClipSpan, TweenSpan, type Span } from "./spans.ts";
import type { FiredEventName, FireInfo, RewindPolicy, Step } from "./types.ts";

type SeqEvent =
  | { readonly kind: "call"; readonly time: number; readonly order: number; readonly fn: (info: FireInfo) => void }
  | { readonly kind: "start" | "end"; readonly time: number; readonly order: number; readonly span: Span }
  | { readonly kind: "done"; readonly time: number; readonly order: number };

interface Layout {
  readonly events: SeqEvent[];
  readonly spans: Span[];
  order: number;
}

const STEP_KEYS = ["wait", "call", "tween", "clip", "serial", "parallel"] as const;
type StepKey = (typeof STEP_KEYS)[number];

function stepKey(step: Step): StepKey {
  if (typeof step !== "object" || step === null) throw new TypeError("a sequence step must be an object");
  const keys = STEP_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(step, k));
  if (keys.length !== 1) {
    throw new TypeError(`a sequence step needs exactly one of ${STEP_KEYS.join(", ")}; got ${JSON.stringify(Object.keys(step))}`);
  }
  return keys[0] as StepKey;
}

/** Checks every step (and nested step) before the sequence is made, so a bad one changes nothing. */
export function checkSteps(steps: readonly Step[]): void {
  if (!Array.isArray(steps)) throw new TypeError("sequence steps must be an array");
  for (const step of steps) {
    const key = stepKey(step);
    if (key === "wait" && "wait" in step) checkDuration(step.wait, "sequence wait");
    else if (key === "call" && "call" in step) checkFunction(step.call, "sequence call");
    else if (key === "tween" && "tween" in step) checkTweenSpec(step.tween, "sequence tween");
    else if (key === "clip" && "clip" in step) checkClipSpec(step.clip, "sequence clip");
    else if (key === "serial" && "serial" in step) checkSteps(step.serial);
    else if (key === "parallel" && "parallel" in step) {
      if (!Array.isArray(step.parallel)) throw new TypeError("parallel steps must be an array");
      checkSteps(step.parallel);
    }
  }
}

/** At the same time: lower `order` (layout order) first; within one span, start before end; the sequence's done last. */
const PHASE = { call: 0, start: 0, end: 1, done: 2 } as const;

function compareEvents(a: SeqEvent, b: SeqEvent): number {
  if (a.time !== b.time) return a.time - b.time;
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  return PHASE[a.kind] - PHASE[b.kind];
}

export class SequenceItem extends Item {
  private readonly onComplete: ((info: FireInfo) => void) | undefined;
  readonly start: number;
  readonly end: number;
  private readonly events: readonly SeqEvent[];
  private readonly spanList: readonly Span[];

  constructor(
    host: Host,
    steps: readonly Step[],
    start: number,
    onComplete: ((info: FireInfo) => void) | undefined,
    label: string | undefined,
    policy: RewindPolicy,
  ) {
    super(host, "sequence", label, policy);
    this.onComplete = onComplete;
    const layout: Layout = { events: [], spans: [], order: 0 };
    this.start = start;
    this.end = this.layOut(steps, start, layout);
    layout.events.push({ kind: "done", time: this.end, order: Number.POSITIVE_INFINITY });
    layout.events.sort(compareEvents);
    layout.events.forEach((event, i) => {
      if (event.kind === "start") event.span.startIndex = i;
      else if (event.kind === "end") event.span.endIndex = i;
    });
    this.events = layout.events;
    this.spanList = Object.freeze(layout.spans);
    this.outcome = new Outcome();
    this.arm();
  }

  get duration(): number {
    return this.end - this.start;
  }

  get count(): number {
    return this.events.length;
  }

  timeOf(i: number): number {
    return (this.events[i] as SeqEvent).time;
  }

  indexAtOrAfter(t: number): number {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.events[mid] as SeqEvent).time < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  override spans(): readonly Span[] {
    return this.spanList;
  }

  protected run(i: number, due: number): FiredEventName {
    const event = this.events[i] as SeqEvent;
    switch (event.kind) {
      case "call": {
        const info: FireInfo = { due, seeking: this.host.seeking };
        this.host.guard(() => event.fn(info));
        return "call";
      }
      case "start":
        event.span.begin(due);
        return "start";
      case "end":
        event.span.finish(due);
        return "end";
      case "done": {
        const onComplete = this.onComplete;
        if (onComplete !== undefined) {
          const info: FireInfo = { due, seeking: this.host.seeking };
          this.host.guard(() => onComplete(info));
        }
        this.outcome?.resolve(this.end);
        return "done";
      }
    }
  }

  protected override sync(): void {
    for (const span of this.spanList) {
      span.started = span.startIndex < this.cursor;
      span.ended = span.endIndex < this.cursor;
    }
  }

  /** Lays steps out one after another from `at`; returns when they end. */
  private layOut(steps: readonly Step[], at: number, layout: Layout): number {
    if (!Array.isArray(steps)) throw new TypeError("sequence steps must be an array");
    let t = at;
    for (const step of steps) t = this.layOutOne(step, t, layout);
    return t;
  }

  private layOutOne(step: Step, at: number, layout: Layout): number {
    const key = stepKey(step);
    if (key === "wait" && "wait" in step) {
      checkDuration(step.wait, "sequence wait");
      return at + step.wait;
    }
    if (key === "call" && "call" in step) {
      checkFunction(step.call, "sequence call");
      layout.events.push({ kind: "call", time: at, order: layout.order++, fn: step.call });
      return at;
    }
    if (key === "tween" && "tween" in step) {
      const spec = step.tween;
      checkTweenSpec(spec, "sequence tween");
      const start = at + (spec.delay ?? 0);
      const span = new TweenSpan(this, start, start + spec.duration, this.host.nextId(), this.host, spec);
      return this.addSpan(span, layout);
    }
    if (key === "clip" && "clip" in step) {
      const spec = step.clip;
      checkClipSpec(spec, "sequence clip");
      const start = at + (spec.delay ?? 0);
      const span = new ClipSpan(this, start, start + spec.duration, this.host.nextId(), this.host, spec);
      return this.addSpan(span, layout);
    }
    if (key === "serial" && "serial" in step) return this.layOut(step.serial, at, layout);
    if (key === "parallel" && "parallel" in step) {
      if (!Array.isArray(step.parallel)) throw new TypeError("parallel steps must be an array");
      let end = at;
      for (const child of step.parallel) end = Math.max(end, this.layOutOne(child, at, layout));
      return end;
    }
    throw new TypeError(`bad sequence step: ${key}`);
  }

  private addSpan(span: Span, layout: Layout): number {
    const order = layout.order++;
    layout.spans.push(span);
    layout.events.push({ kind: "start", time: span.start, order, span });
    layout.events.push({ kind: "end", time: span.end, order, span });
    return span.end;
  }
}
