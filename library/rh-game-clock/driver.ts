/**
 * The frame driver: feeds real time to a game clock once per frame. In a browser the frames
 * come from requestAnimationFrame; in Node, tests, bots and film recording they come from
 * `manualFrames()`, stepped by hand.
 *
 * This is the only file the timer lint allows to touch requestAnimationFrame, setTimeout or
 * setInterval: everything else schedules on the game clock.
 */
import type { GameClock } from "./clock.ts";

/** Anything that can call back once per frame with a timestamp in ms. */
export interface FrameSource {
  request(callback: (timestampMs: number) => void): number;
  cancel(id: number): void;
}

type RequestFrame = (callback: (timestampMs: number) => void) => number;
type CancelFrame = (id: number) => void;

/** The browser's requestAnimationFrame. Throws where there is none (Node): use manualFrames() there. */
export function animationFrames(): FrameSource {
  const g = globalThis as { requestAnimationFrame?: RequestFrame; cancelAnimationFrame?: CancelFrame };
  const request = g.requestAnimationFrame;
  const cancel = g.cancelAnimationFrame;
  if (typeof request !== "function" || typeof cancel !== "function") {
    throw new Error("requestAnimationFrame is not available here: in Node, pass manualFrames() as the driver's source, or step the clock by hand");
  }
  return {
    request: (callback) => request.call(globalThis, callback),
    cancel: (id) => cancel.call(globalThis, id),
  };
}

/** Frames you run yourself: a stand-in for requestAnimationFrame in Node, tests and film recording. */
export interface ManualFrames extends FrameSource {
  /** Timestamp of the last frame run (starts at the `start` given). */
  readonly time: number;
  /** How many callbacks wait for the next frame. */
  readonly waiting: number;
  /** Runs one frame at `timestampMs` (default: 1000/60 ms after the last); callbacks asked for during it wait for the next. */
  frame(timestampMs?: number): void;
  /** Runs one frame `ms` (default 1000/60) after the last. */
  tick(ms?: number): void;
  /** Runs frames of `frameMs` (default 1000/60) until `totalMs` of timestamps have passed, the last one shorter if needed. Returns how many ran. */
  run(totalMs: number, frameMs?: number): number;
}

export function manualFrames(start = 0): ManualFrames {
  if (!Number.isFinite(start)) throw new RangeError("start must be a finite number");
  let time = start;
  let nextId = 1;
  let queue = new Map<number, (timestampMs: number) => void>();
  const frame = (timestampMs: number = time + 1000 / 60): void => {
    if (!Number.isFinite(timestampMs)) throw new RangeError("frame timestamp must be a finite number");
    time = timestampMs;
    const due = queue;
    queue = new Map();
    // Like a browser, one failing callback does not stop the others; its error comes out after.
    const errors: unknown[] = [];
    for (const callback of due.values()) {
      try {
        callback(timestampMs);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `${errors.length} errors in frame callbacks`);
  };
  return {
    get time() {
      return time;
    },
    get waiting() {
      return queue.size;
    },
    request(callback) {
      const id = nextId++;
      queue.set(id, callback);
      return id;
    },
    cancel(id) {
      queue.delete(id);
    },
    frame,
    tick(ms = 1000 / 60) {
      if (!(ms >= 0) || !Number.isFinite(ms)) throw new RangeError("tick ms must be a finite number >= 0");
      frame(time + ms);
    },
    run(totalMs, frameMs = 1000 / 60) {
      if (!(totalMs >= 0) || !Number.isFinite(totalMs)) throw new RangeError("totalMs must be a finite number >= 0");
      if (!(frameMs > 0) || !Number.isFinite(frameMs)) throw new RangeError("frameMs must be a finite number > 0");
      const end = time + totalMs;
      let count = 0;
      while (time < end) {
        frame(Math.min(time + frameMs, end));
        count += 1;
      }
      return count;
    },
  };
}

export interface FrameInfo {
  /** The frame's time (from the source, or from `now()`). */
  readonly timestamp: number;
  /** Real ms this frame stepped the clock by. */
  readonly realDt: number;
  /** Game time after the step. */
  readonly now: number;
  /** Frames run so far, counting this one. */
  readonly frame: number;
}

export interface DriverOptions {
  /** Default: the browser's requestAnimationFrame (`animationFrames()`). */
  readonly source?: FrameSource;
  /** Read each frame's time from here instead of the frame timestamp, in ms: for example the audio clock (audioContext.currentTime * 1000). */
  readonly now?: () => number;
  /** Largest real gap one frame may step, in ms (default 250), so a hidden tab does not burst forward. */
  readonly maxFrameMs?: number;
  /** Step exactly this many real ms every frame, ignoring timestamps: frame-exact recording. */
  readonly fixedStepMs?: number;
  /** Runs after the clock steps, every frame (also while paused): draw here. */
  readonly onFrame?: (frame: FrameInfo) => void;
  /** Where errors from the clock step and onFrame go. Default: rethrown from the frame callback. */
  readonly onError?: (error: unknown) => void;
}

export interface Driver {
  stop(): void;
  readonly running: boolean;
  readonly frames: number;
}

/**
 * Steps `clock` once per frame until stopped. The first frame only sets the baseline (it
 * steps 0); later frames step by the gap since the last, capped at `maxFrameMs`. While the
 * clock is paused the baseline keeps moving, so resuming adds no jump.
 */
export function startDriver(clock: GameClock, options: DriverOptions = {}): Driver {
  const source = options.source ?? animationFrames();
  const readNow = options.now;
  const maxFrameMs = options.maxFrameMs ?? 250;
  if (!(maxFrameMs > 0)) throw new RangeError("maxFrameMs must be > 0");
  const fixed = options.fixedStepMs;
  if (fixed !== undefined && !(fixed >= 0 && Number.isFinite(fixed))) throw new RangeError("fixedStepMs must be a finite number >= 0");
  const onFrame = options.onFrame;
  const onError = options.onError;
  let running = true;
  let pendingId: number | undefined;
  let last: number | undefined;
  let frames = 0;

  const loop = (timestamp: number): void => {
    if (!running) return;
    pendingId = source.request(loop);
    const errors: unknown[] = [];
    const t = readNow === undefined ? timestamp : readNow();
    let realDt = 0;
    if (!Number.isFinite(t)) {
      errors.push(new RangeError(`frame time must be a finite number, got ${String(t)}`));
    } else {
      if (fixed !== undefined) realDt = frames === 0 ? 0 : fixed;
      else if (last !== undefined) {
        const gap = t - last;
        realDt = gap > 0 ? Math.min(gap, maxFrameMs) : 0;
      }
      last = t;
    }
    frames += 1;
    try {
      clock.step(realDt);
    } catch (error) {
      errors.push(error);
    }
    if (onFrame !== undefined) {
      try {
        onFrame({ timestamp: t, realDt, now: clock.now, frame: frames });
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length === 0) return;
    if (onError !== undefined) for (const error of errors) onError(error);
    else if (errors.length === 1) throw errors[0];
    else throw new AggregateError(errors, `${errors.length} errors in a driver frame`);
  };

  pendingId = source.request(loop);
  return {
    stop() {
      if (!running) return;
      running = false;
      if (pendingId !== undefined) source.cancel(pendingId);
      pendingId = undefined;
    },
    get running() {
      return running;
    },
    get frames() {
      return frames;
    },
  };
}
