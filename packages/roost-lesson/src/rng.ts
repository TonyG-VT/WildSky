// Seeded random numbers that never drift: the same seed gives the same numbers on every machine.
// seed text --FNV-1a + Murmur3 finaliser--> 32-bit word --SplitMix32--> 4 words --> sfc32.
// Copied from the studio's game-mechanics skill (scripts/rng.mjs, itself ported bit for bit from
// Riverheart's src/math/rng.ts), typed. The lesson uses it only to order each line kind's variants, so the
// same lesson seed always plays the same variants in the same order. It never reads the time.

export interface Rng {
  readonly seed: string;
  u32(): number;
  int(n: number): number;
  shuffle<T>(items: readonly T[]): T[];
  fork(label: string): Rng;
}

const TWO_32 = 0x100000000;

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
  let a = a0 | 0;
  let b = b0 | 0;
  let c = c0 | 0;
  let d = d0 | 0;
  return () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
}

export function createRng(seed: string | number): Rng {
  const text = typeof seed === 'number' ? String(seed) : seed;
  const mix = splitmix32(hash32(text));
  const next = sfc32(mix(), mix(), mix(), mix());
  for (let i = 0; i < 12; i++) next();
  const rng: Rng = {
    seed: text,
    u32: () => next(),
    int(n: number): number {
      if (!Number.isInteger(n) || n < 1 || n > TWO_32) throw new RangeError(`int(n) needs a whole number from 1 to 2^32, got ${String(n)}`);
      const limit = Math.floor(TWO_32 / n) * n;
      let x = next();
      while (x >= limit) x = next();
      return x % n;
    },
    shuffle<T>(items: readonly T[]): T[] {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        const tmp = out[i] as T;
        out[i] = out[j] as T;
        out[j] = tmp;
      }
      return out;
    },
    fork: (label: string) => createRng(`${text}/${label}`),
  };
  return rng;
}
