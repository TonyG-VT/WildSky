// The test page's scenarios: what Tassel is asked to do, frame by frame on the game clock, with fixed cameras (a hard
// cut between shots), and where its held point is measured. Every number here is the test's own staging (where the
// goals are, how the wind turns), not Tassel's behaviour, which is all in src/actors/tassel.
import type { Tassel } from '../../../../src/actors/tassel/index.ts';
import type { V3 } from '../../../../src/actors/tassel/core/vec.ts';

export interface Shot {
    /** From this game time (s) on. */
    readonly from: number;
    readonly pos: V3;
    readonly target: V3;
    readonly fov: number;
}

export interface Event {
    readonly at: number;
    readonly label: string;
    readonly run: (t: Tassel) => void;
}

export interface Window {
    /** A held point is measured from..to (s): its end section against the way to the goal. */
    readonly from: number;
    readonly to: number;
    readonly goal: V3;
    readonly label: string;
}

export interface Scenario {
    readonly name: string;
    readonly seconds: number;
    readonly seed: string;
    readonly turnRoot?: boolean;
    readonly start: V3;
    readonly wind: (t: number) => V3;
    readonly shots: readonly Shot[];
    readonly events: readonly Event[];
    readonly held: readonly Window[];
    /** Called every frame before Tassel's update (moving targets). */
    readonly each?: (t: Tassel, time: number) => void;
}

const deg = Math.PI / 180;

/** Streaming in a wind that turns and gusts, then a figure-of-eight flight in still air. */
const stream: Scenario = {
    name: 'stream',
    seconds: 24,
    seed: 'tassel-film-stream',
    start: [0, 0, 0],
    wind: (t) => {
        if (t >= 12) return [0, 0, 0];
        // the wind turns once round in 12 s; it swells and eases, and gusts at once (+1.2 m/s from 4.0 to 5.5 s
        // and from 8.5 to 9.5 s); never over 3 m/s, where the file's step limit holds
        const th = (2 * Math.PI * t) / 12 + Math.PI;
        const gust = (t >= 4 && t < 5.5) || (t >= 8.5 && t < 9.5) ? 1.2 : 0;
        const sp = 1.3 + 0.45 * Math.sin((2 * Math.PI * t) / 3.1) + gust;
        return [Math.sin(th) * sp, 0, Math.cos(th) * sp];
    },
    shots: [
        { from: 0, pos: [0.85, 0.42, 0.62], target: [0, -0.02, -0.12], fov: 40 },
        { from: 12, pos: [0.0, 1.0, 1.45], target: [0, -0.05, 0], fov: 45 }
    ],
    events: [
        { at: 0, label: 'streaming in a wind that turns once round', run: () => {} },
        { at: 4, label: 'a gust (+1.2 m/s at once)', run: () => {} },
        { at: 5.5, label: 'the gust drops at once', run: () => {} },
        { at: 8.5, label: 'a gust (+1.2 m/s at once)', run: () => {} },
        { at: 9.5, label: 'the gust drops at once', run: () => {} },
        { at: 12, label: 'still air: flying a figure-of-eight (the stand-in mover)', run: (t) => t.moveTo(eight) }
    ],
    held: []
};

/** The figure-of-eight's moving target (1.4 m wide, 0.7 m deep, one loop in 4.4 s: about 1 m/s); time comes from the page. */
let eightTime = 0;
export function setEightTime(t: number): void {
    eightTime = t;
}
function eight(): V3 {
    const tau = Math.max(0, eightTime - 12);
    const w = (2 * Math.PI) / 4.4;
    return [0.7 * Math.sin(w * tau), 0.06 * Math.sin(2 * w * tau), 0.7 * Math.sin(w * tau) * Math.cos(w * tau)];
}

const LEFT: V3 = [3, 0, 0.2];
const RIGHT: V3 = [-3, 0, 0.2];
const BEHIND: V3 = [0, 0, -3];
const UP: V3 = [0.5, 3, -0.6];
const DOWN: V3 = [0.6, -3, -0.5];
const BACK_LEFT: V3 = [2.2, 0, -2.2];
const RIGHT2: V3 = [-3, 0.4, 0.6];

