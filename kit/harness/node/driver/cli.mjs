// The driver-and-measure unit's commands (kit/harness/DESIGN.md §12): m1 run, m1 rotate, m1 safari and
// m1 gpu-method. bin/m1.mjs turns a UsageError into exit code 2.
//
// Exit codes (§12): 0 done, every run ok; 1 an error (the command's own, or a run whose result is error, which
// the summary names); 2 wrong usage; 3 needs the lead (a run still void after its retries, §7.9).
//
// Flags beyond §12's, each with the default of §2 (every path and port is a flag):
//   --kit-data FILE (H/kit-data.json)   --certs DIR (H/certs)   --profiles DIR (H/profiles)   --lock FILE
//   (H/machine.lock)   --tabs-port N (9441)   --proxy-port N (9440)   --gpu-method FILE (H/gpu-method.json)
//   --team-report FILE (the staged build's m1-report.yaml, for engine_files)   --idle-window S (10)
//   --round N, --rerun-of ID (run.json's round and rerun_of)   --plain (the server's plain mode, §6.1)
//   --headless   tests only: the headed jobs run headless, and their runs are marked test: true
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseFlags, UsageError, requireFlag } from '../lib/args.mjs';
import { defaults } from '../lib/paths.mjs';
import { GAPS } from './defaults.mjs';
import { JOBS } from './sequences.mjs';
import { releaseAll } from './lock.mjs';
import { METHODS, probeMethod, writeMethod, readMethod } from './gpu.mjs';

const say = (m) => process.stdout.write(`${m}\n`);

// ---- flag helpers ----------------------------------------------------------------------------------------

export function portValue(v, name) {
  if (!/^\d+$/.test(String(v))) throw new UsageError(`--${name} must be a port number, not ${JSON.stringify(v)}`);
  const n = Number(v);
  if (n < 1 || n > 65535) throw new UsageError(`--${name} must be a port from 1 to 65535, not ${n}`);
  return n;
}

export function numberValue(values, name, fallback, { min = 0, max = Infinity } = {}) {
  const v = values[name];
  if (v === undefined) return fallback;
  if (!/^\d+(\.\d+)?$/.test(v)) throw new UsageError(`--${name} must be a number, not ${JSON.stringify(v)}`);
  const n = Number(v);
  if (n < min || n > max) throw new UsageError(`--${name} must be from ${min} to ${max}, not ${n}`);
  return n;
}

export function intValue(values, name, fallback, { min = 0 } = {}) {
  const v = values[name];
  if (v === undefined) return fallback;
  if (!/^\d+$/.test(v)) throw new UsageError(`--${name} must be a whole number, not ${JSON.stringify(v)}`);
  const n = Number(v);
  if (n < min) throw new UsageError(`--${name} must be at least ${min}, not ${n}`);
  return n;
}

export function oneOf(values, name, choices) {
  const v = values[name];
  if (v === undefined) return undefined;
  if (!choices.includes(v)) throw new UsageError(`--${name} must be one of ${choices.join(', ')}, not ${JSON.stringify(v)}`);
  return v;
}

// "9442-9449" or "9442" → [9442, …, 9449]
export function portRange(text, name = 'ports') {
  const m = /^(\d+)(?:-(\d+))?$/.exec(String(text || '').trim());
  if (!m) throw new UsageError(`--${name} must look like 9442-9449, not ${JSON.stringify(text)}`);
  const a = portValue(m[1], name), b = m[2] ? portValue(m[2], name) : a;
  if (b < a) throw new UsageError(`--${name}: ${b} comes before ${a}`);
  const out = [];
  for (let p = a; p <= b; p++) out.push(p);
  return out;
}

// "A-B,C-D" → [[A..B], [C..D]] flattened, for --team-ports
export function portRanges(text, name) {
  return String(text).split(',').filter(Boolean).flatMap((part) => portRange(part, name));
}

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function buildName(v, flag = 'build') {
  if (!NAME_RE.test(String(v))) throw new UsageError(`--${flag}: a build name is letters, digits, dot, dash or underscore (not ${JSON.stringify(v)})`);
  return v;
}

