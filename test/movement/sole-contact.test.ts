import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import {
    AnimComponentSystem, AppBase, AppOptions, Asset, ContainerHandler, Mat4, NullGraphicsDevice,
    RenderComponentSystem, Vec3, type AnimTrack, type ContainerResource, type MeshInstance, type RenderComponent,
} from 'playcanvas';
import { expect, it } from 'vitest';
import cast from '../../engine-tests/walkin-device/library.lock.json';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';
import { footFloor } from '../../src/game/morning/foot-placement.ts';
import { keyboardMove } from '../../src/game/morning/walk-input.ts';
import { inPlaceClip } from '../../src/game/morning/child-clip.ts';
import type { ChildPose } from '../../src/core/child-pose.ts';
import { groundGait } from '../../src/game/morning/ground-gait.ts';
import { soleContact } from '../../src/game/morning/sole-contact.ts';

// The same locked model as the morning build. Omit image decoding in the
// CPU-only engine, retaining the shipped skin, skeleton and animation tracks.
async function loadChild(app: AppBase) {
    const entry = cast.entries['aw-skywright'].files[0];
    const library = process.env.AW_STUDIO_LIBRARY ?? resolve(homedir(), 'Code/nerdy-games/library');
    const file = [
        resolve('engine-tests/greybox', entry.path),
        resolve('node_modules/.cache/morning', entry.path),
        resolve(library, '..', entry.from.slice('studio:'.length)),
    ].find(existsSync);
    if (!file) throw new Error('Restore the locked Skywright game file');
    const bytes = readFileSync(file), length = bytes.readUInt32LE(12);
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + length));
    delete gltf.images;
    delete gltf.textures;
    delete gltf.materials;
    for (const mesh of gltf.meshes) for (const primitive of mesh.primitives) delete primitive.material;
    bytes.fill(32, 20, 20 + length);
    bytes.write(JSON.stringify(gltf), 20, length);
    const contents = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
    const asset = new Asset('child', 'container', { url: 'child.glb', contents });
    app.assets.add(asset);
    return new Promise<ContainerResource & { animations: Asset[] }>((ok, fail) => {
        asset.ready(() => ok(asset.resource as ContainerResource & { animations: Asset[] }));
        asset.once('error', fail);
        app.assets.load(asset);
    });
}

// Independently skin the bottoms of both boots, as in the blind walk probe.
// Select the points in the rest pose, before any correction could change them.
function measureSoles(instance: MeshInstance) {
    const mesh = instance.mesh!, skin = instance.skinInstance!;
    const xyz: number[] = [], joints: number[] = [], weights: number[] = [];
    mesh.getPositions(xyz);
    mesh.getVertexStream('BLENDINDICES', joints);
    mesh.getVertexStream('BLENDWEIGHT', weights);
    const matrices = skin.bones.map(() => new Mat4());
    const samples = Array.from({ length: xyz.length / 3 }, (_, i) => i)
        .filter(i => xyz[i * 3 + 1] < 0.06)
        .map(i => ({
            i, p: new Vec3(xyz.slice(i * 3, i * 3 + 3)),
            side: skin.bones[joints[i * 4]].name.startsWith('L_') ? 0 : 1,
        }));
    const temp = new Vec3();
    return (floor: number, grade = 0) => {
        skin.bones.forEach((bone, i) => matrices[i].mul2(bone.getWorldTransform(), skin.skin.inverseBindPose[i]));
        const low = [Infinity, Infinity], centre = [new Vec3(), new Vec3()], count = [0, 0];
        const world = new Vec3();
        for (const { i, p, side } of samples) {
            world.set(0, 0, 0);
            for (let j = i * 4; j < i * 4 + 4; j++)
                if (weights[j]) world.addScaled(matrices[joints[j]].transformPoint(p, temp), weights[j]);
            low[side] = Math.min(low[side], world.y - (floor + grade * world.z));
            centre[side].add(world);
            count[side]++;
        }
        return { low, centre: centre.map((p, i) => p.mulScalar(1 / count[i])) };
    };
}

