// The sky's controls, one for each part: the time of day, the cloud sea's drift, the far islands' veil, each
// thread's slack. All on the game clock, all gliding.
import { describe, expect, it } from 'vitest';
import { checkCloudSea, CLOUD_SEA, driftOffset, fallUniforms, MAX_FALLS, seaCentre } from '../../src/core/sky/cloud-sea.ts';
import { dockingDaylight } from '../../src/core/sky/daylight.ts';
import { FALL, THREAD_PLAN } from '../../src/core/sky/layout.ts';
import { SkyModel } from '../../src/core/sky/model.ts';
import { DAWN, DAY, GLOW_RANKS, PLACEHOLDER, THREAD_GLOW } from '../../src/core/sky/palette.ts';
import { luminance } from '../../src/core/sky/vec.ts';
import { islandMesh, type FarIsland } from '../../src/core/sky/islands.ts';

describe('the time of day', () => {
    it('opens at day by default, at dawn when asked', () => {
        expect(new SkyModel().frame(0).timeOfDay).toBe(1);
        expect(new SkyModel({ timeOfDay: 0 }).frame(0).light.sunIntensity).toBe(DAWN.sunIntensity);
    });

    it('follows the docking while it is told to, and stays where it got to when told to stop', () => {
        const sky = new SkyModel({ timeOfDay: 0 });
        let progress = 0;
        sky.followDocking(() => progress);
        expect(sky.frame(1000).timeOfDay).toBe(0);
        progress = 0.6;
        expect(sky.frame(2000).timeOfDay).toBeCloseTo(dockingDaylight(0.6), 12);
        expect(sky.state(2000).followingDocking).toBe(true);
        sky.followDocking(null, {}, 2000);
        progress = 1;
        expect(sky.frame(9000).timeOfDay).toBeCloseTo(dockingDaylight(0.6), 12);
        expect(sky.state(9000).followingDocking).toBe(false);
    });

    it('a glide started while following the docking carries on from where the light had got to', () => {
        const sky = new SkyModel({ timeOfDay: 0 });
        sky.followDocking(() => 0.5);
        const here = sky.frame(3000).timeOfDay;
        sky.glideTimeOfDay(1, 10, 3000);
        expect(sky.frame(3000).timeOfDay).toBeCloseTo(here, 12);
        expect(sky.frame(13000).timeOfDay).toBe(1);
    });

    it('a broken docking reading counts as setting off, never as a jump to day', () => {
        const sky = new SkyModel({ timeOfDay: 0 });
        sky.followDocking(() => Number.NaN);
        expect(sky.frame(0).timeOfDay).toBe(0);
    });
});

describe('the cloud sea', () => {
    it('drifts along the wind at its speed, from a still start', () => {
        const s = { ...CLOUD_SEA, drift: 2, windX: 3, windZ: 4 };
        expect(driftOffset(s, 0)).toEqual([0, 0]);
        const [x, z] = driftOffset(s, 10);
        expect(Math.hypot(x, z)).toBeCloseTo(20, 9);
        expect(x / z).toBeCloseTo(3 / 4, 9);
        expect(driftOffset({ ...s, drift: 0 }, 50)).toEqual([0, 0]);
    });

    it('changing the drift changes only the speed: no cloud jumps', () => {
        const sky = new SkyModel({ cloudSea: { drift: 1 } });
        const before = sky.frame(20000).cloudOffset;
        sky.setDrift(6, 20000);
        const after = sky.frame(20000).cloudOffset;
        expect(after[0]).toBeCloseTo(before[0], 9);
        expect(after[1]).toBeCloseTo(before[1], 9);
        const later = sky.frame(21000).cloudOffset;
        expect(Math.hypot(later[0] - after[0], later[1] - after[1])).toBeCloseTo(6, 9);
        expect(() => sky.setDrift(-1, 0)).toThrow(/drift must be 0 or more/);
    });

    it('its mesh steps after the camera in whole steps (the clouds are worked out from world places)', () => {
        expect(seaCentre(1234.5, -987.6, 64)).toEqual([1216, -960]);
        expect(seaCentre(31, 33, 64)).toEqual([0, 64]);
    });

    it('churns where the windmill\'s fall meets it, and checks what it is given', () => {
        const sky = new SkyModel();
        const f = sky.frame(0).cloudSea.falls;
        expect(f).toEqual([{ x: FALL.sea[0], z: FALL.sea[2], radius: FALL.splashRadius, strength: FALL.splashStrength }]);
        expect(Array.from(fallUniforms(sky.frame(0).cloudSea))).toEqual(Array.from(new Float32Array([FALL.sea[0], FALL.sea[2], FALL.splashRadius, 1, 0, 0, 0, 0])));
        expect(new SkyModel({ fall: null }).frame(0).cloudSea.falls).toEqual([]);
        expect(() => sky.setFalls(new Array(MAX_FALLS + 1).fill({ x: 0, z: 0, radius: 5, strength: 1 }))).toThrow(/at most/);
        expect(() => checkCloudSea({ ...CLOUD_SEA, falls: [{ x: 0, z: 0, radius: 0, strength: 1 }] })).toThrow(/radius/);
        expect(() => checkCloudSea({ ...CLOUD_SEA, falls: [{ x: 0, z: 0, radius: 5, strength: 2 }] })).toThrow(/strength/);
    });
});

