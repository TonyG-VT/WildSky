// Reads every value roost-core needs from kit/m1-roost.yaml, naming the YAML path of anything that is
// missing or worded differently. gen-spec-data.mjs writes src/spec-data.ts from it, and the golden-case
// sources (tools/cases/) read the same values, so a change to a number in the YAML reaches both without a
// code change (then `npm run build`).
//
// Nothing here is a rule of its own. Each value is read from the words of the YAML; the cross-checks make
// sure that two places in the YAML that state the same thing still agree; and the wording checks fail when
// a sentence that roost-core's logic follows is reworded, so a changed rule can't slip past the code.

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

function words(list) {
  // "a, b and c" / "a and b" / "a"
  return list.split(/, | and /).map((w) => w.trim()).filter(Boolean);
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
    // roost-core's way and help are written for these three (tassel.pointing_the_way.goal_points).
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

  // createRoost's own words agree with the numbers above.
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

  // Counting: follow order, going home in that order, perches in fill order, found, done.
  says(doc, 'roost_core.interface[follow].gives', 'its place in the follow order, counting from 1; it is refused before the roost is reached');
  says(doc, 'roost_core.interface[goHome].gives', 'every follower, in follow order, each with the perch it takes; perches go in fill order');
  says(doc, 'roost_core.interface[landed].when', 'a Gearling lands on its perch, in the order goHome gave');
  says(doc, 'roost_core.interface[landed].gives', 'found (the group this landing finished, or null). At done, offers stop and the lasting help levels end.');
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

  // The lines, and which of them are Tassel's.
  const lines = list(doc, 'audio.lines.ids');
  if (lines.some((l) => typeof l !== 'string' || !/^line\.[a-z0-9.-]+$/.test(l)) || new Set(lines).size !== lines.length) {
    throw new SpecError('audio.lines.ids', 'expected distinct line ids');
  }
  const tasselPrefix = 'line.tassel.';
  const tasselHelpLines = list(doc, 'tassel.help.levels').filter((l) => 'line' in l).map((l) => l.line);
  if (tasselHelpLines.length === 0) throw new SpecError('tassel.help.levels', 'expected Tassel\'s lines');
  for (const l of tasselHelpLines) {
    if (typeof l !== 'string' || !l.startsWith(tasselPrefix)) throw new SpecError('tassel.help.levels', `Tassel's line ${l} does not start with ${tasselPrefix}`);
    if (!lines.includes(l)) throw new SpecError('tassel.help.levels', `Tassel's line ${l} is not in audio.lines.ids`);
  }
  const rafiLines = [at(doc, 'rafi.intro_line.line'), ...list(doc, 'rafi.reactions.lines').map((l) => l.line), at(doc, 'rafi.cheer.line')];
  for (const l of rafiLines) {
    if (typeof l !== 'string' || l.startsWith(tasselPrefix)) throw new SpecError('rafi', `Rafi's line ${l} must not start with ${tasselPrefix}`);
    if (!lines.includes(l)) throw new SpecError('rafi', `Rafi's line ${l} is not in audio.lines.ids`);
  }
  if (!sameList([...lines].sort(), [...rafiLines, ...tasselHelpLines].sort())) {
    throw new SpecError('audio.lines.ids', 'expected exactly Rafi\'s lines (rafi) and Tassel\'s (tassel.help.levels)');
  }
  says(doc, 'tassel.lines_never_overlap.what', 'No two voice lines play at once; a line waits until the line playing ends (a paused Tassel line counts as playing until it ends, tassel.quiet_during.paused_line), and lines wait in the order they were asked for.');
  says(doc, 'tassel.quiet_during.paused_line.what', 'When Tassel must keep quiet while a Tassel line is playing, roost-core pauses the line and gives a line-pause event');
  says(doc, 'tassel.quiet_during.paused_line.what', 'its end moves later by the time it was paused, and the lines queued behind it wait. Rafi\'s lines never pause.');
  says(doc, 'roost_core.interface[advance].gives', 'While it is true, a Tassel line at the front of the queue waits, with the lines behind it, and so does an offer that comes due. A Tassel line playing when quiet turns true pauses, and plays on from where it stopped when quiet clears');
  says(doc, 'roost_core.interface[say].gives', 'Whether the line starts now or, if not, its place in the queue; a queued line starts later with a line start from advance.');

  // The help timings.
  const T = {};
  T.first_cue_ms = secondsToMs(once(doc, 'tassel.help.offers.first_cue.what', /No unprompted offer or Tassel line in the first (\d+(?:\.\d+)?) seconds after reaching the roost/)[0], 'tassel.help.offers.first_cue.what');
  T.stuck_ms = secondsToMs(once(doc, 'tassel.help.offers.stuck.what', /The child is stuck after (\d+(?:\.\d+)?) seconds without progress/)[0], 'tassel.help.offers.stuck.what');
  T.offer_open_ms = secondsToMs(once(doc, 'tassel.help.offers.declined.what', /^an offer not taken within (\d+(?:\.\d+)?) seconds counts as declined/)[0], 'tassel.help.offers.declined.what');
  T.declined_quiet_ms = secondsToMs(once(doc, 'tassel.help.offers.declined.what', /and no new offer comes for (\d+(?:\.\d+)?) seconds/)[0], 'tassel.help.offers.declined.what');
  T.tap_gap_ms = secondsToMs(once(doc, 'tassel.asking.what', /a tap less than (\d+(?:\.\d+)?) seconds after the last tap that counted is merged into it and changes nothing/)[0], 'tassel.asking.what');
  for (const [k, v] of Object.entries(T)) {
    // roost-core's times stay safe whole numbers below 2^31 when each of these is at most an hour
    // (kit/roost-core/DESIGN.md, Changes during build); an offer that closed as it opened would mean nothing.
    if (!(v >= 1 && v <= 3_600_000)) throw new SpecError('tassel', `${k} = ${v} ms is outside 1 ms to 1 hour`);
  }
  says(doc, 'tassel.help.offers.stuck.what', 'Progress is a runaway starting to follow the child, or a Gearling landing on a perch.');
  says(doc, 'tassel.help.offers.stuck.what', 'The roost is one attempt, from reaching the roost to the tenth Gearling home.');
  says(doc, 'tassel.asking.what', 'Before the roost is reached, and once all ten perches are full, a tap asks for nothing.');
  says(doc, 'roost_core.interface[tapTassel].gives', 'It is refused before the roost is reached and once all ten perches are full.');
  says(doc, 'tassel.help.offers.declined.what', 'an offer not taken within');

  // The help levels by id (tassel.help.levels), which of them last (tassel.help.offers.lasting), the level an
  // offer starts at (tassel.help.offers.first_level) and how help climbs (tassel.help.offers.climbing).
  const levelIds = ['attention', 'strategy', 'scaffold', 'steps', 'together'];
  const levelList = list(doc, 'tassel.help.levels');
  const levels = {};
  for (const id of levelIds) {
    const item = levelList.find((l) => l?.id === id);
    if (!item || !Number.isSafeInteger(item.level)) throw new SpecError(`tassel.help.levels[${id}]`, 'missing, or without a whole-number level');
    levels[id] = item.level;
  }
  const levelNums = levelIds.map((id) => levels[id]);
  if (levelList.length !== levelIds.length || !levelNums.every((n, i) => n === (i === 0 ? 2 : levelNums[i - 1] + 1))) {
    throw new SpecError('tassel.help.levels', `expected ${levelIds.join(', ')} as levels 2 to 6 and nothing else`);
  }
  const [lastWords] = once(doc, 'tassel.help.offers.lasting.what', /; ([a-z, ]+?) stay on until the roost is full/);
  if (!sameList(words(lastWords), ['scaffold', 'steps', 'together'])) {
    throw new SpecError('tassel.help.offers.lasting.what', `expected scaffold, steps and together to stay on (roost-core's helpTarget is written for them), found ${lastWords}`);
  }
  says(doc, 'tassel.help.offers.lasting.what', 'attention and strategy play once each time they are given');
  once(doc, 'tassel.help.offers.first_level', /^attention \(an offer starts at attention/);
  says(doc, 'tassel.help.offers.climbing.what', 'A later offer offers the level just above the highest level used so far, and a tap gives the level just above the highest used');
  says(doc, 'tassel.help.offers.climbing.what', 'Once together has been used, no more offers come.');
  says(doc, 'tassel.help.offers.taking', 'Tapping Tassel while an offer shows takes the offered level.');
  says(doc, `tassel.help.levels[attention].nearest.what`, 'nearest to the child, across the ground; when two are equally near, the first in fill order.');
  says(doc, `tassel.help.levels[steps].next_group`, 'the goal pointing_the_way names (BOC-22)');
  says(doc, `tassel.help.levels[together].in_turn`, `the nearest runaway that is neither following nor home, measured to its goal point as pointing_the_way measures (BOC-22), with ties going ${tieWords}, then the lower id; once every runaway is following or home, the roost`);
  says(doc, 'roost_core.interface[helpTarget].gives', 'the lasting level that is on (4, 5 or 6, or 0 for none)');

  // The rules: refusals kept, and which calls reach onCall.
  const rules = list(doc, 'roost_core.rules');
  const keptHits = rules.map((r, i) => [i, typeof r === 'string' ? /keeps the last (\d+) in snapshot\(\)/.exec(r) : null]).filter(([, m]) => m);
  if (keptHits.length !== 1) throw new SpecError('roost_core.rules', `expected "keeps the last N in snapshot()" in exactly one rule, found ${keptHits.length}`);
  const refusalsKept = Number(keptHits[0][1][1]);
  if (!(refusalsKept >= 1)) throw new SpecError('roost_core.rules', 'keeps at least one refusal');
  const onCallRule = rules.filter((r) => typeof r === 'string' && r.replace(/\s+/g, ' ').includes('roost-core hands every call to onCall except snapshot() and the advance calls that gave nothing and left quiet as it was'));
  if (onCallRule.length !== 1) throw new SpecError('roost_core.rules', 'expected the rule "roost-core hands every call to onCall except snapshot() and the advance calls that gave nothing and left quiet as it was"');
  const clockRule = rules.filter((r) => typeof r === 'string' && r.replace(/\s+/g, ' ').startsWith('roost-core reads no clock, makes no random choice and uses whole numbers only'));
  if (clockRule.length !== 1) throw new SpecError('roost_core.rules', 'expected the rule "roost-core reads no clock, makes no random choice and uses whole numbers only"');
  says(doc, 'roost_core.numbers', 'Every number in and out is a whole number.');

  // The setups.
  const everyBut = text(doc, 'test_hook.setups.every_setup_but_start');
  if (!everyBut.includes("the setup's new roost has had reachRoost()")) {
    throw new SpecError('test_hook.setups.every_setup_but_start', 'expected "the setup\'s new roost has had reachRoost()"');
  }
  says(doc, 'test_hook.setups.every_setup_but_start', 'Followers are given to roost-core with follow() in the order the setup names.');
  says(doc, 'test_hook.setups.every_setup_but_start', 'no line is playing');
  says(doc, 'test_hook.setups.every_setup_but_start', "The piece's clock and the wind's curve start at 0.");
  const [offersExcept] = once(doc, 'test_hook.setups.every_setup_but_start', /help offers are off .*?, except in ([a-z0-9-]+(?:(?:, | and )[a-z0-9-]+)*)\./);
  const offersOnBy = words(offersExcept);
  const [createOffers] = once(doc, 'roost_core.interface[createRoost].what', /offers is false in every setup but ([a-z0-9-]+(?:(?:, | and )[a-z0-9-]+)*) \(/);
  const offersOnByCreate = words(createOffers);
  const setupList = list(doc, 'test_hook.setups.list');
  const names = setupList.map((s, i) => {
    if (typeof s?.name !== 'string' || !/^[a-z0-9-]+$/.test(s.name)) throw new SpecError(`test_hook.setups.list[${i}].name`, 'expected a setup name');
    return s.name;
  });
  if (new Set(names).size !== names.length) throw new SpecError('test_hook.setups.list', 'names a setup twice');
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
      tasselPrefix: 'tassel.help.levels[].line; rafi (kit/roost-core/DESIGN.md: the ids that start with line.tassel.)',
      first_cue_ms: 'tassel.help.offers.first_cue.what',
      stuck_ms: 'tassel.help.offers.stuck.what',
      offer_open_ms: 'tassel.help.offers.declined.what',
      declined_quiet_ms: 'tassel.help.offers.declined.what',
      tap_gap_ms: 'tassel.asking.what',
      refusalsKept: 'roost_core.rules',
      setups: 'test_hook.setups.list; test_hook.setups.every_setup_but_start; roost_core.interface[createRoost].what',
      levels: 'tassel.help.levels; tassel.help.offers.first_level; tassel.help.offers.lasting.what',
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
