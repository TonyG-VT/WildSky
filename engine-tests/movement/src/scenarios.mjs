// scenarios.mjs: every run the proof measures, written once and played the same way in Node (fast) and in the
// page (in the engine, where the marks are judged). Each scenario is a generator: one `yield` per physics step,
// which is one frame of a film. It returns its measures.
import { Sim, STEP } from './sim.mjs';
import { Player } from './player.mjs';
import { FollowCamera, visibleShare, CAM_MASK } from './camera.mjs';
import { STEP_LANES, RAMP_LANES, LEDGES, FERRY } from './course.mjs';
import { toLocal, toWorld, dirToWorld, dirToLocal, headingOfQ, qYaw, wrapDeg, dirOf, normH, add, sub, mul, len, rng, DEG, IDENTITY } from './math.mjs';
import { G } from './ammo-world.mjs';
import { WORLD_FRAME } from './frames.mjs';

const r3 = (v) => +v.toFixed(3), r4 = (v) => +v.toFixed(4), mm = (v) => +(v * 1000).toFixed(3), cm = (v) => +(v * 100).toFixed(3);

/** What a scenario drives: the sim, the player, the camera, and a log of every step. */
export class Ctx {
    constructor(Ammo, glbs, simOpts = {}) {
        this.sim = new Sim(Ammo, { ...glbs, ...simOpts });
        this.pl = new Player(this.sim);
        const cab = FERRY.cabin;
        this.cam = new FollowCamera(this.sim.w, { rooms: [{ frame: 'ferry', min: [cab.x0, 0, cab.z0], max: [cab.x1, cab.ceiling, cab.z1] }], ...(simOpts.camera ?? {}) });
        this.camLog = [];
        this.maxDepth = 0;
        this.depthWhere = null;
        this.frames = 0;
        this.onFrame = null;        // the page draws here
    }
    get ch() { return this.sim.ch; }
    place(spot) {
        this.sim.place(spot);
        this.pl.route = null;
        this.pl.keys = null;
        this.pl.running = false;
        this.pl.speedOverride = null;
        this.pl.walker.halt();
        this.pl.syncFromController(true);
        this.cam.pose = null;
        this.camStep(0);
        return this;
    }
    /** The child's drawn pose and the camera, after a step. */
    camStep(dt, input = {}) {
        const sim = this.sim, ch = this.ch;
        const dp = sim.drawnPose(sim.t);
        const moving = Math.hypot(ch.vel[0], ch.vel[2]) > 0.05 || !!ch.task;
        this.drawn = dp;
        const focus = ch.task?.kind === 'push' ? this.sim.course.barrel.centre() : null;
        this.camPose = this.cam.update(dt, { pos: dp.camPos, yaw: dp.yaw, frame: ch.frame, framePose: dp.framePose, moving, focus }, input);
        return this.camPose;
    }
    /** One physics step with these controls: keys (world direction) or keysLocal (frame direction), run, jump,
     * action, climb, click. */
    step(c = {}) {
        const pl = this.pl, ch = this.ch;
        if (c.click) pl.click(c.click);
        let keys = c.keys ?? null;
        if (c.keysLocal) {
            const F = ch.frame;
            const lv = F === WORLD_FRAME ? IDENTITY : { pos: F.pose.pos, rot: qYaw(headingOfQ(F.pose.rot)) };
            keys = dirToWorld(lv, [c.keysLocal[0], 0, c.keysLocal[1]]);
        }
        if (c.keys !== undefined || c.keysLocal !== undefined) pl.setKeys(keys, !!c.run);
        pl.speedOverride = c.speed ?? null;
        if (c.jump) pl.jump();
        if (c.action) pl.action();
        if (c.climb !== undefined) pl.climbKeys = c.climb;
        pl.step();
        this.frames++;
        if (ch.depth > this.maxDepth) { this.maxDepth = ch.depth; this.depthWhere = { t: r3(this.sim.t), pos: ch.pos.map(r3), mode: ch.mode }; }
        const pose = this.camStep(STEP, c.drag ?? {});
        this.camLog.push({ position: { x: pose.pos[0], y: pose.pos[1], z: pose.pos[2] }, target: { x: pose.look[0], y: pose.look[1], z: pose.look[2] }, fov: pose.fov });
        if (this.onFrame) this.onFrame(this);
    }
    /** Only the proof bot presses Action at a planned route corner. A real click just walks. */
    routeStep() {
        const r = this.pl.route;
        // The grid may put the last walking corner just past the top rung
        // and label the next one a drop. Take the ladder before that corner.
        const next = this.pl.walker.next;
        const act = r?.state === 'link' ? r.link?.act :
            r?.state === 'walk' ? r.corners[next]?.act : null;
        const dropAhead = act === 'walk' && r.corners[next + 1]?.act === 'drop';
        const needed = act === 'mantle' ? 'mantle' :
            dropAhead || act === 'drop' || act === 'climb-up' || act === 'climb-down' ? 'climb' : null;
        let action = needed !== null && this.ch.availableAction() === needed;
        if (action && needed === 'mantle' && r.frame === 'ferry') {
            // Finish turning to the crate before pressing. Wait until the next
            // walking step would meet it, with the probe clear of the rolling deck.
            const from = add(this.ch.centre, mul(this.ch.upDir(), 0.08));
            action = this.ch.sweep(from, add(from, mul(dirOf(this.ch.yaw), this.pl.walkSpeed * STEP))).hit;
        }
        this.step({ action });
    }
    *run(n, c = {}) { for (let i = 0; i < n; i++) { this.step(typeof c === 'function' ? c(i) : c); yield; } }
    /** Gap from the capsule's foot to the ground under it (a short sweep down). */
    groundGap() {
        const ch = this.ch;
        const c = ch.centre;
        const hit = this.sim.w.sweepCapsule(c, [c[0], c[1] - 0.2, c[2]], ch.r, ch.h, ch.mask);
        return hit.hit ? hit.fraction * 0.2 : 1;
    }
}

