// The trail map: where things moving through the grass have pressed it down, engine-free.
//
// Grassworks keeps a small top-down map round the camera, paints soft discs into it where characters touch
// the ground, and fades it back toward zero each frame; every blade reads it and bends over. Two flaws the kit
// names (kit/m1-roost.yaml, grass.fixes F2): its blades fall in random directions and spring straight back, so
// there are no trails, and its fading is per frame, so it runs faster at a higher frame rate. Ours:
//   - each cell remembers when it was pressed, how hard and which way, so the grass bends away from whoever
//     went through, along their path (outward at the sides, forward in the middle);
//   - it recovers on game time, in two parts: about a third springs back within half a second, the rest stays
//     down for a moment and then rises smoothly, gone within about twelve seconds (F2: "visible for at least
//     2 seconds after the character passes and gone within 20 seconds, rising smoothly, without a snap");
//   - the map wraps round (each world cell always lands in the same slot), so following the player never
//     copies the map: only the strips that come into view are cleared.
// What the shader gets, per cell, as four bytes: the push (x and z, scaled by its strength, so blending
// neighbours stays right), the strength, and a spare channel.

export interface TrailOptions {
    /** Metres a cell. */
    readonly cell: number;
    /** Cells a side (the map covers cell x cells metres, centred on the player). */
    readonly cells: number;
    /** Share of a press that springs back at once, and how quickly (seconds, e-folding). */
    readonly springShare?: number;
    readonly springSeconds?: number;
    /** The rest stays fully down this long, then rises smoothly over riseSeconds. */
    readonly holdSeconds?: number;
    readonly riseSeconds?: number;
}

export interface TrailSample {
    readonly strength: number;
    readonly dirX: number;
    readonly dirZ: number;
}

const smooth = (lo: number, hi: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
};
const mod = (a: number, n: number): number => ((a % n) + n) % n;

export class TrailMap {
    readonly cell: number;
    readonly cells: number;
    readonly springShare: number;
    readonly springSeconds: number;
    readonly holdSeconds: number;
    readonly riseSeconds: number;
    /** The four bytes a cell for the shader's texture, rows of `cells`, slot (i mod cells, j mod cells). */
    readonly bytes: Uint8Array;
    /** True when bytes changed since the last take(). */
    dirty = true;
    /** The window's lowest cell (world cell numbers). */
    private ox = 0;
    private oz = 0;
    private placed = false;
    private readonly t0: Float64Array;
    private readonly w: Float32Array;
    private readonly dx: Float32Array;
    private readonly dz: Float32Array;
    private readonly live: Uint8Array;
    private active: number[] = [];
    private lastNow = -Infinity;

