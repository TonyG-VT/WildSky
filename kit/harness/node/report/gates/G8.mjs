// G8-math (kit/m1-roost.yaml gates.list, BOC-69; roost_core; DESIGN.md §9.3, §7.7).

import { compareGolden, jobFilesFor, logsCount, readGoldenCases, runLogs } from '../golden-job.mjs';
import { FAIL, LEAD, PASS, entry, guarded, matching, missingText, ok, summarize } from './common.mjs';

export const id = 'G8-math';
export const number = 8;
const P = 'G8';
export const ENGINES = ['chrome', 'webkit', 'firefox'];

export function runChecks(run, ctx) {
  const out = [];
  if (run.sequence === 'golden' || run.sequence === 'replay') out.push(...guarded(`${P}/${run.sequence}`, () => checkGolden(run)));
  if (logsCount(run)) {
    const logs = runLogs(run);
    if (logs.length) {
      out.push(...guarded(`${P}/replay-node`, () => checkReplayNode(run, ctx, logs)));
      out.push(...guarded(`${P}/events-match`, () => checkEventsMatch(run, logs)));
    }
  }
  return out;
}

function checkGolden(run) {
  const cid = `${P}/${run.sequence}`;
  const result = run.golden.length ? run.golden[run.golden.length - 1] : null;
  if (!result) return [entry(cid, FAIL, { values: { why: run.sequence === 'golden' ? 'the build posted no golden result' : 'the replay page posted no result' } })];
  const files = jobFilesFor(run);
  if (!files) return [entry(cid, LEAD, { missing: 'the run folder has no golden-job.json, and run.json names no job_file' })];
  if (!files.expected) return [entry(cid, LEAD, { missing: `no expected answers next to ${files.jobPath}` })];
  const cmp = compareGolden(result, files.expected);
  const logNames = files.expected.cases.filter((c) => c.source === 'log').map((c) => c.name);
  const goldenNames = files.expected.cases.filter((c) => c.source === 'golden').map((c) => c.name);
  return [
    entry(cid, cmp.ok ? PASS : FAIL, {
      values: { job: files.expected.job, impl: result.impl ?? null, compared: cmp.compared, mismatch_count: cmp.mismatch_count, mismatches: cmp.mismatches, missing_cases: cmp.missing, job_logs: logNames, job_golden: goldenNames },
    }),
  ];
}

function checkReplayNode(run, ctx, logs) {
  const core = ctx.roostCore?.core;
  if (!core) return [entry(`${P}/replay-node`, LEAD, { missing: ctx.roostCore?.why ?? 'roost-core isn’t loaded' })];
  const bad = [];
  for (const log of logs) {
    let r;
    try {
      r = core.replay(log.entries);
    } catch (err) {
      r = { ok: false, mismatches: [{ why: `replay threw: ${String(err?.message ?? err).slice(0, 200)}` }] };
    }
    if (!r.ok) bad.push({ log: log.name, mismatches: (r.mismatches ?? []).slice(0, 10) });
  }
  return [entry(`${P}/replay-node`, bad.length ? FAIL : PASS, { values: { logs: logs.map((l) => l.name), failing: bad } })];
}

