// The device-loss runs (DESIGN.md §5.7, g6-loss-load, g6-loss-follow, g6-loss-chimes; gates.list[G6-stability],
// BOC-68, gap 41): one loss per run, at its moment; then the recovery, recorded on stream loss with the same
// edges whether the build recovers inside the page or by its own reload. The run's position goes into
// sessionStorage before the loss, so the probe in a reloaded page carries the run on.

import {
  CONTROL_PROBE_EVERY_MS,
  CONTROL_PROBE_HOLD_MS,
  G6_CHIME,
  G6_FOLLOW_DELAY_MS,
  HOOK_POLL_MS,
  HOOK_WAIT_MS,
  LOSS_DRAIN_MS,
  LOSS_FLUSH_MS,
  TEXT_CUT_CHARS,
} from './consts.ts';
import { playPlan } from './bot.ts';
import { type Ctx, doSetup, pressStart, sleep, untilEvent, untilRead, waitMark } from './ctx.ts';
import { collapse, need } from './kit.ts';
import type { Read, Runtime } from './modes.ts';
import type { Poster } from './post.ts';
import type { Hook, KitData } from './types.ts';
import { Aborted, Ctl, cut, errText, isV3, Latch, nowMs, round3, turnDeg } from './util.ts';
import { type Page, type PathName, writePosition } from './wrap.ts';

export type Moment = 'load' | 'follow' | 'chimes';
export const MOMENTS: Record<string, Moment> = { 'g6-loss-load': 'load', 'g6-loss-follow': 'follow', 'g6-loss-chimes': 'chimes' };

export const wallNow = (): number => round3(performance.timeOrigin + nowMs());

/**
 * The page's visible text (§5.7, the recovery): the whole document.body.innerText, white space collapsed, cut to
 * 2 KB. Kit 1.0.0 has no captions to take out of it (M4).
 */
export function visibleText(): string {
  let text = '';
  try {
    text = document.body ? document.body.innerText : '';
  } catch {
    text = '';
  }
  return cut(collapse(text), TEXT_CUT_CHARS);
}

/** What a loss needs, before the run's context exists (the loading loss comes before the hook may). */
export interface LossKit {
  run: string | null;
  route: string;
  load: number;
  poster: Poster;
  rt: Runtime;
  page: Page;
  kit: () => KitData | null;
  driver: ((msg: Record<string, unknown>) => Promise<unknown>) | null;
  chrome: boolean;
  ensureEnv: () => void;
  log: (level: string, msg: unknown) => void;
}

export interface LossRecord {
  moment: Moment;
  lost_wall: number | null;
  before_n: number | null;
  /** The probe's event count at the loss: a device-restored in the same page comes at or after it. */
  event_from: number;
  url: string;
  load: number;
}

function lossLine(k: LossKit, edge: string, n: number | null, s: unknown, text: string | null): void {
  k.poster.line('loss', { edge, wall: wallNow(), n, s, text });
}

/** Waits for window.__m1 to exist with loseDevice (the loading loss in WebKit and Safari). */
function waitHookFn(maxMs: number): Promise<Hook | null> {
  const t0 = nowMs();
  return new Promise((resolve) => {
    const look = (): void => {
      const h = (window as unknown as { __m1?: Hook }).__m1;
      if (h && typeof h.loseDevice === 'function') resolve(h);
      else if (nowMs() - t0 > maxMs) resolve(null);
      else setTimeout(look, HOOK_POLL_MS);
    };
    look();
  });
}

/**
 * The loss itself (§5.7 step 1): edge before (the last drawn frame's state and the visible text), the
 * position into sessionStorage, then edge lost and the loss: crash-gpu to the driver in Chrome, loseDevice()
 * elsewhere (waiting for the hook first, for the loading loss).
 */
export async function loseNow(k: LossKit, moment: Moment): Promise<LossRecord> {
  k.ensureEnv();
  k.rt.drain();
  const read = k.rt.read;
  lossLine(k, 'before', k.rt.n, read ? read.s : null, visibleText());
  const rec: LossRecord = { moment, lost_wall: null, before_n: k.rt.n, event_from: k.rt.eventCount, url: location.href, load: k.load };
  k.poster.small = true;
  // The loading loss comes in the task the device moment queued (§5.7), so nothing is awaited before it; the
  // others give what is queued a moment to go out, so a reload's pagehide post has little left to carry.
  if (moment !== 'load') await k.poster.flush(LOSS_FLUSH_MS);
  if (k.chrome && k.driver) {
    rec.lost_wall = wallNow();
    writePosition(k.run, { route: k.route, phase: 'awaiting-recovery', ...rec });
    lossLine(k, 'lost', k.rt.n, null, null);
    try {
      await k.driver({ type: 'crash-gpu' });
    } catch (err) {
      k.log('error', { kind: 'crash-gpu', error: errText(err) });
    }
  } else {
    // the loading loss may come before the hook (and before kit data): it waits as the hook check does
    const hook = moment === 'load' ? await waitHookFn(HOOK_WAIT_MS) : ((window as unknown as { __m1?: Hook }).__m1 ?? null);
    rec.lost_wall = wallNow();
    writePosition(k.run, { route: k.route, phase: 'awaiting-recovery', ...rec });
    lossLine(k, 'lost', k.rt.n, null, null);
    try {
      if (!hook || typeof hook.loseDevice !== 'function') throw new Error('no __m1.loseDevice');
      hook.loseDevice();
    } catch (err) {
      k.log('error', { kind: 'loseDevice', error: errText(err) });
    }
  }
  k.log('probe', { kind: 'loss', moment, chrome: k.chrome });
  return rec;
}

