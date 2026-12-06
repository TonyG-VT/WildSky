// The engine test's harness, shared by the WebGPU page (main.ts, in Chromium) and the Node run of the same engine on
// its null device (../node/engine-node.ts): it plays a scenario frame by frame on the game clock through the runtime's
// own createTassel(), and reads every measure back from the engine's own nodes and mesh instances after the runtime
// wrote them (and, for the tail's box and whether it was drawn, after the engine's own frame: culling ran).
import type * as PC from 'playcanvas';
import { createTassel, need, type Tassel } from '../../../../src/actors/tassel/index.ts';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { setEightTime, setSweepTime, type Scenario } from './scenarios.ts';

type V3 = readonly [number, number, number];

export interface Env {
    readonly pc: typeof PC;
    readonly app: PC.AppBase;
    readonly container: PC.ContainerResource;
    readonly camera: PC.Entity;
    /** Waits until the engine has drawn (culled and rendered) the current state. */
    readonly draw: () => Promise<void>;
    readonly setLabel: (text: string) => void;
    readonly fps: number;
}

/** The forward renderer's own rule for keeping a mesh instance for a camera (Renderer.cull in 2.24.0). */
function keptByCamera(mi: PC.MeshInstance, camera: PC.Camera): boolean {
    return !mi.cull || camera.frustum.containsAabb(mi.aabb);
}

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angleDeg = (a: V3, b: V3) => {
    const na = Math.hypot(...a), nb = Math.hypot(...b);
    return (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (na * nb)))) * 180) / Math.PI;
};

export interface Measures {
    scenario: string;
    frames: number;
    fps: number;
    /** The most any tail joint's point moved, in body space (the kit's measure), in one frame and in one 30th of a second. */
    tailStepFrame: { m: number; at: number };
    tailStep30: { m: number; at: number };
    tailStep30World: { m: number; at: number };
    /** The eyes' turn from rest (the rule's sqrt(yaw^2 + pitch^2)), read back from the eyeball nodes. */
    eyeMaxDeg: { deg: number; at: number };
    gazeMaxDeg: number;
    lidMaxDeg: number;
    lidClosedFrames: number;
    held: Array<{ label: string; from: number; to: number; frames: number; worstDeg: number; meanDeg: number }>;
    /** Frames where a joint's point lay outside the tail mesh's own world box, and frames the main camera's cull rule
     *  kept the tail (the forward renderer's !cull || frustum.containsAabb(aabb); visibleThisFrame is also set by the
     *  sun's shadow pass, so it can't tell). */
    boxMisses: number;
    boxFrames: number;
    inViewFrames: number;
    rootTurnMaxDeg: number;
    nonFinite: number;
    swishMax: number;
    moverSpeedMax: number;
    events: Array<{ at: number; label: string }>;
}

export class Run {
    readonly s: Scenario;
    readonly tassel: Tassel;
    readonly clock = new GameClock();
    readonly env: Env;
    frame = 0;
    readonly m: Measures;
    private prevBody: V3[] | null = null;
    private prevBody30: V3[][] = [];
    private prevWorld30: V3[][] = [];
    private prevPos: V3 | null = null;
    private nextEvent = 0;
    private shot = -1;
    private pendingPoints: V3[] = [];
    private readonly rest: { L: PC.Quat; R: PC.Quat };
    /** Frames between two that are a 30th of a second apart. */
    private readonly per30: number;

    constructor(env: Env, s: Scenario) {
        this.env = env;
        this.s = s;
        this.per30 = Math.max(1, Math.round(env.fps / 30));
        this.tassel = createTassel(env.container, { seed: s.seed, turnRoot: s.turnRoot ?? false, position: s.start });
        env.app.root.addChild(this.tassel.entity);
        const rr = this.tassel.rig.rest.eyes;
        this.rest = {
            L: new env.pc.Quat(rr.L.ballRest[0], rr.L.ballRest[1], rr.L.ballRest[2], rr.L.ballRest[3]),
            R: new env.pc.Quat(rr.R.ballRest[0], rr.R.ballRest[1], rr.R.ballRest[2], rr.R.ballRest[3])
        };
        this.m = {
            scenario: s.name, frames: 0, fps: env.fps,
            tailStepFrame: { m: 0, at: 0 }, tailStep30: { m: 0, at: 0 }, tailStep30World: { m: 0, at: 0 },
            eyeMaxDeg: { deg: 0, at: 0 }, gazeMaxDeg: 0, lidMaxDeg: 0, lidClosedFrames: 0,
            held: s.held.map((h) => ({ label: h.label, from: h.from, to: h.to, frames: 0, worstDeg: 0, meanDeg: 0 })),
            boxMisses: 0, boxFrames: 0, inViewFrames: 0, rootTurnMaxDeg: 0, nonFinite: 0, swishMax: 0, moverSpeedMax: 0,
            events: []
        };
    }

