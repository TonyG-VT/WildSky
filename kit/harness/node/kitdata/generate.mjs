// m1 kit-data: everything the harness needs from the kit, in one file (kit/harness/DESIGN.md §3).
//
// It reads kit/m1-roost.yaml and kit/m1-scoring.yaml (with yaml 2.9.1), kit/assets/ (manifest.json,
// wind.json and the plain glTF copies of the ground, the props, the bakery among them, and the Gearlings),
// kit/routes/ and kit/roost-core/ (golden/ and roost-core.mjs, to check that both follow the same spec).
// While kit/assets/ or kit/routes/ is missing, it reads fixtures/placeholder/ instead and sets
// placeholder: true; runs made from that are test runs (§2).
//
// Every name, number and route comes from the kit's own words. Each problem is a KitDataError naming the
// YAML path or file it is about; generateKitData() collects them all, so one run lists every problem.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import YAML from 'yaml';
import { defaults, repoRel } from '../lib/paths.mjs';
import { sha256 } from '../lib/util.mjs';
import { byName, findExtra, nodeTree, position, readGltfJson, trs, mul, yaw } from './gltf.mjs';
import { KitDataError, extractNumbers, matchOnce, select, textAt } from './numbers.mjs';

export const FORMAT = 'm1-kit-data/1';
export const ACTIONS = Object.freeze(['move_forward', 'move_back', 'move_left', 'move_right', 'walk', 'jump', 'call_tassel', 'skip_camera_help', 'start']);
export const GROUP_KEYS = Object.freeze({ home: 'home', roof: 'roof', barrel: 'barrel', long_grass: 'long-grass' });
const TIERS = ['top', 'lowest'];
const GOALS = ['roof', 'barrel', 'long-grass', 'roost'];
const VERBS = ['walk', 'run', 'climb', 'auto-mantle', 'climb-down', 'push'];
const ON = ['ground', 'roof', 'trellis'];
const SPEEDS = ['run', 'walk'];
// The bot file's paths (DESIGN.md §3, BotFile): the harness's own names for the bot's walks.
const BOT_PATHS = ['start-roost', 'roost-yard', 'yard-trellis', 'roof-pair', 'roof-trellis', 'trellis-roost', 'roost-barrel', 'barrel-push', 'barrel-roost', 'roost-grass', 'grass-roost', 'edge-grass'];
const EDGE_POINTS_EXTRA = 'm1_edge_points'; // the ground's extras key (DESIGN.md gap 36)

// --- Small helpers ----------------------------------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unique = (xs) => [...new Set(xs)];
const collapse = (s) => String(s).replace(/\s+/g, ' ').trim();
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isV3 = (x) => Array.isArray(x) && x.length === 3 && x.every(isNum);
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

// Ids written as tokens and ranges: "gearling.01 to gearling.10", "perch.01 to perch.05 ..., perch.06 to
// perch.10", "gearling.07, gearling.08 and gearling.10". Keeps the order of the text and the zero padding.
export function expandIds(text, stem) {
  const re = new RegExp(String.raw`(?<![\w.-])${esc(stem)}\.(\d+)(?:\s+to\s+${esc(stem)}\.(\d+))?(?![\w-])`, 'g');
  const out = [];
  for (const m of String(text).matchAll(re)) {
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    for (let i = a; i <= b; i++) out.push(`${stem}.${String(i).padStart(m[1].length, '0')}`);
  }
  return unique(out);
}

// A rotation about +Y as a quaternion: a facing in degrees, from +Z toward +X (test_hook.frame).
function yawQuat(deg) {
  const h = (deg * Math.PI) / 360;
  return [0, Math.sin(h), 0, Math.cos(h)];
}

class Sink {
  constructor() {
    this.errors = [];
    this.warnings = [];
  }
  error(path, message) {
    this.errors.push(new KitDataError(path, message));
  }
  // Runs fn; a KitDataError (or any error) it throws is recorded against path, and fallback is returned.
  try(path, fn, fallback = null) {
    try {
      return fn();
    } catch (err) {
      this.errors.push(err instanceof KitDataError ? err : new KitDataError(path, err.message));
      return fallback;
    }
  }
}

function readSource(abs, sources) {
  const body = readFileSync(abs);
  sources.push({ path: repoRel(abs), sha256: sha256(body) });
  return body;
}

function readJsonSource(abs, sources, sink) {
  return sink.try(repoRel(abs), () => {
    const body = readSource(abs, sources);
    try {
      return JSON.parse(body.toString('utf8'));
    } catch (err) {
      throw new KitDataError(repoRel(abs), `isn't JSON: ${err.message}`);
    }
  });
}

// --- The YAML's words -------------------------------------------------------------------------------

function readIds(doc, sink) {
  const ids = {};
  ids.gearlings = sink.try('gearlings.count', () => {
    const list = expandIds(textAt(doc, 'gearlings.count'), 'gearling');
    if (!list.length) throw new KitDataError('gearlings.count', 'names no gearling.NN ids');
    return list;
  }, []);
  ids.perches = sink.try('roost.perches.what', () => {
    const list = expandIds(textAt(doc, 'roost.perches.what'), 'perch');
    if (!list.length) throw new KitDataError('roost.perches.what', 'names no perch.NN ids');
    return list;
  }, []);
  ids.tally = sink.try('rafi.tally.made_in_code', () => {
    const list = expandIds(textAt(doc, 'rafi.tally.made_in_code'), 'tally');
    if (!list.length) throw new KitDataError('rafi.tally.made_in_code', 'names no tally.NN ids');
    return list;
  }, []);
  ids.groups = {};
  for (const [key, name] of Object.entries(GROUP_KEYS)) {
    const path = `gearlings.who_is_where.${key}`;
    ids.groups[name] = sink.try(path, () => {
      const v = select(doc, path);
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw new KitDataError(path, 'is not a list of ids');
      for (const g of v) if (!ids.gearlings.includes(g)) throw new KitDataError(path, `${g} isn't one of gearlings.count's ids`);
      return v.slice();
    }, []);
  }
  const grouped = Object.values(ids.groups).flat();
  if (ids.gearlings.length && !sameList([...grouped].sort(), [...ids.gearlings].sort())) {
    sink.error('gearlings.who_is_where', `its groups hold ${grouped.length} Gearlings, not each of gearlings.count's ${ids.gearlings.length} once`);
  }
  ids.sounds = sink.try('assets.list.sounds', () => {
    const out = [];
    for (const item of select(doc, 'assets.list.sounds')) {
      const id = String(item.id);
      const what = String(item.what ?? '');
      const numbered = /^(.*)\.(\d+)$/.exec(id);
      let found;
      if (numbered) found = expandIds(what, numbered[1]);
      else {
        const first = id.split('.')[0];
        found = unique([...what.matchAll(new RegExp(String.raw`(?<![\w.-])${esc(first)}(?:\.[a-z0-9-]+)+(?![\w-])`, 'g'))].map((m) => m[0]));
      }
      if (!found.includes(id)) found.unshift(id);
      out.push(...found);
    }
    return unique(out);
  }, []);
  ids.anchors = sink.try('layout.anchors', () => select(doc, 'layout.anchors').map((a) => String(a.id)), []);
  ids.setups = sink.try('test_hook.setups.list', () => select(doc, 'test_hook.setups.list').map((s) => String(s.name)), []);
  ids.routes = sink.try('capture_routes.routes', () => select(doc, 'capture_routes.routes').map((r) => String(r.id)), []);
  ids.event_types = sink.try('test_hook.event_types', () => select(doc, 'test_hook.event_types').map((e) => String(e.type)), []);
  ids.state_fields = sink.try('test_hook.state_fields', () => select(doc, 'test_hook.state_fields').map((f) => String(f.field)), []);
  ids.functions = sink.try('test_hook.functions', () =>
    unique(select(doc, 'test_hook.functions').flatMap((f) => String(f.name).split(/\s+and\s+/).map((s) => s.replace(/\(.*?\)/g, '').trim()))), []);
  ids.switches = sink.try('test_hook.switches', () => select(doc, 'test_hook.switches').map((s) => String(s.switch)), []);
  ids.marks = sink.try('test_hook.marks', () => select(doc, 'test_hook.marks').map((m) => String(m.name)), []);
  ids.gates = sink.try('gates.list', () => select(doc, 'gates.list').map((g) => String(g.id)), []);
  ids.report_fields = sink.try('report.fields', () => select(doc, 'report.fields').map((f) => String(f.field)), []);
  return ids;
}

