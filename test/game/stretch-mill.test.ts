import { expect, it } from 'vitest';
import { millSwing } from '../../src/game/stretch-mill.ts';

it('barely moves until Kick or the wobble line, then the blades swing wide', () => {
    const quiet = Math.abs(millSwing(1.2, -1, false));
    const loud = Math.abs(millSwing(1.2, -1, true));
    expect(quiet).toBeLessThan(1.6);
    expect(loud).toBeGreaterThan(4);
    const jerk = millSwing(0, 0.2, true);
    expect(Math.abs(jerk)).toBeGreaterThan(Math.abs(millSwing(0, -1, true)) + 3);
});
