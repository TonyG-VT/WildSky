// Reads one run folder (kit/harness/DESIGN.md §8) into a plain object. Every assumption about a raw file's shape
// lives here, so a change in what the probe, the server or the driver writes changes only this file.
//
//   run.json                     §8 and Driver-and-measure item 6; a folder without one (the mock build's e2e
//                                runs) gets a made-up meta, marked test and synthesized
//   probe/<stream>.ndjson        load 1 of the page; probe/<stream>.load<k>.ndjson load k (the server's
//                                streamFile), each line tagged here with its load. state lines are
//                                { n, t, s }, s carrying roost_core only when it changed (§5.9), so it is
//                                carried forward within a load; frames lines are [n, raf_ts|null, call_ts]
//   conditions.json memory.json gpu.json download.json page.json page.html loss.json capture.json
//   screens/index.ndjson capture/frames.ndjson network.ndjson proxy.ndjson console.ndjson
//                                Driver-and-measure item 7
//
// Strings from a build are data: every value read here is cut to 2 KB before it reaches a result (§2).

import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { cutDeep } from '../lib/util.mjs';
import { isDir, isFile, readJsonIf, readNdjson, sha256File } from './util.mjs';

export const STREAMS = ['env', 'graphics', 'frames', 'phases', 'events', 'state', 'inputs', 'loss', 'captions', 'golden', 'log', 'end'];