    constructor(options: TrailOptions) {
        if (!(options.cell > 0) || !Number.isInteger(options.cells) || options.cells < 8) throw new Error('trails: bad cell or cells');
        this.cell = options.cell;
        this.cells = options.cells;
        this.springShare = options.springShare ?? 0.3;
        this.springSeconds = options.springSeconds ?? 0.22;
        this.holdSeconds = options.holdSeconds ?? 1.4;
        this.riseSeconds = options.riseSeconds ?? 10;
        const n = this.cells * this.cells;
        this.t0 = new Float64Array(n);
        this.w = new Float32Array(n);
        this.dx = new Float32Array(n);
        this.dz = new Float32Array(n);
        this.live = new Uint8Array(n);
        this.bytes = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) { this.bytes[i * 4] = 128; this.bytes[i * 4 + 1] = 128; }
    }

    /** Metres the map covers, side to side. */
    get span(): number {
        return this.cell * this.cells;
    }

    /** The window's middle in world metres (x, z). */
    get centre(): { x: number; z: number } {
        return { x: (this.ox + this.cells / 2) * this.cell, z: (this.oz + this.cells / 2) * this.cell };
    }

    /** How much of a press is left `age` seconds after it, 0..1. */
    recovery(age: number): number {
        if (age <= 0) return 1;
        const spring = this.springShare * Math.exp(-age / this.springSeconds);
        const stay = (1 - this.springShare) * (1 - smooth(this.holdSeconds, this.holdSeconds + this.riseSeconds, age));
        return spring + stay;
    }

    /** Moves the window to keep (x, z) near its middle; clears the strips that come in. */
    follow(x: number, z: number): void {
        const n = this.cells;
        const want = (v: number): number => Math.floor(v / this.cell) - Math.floor(n / 2);
        const nx = want(x), nz = want(z);
        if (!this.placed) { this.ox = nx; this.oz = nz; this.placed = true; return; }
        // only move once the player is a few metres off the middle, so the window rarely moves
        const slack = Math.max(2, Math.floor(2 / this.cell));
        if (Math.abs(nx - this.ox) < slack && Math.abs(nz - this.oz) < slack) return;
        const sx = nx - this.ox, sz = nz - this.oz;
        if (Math.abs(sx) >= n || Math.abs(sz) >= n) {
            this.clearAll();
        } else {
            // columns (world i) entering: [old end, new end) when moving +, [new start, old start) when moving -
            const from = sx > 0 ? this.ox + n : nx, to = sx > 0 ? nx + n : this.ox;
            for (let i = from; i < to; i++) this.clearColumn(mod(i, n));
            const fromZ = sz > 0 ? this.oz + n : nz, toZ = sz > 0 ? nz + n : this.oz;
            for (let j = fromZ; j < toZ; j++) this.clearRow(mod(j, n));
        }
        this.ox = nx;
        this.oz = nz;
    }

    /** Whether a world point lies inside the window (cells kept a cell in from its edges). */
    inside(x: number, z: number): boolean {
        const i = Math.floor(x / this.cell), j = Math.floor(z / this.cell);
        return i > this.ox && i < this.ox + this.cells - 1 && j > this.oz && j < this.oz + this.cells - 1;
    }

    /**
     * Presses the grass round a point. `weight` 0..1 is how hard (a hidden Gearling only rustles it), (vx, vz)
     * how it is moving (metres a second); `now` is the game's time in seconds; `core` the share of the radius
     * pressed fully (the rest fades to the edge).
     */
    press(x: number, z: number, radius: number, weight: number, vx: number, vz: number, now: number, core = 0.35): void {
        if (!(radius > 0) || !(weight > 0) || !this.placed) return;
        const n = this.cells, c = this.cell;
        const speed = Math.hypot(vx, vz);
        const moving = speed > 0.15;
        const fx = moving ? vx / speed : 0, fz = moving ? vz / speed : 0;
        const i0 = Math.max(this.ox + 1, Math.floor((x - radius) / c)), i1 = Math.min(this.ox + n - 2, Math.floor((x + radius) / c));
        const j0 = Math.max(this.oz + 1, Math.floor((z - radius) / c)), j1 = Math.min(this.oz + n - 2, Math.floor((z + radius) / c));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const px = (i + 0.5) * c - x, pz = (j + 0.5) * c - z;
                const d = Math.hypot(px, pz);
                if (d >= radius) continue;
                const k = weight * (1 - smooth(radius * core, radius, d));
                if (k <= 0.004) continue;
                const s = mod(j, n) * n + mod(i, n);
                const now0 = this.live[s] ? this.w[s]! * this.recovery(now - this.t0[s]!) : 0;
                if (k < now0) continue;
                // which way this cell's blades fall: along the path, splayed outward at the sides
                let ux: number, uz: number;
                if (moving) {
                    const along = px * fx + pz * fz;
                    const sideX = px - along * fx, sideZ = pz - along * fz;
                    ux = fx + (sideX / radius) * 1.6;
                    uz = fz + (sideZ / radius) * 1.6;
                } else {
                    ux = px; uz = pz;
                }
                const ul = Math.hypot(ux, uz);
                if (ul > 1e-6) {
                    this.dx[s] = ux / ul;
                    this.dz[s] = uz / ul;
                } else if (!this.live[s]) {
                    this.dx[s] = 0;
                    this.dz[s] = 0;
                }
                this.t0[s] = now;
                this.w[s] = k;
                if (!this.live[s]) { this.live[s] = 1; this.active.push(s); }
            }
        }
    }

    /**
     * Writes every live cell's bytes for `now`; cells that have recovered leave the list. If the game's time has
     * gone back (a rewind, a restart), every press is forgotten, so nothing stays pressed waiting for the clock.
     */
    update(now: number): void {
        if (now < this.lastNow - 0.25) this.clearAll();
        this.lastNow = now;
        const keep: number[] = [];
        const b = this.bytes;
        for (const s of this.active) {
            const st = this.w[s]! * this.recovery(now - this.t0[s]!);
            const o = s * 4;
            if (st <= 0.004) {
                this.live[s] = 0;
                b[o] = 128; b[o + 1] = 128; b[o + 2] = 0;
                this.dirty = true;
                continue;
            }
            keep.push(s);
            b[o] = Math.round((0.5 + 0.5 * this.dx[s]! * st) * 255);
            b[o + 1] = Math.round((0.5 + 0.5 * this.dz[s]! * st) * 255);
            b[o + 2] = Math.round(st * 255);
            this.dirty = true;
        }
        this.active = keep;
    }

    /** How pressed the grass is at a world point right now (for bots and checks). */
    sample(x: number, z: number, now: number): TrailSample {
        if (!this.placed || !this.inside(x, z)) return { strength: 0, dirX: 0, dirZ: 0 };
        const n = this.cells;
        const s = mod(Math.floor(z / this.cell), n) * n + mod(Math.floor(x / this.cell), n);
        if (!this.live[s]) return { strength: 0, dirX: 0, dirZ: 0 };
        return { strength: this.w[s]! * this.recovery(now - this.t0[s]!), dirX: this.dx[s]!, dirZ: this.dz[s]! };
    }

    /** Cells still recovering. */
    get liveCells(): number {
        return this.active.length;
    }

    /** Forgets every press (a new place, a rewind). */
    clearAll(): void {
        for (const s of this.active) this.clearSlot(s);
        this.active = [];
        this.dirty = true;
    }

    private clearSlot(s: number): void {
        this.live[s] = 0;
        this.w[s] = 0;
        const o = s * 4;
        this.bytes[o] = 128; this.bytes[o + 1] = 128; this.bytes[o + 2] = 0;
    }

    private clearColumn(col: number): void {
        const n = this.cells;
        for (let row = 0; row < n; row++) { const s = row * n + col; if (this.live[s]) this.clearSlot(s); }
        this.active = this.active.filter((s) => this.live[s] === 1);
        this.dirty = true;
    }

    private clearRow(row: number): void {
        const n = this.cells;
        for (let col = 0; col < n; col++) { const s = row * n + col; if (this.live[s]) this.clearSlot(s); }
        this.active = this.active.filter((s) => this.live[s] === 1);
        this.dirty = true;
    }
}
