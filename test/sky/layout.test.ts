// Where the sky's pieces are, and the room kept for the windmill's long fall off the rim into the clouds.
import { describe, expect, it } from 'vitest';
import { CLOUD_SEA } from '../../src/core/sky/cloud-sea.ts';
import { bearingTo, bearingVector, rimPoint, wispsFor } from '../../src/core/sky/islands.ts';
import {
    BUILT_FAR_ISLANDS, FALL, fallColumn, farIslands, HAVEN, STAND_IN_COUNT, standIns, THREAD_PLAN, threadSpecs, tiePoint
} from '../../src/core/sky/layout.ts';
import { nearestToColumn, pointsFor, threadPoints } from '../../src/core/sky/threads.ts';

describe('the far islands', () => {
    it('places and scales all four landmarks exactly as passed in Fix 3', () => {
        // f3-islands/islands.patch (owner pass 17 December, decisions 02ff1e86).
        expect(BUILT_FAR_ISLANDS.map((i) => [i.id, i.kind, ...i.at, i.across, i.depth, i.yaw, i.scale])).toEqual([
            ['far.1', 'table', -243, 172, 616, 132, 97.7, 156, 2.64],
            ['far.2', 'table', -176, 26, 160, 136.4, 97.9, 133, 2.2],
            ['far.3', 'spire', -755, 155, 153, 86.8, 149, 95, 3.1],
            ['far.4', 'table', 27, 39, 352, 70, 63.6, 163, 2]
        ]);
        for (const tier of ['high', 'low'] as const)
            expect(farIslands(tier).slice(0, 4)).toEqual(BUILT_FAR_ISLANDS);
        for (const i of BUILT_FAR_ISLANDS) expect(i.source).toEqual({ kind: 'built', node: i.id });
    });

    it('the stand-ins are the same every run, and the low tier\'s are the first of the high tier\'s', () => {
        const a = standIns('high');
        const b = standIns('high');
        expect(a).toEqual(b);
        expect(a).toHaveLength(STAND_IN_COUNT.high);
        expect(standIns('low')).toEqual(a.slice(0, STAND_IN_COUNT.low));
        expect(farIslands('low')).toHaveLength(4 + STAND_IN_COUNT.low);
    });

    it('none crowds another, and none floats in the fall\'s column', () => {
        const all = farIslands('high');
        const col = fallColumn();
        for (const i of all) {
            expect(Math.hypot(i.at[0] - col.x, i.at[2] - col.z)).toBeGreaterThan(col.radius + i.across / 2);
            const distance = Math.hypot(i.at[0] - HAVEN.at[0], i.at[2] - HAVEN.at[2]);
            // Only the passed farm is inside the 300 m circle. Hold its exact
            // centre distance and the open sky between its rim and Haven's.
            if (i.id === 'far.2') {
                expect(distance).toBeCloseTo(211.4006178657007, 9);
                expect(distance - (i.across + HAVEN.across) / 2).toBeCloseTo(68.2006178657007, 9);
            } else expect(distance).toBeGreaterThan(HAVEN.across * 2);
            for (const j of all) {
                if (j === i) continue;
                expect(Math.hypot(i.at[0] - j.at[0], i.at[1] - j.at[1], i.at[2] - j.at[2])).toBeGreaterThan((i.across + j.across) / 2 + 20);
            }
        }
    });

    it('every island floats above the cloud sea, its underside clear of the clouds\' tops', () => {
        for (const i of farIslands('high')) expect(i.at[1] - i.depth).toBeGreaterThan(CLOUD_SEA.level);
    });

    it('cloud wisps never hang in the fall\'s column', () => {
        const col = fallColumn();
        for (const i of farIslands('high')) {
            for (const w of wispsFor(i, 8, [{ x: col.x, z: col.z, radius: col.radius }])) {
                expect(Math.hypot(w.at[0] - col.x, w.at[2] - col.z)).toBeGreaterThanOrEqual(col.radius);
            }
        }
    });
});

describe('the room for the windmill\'s long fall', () => {
    it('the water leaves the north rim and has open sky all the way down to the clouds', () => {
        // north rim: on the -Z side of the island, at its edge. The island isn't round, so its edge there is nearer
        // the middle than half its size; greybox-layout.test.ts holds the rim to the outline the grey box built.
        expect(FALL.rim[2]).toBeLessThan(HAVEN.at[2] - HAVEN.across / 4);
        expect(Math.hypot(FALL.rim[0] - HAVEN.at[0], FALL.rim[2] - HAVEN.at[2])).toBeGreaterThan(HAVEN.across / 2 - 15);
        // a long fall: the island's underside ends well above the sea, so the water falls past it into the openness
        expect(FALL.rim[1] - FALL.sea[1]).toBeGreaterThan(130);
        expect(HAVEN.at[1] - HAVEN.depth).toBeGreaterThan(CLOUD_SEA.level + 20);
        expect(FALL.sea[1]).toBe(CLOUD_SEA.level);
    });

    it('no thread passes through the fall\'s column, taut or slack, whenever it sways', () => {
        const col = fallColumn();
        const specs = threadSpecs(farIslands('high'));
        for (const s of specs) {
            for (const slack of [0, 0.5, 1]) {
                for (const t of [0, 7, 19, 41]) {
                    const one = { ...s, slack };
                    const n = pointsFor(one);
                    const near = nearestToColumn(threadPoints(one, t, n), n, col);
                    expect(near, `${s.id} at slack ${slack}, ${t} s`).toBeGreaterThan(FALL.keepClear);
                }
            }
        }
    });
});

