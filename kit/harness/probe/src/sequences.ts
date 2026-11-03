// The sequences (DESIGN.md §5.7, the ?route= ids): the registry, each id's mode, device and files, and what
// each plays. Route ids (R1 to R9) play their route files; the rest are the harness's own.

import {
  BOT_ARRIVE_MS,
  BOT_REACH_M,
  BUILDER_FRAMES_MS,
  BUILDER_MARK_WAIT_MS,
  BUILDER_SETUP_SHOT_MS,
  BURST_MS,
  FALL_WAIT_EXTRA_MS,
  FALL_WALK_SPEED,
  FRAMING_WAIT_MS,
  G10_CALL_SETTLE_MS,
  G10_FALL_INLAND_M,
  G10_FALL_PAST_M,
  G10_GAP_MS,
  G10_HOLD_MS,
  G12_DECLINE_EXTRA_MS,
  G12_MERGE_WAIT_MS,
  G2_ANSWER_WAIT_MS,
  G2_CALL_SETTLE_MS,
  G3_MOVE_HOLD_MS,
  GOLDEN_WAIT_MS,
  HELP_OFFER_WAIT_MS,
  HOOK_CALL_WAIT_MS,
  JUMP_PRESS_FRAMES,
  JUMP_STEP_LIMIT,
  JUMP_WALK_SPEED,
  K14_READ_MS,
  K14_WALK_SPEED,
  POST_WALK_SPEED,
  PRESS_HOLD_MS,
} from './consts.ts';
import { Bot, g1Plan, playPlan } from './bot.ts';
import { type Ctx, callHook, doSetup, playerPos, pressStart, sleep, untilEvent, untilRead, waitMark, waitReady } from './ctx.ts';
import { groundDist, keysFor, normXZ, padStick } from './geom.ts';
import { anchor, fetchGoldenJob, fetchRoute, need } from './kit.ts';
import { type LossRecord, lossSequence, MOMENTS } from './loss.ts';
import { type Read, RealClock, StepClock } from './modes.ts';
import { playRoute } from './route.ts';
import { checkEvents, checkState } from './shapes.ts';
import type { Action, DeviceName, GoldenJob, GoldenResult, HookEvent, ModeName, RouteFile, Speed, TouchDoes, V3 } from './types.ts';
import { Aborted, Ctl, errText, failRun, isObj, isV3, Latch, nowMs, round3, spreadIndex, stepMs } from './util.ts';

export interface SeqExtra {
  loadLoss: Latch<LossRecord> | null;
  golden: { job: Latch<GoldenJob>; done: Latch<GoldenResult> };
  firstPlay: { ready: unknown; at: number | null; fif_at: number | null } | null;
}

export interface SeqDef {
  id: string;
  modes: ModeName[]; // the first is the default (§5.7)
  device?: DeviceName; // the sequence plays with this device alone
  stepped?: boolean;
  /** Fetches nothing before m1:first-play, and starts with a click at the page's centre (download, load-check). */
  firstPlayFlow?: boolean;
  /** The window check (§5.4): 'start' for measured runs (the default in measure), 'load' for download, 'none'. */
  window?: 'start' | 'load' | 'none';
  needs: ('route' | 'bot' | 'g14' | 'g15')[];
  run(ctx: Ctx, extra: SeqExtra): Promise<void>;
}

const G1_IDS = ['g1-roof-barrel-grass', 'g1-roof-grass-barrel', 'g1-barrel-roof-grass', 'g1-barrel-grass-roof', 'g1-grass-roof-barrel', 'g1-grass-barrel-roof', 'g1-pair-roof-barrel', 'g1-pair-barrel-grass'];

/** Every id the registry knows besides the route files' (R1 to R9 come from kit data's ids.routes). */
export const SEQUENCE_IDS = [
  'warm-measure',
  'gpu-r9',
  'gpu-r9-lowest',
  'download',
  'load-check',
  'golden',
  ...G1_IDS,
  'g2-keys',
  'g2-pad',
  'g2-touch',
  'g2-targets',
  'g3-skip',
  'g6-loss-load',
  'g6-loss-follow',
  'g6-loss-chimes',
  'g10-response',
  'g10-baseline',
  'g10-falls',
  'g10-jump',
  'g12-ladder',
  'g12-merge',
  'g12-decline',
  'g14-sweep',
  'g14-spots-keys',
  'g14-spots-pad',
  'g14-spots-touch',
  'g15-close',
  'k14-pointing',
  'builder-check',
];

/** The route number of an R id (R1-vista → 1), or null. */
export function routeNumber(id: string): number | null {
  const m = /^R([1-9])-[a-z0-9-]+$/.exec(id);
  return m ? Number(m[1]) : null;
}

// ---- small shared pieces -------------------------------------------------------------------------------

const wallNow = (): number => round3(performance.timeOrigin + nowMs());

async function startPlay(ctx: Ctx, device: DeviceName = ctx.device): Promise<void> {
  await pressStart(ctx, device);
  const fp = await waitMark(ctx, 'm1:first-play', 120_000);
  if (fp === null) ctx.log('probe', { kind: 'no-first-play', waited_ms: 120_000 });
}

/** The busy main thread for 1.5 s (§5.10), so the driver can tell which process is the tab. */
async function burst(ctx: Ctx): Promise<void> {
  await ctx.phase('burst', 'start');
  if (ctx.driver) {
    try {
      await ctx.driver({ type: 'burst', ms: BURST_MS });
    } catch (err) {
      ctx.log('probe', { kind: 'driver-burst', error: errText(err) });
    }
  }
  const t0 = nowMs();
  let x = 0;
  while (nowMs() - t0 < BURST_MS) x += Math.sqrt(x + 1);
  void x;
  await ctx.phase('burst', 'end');
}

/** Plays a plan until it ends or `ms` passes on the run's clock, whichever is first. */
async function planFor(ctx: Ctx, plan: string, ms: number): Promise<'plan' | 'time'> {
  const planCtl = new Ctl();
  const off = ctx.ctl.onAbort(() => planCtl.abort());
  let failure: unknown = null;
  const p = playPlan(ctx, plan, planCtl).then(
    () => 'plan' as const,
    (err) => {
      if (!(err instanceof Aborted)) failure = err;
      return 'plan' as const;
    },
  );
  const t = sleep(ctx, Math.max(0, ms), planCtl).then(
    () => 'time' as const,
    () => 'time' as const,
  );
  const first = await Promise.race([p, t]);
  planCtl.abort();
  off();
  await p;
  ctx.input.releaseAll();
  if (failure) throw failure;
  return first;
}

