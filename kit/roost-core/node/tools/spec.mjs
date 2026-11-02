// Reads every value roost-core needs from kit/m1-roost.yaml, naming the YAML path of anything that is
// missing or worded differently. gen-spec-data.mjs writes src/spec-data.ts from it, and the golden-case
// sources (node/cases/) read the same values, so a change to the YAML reaches both without code changes.
//
// Nothing here is a rule of its own: each value is read from the words of the YAML, and the cross-checks
// only make sure two places in the YAML that state the same thing still agree.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import YAML from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOST_CORE_DIR = resolve(here, '..', '..');
export const KIT_DIR = resolve(ROOST_CORE_DIR, '..');
export const DEFAULT_YAML = resolve(KIT_DIR, 'm1-roost.yaml');

export class SpecError extends Error {
  constructor(path, message) {
    super(`kit/m1-roost.yaml ${path}: ${message}`);
    this.name = 'SpecError';
    this.yamlPath = path;
  }
}

// --- reading paths like "tassel.help.offers.declined.what" or "test_hook.setups.list[start].what" ---------

function itemKey(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return undefined;
  for (const k of ['id', 'name', 'field', 'switch', 'level', 'line', 'group']) {
    if (typeof item[k] === 'string' || typeof item[k] === 'number') return String(item[k]);
  }
  if (typeof item.call === 'string') return item.call.replace(/\(.*$/, '');
  return undefined;
}

export function at(doc, path) {
  const parts = path.match(/[^.[\]]+|\[[^\]]*\]/g) ?? [];
  let node = doc;
  let walked = '';
  for (const part of parts) {
    if (part.startsWith('[')) {
      const want = part.slice(1, -1);
      if (!Array.isArray(node)) throw new SpecError(walked, `expected a list to pick [${want}] from`);
      const found = /^\d+$/.test(want) && !node.some((it) => itemKey(it) === want)
        ? node[Number(want)]
        : node.filter((it) => itemKey(it) === want);
      if (Array.isArray(found)) {
        if (found.length !== 1) throw new SpecError(walked + part, `expected exactly one item named ${want}, found ${found.length}`);
        node = found[0];
      } else {
        node = found;
      }
      walked += part;
    } else {
      walked += (walked ? '.' : '') + part;
      if (node === null || typeof node !== 'object' || Array.isArray(node) || !(part in node)) {
        throw new SpecError(walked, 'missing');
      }
      node = node[part];
    }
    if (node === undefined) throw new SpecError(walked, 'missing');
  }
  return node;
}

function text(doc, path) {
  const v = at(doc, path);
  if (typeof v !== 'string') throw new SpecError(path, 'expected text');
  return v.replace(/\s+/g, ' ').trim();
}

function int(doc, path) {
  const v = at(doc, path);
  if (!Number.isSafeInteger(v)) throw new SpecError(path, `expected a whole number, found ${JSON.stringify(v)}`);
  return v;
}

function list(doc, path) {
  const v = at(doc, path);
  if (!Array.isArray(v)) throw new SpecError(path, 'expected a list');
  return v;
}

// One match of `re` in the text at `path`, exactly once; returns the capture groups.
function once(doc, path, re) {
  const t = text(doc, path);
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const all = [...t.matchAll(g)];
  if (all.length !== 1) {
    throw new SpecError(path, `expected the words /${re.source}/ exactly once, found ${all.length} times in: ${t}`);
  }
  return all[0].slice(1);
}

// "1.5" seconds -> 1500 ms, exactly (no floating point).
export function secondsToMs(s, path) {
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(s);
  if (!m) throw new SpecError(path, `expected seconds as a plain number, found ${s}`);
  return Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
}

// "gearling.01 to gearling.10" -> ["gearling.01", ..., "gearling.10"], keeping the digits' width.
function expandRange(prefix, from, to, path) {
  if (from.length !== to.length) throw new SpecError(path, `range ${prefix}.${from} to ${prefix}.${to} changes digit width`);
  const a = Number(from);
  const b = Number(to);
  if (!(a <= b)) throw new SpecError(path, `range ${prefix}.${from} to ${prefix}.${to} runs backwards`);
  const out = [];
  for (let i = a; i <= b; i++) out.push(`${prefix}.${String(i).padStart(from.length, '0')}`);
  return out;
}

