// m1 intake: takes a build in, once (kit/m1-roost.yaml measurement.server: "Brotli compressed wherever that
// makes a file smaller (compressed once, at one fixed quality, when the build is taken in)"; DESIGN.md §6.4).
//
//   dest/files/<path>      the build, copied by safeio.py copy-tree without following links
//   dest/br/<path>.br      Brotli forms, kept only when strictly smaller
//   dest/intake.json       the manifest (format m1-intake/1)
//
// Everything in the build is hostile data: it is copied by safeio.py (openat with O_NOFOLLOW from the
// root's descriptor), never run, and only read here as bytes.
import { execFile } from 'node:child_process';
import { lstat, mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { defaults } from '../lib/paths.mjs';
import { cut, isoNow } from '../lib/util.mjs';
import { isText } from './headers.mjs';

export const BROTLI = Object.freeze({ quality: 11, window: 24 });
export const MANIFEST = 'intake.json';
export const FILES_DIR = 'files';
export const BR_DIR = 'br';
export const REFUSED_TOP = 'm1-kit'; // the harness's own path on every build origin (DESIGN.md §6.2)

export class IntakeRefused extends Error {
  constructor(reason, detail = null) {
    super(`intake refused: ${reason}`);
    this.name = 'IntakeRefused';
    this.reason = reason;
    this.detail = detail;
  }
}

function checkRel(rel) {
  if (typeof rel !== 'string' || rel === '' || isAbsolute(rel) || rel.startsWith('/')) {
    throw new TypeError(`rel must be a relative path, not ${JSON.stringify(rel)}`);
  }
  const parts = rel.split('/');
  if (parts.some((p) => p === '..' || p === '')) {
    throw new TypeError(`rel must not contain "..", empty parts or a trailing slash: ${JSON.stringify(rel)}`);
  }
  return rel;
}

function runSafeio({ python, safeio, args }) {
  return new Promise((resolvePromise) => {
    execFile(
      python,
      ['-I', safeio, ...args],
      { maxBuffer: 256 * 1024 * 1024, timeout: 60 * 60 * 1000 },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        resolvePromise({ code, stdout: String(stdout), stderr: String(stderr), spawnError: err && typeof err.code !== 'number' ? err : null });
      },
    );
  });
}

function parseJsonOr(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

// safeio.py copy-tree prints "a JSON file list" (DESIGN.md §10.3). This accepts a list, or an object with
// files and refused lists, and returns the refused entries it names.
function refusedFrom(out) {
  const list = Array.isArray(out?.refused) ? out.refused : [];
  return list
    .filter((r) => r && typeof r === 'object')
    .map((r) => ({ path: cut(String(r.path ?? '')), why: cut(String(r.why ?? r.reason ?? 'refused')) }));
}

async function walk(root) {
  const out = [];
  async function visit(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const abs = join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const st = await lstat(abs);
      if (st.isDirectory()) await visit(abs, rel);
      else if (st.isFile()) out.push({ path: rel, abs, bytes: st.size });
      else throw new Error(`intake copy holds something that isn't a file or folder: ${rel}`);
    }
  }
  await visit(root, '');
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

async function compressAll(files, brRoot, workers) {
  const n = Math.max(1, Math.min(workers, files.length));
  const queue = files.slice().sort((a, b) => b.bytes - a.bytes); // largest first
  const results = new Map();
  const pool = [];
  let next = 0;
  let failed = null;
  await new Promise((resolvePool) => {
    let active = 0;
    const start = (w) => {
      if (failed || next >= queue.length || w.dead) {
        if (active === 0) resolvePool();
        return;
      }
      const f = queue[next++];
      active++;
      w.job = f;
      w.postMessage({
        id: next,
        src: f.abs,
        dst: join(brRoot, ...f.path.split('/')) + '.br',
        text: isText(f.path),
        quality: BROTLI.quality,
        window: BROTLI.window,
      });
    };
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./br-worker.mjs', import.meta.url));
      pool.push(w);
      w.on('message', (m) => {
        active--;
        if (m.error) failed ??= new Error(`Brotli failed for ${w.job.path}: ${m.error}`);
        else results.set(w.job.path, m);
        start(w);
      });
      w.on('error', (err) => {
        active--;
        w.dead = true;
        failed ??= err;
        start(w);
      });
      start(w);
    }
  });
  await Promise.all(pool.map((w) => w.terminate()));
  if (failed) throw failed;
  return results;
}