/** The soak (§5.7): start, then plan full; every soak_every_ms a setup, round at-roost, edge-walk and all-following. */
async function soak(ctx: Ctx): Promise<void> {
  const soakMs = need(ctx.kit, 'soak_ms');
  const every = need(ctx.kit, 'soak_every_ms');
  const round = ['at-roost', 'edge-walk', 'all-following'];
  await ctx.phase('soak', 'start');
  const clock = ctx.rt.clock;
  const t0 = clock.now();
  await startPlay(ctx);
  let k = 0;
  while (clock.now() - t0 < soakMs) {
    const sliceEnd = Math.min(t0 + (k + 1) * every, t0 + soakMs);
    if (k > 0) await doSetup(ctx, round[(k - 1) % round.length]);
    const why = await planFor(ctx, 'full', sliceEnd - clock.now());
    if (why === 'plan' && sliceEnd > clock.now()) await sleep(ctx, sliceEnd - clock.now());
    k++;
  }
  ctx.summary.soak = { slices: k, ms: round3(clock.now() - t0) };
  await ctx.phase('soak', 'end');
}

function routeFile(ctx: Ctx, id: string): RouteFile {
  const f = ctx.files.routes.get(id);
  if (!f) failRun('route-file-missing', id);
  return f;
}

function r9Phases(ctx: Ctx, file: RouteFile, suffix: string): { name: string; from_ms: number | null }[] {
  const part = file.parts.find((p) => p.tier === ctx.tier);
  const last = need(ctx.kit, 'r9_last_ms');
  const ms = part && typeof part.ms === 'number' ? part.ms : null;
  return [
    { name: `R9-busiest${suffix}`, from_ms: null },
    ...(ms !== null ? [{ name: `R9-last15${suffix}`, from_ms: Math.max(0, ms - last) }] : []),
  ];
}

async function measuredR7(ctx: Ctx, k: number): Promise<void> {
  await playRoute(ctx, routeFile(ctx, 'R7-playthrough'), { stepped: false, everyFrame: false, phases: [{ name: `R7-playthrough#${k}`, from_ms: null }], tailAfterDone: true });
}

async function measuredR9(ctx: Ctx, k: number): Promise<void> {
  const f = routeFile(ctx, 'R9-busiest');
  await playRoute(ctx, f, { stepped: false, everyFrame: false, phases: r9Phases(ctx, f, `#${k}`) });
}

// ---- the route ids ---------------------------------------------------------------------------------------

async function seqRoute(ctx: Ctx): Promise<void> {
  const n = routeNumber(ctx.route);
  const file = routeFile(ctx, ctx.route);
  const stepped = ctx.mode === 'capture';
  const phases = n === 9 ? r9Phases(ctx, file, '') : n === 7 ? [{ name: 'R7-playthrough', from_ms: null }] : [];
  await playRoute(ctx, file, { stepped, everyFrame: stepped, phases, tailAfterDone: n === 7 });
}

// ---- measured jobs ---------------------------------------------------------------------------------------

async function seqWarm(ctx: Ctx): Promise<void> {
  await burst(ctx);
  await soak(ctx);
  const reps = need(ctx.kit, 'repeats');
  for (let k = 1; k <= reps; k++) {
    await measuredR7(ctx, k);
    await measuredR9(ctx, k);
  }
}

async function seqGpu(ctx: Ctx): Promise<void> {
  await burst(ctx);
  await soak(ctx);
  await measuredR7(ctx, 1);
  const reps = need(ctx.kit, 'repeats');
  for (let k = 1; k <= reps; k++) await measuredR9(ctx, k);
}

async function seqGpuLowest(ctx: Ctx): Promise<void> {
  const reps = need(ctx.kit, 'repeats');
  for (let k = 1; k <= reps; k++) await measuredR9(ctx, k);
}

/**
 * download and load-check after the mark (§5.7; test_hook.marks[m1:first-play].check, gap 17): the walk backs
 * off along the post-to-start line to post_from_m from the post's middle, then walks at the post. The reads
 * are every frame through it, posted, so the report checks post_min_m.
 */
async function seqFirstPlay(ctx: Ctx, extra: SeqExtra): Promise<void> {
  const kit = ctx.kit;
  const post = anchor(kit, 'collision_post');
  const start = anchor(kit, 'player_start');
  const fromM = need(kit, 'post_from_m');
  const d = normXZ([start[0] - post[0], start[2] - post[2]]);
  const away: [number, number] = d[0] === 0 && d[1] === 0 ? [0, 1] : d;
  const from: V3 = [post[0] + away[0] * fromM, start[1], post[2] + away[1] * fromM];
  ctx.rt.forceReads++;
  const wasPosting = ctx.rt.postStates;
  ctx.rt.postStates = true;
  let minM = Infinity;
  const watch = (r: Read): void => {
    const p = playerPos(r);
    if (p) minM = Math.min(minM, groundDist(p, post));
  };
  await ctx.phase('first-play-check', 'start');
  const walks: unknown[] = [];
  try {
    walks.push(await callHook(ctx, 'puppet.walk(back off)', () => ctx.hook.puppet.walk([from], POST_WALK_SPEED)));
    ctx.rt.readListeners.push(watch);
    walks.push(await callHook(ctx, 'puppet.walk(at the post)', () => ctx.hook.puppet.walk([[post[0], start[1], post[2]]], POST_WALK_SPEED)));
  } finally {
    ctx.rt.readListeners.splice(ctx.rt.readListeners.indexOf(watch), 1);
    ctx.rt.forceReads--;
    ctx.rt.postStates = wasPosting;
    await ctx.phase('first-play-check', 'end');
  }
  ctx.summary.first_play = {
    mark_ms: extra.firstPlay?.at ?? null,
    first_interactive_frame_ms: extra.firstPlay?.fif_at ?? null,
    ready_at_mark: extra.firstPlay?.ready ?? null,
    walks: walks.map((w) => (typeof w === 'string' ? w : null)),
    from: from.map(round3),
    min_m: Number.isFinite(minM) ? round3(minM) : null,
    post_min_m: need(kit, 'post_min_m'),
  };
}

