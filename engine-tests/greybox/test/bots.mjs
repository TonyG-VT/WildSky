// bots.mjs: the island played with the real controller (the movement proof's, plus the bank's slide). Every spot
// from the roost; then each move a place needs, on its own: the way in from the ferry's gate to the roost (the
// plank gap jumped, three crate steps climbed, the bank slid), the way back to the dock (up the bank, down the
// crates, the gap jumped the other way, up the pier's stairs), the barrel pushed, the trellis climbed up and down
// with the roof's two Gearling spots walked, the bakery walked into, the square reached at a run, the windmill's
// hill climbed. Each run says which moves the controller made, how long it took, and how deep the body went into
// anything (it should never).
//
//   node engine-tests/greybox/test/bots.mjs [--out DIR] [--only spots,moves]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { GreySim } from '../src/world.mjs';
import { Bot, WALK, RUN, standingAt } from '../src/route.mjs';
import { toWorld, headingOf } from '../../movement/src/math.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const ONLY = new Set(opt('only', 'spots,moves').split(','));
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/checks')));
fs.mkdirSync(OUT, { recursive: true });
import built from '../tools/read-world.mjs';
import { MAX_DEPTH } from './controller-returns.mjs';
const barrelGlb = readGlb(fs.readFileSync(path.join(here, '..', '..', 'movement', 'library', 'aw-barrel', 'barrel.glb')));
const Ammo = await loadAmmo();
const fresh = () => { const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true } }); return { sim, bot: new Bot(sim) }; };
const r3 = (v) => +v.toFixed(3);
const report = { started: new Date().toISOString(), spots: [], moves: [] };
const t0 = performance.now();
let failures = 0;

