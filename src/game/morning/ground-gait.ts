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

// Phase zero is left mid-stance and a half-cycle later the right foot holds.
// Never restart phase when changing gait, entering stairs or reversing.
export function groundGait(strides: { walk: Stride; run: Stride }) {
    let facing: number | undefined, phase = 0, turningFor = 0;
    let running = false, stepping = false;
    return {
        reset() {
            facing = undefined;
            phase = turningFor = 0;
            running = stepping = false;
        },
        step(dt: number, child: ChildPose, touchMoving = false) {
            const [x, , z] = child.velocity;
            const speed = Math.hypot(x, z);
            const forward = child.facing * Math.PI / 180;
            const yaw = dt && facing !== undefined ? 360 * centred((child.facing - facing) / 360) / dt : 0;
            facing = child.facing;
            const moving = speed > 0.001;
            const back = !touchMoving && x * Math.sin(forward) + z * Math.cos(forward) < -0.001;
            // Roundoff at exactly 1.8 must not cause repeated gait changes.
            running = running ? speed >= 1.8 - 1e-6 : speed >= 2.1 - 1e-6;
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
            const support = stepping ? 0.25 : running || child.onStairs ? 0.105 : 0.155;
            const feet = [centred(phase), centred(phase - 0.5)];
            const planted = feet.map(p => clip === 'idle' || Math.abs(p) <= support);
            const lean = travel && !back ? 5 * Math.max(-1, Math.min(1, yaw * speed / (120 * 3.5))) : 0;
            return {
                clip, phase, feet, planted, support, lean, rate, back, yaw,
                base: travel ? stride.speed : undefined,
                // Beyond the playback limits, scale stride, never the game clock.
                span: travel ? speed / frequency : 0,
                time: travel ? (time - Math.floor(time)) * stride.duration : undefined,
            };
        },
    };
}