/** The hook's perch and tally events against roost-core's goHome and landed answers, roost by roost. */
export function checkEventsMatch(run, logs) {
  const wanted = new Set(logs.map((l) => l.roost));
  const segments = [];
  let cur = null;
  for (const e of run.events) {
    if (e.type === 'roost-core-call' && e.call === 'createRoost') {
      cur = { roost: e.roost, home: Array.isArray(e.args?.[0]?.homeAtStart) ? e.args[0].homeAtStart.length : null, assigned: new Map(), landed: [], perch: [], tally: [] };
      segments.push(cur);
      continue;
    }
    if (!cur) continue;
    if (e.type === 'roost-core-call' && e.answer?.ok === true) {
      if (e.call === 'goHome') for (const h of e.answer.home ?? []) cur.assigned.set(h.gearling, h.perch);
      if (e.call === 'landed') cur.landed.push({ gearling: e.args?.[0], tally: e.answer.tally });
    } else if (e.type === 'perch') cur.perch.push({ gearling: e.gearling, perch: e.perch });
    else if (e.type === 'tally') cur.tally.push({ marks: e.marks, number: e.number });
  }
  const problems = [];
  let comparedLandings = 0;
  for (const s of segments) {
    if (!wanted.has(s.roost)) continue;
    const wantPerch = s.landed.map((l) => ({ gearling: l.gearling, perch: s.assigned.get(l.gearling) ?? null }));
    comparedLandings += s.landed.length;
    if (JSON.stringify(wantPerch) !== JSON.stringify(s.perch)) problems.push({ roost: s.roost, what: 'perch events', expected: wantPerch, actual: s.perch });
    let last = s.home;
    const steps = s.tally.filter((t) => {
      const keep = t.marks !== last;
      last = t.marks;
      return keep;
    });
    const wantTally = s.landed.map((l) => ({ marks: l.tally, number: l.tally }));
    if (JSON.stringify(wantTally) !== JSON.stringify(steps)) problems.push({ roost: s.roost, what: 'tally events', expected: wantTally, actual: steps });
  }
  if (!comparedLandings) return [entry(`${P}/events-match`, LEAD, { missing: 'the logs hold no accepted landed call to compare the perch and tally events with' })];
  return [entry(`${P}/events-match`, problems.length ? FAIL : PASS, { values: { landings: comparedLandings, problems: problems.slice(0, 20) } })];
}

export function gate(runs, ctx) {
  const checks = [];
  const neededLogs = new Set();
  const logRuns = runs.filter((r) => ok(r) && ((r.sequence === 'warm-measure' && ['chrome', 'safari'].includes(r.browser)) || /^g1-/.test(r.sequence ?? '')));
  for (const r of logRuns) for (const name of r.metrics?.checks?.[`${P}/replay-node`]?.values?.logs ?? []) neededLogs.add(name);
  // The build's own math (?route=golden) and roost-core itself (replay.html), in each engine.
  for (const sequence of ['golden', 'replay']) {
    for (const browser of ENGINES) {
      const all = matching(runs, { sequence, browser });
      const counted = all.filter(ok);
      if (!counted.length) {
        checks.push(entry(`${P}/runs`, LEAD, { missing: missingText(`${sequence} in ${browser}`, all) }));
        continue;
      }
      for (const r of counted) {
        const c = r.metrics?.checks?.[`${P}/${sequence}`];
        if (!c) continue;
        checks.push({ id: `${P}/${sequence}`, run: r.id, ...c });
        const inJob = new Set(c.values?.job_logs ?? []);
        const lacking = [...neededLogs].filter((x) => !inJob.has(x));
        if (lacking.length) checks.push(entry(`${P}/job-covers-logs`, LEAD, { missing: `job ${c.values?.job ?? '?'} lacks ${lacking.length} log(s) from the warm R7 and G1 runs (${lacking.slice(0, 5).join(', ')}${lacking.length > 5 ? ', …' : ''}): run m1 golden-job again, then the golden runs` }));
        const golden = readGoldenCases(ctx.goldenDir).cases.map((g) => g.name);
        const inGolden = new Set(c.values?.job_golden ?? []);
        const lackingGolden = golden.filter((x) => !inGolden.has(x));
        if (lackingGolden.length) checks.push(entry(`${P}/job-covers-golden`, LEAD, { missing: `job ${c.values?.job ?? '?'} lacks ${lackingGolden.length} golden case(s): ${lackingGolden.slice(0, 5).join(', ')}` }));
      }
    }
  }
  for (const browser of ['chrome', 'safari']) {
    const all = matching(runs, { sequence: 'warm-measure', browser });
    if (!all.some(ok)) checks.push(entry(`${P}/runs`, LEAD, { missing: `${missingText(`warm-measure in ${browser}`, all)}, so its R7 logs can't be replayed` }));
  }
  if (!logRuns.some((r) => /^g1-/.test(r.sequence ?? ''))) checks.push(entry(`${P}/runs`, LEAD, { missing: 'no counted G1 run, so its logs can’t be replayed' }));
  for (const r of logRuns) {
    for (const cid of [`${P}/replay-node`, `${P}/events-match`]) {
      const c = r.metrics?.checks?.[cid];
      if (c) checks.push({ id: cid, run: r.id, ...c });
    }
  }
  return summarize(checks);
}
