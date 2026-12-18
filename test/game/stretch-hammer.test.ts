import { expect, it } from 'vitest';
import { BELL_AT, HAMMER_PIVOT, hammerHead, hammerPose } from '../../src/game/stretch-hammer.ts';

it('rests at 110 until Listen ends, is at 90 by 0.76 s, and clicks at 70 degrees at 0.84 s', () => {
    expect(hammerPose('3.07', 'Listen', 0.68, 2)).toMatchObject({ degrees: 110, click: false });
    expect(hammerPose('3.07', 'Listen', 0.679, 2).degrees).toBe(110);
    expect(hammerPose('3.07', 'Listen', 0.76, 2).degrees).toBeCloseTo(90, 5);
    expect(hammerPose('3.07', 'Listen', 0.76, 2).click).toBe(false);
    const stop = hammerPose('3.07', 'Listen', 0.84, 2);
    expect(stop.degrees).toBeCloseTo(70, 5);
    expect(stop.click).toBe(true);
    expect(0.84).toBeLessThan(0.88);
    expect(hammerPose('3.07', 'Listen', 2, 2).degrees).toBe(70);
});

it('the Hammer beat before the line swings and clicks on its own', () => {
    expect(hammerPose('', 'Hammer', 0, 0)).toMatchObject({ degrees: 110, click: false });
    expect(hammerPose('', 'Hammer', 0, 0.08).degrees).toBeCloseTo(90, 5);
    expect(hammerPose('', 'Hammer', 0, 0.16)).toMatchObject({ degrees: 70, click: true });
    expect(hammerPose('', 'Free', 0, 1)).toMatchObject({ degrees: 110, click: false });
});

it('stops the head 12 cm under the bell rim and lifts it when the arm is raised', () => {
    const stopped = hammerHead(70);
    const headY = HAMMER_PIVOT[1] + stopped[1];
    const rimY = BELL_AT[1] - 0.35;
    expect(rimY - headY).toBeCloseTo(0.12, 5);
    const raised = hammerHead(110);
    expect(raised[1]).toBeGreaterThan(stopped[1]);
    const reach = (p: readonly number[]) => Math.hypot(p[0], p[2]);
    expect(reach(raised)).toBeLessThan(reach(stopped));
});
