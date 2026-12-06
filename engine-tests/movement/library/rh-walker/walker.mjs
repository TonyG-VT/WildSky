// walker.mjs: how a character walks along path corners or the way held keys point, with no engine.
//
// What it does: the character always moves the way it faces, at the ground speed its walk clip
// covers (stride x pace), so the feet don't slide. Turns ease in and out (spin speeds up and slows
// down to land exactly on the heading); when far off the heading it turns on the spot first. It slows
// to stop exactly on the last corner. With keys, a blocked step slides along what is in the way:
// it tries the same step turned a little either way (up to 135 degrees), keeps to the side it slid
// to last, and never turns back more than 100 degrees from its last slide while still blocked, so it
// gets round the stairs a grid makes of slanted edges instead of rocking in a corner.
//
// How to run it: import it next to walk-grid.mjs. Call update(dt) once a frame with the game clock's
// seconds; put the character's model at (x, z) facing yaw, and play the walk clip at clipSpeed().
//   import { WalkGrid } from './walk-grid.mjs';
//   import { Walker } from './walker.mjs';
//   const w = new Walker(grid, { height, stride, turnRate, turnEase, speedUp });
//   w.place(x, z, yaw); w.go(grid.findPath(here, there), endYawOrNull); w.steer({ x, z } | null);
//   const event = w.update(dt);   // 'arrived' | 'blocked' | null
// Units: world units, seconds, degrees. yaw 0 faces +z, 90 faces +x.
//
// Options (no feel defaults: each game tunes its own):
//   height    the character's height (world units).
//   stride    the ground its walk clip covers in a second at the clip's own speed (measure it from the clip).
//   pace      walking speed as a part of the clip's own (default 1: the clip at its own speed).
//   turnRate  the fastest turn, degrees a second.         Riverheart used 300.
//   turnEase  how fast the turn speeds up and slows, degrees a second each second.  Riverheart used 1500.
//   speedUp   seconds to get up to speed (braking is 1.4x quicker).  Riverheart used 0.28.
//   slides, slideBack, slideForget, slideLeast: the wall-slide method's numbers. The defaults are the
//   ones that fixed Riverheart's stops at a grid's stairs (see the skill's Pitfalls).
//
// Where it came from: Riverheart's src/player/walker.ts (TonyG-VT/riverheart, main 87bc55b,
// 2026-11-26), ported to plain JavaScript. Changed: turnRate, turnEase and speedUp became required
// options instead of Riverheart's built-in numbers; the slide numbers became options. The motion code
// itself is unchanged. Proven by selftest.mjs (Riverheart's walker tests, ported, plus a held key
// against a slanted bank with slides capped at 90 degrees and at 135).

const RAD = Math.PI / 180;

/** The short way round from one heading to another, in degrees, -180 to 180. */
export function angleBetween(from, to) {
    return ((((to - from) % 360) + 540) % 360) - 180;
}

/** The heading that faces along (dx, dz), in degrees: 0 faces +z. */
export function headingOf(dx, dz) {
    return Math.atan2(dx, dz) * 180 / Math.PI;
}

const need = (options, name) => {
    const v = options[name];
    if (!(typeof v === 'number' && Number.isFinite(v) && v > 0)) throw new RangeError(`walker: option ${name} must be a positive number (the game's own tuning)`);
    return v;
};

export class Walker {
    constructor(grid, options) {
        this.grid = grid;
        this.height = need(options, 'height');
        this.stride = need(options, 'stride');
        this.fullSpeed = this.stride * (options.pace ?? 1);
        this.turnRate = need(options, 'turnRate');
        this.turnEase = need(options, 'turnEase');
        this.speedUp = need(options, 'speedUp');
        this.slides = options.slides ?? [25, -25, 50, -50, 75, -75, 90, -90, 105, -105, 120, -120, 135, -135];
        this.slideBack = options.slideBack ?? 100;
        this.slideForget = options.slideForget ?? 45;
        this.slideLeast = options.slideLeast ?? 0.45;
        this.x = 0;
        this.z = 0;
        this.yaw = 0;
        this.speed = 0;
        /** 'idle' | 'path' | 'keys' | 'turn' */
        this.mode = 'idle';
        this.turningOnTheSpot = false;
        this.slideSide = 1;
        this.slid = null;
        this.slidFor = 0;
        this.spin = 0;
        this.corners = [];
        this.next = 0;
        this.endYaw = null;
        this.wish = null;
        this.hurry = 1;
    }

