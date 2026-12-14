import { describe, expect, it, vi } from 'vitest';
import type { WalkFrame } from '../../src/game/morning/island-walk.mjs';
import type { MillHost } from '../../src/parts/mill-1/host.ts';
import { newMill, type MillState } from '../../src/parts/mill-1/lesson.ts';
import { movement, station, type Stand, type WorkPose } from '../../src/parts/mill-1/travel.ts';

// FIX3 reach table, views 45–50 for the left glove, 08 and 52 for the right.
const handle: Stand = [-94.187,18,-48.7835,-90];
const timber: Stand = [-94.187,18,-49.0265,-90];
const landing: Stand = [-92.6,18,-47.13,180];

function follow(start: Stand, state: MillState) {
    const restoreWalk = vi.fn();
    const path = movement({restoreWalk} as unknown as MillHost, start, () => {});
    path.follow(state);
    const frames = [];
    for (let i = 0; path.busy() && i < 1200; i++) {
        const { child } = path.step(1/60, {} as WalkFrame, false);
        frames.push({ here:path.here(), work:path.work(), velocity:child.velocity });
    }
    expect(path.busy()).toBe(false);
    const [x,y,z,yaw] = station(state);
    expect(path.here()).toEqual([x,y,z,yaw]);
    expect(restoreWalk).toHaveBeenCalledExactlyOnceWith([x,y,z],yaw);
    return frames;
}

describe('03 timber carrier', () => {
    it.each([
        ['raise', false], ['insert', true], ['return', false], ['return', true],
    ] as const)('uses both grips for %s (bar %s), with the boy outside the cage', (phase, bar) => {
        const state = { ...newMill(41), phase, cargo:true, level:2, bar, job:bar ? 1 : 0 };
        const start = phase === 'return' ? station({...state, phase:bar ? 'inspect' : 'unfasten'}) : landing;
        const frames = follow(start, state);
        const first = frames.findIndex(f => f.work?.progress);
        expect(first).toBeGreaterThan(0);
        expect(frames.slice(0, first).every(f => f.work?.action === 'pullCarrier' && f.work.progress === 0)).toBe(true);
        expect(frames.every(f => f.here[0] >= handle[0] && f.here[1] === 18)).toBe(true);

        let cursor = first;
        function hold(action: WorkPose['action'], at: Stand, ticks: number) {
            const stop = frames.slice(cursor, cursor + ticks);
            expect(stop).toHaveLength(ticks);
            expect(stop.every(f => f.work?.action === action && f.velocity.every(v => v === 0))).toBe(true);
            expect(stop.every(f => f.here.every((v, i) => v === at[i]))).toBe(true);
            expect(stop[0].work!.progress).toBeCloseTo(1/ticks, 10);
            expect(stop.at(-2)!.work!.progress).toBeCloseTo(1 - 1/ticks, 10);
            expect(stop.at(-1)!.work!.progress).toBe(1);
            cursor += ticks;
        }
        function sidestep(last: WorkPose['action'], destination: Stand) {
            const start = cursor;
            const sign = Math.sign(destination[2] - frames[cursor - 1].here[2]);
            while (frames[cursor]?.work?.action === last) {
                const { here, work } = frames[cursor];
                expect(here[0]).toBe(handle[0]);
                expect(here[3]).toBe(-90);
                expect(sign * (here[2] - frames[cursor - 1].here[2])).toBeGreaterThan(0);
                expect(work!.progress).toBe(1);
                cursor++;
            }
            expect(cursor - start).toBeGreaterThan(1);
            expect(frames[cursor - 1].here).toEqual(destination);
        }
        hold('pullCarrier', handle, 147);
        sidestep('pullCarrier', timber);
        hold('unload', timber, 129);
        sidestep('unload', handle);
        hold('parkCarrier', handle, 147);
        expect(cursor).toBeLessThan(frames.length);
        expect(frames.slice(cursor).every(f => f.work?.action === 'parkCarrier' && f.work.progress === 1)).toBe(true);
    });

    it('leaves the timber in reach after a grip slip without another carrier trip', () => {
        const state = { ...newMill(41), phase:'raise' as const, level:2, cargo:true, slip:true, choice:0 };
        const frames = follow(station({...state,phase:'swing'}), state);
        expect(frames.every(f => f.work === undefined)).toBe(true);
    });
});
