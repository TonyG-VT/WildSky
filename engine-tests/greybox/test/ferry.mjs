// ferry.mjs: the sky-ferry, played with the real controller on its ride frame while it sails its route.
// - Bow first: along the whole route its bow points the way it flies.
// - The deck while it sails: standing still at the bow rail (no drift), the gust's lurch, a walk round the deck
//   (the foredeck, into the cabin, up the steps to Gale's wheel and down, onto the crates), all staying on board.
// - The rails keep the child on board: running and jumping at every rail, from the deck, the crates, the steps and
//   the back deck, never carries the child over (the keep-ins over the rails stop it).
// - Docking: it runs in from its hold point and comes to rest at the berth, the child at the bow all the way; at
//   rest, the gap from its side at the gate to the dock's walkable edge (the dock's collision runs to its drawn edge)
//   is measured by rays and stays a step's width, never touching; the gate opens; the child walks off through it
//   onto the pier without ever leaving the ground, and on, by the way in, to the roost.
// - The view: how much of the way ahead the balloon and the rotors hide, from the bow, from the follow camera behind
//   the child at the bow, and from behind Gale at the wheel (where the opening shot starts).
//
//   node engine-tests/greybox/test/ferry.mjs [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { toWorld, toLocal, dirToWorld, headingOfQ } from '../../movement/src/math.mjs';
import { G } from '../../movement/src/ammo-world.mjs';
import { PIER } from '../src/layout.mjs';
import { GreySim } from '../src/world.mjs';
import { Bot, ferryNav, WALK, RUN, standingAt } from '../src/route.mjs';
import { FERRY, ROUTE_LENGTH, BERTH, ferryMotion, routeAt } from '../src/ferry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/checks')));
fs.mkdirSync(OUT, { recursive: true });
import built from '../tools/read-world.mjs';
import { checkDepth } from './controller-returns.mjs';
const barrelGlb = readGlb(fs.readFileSync(path.join(here, '..', '..', 'movement', 'library', 'aw-barrel', 'barrel.glb')));
const Ammo = await loadAmmo();
const r3 = (v) => +v.toFixed(3), r1 = (v) => +v.toFixed(1);
const report = { started: new Date().toISOString(), checks: [], deepestMm: 0 };
let failures = 0;
function certifyBody(bot) {
    checkDepth(bot);
    report.deepestMm = Math.max(report.deepestMm, bot.maxDepth * 1000);
}
const check = (name, ok, data) => { if (!ok) failures++; report.checks.push({ check: name, ok, ...data }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(data).slice(0, 400)}`); };
const onBoard = (sim) => {
    const l = sim.onBoard();
    const F = FERRY;
    return sim.ch.frame.id === 'ferry' && l[1] > -0.5 && l[0] > -7.1 && l[0] < 7.1 && Math.abs(l[2]) < 2.55;
};

// ------------------------------------------------------------------------------------------- bow first
{
    const m = ferryMotion({ start: 0, goAt: 30 });
    let worst = 0, n = 0;
    for (let t = 0.5; t < m.arriveAt - 1; t += 0.5) {
        const a = m(t), b = m(t + 0.1);
        const v = [b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]];
        const sp = Math.hypot(v[0], v[1]) / 0.1;
        if (sp < 0.5) continue;
        const bow = dirToWorld({ pos: [0, 0, 0], rot: a.rot }, [1, 0, 0]);
        const ang = Math.acos(Math.max(-1, Math.min(1, (bow[0] * v[0] + bow[2] * v[1]) / (Math.hypot(bow[0], bow[2]) * Math.hypot(v[0], v[1]))))) * 180 / Math.PI;
        worst = Math.max(worst, ang); n++;
    }
    const end = m(m.arriveAt + 1);
    const endHeading = headingOfQ(end.rot);
    check('bow first all along the route', worst < 3, { samples: n, worstAngleDeg: r3(worst), routeMetres: r1(ROUTE_LENGTH), arrivesAfterS: r1(m.arriveAt), restsAt: end.pos.map(r3), berth: BERTH.pos, bowPointsDeg: r1(endHeading - 90) });
}

// Walk both sides of the stair, where a bank makes the head brush the handrail.
for (const z of [1.59, 1.79]) {
    const sim = new GreySim(Ammo, { built, barrelGlb, controller: { height: 1.15 }, ferry: { start: 456, lurchAt: 3.08 } });
    const bot = new Bot(sim);
    sim.place({ pos: [0.86, 0, z], frame: 'ferry', yaw: -90 });
    bot.wait(0.25);
    let air = 0, off = 0;
    const tick = bot.step.bind(bot);
    bot.step = (input) => {
        const ch = tick(input);
        if (ch.mode !== 'ground') air++;
        if (!onBoard(sim)) off++;
        return ch;
    };
    const top = FERRY.helm.top;
    const targets = [[-2.97, top, z], [-3.52, top, 1.19], [-2.93, top, z], [0.89, 0, z]];
    const ok = targets.every(p => bot.walkTo(p, { frame: 'ferry', tol: 0.034, speed: 1.07, yTol: 0.06, keepGoing: true }).ok);
    check('moving stair round trip at z=' + z, ok && !air && !off, { air, off, end: sim.onBoard().map(r3) });
    certifyBody(bot);
}

// ------------------------------------------------------------------------------------------- the deck while it sails
{
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { start: 0 } });
    const bot = new Bot(sim);
    sim.place('ferry.bow');
    bot.wait(0.5);
    const l0 = sim.onBoard();
    bot.wait(30);
    const l1 = sim.onBoard();
    check('standing at the bow rail for 30 s while it sails', Math.hypot(l1[0] - l0[0], l1[2] - l0[2]) < 0.01 && onBoard(sim) && sim.ch.mode === 'ground', { driftMm: r3(Math.hypot(l1[0] - l0[0], l1[2] - l0[2]) * 1000), mode: sim.ch.mode, deepestMm: r3(bot.maxDepth * 1000) });
    // a walk round the deck while it sails
    const nav = ferryNav(sim);
    const tour = ['ferry.foredeck', 'ferry.cabin-door', 'ferry.cabin', 'ferry.cabin-door', 'ferry.helm', 'ferry.foredeck', 'ferry.bow'];
    const legs = [];
    let ok = true;
    for (const n of tour) {
        const g = sim.spots[n].pos;
        const r = bot.goFerry(g, { nav });
        const l = sim.onBoard();
        const there = Math.hypot(l[0] - g[0], l[2] - g[2]) < 0.35 && Math.abs(l[1] - g[1]) < 0.3;
        legs.push({ to: n, ok: r.ok && there, why: r.why ?? null, at: l.map(r3), t: r1(sim.t) });
        if (!(r.ok && there) || !onBoard(sim)) { ok = false; break; }
    }
    check('a walk round the deck while it sails: the cabin, the steps to the wheel, the bow', ok, { legs, deepestMm: r3(bot.maxDepth * 1000) });
    // onto the crates (climbed onto) and off
    const e0 = sim.ch.events.length;
    const rc = bot.goFerry(sim.spots['ferry.crates'].pos, { nav });
    const mantled = sim.ch.events.slice(e0).some((e) => e.type === 'mantle');
    const lc = sim.onBoard();
    check('onto the crates on the sailing deck', rc.ok && mantled && lc[1] > 0.55, { ok: rc.ok, mantled, at: lc.map(r3), why: rc.why ?? null });
    certifyBody(bot);
}

// ------------------------------------------------------------------------------------------- the gust
{
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { start: 120, lurchAt: 3 } });
    const bot = new Bot(sim);
    sim.place('ferry.bow');
    bot.wait(1);
    const l0 = sim.onBoard();
    let airFrames = 0, offBoard = 0;
    for (let i = 0; i < 6 * 60; i++) { bot.step({ wish: [0, 0] }); if (sim.ch.mode !== 'ground') airFrames++; if (!onBoard(sim)) offBoard++; }
    const l1 = sim.onBoard();
    check('the gust lurches the deck: the child stays standing, on board', offBoard === 0 && airFrames < 10, { driftCm: r3(Math.hypot(l1[0] - l0[0], l1[2] - l0[2]) * 100), airFrames, offBoardFrames: offBoard, deepestMm: r3(bot.maxDepth * 1000) });
    certifyBody(bot);
}

// ------------------------------------------------------------------------------------------- the rails keep the child on board
{
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { start: 60 } });
    const bot = new Bot(sim);
    // from these spots on board, run at the nearest rail (and every other way) and jump at it
    const starts = [
        { name: 'bow', pos: [5.6, 0, 0] }, { name: 'foredeck port', pos: [1.0, 0, -.71] }, { name: 'foredeck starboard', pos: [.93, 0, 1.40] },
        { name: 'gangway (gate shut)', pos: [2.6, 0, -1.9] }, { name: 'on the crates', pos: sim.spots['ferry.crates'].pos }, { name: 'stairs top', pos: [-2.25, FERRY.stair.rise * 8, 1.78] },
        { name: 'back deck', pos: [-4.5, FERRY.helm.top, 0] }, { name: 'back deck port', pos: [-5.5, FERRY.helm.top, -1.8] }, { name: 'stern', pos: [-6.08, FERRY.helm.top, 0.8] },
    ];
    const results = [];
    let over = 0;
    for (const s of starts) for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        sim.place({ pos: s.pos, yaw: 90, frame: 'ferry' });
        bot.wait(0.2);
        const dirL = [Math.cos(ang), 0, Math.sin(ang)];
        let jumped = 0;
        for (let i = 0; i < 150; i++) {
            const d = dirToWorld({ pos: [0, 0, 0], rot: sim.ferryFrame.pose.rot }, dirL);
            const jump = i % 20 === 6 || i % 20 === 7;
            if (jump) jumped++;
            bot.step({ wish: [d[0] * RUN, d[2] * RUN], jump });
        }
        bot.wait(1.5);
        const stayed = onBoard(sim);
        if (!stayed) over++;
        results.push({ from: s.name, toward: k * 45, stayed });
    }
    check('running and jumping at every rail never carries the child over', over === 0, { runs: results.length, overboard: over, which: results.filter((r) => !r.stayed), deepestMm: r3(bot.maxDepth * 1000) });
    certifyBody(bot);
}

// ------------------------------------------------------------------------------------------- docking, and off by the gate
{
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { start: ROUTE_LENGTH - 150, goAt: 0 } });
    const bot = new Bot(sim);
    sim.place('ferry.bow');
    bot.wait(0.5);
    const arrive = sim.motion.arriveAt;
    let off = 0;
    while (sim.t < arrive + 1) { bot.step({ wish: [0, 0] }); if (!onBoard(sim)) off++; }
    const F = sim.ferryFrame.pose;
    const restErr = Math.hypot(F.pos[0] - BERTH.pos[0], F.pos[1] - BERTH.pos[1], F.pos[2] - BERTH.pos[2]);
    check('docking: it comes to rest at the berth, bow toward the island, the child at the bow all the way', restErr < 0.005 && off === 0, { arrivesAfterS: r1(arrive), restErrorMm: r3(restErr * 1000), bowPointsDeg: r1(headingOfQ(F.rot) - 90), offBoardFrames: off });
    // the berth, at rest: from the ferry's side along its gate, straight out (just under its deck's top) to the first
    // thing that isn't the ferry: the dock's walkable edge, a step away and never touching; its top level with the deck
    const out = dirToWorld(F, [0, 0, -1]);
    const gaps = [], tops = [];
    for (let x = FERRY.gate.x0 + 0.05; x <= FERRY.gate.x1 - 0.05 + 1e-9; x += 0.1) {
        const o = toWorld(F, [x, -0.03, -2.5 - 0.002]);
        const hit = sim.w.ray(o, [o[0] + out[0] * 1.5, o[1] + out[1] * 1.5, o[2] + out[2] * 1.5], G.STATIC | G.DOCK | G.THIN);
        const gap = hit.hit ? 0.002 + hit.fraction * 1.5 : Infinity;
        gaps.push(r3(gap));
        if (hit.hit) {
            const p = [hit.point[0] + out[0] * 0.03, hit.point[1] + 0.5, hit.point[2] + out[2] * 0.03];
            const down = sim.w.ray(p, [p[0], p[1] - 1.0, p[2]], G.STATIC | G.DOCK);
            tops.push(down.hit ? r3(down.point[1] - F.pos[1]) : null);
        }
    }
    const gapMax = Math.max(...gaps), gapMin = Math.min(...gaps);
    // the way across: the longest run of the gate where the dock's top is level with the deck (a mooring post stands
    // at one end of it), at least the child's width with room to spare
    let run = 0, best = 0;
    for (const h of tops) { run = h !== null && Math.abs(h) <= 0.02 ? run + 0.1 : 0; best = Math.max(best, run); }
    check('the berth: the dock\'s walkable edge a short step from the ferry\'s side all along its gate, never touching', gapMax <= 0.26 && gapMin >= 0.05 && tops.length === gaps.length && best >= 0.7,
        { gapsM: gaps, dockTopOverDeckM: tops, levelWayAcrossM: r3(best), berthZ: BERTH.pos[2], ferrySideZ: r3(toWorld(F, [2.6, 0, -2.5])[2]), pierEdgeZ: PIER.z0 });
    // the gate opens; off through it onto the pier, and the way in to the roost
    sim.openGate(true);
    const legs = [];
    let ok = true;
    const nav = ferryNav(sim);
    const r1g = bot.goFerry(sim.spots['ferry.gangway'].pos, { nav });
    legs.push({ to: 'ferry.gangway', ok: r1g.ok, why: r1g.why ?? null });
    ok = ok && r1g.ok;
    let crossing = null;
    if (ok) {
        // over the gap onto the pier: never off the ground (no fall into the gap, no jump needed), dipping at most 5 cm
        crossing = { airFrames: 0, lowestUnderDeckM: 0, events: [] };
        const deckY = sim.ferryFrame.pose.pos[1];
        const step0 = bot.step.bind(bot), e1 = sim.ch.events.length;
        bot.step = (input) => { const ch = step0(input); if (ch.mode !== 'ground') crossing.airFrames++; crossing.lowestUnderDeckM = Math.max(crossing.lowestUnderDeckM, deckY - ch.pos[1]); return ch; };
        const r2 = bot.walkTo(sim.spots['dock.gate'].pos, { tol: 0.25 });
        bot.step = step0;
        crossing.events = [...new Set(sim.ch.events.slice(e1).map((e) => e.type))];
        crossing.lowestUnderDeckM = r3(crossing.lowestUnderDeckM);
        const grounded = crossing.airFrames === 0 && crossing.lowestUnderDeckM <= 0.05 && !crossing.events.includes('leave') && !crossing.events.includes('jump');
        legs.push({ to: 'dock.gate (over the gap onto the pier, on the ground all the way)', ok: r2.ok && sim.ch.frame.id === 'world' && grounded, why: r2.why ?? (grounded ? null : 'left the ground crossing the gap'), at: sim.ch.pos.map(r3), crossing });
        ok = ok && r2.ok && sim.ch.frame.id === 'world' && grounded;
    }
    const e0 = sim.ch.events.length;
    if (ok) for (const n of ['dock.land-end', 'way.boardwalk-east', 'way.boardwalk-west', 'way.landing', 'way.crate-1', 'way.crate-2', 'way.crate-3', 'way.rise-top', 'way.bank-foot', 'roost.front']) {
        const r = bot.go(sim.spots[n].pos);
        const okn = r.ok && standingAt(sim.ch, sim.spots[n].pos);
        legs.push({ to: n, ok: okn, why: r.why ?? null, t: r1(sim.t) });
        if (!okn) { ok = false; break; }
    }
    const moves = bot.movesSince(e0);
    check('off the ferry through its gate onto the pier, and the way in to the roost', ok && ['jump', 'mantle', 'slide'].every((m) => moves.includes(m)), { legs, moves, deepestMm: r3(bot.maxDepth * 1000), gameSeconds: r1(sim.t) });
    certifyBody(bot);
}

// ------------------------------------------------------------------------------------------- the deck: every spot, no traps
{
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { start: 60, calm: true } });
    const nav = ferryNav(sim);
    const key = (i, j, y) => `${i},${j},${Math.round(y / 0.05)}`;
    const startL = sim.spots['ferry.bow'].pos;
    const [si, sj] = nav.cellOf(startL[0], startL[2]);
    const s0 = nav.sample(si, sj, startL[1]);
    const nodes = new Map([[key(si, sj, s0.y), { i: si, j: sj, y: s0.y, out: [] }]]);
    const q = [key(si, sj, s0.y)];
    while (q.length) { const k = q.pop(), n = nodes.get(k); nav.neighbours(n, (i, j, y) => { const k2 = key(i, j, y); n.out.push(k2); if (!nodes.has(k2)) { nodes.set(k2, { i, j, y, out: [] }); q.push(k2); } }); }
    const back = new Map();
    for (const [k, n] of nodes) for (const k2 of n.out) { if (!back.has(k2)) back.set(k2, []); back.get(k2).push(k); }
    const ret = new Set([key(si, sj, s0.y)]), q2 = [...ret];
    while (q2.length) { const k = q2.pop(); for (const p of back.get(k) ?? []) if (!ret.has(p)) { ret.add(p); q2.push(p); } }
    const trapCells = [...nodes.keys()].filter((k) => !ret.has(k)).map((k) => nodes.get(k));
    const traps = trapCells.length;
    const trapAt = trapCells.map((n) => [r3(nav.cx(n.i)), r3(n.y), r3(nav.cz(n.j))]);
    const missed = [];
    for (const [name, sp] of Object.entries(sim.spots)) {
        if (sp.frame !== 'ferry' || name === 'ferry.gale') continue;
        const [i, j] = nav.cellOf(sp.pos[0], sp.pos[2]);
        let found = false;
        for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) for (const n of nodes.values()) if (n.i === i + di && n.j === j + dj && Math.abs(n.y - sp.pos[1]) < 0.35) found = true;
        if (!found) missed.push(name);
    }
    check('the deck: every spot on board reached from the bow, and no traps', traps === 0 && missed.length === 0, { cells: nodes.size, walkableM2: r1(nodes.size * nav.cell * nav.cell), traps, trapAt, missed });
}

// ------------------------------------------------------------------------------------------- the view ahead
// How much of a view cone the balloon (an ellipsoid) and the rotors (discs) hide, by rays: the share of rays that
// meet them before 400 m. The cone: 100 degrees wide and from 15 degrees down to 35 up, looking along the bow.
function hidden(eyeL, lookYawDeg = 0, lookPitchDeg = 5, { wide = 100, lo = -15, hi = 35 } = {}) {
    const B = FERRY.balloon;
    const rotors = [-1, 1].map((s) => ({ c: [FERRY.outrigger.x, FERRY.outrigger.y, s * FERRY.rotor.hub], r: FERRY.rotor.r }));
    let n = 0, byBalloon = 0, byRotor = 0;
    for (let a = -wide / 2; a <= wide / 2; a += 2) for (let p = lo; p <= hi; p += 2) {
        const yaw = (a + lookYawDeg) * Math.PI / 180, pit = (p + lookPitchDeg) * Math.PI / 180;
        const d = [Math.cos(pit) * Math.cos(yaw), Math.sin(pit), Math.cos(pit) * Math.sin(yaw)];
        n++;
        // ray against the ellipsoid
        const o = eyeL.map((v, k) => (v - B.c[k]) / B.r[k]), dd = d.map((v, k) => v / B.r[k]);
        const A = dd[0] ** 2 + dd[1] ** 2 + dd[2] ** 2, Bq = 2 * (o[0] * dd[0] + o[1] * dd[1] + o[2] * dd[2]), Cq = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1;
        const disc = Bq * Bq - 4 * A * Cq;
        if (disc >= 0 && (-Bq + Math.sqrt(disc)) / (2 * A) > 0) { byBalloon++; continue; }
        // against the rotors' discs (facing the bow)
        for (const R of rotors) {
            if (Math.abs(d[0]) < 1e-6) continue;
            const t = (R.c[0] - eyeL[0]) / d[0];
            if (t <= 0) continue;
            const y = eyeL[1] + d[1] * t - R.c[1], z = eyeL[2] + d[2] * t - R.c[2];
            if (Math.hypot(y, z) <= R.r) { byRotor++; break; }
        }
    }
    return { balloonPct: r1((100 * byBalloon) / n), rotorPct: r1((100 * byRotor) / n) };
}
{
    const views = {
        'the child at the bow (eyes 1.15 m up, looking ahead)': hidden([5.7, 1.15, 0], 0, 5),
        'the child at the bow, looking up at the sky ahead': hidden([5.7, 1.15, 0], 0, 25),
        'the follow camera behind the child at the bow (3 m back, 2 m up)': hidden([2.7, 2.0, 0], 0, -10, { wide: 57 * 16 / 9, lo: -28, hi: 28 }),
        'behind Gale at the wheel (the opening shot starts here: 1.9 m behind, 1.7 m over the back deck)': hidden([-5.4, FERRY.helm.top + 1.7, 0.2], 0, -8, { wide: 57 * 16 / 9, lo: -28, hi: 28 }),
        'the child on the foredeck looking back at Gale': hidden([1.0, 1.15, 0], 180, 10),
    };
    const ahead = views['the child at the bow (eyes 1.15 m up, looking ahead)'];
    check('the way ahead from the bow is open (the balloon up and back, the rotors beside)', ahead.balloonPct === 0, { views });
}

report.failures = failures;
fs.writeFileSync(path.join(OUT, 'ferry.json'), JSON.stringify(report, null, 1));
console.log(failures ? `FAIL: ${failures}` : 'PASS: the ferry flies bow first, keeps the child on board, docks and lets the child off');
process.exit(failures ? 1 : 0);
