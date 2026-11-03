// m1 golden-job (kit/harness/DESIGN.md §7.7, §12; kit/roost-core/DESIGN.md, the golden route): one job with
// every golden case and the roost-core call logs from the build's warm R7 runs (Chrome and Safari) and its G1
// runs, without answers, plus FILE.expected.json with the answers the harness compares against (the golden
// cases' own, and each log's logged answers). Also the comparing itself, which G8 uses.

import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { phaseWindows } from './frames.mjs';
import { jsonEqual, readJson, readJsonIf, sha256Text } from './util.mjs';

export const DEFAULT_ROOST_CORE = fileURLToPath(new URL('../../../roost-core/roost-core.mjs', import.meta.url));
export const DEFAULT_GOLDEN_DIR = fileURLToPath(new URL('../../../roost-core/golden/', import.meta.url));

/** Loads roost-core's module, or gives why it can't: { core, why }. */
export async function loadRoostCore(path = DEFAULT_ROOST_CORE) {
  if (!existsSync(path)) return { core: null, why: `roost-core isn't there (${path} is missing)` };
  try {
    const core = await import(pathToFileURL(path).href);
    for (const fn of ['runJob', 'replay', 'logToCase']) if (typeof core[fn] !== 'function') return { core: null, why: `${path} has no ${fn}()` };
    return { core, why: null };
  } catch (err) {
    return { core: null, why: `${path} didn't load: ${String(err?.message ?? err).slice(0, 300)}` };
  }
}

/** The golden case files (m1-roost-golden/1), by name order. */
export function readGoldenCases(dir = DEFAULT_GOLDEN_DIR) {
  if (!existsSync(dir)) return { cases: [], why: `no golden cases (${dir} is missing)` };
  const cases = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => readJsonIf(join(dir, f)))
    .filter((c) => c && c.format === 'm1-roost-golden/1');
  return { cases, why: cases.length ? null : `no golden cases in ${dir}` };
}

/** The expected answers of the golden cases themselves (what the server's default job is checked against). */
export function goldenExpected(goldenCases) {
  return {
    format: 'm1-golden-expected/1',
    job: null,
    cases: goldenCases.map((c) => ({ name: c.name, source: 'golden', create_throws: c.create_throws ?? null, answers: (c.steps ?? []).map((s) => (s.answer === undefined ? null : s.answer)) })),
  };
}

/**
 * The roost-core logs a run holds: its roost-core-call events, one log per roost of each page load (roosts are
 * numbered within the page). In a warm run only the roosts made during an R7-playthrough phase count ("the
 * roost-core calls the build made in its R7 runs").
 */
export function runLogs(run) {
  const calls = run.events.filter((e) => e.type === 'roost-core-call');
  if (!calls.length) return [];
  const byRoost = new Map();
  for (const e of calls) {
    const key = `${e.load ?? 1}:${e.roost}`;
    if (!byRoost.has(key)) byRoost.set(key, []);
    byRoost.get(key).push({ entry: { roost: e.roost, seq: e.seq, t: e.t, call: e.call, args: e.args, answer: e.answer }, time: e.time_ms, load: e.load ?? 1 });
  }
  const windows = run.sequence === 'warm-measure' ? r7Windows(run) : null;
  const out = [];
  for (const [key, items] of byRoost) {
    items.sort((a, b) => a.entry.seq - b.entry.seq);
    if (windows) {
      const first = items[0];
      if (!windows.some((w) => w.load === first.load && first.time >= w.start && first.time <= w.end)) continue;
    }
    const [load, roost] = key.split(':').map(Number);
    out.push({ name: `log:${run.id}:${load}:${roost}`, run: run.id, load, roost, entries: items.map((x) => x.entry) });
  }
  return out;
}

/**
 * The R7-playthrough phases of a warm run, each reaching back to the end of the phase before it: the sequence
 * calls setup() (which makes the phase's roost) just before it marks the phase's start, so a roost made in that
 * gap is the phase's own (seen on the stand-in build: createRoost 40-150 ms before each R7 start mark).
 */
