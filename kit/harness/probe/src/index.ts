// The probe (DESIGN.md §5): window.__m1probe, the switches, what it installs at load when a route is set,
// and the run itself: kit data and the files the sequence needs, the hook check (a missing, late or wrong
// hook ends the run as `hook`), the window check of measured runs (a mismatch voids the run), the frame-rate
// rule of check runs (rafcheck.ts), the run carried on across a reload during a device loss, the sequence,
// and the end line. Without a route it installs nothing and drawn() only counts.

import {
  DEFAULT_HZ,
  DRIVER_WAIT_MS,
  FIRST_FRAME_WAIT_MS,
  FIRST_PLAY_WAIT_MS,
  HOOK_POLL_MS,
  HOOK_WAIT_MS,
  PROBE_VERSION,
  READY_WAIT_MS,
} from './consts.ts';
import { callHook, type Ctx, waitMark } from './ctx.ts';
import { type Clock, Input } from './input.ts';
import { fetchBot, fetchG14, fetchKit, fetchRoute, need } from './kit.ts';
import { armLoadLoss, type LossKit, type LossRecord, resumeLoss } from './loss.ts';
import { RealClock, Runtime } from './modes.ts';
import { Poster } from './post.ts';
import { RafCheck, runRafCheck } from './rafcheck.ts';
import { findSequence, routeNumber, type SeqDef, type SeqExtra } from './sequences.ts';
import { parseSwitches, resolveRun } from './switches.ts';
import type { GoldenJob, GoldenResult, Hook, KitData, RouteFile } from './types.ts';
import { Aborted, Ctl, cut, errText, failRun, Latch, nowMs, plainCopy, round3, SeqError, voidRun, within } from './util.ts';
import { rafRate, windowFacts, windowVoid } from './window.ts';
import { countLoad, installPage, navType, readPosition, writePosition } from './wrap.ts';

type Driver = (msg: Record<string, unknown>) => Promise<unknown>;

interface ProbeApi {
  version: string;
  drawn(): void;
  golden(): Promise<GoldenJob>;
  goldenDone(result: GoldenResult): void;
}

const w = window as unknown as { __m1probe?: ProbeApi; __m1?: Hook; __m1driver?: (msg: unknown) => unknown };
const wallNow = (): number => round3(performance.timeOrigin + nowMs());

function notGolden(): Promise<GoldenJob> {
  return Promise.reject(new Error('__m1probe.golden() is for ?route=golden only'));
}

/** The binding the driver exposes (Playwright's exposeBinding), looked up at each call, with a time limit. */
function driverCall(msg: Record<string, unknown>): Promise<unknown> {
  const f = w.__m1driver;
  if (typeof f !== 'function') return Promise.resolve(undefined);
  let out: unknown;
  try {
    out = f(msg);
  } catch (err) {
    return Promise.reject(err);
  }
  return within(Promise.resolve(out), DRIVER_WAIT_MS, undefined);
}

function start(): void {
  const sw = parseSwitches(location.search);
  if (!sw.route) {
    // inert (§5.2): nothing is installed, and drawn() only counts
    let drawnCount = 0;
    w.__m1probe = Object.freeze({
      version: PROBE_VERSION,
      drawn(): void {
        drawnCount++;
      },
      golden: notGolden,
      goldenDone(): void {},
      get count(): number {
        return drawnCount;
      },
    }) as ProbeApi;
    return;
  }
  void run(sw);
}

