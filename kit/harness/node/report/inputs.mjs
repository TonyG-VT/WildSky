// Reads one run folder (kit/harness/DESIGN.md §8) into a plain object. Every assumption about a raw file's
// shape lives here, so a change in what the probe, the server or the driver writes changes only this file.
//
// Shapes read (§5.9, §8; where §8 leaves a file's lines open, the shape below is the one this unit reads;
// DESIGN.md "Changes during build" lists them):
//   run.json, kit-data.json                       §8, §3
//   probe/env|frames|phases|events|state|inputs|golden|log|end.ndjson   §5.9
//   marks         phases lines whose name starts with "m1:" ({ t: mark startTime, name, edge: 'mark' }), else
//                 log lines { t, level: 'mark', msg: name }, else end.summary.marks { name: t }, else run.json marks
//   memory.ndjson { t, tab: { pid, footprint, lifetime_max }, gpu: { pid, footprint, lifetime_max } }, or
//                 { t, pids: { tab, gpu }, sample: { "<pid>": { footprint, lifetime_max } } } (footprint.py's output)
//   network.ndjson one line per request: { url, method, status, type, from_cache, failed, error_text,
//                 blocked_reason, start_ms, end_ms, encoded_bytes, chunks: [[t_ms, bytes], …] } (page times)
//   console.ndjson { t, level, text, url }      proxy.ndjson { t, host, port, allowed, status }
//   conditions.json { date, power, low_power_mode | energy_mode, displays, browser: { name, version },
//                 idle: { cpu, gpu, waited_s }, tabs_open, safari_60fps }
//   gpu.json      { method, phases: { "<phase>": { tier, median, p95, n } | { tier, per_frame_ms: [] } }, cross_check }
//   page.json     { title, text, attrs: [] } (G11: the page's title and text, recorded by the driver)
//   screens/index.ndjson { file, t } (G11: screencast frames before the first interactive frame), else <t_ms>.png names
//   page.html     a copy of the page source (G9), else the staged build's own file

import { readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { cut, isDir, isFile, readJsonIf, readNdjson, sha256File } from './util.mjs';

export const STREAMS = ['env', 'frames', 'phases', 'events', 'state', 'inputs', 'golden', 'log', 'end'];

/** Expands --runs arguments: a run folder (it has run.json), or a folder of run folders. */
export function expandRunDirs(dirs) {
  const out = [];
  for (const d of dirs) {
    const dir = resolve(d);
    if (isFile(join(dir, 'run.json'))) {
      out.push(dir);
      continue;
    }
    if (!isDir(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      const sub = join(dir, name);
      if (isFile(join(sub, 'run.json'))) out.push(sub);
    }
  }
  return [...new Set(out)];
}

function probePath(dir, stream) {
  const plain = join(dir, 'probe', `${stream}.ndjson`);
  if (isFile(plain)) return plain;
  const gz = `${plain}.gz`;
  return isFile(gz) ? gz : plain;
}

/** Reads run.json and the small files only: enough to pick runs and to fill the report. */
export function loadRunMeta(dir) {
  const meta = readJsonIf(join(dir, 'run.json')) ?? {};
  const kitPath = join(dir, 'kit-data.json');
  return {
    dir,
    id: typeof meta.id === 'string' ? meta.id : basename(dir),
    meta,
    job: meta.job ?? null,
    sequence: meta.sequence ?? null,
    browser: meta.browser?.name ?? meta.browser ?? null,
    browserVersion: meta.browser?.version ?? null,
    tier: meta.tier ?? null,
    mode: meta.mode ?? null,
    input: meta.input ?? null,
    result: meta.result ?? null,
    why: meta.why ?? null,
    test: meta.test === true,
    started: meta.started ?? null,
    round: meta.round ?? null,
    rerunOf: meta.rerun_of ?? null,
    kitSha: isFile(kitPath) ? sha256File(kitPath) : null,
    kitPath: isFile(kitPath) ? kitPath : null,
  };
}

function marksFrom({ phases, log, end, meta }) {
  const marks = {};
  for (const p of phases ?? []) {
    if (typeof p?.name === 'string' && p.name.startsWith('m1:') && typeof p.t === 'number' && !(p.name in marks)) marks[p.name] = p.t;
  }
  for (const l of log ?? []) {
    if (l?.level === 'mark' && typeof l.msg === 'string' && typeof l.t === 'number' && !(l.msg in marks)) marks[l.msg] = l.t;
  }
  for (const src of [end?.summary?.marks, meta?.marks]) {
    if (src && typeof src === 'object') {
      for (const [k, v] of Object.entries(src)) if (typeof v === 'number' && !(k in marks)) marks[k] = v;
    }
  }
  return marks;
}

function screensFrom(dir) {
  const sdir = join(dir, 'screens');
  if (!isDir(sdir)) return null;
  return { dir: sdir, indexPath: join(sdir, 'index.ndjson') };
}

/**
 * Reads a whole run. With { states: false } the per-frame state stream is skipped.
 * State lines carry roost_core forward when the probe left it out because it hadn't changed (§5.9).
 */
export async function loadRun(dir, { states = true } = {}) {
  const run = loadRunMeta(dir);
  const read = (s) => readNdjson(probePath(dir, s));
  const [env, frames, phases, events, inputs, golden, log, end] = await Promise.all(
    ['env', 'frames', 'phases', 'events', 'inputs', 'golden', 'log', 'end'].map(read),
  );
  let state = null;
  if (states) {
    let lastCore;
    state = await readNdjson(probePath(dir, 'state'), {
      onLine: (line) => {
        if (!line || typeof line !== 'object' || !line.s || typeof line.s !== 'object') return undefined;
        if ('roost_core' in line.s) lastCore = line.s.roost_core;
        else if (lastCore !== undefined) line.s.roost_core = lastCore;
        return line;
      },
    });
  }
  const [memory, network, consoleLines, proxy, screensIndex] = await Promise.all([
    readNdjson(join(dir, 'memory.ndjson')),
    readNdjson(join(dir, 'network.ndjson')),
    readNdjson(join(dir, 'console.ndjson')),
    readNdjson(join(dir, 'proxy.ndjson')),
    readNdjson(join(dir, 'screens', 'index.ndjson')),
  ]);
  const endLine = Array.isArray(end) && end.length ? end[end.length - 1] : null;
  run.streams = { env, frames, phases, events, state, inputs, golden, log, end };
  run.env = Array.isArray(env) && env.length ? env : [];
  run.lastEnv = run.env.length ? run.env[run.env.length - 1] : null;
  run.end = endLine;
  run.frames = Array.isArray(frames) ? frames.filter((f) => Array.isArray(f) && f.length >= 3) : null;
  run.phases = Array.isArray(phases) ? phases.filter((p) => p && typeof p.name === 'string') : [];
  run.events = Array.isArray(events) ? events.filter((e) => e && typeof e.type === 'string') : [];
  run.states = state;
  run.inputs = Array.isArray(inputs) ? inputs : [];
  run.golden = Array.isArray(golden) ? golden : [];
  run.log = Array.isArray(log) ? log : [];
  run.memory = memory;
  run.network = network;
  run.console = consoleLines;
  run.proxy = proxy;
  run.conditions = readJsonIf(join(dir, 'conditions.json'));
  run.gpu = readJsonIf(join(dir, 'gpu.json'));
  run.page = readJsonIf(join(dir, 'page.json'));
  run.screens = screensFrom(dir);
  run.screensIndex = screensIndex;
  run.marks = marksFrom({ phases: run.phases, log: run.log, end: endLine, meta: run.meta });
  run.badLines = Object.fromEntries(
    Object.entries(run.streams)
      .filter(([, v]) => v && v.badLines)
      .map(([k, v]) => [k, v.badLines]),
  );
  return run;
}

/** The page's URL path, for finding the page source: run.json url, else env url, else index.html. */
export function pagePath(run) {
  for (const u of [run.meta?.url, run.lastEnv?.url]) {
    if (typeof u === 'string') {
      try {
        const p = new URL(u).pathname.replace(/^\/+/, '');
        return p || 'index.html';
      } catch {
        /* not a URL */
      }
    }
  }
  return 'index.html';
}

/** The build's origin, from run.json url, else env url. */
export function buildOrigin(run) {
  for (const u of [run.meta?.url, run.lastEnv?.url]) {
    if (typeof u === 'string') {
      try {
        return new URL(u).origin;
      } catch {
        /* not a URL */
      }
    }
  }
  return null;
}

/** Whether the run's tab crashed (G6): the driver's run.json, or the probe's end summary. */
export function crashed(run) {
  const m = run.meta ?? {};
  return m.crashed === true || (typeof m.why === 'string' && /crash/i.test(m.why)) || run.end?.summary?.crashed === true;
}

/** The highest page-load count the probe saw (§5.3 load counter). */
export function loads(run) {
  const vals = [];
  for (const e of run.env ?? []) if (typeof e?.loads === 'number') vals.push(e.loads);
  if (typeof run.end?.summary?.loads === 'number') vals.push(run.end.summary.loads);
  return vals.length ? Math.max(...vals) : null;
}

export function describeRun(r) {
  return `${r.id} (${[r.job, r.sequence, r.browser, r.tier].filter(Boolean).join(', ')}${r.result && r.result !== 'ok' ? `; ${r.result}${r.why ? ` '${cut(String(r.why), 200)}'` : ''}` : ''})`;
}
