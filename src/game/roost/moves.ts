// The child's moves at the roost: the grey box's physics, controller, path finder and the follow camera, in the
// game. Nothing here is new movement code: it plugs the engine-free modules the movement proof and the world grey box
// proved (engine-tests/movement/src and engine-tests/greybox/src, run there in Node and in the browser) into Copy A's
// roost, so the game walks, runs, jumps, climbs onto ledges, climbs the trellis, slides down the bank and pushes the
// barrel exactly as their checks measured. Those modules are plain JavaScript; the few shapes Copy A reads from them
// are typed below. They take their physics from PlayCanvas's own ammo.js build (public/vendor/ammo, the same bytes
// as engine-tests/movement/vendor/ammo).
//
// Copy A keeps the island and the roost corner (no ferry: the arrival is Copy B's), the barrel on the pier and the
// trellis at the bakery, at the grey box's own places (its layout is the built M1 roost corner's frame).

// @ts-expect-error engine-free JavaScript from the world grey box (typed by the interfaces below)
import { GreySim, STEP as GREY_STEP } from '../../../engine-tests/greybox/src/world.mjs';
// @ts-expect-error engine-free JavaScript from the world grey box
import { islandNav } from '../../../engine-tests/greybox/src/route.mjs';
// @ts-expect-error engine-free JavaScript from the world grey box
import { havenParts } from '../../../engine-tests/greybox/src/layout.mjs';
// @ts-expect-error engine-free JavaScript from the movement proof
import { Player } from '../../../engine-tests/movement/src/player.mjs';
// @ts-expect-error engine-free JavaScript from the movement proof
import { FollowCamera, CAM_MASK as CAMERA_MASK } from '../../../engine-tests/movement/src/camera.mjs';
// @ts-expect-error engine-free JavaScript from the movement proof
import { readGlb, G as GROUPS } from '../../../engine-tests/movement/src/ammo-world.mjs';
// @ts-expect-error engine-free JavaScript from the movement proof
import { WORLD_FRAME as WORLD } from '../../../engine-tests/movement/src/frames.mjs';
import builtPieces from '../../../engine-tests/greybox/data/built-pieces.json';

export type V3 = [number, number, number];

/** One physics step (the grey box's and the movement proof's: 1/60 s). */
export const STEP: number = GREY_STEP;
/** What the camera keeps out of (the island, the dock, the trellis). */
export const CAM_MASK: number = CAMERA_MASK;
export const G: Record<string, number> = GROUPS;

export interface ControllerLike {
    pos: V3;
    vel: V3;
    yaw: number;
    mode: 'ground' | 'air' | 'mantle' | 'climb' | 'push';
    grounded: boolean;
    groundId: number;
    depth: number;
    sliding?: boolean;
    task: null | { kind: 'mantle' | 'climb' | 'push'; phase?: string; t?: number; moving?: number; dur?: number; [k: string]: unknown };
    events: Array<{ t: number; type: string; [k: string]: unknown }>;
    o: { radius: number; height: number; climb: Record<string, number>; [k: string]: unknown };
    place(feet: V3, yaw?: number, frameId?: string | null): void;
}

export interface WorldLike {
    ray(from: V3, to: V3, mask: number): { hit: boolean; point: V3; normal: V3; fraction: number; id: number };
    tagOf(id: number): string | null;
    infoOf(id: number): Record<string, unknown> | null;
}

export interface BarrelLike {
    pos: V3;
    height: number;
    maxRadius: number;
    centre(): V3;
}

export interface TrellisLike {
    pose: { pos: V3; rot: [number, number, number, number] };
    face: V3;
    top: number;
}

export interface CameraPose {
    pos: V3;
    look: V3;
    fov: number;
    yaw: number;
    pitch: number;
}

export interface DrawnPose {
    pos: V3;
    camPos: V3;
    yaw: number;
}

export interface Spot {
    pos: V3;
    yaw: number;
    frame: string;
    moves: string[];
    what: string;
}

interface SimLike {
    t: number;
    w: WorldLike;
    ch: ControllerLike;
    trellis: TrellisLike;
    barrel: BarrelLike | null;
    spots: Record<string, Spot>;
    place(spot: string | { pos: V3; yaw: number; frame?: string }): unknown;
    step(input: Record<string, unknown>): ControllerLike;
    drawnPose(t: number): DrawnPose;
}

interface PlayerLike {
    route: null | { state: string; goal: { x: number; y: number; z: number }; then?: string; [k: string]: unknown };
    keys: V3 | null;
    running: boolean;
    climbKeys?: number;
    speedOverride: number | null;
    events: Array<{ t: number; type: string; [k: string]: unknown }>;
    walker: { halt(): void; speed: number };
    setKeys(dir: V3 | null, running?: boolean): void;
    jump(): void;
    click(hit: { kind: 'ground' | 'barrel' | 'trellis'; point: V3; frame?: string }): unknown;
    goTo(frame: string, goal: { x: number; y: number; z: number }, extra?: Record<string, unknown>): unknown;
    step(): unknown;
    syncFromController(force?: boolean): void;
}

interface FollowCameraLike {
    pose: CameraPose | null;
    o: Record<string, unknown>;
    update(dt: number, target: Record<string, unknown>, input?: Record<string, unknown>): CameraPose;
}

