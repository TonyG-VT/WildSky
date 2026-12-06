// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// G1's runs (gates.list[G1-roost-end-to-end]): the whole roost in all six orders of the three groups, and
// the two runs with two groups following at once (roof with barrel, barrel with long grass: harness
// DESIGN.md §16, gap 37). Each is one scripted run, worked out step by step by the bookkeeping below, which
// follows the spec's words directly:
//   - follow gives the n-th follow; goHome sends every follower in follow order to the next free perches in
//     fill order; landed counts the tally, and names a group when its last Gearling lands (BOC-35, BOC-22);
//   - Rafi's lines start at once when nothing plays and nothing waits, else wait in order (BOC-28);
//   - next_at is the playing line's end or the next offer, due 20 s after reaching the roost or the last
//     progress (BOC-24), not counted while quiet; offers stop at done. No run lets an offer come due: the
//     bookkeeping stops with an error if one would.
// The way from the roost's front, (0, 4000) on the ground, uses these squared distances from SPOTS: barrel
// (gearling.06) 424,000,000; long grass (gearling.07, its nearest) 436,000,000; roof (the trellis's foot)
// 442,000,000. So the goal there is the first of barrel, long grass and roof that is still lost.

import { LINE, ROOST, SPOTS, TRELLIS, adv, ask, create, follow, g, goHome, kase, landed, p, reach, say, snap, where, xz } from '../../../tools/golden-dsl.mjs';

const MEMBERS = { roof: [4, 5], barrel: [6], 'long-grass': [7, 8, 9, 10] };
const FOUND_LINE = { roof: LINE.foundRoof, barrel: LINE.foundBarrel, 'long-grass': LINE.foundGrass };
const FOUND_MS = { roof: 2600, barrel: 2400, 'long-grass': 3000 };
const GROUP_OF = { 4: 'roof', 5: 'roof', 6: 'barrel', 7: 'long-grass', 8: 'long-grass', 9: 'long-grass', 10: 'long-grass' };
const STUCK_MS = 20000;
const FIRST_CUE_MS = 8000;

class Run {
  constructor() {
    this.steps = [];
    this.clock = 0;
    this.quiet = false;
    this.begun = null;
    this.lastProgress = null;
    this.orders = 0;
    this.followers = [];
    this.nextPerch = 4;
    this.landing = [];
    this.tally = 3;
    this.state = {};
    this.order = {};
    this.perch = {};
    for (const n of [4, 5, 6, 7, 8, 9, 10]) this.state[n] = 'lost';
    this.line = null;
    this.lineQueue = [];
    this.found = [];
  }
  done() {
    return this.tally === 10;
  }
  nextOffer() {
    if (this.begun === null || this.done()) return null;
    const base = this.lastProgress === null ? this.begun : Math.max(this.begun, this.lastProgress);
    return Math.max(this.begun + FIRST_CUE_MS, base + STUCK_MS);
  }
  lost() {
    return [4, 5, 6, 7, 8, 9, 10].filter((n) => this.state[n] === 'lost');
  }
  groupLost(group) {
    return MEMBERS[group].every((n) => this.state[n] === 'lost');
  }
  at(t, quiet = this.quiet) {
    if (t < this.clock) throw new Error(`scripted run: time goes back to ${t}`);
    if (t === this.clock && quiet === this.quiet) return;
    const due = this.nextOffer();
    if (due !== null && due <= t) throw new Error(`scripted run: an offer would come due at ${due}, before the advance to ${t}`);
    const events = [];
    while (this.line !== null && this.line.end <= t) {
      const end = this.line.end;
      events.push([end, 'line-end', this.line.id]);
      this.line = null;
      const q = this.lineQueue.shift();
      if (q) {
        this.line = { id: q.id, end: end + q.ms };
        events.push([end, 'line-start', q.id]);
      }
    }
    this.clock = t;
    this.quiet = quiet;
    const due2 = quiet ? null : this.nextOffer();
    const cands = [this.line ? this.line.end : null, due2].filter((v) => v !== null);
    this.steps.push(adv(t, quiet, events, cands.length ? Math.min(...cands) : null));
  }
  reach() {
    this.begun = this.clock;
    this.steps.push(reach());
  }
  follow(n) {
    if (this.begun === null || this.state[n] !== 'lost') throw new Error(`scripted run: follow ${n} doesn't fit`);
    this.state[n] = 'following';
    this.orders += 1;
    this.order[n] = this.orders;
    this.followers.push(n);
    this.lastProgress = this.clock;
    this.steps.push(follow(n, this.orders));
  }
  goHome() {
    const home = this.followers.map((n) => [n, this.nextPerch++]);
    for (const [n, k] of home) {
      this.state[n] = 'going-home';
      this.perch[n] = k;
      this.landing.push(n);
    }
    this.followers = [];
    this.steps.push(goHome(home));
  }
  landed(n) {
    if (this.landing[0] !== n) throw new Error(`scripted run: ${n} isn't next to land`);
    this.landing.shift();
    this.state[n] = 'perched';
    this.tally += 1;
    this.lastProgress = this.clock;
    const group = GROUP_OF[n];
    const found = MEMBERS[group].every((m) => this.state[m] === 'perched') ? group : null;
    if (found) this.found.push(found);
    this.steps.push(landed(n, this.tally, found));
    return found;
  }
  say(id, ms) {
    if (this.line === null && this.lineQueue.length === 0) {
      this.line = { id, end: this.clock + ms };
      this.steps.push(say(id, ms, this.clock, 0));
    } else {
      this.lineQueue.push({ id, ms });
      this.steps.push(say(id, ms, null, this.lineQueue.length));
    }
  }
  /** When the last line playing or waiting ends. */
  linesEnd() {
    let end = this.line ? this.line.end : this.clock;
    for (const q of this.lineQueue) end += q.ms;
    return end;
  }
  askFromRoostFront() {
    const w = where(0, 4000, 'ground', this.lost());
    if (this.groupLost('barrel')) this.steps.push(ask(w, 'barrel', g(6), SPOTS[g(6)]));
    else if (this.groupLost('long-grass')) this.steps.push(ask(w, 'long-grass', g(7), SPOTS[g(7)]));
    else if (this.groupLost('roof')) this.steps.push(ask(w, 'roof', TRELLIS, xz(-21000, 3000)));
    else this.steps.push(ask(w, 'roost', ROOST, xz(0, 0)));
  }
}

