// Tassel in PlayCanvas (2.24.0): the thin layer over the engine-free motion in ./core. It adds the whole scene of
// Tassel's file (both roots, `tassel` and `tail`), finds every part by its exact name with need() (a missing one
// throws), checks that the tail's skin found every joint by name, reads the rules from the root's extras and the rest
// pose from the nodes, and each update(dt) on the game clock writes the motion's pose onto the nodes.
//
// PlayCanvas and the dotted names (checked on 2.24.0, see README.md): the glTF parser names each entity exactly as
// the node (dots kept: `eye.L.ball`, `tail.01`), findByName matches the whole name, findByPath splits only on "/",
// and the anim system's paths are arrays of names, so dots never split a name. The skin finds its bones with
// findByName under the instantiated root and silently falls back to the mesh's own entity for a name it can't find;
// createTassel checks every bone instead of trusting that.
//
// The tail's bounds: PlayCanvas 2.24.0 bounds a skinned mesh from per-joint boxes moved by the joints' matrices, and
// updates those matrices before culling for every skinned mesh in the layers, so the tail's culling box follows its
// joints by itself. Setting a custom box (customAabb) turns that update off; this layer never sets one.
//
// The tail the owner passed has six strands of yarn riding on the 20 joints. Their 120 joints hang beside the others under
// tail.root, the strands' own motion (./core/strand-motion.ts) turns them once every sixtieth of a second, and live() runs
// Tassel as a creature (./core/living.ts). A file with the 20 joints alone still works as it did.
import type { ContainerResource, Entity, MeshInstance, StandardMaterial } from 'playcanvas';
import {
    makeRig, readRules, TasselMotion, type RestPose, type ShowTheWay, type Target, type TasselInfo, type TasselOptions,
    type TasselPose, type TasselRig, type Q, type V3
} from './core/index.ts';
import { Living, type LivingCue, type LivingPose, type Reaction, type Signals } from './core/living.ts';
import { hold, type Around } from './core/keep-clear.ts';
import { createStrands, type TailRest } from './core/strand-motion.ts';
import { lerp3, qslerp } from './core/vec.ts';
import strandRest from './strand-rest.json' with { type: 'json' };

const TICK = 1 / 60;
type Laid = Pick<ReturnType<ReturnType<typeof createStrands>['step']>, 'turns' | 'stretch' | 'points' | 'heart'>;

/** The strands' joints and what moves them. */
interface Yarn {
    readonly step: ReturnType<typeof createStrands>['step'];
    readonly chains: readonly (readonly { readonly node: Entity; readonly offset: V3 }[])[];
}

export interface CreateTasselOptions extends TasselOptions {
    /** The root node's extras, if the container doesn't keep the glTF JSON (PlayCanvas 2.24.0 keeps it in
     *  container.data.gltf; a web copy that drops extras needs them passed here). */
    readonly extras?: unknown;
}

interface GltfJson {
    readonly nodes?: ReadonlyArray<{ readonly name?: string; readonly extras?: unknown }>;
}

/** The part a name names, or an error naming what is missing. */
export function need(root: Entity, name: string): Entity {
    const found = root.findByName(name);
    if (!found) throw new Error(`Tassel's file has no node "${name}"`);
    return found as Entity;
}

function rootExtras(container: ContainerResource, given: unknown): unknown {
    if (given !== undefined) return given;
    const gltf = (container as unknown as { data?: { gltf?: GltfJson } }).data?.gltf;
    const nodes = gltf?.nodes ?? [];
    const root = nodes.find((n) => n.name === 'tassel' && n.extras !== undefined);
    if (!root) throw new Error("Tassel's root node extras aren't in the container (pass options.extras)");
    return root.extras;
}

const vecOf = (e: Entity): V3 => {
    const p = e.getLocalPosition();
    return [p.x, p.y, p.z];
};
const quatOf = (e: Entity): Q => {
    const r = e.getLocalRotation();
    return [r.x, r.y, r.z, r.w];
};

function mulQ(a: Q, b: Q): Q {
    return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
}