// ------------------------------------------------------------------------------------------------ M1
export function* stepsScenario(ctx) {
    const out = { cases: [] };
    for (const h of STEP_LANES) for (const v of [0.8, 3.5, 5.0]) {
        ctx.place(`step-${h}`);
        const ch = ctx.ch;
        const z0 = ch.pos[2];
        let tTop = null, tEnd = null, airRun = 0, airMax = 0, gapMax = 0, visMax = 0, camMax = 0, prevVis = null, prevCam = null;
        let blockedAt = null, jitter = 0, prev = null, topY = -1;
        const t0 = ctx.sim.t;
        const high = h > 0.3;
        for (let i = 0; i < 60 * (high ? 6 : 16); i++) {
            ctx.step({ keys: [0, 0, 1], speed: v });
            yield;
            topY = Math.max(topY, ch.pos[1]);
            if (ch.mode === 'air') { airRun++; airMax = Math.max(airMax, airRun); } else airRun = 0;
            if (v < 1) gapMax = Math.max(gapMax, ctx.groundGap() - ch.o.skin);
            const vy = ctx.drawn.pos[1];
            if (prevVis !== null) visMax = Math.max(visMax, Math.abs(vy - prevVis));
            prevVis = vy;
            const cy = ctx.camPose.pos[1];
            if (prevCam !== null) camMax = Math.max(camMax, Math.abs(cy - prevCam));
            prevCam = cy;
            if (tTop === null && ch.pos[1] > h - 0.01 && ch.mode === 'ground') tTop = ctx.sim.t - t0;
            if (tEnd === null && ch.pos[2] >= 10) tEnd = ctx.sim.t - t0;
            if (high) {
                if (blockedAt === null && ch.lastMove < 1e-4 && i > 30) blockedAt = ctx.sim.t;
                if (blockedAt !== null) { if (prev) jitter = Math.max(jitter, len(sub(ch.pos, prev))); if (ctx.sim.t - blockedAt > 3) break; }
                prev = ch.pos.slice();
            } else if (tEnd !== null) break;
        }
        // the same distance on flat ground at full speed, with the walker's speed-up
        const flat = (10 - z0) / v + 0.28 / 2;
        out.cases.push({
            h, v, climbed: !high ? tTop !== null : topY > 0.05, tEnd: tEnd === null ? null : r3(tEnd), extra: tEnd === null ? null : r3(tEnd - flat),
            airMaxFrames: airMax, gapMaxCm: v < 1 ? cm(gapMax) : null, drawnStepCm: cm(visMax), cameraStepCm: cm(camMax),
            stoppedAtZ: high ? r3(ch.pos[2]) : null, jitterMm: high ? mm(jitter) : null,
        });
    }
    return out;
}

// ------------------------------------------------------------------------------------------------ M2
export function* slopesScenario(ctx) {
    const out = { cases: [], steep: [] };
    for (const a of RAMP_LANES.filter((x) => x <= 35)) {
        const info = ctx.sim.course.byName.get(`ramp-${a}`).info;
        const endZ = info.z0 + 2 * info.L + info.top + 0.6;
        for (const v of [0.8, 3.5, 5.0]) {
            // straight up and over, and down the far side
            ctx.place(`ramp-${a}`);
            const ch = ctx.ch;
            let air = 0, airDown = 0, stops = 0, prevZ = ch.pos[2], reached = false;
            for (let i = 0; i < 60 * 40; i++) {
                ctx.step({ keys: [0, 0, 1], speed: v });
                yield;
                if (ch.mode === 'air') { air++; if (ch.pos[2] > info.z0 + info.L + info.top) airDown++; }
                if (i > 30 && ch.pos[2] - prevZ < 0.2 * v / 60) stops++;
                prevZ = ch.pos[2];
                if (ch.pos[2] >= endZ) { reached = true; break; }
            }
            out.cases.push({ angle: a, v, how: 'straight', reached, airFrames: air, airFramesGoingDown: airDown, stoppedFrames: stops });
            // 45 degrees across the up slope and across the down slope, from its left side, a metre and a half
            for (const [label, dir, zs] of [['across up', [Math.SQRT1_2, 0, Math.SQRT1_2], info.z0 + 0.15 * info.L], ['across down', [Math.SQRT1_2, 0, Math.SQRT1_2], info.z0 + info.L + info.top + 0.1 * info.L]]) {
                const x0 = -26 + RAMP_LANES.indexOf(a) * 4 - 1.15;
                const y0 = label === 'across up' ? (zs - info.z0) * Math.tan(a * DEG) : info.H - (zs - info.z0 - info.L - info.top) * Math.tan(a * DEG);
                ctx.place({ pos: [x0, y0 + 0.02, zs], yaw: 45 });
                let n = 0, airA = 0, stopsA = 0, pz = ch.pos.slice();
                const dist = Math.min(1.5, (info.L * 0.75) * Math.SQRT2);
                const want = dist / v;
                for (let i = 0; i < Math.round(want * 60) + 18; i++) {
                    ctx.step({ keys: dir, speed: v });
                    yield;
                    if (ch.mode === 'air') airA++;
                    const d = Math.hypot(ch.pos[0] - pz[0], ch.pos[2] - pz[2]);
                    if (i > 18 && d < 0.5 * v / 60) stopsA++;
                    pz = ch.pos.slice();
                    n++;
                }
                out.cases.push({ angle: a, v, how: label, airFrames: airA, stoppedFrames: stopsA, onSlope: ch.groundKind });
            }
        }
    }
    // standing on 35 degrees for 10 s
    ctx.place('ramp-35-mid');
    {
        const ch = ctx.ch; yield* ctx.run(30, {});
        const p0 = ch.pos.slice();
        yield* ctx.run(600, {});
        out.stand35 = { creepCm: cm(len(sub(ch.pos, p0))), mode: ch.mode };
    }
    // too steep: walk into 40 and 50 degrees, then let go
    for (const a of [40, 50]) for (const v of [0.8, 3.5, 5.0]) {
        ctx.place(`ramp-${a}`);
        const ch = ctx.ch;
        let maxY = 0, stoodOnSteep = 0;
        for (let i = 0; i < 60 * 4; i++) {
            ctx.step({ keys: [0, 0, 1], speed: v }); yield;
            maxY = Math.max(maxY, ch.pos[1]);
            if (ch.mode === 'ground' && ch.groundId === ctx.sim.course.byName.get(`ramp-${a}`).id && ch.groundKind !== 'edge' && ch.pos[1] > 0.1) stoodOnSteep++;
        }
        // let go: where does it end?
        let back = null;
        for (let i = 0; i < 60 * 3; i++) { ctx.step({ keys: null }); yield; if (back === null && ch.mode === 'ground' && ch.pos[1] < 0.1) back = ctx.sim.t; }
        out.steep.push({ angle: a, v, climbedM: r3(maxY), stoodOnItFrames: stoodOnSteep, atFootAfter3s: ch.pos[1] < 0.1 && ch.mode === 'ground' });
    }
    // placed high on a too-steep ramp, it slides to the foot
    for (const a of [40, 50]) {
        ctx.place(`ramp-${a}-mid`);
        const ch = ctx.ch; let t = null;
        for (let i = 0; i < 60 * 3; i++) { ctx.step({}); yield; if (t === null && ch.mode === 'ground' && ch.pos[1] < 0.1) t = ctx.sim.t; }
        out.steep.push({ angle: a, placedMid: true, atFootAfter3s: ch.mode === 'ground' && ch.pos[1] < 0.1 });
    }
    // the V trough
    ctx.place('trough');
    {
        const ch = ctx.ch; yield* ctx.run(120, {});
        const settled = { y: r3(ch.pos[1]), mode: ch.mode, kind: ch.groundKind };
        let out2 = false;
        for (let i = 0; i < 60 * 12; i++) { ctx.step({ keys: [0, 0, 1] }); yield; if (ch.pos[2] > 12.5) { out2 = true; break; } }
        out.trough = { settled, walkedOut: out2, end: ch.pos.map(r3) };
    }
    return out;
}

