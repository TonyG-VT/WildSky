import { angleDelta, lerp, lerp3, qRot, toLocal, toWorld, wrapDeg } from './math.mjs';

function resolveSample(sample, interpolate = null, amount = 0) {
    let localPos = sample.localPos;
    let vel = sample.localVel;
    let localYaw = sample.localYaw;
    let frame = sample.frame;
    if (interpolate && interpolate.frame === frame) {
        localPos = lerp3(localPos, interpolate.localPos, amount);
        vel = lerp3(vel, interpolate.localVel, amount);
        localYaw += angleDelta(localYaw, interpolate.localYaw) * amount;
    }
    const pos = frame ? toWorld(frame.pose, localPos) : localPos.slice();
    const worldVel = frame ? qRot(frame.pose.rot, vel) : vel.slice();
    return {
        ...sample,
        pos,
        vel: worldVel,
        yaw: wrapDeg(localYaw + (frame ? Math.atan2(qRot(frame.pose.rot, [0, 0, 1])[0], qRot(frame.pose.rot, [0, 0, 1])[2]) * 180 / Math.PI : 0)),
    };
}

export class PoseHistory {
    constructor(world, { capacity = 240 } = {}) {
        this.world = world;
        this.capacity = capacity;
        this.samples = [];
        this.now = null;
    }

    push(child) {
        const ground = this.world.groundAt(child.pos[0], child.pos[2], child.pos[1]);
        const frame = ground?.frame ?? null;
        const localPos = frame ? toLocal(frame.pose, child.pos) : child.pos.slice();
        const localVel = frame ? qRot([-frame.pose.rot[0], -frame.pose.rot[1], -frame.pose.rot[2], frame.pose.rot[3]], child.vel) : child.vel.slice();
        const frameForward = frame ? qRot(frame.pose.rot, [0, 0, 1]) : [0, 0, 1];
        const frameYaw = frame ? Math.atan2(frameForward[0], frameForward[2]) * 180 / Math.PI : 0;
        const sample = { ...child, pos: child.pos.slice(), vel: child.vel.slice(), frame, localPos, localVel, localYaw: wrapDeg(child.yaw - frameYaw) };
        this.samples.push(sample);
        this.now = child.t;
        while (this.samples.length > this.capacity) this.samples.shift();
        return sample;
    }

    at(delayS) {
        if (this.samples.length === 0) return null;
        const target = this.now - delayS;
        let before = this.samples[0];
        let after = null;
        for (let i = 1; i < this.samples.length; i++) {
            const sample = this.samples[i];
            if (sample.t < target) { before = sample; continue; }
            after = sample;
            break;
        }
        if (!after || after === before) return resolveSample(before);
        const span = after.t - before.t;
        const amount = span > 1e-9 ? (target - before.t) / span : 0;
        return resolveSample(before, after, amount);
    }
}

export class ChildTrail {
    constructor({ spacing = 0.05, capacity = 2400 } = {}) {
        this.spacing = spacing;
        this.capacity = capacity;
        this.points = [];
    }

    note(child) {
        const last = this.points.at(-1);
        if (last && Math.hypot(child.pos[0] - last.pos[0], child.pos[1] - last.pos[1], child.pos[2] - last.pos[2]) < this.spacing) return;
        this.points.push({ t: child.t, pos: child.pos.slice(), yaw: child.yaw });
        if (this.points.length > this.capacity) this.points.splice(0, Math.floor(this.capacity / 5));
    }

    nearestIndex(pos, from = 0, to = this.points.length) {
        let best = Math.max(0, Math.min(from, this.points.length - 1)), distance = Infinity;
        for (let i = best; i < Math.min(to, this.points.length); i++) {
            const p = this.points[i].pos;
            const d = (p[0] - pos[0]) ** 2 + (p[2] - pos[2]) ** 2;
            if (d < distance) { distance = d; best = i; }
        }
        return best;
    }

    aheadOf(pos, lookAhead) {
        if (this.points.length === 0) return null;
        let index = this.nearestIndex(pos);
        let left = lookAhead;
        while (index < this.points.length - 1 && left > 0) {
            const a = this.points[index].pos, b = this.points[index + 1].pos;
            left -= Math.hypot(b[0] - a[0], b[2] - a[2]);
            index++;
        }
        return this.points[index].pos.slice();
    }

    behindAt(pos, metres) {
        if (this.points.length === 0) return null;
        let left = metres;
        const nearest = this.nearestIndex(pos);
        for (let i = nearest; i > 0; i--) {
            const a = this.points[i].pos, b = this.points[i - 1].pos;
            const length = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            if (length >= left && length > 0) return lerp3(a, b, left / length);
            left -= length;
        }
        return this.points[0].pos.slice();
    }

    behind(pos, metres) {
        if (this.points.length === 0) return null;
        let left = metres;
        for (let i = this.points.length - 1; i > 0; i--) {
            const a = this.points[i].pos, b = this.points[i - 1].pos;
            const length = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
            if (length >= left && length > 0) return lerp3(a, b, left / length);
            left -= length;
        }
        return this.points[0].pos.slice();
    }
}

export function sampleSpeed(sample) {
    return Math.hypot(sample?.vel?.[0] ?? 0, sample?.vel?.[2] ?? 0);
}

export function sampleRise(sample, key, fallback = 0) {
    return Number.isFinite(sample?.[key]) ? sample[key] : fallback;
}

export const interpolateNumber = lerp;
