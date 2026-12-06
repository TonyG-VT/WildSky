// The route player (DESIGN.md §5.7 R1 to R7, R9 and R10-bakery, §5.8): a route file's parts, each a setup,
// the camera (camera.play samples and camera.auto spans), puppet walks, inputs, a bot plan, stills and crops.
// Stepped (capture), every time is piece time from the part's setup; otherwise it is page time from the setup.
// A part with no `ms` lasts until its bot plan ends (R7) or, with no bot, until its walks settle (R10-bakery).

import { CROP_SIZE, R7_TAIL_MS } from './consts.ts';
import { type Ctx, callHook, doSetup, playerPos, sleep, waitReady } from './ctx.ts';
import { playPlan } from './bot.ts';
import { type Cam, project } from './geom.ts';
import { need } from './kit.ts';
import type { Read } from './modes.ts';
import { RealClock, StepClock } from './modes.ts';
import type { CamSample, RouteCrop, RouteFile, RoutePart, V3 } from './types.ts';
import { Aborted, Ctl, errText, failRun, isV3, round3 } from './util.ts';

export interface StillMsg {
  name: string;
  crops: { name: string; rect: [number, number, number, number] | null }[];
}

export interface PlayOptions {
  stepped: boolean;
  /** The driver gets every frame (capture); otherwise only frames with stills. */
  everyFrame: boolean;
  /** Phases over each played part: [name, start ms in the part or null for the part start]. */
  phases?: { name: string; from_ms: number | null }[];
  /** R7: the part ends this long after done. */
  tailAfterDone?: boolean;
}

/** How long a puppet walk may take before the part gives up on it: twice its time plus 15 s, as g14-sweep allows. */
export function walkLimitMs(from: V3 | null, points: V3[], speed: number): number {
  let length = 0;
  let prev = from;
  for (const p of points) {
    if (prev && isV3(p)) length += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    if (isV3(p)) prev = p;
  }
  const secs = speed > 0 ? length / speed : 0;
  return (secs * 2 + 15) * 1000;
}

/** The samples from part time `from` on, re-timed from 0, with the camera's place at `from` first. */
export function samplesFrom(samples: CamSample[], from: number): CamSample[] {
  const sorted = [...samples].sort((a, b) => a.t_ms - b.t_ms);
  if (!sorted.length) return [];
  const out: CamSample[] = [];
  const after = sorted.filter((s) => s.t_ms >= from);
  const before = sorted.filter((s) => s.t_ms < from);
  if (before.length && (!after.length || after[0].t_ms > from)) {
    const a = before[before.length - 1];
    const b = after[0];
    if (!b) out.push({ ...a, t_ms: 0 });
    else {
      const k = (from - a.t_ms) / (b.t_ms - a.t_ms);
      const lerp = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
      out.push({ t_ms: 0, position: lerp(a.position, b.position), target: lerp(a.target, b.target), fov: a.fov + (b.fov - a.fov) * k });
    }
  }
  for (const s of after) out.push({ t_ms: s.t_ms - from, position: s.position, target: s.target, fov: s.fov });
  return out;
}

/** The camera's moments in a part: auto at each span's start, play from each span's end (and from 0). */
export function cameraPlan(part: RoutePart): { at: number; kind: 'auto' | 'play' }[] {
  if (!part.camera) return [{ at: 0, kind: 'auto' }];
  const spans = [...(part.camera.auto ?? [])].filter((s) => Array.isArray(s) && s.length === 2).sort((a, b) => a[0] - b[0]);
  const out: { at: number; kind: 'auto' | 'play' }[] = [];
  const inSpan = (t: number): boolean => spans.some(([a, b]) => t >= a && t < b);
  out.push({ at: 0, kind: inSpan(0) ? 'auto' : 'play' });
  for (const [a, b] of spans) {
    if (a > 0) out.push({ at: a, kind: 'auto' });
    if (part.ms === null || b < part.ms) out.push({ at: b, kind: 'play' });
  }
  return out.sort((x, y) => x.at - y.at);
}

function camOf(r: Read | null): Cam | null {
  const c = r?.s?.camera;
  if (!c || !isV3(c.position) || !isV3(c.target)) return null;
  return { position: c.position, target: c.target, up: isV3(c.up) ? c.up : [0, 1, 0], fov: c.fov, aspect: c.aspect, near: c.near };
}

