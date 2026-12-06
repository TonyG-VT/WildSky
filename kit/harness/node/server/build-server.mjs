// The build server: one build per origin, https://localhost:<port> (kit/m1-roost.yaml measurement.server;
// kit/harness/DESIGN.md §6.1 to §6.3).
//
//   anything not under /m1-kit/   the staged build (exactly the files its intake manifest lists); / is /index.html
//   /m1-kit/probe.js              kit/harness/probe.js
//   /m1-kit/kit-data.json         the kit data; /m1-kit/bot.json and /m1-kit/routes/<route>.json
//   /m1-kit/golden-job?run=<id>   the job set for the run, or else every golden case
//   /m1-kit/roost-core.mjs        kit/roost-core/roost-core.mjs
//   /m1-kit/pages/<page>          the harness's pages (replay.html, window.html), not the three tab pages
//   POST /m1-kit/api/post         the probe's results, into <run dir>/probe/<stream>.ndjson, or
//                                 <stream>.load<k>.ndjson for a load of the page after the first
//
// The harness's own files are read once, when the server starts, so what a run records (their SHA-256) is
// what was served for the whole run.
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createGunzip } from 'node:zlib';
import { defaults, fromRepo } from '../lib/paths.mjs';
import { checkPort } from '../lib/ports.mjs';
import { cut, cutDeep, isoNow, ndjsonSink, sha256 } from '../lib/util.mjs';
import { contentType } from './headers.mjs';
import { BR_DIR, FILES_DIR, MANIFEST, REFUSED_TOP } from './intake.mjs';
import { decodePath, listenSecure, memEntry, sendBuffer, sendError, sendFile, sendJson, tlsOptions } from './serve-common.mjs';
import { loadCert } from './tls.mjs';
import { TAB_PAGES } from './tabs-server.mjs';

// The probe's streams (DESIGN.md §5.9).
export const STREAMS = Object.freeze(['env', 'graphics', 'frames', 'phases', 'events', 'state', 'inputs', 'loss', 'golden', 'log', 'end']);
export const MAX_POST_BYTES = 64e6; // "413 for a body over 64 MB", with MB = 10^6 bytes (DESIGN.md §2, §6.2)
// The post bytes the server holds at once, across every run and connection: each post's body as it is read, and
// its unzipped lines (review finding, 2026-11-05). A post that would take the total over gets 503, which the probe
// retries (probe/src/post.ts), so a page can't make the server, which runs outside every sandbox in the builder
// check, hold more than this. Four whole posts at the 64 MB limit; the probe sends one post at a time.
export const POST_INFLIGHT_BYTES = 4 * MAX_POST_BYTES;
export const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;
export const ROUTE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const KIT_PREFIX = `/${REFUSED_TOP}/`;
export const POSTS_INDEX = 'posts.ndjson'; // in <run dir>/probe/: one line per accepted post, for restarts
// The pagehide posts go out at once (§5.7) and can reach the lock out of order, a small post overtaking a big one
// still being read: a post whose seq is ahead waits this long for the ones before it (Changes during build,
// Integration item 9). TAKEN_KEEP: how many accepted posts' hashes a run keeps, so a late copy of one gets 200.
export const POST_GAP_MS = 3000;
const TAKEN_KEEP = 512;

// The file a stream's lines go to: <stream>.ndjson for the first load, <stream>.load<k>.ndjson after it.
export function streamFile(stream, load) {
  return load === 1 ? `${stream}.ndjson` : `${stream}.load${load}.ndjson`;
}
export const BUILD_HOSTS = ['127.0.0.1', '::1'];

