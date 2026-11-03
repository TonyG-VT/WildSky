// G8-math (kit/m1-roost.yaml gates.list[G8-math]; kit/harness/DESIGN.md §9.3, §7.7). Runs: golden in Chrome,
// WebKit and Firefox, and the replay runs pages/replay.html makes of the same job in each (sequence replay);
// the logs of the warm runs' R7 phases (Chrome and Safari) and of the g1-* runs. The build's logs reach the
// engines only through a job m1 golden-job makes (with FILE.expected.json beside it) and m1 run golden
// --job-file runs; without one, those two checks need the lead and say so.

import { SEQUENCES } from '../../driver/sequences.mjs';
import { compareGolden, goldenExpected, goldenResultOf, jobFilesFor, logsCount, readGoldenCases, runLogs } from '../golden-job.mjs';
import { eventsOf } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, endProblem, guard, judged, missingEvidence, pieces } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 8;
export const states = false;
export const wants = (r) => r.job === 'golden' || logsCount(r);

function expectedFor(run, ctx) {
  const files = jobFilesFor(run);
  if (files?.expected) return { expected: files.expected, source: files.expectedPath, hasLogs: files.expected.cases.some((c) => c.source === 'log') };
  const { cases, why } = readGoldenCases(ctx.goldenDir);
  return { expected: goldenExpected(cases), source: cases.length ? 'kit/roost-core/golden/' : null, why, hasLogs: false, jobFileMissing: files ? null : run.meta?.job_file ?? null };
}

const mismatchWhy = (c) => [
  ...(c.mismatches ?? []).slice(0, 6).map((m) => (m.why ? m.why : `${m.case} step ${m.step}: ${JSON.stringify(m.actual).slice(0, 160)} is not ${JSON.stringify(m.expected).slice(0, 160)}`)),
  ...(c.missing?.length ? [`no answer for ${c.missing_count} case(s), first ${c.missing.slice(0, 3).join(', ')}`] : []),
];

function goldenRun(run, ctx) {
  const checks = [];
  const result = goldenResultOf(run);
  const e = expectedFor(run, ctx);
  const p = endProblem(run);
  checks.push(
    ...guard('golden', run, () => {
      if (!e.expected.cases.length) return check('golden', run, LEAD, {}, null, `no golden cases to compare with: ${e.why}`);
      const c = compareGolden(result, e.expected, { only: (x) => x.source === 'golden' });
      return judged('golden', run, [...(p ? [p] : []), ...(result ? [] : ['the build posted no golden result']), ...(c.ok ? [] : mismatchWhy(c))], { compared: c.compared, mismatches: c.mismatch_count, expected: e.source });
    }),
  );
  if (e.hasLogs) {
    checks.push(
      ...guard('build-logs', run, () => {
        const c = compareGolden(result, e.expected, { only: (x) => x.source === 'log' });
        return judged('build-logs', run, c.ok ? [] : mismatchWhy(c), { compared: c.compared, mismatches: c.mismatch_count, expected: e.source });
      }),
    );
  }
  return { checks, browser: run.browser, hasLogs: e.hasLogs, job: result?.job ?? null };
}

function replayRun(run, ctx) {
  const result = goldenResultOf(run);
  const e = expectedFor(run, ctx);
  const p = endProblem(run);
  const checks = guard('replay', run, () => {
    if (!e.expected.cases.length) return check('replay', run, LEAD, {}, null, `no expected answers for the replay: ${e.why}`);
    const c = compareGolden(result, e.expected);
    const impl = result?.impl?.name ?? null;
    const fails = [...(p ? [p] : []), ...(result ? [] : ['the replay page posted no golden result']), ...(impl && impl !== 'roost-core' ? [`the replay ran ${impl}, not roost-core`] : []), ...(c.ok ? [] : mismatchWhy(c))];
    return judged('replay', run, fails, { compared: c.compared, mismatches: c.mismatch_count, expected: e.source, impl });
  });
  return { checks, browser: run.browser, hasLogs: e.hasLogs };
}

