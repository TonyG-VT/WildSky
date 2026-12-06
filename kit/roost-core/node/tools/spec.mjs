// Reads every value roost-core needs from kit/m1-roost.yaml, naming the YAML path of anything that is
// missing or worded differently. gen-spec-data.mjs writes src/spec-data.ts from it, and the golden-case
// sources (tools/cases/) and write-golden.mjs read the same values, so a change to a number in the YAML
// reaches both without a code change (then `npm run build`).
//
// Nothing here is a rule of its own. Each value is read from the words of the YAML; the cross-checks make
// sure that two places in the YAML that state the same thing still agree; and the wording checks fail when
// a sentence that roost-core's logic follows is reworded, so a changed rule can't slip past the code.
//
// Since kit 1.0.0 the YAML holds only what M1's builds use: the counting, the way, the setups and the log.
// Tassel's help ladder and the voice lines are out of the piece (piece.out, BOC-103 and BOC-104), and builds
// never call advance, tapTassel, helpTarget or say (roost_core.not_called). Those calls stay in roost-core for
// the real game, and the numbers they use (the help timings, the help levels and the line ids) are roost-core's
// own constants, taken from kit/m1-roost.yaml 0.12.0, in src/real-game.ts. Nothing here reads them.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import YAML from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOST_CORE_DIR = resolve(here, '..', '..');
export const KIT_DIR = resolve(ROOST_CORE_DIR, '..');
export const DEFAULT_YAML = resolve(KIT_DIR, 'm1-roost.yaml');

/** The calls roost_core.interface lists, which are the calls builds make; roost-core is written for exactly these. */
export const BUILD_CALLS = ['createRoost', 'follow', 'goHome', 'landed', 'snapshot', 'reachRoost', 'askWay'];
/** The calls roost_core.not_called names: in roost-core for the real game, and never called by builds. */
export const NOT_CALLED = ['advance', 'tapTassel', 'helpTarget', 'say'];

export class SpecError extends Error {
  constructor(path, message) {
    super(`kit/m1-roost.yaml ${path}: ${message}`);
    this.name = 'SpecError';
    this.yamlPath = path;
  }
}

// --- reading paths like "tassel.pointing_the_way.goal" or "test_hook.setups.list[start].what" ------------

