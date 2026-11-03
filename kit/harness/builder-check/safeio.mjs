// The watcher's calls to safeio.py (kit/harness/DESIGN.md §10.3): take a request, and write results back
// into the clone. safeio.py runs as /opt/homebrew/bin/python3 -I, with no shell, and every path under the
// clone is opened by it part by part with O_NOFOLLOW, so nothing here follows a link inside the clone.
import { execFile } from 'node:child_process';
import { defaults } from '../node/lib/paths.mjs';
import { cut } from '../node/lib/util.mjs';

export const REQUEST_REL = 'local/m1-check/request.json';
export const RESULTS_REL = 'local/m1-check/results';
export const REQUEST_MAX_BYTES = 65536; // §10.3: take's own cap, always on

function parseJson(text) {
  try {
    return JSON.parse(String(text).trim().split('\n').pop());
  } catch {
    return null;
  }
}

// Runs one safeio.py command. Resolves { code, stdout: Buffer, stderr: string }; never rejects for a
// non-zero exit. A command that runs past timeout_ms is killed and reported as code 1.
export function runSafeio(args, { python = defaults().python, safeio = defaults().safeio, timeout_ms = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(python, ['-I', safeio, ...args], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: timeout_ms, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
      let code = 0;
      if (err) code = typeof err.code === 'number' ? err.code : 1;
      const errText = Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr ?? '');
      const extra = err && typeof err.code !== 'number' ? `${err.killed ? 'killed after the time limit' : err.message}` : '';
      resolve({ code, stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout ?? ''), stderr: extra ? `${errText}\n${extra}` : errText });
    });
  });
}

function refusal(r) {
  const j = parseJson(r.stderr);
  return { kind: 'refused', why: cut(String(j?.refused ?? cut(r.stderr.trim(), 500))), path: j?.path == null ? null : cut(String(j.path)) };
}

function failure(r, what) {
  const j = parseJson(r.stderr);
  return { kind: 'error', message: cut(`${what} failed (exit ${r.code}): ${j?.error ?? r.stderr.trim()}`) };
}

// Takes the request: renames it to `to` in its own folder, then reads it (§10.1 step 1).
// Resolves { kind: 'taken', bytes } | { kind: 'nothing' } | { kind: 'refused', why, path } | { kind: 'error', message }.
export async function takeRequest({ clone, to, rel = REQUEST_REL, maxBytes = REQUEST_MAX_BYTES, ...o }) {
  const r = await runSafeio(['take', '--root', clone, '--rel', rel, '--to', to, '--max-bytes', String(maxBytes)], o);
  if (r.code === 0) return { kind: 'taken', bytes: r.stdout };
  if (r.code === 2) return { kind: 'nothing' };
  if (r.code === 3) return refusal(r);
  return failure(r, 'safeio.py take');
}

// Writes every file of `from` into <clone>/local/m1-check/results/<name>/, result.json last (§10.2).
// Resolves { kind: 'written', written } | { kind: 'refused', why, path } | { kind: 'error', message }.
export async function writeResults({ clone, name, from, ...o }) {
  const r = await runSafeio(['write-results', '--root', clone, '--rel', `${RESULTS_REL}/${name}`, '--from', from], o);
  if (r.code === 0) {
    const j = parseJson(r.stdout.toString('utf8'));
    return { kind: 'written', written: Array.isArray(j?.written) ? j.written : [] };
  }
  if (r.code === 3) return refusal(r);
  return failure(r, 'safeio.py write-results');
}