// The staged build: exactly the files intake.json lists, with their Brotli forms. A plain folder (no
// intake) is served only when asked for with plain: true, as identity, for tests and quick looks.
function loadStaged(staged, plain) {
  const files = new Map();
  const manifestPath = join(staged, MANIFEST);
  if (existsSync(manifestPath)) {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (m.format !== 'm1-intake/1' || !Array.isArray(m.files)) throw new Error(`${manifestPath} isn't an m1-intake/1 manifest`);
    for (const f of m.files) {
      if (typeof f.path !== 'string' || f.path.split('/').some((p) => p === '' || p === '.' || p === '..')) {
        throw new Error(`bad path in ${manifestPath}: ${JSON.stringify(f.path)}`);
      }
      if (f.path === REFUSED_TOP || f.path.startsWith(`${REFUSED_TOP}/`)) throw new Error(`staged build has ${REFUSED_TOP}/`);
      const abs = join(staged, FILES_DIR, ...f.path.split('/'));
      const st = lstatSync(abs);
      if (!st.isFile() || st.size !== f.bytes) throw new Error(`staged file doesn't match its manifest: ${f.path}`);
      let br = null;
      if (f.br_bytes !== null && f.br_bytes !== undefined) {
        const brAbs = join(staged, BR_DIR, ...f.path.split('/')) + '.br';
        const bst = lstatSync(brAbs);
        if (!bst.isFile() || bst.size !== f.br_bytes) throw new Error(`staged Brotli file doesn't match: ${f.path}.br`);
        br = { abs: brAbs, bytes: f.br_bytes };
      }
      files.set(f.path, { abs, bytes: f.bytes, br, type: contentType(f.path) });
    }
    return { files, manifest: m, manifestSha256: sha256(readFileSync(manifestPath)), plain: false };
  }
  if (!plain) throw new Error(`${staged} has no ${MANIFEST}: take the build in with "m1 intake" first (or pass plain: true)`);
  const skipped = [];
  const visit = (dir, prefix) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const st = lstatSync(abs);
      if (st.isDirectory()) visit(abs, rel);
      else if (st.isFile()) files.set(rel, { abs, bytes: st.size, br: null, type: contentType(rel) });
      else skipped.push(rel);
    }
  };
  visit(staged, '');
  for (const p of files.keys()) if (p === REFUSED_TOP || p.startsWith(`${REFUSED_TOP}/`)) files.delete(p);
  return { files, manifest: null, manifestSha256: null, plain: true, skipped };
}

function addKitFile(map, missing, urlPath, abs, type) {
  if (!abs || !existsSync(abs) || !statSync(abs).isFile()) {
    missing.push({ path: urlPath, source: abs ?? null });
    return;
  }
  const body = readFileSync(abs);
  map.set(urlPath, memEntry(body, type ?? contentType(abs), abs));
}

function loadKitFiles(o) {
  const files = new Map();
  const missing = [];
  addKitFile(files, missing, `${KIT_PREFIX}probe.js`, o.probePath);
  addKitFile(files, missing, `${KIT_PREFIX}kit-data.json`, o.kitDataPath);
  let kit = null;
  const kd = files.get(`${KIT_PREFIX}kit-data.json`);
  if (kd) {
    try {
      kit = JSON.parse(kd.body.toString('utf8'));
    } catch {
      kit = null;
    }
  }
  const botPath = o.botPath ?? (kit && typeof kit.bot_file === 'string' && kit.bot_file ? fromRepo(kit.bot_file) : null);
  addKitFile(files, missing, `${KIT_PREFIX}bot.json`, botPath, 'application/json');
  if (o.routesDir) {
    if (existsSync(o.routesDir)) {
      for (const name of readdirSync(o.routesDir).sort()) {
        const id = name.replace(/\.json$/, '');
        if (!name.endsWith('.json') || name === 'bot.json' || !ROUTE_ID.test(id)) continue;
        addKitFile(files, missing, `${KIT_PREFIX}routes/${id}.json`, join(o.routesDir, name), 'application/json');
      }
    } else missing.push({ path: `${KIT_PREFIX}routes/`, source: o.routesDir });
  } else if (kit && kit.route_files && typeof kit.route_files === 'object') {
    for (const [id, rel] of Object.entries(kit.route_files)) {
      if (ROUTE_ID.test(id) && typeof rel === 'string') {
        addKitFile(files, missing, `${KIT_PREFIX}routes/${id}.json`, fromRepo(rel), 'application/json');
      }
    }
  }
  addKitFile(files, missing, `${KIT_PREFIX}roost-core.mjs`, join(o.roostCoreDir, 'roost-core.mjs'));
  if (existsSync(o.pagesDir)) {
    for (const name of readdirSync(o.pagesDir).sort()) {
      const abs = join(o.pagesDir, name);
      if (TAB_PAGES.includes(name) || !statSync(abs).isFile() || name.startsWith('.')) continue;
      addKitFile(files, missing, `${KIT_PREFIX}pages/${name}`, abs);
    }
  }
  return { files, missing, kit };
}

