import { breathe } from '../../stage/slices.ts';
import {
    Asset,
    Color,
    Entity,
    StandardMaterial,
    Vec3,
    type AppBase,
    type ContainerResource,
    type RenderComponent,
} from 'playcanvas';
import { transcoderHere } from '../../stage/decoders.ts';
import { download } from '../../stage/download.ts';
import { fetchAhead, fetchedAhead } from '../../stage/fetch-ahead.ts';
import { applyWorldAnisotropy } from '../../world/texture-filtering.ts';
import type { TierId } from '../../core/params.ts';
import { meshPositions } from './mesh-positions.ts';
import type { CastMember, Machine } from './story.ts';

export function group(parent: Entity, name: string, x = 0, y = 0, z = 0) {
    const e = new Entity(name);
    parent.addChild(e);
    e.setLocalPosition(x, y, z);
    return e;
}
export function shapes() {
    const materials = new Map<string, StandardMaterial>();
    return (
        parent: Entity,
        name: string,
        type: 'box' | 'sphere' | 'cylinder' | 'capsule' | 'cone',
        hex: string,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
    ): Entity => {
        let material = materials.get(hex);
        if (!material) {
            material = new StandardMaterial();
            material.diffuse = new Color().fromString(hex);
            material.gloss = 0.23;
            material.update();
            materials.set(hex, material);
        }
        const e = group(parent, name, x, y, z);
        e.addComponent('render', { type, material });
        e.setLocalScale(w, h, d);
        return e;
    };
}
export type Shapes = ReturnType<typeof shapes>;
export const brass = '#eab751',
    iron = '#39485a',
    wood = '#97532b',
    sea = '#238783',
    cream = '#ffe1aa';
export const BLOCK = 0.2;

