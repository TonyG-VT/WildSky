#!/usr/bin/env node
// Checks the slice contract and makes the files generated from it.
//   node tools/slice/contract.mjs check      lists every problem and exits 1 if there is one (stale generated files count)
//   node tools/slice/contract.mjs generate   rewrites the generated files, then checks
//   node tools/slice/contract.mjs selftest   plants known mistakes and checks that each one is caught
// Reads docs/slice/contract.yaml and docs/learning/ixl-groups.yaml. Writes docs/slice/generated/overview.md,
// assets.md and acceptance.md, and docs/learning/ixl-checklist.md. docs/slice/README.md explains it all.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LineCounter, parseDocument, visit } from 'yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTRACT = 'docs/slice/contract.yaml';
const GROUPS = 'docs/learning/ixl-groups.yaml';
const ASSETS = 'docs/slice/generated/assets.md';
const ACCEPTANCE = 'docs/slice/generated/acceptance.md';
const OVERVIEW = 'docs/slice/generated/overview.md';
const CHECKLIST = 'docs/learning/ixl-checklist.md';

// IXL's 41 first-grade groups: A to Z, then AA to OO.
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...[...'ABCDEFGHIJKLMNO'].map(l => l + l)];

// Every grade 1 code in each standards set. 1.NBT.B.2 is listed by its parts, a to c.
const GRADE1 = {
  ccss: ['1.OA.A.1', '1.OA.A.2', '1.OA.B.3', '1.OA.B.4', '1.OA.C.5', '1.OA.C.6', '1.OA.D.7', '1.OA.D.8',
    '1.NBT.A.1', '1.NBT.B.2a', '1.NBT.B.2b', '1.NBT.B.2c', '1.NBT.B.3', '1.NBT.C.4', '1.NBT.C.5', '1.NBT.C.6',
    '1.MD.A.1', '1.MD.A.2', '1.MD.B.3', '1.MD.C.4', '1.G.A.1', '1.G.A.2', '1.G.A.3'],
  // Texas TEKS §111.3(b), knowledge and skills 1.2 to 1.9 and their lettered parts
  tx: Object.entries({ 2: 'ABCDEFG', 3: 'ABCDEF', 4: 'ABC', 5: 'ABCDEFG', 6: 'ABCDEFGH', 7: 'ABCDE', 8: 'ABC', 9: 'ABCD' })
    .flatMap(([n, parts]) => [...parts].map(p => `1.${n}(${p})`)),
  fl: ['NSO.1.1', 'NSO.1.2', 'NSO.1.3', 'NSO.1.4', 'NSO.2.1', 'NSO.2.2', 'NSO.2.3', 'NSO.2.4', 'NSO.2.5', 'FR.1.1',
    'AR.1.1', 'AR.1.2', 'AR.2.1', 'AR.2.2', 'AR.2.3', 'M.1.1', 'M.1.2', 'M.2.1', 'M.2.2', 'M.2.3',
    'GR.1.1', 'GR.1.2', 'GR.1.3', 'GR.1.4', 'DP.1.1', 'DP.1.2'].map(c => `MA.1.${c}`),
};
const OTHER_CCSS = {
  ccss_bridge: [/^K\.(CC|OA|NBT|MD|G)\.[A-C]\.\d+[a-c]?$/, 'a kindergarten'],
  ccss_later: [/^2\.(OA|NBT|MD|G)\.[A-D]\.\d+[a-c]?$/, 'a grade 2'],
};
const SET_NAMES = { ccss: 'Common Core', tx: 'Texas', fl: 'Florida' };
const SET_SHORT = { ccss: 'CC', tx: 'TX', fl: 'FL' };

const TOP = ['contract', 'version', 'date', 'status', 'authority', 'change_rule', 'values_to_tune', 'evidence_kinds',
  'world_rules', 'islands', 'skills', 'representations', 'mastery', 'tassel', 'muddlers', 'beads', 'player', 'cast',
  'cast_rules', 'creatures', 'places', 'ambient', 'time_of_day', 'errors', 'missions', 'wonder_moments', 'wonder_rule',
  'saves', 'evidence_record', 'slice_tests', 'checks', 'tune'];
const MISSION_KEYS = ['id', 'name', 'order', 'island', 'place', 'requires', 'story', 'actions', 'done_when', 'saves',
  'sound_off', 'camera', 'wonder', 'assets', 'tests'];
const MATH_KEYS = ['skills', 'numbers', 'counted', 'machine_numbers', 'world_response', 'help', 'errors', 'how_did_you_know'];
const STATION_KEYS = ['station', 'same_station_as'];   // missions with skills have exactly one
const OPTIONAL_KEYS = ['minutes', 'also_at', 'time_of_day', 'reactions', 'unlocks', 'flow', 'weather'];
const STAGES = ['encountered', 'supported', 'applied', 'independent', 'secure', 'transferred'];   // the blueprint's six
const HELP_LEVELS = ['attention', 'strategy', 'scaffold', 'steps', 'together'];   // the ladder's levels 2 to 6
const OUTCOMES = ['too_few', 'exact', 'too_many', 'mismatch'];
const ASSET_KEYS = ['characters', 'creatures', 'hero_props', 'scenery', 'audio'];
const STOP = new Set(['a', 'an', 'and', 'the', 'of', 'to', 'in', 'on', 'with', 'by', 'for', 'over', 'its']);

