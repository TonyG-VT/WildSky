#!/usr/bin/env node
// The builder check's watcher (kit/harness/DESIGN.md §10). The lead runs it outside any sandbox, one per
// team clone:
//
//   node kit/harness/builder-check/watch.mjs --clone DIR --team NAME --port N --proxy-port N
//        [--once] [--poll-ms 2000] [--out H/builder-check] [--kit-data FILE] [--certs DIR] [--profiles DIR]
//        [--lock FILE] [--check-ms 3600000] [--page-ms 900000] [--min-free-gb 5] [--keep-copies]
//
// It polls for <clone>/local/m1-check/request.json. When one has sat unchanged for a poll and the machine
// lock is free, it takes the request (safeio.py take renames it to request.<check>.taken), parses it
// strictly, copies engine-tests/<team>/<build_dir> with both caps off, serves the copy on --port behind a
// guard proxy on --proxy-port that allows only that origin, runs the checks in headless Chrome on the real
// GPU with a fresh profile, writes <clone>/local/m1-check/results/<id>/ through safeio.py write-results, and
// waits for the next request. One check at a time, each with a time limit, holding the machine lock (kind
// check) while it runs; while anyone else holds the lock (the Safari reports, §7.8), a request waits untouched.
//
// Nothing from the clone runs outside the browser, no command in the clone is run, and nothing in a request
// can make the watcher open another URL or file. Exit codes: 0 done (or stopped); 1 error; 2 wrong usage.
import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseFlags, intFlag, requireFlag, UsageError } from '../node/lib/args.mjs';
import { defaults } from '../node/lib/paths.mjs';
import { cut, isoNow, ndjsonSink, sha256 } from '../node/lib/util.mjs';
import { generateKitData } from '../node/kitdata/generate.mjs';
import { kitDataText } from '../node/kitdata/cli.mjs';
import { acquire, lockPath } from '../node/driver/lock.mjs';
import { harnessVersion } from '../node/driver/run.mjs';
import { parseRequest, TEAM_RE } from './request.mjs';
import { refusedResult, resultText, shapeResult } from './results.mjs';
import { takeRequest, writeResults, REQUEST_REL } from './safeio.mjs';
import { runCheck } from './check.mjs';

export const USAGE = 'watch.mjs --clone DIR --team NAME --port N --proxy-port N [--once] [--poll-ms 2000] [--out H/builder-check] [--kit-data FILE] [--certs DIR] [--profiles DIR] [--lock FILE] [--check-ms 3600000] [--page-ms 900000] [--min-free-gb 5] [--keep-copies]';

// The watcher's own defaults (none is a spec number).
export const DEFAULTS = Object.freeze({
  poll_ms: 2000, // §10.1
  check_ms: 3_600_000, // the time limit of one whole check: the copy, both pages and the results
  page_ms: 900_000, // the builder-check page's limit: the probe's own waits add up to about 10 minutes at worst
  min_free_gb: 5, // the copy stops if the disk it goes to falls under this (0: off); no cap on the build itself
});

const FLAGS = {
  clone: { type: 'string' },
  team: { type: 'string' },
  port: { type: 'string' },
  'proxy-port': { type: 'string' },
  once: { type: 'boolean' },
  'poll-ms': { type: 'string' },
  out: { type: 'string' },
  'kit-data': { type: 'string' },
  certs: { type: 'string' },
  profiles: { type: 'string' },
  lock: { type: 'string' },
  'check-ms': { type: 'string' },
  'page-ms': { type: 'string' },
  'min-free-gb': { type: 'string' },
  'keep-copies': { type: 'boolean' },
};

