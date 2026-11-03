// The window check of measured runs (DESIGN.md §5.4, gap 22): innerWidth, innerHeight and devicePixelRatio
// must equal kit.window, and the rAF callback rate over 2 s must be within ±3% of m1-hz. A run that fails it
// is void: a harness or machine fault, run again (§7.9). pages/window.html makes the same check by hand for
// Safari's setup.

import { WINDOW_RAF_MS, WINDOW_RAF_TOLERANCE } from './consts.ts';
import type { KitData } from './types.ts';
import { round3 } from './util.ts';

export interface WindowFacts {
  inner: [number, number];
  dpr: number;
}

export function windowFacts(): WindowFacts {
  return { inner: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio };
}

/**
 * The rAF callback rate over ms, through the page's own requestAnimationFrame (not the probe's wrapper):
 * callbacks counted between the first and the last, over the time between their timestamps.
 */
export function rafRate(raf: (cb: FrameRequestCallback) => number, ms = WINDOW_RAF_MS): Promise<{ hz: number | null; frames: number; ms: number }> {
  return new Promise((resolve) => {
    let first: number | null = null;
    let last = 0;
    let count = 0;
    const guard = setTimeout(() => finish(), ms * 3 + 1000);
    const finish = (): void => {
      clearTimeout(guard);
      const span = first === null ? 0 : last - first;
      resolve({ hz: span > 0 && count > 1 ? round3(((count - 1) * 1000) / span) : null, frames: count, ms: round3(span) });
    };
    const tick = (ts: number): void => {
      if (first === null) first = ts;
      last = ts;
      count++;
      if (ts - first >= ms) finish();
      else raf(tick);
    };
    raf(tick);
  });
}

/** The void code when the window doesn't match, or null: window-size, window-dpr or window-raf. */
export function windowVoid(kit: KitData, facts: WindowFacts, hz: number | null, expectHz: number): { code: string; detail: unknown } | null {
  const want = kit.window;
  if (facts.inner[0] !== want.w || facts.inner[1] !== want.h) return { code: 'window-size', detail: { inner: facts.inner, want: [want.w, want.h] } };
  if (facts.dpr !== want.dpr) return { code: 'window-dpr', detail: { dpr: facts.dpr, want: want.dpr } };
  if (hz === null || Math.abs(hz - expectHz) > expectHz * WINDOW_RAF_TOLERANCE) {
    return { code: 'window-raf', detail: { raf_hz: hz, want: expectHz, tolerance: WINDOW_RAF_TOLERANCE } };
  }
  return null;
}
