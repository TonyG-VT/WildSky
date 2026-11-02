// Small shared helpers: hashing, cutting hostile strings, NDJSON sinks.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { readFile } from 'node:fs/promises';

// DESIGN.md §2 (Hostile data): strings from a build, a team clone or a page are cut to 2 KB in every log
// and result.
export const CUT_BYTES = 2048;

export function cut(s, max = CUT_BYTES) {
  if (typeof s !== 'string') return s;
  if (s.length * 3 <= max) return s; // fast path: can't be over max bytes
  const buf = Buffer.from(s, 'utf8');
  if (buf.length <= max) return s;
  // Back off to a character boundary so the cut never leaves half a character.
  let end = max;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
  return buf.subarray(0, end).toString('utf8') + '…';
}

// Cuts every string (keys included) in a JSON-like value, without changing anything else.
export function cutDeep(value, max = CUT_BYTES) {
  if (typeof value === 'string') return cut(value, max);
  if (Array.isArray(value)) {
    let out = null;
    for (let i = 0; i < value.length; i++) {
      const v = value[i];
      const c = cutDeep(v, max);
      if (c !== v) {
        out ??= value.slice();
        out[i] = c;
      }
    }
    return out ?? value;
  }
  if (value && typeof value === 'object') {
    let out = null;
    for (const [k, v] of Object.entries(value)) {
      const ck = cut(k, max);
      const cv = cutDeep(v, max);
      if (ck !== k || cv !== v) {
        out ??= { ...value };
        if (ck !== k) delete out[k];
        out[ck] = cv;
      }
    }
    return out ?? value;
  }
  return value;
}

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(path)
      .on('data', (d) => h.update(d))
      .on('error', reject)
      .on('end', () => resolve(h.digest('hex')));
  });
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

// An NDJSON sink: target is a file path (lines are appended), a function (called with each entry) or
// null (entries are dropped). close() flushes a file sink.
export function ndjsonSink(target) {
  if (!target) return Object.assign(() => {}, { close: async () => {} });
  if (typeof target === 'function') {
    const fn = (entry) => {
      try {
        target(entry);
      } catch {
        // a logging callback must never break serving
      }
    };
    return Object.assign(fn, { close: async () => {} });
  }
  mkdirSync(dirname(target), { recursive: true });
  const stream = createWriteStream(target, { flags: 'a' });
  let closed = false;
  stream.on('error', () => {}); // a full disk must not crash the server; the lines are lost
  const fn = (entry) => {
    if (!closed) stream.write(JSON.stringify(entry) + '\n');
  };
  fn.close = () =>
    new Promise((resolve) => {
      if (closed) return resolve();
      closed = true;
      stream.end(resolve);
    });
  return fn;
}

export function isoNow() {
  return new Date().toISOString();
}