/** The loading loss (§5.3 step 3): armed at load, in a task queued once the probe sees the device moment. */
export function armLoadLoss(k: LossKit, path: string | null): Latch<LossRecord> {
  const latch = new Latch<LossRecord>();
  let fired = false;
  const fire = (): void => {
    if (fired) return;
    fired = true;
    setTimeout(() => {
      void loseNow(k, 'load').then((rec) => latch.open(rec));
    }, 0);
  };
  const paths: PathName[] = path === 'webgpu' || path === 'webgl2' ? [path] : ['webgpu', 'webgl2'];
  if (!(path === 'webgpu' || path === 'webgl2')) k.log('probe', { kind: 'm1-path-missing', armed: paths });
  for (const p of paths) k.page.onDevice(p, fire);
  return latch;
}

function moved(a: Read, b: Read, kit: KitData): boolean {
  const pa = a.s?.player?.position;
  const pb = b.s?.player?.position;
  if (!isV3(pa) || !isV3(pb)) return false;
  const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
  const fa = a.s.player.facing;
  const fb = b.s.player.facing;
  const turned = typeof fa === 'number' && typeof fb === 'number' ? turnDeg(fa, fb) : 0;
  return d > need(kit, 'g10_move_m') || turned > need(kit, 'g10_turn_deg');
}

/**
 * The recovery (§5.7 steps 2 to 6): events drained every 100 ms; edge restored at device-restored; control
 * probes every 500 ms (W and S in turn, held 100 ms, right after a drawn frame, from rest) from
 * device-restored on (from m1:first-play for the loading loss); edge live and after at the first probe that
 * moves the player by G10's thresholds in the frame drawn next; edge gave-up loss_wait_ms after the loss.
 */
export async function recover(ctx: Ctx, rec: { moment: Moment; lost_wall: number | null; event_from?: number; load?: number }): Promise<void> {
  const k = lossKitOf(ctx);
  const kit = ctx.kit;
  const waitMs = need(kit, 'loss_wait_ms');
  const lostWall = rec.lost_wall ?? wallNow();
  const deadline = lostWall + waitMs;
  ctx.poster.small = true;
  const drainTimer = setInterval(() => ctx.rt.drain(), LOSS_DRAIN_MS);
  const ctl = new Ctl();
  const offRun = ctx.ctl.onAbort(() => ctl.abort());
  const left = (): number => Math.max(0, deadline - wallNow());
  try {
    // device-restored, in this page (the reloaded one, if the build reloaded)
    const from = rec.load === ctx.load && typeof rec.event_from === 'number' ? rec.event_from : 0;
    const restored = untilEvent(ctx, (e) => e.type === 'device-restored', from, left(), ctl).then((ev) => {
      if (ev) {
        lossLine(k, 'restored', ctx.rt.n, null, null);
        void ctx.poster.flush(5000);
      }
      return ev;
    });
    // when the control probes start
    if (rec.moment === 'load') {
      // the piece hadn't started: start at the first interactive frame, probe from first play
      const fif = await waitMark(ctx, 'm1:first-interactive-frame', left());
      if (fif !== null && ctx.rt.read?.s?.started !== true) await pressStart(ctx);
      const fp = await waitMark(ctx, 'm1:first-play', left());
      if (fp === null) return giveUp(ctx, k, lostWall);
    } else {
      const ev = await restored;
      if (!ev) return giveUp(ctx, k, lostWall);
    }
    let probe = 0;
    while (left() > 0) {
      const key = probe % 2 === 0 ? 'move_forward' : 'move_back';
      probe++;
      let base: Read | null = null;
      let sentN = -1;
      const sent = ctx.rt.afterFrame(true, (n, movingFlag, read) => {
        sentN = n;
        base = read;
        void ctx.input.press(key, { device: 'keys', hold: CONTROL_PROBE_HOLD_MS, after_frame: n, detail: { control_probe: probe, ...(movingFlag ? { moving: true } : {}) } });
      });
      const ok = await Promise.race([sent.then(() => true), new Promise<boolean>((res) => setTimeout(() => res(false), Math.min(left(), 5000)))]);
      if (!ok) {
        ctx.rt.cancelPresses();
        continue;
      }
      const next = await untilRead(ctx, (x) => x.n > sentN, 2000, ctl);
      const b0 = base as Read | null;
      if (b0 && next && next.n === sentN + 1 && moved(b0, next, kit)) {
        const wall = wallNow();
        ctx.poster.line('loss', { edge: 'live', wall, n: next.n, s: null, text: null });
        ctx.poster.line('loss', { edge: 'after', wall, n: next.n, s: next.s, text: visibleText() });
        void ctx.poster.flush(5000);
        ctx.summary.loss = { moment: rec.moment, way: ctx.load > 1 ? 'reload' : 'in-page', seconds: round3((wall - lostWall) / 1000), load: ctx.load, probes: probe };
        return;
      }
      await sleep(ctx, CONTROL_PROBE_EVERY_MS, ctl);
    }
    return giveUp(ctx, k, lostWall);
  } catch (err) {
    if (err instanceof Aborted) return;
    throw err;
  } finally {
    clearInterval(drainTimer);
    ctl.abort();
    offRun();
    ctx.poster.small = false;
  }
}