    get time(): number {
        return this.clock.now / 1000;
    }

    private cameraFor(t: number): void {
        let i = 0;
        for (let k = 0; k < this.s.shots.length; k++) if (this.s.shots[k]!.from <= t + 1e-9) i = k;
        if (i === this.shot) return;
        this.shot = i;
        const sh = this.s.shots[i]!;
        const cam = this.env.camera;
        cam.setPosition(sh.pos[0], sh.pos[1], sh.pos[2]);
        cam.lookAt(sh.target[0], sh.target[1], sh.target[2]);
        cam.camera!.fov = sh.fov;
    }

    /** One frame: the clock steps exactly 1/fps s, the script acts, Tassel updates; then the engine draws it. */
    async step(): Promise<void> {
        const first = this.frame === 0;
        const before = this.clock.now;
        if (!first) this.clock.step(1000 / this.env.fps);
        const t = this.time;
        const dt = (this.clock.now - before) / 1000;
        setEightTime(t);
        setSweepTime(t);
        while (this.nextEvent < this.s.events.length && this.s.events[this.nextEvent]!.at <= t + 1e-9) {
            const e = this.s.events[this.nextEvent++]!;
            e.run(this.tassel);
            this.m.events.push({ at: Math.round(t * 1000) / 1000, label: e.label });
            this.env.setLabel(e.label);
        }
        this.tassel.setWind(this.s.wind(t));
        this.s.each?.(this.tassel, t);
        this.tassel.update(dt);
        this.cameraFor(t);
        this.measureBefore(t);
        await this.env.draw();
        this.measureAfterDraw();
        this.frame++;
        this.m.frames = this.frame;
    }

