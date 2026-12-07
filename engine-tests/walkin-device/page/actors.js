// The child and the Gearlings on the proof page: the Skywright (aw-skywright 1.0.0) on its own walk and idle
// clips, walked along a fixed route at its walk clip's pace; four Gearlings (the four the direction puts in the
// long grass) on their own move clips, following the child along its trail and speeding up when they fall
// behind (the direction, section 6); and a camera behind and above, closer and higher indoors. Stand-ins for the
// movement and camera lanes' work: the proofs measure the engine, not these.
import * as pc from 'playcanvas';

export const WALK_SPEED = 0.8; // m/s: the Skywright walk clip's own stride (engine proof 2)

/** Plays a container's clips by name on an entity, cross-fading between them. */
export function animate(entity, container, clips, start) {
    entity.addComponent('anim', { activate: true, speed: 1 });
    for (const a of container.resource.animations) {
        if (clips.includes(a.resource.name)) entity.anim.assignAnimation(a.resource.name, a.resource);
    }
    entity.anim.baseLayer.transition(start, 0);
    let current = start;
    return (name, fade = 0.25) => {
        if (name === current) return;
        current = name;
        entity.anim.baseLayer.transition(name, fade);
    };
}

/** A yaw (degrees about +Y) that turns a model facing `forward` ('x' or 'z') toward the direction (dx, dz). */
export function yawToward(dx, dz, forward) {
    const deg = Math.atan2(dx, dz) * 180 / Math.PI; // the yaw that turns +Z toward (dx, dz)
    return forward === 'x' ? deg - 90 : deg;
}

function lerpAngle(a, b, t) {
    let d = ((b - a + 540) % 360) - 180;
    return a + d * t;
}

/** Walks an entity along points (world Vec3) at a fixed pace; it turns smoothly and waits where told. */
export class RouteWalker {
    constructor(entity, play, points, { speed = WALK_SPEED, forward = 'x', waitAt = {} } = {}) {
        this.e = entity;
        this.play = play;
        this.points = points;
        this.speed = speed;
        this.forward = forward;
        this.waitAt = waitAt; // index -> seconds to stand there
        this.i = 0;
        this.waiting = 0;
        this.done = false;
        this.yaw = null;
        this.travelled = 0;
        entity.setPosition(points[0]);
        const d = points[1].clone().sub(points[0]);
        this.yaw = yawToward(d.x, d.z, forward);
        entity.setEulerAngles(0, this.yaw, 0);
    }

    update(dt) {
        if (this.done || dt <= 0) return;
        if (this.waiting > 0) {
            this.waiting -= dt;
            this.play('idle');
            if (this.waiting <= 0) this.waiting = 0;
            else { this.turnToward(this.points[this.i + 1], dt); return; }
        }
        let left = this.speed * dt;
        const pos = this.e.getPosition().clone();
        while (left > 0 && this.i < this.points.length - 1) {
            const to = this.points[this.i + 1];
            const seg = to.clone().sub(pos);
            const len = seg.length();
            if (len <= left) {
                pos.copy(to);
                left -= len;
                this.travelled += len;
                this.i++;
                if (this.waitAt[this.i]) { this.waiting = this.waitAt[this.i]; break; }
            } else {
                pos.add(seg.mulScalar(left / len));
                this.travelled += left;
                left = 0;
            }
        }
        this.e.setPosition(pos);
        if (this.i >= this.points.length - 1) { this.done = true; this.play('idle'); return; }
        if (!this.waiting) this.play('walk');
        this.turnToward(this.points[this.i + 1], dt);
    }

    turnToward(to, dt) {
        if (!to) return;
        const p = this.e.getPosition();
        const dx = to.x - p.x, dz = to.z - p.z;
        if (dx * dx + dz * dz < 1e-6) return;
        this.yaw = lerpAngle(this.yaw, yawToward(dx, dz, this.forward), Math.min(1, dt * 6));
        this.e.setEulerAngles(0, this.yaw, 0);
    }
}

/** Followers keep a few steps back on the child's trail and speed up when they fall behind. */
export class Followers {
    constructor(list, { gap = 1.1, spacing = 0.8, forward = 'z' } = {}) {
        this.list = list; // [{ e, play, home: Vec3 }]
        this.gap = gap;
        this.spacing = spacing;
        this.forward = forward;
        this.trail = [];
        this.following = false;
        this.yaws = list.map(() => 0);
    }

    /** Adds the child's position to the trail (every 5 cm). */
    note(p) {
        const last = this.trail[this.trail.length - 1];
        if (!last || last.distance(p) > 0.05) this.trail.push(p.clone());
        if (this.trail.length > 2000) this.trail.splice(0, 500);
    }

    /** The point `back` metres back along the trail. */
    behind(back) {
        let left = back;
        for (let i = this.trail.length - 1; i > 0; i--) {
            const a = this.trail[i], b = this.trail[i - 1];
            const len = a.distance(b);
            if (len >= left) return new pc.Vec3().lerp(a, b, left / len);
            left -= len;
        }
        return this.trail[0]?.clone() ?? null;
    }

    update(dt, childSpeed) {
        if (!this.following || dt <= 0) return;
        this.list.forEach((f, i) => {
            const goal = this.behind(this.gap + this.spacing * i);
            if (!goal) return;
            const p = f.e.getPosition().clone();
            const d = goal.clone().sub(p);
            d.y = 0;
            const dist = d.length();
            // a few steps back even at a run: faster the further behind (never a jump)
            const speed = Math.min(4.5, Math.max(childSpeed, 0.4) * (dist > 0.6 ? 1.6 : 1.0));
            const move = Math.min(dist, speed * dt);
            if (dist > 0.02) {
                p.add(d.mulScalar(move / dist));
                p.y = goal.y;
                f.e.setPosition(p);
                this.yaws[i] = lerpAngle(this.yaws[i], yawToward(d.x, d.z, this.forward), Math.min(1, dt * 8));
                f.e.setEulerAngles(0, this.yaws[i], 0);
                f.play('move');
            } else {
                f.play('blink');
            }
        });
    }
}

/** Behind and above the child; closer and higher while the camera is in a room (the direction, section 6). */
export class FollowCamera {
    constructor(camera, target) {
        this.c = camera;
        this.target = target;
        this.indoors = 0; // 0 outdoors .. 1 indoors, eased
        this.facing = null;
        this.pos = null;
    }

    update(dt, inRoom, heading) {
        const t = this.target.getPosition();
        this.facing = this.facing === null ? heading : lerpAngle(this.facing, heading, Math.min(1, dt * 2.2));
        this.indoors += ((inRoom ? 1 : 0) - this.indoors) * Math.min(1, dt * 3);
        const back = 3.2 - 1.2 * this.indoors;   // 3.2 m behind outdoors, 2.0 m in a room
        const up = 2.0 + 0.9 * this.indoors;     // 2.0 m above the feet outdoors, 2.9 m in a room
        const rad = this.facing * Math.PI / 180;
        const want = new pc.Vec3(t.x - Math.sin(rad) * back, t.y + up, t.z - Math.cos(rad) * back);
        if (!this.pos) this.pos = want.clone();
        else this.pos.lerp(this.pos, want, Math.min(1, dt * 4));
        this.c.setPosition(this.pos);
        this.c.lookAt(t.x, t.y + 0.9, t.z);
    }
}
