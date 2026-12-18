import { expect, it } from 'vitest';
import { viewWithRescue } from '../../src/game/rescue-view.ts';

it('puts the picture on the safe eye in the same frame he is put back', () => {
    const fallen = { eye: [34.5, -15.97, 18] as [number, number, number], aim: [7.9, -12, 6.4] as [number, number, number], fov: 50 };
    const safe = { eye: [1.2, 2.4, 1.8] as [number, number, number], aim: [2.6, 1.1, -0.4] as [number, number, number], fov: 55 };
    const held = viewWithRescue(fallen, safe, null);
    expect(held).toBe(fallen);
    const back = viewWithRescue(fallen, safe, 'return-to-footing');
    expect(back.eye).toEqual([1.2, 2.4, 1.8]);
    expect(back.aim).toEqual([2.6, 1.1, -0.4]);
    expect(back.fov).toBe(55);
    expect(back.eye).not.toBe(safe.eye);
    safe.eye[1] = -15;
    expect(back.eye[1]).toBe(2.4);
});
