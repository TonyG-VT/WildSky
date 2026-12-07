// The sky follows the world grey box's layout (art/3d/greybox/layout.json, written by engine-tests/greybox/tools/
// build.mjs): Highwind Haven's middle, size and depth; where the windmill's water goes over the rim and the way it
// falls; the sky-ferry's route in to its berth. The sky keeps its own copies of those numbers (src/core/sky/
// layout.ts), so this fails the moment either side moves without the other.
import { describe, expect, it } from 'vitest';
import layout from '../../art/3d/greybox/layout.json';
import { CLOUD_SEA } from '../../src/core/sky/cloud-sea.ts';
import { FALL, FERRY_ROUTE, HAVEN } from '../../src/core/sky/layout.ts';

/** One centimetre: the sky's copies are rounded to the millimetre. */
const CM = 0.01;
const near = (a: readonly number[], b: readonly number[], tol = CM): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);

describe('the sky follows the world grey box\'s layout.json', () => {
    it('Highwind Haven: its middle is the middle of the island the grey box built, its size and depth the same', () => {
        const box = layout.places.island;
        const middle = [(box.lo[0]! + box.hi[0]!) / 2, layout.sizes.island.town_y, (box.lo[2]! + box.hi[2]!) / 2];
        expect(near(HAVEN.at, middle), `HAVEN.at ${JSON.stringify(HAVEN.at)} vs the island's middle ${JSON.stringify(middle)}`).toBe(true);
        expect(HAVEN.across).toBe(layout.sizes.island.across_m);
        expect(HAVEN.depth).toBe(layout.sizes.island.town_y - layout.sizes.island.underside_tip_y);
    });

    it('the fall: its water leaves the rim where the grey box\'s channel crosses it, and meets the clouds on the line it falls along', () => {
        const fall = layout.sizes.fall;
        expect(near(FALL.rim, fall.rim), `FALL.rim ${JSON.stringify(FALL.rim)} vs layout.json ${JSON.stringify(fall.rim)}`).toBe(true);
        // the grey box's fall: out from the rim by out0 + out1 * sqrt(depth / drop), along the channel's last direction
        const out = fall.out0 + fall.out1 * Math.sqrt((fall.rim[1]! - CLOUD_SEA.level) / fall.drop);
        const sea = [fall.rim[0]! + fall.dir[0]! * out, CLOUD_SEA.level, fall.rim[2]! + fall.dir[1]! * out];
        expect(near(FALL.sea, sea), `FALL.sea ${JSON.stringify(FALL.sea)} vs the fall's line at the clouds ${JSON.stringify(sea)}`).toBe(true);
    });

    it('the fall leaves the island at its edge, on the north side (the outline the grey box built, within 2 m)', () => {
        const pts = layout.sizes.island.outline.map((p) => [p[0]!, p[1]!] as const);
        let nearest = Infinity;
        for (let i = 0; i < pts.length; i++) {
            const [ax, az] = pts[i]!, [bx, bz] = pts[(i + 1) % pts.length]!;
            const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
            const t = Math.max(0, Math.min(1, ((FALL.rim[0] - ax) * dx + (FALL.rim[2] - az) * dz) / l2));
            nearest = Math.min(nearest, Math.hypot(FALL.rim[0] - (ax + dx * t), FALL.rim[2] - (az + dz * t)));
        }
        expect(nearest).toBeLessThanOrEqual(2);
        expect(FALL.rim[2]).toBeLessThan(HAVEN.at[2] - HAVEN.across / 4);
    });

    it('the sky-ferry\'s route is the grey box\'s, ending at its berth', () => {
        expect(FERRY_ROUTE.map((p) => [...p])).toEqual(layout.route.control);
        expect([...FERRY_ROUTE[FERRY_ROUTE.length - 1]!]).toEqual(layout.route.berth.pos);
    });
});
