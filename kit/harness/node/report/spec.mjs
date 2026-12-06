// Reads kit/m1-roost.yaml and kit/m1-scoring.yaml at run time for what report-and-gates takes straight from the
// spec: the gates (their ids, numbers and check wording), the report's field list, the runaways' ways and the
// movement ranges, and from the scoring sheet the visuals routes, the checklist items and their parts, the
// measures, what each route needs (equal_completeness) and the critics' prompts. The numbers come from kit data (§3), made from the same file; kitAgainstSpec checks that
// both come from the same version of it. A pattern that no longer matches the YAML's words throws, naming the
// path, as m1 kit-data does (§3).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { sha256Text } from './util.mjs';

export const DEFAULT_SPEC = fileURLToPath(new URL('../../../m1-roost.yaml', import.meta.url));
export const DEFAULT_SCORING = fileURLToPath(new URL('../../../m1-scoring.yaml', import.meta.url));

export class SpecError extends Error {
  constructor(path, message) {
    super(`kit YAML ${path}: ${message}`);
    this.name = 'SpecError';
    this.path = path;
  }
}

const asList = (check) => (Array.isArray(check) ? check.map((c) => String(c)) : check == null ? [] : [String(check)]);

/**
 * @returns {{ path, sha256, version, gates: { id, number, checks: string[], raw }[], gateIds: string[],
 *            reportFields: { field, what }[], noGates: string[], doc }}
 */
export function loadSpec(path = DEFAULT_SPEC) {
  const text = readFileSync(path, 'utf8');
  const doc = YAML.parse(text);
  const list = doc?.gates?.list;
  if (!Array.isArray(list)) throw new SpecError('gates.list', 'is missing or not a list');
  const gates = list.map((g, i) => {
    if (typeof g?.id !== 'string') throw new SpecError(`gates.list[${i}]`, 'has no id');
    const m = /^G(\d+)(?:-|$)/.exec(g.id);
    if (!m) throw new SpecError(`gates.list[${i}]`, `id ${g.id} doesn't start with G<number>`);
    return { id: g.id, number: Number(m[1]), checks: asList(g.check), raw: g };
  });
  const fields = doc?.report?.fields;
  if (!Array.isArray(fields)) throw new SpecError('report.fields', 'is missing or not a list');
  const reportFields = fields.map((f, i) => {
    if (typeof f?.field !== 'string') throw new SpecError(`report.fields[${i}]`, 'has no field name');
    return { field: f.field, what: typeof f.what === 'string' ? f.what : '' };
  });
  const noGates = Object.keys(doc?.gates ?? {}).filter((k) => /^no_g\d+$/.test(k));
  return { path, sha256: sha256Text(text), version: String(doc?.version ?? ''), gates, gateIds: gates.map((g) => g.id), reportFields, noGates, doc };
}

export function gateById(spec, id) {
  return spec.gates.find((g) => g.id === id) ?? null;
}

/** The gate whose id starts with G<n>-, or null. */
export function gateByNumber(spec, n) {
  return spec.gates.find((g) => g.number === n) ?? null;
}

/**
 * How the piece's runaways are reached (piece.numbers.runaways): [{ group, count, reach, way }], way 'climb' (the
 * trellis), 'push' (the barrel) or 'near' (walk near them), read from each reach's words. G1 judges each group's
 * follow events by its way; words this reading doesn't know throw, naming the path.
 */
export function runawayWays(spec) {
  const list = spec?.doc?.piece?.numbers?.runaways;
  if (!Array.isArray(list) || !list.length) throw new SpecError('piece.numbers.runaways', 'is missing or empty');
  return list.map((r, i) => {
    const reach = String(r?.reach ?? '');
    const way = /\bclimb\b/i.test(reach) ? 'climb' : /\bpush\b/i.test(reach) ? 'push' : /\bwalk near\b/i.test(reach) ? 'near' : null;
    if (typeof r?.group !== 'string' || !way) throw new SpecError(`piece.numbers.runaways[${i}]`, `reach "${reach.slice(0, 80)}" isn't one G1 knows (climb, push or walk near): the pattern in report/spec.mjs needs updating to the new words`);
    return { group: r.group, count: typeof r.count === 'number' ? r.count : null, reach, way };
  });
}

