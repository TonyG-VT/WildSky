// The roost's world as drawn: Highwind Haven in grey (art/3d/greybox/haven-greybox.glb, the world grey box job's
// island at game size), with the built pieces standing where the M1 roost assembly put them (art/3d/m1/assembly.json:
// the roost frame, its ten perches, Rafi's chalk board, Plum's bakery, its trellis, the dock and the barrel). The grey
// box draws each built piece's own collision in grey where the piece stands; those grey copies are hidden here, so
// each piece is drawn once, by its built file. Every built piece is a stand-in (Copy A: "on the built pieces labelled
// as stand-ins"); the grey parts are the grey box's.
//
// Frame: metres, glTF axes, the origin at anchor.roost; +X east, +Z south (the grey box's and M1's).
import { Entity, Mat4, Quat, StandardMaterial, Vec3, type AppBase, type ContainerResource, type GraphNode, type Material, type MeshInstance } from 'playcanvas';
import type { Containers } from './assets.ts';
import type { V3 } from './moves.ts';

/** Where each built piece stands (art/3d/m1/assembly.json 'contents'; the grey box keeps the same places). */
export const PLACES = {
    roostFrame: { pos: [0, 0, 0] as V3, yaw: 0 },
    chalkBoard: { pos: [3.6, 0, 0.2] as V3, yaw: -15 },
    bakery: { pos: [-17, 0, 0] as V3, yaw: 90 },
    dock: { pos: [24, 0, 13] as V3, yaw: 90 }
};

/** The perch spots, 1 to 10 in fill order (aw-roost-frame's markers perch-spot.01 to .10, the frame at the origin). */
export const PERCHES: readonly V3[] = [
    [-1.28, 1.2, -0.27447], [-0.64, 1.2, -0.27447], [0, 1.2, -0.27447], [0.64, 1.2, -0.27447], [1.28, 1.2, -0.27447],
    [-1.28, 0.4, -0.27447], [-0.64, 0.4, -0.27447], [0, 0.4, -0.27447], [0.64, 0.4, -0.27447], [1.28, 0.4, -0.27447]
];

/** The bell bar's ten bells, where the grey box drew them over the roost's new top beam (its roostParts). */
export const BELLS: readonly V3[] = Array.from({ length: 10 }, (_, i) => [-1.62 + i * 0.34 + (i >= 5 ? 0.08 : 0) - 0.04, 1.86, -0.16] as V3);

/** Grey parts the built pieces replace (each drawn once, by its built file), and the long grass's grey outline. */
const REPLACED = /^(roost-frame\.|chalk-board\.|bakery\.|trellis$|trellis\.|dock\.|grass\.long$|roost\.bell|roost\.cover-roller|roost\.top-beam)/;

export interface RoostScene {
    readonly root: Entity;
    readonly haven: Entity;
    readonly ground: Entity;
    readonly roostFrame: Entity;
    readonly perches: readonly Entity[];
    readonly board: Entity;
    readonly bakery: Entity;
    readonly trellis: Entity;
    readonly barrel: Entity;
    readonly dock: Entity;
    /** The board's tally and number areas in world space (its markers: position, its face's normal, its right). */
    readonly tallyArea: { pos: V3; normal: V3; right: V3; up: V3 };
    readonly numberArea: { pos: V3; normal: V3; right: V3; up: V3 };
    readonly materials: Material[];
}

const toV3 = (v: Vec3): V3 => [v.x, v.y, v.z];

/** A built file, placed under its own entity (a scaled root in a file keeps its scale under it). */
export function place(container: ContainerResource, name: string, pos: V3, yawDeg: number, parent: Entity): Entity {
    const holder = new Entity(name);
    const e = container.instantiateRenderEntity();
    hideCollision(e);
    holder.addChild(e);
    holder.setLocalPosition(pos[0], pos[1], pos[2]);
    holder.setLocalEulerAngles(0, yawDeg, 0);
    parent.addChild(holder);
    return holder;
}

export function hideCollision(node: GraphNode): void {
    for (const c of node.children) {
        if (c.name.endsWith('.collision') && c instanceof Entity) c.enabled = false;
        hideCollision(c);
    }
}

export function materialsOf(e: Entity): Material[] {
    const out = new Set<Material>();
    const walk = (n: GraphNode): void => {
        if (n instanceof Entity && n.render) for (const mi of n.render.meshInstances as MeshInstance[]) if (mi.material) out.add(mi.material);
        for (const c of n.children) walk(c);
    };
    walk(e);
    return [...out];
}

function markerOf(holder: Entity, name: string): { pos: V3; normal: V3; right: V3; up: V3 } {
    const n = holder.findByName(name);
    if (!n) throw new Error(`the chalk board's file has no marker ${name}`);
    const m = n.getWorldTransform();
    const pos = toV3(m.getTranslation(new Vec3()));
    const normal = toV3(m.getZ(new Vec3()).normalize());
    const right = toV3(m.getX(new Vec3()).normalize());
    const up = toV3(m.getY(new Vec3()).normalize());
    return { pos, normal, right, up };
}

