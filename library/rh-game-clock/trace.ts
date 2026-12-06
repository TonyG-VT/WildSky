/**
 * A readable log of what a clock does: pauses, speed changes, jumps and every event that
 * fires. Bots and tests compare traces; two runs that play the same are line-for-line equal.
 * Lines name items by kind and label, not id, because a replay makes some items anew.
 */
import type { GameClock } from "./clock.ts";
import type { ClockEventName, ClockEvents } from "./types.ts";

export interface ClockTrace {
  readonly lines: readonly string[];
  /** Empties the log. */
  clear(): void;
  /** Stops listening. */
  stop(): void;
}

const DEFAULT_EVENTS: readonly ClockEventName[] = ["paused", "resumed", "speed", "seeking", "seeked", "rewinding", "rewound", "fired"];

function line<K extends ClockEventName>(name: K, e: ClockEvents[K]): string {
  const ev = e as ClockEvents[ClockEventName];
  switch (name) {
    case "paused":
    case "resumed": {
      const p = ev as ClockEvents["paused"];
      return `${name} ${p.reason} @${p.now}`;
    }
    case "speed": {
      const s = ev as ClockEvents["speed"];
      return `speed ${s.from}->${s.to} @${s.now}`;
    }
    case "tick": {
      const t = ev as ClockEvents["tick"];
      return `tick @${t.now} dt=${t.dt}`;
    }
    case "fired": {
      const f = ev as ClockEvents["fired"];
      const label = f.label === undefined ? "" : ` "${f.label}"`;
      return `${f.kind}${label} ${f.event} @${f.now}${f.seeking ? " seeking" : ""}`;
    }
    default: {
      const j = ev as ClockEvents["seeked"];
      return `${name} ${j.from}->${j.to}`;
    }
  }
}