    private measureBefore(t: number): void {
        const pc = this.env.pc;
        const ta = this.tassel;
        const world = ta.tailWorldPoints();
        const bodyInv = ta.parts.body.getWorldTransform().clone().invert();
        const body: V3[] = world.map((p) => {
            const v = bodyInv.transformPoint(new pc.Vec3(p[0], p[1], p[2]));
            return [v.x, v.y, v.z] as const;
        });
        for (const p of world) if (!p.every(Number.isFinite)) this.m.nonFinite++;
        const stepMax = (a: V3[] | null | undefined, b: V3[]) => (a ? Math.max(...b.map((p, i) => dist(p, a[i]!))) : 0);
        const sf = stepMax(this.prevBody, body);
        if (sf > this.m.tailStepFrame.m) this.m.tailStepFrame = { m: sf, at: t };
        // a 30th of a second back (the file's step limits are per frame at 30 a second)
        const back = this.prevBody30.length >= this.per30 ? this.prevBody30[this.prevBody30.length - this.per30] : null;
        const s30 = stepMax(back, body);
        if (s30 > this.m.tailStep30.m) this.m.tailStep30 = { m: s30, at: t };
        const backW = this.prevWorld30.length >= this.per30 ? this.prevWorld30[this.prevWorld30.length - this.per30] : null;
        const w30 = stepMax(backW, world);
        if (w30 > this.m.tailStep30World.m) this.m.tailStep30World = { m: w30, at: t };
        this.prevBody = body;
        this.prevBody30.push(body);
        this.prevWorld30.push(world);
        if (this.prevBody30.length > this.per30) this.prevBody30.shift();
        if (this.prevWorld30.length > this.per30) this.prevWorld30.shift();
        // the eyes from the engine's nodes: rest^-1 x now = yaw (about +Y) x pitch (about +X)
        for (const [ball, rest] of [[ta.parts.ballL, this.rest.L], [ta.parts.ballR, this.rest.R]] as const) {
            const q = rest.clone().invert().mul(ball.getLocalRotation());
            const g = q.transformVector(new pc.Vec3(0, 0, 1));
            const pitch = Math.asin(Math.max(-1, Math.min(1, -g.y)));
            const yaw = Math.atan2(g.x, g.z);
            const rule = (Math.hypot(yaw, pitch) * 180) / Math.PI;
            const gaze = (Math.acos(Math.max(-1, Math.min(1, g.z))) * 180) / Math.PI;
            if (rule > this.m.eyeMaxDeg.deg) this.m.eyeMaxDeg = { deg: rule, at: t };
            this.m.gazeMaxDeg = Math.max(this.m.gazeMaxDeg, gaze);
        }
        const lidQ = ta.parts.lidL.getLocalRotation();
        const lidDeg = (2 * Math.acos(Math.min(1, Math.abs(lidQ.w))) * 180) / Math.PI;
        this.m.lidMaxDeg = Math.max(this.m.lidMaxDeg, lidDeg);
        if (lidDeg > 120) this.m.lidClosedFrames++;
        // a held point: its end section (tail.15's end to tail.20's tip) against the way from the bead to the goal
        const c = ta.parts.body.getPosition();
        const centre: V3 = [c.x, c.y, c.z];
        this.s.held.forEach((h, i) => {
            if (t < h.from || t > h.to) return;
            const endDir: V3 = [world[20]![0] - world[15]![0], world[20]![1] - world[15]![1], world[20]![2] - world[15]![2]];
            const goalDir: V3 = [h.goal[0] - centre[0], h.goal[1] - centre[1], h.goal[2] - centre[2]];
            const e = angleDeg(endDir, goalDir);
            const rec = this.m.held[i]!;
            rec.meanDeg = (rec.meanDeg * rec.frames + e) / (rec.frames + 1);
            rec.frames++;
            rec.worstDeg = Math.max(rec.worstDeg, e);
        });
        const rt = ta.motion.rootTurn;
        this.m.rootTurnMaxDeg = Math.max(this.m.rootTurnMaxDeg, (Math.hypot(rt.yaw, rt.pitch) * 180) / Math.PI);
        this.m.swishMax = Math.max(this.m.swishMax, ta.info?.swish ?? 0);
        const r = ta.parts.root.getPosition();
        const pos: V3 = [r.x, r.y, r.z];
        if (this.prevPos) this.m.moverSpeedMax = Math.max(this.m.moverSpeedMax, dist(pos, this.prevPos) * this.env.fps);
        this.prevPos = pos;
        this.pendingPoints = world;
    }

    /** After the engine's frame: the tail mesh's own world box (PlayCanvas's, from its joints) holds every joint's point. */
    private measureAfterDraw(): void {
        let kept = false;
        const camera = this.env.camera.camera!.camera;
        for (const mi of this.tassel.parts.tailMeshInstances) {
            const box = mi.aabb;
            const lo = box.getMin(), hi = box.getMax();
            const tol = 0.002;
            const inside = this.pendingPoints.every((p) => p[0] >= lo.x - tol && p[0] <= hi.x + tol && p[1] >= lo.y - tol && p[1] <= hi.y + tol && p[2] >= lo.z - tol && p[2] <= hi.z + tol);
            if (!inside) this.m.boxMisses++;
            if (keptByCamera(mi, camera)) kept = true;
        }
        this.m.boxFrames++;
        if (kept) this.m.inViewFrames++;
    }

    /** The pose the runtime wrote this frame, for a renderer outside the engine (the CPU films). */
    pose(): Record<string, unknown> {
        const p = this.tassel.pose!;
        return { t: this.time, root: p.root, body: p.body, ballL: p.ballL, ballR: p.ballR, lidL: p.lidL, lidR: p.lidR, tail: p.tail, shot: this.shot };
    }

    destroy(): void {
        this.tassel.destroy();
    }
}

