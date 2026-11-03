// The bot (DESIGN.md §5.6): closed-loop control from state(). It steers along kit/routes/bot.json's paths
// (and G14's), climbs, pushes and chases from what each read shows, and gives up with bot-stuck after three
// tries at a point, naming the sequence, the plan, the path and the point, so the report can apply the
// route-fault rule (§5.6, §9.3 G14, gap 58).

import {
  BOT_PROGRESS_M,
  BOT_PROGRESS_MS,
  BOT_REACH_M,
  BOT_SIDESTEP_MS,
  BOT_SLOW_M,
  BOT_TOUCH_FALLBACK_PX,
  BOT_TRIES,
  BOT_WALK_STICK,
  CLIMB_TIMEOUT_MS,
  DONE_WAIT_MS,
  FRAMING_WAIT_MS,
  GROUND_MARGIN_M,
  HELP_MAX_TAPS,
  HELP_OFFER_WAIT_MS,
  HELP_TARGET_WAIT_MS,
  HOME_EXTRA_MS,
  LEG_TIMEOUT_MS,
  NEAR_PLACE_M,
  PAIR_AVOID_EXTRA_M,
  PUSH_HOLD_MS,
  ROOF_MARGIN_M,
  TOUCH_MIN_TAP_GAP_MS,
  TOUCH_RETAP_MS,
  TOUCH_TAP_LIFT_M,
} from './consts.ts';
import { type Ctx, nextDrawn, playerPos, readAge, sleep, untilEvent, untilRead } from './ctx.ts';
import {
  add,
  aroundCircle,
  type Cam,
  groundDist,
  keysFor,
  len,
  nearestIndex,
  normXZ,
  padStick,
  predict,
  project,
  reachedPoint,
  rightOf,
  sub,
} from './geom.ts';
import { anchor, anchorYaw, groupId, need } from './kit.ts';
import type { Read } from './modes.ts';
import type { BotFile, BotPath, BotPathName, DeviceName, GearlingState, HookEvent, Speed, V3, XZ } from './types.ts';
import { Ctl, failRun, isObj, isV3, nowMs, round3 } from './util.ts';

type GroupName = 'roof' | 'barrel' | 'long-grass';

export interface StuckInfo {
  sequence: string;
  plan: string;
  leg: string;
  point_index: number | null;
  point: V3 | null;
  position: V3 | null;
  tries: number;
  t: number;
}

const r3 = (p: V3): V3 => [round3(p[0]), round3(p[1]), round3(p[2])];

/** Steers one device from reads. One Bot runs one plan; its ctl stops it. */
export class Bot {
  readonly ctx: Ctx;
  readonly ctl: Ctl;
  readonly plan: string;
  readonly device: DeviceName;
  readonly file: BotFile;
  leg = '';
  private lastTapAt = -Infinity;
  private lastTapPoint: V3 | null = null;
  private lastTapProgressAt = -Infinity;
  private lastTapBest = Infinity;
  private into: XZ;
  calledTassel = false;
  /** Where the bot counted the last point of its latest walk reached: its prediction of the player's feet (§5.6), or null. */
  arrivedAt: V3 | null = null;

  constructor(ctx: Ctx, ctl: Ctl, plan: string, device: DeviceName = ctx.device) {
    this.ctx = ctx;
    this.ctl = ctl;
    this.plan = plan;
    this.device = device;
    if (!ctx.files.bot) failRun('bot-file-missing');
    this.file = ctx.files.bot;
    // the way into the trellis on the ground: from its foot toward its top, or else against its foot's facing
    const b = anchor(ctx.kit, 'trellis_bottom');
    const t = anchor(ctx.kit, 'trellis_top');
    let d = normXZ([t[0] - b[0], t[2] - b[2]]);
    if (d[0] === 0 && d[1] === 0) {
      const yaw = (anchorYaw(ctx.kit, 'trellis_bottom') * Math.PI) / 180;
      d = [-Math.sin(yaw), -Math.cos(yaw)];
    }
    this.into = d;
  }

  path(name: BotPathName): BotPath {
    const p = this.file.paths?.[name];
    if (!p || !Array.isArray(p.points) || !p.points.length) failRun('bot-path-missing', name);
    return p;
  }

  // ---- reading -------------------------------------------------------------------------------------------

  /** Waits for the next drawn frame and gives the latest read. No read for 60 s fails the run. */
  async tick(): Promise<Read> {
    const r = await nextDrawn(this.ctx, this.ctl, 60_000);
    const latest = this.ctx.rt.read;
    if (!latest) failRun('no-state', { plan: this.plan, leg: this.leg });
    if (!r && nowMs() - latest.t > 60_000) failRun('no-frames', { plan: this.plan, leg: this.leg });
    return latest;
  }

