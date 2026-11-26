#!/usr/bin/env node
/**
 * Seeded random numbers that never drift: the same seed gives the same numbers on every machine,
 * every run and every language that ports the three steps (rng.py next to this file is the Python
 * twin, and the self-test proves the two match).
 *
 *   seed text --FNV-1a + Murmur3 finaliser--> 32-bit word --SplitMix32--> 4 words --> sfc32
 *
 * A seed is a whole number or any text; 7 and "7" are the same seed. fork(label) is the stream of
 * "<seed>/<label>" and does not move the parent, so each part of a game can draw from its own stream
 * named after what it is ("child-1/lesson-a/day-2", "<session>#<step>.<index>"), never from the time.
 *
 * Use:  import { createRng } from './rng.mjs'; const r = createRng('child-1/day-2'); r.int(10);
 * CLI:  node rng.mjs SEED [COUNT]     prints the first COUNT (default 5) u32 values, one per line
 *
 * Ported 2026-11-26 from Riverheart's src/math/rng.ts (TypeScript, the game's MathCore), bit for bit:
 * scripts/selftest.mjs checks it against the values pinned in Riverheart's test/math/rng.test.ts.
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const TWO_32 = 0x100000000;

/** The seed as text: a safe whole number or a string. Anything else throws. */
export function seedText(seed) {
  if (typeof seed === 'number') {
    if (!Number.isSafeInteger(seed)) throw new TypeError(`a seed must be a whole number or text, got ${String(seed)}`);
    return String(seed);
  }
  if (typeof seed !== 'string') throw new TypeError('a seed must be a whole number or text');
  return seed;
}

/** FNV-1a over the text's UTF-16 code units, then MurmurHash3's finaliser to spread the bits. */
export function hash32(text) {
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

function splitmix32(seed) {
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

/** sfc32 (Chris Doty-Humphrey's Small Fast Counting generator, 32-bit words). */
function sfc32(a, b, c, d) {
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

/**
 * A seeded stream: { seed, u32(), int(n), pick(items), shuffle(items), fork(label) }.
 * int(n) has no modulo bias (rejection sampling); shuffle is Fisher-Yates on a copy.
 */
export function createRng(seed) {
  const text = seedText(seed);
  const mix = splitmix32(hash32(text));
  const next = sfc32(mix(), mix(), mix(), mix());
  for (let i = 0; i < 12; i++) next();
  const rng = {
    seed: text,
    u32: () => next(),
    int(n) {
      if (!Number.isInteger(n) || n < 1 || n > TWO_32) throw new RangeError(`int(n) needs a whole number from 1 to 2^32, got ${String(n)}`);
      const limit = Math.floor(TWO_32 / n) * n;
      let x = next();
      while (x >= limit) x = next();
      return x % n;
    },
    pick(items) {
      if (items.length === 0) throw new RangeError('pick() needs at least one item');
      return items[rng.int(items.length)];
    },
    shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    fork: (label) => createRng(`${text}/${label}`),
  };
  return rng;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [seedArg, countArg] = process.argv.slice(2);
  if (seedArg === undefined) {
    console.error('usage: node rng.mjs SEED [COUNT]');
    process.exit(2);
  }
  // A seed that looks like a whole number is that number (7 and "7" are one seed anyway).
  const r = createRng(seedArg);
  const count = Number(countArg ?? 5);
  for (let i = 0; i < count; i++) console.log(r.u32());
}
