// Makes the roost lesson's problem set for the math-feedback check (format math-feedback/1) from the lesson's
// own code, never retyped (the math-feedback skill, step 10: "For a game that already exists, don't retype its
// problems"). It plays all 368 routes home through the real lesson to find every count a child meets; for each
// count-up turn it plays each likely mistake's taps in the real lesson and reads the number the count reaches and
// the code the lesson records; for told counts it reads the lesson's own told rules and checks the roost does
// what each number says. The words are stand-ins so the check can read each count (appendix B of
// roost-lesson.md); they are not the game's lines, which the story room writes.
//
//   node --disable-warning=ExperimentalWarning packages/roost-lesson/math/make-set.ts          writes math/set.json
//   node --disable-warning=ExperimentalWarning packages/roost-lesson/math/make-set.ts --check  fails if it is stale

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allRoutes, releasePlan, toldCodes } from '../src/index.ts';
import type { Code, GearlingId, Trip } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF } from '../test/helpers.ts';
import type { TurnWay } from '../test/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'set.json');

function tripsOf(route: Trip[]): GearlingId[][] {
  const grass = GRASS.slice();
  return route.map((t) => [...(t.roof ? ROOF : []), ...(t.barrel ? BARREL : []), ...grass.splice(0, t.grass)]);
}

/** Plays a route with a solver and stops when the k-th child count-up turn is open (k from 0); null if none. */
function toTurn(trips: GearlingId[][], k: number): Driver | null {
  const d = new Driver();
  d.checks = false;
  d.dawn();
  let seen = 0;
  for (const trip of trips) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) {
      if (seen === k) return d;
      seen++;
      d.playTurn('board');
    }
  }
  return null;
}

// 1. Every count-up turn the routes give, with a route and turn number that reach it.
const kinds = new Map<string, { s: number; n: number; covered: boolean; trips: GearlingId[][]; k: number; routes: number }>();
const rafiShows = new Set<string>();
for (const route of allRoutes()) {
  const trips = tripsOf(route);
  const d = new Driver();
  d.checks = false;
  d.dawn();
  let k = 0;
  for (const trip of trips) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) {
      const s = d.snap();
      const key = `${s.perches.filter((p) => p.gearling).length}+${s.line.length}${s.cover.down ? 'c' : ''}`;
      const have = kinds.get(key);
      if (have) have.routes++;
      else kinds.set(key, { s: s.perches.filter((p) => p.gearling).length, n: s.line.length, covered: s.cover.down, trips, k, routes: 1 });
      k++;
      d.playTurn('board');
    }
  }
  const ex = d.L.record().facts.rafi_example;
  if (ex) rafiShows.add(`${ex.from}+${ex.newcomers}`);
}
assert.equal(kinds.size, 21, 'the 21 kinds of count-up turn');

// 2. Each likely mistake's taps, played in the real lesson at each kind of turn: the number the count reaches
//    (the first newcomer's number, plus the rest of the line) and the code the lesson records for it.
const WAYS: [TurnWay, Code][] = [
  ['from-one', 'forgot-the-start'],
  ['missed-one', 'missed-one'],
  ['double', 'double-counted'],
  ['hidden-left-out', 'left-out-the-hidden'],
  ['in-view-left-out', 'left-out-the-ones-in-view'],
];
function applies(way: TurnWay, s: number, covered: boolean): boolean {
  if (way === 'missed-one') return covered ? s > 6 : s > 1;
  if (way === 'double') return !covered || s > 5;
  if (way === 'hidden-left-out' || way === 'in-view-left-out') return covered && s > 5;
  return true;
}
interface TurnProblem {
  s: number;
  n: number;
  covered: boolean;
  routes: number;
  wrong: Partial<Record<Code, number>>;
}
const turnProblems: TurnProblem[] = [];
for (const kd of [...kinds.values()].sort((a, b) => a.s - b.s || a.n - b.n)) {
  const wrong: Partial<Record<Code, number>> = {};
  for (const [way, code] of WAYS) {
    if (!applies(way, kd.s, kd.covered)) continue;
    const d = toTurn(kd.trips, kd.k);
    assert.ok(d, `turn ${kd.s}+${kd.n} reached again`);
    const mark = d.events.length;
    d.count(way);
    d.until(() => !d.busy());
    // the first newcomer's hop carries the number it was given (hops go in tap order)
    const first = d.since(mark).find((e) => e.type === 'hop' && e['by'] === 'child');
    assert.ok(first, `${way} on ${kd.s}+${kd.n}: a newcomer got a number`);
    const reaches = (first['n'] as number) + kd.n - 1;
    const recorded = d.L.record().attempts.at(-1)?.codes[0];
    // the lesson records the same mistake the taps were meant to show (or the one the design accepts for them)
    const sameTaps = way === 'missed-one' && kd.covered && kd.s === 6 ? 'left-out-the-ones-in-view' : null;
    assert.ok(recorded === code || recorded === sameTaps, `${way} on ${kd.s}+${kd.n}: the lesson recorded ${String(recorded)}`);
    const miss = d.since(mark).find((e) => ['bump', 'gap', 'no-perch'].includes(e.type));
    assert.ok(miss, `${way} on ${kd.s}+${kd.n}: the world shows a miss`);
    wrong[code] = reaches;
  }
  turnProblems.push({ s: kd.s, n: kd.n, covered: kd.covered, routes: kd.routes, wrong });
}

