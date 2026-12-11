import { clamp, distanceH, lengthH, qRot, sub, toLocal, toWorld, unit } from '../../../src/companions/math.mjs';

function segmentBox(from, to, min, max) {
    let enter = 0, exit = 1, enterNormal = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
        const d = to[k] - from[k];
        if (Math.abs(d) < 1e-12) {
            if (from[k] < min[k] || from[k] > max[k]) return null;
            continue;
        }
        let a = (min[k] - from[k]) / d, b = (max[k] - from[k]) / d;
        let normal = [0, 0, 0];
        normal[k] = d > 0 ? -1 : 1;
        if (a > b) { [a, b] = [b, a]; }
        if (a > enter) { enter = a; enterNormal = normal; }
        exit = Math.min(exit, b);
        if (enter > exit) return null;
    }
    if (exit < 0 || enter > 1) return null;
    return { fraction: clamp(enter, 0, 1), normal: enterNormal };
}

function segmentZone2D(from, to, zone) {
    return segmentBox([from[0], 0, from[2]], [to[0], 0, to[2]], [zone.minX, -1, zone.minZ], [zone.maxX, 1, zone.maxZ]) !== null;
}

export class StubWorld {
    constructor({ heightAt = () => 0 } = {}) {
        this.baseHeight = heightAt;
        this.boxes = [];
        this.ramps = [];
        this.decks = [];
        this.nextId = 1;
    }

    addBox(min, max, { solid = true, ground = true, tag = 'box' } = {}) {
        const box = { min: min.slice(), max: max.slice(), solid, ground, tag, id: this.nextId++ };
        this.boxes.push(box);
        return box;
    }

    addWall(min, max) {
        return this.addBox(min, max, { ground: true, solid: true, tag: 'wall' });
    }

    addDeck(frame, bounds, localY = 0) {
        const deck = { frame, bounds, localY };
        this.decks.push(deck);
        return deck;
    }

    addRamp({ id = `ramp-${this.ramps.length + 1}`, foot, head, width = 1, zone }) {
        const ramp = { id, foot: foot.slice(), head: head.slice(), width, zone };
        this.ramps.push(ramp);
        return ramp;
    }

    addStepFlight({ x0 = -1, x1 = 1, z0 = 2, risers = [0.08, 0.196, 0.258], tread = 0.55, plateau = 4, ramp = true }) {
        let y = this.baseHeight(0, 0);
        const zEnd = z0 + risers.length * tread;
        const zone = { minX: x0, maxX: x1, minZ: z0, maxZ: zEnd };
        risers.forEach((rise, i) => {
            y += rise;
            this.addBox([x0, -2, z0 + i * tread], [x1, y, zEnd], { tag: 'step' });
        });
        this.addBox([x0, -2, zEnd], [x1, y, zEnd + plateau], { tag: 'step-top' });
        if (ramp) {
            const x = x1 + 0.9;
            this.addRamp({
                foot: [x, this.baseHeight(x, z0), z0 - 0.4],
                head: [x, y, zEnd + 0.4],
                width: 1.1,
                zone,
            });
            this.addBox([x0 - 1.6, -2, zEnd], [x + 0.55, y, zEnd + plateau], { solid: false, tag: 'ramp-landing' });
        }
        return { zone, top: y, zEnd };
    }

    rampAt(x, z) {
        for (const ramp of this.ramps) {
            const flat = [ramp.head[0] - ramp.foot[0], 0, ramp.head[2] - ramp.foot[2]];
            const len2 = flat[0] ** 2 + flat[2] ** 2;
            const u = ((x - ramp.foot[0]) * flat[0] + (z - ramp.foot[2]) * flat[2]) / len2;
            if (u < 0 || u > 1) continue;
            const cx = ramp.foot[0] + flat[0] * u, cz = ramp.foot[2] + flat[2] * u;
            if (Math.hypot(x - cx, z - cz) > ramp.width / 2) continue;
            const y = ramp.foot[1] + (ramp.head[1] - ramp.foot[1]) * u;
            const dy = ramp.head[1] - ramp.foot[1];
            return { y, normal: unit([-flat[0] * dy / len2, 1, -flat[2] * dy / len2]), frame: null, id: -2 };
        }
        return null;
    }

