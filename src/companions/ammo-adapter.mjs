import { IDENTITY } from './math.mjs';
import { assertWorld } from './world.mjs';
import { CompanionCollisionWorld } from './char-mask.mjs';

const DEFAULT_MASK = 0xffff;

export class AmmoCompanionWorld {
    constructor(ammoWorld, { mask = DEFAULT_MASK, frames = [], frameOf = () => 'world', rampPath = null, staticGround = false } = {}) {
        this.world = new CompanionCollisionWorld(ammoWorld, { mask });
        this.mask = mask;
        this.frames = new Map(frames.map((frame) => [frame.id, frame]));
        this.frameOf = frameOf;
        this.ramps = rampPath;
        this.groundCache = new Map();
        this.staticGround = staticGround ? new Map() : null;
        assertWorld(this);
    }

    beginStep() {
        this.groundCache.clear();
    }

    groundAt(x, z, aroundY = null) {
        const key = `${x},${z},${aroundY}`;
        if (this.groundCache.has(key)) return this.groundCache.get(key);
        const high = aroundY === null ? 1000 : aroundY + 1;
        const low = aroundY === null ? -1000 : aroundY - 3;
        const cached = this.staticGround?.get(key);
        if (cached) return cached;
        const hit = this.world.ray([x, high, z], [x, low, z], this.mask);
        let ground = null;
        if (hit.hit && hit.point && hit.normal) {
            const id = hit.id ?? -1;
            const frameId = this.frameOf(id);
            ground = { y: hit.point[1], normal: hit.normal.slice(), frame: this.frames.get(frameId) ?? null, id };
            const tag = this.world.bodies?.[id]?.tag ?? '';
            if (this.staticGround && (/^(ground|stairs|wall|fixture|trellis|roof)$/.test(tag) || tag.endsWith('.collision'))) this.staticGround.set(key, ground);
        }
        this.groundCache.set(key, ground);
        return ground;
    }

    sweepCapsule(from, to, radius, height) {
        return this.world.sweepCapsule(from, to, radius, height, this.mask);
    }

    sweepSphere(from, to, radius) {
        return this.world.sweepSphere(from, to, radius, this.mask);
    }

    ray(from, to) {
        return this.world.ray(from, to, this.mask);
    }

    rampPath(from, to) {
        return this.ramps ? this.ramps(from, to) : null;
    }

    sphereClear(at, radius) {
        if (typeof this.world.contactsOf === 'function') {
            return this.world.contactsOf(this.world.sphereShape(radius), at, this.mask, `companion|${radius}`).every((contact) => contact.depth <= 0);
        }
        const probes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        return probes.every((d) => !this.sweepSphere(at, [at[0] + d[0] * 1e-5, at[1] + d[1] * 1e-5, at[2] + d[2] * 1e-5], radius).hit);
    }

    framePose(id) {
        return this.frames.get(id)?.pose ?? IDENTITY;
    }
}
