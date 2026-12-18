import { expect, it } from 'vitest';
import { steadyCrouch } from '../../src/game/morning/windmill-parts.ts';

it('holds a gust squat through a beat reset, and lets a small sway and a smooth reach through', () => {
    const boy = {};
    let now = 0;
    for (let i = 0; i <= 10; i++) {
        const depth = 0.03 * i;
        expect(steadyCrouch(boy, depth, now)).toBeCloseTo(depth);
        now += 0.05;
    }
    expect(steadyCrouch(boy, 0, now)).toBeCloseTo(0.3);
    now += 0.1;
    expect(steadyCrouch(boy, 0.1, now)).toBeCloseTo(0.3);
    now += 0.1;
    expect(steadyCrouch(boy, 0.29, now)).toBeCloseTo(0.29);

    const dock = {};
    now = 0;
    for (let i = 0; i < 30; i++) {
        const depth = 0.044 * Math.abs(Math.sin(i));
        expect(steadyCrouch(dock, depth, now)).toBeCloseTo(depth);
        now += 1 / 60;
    }

    const reach = {};
    now = 0;
    for (let i = 0; i < 20; i++) {
        const depth = Math.max(0, 0.3 - i * 0.02);
        expect(steadyCrouch(reach, depth, now)).toBeCloseTo(depth);
        now += 1 / 60;
    }
});

it('lets the squat go once it has stayed down, or once the calls stop', () => {
    const end = {};
    steadyCrouch(end, 0.3, 0);
    expect(steadyCrouch(end, 0, 0.1)).toBeCloseTo(0.3);
    expect(steadyCrouch(end, 0, 0.9)).toBeCloseTo(0);

    const gap = {};
    steadyCrouch(gap, 0.3, 0);
    expect(steadyCrouch(gap, 0, 0.1)).toBeCloseTo(0.3);
    expect(steadyCrouch(gap, 0.05, 0.7)).toBeCloseTo(0.05);
});