function logRun(run, ctx) {
  const checks = [];
  const logs = runLogs(run);
  checks.push(
    ...guard('node-replay', run, () => {
      const core = ctx.roostCore?.core;
      if (!core) return check('node-replay', run, LEAD, {}, null, `roost-core can't run in Node: ${ctx.roostCore?.why ?? 'not loaded'}`);
      if (!logs.length) return judged('node-replay', run, [run.job === 'warm' ? 'no roost-core-call events during the R7 phases' : 'no roost-core-call events'], {});
      const fails = [];
      let steps = 0;
      for (const l of logs) {
        const r = core.replay(l.entries);
        steps += r.steps;
        if (!r.ok) fails.push(`load ${l.load} roost ${l.roost}: ${r.mismatches.length} mismatch(es), first ${JSON.stringify(r.mismatches[0]).slice(0, 300)}`);
      }
      return judged('node-replay', run, fails, { roosts: logs.length, steps });
    }),
  );
  checks.push(
    ...guard('events-match', run, () => {
      const fails = [];
      let perched = 0;
      for (const evs of pieces(run)) {
        const calls = evs.filter((e) => e.type === 'roost-core-call');
        const homes = new Map();
        const landed = [];
        for (const c of calls) {
          if (c.call === 'goHome' && c.answer?.ok && Array.isArray(c.answer.home)) for (const h of c.answer.home) homes.set(h.gearling, h.perch);
          if (c.call === 'landed' && c.answer?.ok) landed.push(c);
        }
        const perchEv = evs.filter((e) => e.type === 'perch');
        const tallyEv = evs.filter((e) => e.type === 'tally');
        perched += perchEv.length;
        perchEv.forEach((p, i) => {
          const l = landed[i];
          if (!l || l.args?.[0] !== p.gearling) fails.push(`perch event ${i + 1} (${p.gearling}) doesn't match landed call ${i + 1} (${l?.args?.[0] ?? 'none'})`);
          if (homes.get(p.gearling) !== p.perch) fails.push(`perch event ${p.gearling} → ${p.perch} doesn't match goHome's perch ${homes.get(p.gearling) ?? 'none'}`);
        });
        if (landed.length !== perchEv.length) fails.push(`${landed.length} landed answers and ${perchEv.length} perch events in one roost`);
        tallyEv.forEach((t, i) => {
          const l = landed[i];
          if (!l || l.answer.tally !== t.marks || l.answer.tally !== t.number) fails.push(`tally event ${i + 1} (${t.marks}/${t.number}) doesn't match landed's tally ${l?.answer?.tally ?? 'none'}`);
        });
        if (tallyEv.length !== landed.length) fails.push(`${landed.length} landed answers and ${tallyEv.length} tally events in one roost`);
      }
      if (!eventsOf(run, 'roost-core-call').length) fails.push('no roost-core-call events');
      return judged('events-match', run, fails, { perch_events: perched });
    }),
  );
  return { checks, logs: logs.length };
}

export async function perRun(run, ctx) {
  if (run.job === 'golden') return run.sequence === 'replay' || run.replayOf ? replayRun(run, ctx) : goldenRun(run, ctx);
  return logRun(run, ctx);
}

export function judge(ctx, per) {
  const checks = [];
  const browsers = SEQUENCES.find((s) => s.id === 'golden')?.browsers ?? ['chrome', 'webkit', 'firefox'];
  for (const b of browsers) {
    const golden = pick(ctx.chosen, { job: 'golden', sequence: 'golden', browser: b });
    if (!golden.length) checks.push(missingEvidence(`${b}: golden`, `no golden run in ${b} (m1 run golden --browser ${b})`));
    for (const r of golden) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${b} golden: ${c.id}` });
    if (golden.length && !golden.some((r) => per.get(r.id)?.hasLogs)) checks.push(missingEvidence(`${b}: the build's answers to its logs`, `no golden run in ${b} with a job holding the build's logs: m1 golden-job --build ${ctx.build} --runs … --out FILE, then m1 run golden --job-file FILE`));
    const replays = pick(ctx.chosen, { job: 'golden', sequence: 'replay', browser: b });
    if (!replays.length) checks.push(missingEvidence(`${b}: replay`, `no replay run in ${b}: m1 run golden runs pages/replay.html after each golden run`));
    for (const r of replays) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${b} replay: ${c.id}` });
    if (replays.length && !replays.some((r) => per.get(r.id)?.hasLogs)) checks.push(missingEvidence(`${b}: the logs replayed in the engine`, `the replay in ${b} ran no job holding the build's logs: m1 golden-job, then m1 run golden --job-file FILE`));
  }
  const logRuns = ctx.chosen.filter((r) => logsCount(r));
  for (const want of [{ job: 'warm', browser: 'chrome' }, { job: 'warm', browser: 'safari' }]) {
    if (!pick(logRuns, want).length) checks.push(missingEvidence(`${want.browser} warm logs`, `no warm run in ${want.browser}, whose R7 logs G8 replays`));
  }
  if (!logRuns.some((r) => /^g1-/.test(r.sequence ?? ''))) checks.push(missingEvidence('g1 logs', 'no g1-* check run, whose logs G8 replays'));
  for (const r of logRuns) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  return { checks };
}

export { FAIL, PASS };
