// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// Every refusal reason and detail (kit/roost-core/DESIGN.md, the call table, Reasons, Arguments, Order of
// checks), the 16 refusals snapshot() keeps, and the unknown call names Roost.call refuses.

import { LINE, ROOST, SPOTS, T_MAX, adv, ask, create, follow, g, goHome, kase, landed, p, reach, refused, refusalsAfter, say, silent, snap, tap, target, where, xz } from '../../../tools/golden-dsl.mjs';

const W = where(0, 4000, 'ground', []);
const ALL = [4, 5, 6, 7, 8, 9, 10];

const beforeBegin = [
  refused('follow', [g(4)], 'not-begun'),
  refused('goHome', [], 'not-begun'),
  refused('landed', [g(4)], 'not-going-home', 'lost'), // landed has no not-begun: the Gearling isn't going home
  refused('tapTassel', [W], 'not-begun'),
  ask(W, 'roost', ROOST, xz(0, 0)), // before reachRoost no position is needed
  target(W, 0, null),
  say(LINE.intro, 5000, 0, 0), // lines need no roost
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
  reach(),
  refused('follow', [5], 'bad-argument'),
  refused('follow', [null], 'bad-argument'),
  refused('follow', [], 'bad-argument'),
  refused('follow', [{ id: g(4) }], 'bad-argument'),
  refused('follow', ['gearling.11'], 'unknown-gearling'),
  refused('follow', ['Gearling.04'], 'unknown-gearling'),
  refused('follow', [''], 'unknown-gearling'),
  refused('landed', [4], 'bad-argument'),
  refused('landed', ['gearling.00'], 'unknown-gearling'),
  refused('advance', [-1, false], 'bad-argument'),
  refused('advance', [1.5, false], 'bad-argument'),
  refused('advance', ['100', false], 'bad-argument'),
  refused('advance', [100, 'false'], 'bad-argument'),
  refused('advance', [100], 'bad-argument'),
  refused('advance', [100, 0], 'bad-argument'),
  refused('advance', [T_MAX + 1, false], 'bad-argument'), // past the bound in DESIGN.md, Changes during build
  refused('advance', [9007199254740992, false], 'bad-argument'), // 2^53: not a safe integer
  adv(0, false, [], 20000), // t equal to the clock is fine
  refused('askWay', [], 'bad-argument'),
  refused('askWay', [null], 'bad-argument'),
  refused('askWay', [{}], 'bad-argument'),
  refused('askWay', [{ player: P0 }], 'bad-argument'), // no lost
  refused('askWay', [{ player: { x: 0, z: 0, on: 'sky' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: 0, z: 0 }, lost: {} }], 'bad-argument'), // no on
  refused('askWay', [{ player: { x: 0.5, z: 0, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: 10000001, z: 0, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: 0, z: -10000001, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: { x: '0', z: 0, on: 'ground' }, lost: {} }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: [] }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: { 'gearling.11': { x: 0, z: 0 } } }], 'bad-argument'), // a key that isn't a Gearling id
  refused('askWay', [{ player: P0, lost: { [g(4)]: { x: 0 } } }], 'bad-argument'),
  refused('askWay', [{ player: P0, lost: { [g(1)]: { x: 'a', z: 0 } } }], 'bad-argument'), // every value must be XZ, even a home Gearling's
  refused('tapTassel', [null], 'bad-argument'),
  refused('tapTassel', [{ player: { x: 0, z: 0, on: 'water' }, lost: {} }], 'bad-argument'),
  refused('helpTarget', ['here'], 'bad-argument'),
  refused('helpTarget', [{ player: P0, lost: { [g(6)]: null } }], 'bad-argument'),
  refused('say', [5, 1000], 'bad-argument'),
  refused('say', [LINE.intro, 0], 'bad-argument'),
  refused('say', [LINE.intro, -5], 'bad-argument'),
  refused('say', [LINE.intro, 1.5], 'bad-argument'),
  refused('say', [LINE.intro, T_MAX + 1], 'bad-argument'),
  refused('say', [LINE.intro], 'bad-argument'),
  refused('say', ['line.nope', 1000], 'unknown-line'),
  refused('say', ['line.nope', 0], 'bad-argument'), // the arguments are checked before the line's id
  refused('fly', [], 'bad-argument'), // Roost.call with a name that isn't a call
  refused('createRoost', [], 'bad-argument'),
  refused('constructor', [], 'bad-argument'),
  refused('toString', [], 'bad-argument'),
  refused('__proto__', [], 'bad-argument'),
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

