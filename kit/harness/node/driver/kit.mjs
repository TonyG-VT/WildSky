// Kit data for the driver (kit/harness/DESIGN.md §3): every number, name and route comes from
// kit-data.json, which `m1 kit-data` writes from kit/m1-roost.yaml. Nothing here holds a spec number.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

export class KitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'KitError';
  }
}

// A plain object merge for --test-overrides: objects merge key by key, anything else replaces.
function merge(base, over) {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over;
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v);
  return out;
}

// Reads kit-data.json. `overrides` is the parsed --test-overrides file, if any. The result carries
// `sha256` (of the file as read) and `test` (true for placeholder data or overrides, §2 "No numbers in
// code": such runs are marked test: true).
export async function loadKit(path, { overrides = null } = {}) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    throw new KitError(`kit data not found at ${path} (run \`m1 kit-data\` first): ${err.code || err.message}`);
  }
  let kit;
  try {
    kit = JSON.parse(text);
  } catch (err) {
    throw new KitError(`kit data at ${path} isn't JSON: ${err.message}`);
  }
  if (kit.format !== 'm1-kit-data/1') throw new KitError(`kit data at ${path} has format ${JSON.stringify(kit.format)}, not m1-kit-data/1`);
  const sha256 = createHash('sha256').update(text).digest('hex');
  if (overrides) kit = merge(kit, overrides);
  Object.defineProperty(kit, 'sha256', { value: sha256, enumerable: false });
  Object.defineProperty(kit, 'path', { value: path, enumerable: false, configurable: true, writable: true });
  Object.defineProperty(kit, 'test', { value: Boolean(kit.placeholder || overrides), enumerable: false });
  return kit;
}

export async function loadOverrides(path) {
  if (!path) return null;
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (err) {
    throw new KitError(`--test-overrides ${path}: ${err.message}`);
  }
}

// One number from the kit's number table, by its name in DESIGN.md §3.
export function num(kit, name) {
  const v = kit?.n?.[name];
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new KitError(`kit data has no number n.${name} (kit/harness/DESIGN.md §3); regenerate it with \`m1 kit-data\``);
  }
  return v;
}

export function win(kit) {
  const w = kit?.window;
  if (!w || !(w.w > 0) || !(w.h > 0) || !(w.dpr > 0)) throw new KitError('kit data has no window { w, h, dpr } (measurement.window)');
  return { w: w.w, h: w.h, dpr: w.dpr };
}

export function route(kit, id) {
  const r = kit?.routes?.[id];
  if (!r) throw new KitError(`kit data has no route ${id} (capture_routes.routes); known: ${Object.keys(kit?.routes || {}).join(', ')}`);
  return r;
}

// The two download speeds of measurement.download, as Network.emulateNetworkConditions wants them.
export function speeds(kit) {
  const mk = (p) => ({
    down_bps: num(kit, `${p}_down_bps`), up_bps: num(kit, `${p}_up_bps`), rtt_ms: num(kit, `${p}_rtt_ms`),
  });
  return { fast: mk('fast'), slow: mk('slow') };
}

export function kitString(kit, name) {
  const v = kit?.[name];
  if (typeof v !== 'string' || !v) throw new KitError(`kit data has no ${name}`);
  return v;
}