/** The scoring sheet's measures (feel.measures.list): [{ id, number, raw }], number from the id's G<n>- (G14-movement, G15-contact). */
export function measuresOf(scoring) {
  const list = scoring?.doc?.feel?.measures?.list;
  if (!Array.isArray(list) || !list.length) throw new SpecError('feel.measures.list', 'is missing or empty (m1-scoring.yaml)');
  return list.map((m, i) => {
    const n = /^G(\d+)-/.exec(String(m?.id ?? ''));
    if (!n) throw new SpecError(`feel.measures.list[${i}]`, `id ${JSON.stringify(m?.id)} doesn't start with G<number>`);
    return { id: m.id, number: Number(n[1]), raw: m };
  });
}

/**
 * The movement ranges (player.movement), the target the movement measure reports each build against:
 * { run_speed_m_per_s, walk_share, jump_height_m, auto_mantle_ledge_m, step_up_m, walkable_slope_deg, drop_m }, each
 * { min, max } (null where the YAML gives no bound); walk_share is the walk speed as a share of the run speed ("about
 * half the run speed or less": max 0.5, which "about" loosens, DESIGN.md gap 58). Unknown words throw, naming the path.
 */
export function movementRanges(spec) {
  const m = spec?.doc?.player?.movement;
  if (!m || typeof m !== 'object') throw new SpecError('player.movement', 'is missing');
  const range = (key, need) => {
    const v = m[key];
    if (!v || typeof v !== 'object' || need.some((b) => typeof v[b] !== 'number')) throw new SpecError(`player.movement.${key}`, `isn't a range with ${need.join(' and ')}`);
    return { min: typeof v.min === 'number' ? v.min : null, max: typeof v.max === 'number' ? v.max : null };
  };
  const walk = String(m.walk_speed ?? '');
  if (!/\bhalf the run speed or less\b/.test(walk)) throw new SpecError('player.movement.walk_speed', `says "${walk.slice(0, 80)}", not "about half the run speed or less": the pattern in report/spec.mjs needs updating to the new words`);
  const drop = /\bdrops of up to (\d+(?:\.\d+)?) m\b/.exec(String(m.drops ?? ''));
  if (!drop) throw new SpecError('player.movement.drops', 'gives no "drops of up to N m"');
  return {
    run_speed_m_per_s: range('run_speed_m_per_s', ['min', 'max']),
    walk_share: { min: null, max: 0.5, about: /\babout\b/.test(walk) },
    jump_height_m: range('jump_height_m', ['min', 'max']),
    auto_mantle_ledge_m: range('auto_mantle_ledge_m', ['min', 'max']),
    step_up_m: range('step_up_m', ['max']),
    walkable_slope_deg: range('walkable_slope_deg', ['max']),
    drop_m: { min: null, max: Number(drop[1]) },
  };
}

/** Problems that make kit data and the spec disagree. Each is a sentence for the lead. */
export function kitAgainstSpec(kit, spec) {
  const out = [];
  if (!kit) return ['no kit data'];
  if (kit.format !== 'm1-kit-data/1') out.push(`kit data's format is ${JSON.stringify(kit.format)}, not m1-kit-data/1`);
  if (kit.hook_version && spec.version && kit.hook_version !== spec.version) {
    out.push(`kit data was made from m1-roost.yaml ${kit.hook_version}, but the spec here is ${spec.version}: run m1 kit-data again`);
  }
  const src = (kit.sources ?? []).find((s) => typeof s?.path === 'string' && s.path.endsWith('m1-roost.yaml'));
  if (src && src.sha256 && src.sha256 !== spec.sha256) {
    out.push(`kit data was made from an m1-roost.yaml with sha256 ${src.sha256.slice(0, 16)}…, but the spec here is ${spec.sha256.slice(0, 16)}…: run m1 kit-data again`);
  }
  const kitGates = kit.ids?.gates;
  if (Array.isArray(kitGates) && kitGates.join(',') !== spec.gateIds.join(',')) out.push(`kit data lists the gates ${kitGates.join(', ')}; the spec lists ${spec.gateIds.join(', ')}`);
  const kitFields = kit.ids?.report_fields;
  if (Array.isArray(kitFields)) {
    const a = spec.reportFields.map((f) => f.field).join(',');
    if (kitFields.join(',') !== a) out.push(`kit data lists the report fields ${kitFields.join(', ')}; the spec lists ${a}`);
  }
  return out;
}

