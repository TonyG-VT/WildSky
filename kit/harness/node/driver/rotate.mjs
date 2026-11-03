// m1 rotate (kit/harness/DESIGN.md §7.9, §7.10; measurement.machine, measurement.repeats, gap 24): every
// build's measured runs in one stretch, back to back, holding the machine lock (kind measured) for all of it.
//
// Rounds: each round runs one job for every build, and the order rotates each round (A B C, then B C A,
// then C A B), continuing across jobs. The download job takes `repeats` rounds (--reps), each with one
// fast and one slow run per build, so its repetitions are spread over the stretch as the builds take turns;
// warm takes one round (one warm run holds the three measured repetitions, gap 24) and gpu one round.
//
// The reruns the 5% rule asks for (§9.1) join the stretch with --reruns FILE: the whole job again for each
// build named, after the planned rounds, in the same rotating order. The file is m1-reruns/1:
//   { "format": "m1-reruns/1", "due": [ { "build": "A", "job": "warm" | "gpu" | "download", "rerun_of": "…" } ] }
// (a bare array of the same entries is read too). rerun_of goes into each run.json. The reruns aren't part of
// the plan's identity: the same command with --reruns added (once the report has asked for them) adds their
// steps to the stretch already recorded and runs only those.
//
// A void run is retried up to twice (session.mjs); a step still void is marked void and the stretch goes
// on, so nothing is skipped; m1 then exits 3. The state file (m1-rotate/1, --state, by default
// <runs>/rotate-<plan>.json) records every step, so the same command run again does only the steps not yet
// done (pending or void); --fresh starts the plan over.
//
// Each step records the browser versions its runs ran (step.browsers, "chrome 156.0.8078.80"). Chrome updates
// itself, and measurement.browsers says that if a browser updates during the measuring period, every build's
// runs in it are done again: so when the steps done hold more than one version of a browser, m1 says which and
// exits 3, and the lead runs the stretch again with --fresh once the version holds.
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { acquire } from './lock.mjs';
import { loadKit, loadOverrides, num } from './kit.mjs';
import { readMethod } from './gpu.mjs';
import { isoNow, cut } from '../lib/util.mjs';

export function rotated(list, k) {
  const n = list.length;
  if (!n) return [];
  const s = ((k % n) + n) % n;
  return [...list.slice(s), ...list.slice(0, s)];
}

// The rounds of the stretch: [{ round, job, order: [names], rep?, rerun: bool }].
export function planRounds({ names, jobs, reps, reruns = [] }) {
  const rounds = [];
  let k = 0;
  const push = (job, extra, who) => {
    rounds.push({ round: k + 1, job, order: rotated(who, k), rerun: false, ...extra });
    k++;
  };
  for (const job of jobs) {
    if (job === 'download') for (let rep = 1; rep <= reps; rep++) push('download', { rep }, names);
    else push(job, {}, names);
  }
  for (const job of jobs) {
    const who = names.filter((n) => reruns.some((x) => x.build === n && x.job === job));
    if (!who.length) continue;
    if (job === 'download') for (let rep = 1; rep <= reps; rep++) push('download', { rep, rerun: true }, who);
    else push(job, { rerun: true }, who);
  }
  return rounds;
}

// A planned step's key is its round, job and build (and repetition); a rerun's is its job, build and rerun_of,
// so the same rerun keeps its key whatever other reruns join.
export function planSteps(rounds, reruns = []) {
  const steps = [];
  for (const r of rounds) {
    for (const build of r.order) {
      const due = r.rerun ? reruns.find((x) => x.build === build && x.job === r.job) : null;
      const rep = r.rep ? `:${r.rep}` : '';
      steps.push({
        key: r.rerun ? `rerun:${r.job}:${build}:${due?.rerun_of ?? '5% rule'}${rep}` : `${r.round}:${r.job}:${build}${rep}`,
        round: r.round, job: r.job, build, rep: r.rep ?? null,
        rerun_of: due ? (due.rerun_of ?? '5% rule') : null,
        status: 'pending', runs: [], why: null, ended: null,
      });
    }
  }
  return steps;
}

