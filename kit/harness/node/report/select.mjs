// Which runs count (kit/harness/DESIGN.md §7.9, §9.1). A void run is a harness or machine fault and never
// counts; the driver runs it again (retry_of). For the jobs measured once (check, capture, load-check, golden
// and its replay) the latest run that isn't void in each slot counts: a slot is the job, the sequence, the
// browser, the tier, the input device and the speed. For the measured jobs that repeat (warm, gpu, download)
// every repetition that isn't void counts, reruns included (the 5% rule's "then the median of every run
// counts"). A run that ended in error counts as it is: it is the build's evidence, and fails what it feeds.

const REPEATED = new Set(['warm', 'gpu', 'download']);

export const slotKey = (r) => [r.job, r.sequence, r.browser, r.tier, r.input ?? '', r.speed ?? ''].join('|');

const order = (r) => `${r.started ?? ''}|${r.id}`;

/**
 * @param metas run metas (inputs.mjs loadRunMeta)
 * @returns {{ chosen: object[], voidSlots: { slot: string, runs: object[] }[], superseded: object[] }}
 */
export function selectRuns(metas) {
  const bySlot = new Map();
  for (const r of metas) {
    const k = slotKey(r);
    if (!bySlot.has(k)) bySlot.set(k, []);
    bySlot.get(k).push(r);
  }
  const chosen = [];
  const voidSlots = [];
  const superseded = [];
  for (const [slot, runs] of bySlot) {
    runs.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
    const live = runs.filter((r) => r.result !== 'void');
    if (!live.length) {
      voidSlots.push({ slot, runs });
      continue;
    }
    if (REPEATED.has(runs[0].job)) chosen.push(...live);
    else {
      chosen.push(live[live.length - 1]);
      superseded.push(...live.slice(0, -1));
    }
  }
  chosen.sort((a, b) => (order(a) < order(b) ? -1 : 1));
  return { chosen, voidSlots, superseded };
}

/** The chosen runs matching every given field (a RegExp matches a sequence). */
export function pick(runs, want = {}) {
  return runs.filter((r) => {
    for (const [k, v] of Object.entries(want)) {
      if (v === undefined) continue;
      if (v instanceof RegExp) {
        if (!v.test(String(r[k] ?? ''))) return false;
      } else if (Array.isArray(v)) {
        if (!v.includes(r[k])) return false;
      } else if (r[k] !== v) return false;
    }
    return true;
  });
}
