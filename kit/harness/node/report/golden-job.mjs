// m1 golden-job (kit/harness/DESIGN.md §7.7, §12; kit/roost-core/DESIGN.md "The golden route"): one job with
// every golden case and the roost-core call logs from the build's warm R7 runs and G1 runs, without answers,
// plus FILE.expected.json with the answers the harness compares against. Also the comparing itself.

import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { phaseWindows } from './frames.mjs';
import { jsonEqual, readJson, sha256Text } from './util.mjs';

export const DEFAULT_ROOST_CORE = fileURLToPath(new URL('../../../roost-core/roost-core.mjs', import.meta.url));
export const DEFAULT_GOLDEN_DIR = fileURLToPath(new URL('../../../roost-core/golden/', import.meta.url));

/** Loads roost-core's module (kit/roost-core/roost-core.mjs), or gives why it can't. */
export async function loadRoostCore(path = DEFAULT_ROOST_CORE) {
  if (!existsSync(path)) return { core: null, why: `roost-core isn't built yet (${path} is missing)` };
  try {
    const core = await import(pathToFileURL(path).href);
    for (const fn of ['runJob', 'replay', 'logToCase']) if (typeof core[fn] !== 'function') return { core: null, why: `${path} has no ${fn}()` };
    return { core, why: null };
  } catch (err) {
    return { core: null, why: `${path} didn't load: ${String(err?.message ?? err).slice(0, 300)}` };
  }
}

/** The golden case files (m1-roost-golden/1). */
export function readGoldenCases(dir = DEFAULT_GOLDEN_DIR) {
  if (!existsSync(dir)) return { cases: [], why: `no golden cases yet (${dir} is missing)` };
  const cases = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => readJson(join(dir, f)))
    .filter((c) => c && c.format === 'm1-roost-golden/1');
  return { cases, why: cases.length ? null : `no golden cases in ${dir}` };
}

/**
 * The roost-core logs a run holds: its roost-core-call events, one log per roost. In a warm run only the
 * roosts made during an R7 phase count (gates G8: "the roost-core calls the build made in its R7 runs").
 * @returns {{ name: string, run: string, roost: number, entries: object[] }[]}
 */
