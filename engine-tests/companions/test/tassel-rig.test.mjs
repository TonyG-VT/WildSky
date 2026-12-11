import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TasselFlight } from '../../../src/companions/tassel.mjs';
import { STEP, distance, dot, unit } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';
import { readGlb, rigOf } from '../../standins/tassel/node/glb.ts';

const file = process.env.AW_TASSEL_GLB ?? '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/tassel/tassel.glb';
const available = fs.existsSync(file);

test('Tassel uses its real tail rig with own velocity and wind', { skip: !available && `Set AW_TASSEL_GLB to a readable tassel.glb` }, () => {
    const rig = rigOf(readGlb(file));
    const flight = new TasselFlight({ world: new StubWorld(), rig, settings: { perchEnabled: false } });
    let previous = [0, 0, 0], checked = 0, worstAlignment = -1;
    const wind = [0.35, 0, -0.2];
    for (let frame = 0; frame <= 360; frame++) {
        const speed = frame >= 60 ? 3.5 : 0;
        const pos = frame ? [0, 0, previous[2] + speed * STEP] : [0, 0, 0];
        const child = { t: frame * STEP, pos, vel: [0, 0, speed], yaw: 0, grounded: true, onStairs: false, jumping: false, carrying: false };
        const out = flight.step(child, null, { wind });
        assert.equal(out.tail.rotations.length, 20);
        for (const q of out.tail.rotations) assert.ok(q.every(Number.isFinite));
        assert.ok(Math.abs(out.float.bob) <= 0.006 + 1e-12);
        const expectedAir = wind.map((v, k) => v - out.vel[k]);
        assert.ok(distance(out.tail.airWorld, expectedAir) < 1e-10);
        if (frame >= 240 && out.speed > 1) {
            const alignment = dot(unit(out.vel), unit([out.tail.tip[0] - out.pos[0], out.tail.tip[1] - out.pos[1], out.tail.tip[2] - out.pos[2]]));
            worstAlignment = Math.max(worstAlignment, alignment);
            checked++;
        }
        previous = pos;
    }
    assert.ok(checked > 60);
    assert.ok(worstAlignment < 0, `tail alignment ${worstAlignment}`);
});