/** Expands --runs arguments: a run folder (it has run.json or probe/), or a folder of run folders, recursively one level. */
export function expandRunDirs(dirs) {
  const out = [];
  const isRun = (d) => isFile(join(d, 'run.json')) || isDir(join(d, 'probe'));
  for (const d of dirs) {
    const dir = resolve(d);
    if (isRun(dir)) {
      out.push(dir);
      continue;
    }
    if (!isDir(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      const sub = join(dir, name);
      if (isRun(sub)) out.push(sub);
    }
  }
  return [...new Set(out)];
}

/** The page loads a run's probe folder has files for (1, 2, …). */
function loadsOf(dir) {
  const probe = join(dir, 'probe');
  const seen = new Set([1]);
  if (isDir(probe)) {
    for (const f of readdirSync(probe)) {
      const m = /\.load(\d+)\.ndjson(\.gz)?$/.exec(f);
      if (m) seen.add(Number(m[1]));
    }
  }
  return [...seen].sort((a, b) => a - b);
}

function streamPath(dir, stream, load) {
  const base = join(dir, 'probe', load === 1 ? `${stream}.ndjson` : `${stream}.load${load}.ndjson`);
  if (isFile(base)) return base;
  return isFile(`${base}.gz`) ? `${base}.gz` : base;
}

const browserFromUa = (ua) => {
  if (typeof ua !== 'string') return null;
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/\b(Headless)?Chrome\/\d/.test(ua)) return 'chrome';
  if (/AppleWebKit\//.test(ua)) return 'webkit';
  return null;
};

/** A made-up run.json for a folder without one (the e2e runs): what the probe's own lines say. */
async function synthesizeMeta(dir) {
  const env = (await readNdjson(streamPath(dir, 'env', 1))) ?? [];
  const end = (await readNdjson(streamPath(dir, 'end', 1))) ?? [];
  const e = end[end.length - 1] ?? null;
  const url = env[0]?.url ?? null;
  let route = null;
  try {
    route = url ? new URL(url).searchParams.get('route') : null;
  } catch {
    route = null;
  }
  const sequence = e?.summary?.sequence ?? route;
  const job = !sequence ? null : sequence === 'warm-measure' ? 'warm' : /^gpu-/.test(sequence) ? 'gpu' : sequence === 'download' ? 'download' : sequence === 'load-check' ? 'load-check' : sequence === 'golden' || sequence === 'replay' ? 'golden' : 'check';
  return {
    format: 'm1-run/1',
    id: basename(dir),
    build: { name: null },
    job,
    sequence,
    browser: { name: browserFromUa(env[0]?.ua), version: null },
    tier: e?.summary?.tier ?? null,
    input: e?.summary?.device ?? null,
    url,
    started: null,
    test: true,
    synthesized: true,
    result: !e ? 'error' : e.void ? 'void' : e.error || !e.ok ? 'error' : 'ok',
    why: e?.void ?? e?.error ?? null,
  };
}

/** Reads run.json (or makes one up) and the facts every part of the report picks runs by. */
export async function loadRunMeta(dir) {
  const read = readJsonIf(join(dir, 'run.json'));
  const meta = read && !read.__unreadable ? cutDeep(read) : await synthesizeMeta(dir);
  const kitPath = join(dir, 'kit-data.json');
  return {
    dir,
    id: typeof meta.id === 'string' ? meta.id : basename(dir),
    meta,
    build: meta.build?.name ?? null,
    job: meta.job ?? null,
    sequence: meta.sequence ?? null,
    browser: meta.browser?.name ?? (typeof meta.browser === 'string' ? meta.browser : null),
    browserVersion: meta.browser?.version ?? null,
    tier: meta.tier ?? null,
    input: meta.input ?? null,
    mode: meta.mode ?? null,
    speed: meta.speed ?? null,
    rep: meta.rep ?? null,
    round: meta.round ?? null,
    rerunOf: meta.rerun_of ?? null,
    retryOf: meta.retry_of ?? null,
    replayOf: meta.replay_of ?? null,
    result: meta.result ?? null,
    why: meta.why ?? null,
    test: meta.test === true,
    synthesized: meta.synthesized === true,
    started: meta.started ?? null,
    kitSha: isFile(kitPath) ? sha256File(kitPath) : null,
    kitPath: isFile(kitPath) ? kitPath : null,
  };
}

/**
 * Reads a whole run: every stream of every page load, and the driver's files. With { states: false } the
 * state and captions streams are skipped (the measured runs' reports never need them).
 */
export async function loadRun(dir, { states = true } = {}) {
  const run = await loadRunMeta(dir);
  run.loads = loadsOf(dir);
  for (const s of STREAMS) {
    run[s] = [];
    if (!states && (s === 'state' || s === 'captions')) continue;
    for (const L of run.loads) {
      let core;
      const lines = await readNdjson(streamPath(dir, s, L), {
        onLine: (line) => {
          if (s === 'frames') {
            if (!Array.isArray(line) || line.length < 3) return undefined;
            return { n: line[0], raf: typeof line[1] === 'number' ? line[1] : null, call: line[2], load: L };
          }
          if (!line || typeof line !== 'object' || Array.isArray(line)) return undefined;
          if (s === 'state') {
            if (!line.s || typeof line.s !== 'object') return undefined;
            if ('roost_core' in line.s && line.s.roost_core !== undefined) core = line.s.roost_core;
            else if (core !== undefined) line.s.roost_core = core;
          }
          line.load = L;
          return line;
        },
      });
      if (lines) run[s].push(...lines);
    }
  }
  run.events = run.events.filter((e) => typeof e.type === 'string');
  run.phases = run.phases.filter((p) => typeof p.name === 'string');
  run.endLine = run.end.length ? run.end[run.end.length - 1] : null;
  run.summary = run.endLine?.summary ?? {};
  run.byFrame = new Map();
  run.byN = new Map();
  for (const x of run.state) {
    if (typeof x.s.frame === 'number') run.byFrame.set(`${x.load}:${x.s.frame}`, x);
    if (typeof x.n === 'number') run.byN.set(`${x.load}:${x.n}`, x);
  }
  const f = (name) => join(dir, name);
  run.files = {
    conditions: readJsonIf(f('conditions.json')),
    memory: readJsonIf(f('memory.json')),
    gpu: readJsonIf(f('gpu.json')),
    download: readJsonIf(f('download.json')),
    page: readJsonIf(f('page.json')),
    pageHtml: isFile(f('page.html')) ? f('page.html') : null,
    loss: readJsonIf(f('loss.json')),
    capture: readJsonIf(f('capture.json')),
  };
  run.screens = (await readNdjson(f(join('screens', 'index.ndjson')))) ?? [];
  run.captureFrames = (await readNdjson(f(join('capture', 'frames.ndjson')))) ?? [];
  run.network = (await readNdjson(f('network.ndjson'))) ?? null;
  run.proxy = (await readNdjson(f('proxy.ndjson'))) ?? null;
  run.console = (await readNdjson(f('console.ndjson'))) ?? null;
  return run;
}

/**
 * The browser a run is read as under `alias` (tests only: { chromium: 'chrome' } from --chromium-as-chrome,
 * { webkit: 'safari' } from --webkit-as-safari), or null to read it as the one it ran in. WebKit is read as
 * Safari only for the runs of m1 safari --stand-in webkit (run.json stand_in_for 'safari'), never for the check
 * and golden runs that are WebKit's own (integration, 2026-11-03). m: loadRunMeta's or loadRun's object.
 */
export function aliasOf(m, alias) {
  const as = alias?.[m.browser] ?? null;
  if (as === 'safari' && m.meta?.stand_in_for !== 'safari') return null;
  return as;
}

export const stateAt = (run, load, frame) => run.byFrame.get(`${load}:${frame}`)?.s ?? null;
export const stateLineAt = (run, load, frame) => run.byFrame.get(`${load}:${frame}`) ?? null;
export const eventsOf = (run, type) => run.events.filter((e) => e.type === type);

/** How many times the run's page loaded: the highest load any line or the end summary names (Probe unit, §5.3). */
export function pageLoads(run) {
  return Math.max(1, ...run.loads, ...run.env.map((e) => (typeof e.load === 'number' ? e.load : 1)), typeof run.summary?.load === 'number' ? run.summary.load : 1);
}

/** The graphics path the probe recorded (§5.3): the last `path` line of the graphics stream. */
export function graphicsPath(run) {
  const p = [...run.graphics].reverse().find((g) => g.kind === 'path');
  return p ? p.path ?? null : null;
}

/** The page's origin, from run.json's url or the env line. */
export function runOrigin(run) {
  for (const u of [run.meta?.url, run.env[0]?.url]) {
    if (typeof u !== 'string') continue;
    try {
      return new URL(u).origin;
    } catch {
      /* not a URL */
    }
  }
  return null;
}

/** Whether the run is a check run that records state() every frame (§9.3 G14, G15): mode check, with state lines. */
export function everyFrame(run) {
  return run.job === 'check' && run.state.length > 0 && run.summary?.mode !== 'measure';
}

export function describeRun(r) {
  const parts = [r.job, r.sequence, r.browser, r.tier, r.input, r.speed].filter(Boolean).join(', ');
  return `${r.id} (${parts}${r.result && r.result !== 'ok' ? `; ${r.result}${r.why ? ` '${String(r.why).slice(0, 200)}'` : ''}` : ''})`;
}

export function fileSize(path) {
  try {
    return statSync(path).size;
  } catch {
    return null;
  }
}

export { existsSync };