// ------------------------------------------------------------------------------------------------ M3
export function* ledgesScenario(ctx) {
    const out = { climb: [], refuse: [] };
    for (const [h, how] of [...LEDGES.map((h) => [h, 'keys']), ...LEDGES.map((h) => [h, 'click'])]) {
        ctx.place(`ledge-${h}`);
        const ch = ctx.ch;
        ch.events.length = 0;
        let touch = null, start = null, end = null, maxStep = 0, prev = ch.pos.slice(), depth = 0;
        const top = ctx.sim.course.spots[`ledge-${h}-top`].pos;
        for (let i = 0; i < 60 * 10; i++) {
            const controls = how === 'keys' ? { keys: [0, 0, 1] } : i === 0 ? { click: { kind: 'ground', point: top, frame: 'world' } } : {};
            ctx.step({ ...controls, action: touch !== null && start === null && ch.availableAction() === 'mantle' });
            yield;
            if (touch === null && ch.pos[2] >= 6 - ch.r - 0.02) touch = ctx.sim.t;
            const m = ch.events.find((e) => e.type === 'mantle');
            if (m && start === null) start = m.t;
            if (ch.mode === 'mantle' || (start !== null && end === null)) maxStep = Math.max(maxStep, len(sub(ch.pos, prev)));
            depth = Math.max(depth, ch.depth);
            prev = ch.pos.slice();
            const e = ch.events.find((ev) => ev.type === 'mantle-end');
            if (e && end === null) end = e.t;
            if (end !== null && ctx.sim.t > end + 0.4) break;
        }
        const onTop = ch.mode === 'ground' && Math.abs(ch.pos[1] - h) < 0.02;
        out.climb.push({ h, how, startAfterTouch: start === null || touch === null ? null : r3(start - touch), took: start === null || end === null ? null : r3(end - start), onTop, maxStepCm: cm(maxStep), depthMm: mm(depth) });
    }
    for (const name of ['wall-1.5', 'low-roof', 'thin-ledge', 'rail']) {
        ctx.place(name);
        const ch = ctx.ch; ch.events.length = 0;
        yield* ctx.run(60 * 4, i => ({ keys: [0, 0, 1], action: i === 210 }));
        out.refuse.push({ name, climbed: ch.events.some((e) => e.type === 'mantle'), why: ch.lastLedge?.no ?? null, y: r3(ch.pos[1]) });
    }
    return out;
}

export function* jumpsScenario(ctx) {
    const out = {};
    // a standing jump
    ctx.place({ pos: [4, 0, 1], yaw: 0 });
    const ch = ctx.ch;
    yield* ctx.run(20, {});
    const y0 = ch.pos[1]; let peak = y0;
    ctx.step({ jump: true }); yield;
    for (let i = 0; i < 100; i++) { ctx.step({}); yield; peak = Math.max(peak, ch.pos[1]); }
    out.standingJumpM = r4(peak - y0);
    // walking off the 2 m stand, jump pressed k frames after the feet left (k = 0..9 is 0 to 0.15 s), and 15
    const coyote = [];
    for (let k = 0; k <= 9; k++) for (const rep of [0, 1]) coyote.push(k);
    coyote.push(15, 15);
    out.coyote = [];
    for (const k of coyote) {
        ctx.place('jump-stand');
        ch.events.length = 0;
        let left = null, jumped = false, pressAt = null;
        for (let i = 0; i < 200; i++) {
            const jumpNow = left !== null && pressAt === null && ctx.sim.t + STEP - left >= k * STEP - 1e-9;
            if (jumpNow) pressAt = ctx.sim.t + STEP;
            ctx.step({ keys: [0, 0, -1], jump: jumpNow });
            yield;
            const lv = ch.events.find((e) => e.type === 'leave');
            if (left === null && lv) left = lv.t;
            if (ch.events.some((e) => e.type === 'jump')) jumped = true;
            if (left !== null && ctx.sim.t - left > 0.6) break;
        }
        out.coyote.push({ afterS: r3(k * STEP), jumped });
    }
    // jump pressed k frames before landing (a drop from the 2 m stand: land, then see if it jumps at once)
    out.buffer = [];
    const before = [];
    for (let k = 0; k <= 9; k++) for (const rep of [0, 1]) before.push(k);
    for (const k of before) {
        // find the landing step first, without pressing
        ctx.place('jump-stand'); ch.events.length = 0;
        let landStep = null, n = 0;
        for (let i = 0; i < 200; i++) { ctx.step({ keys: [0, 0, -1] }); yield; n++; if (ch.events.some((e) => e.type === 'land' && e.t > 0) && ch.pos[1] < 0.1) { landStep = n; break; } }
        ctx.place('jump-stand'); ch.events.length = 0;
        let jumpedOnLanding = false;
        for (let i = 1; i <= landStep + 3; i++) {
            ctx.step({ keys: [0, 0, -1], jump: i === landStep - k });
            yield;
        }
        jumpedOnLanding = ch.events.some((e) => e.type === 'jump' && e.why === 'buffered') || (k === 0 && ch.events.some((e) => e.type === 'jump'));
        out.buffer.push({ beforeS: r3(k * STEP), jumped: jumpedOnLanding });
    }
    // controls answer within one frame: the first step after a key goes down moves the child
    ctx.place({ pos: [4, 0, 1], yaw: 0 });
    yield* ctx.run(10, { keys: null });
    const p0 = ch.pos.slice();
    ctx.step({ keys: [0, 0, 1] }); yield;
    out.firstStepMovedMm = mm(len(sub(ch.pos, p0)));
    // a 4 m drop: lands on its feet and walks on
    ctx.place('drop-4'); ch.events.length = 0;
    let landed = null;
    for (let i = 0; i < 60 * 8; i++) { ctx.step({ keys: [0, 0, -1] }); yield; if (landed === null && ch.mode === 'ground' && ch.pos[1] < 0.1) landed = ctx.sim.t; }
    out.drop4 = { landed: landed !== null, walkedOnM: r3(ctx.sim.course.spots['drop-4'].pos[2] - 3 - ch.pos[2]), mode: ch.mode };
    return out;
}