export function actor(parent: Entity, make: Shapes, name: string, coat: string, stature: number) {
    const root = group(parent, name),
        body = group(root, 'body');
    const skin = name === 'Bea' ? '#a66443' : '#dc9b72';
    const legs = [-1, 1].map((sign) => {
        const hip = group(body, 'hip', sign * 0.118, 0.56, 0);
        make(hip, 'trousers', 'capsule', iron, 0, -0.15, 0, 0.15, 0.38, 0.17);
        make(hip, 'boot', 'box', '#594035', 0, -0.435, 0.035, 0.19, 0.2, 0.3);
        return hip;
    });
    make(body, 'coat', 'capsule', coat, 0, 0.77, 0, 0.47, 0.65, 0.31);
    make(body, 'belt', 'box', '#654330', 0, 0.62, 0.012, 0.41, 0.07, 0.29);
    make(body, 'collar', 'sphere', cream, 0, 1.02, 0, 0.29, 0.1, 0.23);
    make(body, 'head', 'sphere', skin, 0, 1.22, 0.01, 0.38, 0.42, 0.34);
    for (const sign of [-1, 1]) {
        const sleeve = make(body, 'sleeve', 'capsule', coat, sign * 0.244, 0.841, 0.058, 0.14, 0.35, 0.15);
        sleeve.setLocalEulerAngles(-24, 0, sign * 8);
        make(body, 'hand', 'sphere', skin, sign * 0.241, 0.704, 0.154, 0.13, 0.14, 0.13);
    }
    if (name === 'Mara' || name === 'Bea') {
        make(body, 'cap', 'sphere', name === 'Mara' ? sea : '#c48249', 0, 1.425, -0.007, 0.45, 0.18, 0.39);
        make(body, 'apron', 'box', cream, 0, 0.7, 0.165, 0.3, 0.39, 0.023);
    } else make(body, 'scarf', 'sphere', '#e9ac52', 0, 1.033, 0.04, 0.31, 0.11, 0.29);
    root.setLocalScale(stature, stature, stature);
    return { root, body, legs };
}
export function brace(parent: Entity, make: Shapes, length: number, name: string) {
    const e = group(parent, name);
    make(e, 'timber', 'box', '#be7543', 0, (length * BLOCK) / 2, 0, 0.129, length * BLOCK, 0.095);
    for (const y of [0.055, length * BLOCK - 0.055]) {
        make(e, 'shoe', 'box', iron, 0, y, 0, 0.134, 0.083, 0.101);
        make(e, 'rivet', 'sphere', brass, 0, y, 0.054, 0.044, 0.044, 0.021);
    }
    return e;
}
export function weight(parent: Entity, make: Shapes, amount: number, name: string, single = false) {
    const e = group(parent, name),
        h = single ? 0.055 : 0.1;
    for (let i = 0; i < amount; i++) {
        const token = make(
            e,
            'weight-unit',
            'cylinder',
            i % 2 ? '#d89442' : '#f3ca70',
            0,
            h * (i + 0.5),
            0,
            0.19,
            h * 0.91,
            0.19,
        );
        token.setLocalEulerAngles(0, i * 16, 0);
    }
    return e;
}
export function gearling(parent: Entity, make: Shapes, id?: Machine) {
    const e = group(parent, 'Gearling');
    const colour = id === 'lift' ? cream : id === 'lamp' ? '#e5ad29' : id === 'crawler' ? '#609445' : id === 'hopper' ? '#324a83' : sea;
    make(e, 'folded chassis', 'box', colour, 0, 0.14, 0, 0.24, 0.22, 0.2);
    for (const x of [-0.1, 0.1]) {
        make(e, 'wheel', 'sphere', iron, x, 0.073, 0, 0.1, 0.12, 0.16);
        make(e, 'lens', 'sphere', cream, x * 0.65, 0.17, 0.1, 0.046, 0.05, 0.03);
    }
    if (id === 'crawler') {
        make(e, 'hook arm', 'box', iron, 0, 0.2, -0.14, 0.04, 0.16, 0.04);
        make(e, 'hook', 'box', brass, 0, 0.28, -0.17, 0.04, 0.04, 0.09);
    } else if (id === 'lamp') {
        make(e, 'lamp neck', 'cylinder', iron, 0, 0.32, 0, 0.04, 0.15, 0.04);
        make(e, 'globe', 'sphere', cream, 0, 0.42, 0, 0.15, 0.15, 0.15);
        make(e, 'shade', 'cone', brass, 0, 0.49, 0, 0.2, 0.09, 0.2);
    } else if (id === 'lift') {
        make(e, 'lift ram', 'cylinder', iron, 0, 0.32, 0, 0.1, 0.17, 0.1);
        make(e, 'platform', 'box', brass, 0, 0.42, 0, 0.28, 0.04, 0.24);
    } else if (id === 'hopper') {
        for (const sign of [-1, 1]) {
            make(e, 'leg', 'capsule', iron, sign * 0.15, 0.14, -0.07, 0.055, 0.24, 0.055).setLocalEulerAngles(-35, 0, 0);
            make(e, 'foot', 'box', brass, sign * 0.15, 0.035, 0, 0.06, 0.06, 0.17);
        }
    }
    return e;
}

interface Gltf {
    bufferViews: object[];
    images?: { bufferView: number }[];
}

const cast = {
    gale: ['Gale', '#315780', 1.18], rafi: ['Rafi', '#b74129', 0.95], mara: ['Mara', '#357477', 1.15],
    orin: ['Orin', '#725680', 1.18], bea: ['Bea', '#af5841', 1.15], plum: ['Plum', '#754461', 1.12],
} as const;

export function castStandIn(parent: Entity, name: CastMember, make = shapes()): Entity {
    const [label, coat, stature] = cast[name];
    return actor(parent, make, label, coat, stature).root;
}

/** Temporary open barrel with a hollow mouth and floor marker for the hopper. */
export function barrelStandIn(parent: Entity, make = shapes()): Entity {
    const root = group(parent, 'barrel');
    const sides = 14;
    for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        const stave = group(root, 'stave', Math.sin(angle) * 0.395, 0, Math.cos(angle) * 0.395);
        stave.setLocalEulerAngles(0, i * 360 / sides, 0);
        make(stave, 'oak', 'box', i % 2 ? wood : '#b46937', 0, 0.475, 0, 0.178, 0.95, 0.055);
        for (const y of [0.12, 0.81]) make(stave, 'hoop', 'box', iron, 0, y, 0.03, 0.2, 0.067, 0.025);
    }
    make(root, 'inside floor', 'cylinder', wood, 0, 0.24, 0, 0.77, 0.48, 0.77);
    group(root, 'spot.inside', 0, 0.48, 0);
    return root;
}