function itemKey(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return undefined;
  for (const k of ['id', 'name', 'field', 'switch', 'type', 'line', 'group']) {
    if (typeof item[k] === 'string') return item[k];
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
      const found = node.filter((it) => itemKey(it) === want);
      if (found.length !== 1) throw new SpecError(walked + part, `expected exactly one item named ${want}, found ${found.length}`);
      node = found[0];
      walked += part;
    } else {
      walked += (walked ? '.' : '') + part;
      if (node === null || typeof node !== 'object' || Array.isArray(node) || !(part in node)) {
        throw new SpecError(walked, 'missing');
      }
      node = node[part];
    }
    if (node === undefined || node === null) throw new SpecError(walked, 'missing');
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

// The words of `re` in the text at `path`, exactly once; returns the capture groups.
function once(doc, path, re) {
  const t = text(doc, path);
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const all = [...t.matchAll(g)];
  if (all.length !== 1) {
    throw new SpecError(path, `expected the words /${re.source}/ exactly once, found them ${all.length} times in: ${t}`);
  }
  return all[0].slice(1);
}

// The same, for a sentence that must be there word for word.
function says(doc, path, words) {
  const t = text(doc, path);
  const n = t.split(words).length - 1;
  if (n !== 1) throw new SpecError(path, `expected the words "${words}" exactly once, found them ${n} times in: ${t}`);
}

// One of the rules in roost_core.rules, word for word, exactly once.
function rule(rules, words) {
  const hits = rules.filter((r) => typeof r === 'string' && r.replace(/\s+/g, ' ').includes(words));
  if (hits.length !== 1) throw new SpecError('roost_core.rules', `expected the rule "${words}" exactly once, found it ${hits.length} times`);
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

function words(list) {
  // "a, b and c" / "a and b" / "a"
  return list.split(/, | and /).map((w) => w.trim()).filter(Boolean);
}

// --- the values ----------------------------------------------------------------------------------------

/** The YAML's text and its parsed value. */
export function readDoc(yamlPath = DEFAULT_YAML) {
  const source = readFileSync(yamlPath, 'utf8');
  return { source, doc: YAML.parse(source, { uniqueKeys: true, prettyErrors: true }) };
}

export function readSpec(yamlPath = DEFAULT_YAML) {
  const { source, doc } = readDoc(yamlPath);
  const sha256 = createHash('sha256').update(source).digest('hex');

  const version = at(doc, 'version');
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new SpecError('version', `expected x.y.z, found ${JSON.stringify(version)}`);
  }

  // The perches, in fill order, and the perch spots that hold them.
  const perchCount = int(doc, 'piece.numbers.perches');
  const perchText = text(doc, 'roost.perches.what');
  const perchRanges = [...perchText.matchAll(/\bperch\.(\d+) to perch\.(\d+)/g)];
  if (perchRanges.length === 0) throw new SpecError('roost.perches.what', 'expected "perch.NN to perch.NN" ranges in fill order');
  const perches = perchRanges.flatMap((m) => expandRange('perch', m[1], m[2], 'roost.perches.what'));
  if (perches.length !== perchCount || new Set(perches).size !== perches.length) {
    throw new SpecError('roost.perches.what', `the fill order names ${perches.length} distinct perches, piece.numbers.perches says ${perchCount}`);
  }
  says(doc, 'roost.perches.what', 'numbered in fill order');
  const [spotFrom, spotTo] = once(doc, 'roost.perches.spots', /perch-spot\.(\d+) to perch-spot\.(\d+) in fill order/);
  if (expandRange('perch-spot', spotFrom, spotTo, 'roost.perches.spots').length !== perchCount) {
    throw new SpecError('roost.perches.spots', `does not name ${perchCount} perch spots`);
  }
  says(doc, 'roost_core.interface[createRoost].what', 'the ten perch spots in fill order (perch-spot.01 to perch-spot.10)');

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
    const path = `piece.numbers.runaways[${r?.group ?? i}]`;
    if (typeof r?.group !== 'string' || !/^[a-z][a-z-]*$/.test(r.group)) throw new SpecError(`${path}.group`, 'expected a group id');
    if (!Number.isSafeInteger(r.count) || r.count < 1) throw new SpecError(`${path}.count`, 'expected a whole number of at least 1');
    return { group: r.group, count: r.count };
  });
  const runawayGroups = runaways.map((r) => r.group);
  if (!sameList(runawayGroups, ['roof', 'barrel', 'long-grass'])) {
    // roost-core's way is written for these three (tassel.pointing_the_way.goal_points).
    throw new SpecError('piece.numbers.runaways', `expected the groups roof, barrel and long-grass, found ${runawayGroups.join(', ')}`);
  }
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
  for (const [k, v] of Object.entries(groups)) {
    if (!sameList(v, [...v].sort())) throw new SpecError(`gearlings.who_is_where.${k.replace(/-/g, '_')}`, 'expected the ids in order');
  }
  const groupOf = Object.fromEntries(gearlings.map((g) => [g, Object.keys(groups).find((k) => groups[k].includes(g))]));

  // createRoost's own words agree with the numbers above, and say that offers is false everywhere.
  const [pc] = once(doc, 'roost_core.interface[createRoost].what', /perchCount is (\d+)/);
  if (Number(pc) !== perchCount) throw new SpecError('roost_core.interface[createRoost].what', `perchCount ${pc}, piece.numbers.perches ${perchCount}`);
  const [homeWords] = once(doc, 'roost_core.interface[createRoost].what', /homeAtStart is ((?:gearling\.\d+(?:, | and )?)+), which take/);
  if (!sameList(words(homeWords), homeList)) {
    throw new SpecError('roost_core.interface[createRoost].what', `homeAtStart names ${homeWords}, gearlings.who_is_where.home ${homeList.join(' ')}`);
  }
  const [homePerchFrom, homePerchTo] = once(doc, 'roost_core.interface[createRoost].what', /which take (perch\.\d+) to (perch\.\d+)/);
  if (homePerchFrom !== perches[0] || homePerchTo !== perches[homeList.length - 1]) {
    throw new SpecError('roost_core.interface[createRoost].what', `the home Gearlings should take ${perches[0]} to ${perches[homeList.length - 1]}`);
  }
  says(doc, 'roost_core.interface[createRoost].what', 'Only createRoost can throw, and only for wrong options.');
  // The setups' offers (below) are read from this sentence.
  says(doc, 'roost_core.interface[createRoost].what', 'offers is false at the start and in every setup, so no help offer ever comes');

  // The calls builds make (the interface) and the ones they never make (not_called): the golden cases hold only
  // the first (roost_core.rules), and write-golden.mjs refuses a case that makes any other.
  const calls = list(doc, 'roost_core.interface').map((item, i) => {
    const name = itemKey(item);
    if (typeof name !== 'string' || !/^[a-zA-Z]+$/.test(name)) throw new SpecError(`roost_core.interface[${i}]`, 'expected a call');
    return name;
  });
  if (!sameList(calls, BUILD_CALLS)) {
    throw new SpecError('roost_core.interface', `roost-core is written for the calls ${BUILD_CALLS.join(', ')}, in that order; the YAML lists ${calls.join(', ')}`);
  }
  const [notCalledWords] = once(doc, 'roost_core.not_called', /^roost-core also has ((?:[a-zA-Z]+(?:, | and ))+[a-zA-Z]+), for the help ladder and the line queue/);
  const notCalled = words(notCalledWords);
  if (!sameList(notCalled, NOT_CALLED)) {
    throw new SpecError('roost_core.not_called', `roost-core keeps ${NOT_CALLED.join(', ')} for the real game; the YAML names ${notCalled.join(', ')}`);
  }
  says(doc, 'roost_core.not_called', 'Builds never call them');

  // Counting: follow order, going home in that order, perches in fill order, found, done.
  says(doc, 'roost_core.interface[follow].gives', 'its place in the follow order, counting from 1; it is refused before the roost is reached');
  says(doc, 'roost_core.interface[goHome].gives', 'every follower, in follow order, each with the perch it takes; perches go in fill order');
  says(doc, 'roost_core.interface[landed].when', 'a Gearling lands on its perch, in the order goHome gave');
  says(doc, 'roost_core.interface[landed].gives', 'The tally (the Gearlings perched), done (true once all ten perches are full) and found (the group this landing finished, or null).');
  says(doc, 'gearlings.going_home.what', 'every follower at that moment goes home, one at a time, in the order they started following');
  says(doc, 'gearlings.follow.when', 'only once the roost mission has begun');

  // The way (BOC-22): goal points, nearest, ties, found groups.
  says(doc, 'tassel.pointing_the_way.goal', 'Before the child has reached the roost, the roost. After that, the nearest group not yet found; once every runaway is following or home, the roost.');
  says(doc, 'tassel.pointing_the_way.goal', 'A group counts as found only when every Gearling in it is following the child or home');
  says(doc, 'tassel.pointing_the_way.goal_points', 'Roof group: anchor.trellis_bottom while the player is on the ground, and the nearer roof Gearling not yet following while the player is on the roof or the trellis.');
  says(doc, 'tassel.pointing_the_way.goal_points', "Barrel: the barrel's Gearling, inside the barrel or out of it.");
  says(doc, 'tassel.pointing_the_way.goal_points', 'Long grass: the nearest long-grass Gearling that is neither following nor home.');
  says(doc, 'tassel.pointing_the_way.goal_points', 'The roost: anchor.roost.');
  const tieWords = runawayGroups.map((g) => g.replace(/-/g, ' ')).join(', ');
  says(doc, 'tassel.pointing_the_way.nearest', 'By straight-line distance across the ground (x and z only) from the player to each group\'s goal point');
  says(doc, 'tassel.pointing_the_way.nearest', `when two are equally near, the order ${tieWords} decides, and between two Gearlings of one group, the lower id`);
  for (const a of ['anchor.roost', 'anchor.trellis_bottom']) at(doc, `layout.anchors[${a}]`);
  const playerPlaces = once(doc, 'roost_core.where', /whether the player is on the ([a-z]+), the ([a-z]+) or the ([a-z]+)/);
  if (!sameList(playerPlaces, ['ground', 'roof', 'trellis'])) {
    throw new SpecError('roost_core.where', `expected the ground, the roof or the trellis (the way's roof rule names them), found ${playerPlaces.join(', ')}`);
  }
  says(doc, 'roost_core.where', 'the x and z of every runaway still lost');

  // The rules: refusals kept, which calls reach onCall, and what the golden cases hold.
  const rules = list(doc, 'roost_core.rules');
  const keptHits = rules.map((r, i) => [i, typeof r === 'string' ? /keeps the last (\d+) in snapshot\(\)/.exec(r) : null]).filter(([, m]) => m);
  if (keptHits.length !== 1) throw new SpecError('roost_core.rules', `expected "keeps the last N in snapshot()" in exactly one rule, found ${keptHits.length}`);
  const refusalsKept = Number(keptHits[0][1][1]);
  if (!(refusalsKept >= 1)) throw new SpecError('roost_core.rules', 'keeps at least one refusal');
  rule(rules, 'roost-core hands every call to onCall except snapshot(), so the calls in a build\'s roost-core-call events replay its roost exactly');
  rule(rules, 'roost-core reads no clock, makes no random choice and uses whole numbers only');
  rule(rules, 'the golden cases are call sequences of the calls builds make (interface, above; never those of not_called), each with the answer it must give');
  says(doc, 'roost_core.numbers', 'Every number in and out is a whole number.');

  // The setups.
  const everyBut = text(doc, 'test_hook.setups.every_setup_but_start');
  if (!everyBut.includes("the setup's new roost has had reachRoost()")) {
    throw new SpecError('test_hook.setups.every_setup_but_start', 'expected "the setup\'s new roost has had reachRoost()"');
  }
  says(doc, 'test_hook.setups.every_setup_but_start', 'Followers are given to roost-core with follow() in the order the setup names.');
  says(doc, 'test_hook.setups.every_setup_but_start', "The piece's clock and the wind's curve start at 0.");
  const setupList = list(doc, 'test_hook.setups.list');
  const names = setupList.map((s, i) => {
    if (typeof s?.name !== 'string' || !/^[a-z0-9-]+$/.test(s.name)) throw new SpecError(`test_hook.setups.list[${i}].name`, 'expected a setup name');
    return s.name;
  });
  if (new Set(names).size !== names.length) throw new SpecError('test_hook.setups.list', 'names a setup twice');
  const first = names[0];
  if (first !== 'start') throw new SpecError('test_hook.setups.list', 'expected the start setup first');
  const runawayIds = gearlings.filter((g) => groupOf[g] !== 'home');
  const followersOf = {};
  const pending = [];
  for (const s of setupList) {
    const path = `test_hook.setups.list[${s.name}].what`;
    const w = text(doc, path);
    let m;
    if (s.name === first) {
      if (!/^as just after the start control$/.test(w)) throw new SpecError(path, 'expected "as just after the start control"');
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
    const calls = reached ? [['reachRoost'], ...followers.map((g) => ['follow', g])] : [];
    // offers is false at the start and in every setup (roost_core.interface[createRoost].what, checked above)
    setups[name] = { offers: false, calls };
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
    refusalsKept,
    setups,
    calls,
    notCalled,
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
      refusalsKept: 'roost_core.rules',
      setups: 'test_hook.setups.list; test_hook.setups.every_setup_but_start; roost_core.interface[createRoost].what (offers is false at the start and in every setup)',
      calls: 'roost_core.interface',
      notCalled: 'roost_core.not_called',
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
