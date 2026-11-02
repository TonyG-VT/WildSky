// The shape check for window.__m1 (the "hook" check, kit/harness/DESIGN.md §10.1): the members the spec's
// test_hook.functions names, and state() against the field types of DESIGN.md §4 (gap 8). The field names
// come from the spec (test_hook.state_fields); the types for them come from §4, the harness's proposal that
// the spec adopts at 1.0.0. A spec field §4 has no type for is checked for presence only.

const V3 = { tuple: ['number', 'number', 'number'] };
const RECT = { tuple: ['number', 'number', 'number', 'number'] };
const nullable = (t) => ({ nullable: t });
const arrayOf = (t) => ({ array: t });
const oneOf = (...values) => ({ oneOf: values });

// DESIGN.md §4, interface State. tier's values come from the spec at run time (kit.tiers).
export function stateTypes(kit) {
  return {
    frame: 'int',
    time_ms: 'number',
    tier: oneOf(...kit.tiers),
    started: 'boolean',
    done: 'boolean',
    ready: { collisions: 'boolean', sounds: 'boolean', assets: 'boolean' },
    player: { position: V3, facing: 'number', velocity: V3, grounded: 'boolean', climbing: 'boolean', falling: 'boolean', safe: 'boolean' },
    camera: { position: V3, target: V3, up: V3, fov: 'number', aspect: 'number', near: 'number', help: 'boolean' },
    vis_points: arrayOf(V3),
    bodies: arrayOf({ id: 'string', position: V3, facing: 'number' }),
    touch_targets: arrayOf({ does: 'string', rect: RECT }),
    tassel: { position: V3, tail: V3, help_level: oneOf(0, 2, 3, 4, 5, 6), offer: 'boolean', speaking: 'boolean' },
    wind: { direction: V3, strength: 'number' },
    gearlings: arrayOf({ id: 'string', state: oneOf('lost', 'following', 'going-home', 'perched'), perch: nullable('string'), position: V3, key_angle: 'number' }),
    perches: arrayOf({ id: 'string', full: 'boolean', glowing: 'boolean' }),
    tally: { marks: 'number', number: 'number' },
    line: { id: nullable('string'), caption: 'boolean' },
    roost_core: 'object',
  };
}

// Fields §4 proposes that the spec doesn't list yet: reported when absent, never a failure.
export const PROPOSED_FIELDS = { render_size: { tuple: ['number', 'number'] } };

// Hook members the check expects a type for beyond "a function".
const VALUE_TYPES = { version: 'string', events: 'array' };

function typeName(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

const MAX_ITEMS_CHECKED = 64;
const MAX_REPORTED = 200;

function check(v, t, path, out) {
  if (out.wrong_type.length >= MAX_REPORTED) return;
  if (typeof t === 'string') {
    const ok = t === 'int' ? Number.isInteger(v)
      : t === 'number' ? typeof v === 'number' && Number.isFinite(v)
        : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
          : typeof v === t;
    if (!ok) out.wrong_type.push({ path, expected: t === 'int' ? 'a whole number' : t, got: typeName(v) });
    return;
  }
  if (t.nullable) {
    if (v !== null) check(v, t.nullable, path, out);
    return;
  }
  if (t.oneOf) {
    if (!t.oneOf.includes(v)) out.wrong_type.push({ path, expected: `one of ${t.oneOf.map((x) => JSON.stringify(x)).join(', ')}`, got: typeof v === 'string' || typeof v === 'number' ? JSON.stringify(v).slice(0, 64) : typeName(v) });
    return;
  }
  if (t.tuple) {
    if (!Array.isArray(v) || v.length !== t.tuple.length) {
      out.wrong_type.push({ path, expected: `[${t.tuple.join(', ')}]`, got: Array.isArray(v) ? `an array of ${v.length}` : typeName(v) });
      return;
    }
    t.tuple.forEach((tt, i) => check(v[i], tt, `${path}[${i}]`, out));
    return;
  }
  if (t.array) {
    if (!Array.isArray(v)) {
      out.wrong_type.push({ path, expected: 'array', got: typeName(v) });
      return;
    }
    v.slice(0, MAX_ITEMS_CHECKED).forEach((item, i) => check(item, t.array, `${path}[${i}]`, out));
    return;
  }
  // an object with named fields
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    out.wrong_type.push({ path, expected: 'object', got: typeName(v) });
    return;
  }
  for (const [k, tt] of Object.entries(t)) {
    if (!Object.hasOwn(v, k)) {
      if (out.missing.length < MAX_REPORTED) out.missing.push(`${path}.${k}`);
    } else check(v[k], tt, `${path}.${k}`, out);
  }
}

// members: { "<path>": "<typeof, or array, null, threw>" } as read in the page. state: the parsed state()
// answer, or undefined when it couldn't be read.
export function checkHook({ kit, members, version, state, stateError, eventsLength }) {
  const out = { missing: [], wrong_type: [], notes: [] };
  for (const m of kit.members) {
    const key = m.path.join('.');
    const got = members[key];
    if (got === undefined || got === 'undefined') {
      out.missing.push(key);
      continue;
    }
    const want = m.kind === 'function' ? 'function' : VALUE_TYPES[key];
    if (want && got !== want) out.wrong_type.push({ path: key, expected: want, got });
  }
  const versionOk = version === kit.version;
  if (typeof version === 'string' && !versionOk) out.notes.push(`version is ${JSON.stringify(version).slice(0, 64)}; the kit spec is ${kit.version}`);

  if (state === undefined) {
    out.notes.push(stateError ? `state() could not be read: ${stateError}` : 'state() could not be read');
  } else if (state === null || typeof state !== 'object' || Array.isArray(state)) {
    out.wrong_type.push({ path: 'state()', expected: 'object', got: typeName(state) });
  } else {
    const types = stateTypes(kit);
    for (const field of kit.state_fields) {
      if (!Object.hasOwn(state, field)) {
        out.missing.push(`state().${field}`);
      } else if (types[field]) {
        check(state[field], types[field], `state().${field}`, out);
      }
    }
    for (const [field, t] of Object.entries(PROPOSED_FIELDS)) {
      if (!Object.hasOwn(state, field)) out.notes.push(`state().${field} is absent (proposed in kit/harness/DESIGN.md §4, not yet in the spec)`);
      else check(state[field], t, `state().${field}`, out);
    }
    if (Array.isArray(state.vis_points) && state.vis_points.length !== kit.vis_points) {
      out.wrong_type.push({ path: 'state().vis_points', expected: `${kit.vis_points} points`, got: `${state.vis_points.length} points` });
    }
  }
  return {
    ok: versionOk && out.missing.length === 0 && out.wrong_type.length === 0,
    version: typeof version === 'string' ? version.slice(0, 64) : null,
    expected_version: kit.version,
    missing: out.missing,
    wrong_type: out.wrong_type,
    events_length: eventsLength ?? null,
    notes: out.notes,
  };
}