/** Local deck at y=0, bow toward +Z. The ferry lane owns sailing, surfaces and input. */
export function ferryStandIn(parent: Entity, make = shapes()): Entity {
    const root = group(parent, 'ferry');
    make(root, 'hull', 'sphere', sea, 0, -0.75, 0, 5.4, 1.4, 11.6);
    make(root, 'deck', 'box', '#cc8c52', 0, -0.11, 0, 4.6, 0.22, 10);
    make(root, 'balloon', 'sphere', '#e3af65', 0, 6.8, 0, 6.4, 5.2, 12);
    for (const side of [-1, 1]) {
        make(root, 'rail', 'box', wood, side * 2.24, 0.8, 0, 0.12, 0.14, 10);
        for (const z of [-4.9, -3, 0, 3, 4.9]) {
            make(root, 'post', 'box', wood, side * 2.24, 0.4, z, 0.11, 0.8, 0.11);
            if (Math.abs(z) === 3) make(root, 'rigging', 'cylinder', iron, side * 2.24, 3.35, z, 0.045, 5.5, 0.045);
        }
    }
    const wheel = group(root, 'wheel', 0, 1.04, -3);
    for (let i = 0; i < 4; i++) make(wheel, 'spoke', 'box', wood, 0, 0, 0, 0.055, 0.93, 0.045).setLocalEulerAngles(0, 0, i * 45);
    make(wheel, 'hub', 'sphere', brass, 0, 0, 0, 0.17, 0.17, 0.17);
    make(root, 'helm stand', 'cylinder', iron, 0, 0.51, -2.93, 0.12, 1.02, 0.12);
    make(root, 'horn post', 'cylinder', brass, 1.47, 0.95, 3.6, 0.14, 1.9, 0.14);
    make(root, 'horn cord', 'cylinder', cream, 1.29, 1.48, 3.6, 0.03, 0.78, 0.03);
    make(root, 'horn.pull', 'sphere', brass, 1.29, 1.09, 3.6, 0.13, 0.15, 0.13);
    group(root, 'gale.stand', 0, 0, -3.55);
    group(root, 'bow.stand', 0, 0, 4.25);
    return root;
}

const caches = new WeakMap<AppBase, Map<string, Promise<ContainerResource>>>();
let opened: Promise<unknown> = Promise.resolve();
export function containerFor(app: AppBase, url: string): Promise<ContainerResource> {
    const cache = caches.get(app) ?? new Map<string, Promise<ContainerResource>>();
    caches.set(app, cache);
    let loaded = cache.get(url);
    if (!loaded) {
        // Several files may be opened at once: their pictures are unpacked as they come, but all the rest of them, and with it
        // their shapes and materials, in the order they were asked for. What is seen where two things lie equally deep goes by it.
        const before = opened;
        let known!: (pictures: Set<object>) => void;
        const pictures = new Promise<Set<object>>((ok) => (known = ok));
        const inTurn = {
            global: { preprocess: ({ bufferViews, images = [] }: Gltf) => known(new Set(images.map((i) => bufferViews[i.bufferView]))) },
            bufferView: {
                async processAsync(view: object, _: unknown, go: (error: null, bytes: null) => void) {
                    if (!(await pictures).has(view)) await before;
                    go(null, null);
                },
            },
        };
        const bytes = fetchedAhead(url).then((ahead) => ahead ?? download(url));
        loaded = Promise.all([bytes, transcoderHere()]).then(([contents]) => new Promise<ContainerResource>((ok, bad) => {
            const file: { url: string; contents?: ArrayBuffer } = { url, contents };
            const asset = new Asset(url, 'container', file, {}, inTurn as object);
            app.assets.add(asset);
            asset.once('load', () => {
                // Unpacked: the asset would keep the whole file otherwise.
                (asset.file as typeof file).contents = undefined;
                ok(asset.resource as ContainerResource);
            });
            asset.once('error', (reason: unknown) => {
                app.assets.remove(asset);
                bad(reason);
            });
            app.assets.load(asset);
        }));
        // Start the next file in a new task, after the current file's callers
        // have had a chance to attach it. Keep the original material order.
        opened = loaded.then(breathe, () => cache.delete(url));
        cache.set(url, loaded);
    }
    return loaded;
}
/** So many files may be on their way or being opened at once. */
const AT_ONCE = 3;
/**
 * Opens these files before they are asked for, in this order, and then fetches the `later` ones without opening them.
 * What it gives back ends that.
 */
