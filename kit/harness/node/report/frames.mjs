// Frame times (kit/harness/DESIGN.md §9.1; kit/m1-roost.yaml measurement.frame_times): the intervals between
// the distinct requestAnimationFrame timestamps of consecutive drawn frames inside a phase, with nearest-rank
// percentiles. The thresholds (G4's two and the frame cap) come from kit data, so the share keys follow the
// spec's numbers (under_17, under_20, under_15 with 0.12.0's numbers).

import { percentile, round } from './util.mjs';

/**
 * Phase windows from the probe's phases stream: [{ name, load, start, end, open }], in start order. A start
 * with no end runs to the end of its load's frames and is marked open. Repeated names (R7-playthrough#1, #2 …)
 * are separate phases; a phase never spans two page loads.
 */
export function phaseWindows(phases, frames = []) {
  const lastOf = new Map();
  for (const f of frames) {
    const at = f.raf ?? f.call;
    if (typeof at === 'number') lastOf.set(f.load, Math.max(lastOf.get(f.load) ?? -Infinity, at));
  }
  const open = new Map();
  const out = [];
  for (const p of phases ?? []) {
    const key = `${p.load ?? 1}:${p.name}`;
    if (p.edge === 'start') {
      const w = { name: p.name, load: p.load ?? 1, start: p.t, end: lastOf.get(p.load ?? 1) ?? Infinity, open: true };
      open.set(key, w);
      out.push(w);
    } else if (p.edge === 'end') {
      const w = open.get(key);
      if (w) {
        w.end = p.t;
        w.open = false;
        open.delete(key);
      }
    }
  }
  return out.sort((a, b) => a.load - b.load || a.start - b.start);
}

/** The base name of a phase: R7-playthrough#2 → R7-playthrough. */
export const phaseBase = (name) => String(name).replace(/#\d+$/, '');

/**
 * Frame intervals inside a window (§9.1): the gaps between the distinct rAF timestamps of drawn frames, one frame
 * per timestamp. A further drawn() at a timestamp already drawn at (or before) is counted as sameRaf and is never an
 * interval, so extra calls in one callback can't add 0 ms intervals (review findings, 2026-11-05). A drawn() with no
 * rAF timestamp (outside a rAF callback: after an await, in a timer, in a worker's message) is counted as outside
 * and skipped without breaking the chain, so the next rAF-timed frame's interval spans the time it hid. callIntervals
 * are the gaps between every drawn() call's own time in the window, the only timing a chain with no rAF times has.
 */
export function intervalsIn(frames, w) {
  const intervals = [];
  const callIntervals = [];
  let outside = 0;
  let sameRaf = 0;
  let prev = null;
  let prevCall = null;
  for (const f of frames) {
    if (f.load !== w.load) continue;
    const at = f.raf ?? f.call;
    if (typeof at !== 'number' || at < w.start || at > w.end) continue;
    if (typeof f.call === 'number') {
      if (prevCall !== null) callIntervals.push(f.call - prevCall);
      prevCall = f.call;
    }
    if (f.raf === null) {
      outside += 1;
      continue;
    }
    if (prev !== null) {
      if (f.raf <= prev) {
        sameRaf += 1;
        continue;
      }
      intervals.push(f.raf - prev);
    }
    prev = f.raf;
  }
  return { intervals, outside, sameRaf, callIntervals };
}

/** The share keys, named from the spec's numbers: under_<ms>. */
export function shareKeys(kit) {
  const n = kit?.n ?? {};
  return { g4a: `under_${n.g4_17_ms}`, g4b: `under_${n.g4_20_ms}`, cap: `under_${n.frame_cap_ms}` };
}

/** n, p50, p95, p99 and the shares under G4's two limits and the frame cap ("under" means less than). */
export function frameStats(intervals, kit, extra = {}) {
  const n = kit?.n ?? {};
  const sorted = Float64Array.from(intervals).sort();
  const count = sorted.length;
  const under = (ms) => {
    if (!count || typeof ms !== 'number') return null;
    let k = 0;
    for (const v of sorted) if (v < ms) k += 1;
    return round(k / count, 6);
  };
  const keys = shareKeys(kit);
  return {
    n: count,
    p50: round(percentile(sorted, 50), 4),
    p95: round(percentile(sorted, 95), 4),
    p99: round(percentile(sorted, 99), 4),
    [keys.g4a]: under(n.g4_17_ms),
    [keys.g4b]: under(n.g4_20_ms),
    [keys.cap]: under(n.frame_cap_ms),
    outside_raf: extra.outside ?? 0,
    same_raf: extra.sameRaf ?? 0,
    // a chain with no rAF times (every drawn() outside a rAF callback: a worker build, gap 53): its call times'
    // intervals, as evidence only (no gate judges them)
    ...(count === 0 && extra.callIntervals?.length ? { call_times: callStats(extra.callIntervals) } : {}),
  };
}

function callStats(list) {
  const sorted = Float64Array.from(list).sort();
  return { n: sorted.length, p50: round(percentile(sorted, 50), 4), p95: round(percentile(sorted, 95), 4), p99: round(percentile(sorted, 99), 4) };
}

/** Frame statistics for every phase of a run: { "<phase>": stats } (a phase name repeated in a later load gets @load<k>). */
export function phaseFrameStats(run, kit) {
  const out = {};
  for (const w of phaseWindows(run.phases, run.frames)) {
    const { intervals, outside, sameRaf, callIntervals } = intervalsIn(run.frames, w);
    const key = out[w.name] ? `${w.name}@load${w.load}` : w.name;
    out[key] = frameStats(intervals, kit, { outside, sameRaf, callIntervals });
    if (w.open) out[key].open = true;
  }
  return out;
}
