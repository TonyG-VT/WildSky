import { expect, it } from 'vitest';
import { feetDown, figureGait, newLandings } from '../../src/game/morning/figure-steps.ts';
import { footDown, movementState, noteBoy, noteMovers } from '../../src/game/morning/movement-report.ts';

function hips() {
    const angles: number[][] = [];
    return {
        angles,
        list: [0, 1].map(() => ({
            setLocalEulerAngles(x: number, y: number, z: number) { angles.push([x, y, z]); },
        })),
    };
}

it('swings a figures legs while a scene moves them, and puts both feet down when they stop', () => {
    const step = figureGait();
    const who = {};
    const standing = hips();
    const still = step(who, { x: 0, z: 0 }, standing.list);
    expect(still.moving).toBe(false);
    expect(still.swing).toBe(0);
    expect(standing.angles.at(-1)).toEqual([0, 0, 0]);

    const walking = hips();
    const moved = step(who, { x: 0.4, z: 0 }, walking.list);
    expect(moved.moving).toBe(true);
    expect(Math.abs(moved.swing)).toBeGreaterThan(1);
    expect(walking.angles[0][0]).toBeCloseTo(moved.swing);
    expect(walking.angles[1][0]).toBeCloseTo(-moved.swing);

    const home = hips();
    const stopped = step(who, { x: 0.4, z: 0 }, home.list);
    expect(stopped.moving).toBe(false);
    expect(stopped.swing).toBe(0);
    expect(home.angles[0]).toEqual([0, 0, 0]);
    expect(home.angles[1]).toEqual([0, 0, 0]);
    const both = feetDown(false, 0);
    const leftUp = feetDown(true, 10);
    expect(newLandings(both, leftUp, true, false)).toBe(0);
    expect(newLandings(leftUp, feetDown(true, -10), true, false)).toBe(1);
    expect(newLandings(leftUp, both, true, true)).toBe(0);
});

it('publishes a movement reading that play does not share with the caller', () => {
    noteBoy({
        id: 'Skywright', clip: 'walk', rate: 1, footDown: 'left',
        feet: [{ down: true, slideM: 0 }, { down: false, slideM: 0 }],
    }, { standsOn: { name: 'deck', height: 1.2 }, blocked: null, purposefulAir: false, rescue: null });
    noteMovers([{
        id: 'Rafi', clip: 'walk', rate: 1, footDown: footDown([{ down: true }, { down: true }]),
        feet: [{ down: true, slideM: 0 }, { down: true, slideM: 0 }],
    }]);
    const reading = movementState();
    reading.boy!.clip = 'run';
    reading.standsOn!.height = 0;
    expect(movementState().boy?.clip).toBe('walk');
    expect(movementState().standsOn?.height).toBe(1.2);
    expect(movementState().movers[0]?.id).toBe('Rafi');
    expect(movementState().movers[0]?.footDown).toBe('both');
});