export function containersAhead(app: AppBase, urls: readonly string[], later: readonly string[]): () => void {
    let end = (): void => { ended = true; }, ended = false;
    void (async () => {
        const opening = new Set<Promise<unknown>>();
        for (const url of urls) {
            while (opening.size >= AT_ONCE) await Promise.race(opening);
            if (ended) return;
            const one: Promise<unknown> = containerFor(app, url).catch(() => undefined).then(() => opening.delete(one));
            opening.add(one);
        }
        await Promise.all(opening); // The later ones must not share a slow line with the town's own.
        if (ended) return;
        end = fetchAhead(later, (url) => !caches.get(app)?.has(url));
    })();
    return () => end();
}
export async function loadModel(app: AppBase, url: string, tier: TierId): Promise<Entity> {
    const container = await containerFor(app, url);
    await breathe();
    applyWorldAnisotropy(container, tier, app.graphicsDevice.maxAnisotropy);
    const root = container.instantiateRenderEntity();
    for (const c of root.findComponents('render') as RenderComponent[]) {
        if (/collision|keepout/i.test(c.entity.name)) c.enabled = false;
    }
    return root;
}

// Whole-island terrain height for placing scenery and feet. Capsule support comes from swept collision.
// It yields at each mesh and every thousand triangles, so the game can do it in slices.
export function* floorSteps(island: Entity): Generator<void, (x: number, z: number) => number> {
    const p: number[] = [],
        indices: number[] = [];
    const v = new Vec3();
    for (const name of ['island.ground.collision', 'island.rock.collision', 'island.steps.collision', 'island.pier-crowns.collision']) {
        const surface = island.findByName(name) as Entity;
        for (const instance of surface.render!.meshInstances) {
            if (!instance.mesh) continue;
            yield;
            const positions = meshPositions(instance.mesh),
                triangles: number[] = [];
            instance.mesh.getIndices(triangles);
            const base = p.length / 3,
                world = instance.node.getWorldTransform();
            for (let i = 0; i < positions.length; i += 3) {
                v.set(positions[i], positions[i + 1], positions[i + 2]);
                world.transformPoint(v, v);
                p.push(v.x, v.y, v.z);
            }
            for (const index of triangles) indices.push(base + index);
        }
    }
    const cells = new Map<string, number[]>();
    for (let i = 0; i < indices.length; i += 3) {
        if (i % 3000 === 0) yield;
        const a = indices[i] * 3,
            b = indices[i + 1] * 3,
            c = indices[i + 2] * 3;
        const xmin = Math.floor(Math.min(p[a], p[b], p[c])),
            xmax = Math.floor(Math.max(p[a], p[b], p[c]));
        const zmin = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2])),
            zmax = Math.floor(Math.max(p[a + 2], p[b + 2], p[c + 2]));
        for (let x = xmin; x <= xmax; x++)
            for (let z = zmin; z <= zmax; z++) {
                const k = x + ',' + z,
                    cell = cells.get(k) ?? [];
                cell.push(i);
                cells.set(k, cell);
            }
    }
    return (x: number, z: number) => {
        let best = -Infinity;
        for (const i of cells.get(Math.floor(x) + ',' + Math.floor(z)) ?? []) {
            const a = indices[i] * 3,
                b = indices[i + 1] * 3,
                c = indices[i + 2] * 3;
            const dx = p[b] - p[a],
                dz = p[b + 2] - p[a + 2],
                ex = p[c] - p[a],
                ez = p[c + 2] - p[a + 2];
            const det = dx * ez - dz * ex;
            if (Math.abs(det) < 1e-8) continue;
            const u = ((x - p[a]) * ez - (z - p[a + 2]) * ex) / det,
                v = (dx * (z - p[a + 2]) - dz * (x - p[a])) / det;
            if (u >= -0.0001 && v >= -0.0001 && u + v <= 1.0001)
                best = Math.max(best, p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]));
        }
        return Number.isFinite(best) ? best : 0;
    };
}