// 3. Told counts: the lesson's own told rules, and the roost doing what each number says.
function toldWrong(which: 'dawn' | 'told', home: number, waiting: number, fence: number): Partial<Record<Code, number>> {
  const wrong: Partial<Record<Code, number>> = {};
  for (let n = 1; n <= 10; n++) for (const c of toldCodes(which, home, waiting, fence, n)) if (c !== 'unknown' && wrong[c] === undefined) wrong[c] = n;
  return wrong;
}
const settles = (home: number, waiting: number): number[] => Array.from({ length: 10 }, (_, i) => i + 1).filter((n) => releasePlan(home, waiting, n).result === 'exact');
assert.deepEqual(settles(5, 3), [8]);
assert.deepEqual(settles(8, 2), [10]);

// 4. The set, in the format of roost-lesson.md appendix B (whose words passed this check and a cold solve).
const G = 'Gearling';
const Gs = 'Gearlings';
const story = (start: number, change: number, extra: Record<string, unknown> = {}) => ({ story: { schema: 'change', direction: 'increase', start, change, unknown: 'result', ...extra } });
const tapWords = (cover: boolean) => (c: number): string =>
  `Rafi's board says {start}${cover ? ', and the top row is under a cover' : ''}. {change} more ${c === 1 ? `${G} is` : `${Gs} are`} waiting in front of the roost. How many are home when ${c === 1 ? "it's" : "they're"} counted up?`;
