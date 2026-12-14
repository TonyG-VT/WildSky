import { describe, expect, it } from 'vitest';
import { PIER, WAY } from '../../engine-tests/greybox/src/layout.mjs';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore } from '../../src/core/save.ts';
import { crew, groups, openLesson } from '../../src/parts/roost/lesson.ts';
import {
    aimFor, atHome, barrel, collected, crossing, duration, followers, gripAt, hopperAt, sites, spots,
    trellis, waiting, yard
} from '../../src/parts/roost/trail.ts';

const bankFoot = WAY.rise.x0 - (WAY.rise.top - WAY.bank.foot) / Math.tan(WAY.bank.deg * Math.PI / 180);
const startAt = (index: number) => crossing.slice(0, index).reduce((t, leg) => t + leg.seconds, 0);
const sample = (index: number, fraction: number) => hopperAt(startAt(index) + fraction * crossing[index]!.seconds);

describe('independent hopper route in Haven metres', () => {
    it('starts in the pier barrel, runs to a lip and clears the actual opening with room for both feet', () => {
        expect(barrel).toEqual([26.2624, PIER.top, 13.0421]);
        expect(hopperAt(0).point).toEqual(spots[6]);
        const spring = crossing.findIndex(leg => leg.action === 'spring');
        const run = crossing[spring - 1]!;
        expect(run.action).toBe('run');
        const [west, east] = WAY.board.gap;
        expect(east - west).toBeCloseTo(1.4);
        const launch = sample(spring, 0).point;
        const landing = sample(spring, 1).point;
        const speed = (sample(spring - 1, 0).point[0] - launch[0]) / run.seconds;
        // The stand-in feet have a 28 cm span on the travel axis.
        const halfFoot = .14;
        expect(launch[0] - halfFoot).toBeGreaterThan(east);
        expect(landing[0] + halfFoot).toBeLessThan(west);
        expect(launch[1]).toBeCloseTo(WAY.board.y);
        expect(landing[1]).toBeCloseTo(WAY.board.y);
        expect(speed).toBeGreaterThan(0);
        expect((launch[0] - landing[0]) / crossing[spring]!.seconds).toBeCloseTo(speed, 1);
        let overGap = 0;
        for (let i = 1; i <= 120; i++) {
            const { point: [x, y, z], action } = sample(spring, i / 120);
            expect(z - .2).toBeGreaterThan(WAY.z0);
            expect(z + .2).toBeLessThan(WAY.z1);
            if (x - halfFoot < east && x + halfFoot > west) {
                expect(action).toBe('spring');
                expect(y).toBeGreaterThan(WAY.board.y);
                overGap++;
            }
        }
        expect(overGap).toBeGreaterThan(0);
    });

    it('braces both palms on every crate lip until the feet clear it, then lands on its tread', () => {
        const grips = crossing.flatMap((leg, i) => leg.action === 'grip' ? [i] : []);
        expect(grips).toHaveLength(3);
        expect(grips).toHaveLength(WAY.crates.length);
        for (const [i, index] of grips.entries()) {
            const crate = WAY.crates[i]!;
            expect(crossing[index + 1]?.action).toBe('lift');
            expect(crossing[index + 2]?.action).toBe('clear');
            expect(sample(index, 0).point[1]).toBeCloseTo(i ? WAY.crates[i - 1]!.top : 0);
            expect(sample(index, 1).point[1]).toBeLessThan(crate.top);
            for (const leg of [index, index + 1]) {
                for (let f = 1; f <= 30; f++) {
                    const body = sample(leg, f / 30).point;
                    expect(body[0] - .14).toBeGreaterThan(crate.x1);
                    const [x, y, z] = gripAt(body);
                    // Palm geometry in hunt.ts: 36 mm thick, centred 25 mm inside the lip.
                    expect(x).toBeCloseTo(crate.x1);
                    expect(y - .018).toBeCloseTo(crate.top);
                    for (const side of [-1, 1]) {
                        expect(z + side * .111 - .0295).toBeGreaterThan(WAY.cratesZ[0]!);
                        expect(z + side * .111 + .0295).toBeLessThan(WAY.cratesZ[1]!);
                    }
                }
            }
            for (let f = 0; f < 32; f++) {
                const [, y] = sample(index + 2, f / 32).point;
                expect(y).toBeGreaterThan(crate.top);
            }
            const [x, y] = sample(index + 2, 1).point;
            expect(y).toBeCloseTo(crate.top);
            expect(x - .14).toBeGreaterThan(crate.x0);
            expect(x + .14).toBeLessThan(crate.x1);
        }
        const [x, y] = hopperAt(duration).point;
        expect(x).toBeCloseTo(bankFoot, 4);
        expect(y).toBeCloseTo(WAY.bank.foot);
        expect(hopperAt(duration + 2).action).toBe('bank');
    });
});

describe('the open search', () => {
    it('directs the child via the bank and landing, and up the trellis to the remaining snag', async () => {
        const lesson = await openLesson(await openKeeper(memoryStore()));
        const bank = aimFor('pier', lesson.read(), yard);
        expect(bank[0]).toBeLessThan(bankFoot);
        const landing = aimFor('pier', lesson.read(), bank);
        expect(landing[0]).toBeGreaterThan(WAY.landing.x0);
        expect(landing[0]).toBeLessThan(WAY.landing.x1);
        expect(aimFor('pier', lesson.read(), landing)).toEqual(barrel);
        expect(aimFor('roof', lesson.read(), yard)).toEqual(trellis);
        expect(aimFor('roof', lesson.read(), spots[4]!)).toEqual(spots[4]);
        await lesson.find('crawler');
        expect(aimFor('roof', lesson.read(), spots[4]!)).toEqual(spots[5]);
        expect(waiting(lesson.read())).toEqual([]);
        expect(followers(lesson.read())).toEqual([4]);
        expect(atHome(yard)).toBe(true);
        for (const position of Object.values(spots)) expect(atHome(position)).toBe(false);
    });

    for (const first of sites) for (const second of sites.filter(site => site !== first)) {
        const third = sites.find(site => site !== first && site !== second)!;
        it('returns via ' + [first, second, third].join(' → ') + ' with one follower per find', async () => {
            const lesson = await openLesson(await openKeeper(memoryStore()));
            for (const site of [first, second, third]) {
                for (const id of groups[site]) await lesson.find(id);
                expect(collected(lesson.read(), site)).toBe(true);
                expect(waiting(lesson.read())).toEqual([site]);
                expect(followers(lesson.read())).toEqual(groups[site].map(id => crew.indexOf(id) + 1));
                await lesson.home(site);
                expect(waiting(lesson.read())).toEqual([]);
                expect(followers(lesson.read())).toEqual([]);
                expect(lesson.read().seats).toBe(3);
            }
        });
    }
});