/**
 * A group's own moments from its start time T, as [time, action]; gives them and the time its last
 * Gearling starts following. roofOrder is the order the roof pair follow in.
 */
function groupMoments(group, T, roofOrder) {
  const m = [];
  if (group === 'roof') {
    const [first, second] = roofOrder;
    m.push([T, (r) => r.at(T, true)]); // up the trellis: quiet while climbing
    m.push([T + 3000, (r) => r.at(T + 3000, false)]); // on the roof
    // On the roof, from (-23200, 4300): gearling.04 is 130,000 away squared, gearling.05 1,130,000.
    m.push([T + 3500, (r) => r.steps.push(ask(where(-23200, 4300, 'roof', r.lost()), 'roof', g(4), SPOTS[g(4)]))]);
    m.push([T + 4000, (r) => r.follow(first)]);
    // Then the goal is the roof Gearling still lost.
    m.push([T + 4500, (r) => r.steps.push(ask(where(-23200, 4300, 'roof', r.lost()), 'roof', g(second), SPOTS[g(second)]))]);
    m.push([T + 5000, (r) => r.follow(second)]);
    m.push([T + 7000, (r) => r.at(T + 7000, true)]); // down the trellis
    m.push([T + 10000, (r) => r.at(T + 10000, false)]);
    return { moments: m, ready: T + 10000 };
  }
  if (group === 'barrel') {
    m.push([T + 3000, (r) => r.follow(6)]); // the barrel pushed over, Nugget rolls out
    return { moments: m, ready: T + 3000 };
  }
  // long grass, in the order 07, 09, 10, 08
  m.push([T + 2000, (r) => r.follow(7)]);
  m.push([T + 2800, (r) => r.follow(9)]);
  // From (6500, 25500) the lost long-grass pair are gearling.08 at 500,000 and gearling.10 at 2,500,000,
  // squared; the roof's foot and the barrel are over 1,000,000,000 away. The group is a goal until the last follows.
  m.push([T + 3000, (r) => r.steps.push(ask(where(6500, 25500, 'ground', r.lost()), 'long-grass', g(8), SPOTS[g(8)]))]);
  m.push([T + 3600, (r) => r.follow(10)]);
  m.push([T + 4400, (r) => r.follow(8)]);
  return { moments: m, ready: T + 4400 };
}

