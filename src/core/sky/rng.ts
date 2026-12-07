// Seeded random numbers that never drift, for the sky's layouts (where the stand-in islands sit, how a slack thread
// tangles, where the cloud wisps hang): a TypeScript copy of the studio's generator
// (~/.claude/skills/game-mechanics/scripts/rng.mjs, ported bit for bit from Riverheart's src/math/rng.ts; Tassel's
// src/actors/tassel/core/rng.ts is the same copy). The seed text, FNV-1a with MurmurHash3's finaliser, SplitMix32 to
// four words, then sfc32. The same seed gives the same sky on every machine and every run. Never Math.random.

const TWO_32 = 0x100000000;

export interface Rng {
    readonly seed: string;
    /** The next 32-bit word. */
    u32(): number;
    /** A number in [0, 1). */
    float(): number;
    /** A number in [lo, hi). */
    range(lo: number, hi: number): number;
    /** The stream "<seed>/<label>", which doesn't move this one. */
    fork(label: string): Rng;
}

export function seedText(seed: number | string): string {
    if (typeof seed === 'number') {
        if (!Number.isSafeInteger(seed)) throw new TypeError(`a seed must be a whole number or text, got ${String(seed)}`);
        return String(seed);
    }
    return seed;
}

/** FNV-1a over the text's UTF-16 code units, then MurmurHash3's finaliser. */
export function hash32(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
}

function splitmix32(seed: number): () => number {
    let a = seed | 0;
    return () => {
        a = (a + 0x9e3779b9) | 0;
        let t = a ^ (a >>> 16);
        t = Math.imul(t, 0x21f0aaad);
        t ^= t >>> 15;
        t = Math.imul(t, 0x735a2d97);
        t ^= t >>> 15;
        return t >>> 0;
    };
}

function sfc32(a0: number, b0: number, c0: number, d0: number): () => number {
    let a = a0, b = b0, c = c0, d = d0;
    return () => {
        a |= 0; b |= 0; c |= 0; d |= 0;
        const t = (((a + b) | 0) + d) | 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        c = (c + t) | 0;
        return t >>> 0;
    };
}

export function createRng(seed: number | string): Rng {
    const text = seedText(seed);
    const mix = splitmix32(hash32(text));
    const next = sfc32(mix(), mix(), mix(), mix());
    for (let i = 0; i < 12; i++) next();
    return {
        seed: text,
        u32: () => next(),
        float: () => next() / TWO_32,
        range: (lo, hi) => lo + (hi - lo) * (next() / TWO_32),
        fork: (label) => createRng(`${text}/${label}`)
    };
}