// Every golden case, without answers: the job when no job was set for a run (DESIGN.md §6.2; GoldenJob in
// kit/roost-core/DESIGN.md).
function defaultGoldenJob(roostCoreDir) {
  const dir = join(roostCoreDir, 'golden');
  const cases = [];
  const sources = [];
  if (existsSync(dir)) {
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
      const raw = readFileSync(join(dir, name));
      sources.push({ file: name, sha256: sha256(raw) });
      const g = JSON.parse(raw.toString('utf8'));
      const steps = g.create_throws ? [] : (g.steps ?? []).map((s) => ({ call: s.call, args: s.args ?? [] }));
      cases.push({ name: g.name ?? name.replace(/\.json$/, ''), create: g.create, steps });
    }
  }
  const body = JSON.stringify(cases);
  return { format: 'm1-golden-job/1', id: `all-${sha256(body).slice(0, 12)}`, cases, sources };
}

/** Keeps an accepted post's hash under "<load>:<seq>", the oldest dropped past TAKEN_KEEP. */
function rememberTaken(taken, load, seq, hash) {
  taken.set(`${load}:${seq}`, hash);
  if (taken.size > TAKEN_KEEP) taken.delete(taken.keys().next().value);
}

// The server's post budget (POST_INFLIGHT_BYTES): take(n) reserves n bytes if they fit, give(n) returns them.
export function byteBudget(max) {
  let used = 0;
  return {
    max,
    get used() { return used; },
    take(n) {
      if (used + n > max) return false;
      used += n;
      return true;
    },
    give(n) { used = Math.max(0, used - n); },
  };
}

