import { AnimData, AnimTrack } from 'playcanvas';

// Remove the capture origin once, when loading a clip. The hip's sway, lift and
// rotation still play on the skeleton. The controller supplies whole-body travel.
export function inPlaceClip(track: AnimTrack, stairUp?: number[]): AnimTrack {
    const curve = track.curves.find(c => c.paths.some(p =>
        p.entityPath.at(-1) === 'Hip' && p.propertyPath[0] === 'localPosition'));
    if (!curve) return track;
    const outputs = track.outputs.slice();
    const keys = Float32Array.from(outputs[curve.output].data);
    const times = track.inputs[curve.input].data;
    const climbing = track.name.startsWith('climb') || track.name === 'mantle';
    const origin = keys.slice(0, 3);
    const end = keys.slice(-3);
    for (let i = 0; i < times.length; i++) {
        const t = climbing ? (times[i] - times[0]) / (times[times.length - 1] - times[0]) : 0;
        for (const axis of [0, 1, 2]) {
            // Local Y is up in the rig. Retain each ordinary clip's rest height.
            if (axis === 1 && !climbing) continue;
            keys[3*i+axis] -= origin[axis] + (end[axis] - origin[axis]) * t;
        }
    }
    if (stairUp) {
        // On a flight the ramp supplies the climb. Retain the authored stride,
        // lean and lateral sway, with half the gait cycle's vertical bounce.
        const up = stairUp.map(v => v / Math.hypot(...stairUp));
        const heights = Array.from(times, (_, i) =>
            up[0] * keys[3*i] + up[1] * keys[3*i+1] + up[2] * keys[3*i+2]);
        const mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
        heights.forEach((height, i) => {
            for (let axis = 0; axis < 3; axis++) keys[3*i+axis] -= 0.5 * (height - mean) * up[axis];
        });
    }
    outputs[curve.output] = new AnimData(3, keys);
    return new AnimTrack(track.name, track.duration, track.inputs, outputs, track.curves); // These imported clips carry no authored playback events.
}
