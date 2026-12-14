import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StubWorld } from './src/stub-world.mjs';
import { guideWalk, runJumpWalk, runWalk, stairWalk, straightWalk, turningWalk } from './src/scenarios.mjs';
import { measureC12, measureC13, measureCompanions } from './src/metrics.mjs';
import { plotWalk } from './src/plot.mjs';
import { RideFrame } from '../movement/src/frames.mjs';
import { STEP, distanceH, headingOfQ, qYaw, toLocal, toWorld } from '../../src/companions/math.mjs';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : null;
if (out) { fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(out, 'logs'), { recursive: true }); }
const results = {}, runs = {};

function record(name, run, world, { full = true } = {}) {
    const measures = full ? measureCompanions(run, world) : { C12: measureC12(run.log, world), C13: measureC13(run.log, world), cost: run.cost };
    results[name] = measures;
    runs[name] = run;
    const c10 = full ? Object.values(measures.C10.companions) : [];
    const c11 = full ? Object.values(measures.C11.companions) : [];
    const number = (v) => Number.isFinite(v) ? +v.toFixed(4) : null;
    console.log(JSON.stringify({
        name,
        pass: Object.values(measures).filter((v) => v && typeof v === 'object' && 'pass' in v).every((v) => v.pass),
        minGapStd: c10.length ? number(Math.min(...c10.map((c) => c.minGapStd))) : null,
        lags: c10.length ? [...new Set(c10.map((c) => number(c.bestLagS)))] : [],
        starts: c10.length ? [...new Set(c10.flatMap((c) => c.startDelaysS).map(number))] : [],
        settles: c10.length ? [...new Set(c10.flatMap((c) => c.settleDelaysS).map(number))] : [],
        maxC11: c11.length ? number(Math.max(...c11.map((c) => Math.abs(c.verticalAccelerationCorrelation)))) : null,
        C12: measures.C12.pass,
        C13: measures.C13.pass,
        visibility: number(measures.C13.visibilityShare),
        p95Ms: number(measures.cost.p95Ms),
    }));
    if (out && ['straight-1', 'straight-3', 'straight-10', 'turns-3', 'run-jump-3', 'guide-3', 'stairs-skills-wheel', 'deck-10'].includes(name)) {
        const lines = run.log.map((frame) => JSON.stringify(frame)).join('\n') + '\n';
        fs.writeFileSync(path.join(out, 'logs', `${name}.ndjson`), lines);
    }
}

for (const count of [1, 3, 10]) {
    let world = new StubWorld();
    record(`straight-${count}`, straightWalk(world, count), world);
    world = new StubWorld();
    record(`turns-${count}`, turningWalk(world, count), world);
    world = new StubWorld();
    record(`run-jump-${count}`, runJumpWalk(world, count), world);
}
{
    const world = new StubWorld();
    record('guide-3', guideWalk(world, 3), world);
}
for (const mode of ['ramp', 'skills']) {
    const world = new StubWorld();
    world.addStepFlight({ risers: [0.08, 0.196, 0.258], tread: 0.55 });
    record(`stairs-${mode}-wheel`, stairWalk(world, { mode, kind: 'wheel' }), world);
}
{
    const world = new StubWorld();
    const deck = new RideFrame('deck', (t) => ({ pos: [0.5 * t, 2 + Math.sin(t) * 0.05, 0], rot: qYaw(t * 4) }), { minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
    deck.update(0); deck.update(0);
    world.addDeck(deck, { minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
    const start = toWorld(deck.pose, [0, 0, 0]);
    let firstLocal = null, maxDrift = 0;
    const run = runWalk({
        world, count: 10, frames: 600, seed: 'deck-10', start,
        script: (frame) => ({
            before: () => deck.update(frame * STEP),
            pos: toWorld(deck.pose, [0, 0, 0]),
            yaw: headingOfQ(deck.pose.rot),
            after: (companions, output) => {
                if (frame === 120) firstLocal = output.gearlings.map((g) => toLocal(deck.pose, g.pos));
                if (frame > 120) output.gearlings.forEach((g, i) => { maxDrift = Math.max(maxDrift, distanceH(toLocal(deck.pose, g.pos), firstLocal[i])); });
            },
        }),
    });
    record('deck-10', run, world, { full: false });
    results['deck-10'].maxDeckLocalDriftM = maxDrift;
}
{
    const run = runs['guide-3'];
    const goal = { pos: [0, 0, 14] };
    const index = run.log.findIndex((f) => distanceH(f.tassel.pos, goal.pos) <= 1);
    const arrival = index >= 0 ? {
        t: run.log[index].t,
        tasselDistanceM: distanceH(run.log[index].tassel.pos, goal.pos),
        childDistanceM: distanceH(run.log[index].child.pos, goal.pos),
        aheadOfChild: distanceH(run.log[index].child.pos, goal.pos) > 1,
    } : null;
    const wrongWayReturn = run.log.filter((f) => f.t >= 5.35 && f.t < 8 && f.tassel.guide !== 'lead').map((f) => distanceH(f.tassel.pos, f.tassel.hover));
    results['guide-3'].guideAcceptance = { arrival, minimumWrongWayHoverErrorM: wrongWayReturn.length ? Math.min(...wrongWayReturn) : null, resumedAfterStop: run.log.at(-1).tassel.guide === 'lead' };
}

if (out) {
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ step: STEP, results }, null, 2));
    await plotWalk(runs['straight-3'], path.join(out, 'straight.png'), 'Straight walk, delayed start and stop — three Gearlings + Tassel');
    await plotWalk(runs['turns-3'], path.join(out, 'turns.png'), 'Starts, stops and turns over 45° — three Gearlings + Tassel');
    await plotWalk(runs['guide-3'], path.join(out, 'guide.png'), 'Tassel leads to the next place, returns on the wrong-way walk');
}

const required = Object.entries(results).filter(([name]) => name !== 'deck-10');
const verticalEvents = ['run-jump-3', 'stairs-ramp-wheel', 'stairs-skills-wheel'].every((name) =>
    Object.values(results[name].C11.companions).every((c) => c.measured));
const pass = required.every(([, r]) => r.C10.pass && r.C11.pass && r.C12.pass && r.C13.pass)
    && verticalEvents
    && results['deck-10'].C12.pass && results['deck-10'].C13.pass
    && results['guide-3'].guideAcceptance.arrival?.aheadOfChild
    && results['guide-3'].guideAcceptance.minimumWrongWayHoverErrorM <= 0.2;
console.log(pass ? 'companion measurements: PASS' : 'companion measurements: FAIL');
process.exitCode = pass ? 0 : 1;