  /** The player's feet now: the read's position plus velocity × the read's age (§5.6). */
  where(r: Read): V3 {
    const pos = playerPos(r);
    if (!pos) failRun('state-player-missing', { plan: this.plan, leg: this.leg });
    const vel = r.s.player?.velocity;
    return isV3(vel) ? predict(pos, vel, readAge(this.ctx, r)) : pos;
  }

  cam(r: Read): Cam | null {
    const c = r.s?.camera;
    if (!c || !isV3(c.position) || !isV3(c.target)) return null;
    return { position: c.position, target: c.target, up: isV3(c.up) ? c.up : [0, 1, 0], fov: c.fov, aspect: c.aspect, near: c.near };
  }

  gearling(r: Read, id: string): GearlingState | null {
    const list = r.s?.gearlings;
    if (!Array.isArray(list)) return null;
    return list.find((g) => g && g.id === id) ?? null;
  }

  stuck(point: V3 | null, index: number | null, r: Read | null, tries: number): never {
    this.ctx.input.releaseAll();
    const info: StuckInfo = {
      sequence: this.ctx.route,
      plan: this.plan,
      leg: this.leg,
      point_index: index,
      point: point ? r3(point) : null,
      position: r ? (playerPos(r) ? r3(playerPos(r) as V3) : null) : null,
      tries,
      t: round3(this.ctx.rt.clock.now()),
    };
    failRun('bot-stuck', info);
  }

  // ---- controls ------------------------------------------------------------------------------------------

  /** Sends a ground direction (or none) with the run's device: the pad's stick or W A S D (§5.6). */
  steer(d: XZ | null, walk: boolean, r: Read): void {
    const input = this.ctx.input;
    const cam = this.cam(r);
    if (this.device === 'pad') {
      if (!d || !cam) input.setStick(0, 0);
      else {
        const [x, y] = padStick(d, cam.position, cam.target, walk ? BOT_WALK_STICK : 1);
        input.setStick(x, y);
      }
    } else if (this.device === 'keys') {
      if (!d || !cam) input.setKeys([], false);
      else input.setKeys(keysFor(d, cam.position, cam.target), walk);
    }
  }

  halt(): void {
    this.ctx.input.releaseAll();
  }

  /** A point on screen for a world point: its projection when visible, else 300 px from the player along d. */
  private screenPoint(r: Read, p: V3): [number, number] | null {
    const cam = this.cam(r);
    if (!cam) return null;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = project(cam, p, w, h);
    let pt: [number, number] | null = pr && pr.visible ? [pr.x, pr.y] : null;
    if (!pt) {
      const me = this.where(r);
      const d = normXZ([p[0] - me[0], p[2] - me[2]]);
      const a = project(cam, me, w, h);
      const b = project(cam, [me[0] + d[0], me[1], me[2] + d[1]], w, h);
      if (!a || !b) return null;
      const dir = normXZ([b.x - a.x, b.y - a.y]);
      if (dir[0] === 0 && dir[1] === 0) return null;
      pt = [a.x + dir[0] * BOT_TOUCH_FALLBACK_PX, a.y + dir[1] * BOT_TOUCH_FALLBACK_PX];
    }
    // keep off the edges and off every touch target, stepping back toward the player's projection
    const targets = Array.isArray(r.s?.touch_targets) ? r.s.touch_targets.filter((t) => t && Array.isArray(t.rect)) : [];
    const me = project(cam, this.where(r), w, h);
    for (let i = 0; i < 12; i++) {
      const x = Math.min(w - 12, Math.max(12, pt[0]));
      const y = Math.min(h - 12, Math.max(12, pt[1]));
      const onTarget = targets.some((t) => x >= t.rect[0] - 8 && x <= t.rect[0] + t.rect[2] + 8 && y >= t.rect[1] - 8 && y <= t.rect[1] + t.rect[3] + 8);
      if (!onTarget) return [x, y];
      if (!me) return null;
      pt = [pt[0] + (me.x - pt[0]) * 0.2, pt[1] + (me.y - pt[1]) * 0.2];
    }
    return null;
  }

