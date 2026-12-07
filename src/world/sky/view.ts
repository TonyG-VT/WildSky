// The sky's test place, "sky-view": where the sky can be seen, judged, pictured and filmed in the game's own page
// before the arrival and the town are built. Open it with ?place=sky-view. Everything in it besides the sky is a
// labelled grey stand-in: Highwind Haven's outline (150 m across, its underside 110 m deep, as the approved boards
// say), a grey box for the windmill on its hill, a stand-in sheet for the windmill's long fall (to show the room
// the sky keeps for it; the windmill's piece builds the real fall), and a grey box for the sky-ferry.
//
// Its camera has named shots, and one run: the stand-in ferry coming in to dock, with dawn turning to day as it
// docks (the sky follows the docking). The ferry's real route, motion and look are the arrival's
// (place.ferry-motion, place.ferry); this run only drives the sky's control the way the arrival will.
import { BLEND_PREMULTIPLIED, CULLFACE_NONE, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, StandardMaterial, Vec3, type Material } from 'playcanvas';
import type { GameClock } from '../../../library/rh-game-clock/index.ts';
import { islandMesh } from '../../core/sky/islands.ts';
import { FALL, HAVEN } from '../../core/sky/layout.ts';
import { clamp01, lerp, smoother, type V3 } from '../../core/sky/vec.ts';
import type { ShellStage } from '../../game/shell.ts';
import { FALL_STANDIN } from './shaders.ts';
import { shaderMaterial } from './parts.ts';
import type { Sky } from './sky.ts';

/** The stand-in docking run: from out over the clouds to alongside the east rim, as a curve. */
const ROUTE = { from: [430, 10, -380] as V3, bend: [260, 7, -70] as V3, to: [92, 3, 4] as V3 };
export const DOCK_SECONDS = 40;

function bezier(t: number): V3 {
    const u = 1 - t;
    const a = ROUTE.from, b = ROUTE.bend, c = ROUTE.to;
    return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], u * u * a[2] + 2 * u * t * b[2] + t * t * c[2]];
}

/** The named still shots: where the camera stands and what it looks at. */
export const SHOTS: Readonly<Record<string, { readonly at: V3; readonly look: V3; readonly fov: number }>> = {
    // the whole fall's room: from out in the air off the north rim, the island, the fall and the clouds below
    'falls-room': { at: [70, -40, -330], look: [-6, -75, -78], fov: 50 },
    // on the north rim by the windmill, looking along the fall down to where it meets the clouds
    'north-rim': { at: [-38, 4, -58], look: [-6, -150, -100], fov: 55 },
    // from the west rim: threads to the far islands, taut and slack
    threads: { at: [-60, 3, -10], look: [-260, 40, -520], fov: 50 },
    // from the dock, the far islands to the north-east through cloud
    'far-islands': { at: [80, 4, 0], look: [700, -40, -500], fov: 45 },
    // what Rafi's roost sees, roughly: out over the rim to the horizon
    roost: { at: [0, 1.8, 8], look: [0, -10, 300], fov: 50 }
};

/** A box as positions and indices (the stand-ins are grey boxes). */
function boxMesh(stage: ShellStage, sx: number, sy: number, sz: number): Mesh {
    const x = sx / 2, z = sz / 2;
    const p = [-x, 0, -z, x, 0, -z, x, sy, -z, -x, sy, -z, -x, 0, z, x, 0, z, x, sy, z, -x, sy, z];
    const f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4];
    // each face its own corners, so it shades flat
    const pos: number[] = [];
    for (const i of f) pos.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
    const mesh = new Mesh(stage.device);
    mesh.setPositions(new Float32Array(pos));
    const normals: number[] = [];
    for (let t = 0; t < pos.length; t += 9) {
        const ax = pos[t + 3]! - pos[t]!, ay = pos[t + 4]! - pos[t + 1]!, az = pos[t + 5]! - pos[t + 2]!;
        const bx = pos[t + 6]! - pos[t]!, by = pos[t + 7]! - pos[t + 1]!, bz = pos[t + 8]! - pos[t + 2]!;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (let k = 0; k < 3; k++) normals.push(nx, ny, nz);
    }
    mesh.setNormals(new Float32Array(normals));
    mesh.update(PRIMITIVE_TRIANGLES);
    return mesh;
}

