// What every sequence gets (the run's context), and the hook calls and waits they share: setups, the start
// press, ready flags, marks, and waits on state and events that run on the run's clock and stop when the
// run is stopped.

import { HOOK_CALL_WAIT_MS, READY_WAIT_MS, SETUP_FRAME_WAIT_MS, START_WAIT_MS } from './consts.ts';
import type { Clock, Input } from './input.ts';
import type { Read, Runtime } from './modes.ts';
import type { Poster } from './post.ts';
import type { BotFile, DeviceName, G14File, Hook, HookEvent, KitData, ModeName, RouteFile, SeenEvent, Switches, Tier, V3 } from './types.ts';
import { Aborted, type Ctl, errText, failRun, nowMs, within } from './util.ts';
import type { Page } from './wrap.ts';

export interface Ctx {
  sw: Switches;
  route: string; // the sequence id
  mode: ModeName;
  device: DeviceName;
  tier: Tier;
  load: number;
  navType: string | null;
  kit: KitData;
  hook: Hook;
  rt: Runtime;
  input: Input;
  poster: Poster;
  page: Page;
  ctl: Ctl; // the run's stop switch
  summary: Record<string, unknown>;
  driver: ((msg: Record<string, unknown>) => Promise<unknown>) | null;
  log(level: string, msg: unknown): void;
  phase(name: string, edge: 'start' | 'end'): Promise<void>;
  files: { bot: BotFile | null; g14: G14File | null; routes: Map<string, RouteFile> };
  position: Record<string, unknown> | null; // the run's position, from an earlier load (§5.3 step 5)
  chrome: boolean;
}

export const clockOf = (ctx: Ctx): Clock & { stepped: boolean } => ctx.rt.clock;

/** Sleeps on the run's clock; rejects with Aborted when ctl is aborted. */
export function sleep(ctx: Ctx, ms: number, ctl: Ctl = ctx.ctl): Promise<void> {
  ctl.check();
  return new Promise((resolve, reject) => {
    let done = false;
    const off = ctl.onAbort(() => {
      if (done) return;
      done = true;
      reject(new Aborted());
    });
    void ctx.rt.clock.sleep(ms).then(() => {
      if (done) return;
      done = true;
      off();
      resolve();
    });
  });
}

/** The next read, or null after realMs; rejects with Aborted when ctl is aborted. */
export function nextRead(ctx: Ctx, ctl: Ctl = ctx.ctl, realMs = 60_000): Promise<Read | null> {
  ctl.check();
  return new Promise((resolve, reject) => {
    let done = false;
    const off = ctl.onAbort(() => {
      if (done) return;
      done = true;
      reject(new Aborted());
    });
    void ctx.rt.nextRead(realMs).then((r) => {
      if (done) return;
      done = true;
      off();
      resolve(r);
    });
  });
}

/** The next drawn frame (with its read, when it was read), or null after realMs. */
export function nextDrawn(ctx: Ctx, ctl: Ctl = ctx.ctl, realMs = 60_000): Promise<Read | null> {
  ctl.check();
  return new Promise((resolve, reject) => {
    let done = false;
    const off = ctl.onAbort(() => {
      if (done) return;
      done = true;
      reject(new Aborted());
    });
    void ctx.rt.nextDrawn(realMs).then((r) => {
      if (done) return;
      done = true;
      off();
      resolve(r);
    });
  });
}

/**
 * Reads until pred holds, for up to ms on the run's clock (real ms when not stepped). Resolves with that read,
 * or null at the end of the time.
 */
export async function untilRead(ctx: Ctx, pred: (r: Read) => boolean, ms: number, ctl: Ctl = ctx.ctl): Promise<Read | null> {
  const clock = ctx.rt.clock;
  const t0 = clock.now();
  const last = ctx.rt.read;
  if (last && pred(last)) return last;
  for (;;) {
    const left = ms - (clock.now() - t0);
    if (left <= 0) return null;
    const r = await nextRead(ctx, ctl, clock.stepped ? 60_000 : Math.max(50, Math.min(left, 60_000)));
    if (r && pred(r)) return r;
    if (!r && !clock.stepped && clock.now() - t0 >= ms) return null;
  }
}

/** The first event from index `from` on that matches, for up to ms on the run's clock. */
export async function untilEvent(ctx: Ctx, pred: (e: HookEvent) => boolean, from: number, ms: number, ctl: Ctl = ctx.ctl): Promise<SeenEvent | null> {
  const clock = ctx.rt.clock;
  const t0 = clock.now();
  for (;;) {
    ctl.check();
    const found = ctx.rt.eventsSince(from, pred)[0];
    if (found) return found;
    const left = ms - (clock.now() - t0);
    if (left <= 0) return null;
    if (clock.stepped) {
      await nextDrawn(ctx, ctl);
    } else {
      const ev = await new Promise<SeenEvent | null>((resolve, reject) => {
        let done = false;
        const off = ctl.onAbort(() => {
          if (done) return;
          done = true;
          reject(new Aborted());
        });
        void ctx.rt.waitEvent(pred, from, Math.max(10, left)).then((v) => {
          if (done) return;
          done = true;
          off();
          resolve(v);
        });
      });
      if (ev) return ev;
    }
  }
}

