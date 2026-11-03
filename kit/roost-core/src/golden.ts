// The golden route and the log (kit/roost-core/DESIGN.md, "The log, replay and the golden route"):
// runCase and runJob answer golden jobs (m1-golden-job/1 → m1-golden-result/1), replay checks a build's
// call log against roost-core, and logToCase turns a log into a golden case (m1-roost-golden/1).
// None of these throws for a job, case or log of the wrong shape: what can't be read counts as missing.

import { VERSION, clone, isObj, newRoost } from './core';
import type { Made, State } from './core';
import type { Answer, CaseInput, CaseResult, Entry, GoldenCase, GoldenJob, GoldenResult, GoldenStep, ReplayMismatch, ReplayResult, Snapshot, Thrown } from './types';

/** What createRoost threw: it only ever throws a TypeError or a RangeError. */
function thrownKind(e: unknown): Thrown {
  return e instanceof RangeError ? 'RangeError' : 'TypeError';
}

/** Reads one property, or undefined when it can't be read. */
function read(o: unknown, key: string): unknown {
  try {
    return isObj(o) ? o[key] : undefined;
  } catch {
    return undefined;
  }
}

function hasOwn(o: object, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k);
}

/** JSON equality: arrays in order, objects by their keys in any order. */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!jsonEqual(a[i], b[i])) return false;
    return true;
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (!hasOwn(b, k) || !jsonEqual(a[k], b[k])) return false;
    return true;
  }
  return false;
}

// --- golden jobs ---------------------------------------------------------------------------------------

export function runCase(c: CaseInput): CaseResult {
  const rawName = read(c, 'name');
  const name = typeof rawName === 'string' ? rawName : '';
  let made: Made;
  try {
    made = newRoost(read(c, 'create'), false);
  } catch (e) {
    return { name, threw: thrownKind(e), answers: [] };
  }
  const answers: (Answer | Snapshot)[] = [];
  const steps = read(c, 'steps');
  if (Array.isArray(steps)) {
    for (const s of steps) answers.push(made.roost.call(read(s, 'call') as string, read(s, 'args') as unknown[]));
  }
  return { name, threw: null, answers };
}

export function runJob(job: GoldenJob): GoldenResult {
  const id = read(job, 'id');
  const cases = read(job, 'cases');
  return {
    format: 'm1-golden-result/1',
    job: typeof id === 'string' ? id : '',
    impl: { name: 'roost-core', version: VERSION },
    cases: Array.isArray(cases) ? cases.map((c) => runCase(c as CaseInput)) : [],
  };
}

// --- the log -------------------------------------------------------------------------------------------

function isCreate(e: unknown): boolean {
  return read(e, 'call') === 'createRoost' && read(e, 'seq') === 0;
}

function seqOf(e: unknown): number {
  const s = read(e, 'seq');
  return typeof s === 'number' && Number.isSafeInteger(s) ? s : -1;
}

function callOf(e: unknown): string {
  const c = read(e, 'call');
  return typeof c === 'string' ? c : '?';
}

/** An advance the log says was accepted: its t is the clock it moved to, so no skipped advance goes before it. */
function acceptedAdvance(call: string, answer: unknown): boolean {
  return call === 'advance' && read(answer, 'ok') === true;
}

/** A value as a mismatch reports it: a copy, with undefined, which JSON can't hold, as null. */
function asJson(v: unknown): unknown {
  return v === undefined ? null : clone(v);
}

/**
 * Replays one roost's log (its entries in seq order, createRoost first) and compares every answer.
 * Before every entry but an accepted advance, a silent advance to the entry's t is put back when t is past
 * the clock: a refused advance logs the clock, so the advances skipped before it come back too
 * (DESIGN.md, Changes during build). Besides the answers it checks that the entries are this roost's, that
 * seq counts on by one, and that each entry's t is the clock the call ran at.
 */
