import type { Point3 } from '../../core/child-pose.ts';
import type { Shell } from '../../game/shell.ts';
import { ease } from './stage-crew.ts';
import { hopperAt } from './trail.ts';

type Frame = { eye: Point3; aim: Point3; lens: number };
const frames: Record<string, Frame> = {
    // In the shared view the west plate centres need more than 3.2% of the
    // screen width between them, with room for the child at the first plate.
    wide: {eye: [-.38, 4.61, 12.2], aim: [-.28, .94, .06], lens: 27.7},
    count: {eye: [-.9, 2.54, 5.2], aim: [-.88, .85, -.18], lens: 36},
    rack: {eye: [-4.19, 1.54, 3.45], aim: [-4.18, .75, .24], lens: 36},
    board: {eye: [2.86, 1.62, 3.86], aim: [3.03, .92, .22], lens: 39},
    pair: {eye: [1.11, 3.99, 8.7], aim: [1.11, .8, -.12], lens: 32},
    // Look down the stowed guide during the greetings and keep that line
    // through the move into recount. The outer edge of each seat stays clear.
    greetings: {eye: [.956, 4.61, 12.2], aim: [0, .94, .06], lens: 27.7},
    whole: {eye: [.956, 3.25, 5.96], aim: [0, .85, -.16], lens: 36},
    drawing: {eye: [3.13, 1.31, 2.56], aim: [3.23, .89, .3], lens: 36},
    // See the hollow lip from the open side of the left hand.
    loan: {eye: [1.38, .93, 1.15], aim: [1.78, .936, .05], lens: 24},
    // Look across the child's shoulder at both snags and follow the east push
    // from the south, as in surveyed shots 08–09 and 12–13.
    roof: {eye: [-21.881, 10.05, .04], aim: [-21.881, 3.911, -2.435], lens: 33},
    pier: {eye: [25.75, 6.05, 16.49], aim: [26.81, 1.56, 13], lens: 31},
    grass: {eye: [.15, 6.8, -12.2], aim: [0, .35, -19.38], lens: 45}
};
const mix = (a: Point3, b: Point3, t: number) => a.map((x,i) => x + (b[i] - x) * t) as Point3;
function crossingView(time: number): Frame {
    // See the end of the barrel push. Follow the ground profile, leaving the
    // hopper free to rise and fall in frame over the gap and the three grips.
    const x = (hopperAt(time - .36).point[0] + 2 * hopperAt(time).point[0] + hopperAt(time + .36).point[0]) / 4;
    const height = .4 + 1.03 * ease((x - 22.55) / 2.55)
        + 1.8 * ease((16.4 - x) / 3.65) * ease((x - 6.77) / 3.53);
    // Over the gap stay low to show the arc. Rise past the retaining wall
    // before the first grip, looking back from the open side of each step.
    const walls = ease((19.5 - x) / 2.2);
    const k = ease((time - .62) / .8);
    return {
        eye: mix(frames.pier.eye, [x + .68, height + 2.42 + 1.38 * walls, 16.8 - 1.5 * walls], k),
        aim: mix(frames.pier.aim, [x - .54, height - .1, 13], k),
        lens: frames.pier.lens + (40 - frames.pier.lens) * k
    };
}
export function cameraViews(shell: Shell) {
    const eye = shell.stage.camera;
    let shown: Frame | undefined, source: Frame | undefined, last = '', elapsed = 0;
    function tick(shot: string, dt: number, time: number) {
        let frame = frames[shot];
        if (!frame && shot !== 'spring') {
            shown = source = undefined;
            last = '';
            return;
        }
        if (shot === 'spring') frame = crossingView(time);
        if (last !== shot) {
            source = shown;
            elapsed = 0;
            // Cut in to the hook and back out. A dolly crosses the child's body.
            if (last === 'loan' || ['grass','roof','pier','spring','loan'].includes(shot)) source = undefined;
            last = shot;
        }
        elapsed += dt;
        // Resolve the display from the same endpoints on every frame, independent of refresh rate.
        const k = Math.min(1, elapsed / (shot === 'rack' || shot === 'wide' ? 1.35 : .92));
        const f = k*k*(3-2*k);
        const fit = Math.max(shot === 'wide' ? .82 : 1, (16/9)/(innerWidth/innerHeight));
        const lens = 360 / Math.PI * Math.atan(Math.tan(frame.lens*Math.PI/360) * fit);
        shown = source ? { eye: mix(source.eye, frame.eye, f), aim: mix(source.aim, frame.aim, f),
            lens: source.lens + (lens - source.lens) * f } : {...frame, lens};
        eye.setPosition(...shown.eye);
        eye.lookAt(...shown.aim);
        eye.camera!.fov = shown.lens;
    }
    return { tick, settled: () => !source || elapsed >= (last === 'rack' || last === 'wide' ? 1.35 : .92) };
}