describe('the threads between the islands', () => {
    const islands = farIslands('high');
    const specs = threadSpecs(islands);

    it('every planned thread finds both its islands, and the plan has taut and slack ones', () => {
        expect(specs).toHaveLength(THREAD_PLAN.length);
        expect(THREAD_PLAN.some((p) => p.slack < 0.15)).toBe(true);
        expect(THREAD_PLAN.some((p) => p.slack > 0.6)).toBe(true);
        expect(new Set(THREAD_PLAN.map((p) => p.id)).size).toBe(THREAD_PLAN.length);
        expect(() => threadSpecs(islands, [{ id: 'x', from: 'haven', to: 'nowhere', slack: 0 }])).toThrow(/no island called "nowhere"/);
    });

    it('each is tied at the rim of its islands, on the side facing the other unless that is by the fall', () => {
        const col = fallColumn();
        const moved: string[] = [];
        for (const s of specs) {
            const plan = THREAD_PLAN.find((p) => p.id === s.id)!;
            const a = plan.from === 'haven' ? HAVEN : islands.find((i) => i.id === plan.from)!;
            const b = plan.to === 'haven' ? HAVEN : islands.find((i) => i.id === plan.to)!;
            for (const [end, island, other] of [[s.from, a, b], [s.to, b, a]] as const) {
                // on the rim, a little under the top
                expect(Math.hypot(end[0] - island.at[0], end[2] - island.at[2])).toBeCloseTo((island.across / 2) * 0.94, 6);
                expect(end[1]).toBeCloseTo(island.at[1] - 1.5, 9);
                // clear of the fall
                expect(Math.hypot(end[0] - col.x, end[2] - col.z)).toBeGreaterThanOrEqual(col.radius + 8);
                const facing = rimPoint(island, bearingTo(island.at, other.at));
                if (Math.hypot(facing[0] - col.x, facing[2] - col.z) >= col.radius + 8) expect(end).toEqual(facing);
                else {
                    expect(island).toBe(HAVEN);
                    moved.push(s.id);
                }
            }
        }
        // Fix 3 puts far.1 south of Haven. Exactly one tie now needs moving.
        expect(moved).toEqual(['haven.isle4']);
        expect(tiePoint(HAVEN, 0, [])).toEqual(rimPoint(HAVEN, 0));
    });

    it('still diverts both ties when far.1 is at its old library anchor', () => {
        const col = fallColumn();
        const original = islands.map(i => i.id === 'far.1' ? { ...i, at: [-200, 25, -440] as const } : i);
        const ties = threadSpecs(original);
        const moved = THREAD_PLAN.filter(p => p.from === 'haven').filter(p => {
            const island = original.find(i => i.id === p.to)!;
            const facing = rimPoint(HAVEN, bearingTo(HAVEN.at, island.at));
            const end = ties.find(s => s.id === p.id)!.from;
            expect(Math.hypot(end[0] - col.x, end[2] - col.z)).toBeGreaterThanOrEqual(col.radius + 8);
            return facing.some((v, i) => v !== end[i]);
        });
        expect(moved.map(p => p.id)).toEqual(['haven.far1', 'haven.isle4']);
    });

    it('none runs through an island on its way, nor sags into the clouds, even fully slack', () => {
        for (const s of specs) {
            const plan = THREAD_PLAN.find((p) => p.id === s.id)!;
            const others = islands.filter((i) => i.id !== plan.from && i.id !== plan.to);
            const bodies = plan.from === 'haven' || plan.to === 'haven' ? others : [...others, { id: 'haven', at: HAVEN.at, across: HAVEN.across, depth: HAVEN.depth }];
            for (const slack of [0, 1]) {
                const one = { ...s, slack };
                const n = pointsFor(one);
                const p = threadPoints(one, 0, n);
                for (let i = 0; i < n; i++) {
                    expect(p[i * 3 + 1]!, `${s.id} dips into the cloud sea`).toBeGreaterThan(CLOUD_SEA.level + 10);
                    for (const b of bodies) {
                        // an island's body: from its top down to its underside's point, as wide as its top
                        const dx = p[i * 3]! - b.at[0];
                        const dz = p[i * 3 + 2]! - b.at[2];
                        const y = p[i * 3 + 1]!;
                        const inside = Math.hypot(dx, dz) < b.across / 2 + 5 && y < b.at[1] + 5 && y > b.at[1] - b.depth;
                        expect(inside, `${s.id} runs through ${b.id}`).toBe(false);
                    }
                }
            }
        }
    });
});

describe('bearings', () => {
    it('0 is north (-Z), 90 east (+X), and the bearing between two places is the way from one to the other', () => {
        expect(bearingVector(0)[2]).toBeCloseTo(-1, 12);
        expect(bearingVector(90)[0]).toBeCloseTo(1, 12);
        expect(bearingTo([0, 0, 0], [0, 0, -10])).toBeCloseTo(0, 9);
        expect(bearingTo([0, 0, 0], [10, 0, 0])).toBeCloseTo(90, 9);
        expect(bearingTo([0, 0, 0], [0, 0, 10])).toBeCloseTo(180, 9);
        expect(bearingTo([0, 0, 0], [-10, 0, 0])).toBeCloseTo(270, 9);
        const p = rimPoint({ at: [0, 0, 0], across: 100 }, 90);
        expect(p[0]).toBeCloseTo(47, 9);
        expect(p[1]).toBe(-1.5);
    });
});
