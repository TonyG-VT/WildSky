import { describe, expect, it } from 'vitest';
import { sunsetGroundMap } from '../../engine-tests/greybox/page/sunset-ground.ts';

describe('the sunset line on the rebuilt terrain', () => {
    it('follows the upper ground across seams, with negative heights and a level border over the sea', () => {
        const { rect, heights } = sunsetGroundMap([
            { positions: [-2, -3, -2, 2, -3, -2, 2, 1, 2, -2, 1, 2], indices: [0, 1, 2, 3, 2, 0] },
            { positions: [0, 2, 0, 2, 2, 0, 0, 2, 2], indices: [0, 1, 2] }
        ]);
        expect(rect).toEqual({ x0: -3, z0: -3, sizeX: 6, sizeZ: 6 });
        const sample = (x: number, z: number) => heights[(z - rect.z0) * rect.sizeX + x - rect.x0];
        expect(sample(-2, -2)).toBe(-2.5);
        expect(sample(0, 0)).toBe(2);
        expect(sample(1, 1)).toBe(0.5);
        expect(sample(-3, 0)).toBe(0);
        expect(sample(1, 2)).toBe(0);
    });
});