function grey(level: number): StandardMaterial {
    const m = new StandardMaterial();
    m.diffuse.set(level, level, level);
    m.gloss = 0.1;
    m.update();
    return m;
}

function place(stage: ShellStage, name: string, mesh: Mesh, material: Material, parent: Entity): Entity {
    const e = new Entity(name);
    e.addComponent('render', { castShadows: false, receiveShadows: false });
    e.render!.meshInstances = [new MeshInstance(mesh, material, e)];
    parent.addChild(e);
    return e;
}

export interface SkyView {
    readonly root: Entity;
    readonly materials: readonly Material[];
    enter(): void;
    leave(): void;
    /** Puts the camera on a named still shot. */
    shot(name: string): void;
    /** Starts the stand-in ferry's docking run from the start (dawn), over `seconds` of game time. */
    dock(seconds?: number): void;
    /** Puts the stand-in ferry at a share of the way in (0 to 1) and holds it there. */
    at(progress: number): void;
    /** How far in the ferry is (0 to 1). */
    progress(): number;
    shots(): string[];
}

export function createSkyView(stage: ShellStage, clock: GameClock, sky: Sky): SkyView {
    const root = new Entity('aw-sky-view');
    root.enabled = false;
    stage.app.root.addChild(root);
    const rock = grey(0.55);
    const wood = grey(0.62);

    // Highwind Haven's stand-in outline
    const haven = islandMesh({ id: 'haven', kind: 'table', at: HAVEN.at, across: HAVEN.across, depth: HAVEN.depth, source: { kind: 'standin', seed: 'haven' } });
    const havenMesh = new Mesh(stage.device);
    havenMesh.setPositions(haven.positions);
    havenMesh.setNormals(haven.normals);
    havenMesh.setIndices(haven.indices);
    havenMesh.update(PRIMITIVE_TRIANGLES);
    place(stage, 'stand-in.haven', havenMesh, rock, root).setLocalPosition(HAVEN.at[0], HAVEN.at[1], HAVEN.at[2]);
    // the windmill's stand-in on its hill at the north-west, and its water's way to the north rim
    const mill = place(stage, 'stand-in.windmill', boxMesh(stage, 10, 24, 10), wood, root);
    mill.setLocalPosition(-40, 0, -45);
    const channel = place(stage, 'stand-in.water-channel', boxMesh(stage, 3, 0.4, 34), wood, root);
    channel.setLocalPosition(-24, 0, -58);
    channel.setLocalEulerAngles(0, -62, 0);

    // the stand-in fall: a soft sheet from the rim to the clouds, facing out from the island
    const fallMat = shaderMaterial('aw-sky-fall-standin', FALL_STANDIN, { vertex_position: SEMANTIC_POSITION, vertex_texCoord0: SEMANTIC_TEXCOORD0 });
    fallMat.blendType = BLEND_PREMULTIPLIED;
    fallMat.depthWrite = false;
    fallMat.cull = CULLFACE_NONE;
    fallMat.setParameter('aw_colour', [0.95, 0.96, 0.97]);
    fallMat.update();
    const rows = 24, width = 8;
    const fp: number[] = [], fuv: number[] = [], fi: number[] = [];
    for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const y = lerp(FALL.rim[1], FALL.sea[1], t);
        // the water arcs out from the rim, then falls nearly straight
        const out = Math.sqrt(t);
        const z = lerp(FALL.rim[2], FALL.sea[2], out);
        fp.push(FALL.rim[0] - width / 2, y, z, FALL.rim[0] + width / 2, y, z);
        fuv.push(0, t, 1, t);
        if (r < rows) fi.push(r * 2, r * 2 + 1, r * 2 + 2, r * 2 + 2, r * 2 + 1, r * 2 + 3);
    }
    const fallMesh = new Mesh(stage.device);
    fallMesh.setPositions(new Float32Array(fp));
    fallMesh.setUvs(0, new Float32Array(fuv));
    fallMesh.setIndices(new Uint16Array(fi));
    fallMesh.update(PRIMITIVE_TRIANGLES);
    place(stage, 'stand-in.fall', fallMesh, fallMat, root);

    // the stand-in sky-ferry: a deck and a cabin, grey
    const ferry = new Entity('stand-in.ferry');
    place(stage, 'stand-in.ferry.hull', boxMesh(stage, 5, 2.2, 14), wood, ferry).setLocalPosition(0, -2.2, 0);
    place(stage, 'stand-in.ferry.cabin', boxMesh(stage, 3, 2.4, 4), rock, ferry).setLocalPosition(0, 0, 3);
    root.addChild(ferry);

    const camera = stage.camera;
    let fovBefore = camera.camera!.fov;
    let mode: { kind: 'shot'; name: string } | { kind: 'dock'; startMs: number; seconds: number } | { kind: 'hold'; progress: number } = { kind: 'shot', name: 'roost' };
    let lastProgress = 0;

    const progressNow = (): number => {
        if (mode.kind === 'dock') return smoother(clamp01((clock.now - mode.startMs) / (mode.seconds * 1000)));
        if (mode.kind === 'hold') return mode.progress;
        return lastProgress;
    };

    const target = new Vec3();
    const ferryPose = (p: number): { pos: V3; heading: V3 } => {
        const pos = bezier(p);
        const ahead = bezier(Math.min(1, p + 0.002));
        const back = bezier(Math.max(0, p - 0.002));
        const hx = ahead[0] - back[0], hz = ahead[2] - back[2];
        const l = Math.hypot(hx, hz) || 1;
        return { pos, heading: [hx / l, 0, hz / l] };
    };

    const frame = (): void => {
        if (!root.enabled) return;
        fallMat.setParameter('aw_flow', [0, 0, (clock.now / 1000) % 10000, 0]);
        const air = sky.model.frame(clock.now).light;
        fallMat.setParameter('aw_air', [air.haze[0], air.haze[1], air.haze[2], air.hazeDensity]);
        if (mode.kind === 'shot') {
            const s = SHOTS[mode.name]!;
            camera.setPosition(s.at[0], s.at[1], s.at[2]);
            camera.lookAt(s.look[0], s.look[1], s.look[2]);
            camera.camera!.fov = s.fov;
            return;
        }
        const p = progressNow();
        lastProgress = p;
        const { pos, heading } = ferryPose(p);
        // the deck rises and falls a little, slowly, easing out as the ferry ties up
        const heave = 0.18 * Math.sin((clock.now / 1000) * 2 * Math.PI * 0.12) * (1 - p);
        ferry.setPosition(pos[0], pos[1] + heave, pos[2]);
        ferry.lookAt(pos[0] + heading[0], pos[1] + heave, pos[2] + heading[2]);
        // behind and above the wheel, looking forward down the deck and out ahead (the opening shot's guide)
        camera.setPosition(pos[0] - heading[0] * 11, pos[1] + 5.2 + heave * 0.6, pos[2] - heading[2] * 11);
        const lookAhead = 120;
        target.set(pos[0] + heading[0] * lookAhead, pos[1] - 6, pos[2] + heading[2] * lookAhead);
        camera.lookAt(target);
        camera.camera!.fov = 55;
    };
    stage.app.on('update', frame);

    const materials: Material[] = [rock, wood, fallMat];
    return {
        root,
        materials,
        enter() {
            fovBefore = camera.camera!.fov;
            root.enabled = true;
            sky.show();
            frame();
        },
        leave() {
            root.enabled = false;
            sky.followDocking(null);
            sky.hide();
            camera.camera!.fov = fovBefore;
        },
        shot(name) {
            if (!SHOTS[name]) throw new Error(`sky view: no shot called "${name}" (${Object.keys(SHOTS).join(', ')})`);
            mode = { kind: 'shot', name };
            ferry.enabled = false;
            sky.followDocking(null);
            frame();
        },
        dock(seconds = DOCK_SECONDS) {
            mode = { kind: 'dock', startMs: clock.now, seconds };
            ferry.enabled = true;
            sky.followDocking(progressNow);
            frame();
        },
        at(progress) {
            mode = { kind: 'hold', progress: clamp01(progress) };
            ferry.enabled = true;
            sky.followDocking(progressNow);
            frame();
        },
        progress: progressNow,
        shots: () => Object.keys(SHOTS)
    };
}
