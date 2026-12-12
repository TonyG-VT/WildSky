import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRejoinSpot } from '../../../src/companions/visibility.mjs';

test('a rejoin landing rejects distant ground and reserved companion space', () => {
    const world = {
        groundAt: (x, z) => ({
            y: Math.abs(x) < 1e-9 && Math.abs(z + 2) < 1e-9 ? 1 : 0,
            normal: [0, 1, 0], id: 0, frame: null,
        }),
        sphereClear: () => true,
    };
    const point = findRejoinSpot({
        world,
        child: [0, 0, 0],
        camera: { seen: () => false },
        radius: 0.4,
        reaches: [2],
        ways: 4,
        lift: 0.25,
        maxSlopeDeg: 35,
        maxDrop: 0.3,
        reserved: [{ pos: [2, 0, 0], gap: 0.6 }],
        middle: { x: 0, z: 1 },
    });
    assert.ok(point);
    assert.ok(Math.abs(point[0] + 2) < 1e-9, `landed at ${point}`);
    assert.ok(Math.abs(point[1]) < 1e-9);
    assert.ok(Math.abs(point[2]) < 1e-9);
});