/** A crop's rect in CSS px: its own rect, or a box of its size (else CROP_SIZE) round a body or anchor's projection. */
export function cropRect(ctx: Ctx, crop: RouteCrop, r: Read | null): [number, number, number, number] | null {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (Array.isArray(crop.rect) && crop.rect.length === 4) return crop.rect;
  let p: V3 | null = null;
  if (crop.body) {
    const b = Array.isArray(r?.s?.bodies) ? r.s.bodies.find((x) => x && x.id === crop.body) : null;
    if (b && isV3(b.position)) p = b.position;
    else if (crop.body === 'player') p = playerPos(r);
  } else if (crop.anchor) {
    const a = ctx.kit.anchors?.[crop.anchor] ?? ctx.kit.anchors?.[`anchor.${crop.anchor}`];
    if (a && isV3(a.p)) p = a.p;
  }
  const cam = camOf(r);
  if (!p || !cam) return null;
  const pr = project(cam, p, w, h);
  if (!pr) return null;
  const [cw, ch] = Array.isArray(crop.size) && crop.size.length === 2 ? crop.size : CROP_SIZE;
  const x = Math.min(Math.max(0, pr.x - cw / 2), Math.max(0, w - cw));
  const y = Math.min(Math.max(0, pr.y - ch / 2), Math.max(0, h - ch));
  return [round3(x), round3(y), Math.min(cw, w), Math.min(ch, h)];
}

export function stillFor(ctx: Ctx, part: RoutePart, name: string, r: Read | null): StillMsg {
  const crops = (part.crops ?? []).filter((c) => c && (c.still === name || c.still === '*'));
  return { name, crops: crops.map((c) => ({ name: c.name, rect: cropRect(ctx, c, r) })) };
}

/** Sends a frame to the driver (§5.10); without the binding (Safari) the frame isn't captured. */
async function frameToDriver(ctx: Ctx, n: number, piece: number, still: StillMsg | null): Promise<void> {
  if (!ctx.driver) return;
  try {
    await ctx.driver({ type: 'frame', n, piece_ms: piece, still });
  } catch (err) {
    ctx.log('probe', { kind: 'driver-frame', error: errText(err) });
  }
}

/**
 * Plays one route file's parts for this page's tier. Stepped, the probe pauses the piece and makes every
 * frame itself (§5.8); otherwise the piece runs and the times are page time.
 */
export async function playRoute(ctx: Ctx, file: RouteFile, opts: PlayOptions): Promise<void> {
  const parts = file.parts.filter((p) => p && p.tier === ctx.tier);
  if (!parts.length) failRun('route-no-part-for-tier', { route: file.route, tier: ctx.tier });
  let clock: StepClock | null = null;
  if (opts.stepped) {
    await waitReady(ctx);
    await callHook(ctx, 'pause()', () => ctx.hook.pause());
    clock = new StepClock(ctx.rt, need(ctx.kit, 'capture_fps'));
    ctx.rt.clock = clock;
  }
  try {
    for (let i = 0; i < parts.length; i++) await playPart(ctx, file, parts[i], i, clock, opts);
  } finally {
    if (clock) {
      if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
      try {
        ctx.hook.resume();
      } catch {
        /* the run is ending anyway */
      }
    }
  }
}