const list = x => (Array.isArray(x) ? x : []);
const text = x => typeof x === 'string' && x.trim() !== '';
const sum = xs => xs.reduce((a, b) => a + b, 0);
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = s => norm(String(s).replace(/'s\b/g, '')).split(' ')
  .filter(w => w && !STOP.has(w))
  .map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
const isGraded = s => text(s?.graded) && !/^never\b/i.test(s.graded.trim());
const hasSkills = m => m.skills !== undefined;

// Each mission's own first-play arithmetic. A mission with skills needs an entry here, or question families.
const NUMBER_CHECKS = {
  roost: f => [
    [f.home + sum(f.runaways.map(r => r.count)) === f.perches, 'Gearlings at home plus the runaways must fill the perches'],
  ],
  windmill: f => [
    [f.in_place + f.missing === f.sockets, 'braces in place plus missing braces must fill the sockets'],
    [f.braces.length === f.missing, 'there must be one hiding place per missing brace'],
  ],
  bridge: f => [
    [f.spool === f.rack && f.rack === f.segments, 'the spool, the rack and the bridge must hold the same number'],
    [f.at_bridge_after_oven === f.spool - f.oven_cups, 'the beads at the bridge must be the spool minus the oven cups'],
    [f.missing === f.segments - f.at_bridge_after_oven, 'missing must be the segments minus the beads at the bridge'],
    [f.gearlings_at_roost >= f.missing, 'there must be enough Gearlings to make the missing beads'],
  ],
  stones: f => [
    [f.holes.length === f.stones, 'there must be one hole count per stone'],
    [new Set(f.holes).size === f.holes.length, 'every stone must have a different number of holes'],
    [f.holes.every(h => Number.isInteger(h) && h >= 1 && h <= 10), 'holes must be 1 to 10'],
  ],
  mill: f => [
    [f.take_away.start - f.take_away.pour === f.take_away.target, 'the start minus the pour must be the target'],
    [sum(f.balance.left) === sum(f.balance.right.filter(Number.isInteger)) + f.balance.answer, 'the balance must be true with the answer'],
  ],
  pasture: f => {
    let at = f.herd_start;
    const stops = f.one_route.map(step => {
      const [dir, n] = String(step).split(' ');
      at += { up: 1, down: -1 }[dir] * Number(n);
      return at;
    });
    return [
      [!f.vents.includes(f.herd_start), 'the herd must not start beside a vent'],
      [f.vents.every(v => Number.isInteger(v) && v >= 1 && v <= f.stones), 'the vents must be beside the steps'],
      [stops.length === f.vents.length && f.vents.every(v => stops.includes(v)), 'one_route must stop once at each vent'],
    ];
  },
  'shared-wind': f => [
    [f.ferry_sails + f.vents * f.beads_per_vent === f.gust, 'on first play, the two needs must exactly fill one gust'],
  ],
  windwell: f => [
    [f.need > f.knot_size, 'the need must call for a knot'],
    [f.need <= f.eye.knots * f.knot_size + f.eye.loose_max, 'the eye must be able to take the need'],
    [f.floor_beads >= f.need, 'there must be enough beads on the floor'],
  ],
  'windmill-return': f => [
    [f.tail_vane.in_place < f.tail_vane.need && f.tail_vane.need <= 10, 'the tail vane must be missing braces and need at most 10'],
    [f.hub.sockets === 10, 'the great hub has 10 sockets'],
    [f.winch.need >= 11 && f.winch.need <= 19, 'the winch must need a teen number'],
  ],
};

// ---- Loading ----

function parse(text, rel, bad) {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: true, uniqueKeys: true });
  for (const e of [...doc.errors, ...doc.warnings]) bad(rel, e.message);
  visit(doc, {
    Scalar(_, node) {
      if (typeof node.value !== 'string') return;
      const at = () => `${rel}:${lineCounter.linePos(node.range[0]).line}`;
      if (node.type === 'PLAIN' && /^(y|n|yes|no|on|off)$/i.test(node.value)) {
        bad(at(), `unquoted "${node.value}" reads as true or false in YAML 1.1 readers; quote it`);
      }
      // a comma inside [a (b, c), d] splits the text; unbalanced brackets are the sign
      let depth = 0;
      for (const ch of node.value) {
        depth += ch === '(' || ch === '[' ? 1 : ch === ')' || ch === ']' ? -1 : 0;
        if (depth < 0) break;
      }
      if (depth !== 0) bad(at(), `"${node.value}" has unbalanced brackets; quote any text in a [list] that contains commas`);
    },
  });
  return doc.toJS() ?? {};
}

// Runs every check on parsed copies of the two files and returns the problems found.
function checkObjects(contract, groups) {
  const problems = [];
  const bad = (where, msg) => problems.push(`${where}: ${msg}`);
  try {
    checkContract(contract, groups, bad);
    checkGroups(groups, contract, bad);
    if (!problems.length) {
      const ids = acceptanceSections(contract).flatMap(x => x.tests.map(test => test[0]));
      for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) bad(ACCEPTANCE, `two tests share the ID "${id}"`);
    }
  } catch (e) {
    bad(CONTRACT, `the check stopped on something it couldn't read (${e.message}); fix the shape the problems above point to`);
  }
  return problems;
}

function checkTexts(contractText, groupsText) {
  const problems = [];
  const bad = (where, msg) => problems.push(`${where}: ${msg}`);
  const contract = parse(contractText, CONTRACT, bad);
  const groups = parse(groupsText, GROUPS, bad);
  if (!problems.length) problems.push(...checkObjects(contract, groups));
  return { contract, groups, problems };
}

// ---- Checks ----

function checkStandards(st, where, bad, requireAll) {
  if (st === null || typeof st !== 'object' || Array.isArray(st)) return bad(where, 'standards must be a mapping');
  for (const key of Object.keys(st)) {
    if (!GRADE1[key] && !OTHER_CCSS[key]) bad(where, `unknown standards key "${key}"`);
    else if (!Array.isArray(st[key])) bad(where, `standards.${key} must be a list`);
  }
  for (const set of Object.keys(GRADE1)) {
    if (requireAll && !list(st[set]).length) bad(where, `lists no ${SET_NAMES[set]} codes`);
    for (const code of list(st[set])) {
      if (!GRADE1[set].includes(String(code))) bad(where, `${code} is not a grade 1 ${SET_NAMES[set]} code`);
    }
  }
  for (const [key, [pattern, what]] of Object.entries(OTHER_CCSS)) {
    for (const code of list(st[key])) if (!pattern.test(String(code))) bad(where, `${code} in ${key} is not ${what} Common Core code`);
  }
}

