import { angleBetween, clamp, headingOf, wrapDeg } from '../../../engine-tests/movement/src/math.mjs';
import { turnAndWalk } from '../../../engine-tests/movement/src/player.mjs';

export function stickSpeed({ x, y }) {
    const effort = Math.min(1, Math.hypot(x, y));
    return effort <= 0.6 ? 3 * effort : 1.8 + 1.7 * (effort - 0.6) / 0.4;
}

export function rampSpeed(current, goal, dt) {
    if (current * goal < 0) goal = 0;
    const step = (Math.abs(goal) > Math.abs(current) ? 18 : 24) * dt;
    return Math.abs(goal - current) <= step + 1e-9 ? goal : current + Math.sign(goal - current) * step;
}

export class GroundDrive {
    speed = 0;
    slide = null;
    airborne = false;
    touch = false;
    direction = 0;
    blocked = null;
    runHeld = false;
    obstruction = null;
    coasting = false;

    // A held stick must rearm after a fall too, including a horizontal push.
    block(sample) {
        this.blocked = sample.stick ?? (sample.walk ? { x: 0, y: sample.walk } : null);
    }

    read(dt, child, sample, rate, camera) {
        const { stick, walk, turn } = sample;
        const touch = stick ? true : walk || turn ? false : this.touch;
        if (sample.resetMotion || touch !== this.touch) {
            this.speed = rate = 0;
            this.slide = null;
            this.direction = child.yaw;
        }
        this.touch = touch;
        const intent = stick ?? { x: 0, y: walk };
        const b = this.blocked;
        if (b && b.x * intent.x + b.y * intent.y <= 0) this.blocked = null;

        let goal = walk * (sample.run && walk > 0 ? 3.5 : 1.8);
        if (stick) {
            goal = stickSpeed(stick);
            const view = camera ? headingOf(camera.look[0] - camera.pos[0], camera.look[2] - camera.pos[2]) : child.yaw;
            // Screen right is -X when looking down +Z. Brake on the old
            // bearing before reversing, with no backwards gait on glass.
            const bearing = wrapDeg(view + headingOf(-stick.x, stick.y));
            if (this.speed > 0 && Math.abs(angleBetween(this.direction, bearing)) > 90) goal = 0;
            else this.direction = bearing;
        }
        if (this.blocked) goal = 0;
        // Shift (or a stick) coming down from a run: walk on this same step,
        // at the walk's own speed. A ramp would keep the run clip in between.
        const wantRun = Math.abs(goal) > 2.05;
        if (this.runHeld && !wantRun && Math.abs(goal) > 0.05 && Math.abs(this.speed) > 1.8) {
            this.speed = Math.sign(this.speed || goal) * 1.8;
            // The run's wider hands would otherwise linger for the stop blend.
            child.armUntil = 0;
        }
        this.runHeld = wantRun;
        const grounded = child.mode === 'ground' && !child.task;
        this.speed = grounded ? rampSpeed(this.speed, goal, dt) : 0;
        this.coasting = grounded && Math.abs(goal) < 0.05 && Math.abs(this.speed) > 0.05;
        const pace = grounded ? this.speed : goal;
        const climb = this.blocked ? 0 : intent.y;
        const control = turnAndWalk(dt, child, { ...sample, walk: climb }, touch ? 0 : rate, pace,
            touch ? this.direction : undefined);
        // Against an oblique wall, keep the velocity that survived the sweep.
        // Re-projecting the whole speed into the wall every tick kills the
        // tangential slide. Only the new acceleration can push into it.
        if (this.slide && grounded && goal * pace > 0 && Math.abs(goal) > Math.abs(pace)) {
            const [vx, vz] = this.slide;
            const [wx, wz] = control.input.wish;
            const k = Math.min(1, 18 * dt / Math.abs(pace));
            const x = vx + wx * k, z = vz + wz * k;
            const length = Math.hypot(x, z);
            if (length > 1e-6) control.input.wish = [x * Math.abs(pace) / length, z * Math.abs(pace) / length];
        }
        if (touch && (pace || stick)) {
            const gap = angleBetween(child.yaw, this.direction);
            // Ease the last few degrees. Never turn a half-circle in one tick.
            const delta = clamp(gap * (1 - Math.exp(-dt / 0.05)), -500 * dt, 500 * dt);
            control.input.yaw = wrapDeg(child.yaw + (Math.abs(gap) < 0.01 && dt > 0 ? gap : delta));
            control.turnRate = dt > 0 ? -delta / dt : 0;
        }
        control.input.runRequested = goal > (child.o.runningArms?.walkSpeed ?? Infinity);
        this.airborne = child.mode === 'air';
        return control;
    }

    travelled(child, velocity) {
        // Only carry the part of a step that actually got through. In
        // particular, a stationary capsule stores no run against a wall.
        this.slide = null;
        const actual = Math.hypot(velocity[0], velocity[2]);
        const wanted = Math.abs(this.speed);
        // Head-on into a wall or rail: the step did not happen. A slide along
        // it keeps most of the speed and is not a stop.
        this.obstruction = child.mode === 'ground' && !child.task && !this.airborne &&
            wanted > 0.15 && actual < wanted * 0.25 ? 'solid' : null;
        if (child.mode !== 'ground' || child.task) this.speed = 0;
        else if (this.airborne) {
            // Landing inherits achieved horizontal speed. Air steering stays with the capsule.
            const a = (this.touch ? this.direction : child.yaw) * Math.PI / 180;
            this.speed = clamp(velocity[0] * Math.sin(a) + velocity[2] * Math.cos(a), this.touch ? 0 : -1.8, 3.5);
        } else {
            if (actual + 1e-4 < Math.abs(this.speed)) {
                if (actual >= 1e-4) this.slide = [velocity[0], velocity[2]];
                this.speed = actual < 1e-4 ? 0 : Math.sign(this.speed) * actual;
            }
        }
    }
}
