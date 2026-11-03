// The counting in every legal order (gates.list[G1-roost-end-to-end]; roost_core.interface[follow, goHome,
// landed]): every order the seven runaways can be followed in (7! = 5,040), each with every way of sending
// them home in batches (2^6 = 64), the batch landing at once after each goHome: 322,560 whole runs per
// build. Then lcg-made runs with the landings put off and mixed in with later follows and batches, wrong
// landings and repeated calls included. A small counting model below, written straight from the spec's
// words, gives every answer; each answer and each run's last snapshot must match it as JSON text.
//
// The model: follow gives the n-th follow; goHome sends every follower, in follow order, to the next free
// perches in fill order; landed lands the head of the landing queue only, counts the tally, names a group
// when its last Gearling lands, and says done at ten. Refusals in the DESIGN.md check order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { g, lcg, loadBoth, options, p } from './helpers.mjs';

const builds = await loadBoth();
const RUNAWAYS = [4, 5, 6, 7, 8, 9, 10];
const GROUP = { 1: 'home', 2: 'home', 3: 'home', 4: 'roof', 5: 'roof', 6: 'barrel', 7: 'long-grass', 8: 'long-grass', 9: 'long-grass', 10: 'long-grass' };
const MEMBERS = { roof: [4, 5], barrel: [6], 'long-grass': [7, 8, 9, 10] };

class Model {
  constructor() {
    this.begun = false;
    this.state = {};
    this.order = {};
    this.perch = {};
    for (let n = 1; n <= 10; n++) {
      this.state[n] = n <= 3 ? 'perched' : 'lost';
      this.order[n] = null;
      this.perch[n] = n <= 3 ? n : null;
    }
    this.count = 0;
    this.nextPerch = 4;
    this.queue = [];
    this.tally = 3;
    this.found = [];
    this.refused = 0;
  }
  no(reason, detail) {
    this.refused += 1;
    return detail === undefined ? { ok: false, refused: reason } : { ok: false, refused: reason, detail };
  }
  reach() {
    if (this.begun) return this.no('already-begun');
    this.begun = true;
    return { ok: true };
  }
  follow(n) {
    if (n < 1 || n > 10) return this.no('unknown-gearling');
    if (!this.begun) return this.no('not-begun');
    if (this.state[n] !== 'lost') return this.no('not-lost', this.state[n]);
    this.count += 1;
    this.state[n] = 'following';
    this.order[n] = this.count;
    return { ok: true, order: this.count };
  }
  goHome() {
    if (!this.begun) return this.no('not-begun');
    const batch = RUNAWAYS.filter((n) => this.state[n] === 'following').sort((a, b) => this.order[a] - this.order[b]);
    if (batch.length === 0) return this.no('no-followers');
    const home = [];
    for (const n of batch) {
      this.state[n] = 'going-home';
      this.perch[n] = this.nextPerch;
      this.nextPerch += 1;
      this.queue.push(n);
      home.push({ gearling: g(n), perch: p(this.perch[n]) });
    }
    return { ok: true, home };
  }
  landed(n) {
    if (n < 1 || n > 10) return this.no('unknown-gearling');
    if (this.state[n] !== 'going-home') return this.no('not-going-home', this.state[n]);
    if (this.queue[0] !== n) return this.no('out-of-order', g(this.queue[0]));
    this.queue.shift();
    this.state[n] = 'perched';
    this.tally += 1;
    const group = GROUP[n];
    let found = null;
    if (MEMBERS[group].every((m) => this.state[m] === 'perched')) {
      found = group;
      this.found.push(group);
    }
    return { ok: true, tally: this.tally, done: this.tally === 10, found };
  }
  /** The counting part of the snapshot. */
  counting() {
    const ids = Array.from({ length: 10 }, (_, i) => i + 1);
    const holder = {};
    for (const n of ids) if (this.perch[n] !== null) holder[this.perch[n]] = n;
    return {
      done: this.tally === 10,
      tally: this.tally,
      follow_count: this.count,
      gearlings: ids.map((n) => ({ id: g(n), group: GROUP[n], state: this.state[n], order: this.order[n], perch: this.perch[n] === null ? null : p(this.perch[n]) })),
      perches: ids.map((k) => ({ id: p(k), full: holder[k] !== undefined && this.state[holder[k]] === 'perched', gearling: holder[k] === undefined ? null : g(holder[k]) })),
      landing_queue: this.queue.map(g),
      found: [...this.found],
      refused_calls: this.refused,
    };
  }
}

function countingOf(s) {
  const { done, tally, follow_count, gearlings, perches, landing_queue, found, refused_calls } = s;
  return JSON.stringify({ done, tally, follow_count, gearlings, perches, landing_queue, found, refused_calls });
}

function permutations(list) {
  if (list.length <= 1) return [list];
  const out = [];
  list.forEach((x, i) => {
    for (const rest of permutations([...list.slice(0, i), ...list.slice(i + 1)])) out.push([x, ...rest]);
  });
  return out;
}

