export { CHAR_MASK } from '../../engine-tests/movement/src/controller.mjs';

export class CompanionCollisionWorld {
    constructor(raw, { mask, stepUp = 0.36, stepDown = 0.3 }) {
        this.raw = raw;
        this.mask = mask;
        this.stepUp = stepUp;
        this.stepDown = stepDown;
        // Ammo's reusable callback reads the probe, mask and results from the raw world.
        // An inherited contactsOf would write those fields on this wrapper instead.
        if (raw.contactsOf) this.contactsOf = raw.contactsOf.bind(raw);
        return Object.assign(Object.create(raw, Object.getOwnPropertyDescriptors(new.target.prototype)), this);
    }

    stepNormal(hit, from, height, supportFoot = null) {
        if (!hit.hit || !hit.point || from[1] <= hit.point[1] + 1e-9) return hit;
        const foot = supportFoot ?? from[1] - height / 2;
        const ground = this.raw.ray(
            [hit.point[0], foot + this.stepUp + 0.01, hit.point[2]],
            [hit.point[0], foot - 0.05, hit.point[2]],
            this.mask,
        );
        if (!ground.hit || ground.id !== hit.id) return hit;
        const rise = ground.point[1] - foot;
        if (rise > this.stepUp + 1e-6 || rise < -this.stepDown - 1e-6) return hit;
        return { ...hit, normal: ground.normal.slice() };
    }

    sweepCapsule(from, to, radius, height, mask = this.mask) {
        const vertical = Math.abs(to[0] - from[0]) + Math.abs(to[2] - from[2]) < 1e-9;
        if (vertical && Math.abs(to[1] - from[1] - this.stepUp) < 1e-9) {
            this.liftFoot = from[1] - height / 2;
            return this.raw.sweepCapsule(from, to, radius, height, mask);
        }
        const supportFoot = this.liftFoot;
        this.liftFoot = null;
        const hit = this.raw.sweepCapsule(from, to, radius, height, mask);
        return to[1] < from[1] - 1e-9 ? this.stepNormal(hit, from, height, supportFoot) : hit;
    }

    ray(from, to, mask = this.mask) {
        return this.stepNormal(this.raw.ray(from, to, mask), from, 0);
    }
}
