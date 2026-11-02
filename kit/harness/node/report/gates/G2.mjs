// G2-inputs (kit/m1-roost.yaml gates.list; player.inputs.touch_target_size; kit/harness/DESIGN.md §9.3, gap 39).

import { FAIL, LEAD, PASS, entry, eventsOf, guarded, n, need, summarize } from './common.mjs';

export const id = 'G2-inputs';
export const number = 2;
const P = 'G2';
const DEVICE_RUNS = { 'g2-keys': 'keys', 'g2-pad': 'pad', 'g2-touch': 'touch' };

export function runChecks(run, ctx) {
  const out = [];
  const seq = run.sequence ?? '';
  if (seq in DEVICE_RUNS) {
    out.push(...guarded(`${P}/done`, () => checkDone(run)));
    out.push(...guarded(`${P}/one-device`, () => checkOneDevice(run, DEVICE_RUNS[seq])));
  }
  if (seq === 'g2-touch' || seq === 'g2-targets') out.push(...guarded(`${P}/target-size`, () => checkTargetSize(run, ctx)));
  if (seq === 'g2-targets') out.push(...guarded(`${P}/offset-taps`, () => checkOffsetTaps(run)));
  return out;
}

function checkDone(run) {
  const done = eventsOf(run, 'done').length > 0;
  const last = run.states?.length ? run.states[run.states.length - 1].s : null;
  const ok = done && (last ? last.done === true : true);
  return [entry(`${P}/done`, ok ? PASS : FAIL, { values: { done_event: done, last_state_done: last ? last.done === true : null } })];
}

function checkOneDevice(run, device) {
  const other = run.inputs.filter((i) => i.device !== device);
  const sent = run.inputs.length;
  if (!sent) return [entry(`${P}/one-device`, LEAD, { missing: 'the run logged no inputs' })];
  return [entry(`${P}/one-device`, other.length ? LEAD : PASS, { values: { inputs: sent, other_devices: [...new Set(other.map((i) => i.device))] }, threshold: { device }, detail: other.length ? { why: 'the probe sent input from another device in a one-device run' } : null })];
}

function checkTargetSize(run, ctx) {
  const min = n(ctx, 'touch_min_px');
  if (!run.states?.length) return [entry(`${P}/target-size`, LEAD, { missing: 'no state stream in this run' })];
  const small = new Map();
  const seen = new Set();
  for (const l of run.states) {
    for (const t of l.s.touch_targets ?? []) {
      seen.add(t.does);
      const [, , w, h] = t.rect ?? [];
      if (!(w >= min && h >= min)) {
        const prev = small.get(t.does);
        if (!prev || Math.min(w, h) < Math.min(prev.w, prev.h)) small.set(t.does, { w, h, frame: l.s.frame });
      }
    }
  }
  if (!seen.size) return [entry(`${P}/target-size`, FAIL, { values: { targets: [] , why: 'no touch target was reported in state().touch_targets' }, threshold: { min_px: min } })];
  return [entry(`${P}/target-size`, small.size ? FAIL : PASS, { values: { targets: [...seen], too_small: Object.fromEntries(small) }, threshold: { min_px: min } })];
}

/** What counts as a target still answering (gap 39). */
function answered(run, does, t0, t1, before) {
  const within = (e) => typeof e.time_ms === 'number' && e.time_ms > t0 && e.time_ms <= t1;
  const states = (run.states ?? []).filter((l) => l.t > t0 && l.t <= t1);
  switch (does) {
    case 'start':
      return eventsOf(run, 'start').some(within) || (before?.s.started === false && states.some((l) => l.s.started === true));
    case 'jump':
      return states.some((l) => l.s.player?.grounded === false || (l.s.player?.velocity?.[1] ?? 0) > 0);
    case 'call_tassel':
      return eventsOf(run, 'ask-way').some(within);
    case 'tap_tassel':
      return run.events.some((e) => e.type === 'roost-core-call' && e.call === 'tapTassel' && within(e));
    case 'skip_camera_help':
      return run.events.some((e) => e.type === 'framing-end' && e.skipped === true && within(e));
    default:
      return null;
  }
}

function checkOffsetTaps(run) {
  const taps = run.inputs.filter((i) => i.device === 'touch' && i.detail && typeof i.detail.target === 'string');
  if (!taps.length) return [entry(`${P}/offset-taps`, LEAD, { missing: 'the run logged no target taps (inputs with detail.target)' })];
  const shown = new Set();
  for (const l of run.states ?? []) for (const t of l.s.touch_targets ?? []) shown.add(t.does);
  const misses = [];
  const unknown = [];
  taps.forEach((tap, i) => {
    const t1 = i + 1 < taps.length ? taps[i + 1].t : Infinity;
    const before = (run.states ?? []).filter((l) => l.t <= tap.t).pop() ?? null;
    const a = answered(run, tap.detail.target, tap.t, t1, before);
    if (a === null) unknown.push(tap.detail.target);
    else if (!a) misses.push({ target: tap.detail.target, offset: tap.detail.offset ?? null, t: tap.t });
  });
  const tapped = new Set(taps.map((t) => t.detail.target));
  const untapped = [...shown].filter((d) => !tapped.has(d));
  const result = misses.length ? FAIL : unknown.length || untapped.length ? LEAD : PASS;
  return [
    entry(`${P}/offset-taps`, result, {
      values: { taps: taps.length, misses, untapped_targets: untapped, unknown_targets: [...new Set(unknown)] },
      detail: result === LEAD ? { why: `${untapped.length ? `targets shown but never tapped: ${untapped.join(', ')}. ` : ''}${unknown.length ? `no rule for what these targets answer: ${[...new Set(unknown)].join(', ')}` : ''}`.trim() } : null,
    }),
  ];
}

export function gate(runs) {
  const checks = [];
  for (const sequence of [...Object.keys(DEVICE_RUNS), 'g2-targets']) {
    const got = need(runs, { sequence }, sequence, `${P}/runs`);
    if (got.missing) {
      checks.push(got.missing);
      continue;
    }
    for (const r of got.runs) for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid.startsWith(`${P}/`)) checks.push({ id: cid, run: r.id, ...c });
  }
  return summarize(checks);
}
