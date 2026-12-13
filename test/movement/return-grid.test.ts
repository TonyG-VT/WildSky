import { expect, it } from 'vitest';
import { onRoute, packLevels } from '../../src/game/morning/return-grid.mjs';

it('keeps a deck and its lower path separate from an isolated shelf in the same column', () => {
    const grid = packLevels([
        { i: 322, j: 265, y: 4.17, back: true },
        { i: 322, j: 265, y: 0, back: false },
        { i: 322, j: 265, y: -2.65, back: true },
    ]);
    const matched = (y: number) => onRoute(grid, [0, y, 0.2], 0.6, 0.31);
    expect(matched(4.17)).toBe(true);
    expect(matched(0)).toBe(false);
    expect(matched(-2.65)).toBe(true);
    expect(onRoute(grid, [1, 4.17, 0.2], 0.6, 0.31)).toBe(false);
});