/** golden (§5.7, §7.7): hands the job to the build, waits up to 120 s for goldenDone, posts the result. */
async function seqGolden(ctx: Ctx, extra: SeqExtra): Promise<void> {
  const job = await fetchGoldenJob(ctx.sw.run);
  extra.golden.job.open(job);
  const result = await Promise.race([extra.golden.done.wait(), new Promise<null>((res) => setTimeout(() => res(null), GOLDEN_WAIT_MS))]);
  if (!result) failRun('golden-timeout', { waited_ms: GOLDEN_WAIT_MS });
  ctx.poster.line('golden', result);
  ctx.summary.golden = { job: job.id, cases: Array.isArray(result.cases) ? result.cases.length : null };
}

// ---- G1, G2, G3 ----------------------------------------------------------------------------------------

async function seqG1(ctx: Ctx): Promise<void> {
  const plan = g1Plan(ctx.route);
  if (!plan) failRun('unknown-sequence', ctx.route);
  await startPlay(ctx);
  await playPlan(ctx, plan, ctx.ctl);
}

async function seqG2Device(ctx: Ctx): Promise<void> {
  await startPlay(ctx, ctx.device);
  await playPlan(ctx, 'full', ctx.ctl, ctx.device);
}

function targetsOf(r: Read | null): { does: TouchDoes; rect: [number, number, number, number] }[] {
  const list = r?.s?.touch_targets;
  return Array.isArray(list) ? list.filter((t) => t && typeof t.does === 'string' && Array.isArray(t.rect) && t.rect.length === 4) : [];
}

/** Walks the start-roost path (with the run's device) from setup start until the framing starts. */
async function walkToFraming(ctx: Ctx, device: DeviceName): Promise<HookEvent | null> {
  const from = ctx.rt.eventCount;
  const ctl = new Ctl();
  const off = ctx.ctl.onAbort(() => ctl.abort());
  const bot = new Bot(ctx, ctl, 'to-framing', device);
  let failure: unknown = null;
  const walking = bot.walk('start-roost', bot.path('start-roost')).catch((err) => {
    if (!(err instanceof Aborted)) failure = err;
  });
  const ev = await untilEvent(ctx, (e) => e.type === 'framing-start', from, 120_000);
  ctl.abort();
  off();
  await walking;
  ctx.input.releaseAll();
  if (failure && !ev) throw failure;
  return ev ? ev.e : null;
}

/** g2-targets (gap 39): each target's size, and taps touch_offset_px from its middle along each axis. */
async function seqG2Targets(ctx: Ctx): Promise<void> {
  const kit = ctx.kit;
  const off = need(kit, 'touch_offset_px');
  const sizes: Record<string, [number, number]> = {};
  const taps: Record<string, unknown>[] = [];
  const note = (r: Read | null): void => {
    for (const t of targetsOf(r)) {
      const s = sizes[t.does];
      sizes[t.does] = s ? [Math.min(s[0], t.rect[2]), Math.min(s[1], t.rect[3])] : [t.rect[2], t.rect[3]];
    }
  };
  ctx.rt.readListeners.push(note);
  const offsets: { axis: string; d: [number, number] }[] = [
    { axis: 'x', d: [off, 0] },
    { axis: 'y', d: [0, off] },
  ];
  const tap = async (does: TouchDoes, d: [number, number]): Promise<boolean> => {
    const r = await untilRead(ctx, (x) => targetsOf(x).some((t) => t.does === does), 5000);
    if (!r) return false;
    return ctx.input.press(does, { device: 'touch', offset: d, detail: { g2: does } });
  };
  try {
    // start: one tap per load, so only along x (the start target goes once the piece starts)
    await waitMark(ctx, 'm1:first-interactive-frame', 120_000);
    ctx.input.begin();
    const sent = await tap('start', offsets[0].d);
    const started = sent ? await untilRead(ctx, (x) => x.s?.started === true, G2_ANSWER_WAIT_MS) : null;
    taps.push({ does: 'start', axis: 'x', sent, answered: !!started });
    await waitMark(ctx, 'm1:first-play', 120_000);
    // jump, from at-roost
    await doSetup(ctx, 'at-roost');
    for (const o of offsets) {
      await untilRead(ctx, (x) => x.s?.player?.grounded === true, 5000);
      const s2 = await tap('jump', o.d);
      const ans = s2 ? await untilRead(ctx, (x) => x.s?.player?.grounded === false, G2_ANSWER_WAIT_MS) : null;
      taps.push({ does: 'jump', axis: o.axis, sent: s2, answered: !!ans });
      await untilRead(ctx, (x) => x.s?.player?.grounded === true, 5000);
      await sleep(ctx, 300);
    }
    // tap_tassel: a roost-core-call to tapTassel
    for (const o of offsets) {
      const from = ctx.rt.eventCount;
      const s3 = await tap('tap_tassel', o.d);
      const ev = s3 ? await untilEvent(ctx, (e) => e.type === 'roost-core-call' && e.call === 'tapTassel', from, G2_ANSWER_WAIT_MS) : null;
      taps.push({ does: 'tap_tassel', axis: o.axis, sent: s3, answered: !!ev });
    }
    // call_tassel: each tap from setup at-roost again, 1 s after its first drawn frame
    for (const o of offsets) {
      await doSetup(ctx, 'at-roost');
      await sleep(ctx, G2_CALL_SETTLE_MS);
      const from = ctx.rt.eventCount;
      const s4 = await tap('call_tassel', o.d);
      const ev = s4 ? await untilEvent(ctx, (e) => e.type === 'ask-way', from, G2_ANSWER_WAIT_MS) : null;
      taps.push({ does: 'call_tassel', axis: o.axis, sent: s4, answered: !!ev });
    }
    // skip: during a framing, reached by walking from setup start
    for (const o of offsets) {
      await doSetup(ctx, 'start');
      const from = ctx.rt.eventCount;
      const fs = await walkToFraming(ctx, 'touch');
      const s5 = fs ? await tap('skip_camera_help', o.d) : false;
      const ev = s5 ? await untilEvent(ctx, (e) => e.type === 'framing-end', from, G2_ANSWER_WAIT_MS) : null;
      taps.push({ does: 'skip_camera_help', axis: o.axis, sent: s5, answered: !!ev && ev.e.skipped === true });
    }
  } finally {
    ctx.rt.readListeners.splice(ctx.rt.readListeners.indexOf(note), 1);
  }
  ctx.summary.g2_targets = { sizes, min_px: need(kit, 'touch_min_px'), offset_px: off, taps };
}