const PERMS = permutations(RUNAWAYS);

/** One run: follow in this order, goHome after the follows whose bit is set (and after the last), land each batch at once. */
function wholeRun(core, perm, cuts) {
  const r = core.createRoost(options({ offers: false }));
  const m = new Model();
  const problems = [];
  const same = (what, got, want) => {
    const a = JSON.stringify(got);
    const b = JSON.stringify(want);
    if (a !== b) problems.push(`${what}: got ${a}, want ${b}`);
  };
  same('reachRoost', r.reachRoost(), m.reach());
  perm.forEach((n, i) => {
    same(`follow ${n}`, r.follow(g(n)), m.follow(n));
    if (i === perm.length - 1 || (cuts >> i) & 1) {
      const want = m.goHome();
      same('goHome', r.goHome(), want);
      for (const h of want.home) {
        const k = Number(h.gearling.slice(-2));
        same(`landed ${k}`, r.landed(h.gearling), m.landed(k));
      }
    }
  });
  const s = r.snapshot();
  if (countingOf(s) !== JSON.stringify(m.counting())) problems.push(`snapshot: got ${countingOf(s)}, want ${JSON.stringify(m.counting())}`);
  if (!s.done || s.tally !== 10 || s.found.length !== 3) problems.push('the run did not end done with all three groups found');
  return problems;
}

for (const [name, core] of Object.entries(builds)) {
  test(`${name}: all 5,040 follow orders x all 64 batchings, each batch landing at once`, () => {
    assert.equal(PERMS.length, 5040);
    let runs = 0;
    const bad = [];
    const foundOrders = new Set();
    for (const perm of PERMS) {
      for (let cuts = 0; cuts < 64; cuts++) {
        const problems = wholeRun(core, perm, cuts);
        runs += 1;
        if (problems.length && bad.length < 5) bad.push(`order ${perm.join(',')} cuts ${cuts}: ${problems.slice(0, 2).join('; ')}`);
      }
      // the group order this follow order gives when everyone goes home one at a time
      const r = core.createRoost(options({ offers: false }));
      r.reachRoost();
      for (const n of perm) {
        r.follow(g(n));
        r.goHome();
        r.landed(g(n));
      }
      foundOrders.add(r.snapshot().found.join(' > '));
    }
    assert.deepEqual(bad, []);
    assert.equal(runs, 322560);
    assert.equal(foundOrders.size, 6, 'every order of the three groups was reached');
  });

  test(`${name}: landings put off and mixed with later follows and batches, wrong calls included`, () => {
    const rng = lcg(name === 'esm' ? 101 : 202);
    const bad = [];
    let refusalsSeen = 0;
    let outOfOrder = 0;
    let deferred = 0;
    for (let run = 0; run < 20000; run++) {
      const r = core.createRoost(options({ offers: false }));
      const m = new Model();
      const log = [];
      const same = (what, got, want) => {
        log.push(what);
        const a = JSON.stringify(got);
        const b = JSON.stringify(want);
        if (a !== b && bad.length < 5) bad.push(`run ${run}, ${log.join(' ')}: got ${a}, want ${b}`);
      };
      if (rng.chance(1, 10)) same('follow-early', r.follow(g(4)), m.follow(4)); // before reachRoost
      if (rng.chance(1, 10)) same('goHome-early', r.goHome(), m.goHome());
      same('reach', r.reachRoost(), m.reach());
      for (let step = 0; step < 60 && m.tally < 10; step++) {
        const k = rng.int(12);
        if (k < 4) {
          const n = rng.chance(9, 10) ? rng.pick(RUNAWAYS) : rng.pick([1, 2, 3]);
          same(`f${n}`, r.follow(g(n)), m.follow(n));
        } else if (k < 6) {
          if (m.queue.length) deferred += 1;
          same('home', r.goHome(), m.goHome());
        } else if (k < 10) {
          if (m.queue.length) same(`l${m.queue[0]}`, r.landed(g(m.queue[0])), m.landed(m.queue[0]));
        } else if (k === 10) {
          const n = rng.pick([...RUNAWAYS, 1, 2]);
          const want = m.landed(n);
          if (!want.ok) refusalsSeen += 1;
          if (want.refused === 'out-of-order') outOfOrder += 1;
          same(`L${n}`, r.landed(g(n)), want);
        } else if (rng.chance(1, 4)) same('reach-again', r.reachRoost(), m.reach());
      }
      const s = r.snapshot();
      if (countingOf(s) !== JSON.stringify(m.counting()) && bad.length < 5) bad.push(`run ${run} snapshot: got ${countingOf(s)}, want ${JSON.stringify(m.counting())}`);
    }
    assert.deepEqual(bad, []);
    assert.ok(refusalsSeen > 1000 && outOfOrder > 100 && deferred > 1000, `coverage: ${refusalsSeen} refused landings, ${outOfOrder} out of order, ${deferred} batches sent while one waited`);
  });
}