function giveUp(ctx: Ctx, k: LossKit, lostWall: number): void {
  lossLine(k, 'gave-up', ctx.rt.n, null, null);
  ctx.summary.loss = { moment: ctx.summary.loss_moment ?? null, way: 'none', seconds: null, load: ctx.load, waited_s: round3((wallNow() - lostWall) / 1000) };
}

export function lossKitOf(ctx: Ctx): LossKit {
  return {
    run: ctx.sw.run,
    route: ctx.route,
    load: ctx.load,
    poster: ctx.poster,
    rt: ctx.rt,
    page: ctx.page,
    kit: () => ctx.kit,
    driver: ctx.driver,
    chrome: ctx.chrome,
    ensureEnv: () => {},
    log: ctx.log,
  };
}

/** g6-loss-follow and g6-loss-chimes in their first load; g6-loss-load once the loss armed at load has come. */
export async function lossSequence(ctx: Ctx, moment: Moment, loadLoss: Latch<LossRecord> | null): Promise<void> {
  ctx.summary.loss_moment = moment;
  let rec: LossRecord;
  if (moment === 'load') {
    if (!loadLoss) throw new Error('the loading loss was not armed');
    const got = await Promise.race([loadLoss.wait(), new Promise<null>((res) => setTimeout(() => res(null), need(ctx.kit, 'loss_wait_ms')))]);
    if (!got) {
      ctx.log('probe', { kind: 'no-device-moment' });
      ctx.summary.loss = { moment, way: 'none', seconds: null, load: ctx.load, why: 'no device moment' };
      return;
    }
    rec = got;
  } else if (moment === 'follow') {
    await doSetup(ctx, 'grass-four-following');
    await sleep(ctx, G6_FOLLOW_DELAY_MS);
    rec = await loseNow(lossKitOf(ctx), 'follow');
  } else {
    await pressStart(ctx);
    await waitMark(ctx, 'm1:first-play', 120_000);
    const chime = new Latch<void>();
    const listener = (ev: { e: { type: string; n?: unknown } }): void => {
      if (ev.e.type === 'chime' && ev.e.n === G6_CHIME) chime.open();
    };
    ctx.rt.eventListeners.push(listener);
    const planCtl = new Ctl();
    const off = ctx.ctl.onAbort(() => planCtl.abort());
    const plan = playPlan(ctx, 'full', planCtl).then(
      () => 'ended' as const,
      (err) => {
        if (err instanceof Aborted) return 'aborted' as const;
        throw err;
      },
    );
    const first = await Promise.race([plan, chime.wait().then(() => 'chime' as const)]);
    planCtl.abort();
    off();
    ctx.input.releaseAll();
    if (first !== 'chime') {
      ctx.log('probe', { kind: 'no-chime', chime: G6_CHIME });
      ctx.summary.loss = { moment, way: 'none', seconds: null, load: ctx.load, why: `plan ended before chime ${G6_CHIME}` };
      return;
    }
    rec = await loseNow(lossKitOf(ctx), 'chimes');
  }
  await recover(ctx, rec);
}

/** A later load of a loss run (§5.7 step 3): the URL must be the run's own, and the navigation a reload. */
export async function resumeLoss(ctx: Ctx, pos: Record<string, unknown>): Promise<void> {
  const moment = (MOMENTS[ctx.route] ?? pos.moment) as Moment;
  ctx.summary.loss_moment = moment;
  ctx.summary.reload = { url_same: pos.url === location.href, nav_type: ctx.navType, load: ctx.load };
  if (pos.url !== location.href || ctx.navType !== 'reload') ctx.log('probe', { kind: 'reload-check', url_same: pos.url === location.href, nav_type: ctx.navType });
  await recover(ctx, { moment, lost_wall: typeof pos.lost_wall === 'number' ? pos.lost_wall : null, event_from: 0, load: typeof pos.load === 'number' ? pos.load : 1 });
}