const problems: Record<string, unknown>[] = [];
problems.push({ id: 'dawn', form: 'count-all', model: { set: { count: 3 } }, words: "Some Gearlings made it home to Rafi's roost. Count them. How many are home?", answer: 3, wrong: toldWrong('dawn', 3, 0, 0) });
for (const t of turnProblems) {
  const form = t.s === 4 ? 'taps' : t.s === 5 ? 'taps-cover' : 'taps-cover-row';
  problems.push({ id: `t${t.s}${t.n}`, form, model: story(t.s, t.n), words: tapWords(t.s > 4)(t.n), answer: t.s + t.n, wrong: t.wrong, routes: t.routes });
}
problems.push({
  id: 'ten',
  form: 'count-all',
  model: { set: { count: 10 } },
  words: 'Every perch on the roost has a Gearling on it. Count them all. How many are there?',
  answer: 10,
  wrong: { 'missed-one': 9, 'double-counted': 11 },
  name_it: { 'missed-one': 'No bell yet. Somebody is still waiting for a turn.', 'double-counted': 'No bell. Somebody was counted again.' },
});
problems.push({
  id: 'last-two',
  form: 'told',
  model: story(8, 2),
  words: "Rafi's board says {start}. {change} more Gearlings are waiting in front of the roost. How many will be home when they go up?",
  choices: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  answer: 10,
  wrong: toldWrong('told', 8, 2, 0),
});
const set = {
  format: 'math-feedback/1',
  id: 'aetherwild-roost-lesson',
  note: "Made by packages/roost-lesson/math/make-set.ts from the lesson's own code: every count a child meets on the 368 routes home, each mistake's wrong number from playing its taps in the real lesson, and the told counts from the lesson's own rules. The words are stand-ins so the check can read each count; they are not the game's lines. The child reads none of them.",
  goal: {
    words: 'Counting one by one to ten, knowing the last number says how many, and counting on from a group already there (skills S1 "count to 20" and S2 "count on and back").',
    said_by: 'the demo direction the user sent back on 2026-12-05 (section 5, The math), with the user\'s words that night: "The child needs to learn how to do the math lesson, have consequence so they learn how to do whatever the subject lesson math is. Teaching them the math through the game play"',
    source: 'aetherwild/docs/direction.md section 5; aetherwild/docs/superpowers/specs/2026-12-05-playable-demo-design.md part 7',
    audience: 'grade 1',
  },
  kind: {
    id: 'count-on-from-home',
    says: "Some Gearlings are home on Rafi's roost and his board shows how many. More wait in front of the roost. The child counts them up from the number already home (taps Rafi's number, then each waiting Gearling; each hops to the perch its number names), or tells Rafi how many will be home on the roost's bell bar and pulls it, and the bar rings that many perches. The last number says how many are home.",
    answer_type: 'whole-number',
    forms: { taps: null, 'taps-cover': null, 'taps-cover-row': null, check: null, told: null, 'count-all': null },
    same_as: { home: 'start', new: 'change' },
  },
  thing: {
    model: 'other',
    says: "Rafi's roost: ten perches in two rows of five, numbered 1 to 10 on their brass plates in fill order, Rafi's chalk board with the tally and its number, a canvas cover over the top row once five are home, a brass bell bar with ten numbered bells, and the Gearlings waiting in a line in front.",
    child_does: "Taps Rafi's number (or the 5 on the cover) to start from it, then each waiting Gearling: each gets the next number and hops to that perch. Or, on a told count, sets the bell bar to how many will be home and pulls it, and the bar rings that many perches.",
  },
  worked: {
    strategy: "count on from the number on Rafi's board",
    problem: { id: 'w1', form: 'taps', model: story(3, 2), words: tapWords(false)(2), answer: 5 },
    steps: [
      { say: 'Rafi taps his board. Three are home.' },
      { say: 'He points at each new Gearling and counts on: four, five. Each Gearling hops to the perch with its number.' },
      { say: 'The last number was five, so five are home now.', claim: '3 + 2 = 5', result: 5 },
    ],
  },
  mistakes: [
    { id: 'forgot-the-start', forms: ['taps', 'taps-cover', 'taps-cover-row', 'check', 'told'], rule: 'change', cause: 'Counted only the new Gearlings, starting again from one, as if nobody were home: the number already home is not yet a place to start.', source: 'library rh-math-rules 1.0.0, forgot-the-start; Secada, Fuson and Hall (1983) on counting all versus counting on', name_it: 'Somebody is sitting there already.', hint: 'How many are home already?' },
    { id: 'left-out-the-hidden', forms: ['taps-cover-row'], rule: 'answer - 5', cause: 'Counted the home ones in view and the new ones from one, and left out the five under the cover: the number on the cover does not yet mean that many.', source: "lesson-arc.md's proposed id; counting only what can be seen (Steffe, von Glasersfeld, Richards and Cobb 1983); screened-collection tasks (Wright, Martland and Stafford 2006)", name_it: 'A bump under the cover.', hint: 'What about the ones under the cover?' },
    { id: 'left-out-the-ones-in-view', forms: ['taps-cover-row'], rule: '5 + change', cause: 'Started from the 5 on the cover and went straight to the new Gearlings, leaving out the home ones on the bottom row.', source: 'a guess, not seen in children yet (lesson-arc.md)', name_it: 'Somebody is sitting there already.', hint: 'What about the ones you can see?' },
    { id: 'missed-one', forms: ['taps', 'taps-cover-row', 'check', 'told', 'count-all'], rule: 'answer - 1', cause: 'Missed a Gearling while counting (a home one while counting all, or one in the line), so the count is one short.', source: "the slice contract's CNT-SKIP; library rh-math-rules 1.0.0, missed-one; one-to-one counting (Gelman and Gallistel 1978)", name_it: 'Somebody did not get a number.', hint: 'Did everyone get a turn?' },
    { id: 'double-counted', forms: ['taps', 'taps-cover-row', 'check', 'count-all'], rule: 'answer + 1', cause: "Gave a Gearling two numbers (a home one after Rafi's number already covered it, or one in the line counted twice), so the count runs one ahead.", source: "the slice contract's CNT-DOUBLE; docs/plan.md (\"such as counting one Gearling twice\"); library rh-math-rules 1.0.0, double-counted", name_it: 'There is a gap.', hint: { text: 'Did one get two numbers?', not_numbers: ['one', 'two'] } },
    { id: 'counted-the-start', forms: ['check', 'told'], rule: 'answer - 1', cause: 'Said the number already home on the first new Gearling, so the count ends one short.', source: "the slice contract's CNTON-START; library rh-math-rules 1.0.0, counted-the-start; Secada, Fuson and Hall (1983)", name_it: 'Somebody is still waiting down there.', hint: { text: 'The first new Gearling gets the number after {start}.', numbers: ['start'] } },
    { id: 'said-the-start', forms: ['check', 'told'], rule: 'start', cause: 'Told Rafi the number already home, because the last number said does not yet mean how many.', source: 'library rh-math-rules 1.0.0, said-the-start; the cardinal principle (Gelman and Gallistel 1978)', name_it: 'Those are home already. The new ones are still waiting.', hint: 'The new ones need numbers too. The last number you say is how many.' },
    { id: 'skipped-a-number', forms: ['check'], rule: 'answer + 1', cause: 'Skipped a number word past five while counting on silently, so the count lands one past the end.', source: "library rh-math-rules 1.0.0, skipped-a-number; the brief's \"losing track past five\"; a guess where it comes in this count", name_it: 'Nobody came for that chime.', hint: { text: 'Say the numbers after {start}, a number for each Gearling waiting.', numbers: ['start'] } },
    { id: 'CNT-OVER', forms: ['check'], rule: 'answer + 2', cause: 'Counted the two sitting by the fence too, though they are not waiting.', source: "the slice contract's CNT-OVER (\"more were loaded, hung or placed than the need\")", name_it: 'Nobody came for those.', hint: 'Which ones are waiting to go up?' },
    { id: 'used-the-total', forms: ['check'], rule: '10', cause: "Said the roost's size, filling it up, instead of counting how many will be home.", source: 'library rh-math-rules 1.0.0, used-the-total; game-mechanics pitfall 1 (filling seats wins without the math)', name_it: 'Nobody came for those.', hint: 'Which ones are waiting to go up?' },
  ],
  if_unknown_wrong: { hint: "Look at Rafi's board. Then give each new Gearling the next number." },
  after_miss: ['act-it-out', 'name-it', 'hint', 'try-again', 'together', 'try-again'],
  quiet_help: [
    { after_s: 8, rung: 'thinking-knot' },
    { after_s: 20, rung: 'offer' },
  ],
  problems,
  shows_understanding: [
    {
      id: 'check',
      form: 'check',
      model: story(5, 3, { irrelevant: [2] }),
      words: "Rafi's board says {start}, and the top row is under the cover. {change} Gearlings are waiting in front of the roost. 2 more are sitting by the fence, watching the windmill. How many will be home when the ones waiting go up?",
      choices: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      answer: 8,
      wrong: toldWrong('told', 5, 3, 2),
      name_it: { 'forgot-the-start': 'Those are home already. The new ones are still waiting.', 'missed-one': 'Somebody is still waiting down there.', 'double-counted': 'Nobody came for that chime.' },
    },
  ],
  accept: [
    ...['t61', 't62', 't63', 't64'].map((p) => ({ check: 'mistake-collision', problem: p, why: 'With one Gearling on the bottom row, starting from the 5 on the cover and leaving it out is the same tap sequence as missing it while counting from the 5: the first new Gearling bumps the one on perch 6 either way, and the hint asks about the ones in view.' })),
    { check: 'mistake-collision', problem: 'check', why: 'Three pairs tell the same number here, and the world shows the same thing for each pair: counting the start (5, 6, 7) and missing one in the line both tell 7 (one still waiting; chalk ticks, when the child uses them, tell the two apart); counting one in the line twice and skipping a number word past five both tell 9 (one hollow chime); counting the fence pair too and filling the roost both tell 10 (two hollow chimes, and the two at the fence look up). Rafi reacts to what the roost did, never to the name of a mistake.' },
    { check: 'mistake-collision', problem: 'last-two', why: 'Counting the start and missing one both tell 9: one still waiting either way.' },
    { check: 'new-same-numbers', problem: 'check', why: 'On 32 of 368 routes a covered count-up turn is 5 and 3. There the world counts along one tap at a time; the check is told before anything moves, with the cues off and two Gearlings at the fence to leave out. The record notes when the numbers were met earlier.' },
    { check: 'worked-number', why: "Four is a step of Rafi's count on from three to five, said as he points at the first new Gearling." },
  ],
  made_from: {
    routes: allRoutes().length,
    rafi_shows: [...rafiShows].sort(),
    turn_kinds: turnProblems.map((t) => `${t.s}+${t.n}${t.covered ? 'c' : ''} on ${t.routes} routes`),
  },
};

const text = `${JSON.stringify(set, null, 1)}\n`;
if (process.argv.includes('--check')) {
  const now = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (now !== text) {
    console.error('math/set.json is out of date with the lesson: run math/make-set.ts');
    process.exitCode = 1;
  } else console.log(`set: math/set.json is current (${problems.length} problems + 1 new problem, made from ${allRoutes().length} routes)`);
} else {
  writeFileSync(OUT, text);
  console.log(`wrote math/set.json: ${problems.length} problems + 1 new problem`);
}
