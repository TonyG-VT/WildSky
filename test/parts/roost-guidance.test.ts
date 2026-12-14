import { describe, expect, it } from 'vitest';
import type { LessonState } from '../../src/parts/roost/lesson.ts';
import { flightPoint, neutralTake, nextObject } from '../../src/parts/roost/guidance.ts';
import { line } from '../../src/parts/roost/lines.ts';
import { magnifiedRack } from '../../src/parts/roost/controls.ts';

const state: LessonState = { board:5, seats:6, touches:[], finds:[], yard:[], excess:false,
    pending:null, help:[], misses:0, bellRung:false, easier:false, specific:null };

describe('Tassel at the roost', () => {
    it.each([768,800,960,1024,1366])('keeps all ten choices and the pull separate at %i px', width => {
        const ids = [...Array.from({length:10}, (_,i) => 'bell.' + (i+1)), 'pull'];
        const buttons = ids.map(id => magnifiedRack(width, width * .125, 250, id));
        for (const [i, { x, y, size }] of buttons.entries()) {
            expect(size).toBeGreaterThanOrEqual(44);
            expect(x - size/2).toBeGreaterThan(0);
            expect(x + size/2).toBeLessThan(width * .39);
            for (const other of buttons.slice(i+1)) {
                expect(Math.hypot(x-other.x,y-other.y)).toBeGreaterThan(size);
            }
        }
    });
    it('points once per object including the cover, with the watchers excluded', () => {
        const next = (touches:number[]) => nextObject('pair',{...state,touches},[],[]);
        expect(next([])).toBe('pad.0');
        expect(next([0])).toBe('pad.6');
        expect(next([0,6,8])).toBe('pad.7');
        expect(next([0,6,7,8])).toBe('');
        expect(nextObject('last',{...state,seats:8,touches:[0,6,7,8,9]},[],[])).toBe('pad.10');
    });
    it('can show where to count without selecting a bell', () => {
        expect(nextObject('first',state,[],[])).toBe('');
        expect(nextObject('hopper',state,[],[])).toBe('board');
        expect(nextObject('hopper',state,[0],[])).toBe('pad.6');
        expect(nextObject('count',{...state,touches:[3,1]},[],[])).toBe('pad.2');
        expect(nextObject('recount',state,[],[1,2,4,5])).toBe('pad.3');
    });
    it('flies to the nearest unoccupied pad and stops at ten', () => {
        const point = (key: string | number): [number,number,number] => [Number(String(key).split('.')[1]),1,0];
        expect(flightPoint({point},'empty',state,[3,0,0])).toEqual([7,1,0]);
        expect(flightPoint({point},'empty',{...state,seats:10},[3,0,0])).toBeUndefined();
    });
    it('describes a low pull without guessing why the child chose it', () => {
        const takes = Array.from({length:8},(_,i) => line('4.40',undefined,neutralTake(i)).words);
        expect(new Set(takes).size).toBe(4);
        for (const words of takes) expect(words).not.toMatch(/home|already|full/);
    });
});