export async function intake(opts) {
  const d = defaults();
  let { src, root, rel, dest } = opts;
  const safeio = opts.safeio ?? d.safeio;
  const python = opts.python ?? d.python;
  const workers = opts.workers ?? Math.max(1, Math.min(16, os.availableParallelism() - 1));
  if (src) {
    const abs = resolve(src);
    root = dirname(abs);
    rel = basename(abs);
  }
  if (!root || !rel || !dest) throw new TypeError('intake needs { src, dest } or { root, rel, dest }');
  checkRel(rel);
  root = resolve(root);
  dest = resolve(dest);
  if (existsSync(dest) && readdirSync(dest).length > 0) {
    throw new Error(`intake dest must be new or empty: ${dest}`);
  }
  if (!existsSync(safeio)) {
    throw new Error(`safeio.py not found at ${safeio} (the builder-check unit makes it; --safeio picks another)`);
  }
  await mkdir(dest, { recursive: true });
  const filesDir = join(dest, FILES_DIR);
  const brDir = join(dest, BR_DIR);

  // 1. The copy, by safeio.py, which refuses a top-level m1-kit (step 3) as it copies.
  const args = ['copy-tree', '--root', root, '--rel', rel, '--dest', filesDir, '--refuse-top', REFUSED_TOP];
  if (opts.maxFiles !== undefined) args.push('--max-files', String(opts.maxFiles));
  if (opts.maxBytes !== undefined) args.push('--max-bytes', String(opts.maxBytes));
  const r = await runSafeio({ python, safeio, args });
  if (r.spawnError) throw new Error(`could not run safeio.py: ${r.spawnError.message}`);
  if (r.code === 3) {
    // safeio.py prints {"refused": why, "path": path} on stderr (DESIGN.md §10.3).
    const why = parseJsonOr(r.stderr.trim(), { refused: cut(r.stderr.trim()) });
    throw new IntakeRefused(cut(String(why.refused ?? why.reason ?? why.why ?? 'refused')), why);
  }
  if (r.code !== 0) throw new Error(`safeio.py copy-tree failed (exit ${r.code}): ${cut(r.stderr.trim())}`);
  const copyOut = parseJsonOr(r.stdout, null);
  const refused = refusedFrom(copyOut);

  // 3. A top-level m1-kit fails the intake, whatever the copier did.
  if (existsSync(join(filesDir, REFUSED_TOP))) {
    throw new IntakeRefused(`the build has a top-level ${REFUSED_TOP}, which is the harness's own path`);
  }

  // 2. Brotli, once, at one fixed quality.
  const files = existsSync(filesDir) ? await walk(filesDir) : [];
  const results = await compressAll(files, brDir, workers);
  const list = files.map((f) => {
    const m = results.get(f.path);
    if (!m || m.bytes !== f.bytes) throw new Error(`intake lost track of ${f.path}`);
    return { path: f.path, bytes: f.bytes, sha256: m.sha256, br_bytes: m.brBytes };
  });

  // 4. The manifest.
  const manifest = {
    format: 'm1-intake/1',
    src: join(root, rel),
    files: list,
    disk_bytes: list.reduce((s, f) => s + f.bytes, 0),
    served_bytes: list.reduce((s, f) => s + (f.br_bytes ?? f.bytes), 0),
    refused,
    brotli: { ...BROTLI, kept: 'only when strictly smaller' },
    taken: isoNow(),
  };
  const tmp = join(dest, `.${MANIFEST}.tmp`);
  await writeFile(tmp, JSON.stringify(manifest, null, 1) + '\n', { flag: 'wx' });
  await rename(tmp, join(dest, MANIFEST));
  return manifest;
}