export function replay(entries: Entry[]): ReplayResult {
  const list: unknown[] = Array.isArray(entries) ? entries : [];
  const first = list[0];
  if (!isCreate(first)) {
    const actual = first === undefined ? null : { seq: seqOf(first), call: callOf(first) };
    return { ok: false, steps: 0, mismatches: [{ seq: seqOf(first), call: 'createRoost', expected: { seq: 0, call: 'createRoost' }, actual }], snapshot: null };
  }
  const args0 = read(first, 'args');
  let made: Made;
  try {
    made = newRoost(Array.isArray(args0) ? args0[0] : undefined, false);
  } catch (e) {
    return { ok: false, steps: 0, mismatches: [{ seq: 0, call: 'createRoost', expected: asJson(read(first, 'answer')), actual: { threw: thrownKind(e) } }], snapshot: null };
  }
  const roost = made.roost;
  const S: State = made.S;
  const roostNo = read(first, 'roost');
  const mismatches: ReplayMismatch[] = [];
  let steps = 0;
  let nextSeq = 1;
  for (let k = 1; k < list.length; k++) {
    const e = list[k];
    const seq = seqOf(e);
    const call = callOf(e);
    // An entry that isn't an object isn't this roost's either: like one of another roost, it is reported (a roost
    // that can't be read as null) and skipped (Changes during build 12).
    const entryRoost = read(e, 'roost');
    if (!isObj(e) || entryRoost !== roostNo) {
      mismatches.push({ seq, call, expected: { roost: asJson(roostNo) }, actual: { roost: asJson(entryRoost) } });
      continue;
    }
    if (seq !== nextSeq) mismatches.push({ seq, call, expected: { seq: nextSeq }, actual: { seq } });
    nextSeq = seq >= 0 ? seq + 1 : nextSeq + 1;
    const t = read(e, 't');
    const logged = read(e, 'answer');
    if (!acceptedAdvance(call, logged) && typeof t === 'number' && t > S.clock) {
      // A skipped advance changed nothing but the clock, so the one put back here must give no events.
      const silent = roost.advance(t, S.quiet);
      if (!silent.ok || silent.events.length > 0) mismatches.push({ seq, call: 'advance', expected: null, actual: silent });
    }
    const answer = roost.call(call, read(e, 'args') as unknown[]);
    steps += 1;
    if (!jsonEqual(answer, logged)) mismatches.push({ seq, call, expected: asJson(logged), actual: answer });
    // expected is the clock the call ran at, as for roost and seq it is what the entry should hold (Changes during build 12)
    if (t !== S.clock) mismatches.push({ seq, call, expected: { t: S.clock }, actual: { t: asJson(t) } });
  }
  return { ok: mismatches.length === 0, steps, mismatches, snapshot: roost.snapshot() };
}

/**
 * Turns one roost's log into a golden case: the skipped advances come back as steps whose answer is null. It puts
 * them back as replay does, from the clock and quiet of a roost it runs each step on, since Changes during build 2
 * gives the two one rule, so for any log the case makes the calls replay makes. A log whose createRoost entry is
 * missing or whose options throw gives a case that throws, with no steps, as the golden case rules say (DESIGN.md,
 * Golden case files; Changes during build 13).
 */
export function logToCase(entries: Entry[], name: string): GoldenCase {
  const list: unknown[] = Array.isArray(entries) ? entries : [];
  const first = list[0];
  const created = isCreate(first);
  const args0 = read(first, 'args');
  const create = created && Array.isArray(args0) && args0[0] !== undefined ? clone(args0[0]) : null;
  let made: Made;
  try {
    made = newRoost(create, false);
  } catch (e) {
    const throws = thrownKind(e);
    const about = created
      ? `a roost-core call log whose createRoost options throw a ${throws}, so its case has no steps: ${list.length - 1} entries after createRoost`
      : `a roost-core call log with no createRoost entry at seq 0, so its case can only throw: ${list.length} entries`;
    return { format: 'm1-roost-golden/1', name: String(name), about, covers: ['gates.list[G8-math]'], create, create_throws: throws, steps: [] };
  }
  const roost = made.roost;
  const S: State = made.S;
  const roostNo = read(first, 'roost');
  let calls = 0;
  let silent = 0;
  const steps: GoldenStep[] = [];
  for (let k = 1; k < list.length; k++) {
    const e = list[k];
    if (!isObj(e) || read(e, 'roost') !== roostNo) continue;
    const call = callOf(e);
    const rawArgs = read(e, 'args');
    const args = Array.isArray(rawArgs) ? (clone(rawArgs) as unknown[]) : [];
    const t = read(e, 't');
    const answer = read(e, 'answer');
    if (!acceptedAdvance(call, answer) && typeof t === 'number' && t > S.clock) {
      const quiet = S.quiet;
      roost.advance(t, quiet);
      steps.push({ call: 'advance', args: [t, quiet], answer: null });
      silent += 1;
    }
    roost.call(call, clone(args));
    steps.push({ call, args, answer: asJson(answer) as Answer | null });
    calls += 1;
  }
  const about = `a roost-core call log made into a case by logToCase: ${calls} logged calls after createRoost, and ${silent} skipped advances put back unchecked`;
  return { format: 'm1-roost-golden/1', name: String(name), about, covers: ['gates.list[G8-math]'], create, create_throws: null, steps };
}
