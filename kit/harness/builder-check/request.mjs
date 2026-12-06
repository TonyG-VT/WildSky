// The builder-check request (m1-builder-check/1, kit/harness/DESIGN.md §10.1), parsed strictly. The file
// comes from a team's clone, so it is hostile data: anything unknown, missing, repeated, mistyped or out of
// range is refused, and every reason goes back to the team in its results. Nothing in a request can name
// another URL, file or command: the build folder is a path under the team's own engine-tests/<team>/, the
// page a path inside the copied build, and the tier, setup and route come from fixed lists.

export const REQUEST_FORMAT = 'm1-builder-check/1';
export const REQUEST_KEYS = Object.freeze(['format', 'id', 'build_dir', 'page', 'tier', 'setup', 'route', 'seconds']);
// quality_tiers.choosing: "?tier=top or ?tier=lowest picks the tier at load"; only these two are measured
// (quality_tiers.more_tiers), and kit data carries no list of tiers.
export const TIERS = Object.freeze(['top', 'lowest']);
// §10.1: besides kit data's routes (ids.routes: R1 to R7, R9 and R10-bakery in 1.0.0), these check sequences of
// the probe (§5.7). g12-merge and g12-decline went with G12 (gates.no_g12).
export const ROUTE_SEQUENCES = Object.freeze(['g2-targets', 'g3-skip', 'g10-response', 'g10-baseline']);
export const SECONDS = Object.freeze({ min: 1, max: 120 });
export const ID_RE = /^[a-z0-9-]{1,40}$/;
// The team's folder under engine-tests/ (the watcher's --team): one plain name.
export const TEAM_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const KIT_TOP = 'm1-kit'; // the harness's own path on every build origin; no build may hold it (§6.2, §6.4)
const MAX_NAME_BYTES = 255; // safeio.py's limits (§10.3)
const MAX_DEPTH = 32;
const SHOW = 80;

function show(v) {
  let s;
  try {
    s = JSON.stringify(v);
  } catch {
    s = undefined;
  }
  if (s === undefined) s = typeof v;
  return s.length > SHOW ? `${s.slice(0, SHOW)}…` : s;
}

// The top-level keys exactly as written, so a repeated key (which JSON.parse quietly collapses to its last
// value) can be refused. The text has already passed JSON.parse.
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

// A relative path of plain names: no leading /, no empty, . or .. part, no control character, each name at
// most 255 bytes. `depthLeft` is how many levels it may use (safeio.py opens at most 32 below the root).
function relPath(v, field, reasons, depthLeft) {
  if (typeof v !== 'string') return reasons.push(`${field} must be a string, not ${show(v)}`);
  if (v === '') return reasons.push(`${field} must not be empty`);
  if (v.startsWith('/')) return reasons.push(`${field} must be a relative path, without a leading /: ${show(v)}`);
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(v)) return reasons.push(`${field} must not hold control characters: ${show(v)}`);
  const parts = v.split('/');
  if (parts.length > depthLeft) return reasons.push(`${field} must be at most ${depthLeft} names deep: ${show(v)}`);
  for (const p of parts) {
    if (p === '') return reasons.push(`${field} has an empty part (// or a trailing /): ${show(v)}`);
    if (p === '.' || p === '..') return reasons.push(`${field} must not contain . or .. parts: ${show(v)}`);
    if (Buffer.byteLength(p, 'utf8') > MAX_NAME_BYTES) return reasons.push(`${field} has a name over ${MAX_NAME_BYTES} bytes`);
  }
  return null;
}

// What a request may name, from kit data (§3): its setups and routes. Returns the route ids a request may
// ask for (kit data's routes, then the check sequences).
export function allowed(kit) {
  const setups = Array.isArray(kit?.ids?.setups) ? kit.ids.setups.filter((s) => typeof s === 'string') : [];
  const kitRoutes = Array.isArray(kit?.ids?.routes) ? kit.ids.routes.filter((s) => typeof s === 'string') : [];
  return { tiers: [...TIERS], setups, routes: [...kitRoutes, ...ROUTE_SEQUENCES] };
}

