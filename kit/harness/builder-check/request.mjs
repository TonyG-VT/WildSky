// The builder-check request (m1-builder-check/1, kit/harness/DESIGN.md §10.1), parsed strictly. The file
// comes from a team's clone, so it is hostile data: anything unknown, missing, mistyped or out of range is
// refused, and every reason is given back to the team in its results.

export const REQUEST_FORMAT = 'm1-builder-check/1';
export const REQUEST_KEYS = ['format', 'id', 'build_dir', 'page', 'tier', 'setup', 'route', 'seconds'];
// The harness's own check sequences a request may name besides the spec's capture routes (DESIGN.md §10.1).
export const EXTRA_ROUTES = ['g2-targets', 'g3-skip', 'g10-response', 'g12-merge', 'g12-decline'];
export const SECONDS = { min: 1, max: 120 };
export const ID_RE = /^[a-z0-9-]{1,40}$/;
const PART_RE = /^[A-Za-z0-9._-]{1,255}$/;
const MAX_PATH = 1024;
const MAX_PARTS = 24; // engine-tests/<team>/ plus these stays inside safeio's 32 levels
const SHOW = 64;

function show(v) {
  let s;
  try {
    s = typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  } catch {
    s = String(typeof v);
  }
  return s.length > SHOW ? s.slice(0, SHOW) + '…' : s;
}

// The top-level keys exactly as written, so a repeated key (which JSON.parse would quietly collapse) can
// be refused. The text has already passed JSON.parse.
export function topLevelKeys(text) {
  const keys = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      const token = text.slice(i, j + 1);
      if (depth === 1) {
        let k = j + 1;
        while (k < text.length && ' \t\r\n'.includes(text[k])) k++;
        if (text[k] === ':') keys.push(JSON.parse(token));
      }
      i = j;
    } else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
  }
  return keys;
}

function relPath(v, field, reasons, { html = false } = {}) {
  if (typeof v !== 'string') return reasons.push(`${field} must be a string, not ${show(v)}`);
  if (v.length === 0 || v.length > MAX_PATH) return reasons.push(`${field} must be 1 to ${MAX_PATH} characters`);
  if (v.startsWith('/')) return reasons.push(`${field} must be a relative path, without a leading /`);
  const parts = v.split('/');
  if (parts.length > MAX_PARTS) return reasons.push(`${field} must be at most ${MAX_PARTS} folders deep`);
  for (const p of parts) {
    if (p === '') return reasons.push(`${field} has an empty part (// or a trailing /): ${show(v)}`);
    if (p === '.' || p === '..') return reasons.push(`${field} must not contain . or .. parts: ${show(v)}`);
    if (!PART_RE.test(p)) return reasons.push(`${field} may use only A-Z, a-z, 0-9, dot, underscore and dash in each part: ${show(v)}`);
  }
  if (html && !/\.html?$/.test(parts[parts.length - 1])) return reasons.push(`${field} must name an .html file: ${show(v)}`);
  return null;
}

// bytes: the request file's bytes. kit: loadKit()'s answer. Returns { ok: true, request } or
// { ok: false, id, reasons }, where id is the request's own id when that one field is valid.
export function parseRequest(bytes, kit) {
  const reasons = [];
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { ok: false, id: null, reasons: ['the request is not UTF-8 text'] };
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, id: null, reasons: [`the request is not valid JSON (${String(e.message).slice(0, 200)})`] };
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, id: null, reasons: ['the request must be one JSON object'] };
  }
  const id = typeof obj.id === 'string' && ID_RE.test(obj.id) ? obj.id : null;

  const written = topLevelKeys(text);
  const repeated = [...new Set(written.filter((k, i) => written.indexOf(k) !== i))];
  if (repeated.length) reasons.push(`keys written more than once: ${repeated.slice(0, 10).map(show).join(', ')}`);
  const keys = Object.keys(obj);
  const extra = keys.filter((k) => !REQUEST_KEYS.includes(k));
  const missing = REQUEST_KEYS.filter((k) => !Object.hasOwn(obj, k));
  if (extra.length) reasons.push(`unknown keys (only ${REQUEST_KEYS.join(', ')} are allowed): ${extra.slice(0, 10).map(show).join(', ')}${extra.length > 10 ? ` and ${extra.length - 10} more` : ''}`);
  if (missing.length) reasons.push(`missing keys: ${missing.join(', ')}`);

  if (Object.hasOwn(obj, 'format') && obj.format !== REQUEST_FORMAT) reasons.push(`format must be "${REQUEST_FORMAT}", not ${show(obj.format)}`);
  if (Object.hasOwn(obj, 'id') && id === null) reasons.push(`id must be 1 to 40 of a-z, 0-9 and -, not ${show(obj.id)}`);
  if (Object.hasOwn(obj, 'build_dir')) relPath(obj.build_dir, 'build_dir', reasons);
  if (Object.hasOwn(obj, 'page')) relPath(obj.page, 'page', reasons, { html: true });
  if (Object.hasOwn(obj, 'tier') && !kit.tiers.includes(obj.tier)) reasons.push(`tier must be one of ${kit.tiers.join(', ')}, not ${show(obj.tier)}`);
  if (Object.hasOwn(obj, 'setup') && obj.setup !== null && !kit.setups.includes(obj.setup)) {
    reasons.push(`setup must be null or one of ${kit.setups.join(', ')}, not ${show(obj.setup)}`);
  }
  const routes = [...kit.routes, ...EXTRA_ROUTES];
  if (Object.hasOwn(obj, 'route') && obj.route !== null && !routes.includes(obj.route)) {
    reasons.push(`route must be null or one of ${routes.join(', ')}, not ${show(obj.route)}`);
  }
  if (obj.setup != null && obj.route != null) reasons.push('ask for a setup or a route, not both');
  if (Object.hasOwn(obj, 'seconds') && !(Number.isInteger(obj.seconds) && obj.seconds >= SECONDS.min && obj.seconds <= SECONDS.max)) {
    reasons.push(`seconds must be a whole number from ${SECONDS.min} to ${SECONDS.max}, not ${show(obj.seconds)}`);
  }
  if (reasons.length) return { ok: false, id, reasons };
  const request = {};
  for (const k of REQUEST_KEYS) request[k] = obj[k];
  return { ok: true, request };
}