export function buildRoostScene(app: AppBase, models: Containers, physics: { barrelPos: V3; trellisPose: { pos: V3; rot: [number, number, number, number] } }): RoostScene {
    const root = new Entity('aw-roost');
    app.root.addChild(root);

    // the island in grey, its collision and the grey copies of the built pieces hidden
    const haven = models.haven.instantiateRenderEntity();
    haven.name = 'haven-greybox';
    hideCollision(haven);
    const hide = (n: GraphNode): void => {
        for (const c of n.children) {
            if (c instanceof Entity && REPLACED.test(c.name)) c.enabled = false;
            hide(c);
        }
    };
    hide(haven);
    root.addChild(haven);
    const ground = haven.findByName('haven.ground') as Entity | null;
    if (!ground) throw new Error('the grey box has no haven.ground');
    // the grey box's pale lawn reads near white in the day light: Copy A turns it to a turf under the grass
    // (its look waits for the style lock, like every grey box colour)
    for (const mi of (ground.render?.meshInstances ?? []) as MeshInstance[]) {
        const m = mi.material as StandardMaterial | null;
        if (m && m.name === 'greybox.grass') { m.diffuse.set(0.16, 0.2, 0.09); m.update(); }
    }
    // the grassy bank by the way in, the same turf (it reads near white too)
    const bank = haven.findByName('way.bank') as Entity | null;
    for (const mi of (bank?.render?.meshInstances ?? []) as MeshInstance[]) {
        const m = mi.material as StandardMaterial | null;
        if (m) { m.diffuse.set(0.19, 0.24, 0.11); m.update(); }
    }
    // the roost's deck in a weathered wood tone (the grey box's own is a pale stand-in)
    const deck = haven.findByName('roost.deck') as Entity | null;
    if (deck?.render) { const wood = plainMaterial([0.3, 0.22, 0.15]); for (const mi of deck.render.meshInstances as MeshInstance[]) mi.material = wood; }

    // the built pieces at their M1 places
    const roostFrame = place(models.roostFrame, 'roost-frame', PLACES.roostFrame.pos, PLACES.roostFrame.yaw, root);
    const perches = PERCHES.map((p, i) => place(models.perch, `perch.${String(i + 1).padStart(2, '0')}`, p, 0, root));
    const board = place(models.chalkBoard, 'chalk-board', PLACES.chalkBoard.pos, PLACES.chalkBoard.yaw, root);
    const bakery = place(models.bakery, 'bakery', PLACES.bakery.pos, PLACES.bakery.yaw, root);
    // the bakery's door stands open, as the grey box's collision has it (+88 degrees about its hinge, inward)
    const door = bakery.findByName('bakery.door') as Entity | null;
    if (door) door.rotateLocal(0, 88, 0);
    const trellis = new Entity('trellis');
    const tr = models.trellis.instantiateRenderEntity();
    hideCollision(tr);
    trellis.addChild(tr);
    trellis.setLocalPosition(...physics.trellisPose.pos);
    trellis.setLocalRotation(new Quat(physics.trellisPose.rot[0], physics.trellisPose.rot[1], physics.trellisPose.rot[2], physics.trellisPose.rot[3]));
    root.addChild(trellis);
    const dock = place(models.dock, 'dock', PLACES.dock.pos, PLACES.dock.yaw, root);
    // the barrel stands where the physics has it (the grey box's: the built dock's spot.barrel), its rope loop
    // turned as the M1 assembly turned it
    const barrel = place(models.barrel, 'barrel', physics.barrelPos, -90, root);

    root.syncHierarchy();
    const tallyArea = markerOf(board, 'tally-area');
    const numberArea = markerOf(board, 'number-area');

    const materials = [
        ...materialsOf(haven), ...materialsOf(roostFrame), ...materialsOf(perches[0]!), ...materialsOf(board), ...materialsOf(bakery),
        ...materialsOf(trellis), ...materialsOf(dock), ...materialsOf(barrel)
    ];
    return { root, haven, ground, roostFrame, perches, board, bakery, trellis, barrel, dock, tallyArea, numberArea, materials };
}

/** A plain stand-in material (lit, no sheen). */
export function plainMaterial(rgb: readonly [number, number, number], options: { emissive?: readonly [number, number, number]; opacity?: number } = {}): StandardMaterial {
    const m = new StandardMaterial();
    m.diffuse.set(rgb[0], rgb[1], rgb[2]);
    m.useMetalness = true;
    m.metalness = 0;
    m.gloss = 0.25;
    if (options.emissive) m.emissive.set(options.emissive[0], options.emissive[1], options.emissive[2]);
    if (options.opacity !== undefined && options.opacity < 1) {
        m.opacity = options.opacity;
        m.blendType = 2; // BLEND_NORMAL
        m.depthWrite = false;
    }
    m.update();
    return m;
}

/** World position of a node. */
export function worldPos(n: GraphNode): V3 {
    return toV3(n.getPosition());
}

export const IDENTITY_M = new Mat4();