function readTexts(doc, sink) {
  const t = {};
  t.title = sink.try('start_screen.what', () => matchOnce(doc, 'start_screen.what', String.raw`The page title is "([^"]+)"`)[1]);
  t.start_background = sink.try('start_screen.what', () => matchOnce(doc, 'start_screen.what', String.raw`plain background of (#[0-9a-fA-F]{6})\b`)[1].toLowerCase());
  t.window = sink.try('measurement.window', () => {
    const m = matchOnce(doc, 'measurement.window', String.raw`A page of (\d+) by (\d+) CSS pixels at the main display's pixel ratio \((\d+(?:\.\d+)?),`);
    return { w: Number(m[1]), h: Number(m[2]), dpr: Number(m[3]) };
  });
  return t;
}

// KeyboardEvent.code values for a mapping's words.
function keyCodes(path, text) {
  if (/\bShift\b/.test(text)) return ['ShiftLeft', 'ShiftRight'];
  const named = /\b(Space|Escape|Enter|Tab|Backspace)\b/.exec(text);
  if (named) return [named[1]];
  const letter = /(?<![A-Za-z])([A-Z])(?![A-Za-z])/.exec(text);
  if (letter) return [`Key${letter[1]}`];
  throw new KitDataError(path, `names no key: ${JSON.stringify(text)}`);
}

