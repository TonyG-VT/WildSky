import { expect, it } from 'vitest';
import { dockParts, dockRails, PIER } from '../../engine-tests/greybox/src/layout.mjs';

function height(part: { faces: number[][][] }) {
    let min = Infinity, max = -Infinity;
    for (const face of part.faces) for (const p of face) {
        min = Math.min(min, p[1]);
        max = Math.max(max, p[1]);
    }
    return max - min;
}

it('closes the open end of the dock with a rail taller than a step', () => {
    const rails = dockRails();
    expect(rails.map(r => r.name)).toEqual(['dock.rail.end', 'dock.rail.south']);
    for (const rail of rails) expect(rail.max[1] - rail.min[1]).toBeGreaterThan(1);
    const end = rails[0];
    expect(end.min[0]).toBeGreaterThan(PIER.x1 - 0.2);
    expect(end.min[2]).toBe(PIER.z0);
    expect(end.max[2]).toBe(PIER.z1);
    const parts = dockParts();
    for (const name of ['dock.rail.end', 'dock.rail.south']) {
        const part = parts.find(p => p.name === name);
        expect(part, name).toBeDefined();
        if (!part) throw new Error(name);
        expect(part.tag).toBe('wall');
        expect(part.group).not.toBe('thin');
        expect(height(part)).toBeGreaterThan(1);
    }
    expect(parts.some(p => p.name === 'dock.kerb.end' || p.name === 'dock.kerb.south')).toBe(false);
});
