// G1's runs (gates.list[G1-roost-end-to-end]): the whole roost in all six orders of the three groups, and
// the two runs with two groups following at once (roof with barrel, barrel with long grass: harness
// DESIGN.md §16, gap 37). Each is one scripted run of the calls a build makes, worked out step by step by the
// bookkeeping below, which follows the spec's words directly:
//   - follow gives the n-th follow; goHome sends every follower in follow order to the next free perches in
//     fill order; landed counts the tally, and names a group when its last Gearling lands (BOC-35, BOC-22);
//   - the way is asked before the roost is reached, at each trip's start from the roost's front, on the roof
//     and in the long grass (BOC-22).
// The roost is made as at the start, with offers false (roost_core.interface[createRoost]); no call moves
// roost-core's clock, which stays at 0, and no help offer ever comes.
// The way from the roost's front, (0, 4000) on the ground, uses these squared distances from SPOTS: barrel
// (gearling.06) 424,000,000; long grass (gearling.07, its nearest) 436,000,000; roof (the trellis's foot)
// 442,000,000. So the goal there is the first of barrel, long grass and roof that is still lost.

import { ROOST, SPOTS, TRELLIS, ask, create, follow, g, goHome, kase, landed, p, reach, snap, where, xz } from '../golden-dsl.mjs';

const MEMBERS = { roof: [4, 5], barrel: [6], 'long-grass': [7, 8, 9, 10] };
const GROUP_OF = { 4: 'roof', 5: 'roof', 6: 'barrel', 7: 'long-grass', 8: 'long-grass', 9: 'long-grass', 10: 'long-grass' };

class Run {
  constructor() {
    this.steps = [];
    this.begun = false;
    this.orders = 0;
    this.followers = [];
    this.nextPerch = 4;
    this.landing = [];
    this.tally = 3;
    this.state = {};
    this.order = {};
    this.perch = {};
    for (const n of [4, 5, 6, 7, 8, 9, 10]) this.state[n] = 'lost';
    this.found = [];
  }
  lost() {
    return [4, 5, 6, 7, 8, 9, 10].filter((n) => this.state[n] === 'lost');
  }
  groupLost(group) {
    return MEMBERS[group].every((n) => this.state[n] === 'lost');
  }
  reach() {
    this.begun = true;
    this.steps.push(reach());
  }
  follow(n) {
    if (!this.begun || this.state[n] !== 'lost') throw new Error(`scripted run: follow ${n} doesn't fit`);
    this.state[n] = 'following';
    this.orders += 1;
    this.order[n] = this.orders;
    this.followers.push(n);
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
    const group = GROUP_OF[n];
    const found = MEMBERS[group].every((m) => this.state[m] === 'perched') ? group : null;
    if (found) this.found.push(found);
    this.steps.push(landed(n, this.tally, found));
  }
  askFromRoostFront() {
    const w = where(0, 4000, 'ground', this.lost());
    if (this.groupLost('barrel')) this.steps.push(ask(w, 'barrel', g(6), SPOTS[g(6)]));
    else if (this.groupLost('long-grass')) this.steps.push(ask(w, 'long-grass', g(7), SPOTS[g(7)]));
    else if (this.groupLost('roof')) this.steps.push(ask(w, 'roof', TRELLIS, xz(-21000, 3000)));
    else this.steps.push(ask(w, 'roost', ROOST, xz(0, 0)));
  }
}

/** A group's own calls, in order. roofOrder is the order the roof pair follow in. Gives the follow order. */
function groupCalls(r, group, roofOrder) {
  if (group === 'roof') {
    const [first, second] = roofOrder;
    // On the roof, from (-23200, 4300): gearling.04 is 130,000 away squared, gearling.05 1,130,000.
    r.steps.push(ask(where(-23200, 4300, 'roof', r.lost()), 'roof', g(4), SPOTS[g(4)]));
    r.follow(first);
    // Then the goal is the roof Gearling still lost.
    r.steps.push(ask(where(-23200, 4300, 'roof', r.lost()), 'roof', g(second), SPOTS[g(second)]));
    r.follow(second);
    return roofOrder;
  }
  if (group === 'barrel') {
    r.follow(6); // the barrel pushed over, Nugget rolls out
    return [6];
  }
  // long grass, in the order 07, 09, 10, 08
  r.follow(7);
  r.follow(9);
  // From (6500, 25500) the lost long-grass pair are gearling.08 at 500,000 and gearling.10 at 2,500,000,
  // squared; the roof's foot and the barrel are over 1,000,000,000 away. The group is a goal until the last follows.
  r.steps.push(ask(where(6500, 25500, 'ground', r.lost()), 'long-grass', g(8), SPOTS[g(8)]));
  r.follow(10);
  r.follow(8);
  return [7, 9, 10, 8];
}

/** One trip out and home: the way from the roost's front, the groups taken together, then goHome and the landings. */
function trip(r, groups, roofOrder) {
  r.askFromRoostFront();
  const followOrder = [];
  for (const group of groups) followOrder.push(...groupCalls(r, group, roofOrder));
  r.goHome();
  for (const n of followOrder) r.landed(n);
}

function scriptedRun(trips, roofOrder) {
  const r = new Run();
  r.steps.push(ask(where(0, 30000, 'ground', []), 'roost', ROOST, xz(0, 0))); // before reaching the roost, the roost
  r.reach();
  for (const groups of trips) trip(r, groups, roofOrder);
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
      t: 0,
      offers_on: false,
      begun: true,
      begun_at: 0,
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
const COMMON = ['roost_core.interface[follow]', 'roost_core.interface[goHome]', 'roost_core.interface[landed]', 'roost_core.interface[askWay]', 'gearlings.going_home', 'roost.perches', 'tassel.pointing_the_way'];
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
    name: `order-${order.join('-')}`,
    about: `G1, order ${i + 1} of 6: the whole roost from the start setup, one group at a time (${order.join(', ')}), the roof pair following in the order ${roofOrder.map(g).join(', ')}, with the way asked at each trip's start, on the roof and in the long grass`,
    covers: [G1, ...COMMON],
    create: create({ t: 0, offers: false }),
    steps: scriptedRun(order.map((o) => [o]), roofOrder),
  });
});

cases.push(
  kase({
    name: 'pairs-roof-and-barrel',
    about: 'G1, two groups following at once: the roof pair and the barrel Gearling go home together, the roof found as its second Gearling lands and the barrel with the next landing; then the long grass',
    covers: [G1, ...COMMON],
    create: create({ t: 0, offers: false }),
    steps: scriptedRun([['roof', 'barrel'], ['long-grass']], [4, 5]),
  }),
  kase({
    name: 'pairs-barrel-and-long-grass',
    about: 'G1, two groups following at once: the barrel Gearling and the long-grass four go home together, then the roof pair',
    covers: [G1, ...COMMON],
    create: create({ t: 0, offers: false }),
    steps: scriptedRun([['barrel', 'long-grass'], ['roof']], [5, 4]),
  }),
);

export default cases;