export function parseOptions(argv) {
  const { values } = parseFlags(argv, FLAGS);
  const d = defaults();
  const clone = resolve(requireFlag(values, 'clone'));
  const team = requireFlag(values, 'team');
  if (!TEAM_RE.test(team)) throw new UsageError(`--team must be the team's folder name under engine-tests/ (letters, digits, . _ -), not ${JSON.stringify(team)}`);
  const port = intFlag(values, 'port');
  const proxyPort = intFlag(values, 'proxy-port');
  for (const [n, v] of [['port', port], ['proxy-port', proxyPort]]) if (v < 1 || v > 65535) throw new UsageError(`--${n} must be from 1 to 65535`);
  if (port === proxyPort) throw new UsageError('--port and --proxy-port must differ');
  const pollMs = intFlag(values, 'poll-ms', DEFAULTS.poll_ms);
  if (pollMs < 100) throw new UsageError('--poll-ms must be at least 100');
  const minFreeGb = values['min-free-gb'] === undefined ? DEFAULTS.min_free_gb : Number(values['min-free-gb']);
  if (!Number.isFinite(minFreeGb) || minFreeGb < 0) throw new UsageError('--min-free-gb must be a number, 0 or more');
  return {
    clone,
    team,
    port,
    proxyPort,
    once: !!values.once,
    pollMs,
    out: resolve(values.out ?? join(d.home, 'builder-check')),
    kitData: values['kit-data'] ? resolve(values['kit-data']) : null,
    certDir: resolve(values.certs ?? d.certDir),
    profilesDir: resolve(values.profiles ?? d.profiles),
    lockFile: resolve(values.lock ?? lockPath(d.home)),
    checkMs: intFlag(values, 'check-ms', DEFAULTS.check_ms),
    pageMs: intFlag(values, 'page-ms', DEFAULTS.page_ms),
    minFreeBytes: Math.round(minFreeGb * 1e9),
    keepCopies: !!values['keep-copies'],
  };
}

// The check id: when the watcher took the request, plus a random part. It names the taken request
// (request.<check>.taken), the check's folder under --out, the probe's run, and the results folder when the
// request's own id isn't readable.
export function newCheckId(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `${stamp}-${randomBytes(3).toString('hex')}`;
}

// What sits at local/m1-check/request.json, looked at without following any link inside the clone: null
// when there is no request, else a string that changes whenever the request (or a link in its way) changes.
export function requestSignature(clone) {
  const parts = REQUEST_REL.split('/');
  let p = clone;
  const sig = [];
  for (let i = 0; i < parts.length; i++) {
    p = join(p, parts[i]);
    let st;
    try {
      st = lstatSync(p, { bigint: true });
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
      return `error:${i}:${err.code}`;
    }
    sig.push(`${st.ino}:${st.mode}:${st.size}:${st.mtimeNs}`);
    // a link or a file where a folder belongs: safeio.py take will refuse it and say so
    if (i < parts.length - 1 && !st.isDirectory()) return `odd:${i}:${sig.join('|')}`;
  }
  return sig.join('|');
}

// Kit data for one check: --kit-data, else H/kit-data.json, else made now from the kit (m1 kit-data's
// generator). Resolves { kit, text, source }.
export async function kitForCheck(o) {
  const path = o.kitData ?? (existsSync(defaults().kitData) ? defaults().kitData : null);
  if (path) {
    const text = readFileSync(path, 'utf8');
    const kit = JSON.parse(text);
    if (kit.format !== 'm1-kit-data/1') throw new Error(`${path} has format ${JSON.stringify(kit.format)}, not m1-kit-data/1`);
    return { kit, text, source: path };
  }
  const r = await generateKitData();
  if (r.errors.length) throw new Error(`kit data couldn't be made from the kit: ${r.errors.slice(0, 5).map((e) => e.message).join('; ')}`);
  return { kit: r.data, text: kitDataText(r.data), source: 'made from the kit at the check' };
}