// ------------------------------------------------------------------------------------------------ M4
export function* trellisScenario(ctx, { how = 'keys' } = {}) {
    const out = { how };
    const ch = ctx.ch, tr = ctx.sim.course.trellis;
    ctx.place('trellis');
    ch.events.length = 0;
    const ev = [];
    let touch = null, standoff = new Set(), centreErr = 0, depth = 0, hold = null, maxStep = 0, prev = ch.pos.slice();
    const climbing = () => ch.mode === 'climb';
    for (let i = 0; i < 60 * 30; i++) {
        let c = how === 'keys' ? { keys: [0, 0, -1] } : i === 0 ? { click: { kind: 'trellis' } } : {};
        if (how === 'keys' && climbing()) {
            c = { keys: [0, 0, -1] };
            // let go of the key for a second in the middle of the climb
            if (ch.task.phase === 'up' && ch.task.u > 1.0 && hold === null) hold = { t: ctx.sim.t, y: ch.pos[1] };
            if (hold && ctx.sim.t - hold.t < 1.0) c = { keys: null };
            if (hold && hold.after === undefined && ctx.sim.t - hold.t >= 1.0) hold.after = ch.pos[1];
        }
        ctx.step({ ...c, action: touch !== null && !climbing() && ch.availableAction() === 'climb' });
        yield;
        if (touch === null && toLocal(tr.pose, ch.pos)[2] < ch.r + 0.03) touch = ctx.sim.t;
        if (climbing() && (ch.task.phase === 'up')) { const l = toLocal(tr.pose, ch.pos); standoff.add(l[2].toFixed(6)); centreErr = Math.max(centreErr, Math.abs(l[0])); }
        depth = Math.max(depth, ch.depth);
        maxStep = Math.max(maxStep, len(sub(ch.pos, prev))); prev = ch.pos.slice();
        for (const e of ch.events) ev.push(e); ch.events.length = 0;
        if (!climbing() && ev.some((e) => e.type === 'climb-end')) break;
    }
    const phases = ev.filter((e) => e.type === 'climb');
    const start = phases[0];
    // how long each part lasted, against its clip (the climb events say how long the part before them took)
    const lensOf = (list) => {
        const out = [];
        const all = list.filter((e) => e.type === 'climb' || e.type === 'climb-phase-end');
        for (let i = 1; i < all.length; i++) {
            const prevPhase = all[i - 1].phase, took = all[i].after;
            const want = { on_bottom: 51 / 30, off_top: 236 / 30, on_top: 234 / 30, off_bottom: 59 / 30 }[prevPhase];
            if (want !== undefined) out.push({ phase: prevPhase, took, want: +want.toFixed(4), ok: Math.abs(took - want) <= 1 / 60 + 1e-6 });
        }
        return out;
    };
    out.up = {
        holdAfterTouch: start && touch !== null ? r3(start.t - touch) : null,
        phases: phases.map((e) => ({ phase: e.phase, at: e.t, before: e.after ?? null })),
        standoffs: [...standoff].map(Number), centreErrMm: mm(centreErr),
        endOnRoof: { y: r4(ch.pos[1]), roofTop: tr.top, local: toLocal(tr.pose, ch.pos).map(r4), mode: ch.mode },
        letGo: hold ? { y: r4(hold.y), after1s: r4(hold.after ?? NaN) } : null,
        phaseLens: lensOf(ev),
        depthMm: mm(depth), maxStepCm: cm(maxStep),
    };
    // down again: walk toward the edge above the trellis (keys), or click the ground below
    const ev2 = []; depth = 0;
    const target = toWorld(tr.pose, [0, 0, 3.0]);
    for (let i = 0; i < 60 * 30; i++) {
        const c = how === 'keys' ? { keys: [0, 0, 1] } : i === 0 ? { click: { kind: 'ground', point: target, frame: 'world' } } : {};
        ctx.step({ ...c, action: !climbing() && !ch.liningUp && ch.availableAction() === 'climb' });
        yield;
        depth = Math.max(depth, ch.depth);
        for (const e of ch.events) ev2.push(e); ch.events.length = 0;
        if (!climbing() && ev2.some((e) => e.type === 'climb-end')) break;
    }
    out.down = { phases: ev2.filter((e) => e.type === 'climb').map((e) => ({ phase: e.phase, at: e.t, before: e.after ?? null })), phaseLens: lensOf(ev2), end: toLocal(tr.pose, ch.pos).map(r4), mode: ch.mode, depthMm: mm(depth), ended: ev2.find((e) => e.type === 'climb-end')?.where ?? null };
    if (how === 'keys') {
        // from the side: no hold
        ctx.place({ pos: [tr.pose.pos[0] - 1.4, 0, tr.pose.pos[2] + 0.25], yaw: 90 }); ch.events.length = 0;
        yield* ctx.run(120, i => ({ keys: [1, 0, 0], action: i === 100 }));
        out.fromSide = { held: ch.events.some((e) => e.type === 'climb') };
        // off the roof's other edge: drops, lands on its feet
        ctx.place('trellis-roof'); ch.events.length = 0;
        let landed = false;
        for (let i = 0; i < 60 * 6; i++) { ctx.step({ keys: [-1, 0, 0] }); yield; if (ch.mode === 'ground' && ch.pos[1] < 0.1) { landed = true; } }
        out.offRoofSide = { landed, events: [...new Set(ch.events.map((e) => e.type))] };
    }
    return out;
}

