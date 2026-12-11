import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadIsland } from './src/island-loader.mjs';
import { runWalk } from './src/scenarios.mjs';
import { measureCompanions } from './src/metrics.mjs';
import { distanceH, headingOf, lengthH, sub } from '../../src/companions/math.mjs';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : null;
const route = [
    [-92.3, -43.3], [-95.6, -44.7], [-96, -51.2], [-91, -56], [-85, -56.5],
    [-87.27, -59.33], [-89.6, -62.4], [-90.56, -65.96], [-90.59, -67.87],
    [-90.3, -69.76], [-89.64, -71.7], [-88.9, -73.2], [-89.75, -71.4],
];
const started = performance.now();
const { world, colliders } = await loadIsland();
const loadMs = performance.now() - started;
let index = 1, stopped = false;
const point = (pair, y = 0) => [pair[0], y, pair[1]];
let current = point(route[0], world.groundAt(route[0][0], route[0][1])?.y ?? 0);
let travelled = 0, stopFrame = null;
const run = runWalk({
    world, count: 3, seed: 'island-spring', steps: 'skills', frames: 3600, start: current,
    script: (frame) => {
        if (frame < 60) return { pos: current.slice(), event: null };
        let left = 1.2 / 60;
        while (left > 0 && index < route.length) {
            const target = point(route[index], current[1]);
            const delta = sub(target, current), distance = lengthH(delta);
            if (distance <= left + 1e-9) {
                current = target;
                left -= distance;
                index++;
                continue;
            }
            current = [current[0] + delta[0] / distance * left, current[1], current[2] + delta[2] / distance * left];
            left = 0;
        }
        if (index < route.length) travelled += 1.2 / 60;
        const ground = world.groundAt(current[0], current[2], current[1]);
        if (ground) current[1] = ground.y;
        if (index >= route.length && stopFrame === null) stopFrame = frame;
        return {
            pos: current.slice(),
            yaw: index < route.length ? headingOf(route[index][0] - current[0], route[index][1] - current[2]) : 0,
            onStairs: current[2] < -56,
            event: frame === 60 ? 'start' : frame === stopFrame ? 'stop' : null,
        };
    },
});
const measures = measureCompanions(run, world);
const final = run.log.at(-1);
const result = {
    source: process.env.AW_ISLAND_GLB ?? null,
    loadMs,
    totalMs: performance.now() - started,
    colliders: colliders.map((c) => ({ name: c.name, triangles: c.triangleCount })),
    routeTravelledM: travelled,
    stopS: stopFrame === null ? null : stopFrame / 60,
    startGround: run.log[0].child.pos,
    finalChild: final.child.pos,
    finalGearlings: final.gearlings.map((g) => ({ id: g.id, pos: g.pos, distanceToTargetM: distanceH(g.pos, g.target), state: g.state })),
    measures,
};
console.log(JSON.stringify({ ...result, measures: {
    C10: { pass: measures.C10.pass, lags: Object.fromEntries(Object.entries(measures.C10.companions).map(([id, c]) => [id, c.bestLagS])) },
    C11: { pass: measures.C11.pass, correlations: Object.fromEntries(Object.entries(measures.C11.companions).map(([id, c]) => [id, c.verticalAccelerationCorrelation])) },
    C12: { pass: measures.C12.pass, companions: measures.C12.companions },
    C13: measures.C13,
    cost: measures.cost,
} }, null, 2));
if (out) {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'island-results.json'), JSON.stringify(result, null, 2));
    fs.writeFileSync(path.join(out, 'island-spring.ndjson'), run.log.map((frame) => JSON.stringify(frame)).join('\n') + '\n');
}
const companionsArrived = final.gearlings.every((g) => distanceH(g.pos, g.target) < 1);
process.exitCode = measures.C11.pass && measures.C12.pass && measures.C13.pass && companionsArrived ? 0 : 1;