function stagedDir(v, flag = 'staged') {
  const dir = resolve(v);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new UsageError(`--${flag} ${dir} is not a folder`);
  return dir;
}

// "A=DIR,B=DIR" → [{ name, staged }]
export function buildList(text) {
  const out = [];
  for (const part of String(text || '').split(',').filter(Boolean)) {
    const i = part.indexOf('=');
    if (i <= 0) throw new UsageError(`--builds wants NAME=DIR pairs, not ${JSON.stringify(part)}`);
    const name = buildName(part.slice(0, i), 'builds');
    if (out.some((b) => b.name === name)) throw new UsageError(`--builds names ${name} twice`);
    out.push({ name, staged: stagedDir(part.slice(i + 1), 'builds') });
  }
  if (!out.length) throw new UsageError('--builds names no build');
  return out;
}

export const COMMON_FLAGS = {
  runs: { type: 'string' },
  'kit-data': { type: 'string' },
  certs: { type: 'string' },
  profiles: { type: 'string' },
  lock: { type: 'string' },
  'tabs-port': { type: 'string' },
  'proxy-port': { type: 'string' },
  'idle-cpu': { type: 'string' },
  'idle-gpu': { type: 'string' },
  'idle-wait': { type: 'string' },
  'idle-window': { type: 'string' },
  timeout: { type: 'string' },
  'test-overrides': { type: 'string' },
  page: { type: 'string' },
  plain: { type: 'boolean' },
  headless: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
};

// The options openEnv takes, from the common flags.
export function commonOptions(values) {
  const d = defaults();
  const page = values.page ?? 'index.html';
  if (/(^|\/)\.\.(\/|$)|^\/|\\/.test(page)) throw new UsageError(`--page must be a path inside the build, not ${JSON.stringify(page)}`);
  return {
    page,
    kitPath: values['kit-data'] ? resolve(values['kit-data']) : d.kitData,
    overridesPath: values['test-overrides'] ? resolve(values['test-overrides']) : null,
    runsDir: values.runs ? resolve(values.runs) : d.runs,
    profilesDir: values.profiles ? resolve(values.profiles) : d.profiles,
    certDir: values.certs ? resolve(values.certs) : d.certDir,
    lock: values.lock ? resolve(values.lock) : join(d.home, 'machine.lock'),
    tabsPort: values['tabs-port'] !== undefined ? portValue(values['tabs-port'], 'tabs-port') : 9441,
    proxyPort: values['proxy-port'] !== undefined ? portValue(values['proxy-port'], 'proxy-port') : 9440,
    idle: {
      cpu_pct: numberValue(values, 'idle-cpu', GAPS.idle.cpu_pct, { min: 0, max: 100 }),
      gpu_pct: numberValue(values, 'idle-gpu', GAPS.idle.gpu_pct, { min: 0, max: 100 }),
      wait_s: numberValue(values, 'idle-wait', GAPS.idle.wait_s, { min: 0 }),
      window_s: numberValue(values, 'idle-window', GAPS.idle.window_s, { min: 1, max: 600 }),
    },
    timeout_ms: values.timeout !== undefined ? numberValue(values, 'timeout', null, { min: 1 }) * 1000 : null,
    headless: Boolean(values.headless),
    plain: Boolean(values.plain),
  };
}

// The exit code and a summary line from a job's runs (§12): 3 when a run is still void after its retries,
// 1 when a run ended in error, else 0.
export function exitCode(res) {
  if (res.void) return 3;
  const finals = finalRuns(res.runs);
  if (finals.some((r) => r.run.json.result === 'error')) return 1;
  return 0;
}

// The runs that count: each retry chain's last run.
export function finalRuns(runs) {
  const replaced = new Set(runs.map((r) => r.run.json.retry_of).filter(Boolean));
  return runs.filter((r) => !replaced.has(r.id));
}

