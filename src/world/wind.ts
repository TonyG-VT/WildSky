// The one wind over Highwind Haven, engine-free, so the grass's shader, Tassel's tail and anything else that
// moves in the wind all read the same air (pieces.md fx.wind: "grass, flowers and Tassel's tail moving in the
// real wind"; the contract's ambient world: "grass and flowers moving in the wind").
//
// What it is made of:
//   - the island's gust curve, haven-wind.json (made by tools/art/m1/world/wind.py for the built ground,
//     aw-world-haven-ground: ten samples a second, looping every 60 s, a lull of about 0.3 and seven gusts),
//     read as the wind's strength at the roost; a gust reaches a point upwind sooner and a point downwind
//     later, travelling with the wind;
//   - streaks: the gust is stronger in some places than others, in patches drawn out along the wind and
//     drifting with it, so a gust presses lighter streaks through the grass. They are patches, never long
//     bands across the wind: the slice contract keeps grass rolling in long waves for the windmill's repair
//     ("the gusts become long waves through the grass"; kit/m1-roost.yaml grass.wind);
//   - the windmill's jolt: a choppy gust that runs out from a point, flattening the grass as it passes and
//     shaking as it goes (the demo design, part 9, extra 4: "Every jerk sends a choppy gust through the
//     grass"; roost-lesson.md, beat 5: "a gust flattens the grass"). Whoever owns the windmill calls jolt().
//
// The grass shader (grass/shader.ts) computes exactly these formulas on the graphics chip; keep the two in
// step (the constants below are handed to it as uniforms, and test/world/grass/wind.test.ts pins them).

export interface WindCurveFile {
    readonly format: string;
    readonly direction: { readonly vector: readonly number[] };
    readonly sample_rate_hz: number;
    readonly loop_seconds: number;
    readonly lull: number;
    readonly samples: readonly number[];
}

export interface WindSample {
    /** Which way the air pushes here, a unit vector across the ground (x, z). */
    readonly dirX: number;
    readonly dirZ: number;
    /** How hard, 0 (still) to about 2 (a jolt at its peak); the island's own gusts stay under about 1.45. */
    readonly strength: number;
}

export interface JoltOptions {
    /** Game seconds when it leaves its origin. */
    readonly at: number;
    /** Where it starts (the windmill), across the ground. */
    readonly x: number;
    readonly z: number;
    /** How hard at its peak (default 1.5, enough to flatten long grass). */
    readonly strength?: number;
    /** How long it presses any one spot, in seconds (default 3). */
    readonly seconds?: number;
    /** How fast its front runs out, in metres a second (default 9). */
    readonly speed?: number;
}

export interface Jolt {
    readonly at: number;
    readonly x: number;
    readonly z: number;
    readonly strength: number;
    readonly seconds: number;
    readonly speed: number;
}

/** How fast a gust travels with the wind, metres a second: a fresh breeze over open ground. */
export const GUST_SPEED = 6.5;
/** The streak pattern: noise frequencies along and across the wind, per metre. Lower along = longer streaks. */
export const STREAK_ALONG = 0.075;
export const STREAK_ACROSS = 0.21;
/** The streaks' range: the gust's strength is scaled between these. */
export const STREAK_LOW = 0.55;
export const STREAK_HIGH = 1.45;

// ------------------------------------------------------------------------------------------------ noise

/** The fractional part, as the shader's fract(). */
const fract = (v: number): number => v - Math.floor(v);

/**
 * A hash of a 2D point to 0..1 with no sine in it (WebKit's WebGPU promises sin() only from -pi to pi, and a
 * sine hash goes blocky there: the look-and-light skill's pitfall). The same arithmetic as the shader's awHash.
 */
export function hash2(x: number, y: number): number {
    let qx = fract(x * 0.1031), qy = fract(y * 0.1031), qz = fract(x * 0.1031);
    const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
    qx += d; qy += d; qz += d;
    return fract((qx + qy) * qz);
}

/** Smooth value noise, 0..1. The same as the shader's awNoise. */
export function noise2(x: number, y: number): number {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}

