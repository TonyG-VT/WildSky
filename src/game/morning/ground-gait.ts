import type { ChildPose } from '../../core/child-pose.ts';

type Sample = { y: number; z: number };
export interface Stride {
    speed: number;      // metres per second at unscaled playback
    cycles: number;     // same-foot contacts per loop
    duration: number;   // seconds for the entire clip
    offset: number;     // phase of the left plant, in cycles
}

const turn = 2 * Math.PI;
const centred = (x: number) => x - Math.round(x);
// Transfer the weight a little downhill of centre to leave time for lift-off.
export const transfer = 0.12;

// These captures loop in place. Find the dominant alternating footfall in
// the height difference. Read the median rearward travel of the supporting
// sole near mid-stance, omitting the roll onto the toe and the swing.
export function measureStride(samples: Sample[][], duration: number): Stride {
    const n = samples.length;
    let cycles = 0, offset = 0, strongest = 0;
    for (let k = 1; k <= n / 8; k++) {
        let x = 0, y = 0;
        samples.forEach(([left, right], i) => {
            const h = right.y - left.y, angle = turn * i * k / n;
            x += h * Math.cos(angle);
            y += h * Math.sin(angle);
        });
        const strength = Math.hypot(x, y);
        if (strength > strongest) {
            strongest = strength;
            cycles = k;
            offset = Math.atan2(y, x) / turn;
        }
    }
    const speeds: number[] = [];
    samples.forEach((feet, i) => feet.forEach((foot, side) => {
        const phase = (i + 0.5) * cycles / n - offset - side / 2;
        if (Math.abs(centred(phase)) > 0.10) return;
        speeds.push((foot.z - samples[(i + 1) % n][side].z) * n / duration);
    }));
    speeds.sort((a, b) => a - b);
    const speed = speeds[Math.floor(speeds.length / 2)];
    if (!cycles || !(speed > 0)) throw new Error('Expected a forward walking or running loop');
    return { speed, cycles, duration, offset };
}

export type Footwork = ReturnType<ReturnType<typeof groundGait>['step']>;

// The shot turns more slowly than a child reversing direction. Lead it
// with the drawn body only. Keep the last bearing briefly after release
// so a short press doesn't unwind while the shot is still catching up.
export function travelFacing() {
    let shown: number | undefined, hold = 0, direction = 1;
    return (dt: number, child: ChildPose, stick: boolean) => {
        const [x, , z] = child.velocity;
        const steering = stick && !child.blocked && !child.coasting &&
            child.mode === 'ground' && Math.hypot(x, z) > .12;
        if (shown === undefined || child.rescue) shown = child.facing;
        const target = steering ? Math.atan2(x, z) * 180 / Math.PI : child.facing;
        let delta = 360 * centred((target - shown) / 360);
        if (steering) hold = .62;
        else if (Math.abs(delta) < 6 || !stick || child.mode === 'climb' || child.mode === 'mantle') hold = 0;
        else if (hold > 0) {
            hold -= dt;
            return shown;
        }
        if (Math.abs(delta) > 179) delta = direction * Math.abs(delta);
        if (Math.abs(delta) > 1) direction = Math.sign(delta);
        const limit = dt * (steering ? 720 : 270);
        shown += Math.max(-limit, Math.min(limit, delta));
        return shown;
    };
}

