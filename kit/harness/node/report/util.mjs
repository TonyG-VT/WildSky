// Small shared helpers for report-and-gates (kit/harness/DESIGN.md §9). No numbers from the spec live here:
// the spec's numbers come from kit data (§3), and the harness's own working answers from gap-numbers.json.

import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

export const PASS = 'pass';
export const FAIL = 'fail';
export const LEAD = 'needs-lead';

/** Strings from a build or a page are data: cut them before they reach a log or a result (§2, Hostile data). */
export const MAX_STRING = 2048;
export function cut(value, max = MAX_STRING) {
  if (typeof value !== 'string') return value;
  return value.length > max ? `${value.slice(0, max)}…[cut ${value.length - max}]` : value;
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readJsonIf(path) {
  if (!existsSync(path)) return null;
  try {
    return readJson(path);
  } catch (err) {
    return { __unreadable: cut(String(err && err.message)) };
  }
}

/** Reads an NDJSON file (plain, or gzip when it ends in .gz). A missing file gives null. Bad lines are counted, never thrown. */
export async function readNdjson(path, { onLine } = {}) {
  if (!existsSync(path)) return null;
  const out = [];
  let bad = 0;
  let stream = createReadStream(path);
  if (path.endsWith('.gz')) stream = stream.pipe(createGunzip());
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      bad += 1;
      continue;
    }
    if (onLine) {
      const kept = onLine(value);
      if (kept !== undefined) out.push(kept);
    } else {
      out.push(value);
    }
  }
  out.badLines = bad;
  return out;
}

export function sha256Text(text) {
  return createHash('sha256').update(text).digest('hex');
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** The median. With an even count it is the mean of the two middle values (the spec doesn't say; see the reply's gaps). */
export function median(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Nearest-rank percentile (§9.1): the value at rank ceil(p/100 × n), counting from 1, over sorted values. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1];
}

/** The spread the 5% rule tests (gap 25): (max − min) / median. */
export function spread(values) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (v.length < 2) return 0;
  const m = median(v);
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  if (m === 0) return hi === lo ? 0 : Infinity;
  return (hi - lo) / Math.abs(m);
}

/** Structural JSON equality: object keys in any order, arrays in order. */
export function jsonEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!jsonEqual(a[i], b[i])) return false;
    return true;
  }
  if (typeof a === 'object') {
    if (Array.isArray(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !jsonEqual(a[k], b[k])) return false;
    return true;
  }
  return false;
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
export const dist = (a, b) => len(sub(a, b));
/** Distance across the ground (x and z only), as the spec measures "nearest" (tassel.pointing_the_way.nearest). */
export const groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** The smallest difference between two facings in degrees. */
export function facingDiff(a, b) {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

export function isV3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
}

/** Combines check results into a gate result (§9.1): fail if any fails, else needs-lead if any needs the lead, else pass. */
export function combine(results) {
  if (!results.length) return LEAD;
  if (results.includes(FAIL)) return FAIL;
  if (results.includes(LEAD)) return LEAD;
  return PASS;
}

export function round(value, digits = 6) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return value;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

/** Parses `--flag value` and repeated or multi-value flags. Returns null on an unknown flag. */
export function parseArgs(argv, spec) {
  const out = {};
  for (const [name, kind] of Object.entries(spec)) out[name] = kind === 'list' ? [] : kind === 'bool' ? false : null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) return { error: `unexpected argument ${cut(arg, 200)}` };
    const name = arg.slice(2);
    const kind = spec[name];
    if (!kind) return { error: `unknown flag --${cut(name, 200)}` };
    if (kind === 'bool') {
      out[name] = true;
      continue;
    }
    if (kind === 'list') {
      let j = i + 1;
      while (j < argv.length && !argv[j].startsWith('--')) out[name].push(argv[j++]);
      if (j === i + 1) return { error: `--${name} needs a value` };
      i = j - 1;
      continue;
    }
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) return { error: `--${name} needs a value` };
    out[name] = argv[++i];
  }
  return out;
}