// ------------------------------------------------------------------------------------------------ M5
export function* barrelScenario(ctx, { how = 'keys' } = {}) {
    const out = { how };
    const ch = ctx.ch, b = ctx.sim.course.barrel;
    const home = [52, 0, 6];
    b.moveBy(sub(home, b.pos));
    ctx.place('barrel');
    ch.events.length = 0;
    const palmErr = () => { const f = dirOf(ch.yaw); const palm = add(ch.pos, mul(f, ch.o.pushPalm)); const d = Math.hypot(b.pos[0] - palm[0], b.pos[2] - palm[2]); return Math.abs(d - b.radiusToward(ch.task.dir)); };
    let pe = 0, foot = 0, bd = 0, cd = 0, touch = null, start = null, hands = null;
    const watch = () => {
        if (ch.task?.kind === 'push' && ch.task.arrived !== undefined) pe = Math.max(pe, palmErr());
        foot = Math.max(foot, Math.abs(b.pos[1] - home[1]));
        bd = Math.max(bd, b.depth());
        const dB = ctx.sim.w.depth(ch.centre, ch.r, ch.h, G.BARREL);
        if (Math.max(ch.depth, dB) > cd) { cd = Math.max(ch.depth, dB); out.childDeepest = { t: r3(ctx.sim.t), mode: ch.mode, task: ch.task?.kind ?? null, settle: ch.task?.settle ?? null, child: ch.pos.map(r3), barrel: b.pos.map(r3), intoBarrelMm: mm(dB), intoOtherMm: mm(ch.depth) }; }
        if (touch === null && Math.hypot(b.pos[0] - ch.pos[0], b.pos[2] - ch.pos[2]) < 0.4121 + ch.r + 0.03) touch = ctx.sim.t;
        const e = ch.events.find((x) => x.type === 'push'); if (e && start === null) start = e.t;
        const hh = ch.events.find((x) => x.type === 'push-hands'); if (hh && hands === null) hands = hh.t;
    };
    if (how === 'click') {
        ctx.step({ click: { kind: 'barrel' } }); yield;
        for (let i = 0; i < 60 * 12; i++) { ctx.step({}); yield; watch(); if (!ctx.pl.route && !ch.task && start !== null) break; }
        out.click = { started: start !== null, movedM: r3(b.pos[2] - home[2]), startAfterTouch: start !== null && touch !== null ? r3(start - touch) : null };
        out.palmErrMm = mm(pe); out.childDepthMm = mm(cd); out.barrelDepthMm = mm(bd);
        return out;
    }
    // out 3 m along the lane
    const z0 = b.pos[2];
    for (let i = 0; i < 60 * 8; i++) { ctx.step({ keys: [0, 0, 1] }); yield; watch(); if (b.pos[2] - z0 >= 3.0) break; }
    out.out = { movedM: r3(b.pos[2] - z0), startAfterTouch: start !== null && touch !== null ? r3(start - touch) : null, handsAfterStart: hands !== null ? r3(hands - start) : null };
    // turn round it (toward +x, then -z), then 3 m back
    yield* (function* () { for (let i = 0; i < 100; i++) { ctx.step({ keys: [1, 0, 0] }); yield; watch(); } })();
    yield* (function* () { for (let i = 0; i < 100; i++) { ctx.step({ keys: [0, 0, -1] }); yield; watch(); } })();
    const zt = b.pos[2];
    out.turned = { dir: ch.task?.dir?.map(r3) ?? null, mode: ch.mode };
    for (let i = 0; i < 60 * 8; i++) { ctx.step({ keys: [0, 0, -1] }); yield; watch(); if (zt - b.pos[2] >= 3.0) break; }
    out.back = { movedM: r3(zt - b.pos[2]), mode: ch.mode };
    // let go: the barrel stays
    const bs = b.pos.slice();
    yield* (function* () { for (let i = 0; i < 60; i++) { ctx.step({ keys: null }); yield; watch(); } })();
    out.letGo = { mode: ch.mode, barrelMovedMm: mm(len(sub(b.pos, bs))) };
    // into the end wall: it stops short of it, nothing shakes
    ctx.place({ pos: [b.pos[0], 0, b.pos[2] - 1.3], yaw: 0 });
    let blockedAt = null, jit = 0, pb = null, pc = null;
    for (let i = 0; i < 60 * 24; i++) {
        ctx.step({ keys: [0, 0, 1] }); yield; watch();
        if (ch.task?.blocked && blockedAt === null) blockedAt = ctx.sim.t;
        if (blockedAt !== null) {
            if (pb) jit = Math.max(jit, len(sub(b.pos, pb)), len(sub(ch.pos, pc)));
            pb = b.pos.slice(); pc = ch.pos.slice();
            if (ctx.sim.t - blockedAt > 3) break;
        }
    }
    const wallZ = 13;
    out.blocked = { gapCm: cm(wallZ - (b.pos[2] + b.maxRadius)), jitterMm: mm(jit), held3s: blockedAt !== null };
    out.palmErrMm = mm(pe); out.footErrMm = mm(foot); out.barrelDepthMm = mm(bd); out.childDepthMm = mm(cd);
    return out;
}

// ------------------------------------------------------------------------------------------------ M6
export function* clicksScenario(ctx, { count = 30, seed = 7 } = {}) {
    const out = { clicks: [] };
    const ch = ctx.ch, pl = ctx.pl;
    ctx.place('ob-start');
    const nav = pl.nav('world');
    const R = rng(seed);
    const ob = ctx.sim.course.obstacle;
    for (let n = 0; n < count; n++) {
        let goal = null;
        for (let tries = 0; tries < 400 && !goal; tries++) {
            const x = ob.x0 + R() * (ob.x1 - ob.x0), z = ob.z0 + R() * (ob.z1 - ob.z0);
            const g = nav.groundAt(x, z, 0.5);
            if (g === null || g > 1.2) continue;
            const test = nav.findPath({ x: ch.pos[0], y: ch.pos[1], z: ch.pos[2] }, { x, y: g, z });
            if (test && test.reachedGoal) goal = { x, y: g, z };
        }
        const route = pl.goTo('world', goal);
        let len0 = 0, prev = ch.pos;
        for (const c of route.corners) { len0 += Math.hypot(c.x - prev[0], c.z - prev[2]); prev = [c.x, c.y, c.z]; }
        const t0 = ctx.sim.t; pl.events.length = 0; ch.events.length = 0;
        let stall = 0, last = { t: t0, p: ch.pos.slice() };
        while (pl.route && ctx.sim.t - t0 < 120) {
            ctx.routeStep(); yield;
            if (Math.hypot(ch.pos[0] - last.p[0], ch.pos[2] - last.p[2]) >= 0.2) last = { t: ctx.sim.t, p: ch.pos.slice() };
            else if (!ch.task) stall = Math.max(stall, ctx.sim.t - last.t);
        }
        const took = ctx.sim.t - t0;
        const climbs = ch.events.filter((e) => e.type === 'mantle').length;
        out.clicks.push({ n, goal: [r3(goal.x), r3(goal.y), r3(goal.z)], d: r4(Math.hypot(ch.pos[0] - goal.x, ch.pos[2] - goal.z)), took: r3(took), bound: r3(len0 / pl.walkSpeed + 3 + climbs * 2.4), longestStallS: r3(stall), stuck: pl.events.some((e) => e.type === 'stuck'), mantles: climbs });
    }
    // the U, the pen and the 2 m block
    out.special = [];
    for (const [label, point] of [['U from outside', [86.5, 0, 24.5]], ['inside the pen', [74.5, 0, 24.5]], ['top of the 2 m block', [93.5, 2.0, 23.5]]]) {
        ctx.place('ob-start');
        ctx.step({ click: { kind: 'ground', point, frame: 'world' } }); yield;
        const t0 = ctx.sim.t;
        while (pl.route && ctx.sim.t - t0 < 90) { ctx.routeStep(); yield; }
        const stopped = ch.pos.slice();
        yield* ctx.run(90, {});
        out.special.push({ label, reachedGoal: pl.events.find((e) => e.type === 'route')?.reachedGoal ?? null, end: ch.pos.map(r3), dToClick: r3(Math.hypot(ch.pos[0] - point[0], ch.pos[2] - point[2])), shuffleAfterStopMm: mm(len(sub(ch.pos, stopped))) });
        pl.events.length = 0;
    }
    return out;
}