it('seats the actual idle, walk, run and their reverse, stair and stop blends without moving the player', async () => {
    const device = new NullGraphicsDevice(), app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem, AnimComponentSystem];
    options.resourceHandlers = [ContainerHandler];
    app.init(options);
    try {
        const container = await loadChild(app), body = container.instantiateRenderEntity();
        app.root.addChild(body);
        const position = new Vec3(10, 12, -4);
        body.setPosition(position);
        body.setLocalEulerAngles(0, -90, 0);
        body.addComponent('anim', { activate: true });
        const anim = body.anim!, parent = body.findByName('Hip')!.parent!.getWorldTransform().data;
        for (const animation of container.animations) {
            const track = animation.resource as AnimTrack;
            if (track.name === 'idle') {
                anim.assignAnimation('idle', inPlaceClip(track));
                anim.assignAnimation('turn_step', inPlaceClip(track));
            }
            if (track.name !== 'walk' && track.name !== 'run') continue;
            for (const stairs of ['', 'stairs_']) {
                const clip = inPlaceClip(track, stairs ? [parent[1], parent[5], parent[9]] : undefined);
                anim.assignAnimation(stairs + track.name, clip);
                anim.assignAnimation(stairs + track.name + '_back', clip, undefined, -1);
            }
        }
        const meshes = (body.findComponents('render') as RenderComponent[]).flatMap(r => r.meshInstances);
        const measure = measureSoles(meshes.find(m => m.skinInstance)!);
        const feet = ['L_Foot', 'R_Foot'].map(name => body.findByName(name)!);
        const lengths = () => feet.flatMap(foot => {
            const calf = foot.parent!;
            return [foot.getPosition().distance(calf.getPosition()), calf.getPosition().distance(calf.parent!.getPosition())];
        });
        const bind = lengths();
        const contact = soleContact(body.findByName('BoneRoot')!, feet, meshes);
        anim.playing = false;
        for (const clip of ['idle', 'walk', 'run', 'stairs_run', 'stairs_walk', 'walk_back',
            'run_back', 'stairs_run_back', 'stairs_walk_back', 'idle']) {
            const first = anim.baseLayer!.activeState === 'START';
            anim.speed = clip.includes('walk') ? 2.25 : 1;
            anim.baseLayer!.transition(clip, first ? 0 : (clip === 'idle' ? 0.28 : 0.14) * anim.speed);
            let worst = Infinity, highest = -Infinity;
            const planted = [Infinity, Infinity];
            for (let i = 0; i < 120; i++) {
                const dt = first && !i ? 0 : 1 / 60;
                contact.restore();
                anim.update(dt);
                contact.apply(dt, clip, position.y);
                const { low: gaps } = measure(position.y), low = Math.min(...gaps);
                worst = Math.min(worst, low);
                highest = Math.max(highest, low);
                if (i < 30) continue;
                gaps.forEach((gap, side) => planted[side] = Math.min(planted[side], Math.abs(gap)));
                if (clip === 'idle') expect(Math.max(...gaps)).toBeLessThan(0.02);
            }
            expect(worst, clip).toBeGreaterThan(-0.02);
            expect(Math.max(...planted), clip).toBeLessThan(0.02);
            expect(highest, clip).toBeLessThan(0.02);
            expect(body.getPosition().equals(position)).toBe(true);
        }
        contact.restore();
        contact.reset();
        const walk = contact.measure(anim, 'walk'), run = contact.measure(anim, 'run');
        expect(walk.cycles).toBe(2);
        expect(run.cycles).toBe(2);
        expect(walk.speed).toBeCloseTo(0.727, 2);
        expect(run.speed).toBeCloseTo(2.291, 2);
        const gait = groundGait({ walk, run });
        const child: ChildPose = {
            position: [0, 0, 0], velocity: [0, 0, 0], facing: 0, grounded: true, onStairs: false,
            mode: 'ground', jumping: false, carried: null,
        };
        body.setPosition(...child.position);
        anim.speed = 1;
        anim.baseLayer!.transition('idle', 0);
        const hips: number[] = [];
        for (let i = 0; i < 360; i++) {
            const dt = 1 / 60;
            contact.restore();
            anim.update(dt);
            contact.apply(dt, 'idle', 0, undefined, () => ({ y: 0, normal: [0, 1, 0] }),
                child, gait.step(dt, child));
            if (i < 30) continue;
            const sockets = feet.map(f => f.parent!.parent!.getPosition());
            hips.push((sockets[0].x + sockets[1].x) / 2);
            // A relaxed knee is almost extended. Neither leg may shorten
            // into the old crouch while the weight passes between them.
            feet.forEach((foot, j) => {
                const span = bind[2 * j] + bind[2 * j + 1];
                expect(foot.getPosition().distance(sockets[j])).toBeGreaterThan(.975 * span);
            });
            expect(Math.max(...measure(0).low.map(Math.abs))).toBeLessThan(.01);
        }
        expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(.05);
        contact.restore();
        // Use the same shipped skin through a complete turn, the gait and
        // brake thresholds, a reversal and both directions on a slope.
        for (const route of ['turn', 'reverse', 'run', 'switch', 'ascent', 'descent']) {
            const grade = route === 'ascent' ? 0.49 : route === 'descent' ? -0.49 : 0;
            const n = new Vec3(0, 1, -grade).normalize();
            const floor = (p: Vec3) => ({ y: p.z * grade, normal: [n.x, n.y, n.z] });
            const plants: (Vec3 | null)[] = [null, null];
            const lifted = [false, false];
            let lastHit = -100, heard = 0;
            child.onStairs = grade !== 0;
            let contacts = 0, worstDrift = 0, worstGap = 0, fault = 0, turnSteps = 0;
            child.position = [0, 0, 0];
            gait.reset();
            contact.reset();
            for (let i = 0; i < 220; i++) {
                const dt = 1 / 60;
                const target = i < 10 || i >= 190 || route === 'turn' ? 0 :
                    route === 'run' || route === 'switch' && i % 49 > 23 ? 3.5 : route === 'reverse' && i > 98 ? -1.8 : 1.8;
                const old = child.velocity[2];
                const delta = old * target < 0 ? -old : target - old;
                const limit = old * delta < 0 ? 0.4 : 0.3;
                const speed = old + Math.max(-limit, Math.min(limit, delta));
                child.velocity = [0, grade * speed, speed];
                child.position[2] += speed * dt;
                child.position[1] = child.position[2] * grade;
                child.facing = route === 'turn' ? 2 * Math.min(180, Math.max(0, i - 10)) : 0;
                contact.restore();
                body.setPosition(...child.position);
                body.setLocalEulerAngles(0, child.facing - 90, 0);
                const move = gait.step(dt, child);
                if (move.clip === 'turn_step') turnSteps++;
                const layer = anim.baseLayer!;
                if (layer.activeState !== move.clip) layer.transition(move.clip, move.clip === 'idle' ? 0.15 : 0.12);
                if (move.time !== undefined) layer.activeStateCurrentTime = move.time + (move.back ? dt : -dt);
                anim.update(dt);
                const hit = contact.apply(dt, move.clip, child.position[1], undefined, floor, child, move);
                lengths().forEach((length, j) => expect(length, route).toBeCloseTo(bind[j], 4));
                const { low, centre } = measure(0, grade);
                if (route === 'switch' && i >= 10 && i < 190) {
                    // Use the drawn boot skin, never the gait's requests.
                    let touches = 0;
                    low.forEach((y, foot) => {
                        if (y > .03) lifted[foot] = true;
                        if (lifted[foot] && y < .01) {
                            touches++;
                            lifted[foot] = false;
                        }
                    });
                    expect(!!hit, 'footfall at frame ' + i).toBe(touches === 1);
                    if (hit) {
                        expect(i - lastHit).toBeGreaterThanOrEqual(6);
                        lastHit = i;
                        heard++;
                    }
                }
                if (route !== 'run' && route !== 'switch') expect(Math.min(...low), route + ' frame ' + i).toBeLessThan(0.02);
                for (const [side, p] of centre.entries()) {
                    if (!move.planted[side]) {
                        plants[side] = null;
                        continue;
                    }
                    if (!plants[side]) contacts++;
                    const start = plants[side] ??= p;
                    worstGap = Math.max(worstGap, Math.abs(low[side]));
                    worstDrift = Math.max(worstDrift, Math.hypot(p.x - start.x, p.z - start.z));
                    // A planted 5 cm slide must fail the exact same reading.
                    if (start !== p) fault = Math.max(fault, Math.hypot(p.x + 0.05 - start.x, p.z - start.z));
                }
            }
            if (route === 'switch') expect(heard).toBeGreaterThan(8);
            if (route === 'turn') expect(turnSteps).toBe(175);
            expect(contacts, route).toBeGreaterThan(6);
            expect(worstGap, route).toBeLessThan(0.01);
            expect(worstDrift, route).toBeLessThan(0.01);
            if (!grade) for (const foot of feet) {
                const ankle = foot.getPosition();
                expect(Math.hypot(ankle.x, ankle.z - child.position[2]), route).toBeLessThan(.125);
            }
            expect(fault, route).toBeGreaterThan(0.02);
        }
        // On a real flight a passing tread must not make a sound. Follow
        // the two ankles independently of the gait's support requests.
        const ammo = await loadAmmo();
        const tier = 'high', built = readWorld(tier);
        // The island's tier meshes supply the drawn ground and rock underneath the way in.
        const bytes = built.islandCollisionBytes;
        const island = built.collision.islandTiers[tier].meshes
            .filter((m: { name: string }) => m.name === 'island.ground' || m.name === 'island.rock')
            .map((m: { name: string, positions: number[], indices: number[] }) => ({
                name: `${m.name}.collision`,
                positions: new Float32Array(bytes.buffer, bytes.byteOffset + m.positions[0], m.positions[1]),
                indices: new Uint32Array(bytes.buffer, bytes.byteOffset + m.indices[0], m.indices[1]),
            }));
        const pier = buildIslandWorld(ammo, built.collision, built.collisionBytes, island, [], ['way-in']);
        const idle = { walk: 0, turn: 0, run: false, jump: false, held: false,
            lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
        for (const dock of [false, true]) for (const run of [true, false]) for (const dir of [-1, 1]) {
            const { walk: walker, world } = dock ? { walk: new IslandWalk(pier), world: pier } : deckWalk(ammo);
            const floor = footFloor(world);
            if (dock) walker.place(dir > 0 ? [23.2, .05, 12.35] : [26.2, 1.05, 12.35], dir * 90);
            else walker.place(dir < 0 ? [1.2, 0, 1.69] : [-3.2, 2.1, 1.69], 90 * dir);
            const lifted = [false, false];
            const held = { ...idle, run, stick: keyboardMove(0, 1, run) ?? undefined };
            contact.reset();
            gait.reset();
            let last = -100, heard = 0, previousSide = -1;
            let pending = -1;
            for (let i = -30; i < (dock ? run ? 57 : 100 : run ? 84 : 160); i++) {
                const dt = 1 / 60;
                const frame = walker.step(dt, i < 0 ? idle : held, null);
                const c = frame.child, move = gait.step(dt, c, frame.touchMoving);
                contact.restore();
                body.setPosition(...frame.drawn);
                body.setLocalEulerAngles(0, c.facing - 90, 0);
                const layer = anim.baseLayer!;
                if (layer.activeState !== move.clip) layer.transition(move.clip, .12);
                if (move.time !== undefined) layer.activeStateCurrentTime = move.time - dt;
                anim.update(dt);
                const hit = contact.apply(dt, move.clip, frame.drawn[1], undefined, floor, c, move);
                const label = [dock ? 'pier' : 'ferry', run ? 'run' : 'walk', dir, i, c.surface].join(' ');
                const gaps = feet.map(f => {
                    const at = f.getPosition();
                    return Math.abs(at.y - .0923 - (floor(at)?.y ?? Infinity));
                });
                // A descending ankle can enter the 10 mm band a frame
                // before the boot takes weight. Match once, in order.
                gaps.forEach((gap, side) => {
                    if (gap > .03) lifted[side] = true;
                    if (!lifted[side] || gap >= .01) return;
                    expect(pending, label).toBe(-1);
                    expect(side, label).not.toBe(previousSide);
                    previousSide = side;
                    pending = i;
                    lifted[side] = false;
                });
                if (!hit) {
                    if (pending >= 0) expect(i, label).toBe(pending);
                    continue;
                }
                expect(pending, label).toBeGreaterThanOrEqual(0);
                expect(gaps[previousSide], label).toBeLessThan(.01);
                pending = -1;
                expect(i - last, label).toBeGreaterThanOrEqual(run ? 10 : 13);
                last = i;
                if (c.tread) heard++;
            }
            expect(pending).toBe(-1);
            expect(heard, [dock, run, dir].join(' ')).toBeGreaterThanOrEqual(dock ? 2 : run ? 3 : 5);
        }
    } finally {
        app.destroy();
    }
});