function sameList(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// --- the values ----------------------------------------------------------------------------------------

export function readSpec(yamlPath = DEFAULT_YAML) {
  const source = readFileSync(yamlPath, 'utf8');
  const doc = YAML.parse(source, { uniqueKeys: true, prettyErrors: true });
  const sha256 = createHash('sha256').update(source).digest('hex');

  const version = at(doc, 'version');
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new SpecError('version', `expected x.y.z, found ${JSON.stringify(version)}`);
  }

  // The perches, and the perch spots that hold them.
  const perchCount = int(doc, 'piece.numbers.perches');
  const perchText = text(doc, 'roost.perches.what');
  const perchRanges = [...perchText.matchAll(/\bperch\.(\d+) to perch\.(\d+)/g)];
  if (perchRanges.length === 0) throw new SpecError('roost.perches.what', 'expected "perch.NN to perch.NN" ranges in fill order');
  const perches = perchRanges.flatMap((m) => expandRange('perch', m[1], m[2], 'roost.perches.what'));
  if (perches.length !== perchCount || new Set(perches).size !== perches.length) {
    throw new SpecError('roost.perches.what', `the fill order names ${perches.length} distinct perches, piece.numbers.perches says ${perchCount}`);
  }
  const [spotFrom, spotTo] = once(doc, 'roost.perches.spots', /perch-spot\.(\d+) to perch-spot\.(\d+) in fill order/);
  if (expandRange('perch-spot', spotFrom, spotTo, 'roost.perches.spots').length !== perchCount) {
    throw new SpecError('roost.perches.spots', `does not name ${perchCount} perch spots`);
  }

  // The Gearlings and their groups.
  const [countWord, gPrefix, gFrom, gTo] = once(doc, 'gearlings.count', /^(\d+), .*?\b(gearling)\.(\d+) to gearling\.(\d+)/);
  const gearlings = expandRange(gPrefix, gFrom, gTo, 'gearlings.count');
  if (gearlings.length !== Number(countWord)) {
    throw new SpecError('gearlings.count', `says ${countWord} but names ${gearlings.length} ids`);
  }
  if (gearlings.length !== perchCount) {
    throw new SpecError('gearlings.count', `${gearlings.length} Gearlings for ${perchCount} perches`);
  }
  const homeAtStart = int(doc, 'piece.numbers.home_at_start');
  const runaways = list(doc, 'piece.numbers.runaways').map((r, i) => {
    const path = `piece.numbers.runaways[${i}]`;
    if (typeof r?.group !== 'string' || !/^[a-z][a-z-]*$/.test(r.group)) throw new SpecError(`${path}.group`, 'expected a group id');
    if (!Number.isSafeInteger(r.count) || r.count < 1) throw new SpecError(`${path}.count`, 'expected a whole number of at least 1');
    return { group: r.group, count: r.count };
  });
  const runawayGroups = runaways.map((r) => r.group);
  const whoIsWhere = at(doc, 'gearlings.who_is_where');
  const groups = {};
  const homeList = list(doc, 'gearlings.who_is_where.home');
  groups.home = homeList;
  for (const r of runaways) {
    const key = r.group.replace(/-/g, '_');
    if (!(key in whoIsWhere)) throw new SpecError(`gearlings.who_is_where.${key}`, `missing the ${r.group} group's Gearlings`);
    groups[r.group] = list(doc, `gearlings.who_is_where.${key}`);
    if (groups[r.group].length !== r.count) {
      throw new SpecError(`gearlings.who_is_where.${key}`, `lists ${groups[r.group].length} Gearlings, piece.numbers.runaways says ${r.count}`);
    }
  }
  if (homeList.length !== homeAtStart) {
    throw new SpecError('gearlings.who_is_where.home', `lists ${homeList.length}, piece.numbers.home_at_start says ${homeAtStart}`);
  }
  const grouped = Object.values(groups).flat();
  if (grouped.some((g) => typeof g !== 'string') || !sameList([...grouped].sort(), [...gearlings].sort()) || new Set(grouped).size !== grouped.length) {
    throw new SpecError('gearlings.who_is_where', 'the groups must hold every Gearling id exactly once');
  }
  const groupOf = Object.fromEntries(gearlings.map((g) => [g, Object.keys(groups).find((k) => groups[k].includes(g))]));

  // The tie order between groups, as pointing_the_way.nearest words it.
  const nearest = text(doc, 'tassel.pointing_the_way.nearest');
  const tieWords = runawayGroups.map((g) => g.replace(/-/g, ' ')).join(', ');
  if (!nearest.includes(`the order ${tieWords} decides`)) {
    throw new SpecError('tassel.pointing_the_way.nearest', `expected "the order ${tieWords} decides" (the order of piece.numbers.runaways)`);
  }

  // createRoost's own words agree with the numbers above.
  const createWhat = text(doc, 'roost_core.interface[createRoost].what');
  const [pc] = once(doc, 'roost_core.interface[createRoost].what', /perchCount is (\d+)/);
  if (Number(pc) !== perchCount) throw new SpecError('roost_core.interface[createRoost].what', `perchCount ${pc}, piece.numbers.perches ${perchCount}`);
  const [homeWords] = once(doc, 'roost_core.interface[createRoost].what', /homeAtStart is ((?:gearling\.\d+(?:, | and )?)+), which take/);
  const homeNamed = homeWords.split(/, | and /).filter(Boolean);
  if (!sameList(homeNamed, homeList)) {
    throw new SpecError('roost_core.interface[createRoost].what', `homeAtStart names ${homeNamed.join(' ')}, gearlings.who_is_where.home ${homeList.join(' ')}`);
  }
  const [homePerchFrom, homePerchTo] = once(doc, 'roost_core.interface[createRoost].what', /which take (perch\.\d+) to (perch\.\d+)/);
  if (homePerchFrom !== perches[0] || homePerchTo !== perches[homeList.length - 1]) {
    throw new SpecError('roost_core.interface[createRoost].what', `the home Gearlings should take ${perches[0]} to ${perches[homeList.length - 1]}`);
  }
  void createWhat;

  // The lines, and which of them are Tassel's.
  const lines = list(doc, 'audio.lines.ids');
  if (lines.some((l) => typeof l !== 'string' || !/^line\.[a-z0-9.-]+$/.test(l)) || new Set(lines).size !== lines.length) {
    throw new SpecError('audio.lines.ids', 'expected distinct line ids');
  }
  const tasselPrefix = 'line.tassel.';
  const tasselHelpLines = list(doc, 'tassel.help.levels').filter((l) => 'line' in l).map((l) => l.line);
  for (const l of tasselHelpLines) {
    if (!l.startsWith(tasselPrefix)) throw new SpecError('tassel.help.levels', `Tassel's line ${l} does not start with ${tasselPrefix}`);
    if (!lines.includes(l)) throw new SpecError('tassel.help.levels', `Tassel's line ${l} is not in audio.lines.ids`);
  }
  const rafiLines = [
    at(doc, 'rafi.intro_line.line'),
    ...list(doc, 'rafi.reactions.lines').map((l) => l.line),
    at(doc, 'rafi.cheer.line'),
  ];
  for (const l of rafiLines) {
    if (typeof l !== 'string' || l.startsWith(tasselPrefix)) throw new SpecError('rafi', `Rafi's line ${l} must not start with ${tasselPrefix}`);
    if (!lines.includes(l)) throw new SpecError('rafi', `Rafi's line ${l} is not in audio.lines.ids`);
  }

  // The help timings.
  const T = {};
  T.first_cue_ms = secondsToMs(once(doc, 'tassel.help.offers.first_cue.what', /in the first (\d+(?:\.\d+)?) seconds after reaching the roost/)[0], 'tassel.help.offers.first_cue.what');
  T.stuck_ms = secondsToMs(once(doc, 'tassel.help.offers.stuck.what', /stuck after (\d+(?:\.\d+)?) seconds without progress/)[0], 'tassel.help.offers.stuck.what');
  T.offer_open_ms = secondsToMs(once(doc, 'tassel.help.offers.declined.what', /not taken within (\d+(?:\.\d+)?) seconds counts as declined/)[0], 'tassel.help.offers.declined.what');
  T.declined_quiet_ms = secondsToMs(once(doc, 'tassel.help.offers.declined.what', /no new offer comes for (\d+(?:\.\d+)?) seconds/)[0], 'tassel.help.offers.declined.what');
  T.tap_gap_ms = secondsToMs(once(doc, 'tassel.asking.what', /less than (\d+(?:\.\d+)?) seconds after the last tap that counted/)[0], 'tassel.asking.what');
  for (const [k, v] of Object.entries(T)) {
    // An offer that closed the moment it opened, or a tap gap of 0, would make the event order meaningless.
    if (!(v >= 1 && v <= 3_600_000)) throw new SpecError('tassel', `${k} = ${v} ms is outside 1 ms to 1 hour`);
  }

  // The help levels by id (tassel.help.levels), which of them last (tassel.help.offers.lasting) and the
  // level an offer starts at (tassel.help.offers.first_level).
  const levelIds = ['attention', 'strategy', 'scaffold', 'steps', 'together'];
  const levelList = list(doc, 'tassel.help.levels');
  const levels = {};
  for (const id of levelIds) {
    const item = levelList.find((l) => l?.id === id);
    if (!item || !Number.isSafeInteger(item.level)) throw new SpecError(`tassel.help.levels[${id}]`, 'missing, or without a whole-number level');
    levels[id] = item.level;
  }
  const levelNums = levelIds.map((id) => levels[id]);
  if (!levelNums.every((n, i) => i === 0 || n === levelNums[i - 1] + 1) || levelList.length !== levelIds.length) {
    throw new SpecError('tassel.help.levels', `expected ${levelIds.join(', ')} as consecutive levels and nothing else`);
  }
  const [lastWords] = once(doc, 'tassel.help.offers.lasting.what', /; ([a-z, ]+?) stay on until the roost is full/);
  const lastingIds = lastWords.split(/, | and /).map((w) => w.trim());
  if (!sameList(lastingIds, ['scaffold', 'steps', 'together'])) {
    throw new SpecError('tassel.help.offers.lasting.what', `expected scaffold, steps and together to stay on (roost-core's helpTarget is written for them), found ${lastingIds.join(', ')}`);
  }
  once(doc, 'tassel.help.offers.first_level', /^attention \(an offer starts at attention/);
  once(doc, 'tassel.help.offers.climbing.what', /Once together has been used, no more offers come/);

  // The way's points: the roof group's goal point switches with where the player stands.
  if (!runawayGroups.includes('roof')) throw new SpecError('piece.numbers.runaways', 'expected a roof group (tassel.pointing_the_way.goal_points)');
  once(doc, 'tassel.pointing_the_way.goal_points', /Roof group: anchor\.trellis_bottom while the player is on the ground, and the nearer roof Gearling not yet following while the player is on the roof or the trellis/);
  once(doc, 'tassel.pointing_the_way.goal_points', /The roost: anchor\.roost\./);
  at(doc, 'layout.anchors[anchor.roost]');
  at(doc, 'layout.anchors[anchor.trellis_bottom]');
  const playerPlaces = once(doc, 'roost_core.where', /whether the player is on the ([a-z]+), the ([a-z]+) or the ([a-z]+)/);
  if (!sameList(playerPlaces, ['ground', 'roof', 'trellis'])) {
    throw new SpecError('roost_core.where', `expected the ground, the roof or the trellis (the way's roof rule names them), found ${playerPlaces.join(', ')}`);
  }

  // How many refusals the snapshot keeps.
  const rules = list(doc, 'roost_core.rules');
  const keptHits = rules.map((r, i) => [i, typeof r === 'string' ? /keeps the last (\d+) in snapshot\(\)/.exec(r) : null]).filter(([, m]) => m);
  if (keptHits.length !== 1) throw new SpecError('roost_core.rules', `expected "keeps the last N in snapshot()" in exactly one rule, found ${keptHits.length}`);
  const refusalsKept = Number(keptHits[0][1][1]);

  // The setups.
  const everyBut = text(doc, 'test_hook.setups.every_setup_but_start');
  if (!/has had reachRoost\(\)/.test(everyBut)) {
    throw new SpecError('test_hook.setups.every_setup_but_start', 'expected "the setup\'s new roost has had reachRoost()"');
  }
  const [offersExcept] = once(doc, 'test_hook.setups.every_setup_but_start', /help offers are off .*?, except in ([a-z0-9-]+(?:(?:, | and )[a-z0-9-]+)*)\./);
  const offersOnBy = offersExcept.split(/, | and /);
  const [createOffers] = once(doc, 'roost_core.interface[createRoost].what', /offers is false in every setup but ([a-z0-9-]+(?:(?:, | and )[a-z0-9-]+)*) \(/);
  const offersOnByCreate = createOffers.split(/, | and /);
  const setupList = list(doc, 'test_hook.setups.list');
  const names = setupList.map((s, i) => {
    if (typeof s?.name !== 'string' || !/^[a-z0-9-]+$/.test(s.name)) throw new SpecError(`test_hook.setups.list[${i}].name`, 'expected a setup name');
    return s.name;
  });
  const first = names[0];
  if (first !== 'start' || !offersOnByCreate.includes(first)) {
    throw new SpecError('test_hook.setups.list', 'expected the start setup first, with offers on (roost_core.interface[createRoost].what)');
  }
  for (const n of [...offersOnBy, ...offersOnByCreate]) {
    if (!names.includes(n)) throw new SpecError('test_hook.setups', `offers are on in ${n}, which is not a setup`);
  }
  if (!sameList([...offersOnBy].sort(), offersOnByCreate.filter((n) => n !== first).sort())) {
    throw new SpecError('roost_core.interface[createRoost].what', `offers on in ${offersOnByCreate.join(', ')}, but test_hook.setups.every_setup_but_start says ${first} and ${offersOnBy.join(', ')}`);
  }
  const runawayIds = gearlings.filter((g) => groupOf[g] !== 'home');
  const followersOf = {};
  const pending = [];
  for (const s of setupList) {
    const path = `test_hook.setups.list[${s.name}].what`;
    const w = text(doc, path);
    let m;
    if (s.name === first) {
      if (!/just after the start control/.test(w)) throw new SpecError(path, 'expected "as just after the start control"');
      followersOf[s.name] = [];
    } else if (/\bnobody following\b/.test(w)) {
      followersOf[s.name] = [];
    } else if ((m = /following in the order (gearling)\.(\d+) to gearling\.(\d+)/.exec(w))) {
      followersOf[s.name] = expandRange(m[1], m[2], m[3], path);
    } else if ((m = /with ((?:gearling\.\d+(?:, |,? and ))+gearling\.\d+) following, in that order/.exec(w))) {
      followersOf[s.name] = m[1].split(/,? and |, /);
    } else if ((m = /^as ([a-z0-9-]+), with /.exec(w))) {
      pending.push([s.name, m[1], path]);
    } else {
      throw new SpecError(path, 'cannot tell who follows: expected "nobody following", "with gearling.NN, ... and gearling.NN following, in that order", "following in the order gearling.NN to gearling.NN", or "as <setup>, with ..."');
    }
  }
  for (const [name, like, path] of pending) {
    if (!(like in followersOf)) throw new SpecError(path, `"as ${like}" names no setup with its own followers`);
    followersOf[name] = [...followersOf[like]];
  }
  const setups = {};
  for (const name of names) {
    const followers = followersOf[name];
    for (const g of followers) {
      if (!runawayIds.includes(g)) throw new SpecError(`test_hook.setups.list[${name}].what`, `${g} is not a runaway`);
    }
    if (new Set(followers).size !== followers.length) throw new SpecError(`test_hook.setups.list[${name}].what`, 'names a follower twice');
    const reached = name !== first;
    const offers = name === first || offersOnBy.includes(name);
    const calls = reached ? [['reachRoost'], ...followers.map((g) => ['follow', g])] : [];
    setups[name] = { offers, calls };
  }

  return {
    yamlPath,
    sha256,
    version,
    perchCount,
    homeAtStart: [...homeList],
    gearlings,
    perches,
    groups,
    groupOf,
    runawayGroups,
    lines,
    tasselPrefix,
    timings: {
      first_cue_ms: T.first_cue_ms,
      stuck_ms: T.stuck_ms,
      offer_open_ms: T.offer_open_ms,
      declined_quiet_ms: T.declined_quiet_ms,
      tap_gap_ms: T.tap_gap_ms,
    },
    refusalsKept,
    setups,
    levels,
    anchors: { roost: 'anchor.roost', trellis_bottom: 'anchor.trellis_bottom' },
    roofGroup: 'roof',
    places: playerPlaces,
    // Where each value came from, for the generated file's comments.
    paths: {
      version: 'version',
      perchCount: 'piece.numbers.perches; roost_core.interface[createRoost].what',
      homeAtStart: 'gearlings.who_is_where.home; roost_core.interface[createRoost].what',
      gearlings: 'gearlings.count',
      perches: 'roost.perches.what',
      groups: 'gearlings.who_is_where; piece.numbers.runaways',
      runawayGroups: 'piece.numbers.runaways; tassel.pointing_the_way.nearest',
      lines: 'audio.lines.ids',
      tasselPrefix: 'tassel.help.levels[].line (kit/roost-core/DESIGN.md: the ids that start with line.tassel.)',
      first_cue_ms: 'tassel.help.offers.first_cue.what',
      stuck_ms: 'tassel.help.offers.stuck.what',
      offer_open_ms: 'tassel.help.offers.declined.what',
      declined_quiet_ms: 'tassel.help.offers.declined.what',
      tap_gap_ms: 'tassel.asking.what',
      refusalsKept: 'roost_core.rules',
      setups: 'test_hook.setups.list; test_hook.setups.every_setup_but_start; roost_core.interface[createRoost].what',
      levels: 'tassel.help.levels; tassel.help.offers.lasting.what; tassel.help.offers.first_level',
      anchors: 'layout.anchors; tassel.pointing_the_way.goal_points',
      roofGroup: 'tassel.pointing_the_way.goal_points',
      places: 'roost_core.where',
    },
  };
}

// Run directly: print what was read.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const yamlArg = process.argv.indexOf('--yaml');
  try {
    const s = readSpec(yamlArg > 0 ? resolve(process.argv[yamlArg + 1]) : DEFAULT_YAML);
    delete s.paths;
    console.log(JSON.stringify(s, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