// ------------------------------------------------------------------------------------------------ M7
/** Standing on the deck: 60 s sailing (worst case), and through a lurch. */
export function* ferryStandScenario(ctx, { seconds = 60 } = {}) {
    const ch = ctx.ch, F = ctx.sim.ferry;
    ctx.place('deck-mid');
    yield* ctx.run(30, {});
    const l0 = toLocal(F.pose, ch.pos), y0 = wrapDeg(ch.yaw - headingOfQ(F.pose.rot));
    let drift = 0, vert = 0, off = 0, yawErr = 0, centreDeg = 0, roll = 0;
    for (let i = 0; i < 60 * seconds; i++) {
        ctx.step({}); yield;
        const l = toLocal(F.pose, ch.pos);
        drift = Math.max(drift, Math.hypot(l[0] - l0[0], l[2] - l0[2]));
        vert = Math.max(vert, Math.abs(l[1] - l0[1]));
        if (ch.mode !== 'ground' || ch.frame.id !== 'ferry') off++;
        yawErr = Math.max(yawErr, Math.abs(wrapDeg(ch.yaw - headingOfQ(F.pose.rot) - y0)));
        const p = ctx.camPose;
        const f = norm3(sub(p.look, p.pos));
        const toChild = norm3(sub(add(ctx.drawn.pos, [0, 0.9, 0]), p.pos));
        centreDeg = Math.max(centreDeg, Math.acos(Math.min(1, f[0] * toChild[0] + f[1] * toChild[1] + f[2] * toChild[2])) / DEG);
    }
    return { driftMm: mm(drift), verticalMm: mm(vert), offDeckFrames: off, facingErrDeg: r4(yawErr), childOffCentreDeg: r3(centreDeg), ferryMovedM: r3(Math.hypot(F.pose.pos[0], F.pose.pos[2] - 220)) };
}

function norm3(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

/** A walk on the deck, by keys: the deck-local track. */
export function* ferryWalkScenario(ctx) {
    const ch = ctx.ch, F = ctx.sim.ferry;
    ctx.place('deck-aft');
    yield* ctx.run(20, {});
    const track = [];
    // forward along the starboard walkway, round into the cabin door, inside, out again, aft and up the stern steps
    const legs = [[100, [1, 0]], [70, [0, -1]], [70, [0, 1]], [60, [0, 1]], [100, [1, 0]], [180, [1, 0]], [120, [-1, 0]], [180, [-1, 0]], [240, [-1, 0]]];
    let stuck = 0;
    for (const [n, d] of legs) for (let i = 0; i < n; i++) {
        ctx.step({ keysLocal: d }); yield;
        track.push(toLocal(F.pose, ch.pos).map(r4));
        if (ch.lastMove < 1e-5 && i > 10) stuck++;
    }
    return { track, end: toLocal(F.pose, ch.pos).map(r3), framesWithoutMoving: stuck };
}

/** A click walk on the deck to a spot in the cabin, then to the stern. */
export function* ferryClickScenario(ctx) {
    const ch = ctx.ch, F = ctx.sim.ferry;
    ctx.place('deck-bow');
    yield* ctx.run(20, {});
    const out = [];
    for (const spot of ['cabin-in', 'stern', 'deck-mid']) {
        const target = ctx.sim.course.spots[spot].pos;
        ctx.step({ click: { kind: 'ground', point: toWorld(F.pose, target), frame: 'ferry' } }); yield;
        const t0 = ctx.sim.t;
        const track = [];
        while (ctx.pl.route && ctx.sim.t - t0 < 40) { ctx.routeStep(); yield; track.push(toLocal(F.pose, ch.pos).map(r4)); }
        const l = toLocal(F.pose, ch.pos);
        out.push({ spot, d: r4(Math.hypot(l[0] - target[0], l[2] - target[2])), took: r3(ctx.sim.t - t0), track });
    }
    return out;
}

/** Jumps on the deck: standing, running; the deck-local landing spot. */
export function* ferryJumpScenario(ctx, { kind = 'standing' } = {}) {
    const ch = ctx.ch, F = ctx.sim.ferry;
    ctx.place('deck-aft');
    yield* ctx.run(20, {});
    let take = null;
    if (kind === 'standing') {
        take = toLocal(F.pose, ch.pos);
        ctx.step({ jump: true }); yield;
        for (let i = 0; i < 90; i++) { ctx.step({}); yield; }
    } else {
        for (let i = 0; i < 40; i++) { ctx.step({ keysLocal: [1, 0], run: true }); yield; }
        take = toLocal(F.pose, ch.pos);
        ctx.step({ keysLocal: [1, 0], run: true, jump: true }); yield;
        while (ch.mode === 'air') { ctx.step({ keysLocal: [1, 0], run: true }); yield; }
        ctx.step({ keys: null }); yield;
    }
    const land = ch.events.filter((e) => e.type === 'land').at(-1);
    return { take: take.map(r4), land: toLocal(F.pose, ch.pos).map(r4), events: ch.events.filter((e) => e.type !== 'frame').map((e) => e.type) };
}

/** The docking: the ferry comes alongside the dock and stops; the child walks off through the gangway and back. */
export function* ferryDockScenario(ctx) {
    const ch = ctx.ch, F = ctx.sim.ferry, sim = ctx.sim;
    ctx.place('deck-mid');
    // sail in
    while (sim.t < (sim.dockAt ?? 20) + 0.5) { ctx.step({}); yield; }
    const docked = F.pose.pos.slice();
    // open the gate
    const gate = sim.course.byName.get('gate');
    sim.w.setEnabled(gate.id, false);
    // to the gangway, then off onto the dock and back
    let maxStep = 0, prevW = ctx.drawn.pos.slice(), frames = [];
    const go = function* (n, d) { for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; const p = ctx.drawn.pos; maxStep = Math.max(maxStep, len(sub(p, prevW))); prevW = p.slice(); frames.push(ch.frame.id); } };
    yield* go(55, [1, 0]);
    yield* go(480, [0, 1]);
    const onDock = ch.frame.id === 'world' && sim.w.tagOf(ch.groundId) === 'dock';
    yield* go(480, [0, -1]);
    const back = ch.frame.id === 'ferry';
    let still = 0;
    for (let i = 0; i < 60; i++) { const a = F.pose.pos.slice(); ctx.step({}); yield; still = Math.max(still, len(sub(F.pose.pos, a))); }
    return { dockedPose: docked.map(r3), deckMovesAfterDockingMm: mm(still), reachedDock: onDock, backOnDeck: back, maxDrawnStepCm: cm(maxStep), frameSwitches: frames.filter((f, i) => i && f !== frames[i - 1]).length };
}