// ------------------------------------------------------------------------------------------- every spot, from the roost
if (ONLY.has('spots')) {
    const { sim, bot } = fresh();
    const hub = 'roost.front';
    for (const [name, s] of Object.entries(sim.spots)) {
        if (s.frame === 'ferry' || s.who || name === hub) continue;
        bot.maxDepth = 0; bot.depthAt = null;
        sim.place(hub);
        bot.wait(0.2);
        const e0 = sim.ch.events.length, tStart = sim.t;
        // The straight route to the mill cuts through the new house frontage.
        // Walk there from the roost via the same hill path as the full hill run.
        const via = name.startsWith('mill.') ? sim.spots['hill.path'].pos : null;
        const approach = via && bot.go(via);
        const r = approach && !approach.ok ? approach : bot.go(s.pos);
        const ok = r.ok && standingAt(sim.ch, s.pos) && bot.maxDepth < MAX_DEPTH;
        if (!ok) failures++;
        report.spots.push({ spot: name, ok, why: !r.ok ? r.why : bot.maxDepth >= MAX_DEPTH ? 'body penetration' : ok ? null : 'not standing there', moves: bot.movesSince(e0), seconds: r3(sim.t - tStart), deepestMm: r3(bot.maxDepth * 1000), depthAt: bot.depthAt, at: sim.ch.pos.map(r3) });
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(26)} ${String(r3(sim.t - tStart)).padStart(7)} s  ${bot.movesSince(e0).join(',')}${ok ? '' : '  ' + (r.why ?? '')}`);
    }
}

// ------------------------------------------------------------------------------------------- each move a place needs
function run(name, needs, fn) {
    const { sim, bot } = fresh();
    const e0 = sim.ch.events.length;
    const tStart = sim.t;
    let res;
    try { res = fn(sim, bot); } catch (e) { res = { ok: false, why: String(e.message ?? e) }; }
    const moves = bot.movesSince(e0);
    const missing = needs.filter((m) => !moves.includes(m));
    const counts = {};
    for (const e of sim.ch.events.slice(e0)) counts[e.type] = (counts[e.type] ?? 0) + 1;
    const ok = !!res.ok && missing.length === 0 && bot.maxDepth < MAX_DEPTH;
    if (!ok) failures++;
    report.moves.push({ ...res, run: name, ok, needs, moves, missing, events: counts, seconds: r3(sim.t - tStart), deepestMm: r3(bot.maxDepth * 1000), depthAt: bot.depthAt });
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(30)} ${String(r3(sim.t - tStart)).padStart(7)} s  moves ${moves.join(',')}${missing.length ? '  MISSING ' + missing.join(',') : ''}  deepest ${r3(bot.maxDepth * 1000)} mm${res.ok ? '' : '  ' + (res.why ?? '')}`);
}
const chain = (sim, bot, names, speed = WALK) => {
    const legs = [];
    for (const n of names) {
        const s = sim.spots[n];
        const r = bot.go(s.pos, { speed });
        legs.push({ to: n, ok: r.ok && standingAt(sim.ch, s.pos), why: r.why ?? null, t: r3(sim.t) });
        if (!legs[legs.length - 1].ok) return { ok: false, why: `${n}: ${r.why ?? 'not standing there'}`, legs };
    }
    return { ok: true, legs };
};
if (ONLY.has('moves')) {
    run('the way in, from the ferry', ['jump', 'mantle', 'slide'], (sim, bot) => {
        sim.place('dock.gate'); bot.wait(0.2);
        const r = chain(sim, bot, ['dock.land-end', 'dock.spur', 'way.boardwalk-east', 'way.boardwalk-west', 'way.landing', 'way.crate-1', 'way.crate-2', 'way.crate-3', 'way.rise-top', 'way.bank-foot', 'roost.front']);
        const mantles = sim.ch.events.filter((e) => e.type === 'mantle').length;
        return { ...r, mantles, ok: r.ok && mantles >= 3 };
    });
    run('the way back, to the dock', ['jump'], (sim, bot) => {
        sim.place('roost.front'); bot.wait(0.2);
        return chain(sim, bot, ['way.bank-foot', 'way.rise-top', 'way.landing', 'way.boardwalk-west', 'way.boardwalk-east', 'dock.spur', 'dock.land-end', 'dock.gate']);
    });
    run('the barrel, pushed 1 m', ['push'], (sim, bot) => {
        sim.place('dock.barrel-push'); bot.wait(0.2);
        const b0 = sim.barrel.pos.slice();
        const r = bot.push([1, 0, 0], 1.0);
        return { ...r, barrelMoved: r3(Math.hypot(sim.barrel.pos[0] - b0[0], sim.barrel.pos[2] - b0[2])) };
    });
    run('the trellis, up and down', ['climb'], (sim, bot) => {
        sim.place('roost.front'); bot.wait(0.2);
        const r = chain(sim, bot, ['bakery.yard-gate', 'bakery.trellis-foot', 'bakery.roof', 'bakery.gearling-04', 'bakery.gearling-05', 'bakery.trellis-top']);
        if (!r.ok) return r;
        // down the way it came: walk to the edge above the trellis from wherever the walk to its top stopped; the
        // controller lines the child up on the trellis's middle first (as a child does at a ladder), then climbs down
        const down = bot.climb(-1);
        const ends = sim.ch.events.filter((e) => e.type === 'climb-end').map((e) => e.where);
        r.legs.push({ to: 'down the trellis', ok: down.ok, why: down.why ?? null });
        return { ...r, climbEnds: ends, ok: r.ok && down.ok && ends.includes('top') && ends.includes('bottom') };
    });
    run('the trellis, down from 9 cm off its middle', ['climb'], (sim, bot) => {
        // the grey box's finding of 2026-12-07: going over the edge 9 cm off the middle swung the body 73 mm through
        // a rail; the shared controller now lines the child up on the middle before it goes over
        const tr = sim.trellis, c = sim.ch.o.climb;
        const p = toWorld(tr.pose, [0.09, tr.top, -c.roofBack - 0.2]);
        sim.place({ pos: p, yaw: headingOf(tr.face[0], tr.face[2]) }); bot.wait(0.2);
        const down = bot.climb(-1);
        const start = sim.ch.events.find((e) => e.type === 'climb');
        const ends = sim.ch.events.filter((e) => e.type === 'climb-end').map((e) => e.where);
        return { ...down, climbStartedAt: start?.t ?? null, climbEnds: ends, ok: down.ok && ends.includes('bottom') };
    });
    run('the bakery, walked into', [], (sim, bot) => {
        sim.place('roost.front'); bot.wait(0.2);
        return chain(sim, bot, ['bakery.yard-gate', 'bakery.door-out', 'bakery.inside', 'bakery.oven-front', 'bakery.door-out', 'bakery.shop-front']);
    });
    run('the square, at a run', [], (sim, bot) => {
        sim.place('roost.front'); bot.wait(0.2);
        return chain(sim, bot, ['gate.west', 'square.middle', 'square.scale-front', 'tower.door', 'maproom.door'], RUN);
    });
    run('the windmill hill, up and down', [], (sim, bot) => {
        sim.place('square.middle'); bot.wait(0.2);
        const r = chain(sim, bot, ['hill.path', 'mill.door', 'mill.scaffold-foot', 'mill.spring-view', 'mill.wheel-view', 'water.channel-side', 'water.fall-rim', 'grass.far-side']);
        return r;
    });
}

report.seconds = r3((performance.now() - t0) / 1000);
report.failures = failures;
fs.writeFileSync(path.join(OUT, 'bots.json'), JSON.stringify(report, null, 1));
console.log(failures ? `FAIL: ${failures}` : 'PASS: every spot reached and every move made', `(${report.seconds} s)`);
process.exit(failures ? 1 : 0);