  /** Touch: taps toward a world point (§5.6), again when it moved or the player made no progress for a while. */
  private async touchToward(r: Read, p: V3, dist: number, why: string): Promise<void> {
    const now = this.ctx.rt.clock.now();
    if (dist < this.lastTapBest - BOT_PROGRESS_M) {
      this.lastTapBest = dist;
      this.lastTapProgressAt = now;
    }
    const moved = !this.lastTapPoint || groundDist(this.lastTapPoint, p) > 1 || Math.abs(this.lastTapPoint[1] - p[1]) > 1;
    const stale = now - this.lastTapProgressAt > TOUCH_RETAP_MS;
    if ((!moved && !stale) || now - this.lastTapAt < TOUCH_MIN_TAP_GAP_MS) return;
    const pt = this.screenPoint(r, p);
    if (!pt) return;
    this.lastTapAt = now;
    this.lastTapPoint = p;
    this.lastTapBest = dist;
    this.lastTapProgressAt = now;
    await this.ctx.input.tapAt(pt[0], pt[1], { bot: why, at: r3(p) });
  }

  private resetTouch(): void {
    this.lastTapPoint = null;
    this.lastTapBest = Infinity;
    this.lastTapProgressAt = -Infinity;
  }

  // ---- moving to a point, with the stuck rule ---------------------------------------------------------

  /**
   * Steers until reach(r) holds. `toward(r)` gives the point to head for (it may move: a chased Gearling).
   * `dist(r)` measures progress. No 0.3 m of progress in 3 s: sidestep right 1 s, then jump, then sidestep
   * left; after 3 tries, bot-stuck (§5.6). `pushMs` turns the stuck rule off for that long (the barrel).
   */
  async goTo(opts: {
    toward: (r: Read) => V3;
    dist: (r: Read) => number;
    reach: (r: Read) => boolean;
    walk: (r: Read) => boolean;
    pointIndex: number | null;
    timeoutMs?: number;
    pushMs?: number;
    touchPoint?: (r: Read) => V3;
    direction?: (r: Read) => XZ | null; // overrides the ground direction (the trellis)
  }): Promise<Read> {
    const clock = this.ctx.rt.clock;
    const t0 = clock.now();
    let r = await this.tick();
    let best = opts.dist(r);
    let lastProgress = clock.now();
    let tries = 0;
    let trick: { kind: 'right' | 'left'; until: number } | null = null;
    this.resetTouch();
    for (;;) {
      if (opts.reach(r)) return r;
      const now = clock.now();
      const target = opts.toward(r);
      const dist = opts.dist(r);
      if (dist < best - BOT_PROGRESS_M) {
        best = dist;
        lastProgress = now;
      }
      const pushing = opts.pushMs !== undefined && now - t0 < opts.pushMs;
      if (pushing) lastProgress = now;
      if (!trick && now - lastProgress > BOT_PROGRESS_MS) {
        if (tries >= BOT_TRIES) this.stuck(target, opts.pointIndex, r, tries);
        tries++;
        lastProgress = now;
        best = dist;
        this.ctx.log('probe', { kind: 'bot-try', try: tries, plan: this.plan, leg: this.leg, point: r3(target) });
        if (tries === 2) {
          void this.ctx.input.press('jump', { device: this.device, detail: { bot: 'unstick' } });
        } else trick = { kind: tries === 1 ? 'right' : 'left', until: now + BOT_SIDESTEP_MS };
      }
      if ((opts.timeoutMs ?? LEG_TIMEOUT_MS) < now - t0) this.stuck(target, opts.pointIndex, r, tries);
      const me = this.where(r);
      let d: XZ | null = opts.direction ? opts.direction(r) : null;
      if (!d) {
        d = normXZ([target[0] - me[0], target[2] - me[2]]);
        if (d[0] === 0 && d[1] === 0) d = null;
      }
      if (trick && now >= trick.until) trick = null;
      if (trick && d) d = trick.kind === 'right' ? rightOf(d) : [-rightOf(d)[0], -rightOf(d)[1]];
      if (this.device === 'touch') {
        if (trick && d) await this.touchToward(r, [me[0] + d[0] * 2, me[1], me[2] + d[1] * 2], dist, 'sidestep');
        else await this.touchToward(r, opts.touchPoint ? opts.touchPoint(r) : target, dist, this.leg);
      } else this.steer(d, opts.walk(r), r);
      r = await this.tick();
    }
  }