/** The island's colliders, the barrel, the trellis and the child, on one fixed step. */
export interface Moves {
    readonly sim: SimLike;
    readonly player: PlayerLike;
    readonly camera: FollowCameraLike;
    readonly ch: ControllerLike;
    /** One physics step with the player's controls. */
    step(): void;
    /** Where the child is drawn at game time t (seconds of the moves' own clock). */
    drawn(t: number): DrawnPose;
    /** The camera for this drawn frame. focus: something to keep in view beside the child. */
    cameraFor(dt: number, drawn: DrawnPose, input: { dragYaw?: number; dragPitch?: number }, focus?: V3 | null): CameraPose;
    /** Puts the child at a spot, standing, with nothing in hand. */
    place(pos: V3, yaw: number): void;
    readonly t: number;
}

/** PlayCanvas's own ammo.js build: a classic script that defines the global Ammo factory. */
async function loadAmmo(base: string): Promise<unknown> {
    const w = window as unknown as { Ammo?: (o: unknown) => Promise<unknown>; __awAmmo?: Promise<unknown> };
    if (w.__awAmmo) return w.__awAmmo;
    const dir = `${base}vendor/ammo/`;
    w.__awAmmo = (async () => {
        if (!w.Ammo) {
            await new Promise<void>((resolve, reject) => {
                const s = document.createElement('script');
                s.src = `${dir}ammo.wasm.js`;
                s.async = true;
                s.onload = () => resolve();
                s.onerror = () => reject(new Error('the physics file (ammo.wasm.js) did not load'));
                document.head.appendChild(s);
            });
        }
        if (!w.Ammo) throw new Error('the physics file loaded but defined no Ammo');
        return w.Ammo({ locateFile: (f: string) => `${dir}${f}` });
    })();
    return w.__awAmmo;
}

/** The grey box's sim with what the movement proof's player reads from its own sim (course, frame). */
function roostSim(Ammo: unknown, barrelGlb: unknown): SimLike {
    const built = builtPieces as unknown;
    // the island and the roost corner only: the ferry's parts are the arrival's (Copy B). The roost frame, Rafi's
    // board and the new top beam are things the camera looks through (as the movement proof's rails and mast are:
    // group THIN, which the child still bumps into and the camera ignores), so running past them never pulls the
    // camera in against the child.
    // The bakery yard's low walls and gate pillars too: a child runs through that gate, and a boom swept past a
    // pillar would snap the camera in.
    const seeThrough = (p: { name: string; place?: string }): boolean =>
        (p.place === 'roost' && p.name !== 'roost.deck') || /^bakery\.(yard_wall|gate_pillar)/.test(p.name);
    const parts = (havenParts(built) as Array<{ name: string; place?: string; group?: string }>).map((p) =>
        seeThrough(p) ? { ...p, group: 'thin' } : p);
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true }, parts }) as SimLike & {
        course?: unknown; frame?: (id: string) => unknown; ferryFrame: unknown; colliderFrame: Map<number, string>;
    };
    Object.defineProperty(sim, 'course', {
        get: () => ({ trellis: sim.trellis, barrel: sim.barrel, frameOf: (id: number) => sim.colliderFrame.get(id) ?? 'world' })
    });
    sim.frame = (id: string) => (id === 'ferry' ? sim.ferryFrame : WORLD);
    return sim;
}

/** The movement proof's player, with the grey box's town-strict path finder over the whole island. */
function roostPlayer(sim: SimLike): PlayerLike {
    const p = new Player(sim) as PlayerLike & { navs: Map<string, unknown>; nav: (id: string) => unknown };
    const island = islandNav(sim, { cell: 0.25 });
    p.nav = (frameId: string) => {
        if (frameId === 'world' || !frameId) return island;
        throw new Error(`no path finder for the frame ${frameId} at the roost`);
    };
    return p;
}

export async function startMoves(base: string, barrelBytes: ArrayBuffer): Promise<Moves> {
    const Ammo = await loadAmmo(base);
    const sim = roostSim(Ammo, readGlb(new Uint8Array(barrelBytes)));
    const player = roostPlayer(sim);
    // the movement proof's follow camera (M1's bakery rig: 3 m behind, 2 m up), the bakery as its one room
    const camera = new FollowCamera(sim.w, {
        rooms: [{ frame: 'world', min: [-32.6, 0, -4.3], max: [-22.2, 3.0, 3.0] }]
    }) as FollowCameraLike;
    const moves: Moves = {
        sim, player, camera,
        get ch() { return sim.ch; },
        get t() { return sim.t; },
        step() { player.step(); },
        drawn: (t) => sim.drawnPose(t),
        cameraFor(dt, drawn, input, focus = null) {
            const ch = sim.ch;
            const moving = Math.hypot(ch.vel[0], ch.vel[2]) > 0.05 || !!ch.task;
            // The user's rule for the camera (about Riverheart, 2026-11-30): when the child walks it goes back behind
            // and above them "so you can see where you're going". The proof's camera swings behind only while the
            // child walks away from it; walking toward it or across, this turns it round behind too, gently.
            const cam = camera as unknown as { yaw: number; pose: CameraPose | null };
            if (cam.pose && Math.hypot(ch.vel[0], ch.vel[2]) > 0.3 && !ch.task) {
                const off = ((drawn.yaw - cam.yaw + 540) % 360) - 180;
                const toward = 1 - Math.max(0, Math.cos((off * Math.PI) / 180));
                cam.yaw += off * (1 - Math.exp(-dt * 1.6 * toward));
            }
            return camera.update(dt, { pos: drawn.camPos, yaw: drawn.yaw, frame: WORLD, framePose: { pos: [0, 0, 0], rot: [0, 0, 0, 1] }, moving, focus }, input);
        },
        place(pos, yaw) {
            sim.place({ pos, yaw, frame: 'world' });
            player.route = null;
            player.keys = null;
            player.running = false;
            player.speedOverride = null;
            player.walker.halt();
            player.syncFromController(true);
            camera.pose = null;
        }
    };
    return moves;
}