describe('the far islands\' veil and the threads\' slack', () => {
    it('the veil glides between clear and hidden', () => {
        const sky = new SkyModel({ veil: 0 });
        sky.setVeil(1, 4, 1000);
        expect(sky.frame(1000).veil).toBe(0);
        expect(sky.frame(3000).veil).toBeCloseTo(0.5, 9);
        expect(sky.frame(5000).veil).toBe(1);
    });

    it('each thread has its own slack, glides to a new one, and its light follows', () => {
        const sky = new SkyModel();
        expect(sky.threadIds()).toEqual(THREAD_PLAN.map((p) => p.id));
        const id = 'haven.far1';
        sky.setSlack(id, 0, 8, 0);
        const mid = sky.frame(4000).threads.find((t) => t.spec.id === id)!;
        expect(mid.spec.slack).toBeGreaterThan(0.2);
        expect(mid.spec.slack).toBeLessThan(0.6);
        const done = sky.frame(8000).threads.find((t) => t.spec.id === id)!;
        expect(done.spec.slack).toBe(0);
        expect(done.light).toBe(1);
        expect(sky.state(8000).slack[id]).toBe(0);
        expect(() => sky.setSlack('nowhere', 1)).toThrow(/no thread called "nowhere"/);
    });

    it('says how many of each it shows on each tier', () => {
        const hi = new SkyModel({ tier: 'high' }).state(0);
        const lo = new SkyModel({ tier: 'low' }).state(0);
        expect(hi.islands).toBeGreaterThan(lo.islands);
        expect(hi.threads).toBe(lo.threads);       // every thread on every tier
        expect(hi.falls).toBe(1);
    });
});

describe('the placeholder colours and the glow budget', () => {
    it('are still placeholders: the style lock swaps them', () => {
        expect(PLACEHOLDER).toBe(true);
    });

    it('rank what must read first brightest: the sun, the beads, a taut thread\'s core, the clouds, the halo', () => {
        const levels: Record<string, number> = {
            sunDisc: Math.min(luminance(DAWN.sunDisc), luminance(DAY.sunDisc)),
            bead: luminance(THREAD_GLOW.bead),
            tautCore: luminance(THREAD_GLOW.tautCore),
            cloudLit: Math.max(luminance(DAWN.cloudLit), luminance(DAY.cloudLit)),
            tautHalo: luminance(THREAD_GLOW.tautHalo)
        };
        expect(GLOW_RANKS).toEqual(Object.keys(levels));
        for (let i = 1; i < GLOW_RANKS.length; i++) {
            expect(levels[GLOW_RANKS[i - 1]!]!).toBeGreaterThan(levels[GLOW_RANKS[i]!]!);
        }
    });

    it('a slack thread is dark against the sky at every time of day (its light has gone out)', () => {
        for (const r of [DAWN, DAY]) expect(luminance(THREAD_GLOW.slackCore)).toBeLessThan(luminance(r.horizon) * 0.4);
    });

    it('the sky below the horizon is the air\'s colour, so the cloud sea\'s far edge meets it with no seam', () => {
        for (const r of [DAWN, DAY]) expect(r.below).toEqual(r.haze);
    });

    it('keep the far islands a plain neutral grey until their look is approved', () => {
        for (const r of [DAWN, DAY]) expect(new Set(r.islandGrey).size).toBe(1);
    });
});

describe('a stand-in island\'s shape', () => {
    const isle: FarIsland = { id: 'test', kind: 'spire', at: [0, 0, 0], across: 60, depth: 50, source: { kind: 'standin', seed: 'x' } };

    it('is a closed-looking rock: a flat top facing up, an underside tapering to a point the depth below', () => {
        const m = islandMesh(isle);
        const count = m.positions.length / 3;
        expect(m.indices.length % 3).toBe(0);
        for (const i of m.indices) expect(i).toBeLessThan(count);
        let lowest = Infinity;
        for (let i = 0; i < count; i++) lowest = Math.min(lowest, m.positions[i * 3 + 1]!);
        expect(lowest).toBeCloseTo(-50, 6);
        for (let i = 0; i < count; i++) {
            const n = Math.hypot(m.normals[i * 3]!, m.normals[i * 3 + 1]!, m.normals[i * 3 + 2]!);
            expect(n).toBeCloseTo(1, 5);
        }
        // the top's middle faces straight up
        expect(m.normals[1]!).toBeGreaterThan(0.99);
        expect(Array.from(islandMesh(isle).positions)).toEqual(Array.from(m.positions));
    });
});

describe('a cloud sea made of a lesson\'s repeating tile', () => {
    it('puts a square of tiles round the camera, each on the grid the drift has moved, stepping a whole tile at a time', async () => {
        const { tilePlaces } = await import('../../src/core/sky/cloud-sea.ts');
        const a = tilePlaces(10, 10, [0, 0], 100, 3);
        expect(a).toHaveLength(9);
        expect(a).toContainEqual([0, 0]);
        expect(a).toContainEqual([-100, -100]);
        expect(a).toContainEqual([100, 100]);
        // a camera that moves a little within a tile doesn't move the tiles
        expect(tilePlaces(40, 10, [0, 0], 100, 3)).toEqual(a);
        // past half a tile, the square steps one tile; every tile still on the same grid
        const b = tilePlaces(60, 10, [0, 0], 100, 3);
        expect(b).toContainEqual([200, 0]);
        for (const [x] of b) expect(((x % 100) + 100) % 100).toBe(0);
        // the drift moves the grid, by less than a tile (the model repeats)
        const c = tilePlaces(0, 0, [130, -20], 100, 3);
        for (const [x, z] of c) {
            expect(((x - 30) % 100 + 100) % 100).toBeCloseTo(0, 9);
            expect(((z - 80) % 100 + 100) % 100).toBeCloseTo(0, 9);
        }
        expect(() => tilePlaces(0, 0, [0, 0], 0, 3)).toThrow(/wider than 0/);
    });
});