// Phase zero is left mid-stance and a half-cycle later the right foot holds.
// Never restart phase when changing gait, entering stairs or reversing.
export function groundGait(strides: { walk: Stride; run: Stride }) {
    let facing: number | undefined, phase = 0, turningFor = 0;
    let running = false, stepping = false;
    let lead: number | undefined;
    let footPhase = 0, stairStride = 0;
    let lastSupport: number | undefined;
    return {
        reset() {
            facing = undefined;
            phase = turningFor = 0;
            running = stepping = false;
            lead = undefined;
            footPhase = stairStride = 0;
            lastSupport = undefined;
        },
        step(dt: number, child: ChildPose, touchMoving = false) {
            const [x, , z] = child.velocity;
            const speed = Math.hypot(x, z);
            const forward = child.facing * Math.PI / 180;
            const yaw = dt && facing !== undefined ? 360 * centred((child.facing - facing) / 360) / dt : 0;
            facing = child.facing;
            // A wall that ate the step is a stop, even if a little speed is left.
            const blocked = !!child.blocked;
            const moving = !blocked && speed > 0.001;
            const back = !touchMoving && x * Math.sin(forward) + z * Math.cos(forward) < -0.001;
            // Walk speed is 1.8. A run clip at that speed is the slow-motion run.
            // Shift up (runHeld false) selects the walk on this same step.
            // With no key reading, enter the run only once clearly above a walk
            // and leave it before the speed can settle on the walk goal.
            if (blocked || child.runHeld === false) running = false;
            else if (child.runHeld === true) running = speed >= 2.05 - 1e-6;
            else running = running ? speed >= 2.05 - 1e-6 : speed >= 2.4 - 1e-6;
            turningFor = !moving && child.grounded && Math.abs(yaw) > 25 ? turningFor + dt : 0;
            if (moving || !child.grounded || Math.abs(yaw) < 12) stepping = false;
            else if (!stepping && turningFor >= 0.1 - 1e-9) {
                stepping = true;
                // Lift the foot on the inside of the turn first.
                phase = yaw > 0 ? 0.25 : -0.25;
            }
            const name = running ? 'run' : 'walk', stride = strides[name];
            const clip = child.mode === 'climb' ? (child.velocity[1] < 0 ? 'climb_down' : 'climb_up') :
                child.mode === 'mantle' ? 'mantle' : child.jumping ? 'jump' :
                moving ? (child.onStairs ? 'stairs_' : '') + name + (back ? '_back' : '') :
                stepping ? 'turn_step' : 'idle';
            const travel = moving && !child.jumping && child.mode !== 'climb' && child.mode !== 'mantle';
            const rate = travel ? Math.max(0.75, Math.min(1.35, speed / stride.speed)) : 1;
            const frequency = rate * stride.cycles / stride.duration;
            if (stepping) phase += Math.abs(yaw) * dt / 90;
            else if (travel) phase += (back ? -1 : 1) * frequency * dt;
            const time = (phase + stride.offset) / stride.cycles;
            // Choose whole treads for each foot. At 3.5 m/s a single
            // tread would last only 80–95 ms. Keep the controller's
            // speed and match the stride to the distance across the flight.
            const { tread } = child;
            const crossing = travel && tread && Math.abs(x) > 0.7 * speed;
            let span = travel ? speed / frequency : 0;
            let support = stepping ? .25 : running || child.onStairs ? .105 : travel ? .25 : .155;
            if (crossing) {
                const across = Math.abs(x) / tread.run;
                const treads = Math.max(1, Math.min(3, Math.round(across * (running ? .23 : .32))));
                const count = 2 * treads;
                const stride = count * Math.sign(back ? -x : x);
                span = count * tread.run * speed / Math.abs(x);
                const cycle = (tread.index + transfer) / stride;
                if (lead === undefined || stride !== stairStride)
                    lead = Math.round((footPhase - cycle) * count) / count;
                stairStride = stride;
                footPhase = cycle + lead;
                // Each foot can hold only as far as the leg reaches.
                // Carry this window out onto the landing too. Suddenly
                // widening it there would drop the other foot mid-swing.
                support = Math.min(.16, .125 / span);
                lastSupport = support;
            } else {
                lead = undefined;
                stairStride = 0;
                // Changing clip cannot lift a boot that only just took
                // weight. Ease the support boundary slower than the stride.
                if (travel && lastSupport !== undefined)
                    support = lastSupport + Math.max(-dt * .8, Math.min(dt * .8, support - lastSupport));
                lastSupport = travel ? support : undefined;
                if (travel) {
                    // Shorten the stride progressively as the grade rises.
                    // Long uphill plants bend the supporting knee too far,
                    // while long downhill plants fall outside the leg's arc.
                    const grade = Math.min(0.5, Math.abs(child.grade ?? 0));
                    span = Math.min(span, 1.8 - 1.65 * grade);
                    // Above the capture's playback limit the short legs
                    // need another step, not a longer reach past the hip.
                    if (!running && !child.onStairs)
                        span = Math.min(span, Math.max(1.08, 1.35 * stride.speed * stride.duration / stride.cycles));
                    footPhase += (back ? -1 : 1) * speed * dt / span;
                } else if (stepping) footPhase = phase;
            }
            // On level walks the trailing foot pushes off only as its mate
            // takes the weight. A run still has a flight between contacts.
            const feet = [centred(footPhase), centred(footPhase - 0.5)];
            const planted = feet.map(p => child.grounded && (clip === 'idle' || Math.abs(p) <= support));
            const lean = travel && !back ? 5 * Math.max(-1, Math.min(1, yaw * speed / (120 * 3.5))) : 0;
            return {
                clip, phase, feet, planted, support, lean, rate, back, yaw, crossing: !!crossing,
                base: travel ? stride.speed : undefined,
                // Beyond the playback limits, scale stride, never the game clock.
                span, stairStride,
                time: travel ? (time - Math.floor(time)) * stride.duration : undefined,
            };
        },
    };
}
