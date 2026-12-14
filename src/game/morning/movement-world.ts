// Assemble the query world from the selected morning terrain, the locked
// Haven structural collision package, and the fixtures created by this visit's scene.
import { Entity, Vec3, type RenderComponent } from 'playcanvas';
import type { TierId } from '../../core/params.ts';
import { download } from '../../stage/download.ts';
import { breathe, inSlices } from '../../stage/slices.ts';
import { islandWorldSteps, type Ladder, type MorningWorld, type Rotation, type Surface } from './island-world.mjs';
import { shapes, brass, wood } from './props.ts';
import { meshPositions } from './mesh-positions.ts';
import structureIndex from '../../../engine-tests/greybox/data/built-pieces.json';
import { plantCollision } from '../../../engine-tests/greybox/library/aw-haven-plants/plant-collision.mjs';
import structureUrl from '../../../art/3d/greybox/haven-collision.bin?url';
import ammoScript from '../../../engine-tests/movement/vendor/ammo/ammo.wasm.js?url';
import ammoWasm from '../../../engine-tests/movement/vendor/ammo/ammo.wasm.wasm?url';

type AmmoFactory = (opts: { locateFile: () => string }) => Promise<unknown>;
let boot: Promise<AmmoFactory> | undefined;
function loadFactory() {
    return (boot ??= new Promise<AmmoFactory>((ok, bad) => {
        const script = document.createElement('script');
        script.src = ammoScript;
        script.onload = () => ok((window as unknown as { Ammo: AmmoFactory }).Ammo);
        script.onerror = () => bad(new Error('The movement physics library could not load'));
        document.head.append(script);
    }).catch((error) => {
        boot = undefined;
        throw error;
    }));
}

function surfaces(render: RenderComponent, name = render.entity.name, meshes = render.meshInstances): Surface[] {
    const result: Surface[] = [];
    for (const mi of meshes) {
        if (!mi.mesh) continue;
        const points = meshPositions(mi.mesh),
            ix: number[] = [];
        mi.mesh.getIndices(ix);
        const matrix = mi.node.getWorldTransform().data;
        for (let i = 0; i < points.length; i += 3) {
            const x = points[i],
                y = points[i + 1],
                z = points[i + 2];
            for (let k = 0; k < 3; k++)
                points[i + k] = matrix[k] * x + matrix[k + 4] * y + matrix[k + 8] * z + matrix[k + 12];
        }
        if (!ix.length) for (let i = 0; i < points.length / 3; i++) ix.push(i);
        result.push({
            name,
            positions: Float32Array.from(points),
            indices: Uint32Array.from(ix),
            col: 'trimesh',
            tag: 'wall',
        });
    }
    return result;
}

