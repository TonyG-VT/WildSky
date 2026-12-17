import { AppBase, AppOptions, NullGraphicsDevice } from 'playcanvas';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import blocking from '../../content/story/blocking.json';
import { BOARD_MARKS } from '../../engine-tests/greybox/src/ferry.mjs';
import type { Point3 } from '../../src/core/child-pose.ts';
import { group } from '../../src/game/morning/props.ts';
import { hornGrip, hornPullTime, hornReplyYaw } from '../../src/game/stretch-horn.ts';
// Keep the same JS/tuple boundary as staging.test.ts.
const { hornDrop } = await vi.importActual<{
    hornDrop(pull: number, roughHorn?: boolean): number
}>('../../src/parts/ferry/actors.ts');

let app: AppBase;
beforeEach(() => {
    const device = new NullGraphicsDevice();
    app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    app.init(options);
});
afterEach(() => app.destroy());

it('holds the brass still until handOnCord, keeping the old deck unchanged', () => {
    const [, y] = BOARD_MARKS['horn.pull'];
    expect(y + hornDrop(-1)).toBeCloseTo(1.23);
    for (const t of [-1, 0, .1, .4, 1.7])
        expect(y + hornDrop(hornPullTime(t, true), true)).toBeCloseTo(1.03, 5);
    expect(hornDrop(hornPullTime(.75, false), true)).toBeCloseTo(-.386, 3);
    expect(y + hornDrop(1.11, true)).toBeCloseTo(1.03, 5);
});

it('looks down to the knob from either position during the reply to 1.42', () => {
    const help = blocking['ferry.horn'].help['1.42'];
    expect(hornReplyYaw(help.marks.child.position as Point3)).toBe(54);
    expect(hornReplyYaw(help.alt.deck.marks.child.position as Point3)).toBe(27);
});

const early = blocking['ferry.early-horn'].marks;
const later = blocking['ferry.horn'].marks;
it.each([early.Pull1, early.Blow1, early.Pull2, early.Pull3, later.Pull, later.Blow].map(
    ({ child }, i) => [child, [.1, .75, .1, .1, .1, .75][i]] as const
))('plants the right palm without moving either foot, case %#', (mark, seconds) => {
    const deck = group(app.root, 'Ferry', 30, 2, 10);
    deck.setEulerAngles(.3, -90, .9);
    const boy = group(deck, 'Skywright', ...mark.position as Point3);
    boy.setLocalEulerAngles(0, mark.yaw, 0);
    // Idle Skywright joint positions from the existing mill arm test, metres.
    const hip = group(boy, 'Hip', .036, .594, -.007);
    const waist = group(hip, 'Waist', -.001, .051, -.002);
    const arm = group(waist, 'R_Upperarm', -.087, .192, -.031);
    const fore = group(arm, 'R_Forearm', -.073, -.121, -.013);
    const palm = group(fore, 'R_PalmSocket', -.056, -.137, .048);
    const feet = ['L', 'R'].map((side, i) => {
        const leg = group(hip, side + '_Thigh', i ? -.09 : .09, 0, 0);
        const knee = group(leg, side + '_Shin', 0, -.25, .055);
        const foot = group(knee, side + '_Foot', 0, -.26, -.055);
        return { foot, old: foot.getPosition().clone() };
    });
    const [x, y, z] = BOARD_MARKS['horn.pull'];
    const knob = group(deck, 'horn.pull', x, y + hornDrop(seconds, true), z);
    hornGrip(boy, knob, seconds, false);
    expect(palm.getPosition().distance(knob.getPosition())).toBeLessThan(.001);
    for (const { foot, old } of feet) expect(foot.getPosition().distance(old)).toBeLessThan(.0001);
});