    groundAt(x, z, aroundY = null) {
        const high = aroundY === null ? 1000 : aroundY + 1;
        const low = aroundY === null ? -1000 : aroundY - 3;
        let best = null;
        const take = (hit) => {
            if (hit && hit.y <= high + 1e-8 && hit.y >= low - 1e-8 && (!best || hit.y > best.y)) best = hit;
        };
        const base = this.baseHeight(x, z);
        const e = 0.005;
        const dx = (this.baseHeight(x + e, z) - this.baseHeight(x - e, z)) / (2 * e);
        const dz = (this.baseHeight(x, z + e) - this.baseHeight(x, z - e)) / (2 * e);
        take({ y: base, normal: unit([-dx, 1, -dz]), frame: null, id: -1 });
        take(this.rampAt(x, z));
        for (const box of this.boxes) {
            if (!box.ground || x < box.min[0] || x > box.max[0] || z < box.min[2] || z > box.max[2]) continue;
            take({ y: box.max[1], normal: [0, 1, 0], frame: null, id: box.id });
        }
        for (const deck of this.decks) {
            const local = toLocal(deck.frame.pose, [x, 0, z]);
            const b = deck.bounds;
            if (local[0] < b.minX || local[0] > b.maxX || local[2] < b.minZ || local[2] > b.maxZ) continue;
            const world = toWorld(deck.frame.pose, [local[0], deck.localY, local[2]]);
            take({ y: world[1], normal: qRot(deck.frame.pose.rot, [0, 1, 0]), frame: deck.frame, id: -3 });
        }
        return best;
    }

    ray(from, to) {
        let best = { hit: false, fraction: 1 };
        for (const box of this.boxes) {
            const result = segmentBox(from, to, box.min, box.max);
            if (result && result.fraction < best.fraction) {
                best = { hit: true, ...result, point: from.map((v, k) => v + (to[k] - v) * result.fraction), id: box.id };
            }
        }
        return best;
    }

    sweepSphere(from, to, radius) {
        return this.sweepExpanded(from, to, [radius, radius, radius]);
    }

    sweepCapsule(from, to, radius, height) {
        return this.sweepExpanded(from, to, [radius, height / 2, radius]);
    }

    sweepExpanded(from, to, expansion) {
        let best = { hit: false, fraction: 1 };
        for (const box of this.boxes) {
            if (!box.solid) continue;
            const result = segmentBox(from, to, box.min.map((v, k) => v - expansion[k]), box.max.map((v, k) => v + expansion[k]));
            if (result && result.fraction < best.fraction) {
                best = { hit: true, ...result, point: from.map((v, k) => v + (to[k] - v) * result.fraction), id: box.id };
            }
        }
        return best;
    }

    sphereClear(at, radius) {
        return this.boxes.every((box) => !box.solid || [0, 1, 2].some((k) => at[k] <= box.min[k] - radius || at[k] >= box.max[k] + radius));
    }

    rampPath(from, to) {
        for (const ramp of this.ramps) {
            const z = ramp.zone;
            const wide = { minX: z.minX - 0.5, maxX: z.maxX + 0.5, minZ: z.minZ, maxZ: z.maxZ };
            const besideFlight = from[2] >= z.minZ - 0.8 && from[2] <= z.maxZ + 0.8 && (Math.abs(from[0] - z.minX) <= 1 || Math.abs(from[0] - z.maxX) <= 1);
            if (!segmentZone2D(from, to, wide) && !besideFlight) continue;
            const forward = from[1] < ramp.head[1] - 0.3 || distanceH(from, ramp.foot) <= distanceH(from, ramp.head);
            const a = forward ? ramp.foot : ramp.head;
            const b = forward ? ramp.head : ramp.foot;
            if (to[0] >= wide.minX && to[0] <= wide.maxX && to[2] >= z.minZ && to[2] <= z.maxZ) {
                const dx = ramp.head[0] - ramp.foot[0], dz = ramp.head[2] - ramp.foot[2];
                const u = clamp(((to[0] - ramp.foot[0]) * dx + (to[2] - ramp.foot[2]) * dz) / (dx * dx + dz * dz), 0, 1);
                const point = ramp.foot.map((v, k) => v + (ramp.head[k] - v) * u);
                return distanceH(a, point) > 1e-6 ? [a.slice(), point] : [point];
            }
            return [a.slice(), b.slice(), to.slice()].filter((p, i, points) => i === 0 || distanceH(p, points[i - 1]) > 1e-6);
        }
        return null;
    }
}

export function groundPath(world, points, speed, { step = 1 / 60, yaw = null } = {}) {
    const out = [];
    let t = 0;
    for (let s = 0; s < points.length - 1; s++) {
        const a = points[s], b = points[s + 1];
        const d = sub(b, a);
        const flatLength = lengthH(d);
        const frames = Math.max(1, Math.ceil(flatLength / (speed * step)));
        const facing = yaw ?? Math.atan2(d[0], d[2]) * 180 / Math.PI;
        for (let i = 0; i < frames; i++) {
            const u = (i + 1) / frames;
            const x = a[0] + d[0] * u, z = a[2] + d[2] * u;
            const y = world.groundAt(x, z, a[1] ?? null)?.y ?? a[1];
            const previous = out.at(-1);
            const dt = previous ? step : 0;
            t += step;
            out.push({
                t,
                pos: [x, y, z],
                vel: previous && dt > 0 ? [(x - previous.pos[0]) / dt, (y - previous.pos[1]) / dt, (z - previous.pos[2]) / dt] : [0, 0, 0],
                yaw: facing,
                grounded: true,
                onStairs: false,
                jumping: false,
                carrying: false,
            });
        }
    }
    return out;
}