function checkContract(c, g, bad) {
  for (const k of TOP) if (c[k] === undefined) bad(CONTRACT, `missing section "${k}"`);
  for (const k of Object.keys(c)) if (!TOP.includes(k)) bad(CONTRACT, `unknown section "${k}"`);
  if (c.contract !== 'aetherwild-slice') bad(CONTRACT, 'contract must be "aetherwild-slice"');
  if (!/^\d+\.\d+\.\d+$/.test(String(c.version))) bad(CONTRACT, 'version must look like 1.2.3');

  const byId = (items, key, where) => {
    const found = new Map();
    if (!Array.isArray(items)) bad(where, 'must be a list');
    list(items).forEach((x, i) => {
      const id = x?.[key];
      if (!text(id)) bad(`${where}[${i}]`, `missing ${key}`);
      else if (found.has(id)) bad(where, `duplicate ${key} "${id}"`);
      else found.set(id, x);
    });
    return found;
  };
  const kinds = new Set(Object.keys(c.evidence_kinds ?? {}));
  byId(c.world_rules, 'id', 'world_rules');
  const islands = byId(c.islands, 'id', 'islands');
  const skills = byId(c.skills, 'id', 'skills');
  byId(c.representations, 'id', 'representations');
  const stages = byId(c.mastery?.stages, 'id', 'mastery.stages');
  const ladder = byId(c.tassel?.ladder, 'id', 'tassel.ladder');
  byId(c.beads, 'id', 'beads');
  const cast = byId(c.cast, 'id', 'cast');
  const creatures = byId(c.creatures, 'id', 'creatures');
  const places = byId(c.places, 'id', 'places');
  const errors = byId(c.errors, 'code', 'errors');
  const missions = byId(c.missions, 'id', 'missions');
  const wonders = byId(c.wonder_moments, 'id', 'wonder_moments');
  const groupLetters = new Set(list(g.groups).map(x => x?.letter));

  for (const s of skills.values()) {
    const w = `skill ${s.id}`;
    for (const k of ['name', 'says']) if (!text(s[k])) bad(w, `missing ${k}`);
    const r = s.range;
    if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isInteger) || r[0] < 0 || r[0] > r[1]) {
      bad(w, 'range must be [min, max], with 0 <= min <= max');
    }
    checkStandards(s.standards, w, bad, true);
    if (!list(s.ixl).length) bad(w, 'names no IXL groups');
    for (const l of list(s.ixl)) {
      if (!LETTERS.includes(l)) bad(w, `"${l}" is not an IXL group letter (A to OO)`);
      else if (!groupLetters.has(l)) bad(w, `IXL group ${l} is missing from ${GROUPS}`);
    }
  }

  const stageIds = [...stages.keys()];
  if (stageIds.join() !== STAGES.join()) bad('mastery.stages', `must be the blueprint's six, in order: ${STAGES.join(', ')}`);
  const ladderIds = [...ladder.keys()];
  if ([...ladder.values()].map(l => l.level).join() !== '1,2,3,4,5,6') bad('tassel.ladder', 'levels must run 1 to 6, in order');
  if (ladderIds.slice(1).join() !== HELP_LEVELS.join()) bad('tassel.ladder', `levels 2 to 6 must be ${HELP_LEVELS.join(', ')}`);
  const credit = c.mastery?.credit_out_of_10 ?? {};
  const creditOrder = [ladderIds[0], 'self_corrected', ...ladderIds.slice(1)];
  if (Object.keys(credit).join() !== creditOrder.join()) bad('mastery.credit_out_of_10', `keys must be, in order: ${creditOrder.join(', ')}`);
  const credits = creditOrder.map(k => credit[k]);
  if (!credits.every(v => Number.isInteger(v) && v >= 0 && v <= 10)) bad('mastery.credit_out_of_10', 'credits must be whole numbers from 0 to 10');
  credits.forEach((v, i) => {
    if (i > 0 && v > credits[i - 1]) bad('mastery.credit_out_of_10', `${creditOrder[i]} (${v}) is more than ${creditOrder[i - 1]} (${credits[i - 1]})`);
  });

  const t = c.tassel?.timings ?? {};
  const timing = [
    ['first_cue_after_s', v => v === 8, 'must be 8 (the plan)'],
    ['unprompted_line_gap_s', v => v === 30, 'must be 30 (the plan)'],
    ['camera_help_max_s', v => v <= 8, 'must be at most 8 (the plan)'],
    ['replay_max_s', v => v <= 8, 'must be at most 8 (camera help)'],
    ['weaver_memory_max_s', v => v <= 8, 'must be at most 8 (camera help)'],
    ['fall_return_max_s', v => v <= 2, 'must be at most 2 (the plan)'],
  ];
  for (const [k, ok, msg] of timing) if (!Number.isFinite(t[k]) || !ok(t[k])) bad(`tassel.timings.${k}`, msg);
  checkStandards(c.tassel?.how_did_you_know?.standards ?? {}, 'tassel.how_did_you_know', bad, false);

  for (const e of errors.values()) {
    const w = `error ${e.code}`;
    for (const k of ['when', 'response']) if (!text(e[k])) bad(w, `missing ${k}`);
    if (!(Number.isInteger(e.level) && e.level >= 2 && e.level <= 6)) bad(w, 'level must be 2 to 6');
    if (/\d/.test(e.response ?? '')) bad(w, 'response contains a digit');
  }
  for (const p of places.values()) {
    if (!islands.has(p.island)) bad(`place ${p.id}`, `unknown island "${p.island}"`);
    if (!text(p.name)) bad(`place ${p.id}`, 'missing name');
  }
  for (const x of cast.values()) for (const k of ['name', 'role']) if (!text(x[k])) bad(`cast ${x.id}`, `missing ${k}`);
  for (const x of creatures.values()) for (const k of ['name', 'what']) if (!text(x[k])) bad(`creature ${x.id}`, `missing ${k}`);
  for (const x of wonders.values()) for (const k of ['directive', 'caused_by']) if (!text(x[k])) bad(`wonder moment ${x.id}`, `missing ${k}`);
  for (const a of list(c.ambient?.creatures)) if (!creatures.has(a)) bad('ambient.creatures', `unknown creature "${a}"`);

  const used = { cast: new Set(), creatures: new Set(list(c.ambient?.creatures)), places: new Set(), errors: new Set(), wonders: new Set() };
  const gradedIn = new Map([...skills.keys()].map(k => [k, new Set()]));
  const testIds = new Set();
  for (const m of missions.values()) {
    const w = `mission ${m.id}`;
    for (const k of MISSION_KEYS) if (m[k] === undefined) bad(w, `missing ${k}`);
    for (const k of Object.keys(m)) {
      if (![...MISSION_KEYS, ...MATH_KEYS, ...STATION_KEYS, ...OPTIONAL_KEYS].includes(k)) bad(w, `unknown field "${k}"`);
    }
    for (const k of ['name', 'story', 'done_when', 'saves', 'sound_off', 'camera']) if (m[k] !== undefined && !text(m[k])) bad(w, `${k} must be text`);
    if (!Number.isInteger(m.order)) bad(w, 'order must be a whole number');
    if (m.island !== 'both' && !islands.has(m.island)) bad(w, `unknown island "${m.island}"`);
    const place = places.get(m.place);
    if (!place) bad(w, `unknown place "${m.place}"`);
    else if (m.island !== 'both' && place.island !== m.island) bad(w, `its place, ${m.place}, isn't on ${m.island}`);
    for (const p of [m.place, ...list(m.also_at)]) {
      if (!places.has(p)) bad(w, `unknown place "${p}"`);
      used.places.add(p);
    }
    for (const r of list(m.requires)) {
      const req = missions.get(r);
      if (!req) bad(w, `requires unknown mission "${r}"`);
      else if (!(req.order < m.order)) bad(w, `requires ${r}, which doesn't come earlier (order ${req.order}, not below ${m.order})`);
    }
    if (!list(m.actions).length) bad(w, 'lists no actions');
    for (const x of list(m.wonder)) {
      if (!wonders.has(x)) bad(w, `unknown wonder moment "${x}"`);
      used.wonders.add(x);
    }
    const as = m.assets ?? {};
    for (const k of Object.keys(as)) if (!ASSET_KEYS.includes(k)) bad(w, `unknown assets key "${k}"`);
    if (!ASSET_KEYS.some(k => list(as[k]).length)) bad(w, 'lists no assets');
    for (const x of list(as.characters)) {
      if (!cast.has(x)) bad(w, `unknown character "${x}"`);
      used.cast.add(x);
    }
    for (const x of list(as.creatures)) {
      if (!creatures.has(x)) bad(w, `unknown creature "${x}"`);
      used.creatures.add(x);
    }
    if (!list(m.tests).length) bad(w, 'has no tests of its own');
    for (const x of list(m.tests)) {
      if (!text(x?.id) || !text(x?.check)) { bad(w, 'every test needs an id and a check'); continue; }
      if (testIds.has(x.id)) bad(w, `duplicate test id "${x.id}"`);
      testIds.add(x.id);
      if (!kinds.has(x.kind)) bad(w, `test ${x.id}: kind must be one of ${[...kinds].join(', ')}`);
    }
    for (const [, n] of String(m.camera ?? '').matchAll(/at most (\d+) seconds?/g)) {
      if (Number(n) > t.camera_help_max_s) bad(w, `camera help of ${n} seconds is over the ${t.camera_help_max_s}-second limit`);
    }

    if (!hasSkills(m)) {
      for (const k of [...MATH_KEYS, ...STATION_KEYS]) if (m[k] !== undefined) bad(w, `"${k}" belongs only to missions with skills`);
      continue;
    }
    for (const k of MATH_KEYS) if (m[k] === undefined) bad(w, `missing ${k} (it has skills)`);
    if (!m.station === !m.same_station_as) bad(w, 'needs exactly one of station and same_station_as');
    if (m.station) for (const k of ['system', 'verb', 'math', 'needs_world']) if (!text(m.station[k])) bad(w, `station.${k} is missing`);
    if (m.same_station_as && !missions.get(m.same_station_as)?.station) bad(w, `same_station_as "${m.same_station_as}" isn't a mission with a station`);
    if (!list(m.skills).length) bad(w, 'lists no skills');
    for (const s of list(m.skills)) {
      if (!skills.has(s?.id)) bad(w, `unknown skill "${s?.id}"`);
      if (!text(s?.graded)) bad(w, `skill ${s?.id}: say when it's graded, or "never"`);
      if (isGraded(s) && gradedIn.has(s.id)) gradedIn.get(s.id).add(m.id);
    }
    if (!list(m.counted).length) bad(w, 'lists no counted objects');
    const wr = m.world_response ?? {};
    for (const k of Object.keys(wr)) if (!OUTCOMES.includes(k)) bad(w, `unknown world_response "${k}"`);
    if (!text(wr.exact)) bad(w, 'world_response needs "exact"');
    if (!(text(wr.too_few) && text(wr.too_many)) && !text(wr.mismatch)) bad(w, 'world_response needs too_few and too_many, or mismatch');
    const responses = Object.values(wr).filter(text).map(norm);
    if (new Set(responses).size !== responses.length) bad(w, 'its world responses must all differ');
    const help = m.help ?? {};
    if (Object.keys(help).join() !== HELP_LEVELS.join()) bad(w, `help must give levels 2 to 6, in order: ${HELP_LEVELS.join(', ')}`);
    for (const [k, v] of Object.entries(help)) {
      if (!text(v)) bad(w, `help.${k} is empty`);
      else if (/\d/.test(v)) bad(w, `help.${k} contains a digit`);
    }
    for (const e of list(m.errors)) {
      if (!errors.has(e)) bad(w, `unknown error "${e}"`);
      used.errors.add(e);
    }
    const pictures = list(m.how_did_you_know);
    const grades = list(m.skills).some(isGraded);
    if (grades && pictures.length !== 3) bad(w, 'grades a skill, so how_did_you_know needs exactly 3 pictures');
    if (!grades && pictures.length) bad(w, 'grades no skill, so how_did_you_know should be empty');
    for (const p of pictures) if (/\d/.test(p)) bad(w, `how_did_you_know picture "${p}" contains a digit`);
    checkNumbers(m, skills, cast, bad);
  }

  for (const x of list(c.slice_tests)) {
    if (!text(x?.id) || !x.id.startsWith('slice.') || !text(x?.check)) bad('slice_tests', 'every test needs an id starting "slice." and a check');
    else if (!kinds.has(x.kind)) bad(`slice test ${x.id}`, `kind must be one of ${[...kinds].join(', ')}`);
  }

  const stations = [...missions.values()].filter(m => m.station);
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const [a, b] = [stations[i], stations[j]];
      const w = `stations ${a.id} and ${b.id}`;
      for (const f of ['system', 'verb', 'math']) if (norm(a.station[f]) === norm(b.station[f])) bad(w, `have the same ${f}`);
      for (const f of ['system', 'verb']) {
        const shared = words(a.station[f]).filter(x => words(b.station[f]).includes(x));
        if (shared.length) bad(w, `share "${shared.join('", "')}" in ${f}`);
      }
    }
  }
  for (const [id, ms] of gradedIn) if (ms.size < 2) bad(`skill ${id}`, `is graded in ${ms.size} mission${ms.size === 1 ? '' : 's'}; it needs at least 2`);
  for (const id of wonders.keys()) if (!used.wonders.has(id)) bad(`wonder moment ${id}`, 'no mission causes it');
  for (const id of cast.keys()) if (!used.cast.has(id)) bad(`cast ${id}`, 'appears in no mission');
  for (const id of creatures.keys()) if (!used.creatures.has(id)) bad(`creature ${id}`, 'appears in no mission and isn\'t ambient');
  for (const id of places.keys()) if (!used.places.has(id)) bad(`place ${id}`, 'no mission uses it');
  for (const id of errors.keys()) if (!used.errors.has(id)) bad(`error ${id}`, 'no mission uses it');
}