export function createWatcher(o, deps = {}) {
  const check = deps.runCheck ?? runCheck;
  const kitFor = deps.kitForCheck ?? kitForCheck;
  const say = deps.say ?? ((s) => process.stdout.write(`${s}\n`));
  const teamDir = join(o.out, o.team);
  mkdirSync(teamDir, { recursive: true });
  const logSink = ndjsonSink(join(teamDir, 'watch.ndjson'));
  const log = (kind, fields = {}, text = null) => {
    logSink({ t: isoNow(), kind, ...fields });
    if (text) say(`[builder-check ${o.team}] ${text}`);
  };
  const controller = new AbortController();
  let lastSig = null;
  let refusedSig = null;
  let lastHolder = null;
  let handled = 0;
  let failures = 0;

  async function sendResult({ checkId, name, result, files, dir }) {
    const sendDir = join(dir, 'send');
    mkdirSync(sendDir, { recursive: true });
    const shaped = shapeResult(result);
    const keep = new Set(shaped.screenshots ?? []);
    for (const [fileName, from] of Object.entries(files ?? {})) if (keep.has(fileName)) copyFileSync(from, join(sendDir, fileName));
    writeFileSync(join(sendDir, 'result.json'), resultText(result));
    const w = await writeResults({ clone: o.clone, name, from: sendDir });
    const record = { check: checkId, team: o.team, id: shaped.id ?? null, results: `local/m1-check/results/${name}`, ok: shaped.ok, written: w.kind === 'written' ? w.written : null, write_refused: w.kind === 'refused' ? { why: w.why, path: w.path } : null, write_error: w.kind === 'error' ? w.message : null, t: isoNow() };
    writeFileSync(join(dir, 'check.json'), JSON.stringify(record, null, 1) + '\n');
    if (w.kind === 'written') log('results', record, `results written to local/m1-check/results/${name}/ (ok: ${shaped.ok})`);
    else log('results-not-written', record, `results NOT written into the clone: ${w.kind === 'refused' ? `${w.why} (${w.path})` : w.message}; they are in ${sendDir}`);
    return w.kind === 'written';
  }

  // One poll. Resolves 'none' | 'waiting' | 'handled'.
  async function poll() {
    const sig = requestSignature(o.clone);
    if (sig === null) {
      lastSig = null;
      refusedSig = null;
      return 'none';
    }
    if (sig !== lastSig) {
      lastSig = sig; // settle: the request must sit unchanged for one poll before it is taken
      return 'waiting';
    }
    if (sig === refusedSig) return 'waiting';
    let lock;
    try {
      lock = await acquire({ kind: 'check', holder: `builder-check ${o.team} (pid ${process.pid})`, path: o.lockFile, wait_ms: 0, onStale: (cur) => log('stale-lock', { lock: cur }, `removed a stale machine lock (${cur.holder}, pid ${cur.pid} is gone)`) });
    } catch (err) {
      if (err.code !== 'LOCKED') throw err;
      const key = JSON.stringify(err.lock ?? null);
      if (key !== lastHolder) {
        lastHolder = key;
        log('waiting-for-lock', { lock: err.lock ?? null }, `a request is waiting, untouched, while the machine lock is held by ${err.lock?.holder ?? 'someone'} (${err.lock?.kind ?? '?'}, since ${err.lock?.since ?? '?'})`);
      }
      return 'waiting';
    }
    lastHolder = null;
    const checkId = newCheckId();
    const dir = join(teamDir, checkId);
    const started = isoNow();
    try {
      const taken = await takeRequest({ clone: o.clone, to: `request.${checkId}.taken` });
      if (taken.kind === 'nothing') return 'none';
      mkdirSync(dir, { recursive: true });
      if (taken.kind === 'error') {
        refusedSig = sig;
        failures++;
        log('take-error', { check: checkId, error: taken.message }, `couldn't take the request: ${taken.message}`);
        return 'handled';
      }
      handled++;
      if (taken.kind === 'refused') {
        // the request (or a folder in its way) isn't a plain file; if it was renamed, it is now request.<check>.taken
        if (requestSignature(o.clone) !== null) refusedSig = requestSignature(o.clone);
        log('request-refused', { check: checkId, why: taken.why, path: taken.path }, `request refused: ${taken.why} (${taken.path})`);
        const result = refusedResult({ check: checkId, team: o.team, started, reasons: [`${taken.why} (${taken.path})`], harness: harnessVersion(), kit: null });
        if (!(await sendResult({ checkId, name: checkId, result, files: {}, dir }))) failures++;
        return 'handled';
      }
      writeFileSync(join(dir, 'request.taken'), taken.bytes);
      let kit;
      let kitText;
      try {
        ({ kit, text: kitText } = await kitFor(o));
      } catch (err) {
        const result = refusedResult({ check: checkId, team: o.team, started, reasons: [], harness: harnessVersion(), kit: null });
        result.refused = null;
        result.error = `harness error: kit data: ${cut(String(err.message || err), 500)}`;
        log('kit-error', { check: checkId, error: result.error }, result.error);
        failures++;
        await sendResult({ checkId, name: checkId, result, files: {}, dir });
        return 'handled';
      }
      const parsed = parseRequest(taken.bytes, kit, { team: o.team });
      if (!parsed.ok) {
        const name = parsed.id ?? checkId;
        log('request-refused', { check: checkId, id: parsed.id, reasons: parsed.reasons }, `request ${parsed.id ?? '(no readable id)'} refused: ${parsed.reasons.join('; ')}`);
        const result = refusedResult({ check: checkId, id: parsed.id, team: o.team, started, reasons: parsed.reasons, harness: harnessVersion(), kit: kit.hook_version });
        if (!(await sendResult({ checkId, name, result, files: {}, dir }))) failures++;
        return 'handled';
      }
      const req = parsed.request;
      const kitDataPath = join(dir, 'kit-data.json');
      writeFileSync(kitDataPath, kitText);
      log('check-start', { check: checkId, id: req.id, request: req, kit_sha256: sha256(kitText) }, `check ${checkId} for request ${req.id}: ${req.build_dir}/${req.page}, tier ${req.tier}${req.setup ? `, setup ${req.setup}` : ''}${req.route ? `, route ${req.route} for ${req.seconds} s` : ''}`);
      const { result, files } = await check({
        check: checkId, team: o.team, clone: o.clone, request: req, dir, port: o.port, proxyPort: o.proxyPort,
        certDir: o.certDir, profilesDir: o.profilesDir, kit, kitDataPath, deadline: Date.now() + o.checkMs, pageMs: o.pageMs,
        minFreeBytes: o.minFreeBytes, keepCopy: o.keepCopies, signal: controller.signal, chromeArgs: o.chromeArgs,
        say: (s) => log('progress', { check: checkId, msg: s }, s),
      });
      log('check-end', { check: checkId, id: req.id, ok: result.ok, error: result.error ?? null }, `check ${checkId} done: ok ${result.ok}${result.error ? ` (${result.error})` : ''}`);
      if (!(await sendResult({ checkId, name: req.id, result, files, dir }))) failures++;
      return 'handled';
    } finally {
      lock.release();
    }
  }

  async function run() {
    log('start', { clone: o.clone, team: o.team, port: o.port, proxy_port: o.proxyPort, out: o.out, lock: o.lockFile, pid: process.pid }, `watching ${join(o.clone, REQUEST_REL)} (team ${o.team}, port ${o.port}, proxy ${o.proxyPort})`);
    while (!controller.signal.aborted) {
      let r;
      try {
        r = await poll();
      } catch (err) {
        failures++;
        log('error', { error: cut(String(err && err.stack ? err.stack : err)) }, `error: ${cut(String(err && err.message ? err.message : err), 500)}`);
        r = 'none';
      }
      if (r === 'handled' && o.once) break;
      if (controller.signal.aborted) break;
      await new Promise((res) => {
        const t = setTimeout(res, o.pollMs);
        controller.signal.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true });
      });
    }
    log('stop', { handled, failures }, `stopped (${handled} handled)`);
    await logSink.close();
    return { handled, failures };
  }

  return { run, poll, stop: () => controller.abort(), signal: controller.signal, get handled() { return handled; }, get failures() { return failures; } };
}

export async function main(argv) {
  let o;
  try {
    o = parseOptions(argv);
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${err.message}\nusage: node kit/harness/builder-check/${USAGE}\n`);
      return 2;
    }
    throw err;
  }
  if (!existsSync(o.clone) || !statSync(o.clone).isDirectory()) {
    process.stderr.write(`--clone ${o.clone} is not a folder\n`);
    return 2;
  }
  for (const f of ['localhost.pem', 'localhost-key.pem']) {
    if (!existsSync(join(o.certDir, f))) {
      process.stderr.write(`the certificate ${join(o.certDir, f)} is missing: run "node kit/harness/node/bin/m1.mjs certs" first\n`);
      return 1;
    }
  }
  const w = createWatcher(o);
  const stop = () => w.stop();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const r = await w.run();
  return r.failures ? 1 : 0;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      process.stderr.write(`${err && err.stack ? err.stack : err}\n`);
      process.exit(1);
    },
  );
}
