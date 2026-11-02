// Frame times (kit/harness/DESIGN.md §9.1; kit/m1-roost.yaml measurement.frame_times): the intervals between
// the requestAnimationFrame timestamps of consecutive drawn frames, inside a phase, with nearest-rank percentiles.
// The thresholds (G4's two and the frame cap) come from kit data, so the share keys follow the spec's numbers.

import { percentile, round } from './util.mjs';

/**
 * Phase windows from the probe's phases stream: [{ name, start, end }], in start order. A start with no end
 * runs to `endOfRun` (and is marked open). Repeated names (R7-playthrough#1, #2 …) are separate phases.
 */
export function phaseWindows(phases, endOfRun = Infinity) {
  const open = new Map();
  const out = [];
  for (const p of phases ?? []) {
    if (p.edge === 'start') {
      const w = { name: p.name, start: p.t, end: endOfRun, open: true };
      open.set(p.name, w);
      out.push(w);
    } else if (p.edge === 'end') {
      const w = open.get(p.name);
      if (w) {
        w.end = p.t;
        w.open = false;
        open.delete(p.name);
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The base name of a phase: R7-playthrough#2 → R7-playthrough. */
export const phaseBase = (name) => String(name).replace(/#\d+$/, '');

/**
 * The drawn frames as [n, raf_ts|null, call_ts]: the probe's frames stream in measure runs, else the state
 * reads of check runs (one per drawn frame; their t stands in for the call time, with no rAF time).
 */
export function drawnFrames(run) {
  if (Array.isArray(run.frames) && run.frames.length) return run.frames;
  if (Array.isArray(run.states) && run.states.length) return run.states.map((s) => [s.n, null, s.t]);
  return [];
}

/** Frame intervals inside a window. A frame drawn outside a rAF callback breaks the chain and is counted. */
export function intervalsIn(frames, window) {
  const intervals = [];
  let outside = 0;
  let sameRaf = 0;
  let prev = null;
  for (const f of frames) {
    const raf = f[1];
    const at = raf ?? f[2];
    if (typeof at !== 'number' || at < window.start || at > window.end) continue;
    if (raf === null || raf === undefined) {
      outside += 1;
      prev = null;
      continue;
    }
    if (prev !== null) {
      const d = raf - prev;
      if (d === 0) sameRaf += 1;
      intervals.push(d);
    }
    prev = raf;
  }
  return { intervals, outside, sameRaf };
}

/** The share keys, named from the spec's numbers: under_<ms>. */
export function shareKeys(kit) {
  const n = kit?.n ?? {};
  return {
    g4a: `under_${n.g4_17_ms}`,
    g4b: `under_${n.g4_20_ms}`,
    cap: `under_${n.frame_cap_ms}`,
  };
}

/** n, p50, p95, p99 and the shares under G4's two limits and the frame cap. */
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
  };
}

/** Frame statistics for every phase of a run: { "<phase>": stats }. */
export function phaseFrameStats(run, kit) {
  const frames = drawnFrames(run);
  const lastT = frames.length ? frames[frames.length - 1][1] ?? frames[frames.length - 1][2] : Infinity;
  const out = {};
  for (const w of phaseWindows(run.phases, lastT)) {
    const { intervals, outside, sameRaf } = intervalsIn(frames, w);
    out[w.name] = frameStats(intervals, kit, { outside, sameRaf });
    if (w.open) out[w.name].open = true;
  }
  return out;
}

/**
 * The drawn frames after a time t (page ms), in order: [{ n, t }]. Uses the call time of each drawn() (the
 * frames stream) or the state read time (check runs).
 */
export function framesAfter(frames, t, count) {
  const out = [];
  for (const f of frames) {
    const at = f[2];
    if (typeof at === 'number' && at > t) {
      out.push({ n: f[0], t: at });
      if (out.length >= count) break;
    }
  }
  return out;
}