/** g3-skip (gap 40): a whole framing, Escape during one, a move during one. */
async function seqG3(ctx: Ctx): Promise<void> {
  const out: Record<string, unknown> = {};
  await startPlay(ctx, 'keys');
  // the framing's length
  await doSetup(ctx, 'start');
  let from = ctx.rt.eventCount;
  const fs1 = await walkToFraming(ctx, 'keys');
  const end1 = fs1 ? await untilEvent(ctx, (e) => e.type === 'framing-end', from, need(ctx.kit, 'framing_max_ms') + FRAMING_WAIT_MS) : null;
  out.whole = { started: !!fs1, ended: !!end1, skipped: end1 ? end1.e.skipped === true : null, ms: fs1 && end1 && typeof fs1.time_ms === 'number' && typeof end1.e.time_ms === 'number' ? round3(end1.e.time_ms - fs1.time_ms) : null };
  // Escape during it
  await doSetup(ctx, 'start');
  from = ctx.rt.eventCount;
  const fs2 = await walkToFraming(ctx, 'keys');
  if (fs2) await ctx.input.press('skip_camera_help', { device: 'keys', detail: { g3: 'escape' } });
  const end2 = fs2 ? await untilEvent(ctx, (e) => e.type === 'framing-end', from, need(ctx.kit, 'framing_max_ms') + FRAMING_WAIT_MS) : null;
  out.escape = { started: !!fs2, skipped: end2 ? end2.e.skipped === true : null };
  // a move during it
  await doSetup(ctx, 'start');
  from = ctx.rt.eventCount;
  const fs3 = await walkToFraming(ctx, 'keys');
  let movedM: number | null = null;
  if (fs3) {
    await untilRead(ctx, () => true, 1000);
    const before = playerPos(ctx.rt.read);
    await ctx.input.press('move_forward', { device: 'keys', hold: G3_MOVE_HOLD_MS, detail: { g3: 'move' } });
    const after = await untilRead(ctx, () => true, 1000);
    const a = playerPos(after);
    if (before && a) movedM = round3(Math.hypot(a[0] - before[0], a[1] - before[1], a[2] - before[2]));
  }
  out.move = { started: !!fs3, moved_m: movedM };
  ctx.summary.g3 = out;
}

// ---- G6 --------------------------------------------------------------------------------------------------

async function seqLoss(ctx: Ctx, extra: SeqExtra): Promise<void> {
  const moment = MOMENTS[ctx.route];
  await lossSequence(ctx, moment, extra.loadLoss);
}

// ---- G10 -------------------------------------------------------------------------------------------------

/** g10-response and g10-baseline (§5.5, §5.7, gap 43). */
async function seqG10(ctx: Ctx, none: boolean): Promise<void> {
  const count = need(ctx.kit, 'g10_inputs');
  await doSetup(ctx, 'at-roost');
  let k = 0;
  const one = async (action: Action, kind: string, hold: number): Promise<void> => {
    const idx = k++;
    await ctx.rt.afterFrame(true, (n, moving, read) => {
      const detail: Record<string, unknown> = { g10: kind, k: idx, frame: typeof read?.s?.frame === 'number' ? read.s.frame : null };
      if (moving) detail.moving = true;
      if (none) ctx.input.log(action, { ...detail, none: true }, n, 'keys');
      else void ctx.input.press(action, { device: 'keys', hold, after_frame: n, detail });
    });
    await sleep(ctx, Math.max(G10_GAP_MS, hold));
  };
  for (let i = 0; i < count; i++) await one(i % 2 === 0 ? 'move_forward' : 'move_back', 'move', G10_HOLD_MS);
  for (let i = 0; i < count; i++) await one('jump', 'jump', PRESS_HOLD_MS);
  for (let i = 0; i < count; i++) {
    await doSetup(ctx, 'at-roost');
    await sleep(ctx, G10_CALL_SETTLE_MS);
    await one('call_tassel', 'call', PRESS_HOLD_MS);
  }
  ctx.summary.g10 = { presses: k, none };
}

/** g10-falls (gap 45): from all-following, to 3 m inland toward anchor.roost, then 2 m past the edge. */
async function seqFalls(ctx: Ctx): Promise<void> {
  const kit = ctx.kit;
  const pts = kit.edge_points ?? [];
  const count = need(kit, 'g10_falls');
  if (!pts.length) failRun('no-edge-points');
  const roost = anchor(kit, 'roost');
  const wait = need(kit, 'fall_ms') + FALL_WAIT_EXTRA_MS;
  const falls: Record<string, unknown>[] = [];
  for (let k = 0; k < count; k++) {
    if (ctx.sw.fall !== null && ctx.sw.fall !== k + 1) continue;
    const i = spreadIndex(k, count, pts.length);
    const e = pts[i];
    const inward = normXZ([roost[0] - e[0], roost[2] - e[2]]);
    const inland: V3 = [e[0] + inward[0] * G10_FALL_INLAND_M, e[1], e[2] + inward[1] * G10_FALL_INLAND_M];
    const past: V3 = [e[0] - inward[0] * G10_FALL_PAST_M, e[1], e[2] - inward[1] * G10_FALL_PAST_M];
    await doSetup(ctx, 'all-following');
    await ctx.phase(`fall#${k + 1}`, 'start');
    const w1 = await callHook(ctx, 'puppet.walk(inland)', () => ctx.hook.puppet.walk([inland], FALL_WALK_SPEED));
    const from = ctx.rt.eventCount;
    const walk2 = callHook(ctx, 'puppet.walk(past the edge)', () => ctx.hook.puppet.walk([past], FALL_WALK_SPEED));
    const start = await Promise.race([untilEvent(ctx, (x) => x.type === 'fall-start', from, wait), walk2.then(() => null)]);
    const fs = start ?? (await untilEvent(ctx, (x) => x.type === 'fall-start', from, 1000));
    const fr = fs ? await untilEvent(ctx, (x) => x.type === 'fall-return', from, wait) : null;
    falls.push({ k: k + 1, index: i, edge: e, walk_inland: typeof w1 === 'string' ? w1 : null, fall_start: !!fs, fall_return_s: fr && typeof fr.e.seconds === 'number' ? fr.e.seconds : null });
    await ctx.phase(`fall#${k + 1}`, 'end');
  }
  ctx.summary.falls = falls;
}

