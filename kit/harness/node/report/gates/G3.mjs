// G3-camera (kit/m1-roost.yaml gates.list; camera.roost_framing; kit/harness/DESIGN.md §9.3, gap 40).

import { dist, round } from '../util.mjs';
import { FAIL, LEAD, PASS, entry, eventsOf, guarded, n, need, summarize } from './common.mjs';

export const id = 'G3-camera';
export const number = 3;
const P = 'G3';

const isMove = (a) => typeof a === 'string' && a.startsWith('move_');
const isCameraTurn = (i) =>
  (typeof i.action === 'string' && /camera/.test(i.action) && i.action !== 'skip_camera_help') ||
  (Array.isArray(i.detail?.axes) && (Math.abs(i.detail.axes[2] ?? 0) > 0 || Math.abs(i.detail.axes[3] ?? 0) > 0)) ||
  i.detail?.right_button === true;

/** framing-start / framing-end pairs, by event order. */
export function framings(run) {
  const out = [];
  let open = null;
  for (const e of run.events) {
    if (e.type === 'framing-start') open = e;
    else if (e.type === 'framing-end' && open) {
      out.push({ start: open, end: e });
      open = null;
    }
  }
  if (open) out.push({ start: open, end: null });
  return out;
}

export function runChecks(run, ctx) {
  const out = [];
  const seq = run.sequence ?? '';
  if (seq === 'g2-pad') {
    out.push(...guarded(`${P}/no-camera-input`, () => {
      const turns = run.inputs.filter(isCameraTurn);
      const done = eventsOf(run, 'done').length > 0;
      if (!run.inputs.length) return [entry(`${P}/no-camera-input`, LEAD, { missing: 'the run logged no inputs' })];
      return [entry(`${P}/no-camera-input`, turns.length ? LEAD : done ? PASS : FAIL, { values: { camera_inputs: turns.length, done }, detail: turns.length ? { why: 'the probe sent camera input in a run that must have none' } : null })];
    }));
  }
  if (seq === 'g2-pad' || seq === 'g3-skip') out.push(...guarded(`${P}/framing-length`, () => checkLength(run, ctx)));
  if (seq === 'g3-skip') {
    out.push(...guarded(`${P}/skip`, () => checkSkip(run)));
    out.push(...guarded(`${P}/live`, () => checkLive(run, ctx)));
  }
  return out;
}

function checkLength(run, ctx) {
  const max = n(ctx, 'framing_max_ms');
  const fs = framings(run);
  if (!fs.length) return [entry(`${P}/framing-length`, FAIL, { values: { framings: 0 } })];
  const lengths = [];
  for (const f of fs) {
    if (!f.end) return [entry(`${P}/framing-length`, FAIL, { values: { why: 'a framing never ended' } })];
    const skipped = f.end.skipped === true;
    const inputs = run.inputs.filter((i) => i.t >= f.start.time_ms && i.t <= f.end.time_ms);
    if (!skipped && !inputs.length) lengths.push(round(f.end.time_ms - f.start.time_ms, 3));
  }
  if (!lengths.length) return [entry(`${P}/framing-length`, LEAD, { missing: 'no framing played through without input' })];
  const worst = Math.max(...lengths);
  return [entry(`${P}/framing-length`, worst <= max ? PASS : FAIL, { values: { lengths_ms: lengths }, threshold: { max_ms: max } })];
}

function checkSkip(run) {
  const fs = framings(run).filter((f) => f.end && run.inputs.some((i) => i.action === 'skip_camera_help' && i.t >= f.start.time_ms && i.t <= f.end.time_ms));
  if (!fs.length) {
    // Was Escape sent during a framing that never ended or ended before the press? Then it didn't skip.
    const esc = run.inputs.filter((i) => i.action === 'skip_camera_help');
    if (!esc.length) return [entry(`${P}/skip`, LEAD, { missing: 'the probe never pressed Escape during a framing' })];
    return [entry(`${P}/skip`, FAIL, { values: { escape_presses: esc.length, why: 'no framing ended while or after Escape was pressed in it' } })];
  }
  const notSkipped = fs.filter((f) => f.end.skipped !== true);
  return [entry(`${P}/skip`, notSkipped.length ? FAIL : PASS, { values: { framings_with_escape: fs.length, not_skipped: notSkipped.length } })];
}

function checkLive(run, ctx) {
  const move = n(ctx, 'g10_move_m');
  if (!run.states?.length) return [entry(`${P}/live`, LEAD, { missing: 'no state stream in this run' })];
  const fs = framings(run).filter((f) => f.end && run.inputs.some((i) => isMove(i.action) && i.t >= f.start.time_ms && i.t <= f.end.time_ms));
  if (!fs.length) return [entry(`${P}/live`, LEAD, { missing: 'the probe never sent a move during a framing' })];
  const results = fs.map((f) => {
    const press = run.inputs.find((i) => isMove(i.action) && i.t >= f.start.time_ms && i.t <= f.end.time_ms);
    const before = run.states.filter((l) => l.t <= press.t).pop();
    const during = run.states.filter((l) => l.t > press.t && l.s.time_ms <= f.end.time_ms);
    if (!before || !during.length) return { moved: null };
    const moved = Math.max(...during.map((l) => dist(l.s.player.position, before.s.player.position)));
    return { moved: round(moved, 4) };
  });
  if (results.some((r) => r.moved === null)) return [entry(`${P}/live`, LEAD, { missing: 'no state reads around the move to measure it' })];
  const okLive = results.every((r) => r.moved >= move);
  return [entry(`${P}/live`, okLive ? PASS : FAIL, { values: { moved_m: results.map((r) => r.moved) }, threshold: { at_least_m: move } })];
}

export function gate(runs) {
  const checks = [];
  for (const sequence of ['g2-pad', 'g3-skip']) {
    const got = need(runs, { sequence }, sequence, `${P}/runs`);
    if (got.missing) {
      checks.push(got.missing);
      continue;
    }
    for (const r of got.runs) for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid.startsWith(`${P}/`)) checks.push({ id: cid, run: r.id, ...c });
  }
  return summarize(checks);
}