function rotV(q: Q, v: V3): V3 {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

export interface TasselParts {
    readonly root: Entity;
    readonly body: Entity;
    readonly ballL: Entity;
    readonly ballR: Entity;
    readonly lidL: Entity;
    readonly lidR: Entity;
    /** tail.01 .. tail.20. */
    readonly joints: readonly Entity[];
    readonly tailRoot: Entity;
    readonly tailMesh: Entity;
    readonly tailMeshInstances: readonly MeshInstance[];
}

export class Tassel {
    /** The file's whole scene, both roots: add this to the scene (at the origin, so positions are world ones). */
    readonly entity: Entity;
    readonly parts: TasselParts;
    readonly rig: TasselRig;
    readonly motion: TasselMotion;
    private lastPose: TasselPose | null = null;
    private readonly yarn: Yarn | undefined;
    private readonly seed: string | number;
    private being: Living | undefined;
    private was: { pose: LivingPose; laid: Laid | undefined } | undefined;
    private now: { pose: LivingPose; laid: Laid | undefined } | undefined;
    private ahead = 0;
    private yarnDue = 0;

    constructor(entity: Entity, parts: TasselParts, rig: TasselRig, motion: TasselMotion, yarn?: Yarn, seed: string | number = 1) {
        this.entity = entity;
        this.parts = parts;
        this.rig = rig;
        this.motion = motion;
        this.yarn = yarn;
        this.seed = seed;
    }

    /** Tassel as a creature: where it is wanted, what there is to see, how it feels. It flies, looks and keeps clear by
     *  itself. The pose is in the space of the cue; the caller puts the root there. */
    live(cue: LivingCue, dt: number): LivingPose {
        const being = this.being ??= new Living(this.rig, this.parts.root.getLocalScale().x, this.seed);
        this.ahead -= dt;
        if (cue.cut || !this.now) this.ahead = Math.min(this.ahead, -TICK);
        // After a long stall it picks up from now. It never races to catch up.
        this.ahead = Math.max(this.ahead, -12 * TICK);
        for (let cut = !!cue.cut; this.ahead < -1e-6; this.ahead += TICK, cut = false) {
            const pose = being.step({ ...cue, cut });
            let laid = this.lay(pose.p, pose.q, pose.turns, cue.around);
            // The strands settle out of sight too, before the first picture after a cut.
            if (cut) for (let k = 0; k < 20; k++) laid = this.lay(pose.p, pose.q, pose.turns, cue.around);
            this.was = cut ? { pose, laid } : this.now;
            this.now = { pose, laid };
        }
        const now = this.now!, was = this.was ?? now, u = 1 - this.ahead / TICK;
        const still = u > .999;
        const a = was.pose, b = now.pose;
        const pose = still ? b : {
            p: lerp3(a.p, b.p, u), q: qslerp(a.q, b.q, u), turns: b.turns.map((q, i) => qslerp(a.turns[i]!, q, u)),
            ballL: qslerp(a.ballL, b.ballL, u), ballR: qslerp(a.ballR, b.ballR, u), lidL: qslerp(a.lidL, b.lidL, u), lidR: qslerp(a.lidR, b.lidR, u),
        };
        const p = this.parts;
        p.root.setLocalPosition(...pose.p);
        p.root.setLocalRotation(...pose.q);
        p.body.setLocalPosition(0, 0, 0);
        p.body.setLocalRotation(0, 0, 0, 1);
        p.ballL.setLocalRotation(...pose.ballL);
        p.ballR.setLocalRotation(...pose.ballR);
        p.lidL.setLocalRotation(...pose.lidL);
        p.lidR.setLocalRotation(...pose.lidR);
        pose.turns.forEach((q, i) => p.joints[i]?.setLocalRotation(...q));
        this.hang(was.laid, now.laid, still ? 1 : u);
        return pose;
    }

    /** What Tassel does when something happens. */
    react(kind: Reaction): void { this.being?.react(kind); }

    /** Where its parts are, what it looks at and whether its rules hold. Reading changes nothing. */
    signals(): Signals | null {
        if (!this.now || !this.being) return null;
        const { laid } = this.now;
        return this.being.signals(laid && [laid.heart, ...laid.points].flatMap((strand, s) =>
            strand.map((at, i): [V3, number] => [at, strandRest.strands[s]!.radius[i]! * strandRest.scale])));
    }

    /** One sixtieth of a second of the strands, riding on the tail's joints. */
    private lay(p: V3, q: Q, turns: readonly Q[], around?: Around): Laid | undefined {
        if (!this.yarn) return undefined;
        const c = rotV(q, strandRest.bead.centre as unknown as V3);
        return this.yarn.step({ p: [...p], q: [...q], yarn: turns.map((t) => [...t]), bead: [p[0] + c[0], p[1] + c[1], p[2] + c[2]],
            beadRadius: strandRest.bead.radius, clear: around && ((at, r) => hold(around, at, r, [0, 1, 0])) });
    }

    private hang(was: Laid | undefined, now: Laid | undefined, u: number): void {
        if (!now) return;
        this.yarn?.chains.forEach((chain, s) => chain.forEach(({ node, offset }, i) => {
            const to = now.turns[s]![i] as Q, from = was?.turns[s]![i] as Q | undefined;
            node.setLocalRotation(...(u < 1 && from ? qslerp(from, to, u) : to));
            if (!i) return;
            const long = now.stretch[s]![i - 1]!, before = was?.stretch[s]![i - 1] ?? long, k = before + (long - before) * u;
            node.setLocalPosition(offset[0] * k, offset[1] * k, offset[2] * k);
        }));
    }

    /** The strands for a pose someone else wrote onto the joints: call it once a frame after writing them. */
    trail(dt: number): void {
        if (!this.yarn) return;
        this.yarnDue = Math.min(this.yarnDue + dt, 6 * TICK);
        if (dt && this.yarnDue < TICK - 1e-6) return;
        const at = this.parts.body, p = at.getPosition(), r = at.getRotation();
        const turns = this.parts.joints.map(quatOf);
        let laid: Laid | undefined;
        do { laid = this.lay([p.x, p.y, p.z], [r.x, r.y, r.z, r.w], turns); this.yarnDue -= TICK; } while (this.yarnDue >= TICK - 1e-6);
        this.yarnDue = Math.max(0, this.yarnDue);
        this.hang(laid, laid, 1);
    }

    /** One frame of dt seconds of game time (0 on the first frame): moves Tassel and writes its pose. */
    update(dt: number): TasselPose {
        const pose = this.motion.update(dt);
        const p = this.parts;
        p.root.setLocalPosition(pose.root.t[0], pose.root.t[1], pose.root.t[2]);
        p.root.setLocalRotation(pose.root.r[0], pose.root.r[1], pose.root.r[2], pose.root.r[3]);
        p.body.setLocalPosition(pose.body.t[0], pose.body.t[1], pose.body.t[2]);
        p.body.setLocalRotation(pose.body.r[0], pose.body.r[1], pose.body.r[2], pose.body.r[3]);
        p.ballL.setLocalRotation(pose.ballL[0], pose.ballL[1], pose.ballL[2], pose.ballL[3]);
        p.ballR.setLocalRotation(pose.ballR[0], pose.ballR[1], pose.ballR[2], pose.ballR[3]);
        p.lidL.setLocalRotation(pose.lidL[0], pose.lidL[1], pose.lidL[2], pose.lidL[3]);
        p.lidR.setLocalRotation(pose.lidR[0], pose.lidR[1], pose.lidR[2], pose.lidR[3]);
        for (let i = 0; i < p.joints.length; i++) {
            const q = pose.tail[i];
            if (q) p.joints[i]!.setLocalRotation(q[0], q[1], q[2], q[3]);
        }
        this.trail(dt);
        this.lastPose = pose;
        return pose;
    }

    get pose(): TasselPose | null {
        return this.lastPose;
    }

    get info(): TasselInfo | null {
        return this.motion.info;
    }

    // the calls, as TasselMotion has them
    setWind(wind: V3): void { this.motion.setWind(wind); }
    place(position: V3): void { this.motion.place(position); }
    moveTo(target: Target): void { this.motion.moveTo(target); }
    setTurn(yaw: number, pitch = 0): void { this.motion.setTurn(yaw, pitch); }
    turnBy(yaw: number, pitch = 0): void { this.motion.turnBy(yaw, pitch); }
    lookAt(target: Target | null): void { this.motion.lookAt(target); }
    pointTail(target: Target): void { this.motion.pointTail(target); }
    releaseTail(): void { this.motion.releaseTail(); }
    dartToward(point: V3, metres: number): void { this.motion.dartToward(point, metres); }
    showTheWay(goal: V3, how: ShowTheWay): 'ahead' | 'tail' { return this.motion.showTheWay(goal, how); }
    flick(): void { this.motion.flick(); }
    wiggle(blendS?: number): void { this.motion.wiggle(blendS); }

    /** The tail's joints' world points from the engine: tail.01's head .. tail.20's head, then tail.20's tip. */
    tailWorldPoints(): V3[] {
        const out: V3[] = [];
        for (const j of this.parts.joints) {
            const p = j.getPosition();
            out.push([p.x, p.y, p.z]);
        }
        const last = this.parts.joints[this.parts.joints.length - 1]!;
        const r = last.getRotation();
        const s = last.getWorldTransform().getScale();
        const tip = rotV([r.x, r.y, r.z, r.w], [0, this.rig.seg * s.y, 0]);
        const base = out[out.length - 1]!;
        out.push([base[0] + tip[0], base[1] + tip[1], base[2] + tip[2]]);
        return out;
    }

    destroy(): void {
        this.entity.destroy();
    }
}

/**
 * Makes a Tassel from a loaded container (Tassel's GLB: tassel.glb, or a web copy that keeps the names and the
 * root's extras). The caller adds `tassel.entity` to the scene and calls update(dt) on the game clock each frame.
 */
export function createTassel(container: ContainerResource, options: CreateTasselOptions): Tassel {
    const rules = readRules(rootExtras(container, options.extras));
    const entity = container.instantiateRenderEntity();
    const n = rules.names;
    const root = need(entity, n.root);
    const body = need(root, n.body);
    const tailRig = need(root, n.tailSkeleton);
    const tailRoot = need(root, n.tailRootJoint);
    const joints = n.tailJoints.map((name) => need(root, name));
    const tailMesh = need(entity, n.tailMesh);
    const frameL = need(body, n.eyes.L.frame), frameR = need(body, n.eyes.R.frame);
    const ballL = need(frameL, n.eyes.L.ball), ballR = need(frameR, n.eyes.R.ball);
    const lidL = need(frameL, n.eyes.L.lid), lidR = need(frameR, n.eyes.R.lid);
    // the skin: every bone found by its own name, in the file's order (tail.root, tail.01 .. tail.20)
    const render = (tailMesh as unknown as { render?: { meshInstances?: MeshInstance[] } }).render;
    const mis = render?.meshInstances ?? [];
    if (mis.length === 0) throw new Error(`Tassel's ${n.tailMesh} has no mesh instances`);
    const solver = mis[0]!.skinInstance?.bones.length === n.tailJoints.length + 1 ? undefined : createStrands(strandRest as unknown as TailRest);
    const want = [n.tailRootJoint, ...n.tailJoints, ...(solver?.names.flat() ?? [])];
    for (const mi of mis) {
        const bones = mi.skinInstance?.bones ?? [];
        if (bones.length !== want.length) throw new Error(`Tassel's tail skin has ${bones.length} bones, the file names ${want.length}`);
        bones.forEach((b, i) => {
            if (b.name !== want[i] || b === tailMesh) throw new Error(`Tassel's tail skin bone ${i} is "${b.name}", not "${want[i]}"`);
        });
    }
    // the rest pose in body space: tail.rig's and tail.root's turns, tail.01's offset, the eyes
    const rigQ = quatOf(tailRig), rigT = vecOf(tailRig);
    const rootT = rotV(rigQ, vecOf(tailRoot));
    const rest: RestPose = {
        tailRootR: mulQ(rigQ, quatOf(tailRoot)),
        tailRootT: [rigT[0] + rootT[0], rigT[1] + rootT[1], rigT[2] + rootT[2]],
        tail01T: vecOf(joints[0]!),
        eyes: { L: { centre: vecOf(frameL), ballRest: quatOf(ballL) }, R: { centre: vecOf(frameR), ballRest: quatOf(ballR) } }
    };
    const rig = makeRig(rules, rest);
    const motion = new TasselMotion(rig, options);
    const parts: TasselParts = { root, body, ballL, ballR, lidL, lidR, joints, tailRoot, tailMesh, tailMeshInstances: mis };
    // The strands carry their own soft light in their vertex colours.
    if (solver) for (const mi of mis) {
        const yarn = mi.material!.clone() as StandardMaterial;
        yarn.emissiveVertexColor = true;
        yarn.update();
        mi.material = yarn;
        entity.once('destroy', () => yarn.destroy());
    }
    const yarn = solver && { step: solver.step, chains: solver.names.map((names) => names.map((name) => {
        const node = need(root, name);
        return { node, offset: vecOf(node) };
    })) };
    const tassel = new Tassel(entity, parts, rig, motion, yarn, options.seed);
    tassel.update(0);
    return tassel;
}
