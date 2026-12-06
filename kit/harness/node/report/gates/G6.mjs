// G6-stability (kit/m1-roost.yaml gates.list[G6-stability]; kit/harness/DESIGN.md §9.3, §5.7, gap 41). Runs:
// warm in Chrome and Safari (the soak: one load, no crash, no reload; it plays no lines in 1.0.0, only chirps,
// which are the lead's, gap 65); g6-loss-load, g6-loss-follow and g6-loss-chimes, each its own run outside the
// soak, in Chrome and WebKit (Safari's are the lead's). After every recovery no error shows (no dialog, and no
// new word in the page's whole visible text, the probe's innerText at the before and after edges) and the
// controls are live. Every recovery's seconds and way go into device_loss_recovery, with no limit on the time.

import { SEQUENCES } from '../../driver/sequences.mjs';
import { phaseWindows } from '../frames.mjs';
import { eventsOf, pageLoads } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, endProblem, groupsFound, guard, judged, missingEvidence, perchedMap, runN } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 6;
export const states = true;
const LOSS = /^g6-loss-(.+)$/;
export const wants = (r) => r.job === 'warm' || (r.job === 'check' && LOSS.test(r.sequence ?? ''));

const momentOf = (seq) => LOSS.exec(seq ?? '')?.[1] ?? null;

/** The roost_core snapshot at a loss edge: the edge's own state, or the last state line of its load up to it. */
function coreAt(run, edge) {
  if (edge?.s?.roost_core) return edge.s.roost_core;
  let core = null;
  for (const x of run.state) if (x.load === edge.load && typeof x.n === 'number' && x.n <= edge.n) core = x.s.roost_core ?? core;
  return core;
}

const words = (t) => new Set(String(t ?? '').split(/\s+/).filter(Boolean));

function soak(run, ctx) {
  return guard('soak', run, () => {
    const fails = [];
    const loads = pageLoads(run);
    if (loads !== 1) fails.push(`${loads} page loads during the warm run (a reload)`);
    if (!run.endLine) fails.push('no end line from the probe (a crash?)');
    if (run.result === 'error') fails.push(`the run ended in error: ${String(run.why ?? '').slice(0, 200)}`);
    const w = phaseWindows(run.phases, run.frames).find((x) => x.name === 'soak');
    const soakMs = w && Number.isFinite(w.end) ? w.end - w.start : null;
    const want = runN(run, ctx, 'soak_ms');
    const values = { loads, soak_ms: soakMs };
    if (fails.length) return judged('soak', run, fails, values, { loads: 1, soak_ms: want });
    if (soakMs === null || soakMs < want * 0.99) return check('soak', run, LEAD, values, { soak_ms: want }, `the soak phase lasted ${soakMs ?? 'no'} ms, not ${want}: the run doesn't hold G6's soak`);
    return check('soak', run, PASS, values, { loads: 1, soak_ms: want });
  });
}