/** The last safe spot as a frame and a spot on it: wherever the deck has gone, the return lands there. */
export function* ferrySafeSpotScenario(ctx) {
    const ch = ctx.ch, F = ctx.sim.ferry, sim = ctx.sim;
    ctx.place('deck-mid');
    yield* ctx.run(30, {});
    const safe = { frame: 'ferry', local: toLocal(F.pose, ch.pos) };
    // sail on 20 s, then the return (a stand-in for a fall: the child is put back on the safe spot)
    yield* ctx.run(60 * 20, {});
    const fw = toWorld(F.pose, safe.local);
    ch.place([fw[0], fw[1] + 0.02, fw[2]], ch.yaw, 'ferry');
    yield* ctx.run(60, {});
    const l = toLocal(F.pose, ch.pos);
    return { errorCm: cm(Math.hypot(l[0] - safe.local[0], l[2] - safe.local[2])), onDeck: ch.frame.id === 'ferry' && ch.mode === 'ground', vertCm: cm(Math.abs(l[1] - safe.local[1])) };
}

/** Drawn against simulated: drawing at 144 a second with physics at 60, how far the drawn child slips on the
 * drawn deck between drawn frames (the research's test: the child standing on the sailing deck). Ours draws the
 * child at (the deck's pose at the frame's time) x (its spot on the deck, interpolated between physics steps); the
 * naive way draws its last physics position while the deck is drawn at the frame's time. */
export function* ferrySlipScenario(ctx, { renderHz = 144, seconds = 20 } = {}) {
    const ch = ctx.ch, F = ctx.sim.ferry, sim = ctx.sim;
    ctx.place('deck-mid');
    yield* ctx.run(30, {});
    let worst = 0, prev = null, worstN = 0, prevN = null;
    const R = 1 / renderHz;
    let tDraw = sim.t;
    for (let k = 0; k < seconds * renderHz; k++) {
        tDraw += R;
        while (sim.t < tDraw - 1e-12) { ctx.step({}); yield; }
        const deckNow = F.poseAt(tDraw);
        const dp = sim.drawnPose(tDraw);
        const lp = toLocal(deckNow, dp.pos);
        if (prev) worst = Math.max(worst, len(sub(lp, prev)));
        prev = lp;
        const raw = toLocal(deckNow, ch.pos);
        if (prevN) worstN = Math.max(worstN, len(sub(raw, prevN)));
        prevN = raw;
    }
    return { renderHz, slipMm: mm(worst), slipWithoutInterpolationMm: mm(worstN) };
}

/** The camera on the sailing deck: standing, then into the cabin, round inside, out and along the deck. Every
 * frame: the share of the child in view and unhidden, the camera's clearance from anything, and its roll. */
export function* ferryCameraScenario(ctx) {
    const ch = ctx.ch, F = ctx.sim.ferry, w = ctx.sim.w;
    ctx.place('deck-aft');
    const vis = [], clear = [], off = [], rolls = [];
    const watch = (standing) => {
        const p = ctx.camPose;
        vis.push(visibleShare(w, p, ctx.drawn.pos));
        // clearance: a 0.1 m ball at the camera touches nothing
        clear.push(w.contactsOf(w.sphereShape(0.1), p.pos, CAM_MASK, 'cam-ball').reduce((m, k) => Math.max(m, k.depth + 0.0), -1));
        const f = norm3(sub(p.look, p.pos));
        const right = norm3([f[2], 0, -f[0]]);
        rolls.push(Math.abs(Math.asin(Math.max(-1, Math.min(1, right[1])))) / DEG);
        if (standing) {
            const toChild = norm3(sub(add(ctx.drawn.pos, [0, 0.9, 0]), p.pos));
            off.push(Math.acos(Math.min(1, f[0] * toChild[0] + f[1] * toChild[1] + f[2] * toChild[2])) / DEG);
        }
    };
    for (let i = 0; i < 60 * 10; i++) { ctx.step({ keys: null }); yield; watch(true); }
    // to the door and in: forward along the deck, across to the door's line, in, round, out
    const legs = [[150, [1, 0]], [60, [0, -1]], [200, [1, 0]], [90, [0, 1]], [90, [-1, 0]], [120, [-1, 0]], [120, [0, 1]], [150, [1, 0]], [120, [-1, 0]]];
    for (const [n, d] of legs) for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; watch(false); }
    const inCabin = (() => { const l = toLocal(F.pose, ch.pos); return l; })();
    const share30 = vis.filter((v) => v >= 0.3).length / vis.length;
    return {
        frames: vis.length, minShare: r3(Math.min(...vis)), share30: +share30.toFixed(5),
        cameraIntoThingsMm: mm(Math.max(0, ...clear)), maxRollDeg: +Math.max(...rolls).toFixed(5), childOffCentreDeg: r3(Math.max(...off)),
        end: inCabin.map(r3),
    };
}