// bytes: the request file's bytes (safeio.py take has already capped them at 64 KiB). kit: kit data.
// team: the watcher's --team, for the depth check. Returns { ok: true, request } or { ok: false, id, reasons },
// where id is the request's own id when that field alone is valid.
export function parseRequest(bytes, kit, { team = 'team' } = {}) {
  const reasons = [];
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { ok: false, id: null, reasons: ['the request is not UTF-8 text'] };
  }
  if (text.charCodeAt(0) === 0xfeff) return { ok: false, id: null, reasons: ['the request starts with a byte order mark; write plain UTF-8 JSON'] };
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
  const a = allowed(kit);

  const written = topLevelKeys(text);
  const repeated = [...new Set(written.filter((k, i) => written.indexOf(k) !== i))];
  if (repeated.length) reasons.push(`keys written more than once: ${repeated.slice(0, 10).map(show).join(', ')}`);
  const keys = Object.keys(obj);
  const extra = keys.filter((k) => !REQUEST_KEYS.includes(k));
  const missing = REQUEST_KEYS.filter((k) => !Object.hasOwn(obj, k));
  if (extra.length) {
    reasons.push(`unknown keys (only ${REQUEST_KEYS.join(', ')} are allowed): ${extra.slice(0, 10).map(show).join(', ')}${extra.length > 10 ? ` and ${extra.length - 10} more` : ''}`);
  }
  if (missing.length) reasons.push(`missing keys: ${missing.join(', ')}`);

  if (Object.hasOwn(obj, 'format') && obj.format !== REQUEST_FORMAT) reasons.push(`format must be "${REQUEST_FORMAT}", not ${show(obj.format)}`);
  if (Object.hasOwn(obj, 'id') && id === null) reasons.push(`id must be 1 to 40 of a-z, 0-9 and -, not ${show(obj.id)}`);
  // the copy opens engine-tests/<team>/<build_dir>, at most 32 names in all
  if (Object.hasOwn(obj, 'build_dir')) relPath(obj.build_dir, 'build_dir', reasons, MAX_DEPTH - 2);
  if (Object.hasOwn(obj, 'page')) {
    const before = reasons.length;
    relPath(obj.page, 'page', reasons, MAX_DEPTH);
    if (reasons.length === before && (obj.page === KIT_TOP || obj.page.startsWith(`${KIT_TOP}/`))) {
      reasons.push(`page must be a page of the build, not under ${KIT_TOP}/, the harness's own path`);
    }
  }
  if (Object.hasOwn(obj, 'tier') && !a.tiers.includes(obj.tier)) reasons.push(`tier must be one of ${a.tiers.join(', ')}, not ${show(obj.tier)}`);
  if (Object.hasOwn(obj, 'setup') && obj.setup !== null && !a.setups.includes(obj.setup)) {
    reasons.push(`setup must be null or one of ${a.setups.join(', ')}, not ${show(obj.setup)}`);
  }
  if (Object.hasOwn(obj, 'route') && obj.route !== null && !a.routes.includes(obj.route)) {
    reasons.push(`route must be null or one of ${a.routes.join(', ')}, not ${show(obj.route)}`);
  }
  if (Object.hasOwn(obj, 'seconds')) {
    const s = obj.seconds;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < SECONDS.min || s > SECONDS.max) {
      reasons.push(`seconds must be a number from ${SECONDS.min} to ${SECONDS.max}, not ${show(s)}`);
    }
  }
  if (!TEAM_RE.test(team)) reasons.push('the watcher was started with a bad --team');
  if (reasons.length) return { ok: false, id, reasons };
  const request = {};
  for (const k of REQUEST_KEYS) request[k] = obj[k];
  return { ok: true, request };
}

// The page as a URL path: each name percent-encoded, so ? # % and spaces stay part of the file's name.
export function pagePath(page) {
  return page.split('/').map((p) => encodeURIComponent(p)).join('/');
}