/** PlayCanvas and the dotted names: what the parser named, what findByName finds, what the skin bound. */
export function checkNames(env: Env): Record<string, unknown> {
    const t = createTassel(env.container, { seed: 'names' });
    const names: string[] = [];
    t.entity.forEach((n) => { names.push(n.name); });
    const dotted = names.filter((n) => n.includes('.'));
    const found = dotted.filter((n) => t.entity.findByName(n)?.name === n);
    const scene = t.entity.children[0]?.name ?? '';
    const byPath = t.entity.findByPath(['tassel', 'body', 'eye.L', 'eye.L.ball']) ?? t.entity.findByPath([scene, 'tassel', 'body', 'eye.L', 'eye.L.ball']);
    const bones = t.parts.tailMeshInstances.map((mi) => (mi.skinInstance?.bones ?? []).map((b) => b.name));
    const boundToMesh = t.parts.tailMeshInstances.some((mi) => (mi.skinInstance?.bones ?? []).some((b) => b === t.parts.tailMesh));
    let missingThrows = '';
    try { need(t.entity, 'tail.21'); } catch (e) { missingThrows = String((e as Error).message); }
    const out = {
        nodes: names.length, dotted: dotted.length, foundByName: found.length, dottedNames: dotted,
        topLevel: t.entity.children.map((c) => c.name), findByPathArray: byPath?.name ?? null,
        tailSkinBones: bones[0] ?? [], boneFellBackToMesh: boundToMesh, meshInstances: t.parts.tailMeshInstances.length,
        needOnMissing: missingThrows
    };
    t.destroy();
    return out;
}

/** The reference clips through PlayCanvas's own anim system: do the dotted names bind? */
export function checkAnimBinder(env: Env): Record<string, unknown> {
    const pc = env.pc;
    const entity = env.container.instantiateRenderEntity();
    const out: Record<string, unknown> = {};
    for (const name of ['idle', 'point', 'happy_wiggle']) {
        const asset = env.container.animations.find((a) => (a.resource as PC.AnimTrack).name === name);
        if (!asset) { out[name] = 'no clip'; continue; }
        const track = asset.resource as PC.AnimTrack;
        const evaluator = new pc.AnimEvaluator(new pc.DefaultAnimBinder(entity));
        const at = 1.0;
        evaluator.addClip(new pc.AnimClip(track, at, 1, false, false));
        evaluator.update(0);
        let curves = 0, bound = 0, worst = 0;
        for (const c of track.curves) {
            const path = c.paths[0]!;
            if (path.propertyPath[0] !== 'localRotation') continue;
            curves++;
            const node = entity.findByName(path.entityPath[path.entityPath.length - 1]!);
            if (!node) continue;
            const data = track.outputs[c.output]!.data;
            const k = Math.round(at * 30) * 4;
            const got = node.getLocalRotation();
            const d = (2 * Math.acos(Math.min(1, Math.abs(data[k]! * got.x + data[k + 1]! * got.y + data[k + 2]! * got.z + data[k + 3]! * got.w))) * 180) / Math.PI;
            worst = Math.max(worst, d);
            if (d < 0.05) bound++;
        }
        out[name] = { rotationCurves: curves, boundAndMatching: bound, worstDeg: worst };
    }
    entity.destroy();
    return out;
}

/**
 * The tail's culling box follows its joints: posed above the head, seen through a narrow lens where the rest pose's
 * box is out of view. Then the planted fault: the box frozen at rest (setCustomAabb) culls the posed tail. Leaves the
 * narrow view up for the runner's picture; checkCullEnd() puts things back.
 */
