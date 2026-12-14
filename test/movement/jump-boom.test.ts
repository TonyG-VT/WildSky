import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';

const dt = 1 / 60;

it('keeps the full boom through a running jump and its landing on a clear floor', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([10, 0.5, 15]), { pos: [0, -0.5, 0], tag: 'ground' });
    const walk = new IslandWalk(world);
    const run = { held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0, turn: 0, walk: 1, run: true, jump: false };
    walk.place([0, 0.01, -4], 0);
    const full = walk.step(0, run, null).camera.dist;
    let airborne = 0;
    for (let i = 0; i < 170; i++) {
        const f = walk.step(dt, { ...run, jump: i === 50 }, null);
        if (!f.child.grounded) airborne++;
        expect(f.camera.dist).toBeCloseTo(full, 6);
    }
    expect(airborne).toBeGreaterThan(40);
});

it('forecasts a rising stair from its support and still sees a solid beyond the crest', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const profile = [[-3, -2], [1.9, 1.16], [3.5, 0.55], [3.5, -5], [-3, -5]];
    world.add(world.hull(profile.flatMap(([z, y]) => [[-8, y, z], [8, y, z]])), { tag: 'stairs' });
    const forecast = () => {
        const camera = new ViewCamera(world);
        const aim = [0, 0.854, 0];
        // The first drawn frame only rises at 0.44 m/s as the child starts uphill.
        const last = [aim[0], aim[1] - 0.438 * dt, aim[2] - 3.5 * dt];
        const full = camera.o.distance / Math.cos(18.7 * Math.PI / 180);
        camera.clearanceAhead(last, 0, 18.7, full, dt, true);
        return { arm: camera.clearanceAhead(aim, 0, 18.7, full, dt, true), full };
    };
    const clear = forecast();
    expect(clear.arm).toBeCloseTo(clear.full, 6);
    world.add(world.box([0.04, 1.2, 0.04]), { pos: [0, 1.2, 1.75], tag: 'wall' });
    expect(forecast().arm).toBeLessThan(1.5);
});

it('reuses one clear forecast tick and checks again after a turn or obstruction', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([10, 0.5, 10]), { pos: [0, -0.5, 0], tag: 'ground' });
    const camera = new ViewCamera(world);
    const full = camera.o.distance / Math.cos(18.7 * Math.PI / 180);
    function forecast(frame: number, heading = 0) {
        const before = world.queries;
        const arm = camera.clearanceAhead([0, 0.85, frame * dt], heading, 18.7, full, dt, false);
        return { arm, queries: world.queries - before };
    }
    forecast(0);
    expect(forecast(1).queries).toBe(8);
    expect(forecast(2).queries).toBe(0);
    expect(forecast(3).queries).toBe(8);
    expect(forecast(4, 1).queries).toBeGreaterThan(0);
    world.add(world.box([2, 1, 0.2]), { pos: [0, 1, -1.5], tag: 'wall' });
    expect(forecast(5).arm).toBeLessThan(full);
    expect(forecast(6).queries).toBeGreaterThan(0);
    expect(forecast(7).arm).toBeLessThan(full);
});

it('keeps a descending jump forecast above rocks beside a stream bed', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([8, 0.5, 8]), { pos: [0, -1.1, 0], tag: 'ground' });
    world.add(world.box([0.12, 0.25, 0.45]), { pos: [0.38, -0.1, 2.1], tag: 'rock' });
    function descent(landing: boolean) {
        const camera = new ViewCamera(world);
        const full = camera.o.distance / Math.cos(18.7 * Math.PI / 180);
        camera.clearanceAhead([0, 1.1 + 5 * dt, -3.5 * dt], 0, 18.7, full, dt, false, true);
        return { full, arm: camera.clearanceAhead([0, 1.1, 0], 0, 18.7, full, dt, false, !landing) };
    }
    for (const landing of [false, true]) {
        const { arm, full } = descent(landing);
        expect(arm).toBeCloseTo(full, 6);
    }
    world.add(world.box([1, 1, 0.15]), { pos: [0, 1, -1.4], tag: 'wall' });
    expect(descent(false).arm).toBeLessThan(3);
});