export function summaryLines(res, runsDir, build) {
  const finals = finalRuns(res.runs);
  const count = (x) => finals.filter((r) => r.run.json.result === x).length;
  const lines = [`${finals.length} run${finals.length === 1 ? '' : 's'} (${res.runs.length} with retries): ${count('ok')} ok, ${count('error')} error, ${count('void')} void`];
  for (const r of finals) if (r.run.json.result !== 'ok') lines.push(`  ${r.run.json.result}: ${r.id}${r.run.json.why ? ` (${r.run.json.why})` : ''}`);
  if (res.void) lines.push('still void after the retries: mend the harness or the machine and run it again (§7.9)');
  lines.push(`run folders: ${join(runsDir, build)}`);
  return lines;
}

function installSignals(cleanup) {
  let done = false;
  const handler = (sig) => {
    if (done) return;
    done = true;
    try { releaseAll(); } catch { /* best effort */ }
    Promise.resolve(cleanup ? cleanup() : null).catch(() => {}).finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
    setTimeout(() => process.exit(sig === 'SIGINT' ? 130 : 143), 5000).unref();
  };
  process.once('SIGINT', handler);
  process.once('SIGTERM', handler);
  return () => { process.removeListener('SIGINT', handler); process.removeListener('SIGTERM', handler); };
}

// ---- m1 run ----------------------------------------------------------------------------------------------

const RUN_FLAGS = {
  ...COMMON_FLAGS,
  build: { type: 'string' },
  staged: { type: 'string' },
  port: { type: 'string' },
  sequence: { type: 'string' },
  tier: { type: 'string' },
  browser: { type: 'string' },
  input: { type: 'string' },
  speed: { type: 'string' },
  reps: { type: 'string' },
  'job-file': { type: 'string' },
  'gpu-method': { type: 'string' },
  'team-report': { type: 'string' },
  round: { type: 'string' },
  'rerun-of': { type: 'string' },
};

const RUN_USAGE = 'run <warm|gpu|download|load-check|capture|check|golden> --build NAME --staged DIR --port N [--page index.html] [--sequence ID | all] [--tier top|lowest] [--browser chrome|chromium|webkit|firefox] [--input pad|keys|touch] [--speed fast|slow] [--reps N] [--job-file FILE] [--runs DIR] [--idle-cpu P] [--idle-gpu P] [--idle-wait S] [--idle-window S] [--timeout S] [--test-overrides FILE] [--kit-data FILE] [--certs DIR] [--profiles DIR] [--lock FILE] [--tabs-port N] [--proxy-port N] [--gpu-method FILE] [--team-report FILE] [--round N] [--rerun-of ID] [--plain] [--headless]';

// Which flags each job takes besides the common ones.
const JOB_FLAGS = {
  warm: ['tier', 'input', 'browser'],
  gpu: ['gpu-method', 'browser'],
  download: ['speed', 'reps', 'team-report', 'tier', 'browser'],
  'load-check': ['tier', 'browser'],
  capture: ['sequence', 'tier', 'input', 'browser'],
  check: ['sequence', 'tier', 'browser', 'input'],
  golden: ['browser', 'job-file', 'tier'],
};

// The jobs that run only in Chrome (§7): their --browser takes chrome, or chromium (Playwright's Chromium) for the
// harness's own tests. A run in Chromium chosen this way is marked test: true (session.mjs), never a measurement.
const CHROME_JOBS = new Set(['warm', 'gpu', 'download', 'load-check', 'capture']);