async function run(sw: ReturnType<typeof parseSwitches>): Promise<void> {
  const route = sw.route as string;
  const def: SeqDef | null = findSequence(route);
  const plan = resolveRun(sw, def);
  const { load } = countLoad(sw.run);
  const position = readPosition(sw.run);
  const nav = navType();
  const hasDriver = typeof w.__m1driver === 'function';
  const ua = navigator.userAgent;
  const chrome = /\bChrome\/\d/.test(ua) && !/\bEdg\//.test(ua);
  const driver: Driver | null = hasDriver ? driverCall : null;

  const poster = new Poster({ run: sw.run, load });
  const logLine = (level: string, msg: unknown): void => poster.line('log', { t: round3(nowMs()), level, msg });
  let pagehideAt: number | null = null;
  let voided: { code: string; detail: unknown } | null = null;
  const ctl = new Ctl();
  const watchHidden = plan.windowCheck !== 'none';

  // §5.3 steps 1 to 4: the wrappers, the graphics path, the device moment and the listeners
  const page = installPage({
    graphics: (kind, detail) => poster.line('graphics', { t: round3(nowMs()), wall: wallNow(), kind, detail }),
    log: logLine,
    visibility: (state) => {
      logLine('visibility', { state, t: round3(nowMs()) });
      if (state !== 'hidden' || !watchHidden) return;
      // a pagehide (a reload, the end) also hides the page: only a page hidden while it stays is a void
      setTimeout(() => {
        if (pagehideAt !== null || document.visibilityState !== 'hidden' || voided) return;
        voided = { code: 'hidden', detail: { t: round3(nowMs()) } };
        ctl.abort();
      }, 0);
    },
    pagehide: (persisted) => {
      pagehideAt = nowMs();
      logLine('pagehide', { persisted, t: round3(nowMs()) });
      // the events the build has queued since the last drain go out with the pagehide post (§5.7)
      try {
        rt.drain();
      } catch {
        /* a hostile hook: the post still goes */
      }
      // so does a slow stretch of the check runs' frame-rate rule still open as the load ends (§5.4)
      if (rafCheck) rafCheck.close(nowMs());
      poster.pagehide();
    },
    pageshow: () => {
      pagehideAt = null;
      poster.pageshow();
    },
  });
  if (plan.firstPlayFlow) poster.hold(); // download and load-check post nothing before m1:first-play

  const rt = new Runtime({ mode: plan.mode, page, poster, log: logLine });
  const clock: Clock = { now: () => rt.clock.now(), sleep: (ms) => rt.clock.sleep(ms) };
  const placeholderKit = { inputs: { keys: {}, pad: {}, touch: [] }, n: {}, anchors: {}, ids: {} } as unknown as KitData;
  const input = new Input(clock, placeholderKit, plan.device, (entry) => poster.line('inputs', entry), () => {
    const list = rt.read?.s?.touch_targets;
    return Array.isArray(list) ? list : [];
  });
  // §5.3 step 6: the stand-in gamepad, before any build script looks for one
  if (plan.device === 'pad' && !input.pad.install()) logLine('probe', { kind: 'pad-not-installed' });

  // window.__m1probe
  const goldenJob = new Latch<GoldenJob>();
  const goldenDone = new Latch<GoldenResult>();
  w.__m1probe = Object.freeze({
    version: PROBE_VERSION,
    // drawn(rafAt?): a worker build's frame time, used only outside a main-thread rAF callback (§5.1, gap 14)
    drawn: (rafAt?: unknown): void => (rafAt === undefined ? rt.drawn() : rt.drawn(rafAt)),
    golden: route === 'golden' ? (): Promise<GoldenJob> => goldenJob.wait() : notGolden,
    goldenDone: (result: GoldenResult): void => {
      if (route !== 'golden') return;
      const copy = plainCopy(result);
      goldenDone.open((copy ?? { format: 'm1-golden-result/1', job: null, unserializable: true }) as GoldenResult);
    },
  });

  // the env line (§5.9): first on every load; a loss at load may queue it before the hook and kit data exist
  let envQueued = false;
  let kitRef: KitData | null = null;
  let kitSha: string | null = null;
  let earlyHz: number | null = null;
  const facts0 = windowFacts();
  const ensureEnv = (): void => {
    if (envQueued) return;
    envQueued = true;
    const hook = rt.hook;
    let version: unknown = null;
    try {
      version = hook ? hook.version : null;
    } catch {
      version = null;
    }
    poster.line('env', {
      ua: cut(ua, 500),
      url: cut(location.href, 2048),
      inner: [window.innerWidth, window.innerHeight],
      dpr: window.devicePixelRatio,
      raf_hz: earlyHz,
      load,
      nav_type: nav,
      visibility: document.visibilityState,
      probe: PROBE_VERSION,
      hook_version: typeof version === 'string' ? cut(version, 64) : version === null ? null : cut(String(version), 64),
      kit_sha256: kitSha,
    });
  };

  // §5.4, the check runs' frame-rate rule (the lead's addendum for kit 1.0.0): the browser's own rAF rate from the
  // first interactive frame to the end of the load, against the window check's floor; each slow stretch is logged
  // as it closes, for the driver's void rule (§7.9)
  const rafCheck: RafCheck | null =
    plan.mode === 'check'
      ? new RafCheck(sw.hz ?? DEFAULT_HZ, {
          wallOf: (t) => performance.timeOrigin + t,
          onStretch: (s) => logLine('probe', { kind: 'raf-slow', expect_hz: rafCheck?.expectHz ?? null, floor_hz: rafCheck ? round3(rafCheck.floorHz) : null, ...s }),
        })
      : null;
  if (rafCheck) {
    page.onMark('m1:first-interactive-frame', () => {
      rafCheck.begin(nowMs());
      runRafCheck(rafCheck, page.origRaf);
    });
  }

  // §5.4 (download: "it records the window at the start"): the rAF rate over the page's first 2 s
  const early = rafRate(page.origRaf).then((r) => {
    earlyHz = r.hz;
    return r;
  });

  // the loading loss (§5.3 step 3, §5.7): armed at load 1 of g6-loss-load, before any build script
  const lossKit: LossKit = {
    run: sw.run,
    route,
    load,
    poster,
    rt,
    page,
    kit: () => kitRef,
    driver,
    chrome,
    ensureEnv,
    log: logLine,
  };
  const loadLoss: Latch<LossRecord> | null = route === 'g6-loss-load' && load === 1 && !position ? armLoadLoss(lossKit, sw.path) : null;

  // §5.3 step 8 starts now: window.__m1 is looked for from the page's start
  const hookFound = new Promise<{ hook: Hook | null; at: number | null }>((resolve) => {
    const look = (): void => {
      let h: Hook | undefined;
      try {
        h = w.__m1;
      } catch {
        h = undefined;
      }
      if (h && typeof h === 'object') {
        rt.hook = h;
        resolve({ hook: h, at: round3(nowMs()) });
      } else if (nowMs() >= HOOK_WAIT_MS) resolve({ hook: null, at: null });
      else setTimeout(look, HOOK_POLL_MS);
    };
    look();
  });

  const summary: Record<string, unknown> = {
    sequence: route,
    mode: plan.mode,
    device: plan.device,
    tier: plan.tier,
    tier_switch: sw.tier,
    load,
    driver: hasDriver,
  };
  const firstPlay: SeqExtra['firstPlay'] = plan.firstPlayFlow ? { ready: null, at: null, fif_at: null } : null;
  let errorCode: string | null = null;
  let pausedForWindow = false;
  let hookRef: Hook | null = null;

  try {
    if (plan.problem) failRun(plan.problem.code, plan.problem.detail);
    const sequence = def as SeqDef;

    // download and load-check (§5.7): start with a click at the page's centre once the start control works,
    // then wait for first play; only then is anything fetched or posted
    if (firstPlay) {
      const fif = await waitMark(ctxless(page), 'm1:first-interactive-frame', FIRST_FRAME_WAIT_MS);
      firstPlay.fif_at = fif;
      if (fif === null) failRun('no-first-interactive-frame', { waited_ms: FIRST_FRAME_WAIT_MS });
      input.clickAt(window.innerWidth / 2, window.innerHeight / 2, 'start', { first_play_flow: true });
      const fp = await waitMark(ctxless(page), 'm1:first-play', FIRST_PLAY_WAIT_MS);
      firstPlay.at = fp;
      try {
        firstPlay.ready = plainCopy((rt.hook?.state() as { ready?: unknown } | undefined)?.ready ?? null);
      } catch (err) {
        firstPlay.ready = { error: errText(err) };
      }
      if (fp === null) failRun('no-first-play', { waited_ms: FIRST_PLAY_WAIT_MS });
    }

    // §5.3 step 7: kit data, then the files the sequence needs
    const loaded = await fetchKit();
    kitRef = loaded.kit;
    kitSha = loaded.sha256;
    const kit = loaded.kit;
    input.setKit(kit);
    rt.rest = { move_m: need(kit, 'g10_move_m'), turn_deg: need(kit, 'g10_turn_deg') };
    const files = { bot: null as Awaited<ReturnType<typeof fetchBot>> | null, g14: null as Awaited<ReturnType<typeof fetchG14>> | null, routes: new Map<string, RouteFile>() };
    if (routeNumber(route) !== null && !kit.ids.routes.includes(route)) failRun('unknown-sequence', route);
    if (sequence.needs.includes('route')) {
      const ids = routeNumber(route) !== null ? [route] : ['R7-playthrough', 'R9-busiest'];
      for (const id of ids) files.routes.set(id, await fetchRoute(id));
    }
    if (sequence.needs.includes('bot')) files.bot = await fetchBot();
    if (sequence.needs.includes('g14')) files.g14 = await fetchG14();

    // §5.3 step 8: the hook, at the kit's version; otherwise the run ends as hook (never a void)
    const found = await hookFound;
    summary.hook_at_ms = found.at;
    ensureEnv();
    if (!found.hook) failRun('hook', { why: 'missing', waited_ms: HOOK_WAIT_MS });
    hookRef = found.hook;
    let version: unknown;
    try {
      version = found.hook.version;
    } catch (err) {
      failRun('hook', { why: 'version-threw', error: errText(err) });
    }
    if (version !== kit.hook_version) {
      failRun('hook', { why: 'version', got: typeof version === 'string' ? cut(version, 64) : typeof version, want: kit.hook_version });
    }

    const ctx: Ctx = {
      sw,
      route,
      mode: plan.mode,
      device: plan.device,
      tier: plan.tier,
      load,
      navType: nav,
      kit,
      hook: found.hook,
      rt,
      input,
      poster,
      page,
      ctl,
      summary,
      driver,
      log: logLine,
      phase: async (name, edge) => {
        poster.line('phases', { t: round3(nowMs()), name, edge });
        if (driver) {
          try {
            await driver({ type: 'phase', name, edge });
          } catch (err) {
            logLine('probe', { kind: 'driver-phase', error: errText(err) });
          }
        }
      },
      files,
      position,
      chrome,
    };

    // §5.4: the window check of measured runs, first
    const expectHz = sw.hz ?? DEFAULT_HZ;
    if (plan.windowCheck === 'load') {
      const e = await early;
      summary.window = { inner: facts0.inner, dpr: facts0.dpr, raf_hz: e.hz, raf_frames: e.frames, expect_hz: expectHz, at: 'load' };
      const v = windowVoid(kit, facts0, e.hz, expectHz);
      if (v) voidRun(v.code, v.detail);
    } else if (plan.windowCheck === 'start') {
      await waitMark(ctx, 'm1:first-interactive-frame', READY_WAIT_MS);
      if (document.visibilityState !== 'visible') voidRun('hidden', { visibility: document.visibilityState });
      await callHook(ctx, 'pause()', () => found.hook?.pause());
      pausedForWindow = true;
      const facts = windowFacts();
      const r = await rafRate(page.origRaf);
      pausedForWindow = false;
      await callHook(ctx, 'resume()', () => found.hook?.resume());
      summary.window = { inner: facts.inner, dpr: facts.dpr, raf_hz: r.hz, raf_frames: r.frames, expect_hz: expectHz, at: 'start, piece paused' };
      const v = windowVoid(kit, facts, r.hz, expectHz);
      if (v) voidRun(v.code, v.detail);
    }

    const extra: SeqExtra = { loadLoss, golden: { job: goldenJob, done: goldenDone }, firstPlay };
    // §5.3 step 5 and §5.7: a later load carries on a run that lost its device; any other reload is an error
    if (load > 1) {
      if (position && position.phase === 'awaiting-recovery' && position.route === route) {
        await resumeLoss(ctx, position);
        writePosition(sw.run, { ...position, phase: 'recovered', recovered_load: load });
      } else failRun('page-reloaded', { load, position: position ? (position.phase ?? null) : null });
    } else {
      await sequence.run(ctx, extra);
      if (loadLoss || route.startsWith('g6-loss-')) {
        const pos = readPosition(sw.run);
        if (pos && pos.phase === 'awaiting-recovery') writePosition(sw.run, { ...pos, phase: 'recovered', recovered_load: load });
      }
    }
  } catch (err) {
    if (voided) {
      /* the page was hidden: a void, whatever stopped the sequence */
    } else if (err instanceof SeqError) {
      if (err.kind === 'void') voided = { code: err.code, detail: err.detail };
      else {
        errorCode = err.code;
        summary.error_detail = err.detail ?? null;
      }
    } else if (err instanceof Aborted) {
      errorCode = 'aborted';
    } else {
      errorCode = 'probe-threw';
      summary.error_detail = errText(err);
    }
  }

  // the end (§5.9): the frames left, the graphics path, the end line, then the driver's end
  ctl.abort();
  try {
    input.releaseAll();
  } catch {
    /* hostile page */
  }
  rt.clock = new RealClock();
  if (pausedForWindow && hookRef) {
    try {
      hookRef.resume();
    } catch {
      /* ending */
    }
  }
  ensureEnv();
  if (rafCheck) {
    rafCheck.close(nowMs());
    summary.raf_check = rafCheck.summary();
  }
  if (voided) summary.void_detail = (voided as { detail: unknown }).detail;
  summary.counts = { drawn: rt.n, reads: rt.reads, events: rt.eventCount, raf_frames: page.rafFrames, errors: page.errors, csp_violations: page.cspViolations, dialogs: page.dialogs, raf_at_used: rt.rafAtUsed, raf_at_ignored: rt.rafAtIgnored };
  summary.marks = Object.fromEntries([...page.marks.entries()].map(([k, v]) => [k, round3(v)]));
  // when each m1: mark was made (the performance.mark call, with any startTime it was given) and when the probe saw
  // it, so the report can tell a backdated mark (§5.9; review finding, 2026-11-05)
  summary.marks_made = Object.fromEntries(
    [...page.marksMade.entries()].map(([k, v]) => [k, { made_ms: round3(v.made_ms), start_option: v.start_option === null ? null : round3(v.start_option), start_time: v.start_time === null ? null : round3(v.start_time) }]),
  );
  summary.marks_seen = Object.fromEntries([...page.marksSeen.entries()].map(([k, v]) => [k, { seen_ms: round3(v.seen_ms), by: v.by }]));
  rt.stop();
  poster.line('graphics', { t: round3(nowMs()), wall: wallNow(), kind: 'path', path: page.path() });
  const v = voided as { code: string } | null;
  const endLine = { ok: !v && !errorCode, void: v ? v.code : null, error: v ? null : errorCode, summary };
  const posted = await poster.end(endLine);
  if (!posted) logLine('probe', { kind: 'end-not-posted', dead: poster.dead });
  if (driver) {
    try {
      await driver({ type: 'end', ok: endLine.ok, void: endLine.void, error: endLine.error });
    } catch {
      /* the driver may already be gone */
    }
  }
}

/** waitMark needs only the page; this gives it the part of a Ctx it reads. */
function ctxless(page: ReturnType<typeof installPage>): Ctx {
  return { page } as unknown as Ctx;
}

start();
