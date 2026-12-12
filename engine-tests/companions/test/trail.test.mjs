import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { StubWorld } from '../src/stub-world.mjs';

test('trail pursuit starts from the delayed child and keeps child clearance', () => {
    const flock = new GearlingFlock({ world: new StubWorld(), count: 1, steps: 'skills', ladders: 'wait' });
    flock.trail.points = Array.from({ length: 11 }, (_, i) => ({ pos: [0, 0, i], yaw: 0 }));
    const point = flock.trailPoint({ controller: {} }, { pos: [0, 0, 4] });
    assert.ok(Math.abs(point[2] - 3.29) < 1e-9, `chose ${point}`);
});

test('trail pursuit falls back to the delayed child when no trail exists', () => {
    const flock = new GearlingFlock({ world: new StubWorld(), count: 1, steps: 'skills', ladders: 'wait' });
    assert.deepEqual(flock.trailPoint({ controller: {} }, { pos: [1, 2, 3] }), [1, 2, 3]);
});
