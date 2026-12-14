import { Mat4, Vec3, type Entity } from 'playcanvas';
import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { CAM_MASK } from '../../engine-tests/movement/src/camera.mjs';
import { CHAR_MASK } from '../../engine-tests/movement/src/controller.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { sightGeometry } from '../../src/game/morning/sight.ts';

// One vertical triangle on the flag string and one on the same mesh at a lamp tie.
function sightThrough(name: string) {
    const mesh = {
        getPositions(out: number[]) {
            for (const y of [2.6, 1.5]) out.push(-65, y - 0.1, 12, -63, y - 0.1, 12, -64, y + 0.1, 12);
            return 6;
        },
        getIndices(out: number[]) { out.push(0, 1, 2, 3, 4, 5); },
    };
    const instance = {
        aabb: { center: new Vec3(-64, 2, 12), halfExtents: Vec3.ONE },
        node: { getWorldTransform: () => Mat4.IDENTITY },
        mesh,
    };
    const render = { enabled: true, entity: { name }, meshInstances: [instance] };
    const ray = sightGeometry([{ findComponents: () => [render] } as unknown as Entity], false);
    return (y: number) => ray(new Vec3(-64, y, 13), new Vec3(-64, y, 11));
}

it('ignores overhead bunting in the drawn child sightline but keeps ties and other meshes', () => {
    for (const name of ['SQ_dressing_cloth', 'SQ_dressing_rope']) {
        const sight = sightThrough(name);
        expect(sight(2.6)).toBe(2);
        expect(sight(1.5)).toBe(1);
    }
    for (const name of ['SQ_market_rope', 'SQ_bell_cart_rope', 'dock_rope', 'SQ_market_awning'])
        expect(sightThrough(name)(2.6)).toBe(1);
});

it('leaves the crossing open to the camera, including its thin-obstacle and lens checks', async () => {
    const built = readWorld('low'); // Both tiers use the same structural pack.
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['square']);
    const mask = CAM_MASK | G.THIN;
    const camera = new ViewCamera(world);
    // Through the two centre pennants, then through the strings above them.
    for (const y of [2.6, 2.78, 3.1, 3.18]) {
        const eye = [-64, y, 12];
        expect(world.sweepSphere([-64, y, 11], [-64, y, 13], 0.18, mask).hit).toBe(false);
        expect(world.ray(eye, [-64, 1.15, 17], mask).hit).toBe(false);
        expect(camera.lensContacts(eye)).toHaveLength(0);
    }
    expect(world.ray([-64, 1, 3], [-64, 1, 4], mask).hit).toBe(true); // scale post
    // v38 batches the overhead lines and all four low lamp ties into one body.
    // The split must preserve the strings for the walker and the ties for the lens.
    const string = world.sweepSphere([-64, 3.1, 11], [-64, 3.1, 13], 0.18, CHAR_MASK);
    expect(world.infoOf(string.id)?.part).toBe('square.solid.dressing-rope.overhead');
    for (const [x, y, z] of [[-78, 1.5, 0], [-78, 1.3, 24], [-50, 1.48, 0], [-50, 1.55, 24]]) {
        const tie = world.ray([x - 0.36, y, z], [x + 0.36, y, z], mask);
        expect(world.infoOf(tie.id)?.part).toBe('square.solid.dressing-rope');
    }
});

// The v38 stands flank the path at z=18 and z=19.4. Walk beyond both
// with the 5 m follow camera passing through the lowest flags.
it('keeps the selected distance down the open aisle when the nearer stall changes sides', async () => {
    const built = readWorld('low');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['square']);
    const walk = new IslandWalk(world);
    walk.place([-64, 0.03, 10.2], 0);
    let worst = 0;
    let endZ = 0;
    for (let i = -45; i < 315; i++) {
        const { camera, child } = walk.step(1 / 60, {
            turn: 0, walk: i < 0 ? 0 : 1, run: false, jump: false, distanceIndex: 2,
            held: false, lookYaw: 0, lookPitch: 0,
        }, null);
        endZ = child.position[2];
        worst = Math.max(worst, Math.abs(camera.pos[0] + 64), Math.abs(child.position[2] - camera.pos[2] - 5));
    }
    expect(endZ).toBeGreaterThan(19.4);
    expect(worst).toBeLessThan(0.001);
    for (const [z, side] of [[18, -3], [19.4, 3]]) {
        const stall = world.ray([-64, 0.85, z], [-64 + side, 0.85, z], CAM_MASK);
        expect(world.infoOf(stall.id)?.part).toBe('square.solid.market-wood-stall');
        expect(world.ray([-64, 0.85, z], [-64 - side, 0.85, z], CAM_MASK).hit).toBe(false);
    }
});
