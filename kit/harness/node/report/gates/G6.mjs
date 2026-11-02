// G6-stability (kit/m1-roost.yaml gates.list, BOC-68; DESIGN.md §9.3, gap 41).

import { crashed, loads } from '../inputs.mjs';
import { drawnFrames, framesAfter } from '../frames.mjs';
import { dist, round } from '../util.mjs';
import { FAIL, LEAD, PASS, entry, eventsOf, guarded, matching, missingText, n, roostCounts, sameJson, stateAtTime, stateIndexByFrame, summarize } from './common.mjs';

export const id = 'G6-stability';
export const number = 6;
const P = 'G6';
const WARM = 'warm-measure';
export const LOSSES = ['g6-loss-load', 'g6-loss-follow', 'g6-loss-chimes'];

/**
 * Whether input at page time t shows within `frames` drawn frames: the first `frames` frames drawn after t,
 * against the last state read at or before t. `shows(before, after)` decides.
 */
export function respondsWithin(run, t, frames, shows) {
  if (!run._respond) run._respond = { drawn: drawnFrames(run), byN: new Map((run.states ?? []).map((l) => [l.n, l])) };
  const { drawn, byN } = run._respond;
  const after = framesAfter(drawn, t, frames);
  const before = stateAtTime(run, t).before;
  if (!before || after.length < frames) return { ok: null, why: 'not enough state reads around the input' };
  for (let k = 0; k < after.length; k++) {
    const l = byN.get(after[k].n);
    if (!l) return { ok: null, why: `no state read for drawn frame ${after[k].n}` };
    if (shows(before, l)) return { ok: true, frame: k + 1 };
  }
  return { ok: false };
}

export function runChecks(run, ctx) {
  const out = [];
  if (run.sequence === WARM) {
    out.push(
      ...guarded(`${P}/one-load`, () => {
        const l = loads(run);
        const c = crashed(run);
        if (l === null && !c) return [entry(`${P}/one-load`, LEAD, { missing: 'the probe recorded no load count' })];
        return [entry(`${P}/one-load`, l === 1 && !c ? PASS : FAIL, { values: { loads: l, crashed: c }, threshold: { loads: 1, crashed: false } })];
      }),
    );
  }
  if (LOSSES.includes(run.sequence)) out.push(...guarded(`${P}/loss`, () => checkLoss(run, ctx)));
  return out;
}

function checkLoss(run, ctx) {
  const wait = n(ctx, 'loss_wait_ms');
  const frames = n(ctx, 'g10_frames');
  const move = n(ctx, 'g10_move_m');
  const out = [];
  const lost = eventsOf(run, 'device-lost')[0];
  const restored = lost ? run.events.find((e) => e.type === 'device-restored' && e.time_ms >= lost.time_ms) : null;
  const l = loads(run);
  const c = crashed(run);
  if (!lost) return [entry(`${P}/loss-recovered`, FAIL, { values: { why: 'no device-lost event: the loss was never seen by the build, or never caused' } })];
  const took = restored ? restored.time_ms - lost.time_ms : null;
  out.push(entry(`${P}/loss-recovered`, restored && took <= wait ? PASS : FAIL, { values: { restored_after_ms: took === null ? null : round(took, 3) }, threshold: { within_ms: wait } }));
  out.push(entry(`${P}/loss-one-load`, l === 1 && !c ? PASS : l === null && !c ? LEAD : FAIL, { values: { loads: l, crashed: c }, threshold: { loads: 1 }, missing: l === null && !c ? 'the probe recorded no load count' : null }));
  if (!run.states?.length) {
    out.push(entry(`${P}/loss-safe`, LEAD, { missing: 'no state stream in this run' }));
    return out;
  }
  const idx = stateIndexByFrame(run);
  if (restored) {
    const at = idx.at(restored.frame);
    out.push(entry(`${P}/loss-safe`, at ? (at.s.player?.safe === true ? PASS : FAIL) : LEAD, { values: { safe: at ? at.s.player?.safe : null, frame: restored.frame }, missing: at ? null : 'no state read at the restore' }));
    const before = idx.before(lost.frame);
    const after = at;
    const a = roostCounts(before?.s.roost_core);
    const b = roostCounts(after?.s.roost_core);
    out.push(entry(`${P}/loss-roost`, a && b ? (sameJson(a, b) ? PASS : FAIL) : LEAD, { values: a && b && !sameJson(a, b) ? { before: a, after: b } : { compared: Boolean(a && b) }, missing: a && b ? null : 'no roost_core snapshot before the loss and after the restore' }));
    const press = run.inputs.find((i) => typeof i.action === 'string' && i.action.startsWith('move_') && i.t >= restored.time_ms);
    if (!press) {
      out.push(entry(`${P}/loss-live`, LEAD, { missing: 'the probe sent no move after the restore' }));
    } else {
      const r = respondsWithin(run, press.t, frames, (b0, b1) => dist(b1.s.player.position, b0.s.player.position) >= move);
      out.push(entry(`${P}/loss-live`, r.ok === null ? LEAD : r.ok ? PASS : FAIL, { values: { answered_in_frame: r.frame ?? null }, threshold: { within_frames: frames, moved_at_least_m: move }, missing: r.ok === null ? r.why : null }));
    }
  } else {
    out.push(entry(`${P}/loss-safe`, FAIL, { values: { why: 'never restored' } }));
  }
  return out;
}

export function gate(runs) {
  const checks = [];
  const warmCounted = (r) => (r.result === 'ok' && r.valid !== false) || r.metrics?.values?.crashed === true;
  for (const browser of ['chrome', 'safari']) {
    const all = matching(runs, { sequence: WARM, browser });
    const counted = all.filter(warmCounted);
    if (!counted.length) checks.push(entry(`${P}/runs`, LEAD, { missing: missingText(`${WARM} in ${browser}`, all) }));
    for (const r of counted) for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid === `${P}/one-load`) checks.push({ id: cid, run: r.id, ...c });
  }
  for (const sequence of LOSSES) {
    for (const browser of ['chrome', 'webkit', 'safari']) {
      const all = matching(runs, { sequence, browser });
      const counted = all.filter(warmCounted);
      if (!counted.length) {
        checks.push(entry(`${P}/runs`, LEAD, { missing: missingText(`${sequence} in ${browser}${browser === 'safari' ? ' (the lead runs Safari)' : ''}`, all) }));
        continue;
      }
      for (const r of counted) for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid.startsWith(`${P}/loss`)) checks.push({ id: cid, run: r.id, ...c });
    }
  }
  return summarize(checks);
}