/** One trip out and home: the groups taken together, then goHome, the landings and the found lines. Gives the next start time. */
function segment(r, groups, T, roofOrder) {
  const moments = [[T, (rr) => rr.askFromRoostFront()]];
  let start = T;
  let ready = T;
  const followOrder = [];
  for (const group of groups) {
    const gm = groupMoments(group, start, roofOrder);
    moments.push(...gm.moments);
    ready = gm.ready;
    start = gm.ready + 3000;
    followOrder.push(...(group === 'roof' ? roofOrder : group === 'barrel' ? [6] : [7, 9, 10, 8]));
  }
  const homeAt = ready + 7000;
  moments.push([homeAt, (rr) => rr.goHome()]);
  let last = homeAt;
  followOrder.forEach((n, i) => {
    const at = homeAt + 1500 * (i + 1);
    last = at;
    moments.push([at, (rr) => rr.landed(n)]);
    const group = GROUP_OF[n];
    const lastOfGroup = followOrder.filter((m) => GROUP_OF[m] === group).pop() === n;
    // The build asks for the found line 1 second after the landing that finishes the group (BOC-40).
    if (lastOfGroup) moments.push([at + 1000, (rr) => rr.say(FOUND_LINE[group], FOUND_MS[group])]);
  });
  moments.sort((a, b) => a[0] - b[0]); // stable: moments at one time keep their order
  for (const [t, act] of moments) {
    r.at(t);
    act(r);
  }
  return last + 1000 + 3000;
}

function scriptedRun(trips, roofOrder) {
  const r = new Run();
  r.steps.push(ask(where(0, 30000, 'ground', []), 'roost', ROOST, xz(0, 0))); // before reaching the roost, the roost
  r.at(6000, false);
  r.reach();
  r.say(LINE.intro, 5200);
  r.at(11200);
  let T = 14000;
  for (const groups of trips) T = segment(r, groups, T, roofOrder);
  // The count: chime 1 starts 0.5 s after the last found line ends (BOC-48), quiet until the bell has rung out.
  const E = r.linesEnd();
  r.at(E);
  r.at(E + 500, true);
  r.at(E + 12000, false);
  r.say(LINE.cheer, 4200);
  r.at(E + 16200);
  const perches = [];
  for (let k = 1; k <= 10; k++) {
    const n = k <= 3 ? k : Number(Object.keys(r.perch).find((m) => r.perch[m] === k));
    perches.push({ id: p(k), full: true, gearling: g(n) });
  }
  const gearlings = [];
  for (let n = 1; n <= 10; n++) {
    gearlings.push({ id: g(n), state: 'perched', order: n <= 3 ? null : r.order[n], perch: p(n <= 3 ? n : r.perch[n]) });
  }
  r.steps.push(
    snap({
      t: E + 16200,
      begun: true,
      begun_at: 6000,
      done: true,
      tally: 10,
      follow_count: 7,
      gearlings,
      perches,
      landing_queue: [],
      found: r.found,
      help: { level: 0, lasting: [], offer: null, next_offer_at: null, last_tap_at: null },
      line: null,
      line_queue: [],
      quiet: false,
      next_at: null,
      refused_calls: 0,
    }),
  );
  return r.steps;
}

const G1 = 'gates.list[G1-roost-end-to-end]';
const COMMON = ['roost_core.interface[follow]', 'roost_core.interface[goHome]', 'roost_core.interface[landed]', 'gearlings.going_home', 'roost.perches', 'rafi.reactions', 'tassel.pointing_the_way'];
const NAMES = { roof: 'roof', barrel: 'barrel', 'long-grass': 'long-grass' };
const ORDERS = [
  ['roof', 'barrel', 'long-grass'],
  ['roof', 'long-grass', 'barrel'],
  ['barrel', 'roof', 'long-grass'],
  ['barrel', 'long-grass', 'roof'],
  ['long-grass', 'roof', 'barrel'],
  ['long-grass', 'barrel', 'roof'],
];

const cases = ORDERS.map((order, i) => {
  const roofOrder = i < 3 ? [4, 5] : [5, 4];
  return kase({
    name: `order-${order.map((o) => NAMES[o]).join('-')}`,
    about: `G1, order ${i + 1} of 6: the whole roost from the start setup, one group at a time (${order.join(', ')}), the roof pair following in the order ${roofOrder.map(g).join(', ')}, with Rafi's intro, found lines and cheer, the way asked at each trip's start, and the count`,
    covers: [G1, ...COMMON],
    create: create({ t: 0, offers: true }),
    steps: scriptedRun(order.map((o) => [o]), roofOrder),
  });
});

cases.push(
  kase({
    name: 'pairs-roof-and-barrel',
    about: 'G1, two groups following at once: the roof pair and the barrel Gearling go home together, so the roof found line plays and the barrel found line waits for it; then the long grass',
    covers: [G1, ...COMMON, 'tassel.lines_never_overlap'],
    create: create({ t: 0, offers: true }),
    steps: scriptedRun([['roof', 'barrel'], ['long-grass']], [4, 5]),
  }),
  kase({
    name: 'pairs-barrel-and-long-grass',
    about: 'G1, two groups following at once: the barrel Gearling and the long-grass four go home together, then the roof pair',
    covers: [G1, ...COMMON],
    create: create({ t: 0, offers: true }),
    steps: scriptedRun([['barrel', 'long-grass'], ['roof']], [5, 4]),
  }),
);

export default cases;