// inputs (DESIGN.md §3, with the change recorded there under "Changes during build"): keys and pad hold
// the actions that have their own key or button; `any` lists the actions any key or any button does
// ("press any key", "any button"); `stick` the actions on a stick.
function readInputs(doc, ids, hookState, sink) {
  const kbPath = 'player.inputs.mapping.keyboard_and_mouse';
  const padPath = 'player.inputs.mapping.controller';
  const keys = {};
  const pad = {};
  const stick = {};
  const any = { keys: [], pad: [] };
  sink.try(kbPath, () => {
    const kb = select(doc, kbPath);
    const move = String(kb.move ?? '');
    const dirs = [];
    if (/\bW A S D\b/.test(move)) dirs.push(['KeyW', 'KeyS', 'KeyA', 'KeyD']);
    if (/\barrow keys\b/.test(move)) dirs.push(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    if (!dirs.length) throw new KitDataError(`${kbPath}.move`, `names neither W A S D nor the arrow keys: ${JSON.stringify(move)}`);
    ['move_forward', 'move_back', 'move_left', 'move_right'].forEach((a, i) => (keys[a] = dirs.map((d) => d[i])));
    for (const a of ['walk', 'jump', 'call_tassel', 'skip_camera_help', 'start']) {
      const text = String(kb[a] ?? '');
      if (!text) throw new KitDataError(`${kbPath}.${a}`, 'is missing');
      if (/\bany key\b/.test(text)) any.keys.push(a);
      else keys[a] = sink.try(`${kbPath}.${a}`, () => keyCodes(`${kbPath}.${a}`, text), []);
    }
  });
  sink.try(padPath, () => {
    const c = select(doc, padPath);
    if (!/standard gamepad mapping/.test(String(c.mapping ?? ''))) throw new KitDataError(`${padPath}.mapping`, 'is not the standard gamepad mapping');
    const move = String(c.move ?? '');
    const m = /^(left|right) stick\b/.exec(move);
    if (!m) throw new KitDataError(`${padPath}.move`, `names no stick: ${JSON.stringify(move)}`);
    for (const a of ['move_forward', 'move_back', 'move_left', 'move_right']) stick[a] = m[1];
    for (const a of ['jump', 'call_tassel', 'skip_camera_help', 'start']) {
      const text = String(c[a] ?? '');
      if (/\bany button\b/.test(text)) any.pad.push(a);
      else {
        const b = /\(button (\d+)\)/.exec(text);
        if (!b) throw new KitDataError(`${padPath}.${a}`, `names no button: ${JSON.stringify(text)}`);
        pad[a] = Number(b[1]);
      }
    }
  });
  const touch = sink.try('test_hook.state_fields[touch_targets].shape', () => {
    const shape = String(hookState.touch_targets ?? '');
    const m = /does:\s*([^;]+);/.exec(shape);
    if (!m) throw new KitDataError('test_hook.state_fields[touch_targets].shape', 'has no does: field');
    return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  }, []);
  for (const a of [...Object.keys(keys), ...any.keys, ...Object.keys(pad), ...any.pad, ...touch]) {
    if (!ACTIONS.includes(a)) sink.error('player.inputs.mapping', `action ${a} isn't one the harness knows (${ACTIONS.join(', ')})`);
  }
  return { keys, pad, any, stick, touch };
}

function readRoutes(doc, ids, sink) {
  const routes = {};
  for (const r of sink.try('capture_routes.routes', () => select(doc, 'capture_routes.routes'), [])) {
    const path = `capture_routes.routes[${r.id}]`;
    const tiers = String(r.tier ?? '').split(/\s+and\s+/).map((s) => s.trim());
    if (!tiers.length || !tiers.every((x) => TIERS.includes(x))) sink.error(`${path}.tier`, `"${r.tier}" isn't top, lowest or "top and lowest"`);
    const setups = String(r.setup ?? '').split(/\s*,\s*then\s+/).map((s) => s.trim());
    for (const s of setups) if (!ids.setups.includes(s)) sink.error(`${path}.setup`, `${s} isn't a setup in test_hook.setups.list`);
    routes[r.id] = { kind: String(r.kind ?? ''), tiers, seconds: isNum(r.seconds) ? r.seconds : null, setups };
  }
  return routes;
}

// Each setup's roost: whether it counts as reached, and its followers in follow order. Help offers are off in
// every setup since 1.0.0 (roost_core.interface[createRoost]; M2), so setups carry no offers.
function readSetups(doc, ids, sink) {
  const every = 'test_hook.setups.every_setup_but_start';
  const reachedAll = sink.try(every, () => Boolean(matchOnce(doc, every, String.raw`The roost counts as reached`)));
  const first = ids.setups[0];
  const out = {};
  const texts = new Map(sink.try('test_hook.setups.list', () => select(doc, 'test_hook.setups.list').map((s) => [String(s.name), String(s.what ?? '')]), []));
  const followersOf = (name, seen = new Set()) => {
    if (seen.has(name)) throw new KitDataError(`test_hook.setups.list[${name}]`, 'refers to itself');
    seen.add(name);
    const what = texts.get(name) ?? '';
    const as = /^as ([a-z][a-z-]*)\b/.exec(what);
    const own = expandIds(what, 'gearling');
    if (as && ids.setups.includes(as[1])) return unique([...followersOf(as[1], seen), ...own]);
    return own;
  };
  for (const name of ids.setups) {
    const isStart = name === first;
    out[name] = {
      reached: !isStart && reachedAll === true,
      followers: sink.try(`test_hook.setups.list[${name}]`, () => followersOf(name), []),
    };
  }
  if (first !== 'start') sink.error('test_hook.setups.list', `the first setup is ${first}, not start (every_setup_but_start is read against it)`);
  return out;
}

function readHook(doc, sink) {
  const state = {};
  const events = {};
  for (const f of sink.try('test_hook.state_fields', () => select(doc, 'test_hook.state_fields'), [])) {
    if (typeof f.shape !== 'string') sink.error(`test_hook.state_fields[${f.field}].shape`, 'is missing');
    state[f.field] = String(f.shape ?? '');
  }
  for (const e of sink.try('test_hook.event_types', () => select(doc, 'test_hook.event_types'), [])) {
    events[e.type] = e.fields === undefined || e.fields === null ? null : String(e.fields);
  }
  return { state, events };
}

// The harness's own copy of §4 (kitdata/hook-shapes.json) against the kit's shapes, white space collapsed.
export function compareHookShapes(hook, mine, sink) {
  for (const [kind, label, path] of [['state', 'state field', 'test_hook.state_fields'], ['events', 'event type', 'test_hook.event_types']]) {
    const kit = hook[kind] ?? {};
    const own = mine[kind] ?? {};
    for (const k of Object.keys(kit)) {
      if (!(k in own)) sink.error(`${path}[${k}]`, `${label} ${k} isn't in kitdata/hook-shapes.json (the harness wasn't written for it)`);
      else if ((kit[k] === null) !== (own[k] === null) || (kit[k] !== null && collapse(kit[k]) !== collapse(own[k]))) {
        sink.error(`${path}[${k}]`, `${label} ${k} is ${JSON.stringify(kit[k])} in the kit but ${JSON.stringify(own[k])} in kitdata/hook-shapes.json`);
      }
    }
    for (const k of Object.keys(own)) if (!(k in kit)) sink.error(`${path}[${k}]`, `${label} ${k} is in kitdata/hook-shapes.json but no longer in the kit`);
  }
}

// The capsules (kitdata/shapes.json) against assets.details.sizes, where the kit gives a height.
const SIZE_CHECKS = [
  ['player', 'h', String.raw`The Skywright (\d+(?:\.\d+)?) m tall`],
  ['rafi', 'h', String.raw`\band Rafi (\d+(?:\.\d+)?) m\b`],
];

function readShapes(doc, shapesFile, sink) {
  const out = {};
  for (const body of ['tassel', 'rafi', 'player']) {
    const c = shapesFile?.[body];
    if (!c || !isNum(c.r) || !isNum(c.h) || !['feet', 'centre'].includes(c.base)) {
      sink.error('kit/harness/node/kitdata/shapes.json', `${body} needs { r, h, base: 'feet' | 'centre' }`);
      continue;
    }
    out[body] = { r: c.r, h: c.h, base: c.base };
  }
  for (const [body, key, re] of SIZE_CHECKS) {
    sink.try('assets.details.sizes', () => {
      const v = Number(matchOnce(doc, 'assets.details.sizes', re)[1]);
      if (out[body] && out[body][key] !== v) {
        throw new KitDataError('assets.details.sizes', `gives ${body} ${v} m, but kitdata/shapes.json has ${out[body][key]} m`);
      }
    });
  }
  return out;
}

// roost-core.mjs (the kit's own code, an ES module with no imports) must follow the same spec as the YAML:
// its version, ids and groups, its setups (each one's reached roost and followers, and the offers that
// roost_core.interface[createRoost] gives for the start and every setup) and the timings the number table
// shares with it.
async function checkRoostCore(roostCoreDir, doc, ids, setups, n, sources, sink) {
  const abs = join(roostCoreDir, 'roost-core.mjs');
  const where = repoRel(abs);
  if (!existsSync(abs)) {
    sink.error(where, 'is missing');
    return;
  }
  readSource(abs, sources);
  let rc;
  try {
    rc = await import(`${pathToFileURL(abs).href}?sha=${sha256(readFileSync(abs)).slice(0, 16)}`);
  } catch (err) {
    sink.error(where, `can't be loaded: ${err.message}`);
    return;
  }
  if (rc.spec !== doc.version) sink.error(where, `follows spec ${rc.spec}, but kit/m1-roost.yaml is ${doc.version}`);
  const I = rc.IDS ?? {};
  for (const k of ['gearlings', 'perches']) if (!sameList(I[k], ids[k])) sink.error(where, `IDS.${k} differs from the YAML's ${k}`);
  for (const g of Object.keys(ids.groups)) if (!sameList(I.groups?.[g], ids.groups[g])) sink.error(where, `IDS.groups['${g}'] differs from gearlings.who_is_where`);
  const S = rc.SETUPS ?? {};
  if (!sameList(Object.keys(S), ids.setups)) sink.error(where, `SETUPS names ${Object.keys(S).join(', ')}, not the YAML's setups`);
  const offersPath = 'roost_core.interface[createRoost].what';
  const offers = sink.try(offersPath, () => matchOnce(doc, offersPath, String.raw`offers is (false|true) at the start and in every setup`)[1] === 'true');
  for (const [name, s] of Object.entries(setups)) {
    const r = S[name];
    if (!r) continue;
    const calls = Array.isArray(r.calls) ? r.calls : [];
    const reached = calls.some((c) => c[0] === 'reachRoost');
    const followers = calls.filter((c) => c[0] === 'follow').map((c) => c[1]);
    if (offers !== null && Object.hasOwn(r, 'offers') && r.offers !== offers) sink.error(`test_hook.setups.list[${name}]`, `roost-core's SETUPS has offers ${r.offers}, but ${offersPath} gives offers ${offers} in every setup`);
    if (reached !== s.reached) sink.error(`test_hook.setups.list[${name}]`, `reached ${s.reached} here, but roost-core's SETUPS ${reached ? 'calls' : "doesn't call"} reachRoost`);
    if (!sameList(followers, s.followers)) sink.error(`test_hook.setups.list[${name}]`, `followers ${s.followers.join(', ') || 'none'} here, but roost-core's SETUPS follows ${followers.join(', ') || 'none'}`);
  }
  for (const [k, v] of Object.entries(rc.TIMINGS ?? {})) {
    if (k in n && n[k] !== v) sink.error(where, `TIMINGS.${k} is ${v}, but the YAML gives ${n[k]}`);
  }
}

function readGolden(roostCoreDir, sources, sink) {
  const dir = join(roostCoreDir, 'golden');
  if (!existsSync(dir)) {
    sink.error(repoRel(dir), 'is missing');
    return [];
  }
  const out = [];
  for (const name of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const abs = join(dir, name);
    const g = readJsonSource(abs, sources, sink);
    if (g && g.format !== 'm1-roost-golden/1') sink.error(repoRel(abs), `format is ${JSON.stringify(g.format)}, not m1-roost-golden/1`);
    out.push(repoRel(abs));
  }
  if (!out.length) sink.error(repoRel(dir), 'holds no golden files');
  return out;
}

// --- The world: the ground's named nodes and the props it places ------------------------------------
// world = { ground: { id, file, sha256, nodes: Map(name → matrix), json }, props: Map(id → { file, nodes }) }

function placeholderWorld(dir, sources, sink) {
  const abs = join(dir, 'anchors.json');
  if (!existsSync(abs)) {
    sink.error(repoRel(abs), 'is missing (the placeholder ground)');
    return null;
  }
  const body = readSource(abs, sources);
  const doc = sink.try(repoRel(abs), () => JSON.parse(body.toString('utf8')));
  if (!doc) return null;
  if (doc.format !== 'm1-placeholder-nodes/1') sink.error(repoRel(abs), `format is ${JSON.stringify(doc.format)}, not m1-placeholder-nodes/1`);
  // p and yaw are in the table's own frame; parent, when given, names the node it hangs under, as in the
  // real file, so a part that turns with another (the door's collision shape with the door) is known.
  const table = (obj, where) => {
    const nodes = new Map();
    const parents = new Map();
    for (const [name, v] of Object.entries(obj ?? {})) {
      if (!v || !isV3(v.p) || !isNum(v.yaw)) {
        sink.error(`${repoRel(abs)}: ${where}.${name}`, 'needs { p: [x, y, z], yaw }');
        continue;
      }
      nodes.set(name, trs(v.p, yawQuat(v.yaw)));
      parents.set(name, v.parent ?? null);
    }
    for (const [name, parent] of parents) {
      if (parent !== null && (typeof parent !== 'string' || parent === name || !nodes.has(parent))) {
        sink.error(`${repoRel(abs)}: ${where}.${name}`, `parent ${JSON.stringify(parent)} isn't another node of ${where}`);
        parents.set(name, null);
      }
    }
    return { nodes, parents };
  };
  const props = new Map();
  for (const [id, nodes] of Object.entries(doc.props ?? {})) props.set(id, { id, file: repoRel(abs), ...table(nodes, `props.${id}`) });
  const edgeAbs = join(dir, 'edge-points.json');
  let edge = [];
  if (!existsSync(edgeAbs)) sink.error(repoRel(edgeAbs), 'is missing (the placeholder edge points)');
  else {
    const e = readJsonSource(edgeAbs, sources, sink);
    if (e && e.format !== 'm1-placeholder-edge-points/1') sink.error(repoRel(edgeAbs), `format is ${JSON.stringify(e.format)}, not m1-placeholder-edge-points/1`);
    edge = e?.points ?? [];
  }
  return {
    placeholder: true,
    ground: { id: doc.ground?.id ?? 'haven-ground', file: repoRel(abs), sha256: sha256(body), ...table(doc.ground?.nodes, 'ground.nodes') },
    props,
    edge,
    edgeWhere: repoRel(edgeAbs),
    gearlings: new Map(),
  };
}

function modelEntry(manifest, id) {
  return (manifest?.files ?? []).find((f) => f && f.id === id && f.kind === 'model') ?? null;
}

function loadModel(assetsDir, manifest, id, sources, sink) {
  const e = modelEntry(manifest, id);
  const where = `kit/assets/manifest.json: ${id}`;
  if (!e) {
    sink.error(where, 'has no model entry');
    return null;
  }
  const rel = e.plain?.path;
  if (typeof rel !== 'string' || !rel) {
    sink.error(where, 'has no plain copy (plain.path)');
    return null;
  }
  const abs = resolve(assetsDir, ...rel.split('/'));
  if (!existsSync(abs)) {
    sink.error(repoRel(abs), `is missing (the plain copy of ${id})`);
    return null;
  }
  const body = readSource(abs, sources);
  return sink.try(repoRel(abs), () => {
    const json = readGltfJson(abs);
    const tree = nodeTree(json);
    const nodes = new Map();
    const parents = new Map(); // each named node's nearest named ancestor, or null
    for (const [name, nd] of byName(tree)) {
      nodes.set(name, nd.world);
      let up = nd.parent;
      while (up !== null && !tree[up].name) up = tree[up].parent;
      parents.set(name, up === null ? null : tree[up].name);
    }
    return { id, file: repoRel(abs), sha256: sha256(body), nodes, parents, json };
  });
}

function realWorld(assetsDir, manifest, ids, sources, sink) {
  const ground = loadModel(assetsDir, manifest, 'haven-ground', sources, sink);
  if (!ground) return null;
  const props = new Map();
  const wanted = new Set(['roost-frame', 'chalk-board', 'perch']);
  for (const name of ground.nodes.keys()) if (name.startsWith('place.')) wanted.add(name.slice('place.'.length));
  for (const id of [...wanted].sort()) {
    const m = loadModel(assetsDir, manifest, id, sources, sink);
    if (m) props.set(id, m);
  }
  const gearlings = new Map();
  for (const g of ids.gearlings) {
    const m = loadModel(assetsDir, manifest, g, sources, sink);
    if (m) gearlings.set(g, m);
  }
  const edge = findExtra(ground.json, EDGE_POINTS_EXTRA);
  return { placeholder: false, ground, props, edge: edge ?? null, edgeWhere: `${ground.file} (extras ${EDGE_POINTS_EXTRA})`, gearlings };
}

// The bakery's and the barrel's asset ids (layout.placing: place.bakery, place.barrel): the parts that move in
// play are the barrel and the bakery's door leaf (DESIGN.md §3, colliders).
const BAKERY = 'bakery';
const BARREL = 'barrel';
const MARKED = 'assets.details.marked_nodes';

// Whether a node is the door leaf or hangs under it (its shape turns with the door: assets.details.collisions).
function underNode(prop, name, top) {
  const seen = new Set();
  for (let n = name; n !== null && n !== undefined && !seen.has(n); n = prop.parents?.get(n) ?? null) {
    if (n === top) return true;
    seen.add(n);
  }
  return false;
}

// The bakery's marked nodes, placed by place.bakery (piece.walk_in; assets.details.marked_nodes): the corners of
// its walkable roof part, and its door leaf with the door's own collision shape at or under it.
function bakeryParts(world, doc, doorNode, sink) {
  const g = world.ground;
  const bakery = world.props.get(BAKERY);
  const place = g.nodes.get(`place.${BAKERY}`);
  if (!bakery || !place) {
    sink.error('piece.walk_in', `needs the ${BAKERY} and place.${BAKERY} in the ground (${g.file})`);
    return null;
  }
  const corners = sink.try(MARKED, () => {
    const list = expandIds(textAt(doc, MARKED), 'roof.corner');
    if (list.length < 3) throw new KitDataError(MARKED, `names ${list.length} roof.corner.N nodes, not the corners of the roof's walkable part`);
    return list;
  }, []);
  const roof_corners = [];
  for (const c of corners) {
    const m = bakery.nodes.get(c);
    if (!m) sink.error(MARKED, `${c} isn't a node in ${bakery.file}`);
    else roof_corners.push(position(mul(place, m)));
  }
  let door = null;
  if (doorNode) {
    const m = bakery.nodes.get(doorNode);
    if (!m) sink.error(MARKED, `the door leaf, ${doorNode}, isn't a node in ${bakery.file}`);
    else {
      const w = mul(place, m);
      door = { node: doorNode, p: position(w), yaw: yaw(w) };
      const own = [...bakery.nodes.keys()].filter((x) => x.endsWith('.collision') && underNode(bakery, x, doorNode));
      if (!own.length) sink.error('assets.details.collisions', `${bakery.file} has no .collision node at or under the door leaf (${doorNode}), so the door's shape doesn't turn with it`);
    }
  }
  return { gltf: bakery.file, roof_corners, door };
}

function worldParts(world, doc, ids, sink) {
  const out = { anchors: {}, perch_spots: [], edge_points: [], colliders: [], bakery: null, gearlings: {}, nodeNames: new Set(), propNodes: new Map() };
  if (!world) return out;
  const g = world.ground;
  for (const name of g.nodes.keys()) out.nodeNames.add(name);
  for (const [id, p] of world.props) {
    out.propNodes.set(id, new Set(p.nodes.keys()));
    for (const name of p.nodes.keys()) out.nodeNames.add(name);
  }
  // Anchors: every anchor.* node in the ground; each the YAML names must be there.
  for (const [name, m] of [...g.nodes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (name.startsWith('anchor.')) out.anchors[name] = { p: position(m), yaw: yaw(m) };
  }
  for (const id of ids.anchors) if (!(id in out.anchors)) sink.error(`layout.anchors[${id}]`, `isn't a node in the ground (${g.file})`);
  for (const id of Object.keys(out.anchors)) {
    if (!ids.anchors.includes(id) && !/^anchor\.far\.\d+$/.test(id)) sink.warnings.push(`${g.file}: ${id} isn't an anchor kit/m1-roost.yaml names (layout.anchors)`);
  }
  // Perch spots: roost-frame's perch-spot nodes, placed by place.roost-frame.
  const spotNames = sink.try('roost.perches.spots', () => expandIds(textAt(doc, 'roost.perches.spots'), 'perch-spot'), []);
  const frame = world.props.get('roost-frame');
  const place = g.nodes.get('place.roost-frame');
  if (!frame || !place) sink.error('roost.perches.spots', `needs the roost frame and place.roost-frame in the ground (${g.file})`);
  else {
    for (const s of spotNames) {
      const m = frame.nodes.get(s);
      if (!m) sink.error('roost.perches.spots', `${s} isn't a node in ${frame.file}`);
      else out.perch_spots.push(position(mul(place, m)));
    }
  }
  if (ids.perches.length && spotNames.length !== ids.perches.length) sink.error('roost.perches.spots', `names ${spotNames.length} spots for ${ids.perches.length} perches`);
  // Edge points.
  if (!Array.isArray(world.edge) || !world.edge.length || !world.edge.every(isV3)) sink.error(world.edgeWhere, 'needs a non-empty list of [x, y, z] edge points');
  else out.edge_points = world.edge.map((p) => p.slice());
  // Colliders: every *.collision node, with the node that places it and whether it moves in play: the
  // barrel's, and the bakery door's own shape, which turns with the door (assets.details.collisions). The
  // measures and G10's ray caster leave both out (gates.list[G10-feel].check; kit/m1-scoring.yaml,
  // feel.measures). From the placeholder they are names with no geometry behind them.
  const doorNode = sink.try(MARKED, () => matchOnce(doc, MARKED, String.raw`its door leaf is a node of its own \(([a-z][a-z0-9.-]*)\)`)[1]);
  const movesOf = (id, p, name) => (id === BARREL ? 'barrel' : id === BAKERY && doorNode && underNode(p, name, doorNode) ? 'door' : null);
  for (const name of g.nodes.keys()) if (name.endsWith('.collision')) out.colliders.push({ gltf: g.file, node: name, place: null, moves: null });
  for (const [id, p] of world.props) {
    for (const name of p.nodes.keys()) {
      if (!name.endsWith('.collision')) continue;
      const moves = movesOf(id, p, name);
      if (id === 'perch') for (const s of spotNames) out.colliders.push({ gltf: p.file, node: name, place: s, moves });
      else out.colliders.push({ gltf: p.file, node: name, place: `place.${id}`, moves });
    }
  }
  out.bakery = bakeryParts(world, doc, doorNode, sink);
  // The chalk board's areas: kit data no longer carries them (nothing reads them since 1.0.0, M7), but the kit
  // still names them, so they must be there.
  const board = world.props.get('chalk-board');
  if (!board) sink.error(MARKED, 'needs the chalk board');
  else for (const node of ['tally-area', 'number-area']) if (!board.nodes.has(node)) sink.error(MARKED, `${node} isn't a node in ${board.file}`);
  if (world.placeholder) return out; // no Gearling files behind the placeholder
  // Each Gearling's own collision node.
  for (const [gid, m] of world.gearlings) {
    if (!m.nodes.has(gid)) sink.error(`assets.details.gearling_parts`, `${m.file} has no root node named ${gid}`);
    const cols = [...m.nodes.keys()].filter((x) => x.endsWith('.collision'));
    if (cols.length !== 1) sink.error('assets.details.gearling_parts', `${m.file} has ${cols.length} .collision nodes, not 1`);
    else out.gearlings[gid] = { gltf: m.file, node: cols[0] };
  }
  return out;
}

// --- Sounds -----------------------------------------------------------------------------------------

function readSounds(manifest, manifestWhere, baseDir, ids, sink) {
  const sound_ms = {};
  const sound_files = {};
  for (const e of manifest?.files ?? []) {
    if (!e || e.kind !== 'sound') continue;
    if (!isNum(e.duration_s) || typeof e.path !== 'string') {
      sink.error(manifestWhere, `sound ${e.id} needs path and duration_s`);
      continue;
    }
    sound_ms[e.id] = Math.round(e.duration_s * 1000);
    sound_files[e.id] = repoRel(resolve(baseDir, ...e.path.split('/')));
  }
  for (const id of ids.sounds) if (!(id in sound_ms)) sink.error(manifestWhere, `has no sound ${id} (assets.list.sounds)`);
  return { sound_ms, sound_files };
}

// --- Route files ------------------------------------------------------------------------------------

function checkCamSamples(where, samples, sink) {
  if (!Array.isArray(samples)) return sink.error(where, 'needs a list of camera samples');
  samples.forEach((s, i) => {
    if (!s || !isNum(s.t_ms) || !isV3(s.position) || !isV3(s.target) || !isNum(s.fov)) sink.error(`${where}[${i}]`, 'needs { t_ms, position, target, fov }');
  });
}

function checkBotPath(where, p, sink) {
  if (!p || !Array.isArray(p.points) || !p.points.length || !p.points.every(isV3)) sink.error(where, 'needs points: a non-empty list of [x, y, z]');
  if (!ON.includes(p?.on)) sink.error(where, `on must be ${ON.join(', ')}`);
  if (!SPEEDS.includes(p?.speed)) sink.error(where, `speed must be ${SPEEDS.join(' or ')}`);
}

function checkGroundSha(where, file, ground, sink) {
  if (!ground) return;
  if (file.ground_sha256 !== ground.sha256) {
    sink.error(where, `ground_sha256 is ${JSON.stringify(file.ground_sha256)}, but the ground (${ground.file}) is ${ground.sha256}`);
  }
}

export function checkRouteFile(where, file, id, ctx, sink) {
  if (file.format !== 'm1-route/1') return sink.error(where, `format is ${JSON.stringify(file.format)}, not m1-route/1`);
  if (file.route !== id) sink.error(where, `route is ${JSON.stringify(file.route)}, not ${id}`);
  checkGroundSha(where, file, ctx.ground, sink);
  const tiers = ctx.routes[id]?.tiers ?? TIERS;
  if (!Array.isArray(file.parts) || !file.parts.length) return sink.error(where, 'needs parts');
  const stills = new Set();
  const moments = new Set();
  file.parts.forEach((p, i) => {
    const w = `${where}: parts[${i}]`;
    if (!ctx.setups.includes(p?.setup)) sink.error(w, `setup ${JSON.stringify(p?.setup)} isn't in test_hook.setups.list`);
    if (!tiers.includes(p?.tier)) sink.error(w, `tier ${JSON.stringify(p?.tier)} isn't one of ${tiers.join(', ')}`);
    if (p?.ms !== null && !(isNum(p?.ms) && p.ms >= 0)) sink.error(w, 'ms must be a number or null');
    if (p?.camera !== null) {
      if (!p?.camera || typeof p.camera !== 'object') sink.error(w, 'camera must be { samples, auto } or null');
      else {
        checkCamSamples(`${w}.camera.samples`, p.camera.samples, sink);
        if (!Array.isArray(p.camera.auto) || !p.camera.auto.every((x) => Array.isArray(x) && x.length === 2 && x.every(isNum))) sink.error(`${w}.camera.auto`, 'needs a list of [from_ms, to_ms]');
      }
    }
    if (!Array.isArray(p?.walk)) sink.error(w, 'walk must be a list');
    else p.walk.forEach((x, j) => { if (!isNum(x?.at_ms) || !Array.isArray(x?.points) || !x.points.every(isV3) || !isNum(x?.speed)) sink.error(`${w}.walk[${j}]`, 'needs { at_ms, points, speed }'); });
    if (!Array.isArray(p?.inputs)) sink.error(w, 'inputs must be a list');
    else p.inputs.forEach((x, j) => { if (!isNum(x?.at_ms) || !(ACTIONS.includes(x?.action) || x?.action === 'tap')) sink.error(`${w}.inputs[${j}]`, `needs at_ms and an action (${ACTIONS.join(', ')} or tap)`); });
    if (p?.bot !== null && typeof p?.bot !== 'string') sink.error(w, 'bot must be a plan or null');
    if (p?.stills === 'r3-events') stills.add('*');
    else if (!Array.isArray(p?.stills)) sink.error(w, "stills must be a list or 'r3-events'");
    else p.stills.forEach((s, j) => { if (typeof s?.name !== 'string' || !isNum(s?.at_ms)) sink.error(`${w}.stills[${j}]`, 'needs { name, at_ms }'); else stills.add(s.name); });
    // moments: the frames the critics get cut from the capture (R10's for K27), in the part's own time
    if (p?.moments !== undefined) {
      if (!Array.isArray(p.moments)) sink.error(w, 'moments must be a list');
      else p.moments.forEach((m, j) => {
        const mw = `${w}.moments[${j}]`;
        if (typeof m?.name !== 'string' || !m.name || !isNum(m?.at_ms) || m.at_ms < 0) sink.error(mw, 'needs { name, at_ms } with at_ms 0 or more');
        else if (moments.has(m.name)) sink.error(mw, `moment ${m.name} is named twice in the file`);
        else {
          moments.add(m.name);
          if (isNum(p.ms) && m.at_ms > p.ms) sink.error(mw, `at_ms ${m.at_ms} is after the part's ${p.ms} ms`);
        }
      });
    }
    if (!Array.isArray(p?.crops)) sink.error(w, 'crops must be a list');
    else p.crops.forEach((c, j) => {
      const cw = `${w}.crops[${j}]`;
      if (typeof c?.name !== 'string' || typeof c?.still !== 'string') sink.error(cw, 'needs name and still');
      if (c?.anchor !== undefined && !ctx.nodeNames.has(c.anchor)) sink.error(cw, `anchor ${JSON.stringify(c.anchor)} isn't a node in the ground or prop files`);
      if (c?.body !== undefined && !ctx.bodies.includes(c.body)) sink.error(cw, `body ${JSON.stringify(c.body)} isn't tassel, rafi or a Gearling`);
      if (c?.rect !== undefined && !(Array.isArray(c.rect) && c.rect.length === 4 && c.rect.every(isNum))) sink.error(cw, 'rect must be [x, y, w, h]');
    });
  });
  for (const p of file.parts) for (const c of Array.isArray(p?.crops) ? p.crops : []) {
    if (c?.still !== '*' && !stills.has(c?.still) && !stills.has('*')) sink.error(where, `crop ${c?.name} names still ${JSON.stringify(c?.still)}, which no part takes`);
  }
  if (ctx.momentRoutes?.includes(id) && !moments.size) {
    sink.error(where, `needs moments: the frames K27's critics get from this route (capture_routes.routes[${id}].shows; kit/m1-scoring.yaml, feel.checklist.items[K27-bakery-light])`);
  }
  if (!Array.isArray(file.critic_stills) || !file.critic_stills.every((s) => typeof s === 'string')) sink.error(where, 'critic_stills must be a list of still names');
  else for (const s of file.critic_stills) if (!stills.has(s) && !stills.has('*')) sink.error(where, `critic still ${s} isn't a still the file takes`);
  if (!file.expected || typeof file.expected !== 'object') sink.error(where, 'expected must be an object');
  else if (file.expected.ask_way_goal !== undefined && !GOALS.includes(file.expected.ask_way_goal)) sink.error(where, `expected.ask_way_goal must be ${GOALS.join(', ')}`);
}

export function checkBotFile(where, file, ctx, sink) {
  if (file.format !== 'm1-bot/1') return sink.error(where, `format is ${JSON.stringify(file.format)}, not m1-bot/1`);
  checkGroundSha(where, file, ctx.ground, sink);
  for (const k of BOT_PATHS) if (!file.paths?.[k]) sink.error(where, `paths has no ${k}`);
  for (const [k, p] of Object.entries(file.paths ?? {})) checkBotPath(`${where}: paths.${k}`, p, sink);
  for (const kind of ['coyote', 'buffer']) {
    const list = file.jumps?.[kind];
    if (!Array.isArray(list)) sink.error(where, `jumps.${kind} must be a list`);
    else list.forEach((j, i) => { if (typeof j?.id !== 'string' || !isV3(j?.from) || !isV3(j?.dir)) sink.error(`${where}: jumps.${kind}[${i}]`, 'needs { id, from, dir }'); });
  }
  if (!Array.isArray(file.k14_spots)) sink.error(where, 'k14_spots must be a list');
  else file.k14_spots.forEach((s, i) => {
    if (typeof s?.id !== 'string' || !isV3(s?.at) || !GOALS.includes(s?.goal) || !Array.isArray(s?.path) || !s.path.every(isV3)) sink.error(`${where}: k14_spots[${i}]`, `needs { id, at, goal (${GOALS.join(', ')}), path }`);
  });
}

export function checkG14File(where, file, ctx, sink) {
  if (file.format !== 'm1-g14/1') return sink.error(where, `format is ${JSON.stringify(file.format)}, not m1-g14/1`);
  checkGroundSha(where, file, ctx.ground, sink);
  if (!Array.isArray(file.solids) || !file.solids.length) sink.error(where, 'needs solids');
  else file.solids.forEach((s, i) => {
    const w = `${where}: solids[${i}]`;
    if (typeof s?.id !== 'string') sink.error(w, 'needs an id');
    if (typeof s?.node !== 'string' || !s.node.endsWith('.collision')) sink.error(w, 'node must be a .collision node');
    if (s?.place === 'ground') {
      if (!ctx.groundNodes.has(s.node)) sink.error(w, `node ${JSON.stringify(s.node)} isn't a node in the ground file`);
    } else if (typeof s?.place === 'string' && s.place.startsWith('place.')) {
      const prop = s.place.slice('place.'.length);
      if (!ctx.groundNodes.has(s.place)) sink.error(w, `place ${JSON.stringify(s.place)} isn't a node in the ground file`);
      else if (!ctx.propNodes.get(prop)?.has(s.node)) sink.error(w, `node ${JSON.stringify(s.node)} isn't a node in ${prop}'s file`);
    } else sink.error(w, "place must be a place.* node or 'ground'");
    if (!Array.isArray(s?.walks) || !s.walks.length) sink.error(w, 'needs walks');
    else s.walks.forEach((x, j) => {
      const ww = `${w}.walks[${j}]`;
      if (!ctx.setups.includes(x?.setup)) sink.error(ww, `setup ${JSON.stringify(x?.setup)} isn't in test_hook.setups.list`);
      if (!Array.isArray(x?.points) || !x.points.length || !x.points.every(isV3)) sink.error(ww, 'needs points');
      if (!isV3(x?.beyond)) sink.error(ww, 'needs beyond: [x, y, z]');
    });
  });
  if (!Array.isArray(file.spots) || !file.spots.length) sink.error(where, 'needs spots');
  else file.spots.forEach((s, i) => {
    const w = `${where}: spots[${i}]`;
    if (typeof s?.id !== 'string' || !isV3(s?.at)) sink.error(w, 'needs { id, at }');
    for (const dev of ['keys', 'pad', 'touch']) {
      const v = s?.verbs?.[dev];
      if (!Array.isArray(v) || !v.length || !v.every((x) => VERBS.includes(x))) sink.error(`${w}.verbs.${dev}`, `needs a list of ${VERBS.join(', ')}`);
    }
    for (const k of ['there', 'back']) {
      if (!Array.isArray(s?.[k]) || !s[k].length) sink.error(`${w}.${k}`, 'needs bot paths');
      else s[k].forEach((p, j) => checkBotPath(`${w}.${k}[${j}]`, p, sink));
    }
  });
}

function readRouteFiles(routesDir, botPath, placeholder, ctx, ids, sources, sink, missing) {
  const route_files = {};
  const pending = [];
  const need = (abs, what) => {
    if (existsSync(abs)) return true;
    if (placeholder) pending.push(repoRel(abs));
    else sink.error(repoRel(abs), `is missing (${what})`);
    missing.push(repoRel(abs));
    return false;
  };
  for (const id of ids.routes) {
    const abs = join(routesDir, `${id}.json`);
    if (!need(abs, `capture_routes.routes[${id}]`)) continue;
    const f = readJsonSource(abs, sources, sink);
    if (f) checkRouteFile(repoRel(abs), f, id, ctx, sink);
    route_files[id] = repoRel(abs);
  }
  // the movement measure's spots and solids (kit/m1-scoring.yaml, feel.measures.list[G14-movement])
  const g14 = join(routesDir, 'g14.json');
  if (need(g14, 'the spots and solids of kit/m1-scoring.yaml feel.measures.list[G14-movement]')) {
    const f = readJsonSource(g14, sources, sink);
    if (f) checkG14File(repoRel(g14), f, ctx, sink);
    route_files.g14 = repoRel(g14);
  }
  const names = existsSync(routesDir) ? readdirSync(routesDir).filter((x) => x.endsWith('.json')).sort() : [];
  for (const name of names) {
    const id = name.slice(0, -'.json'.length);
    if (!ids.routes.includes(id) && id !== 'g14' && id !== 'bot') sink.warnings.push(`${repoRel(join(routesDir, name))} isn't a file the harness reads`);
  }
  if (need(botPath, 'the bot file')) {
    const f = readJsonSource(botPath, sources, sink);
    if (f) checkBotFile(repoRel(botPath), f, ctx, sink);
  }
  return { route_files, bot_file: repoRel(botPath), pending };
}

// --- All of it --------------------------------------------------------------------------------------

// The scoring sheet beside the spec, unless opts.scoring names another.
export const defaultScoring = (yamlPath) => join(dirname(yamlPath), 'm1-scoring.yaml');

// opts: { yaml, scoring, assets, routes, roostCore, placeholderDir, hookShapes, shapes, allowPlaceholder (true) }.
// Returns { data, errors: KitDataError[], warnings: string[], placeholder, pending: string[], ground }.
export async function generateKitData(opts = {}) {
  const d = defaults();
  const yamlPath = resolve(opts.yaml ?? d.yaml);
  const scoringPath = resolve(opts.scoring ?? defaultScoring(yamlPath));
  const assetsDir = resolve(opts.assets ?? d.assets);
  const kitRoutesDir = resolve(opts.routes ?? d.routes);
  const roostCoreDir = resolve(opts.roostCore ?? d.roostCore);
  const placeholderDir = resolve(opts.placeholderDir ?? d.placeholder);
  const hookShapesPath = resolve(opts.hookShapes ?? new URL('./hook-shapes.json', import.meta.url).pathname);
  const shapesPath = resolve(opts.shapes ?? new URL('./shapes.json', import.meta.url).pathname);
  const allowPlaceholder = opts.allowPlaceholder !== false;
  const sink = new Sink();
  const sources = [];
  const missing = [];

  // The YAML.
  if (!existsSync(yamlPath)) throw new KitDataError(repoRel(yamlPath), 'is missing');
  const yamlText = readSource(yamlPath, sources).toString('utf8');
  let doc;
  try {
    doc = YAML.parse(yamlText, { prettyErrors: true, uniqueKeys: true });
  } catch (err) {
    throw new KitDataError(repoRel(yamlPath), `isn't valid YAML: ${err.message}`);
  }
  if (!doc || typeof doc !== 'object' || typeof doc.version !== 'string') throw new KitDataError(repoRel(yamlPath), 'has no version');

  // The scoring sheet: the measures' numbers and the checklist's restatements (numbers.mjs, `sheet:` paths).
  let sheet = null;
  if (!existsSync(scoringPath)) sink.error(repoRel(scoringPath), 'is missing (the scoring sheet)');
  else {
    sheet = sink.try(repoRel(scoringPath), () => {
      const s = YAML.parse(readSource(scoringPath, sources).toString('utf8'), { prettyErrors: true, uniqueKeys: true });
      if (!s || typeof s !== 'object' || typeof s.version !== 'string') throw new KitDataError(repoRel(scoringPath), 'has no version');
      return s;
    });
    if (sheet && sheet.version !== doc.version) sink.error(repoRel(scoringPath), `is ${sheet.version}, but kit/m1-roost.yaml is ${doc.version}`);
  }

  const { n, errors: numberErrors } = extractNumbers(doc, sheet);
  sink.errors.push(...numberErrors);
  const texts = readTexts(doc, sink);
  const ids = readIds(doc, sink);
  const hook = readHook(doc, sink);
  const mine = readJsonSource(hookShapesPath, sources, sink);
  if (mine) compareHookShapes(hook, mine, sink);
  const inputs = readInputs(doc, ids, hook.state, sink);
  const routes = readRoutes(doc, ids, sink);
  const setups = readSetups(doc, ids, sink);
  const shapes = readShapes(doc, readJsonSource(shapesPath, sources, sink), sink);
  await checkRoostCore(roostCoreDir, doc, ids, setups, n, sources, sink);
  const golden = readGolden(roostCoreDir, sources, sink);

  // Real kit or placeholder.
  const hasAssets = existsSync(assetsDir) && statSync(assetsDir).isDirectory();
  const hasRoutes = existsSync(kitRoutesDir) && statSync(kitRoutesDir).isDirectory();
  if (!hasAssets) missing.push(`${repoRel(assetsDir)}/`);
  if (!hasRoutes) missing.push(`${repoRel(kitRoutesDir)}/`);
  const placeholder = !hasAssets || !hasRoutes;
  if (placeholder && !allowPlaceholder) {
    for (const m of [...missing]) sink.error(m, 'is missing, and placeholders are off (--no-placeholder)');
  }
  let world;
  let sounds = { sound_ms: {}, sound_files: {} };
  if (placeholder) {
    world = placeholderWorld(placeholderDir, sources, sink);
    const mAbs = join(placeholderDir, 'manifest.json');
    if (!existsSync(mAbs)) sink.error(repoRel(mAbs), 'is missing');
    else sounds = readSounds(readJsonSource(mAbs, sources, sink), repoRel(mAbs), placeholderDir, ids, sink);
  } else {
    const mAbs = join(assetsDir, 'manifest.json');
    let manifest = null;
    if (!existsSync(mAbs)) sink.error(repoRel(mAbs), 'is missing');
    else {
      manifest = readJsonSource(mAbs, sources, sink);
      if (manifest && manifest.schema !== 'aetherwild-asset-manifest/1') sink.error(repoRel(mAbs), `schema is ${JSON.stringify(manifest.schema)}, not aetherwild-asset-manifest/1`);
    }
    world = manifest ? realWorld(assetsDir, manifest, ids, sources, sink) : null;
    sounds = manifest ? readSounds(manifest, repoRel(mAbs), assetsDir, ids, sink) : sounds;
    const windAbs = join(assetsDir, 'wind.json');
    if (!existsSync(windAbs)) sink.error(repoRel(windAbs), 'is missing (sky.wind)');
    else readJsonSource(windAbs, sources, sink);
  }
  const parts = worldParts(world, doc, ids, sink);

  const routesDir = placeholder ? join(placeholderDir, 'routes') : kitRoutesDir;
  const botPath = placeholder ? join(placeholderDir, 'bot.json') : join(kitRoutesDir, 'bot.json');
  const ctx = {
    ground: world?.ground ?? null,
    groundNodes: new Set(world?.ground?.nodes.keys() ?? []),
    propNodes: parts.propNodes,
    nodeNames: parts.nodeNames,
    setups: ids.setups,
    routes,
    bodies: ['tassel', 'rafi', ...ids.gearlings],
    // the routes whose frames K27's critics judge (capture_routes.routes[].shows names K27): their files give moments
    momentRoutes: sink.try('capture_routes.routes', () => select(doc, 'capture_routes.routes').filter((r) => /\bK27\b/.test(String(r.shows ?? ''))).map((r) => String(r.id)), []),
  };
  const rf = readRouteFiles(routesDir, botPath, placeholder, ctx, ids, sources, sink, missing);

  const data = {
    format: FORMAT,
    hook_version: doc.version,
    placeholder,
    sources,
    missing,
    title: texts.title,
    start_background: texts.start_background,
    window: texts.window,
    ids,
    inputs,
    n,
    routes,
    setups,
    anchors: parts.anchors,
    perch_spots: parts.perch_spots,
    edge_points: parts.edge_points,
    sound_ms: sounds.sound_ms,
    sound_files: sounds.sound_files,
    hook,
    shapes: { ...shapes, gearlings: parts.gearlings },
    colliders: parts.colliders,
    bakery: parts.bakery,
    route_files: rf.route_files,
    bot_file: rf.bot_file,
    golden,
  };
  return {
    data,
    errors: sink.errors,
    warnings: sink.warnings,
    placeholder,
    pending: rf.pending,
    ground: world?.ground ? { file: world.ground.file, sha256: world.ground.sha256 } : null,
  };
}