export function runLogs(run) {
  const calls = run.events.filter((e) => e.type === 'roost-core-call');
  if (!calls.length) return [];
  const byRoost = new Map();
  for (const e of calls) {
    if (!byRoost.has(e.roost)) byRoost.set(e.roost, []);
    byRoost.get(e.roost).push({ roost: e.roost, seq: e.seq, t: e.t, call: e.call, args: e.args, answer: e.answer, _time: e.time_ms });
  }
  let windows = null;
  if (run.sequence === 'warm-measure') windows = phaseWindows(run.phases).filter((w) => /^R7-playthrough(#\d+)?$/.test(w.name));
  const out = [];
  for (const [roost, entries] of byRoost) {
    entries.sort((a, b) => a.seq - b.seq);
    if (windows) {
      const t0 = entries[0]._time;
      if (!windows.some((w) => t0 >= w.start && t0 <= w.end)) continue;
    }
    out.push({ name: `log:${run.id}:${roost}`, run: run.id, roost, entries: entries.map(({ _time, ...e }) => e) });
  }
  return out;
}

/** Whether a run's logs feed G8: the warm R7 runs in Chrome and Safari, and the G1 runs. */
export function logsCount(run) {
  return (run.sequence === 'warm-measure' && (run.browser === 'chrome' || run.browser === 'safari')) || /^g1-/.test(run.sequence ?? '');
}

/** Makes the job and its expected answers. */
export function makeJob({ build, goldenCases, logs, core }) {
  const cases = [];
  const expected = [];
  for (const c of goldenCases) {
    cases.push({ name: c.name, create: c.create, steps: (c.steps ?? []).map((s) => ({ call: s.call, args: s.args })) });
    expected.push({ name: c.name, source: 'golden', create_throws: c.create_throws ?? null, answers: (c.steps ?? []).map((s) => (s.answer === undefined ? null : s.answer)) });
  }
  for (const log of logs) {
    const gc = core.logToCase(log.entries, log.name);
    cases.push({ name: gc.name ?? log.name, create: gc.create, steps: (gc.steps ?? []).map((s) => ({ call: s.call, args: s.args })) });
    expected.push({ name: gc.name ?? log.name, source: 'log', run: log.run, roost: log.roost, create_throws: gc.create_throws ?? null, answers: (gc.steps ?? []).map((s) => (s.answer === undefined ? null : s.answer)) });
  }
  const body = JSON.stringify(cases);
  const id = `${build}-${sha256Text(body).slice(0, 12)}`;
  return {
    job: { format: 'm1-golden-job/1', id, cases },
    expected: { format: 'm1-golden-expected/1', job: id, build, cases: expected },
  };
}

/**
 * Compares a GoldenResult (m1-golden-result/1) with the expected answers. An expected answer of null isn't
 * compared (a silent advance from logToCase).
 */
export function compareGolden(result, expected, { only } = {}) {
  const mismatches = [];
  const missing = [];
  if (!result || result.format !== 'm1-golden-result/1') return { ok: false, compared: 0, mismatches: [{ why: 'no m1-golden-result/1 result' }], missing: [] };
  if (expected.job && result.job !== expected.job) mismatches.push({ why: `the result is for job ${String(result.job).slice(0, 80)}, not ${expected.job}` });
  const byName = new Map((result.cases ?? []).map((c) => [c.name, c]));
  let compared = 0;
  for (const want of expected.cases) {
    if (only && !only(want)) continue;
    const got = byName.get(want.name);
    if (!got) {
      missing.push(want.name);
      continue;
    }
    compared += 1;
    if ((got.threw ?? null) !== (want.create_throws ?? null)) {
      mismatches.push({ case: want.name, step: 'create', expected: want.create_throws ?? null, actual: got.threw ?? null });
      continue;
    }
    const answers = got.answers ?? [];
    if (answers.length !== want.answers.length) mismatches.push({ case: want.name, step: 'count', expected: want.answers.length, actual: answers.length });
    want.answers.forEach((a, i) => {
      if (a === null) return;
      if (!jsonEqual(a, answers[i])) mismatches.push({ case: want.name, step: i, expected: a, actual: answers[i] ?? null });
    });
  }
  return { ok: !mismatches.length && !missing.length, compared, mismatches: mismatches.slice(0, 50), mismatch_count: mismatches.length, missing };
}

/** Finds the job and expected answers a golden or replay run used: copies in the run folder, else run.json job_file. */
export function jobFilesFor(run) {
  const cands = [];
  for (const name of ['golden-job.json']) cands.push(join(run.dir, name));
  if (typeof run.meta?.job_file === 'string') cands.push(resolve(run.dir, run.meta.job_file));
  for (const jobPath of cands) {
    if (!existsSync(jobPath)) continue;
    const exp = [`${jobPath}.expected.json`, jobPath.replace(/\.json$/, '.expected.json')].find((p) => existsSync(p));
    return { job: readJson(jobPath), expected: exp ? readJson(exp) : null, jobPath, expectedPath: exp ?? null };
  }
  return null;
}

export async function goldenJobCommand({ build, runDirs, out, roostCorePath, goldenDir, loadRun, expandRunDirs }) {
  const { core, why } = await loadRoostCore(roostCorePath);
  const { cases: goldenCases, why: goldenWhy } = readGoldenCases(goldenDir);
  const logs = [];
  for (const dir of expandRunDirs(runDirs)) {
    const run = await loadRun(dir, { states: false });
    if (run.result !== 'ok' || !logsCount(run)) continue;
    logs.push(...runLogs(run));
  }
  if (logs.length && !core) throw new Error(`can't turn the build's logs into cases: ${why}`);
  if (!goldenCases.length && !logs.length) throw new Error(`nothing to put in the job: ${goldenWhy}, and no logs in the runs`);
  const { job, expected } = makeJob({ build, goldenCases, logs, core: core ?? { logToCase: () => ({}) } });
  writeFileSync(out, `${JSON.stringify(job)}\n`);
  writeFileSync(`${out}.expected.json`, `${JSON.stringify(expected)}\n`);
  return { id: job.id, golden: goldenCases.length, logs: logs.length, goldenWhy, out: basename(out) };
}