/** Text with every parenthesised part taken out (nested parentheses included). */
function withoutParens(text) {
  let depth = 0;
  let out = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}

/**
 * Reads kit/m1-scoring.yaml: { path, sha256, version, routes: [{ route, weight }], items: [{ id, short, parts }],
 * needs: { <route>: [{ item, part }] }, prompts: { stills, motion, feel }, doc }.
 */
export function loadScoring(path = DEFAULT_SCORING) {
  const text = readFileSync(path, 'utf8');
  const doc = YAML.parse(text);
  const routes = doc?.visuals?.routes;
  if (!Array.isArray(routes) || !routes.length) throw new SpecError('visuals.routes', 'is missing or empty (m1-scoring.yaml)');
  const itemsRaw = doc?.feel?.checklist?.items;
  if (!Array.isArray(itemsRaw) || !itemsRaw.length) throw new SpecError('feel.checklist.items', 'is missing or empty (m1-scoring.yaml)');
  const items = itemsRaw.map((it, i) => {
    const m = /^(K\d+)(?:-|$)/.exec(String(it?.id ?? ''));
    if (!m) throw new SpecError(`feel.checklist.items[${i}]`, `id ${JSON.stringify(it?.id)} doesn't start with K<number>`);
    const parts = [...String(it.check ?? '').matchAll(/\(the ([a-z-]+) part[);,]/g)].map((x) => x[1]);
    return { id: it.id, short: m[1], parts: [...new Set(parts)], check: String(it.check ?? '') };
  });
  const byShort = new Map(items.map((it) => [it.short, it]));
  const ec = doc?.equal_completeness?.what;
  if (typeof ec !== 'string') throw new SpecError('equal_completeness.what', 'is missing (m1-scoring.yaml)');
  const needs = Object.fromEntries(routes.map((r) => [r.route, []]));
  const routeIds = new Map(routes.map((r) => [/^(R\d+)/.exec(r.route)?.[1], r.route]));
  let found = 0;
  for (const clause of withoutParens(ec).split(/[;.]/)) {
    const m = /\b(R\d+) needs (.+)$/.exec(clause.trim());
    if (!m) continue;
    const route = routeIds.get(m[1]);
    if (!route) throw new SpecError('equal_completeness.what', `names ${m[1]}, which visuals.routes doesn't list`);
    for (const k of m[2].matchAll(/\b(K\d+)(?:'s ([a-z-]+) part)?/g)) {
      const item = byShort.get(k[1]);
      if (!item) throw new SpecError('equal_completeness.what', `names ${k[1]}, which feel.checklist.items doesn't list`);
      if (k[2] && !item.parts.includes(k[2])) throw new SpecError('equal_completeness.what', `names ${k[1]}'s ${k[2]} part, which ${item.id}'s check doesn't name`);
      needs[route].push({ item: item.id, part: k[2] ?? null });
      found++;
    }
  }
  if (!found) throw new SpecError('equal_completeness.what', 'no "R<n> needs K…" clause matched: the pattern in report/spec.mjs needs updating to the new words');
  return {
    path,
    sha256: sha256Text(text),
    version: String(doc?.version ?? ''),
    routes: routes.map((r) => ({ route: r.route, weight: r.weight })),
    items,
    needs,
    prompts: { stills: doc?.visuals?.stills?.prompt ?? null, motion: doc?.visuals?.motion?.prompt ?? null, feel: doc?.feel?.critics?.prompt ?? null },
    doc,
  };
}

/** The item for a short id (K08) or a full one (K08-keys-and-chirps), or null. */
export function itemOf(scoring, k) {
  return scoring.items.find((it) => it.id === k || it.short === k) ?? null;
}