export async function checkCull(env: Env): Promise<Record<string, unknown>> {
    const pc = env.pc;
    const t = createTassel(env.container, { seed: 'cull', blinks: false, darts: false });
    env.app.root.addChild(t.entity);
    await env.draw();
    const mi = t.parts.tailMeshInstances[0]!;
    const restBox = new pc.BoundingBox();
    restBox.copy(mi.aabb);
    t.pointTail([0, 6, 0.4]);
    for (let i = 0; i < 150; i++) {
        t.update(1 / 60);
        await env.draw();
    }
    const cam = env.camera;
    cullKeep = { pos: cam.getPosition().clone(), rot: cam.getRotation().clone(), fov: cam.camera!.fov, tassel: t, mi, restBox };
    const tip = t.tailWorldPoints()[20]!;
    cam.setPosition(tip[0], tip[1] + 0.02, tip[2] + 0.7);
    cam.lookAt(tip[0], tip[1] - 0.04, tip[2]);
    cam.camera!.fov = 12;
    await env.draw();
    await env.draw();
    const camera = cam.camera!.camera;
    const posedBox = new pc.BoundingBox();
    posedBox.copy(mi.aabb);
    const res: Record<string, unknown> = {
        cullFlag: mi.cull,
        restBoxInView: camera.frustum.containsAabb(restBox),
        posedBoxInView: camera.frustum.containsAabb(posedBox),
        keptByCamera: keptByCamera(mi, camera),
        restBoxMaxY: restBox.getMax().y,
        posedBoxMaxY: posedBox.getMax().y,
        tip
    };
    // the planted fault: a box frozen at rest turns off the skin's update before culling, and the camera culls the tail
    mi.setCustomAabb(restBox);
    await env.draw();
    res.keptWithFrozenRestBox = keptByCamera(mi, camera);
    mi.setCustomAabb(null);
    await env.draw();
    await env.draw();
    res.keptAgain = keptByCamera(mi, camera);
    return res;
}

let cullKeep: { pos: PC.Vec3; rot: PC.Quat; fov: number; tassel: Tassel; mi: PC.MeshInstance; restBox: PC.BoundingBox } | null = null;

/** Puts the camera back and removes the cull check's Tassel. */
export function checkCullEnd(env: Env): void {
    if (!cullKeep) return;
    const cam = env.camera;
    cam.setPosition(cullKeep.pos);
    cam.setRotation(cullKeep.rot);
    cam.camera!.fov = cullKeep.fov;
    cullKeep.tassel.destroy();
    cullKeep = null;
}

/**
 * The file's own reference clips, played one after another through PlayCanvas's anim system (their keys as the file
 * has them, no runtime), on the same light and frame-stepped clock, for films to judge the runtime's motion beside.
 * Each clip plays once from its first key to its last, then holds 0.5 s.
 */
export class ClipRun {
    readonly env: Env;
    readonly entity: PC.Entity;
    readonly clips: Array<{ name: string; track: PC.AnimTrack }>;
    frame = 0;
    private index = 0;
    private clipTime = 0;
    private evaluator: PC.AnimEvaluator | null = null;
    readonly seconds: number;
    private readonly hold = 0.5;

    constructor(env: Env, names: readonly string[], shot: { pos: V3; target: V3; fov: number }) {
        this.env = env;
        this.entity = env.container.instantiateRenderEntity();
        env.app.root.addChild(this.entity);
        this.clips = names.map((name) => {
            const a = env.container.animations.find((x) => (x.resource as PC.AnimTrack).name === name);
            if (!a) throw new Error(`the file has no clip ${name}`);
            return { name, track: a.resource as PC.AnimTrack };
        });
        this.seconds = this.clips.reduce((s, c) => s + c.track.duration + this.hold, 0);
        const cam = env.camera;
        cam.setPosition(shot.pos[0], shot.pos[1], shot.pos[2]);
        cam.lookAt(shot.target[0], shot.target[1], shot.target[2]);
        cam.camera!.fov = shot.fov;
        this.begin();
    }

    private begin(): void {
        const c = this.clips[this.index]!;
        this.evaluator = new this.env.pc.AnimEvaluator(new this.env.pc.DefaultAnimBinder(this.entity));
        this.evaluator.addClip(new this.env.pc.AnimClip(c.track, 0, 1, false, false));
        this.clipTime = 0;
        this.env.setLabel(`the file's reference clip: ${c.name}`);
    }

    async step(): Promise<void> {
        if (this.frame > 0) {
            this.clipTime += 1 / this.env.fps;
            const c = this.clips[this.index]!;
            if (this.clipTime > c.track.duration + this.hold - 1e-9 && this.index + 1 < this.clips.length) {
                this.index++;
                this.begin();
            }
        }
        const c = this.clips[this.index]!;
        const ev = this.evaluator!;
        // the clip's own time, held at its last key: set it and evaluate
        const clip = ev.clips[0]!;
        clip.time = Math.min(this.clipTime, c.track.duration);
        ev.update(0);
        await this.env.draw();
        this.frame++;
    }

    destroy(): void {
        this.entity.destroy();
    }
}