/** Records the clock's events (by default everything except tick) as lines of text. */
export function traceClock(clock: GameClock, events: readonly ClockEventName[] = DEFAULT_EVENTS): ClockTrace {
  const lines: string[] = [];
  const offs = events.map((name) => clock.on(name, (e) => lines.push(line(name, e))));
  return {
    lines,
    clear() {
      lines.length = 0;
    },
    stop() {
      for (const off of offs) off();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The frame trace: what each actor looked like in each drawn frame, and every pop between two.
// A pop is an actor who appears, vanishes or jumps in the picture from one frame to the next
// while the camera holds its shot. No engine here: the game samples each frame and hands the
// samples in, so tests can feed it numbers.

/** One actor as a frame drew it. */
export interface FrameSample {
  readonly id: string;
  /** What it is known by from frame to frame when its id can change (one actor swapped for another that should read as the same one). Left out: its id. */
  readonly key?: string;
  readonly kind: string;
  /** On the stage and drawn at a size that shows (not hidden, not grown from nothing). */
  readonly shown: boolean;
  /** Where its feet are in the world. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How tall it stands in the world, to measure a jump by. */
  readonly tall: number;
  /** Its size now as a share of its full size (1 when nothing grows or swells it). */
  readonly scale: number;
  /** Where its middle is in the picture (0 to 1 across and down) and how tall it is there (a share of the picture's height). null: out of the picture. */
  readonly screen: { readonly x: number; readonly y: number; readonly h: number } | null;
  /** Degrees between the way it faces and the way to the camera, on the ground (0: it faces the camera). Give it for the actors whose facing the trace should watch. */
  readonly face?: number;
  /** True while it is seated or at rest (not walking, hopping or being carried). */
  readonly still?: boolean;
}

/** Where the camera was for a frame, and which way it looked. */
export interface FrameCamera {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly fx: number;
  readonly fy: number;
  readonly fz: number;
}

/** A hard pop (appeared, vanished, jumped), or a soft one: grown in or shrunk out over a few frames. */
export type PopKind = "appeared" | "vanished" | "jumped" | "grew" | "shrank";

export interface FramePop {
  readonly what: PopKind;
  readonly id: string;
  readonly kind: string;
  readonly frame: number;
  /** Game ms. */
  readonly ms: number;
  /** For a jump: how far, in its own heights. */
  readonly by?: number;
  /** Where in the picture, 0 to 1. */
  readonly sx: number;
  readonly sy: number;
  /** What the page was on (a chapter and step), when the sampler knows. */
  readonly where?: string;
}

export interface FrameTraceOptions {
  /** A move of more than this many of its own heights in one frame, and faster than `speed` heights a game second, is a jump. */
  readonly jump?: number;
  readonly speed?: number;
  /** Smaller than this share of the picture's height, nothing it does is seen as a pop. */
  readonly least?: number;
  /** A camera that moves more than this (world units) or turns more than this (degrees) in one frame has cut. */
  readonly cutMove?: number;
  readonly cutTurn?: number;
  /** Frames after a cut in which nothing is a pop (a scene's spawns land a frame or two after its shot). */
  readonly grace?: number;
  /** Most pops kept. */
  readonly keep?: number;
}

export interface FrameTraceReport {
  readonly frames: number;
  readonly cuts: number;
  readonly pops: number;
  readonly appeared: number;
  readonly vanished: number;
  readonly jumped: number;
  /** Soft ones, not counted as pops: grown in from small, or shrunk out to nothing. */
  readonly grew: number;
  readonly shrank: number;
  /** Frames with a question open, and of those how many had a still actor in the picture facing more than 60 degrees away from the camera. */
  readonly askFrames: number;
  readonly askFramesFacingAway: number;
  /** The worst facing seen in a question, in degrees, and who. */
  readonly worstFace: { readonly id: string; readonly face: number; readonly where?: string } | null;
  readonly list: readonly FramePop[];
}

const DEFAULTS = { jump: 0.35, speed: 18, least: 0.012, cutMove: 6, cutTurn: 10, grace: 2, keep: 4000 } as const;

/**
 * Collects a frame at a time and finds the pops. Each frame: `frame(n, ms, camera, samples)`.
 * Frames must come in order; a frame number that skips one is compared as if it followed.
 */
/** Game ms an actor has, once a question opens, to turn round to the camera before the trace counts them as facing away. */
export const FACE_TURN_MS = 700;

export class FrameTrace {
  private readonly o: Required<FrameTraceOptions>;
  private last = new Map<string, FrameSample>();
  private lastMs = 0;
  private lastCam: FrameCamera | null = null;
  private sinceCut = Infinity;
  private readonly found: FramePop[] = [];
  private counts = { frames: 0, cuts: 0, appeared: 0, vanished: 0, jumped: 0, grew: 0, shrank: 0, askFrames: 0, askAway: 0 };
  /** When the open question opened (game ms), or null. Those facing away are counted once they have had FACE_TURN_MS to turn. */
  private askSince: number | null = null;
  private worst: { id: string; face: number; where?: string } | null = null;
  /** Each actor's move in the last frame (its own heights), and a jump waiting on the next frame: a jump is a spike, not a fast ride. */
  private moved = new Map<string, number>();
  private spikes = new Map<string, { s: FrameSample; by: number; before: number; frame: number; ms: number; where: string | undefined }>();

  constructor(options: FrameTraceOptions = {}) {
    this.o = { ...DEFAULTS, ...options };
  }

  /** One drawn frame. `asking`: a question is open (the player is answering). `where`: a label for the report, such as the chapter and step. */
  frame(n: number, ms: number, camera: FrameCamera, samples: readonly FrameSample[], asking = false, where?: string): void {
    const o = this.o;
    this.counts.frames++;
    const cam = this.lastCam;
    let cut = false;
    if (cam) {
      const moved = Math.hypot(camera.x - cam.x, camera.y - cam.y, camera.z - cam.z);
      const dot = (camera.fx * cam.fx + camera.fy * cam.fy + camera.fz * cam.fz) /
        (Math.hypot(camera.fx, camera.fy, camera.fz) * Math.hypot(cam.fx, cam.fy, cam.fz) || 1);
      const turned = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
      cut = moved > o.cutMove || turned > o.cutTurn;
    }
    if (cut) {
      this.counts.cuts++;
      this.sinceCut = 0;
    } else if (cam) this.sinceCut++;
    const quiet = !cam || this.sinceCut <= o.grace;
    const dt = Math.max(1 / 120, (ms - this.lastMs) / 1000);
    const now = new Map<string, FrameSample>();
    const moved = new Map<string, number>();
    let away = false;
    if (!asking) this.askSince = null;
    else this.askSince ??= ms;
    const settled = asking && ms - (this.askSince ?? ms) >= FACE_TURN_MS;
    for (const s of samples) {
      const k = s.key ?? s.id;
      now.set(k, s);
      if (settled && s.shown && s.screen && s.still && s.face !== undefined && s.screen.h >= o.least) {
        if (s.face > 60) away = true;
        if (!this.worst || s.face > this.worst.face) this.worst = { id: s.id, face: Math.round(s.face), ...(where ? { where } : {}) };
      }
      const before = this.last.get(k);
      const by = before ? Math.hypot(s.x - before.x, s.y - before.y, s.z - before.z) / Math.max(1e-6, s.tall) : 0;
      moved.set(k, by);
      // A jump waiting on this frame: it was one if this frame's move is small beside it (a spike, not a fast ride).
      const spike = this.spikes.get(k);
      if (spike) {
        this.spikes.delete(k);
        if (!quiet && spike.by > 3 * Math.max(spike.before, by)) this.add("jumped", spike.s, spike.frame, spike.ms, spike.by, spike.where);
      }
      if (quiet) continue;
      const seenNow = s.shown && s.screen !== null && s.screen.h >= o.least;
      const seenBefore = !!before && before.shown && before.screen !== null && before.screen.h >= o.least;
      if (seenNow && (!before || !before.shown)) this.add(s.scale < 0.6 ? "grew" : "appeared", s, n, ms, undefined, where);
      else if (seenNow && seenBefore && before && by > o.jump && by / dt > o.speed) {
        this.spikes.set(k, { s, by, before: this.moved.get(k) ?? 0, frame: n, ms, where });
      }
    }
    if (!quiet) {
      for (const [id, before] of this.last) {
        const seenBefore = before.shown && before.screen !== null && before.screen.h >= o.least;
        if (!seenBefore) continue;
        const s = now.get(id);
        if (!s || !s.shown) this.add(before.scale < 0.6 ? "shrank" : "vanished", before, n, ms, undefined, where);
      }
    }
    this.moved = moved;
    if (settled) {
      this.counts.askFrames++;
      if (away) this.counts.askAway++;
    }
    this.last = now;
    this.lastMs = ms;
    this.lastCam = camera;
  }

  /** The camera cut (a chapter jump, a cutscene's cut) and the frame after it is not compared. */
  cut(): void {
    this.lastCam = null;
    this.spikes.clear();
  }

  report(): FrameTraceReport {
    const c = this.counts;
    return {
      frames: c.frames, cuts: c.cuts, pops: c.appeared + c.vanished + c.jumped,
      appeared: c.appeared, vanished: c.vanished, jumped: c.jumped, grew: c.grew, shrank: c.shrank,
      askFrames: c.askFrames, askFramesFacingAway: c.askAway, worstFace: this.worst,
      list: [...this.found]
    };
  }

  clear(): void {
    this.last.clear();
    this.lastCam = null;
    this.sinceCut = Infinity;
    this.found.length = 0;
    this.counts = { frames: 0, cuts: 0, appeared: 0, vanished: 0, jumped: 0, grew: 0, shrank: 0, askFrames: 0, askAway: 0 };
    this.askSince = null;
    this.worst = null;
    this.moved.clear();
    this.spikes.clear();
  }

  private add(what: PopKind, s: FrameSample, frame: number, ms: number, by: number | undefined, where: string | undefined): void {
    this.counts[what]++;
    if (this.found.length >= this.o.keep) return;
    this.found.push({
      what, id: s.id, kind: s.kind, frame, ms: Math.round(ms),
      ...(by !== undefined ? { by: Math.round(by * 100) / 100 } : {}),
      sx: Math.round((s.screen?.x ?? -1) * 1000) / 1000, sy: Math.round((s.screen?.y ?? -1) * 1000) / 1000,
      ...(where ? { where } : {})
    });
  }
}
