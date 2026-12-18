import { expect, it } from 'vitest';
import { GraphNode } from 'playcanvas';
import { jumpTiming, landingBlend } from '../../src/game/morning/child-clip.ts';

it('blends from the airborne skeleton and finishes on time across a gait change', () => {
    const root = new GraphNode('rig'), arm = new GraphNode('arm');
    root.addChild(arm);
    arm.setLocalPosition(0, 0.6, 0);
    arm.setLocalEulerAngles(0, 0, 70);
    const blend = landingBlend(root);
    blend.start();
    // The first contact still has horizontal velocity. The next fixed tick
    // sees the stop. The second target does not restart the landing clock.
    for (let frame = 1; frame <= 12; frame++) {
        const y = frame === 1 ? 0.3 : 0.2;
        const z = frame === 1 ? 20 : 10;
        arm.setLocalPosition(0, y, 0);
        arm.setLocalEulerAngles(0, 0, z);
        blend.apply(1 / 60);
        const t = Math.min(1, frame / (60 * 0.175)), w = t * t * (3 - 2 * t);
        expect(arm.getLocalPosition().y).toBeCloseTo(0.6 + (y - 0.6) * w, 5);
        expect(arm.getLocalEulerAngles().z).toBeCloseTo(70 + (z - 70) * w, 4);
    }
});

it('loads before rising, takes off earlier at speed and unfolds before touchdown', () => {
    const hop = jumpTiming(.08, 0), leap = jumpTiming(.08, 3.5);
    expect(hop.loading).toBe(true);
    expect(hop.dip).toBeGreaterThan(.85);
    expect(hop.spring).toBe(0);
    expect(leap.loading).toBe(false);
    expect(leap.spring).toBeGreaterThan(0);
    for (const speed of [0, 1.8, 3.5]) {
        expect(jumpTiming(.5, speed)).toMatchObject({ dip: 0, tuck: 1, spring: 1 });
        expect(jumpTiming(1, speed)).toMatchObject({ dip: 0, tuck: 0, spring: 1 });
    }
});