/** Holds a ground direction with the device while stepping (g10-jump runs off a ledge by input). */
function holdDirection(ctx: Ctx, dir: [number, number] | null, r: Read | null): void {
  const cam = r?.s?.camera;
  if (!dir || !cam || !isV3(cam.position) || !isV3(cam.target)) {
    ctx.input.setStick(0, 0);
    ctx.input.setKeys([], false);
    return;
  }
  if (ctx.device === 'keys') ctx.input.setKeys(keysFor(dir, cam.position, cam.target), false);
  else {
    const [x, y] = padStick(dir, cam.position, cam.target, 1);
    ctx.input.setStick(x, y);
  }
}

function jumpDown(ctx: Ctx, down: boolean): void {
  if (ctx.device === 'keys') {
    const code = ctx.input.keyCodeFor('jump');
    if (code) (down ? ctx.input.keyDown(code) : ctx.input.keyUp(code));
  } else {
    const b = ctx.input.buttonFor('jump');
    if (b !== null) ctx.input.pad.setButton(b, down);
  }
}

/** g10-jump (check, stepped; gap 46): coyote and buffer jumps at bot.json's spots. */
async function seqJump(ctx: Ctx): Promise<void> {
  const bot = ctx.files.bot;
  if (!bot) failRun('bot-file-missing');
  const grace = need(ctx.kit, 'jump_grace_ms');
  const max = need(ctx.kit, 'g10_jumps');
  await waitReady(ctx);
  await callHook(ctx, 'pause()', () => ctx.hook.pause());
  const clock = new StepClock(ctx.rt, need(ctx.kit, 'capture_fps'));
  ctx.rt.clock = clock;
  const results: Record<string, unknown>[] = [];
  const step = async (): Promise<Read> => {
    const r = await clock.stepOnce();
    if (clock.failure) failRun('step-failed', clock.failure);
    const latest = r ?? ctx.rt.read;
    if (!latest) failRun('no-state');
    return latest;
  };
  /** Steps until pred, up to JUMP_STEP_LIMIT frames; gives the frame count and the read. */
  const stepUntil = async (pred: (r: Read) => boolean): Promise<{ k: number; r: Read } | null> => {
    for (let k = 1; k <= JUMP_STEP_LIMIT; k++) {
      const r = await step();
      if (pred(r)) return { k, r };
    }
    return null;
  };
  /** Setup at-roost, puppet walk to the spot, then the run-off by input; returns frames counted from the run-off. */
  const approach = async (spot: { from: V3; dir: V3 }): Promise<{ dir: [number, number] }> => {
    ctx.input.releaseAll();
    await callHook(ctx, 'setup(at-roost)', () => ctx.hook.setup('at-roost'));
    clock.restart();
    await step();
    let settled = false;
    void Promise.resolve(ctx.hook.puppet.walk([spot.from], JUMP_WALK_SPEED)).then(
      () => (settled = true),
      () => (settled = true),
    );
    for (let k = 0; k < JUMP_STEP_LIMIT * 4 && !settled; k++) await step();
    const dir = normXZ([spot.dir[0], spot.dir[2]]);
    return { dir };
  };
  try {
    for (const spot of (bot.jumps?.coyote ?? []).slice(0, max)) {
      const { dir } = await approach(spot);
      let r = ctx.rt.read;
      holdDirection(ctx, dir, r);
      const left = await stepUntil((x) => {
        holdDirection(ctx, dir, x);
        return x.s?.player?.grounded === false;
      });
      if (!left) {
        results.push({ id: spot.id, kind: 'coyote', left: false });
        continue;
      }
      // the last frame within jump_grace_ms of leaving the ground: frame j after it with the steps' sum ≤ grace
      const kNow = clock.now();
      let j = 0;
      let sum = 0;
      for (let q = 1; q < 100; q++) {
        sum += stepMs(Math.round(kNow / (1000 / need(ctx.kit, 'capture_fps'))) + q, need(ctx.kit, 'capture_fps'));
        if (sum > grace) break;
        j = q;
      }
      for (let q = 1; q < j; q++) {
        r = await step();
        holdDirection(ctx, dir, r);
      }
      const pressN = ctx.rt.n + 1;
      ctx.input.log('jump', { g10: 'coyote', spot: spot.id, frames_after_leaving: j }, null);
      jumpDown(ctx, true);
      for (let q = 0; q < JUMP_PRESS_FRAMES; q++) {
        r = await step();
        holdDirection(ctx, dir, r);
      }
      jumpDown(ctx, false);
      const land = await stepUntil((x) => x.s?.player?.grounded === true);
      results.push({ id: spot.id, kind: 'coyote', left_n: left.r.n, press_n: pressN, landed: !!land });
      holdDirection(ctx, null, null);
    }
    for (const spot of (bot.jumps?.buffer ?? []).slice(0, max)) {
      // the dry run: how many frames from the run-off to the landing
      let { dir } = await approach(spot);
      const dryLeft = await stepUntil((x) => {
        holdDirection(ctx, dir, x);
        return x.s?.player?.grounded === false;
      });
      let total = dryLeft ? dryLeft.k : 0;
      const dryLand = dryLeft
        ? await stepUntil((x) => {
            holdDirection(ctx, dir, x);
            return x.s?.player?.grounded === true;
          })
        : null;
      holdDirection(ctx, null, null);
      if (!dryLeft || !dryLand) {
        results.push({ id: spot.id, kind: 'buffer', dry_run: false });
        continue;
      }
      total += dryLand.k;
      // the real run: the same input, and jump at the first frame within jump_grace_ms of the landing
      ({ dir } = await approach(spot));
      const fps = need(ctx.kit, 'capture_fps');
      const base = Math.round(clock.now() / (1000 / fps));
      let pressAt = total;
      let sum = 0;
      for (let q = total; q > 1; q--) {
        sum += stepMs(base + q, fps);
        if (sum > grace) break;
        pressAt = q;
      }
      let pressN: number | null = null;
      for (let q = 1; q <= total + 30; q++) {
        if (q === pressAt) {
          pressN = ctx.rt.n + 1;
          ctx.input.log('jump', { g10: 'buffer', spot: spot.id, frames_before_landing: total - q }, null);
          jumpDown(ctx, true);
        }
        if (pressN !== null && q === pressAt + Math.max(JUMP_PRESS_FRAMES, total - pressAt + 1)) jumpDown(ctx, false);
        const r = await step();
        holdDirection(ctx, dir, r);
      }
      jumpDown(ctx, false);
      holdDirection(ctx, null, null);
      results.push({ id: spot.id, kind: 'buffer', landing_after: total, press_at: pressAt, press_n: pressN });
    }
  } finally {
    ctx.input.releaseAll();
    if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
    try {
      ctx.hook.resume();
    } catch {
      /* ending */
    }
  }
  ctx.summary.jumps = results;
}

