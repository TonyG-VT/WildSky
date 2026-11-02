// The names builder-check takes from the kit spec, read from kit/m1-roost.yaml at run time, so a change to
// the spec needs no change here. Each value has a YAML path, and a pattern where the value sits in prose;
// a path that is missing, or a pattern that doesn't match exactly once, stops the watcher and names the path.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadYaml } from './deps.mjs';

export const DEFAULT_YAML = fileURLToPath(new URL('../../m1-roost.yaml', import.meta.url));

export class KitError extends Error {}

function at(doc, path) {
  let v = doc;
  for (const key of path.split('.')) {
    if (v === null || typeof v !== 'object' || !(key in v)) throw new KitError(`kit spec: ${path} is missing`);
    v = v[key];
  }
  return v;
}

function list(doc, path, field) {
  const v = at(doc, path);
  if (!Array.isArray(v) || v.length === 0) throw new KitError(`kit spec: ${path} is not a list`);
  if (!field) return v;
  return v.map((item, i) => {
    if (item === null || typeof item !== 'object' || typeof item[field] !== 'string') {
      throw new KitError(`kit spec: ${path}[${i}].${field} is missing`);
    }
    return item[field];
  });
}

function once(text, re, path) {
  const all = [...String(text).matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))];
  if (all.length !== 1) throw new KitError(`kit spec: ${path} should match ${re} exactly once, and matches ${all.length} times`);
  return all[0];
}

function find(doc, path, field, value) {
  const item = at(doc, path).find((x) => x && x[field] === value);
  if (!item) throw new KitError(`kit spec: ${path} has no item with ${field} ${value}`);
  return item;
}

// test_hook.functions names such as "state()", "pause() and resume()" or "camera.play(samples)": each part
// before an opening bracket is a member path; a part with brackets is a function.
export function parseMembers(names) {
  const out = [];
  for (const name of names) {
    for (const part of name.split(' and ')) {
      const m = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(\(.*\))?$/.exec(part.trim());
      if (!m) throw new KitError(`kit spec: test_hook.functions name "${name}" can't be read as hook members`);
      out.push({ path: m[1].split('.'), kind: m[2] ? 'function' : 'value' });
    }
  }
  return out;
}

// test_hook.event_types entries such as "line-start and line-end, with the line's id".
export function parseEventTypes(entries) {
  const out = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') throw new KitError('kit spec: test_hook.event_types holds a non-string');
    for (const part of entry.split(',')[0].split(' and ')) {
      const t = part.trim();
      if (!/^[a-z0-9-]+$/.test(t)) throw new KitError(`kit spec: test_hook.event_types entry "${entry}" can't be read`);
      out.push(t);
    }
  }
  return out;
}

export function loadKit(yamlPath = DEFAULT_YAML) {
  const text = readFileSync(yamlPath, 'utf8');
  const YAML = loadYaml();
  const doc = YAML.parse(text);
  const version = at(doc, 'version');
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new KitError('kit spec: version is not x.y.z');

  const markNames = list(doc, 'test_hook.marks', 'name');
  const pickMark = (re) => {
    const hits = markNames.filter((n) => re.test(n));
    if (hits.length !== 1) throw new KitError(`kit spec: test_hook.marks should hold one name matching ${re}`);
    return hits[0];
  };
  const tierSwitch = list(doc, 'test_hook.switches', 'switch').filter((s) => /\?tier=/.test(s));
  if (tierSwitch.length !== 1) throw new KitError('kit spec: test_hook.switches should hold one ?tier= switch');
  const tiers = [...tierSwitch[0].matchAll(/tier=([a-z]+)/g)].map((m) => m[1]);
  const win = once(at(doc, 'measurement.window'), /(\d+) by (\d+) CSS pixels at the main display's pixel ratio \((\d+)/,
    'measurement.window');
  const visText = find(doc, 'test_hook.state_fields', 'field', 'vis_points').what;

  return {
    path: yamlPath,
    sha256: createHash('sha256').update(text).digest('hex'),
    version,
    setups: list(doc, 'test_hook.setups.list', 'name'),
    routes: list(doc, 'capture_routes.routes', 'id'),
    members: parseMembers(list(doc, 'test_hook.functions', 'name')),
    state_fields: list(doc, 'test_hook.state_fields', 'field'),
    event_types: parseEventTypes(list(doc, 'test_hook.event_types')),
    marks: { first_interactive_frame: pickMark(/first-interactive-frame/), first_play: pickMark(/first-play/) },
    tiers,
    window: { w: Number(win[1]), h: Number(win[2]), dpr: Number(win[3]) },
    title: once(at(doc, 'start_screen.what'), /The page title is "([^"]+)"/, 'start_screen.what')[1],
    vis_points: Number(once(visText, /(\d+) sample nodes/, 'test_hook.state_fields[vis_points].what')[1]),
  };
}