  /** Walks a path's points in order (§5.6). The first point is the one after the nearest, when `fromNearest`. */
  async walk(name: string, path: BotPath, opts: { stop?: boolean; fromNearest?: boolean; speed?: Speed; points?: V3[] } = {}): Promise<Read> {
    this.leg = name;
    const pts = opts.points ?? path.points;
    let r = await this.tick();
    let i = 0;
    if (opts.fromNearest) {
      const me = this.where(r);
      i = Math.max(0, nearestIndex(pts, me));
      if (i < pts.length - 1 && groundDist(pts[i], me) <= BOT_REACH_M * 2) i++;
    }
    const speed = opts.speed ?? path.speed;
    const stopAt = opts.stop !== false;
    this.arrivedAt = null;
    for (; i < pts.length; i++) {
      const target = pts[i];
      const prev = i > 0 ? pts[i - 1] : null;
      const last = i === pts.length - 1;
      const on = path.on;
      r = await this.goTo({
        toward: () => target,
        dist: (x) => (on === 'trellis' ? len(sub(this.where(x), target)) : groundDist(this.where(x), target)),
        reach: (x) => {
          const me = this.where(x);
          const ok = on === 'trellis' ? len(sub(me, target)) <= BOT_REACH_M : reachedPoint(me, target, prev, BOT_REACH_M) && (on !== 'roof' || Math.abs(me[1] - target[1]) < 1.5);
          if (ok && last) this.arrivedAt = me;
          return ok;
        },
        walk: (x) => speed === 'walk' || (stopAt && last && groundDist(this.where(x), target) < BOT_SLOW_M),
        pointIndex: i,
        direction: on === 'trellis' ? (x) => this.trellisDir(x, target) : undefined,
        touchPoint: on === 'trellis' ? (x) => this.trellisTapPoint(x, target) : undefined,
      });
    }
    if (stopAt) this.halt();
    return r;
  }

  /** On the trellis, straight above or below a point: into the trellis to go up, away from it to go down. */
  private trellisDir(r: Read, target: V3): XZ | null {
    const me = this.where(r);
    if (groundDist(me, target) > 0.3) return null;
    return target[1] >= me[1] ? this.into : [-this.into[0], -this.into[1]];
  }

  /** Touch on the trellis: tap the trellis to climb up, the yard below to climb down (BOC-16). */
  private trellisTapPoint(r: Read, target: V3): V3 {
    const me = this.where(r);
    const b = anchor(this.ctx.kit, 'trellis_bottom');
    const t = anchor(this.ctx.kit, 'trellis_top');
    if (target[1] > me[1] + 0.5) return [(b[0] + t[0]) / 2, (b[1] + t[1]) / 2, (b[2] + t[2]) / 2];
    if (target[1] < me[1] - 0.5) return [b[0] - this.into[0] * 1.5, b[1], b[2] - this.into[1] * 1.5];
    return target;
  }

  onRoof(r: Read): boolean {
    const top = anchor(this.ctx.kit, 'trellis_top');
    const me = playerPos(r);
    const p = r.s?.player;
    return !!me && !!p && p.grounded === true && p.climbing !== true && me[1] >= top[1] - ROOF_MARGIN_M;
  }

  onGroundBelow(r: Read): boolean {
    const bottom = anchor(this.ctx.kit, 'trellis_bottom');
    const me = playerPos(r);
    const p = r.s?.player;
    return !!me && !!p && p.grounded === true && p.climbing !== true && me[1] <= bottom[1] + GROUND_MARGIN_M;
  }

  /** Up the trellis (§5.6): walk into it until player.climbing has been true and the player is on the roof. */
  async climbUp(): Promise<Read> {
    this.leg = 'climb-up';
    const top = anchor(this.ctx.kit, 'trellis_top');
    const bottom = anchor(this.ctx.kit, 'trellis_bottom');
    let climbed = false;
    const mid: V3 = [(bottom[0] + top[0]) / 2, (bottom[1] + top[1]) / 2, (bottom[2] + top[2]) / 2];
    const r = await this.goTo({
      toward: (x) => {
        const me = this.where(x);
        return [me[0] + this.into[0] * 2, top[1] + 0.5, me[2] + this.into[1] * 2];
      },
      dist: (x) => len(sub(this.where(x), top)),
      reach: (x) => {
        if (x.s?.player?.climbing === true) climbed = true;
        return climbed && this.onRoof(x);
      },
      walk: () => false,
      pointIndex: null,
      timeoutMs: CLIMB_TIMEOUT_MS,
      direction: () => this.into,
      touchPoint: () => mid,
    });
    this.halt();
    return r;
  }