// ---- G12 -------------------------------------------------------------------------------------------------

async function seqG12(ctx: Ctx, kind: 'ladder' | 'merge' | 'decline'): Promise<void> {
  await doSetup(ctx, 'at-roost-help');
  if (kind === 'ladder') {
    await playPlan(ctx, 'help-all', ctx.ctl);
    return;
  }
  const from = ctx.rt.eventCount;
  const offer = await untilEvent(ctx, (e) => e.type === 'help-offer', from, HELP_OFFER_WAIT_MS);
  if (!offer) {
    ctx.summary.g12 = { offer: false };
    return;
  }
  if (kind === 'merge') {
    await ctx.input.press('tap_tassel', { detail: { g12: 'merge', tap: 1 } });
    await sleep(ctx, need(ctx.kit, 'g12_merge_ms'));
    await ctx.input.press('tap_tassel', { detail: { g12: 'merge', tap: 2 } });
    await sleep(ctx, G12_MERGE_WAIT_MS);
  } else {
    await sleep(ctx, need(ctx.kit, 'offer_open_ms') + need(ctx.kit, 'declined_quiet_ms') + G12_DECLINE_EXTRA_MS);
  }
  ctx.summary.g12 = { offer: true, kind };
}

// ---- G14, G15, K14 ---------------------------------------------------------------------------------------

/** g14-sweep (check, stepped at sweep_hz): every solid's walks, with stills from both cameras as each settles. */
async function seqSweep(ctx: Ctx): Promise<void> {
  const g14 = ctx.files.g14;
  if (!g14) failRun('g14-file-missing');
  const hz = need(ctx.kit, 'sweep_hz');
  const speed = need(ctx.kit, 'sweep_m_per_s');
  await waitReady(ctx);
  await callHook(ctx, 'pause()', () => ctx.hook.pause());
  const clock = new StepClock(ctx.rt, hz);
  ctx.rt.clock = clock;
  const results: Record<string, unknown>[] = [];
  const step = async (): Promise<Read | null> => {
    const r = await clock.stepOnce();
    if (clock.failure) failRun('step-failed', clock.failure);
    return r;
  };
  const still = async (name: string): Promise<void> => {
    await step();
    if (ctx.driver) {
      try {
        await ctx.driver({ type: 'frame', n: ctx.rt.n, piece_ms: round3(clock.now()), still: { name, crops: [] } });
      } catch (err) {
        ctx.log('probe', { kind: 'driver-frame', error: errText(err) });
      }
    }
  };
  try {
    for (const solid of g14.solids ?? []) {
      for (let wi = 0; wi < (solid.walks ?? []).length; wi++) {
        const walk = solid.walks[wi];
        ctx.input.releaseAll();
        await callHook(ctx, `setup(${walk.setup})`, () => ctx.hook.setup(walk.setup));
        clock.restart();
        await step();
        ctx.hook.camera.auto();
        const pts: V3[] = [...walk.points];
        const last = pts[pts.length - 1];
        if (isV3(walk.beyond) && (!last || walk.beyond.some((v, i) => v !== last[i]))) pts.push(walk.beyond);
        let length = 0;
        let prev = playerPos(ctx.rt.read);
        for (const p of pts) {
          if (prev) length += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
          prev = p;
        }
        let settled: string | null = null;
        void Promise.resolve(ctx.hook.puppet.walk(pts, speed)).then(
          (v) => (settled = typeof v === 'string' ? v : 'settled'),
          (err) => (settled = `threw: ${errText(err)}`),
        );
        const limit = Math.ceil(((length / speed) * 2 + 15) * hz);
        for (let k = 0; k < limit && settled === null; k++) await step();
        await still(`${solid.id}-${wi + 1}-auto`);
        if (Array.isArray(walk.side_camera) && walk.side_camera.length) {
          ctx.hook.camera.play(walk.side_camera);
          await step();
          await still(`${solid.id}-${wi + 1}-side`);
          ctx.hook.camera.auto();
        }
        results.push({ solid: solid.id, walk: wi + 1, settled: settled ?? 'not settled', at: playerPos(ctx.rt.read)?.map(round3) ?? null });
      }
    }
  } finally {
    ctx.input.releaseAll();
    if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
    try {
      ctx.hook.resume();
    } catch {
      /* ending */
    }
  }
  ctx.summary.sweep = results;
}

/**
 * Whether a walk that stopped at a point got there, within BOT_REACH_M (and, with `height`, within 1 m of the point's
 * height), as the bot counts a point reached (§5.6, §9.3 G14): first the bot's own count, its prediction of the
 * player's feet (the read's position plus velocity × the read's age) when it counted the walk's last point reached;
 * failing that, the player's own position in the frames after the stop, until it is there, stops getting closer, or
 * BOT_ARRIVE_MS has passed. The read the bot stopped on can be a few millimetres or centimetres short of where its
 * prediction put the player (Changes during build, Integration item 11).
 */
