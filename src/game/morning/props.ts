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
import { applyWorldAnisotropy } from '../../world/texture-filtering.ts';
import type { TierId } from '../../core/params.ts';
import { meshPositions } from './mesh-positions.ts';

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
    make(body, 'hair', 'sphere', '#624235', 0, 1.36, -0.032, 0.4, 0.23, 0.34);
    for (const sign of [-1, 1]) {
        make(body, 'eye', 'sphere', '#312a2b', sign * 0.084, 1.245, 0.157, 0.042, 0.05, 0.028);
        const sleeve = make(body, 'sleeve', 'capsule', coat, sign * 0.244, 0.841, 0.058, 0.14, 0.35, 0.15);
        sleeve.setLocalEulerAngles(-24, 0, sign * 8);
        make(body, 'hand', 'sphere', skin, sign * 0.241, 0.704, 0.154, 0.13, 0.14, 0.13);
    }
    const mouth = make(body, 'mouth', 'sphere', '#884b40', 0, 1.139, 0.145, 0.104, 0.023, 0.021);
    make(body, 'nose', 'sphere', skin, 0, 1.206, 0.179, 0.07, 0.08, 0.06);
    if (name === 'Mara' || name === 'Bea') {
        make(body, 'cap', 'sphere', name === 'Mara' ? sea : '#c48249', 0, 1.425, -0.007, 0.45, 0.18, 0.39);
        make(body, 'apron', 'box', cream, 0, 0.7, 0.165, 0.3, 0.39, 0.023);
    } else make(body, 'scarf', 'sphere', '#e9ac52', 0, 1.033, 0.04, 0.31, 0.11, 0.29);
    root.setLocalScale(stature, stature, stature);
    return { root, body, legs, mouth };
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
export function gearling(parent: Entity, make: Shapes) {
    const e = group(parent, 'Gearling');
    make(e, 'folded chassis', 'box', sea, 0, 0.14, 0, 0.24, 0.22, 0.2);
    for (const x of [-0.1, 0.1]) {
        make(e, 'wheel', 'sphere', iron, x, 0.073, 0, 0.1, 0.12, 0.16);
        make(e, 'lens', 'sphere', cream, x * 0.65, 0.17, 0.1, 0.046, 0.05, 0.03);
    }
    make(e, 'winding key', 'box', brass, 0, 0.29, -0.02, 0.14, 0.05, 0.04);
    return e;
}

const caches = new WeakMap<AppBase, Map<string, Promise<ContainerResource>>>();
export function containerFor(app: AppBase, url: string): Promise<ContainerResource> {
    const cache = caches.get(app) ?? new Map<string, Promise<ContainerResource>>();
    caches.set(app, cache);
    let loaded = cache.get(url);
    if (!loaded) {
        loaded = new Promise<ContainerResource>((ok, bad) => {
            const asset = new Asset(url, 'container', { url });
            app.assets.add(asset);
            asset.once('load', () => ok(asset.resource as ContainerResource));
            asset.once('error', (reason: unknown) => {
                cache.delete(url);
                app.assets.remove(asset);
                bad(reason);
            });
            app.assets.load(asset);
        });
        cache.set(url, loaded);
    }
    return loaded;
}
export async function loadModel(app: AppBase, url: string, tier: TierId): Promise<Entity> {
    const container = await containerFor(app, url);
    applyWorldAnisotropy(container, tier, app.graphicsDevice.maxAnisotropy);
    const root = container.instantiateRenderEntity();
    for (const c of root.findComponents('render') as RenderComponent[]) {
        if (/collision|keepout/i.test(c.entity.name)) c.enabled = false;
    }
    return root;
}

// Whole-island terrain height for placing scenery and feet. Capsule support comes from swept collision.
export function floorOf(island: Entity) {
    const p: number[] = [],
        indices: number[] = [];
    const v = new Vec3();
    for (const name of ['island.ground.collision', 'island.rock.collision', 'island.steps.collision', 'island.pier-crowns.collision']) {
        const surface = island.findByName(name) as Entity;
        for (const instance of surface.render!.meshInstances) {
            if (!instance.mesh) continue;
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
