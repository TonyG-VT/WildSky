import type { Entity } from 'playcanvas';
import { BOARD_MARKS } from '../../engine-tests/greybox/src/ferry.mjs';
import type { Point3 } from '../core/child-pose.ts';
import { smooth } from '../core/sky/vec.ts';
import { plantAndReach } from './morning/windmill-parts.ts';

// World 05/2 and 12/8 show the brass at rest in his right palm at 0.10 s.
// The existing cord starts moving at 0.12 s. Wait there for handOnCord
// even when the approach or the turn takes longer than the reach.
const gripTime = .10;
export function hornPullTime(seconds: number, reaching: boolean) {
    return reaching ? Math.min(gripTime, seconds) : seconds;
}

// Solve after the walking pose and the horn have both moved with the ferry.
export function hornGrip(boy: Entity, knob: Entity, pull: number, holding: boolean) {
    const grip = holding ? 1 : smooth(pull / gripTime) * (1 - smooth((pull - 1.11) / .44));
    if (grip > 0) plantAndReach(boy, 'R', knob.getPosition(), 0, grip);
}

// 12 help.1.42. From the helm this is the 54° reply in horn.png.
// On the main deck, turn to the same knob from where he is standing.
export function hornReplyYaw(at: Point3) {
    const [x,,z] = BOARD_MARKS['horn.pull'];
    return Math.round(Math.atan2(x - at[0], z - at[2]) * 180 / Math.PI);
}