export function readReruns(path) {
  if (!path) return [];
  let doc;
  try { doc = JSON.parse(readFileSync(path, 'utf8')); } catch (err) { throw new Error(`--reruns ${path}: ${err.message}`); }
  const list = Array.isArray(doc) ? doc : doc && doc.format === 'm1-reruns/1' && Array.isArray(doc.due) ? doc.due : null;
  if (!list) throw new Error(`--reruns ${path} isn't m1-reruns/1 ({ format, due: [...] })`);
  return list.map((x, i) => {
    if (!x || typeof x.build !== 'string' || !['warm', 'gpu', 'download'].includes(x.job)) throw new Error(`--reruns ${path}: entry ${i} needs a build and a job (warm, gpu or download)`);
    return { build: x.build, job: x.job, rerun_of: typeof x.rerun_of === 'string' ? cut(x.rerun_of, 200) : null };
  });
}

function planHash(o, reps) {
  const basis = { builds: o.builds.map((b) => [b.name, b.staged, b.port]), jobs: o.jobs, reps, page: o.common.page };
  return createHash('sha256').update(JSON.stringify(basis)).digest('hex');
}

function saveState(path, state) {
  state.updated = isoNow();
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
  renameSync(tmp, path);
}

const finalOf = (runs) => {
  const replaced = new Set(runs.map((r) => r.run.json.retry_of).filter(Boolean));
  return runs.filter((r) => !replaced.has(r.id));
};

// The browser versions of a step's runs: ["chrome 156.0.8078.80", …].
export function browsersOf(runs) {
  const out = new Set();
  for (const r of runs) {
    const b = r?.run?.json?.browser;
    if (b && b.name && b.version) out.add(`${b.name} ${b.version}`);
  }
  return [...out].sort();
}

// The browsers that ran in more than one version over the steps done: [{ browser, versions: [...] }]. Playwright's
// Chromium, launch.mjs's fallback when Chrome won't start, counts as another version of Chrome, so a stretch
// that fell back for some runs is named too.
export function versionChanges(steps) {
  const seen = new Map();
  for (const st of steps) {
    if (st.status !== 'ok' && st.status !== 'error') continue;
    for (const bv of st.browsers ?? []) {
      const i = bv.indexOf(' ');
      const name = i > 0 ? bv.slice(0, i) : bv;
      const family = name === 'chromium' ? 'chrome' : name;
      if (!seen.has(family)) seen.set(family, []);
      const list = seen.get(family);
      if (!list.includes(bv)) list.push(bv);
    }
  }
  return [...seen].filter(([, v]) => v.length > 1).map(([browser, versions]) => ({ browser, versions }));
}

async function jobFn(job) {
  if (job === 'warm') return (await import('./jobs/warm.mjs')).warmJob;
  if (job === 'gpu') return (await import('./jobs/gpu.mjs')).gpuJob;
  return (await import('./jobs/download.mjs')).downloadJob;
}

