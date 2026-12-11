// Round 4 camera checks. Each one fails on 8d03f64 and passes on this head.
import { expect, it } from 'vitest';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';

const stub = { sweepSphere: () => ({ hit: false }), ray: () => ({ hit: false }) };

// The whole-visit climb, frame 21163. The crown sits at y=0.0498, a hair under
// the frame line. On 8d03f64 the search is not monotonic, so it throws the aim
// 0.66 m onto the child and the hips jump across the picture. A crown that is
// clearly outside the frame still slides back.
it('does not throw the aim when the crown is a hair outside on the climb', () => {
    const camera = new ViewCamera(stub);
    const eye = [-83.47314493923479, 17.61991665749779, -63.59960646981297];
    const look = [-83.37550448482835, 17.035829808625287, -62.252744954059125];
    const feet = [-82.64103355518095, 16.202185727093966, -62.25027490717929];
    const kept = camera.keepHead(eye, look, feet);
    const shift = Math.hypot(kept[0] - look[0], kept[2] - look[2]);
    expect(shift).toBeLessThan(0.05);

    const high = new ViewCamera(stub);
    const rescued = high.keepHead([-1.2, 1.9, -0.9], [-0.7, 0.9, 0], [0, 0, 0]);
    const rescuedShift = Math.hypot(rescued[0] + 0.7, rescued[2]);
    expect(rescuedShift).toBeGreaterThan(0.12);
});