export function runOptions(argv) {
  const { values, positionals } = parseFlags(argv, RUN_FLAGS, { positionals: true });
  if (values.help) return { help: true };
  const job = positionals[0];
  if (!job) throw new UsageError(`which job? one of ${JOBS.join(', ')}`);
  if (positionals.length > 1) throw new UsageError(`one job at a time (got ${positionals.join(' ')})`);
  if (!JOBS.includes(job)) throw new UsageError(`no job ${JSON.stringify(job)}: one of ${JOBS.join(', ')}`);
  for (const k of ['sequence', 'tier', 'browser', 'input', 'speed', 'reps', 'job-file', 'gpu-method', 'team-report']) {
    if (values[k] !== undefined && !JOB_FLAGS[job].includes(k)) throw new UsageError(`--${k} isn't a flag of m1 run ${job}`);
  }
  const common = commonOptions(values);
  const build = { name: buildName(requireFlag(values, 'build')), staged: stagedDir(requireFlag(values, 'staged')), port: portValue(requireFlag(values, 'port'), 'port'), page: common.page, plain: common.plain };
  const opts = {
    sequence: values.sequence,
    tier: oneOf(values, 'tier', ['top', 'lowest']),
    browser: oneOf(values, 'browser', ['chrome', 'chromium', 'webkit', 'firefox']),
    input: oneOf(values, 'input', ['pad', 'keys', 'touch']),
    speed: oneOf(values, 'speed', ['fast', 'slow']),
    reps: intValue(values, 'reps', undefined, { min: 1 }),
    jobFile: values['job-file'] ? resolve(values['job-file']) : undefined,
    round: intValue(values, 'round', undefined, { min: 1 }) ?? null,
    rerun_of: values['rerun-of'] ?? null,
  };
  if (opts.browser && CHROME_JOBS.has(job) && opts.browser !== 'chrome' && opts.browser !== 'chromium') throw new UsageError(`m1 run ${job} runs in Chrome: --browser chrome, or chromium for the harness's own tests`);
  if (opts.jobFile && !existsSync(opts.jobFile)) throw new UsageError(`--job-file ${opts.jobFile} doesn't exist`);
  const d = defaults();
  const o = {
    ...common,
    build,
    gpuMethodPath: values['gpu-method'] ? resolve(values['gpu-method']) : join(d.home, 'gpu-method.json'),
    teamReport: values['team-report'] ? resolve(values['team-report']) : null,
    say,
  };
  return { job, o, opts };
}

export async function jobFunction(job) {
  switch (job) {
    case 'warm': return (await import('./jobs/warm.mjs')).warmJob;
    case 'gpu': return (await import('./jobs/gpu.mjs')).gpuJob;
    case 'download': return (await import('./jobs/download.mjs')).downloadJob;
    case 'load-check': return (await import('./jobs/load-check.mjs')).loadCheckJob;
    case 'capture': return (await import('./jobs/capture.mjs')).captureJob;
    case 'check': return (await import('./jobs/check.mjs')).checkJob;
    case 'golden': return (await import('./jobs/golden.mjs')).goldenJob;
    default: throw new UsageError(`no job ${job}`);
  }
}

async function runCommand(argv) {
  const parsed = runOptions(argv);
  if (parsed.help) { say(`usage: m1 ${RUN_USAGE}`); return 0; }
  const { job, o, opts } = parsed;
  // the gpu job needs its method before anything starts (§7.5)
  if (job === 'gpu') readMethod(o.gpuMethodPath);
  const fn = await jobFunction(job);
  const { openEnv } = await import('./jobs/session.mjs');
  const env = await openEnv(o);
  const off = installSignals(() => env.close());
  try {
    const res = await fn(env, opts);
    for (const l of summaryLines(res, env.runsDir, o.build.name)) say(l);
    return exitCode(res);
  } finally {
    off();
    await env.close();
  }
}

// ---- m1 rotate -------------------------------------------------------------------------------------------

const ROTATE_FLAGS = {
  ...COMMON_FLAGS,
  builds: { type: 'string' },
  jobs: { type: 'string' },
  ports: { type: 'string' },
  reps: { type: 'string' },
  reruns: { type: 'string' },
  state: { type: 'string' },
  fresh: { type: 'boolean' },
  'gpu-method': { type: 'string' },
};
const ROTATE_USAGE = 'rotate --builds A=DIR,B=DIR,… --jobs download,warm,gpu --ports 9442-9449 [--page index.html] [--runs DIR] [--reps N] [--reruns FILE] [--state FILE] [--fresh] [--gpu-method FILE] [the common flags of m1 run]';