    /** Puts the character somewhere at once, standing still. */
    place(x, z, yaw = this.yaw) {
        this.x = x;
        this.z = z;
        this.yaw = yaw;
        this.speed = 0;
        this.mode = 'idle';
        this.corners = [];
        this.wish = null;
        this.endYaw = null;
    }

    /** Walks through these corners in turn, then turns to endYaw when given. hurry > 1 lets it go faster (to keep up with a moving thing). */
    go(corners, endYaw = null, hurry = 1) {
        this.corners = corners.slice();
        this.next = 0;
        this.endYaw = endYaw;
        this.hurry = Math.max(1, hurry);
        this.wish = null;
        this.mode = corners.length > 0 ? 'path' : endYaw === null ? 'idle' : 'turn';
    }

    /** The corners still ahead. */
    ahead() {
        return this.mode === 'path' ? this.corners.slice(this.next) : [];
    }

    /** Walks the way the keys point: a direction on the ground (any length), or null to stop. */
    steer(direction) {
        const length = direction ? Math.hypot(direction.x, direction.z) : 0;
        if (!direction || length < 1e-6) {
            this.wish = null;
            if (this.mode === 'keys') this.mode = 'idle';
            return;
        }
        this.wish = { x: direction.x / length, z: direction.z / length };
        this.mode = 'keys';
        this.corners = [];
        this.endYaw = null;
        this.hurry = 1;
    }

    /** Turns on the spot to a heading. */
    turnTo(yaw) {
        this.corners = [];
        this.wish = null;
        this.endYaw = yaw;
        this.mode = 'turn';
    }

    /** Stops where it is, slowing to a stop over a moment. */
    stop() {
        this.corners = [];
        this.wish = null;
        this.endYaw = null;
        if (this.mode !== 'idle') this.mode = 'idle';
    }

    /** Stops at once, with no slowing (a scene is about to put the character somewhere). */
    halt() {
        this.stop();
        this.speed = 0;
        this.turningOnTheSpot = false;
    }

    get busy() {
        return this.mode !== 'idle' || this.speed > 1e-3;
    }

    /** How fast the walk clip should play: 1 its own speed, 0 standing. Turning on the spot steps slowly (0.45). */
    clipSpeed() {
        const s = this.speed / this.stride;
        if (s < 0.06) return this.turningOnTheSpot ? 0.45 : 0;
        return Math.max(0.3, s);
    }