  /** Down the trellis (§5.6): walk roof-trellis, then on toward the trellis until back on the ground. */
  async climbDown(): Promise<Read> {
    const p = this.path('roof-trellis');
    await this.walk('roof-trellis', p, { stop: false });
    this.leg = 'climb-down';
    const bottom = anchor(this.ctx.kit, 'trellis_bottom');
    const pts = p.points;
    const lastDir: XZ = pts.length >= 2 ? normXZ([pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][2] - pts[pts.length - 2][2]]) : [-this.into[0], -this.into[1]];
    const out: XZ = lastDir[0] === 0 && lastDir[1] === 0 ? [-this.into[0], -this.into[1]] : lastDir;
    const yard = this.path('trellis-roost').points[0];
    const r = await this.goTo({
      toward: (x) => {
        const me = this.where(x);
        return [me[0] + out[0] * 2, bottom[1], me[2] + out[1] * 2];
      },
      dist: (x) => len(sub(this.where(x), bottom)),
      reach: (x) => this.onGroundBelow(x),
      walk: () => false,
      pointIndex: null,
      timeoutMs: CLIMB_TIMEOUT_MS,
      direction: () => out,
      touchPoint: () => yard,
    });
    this.halt();
    return r;
  }

  /** The barrel (§5.6): walk barrel-push, pushing on into the barrel for PUSH_HOLD_MS at its end. */
  push(): Promise<Read> {
    return this.pushAlong('barrel-push', this.path('barrel-push'));
  }

  /**
   * Walks a path whose last point lies beyond the barrel: the last leg pushes on, with the stuck rule off for
   * a while (the barrel holds the player up as it moves), until the end is reached or the player has pushed
   * for PUSH_HOLD_MS within 2.5 m of the barrel's anchor.
   */
  async pushAlong(name: string, p: BotPath): Promise<Read> {
    const pts = p.points;
    if (pts.length > 1) await this.walk(name, p, { stop: false, points: pts.slice(0, -1) });
    this.leg = name;
    const end = pts[pts.length - 1];
    const barrel = anchor(this.ctx.kit, 'barrel');
    const clock = this.ctx.rt.clock;
    let nearAt: number | null = null;
    this.arrivedAt = null;
    const r = await this.goTo({
      toward: () => end,
      dist: (x) => groundDist(this.where(x), end),
      reach: (x) => {
        const me = this.where(x);
        if (groundDist(me, barrel) < 2.5 && nearAt === null) nearAt = clock.now();
        if (groundDist(me, end) <= BOT_REACH_M) {
          this.arrivedAt = me;
          return true;
        }
        return nearAt !== null && clock.now() - nearAt >= PUSH_HOLD_MS;
      },
      walk: () => false,
      pointIndex: pts.length - 1,
      pushMs: PUSH_HOLD_MS * 2,
      touchPoint: () => add(barrel, [0, TOUCH_TAP_LIFT_M, 0]),
    });
    this.halt();
    return r;
  }

  /** A runaway (§5.6): chases it at its live position in state().gearlings until it follows. */
  async chase(id: string): Promise<Read> {
    this.leg = `chase ${id}`;
    const pos = (x: Read): V3 => {
      const g = this.gearling(x, id);
      return g && isV3(g.position) ? g.position : this.where(x);
    };
    const r = await this.goTo({
      toward: pos,
      dist: (x) => groundDist(this.where(x), pos(x)),
      reach: (x) => {
        const g = this.gearling(x, id);
        return !g || g.state !== 'lost';
      },
      walk: (x) => groundDist(this.where(x), pos(x)) < BOT_SLOW_M,
      pointIndex: null,
    });
    this.halt();
    return r;
  }

  /** Waits for every follower to go home: none following or going home, up to hop_ms each plus 30 s. */
  async waitHome(): Promise<Read | null> {
    this.leg = 'home';
    this.halt();
    const r0 = this.ctx.rt.read;
    const followers = r0 && Array.isArray(r0.s?.gearlings) ? r0.s.gearlings.filter((g) => g && (g.state === 'following' || g.state === 'going-home')).length : 0;
    const ms = Math.max(1, followers) * need(this.ctx.kit, 'hop_ms') + HOME_EXTRA_MS;
    const r = await untilRead(this.ctx, (x) => Array.isArray(x.s?.gearlings) && !x.s.gearlings.some((g) => g && (g.state === 'following' || g.state === 'going-home')), ms, this.ctl);
    if (!r) this.ctx.log('probe', { kind: 'home-timeout', plan: this.plan, waited_ms: ms });
    return r;
  }

  lostIn(r: Read, group: GroupName): string[] {
    const ids = this.ctx.kit.ids.groups[group] ?? [];
    return ids.filter((id) => this.gearling(r, id)?.state === 'lost');
  }

  following(r: Read): string[] {
    return (Array.isArray(r.s?.gearlings) ? r.s.gearlings : []).filter((g) => g && (g.state === 'following' || g.state === 'going-home')).map((g) => g.id);
  }

  /** Chases each lost Gearling of a group, nearest first. */
  async chaseGroup(group: GroupName): Promise<void> {
    for (let guard = 0; guard < 20; guard++) {
      const r = await this.tick();
      const lost = this.lostIn(r, group);
      if (!lost.length) return;
      const me = this.where(r);
      lost.sort((a, b) => {
        const ga = this.gearling(r, a);
        const gb = this.gearling(r, b);
        const da = ga && isV3(ga.position) ? groundDist(me, ga.position) : Infinity;
        const db = gb && isV3(gb.position) ? groundDist(me, gb.position) : Infinity;
        return da - db || (a < b ? -1 : 1);
      });
      await this.chase(lost[0]);
    }
  }

  // ---- the groups -----------------------------------------------------------------------------------

  /** One group: its approach, its Gearlings, and (with home) the way back and the wait for them to go home. */
  async group(g: GroupName, opts: { home: boolean; approach: 'path' | 'avoid' | 'here' }): Promise<void> {
    const approach = async (name: BotPathName): Promise<void> => {
      if (opts.approach === 'here') return;
      if (opts.approach === 'avoid') await this.walkAvoiding(name);
      else await this.walk(name, this.path(name), { stop: false, fromNearest: true });
    };
    if (g === 'roof') {
      await approach('roost-yard');
      await this.walk('yard-trellis', this.path('yard-trellis'), { stop: false });
      await this.climbUp();
      await this.walk('roof-pair', this.path('roof-pair'), { stop: false });
      await this.chaseGroup('roof');
      await this.climbDown();
      if (opts.home) {
        await this.walk('trellis-roost', this.path('trellis-roost'));
        await this.waitHome();
      }
    } else if (g === 'barrel') {
      await approach('roost-barrel');
      await this.push();
      await this.chaseGroup('barrel');
      if (opts.home) {
        await this.walk('barrel-roost', this.path('barrel-roost'));
        await this.waitHome();
      }
    } else {
      await approach('roost-grass');
      await this.chaseGroup('long-grass');
      if (opts.home) {
        await this.walk('grass-roost', this.path('grass-roost'));
        await this.waitHome();
      }
    }
  }

  /** A path's points beyond the roost's going-home circle, reached around that circle (pair plans). */
  async walkAvoiding(name: BotPathName): Promise<void> {
    const p = this.path(name);
    const roost = anchor(this.ctx.kit, 'roost');
    const radius = need(this.ctx.kit, 'home_m') + PAIR_AVOID_EXTRA_M;
    const outside = p.points.filter((q) => groundDist(q, roost) >= radius);
    if (!outside.length) return;
    const r = await this.tick();
    const me = this.where(r);
    const pts = [...aroundCircle(me, outside[0], roost, radius), ...outside.slice(1)];
    await this.walk(`${name} (around the roost)`, p, { stop: false, points: pts });
  }

  /** Takes every follower home from wherever the player is: the nearest of the paths that end at the roost. */
  async homeFromHere(): Promise<void> {
    const r = await this.tick();
    const me = this.where(r);
    let best: BotPathName = 'grass-roost';
    let bd = Infinity;
    for (const name of ['grass-roost', 'barrel-roost', 'trellis-roost'] as BotPathName[]) {
      const p = this.file.paths?.[name];
      if (!p) continue;
      for (const q of p.points) {
        const d = groundDist(q, me);
        if (d < bd) {
          bd = d;
          best = name;
        }
      }
    }
    await this.walk(best, this.path(best), { fromNearest: true });
    await this.waitHome();
  }

  /** At the roost: once the framing that reaching it plays has ended, Tassel is called once (plan full). */
  async callTasselOnce(fromEvent: number): Promise<void> {
    if (this.calledTassel) return;
    this.calledTassel = true;
    this.halt();
    const end = await untilEvent(this.ctx, (e) => e.type === 'framing-end', fromEvent, FRAMING_WAIT_MS, this.ctl);
    if (!end) this.ctx.log('probe', { kind: 'no-framing-end', waited_ms: FRAMING_WAIT_MS });
    await this.ctx.input.press('call_tassel', { device: this.device, detail: { bot: 'call-once' } });
  }

  /** Waits for state().done. */
  async waitDone(): Promise<Read | null> {
    this.leg = 'done';
    this.halt();
    const r = await untilRead(this.ctx, (x) => x.s?.done === true, DONE_WAIT_MS, this.ctl);
    if (!r) this.ctx.log('probe', { kind: 'done-timeout', plan: this.plan, waited_ms: DONE_WAIT_MS });
    return r;
  }

  // ---- plans (§5.6) ---------------------------------------------------------------------------------

  /** full and order:a-b-c, from wherever the setup put the player (the soak starts plans from setups). */
  async playOrder(order: GroupName[]): Promise<void> {
    let r = await this.tick();
    const kit = this.ctx.kit;
    const begun = (x: Read): boolean => {
      const core = x.s?.roost_core;
      return isObj(core) && core.begun === true;
    };
    if (!begun(r)) {
      const from = this.ctx.rt.eventCount;
      await this.walk('start-roost', this.path('start-roost'), { fromNearest: true });
      const reach = await untilRead(this.ctx, (x) => begun(x), 10_000, this.ctl);
      if (!reach) this.ctx.log('probe', { kind: 'roost-not-reached', plan: this.plan });
      await this.callTasselOnce(from);
      r = await this.tick();
    }
    if (this.following(r).length) await this.homeFromHere();
    // a setup at the edge walk starts with the long grass, from edge-grass (the nearest known place)
    r = await this.tick();
    const edge = this.file.paths?.['edge-grass']?.points?.[0];
    let first: GroupName | null = null;
    if (edge && groundDist(this.where(r), edge) <= NEAR_PLACE_M && this.lostIn(r, 'long-grass').length && groundDist(this.where(r), anchor(kit, 'roost')) > NEAR_PLACE_M) {
      await this.walk('edge-grass', this.path('edge-grass'), { stop: false, fromNearest: true });
      await this.group('long-grass', { home: true, approach: 'here' });
      first = 'long-grass';
    }
    for (const g of order) {
      if (g === first) continue;
      r = await this.tick();
      if (!this.lostIn(r, g).length) continue;
      await this.group(g, { home: true, approach: 'path' });
    }
    r = await this.tick();
    if (this.following(r).length) await this.homeFromHere();
    await this.waitDone();
  }

  /** pair:a+b: both groups following at once, home together, then the rest in the usual order. */
  async playPair(a: GroupName, b: GroupName): Promise<void> {
    let r = await this.tick();
    const begun = (x: Read): boolean => isObj(x.s?.roost_core) && (x.s.roost_core as Record<string, unknown>).begun === true;
    if (!begun(r)) {
      const from = this.ctx.rt.eventCount;
      await this.walk('start-roost', this.path('start-roost'), { fromNearest: true });
      await untilRead(this.ctx, (x) => begun(x), 10_000, this.ctl);
      await this.callTasselOnce(from);
    }
    await this.group(a, { home: false, approach: 'path' });
    await this.group(b, { home: true, approach: 'avoid' });
    r = await this.tick();
    for (const g of ['roof', 'barrel', 'long-grass'] as GroupName[]) {
      if (g === a || g === b) continue;
      r = await this.tick();
      if (this.lostIn(r, g).length) await this.group(g, { home: true, approach: 'path' });
    }
    r = await this.tick();
    if (this.following(r).length) await this.homeFromHere();
    await this.waitDone();
  }

  /**
   * help-one and help-all (§5.6): stand still until a help-offer event, tap, then tap every r8_tap_ms up to
   * together; then walk to target.at in the latest helpTarget answer and take that runaway home; again for
   * every runaway (all) or stop after one.
   */
  async playHelp(all: boolean): Promise<void> {
    const ctx = this.ctx;
    this.halt();
    this.leg = 'wait-offer';
    const from = ctx.rt.eventCount;
    const offer = await untilEvent(ctx, (e) => e.type === 'help-offer', from, HELP_OFFER_WAIT_MS, this.ctl);
    if (!offer) {
      ctx.log('probe', { kind: 'no-help-offer', waited_ms: HELP_OFFER_WAIT_MS });
      return;
    }
    this.leg = 'taps';
    const tapMs = need(ctx.kit, 'r8_tap_ms');
    for (let k = 0; k < HELP_MAX_TAPS; k++) {
      await ctx.input.press('tap_tassel', { device: this.device, detail: { bot: 'help', tap: k + 1 } });
      const r = await this.tick();
      if (r.s?.tassel?.help_level === 6) break;
      await sleep(ctx, tapMs, this.ctl);
      const r2 = await this.tick();
      if (r2.s?.tassel?.help_level === 6) break;
    }
    for (let guard = 0; guard < 12; guard++) {
      const r = await this.tick();
      const lost = (Array.isArray(r.s?.gearlings) ? r.s.gearlings : []).filter((g) => g && g.state === 'lost' && !(ctx.kit.ids.groups.home ?? []).includes(g.id));
      if (!lost.length) break;
      const target = await this.latestHelpTarget();
      if (!target || !target.gearling) {
        ctx.log('probe', { kind: 'no-help-target', plan: this.plan });
        break;
      }
      await this.takeHome(target.gearling, target.at);
      if (!all) return;
    }
    if (all) {
      const r = await this.tick();
      if (this.following(r).length) await this.homeFromHere();
      await this.waitDone();
    }
  }

  /** The target of the latest helpTarget answer among the roost-core-call events (at in metres). */
  async latestHelpTarget(): Promise<{ gearling: string | null; goal: string; at: V3 } | null> {
    const clock = this.ctx.rt.clock;
    const t0 = clock.now();
    for (;;) {
      const calls = this.ctx.rt.eventsSince(0, (e: HookEvent) => e.type === 'roost-core-call' && e.call === 'helpTarget');
      for (let i = calls.length - 1; i >= 0; i--) {
        const ans = calls[i].e.answer;
        if (!isObj(ans) || ans.ok !== true || !isObj(ans.target)) continue;
        const t = ans.target as Record<string, unknown>;
        const at = t.at as Record<string, unknown> | undefined;
        if (!isObj(at) || typeof at.x !== 'number' || typeof at.z !== 'number') continue;
        return { gearling: typeof t.gearling === 'string' ? t.gearling : null, goal: String(t.goal), at: [at.x / 1000, 0, at.z / 1000] };
      }
      if (clock.now() - t0 > HELP_TARGET_WAIT_MS) return null;
      await this.tick();
    }
  }

  /** Walks to a runaway's group by its approach path, then at the target's at, and takes it home. */
  async takeHome(id: string, at: V3): Promise<void> {
    const group = (['roof', 'barrel', 'long-grass'] as GroupName[]).find((g) => (this.ctx.kit.ids.groups[g] ?? []).includes(id));
    if (!group) failRun('help-target-unknown', id);
    this.leg = `help ${id}`;
    if (group === 'roof') {
      await this.walk('roost-yard', this.path('roost-yard'), { stop: false, fromNearest: true });
      await this.walk('yard-trellis', this.path('yard-trellis'), { stop: false });
      await this.climbUp();
      await this.walk('roof-pair', this.path('roof-pair'), { stop: false });
      await this.chase(id);
      await this.climbDown();
      await this.walk('trellis-roost', this.path('trellis-roost'));
    } else if (group === 'barrel') {
      await this.walk('roost-barrel', this.path('roost-barrel'), { stop: false, fromNearest: true });
      await this.push();
      await this.chase(id);
      await this.walk('barrel-roost', this.path('barrel-roost'));
    } else {
      await this.walk('roost-grass', this.path('roost-grass'), { stop: false, fromNearest: true });
      const latest = (await this.latestHelpTarget()) ?? { at, gearling: id, goal: 'long-grass' };
      await this.walk(`help-at ${id}`, { points: [latest.at], on: 'ground', speed: 'run' }, { stop: false });
      await this.chase(id);
      await this.walk('grass-roost', this.path('grass-roost'));
    }
    await this.waitHome();
  }
}

