// Run folders and run.json (kit/harness/DESIGN.md §8), the console log, and waiting for the probe's end.
import { mkdirSync, existsSync, readFileSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { cut, ndjsonSink, isoNow } from '../lib/util.mjs';
import { NODE_DIR } from './defaults.mjs';
import { sleep } from './proc.mjs';

const HARNESS_DIR = join(NODE_DIR, '..');

export function harnessVersion() {
  try { return JSON.parse(readFileSync(join(NODE_DIR, 'package.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}

function sha256OfFile(path) {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex'); } catch { return null; }
}

export function probeSha256() {
  return sha256OfFile(join(HARNESS_DIR, 'probe.js'));
}

// The intake manifest's hash (§6.4), from the staged build's folder, when it has one.
export function intakeSha256(staged) {
  for (const name of ['manifest.json', 'intake.json']) {
    for (const dir of [staged, join(staged, '..')]) {
      const p = join(dir, name);
      if (existsSync(p)) {
        try { if (JSON.parse(readFileSync(p, 'utf8')).format === 'm1-intake/1') return sha256OfFile(p); } catch { /* not the manifest */ }
      }
    }
  }
  return null;
}

// run-id: <UTC yyyymmddThhmmssZ>-<job>-<sequence>-<browser>-<tier>, made unique within runsDir/build.
export function runId({ job, sequence, browser, tier, date = new Date() }) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const clean = (s) => String(s).replace(/[^A-Za-z0-9._-]+/g, '_');
  return [stamp, job, sequence, browser, tier].map(clean).join('-');
}

export function createRun({ runsDir, build, job, sequence, browser, tier, mode, input = null, kit, round = null, rerun_of = null, extra = {} }) {
  const base = runId({ job, sequence, browser, tier });
  let id = base, k = 2;
  while (existsSync(join(runsDir, build.name, id))) id = `${base}-${k++}`;
  const dir = join(runsDir, build.name, id);
  mkdirSync(join(dir, 'probe'), { recursive: true });
  const json = {
    format: 'm1-run/1', id,
    build: { name: build.name, staged: build.staged, intake_sha256: build.staged ? intakeSha256(build.staged) : null },
    job, sequence, browser: { name: browser, version: null, headless: null },
    tier, mode, input, url: null, started: isoNow(), ended: null,
    kit_data_sha256: kit.sha256, probe_sha256: probeSha256(), harness: harnessVersion(),
    round, rerun_of, test: Boolean(kit.test), result: null, why: null,
    ...extra,
  };
  if (kit.path) { try { copyFileSync(kit.path, join(dir, 'kit-data.json')); } catch { /* recorded by sha */ } }
  const run = {
    id, dir, json,
    save() { writeFileSync(join(dir, 'run.json'), JSON.stringify(json, null, 2) + '\n'); },
    finish(result, why = null) {
      json.result = result;
      json.why = why == null ? null : cut(String(why), 2048);
      json.ended = isoNow();
      run.save();
      return json;
    },
  };
  run.save();
  return run;
}

// console.ndjson: console messages, page errors, crashes and failed requests of the given pages.
export function recordConsole(pages, path, { tag = (p) => null } = {}) {
  const sink = ndjsonSink(path);
  const t0 = Date.now();
  const attach = (page) => {
    const which = tag(page);
    page.on('console', (m) => {
      let loc = null;
      try { const l = m.location(); loc = l && l.url ? cut(`${l.url}:${l.lineNumber}`, 512) : null; } catch { /* none */ }
      sink({ t: Date.now() - t0, page: which, kind: 'console', type: m.type(), text: cut(m.text()), at: loc });
    });
    page.on('pageerror', (e) => sink({ t: Date.now() - t0, page: which, kind: 'pageerror', text: cut(String(e && e.stack || e)) }));
    page.on('crash', () => sink({ t: Date.now() - t0, page: which, kind: 'crash' }));
    page.on('requestfailed', (r) => sink({ t: Date.now() - t0, page: which, kind: 'requestfailed', url: cut(r.url(), 1024), text: cut(r.failure()?.errorText || '') }));
  };
  for (const p of pages) attach(p);
  return { attach, close: () => sink.close() };
}

// The probe's posted streams, as the server writes them (<run dir>/probe/<stream>.ndjson, §6.2).
export async function readStream(dir, stream) {
  let text;
  try { text = await readFile(join(dir, 'probe', `${stream}.ndjson`), 'utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a torn line */ }
  }
  return out;
}

// The probe's end line: the last line of the end stream of the last page load that posted one. Load 1's lines
// are in probe/end.ndjson and a later load's in probe/end.load<k>.ndjson (§6.2), so a run whose page reloaded
// (a recovery by reload, OQ-11, or a build that reloads by itself) still has its end (integration, 2026-11-03).
export async function readEnd(dir) {
  let names;
  try { names = await readdir(join(dir, 'probe')); } catch { return null; }
  const loads = names
    .map((n) => (n === 'end.ndjson' ? 1 : Number(/^end\.load(\d+)\.ndjson$/.exec(n)?.[1] ?? NaN)))
    .filter((k) => Number.isInteger(k) && k >= 1)
    .sort((a, b) => b - a);
  for (const k of loads) {
    const lines = await readStream(dir, k === 1 ? 'end' : `end.load${k}`);
    if (lines.length) return lines[lines.length - 1];
  }
  return null;
}

// The check runs' slow stretches (§5.4, §7.9): the probe's raf-slow log lines of every page load, in load order
// (probe/log.ndjson, then probe/log.load<k>.ndjson), each the stretch the probe logged as it closed.
export async function readRafSlow(dir) {
  let names;
  try { names = await readdir(join(dir, 'probe')); } catch { return []; }
  const loads = names
    .map((n) => (n === 'log.ndjson' ? 1 : Number(/^log\.load(\d+)\.ndjson$/.exec(n)?.[1] ?? NaN)))
    .filter((k) => Number.isInteger(k) && k >= 1)
    .sort((a, b) => a - b);
  const out = [];
  for (const k of loads) {
    for (const l of await readStream(dir, k === 1 ? 'log' : `log.load${k}`)) {
      if (l && l.level === 'probe' && l.msg && l.msg.kind === 'raf-slow') out.push({ load: k, ...l.msg });
    }
  }
  return out;
}

export function streamSize(dir, stream) {
  try { return statSync(join(dir, 'probe', `${stream}.ndjson`)).size; } catch { return 0; }
}

// Waits for the run to end: the probe's {type:'end'} through the binding, its `end` stream, a crash of the
// build tab, or the time limit. Then reads the end stream (which may land a moment after the binding call).
// Resolves { result: 'ok'|'void'|'error', why, end }.
export function endWatcher({ dir, page, timeout_ms, onPost = null, runIdValue }) {
  let resolveEnd;
  const ended = new Promise((r) => { resolveEnd = r; });
  let crashed = false;
  const fire = (how) => resolveEnd(how);
  page.on('crash', () => { crashed = true; fire('crash'); });
  page.on('close', () => fire('closed'));
  if (onPost) onPost((rid, stream) => { if (rid === runIdValue && stream === 'end') fire('end-stream'); });
  return {
    bindingEnd: () => fire('end-binding'),
    streamEnd: () => fire('end-stream'),
    get crashed() { return crashed; },
    async wait() {
      // the time limit's timer is cleared once the run ends, so it never holds the process open
      let limit = null;
      const timer = new Promise((r) => { limit = setTimeout(() => r('timeout'), timeout_ms); });
      const how = await Promise.race([ended, timer]);
      clearTimeout(limit);
      let end = null;
      const deadline = Date.now() + (how === 'timeout' || how === 'crash' ? 2000 : 30_000);
      while (Date.now() < deadline) {
        end = await readEnd(dir);
        if (end) break;
        await sleep(250);
      }
      if (how === 'crash') return { result: 'error', why: 'crash', end, how };
      if (how === 'timeout' && !end) return { result: 'error', why: 'timeout', end, how };
      if (how === 'closed' && !end) return { result: 'error', why: 'page closed', end, how };
      if (!end) return { result: 'error', why: 'no end from the probe', end, how };
      if (end.void) return { result: 'void', why: String(end.void), end, how };
      if (end.error) return { result: 'error', why: String(end.error), end, how };
      return { result: end.ok ? 'ok' : 'error', why: end.ok ? null : 'probe reported not ok', end, how };
    },
  };
}

// The build URL of §7.1: <origin>/<page>?route=<seq>&tier=<tier>&seed=1&m1-run=<id>, then the probe's own
// switches (m1-mode, m1-input, m1-hz, §5.2), and sound=mute (captures, whose sound the harness mixes).
export function buildUrl(origin, { page = 'index.html', route, tier, runIdValue, mode = null, input = null, hz = null, sound = null, extra = {} }) {
  const u = new URL(`${origin.replace(/\/$/, '')}/${page.replace(/^\//, '')}`);
  u.searchParams.set('route', route);
  u.searchParams.set('tier', tier);
  u.searchParams.set('seed', '1');
  u.searchParams.set('m1-run', runIdValue);
  if (mode) u.searchParams.set('m1-mode', mode);
  if (input) u.searchParams.set('m1-input', input);
  if (hz) u.searchParams.set('m1-hz', String(hz));
  if (sound) u.searchParams.set('sound', sound);
  for (const [k, v] of Object.entries(extra)) if (v != null) u.searchParams.set(k, String(v));
  return u.toString();
}
