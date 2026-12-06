// Shared by the tests: the two builds, the golden cases, and small whole-number helpers. options() makes a roost
// with offers true unless told otherwise, for the tests that try the real game's help; M1's builds make theirs with
// offers false.

import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

export const NODE_DIR = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const ROOST_CORE_DIR = resolve(NODE_DIR, '..');
export const GOLDEN_DIR = join(ROOST_CORE_DIR, 'golden');
/** The real game's cases (test/real-game.test.mjs): 0.12.0's golden-case sources, which make the calls builds never make. */
export const REAL_GAME_CASES_DIR = join(NODE_DIR, 'test', 'real-game', 'cases');
export const MJS = join(ROOST_CORE_DIR, 'roost-core.mjs');
export const JS = join(ROOST_CORE_DIR, 'roost-core.js');

export const API_NAMES = ['version', 'spec', 'IDS', 'TIMINGS', 'SETUPS', 'createRoost', 'runCase', 'runJob', 'replay', 'logToCase'];

/** The ES module build. */
export async function loadEsm() {
  return import(pathToFileURL(MJS).href);
}

/** The classic build, run in a fresh node:vm context; gives its global and the context. */
export function loadClassic() {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(JS, 'utf8'), ctx, { filename: 'roost-core.js' });
  return { api: ctx.M1RoostCore, ctx };
}

/** Both builds, by name. */
export async function loadBoth() {
  return { esm: await loadEsm(), classic: loadClassic().api };
}

export function readGolden() {
  return readdirSync(GOLDEN_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: f, ...JSON.parse(readFileSync(join(GOLDEN_DIR, f), 'utf8')) }));
}

/** A golden case as a job case, without answers. */
export function asJobCase(c) {
  return { name: c.name, create: c.create, steps: c.steps.map((s) => ({ call: s.call, args: s.args })) };
}

/** Compares a CaseResult with a golden case: the throw, the count and every answer not null, as JSON text. */
export function compareCase(c, result) {
  const problems = [];
  if (result.threw !== c.create_throws) problems.push(`createRoost: expected ${c.create_throws}, got ${result.threw}`);
  if (result.answers.length !== c.steps.length) problems.push(`expected ${c.steps.length} answers, got ${result.answers.length}`);
  c.steps.forEach((s, i) => {
    if (s.answer === null) return;
    const want = JSON.stringify(s.answer);
    const got = JSON.stringify(result.answers[i]);
    if (want !== got) problems.push(`step ${i} ${s.call}: expected ${want.slice(0, 400)}, got ${String(got).slice(0, 400)}`);
  });
  return problems;
}

/** A small seeded generator for the tests (roost-core itself never uses randomness). */
export function lcg(seed) {
  let s = BigInt.asUintN(64, BigInt(seed) * 6364136223846793005n + 1442695040888963407n);
  const next = () => {
    s = BigInt.asUintN(64, s * 6364136223846793005n + 1442695040888963407n);
    return Number(s >> 33n); // 31 bits
  };
  return {
    int: (n) => next() % n,
    pick: (list) => list[next() % list.length],
    chance: (k, n) => next() % n < k,
  };
}

/** Every number in v is a safe integer, and v holds only JSON values (no undefined, functions, NaN, -0). */
export function jsonSafeProblems(v, path = 'answer', out = []) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return out;
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v) || Object.is(v, -0)) out.push(`${path} is ${v}`);
    return out;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => jsonSafeProblems(x, `${path}[${i}]`, out));
    return out;
  }
  if (typeof v === 'object') {
    for (const k of Object.keys(v)) {
      if (v[k] === undefined) out.push(`${path}.${k} is undefined`);
      else jsonSafeProblems(v[k], `${path}.${k}`, out);
    }
    return out;
  }
  out.push(`${path} is a ${typeof v}`);
  return out;
}

export const g = (n) => `gearling.${String(n).padStart(2, '0')}`;
export const p = (n) => `perch.${String(n).padStart(2, '0')}`;
export const PERCH_X = [-1280, -640, 0, 640, 1280];
export const PLACES = { roost: { x: 0, z: 0 }, trellis_bottom: { x: -21000, z: 3000 }, perches: [...PERCH_X, ...PERCH_X].map((x) => ({ x, z: 0 })) };
export const options = (extra = {}) => ({ perchCount: 10, homeAtStart: [g(1), g(2), g(3)], places: JSON.parse(JSON.stringify(PLACES)), t: 0, offers: true, ...extra });