function checkNumbers(m, skills, cast, bad) {
  const w = `mission ${m.id}`;
  const families = m.numbers?.families;
  if (families) {
    const mine = new Set(list(m.skills).map(s => s.id));
    const askers = new Set(list(m.assets?.characters));
    for (const f of list(families)) {
      const s = skills.get(f.skill);
      if (!s) { bad(w, `question family for unknown skill "${f.skill}"`); continue; }
      if (!mine.has(f.skill)) bad(w, `question family for ${f.skill}, which the mission doesn't list`);
      if (!cast.has(f.asker)) bad(w, `question family asked by unknown character "${f.asker}"`);
      else if (!askers.has(f.asker)) bad(w, `${f.asker} asks questions but isn't in the mission's characters`);
      for (const k of ['about', 'answer_on']) if (!text(f[k])) bad(w, `${f.asker}'s question family is missing ${k}`);
      const r = f.range;
      if (!Array.isArray(r) || r.length !== 2 || r[0] < s.range[0] || r[1] > s.range[1] || r[0] > r[1]) {
        bad(w, `${f.asker}'s ${f.skill} range ${JSON.stringify(r)} isn't inside the skill's range ${JSON.stringify(s.range)}`);
      }
    }
    for (const s of list(m.skills)) {
      if (isGraded(s) && s.graded.trim() !== 'every answer' && !list(families).some(f => f.skill === s.id)) {
        bad(w, `grades ${s.id} but has no question family for it`);
      }
    }
    return;
  }
  const check = NUMBER_CHECKS[m.id];
  if (!check) return bad(w, 'has no arithmetic check for its first-play numbers in tools/slice/contract.mjs');
  let results;
  try {
    results = check(m.numbers?.first_play ?? {});
  } catch {
    return bad(w, 'numbers.first_play is missing something its arithmetic check needs');
  }
  for (const [ok, msg] of results) if (!ok) bad(w, `numbers: ${msg}`);
}

function checkGroups(g, c, bad) {
  const groups = list(g.groups);
  if (groups.map(x => x?.letter).join() !== LETTERS.join()) bad(GROUPS, 'groups must be the 41 letters A to OO, once each, in order');
  const keys = ['letter', 'about', 'items', 'standards', 'core_in', 'notes', 'slice', 'later'];
  for (const x of groups) {
    const w = `IXL group ${x?.letter}`;
    for (const k of Object.keys(x ?? {})) if (!keys.includes(k)) bad(w, `unknown key "${k}"`);
    if (!text(x?.about)) bad(w, 'missing about');
    if (!(Number.isInteger(x?.items) && x.items > 0)) bad(w, 'items must be a whole number above 0');
    checkStandards(x?.standards ?? {}, w, bad, false);
    if (!Array.isArray(x?.core_in)) bad(w, 'core_in must be a list');
    for (const set of list(x?.core_in)) {
      if (!GRADE1[set]) bad(w, `core_in has unknown set "${set}"`);
      else if (!list(x.standards?.[set]).length) bad(w, `is core in ${set} but lists no ${set} codes`);
    }
  }
  const total = sum(groups.map(x => (Number.isInteger(x?.items) ? x.items : 0)));
  if (total !== g.total_items) bad(GROUPS, `items add up to ${total}, not total_items (${g.total_items})`);

  const named = new Set(list(c.skills).flatMap(s => list(s.ixl)));
  for (const x of groups) {
    if (named.has(x?.letter) && !text(x.slice)) bad(`IXL group ${x.letter}`, 'a slice skill names it, so say what the slice covers (slice)');
    if (!named.has(x?.letter) && x?.slice !== undefined) bad(`IXL group ${x?.letter}`, 'has a slice note, but no slice skill names it');
  }

  const covered = Object.fromEntries(Object.keys(GRADE1).map(set => [set, new Set()]));
  for (const x of groups) for (const set of Object.keys(GRADE1)) for (const code of list(x?.standards?.[set])) covered[set].add(code);
  for (const u of list(g.uncovered)) {
    const w = `uncovered ${u?.code}`;
    if (!GRADE1[u?.set]) { bad(w, `unknown set "${u?.set}"`); continue; }
    if (!GRADE1[u.set].includes(u.code)) bad(w, `isn't a grade 1 ${SET_NAMES[u.set]} code`);
    for (const k of ['what', 'where']) if (!text(u[k])) bad(w, `missing ${k}`);
    covered[u.set].add(u.code);
  }
  for (const [set, codes] of Object.entries(GRADE1)) {
    for (const code of codes) if (!covered[set].has(code)) bad(GROUPS, `${SET_NAMES[set]} ${code} is in no group and isn't listed as uncovered`);
  }
}