/** A bot that reaches every named spot with the move each needs, one after another, by clicks. */
export function* botScenario(ctx) {
    const ch = ctx.ch, sim = ctx.sim, pl = ctx.pl;
    const S = sim.course.spots;
    const out = [];
    ctx.place('step-0.3');
    const stops = [
        ['step 0.3 m', { kind: 'ground', point: [-37.5, 0.3, 6.5], frame: 'world' }, (p) => Math.abs(p[1] - 0.3) < 0.02],
        ['slope 35', { kind: 'ground', point: [-14, 1.5, 7.2], frame: 'world' }, (p) => Math.abs(p[1] - 1.5) < 0.03],
        ['ledge 1.3 m', { kind: 'ground', point: [13, 1.3, 7.6], frame: 'world' }, (p) => Math.abs(p[1] - 1.3) < 0.02],
        ['ledge 1.335 m', { kind: 'ground', point: [16, 1.335, 7.6], frame: 'world' }, (p) => Math.abs(p[1] - 1.335) < 0.02],
        ['the trellis roof', { kind: 'trellis' }, (p) => Math.abs(p[1] - 3.58088) < 0.02],
        ['down the trellis', { kind: 'ground', point: [40, 0, 9.5], frame: 'world' }, (p) => p[1] < 0.02],
        ['push the barrel', { kind: 'barrel' }, () => true],
        ['the obstacle course end', { kind: 'ground', point: [97, 0, 28], frame: 'world' }, (p) => p[1] < 0.02],
    ];
    for (const [label, click, okAt] of stops) {
        const t0 = sim.t;
        ctx.step({ click }); yield;
        while ((pl.route || ch.task) && sim.t - t0 < 200) { ctx.routeStep(); yield; }
        out.push({ label, ok: okAt(ch.pos) && !pl.events.some((e) => e.type === 'stuck' && e.t >= t0), took: r3(sim.t - t0), at: ch.pos.map(r3) });
    }
    return out;
}

/** The same on the sailing deck: the cabin, the stern up its steps, onto a bow crate (a climb on a moving deck). */
export function* deckBotScenario(ctx) {
    const ch = ctx.ch, sim = ctx.sim, pl = ctx.pl, F = sim.ferry;
    ctx.place('deck-mid');
    const out = [];
    const stops = [
        ['the cabin', [3.0, 0, 0], (l) => l[1] < 0.02],
        ['the stern deck', [-5.5, 0.6, 0], (l) => Math.abs(l[1] - 0.6) < 0.02],
        ['onto a bow crate', [6.1, 0.6, -1.4], (l) => Math.abs(l[1] - 0.6) < 0.02],
        ['back to the middle', [-1.0, 0, -1.2], (l) => l[1] < 0.02],
    ];
    for (const [label, spot, okAt] of stops) {
        const t0 = sim.t;
        ctx.step({ click: { kind: 'ground', point: toWorld(F.pose, spot), frame: 'ferry' } }); yield;
        while ((pl.route || ch.task) && sim.t - t0 < 60) { ctx.routeStep(); yield; }
        const l = toLocal(F.pose, ch.pos);
        out.push({ label, ok: okAt(l) && Math.hypot(l[0] - spot[0], l[2] - spot[2]) < 0.4, took: r3(sim.t - t0), at: l.map(r3), mantles: ch.events.filter((e) => e.type === 'mantle').length });
    }
    return out;
}

export const SCENARIOS = {
    steps: { fn: stepsScenario, sim: { ferry: 'still' } },
    slopes: { fn: slopesScenario, sim: { ferry: 'still' } },
    ledges: { fn: ledgesScenario, sim: { ferry: 'still' } },
    jumps: { fn: jumpsScenario, sim: { ferry: 'still' } },
    'trellis-keys': { fn: (c) => trellisScenario(c, { how: 'keys' }), sim: { ferry: 'still' } },
    'trellis-click': { fn: (c) => trellisScenario(c, { how: 'click' }), sim: { ferry: 'still' } },
    'barrel-keys': { fn: (c) => barrelScenario(c, { how: 'keys' }), sim: { ferry: 'still' } },
    'barrel-click': { fn: (c) => barrelScenario(c, { how: 'click' }), sim: { ferry: 'still' } },
    clicks: { fn: clicksScenario, sim: { ferry: 'still' } },
    'ferry-stand-sail': { fn: ferryStandScenario, sim: { ferry: 'sail' } },
    'ferry-stand-lurch': { fn: (c) => ferryStandScenario(c, { seconds: 20 }), sim: { ferry: 'lurch', lurchAt: 8 } },
    'ferry-walk-still': { fn: ferryWalkScenario, sim: { ferry: 'still' } },
    'ferry-walk-sail': { fn: ferryWalkScenario, sim: { ferry: 'sail' } },
    'ferry-click-sail': { fn: ferryClickScenario, sim: { ferry: 'sail' } },
    'ferry-jump-sail': { fn: (c) => ferryJumpScenario(c, { kind: 'standing' }), sim: { ferry: 'sail' } },
    'ferry-jump-lurch': { fn: (c) => ferryJumpScenario(c, { kind: 'standing' }), sim: { ferry: 'lurch', lurchAt: 0.9 } },
    'ferry-runjump-still': { fn: (c) => ferryJumpScenario(c, { kind: 'running' }), sim: { ferry: 'still' } },
    'ferry-runjump-sail': { fn: (c) => ferryJumpScenario(c, { kind: 'running' }), sim: { ferry: 'sail' } },
    'ferry-runjump-lurch': { fn: (c) => ferryJumpScenario(c, { kind: 'running' }), sim: { ferry: 'lurch', lurchAt: 1.0 } },
    'ferry-dock': { fn: ferryDockScenario, sim: { ferry: 'dock', dockAt: 20 } },
    'ferry-safe': { fn: ferrySafeSpotScenario, sim: { ferry: 'sail' } },
    'ferry-slip': { fn: ferrySlipScenario, sim: { ferry: 'sail' } },
    'ferry-camera': { fn: ferryCameraScenario, sim: { ferry: 'sail' } },
    bot: { fn: botScenario, sim: { ferry: 'still' } },
    'deck-bot': { fn: deckBotScenario, sim: { ferry: 'sail' } },
};

/** Runs a scenario to the end; returns its result, the deepest the capsule went and the camera log. */
export function runScenario(Ammo, glbs, name, { onFrame = null, maxFrames = Infinity } = {}) {
    const S = SCENARIOS[name];
    const ctx = new Ctx(Ammo, glbs, S.sim);
    ctx.sim.dockAt = S.sim.dockAt;
    ctx.onFrame = onFrame;
    const gen = S.fn(ctx);
    let r = gen.next();
    while (!r.done && ctx.frames < maxFrames) r = gen.next();
    return { name, result: r.value, maxDepthMm: mm(ctx.maxDepth), deepest: ctx.depthWhere, frames: ctx.frames, camLog: ctx.camLog, queries: ctx.sim.w.queries };
}