function loss(run, ctx) {
  const moment = momentOf(run.sequence);
  const checks = [];
  const edge = (name) => run.loss.find((l) => l.edge === name) ?? null;
  const lost = edge('lost');
  const live = edge('live');
  const before = edge('before');
  const after = edge('after');
  const gaveUp = edge('gave-up');
  const loads = pageLoads(run);
  const way = !live || gaveUp ? 'none' : loads === 1 ? 'in-page' : loads === 2 ? 'reload' : 'more than one reload';
  const seconds = lost && live && !gaveUp ? Math.round(live.wall - lost.wall) / 1000 : null;
  const recovery = { moment, browser: run.browser, way: way === 'more than one reload' ? 'reload' : way, seconds, loads };

  checks.push(
    ...guard('loss', run, () => {
      const fails = [];
      const p = endProblem(run);
      if (p) fails.push(p);
      if (!lost) fails.push('no lost edge: the loss never came at its moment');
      if (!eventsOf(run, 'device-lost').length) fails.push('no device-lost event');
      return judged('loss', run, fails, { moment });
    }),
  );
  checks.push(
    ...guard('recovery', run, () => {
      // the wait the run was served: a test run shortened by --test-overrides gave up at its own loss_wait_ms
      // (Changes during build, Integration item 13)
      const wait = runN(run, ctx, 'loss_wait_ms');
      const fails = [];
      if (way === 'none') fails.push(`the build never recovered (way none) within ${wait} ms`);
      else if (lost && live && live.wall - lost.wall > wait) fails.push(`recovered ${live.wall - lost.wall} ms after the loss`);
      if (loads > 2) fails.push(`${loads} page loads: more than one reload`);
      if (loads === 2) {
        const env1 = run.env.find((e) => (e.load ?? 1) === 1);
        const env2 = run.env.find((e) => e.load === 2);
        if (!env2 || env2.nav_type !== 'reload') fails.push(`load 2 is a ${env2?.nav_type ?? 'missing'} navigation, not a reload`);
        else if (env1 && env2.url !== env1.url) fails.push('load 2 reloaded another URL than the run\'s own');
        const devLost = eventsOf(run, 'device-lost').filter((e) => (e.load ?? 1) === 1);
        if (!devLost.length) fails.push('a reload with no device-lost before it');
      }
      return judged('recovery', run, fails, recovery, { within_ms: wait, reloads: 1 });
    }),
  );
  checks.push(
    ...guard('no-error-shown', run, () => {
      const fails = [];
      const dialogs = run.log.filter((l) => l.level === 'dialog').length || (run.summary?.counts?.dialogs ?? 0);
      if (dialogs) fails.push(`${dialogs} dialog call(s)`);
      if (!before || !after) fails.push('no before or after edge, so the visible text can\'t be compared');
      else {
        // the page's whole visible text at each edge (probe loss.ts: document.body.innerText, cut to 2 KB): 1.0.0
        // builds show no captions, so nothing is taken out before the words are compared
        const had = words(before.text);
        const extra = [...words(after.text)].filter((w) => !had.has(w));
        if (extra.length) fails.push(`new visible text after the loss: ${extra.join(' ').slice(0, 200)}`);
      }
      if (fails.length) return judged('no-error-shown', run, fails, { dialogs });
      const shot = run.screens.find((s) => /g6-live/.test(String(s.file ?? '')));
      const where = run.browser === 'safari' ? 'the lead\'s own screenshot at live' : shot ? `${run.id}/${shot.file}` : 'no screenshot at live was saved';
      // the screenshot at live is the lead's to pass (§5.7)
      return check('no-error-shown', run, LEAD, { dialogs, screenshot: shot?.file ?? null }, null, `the lead passes the screenshot at live: ${where}`);
    }),
  );
  checks.push(
    ...guard('controls-live', run, () => judged('controls-live', run, live ? [] : ['no live edge: the controls never came back'], { probes: run.summary?.loss?.probes ?? null })),
  );
  if (moment === 'follow' || moment === 'chimes') {
    checks.push(
      ...guard('roost-unchanged', run, () => {
        const fails = [];
        if (!before || !after) return judged('roost-unchanged', run, ['no before or after edge'], {});
        if (after.s?.player?.safe !== true) fails.push('the player isn\'t at a safe spot after the recovery (player.safe)');
        const pb = perchedMap(before.s);
        const pa = perchedMap(after.s);
        if (JSON.stringify(pb) !== JSON.stringify(pa)) fails.push(`the perched Gearlings changed: ${JSON.stringify(pb)} → ${JSON.stringify(pa)}`);
        if (before.s?.tally?.marks !== after.s?.tally?.marks || before.s?.tally?.number !== after.s?.tally?.number) fails.push(`the tally changed: ${before.s?.tally?.marks}/${before.s?.tally?.number} → ${after.s?.tally?.marks}/${after.s?.tally?.number}`);
        const cb = coreAt(run, before);
        const ca = coreAt(run, after);
        if (!cb || !ca) fails.push('no roost_core snapshot at before or after, so the groups found can\'t be compared');
        else {
          const gb = groupsFound(cb);
          const ga = groupsFound(ca);
          if (gb.join(',') !== ga.join(',')) fails.push(`the groups found changed: ${gb.join(', ') || 'none'} → ${ga.join(', ') || 'none'}`);
        }
        return judged('roost-unchanged', run, fails, { perched: Object.keys(pb).length, groups_found: cb ? groupsFound(cb) : null });
      }),
    );
  }
  return { checks, recovery };
}

export async function perRun(run, ctx) {
  if (run.job === 'warm') return { checks: soak(run, ctx) };
  return loss(run, ctx);
}

/** The loss runs the driver's table lists: each g6-loss-* sequence in each of its browsers. */
export function needed() {
  return SEQUENCES.filter((s) => s.job === 'check' && LOSS.test(s.id)).flatMap((s) => s.browsers.map((browser) => ({ sequence: s.id, browser })));
}

export function judge(ctx, per) {
  const checks = [];
  const recoveries = [];
  for (const b of ['chrome', 'safari']) {
    const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === b);
    if (!runs.length) checks.push(missingEvidence(`${b}: soak`, `no warm run in ${b} (${b === 'safari' ? 'the lead runs m1 safari --sequence warm-measure' : 'm1 run warm'})`));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${b} warm: ${c.id}` });
  }
  const wants = needed();
  const safariLoss = ctx.chosen.filter((r) => r.job === 'check' && LOSS.test(r.sequence ?? '') && r.browser === 'safari');
  for (const r of safariLoss) if (!wants.some((w) => w.sequence === r.sequence && w.browser === 'safari')) wants.push({ sequence: r.sequence, browser: 'safari' });
  for (const want of wants) {
    const runs = pick(ctx.chosen, { job: 'check', ...want, tier: 'top' });
    if (!runs.length) checks.push(missingEvidence(`${want.browser} ${want.sequence}`, `no ${want.sequence} run in ${want.browser} (m1 run check --sequence ${want.sequence} --browser ${want.browser})`));
    for (const r of runs) {
      const res = per.get(r.id);
      for (const c of res?.checks ?? []) checks.push({ ...c, id: `${want.browser} ${want.sequence}: ${c.id}` });
      if (res?.recovery) recoveries.push(res.recovery);
    }
  }
  if (!safariLoss.length) checks.push(missingEvidence('safari losses', 'no g6-loss-* run in Safari: the lead runs them with m1 safari (gates.list[G6-stability])'));
  return { checks, recoveries };
}

export { FAIL };
