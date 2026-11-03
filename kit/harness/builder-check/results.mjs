// The builder check's result (m1-builder-check-result/1, kit/harness/DESIGN.md §10.2): its shape, and the
// cuts §10.2 asks for. Strings are cut to 2 KB, lists to 200 items, and the file to 1 MB (MB = 10^6 bytes,
// §2). Every cut is named in the result's `cut` list, so a team can tell a short list from a cut one.
import { cut as cutString, cutDeep, isoNow } from '../node/lib/util.mjs';

export const RESULT_FORMAT = 'm1-builder-check-result/1';
export const MAX_STRING_BYTES = 2048;
export const MAX_LIST = 200;
export const MAX_RESULT_BYTES = 1_000_000;
const MAX_CUT_NOTES = 50;

// Cuts every list in value to `max` items, recording each cut as "path: kept of total".
export function limitLists(value, max = MAX_LIST, path = '', cuts = []) {
  if (Array.isArray(value)) {
    const kept = value.length > max ? value.slice(0, max) : value;
    if (value.length > max) cuts.push(`${path || '(top)'}: ${max} of ${value.length} kept`);
    let out = null;
    for (let i = 0; i < kept.length; i++) {
      const c = limitLists(kept[i], max, `${path}[${i}]`, cuts);
      if (c !== kept[i]) {
        out ??= kept.slice();
        out[i] = c;
      }
    }
    return out ?? kept;
  }
  if (value && typeof value === 'object') {
    let out = null;
    for (const [k, v] of Object.entries(value)) {
      const c = limitLists(v, max, path ? `${path}.${k}` : k, cuts);
      if (c !== v) {
        out ??= { ...value };
        out[k] = c;
      }
    }
    return out ?? value;
  }
  return value;
}

// Bounds for safeValue: generous enough that limitLists, not this, makes the cuts a team reads about.
export const SAFE = Object.freeze({ depth: 6, keys: 100, list: 1000 });

function put(obj, key, value) {
  // defineProperty, so a key named __proto__ stays an ordinary key
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

// A value written by the page (every probe post is the page's to write, §2 "Hostile data"), made safe to
// put in a result: plain JSON types only, at most SAFE.depth levels deep, SAFE.keys keys in an object and
// SAFE.list items in a list, strings cut to 2 KB. Whatever lies past those bounds becomes a short note, so a
// hostile post can't make the result deep, wide or impossible to write.
export function safeValue(v, bounds = SAFE, level = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return cutString(v, MAX_STRING_BYTES);
  if (typeof v !== 'object') return null;
  if (level >= bounds.depth) return '… (nested deeper than this result keeps)';
  if (Array.isArray(v)) {
    const n = Math.min(v.length, bounds.list);
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = safeValue(v[i], bounds, level + 1);
    if (v.length > bounds.list) out.push(`… and ${v.length - bounds.list} more`);
    return out;
  }
  const out = {};
  const keys = Object.keys(v);
  for (const k of keys.slice(0, bounds.keys)) put(out, cutString(k, 200), safeValue(v[k], bounds, level + 1));
  if (keys.length > bounds.keys) put(out, '…', `${keys.length - bounds.keys} more keys left out`);
  return out;
}

// A page's value shown inside a sentence: JSON of its safe form, cut to `max` bytes.
export function showValue(v, max = 300) {
  const s = JSON.stringify(safeValue(v));
  return cutString(s === undefined ? 'null' : s, max);
}

function bytesOf(obj) {
  return Buffer.byteLength(JSON.stringify(obj, null, 1) + '\n', 'utf8');
}

// The result as written: strings cut to 2 KB, lists to 200 items, the file to 1 MB. Past 1 MB the lists are
// cut shorter, step by step; if even that isn't enough, the checks' details give way to a note.
export function shapeResult(result) {
  const base = cutDeep(result, MAX_STRING_BYTES);
  for (const max of [MAX_LIST, 100, 50, 20, 10, 5, 1]) {
    const cuts = [];
    const limited = limitLists(base, max, '', cuts);
    const notes = [...(Array.isArray(base.cut) ? base.cut : []), ...cuts];
    const out = { ...limited, cut: notes.slice(0, MAX_CUT_NOTES) };
    if (notes.length > MAX_CUT_NOTES) out.cut.push(`and ${notes.length - MAX_CUT_NOTES} more cuts`);
    if (bytesOf(out) <= MAX_RESULT_BYTES) return out;
  }
  const small = {
    format: RESULT_FORMAT,
    id: base.id ?? null,
    check: base.check ?? null,
    team: base.team ?? null,
    started: base.started ?? null,
    ended: base.ended ?? null,
    ok: false,
    refused: null,
    error: `the result was over ${MAX_RESULT_BYTES} bytes even with every list cut to 1 item, so its checks are left out`,
    checks: null,
    screenshots: Array.isArray(base.screenshots) ? base.screenshots.slice(0, 2) : [],
    harness: base.harness ?? null,
    kit: base.kit ?? null,
    cut: ['checks: left out (over 1 MB)'],
  };
  return small;
}

export function resultText(result) {
  return JSON.stringify(shapeResult(result), null, 1) + '\n';
}

// A request that was refused before anything ran: the reasons, and nothing else.
export function refusedResult({ check, id = null, team, started, reasons, harness, kit, notes = [] }) {
  return {
    format: RESULT_FORMAT,
    id,
    check,
    team,
    started,
    ended: isoNow(),
    ok: false,
    refused: reasons.map((r) => cutString(String(r), MAX_STRING_BYTES)),
    error: null,
    checks: null,
    screenshots: [],
    harness,
    kit,
    notes,
  };
}