export function rotateOptions(argv) {
  const { values, positionals } = parseFlags(argv, ROTATE_FLAGS, { positionals: true });
  if (values.help) return { help: true };
  if (positionals.length) throw new UsageError(`m1 rotate takes no positional arguments (got ${positionals.join(' ')})`);
  const common = commonOptions(values);
  const builds = buildList(requireFlag(values, 'builds'));
  const ports = portRange(requireFlag(values, 'ports'));
  if (ports.length < builds.length) throw new UsageError(`--ports gives ${ports.length} port${ports.length === 1 ? '' : 's'} for ${builds.length} builds`);
  for (const p of [common.tabsPort, common.proxyPort]) if (ports.slice(0, builds.length).includes(p)) throw new UsageError(`--ports overlaps the tabs or proxy port ${p}`);
  const jobs = String(values.jobs ?? 'download,warm,gpu').split(',').filter(Boolean);
  for (const j of jobs) if (!['download', 'warm', 'gpu'].includes(j)) throw new UsageError(`m1 rotate runs the measured jobs download, warm and gpu, not ${JSON.stringify(j)}`);
  if (new Set(jobs).size !== jobs.length) throw new UsageError('--jobs names a job twice');
  const d = defaults();
  return {
    common, jobs,
    builds: builds.map((b, i) => ({ ...b, port: ports[i] })),
    reps: intValue(values, 'reps', undefined, { min: 1 }),
    reruns: values.reruns ? resolve(values.reruns) : null,
    state: values.state ? resolve(values.state) : null,
    fresh: Boolean(values.fresh),
    gpuMethodPath: values['gpu-method'] ? resolve(values['gpu-method']) : join(d.home, 'gpu-method.json'),
  };
}

async function rotateCommand(argv) {
  const o = rotateOptions(argv);
  if (o.help) { say(`usage: m1 ${ROTATE_USAGE}`); return 0; }
  const { rotate } = await import('./rotate.mjs');
  const off = installSignals();
  try {
    return await rotate(o, { say });
  } finally {
    off();
  }
}

// ---- m1 safari -------------------------------------------------------------------------------------------

const SAFARI_FLAGS = {
  ...COMMON_FLAGS,
  build: { type: 'string' },
  staged: { type: 'string' },
  port: { type: 'string' },
  builds: { type: 'string' },
  ports: { type: 'string' },
  sequence: { type: 'string' },
  tier: { type: 'string' },
  'safari-60fps': { type: 'string' },
  'team-ports': { type: 'string' },
  'stand-in': { type: 'string' },
};
const SAFARI_USAGE = 'safari (--build NAME --staged DIR --port N | --builds A=DIR,B=DIR,… --ports A-B) --sequence ID [--page index.html] [--tier T] [--safari-60fps on|off] [--team-ports A-B,…] [the common flags of m1 run] [--stand-in webkit (tests only)]';