// ---- Generated files ----

const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const table = (head, rows) => [
  `| ${head.join(' | ')} |`,
  `|${head.map(() => '---').join('|')}|`,
  ...rows.map(r => `| ${r.map(cell).join(' | ')} |`),
].join('\n');
const bullets = xs => list(xs).map(x => `- ${x}`).join('\n');
const made = (c, extra = '') => `Made by \`tools/slice/contract.mjs\` from the slice contract (\`${CONTRACT}\`), version ${c.version}${extra}. Don't edit it by hand: change the source and run \`npm run slice:generate\`.`;
const doc = blocks => `${blocks.filter(b => b !== '').join('\n\n')}\n`;

const names = ms => ms.map(m => m.name).join('; ');   // mission names can contain commas
const end = x => (/[.!?]"?$/.test(x.trim()) ? x.trim() : `${x.trim()}.`);   // a sentence ends once

function overviewMd(c) {
  const places = new Map(list(c.places).map(p => [p.id, p]));
  const islands = new Map(list(c.islands).map(i => [i.id, i]));
  const skills = (m, graded) => list(m.skills).filter(s => isGraded(s) === graded).map(s => s.id).join(', ') || '—';
  const station = m => {
    const st = m.station ?? list(c.missions).find(x => x.id === m.same_station_as)?.station;
    return st ? `${st.system}; ${st.verb}; ${st.math}${m.same_station_as ? ` (the ${m.same_station_as} station again)` : ''}` : '—';
  };
  return doc([
    '# Slice overview',
    made(c),
    `${list(c.missions).length} missions in story order. Missions with the same order number can be played in any order; "requires" says what must come first. A station is the mission's system, verb and kind of math.`,
    table(['Order', 'Mission', 'Where', 'Requires', 'Station', 'Graded', 'Met, not graded', 'Wonder moments'], list(c.missions).map(m => [
      m.order,
      `${m.name} (\`${m.id}\`)`,
      m.island === 'both' ? `both islands, from ${places.get(m.place)?.name}` : `${islands.get(m.island)?.name}: ${places.get(m.place)?.name}`,
      list(m.requires).join(', ') || '—',
      station(m),
      hasSkills(m) ? skills(m, true) : '—',
      hasSkills(m) ? skills(m, false) : '—',
      list(m.wonder).join(', ') || '—',
    ])),
    '## Skills',
    table(['ID', 'Skill', 'Range'], list(c.skills).map(x => [x.id, x.name, `${x.range[0]} to ${x.range[1]}`])),
  ]);
}

function assetsMd(c) {
  const missions = list(c.missions);
  const inMissions = (key, id) => missions.filter(m => list(m.assets?.[key]).includes(id));
  const byMission = pick => missions
    .filter(m => list(pick(m)).length)
    .map(m => `### ${m.name} (\`${m.id}\`)\n\n${bullets(pick(m))}`);
  const ambient = new Set(list(c.ambient?.creatures));
  return doc([
    '# Slice asset list',
    made(c),
    'Hero assets get top Tripo quality; scenery can be lighter, procedural or reused (the user\'s answer: "Yes, hero vs scenery"). Counted objects are placed by code in exact numbers, and their countable parts are made in code, never baked into an AI-made mesh. Mission names in lists are separated by semicolons.',
    '## Characters (hero)',
    table(['ID', 'Name', 'Role', 'Missions'], list(c.cast).map(x => [x.id, x.name, x.role, names(inMissions('characters', x.id))])),
    '## Creatures (hero)',
    table(['ID', 'Name', 'What', 'Where'], list(c.creatures).map(x => [
      x.id, x.name, x.what, [names(inMissions('creatures', x.id)), ambient.has(x.id) ? 'ambient' : ''].filter(Boolean).join('; '),
    ])),
    '## Interactive objects and buildings (hero)',
    ...byMission(m => m.assets?.hero_props),
    '## Counted objects (placed by code)',
    ...byMission(m => m.counted),
    '## Scenery',
    ...byMission(m => m.assets?.scenery),
    '## Audio',
    ...byMission(m => m.assets?.audio),
    '## Ambient, across the slice',
    bullets([
      `Creatures: ${list(c.ambient?.creatures).map(id => list(c.creatures).find(x => x.id === id)?.name ?? id).join(', ')}`,
      ...list(c.ambient?.people).map(x => `People: ${x}`),
      ...list(c.ambient?.world).map(x => `World: ${x}`),
      ...list(c.ambient?.audio).map(x => `Audio: ${x}`),
    ]),
  ]);
}

function acceptanceSections(c) {
  const t = c.tassel.timings;
  const skills = new Map(list(c.skills).map(s => [s.id, s]));
  const errors = new Map(list(c.errors).map(e => [e.code, e]));
  const credit = Object.entries(c.mastery.credit_out_of_10).map(([k, v]) => `${k.replace('_', ' ')} ${v}`).join(', ');
  const sections = [];
  for (const m of list(c.missions)) {
    const tests = [];
    const add = (code, kind, check) => tests.push([`${m.id}.${code}`, kind, check]);
    add('SAVE', 'sampled', `Random tab kills at every step, each followed by a reload, never lose or repeat progress, and keep what the mission promises: ${end(m.saves)}`);
    add('MUTED', 'sampled', `With the sound off, a bot that follows only what's shown finishes the mission, and the picture prompt to turn the sound on appears. What's shown: ${end(m.sound_off)}`);
    add('CAMERA', 'sampled', `A bot finishes the mission without touching the camera. Any camera help can be skipped, leaves the controls live and lasts at most ${t.camera_help_max_s} seconds. Camera help here: ${end(m.camera)}`);
    add('INPUT', 'sampled', 'Bots finish the mission by touch alone (targets at least 2 cm; tap-then-tap, no drags or pinches), by keyboard and mouse, and by controller.');
    if (hasSkills(m)) {
      const wr = m.world_response;
      add('HONEST', 'formal', `Each outcome gives its own result and no other. ${OUTCOMES.filter(k => wr[k]).map(k => `${k.replace('_', ' ')[0].toUpperCase()}${k.replace('_', ' ').slice(1)}: ${end(wr[k])}`).join(' ')}`);
      add('COUNT', 'sampled', `Each counted object is its own instance with an ID; the rendered scene shows exactly the intended number, each visible and distinct from the station camera; nothing moves or hides in grass while it's being counted. Counted here: ${end(list(m.counted).join('; '))}`);
      add('LOCK', 'formal', 'The numbers are fixed when an attempt starts; weather and time of day change the situation only between attempts.');
      add('UNDO', 'sampled', 'Undo and reset work at every step until the station is solved, and a restoration stays restored.');
      add('ATOMIC', 'sampled', 'A reload during an attempt resumes it with the same seed, numbers and object IDs; a reload after it never repeats it; the world\'s change and the learning record are always saved together.');
      add('TASSEL', 'formal', `Help climbs one level at a time. No level says the answer, and Tassel never places or removes a counted object. The levels here: ${end(HELP_LEVELS.map(k => `${k}: ${m.help[k]}`).join('; '))}`);
      add('TOGETHER', 'sampled', 'A bot that takes help up to "together" on every attempt finishes the mission, making every math move itself.');
      add('SAME-MATH', 'sampled', 'The same intended moves give the same quantities, results and learning credit in every quality tier, lighting and camera angle, by tap or by drag.');
      add('NUMERALS', 'sampled', `The machine's numbers change as the child moves the real objects and always match the world's state at every step. Shown here: ${end(m.machine_numbers)}`);
      if (list(m.errors).length) {
        add('ERRORS', 'formal', `Each likely mistake is recognized from its pattern and gets its response. ${list(m.errors).map(code => {
          const e = errors.get(code);
          return `${code}, when ${e.when}: level ${e.level}, ${end(e.response)}`;
        }).join(' ')}`);
      }
      for (const s of list(m.skills).filter(isGraded)) {
        add(`GRADE-${s.id}`, 'formal', `${s.id} (${skills.get(s.id).name}) is graded ${s.graded}. Credit follows the help used (${credit}), and the evidence record gets every field it lists.`);
      }
      if (list(m.skills).some(isGraded)) add('CUES', 'formal', 'During checks that decide independent and above, the station\'s helpful cues stay off until the child commits.');
      if (list(m.how_did_you_know).length) {
        add('HOW', 'formal', `After the repair, a skippable replay of at most ${t.replay_max_s} seconds follows the objects back to the child's moves, then Tassel asks "How did you know?" with three pictures. The answer is logged as a reported strategy and never graded. The pictures: ${end(m.how_did_you_know.join('; '))}`);
      }
    }
    if (text(m.reactions)) add('REMEMBER', 'sampled', `Townsfolk react to what this child actually did, and still remember it after a reload. Here: ${end(m.reactions)}`);
    for (const x of list(m.tests)) tests.push([x.id, x.kind, x.check]);
    sections.push({ title: `${m.name} (\`${m.id}\`)`, tests });
  }

  const tests = [];
  const add = (id, kind, check) => tests.push([id, kind, check]);
  add('slice.STORY', 'sampled', '200 randomized bot runs finish the slice with 0 stuck states, in every order the missions\' requirements allow.');
  add('slice.NO-FAIL', 'sampled', `Game state has no health, death, stamina, timers, points, streaks or reward currencies, and falls from hundreds of edge points all return the child to safe ground within ${t.fall_return_max_s} seconds with nothing lost.`);
  add('slice.VOICED', 'formal', 'Every line in the line bank has a voice file and a caption, every line type has at least 3 variants, and the same line never plays twice in a row.');
  add('slice.SPEED', 'formal', 'No timing changes credit, difficulty or anything a child or parent sees; only the long-pause flag is kept.');
  add('slice.TASSEL-TIMING', 'formal', `No cue comes within ${t.first_cue_after_s} seconds of a new problem. Unprompted lines are at least ${t.unprompted_line_gap_s} seconds apart. Help is offered only when the child is stuck: no progress for ${t.stuck_no_progress_s.below_independent} seconds (${t.stuck_no_progress_s.independent_and_above} at independent and above), or ${t.stuck_mismatches} mismatches in a row. Asked-for help climbs one level per tap, at least ${t.help_request_gap_s} seconds apart. After a declined offer Tassel stays quiet for ${t.declined_offer_quiet_s} seconds. Except to rescue, Tassel is quiet during: ${end(list(c.tassel.quiet_during).join('; '))}`);
  add('slice.TASSEL-LINES', 'formal', `Tassel never says an answer, never says "wrong" and never places or removes a counted object; praise names the process; Tassel fetches ${end(c.tassel.fetches)}`);
  add('slice.MUDDLERS', 'formal', `Muddlers appear ${c.muddlers.when}. A carried-off bead is always in the nest nearby, and a Muddler moment never changes a stage.`);
  add('slice.DIZZY', 'formal', `Dizzy checks happen ${c.tassel.dizzy_checks.when}, and never change a stage.`);
  for (const b of list(c.beads)) add(`slice.BEADS-${b.id}`, 'formal', b.rule);
  add('slice.MASTERY', 'formal', 'Bot learners move through the six stages exactly as the mastery rules say; bots with known misconceptions get the matching error codes; the cue-watching and hint-abusing bots never reach independent.');
  add('slice.EVIDENCE', 'formal', `The evidence record stays ${c.evidence_record.where}, holds exactly the listed fields, and never holds ${end(list(c.evidence_record.never).join(', '))}`);
  add('slice.SAVES', 'sampled', '1,000 random tab kills give 0 corrupted saves; profiles on a shared device never mix; a save code restores progress on another device; saves survive a game update through tested migrations.');
  for (const x of list(c.slice_tests)) add(x.id, x.kind, x.check);
  for (const wm of list(c.wonder_moments)) {
    const where = names(list(c.missions).filter(m => list(m.wonder).includes(wm.id)));
    add(`wonder.${wm.id}`, 'device', `"${wm.directive}" Captured in real play on a strong machine and on a school device, with the controls live and any camera help skippable and at most ${t.camera_help_max_s} seconds. Caused by: ${wm.caused_by}. Where: ${end(where)}`);
  }
  sections.push({ title: 'Across the slice', tests });
  return sections;
}

function acceptanceMd(c) {
  const sections = acceptanceSections(c);
  const all = sections.flatMap(s => s.tests);
  const byKind = Object.keys(c.evidence_kinds).map(k => `${all.filter(x => x[1] === k).length} ${k}`).join(', ');
  return doc([
    '# Slice acceptance tests',
    made(c),
    `Every mission is done only when all of its tests pass, and the slice only when every test here passes. ${all.length} tests: ${byKind}. The kinds of evidence:`,
    bullets(Object.entries(c.evidence_kinds).map(([k, v]) => `**${k}**: ${v}`)),
    ...sections.map(s => `## ${s.title}\n\n${table(['ID', 'Kind', 'Check'], s.tests)}`),
  ]);
}

function checklistMd(g, c) {
  const missions = list(c.missions);
  const codes = (st, set) => {
    const main = list(st?.[set]);
    if (set !== 'ccss') return main.join(', ') || '—';
    return [...main, ...list(st?.ccss_bridge).map(x => `${x} (K)`), ...list(st?.ccss_later).map(x => `${x} (grade 2)`)].join(', ') || '—';
  };
  const core = x => list(x.core_in).map(s => SET_SHORT[s]).join(', ') || 'none';
  const groups = list(g.groups);
  const inSlice = groups.filter(x => x.slice);
  const rows = groups.map(x => {
    const skills = list(c.skills).filter(s => list(s.ixl).includes(x.letter)).map(s => s.id);
    const slice = x.slice
      ? `In the slice: ${x.slice}. Skills: ${skills.join(', ')}.`
      : `After the slice (M5+)${x.later ? `. Plan hook: ${x.later}` : ''}.`;
    return [x.letter, x.about + (x.notes ? `. *Note: ${x.notes}.*` : ''), x.items, codes(x.standards, 'ccss'), codes(x.standards, 'tx'), codes(x.standards, 'fl'), core(x), slice];
  });
  const partial = groups.filter(x => list(x.core_in).length < 3);
  const meets = (s, graded) => missions.filter(m => list(m.skills).some(x => x.id === s.id && isGraded(x) === graded));
  return doc([
    '# IXL first-grade checklist',
    made(c, ` and \`${GROUPS}\``),
    'IXL\'s first-grade math list (`docs/brief/ixl-grade1-math.pdf`) is an internal checklist only, coded by letter. IXL\'s wording, questions and brand never appear in the game; the descriptions here are our own words. Common Core grade 1 is the backbone, Texas and Florida codes are kept for every group, and the standards switch uses "Grade 1 core in" to decide which groups sit on each island\'s main path (the plan).',
    '## Summary',
    bullets([
      `${groups.length} groups, ${g.total_items} items.`,
      `The slice touches ${inSlice.length} groups, each in part: ${inSlice.map(x => x.letter).join(', ')}. The rest come after the slice (M5+).`,
      `Grade 1 core in all three sets: ${groups.filter(x => list(x.core_in).length === 3).length} groups.`,
      ...partial.map(x => `${x.letter}: grade 1 core in ${core(x)}${x.notes ? ` (${x.notes})` : ''}.`),
    ]),
    '## Groups',
    'CC = Common Core grade 1, with kindergarten (K) and grade 2 codes noted; TX = Texas TEKS §111.3, grade 1; FL = Florida B.E.S.T., grade 1.',
    table(['Group', 'What it covers', 'Items', 'Common Core', 'Texas', 'Florida', 'Grade 1 core in', 'Where in the game'], rows),
    '## Grade 1 standards, or parts of them, that no group covers',
    table(['Set', 'Code', 'What', 'Where in the game'], list(g.uncovered).map(u => [SET_NAMES[u.set], u.code, u.what, u.where])),
    '## The slice\'s skills',
    'Mission names are separated by semicolons.',
    table(['Skill', 'Range', 'Common Core', 'Texas', 'Florida', 'IXL groups', 'Graded in', 'Also met in (not graded)'], list(c.skills).map(s => [
      `${s.id}: ${s.name}`, `${s.range[0]} to ${s.range[1]}`, codes(s.standards, 'ccss'), codes(s.standards, 'tx'), codes(s.standards, 'fl'),
      list(s.ixl).join(', '), names(meets(s, true)), names(meets(s, false)) || '—',
    ])),
  ]);
}

// ---- Self-test ----

// Planted mistakes the check must catch: [what, the problem it must report, the change]. A change is a
// function that edits parsed copies (c = contract, g = groups, m = a mission by ID), or {contract} or
// {groups}, a function that edits the file's text (for mistakes only the YAML text can show).
const MUTATIONS = [
  ['an unquoted on', /unquoted "on"/, { contract: t => t.replace('direction: [up, down]', 'direction: [on, down]') }],
  ['an unquoted IXL letter N', /unquoted "N"/, { groups: t => t.replace('letter: "N"', 'letter: N') }],
  ['text split by a comma in a list', /unbalanced brackets/, { contract: t => t.replace('["the windmill (tower, rotor with 7 sockets, scaffold)"', '[the windmill (tower, rotor with 7 sockets, scaffold)') }],
  ['a duplicate key', /unique/i, { contract: t => t.replace('    name: Gearlings home\n', '    name: Gearlings home\n    name: Gearlings again\n') }],
  ['Gearlings that don\'t fill the perches', /fill the perches/, (c, g, m) => { m('roost').numbers.first_play.home = 4; }],
  ['first-play numbers with a part missing', /missing something its arithmetic check needs/, (c, g, m) => { delete m('roost').numbers.first_play.runaways; }],
  ['a missing brace with no hiding place', /one hiding place per missing brace/, (c, g, m) => { m('windmill').numbers.first_play.braces.pop(); }],
  ['oven cups that break the bead count', /spool minus the oven cups/, (c, g, m) => { m('bridge').numbers.first_play.oven_cups = 4; }],
  ['two stones with the same holes', /different number of holes/, (c, g, m) => { m('stones').numbers.first_play.holes[1] = 2; }],
  ['a balance that isn\'t true', /balance must be true/, (c, g, m) => { m('mill').numbers.first_play.balance.answer = 3; }],
  ['a herd that starts at a vent', /must not start beside a vent/, (c, g, m) => { m('pasture').numbers.first_play.herd_start = 9; }],
  ['a route that misses a vent', /stop once at each vent/, (c, g, m) => { m('pasture').numbers.first_play.one_route[0] = 'down 2'; }],
  ['a gust that doesn\'t split exactly', /exactly fill one gust/, (c, g, m) => { m('shared-wind').numbers.first_play.gust = 11; }],
  ['a Windwell need with no knot', /must call for a knot/, (c, g, m) => { m('windwell').numbers.first_play.need = 9; }],
  ['a winch that isn\'t a teen number', /teen number/, (c, g, m) => { m('windmill-return').numbers.first_play.winch.need = 20; }],
  ['a question range outside its skill', /isn't inside the skill's range/, (c, g, m) => { m('town-questions').numbers.families.find(f => f.skill === 'S3').range = [0, 12]; }],
  ['a question family for a skill the mission lacks', /which the mission doesn't list/, (c, g, m) => { m('town-questions').skills = m('town-questions').skills.filter(s => s.id !== 'S8'); }],
  ['a graded skill with no question family', /grades S1 but has no question family/, (c, g, m) => { m('town-questions').numbers.families = m('town-questions').numbers.families.filter(f => f.skill !== 'S1'); }],
  ['an asker who isn\'t in the mission', /wren asks questions but isn't in the mission's characters/, (c, g, m) => { m('town-questions').assets.characters = m('town-questions').assets.characters.filter(x => x !== 'wren'); }],
  ['a duplicate skill ID', /duplicate id "S1"/, c => { c.skills[1].id = 'S1'; }],
  ['an unknown place', /unknown place "haven\.loft"/, (c, g, m) => { m('roost').also_at.push('haven.loft'); }],
  ['a mission on the wrong island', /isn't on haven/, (c, g, m) => { m('roost').place = 'meadow.stones'; }],
  ['a mission that requires a later one', /doesn't come earlier/, (c, g, m) => { m('roost').requires = ['windwell']; }],
  ['an unknown mission field', /unknown field "machine_number"/, (c, g, m) => { m('roost').machine_number = 'tallies'; }],
  ['a math mission with no machine numbers', /missing machine_numbers/, (c, g, m) => { delete m('windmill').machine_numbers; }],
  ['a math field on a story mission', /"help" belongs only to missions with skills/, (c, g, m) => { m('arrival').help = m('roost').help; }],
  ['both station and same_station_as', /exactly one of station and same_station_as/, (c, g, m) => { m('windmill-return').station = m('windmill').station; }],
  ['same_station_as pointing at a story mission', /isn't a mission with a station/, (c, g, m) => { m('windmill-return').same_station_as = 'arrival'; }],
  ['a station that doesn\'t say why it needs the world', /station\.needs_world is missing/, (c, g, m) => { delete m('stones').station.needs_world; }],
  ['a help line with a digit', /help\.strategy contains a digit/, (c, g, m) => { m('roost').help.strategy = 'How many are still out? 7?'; }],
  ['help levels out of order', /help must give levels 2 to 6, in order/, (c, g, m) => { const { attention, ...rest } = m('roost').help; m('roost').help = { ...rest, attention }; }],
  ['an error response with a digit', /response contains a digit/, c => { c.errors[0].response = 'Count all 7 again.'; }],
  ['an error level off the ladder', /level must be 2 to 6/, c => { c.errors[0].level = 7; }],
  ['two world responses the same', /world responses must all differ/, (c, g, m) => { const wr = m('windmill').world_response; wr.too_many = wr.too_few; }],
  ['a station with no wrong-amount response', /needs too_few and too_many, or mismatch/, (c, g, m) => { const wr = m('windmill').world_response; delete wr.too_many; delete wr.mismatch; }],
  ['two stations sharing a verb word', /share "find" in verb/, (c, g, m) => { m('pasture').station.verb = 'find bells'; }],
  ['two stations with the same math', /have the same math/, (c, g, m) => { m('stones').station.math = m('mill').station.math; }],
  ['a skill graded in one mission only', /skill S7: is graded in 1 mission;/, (c, g, m) => { m('town-questions').skills.find(s => s.id === 'S7').graded = 'never'; }],
  ['a graded mission without three pictures', /exactly 3 pictures/, (c, g, m) => { m('stones').how_did_you_know.pop(); }],
  ['a picture with a digit', /picture .* contains a digit/, (c, g, m) => { m('stones').how_did_you_know[0] = 'I counted 5 holes'; }],
  ['credit that rises with more help', /scaffold \(5\) is more than strategy/, c => { c.mastery.credit_out_of_10.scaffold = 5; }],
  ['credit that isn\'t a whole number', /whole numbers from 0 to 10/, c => { c.mastery.credit_out_of_10.attention = 6.5; }],
  ['the mastery stages out of order', /the blueprint's six, in order/, c => { c.mastery.stages.reverse(); }],
  ['a first cue sooner than the plan', /first_cue_after_s: must be 8/, c => { c.tassel.timings.first_cue_after_s = 6; }],
  ['camera help longer than the limit', /over the 8-second limit/, (c, g, m) => { m('stones').camera = 'a framing of the whole row, at most 9 seconds'; }],
  ['a cast member in no mission', /cast zed: appears in no mission/, c => { c.cast.push({ id: 'zed', name: 'Zed', role: 'nobody' }); }],
  ['a place no mission uses', /place haven\.loft: no mission uses it/, c => { c.places.push({ id: 'haven.loft', name: 'the loft', island: 'haven' }); }],
  ['a wonder moment no mission causes', /wonder moment crest-islands: no mission causes it/, c => { for (const x of c.missions) x.wonder = list(x.wonder).filter(w => w !== 'crest-islands'); }],
  ['an error no mission uses', /error EQ-ORDER: no mission uses it/, c => { for (const x of c.missions) if (x.errors) x.errors = x.errors.filter(e => e !== 'EQ-ORDER'); }],
  ['a test with an unknown kind', /kind must be one of/, (c, g, m) => { m('roost').tests[0].kind = 'vibes'; }],
  ['a duplicate test ID', /duplicate test id/, (c, g, m) => { m('roost').tests[1].id = m('roost').tests[0].id; }],
  ['a mission test with a generated test\'s ID', /two tests share the ID "roost\.SAVE"/, (c, g, m) => { m('roost').tests[0].id = 'roost.SAVE'; }],
  ['a slice test with an unknown kind', /slice test slice\.GATES: kind must be one of/, c => { c.slice_tests.find(x => x.id === 'slice.GATES').kind = 'vibes'; }],
  ['an IXL letter that doesn\'t exist', /"PP" is not an IXL group letter/, c => { c.skills[0].ixl.push('PP'); }],
  ['a Texas code that isn\'t grade 1', /1\.10\(A\) is not a grade 1 Texas code/, c => { c.skills[0].standards.tx.push('1.10(A)'); }],
  ['a kindergarten code that isn\'t real', /K\.XX\.A\.1 in ccss_bridge is not a kindergarten/, c => { c.skills[0].standards.ccss_bridge.push('K.XX.A.1'); }],
  ['item counts that don\'t add up', /add up to 357, not total_items \(358\)/, (c, g) => { g.total_items = 358; }],
  ['a grade 1 code in no group and not listed', /Texas 1\.3\(F\) is in no group/, (c, g) => { g.uncovered = g.uncovered.filter(u => u.code !== '1.3(F)'); }],
  ['a slice group without a slice note', /group A: a slice skill names it/, (c, g) => { delete g.groups[0].slice; }],
  ['a slice note on a group no skill names', /group P: has a slice note/, (c, g) => { g.groups.find(x => x.letter === 'P').slice = 'something'; }],
  ['groups out of order', /the 41 letters A to OO, once each, in order/, (c, g) => { [g.groups[0], g.groups[1]] = [g.groups[1], g.groups[0]]; }],
  ['core in a set with no codes', /is core in tx but lists no tx codes/, (c, g) => { g.groups.find(x => x.letter === 'GG').core_in = ['tx']; }],
];

function selftest(contractText, groupsText) {
  const base = checkTexts(contractText, groupsText);
  if (base.problems.length) return [`the real files have ${base.problems.length} problems; fix them first (npm run slice:check)`];
  const fresh = () => JSON.parse(JSON.stringify([base.contract, base.groups]));
  const failed = [];
  for (const [what, expect, change] of MUTATIONS) {
    let problems;
    try {
      if (typeof change === 'function') {
        const [c, g] = fresh();
        change(c, g, id => c.missions.find(x => x.id === id));
        problems = checkObjects(c, g);
      } else {
        const ct = change.contract ? change.contract(contractText) : contractText;
        const gt = change.groups ? change.groups(groupsText) : groupsText;
        if (ct === contractText && gt === groupsText) throw new Error('the text to change is gone');
        problems = checkTexts(ct, gt).problems;
      }
    } catch (e) {
      failed.push(`${what}: the planted mistake couldn't be made (${e.message}); update the self-test`);
      continue;
    }
    if (!problems.some(x => expect.test(x))) failed.push(`${what}: not caught${problems.length ? ` (it found: ${problems[0]})` : ''}`);
  }
  return failed;
}

// ---- Main ----

const mode = process.argv[2];
if (!['check', 'generate', 'selftest'].includes(mode)) {
  console.error('Usage: node tools/slice/contract.mjs check | generate | selftest');
  process.exit(2);
}
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const fail = (title, lines) => {
  console.error(title);
  for (const x of lines) console.error(` - ${x}`);
  process.exit(1);
};

if (mode === 'selftest') {
  const failed = selftest(read(CONTRACT), read(GROUPS));
  if (failed.length) fail(`Slice check self-test: ${failed.length} of ${MUTATIONS.length} planted mistakes went wrong:`, failed);
  console.log(`Slice check self-test: all ${MUTATIONS.length} planted mistakes were caught.`);
  process.exit(0);
}

const { contract, groups, problems } = checkTexts(read(CONTRACT), read(GROUPS));
const report = () => fail(`Slice contract check found ${problems.length} problem${problems.length === 1 ? '' : 's'}:`, problems);
if (problems.length) report();

const outputs = { [OVERVIEW]: overviewMd(contract), [ASSETS]: assetsMd(contract), [ACCEPTANCE]: acceptanceMd(contract), [CHECKLIST]: checklistMd(groups, contract) };
for (const [rel, content] of Object.entries(outputs)) {
  const path = join(ROOT, rel);
  if (mode === 'generate') {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    continue;
  }
  let current = null;
  try {
    current = readFileSync(path, 'utf8');
  } catch {
    // missing: reported below
  }
  if (current !== content) problems.push(`${rel}: ${current === null ? 'missing' : 'out of date'}; run npm run slice:generate`);
}
if (problems.length) report();
const math = list(contract.missions).filter(hasSkills).length;
console.log(`Slice contract ${contract.version}: ${list(contract.missions).length} missions (${math} with math), ${list(contract.skills).length} skills, ${list(groups.groups).length} IXL groups. All checks pass${mode === 'generate' ? '; generated files written' : ''}.`);