// 21 refusals, a silent advance (not logged) and an advance that only changes quiet (logged).
const kept = [
  refused('goHome', [], 'not-begun'),
  refused('follow', [g(4)], 'not-begun'),
  refused('tapTassel', [W], 'not-begun'),
  refused('landed', [g(4)], 'not-going-home', 'lost'),
  refused('say', ['line.x', 1], 'unknown-line'),
  refused('advance', [-5, false], 'bad-argument'),
  reach(),
  refused('reachRoost', [], 'already-begun'),
  refused('follow', [g(2)], 'not-lost', 'perched'),
  refused('follow', ['gearling.99'], 'unknown-gearling'),
  refused('goHome', [], 'no-followers'),
  silent(10, false),
  refused('advance', [5, false], 'time-backwards', 10),
  adv(10, true, [], null), // quiet changes: logged, so the seq moves on
  refused('advance', [9, true], 'time-backwards', 10),
  refused('landed', [g(1)], 'not-going-home', 'perched'),
  refused('askWay', [where(0, 0, 'ground', [4, 5, 6, 7, 8, 9])], 'missing-position', g(10)),
  refused('say', [LINE.cheer, 0], 'bad-argument'),
  refused('helpTarget', [{}], 'bad-argument'),
  refused('tapTassel', [{}], 'bad-argument'),
  refused('follow', [10], 'bad-argument'),
  refused('landed', [g(5)], 'not-going-home', 'lost'),
  refused('goHome', [], 'no-followers'),
  refused('fly', [1, 2], 'bad-argument'),
];

const backwards = [
  refused('advance', [4999, false], 'time-backwards', 5000),
  adv(5000, false, [], null), // nothing due before reachRoost
  reach(),
  adv(25000, false, [[25000, 'help-offer', 2]], 35000),
  refused('advance', [24999, true], 'time-backwards', 25000), // refused: quiet stays false
  snap({ t: 25000, quiet: false, help: { offer: { level: 2, opened_at: 25000, closes_at: 35000 } } }),
  adv(25000, true, [], 35000), // an open offer's time runs on while quiet
  adv(35000, true, [[35000, 'offer-declined', 2]], null), // the next offer isn't counted while quiet
  snap({ help: { offer: null, no_offer_until: 125000, next_offer_at: 125000 }, next_at: null, quiet: true }),
  adv(130000, false, [[130000, 'help-offer', 2]], 140000), // due at 125000 while quiet, so it opens as quiet clears
];

export default [
  kase({
    name: 'refusals-state',
    about: 'not-begun, already-begun, not-lost and not-going-home with each state as detail; what needs no roost (askWay, helpTarget, say) before reachRoost',
    covers: ['roost_core.rules', 'roost_core.interface[follow]', 'roost_core.interface[landed]', 'roost_core.interface[reachRoost]', 'gearlings.follow.when'],
    create: create({ offers: true }),
    steps: [...beforeBegin, snap({ tally: 4, ...refusalsAfter(beforeBegin) })],
  }),
  kase({
    name: 'refusals-arguments',
    about: 'bad-argument for every argument rule, unknown-gearling and unknown-line, arguments checked before ids, unknown call names, and the edges that are allowed',
    covers: ['roost_core.rules', 'roost_core.numbers', 'roost_core.where', 'roost_core.interface[advance]', 'roost_core.interface[say]'],
    create: create({ offers: true }),
    steps: [...badArgs, snap({ ...refusalsAfter(badArgs) })],
  }),
  kase({
    name: 'refusals-kept-16',
    about: 'snapshot keeps the last 16 refusals with their seq; refused_calls counts every one; a silent advance takes no seq, an advance that changes quiet does',
    covers: ['roost_core.rules'],
    create: create({ offers: false }),
    steps: [...kept, snap({ ...refusalsAfter(kept) })],
  }),
  kase({
    name: 'refusals-time-backwards',
    about: 'time-backwards with the clock as detail changes nothing, quiet included; an open offer runs on while quiet, and an offer due while quiet opens as quiet clears',
    covers: ['roost_core.interface[advance]', 'tassel.quiet_during.held_by', 'tassel.help.offers.declined'],
    create: create({ t: 5000, offers: true }),
    steps: backwards,
  }),
];