async function playPart(ctx: Ctx, file: RouteFile, part: RoutePart, index: number, clock: StepClock | null, opts: PlayOptions): Promise<void> {
  const kit = ctx.kit;
  const partCtl = new Ctl();
  const offRun = ctx.ctl.onAbort(() => partCtl.abort());
  const label = `${file.route}#part${index + 1}`;
  const stills: { name: string; at: number; done: boolean }[] = Array.isArray(part.stills) ? part.stills.map((s) => ({ name: s.name, at: s.at_ms, done: false })) : [];
  const r3 = part.stills === 'r3-events';
  const r3AfterPerch = r3 ? need(kit, 'r3_after_perch_ms') : 0;
  const r3AfterCheer = r3 ? need(kit, 'r3_after_cheer_ms') : 0;
  const r3Max = r3 ? need(kit, 'r3_max_ms') : 0;
  let perchCount = 0;
  let cheerAt: number | null = null;
  let doneAt: number | null = null;
  let botDone = part.bot === null;
  let botError: unknown = null;
  // a part with no ms and no bot (R10-bakery) lasts as long as its walks: until the timeline has run and every walk
  // it started has settled, or until a walk outlasts g14-sweep's limit for a walk (twice its time plus 15 s)
  const untilWalks = part.ms === null && part.bot === null && !r3 && (part.walk ?? []).length > 0;
  const walks: { at_ms: number; limit: number; settled: boolean }[] = [];
  let timelineDone = false;
  const seenR3 = new Set<number>();
  let lastEvent = -1;
  const phaseState = (opts.phases ?? []).map((p) => ({ ...p, started: false }));

  // the setup, and the part's own time from it
  if (clock) {
    if (!kit.ids.setups.includes(part.setup)) failRun('unknown-setup', part.setup);
    ctx.input.releaseAll();
    await callHook(ctx, `setup(${part.setup})`, () => ctx.hook.setup(part.setup));
    ctx.log('probe', { kind: 'setup', name: part.setup, part: label });
    clock.restart();
  } else {
    await doSetup(ctx, part.setup);
  }
  const t0 = ctx.rt.clock.now();
  const partTime = (): number => ctx.rt.clock.now() - t0;
  const eventFrom = ctx.rt.eventCount;
  for (const ph of phaseState) {
    if (ph.from_ms === null || ph.from_ms <= 0) {
      ph.started = true;
      await ctx.phase(ph.name, 'start');
    }
  }

  // the timeline: camera moments, walks and inputs, each at its time on the run's clock
  const timeline: { at: number; run: () => void | Promise<void> }[] = [];
  for (const m of cameraPlan(part)) {
    timeline.push({
      at: m.at,
      run: () => {
        if (m.kind === 'auto') ctx.hook.camera.auto();
        else ctx.hook.camera.play(samplesFrom(part.camera?.samples ?? [], m.at));
      },
    });
  }
  for (const w of part.walk ?? []) {
    timeline.push({
      at: w.at_ms,
      run: () => {
        const walk = { at_ms: w.at_ms, limit: partTime() + walkLimitMs(playerPos(ctx.rt.read), w.points, w.speed), settled: false };
        walks.push(walk);
        void Promise.resolve()
          .then(() => ctx.hook.puppet.walk(w.points, w.speed))
          .then(
            (v) => {
              walk.settled = true;
              ctx.log('probe', { kind: 'puppet-walk', part: label, at_ms: w.at_ms, settled: typeof v === 'string' ? v : null, t: round3(partTime()) });
            },
            (err) => {
              walk.settled = true;
              ctx.log('error', { kind: 'puppet-walk', part: label, error: errText(err) });
            },
          );
      },
    });
  }
  for (const inp of part.inputs ?? []) {
    timeline.push({
      at: inp.at_ms,
      run: async () => {
        if (inp.action === 'tap') {
          if (!isV3(inp.at)) return;
          const cam = camOf(ctx.rt.read);
          const pr = cam ? project(cam, inp.at, window.innerWidth, window.innerHeight) : null;
          if (pr && pr.visible) await ctx.input.tapAt(pr.x, pr.y, { route: label, at: inp.at });
          else ctx.log('probe', { kind: 'route-tap-offscreen', part: label, at: inp.at });
        } else {
          await ctx.input.press(inp.action, { hold: inp.hold_ms, detail: { route: label, at_ms: inp.at_ms } });
        }
      },
    });
  }
  timeline.sort((a, b) => a.at - b.at);
  const runTimeline = (async () => {
    for (const item of timeline) {
      const wait = item.at - partTime();
      if (wait > 0) await sleep(ctx, wait, partCtl);
      try {
        await item.run();
      } catch (err) {
        if (err instanceof Aborted) throw err;
        ctx.log('error', { kind: 'route-step', part: label, at: item.at, error: errText(err) });
      }
    }
    timelineDone = true;
  })().catch((err) => {
    if (!(err instanceof Aborted)) ctx.log('error', { kind: 'route-timeline', error: errText(err) });
  });

  // the bot, when the part plays a plan
  const botRun = part.bot
    ? playPlan(ctx, part.bot, partCtl).then(
        () => {
          botDone = true;
        },
        (err) => {
          botDone = true;
          if (!(err instanceof Aborted)) botError = err;
        },
      )
    : Promise.resolve();

  // what decides each frame: stills, phases, the part's end
  const r7Tail = opts.tailAfterDone === true;
  const decide = (read: Read | null): { still: StillMsg | null; end: boolean } => {
    const t = partTime();
    if (r3) {
      const fresh: typeof ctx.rt.events = [];
      for (let i = ctx.rt.events.length - 1; i >= 0 && ctx.rt.events[i].idx > lastEvent; i--) fresh.push(ctx.rt.events[i]);
      fresh.reverse();
      for (const ev of fresh) {
        lastEvent = ev.idx;
        if (ev.idx < eventFrom || seenR3.has(ev.idx)) continue;
        seenR3.add(ev.idx);
        const e = ev.e;
        if (e.type === 'perch') {
          perchCount++;
          stills.push({ name: `perch-${perchCount}`, at: t + r3AfterPerch, done: false });
        } else if (e.type === 'chime' && (e.n === 5 || e.n === 10)) stills.push({ name: `chime-${e.n}`, at: t, done: false });
        else if (e.type === 'bell') stills.push({ name: 'bell', at: t, done: false });
        else if (e.type === 'cheer') {
          cheerAt = t;
          stills.push({ name: 'cheer', at: t, done: false });
          stills.push({ name: 'after-cheer', at: t + r3AfterCheer, done: false });
        }
      }
    }
    let still: StillMsg | null = null;
    const due = stills.filter((s) => !s.done && t >= s.at).sort((a, b) => a.at - b.at)[0];
    if (due) {
      due.done = true;
      still = stillFor(ctx, part, due.name, read);
    }
    if (r7Tail && doneAt === null && read?.s?.done === true) doneAt = t;
    let end: boolean;
    if (r3) end = (cheerAt !== null && t >= cheerAt + r3AfterCheer && stills.every((s) => s.done)) || t >= r3Max;
    else if (part.ms !== null) end = t >= part.ms && stills.every((s) => s.done || s.at > part.ms!);
    else if (r7Tail) end = (doneAt !== null && t >= doneAt + R7_TAIL_MS) || (botDone && doneAt === null);
    else if (untilWalks) {
      const late = walks.find((w) => !w.settled && t >= w.limit);
      if (late) ctx.log('probe', { kind: 'walk-not-settled', part: label, at_ms: late.at_ms, limit_ms: round3(late.limit), t: round3(t) });
      end = Boolean(late) || (timelineDone && walks.every((w) => w.settled));
    } else end = botDone;
    return { still, end };
  };

  try {
    if (clock) {
      // stepped: the probe makes each frame, then tells the driver
      for (;;) {
        partCtl.check();
        const read = await clock.stepOnce();
        if (clock.failure) failRun('step-failed', clock.failure);
        for (const ph of phaseState) {
          if (!ph.started && ph.from_ms !== null && partTime() >= ph.from_ms) {
            ph.started = true;
            await ctx.phase(ph.name, 'start');
          }
        }
        const { still, end } = decide(read);
        if (opts.everyFrame || still) await frameToDriver(ctx, ctx.rt.n, round3(clock.now()), still);
        if (botError) throw botError;
        if (end) break;
      }
    } else {
      for (;;) {
        partCtl.check();
        const read = await ctx.rt.nextDrawn(60_000);
        if (!read && !ctx.rt.read) failRun('no-frames', { part: label });
        for (const ph of phaseState) {
          if (!ph.started && ph.from_ms !== null && partTime() >= ph.from_ms) {
            ph.started = true;
            await ctx.phase(ph.name, 'start');
          }
        }
        const { end } = decide(read ?? ctx.rt.read);
        if (botError) throw botError;
        if (end) break;
      }
    }
  } finally {
    partCtl.abort();
    offRun();
    ctx.input.releaseAll();
    await Promise.race([Promise.allSettled([botRun, runTimeline]), new Promise((res) => setTimeout(res, 5000))]);
    for (const ph of phaseState) if (ph.started) await ctx.phase(ph.name, 'end');
  }
  const missed = stills.filter((s) => !s.done).map((s) => s.name);
  if (missed.length) ctx.log('probe', { kind: 'stills-missed', part: label, missed });
}