    /** One step of dt game seconds. Returns 'arrived', 'blocked' or null. */
    update(dt) {
        this.turningOnTheSpot = false;
        if (dt <= 0) return null;
        let event = null;
        let goal = null;
        let targetSpeed = 0;
        let left = Infinity;
        const brake = this.fullSpeed / this.speedUp;

        if (this.mode === 'path') {
            let corner = this.corners[this.next];
            // passing a corner that isn't the last: on to the next once close
            const pass = Math.max(this.height * 0.12, (this.grid?.cell ?? 0) * 0.9);
            while (corner && this.next < this.corners.length - 1 && Math.hypot(corner.x - this.x, corner.z - this.z) < pass) {
                this.next++;
                corner = this.corners[this.next];
            }
            if (!corner) {
                this.mode = this.endYaw === null ? 'idle' : 'turn';
            } else {
                const dx = corner.x - this.x, dz = corner.z - this.z;
                const distance = Math.hypot(dx, dz);
                left = distance;
                for (let i = this.next + 1; i < this.corners.length; i++) {
                    left += Math.hypot(this.corners[i].x - this.corners[i - 1].x, this.corners[i].z - this.corners[i - 1].z);
                }
                const last = this.next === this.corners.length - 1;
                if (last && distance < this.height * 0.005) {
                    this.arrive(corner);
                    if (this.mode === 'idle') event = 'arrived';
                } else {
                    goal = headingOf(dx, dz);
                    targetSpeed = this.fullSpeed * this.hurry;
                    // slow to a stop at the end, never quite to nothing before it's there
                    targetSpeed = Math.min(targetSpeed, Math.max(this.fullSpeed * 0.14, Math.sqrt(2 * brake * left)));
                }
            }
        } else if (this.mode === 'keys' && this.wish) {
            goal = headingOf(this.wish.x, this.wish.z);
            targetSpeed = this.fullSpeed;
        }

        if (this.mode === 'turn') {
            if (this.endYaw === null) {
                this.mode = 'idle';
            } else {
                goal = this.endYaw;
                if (Math.abs(angleBetween(this.yaw, this.endYaw)) < 0.5 && this.speed < 1e-3) {
                    this.yaw = this.endYaw;
                    this.endYaw = null;
                    this.mode = 'idle';
                    event = 'arrived';
                    goal = null;
                }
            }
        }

        // eased turn: speeds up, never past turnRate, slows to land on the heading
        if (goal !== null) {
            const off = angleBetween(this.yaw, goal);
            const want = Math.sign(off) * Math.min(this.turnRate, Math.sqrt(2 * this.turnEase * Math.abs(off)));
            const most = this.turnEase * dt;
            this.spin += Math.max(-most, Math.min(most, want - this.spin));
            let turn = this.spin * dt;
            if (Math.abs(off) < 0.05 || (Math.sign(turn) === Math.sign(off) && Math.abs(turn) >= Math.abs(off))) {
                turn = off;
                this.spin = 0;
            }
            this.yaw = this.yaw + turn;
            if (this.yaw > 180) this.yaw -= 360;
            if (this.yaw < -180) this.yaw += 360;
            // it walks where it faces: far off (past about 75 degrees), it turns on the spot first
            const offAfter = Math.abs(angleBetween(this.yaw, goal));
            const facing = Math.max(0, Math.min(1, (Math.cos(offAfter * RAD) - 0.25) / 0.75));
            targetSpeed *= facing;
            if (this.mode === 'turn' || (facing < 0.2 && Math.abs(turn) > 0.01)) this.turningOnTheSpot = Math.abs(turn) > 0.01;
        } else {
            this.spin = 0;
        }

        const change = brake * dt;
        if (this.speed < targetSpeed) this.speed = Math.min(targetSpeed, this.speed + change);
        else this.speed = Math.max(targetSpeed, this.speed - change * 1.4);

        if (this.speed > 1e-4) {
            const step = this.speed * dt;
            // the last step of a walk: onto the spot, and stop there
            const end = this.mode === 'path' && this.next === this.corners.length - 1 ? this.corners[this.next] : undefined;
            if (end && Math.hypot(end.x - this.x, end.z - this.z) <= step + this.height * 0.01) {
                const off = Math.abs(angleBetween(this.yaw, headingOf(end.x - this.x, end.z - this.z)));
                if (off < 60 || Math.hypot(end.x - this.x, end.z - this.z) < this.height * 0.01) {
                    this.arrive(end);
                    return this.mode === 'idle' ? 'arrived' : event;
                }
            }
            const fx = Math.sin(this.yaw * RAD), fz = Math.cos(this.yaw * RAD);
            const moved = this.tryStep(fx * step, fz * step, goal);
            if (!moved) {
                this.speed = 0;
                if (this.mode === 'keys') event = 'blocked';
                else if (this.mode === 'path') {
                    this.corners = [];
                    this.mode = 'idle';
                    event = 'blocked';
                }
            }
        }
        if (this.mode === 'idle' && event === null && this.speed <= 1e-4) this.speed = 0;
        return event;
    }

    arrive(at) {
        this.x = at.x;
        this.z = at.z;
        this.speed = 0;
        this.corners = [];
        this.mode = this.endYaw === null ? 'idle' : 'turn';
    }

    /** Moves by (dx, dz) when the body fits there; else slides along what's in the way. False: it can't move. */
    tryStep(dx, dz, goal) {
        const grid = this.grid;
        // a spot it doesn't fit (after a teleport) may still be walked out of
        const fits = (x, z) => !grid || grid.freeAt(x, z) || !grid.freeAt(this.x, this.z);
        if (fits(this.x + dx, this.z + dz)) {
            this.x += dx;
            this.z += dz;
            this.slid = null;
            return true;
        }
        const length = Math.hypot(dx, dz);
        const base = goal ?? this.yaw;
        if (this.slid !== null && Math.abs(angleBetween(this.slidFor, base)) > this.slideForget) this.slid = null;
        for (const keep of this.slid === null ? [false] : [true, false]) {
            for (const turn of this.slides) {
                const side = turn * this.slideSide;
                if (keep && Math.abs(angleBetween(this.slid, base + side)) > this.slideBack) continue;
                const a = (base + side) * RAD;
                const along = length * Math.max(this.slideLeast, Math.cos(turn * RAD));
                const sx = Math.sin(a) * along, sz = Math.cos(a) * along;
                if (fits(this.x + sx, this.z + sz)) {
                    this.x += sx;
                    this.z += sz;
                    this.slideSide = Math.sign(side) || this.slideSide;
                    this.slid = base + side;
                    this.slidFor = base;
                    return true;
                }
            }
        }
        return false;
    }
}