export function r7Windows(run) {
  const all = phaseWindows(run.phases, run.frames);
  return all
    .filter((w) => /^R7-playthrough(#\d+)?$/.test(w.name))
    .map((w) => {
      const before = all.filter((x) => x !== w && x.load === w.load && !x.open && x.end <= w.start).map((x) => x.end);
      return { ...w, start: before.length ? Math.max(...before) : -Infinity };
    });
}

/** Whether a run's logs feed G8: the warm runs in Chrome and Safari, and the G1 runs. */
export function logsCount(run) {
  return (run.job === 'warm' && (run.browser === 'chrome' || run.browser === 'safari')) || (run.job === 'check' && /^g1-/.test(run.sequence ?? ''));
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
    expected.push({ name: gc.name ?? log.name, source: 'log', run: log.run, load: log.load, roost: log.roost, create_throws: gc.create_throws ?? null, answers: (gc.steps ?? []).map((s) => (s.answer === undefined ? null : s.answer)) });
  }
  const id = `${build}-${sha256Text(JSON.stringify(cases)).slice(0, 12)}`;
  return { job: { format: 'm1-golden-job/1', id, cases }, expected: { format: 'm1-golden-expected/1', job: id, build, cases: expected } };
}

/**
 * Compares a GoldenResult (m1-golden-result/1) with expected answers. An expected answer of null isn't compared
 * (a silent advance logToCase put back). `only` picks the expected cases compared.
 */
export function compareGolden(result, expected, { only } = {}) {
  const mismatches = [];
  const missing = [];
  if (!result || result.format !== 'm1-golden-result/1') return { ok: false, compared: 0, mismatches: [{ why: 'no m1-golden-result/1 result' }], mismatch_count: 1, missing: [] };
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
  return { ok: !mismatches.length && !missing.length, compared, mismatches: mismatches.slice(0, 20), mismatch_count: mismatches.length, missing: missing.slice(0, 50), missing_count: missing.length };
}

/** The job file and expected answers a golden run used (run.json job_file), or a replay run's (through its replay_of run). */
export function jobFilesFor(run) {
  let meta = run.meta;
  if (run.replayOf && !meta?.job_file) {
    const golden = readJsonIf(join(dirname(run.dir), run.replayOf, 'run.json'));
    if (golden && !golden.__unreadable) meta = golden;
  }
  const jobPath = typeof meta?.job_file === 'string' ? resolve(run.dir, meta.job_file) : null;
  if (!jobPath || !existsSync(jobPath)) return null;
  const exp = [`${jobPath}.expected.json`, jobPath.replace(/\.json$/, '.expected.json')].find((p) => existsSync(p));
  return { job: readJson(jobPath), expected: exp ? readJson(exp) : null, jobPath, expectedPath: exp ?? null };
}

/** The golden result a golden or replay run posted (stream golden), or null. */
export function goldenResultOf(run) {
  const r = [...(run.golden ?? [])].reverse().find((x) => x && x.format === 'm1-golden-result/1');
  return r ?? null;
}

export async function goldenJobCommand({ build, runDirs, out, roostCorePath, goldenDir, loadRun, expandRunDirs, loadRunMeta }) {
  const { core, why } = await loadRoostCore(roostCorePath);
  const { cases: goldenCases, why: goldenWhy } = readGoldenCases(goldenDir);
  const logs = [];
  const used = [];
  for (const dir of expandRunDirs(runDirs)) {
    const meta = await loadRunMeta(dir);
    if (meta.result !== 'ok' || !logsCount(meta)) continue;
    if (build && meta.build && meta.build !== build) continue;
    const run = await loadRun(dir, { states: false });
    const l = runLogs(run);
    if (l.length) used.push(run.id);
    logs.push(...l);
  }
  if (logs.length && !core) throw new Error(`can't turn the build's logs into cases: ${why}`);
  if (!goldenCases.length && !logs.length) throw new Error(`nothing to put in the job: ${goldenWhy}, and no logs in the runs`);
  const { job, expected } = makeJob({ build, goldenCases, logs, core: core ?? { logToCase: () => ({}) } });
  writeFileSync(out, `${JSON.stringify(job)}\n`);
  writeFileSync(`${out}.expected.json`, `${JSON.stringify(expected)}\n`);
  return { id: job.id, golden: goldenCases.length, logs: logs.length, runs: used, goldenWhy, out: basename(out) };
}