export function safariOptions(argv) {
  const { values, positionals } = parseFlags(argv, SAFARI_FLAGS, { positionals: true });
  if (values.help) return { help: true };
  if (positionals.length) throw new UsageError(`m1 safari takes no positional arguments (got ${positionals.join(' ')})`);
  const common = commonOptions(values);
  const one = values.build !== undefined || values.staged !== undefined || values.port !== undefined;
  const many = values.builds !== undefined || values.ports !== undefined;
  if (one === many) throw new UsageError('give either --build, --staged and --port, or --builds and --ports');
  let builds;
  if (one) {
    builds = [{ name: buildName(requireFlag(values, 'build')), staged: stagedDir(requireFlag(values, 'staged')), port: portValue(requireFlag(values, 'port'), 'port') }];
  } else {
    const list = buildList(requireFlag(values, 'builds'));
    const ports = portRange(requireFlag(values, 'ports'));
    if (ports.length < list.length) throw new UsageError(`--ports gives ${ports.length} port${ports.length === 1 ? '' : 's'} for ${list.length} builds`);
    builds = list.map((b, i) => ({ ...b, port: ports[i] }));
  }
  const fps = oneOf(values, 'safari-60fps', ['on', 'off']);
  const standIn = oneOf(values, 'stand-in', ['webkit']);
  return {
    common, builds, many,
    sequence: requireFlag(values, 'sequence'),
    tier: oneOf(values, 'tier', ['top', 'lowest']) ?? 'top',
    safari60: fps === undefined ? null : fps === 'on',
    teamPorts: values['team-ports'] ? portRanges(values['team-ports'], 'team-ports') : [],
    standIn: standIn ?? null,
  };
}

async function safariCommand(argv) {
  const o = safariOptions(argv);
  if (o.help) { say(`usage: m1 ${SAFARI_USAGE}`); return 0; }
  const { safari } = await import('./safari.mjs');
  const off = installSignals();
  try {
    return await safari(o, { say });
  } finally {
    off();
  }
}

// ---- m1 gpu-method ---------------------------------------------------------------------------------------

const GPU_FLAGS = { probe: { type: 'boolean' }, set: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } };
const GPU_USAGE = 'gpu-method (--probe | --set xctrace|gpu-process-time|chrome-trace|iokit) [--out FILE]   (--probe picks xctrace when Instruments records without a password, else gpu-process-time, as measurement.gpu_time says; chrome-trace and iokit are for the harness\'s tests)';

async function gpuMethodCommand(argv) {
  const { values, positionals } = parseFlags(argv, GPU_FLAGS, { positionals: true });
  if (values.help) { say(`usage: m1 ${GPU_USAGE}`); return 0; }
  if (positionals.length) throw new UsageError(`m1 gpu-method takes no positional arguments (got ${positionals.join(' ')})`);
  if (Boolean(values.probe) === (values.set !== undefined)) throw new UsageError('give --probe or --set METHOD');
  const out = values.out ? resolve(values.out) : join(defaults().home, 'gpu-method.json');
  if (values.probe) {
    // reads only: no recording starts, so no macOS prompt can appear (gpu.mjs probeMethod)
    const p = await probeMethod();
    const body = writeMethod(out, { method: p.method, by: 'm1 gpu-method --probe', evidence: { why: p.why, ...p.evidence } });
    say(`GPU method: ${body.method}`);
    say(`why: ${p.why}`);
    say(`written to ${out}`);
    return 0;
  }
  if (!METHODS.includes(values.set)) throw new UsageError(`--set must be one of ${METHODS.join(', ')}, not ${JSON.stringify(values.set)}`);
  let evidence = null;
  if (values.set === 'xctrace') {
    const p = await probeMethod();
    evidence = { probe_said: p.method, why: p.why, ...p.evidence };
    if (p.method !== 'xctrace') say(`warning: the probe would choose ${p.method}: ${p.why}`);
  }
  if (values.set === 'chrome-trace' || values.set === 'iokit') {
    // kit 1.0.0 (measurement.gpu_time): the report and the decision record use the method the spec names
    say(`warning: ${values.set} is for the harness's tests: the spec's method is xctrace when Instruments records without a password, else gpu-process-time (DESIGN.md §7.5)`);
    evidence = { for_tests: true };
  }
  const body = writeMethod(out, { method: values.set, by: 'm1 gpu-method --set (the lead)', evidence });
  say(`GPU method: ${body.method}, written to ${out}`);
  return 0;
}

export const commands = {
  run: { usage: RUN_USAGE, run: runCommand },
  rotate: { usage: ROTATE_USAGE, run: rotateCommand },
  safari: { usage: SAFARI_USAGE, run: safariCommand },
  'gpu-method': { usage: GPU_USAGE, run: gpuMethodCommand },
};