async function arrives(ctx: Ctx, bot: Bot, at: V3, height: boolean): Promise<boolean> {
  const near = (p: V3 | null): boolean => !!p && groundDist(p, at) <= BOT_REACH_M && (!height || Math.abs(p[1] - at[1]) < 1);
  if (near(bot.arrivedAt)) return true;
  let p = playerPos(ctx.rt.read);
  if (near(p)) return true;
  let best = p ? groundDist(p, at) : Infinity;
  let flat = 0;
  const t0 = nowMs();
  while (flat < 3 && nowMs() - t0 < BOT_ARRIVE_MS) {
    p = playerPos(await bot.tick());
    if (near(p)) return true;
    const d = p ? groundDist(p, at) : Infinity;
    if (d < best - 0.0005) {
      best = d;
      flat = 0;
    } else flat++;
  }
  return false;
}

/** g14-spots-* (§9.3 G14): every spot with each verb, from setup start, and the walk back to player_start. */
async function seqSpots(ctx: Ctx): Promise<void> {
  const g14 = ctx.files.g14;
  if (!g14) failRun('g14-file-missing');
  const device = ctx.device;
  const home = anchor(ctx.kit, 'player_start');
  const results: Record<string, unknown>[] = [];
  await startPlay(ctx, device);
  for (const spot of g14.spots ?? []) {
    const verbs = spot.verbs?.[device] ?? [];
    if (!verbs.length) continue;
    const ground = verbs.filter((v) => v === 'walk' || v === 'run') as Speed[];
    const passes: (Speed | null)[] = ground.length ? (device === 'touch' ? ['walk'] : ground) : [null];
    for (const pass of passes) {
      await doSetup(ctx, 'start');
      const bot = new Bot(ctx, ctx.ctl, `spots:${spot.id}:${pass ?? verbs.join('+')}`, device);
      const there = spot.there ?? [];
      for (let i = 0; i < there.length; i++) {
        const name = `there ${spot.id} ${i + 1}`;
        const last = i === there.length - 1;
        if (last && verbs.includes('push')) await bot.pushAlong(name, { ...there[i], speed: pass ?? there[i].speed });
        else await bot.walk(name, there[i], { stop: last, speed: pass ?? there[i].speed });
      }
      const reached = await arrives(ctx, bot, spot.at, true);
      const back = spot.back ?? [];
      for (let i = 0; i < back.length; i++) await bot.walk(`back ${spot.id} ${i + 1}`, back[i], { stop: i === back.length - 1, speed: pass ?? back[i].speed });
      const backArrived = await arrives(ctx, bot, home, false);
      results.push({ spot: spot.id, pass: pass ?? 'verbs', verbs, reached, back_arrived: backArrived });
    }
  }
  ctx.summary.spots = results;
}

/** g15-close: each of kit/routes/'s close moments, played stepped with its stills (§9.3 G15). */
async function seqG15(ctx: Ctx): Promise<void> {
  const ids = Object.keys(ctx.kit.route_files ?? {}).filter((k) => k.startsWith('g15-'));
  if (!ids.length) failRun('g15-files-missing');
  for (const id of ids) {
    const file = ctx.files.routes.get(id) ?? (await fetchRoute(id));
    await ctx.phase(id, 'start');
    await playRoute(ctx, file, { stepped: true, everyFrame: false });
    await ctx.phase(id, 'end');
  }
  ctx.summary.g15 = { moments: ids };
}

/** k14-pointing (§9.5 K14): each spot's walk from at-roost, then E right after a drawn frame, from rest. */
async function seqK14(ctx: Ctx): Promise<void> {
  const bot = ctx.files.bot;
  if (!bot) failRun('bot-file-missing');
  const results: Record<string, unknown>[] = [];
  for (const spot of bot.k14_spots ?? []) {
    await doSetup(ctx, 'at-roost');
    const walked = await callHook(ctx, `puppet.walk(${spot.id})`, () => ctx.hook.puppet.walk(spot.path, K14_WALK_SPEED));
    const from = ctx.rt.eventCount;
    await ctx.rt.afterFrame(true, (n, moving, read) => {
      void ctx.input.press('call_tassel', { device: 'keys', after_frame: n, detail: { k14: spot.id, goal: spot.goal, frame: typeof read?.s?.frame === 'number' ? read.s.frame : null, ...(moving ? { moving: true } : {}) } });
    });
    await sleep(ctx, K14_READ_MS);
    const ask = ctx.rt.eventsSince(from, (e) => e.type === 'ask-way')[0];
    results.push({ spot: spot.id, goal: spot.goal, walk: typeof walked === 'string' ? walked : null, ask_way: ask ? ask.e.goal ?? null : null });
  }
  ctx.summary.k14 = results;
}

// ---- builder-check ---------------------------------------------------------------------------------------

function pct(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return round3(sorted[i]);
}