/** Plays a plan by name (§5.6). Throws SeqError bot-stuck and friends; Aborted when ctl is aborted. */
export async function playPlan(ctx: Ctx, plan: string, ctl: Ctl, device: DeviceName = ctx.device): Promise<void> {
  const bot = new Bot(ctx, ctl, plan, device);
  try {
    if (plan === 'full') return await bot.playOrder(['roof', 'barrel', 'long-grass']);
    const ord = /^order:(roof|barrel|grass)-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(plan);
    if (ord) return await bot.playOrder([groupId(ord[1]), groupId(ord[2]), groupId(ord[3])] as GroupName[]);
    const pair = /^pair:(roof|barrel|grass)\+(roof|barrel|grass)$/.exec(plan);
    if (pair) return await bot.playPair(groupId(pair[1]) as GroupName, groupId(pair[2]) as GroupName);
    if (plan === 'help-one') return await bot.playHelp(false);
    if (plan === 'help-all') return await bot.playHelp(true);
    failRun('unknown-plan', plan);
  } finally {
    ctx.input.releaseAll();
  }
}

/** The plan a g1-* sequence plays (gap 37): g1-<a>-<b>-<c> and g1-pair-<a>-<b>. */
export function g1Plan(seq: string): string | null {
  const pair = /^g1-pair-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(seq);
  if (pair) return `pair:${pair[1]}+${pair[2]}`;
  const ord = /^g1-(roof|barrel|grass)-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(seq);
  if (ord && new Set([ord[1], ord[2], ord[3]]).size === 3) return `order:${ord[1]}-${ord[2]}-${ord[3]}`;
  return null;
}