/** Calls a hook function, awaiting a promise it returns for up to HOOK_CALL_WAIT_MS. A throw fails the run. */
export async function callHook(ctx: Ctx, name: string, fn: () => unknown): Promise<unknown> {
  let out: unknown;
  try {
    out = fn();
  } catch (err) {
    failRun('hook-call-threw', { call: name, error: errText(err) });
  }
  if (out && typeof (out as Promise<unknown>).then === 'function') {
    const marker = {};
    const v = await within(Promise.resolve(out as Promise<unknown>), HOOK_CALL_WAIT_MS, marker);
    if (v === marker) ctx.log('probe', { kind: 'hook-call-slow', call: name, waited_ms: HOOK_CALL_WAIT_MS });
    return v === marker ? undefined : v;
  }
  return out;
}

/** Waits for state().ready to be all true (the first setup of a sequence waits for it). */
export async function waitReady(ctx: Ctx): Promise<boolean> {
  const r = await untilRead(
    ctx,
    (x) => {
      const ready = x.s?.ready;
      return !!ready && ready.collisions === true && ready.sounds === true && ready.assets === true;
    },
    READY_WAIT_MS,
  );
  if (!r) ctx.log('probe', { kind: 'not-ready', waited_ms: READY_WAIT_MS, ready: ctx.rt.read?.s?.ready ?? null });
  return !!r;
}

let readyOnce = false;

/**
 * setup(name), then the setup's first drawn frame (its read). The first setup of a page waits for the start
 * control to work (m1:first-interactive-frame) and then for ready, since a setup puts the piece in a state
 * that needs its collisions, sounds and assets.
 */
export async function doSetup(ctx: Ctx, name: string): Promise<Read | null> {
  if (!ctx.kit.ids.setups.includes(name)) failRun('unknown-setup', name);
  if (!readyOnce) {
    readyOnce = true;
    const fif = await waitMark(ctx, 'm1:first-interactive-frame', READY_WAIT_MS);
    if (fif === null) ctx.log('probe', { kind: 'no-first-interactive-frame', waited_ms: READY_WAIT_MS, before: `setup(${name})` });
    await waitReady(ctx);
  }
  ctx.input.releaseAll();
  const before = ctx.rt.n;
  await callHook(ctx, `setup(${name})`, () => ctx.hook.setup(name));
  ctx.log('probe', { kind: 'setup', name, t: ctx.rt.clock.now() });
  const r = await untilRead(ctx, (x) => x.n > before, SETUP_FRAME_WAIT_MS);
  if (!r) ctx.log('probe', { kind: 'setup-no-frame', name, waited_ms: SETUP_FRAME_WAIT_MS });
  return r;
}

/** Waits for a performance mark, up to ms of page time. */
export function waitMark(ctx: Ctx, name: string, ms: number): Promise<number | null> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve(null);
    }, ms);
    ctx.page.onMark(name, (t) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(t);
    });
  });
}

/**
 * Presses start with a device (§5.6, "Starting"): once the start control works (m1:first-interactive-frame),
 * a key, a button, or a tap on the start target; then waits for state().started.
 */
export async function pressStart(ctx: Ctx, device: DeviceName = ctx.device): Promise<boolean> {
  const mark = await waitMark(ctx, 'm1:first-interactive-frame', READY_WAIT_MS);
  if (mark === null) ctx.log('probe', { kind: 'no-first-interactive-frame', waited_ms: READY_WAIT_MS });
  ctx.input.begin();
  if (device === 'touch') {
    const r = await untilRead(ctx, (x) => Array.isArray(x.s?.touch_targets) && x.s.touch_targets.some((t) => t && t.does === 'start'), START_WAIT_MS);
    if (!r) ctx.log('probe', { kind: 'no-start-target' });
  }
  const sent = await ctx.input.press('start', { device });
  if (!sent) ctx.log('probe', { kind: 'start-not-sent', device });
  const started = await untilRead(ctx, (x) => x.s?.started === true, START_WAIT_MS);
  if (!started) ctx.log('probe', { kind: 'not-started', waited_ms: START_WAIT_MS });
  return !!started;
}

/** A point's position in the latest read: the player's feet. */
export function playerPos(r: Read | null): V3 | null {
  const p = r?.s?.player?.position;
  return Array.isArray(p) && p.length >= 3 && p.every((v, i) => i > 2 || (typeof v === 'number' && Number.isFinite(v))) ? [p[0], p[1], p[2]] : null;
}

/** Age of a read on the run's clock (0 while stepping: the piece doesn't move between a read and a step). */
export function readAge(ctx: Ctx, r: Read): number {
  return ctx.rt.clock.stepped ? 0 : Math.max(0, nowMs() - r.t);
}