/** Pointing left, right, behind, up and down, a new goal while pointing, and the release. */
const point: Scenario = {
    name: 'point',
    seconds: 22,
    seed: 'tassel-film-point',
    start: [0, 0, 0],
    wind: () => [0, 0, -1.2],
    shots: [{ from: 0, pos: [0.62, 0.38, 0.72], target: [0, 0.02, -0.08], fov: 42 }],
    events: [
        { at: 0, label: 'streaming in a light breeze', run: () => {} },
        { at: 1, label: 'pointing to Tassel\'s left', run: (t) => t.pointTail(LEFT) },
        { at: 4, label: 'pointing to its right', run: (t) => t.pointTail(RIGHT) },
        { at: 7, label: 'pointing behind', run: (t) => t.pointTail(BEHIND) },
        { at: 10, label: 'pointing up', run: (t) => t.pointTail(UP) },
        { at: 13, label: 'pointing down', run: (t) => t.pointTail(DOWN) },
        { at: 16, label: 'pointing behind-left', run: (t) => t.pointTail(BACK_LEFT) },
        { at: 16.3, label: 'a new goal while pointing: to its right', run: (t) => t.pointTail(RIGHT2) },
        { at: 19, label: 'released: back to streaming', run: (t) => t.releaseTail() }
    ],
    held: [
        { from: 2.5, to: 4, goal: LEFT, label: 'left' },
        { from: 5.5, to: 7, goal: RIGHT, label: 'right' },
        { from: 8.5, to: 10, goal: BEHIND, label: 'behind' },
        { from: 11.5, to: 13, goal: UP, label: 'up' },
        { from: 14.5, to: 16, goal: DOWN, label: 'down' },
        { from: 17.8, to: 19, goal: RIGHT2, label: 'the new goal, right' }
    ]
};

/** The same points seen from behind and above, where the play camera sits (left reads on the picture's left). */
const pointBehind: Scenario = {
    ...point,
    name: 'point-behind',
    shots: [{ from: 0, pos: [-0.3, 0.62, -0.95], target: [0, 0.02, -0.05], fov: 42 }]
};

/** Close up: blinks and darts, a look at the camera, then a target sweeping past the limit (the body turns). */
const EYE_CAM: V3 = [0, 0.035, 0.36];
let sweepTime = 0;
export function setSweepTime(t: number): void {
    sweepTime = t;
}
function sweep(): V3 {
    const tau = Math.max(0, sweepTime - 11);
    const ph = 45 * deg * Math.sin((2 * Math.PI * tau) / 6);
    const up = 0.25 * Math.sin((2 * Math.PI * tau) / 9);
    return [1.5 * Math.sin(ph), up, 1.5 * Math.cos(ph)];
}
const eyes: Scenario = {
    name: 'eyes',
    seconds: 20,
    seed: 'tassel-film-eyes',
    turnRoot: true,
    start: [0, 0, 0],
    wind: () => [0, 0, -0.8],
    shots: [{ from: 0, pos: EYE_CAM, target: [0, -0.004, 0.02], fov: 36 }],
    events: [
        { at: 0, label: 'between asks: blinks and small darts', run: () => {} },
        { at: 9, label: 'looking at the camera', run: (t) => t.lookAt(EYE_CAM) },
        { at: 11, label: 'following a target sweeping 45 deg either side (past the 13 deg limit: the body turns)', run: (t) => t.lookAt(sweep) },
        { at: 19, label: 'back to resting with darts', run: (t) => t.lookAt(null) }
    ],
    held: []
};

/** The help: the flick, a goal ahead (eyes and a dart), a goal behind (the tail), the wiggle. */
const SHOULDER: V3 = [0, 0, 0];
const AHEAD: V3 = [0.5, 0.1, 6];
const GOAL_BEHIND: V3 = [-2.5, 0.4, -4.5];
const VIEW: V3 = [0, 0, 1];
const help: Scenario = {
    name: 'help',
    seconds: 20,
    seed: 'tassel-film-help',
    start: SHOULDER,
    wind: () => [0.49, 0, -0.87],
    shots: [{ from: 0, pos: [-0.8, 0.85, 0.65], target: [0, -0.03, 0.02], fov: 40 }],
    events: [
        { at: 0, label: 'beside the shoulder, tail in a breeze from the front-left', run: () => {} },
        { at: 1, label: 'the flick (help is here)', run: (t) => t.flick() },
        { at: 4, label: 'a goal ahead: eyes to it, a 0.25 m dart, tail streaming', run: (t) => t.showTheWay(AHEAD, { viewDir: VIEW, aheadWithinDeg: 30, dartMetres: 0.25 }) },
        { at: 7, label: 'back beside the shoulder', run: (t) => { t.lookAt(null); t.moveTo(SHOULDER); } },
        { at: 9, label: 'a goal behind (and to the right): the tail points', run: (t) => t.showTheWay(GOAL_BEHIND, { viewDir: VIEW, aheadWithinDeg: 30, dartMetres: 0.25 }) },
        { at: 13, label: 'released', run: (t) => t.releaseTail() },
        { at: 15, label: 'the happy wiggle', run: (t) => t.wiggle() }
    ],
    held: [{ from: 10.5, to: 13, goal: GOAL_BEHIND, label: 'behind' }]
};

export const SCENARIOS: Record<string, Scenario> = { stream, point, eyes, help, 'point-behind': pointBehind };
