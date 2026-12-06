// Every refusal reason and detail the calls builds make can give (kit/roost-core/DESIGN.md, the call table,
// Reasons, Arguments, Order of checks), and the 16 refusals snapshot() keeps. time-backwards, done and
// unknown-line come only from the real game's advance, tapTassel and say, which builds never call
// (roost_core.not_called), so no golden case has them.

import { ROOST, SPOTS, ask, create, follow, g, goHome, kase, landed, reach, refused, refusalsAfter, snap, where, xz } from '../golden-dsl.mjs';

const W = where(0, 4000, 'ground', []);
const ALL = [4, 5, 6, 7, 8, 9, 10];

const beforeBegin = [
  refused('follow', [g(4)], 'not-begun'),
  refused('goHome', [], 'not-begun'),
  refused('landed', [g(4)], 'not-going-home', 'lost'), // landed has no not-begun: the Gearling isn't going home
  ask(W, 'roost', ROOST, xz(0, 0)), // before reachRoost no position is needed
  reach(),
  refused('reachRoost', [], 'already-begun'),
  refused('follow', [g(1)], 'not-lost', 'perched'),
  follow(4, 1),
  refused('follow', [g(4)], 'not-lost', 'following'),
  refused('landed', [g(4)], 'not-going-home', 'following'),
  goHome([[4, 4]]),
  refused('follow', [g(4)], 'not-lost', 'going-home'),
  refused('landed', [g(1)], 'not-going-home', 'perched'),
  landed(4, 4),
  refused('follow', [g(4)], 'not-lost', 'perched'),
];

const P0 = { x: 0, z: 0, on: 'ground' };
const badArgs = [
  refused('follow', [5], 'bad-argument'), // the argument is checked before the state (not-begun)
  refused('follow', ['gearling.11'], 'unknown-gearling'), // and so is the id
  reach(),
  refused('follow', [5], 'bad-argument'),
  refused('follow', [null], 'bad-argument'),
  refused('follow', [], 'bad-argument'),
  refused('follow', [{ id: g(4) }], 'bad-argument'),
  refused('follow', ['gearling.11'], 'unknown-gearling'),
  refused('follow', ['Gearling.04'], 'unknown-gearling'),
  refused('follow', [''], 'unknown-gearling'),
  refused('landed', [4], 'bad-argument'),
  refused('landed', [], 'bad-argument'),
  refused('landed', ['gearling.00'], 'unknown-gearling'),
  refused('askWay', [], 'bad-argument'),
  refused('askWay', [null], 'bad-argument'),
  refused('askWay', [{}], 'bad-argument'),
  refused('askWay', [{ player: P0 }], 'bad-argument'), // no lost
  refused('askWay', [{ player: { x: 0, z: 0, on: 'sky' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: 0, z: 0 }, lost: {} }], 'bad-argument'), // no on
  refused('askWay', [{ player: { x: 0.5, z: 0, on: 'ground' }, lost: {} }], 'bad-argument'), // before missing-position
  refused('askWay', [{ player: { x: 10000001, z: 0, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: 0, z: -10000001, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: '0', z: 0, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: [] }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: { 'gearling.11': { x: 0, z: 0 } } }], 'bad-argument'), // a key that isn't a Gearling id
  refused('askWay', [{ player: P0, lost: { [g(4)]: { x: 0 } } }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: { [g(1)]: { x: 'a', z: 0 } } }], 'bad-argument'), // every value must be XZ, even a home Gearling's
  refused('askWay', [{ player: P0, lost: { [g(6)]: null } }], 'bad-argument'), // a lost value that isn't an object
  // the edges that are allowed
  ask(
    { player: { x: 10000000, z: -10000000, on: 'trellis' }, lost: where(0, 0, 'ground', ALL).lost },
    // on the trellis the roof goal is the nearer roof Gearling: from (10,000,000, -10,000,000) gearling.06 at
    // (18000, -6000) is nearest of all (9,982,000² + 9,994,000²), well inside the safe integers
    'barrel',
    g(6),
    SPOTS[g(6)],
  ),
];

// 21 refusals among 6 accepted calls, so the kept refusals' seq isn't their count.
const kept = [
  refused('goHome', [], 'not-begun'),
  refused('follow', [g(4)], 'not-begun'),
  refused('landed', [g(4)], 'not-going-home', 'lost'),
  refused('follow', [10], 'bad-argument'),
  ask(W, 'roost', ROOST, xz(0, 0)),
  reach(),
  refused('reachRoost', [], 'already-begun'),
  refused('follow', [g(2)], 'not-lost', 'perched'),
  refused('follow', ['gearling.99'], 'unknown-gearling'),
  refused('goHome', [], 'no-followers'),
  follow(5, 1),
  refused('landed', [g(5)], 'not-going-home', 'following'),
  refused('landed', [g(1)], 'not-going-home', 'perched'),
  refused('askWay', [where(0, 0, 'ground', [4, 6, 7, 8, 9])], 'missing-position', g(10)),
  refused('askWay', [{}], 'bad-argument'),
  follow(4, 2),
  goHome([[5, 4], [4, 5]]),
  refused('landed', [g(4)], 'out-of-order', g(5)),
  refused('follow', [g(4)], 'not-lost', 'going-home'),
  landed(5, 4),
  refused('landed', [g(6)], 'not-going-home', 'lost'),
  refused('goHome', [], 'no-followers'),
  refused('landed', ['gearling.4'], 'unknown-gearling'),
  refused('follow', [null], 'bad-argument'),
  refused('askWay', [null], 'bad-argument'),
  refused('reachRoost', [], 'already-begun'),
  refused('landed', [g(5)], 'not-going-home', 'perched'),
];

export default [
  kase({
    name: 'refusals-state',
    about: 'not-begun, already-begun, not-lost and not-going-home with each state as detail; askWay needs no roost and no position before reachRoost',
    covers: ['roost_core.rules', 'roost_core.interface[follow]', 'roost_core.interface[landed]', 'roost_core.interface[reachRoost]', 'gearlings.follow.when'],
    create: create({ offers: false }),
    steps: [...beforeBegin, snap({ tally: 4, ...refusalsAfter(beforeBegin) })],
  }),
  kase({
    name: 'refusals-arguments',
    about: 'bad-argument for every argument rule of the calls builds make, unknown-gearling, arguments checked before the state and before missing-position, and the edges that are allowed',
    covers: ['roost_core.rules', 'roost_core.numbers', 'roost_core.where', 'roost_core.interface[follow]', 'roost_core.interface[landed]', 'roost_core.interface[askWay]'],
    create: create({ offers: false }),
    steps: [...badArgs, snap({ ...refusalsAfter(badArgs) })],
  }),
  kase({
    name: 'refusals-kept-16',
    about: 'snapshot keeps the last 16 refusals with their seq; refused_calls counts every one; accepted calls take a seq too',
    covers: ['roost_core.rules'],
    create: create({ offers: false }),
    steps: [...kept, snap({ ...refusalsAfter(kept) })],
  }),
];