// A post's body, at most limit bytes (413 past it), each chunk held in the budget as it comes (503 when it doesn't fit).
function readBody(req, limit, hold) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let n = 0;
    let failed = null;
    req.on('data', (c) => {
      if (failed) return;
      n += c.length;
      if (n > limit) failed = 413;
      else if (!hold(c.length)) failed = 503;
      if (failed) chunks.length = 0;
      else chunks.push(c);
    });
    req.on('end', () => (failed ? reject(Object.assign(new Error(failed === 413 ? 'too large' : 'busy'), { status: failed })) : resolvePromise(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

// A gzip body's lines, at most limit bytes unzipped (413 past it), each piece held in the budget (503).
function gunzipHeld(body, limit, hold) {
  return new Promise((resolvePromise, reject) => {
    const z = createGunzip();
    const chunks = [];
    let n = 0;
    let failed = null;
    const fail = (status) => {
      failed = Object.assign(new Error(status === 413 ? 'too large' : 'busy'), { status });
      chunks.length = 0;
      z.destroy();
      reject(failed);
    };
    z.on('data', (c) => {
      if (failed) return;
      n += c.length;
      if (n > limit) return fail(413);
      if (!hold(c.length)) return fail(503);
      chunks.push(c);
    });
    z.on('end', () => { if (!failed) resolvePromise(Buffer.concat(chunks)); });
    z.on('error', (err) => { if (!failed) reject(Object.assign(err, { status: 400 })); });
    z.end(body);
  });
}

export async function startBuildServer(opts = {}) {
  const d = defaults();
  const name = opts.name ?? 'build';
  const port = checkPort(opts.port, 'port');
  const origin = `https://localhost:${port}`;
  const staged = resolve(opts.staged ?? '');
  if (!opts.staged || !existsSync(staged)) throw new Error(`staged build not found: ${opts.staged}`);
  const log = ndjsonSink(opts.log ?? null);
  const postGapMs = opts.postGapMs ?? POST_GAP_MS;
  if (!(typeof postGapMs === 'number' && postGapMs >= 0 && Number.isFinite(postGapMs))) throw new RangeError(`postGapMs must be 0 or more (got ${postGapMs})`);

  const build = loadStaged(staged, opts.plain === true);
  const kitFiles = loadKitFiles({
    probePath: opts.probePath ?? d.probe,
    kitDataPath: opts.kitDataPath ?? d.kitData,
    routesDir: opts.routesDir ?? null,
    botPath: opts.botPath ?? null,
    roostCoreDir: opts.roostCoreDir ?? d.roostCore,
    pagesDir: opts.pagesDir ?? d.pages,
  });
  const golden = defaultGoldenJob(opts.roostCoreDir ?? d.roostCore);
  const goldenDefaultBody = Buffer.from(JSON.stringify({ format: golden.format, id: golden.id, cases: golden.cases }));
  const goldenJobs = new Map(); // run id → Buffer
  const postBudget = byteBudget(opts.postInflightBytes ?? POST_INFLIGHT_BYTES);
  const runs = new Map();
  const listeners = new Set();
  let order = 0;

  // The run a request belongs to: the one its URL names, else the latest registered run that hasn't ended.
  const runFor = (url) => {
    const id = url.searchParams.get('m1-run') ?? (url.pathname === `${KIT_PREFIX}api/post` ? url.searchParams.get('run') : null);
    if (id && runs.has(id)) return runs.get(id);
    let best = null;
    for (const r of runs.values()) if (!r.ended && (!best || r.order > best.order)) best = r;
    return best;
  };

  // POST /m1-kit/api/post?run=<id>&load=<k>&stream=<name>&seq=<n> (DESIGN.md §5.9, §6.2). seq counts from
  // 0 within each load of the page. A retry of a post already taken (the same seq with the same lines) gets
  // 200 and is not appended again; a post whose seq is ahead waits up to postGapMs for the posts before it and
  // is then taken in order; any other seq, or a taken seq with different lines, gets 409.
  async function handlePost(req, res, url, info) {
    // the bytes this post holds in the server's budget, given back however it ends
    let held = 0;
    const hold = (n) => {
      if (!postBudget.take(n)) return false;
      held += n;
      return true;
    };
    try {
      return await takePost(req, res, url, info, hold);
    } finally {
      postBudget.give(held);
    }
  }

  async function takePost(req, res, url, info, hold) {
    const refuse = (status, message, extra) => {
      req.resume(); // drain an unread body, so an HTTP/1.1 connection stays usable
      return sendError(req, res, status, message, extra);
    };
    if (req.method !== 'POST') return refuse(405, 'POST only', { allow: 'POST' });
    const site = req.headers['sec-fetch-site'];
    if (site !== undefined && site !== 'same-origin') return refuse(403, 'same-origin posts only');
    const runId = url.searchParams.get('run');
    const stream = url.searchParams.get('stream');
    const seqText = url.searchParams.get('seq');
    const loadText = url.searchParams.get('load');
    info.post = { run: cut(runId ?? ''), load: cut(loadText ?? ''), stream: cut(stream ?? ''), seq: cut(seqText ?? '') };
    if (!runId || !RUN_ID.test(runId)) return refuse(400, 'run is missing or malformed');
    if (!loadText || !/^[1-9]\d{0,5}$/.test(loadText)) return refuse(400, 'load is missing or malformed (1, 2, …)');
    if (!seqText || !/^\d{1,15}$/.test(seqText)) return refuse(400, 'seq is missing or malformed');
    const run = runs.get(runId);
    if (!run) return refuse(404, `run ${runId} isn't registered`);
    if (!STREAMS.includes(stream)) return refuse(400, `unknown stream ${JSON.stringify(cut(stream ?? ''))}`);
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_POST_BYTES) return refuse(413, `body over ${MAX_POST_BYTES} bytes`);
    const busy = (what) => sendError(req, res, 503, `the server holds ${postBudget.max} bytes of posts at most and is full: send ${what} again later`, { 'retry-after': '1' });
    let body;
    try {
      body = await readBody(req, MAX_POST_BYTES, hold);
    } catch (err) {
      if (err.status === 503) return busy('this post');
      return sendError(req, res, err.status ?? 400, err.status === 413 ? `body over ${MAX_POST_BYTES} bytes` : 'bad body');
    }
    const enc = String(req.headers['content-encoding'] ?? 'identity').trim().toLowerCase();
    let raw;
    if (enc === 'gzip') {
      try {
        raw = await gunzipHeld(body, MAX_POST_BYTES, hold);
      } catch (err) {
        if (err.status === 413) return sendError(req, res, 413, `body over ${MAX_POST_BYTES} bytes once unzipped`);
        if (err.status === 503) return busy('this post');
        return sendError(req, res, 400, 'bad gzip body');
      }
    } else if (enc === 'identity') raw = body;
    else return sendError(req, res, 415, `content-encoding ${JSON.stringify(cut(enc))} isn't accepted (gzip or none)`);
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
      return sendError(req, res, 400, "body isn't UTF-8");
    }
    const lines = [];
    const rows = text.split('\n');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i].trim();
      if (!row) continue;
      try {
        lines.push(cutDeep(JSON.parse(row)));
      } catch {
        return sendError(req, res, 400, `line ${i + 1} isn't JSON`);
      }
    }
    const load = Number(loadText);
    const seq = Number(seqText);
    const hash = sha256(Buffer.concat([Buffer.from(`${stream}\n`), raw])); // the post's stream and lines, however encoded

    // One post at a time per run, so the seq check and the append happen together.
    const takeLock = async () => {
      const previous = run.lock;
      let free;
      run.lock = new Promise((r) => (free = r));
      await previous;
      return free;
    };
    let release = await takeLock();
    try {
      let last = run.loads.get(load) ?? { seq: -1, hash: null };
      // ahead of the next seq: let the posts before it in, for up to postGapMs (the pagehide posts, §5.7)
      const until = Date.now() + postGapMs;
      while (seq > last.seq + 1 && Date.now() < until) {
        release();
        await new Promise((r) => setTimeout(r, 20));
        release = await takeLock();
        last = run.loads.get(load) ?? { seq: -1, hash: null };
      }
      if (seq <= last.seq) {
        const had = seq === last.seq ? last.hash : run.taken.get(`${load}:${seq}`);
        if (had !== undefined && had !== null && hash === had) return sendJson(req, res, 200, { ok: true, load, seq, repeat: true });
        if (seq === last.seq || had !== undefined) return sendJson(req, res, 409, { ok: false, error: `seq ${seq} of load ${load} was already taken, with other lines`, expected: last.seq + 1 });
        return sendJson(req, res, 409, { ok: false, error: `wrong seq for load ${load}`, expected: last.seq + 1 });
      }
      if (seq !== last.seq + 1) return sendJson(req, res, 409, { ok: false, error: `wrong seq for load ${load}`, expected: last.seq + 1 });
      const probeDir = join(run.dir, 'probe');
      if (lines.length) await appendFile(join(probeDir, streamFile(stream, load)), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
      await appendFile(
        join(probeDir, POSTS_INDEX),
        JSON.stringify({ load, seq, stream, lines: lines.length, bytes: body.length, enc, sha256: hash, t: isoNow() }) + '\n',
      );
      run.loads.set(load, { seq, hash });
      rememberTaken(run.taken, load, seq, hash);
      if (stream === 'end') run.ended = true;
      info.post.lines = lines.length;
      info.result = sendJson(req, res, 200, { ok: true, load, seq, lines: lines.length });
      for (const fn of listeners) {
        try {
          await fn(runId, stream, lines, { load, seq });
        } catch (err) {
          log({ t: isoNow(), kind: 'listener-error', error: cut(String(err)) });
        }
      }
      return info.result;
    } finally {
      release();
    }
  }

  function handleKit(req, res, path, url, info) {
    if (path === `${KIT_PREFIX}api/post`) return handlePost(req, res, url, info);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(req, res, 405, 'GET or HEAD only', { allow: 'GET, HEAD' });
    if (path === `${KIT_PREFIX}golden-job`) {
      const id = url.searchParams.get('run');
      const body = (id && goldenJobs.get(id)) || goldenDefaultBody;
      return sendBuffer(req, res, { body, br: null, type: 'application/json', bytes: body.length });
    }
    const entry = kitFiles.files.get(path);
    if (!entry) return sendError(req, res, 404, 'not found');
    return sendBuffer(req, res, entry);
  }

  function handleBuild(req, res, path) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(req, res, 405, 'GET or HEAD only', { allow: 'GET, HEAD' });
    let rel = path.slice(1);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const entry = build.files.get(rel);
    if (!entry) return sendError(req, res, 404, 'not found');
    return sendFile(req, res, entry);
  }

  async function handler(req, res) {
    const t0 = process.hrtime.bigint();
    const info = {};
    let result = null;
    let url = null;
    const done = (aborted) => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      const sent = res.m1Info ?? result;
      const entry = {
        t: isoNow(),
        ms: Math.round(ms * 10) / 10,
        proto: req.httpVersion === '2.0' ? 'h2' : `http/${req.httpVersion}`,
        method: cut(String(req.method)),
        path: cut(url ? url.pathname : String(req.url)),
        status: sent?.status ?? res.statusCode,
        bytes: sent?.bytes ?? 0,
        enc: sent?.enc ?? 'identity',
      };
      if (url && url.search) entry.query = cut(url.search);
      if (sent?.range) entry.range = sent.range;
      if (aborted) entry.aborted = true;
      const host = req.headers[':authority'] ?? req.headers.host;
      if (host && host !== `localhost:${port}`) entry.host = cut(String(host));
      if (info.post) entry.post = info.post;
      const dest = req.headers['sec-fetch-dest'];
      if (dest === 'document' || dest === 'iframe') entry.ua = cut(String(req.headers['user-agent'] ?? ''));
      const run = url ? runFor(url) : null;
      if (run) entry.run = run.id;
      log(entry);
      if (run) run.sink(entry);
    };
    let logged = false;
    res.on('finish', () => {
      if (!logged) {
        logged = true;
        done(false);
      }
    });
    res.on('close', () => {
      if (!logged) {
        logged = true;
        done(true);
      }
    });
    try {
      if (req.headers['service-worker'] !== undefined) {
        result = sendError(req, res, 403, 'service workers are refused');
        return;
      }
      url = new URL(req.url, origin);
      let path;
      try {
        path = decodePath(url.pathname);
      } catch {
        result = sendError(req, res, 400, 'bad path');
        return;
      }
      if (path === `/${REFUSED_TOP}` || path.startsWith(KIT_PREFIX)) result = await handleKit(req, res, path, url, info);
      else result = handleBuild(req, res, path);
    } catch (err) {
      log({ t: isoNow(), kind: 'error', error: cut(String(err && err.stack ? err.stack : err)) });
      if (!res.headersSent) result = sendError(req, res, 500, 'server error');
      else res.destroy();
    }
  }

  const tls = await loadCert(opts.certDir ?? d.certDir);
  const listener = await listenSecure({
    port,
    hosts: opts.hosts ?? BUILD_HOSTS,
    options: tlsOptions(tls),
    handler,
    onError: (err) => log({ t: isoNow(), kind: 'session-error', error: cut(String(err)) }),
  });

  const kitSummary = {};
  for (const [p, e] of kitFiles.files) kitSummary[p] = { sha256: e.sha256, bytes: e.bytes, source: e.source };
  log({
    t: isoNow(),
    kind: 'start',
    name: cut(String(name)),
    origin,
    hosts: listener.hosts,
    staged,
    files: build.files.size,
    plain: build.plain,
    kit: kitSummary,
    kit_missing: kitFiles.missing,
    golden: { id: golden.id, cases: golden.cases.length },
  });

  return {
    origin,
    port,
    name,
    staged,
    hosts: listener.hosts,
    files: build.files.size,
    intakeSha256: build.manifestSha256,
    kitFiles: kitSummary,
    kitMissing: kitFiles.missing,
    goldenDefault: { id: golden.id, cases: golden.cases.length, sources: golden.sources },

    // Registers a run, so its posts are taken: they go to <dir>/probe/. A server restarted mid-run picks up
    // each load where the run's posts left off (probe/posts.ndjson). Returns the next seq for each load.
    registerRun({ id, dir }) {
      if (typeof id !== 'string' || !RUN_ID.test(id)) throw new RangeError(`bad run id ${JSON.stringify(id)}`);
      if (typeof dir !== 'string' || !dir) throw new TypeError('registerRun needs a dir');
      const abs = resolve(dir);
      const next = (r) => Object.fromEntries([...r.loads].map(([k, v]) => [k, v.seq + 1]));
      const had = runs.get(id);
      if (had) {
        if (had.dir === abs) return { id, dir: abs, next: next(had) };
        throw new Error(`run ${id} is already registered with ${had.dir}`);
      }
      mkdirSync(join(abs, 'probe'), { recursive: true });
      const loads = new Map();
      const taken = new Map();
      let ended = false;
      const index = join(abs, 'probe', POSTS_INDEX);
      if (existsSync(index)) {
        const text = readFileSync(index, 'utf8');
        if (text && !text.endsWith('\n')) appendFileSync(index, '\n'); // so the next line starts on its own
        for (const row of text.split('\n')) {
          if (!row.trim()) continue;
          let p;
          try {
            p = JSON.parse(row);
          } catch {
            continue; // a line cut short by a crash: the post it describes was not answered 200
          }
          const load = Number.isInteger(p.load) ? p.load : 1;
          if (Number.isInteger(p.seq)) {
            loads.set(load, { seq: p.seq, hash: p.sha256 ?? null });
            rememberTaken(taken, load, p.seq, p.sha256 ?? null);
          }
          if (p.stream === 'end') ended = true;
        }
      }
      const r = { id, dir: abs, loads, taken, ended, order: ++order, lock: Promise.resolve(), sink: ndjsonSink(join(abs, 'server.ndjson')) };
      runs.set(id, r);
      return { id, dir: abs, next: next(r) };
    },

    async unregisterRun(id) {
      const r = runs.get(id);
      if (!r) return false;
      runs.delete(id);
      goldenJobs.delete(id);
      await r.sink.close();
      return true;
    },

    runs() {
      return [...runs.values()].map((r) => ({ id: r.id, dir: r.dir, next: Object.fromEntries([...r.loads].map(([k, v]) => [k, v.seq + 1])), ended: r.ended }));
    },

    setGoldenJob(runId, job) {
      if (typeof runId !== 'string' || !RUN_ID.test(runId)) throw new RangeError(`bad run id ${JSON.stringify(runId)}`);
      if (!job || job.format !== 'm1-golden-job/1' || !Array.isArray(job.cases)) {
        throw new TypeError('setGoldenJob needs an m1-golden-job/1 job');
      }
      goldenJobs.set(runId, Buffer.from(JSON.stringify(job)));
    },

    onPost(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async close() {
      await listener.close();
      for (const r of runs.values()) await r.sink.close();
      await log.close();
    },
  };
}