/** builder-check (§10.1): the hook, the marks, 5 s of drawn() intervals after start, and an optional setup. */
async function seqBuilderCheck(ctx: Ctx): Promise<void> {
  const kit = ctx.kit;
  const hook = ctx.hook;
  const functions = kit.ids.functions ?? [];
  const missing: string[] = [];
  const wrong: { path: string; expected: string; got: string }[] = [];
  for (const name of functions) {
    const parts = name.split('.');
    let v: unknown = hook;
    for (const p of parts) v = isObj(v) || typeof v === 'function' ? (v as Record<string, unknown>)[p] : undefined;
    const want = name === 'version' ? 'string' : name === 'events' ? 'array' : 'function';
    const got = v === undefined ? 'undefined' : Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
    if (got === 'undefined') missing.push(name);
    else if (got !== want) wrong.push({ path: name, expected: want, got });
  }
  let stateReport: unknown = null;
  try {
    stateReport = checkState(hook.state(), kit.hook?.state ?? {});
  } catch (err) {
    stateReport = { error: errText(err) };
  }
  const evs = ctx.rt.events.map((e) => e.e);
  const eventsReport = checkEvents(evs, kit.hook?.events ?? {});
  const marks: Record<string, unknown> = {};
  const fif = await waitMark(ctx, 'm1:first-interactive-frame', BUILDER_MARK_WAIT_MS);
  marks.first_interactive_frame_ms = fif === null ? null : round3(fif);
  const started = await pressStart(ctx);
  marks.start_pressed = true;
  marks.started = started;
  const fp = await waitMark(ctx, 'm1:first-play', BUILDER_MARK_WAIT_MS);
  marks.first_play_ms = fp === null ? null : round3(fp);
  marks.ok = fif !== null && fp !== null && started;
  // drawn() intervals over 5 s after start
  const times: number[] = [];
  const t0 = nowMs();
  let lastN = ctx.rt.n;
  let last: number | null = null;
  while (nowMs() - t0 < BUILDER_FRAMES_MS) {
    await ctx.rt.nextDrawn(1000);
    if (ctx.rt.n !== lastN) {
      lastN = ctx.rt.n;
      const t = ctx.rt.lastDrawnAt;
      if (last !== null) times.push(t - last);
      last = t;
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  const frames = { n: times.length, p50: pct(sorted, 0.5), p95: pct(sorted, 0.95), p99: pct(sorted, 0.99) };
  const st = stateReport as { missing?: unknown[]; wrong_type?: unknown[] } | null;
  const hookOk = !missing.length && !wrong.length && !!st && Array.isArray(st.missing) && !st.missing.length && Array.isArray(st.wrong_type) && !st.wrong_type.length && !eventsReport.missing.length && !eventsReport.wrong_type.length;
  // Written before the setup, so a setup() that throws keeps the hook check, the marks and the frames already
  // measured (Builder-check unit, "Found while testing"); the setup's own result replaces `setup` after it.
  const report = {
    hook: { ok: hookOk && hook.version === kit.hook_version, version: typeof hook.version === 'string' ? hook.version.slice(0, 64) : null, missing, wrong_type: wrong, state: stateReport, events: eventsReport },
    marks,
    frames,
    setup: ctx.sw.setup ? ({ name: ctx.sw.setup, ok: false, why: 'the setup did not finish' } as Record<string, unknown>) : null,
    wall: wallNow(),
  };
  ctx.summary.builder_check = report;
  if (ctx.sw.setup) {
    try {
      await doSetup(ctx, ctx.sw.setup);
      await ctx.phase('builder-setup', 'start');
      await sleep(ctx, BUILDER_SETUP_SHOT_MS);
      await ctx.phase('builder-setup', 'end');
      report.setup = { name: ctx.sw.setup, ok: true };
    } catch (err) {
      report.setup = { name: ctx.sw.setup, ok: false, why: `setup('${ctx.sw.setup}') failed: ${errText(err)}` };
      throw err;
    } finally {
      report.wall = wallNow();
    }
  }
}

// ---- the registry ----------------------------------------------------------------------------------------

const measure: ModeName[] = ['measure'];
const check: ModeName[] = ['check'];

const TABLE: Record<string, Omit<SeqDef, 'id'>> = {
  'warm-measure': { modes: measure, needs: ['route', 'bot'], run: seqWarm },
  'gpu-r9': { modes: measure, needs: ['route', 'bot'], run: seqGpu },
  'gpu-r9-lowest': { modes: measure, needs: ['route', 'bot'], run: seqGpuLowest },
  download: { modes: measure, firstPlayFlow: true, window: 'load', needs: [], run: seqFirstPlay },
  'load-check': { modes: check, firstPlayFlow: true, needs: [], run: seqFirstPlay },
  golden: { modes: measure, window: 'none', needs: [], run: seqGolden }, // mode "none" in §5.7: measure's light reads, no window check
  'g2-keys': { modes: check, device: 'keys', needs: ['bot'], run: seqG2Device },
  'g2-pad': { modes: check, device: 'pad', needs: ['bot'], run: seqG2Device },
  'g2-touch': { modes: check, device: 'touch', needs: ['bot'], run: seqG2Device },
  'g2-targets': { modes: check, device: 'touch', needs: ['bot'], run: seqG2Targets },
  'g3-skip': { modes: check, device: 'keys', needs: ['bot'], run: seqG3 },
  'g6-loss-load': { modes: check, needs: [], run: seqLoss },
  'g6-loss-follow': { modes: check, needs: [], run: seqLoss },
  'g6-loss-chimes': { modes: check, needs: ['bot'], run: seqLoss },
  'g10-response': { modes: check, device: 'keys', needs: [], run: (c) => seqG10(c, false) },
  'g10-baseline': { modes: check, device: 'keys', needs: [], run: (c) => seqG10(c, true) },
  'g10-falls': { modes: check, needs: [], run: seqFalls },
  'g10-jump': { modes: check, stepped: true, needs: ['bot'], run: seqJump },
  'g12-ladder': { modes: check, needs: ['bot'], run: (c) => seqG12(c, 'ladder') },
  'g12-merge': { modes: check, needs: [], run: (c) => seqG12(c, 'merge') },
  'g12-decline': { modes: check, needs: [], run: (c) => seqG12(c, 'decline') },
  'g14-sweep': { modes: check, stepped: true, needs: ['g14'], run: seqSweep },
  'g14-spots-keys': { modes: check, device: 'keys', needs: ['g14', 'bot'], run: seqSpots }, // the bot steers, so it needs bot.json too
  'g14-spots-pad': { modes: check, device: 'pad', needs: ['g14', 'bot'], run: seqSpots }, // the bot steers, so it needs bot.json too
  'g14-spots-touch': { modes: check, device: 'touch', needs: ['g14', 'bot'], run: seqSpots }, // the bot steers, so it needs bot.json too
  'g15-close': { modes: check, stepped: true, needs: ['g15'], run: seqG15 },
  'k14-pointing': { modes: check, device: 'keys', needs: ['bot'], run: seqK14 },
  'builder-check': { modes: check, needs: [], run: seqBuilderCheck },
};
for (const id of G1_IDS) TABLE[id] = { modes: check, needs: ['bot'], run: seqG1 };

/** The mode each route id plays in (§5.7): R1 to R6 capture; R7 and R9 capture, check or measure; R8 capture or check. */
function routeDef(id: string): Omit<SeqDef, 'id'> | null {
  const n = routeNumber(id);
  if (n === null) return null;
  const modes: ModeName[] = n <= 6 ? ['capture'] : n === 8 ? ['capture', 'check'] : ['capture', 'check', 'measure'];
  return { modes, needs: n === 7 || n === 8 ? ['route', 'bot'] : ['route'], run: seqRoute };
}

/** The sequence for a ?route= id, or null. Route ids must also be among kit data's ids.routes once it is in. */
export function findSequence(id: string): SeqDef | null {
  const def = TABLE[id] ?? routeDef(id);
  return def ? { id, ...def } : null;
}

export { wallNow, untilRead, HOOK_CALL_WAIT_MS };