function registerLadder(
    world: MorningWorld,
    name: string,
    x: number,
    base: number,
    z: number,
    top: number,
    yaw: number,
) {
    const a = (yaw * Math.PI) / 180;
    const rotation: Rotation = [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
    const trellis: Ladder = {
        name,
        pose: { pos: [x, base, z], rot: rotation },
        face: [Math.sin(a), 0, Math.cos(a)],
        top: top - base,
        climbEnd: Math.max(0.1, top - base - 0.65),
        width: 0.5,
    };
    // A continuous contact strip through the wooden rungs lets the capsule catch a rung at
    // every height, even where its round foot fits in the gap between two of them.
    const id = world.add(world.box([0.235, (top - base) / 2, 0.033]), {
        tag: 'trellis',
        pos: [x, (base + top) / 2, z],
        rot: rotation,
        info: { trellis, part: name },
    });
    world.ids.set(name, id);
    return trellis;
}

function makeLadders(root: Entity, world: MorningWorld) {
    const floorAt = (x: number, z: number, y: number) => world.ray([x, y, z], [x, -30, z]).point[1];
    const make = shapes();
    const deck = root.findByName('Deck board');
    const ladders: Ladder[] = [];
    if (deck) {
        // The mill beams divide the brake deck. Its open south face leads to the handle.
        const x = -92,
            z = -45.3,
            top = 15,
            base = floorAt(x, z + 0.3, top - 0.3) + 0.045;
        for (const side of [-1, 1])
            make(root, 'Brake ladder side', 'box', wood, x + side * 0.285, (base + top) / 2, z, 0.08, top - base, 0.09);
        for (let h = 0.22; h < top - base; h += 0.28)
            make(root, 'Brake rung', 'box', brass, x, base + h, z, 0.57, 0.065, 0.065);
        ladders.push(registerLadder(world, 'Brake ladder', x, base, z, top, 0));
    }
    for (const r of root.findComponents('render') as RenderComponent[]) {
        if (r.entity.name !== 'Landing' || !r.enabled || !r.entity.enabled) continue;
        const p = r.entity.getPosition(),
            z = p.z - 0.58,
            top = p.y + 0.07;
        // The two ladders face uphill on a 35–43 degree bank. Seat a visible
        // bottom board at the uphill lip so someone can approach and stand on it.
        const base = floorAt(p.x, z - 1.15, top - 0.25) + 0.04;
        make(root, 'Ladder footboard', 'box', wood, p.x, base - 0.06, z - 0.64, 1.08, 0.12, 1.25);
        ladders.push(registerLadder(world, 'Flume ladder ' + p.x, p.x, base + 0.005, z, top, 180));
    }
    return ladders;
}

const fixedFixtures = new Set([
    'plank',
    'trestle',
    'edge',
    'cutting fence',
    'bench dial',
    'Deck board',
    'Deck upright',
    'Landing',
    'Ladder footboard',
    'Ladder side',
    'Landing post',
    'Brake ladder side',
    'Road sign',
    'Road arrow',
]);
function fixtures(root: Entity, world: MorningWorld) {
    const ladders = makeLadders(root, world);
    for (const r of root.findComponents('render') as RenderComponent[]) {
        const e = r.entity;
        if (!r.enabled || !e.enabled || !fixedFixtures.has(e.name)) continue;
        const p = e.getPosition(),
            q = e.getRotation(),
            scale = e.getWorldTransform().getScale(new Vec3());
        const ladder =
            (e.name === 'Deck board' || e.name === 'Landing') &&
            ladders.find(
                (tr) => Math.hypot(p.x - tr.pose.pos[0], p.z - tr.pose.pos[2]) < (e.name === 'Deck board' ? 1.2 : 0.8),
            );
        world.add(world.box([scale.x / 2, scale.y / 2, scale.z / 2]), {
            tag: ladder ? 'roof' : 'fixture',
            pos: [p.x, p.y, p.z],
            rot: [q.x, q.y, q.z, q.w],
            info: { part: e.name, ...(ladder ? { roofOf: ladder } : {}) },
        });
    }
}

export async function createMorningWorld(root: Entity, installed: Entity[], tier: TierId, people: Entity[]) {
    const [factory, bytes, walk, routes] = await Promise.all([
        loadFactory(),
        download(structureUrl),
        fetch(import.meta.env.BASE_URL + 'morning-assets/plants-walking-v34.json'),
        fetch(import.meta.env.BASE_URL + 'morning-assets/return-' + tier + '.bin'),
    ]);
    if (!walk.ok) throw new Error('The plant walking surfaces could not load');
    if (!routes.ok) throw new Error('The island return routes could not load');
    const [ammo, plantWalk, levels] = await Promise.all([
        factory.call({}, { locateFile: () => ammoWasm }),
        walk.json(),
        routes.arrayBuffer(),
    ]);
    const island = installed[0].findComponents('render') as RenderComponent[];
    const terrain: Surface[] = [];
    for (const r of island.filter((r) => r.entity.name.endsWith('.collision') || r.entity.name === 'island.beds.soil')) {
        terrain.push(...surfaces(r));
        await breathe();
    }
    // The tier's visual root offsets also seat all authored solids and walkable roots.
    // The greybox's simplified cylinders are deliberately absent from the morning.
    const trees = plantCollision(plantWalk, structureIndex.collision.islandTiers[tier]);
    // The path lamp is a separate model outside the houses' structural pack.
    // Use its seated stone, post and lantern for both the feet and the camera.
    const lamp = root.findByName('south-lane-path-lantern') as Entity | null;
    if (!lamp?.render) throw new Error('Missing south lane lamp');
    const lampRender = lamp.render;
    const lampParts = lampRender.meshInstances.flatMap((mi, i) => {
        const material = mi.material?.name ?? String(i);
        return /^AWD_(GrassTuft|Moss)/.test(material) ? [] : surfaces(lampRender, 'path-lamp.' + material, [mi]);
    });
    // The house structural colliders omit hanging shop signs. Their rendered meshes
    // are independent rigid boards and can pass directly between a child and the lens.
    const trim = installed.flatMap((model) =>
        (model.findComponents('render') as RenderComponent[]).flatMap((r) => {
            const sign = [r.entity.name, r.entity.parent?.name].find((name) => name?.endsWith('_sign_board'));
            // Room trim and projecting rock extend outside the walking hull.
            // Use the installed tier's actual triangles. The door has a moving hull.
            const name = r.entity.name;
            if (/^bakery_(iron|brass|wood|cloth|inside_hearth|oak|dressed)$/.test(name) ||
                /^AW_MAP_ROOM_(flower_white|flower_pink|oak|rope)$/.test(name) ||
                name === 'way_rock_rock' || name === 'island.rock.near') {
                return surfaces(r).map((part) => ({ ...part, cameraOnly: true }));
            }
            return sign ? surfaces(r, sign) : [];
        }),
    );
    const spring = root.findByName('AWST_Trunk') as Entity | null;
    if (spring?.render) trees.push(...surfaces(spring.render));
    // The rising spring path brings the lens up through the downhill oak.
    // Its trunk is already solid. Only the camera needs the near crown.
    const oak = root.findByName(tier === 'low' ? 'AWP_Tree_H08_Leaves_L1' : 'AWP_Tree_H08_Leaves') as Entity | null;
    if (oak?.render) trim.push(...surfaces(oak.render).map((part) => ({ ...part, cameraOnly: true })));
    const lanes = ['windmill', 'clock-tower', 'houses', 'square', 'water', 'bakery', 'way-in', 'map-room'];
    const world = await inSlices(islandWorldSteps(
        ammo,
        structureIndex.collision,
        new Uint8Array(bytes),
        terrain,
        [...trees, ...trim, ...lampParts],
        lanes,
    ));
    fixtures(root, world);
    const peopleBodies = people.map((person) => {
        const stature = person.getLocalScale().y,
            height = 1.52 * stature,
            radius = 0.34 * stature;
        const id = world.add(world.capsuleShape(radius, height), {
            tag: 'person',
            kinematic: true,
            info: { part: person.name },
        });
        return { person, id, height };
    });
    // The visit rebuilds its task display after a choice. Reuse bodies of like size
    // across redraws so retries neither leak shapes nor leave a post in the old spot.
    const workShapes = new Map<string, number[]>();
    let activeWork: { id: number; entity: Entity }[] = [];
    const solidWork = new Set([
        'Fixed pier',
        'pier stone',
        'timber',
        'stone',
        'brace socket',
        'installed brace',
        'weight-unit',
    ]);
    function refreshWork(group: Entity) {
        for (const { id } of activeWork) world.setEnabled(id, false);
        activeWork = [];
        const used = new Map<string, number>();
        for (const r of group.findComponents('render') as RenderComponent[]) {
            const e = r.entity;
            if (!solidWork.has(e.name) || !e.enabled || !r.enabled) continue;
            const scale = e.getWorldTransform().getScale(new Vec3());
            const key = e.name + '/' + [scale.x, scale.y, scale.z].map((v) => v.toFixed(4)).join('/');
            const ids = workShapes.get(key) ?? [],
                slot = used.get(key) ?? 0;
            const id =
                ids[slot] ??
                world.add(world.box([scale.x / 2, scale.y / 2, scale.z / 2]), {
                    tag: 'fixture',
                    kinematic: true,
                    info: { part: e.name },
                });
            ids[slot] = id;
            workShapes.set(key, ids);
            used.set(key, slot + 1);
            activeWork.push({ id, entity: e });
            world.setEnabled(id, true);
        }
        syncPeople();
    }
    const wheel = root.findByName('windmill_wheel') as Entity | null,
        wheelId = world.ids.get('windmill_wheel');
    function syncPeople() {
        for (const { id, entity } of activeWork) {
            const p = entity.getPosition(),
                q = entity.getRotation(),
                b = world.bodies[id];
            if (
                p.x !== b.pos[0] ||
                p.y !== b.pos[1] ||
                p.z !== b.pos[2] ||
                q.x !== b.rot[0] ||
                q.y !== b.rot[1] ||
                q.z !== b.rot[2] ||
                q.w !== b.rot[3]
            )
                world.setPose(id, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w]);
        }
        for (const { person, id, height } of peopleBodies) {
            const p = person.getPosition(),
                body = world.bodies[id];
            world.setEnabled(id, person.enabled);
            if (person.enabled && (p.x !== body.pos[0] || p.y + height / 2 !== body.pos[1] || p.z !== body.pos[2]))
                world.setPose(id, [p.x, p.y + height / 2, p.z], [0, 0, 0, 1]);
        }
        if (wheel && wheelId !== undefined) {
            const q = wheel.getLocalRotation(),
                body = world.bodies[wheelId];
            if (body.rot[0] !== q.x || body.rot[3] !== q.w) world.setPose(wheelId, body.pos, [q.x, q.y, q.z, q.w]);
        }
    }
    syncPeople();
    // Each visit owns its heap. Releasing its root and last controller lets the entire Wasm
    // heap be collected at once, including Bullet's per-shape scratch objects.
    return Object.assign(world, {
        returnGrid: new Int16Array(levels),
        syncPeople,
        refreshWork,
        dispose() {
            peopleBodies.length = 0;
        },
    });
}