// o: from cli.mjs rotateOptions. Resolves the exit code.
export async function rotate(o, { say = (m) => process.stdout.write(`${m}\n`), openEnv = null } = {}) {
  const open = openEnv ?? (await import('./jobs/session.mjs')).openEnv;
  if (o.jobs.includes('gpu')) readMethod(o.gpuMethodPath);
  const kit = await loadKit(o.common.kitPath, { overrides: await loadOverrides(o.common.overridesPath) });
  const reps = o.reps ?? num(kit, 'repeats');
  const reruns = readReruns(o.reruns);
  for (const x of reruns) if (!o.builds.some((b) => b.name === x.build)) throw new Error(`--reruns names the build ${x.build}, which --builds doesn't`);
  const names = o.builds.map((b) => b.name);
  const rounds = planRounds({ names, jobs: o.jobs, reps, reruns });
  const hash = planHash(o, reps);
  const statePath = o.state ?? join(o.common.runsDir, `rotate-${hash.slice(0, 12)}.json`);
  let state = null;
  if (existsSync(statePath) && !o.fresh) {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
    if (state.format !== 'm1-rotate/1' || state.plan_sha256 !== hash) throw new Error(`${statePath} is the state of another plan: pass --fresh to start this one over, or --state FILE`);
    say(`resuming the stretch in ${statePath}: ${state.steps.filter((s) => s.status === 'ok' || s.status === 'error').length} of ${state.steps.length} steps done`);
    // reruns named now that the stretch hasn't got yet join it
    const known = new Set(state.steps.map((x) => x.key));
    const added = planSteps(rounds, reruns).filter((x) => !known.has(x.key));
    if (added.length) {
      state.steps.push(...added);
      for (const x of reruns) if (!state.reruns.some((y) => y.build === x.build && y.job === x.job && y.rerun_of === x.rerun_of)) state.reruns.push(x);
      state.rounds = rounds;
      saveState(statePath, state);
      say(`${added.length} rerun step${added.length === 1 ? '' : 's'} joined the stretch`);
    }
  } else {
    if (existsSync(statePath)) renameSync(statePath, `${statePath}.old-${Date.now()}`);
    state = { format: 'm1-rotate/1', plan_sha256: hash, builds: o.builds, jobs: o.jobs, reps, reruns, rounds, started: isoNow(), updated: null, ended: null, steps: planSteps(rounds, reruns) };
    saveState(statePath, state);
  }
  say(`m1 rotate: ${rounds.length} round${rounds.length === 1 ? '' : 's'}, ${state.steps.length} steps; state in ${statePath}`);
  for (const r of rounds) say(`  round ${r.round}: ${r.job}${r.rep ? ` (repetition ${r.rep})` : ''}${r.rerun ? ' (rerun)' : ''}: ${r.order.join(' ')}`);
  const lock = await acquire({
    kind: 'measured', holder: `m1 rotate ${names.join(',')}`, path: o.common.lock,
    onWait: (cur) => say(`waiting for the machine lock (held by ${cur?.holder ?? '?'}, ${cur?.kind ?? '?'}, since ${cur?.since ?? '?'})`),
    onStale: (cur) => say(`removed a stale machine lock (${cur.holder}, pid ${cur.pid} is gone)`),
  });
  try {
    for (const step of state.steps) {
      if (step.status === 'ok' || step.status === 'error') continue;
      const b = o.builds.find((x) => x.name === step.build);
      say(`round ${step.round}: ${step.job} for ${step.build}${step.rep ? ` (repetition ${step.rep})` : ''}`);
      const env = await open({ ...o.common, build: { name: b.name, staged: b.staged, port: b.port, page: o.common.page, plain: o.common.plain }, gpuMethodPath: o.gpuMethodPath, say });
      let res;
      try {
        const fn = await jobFn(step.job);
        res = await fn(env, { round: step.round, rerun_of: step.rerun_of, rep: step.rep ?? undefined });
      } catch (err) {
        res = { runs: [], void: false, error: err };
      } finally {
        await env.close();
      }
      const finals = finalOf(res.runs);
      step.runs = res.runs.map((r) => r.id);
      step.browsers = browsersOf(finals);
      step.ended = isoNow();
      if (res.error) {
        // a crash of the harness's own code is a void (§7.9): the step is done again on the next run
        step.status = 'void';
        step.why = cut(`harness: ${res.error.message || res.error}`, 500);
      } else if (res.void) {
        step.status = 'void';
        step.why = finals.filter((r) => r.run.json.result === 'void').map((r) => `${r.id}: ${r.run.json.why}`).join('; ').slice(0, 1000);
      } else if (finals.some((r) => r.run.json.result === 'error')) {
        step.status = 'error';
        step.why = finals.filter((r) => r.run.json.result === 'error').map((r) => `${r.id}: ${r.run.json.why}`).join('; ').slice(0, 1000);
      } else {
        step.status = 'ok';
      }
      saveState(statePath, state);
      say(`  ${step.status}${step.why ? `: ${step.why}` : ''}`);
    }
  } finally {
    lock.release();
  }
  state.ended = isoNow();
  saveState(statePath, state);
  const count = (x) => state.steps.filter((s) => s.status === x).length;
  say(`m1 rotate: ${count('ok')} ok, ${count('error')} error, ${count('void')} void, of ${state.steps.length} steps (${statePath})`);
  const changed = versionChanges(state.steps);
  if (changed.length) {
    state.browser_changed = changed;
    saveState(statePath, state);
    for (const c of changed) say(`${c.browser} ran in more than one version during the stretch (${c.versions.join(', ')}): measurement.browsers says every build's runs in it are done again. Once the version holds, run the same command with --fresh.`);
  }
  if (count('void')) {
    say('still void after the retries: mend the harness or the machine and run the same command again; it does only the steps not done (§7.9)');
    return 3;
  }
  if (changed.length) return 3;
  return count('error') ? 1 : 0;
}
