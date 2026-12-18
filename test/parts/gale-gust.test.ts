import { Entity } from 'playcanvas';
import { expect, it } from 'vitest';
import { group } from '../../src/game/morning/props.ts';
import { flight } from '../../src/parts/ferry/flight.ts';
import { createGale } from '../../src/parts/ferry/actors-gale.ts';

it('tips the ship when the gust hits and is level again once it has passed', () => {
    const peak = flight({ time: 0, gust: 0.48, reveal: -1, haven: -1, mill: -1, dock: -1 });
    expect(peak.roll).toBeGreaterThan(12);
    expect(peak.pitch).toBeGreaterThan(4);
    const gone = flight({ time: 0, gust: 6, reveal: -1, haven: -1, mill: -1, dock: -1 });
    expect(Math.abs(gone.roll)).toBeLessThan(1);
});

it('Gale leans into the wheel when the gust hits and stands straight once it has passed', () => {
    const root = new Entity();
    const pose = createGale(root, (parent, name, _kind, _coat, x, y, z) => group(parent, name, x, y, z));
    const jacket = root.findByName('Jacket')!;
    pose({ time: 1, dt: 0.016, position: [0, 2.1, 0], gust: 0.48 }, 0.2);
    expect(Math.abs(jacket.getLocalEulerAngles().z)).toBeGreaterThan(10);
    pose({ time: 4, dt: 0.016, position: [0, 2.1, 0], gust: 6 }, 0.2);
    expect(Math.abs(jacket.getLocalEulerAngles().z)).toBeLessThan(1);
});