const smoothstep = (lo: number, hi: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------------------------------------ wind

export class Wind {
    /** Which way the wind blows to, unit, across the ground. */
    readonly dirX: number;
    readonly dirZ: number;
    readonly loopSeconds: number;
    readonly sampleRate: number;
    readonly lull: number;
    /** The gust curve: strength 0..1 at the roost, `sampleRate` samples a second over `loopSeconds`. */
    readonly samples: Float32Array;
    private joltNow: Jolt | null = null;

    constructor(file: WindCurveFile) {
        if (!Array.isArray(file.samples) || file.samples.length < 2) throw new Error('wind: the curve has no samples');
        if (!(file.sample_rate_hz > 0) || !(file.loop_seconds > 0)) throw new Error('wind: the curve needs a rate and a loop');
        const vx = file.direction.vector[0] ?? 0, vz = file.direction.vector[2] ?? 0;
        const len = Math.hypot(vx, vz);
        if (!(len > 0)) throw new Error('wind: the direction is zero');
        this.dirX = vx / len;
        this.dirZ = vz / len;
        this.loopSeconds = file.loop_seconds;
        this.sampleRate = file.sample_rate_hz;
        this.lull = file.lull;
        this.samples = Float32Array.from(file.samples);
    }

    /** The gust curve at curve time `t` (seconds), looping, read between samples as the file says. */
    curve(t: number): number {
        const n = this.samples.length;
        const loop = ((t % this.loopSeconds) + this.loopSeconds) % this.loopSeconds;
        const f = loop * this.sampleRate;
        const i = Math.floor(f) % n;
        const j = (i + 1) % n;
        const u = f - Math.floor(f);
        return this.samples[i]! + (this.samples[j]! - this.samples[i]!) * u;
    }

    /** The island's own gusts at a point: the curve arriving with the wind, in streaks. */
    gust(t: number, x: number, z: number): number {
        const along = x * this.dirX + z * this.dirZ;
        const across = -x * this.dirZ + z * this.dirX;
        const base = this.curve(t - along / GUST_SPEED);
        const streak = noise2((along - t * GUST_SPEED) * STREAK_ALONG, across * STREAK_ACROSS);
        return base * (STREAK_LOW + (STREAK_HIGH - STREAK_LOW) * streak);
    }

    /** Sends the windmill's choppy gust out from a point. A new jolt replaces one still running. */
    jolt(options: JoltOptions): Jolt {
        const j: Jolt = {
            at: options.at, x: options.x, z: options.z,
            strength: options.strength ?? 1.5,
            seconds: options.seconds ?? 3,
            speed: options.speed ?? 9
        };
        if (!(j.seconds > 0) || !(j.speed > 0) || !(j.strength >= 0)) throw new Error('wind: a jolt needs seconds, speed and strength above 0');
        this.joltNow = j;
        return j;
    }

    /** The jolt running now, if any (the grass hands it to its shader). */
    get currentJolt(): Jolt | null {
        return this.joltNow;
    }

    /** Ends the jolt early (a rewind, a new place). */
    calm(): void {
        this.joltNow = null;
    }

    /** How hard the jolt presses a point at time t, 0 when it hasn't come or has passed. */
    joltAt(t: number, x: number, z: number): number {
        const j = this.joltNow;
        if (!j) return 0;
        const dist = Math.hypot(x - j.x, z - j.z);
        const since = t - j.at - dist / j.speed;
        if (since <= 0 || since >= j.seconds + 1.2) return 0;
        const rise = smoothstep(0, 0.25, since);
        const fall = 1 - smoothstep(j.seconds, j.seconds + 1.2, since);
        // choppy: it shakes about three times a second, differently from place to place
        const chop = 0.62 + 0.38 * noise2(t * 3.1 + x * 0.37, z * 0.37 + 17.0);
        return j.strength * rise * fall * chop;
    }

    /** The whole wind at a point: the island's gusts plus any jolt, as one push. */
    at(t: number, x: number, z: number): WindSample {
        const g = this.gust(t, x, z);
        let px = this.dirX * g, pz = this.dirZ * g;
        const j = this.joltNow;
        if (j) {
            const k = this.joltAt(t, x, z);
            if (k > 0) {
                const dx = x - j.x, dz = z - j.z, d = Math.hypot(dx, dz);
                // at the origin itself the jolt blows the way the island's wind does
                const ox = d > 1e-6 ? dx / d : this.dirX, oz = d > 1e-6 ? dz / d : this.dirZ;
                px += ox * k;
                pz += oz * k;
            }
        }
        const s = Math.hypot(px, pz);
        return s > 1e-9 ? { dirX: px / s, dirZ: pz / s, strength: s } : { dirX: this.dirX, dirZ: this.dirZ, strength: 0 };
    }
}
