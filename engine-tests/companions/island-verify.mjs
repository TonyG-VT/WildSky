import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { loadIsland } from './src/island-loader.mjs';
import { runWalk, followCamera } from './src/scenarios.mjs';
import { measureCompanions } from './src/metrics.mjs';
import { distanceH, headingOf, lengthH, sub } from '../../src/companions/math.mjs';
import { NavGrid } from '../movement/src/nav.mjs';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : path.resolve('/Users/tony.guillaro/ai-runs/aetherwild-demo/fix-2026-12-10/companions/island');
const onlyIndex = args.indexOf('--only');
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;
const traces = args.includes('--traces');
fs.mkdirSync(out, { recursive: true });
const route = [
    [-92.3, -43.3], [-95.6, -44.7], [-96, -51.2], [-91, -56], [-85, -56.5],
    [-87.27, -59.33], [-89.6, -62.4], [-90.56, -65.96], [-90.59, -67.87],
    [-90.3, -69.76], [-89.64, -71.7], [-88.9, -73.2], [-89.75, -71.4],
];
const started = performance.now();
const { world, colliders } = await loadIsland();
if (process.env.AW_DIRECT_SWEEP === '1') {
    world.world.contacts = undefined;
    world.world.depth = undefined;
}
if (process.env.AW_RAW_COLLISION === '1') world.world = world.world.raw;
const loadMs = performance.now() - started;
const profiling = args.includes('--profile');
const profile = {};
function timed(name, object, method) {
    const original = object[method];
    if (typeof original !== 'function') return;
    object[method] = function (...args) {
        const began = performance.now();
        const result = original.apply(this, args);
        const stat = profile[name] ?? { calls: 0, ms: 0 };
        stat.calls++;
        stat.ms += performance.now() - began;
        profile[name] = stat;
        return result;
    };
}
if (profiling) {
    for (const method of ['groundAt', 'sweepCapsule', 'sweepSphere', 'sphereClear']) timed(method, world, method);
    for (const method of ['ray', 'sweepCapsule', 'depth', 'contacts']) timed(`raw.${method}`, world.world, method);
    timed('pathfinding', NavGrid.prototype, 'findPath');
}

function springRun({ count, seed, frames = 3600 }) {
    let index = 1, stopFrame = null, travelled = 0;
    for (const key of Object.keys(profile)) delete profile[key];
    const diagnostic = [];
    const planTrace = process.env.AW_TRACE_PLAN !== '1' ? null : (companions) => {
        const flock = companions.gearlings;
        const original = flock.planAround;
        flock.planAround = function (...args) {
            const result = original.apply(this, args);
            diagnostic.push({
                method: 'planAround', agent: args[0].pos.slice(), target: args[1].slice(), result,
                route: args[0].route.map((point) => point.slice()),
                override: args[0].goalOverride ? { point: args[0].goalOverride.point.slice(), until: args[0].goalOverride.until, anchor: args[0].goalOverride.anchor?.slice() } : null,
            });
            return result;
        };
    };
    const startY = world.groundAt(route[0][0], route[0][1])?.y ?? 0;
    let current = [route[0][0], startY, route[0][1]];
    const run = runWalk({
        world, count, seed, steps: 'skills', frames, start: current.slice(), tasselSettings: { initialSide: -1 },
        script: (frame) => {
            const inspection = frame === Number(process.env.AW_INSPECT_FRAME ?? -1) ? {
                before: (companions) => {
                    const flock = companions.gearlings;
                    const agent = flock.agents[0];
                    for (const method of ['trailPoint', 'propose', 'constrain', 'separate', 'finalise']) {
                        const original = flock[method];
                        flock[method] = function (...args) {
                            const before = { pos: agent.pos.slice(), ownBefore: agent.ownBefore?.slice(), proposed: agent.proposed?.slice(), commandSpeed: agent.commandSpeed };
                            const result = original.apply(this, args);
                            diagnostic.push({ method, before, after: { pos: agent.pos.slice(), proposed: agent.proposed?.slice(), commandSpeed: agent.commandSpeed, waypoint: agent.waypoint, trailIndex: agent.trailIndex, goalState: agent.goalState, originalTarget: agent.originalTarget, delayed: method === 'propose' ? args[1] : undefined, result } });
                            return result;
                        };
                    }
                    const controller = agent.controller;
                    if (!controller) return;
                    for (const method of ['step', 'place', 'slide', 'classify']) {
                        const original = controller[method];
                        controller[method] = function (...args) {
                            const result = original.apply(this, args);
                            diagnostic.push({ method, args, result, pos: this.pos.slice(), mode: this.mode, blockedBy: this.blockedBy, groundKind: this.groundKind, depth: this.depth, options: this.o });
                            return result;
                        };
                    }
                    for (const method of ['sweepCapsule', 'ray']) {
                        const original = controller.w[method];
                        controller.w[method] = function (...args) {
                            const result = original.apply(this, args);
                            diagnostic.push({ method, args, result, liftFoot: this.liftFoot });
                            return result;
                        };
                    }
                },
                after: (companions, output) => {
                    const flight = companions.tassel;
                    const camera = flight.cameraAt(flight.settings.reactionS);
                    const child = flight.history.samples.at(-1);
                    const hover = flight.hoverSpot(child, flight.history.at(flight.settings.reactionS), { camera: camera ? { pos: camera } : null });
                    console.log(JSON.stringify({
                        frame, diagnostic, hover, camera, delayed: flight.history.at(flight.settings.reactionS),
                        cameraSamples: flight.cameraHistory.slice(0, 3),
                        sanitised: flight.sanitise(hover, child, { camera: followCamera(child) }),
                        guide: flight.guide, followStartedAt: flight.followStartedAt, moverTarget: flight.mover.target,
                        trail: companions.gearlings.trail.points.slice(-12),
                        agents: companions.gearlings.agents.map((agent) => ({ pos: agent.pos, waypoint: agent.waypoint, goal: agent.goalCache, override: agent.goalOverride, route: agent.route, physical: agent.controller?.pos })),
                    }, null, 2));
                },
            } : null;
            const after = traces ? (companions) => diagnostic.push(companions.gearlings.agents.map((agent) => ({
                id: agent.id, pos: agent.pos.slice(), ownBefore: agent.ownBefore?.slice(), proposed: agent.proposed?.slice(),
                controller: agent.controller ? { pos: agent.controller.pos.slice(), mode: agent.controller.mode, vel: agent.controller.vel.slice(), lastMove: agent.controller.lastMove } : null,
                hop: agent.hop ? { ...agent.hop } : null, skillNow: agent.skillNow,
                goalState: agent.goalState, goalCache: agent.goalCache?.slice(),
                route: agent.route.map((point) => point.slice()), trailMode: agent.trailMode,
                trailIndex: agent.trailIndex, followBlocked: agent.followBlocked,
                avoidSign: agent.avoidSign, turnRoundAt: agent.turnRoundAt,
                commandSpeed: agent.commandSpeed,
            }))) : undefined;
            if (frame < 60) return { pos: current.slice(), after: inspection?.after ?? after, before: inspection?.before ?? (frame === 0 ? planTrace : undefined) };
            let left = 1.2 / 60;
            while (left > 0 && index < route.length) {
                const target = [route[index][0], current[1], route[index][1]];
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
                pos: current.slice(), after: inspection?.after ?? after, before: inspection?.before ?? (frame === 0 ? planTrace : undefined),
                yaw: index < route.length ? headingOf(route[index][0] - current[0], route[index][1] - current[2]) : 0,
                onStairs: current[2] < -56,
                event: frame === 60 ? 'start' : frame === stopFrame ? 'stop' : null,
            };
        },
    });
    return { ...run, diagnostic };
}

function summarize(name, run, requireArrival = true) {
    const measures = measureCompanions(run, world);
    const stall = run.log[0].gearlings.map(() => ({ current: 0, longest: 0, whys: {} }));
    for (const frame of run.log) frame.gearlings.forEach((g, i) => {
        const gap = distanceH(g.pos, g.target ?? g.pos);
        const stalled = gap > 1.5 && g.groundSpeed < 0.05 && lengthH(frame.child.vel) > 0.2;
        if (stalled) {
            stall[i].current++;
            stall[i].longest = Math.max(stall[i].longest, stall[i].current);
            const why = g.moveFailure?.why ?? 'none';
            stall[i].whys[why] = (stall[i].whys[why] ?? 0) + 1;
        } else stall[i].current = 0;
    });
    const end = run.log.at(-1);
    const gearlings = end.gearlings.map((g, i) => ({
        id: g.id, kind: g.kind, pos: g.pos,
        endGapM: distanceH(g.pos, g.target),
        longestStallS: stall[i].longest / 60,
        stallReasons: stall[i].whys,
        state: g.state,
    }));
    const pass = measures.C10.pass && measures.C11.pass && measures.C12.pass && measures.C13.pass
        && (!requireArrival || gearlings.every((g) => g.endGapM < 1 && g.longestStallS < 3));
    if (traces) {
        const stream = fs.createWriteStream(path.join(out, `${name}.ndjson`));
        run.log.forEach((frame, index) => {
            const agents = run.diagnostic[index];
            stream.write(`${JSON.stringify({ ...frame, agents })}\n`);
        });
        stream.end();
    }
    return { name, pass, gearlings, measures, profile: profiling ? structuredClone(profile) : undefined };
}

const runs = [];
const definitions = [
    ['grok-island-probe-flat-3', { count: 3, seed: 'island-flat', frames: 480 }, false],
    ['grok-probe-more-spring-3', { count: 3, seed: 'island-teleport' }, true],
    ...[1, 3, 10].map((count) => [`own-spring-${count}`, { count, seed: 'island-spring' }, true]),
];
for (const [name, options, arrival] of definitions) {
    if (!only || name === only) runs.push(summarize(name, springRun(options), arrival));
}
const pass = runs.every((run) => run.pass);
const report = {
    node: process.version,
    loadAverage: os.loadavg(),
    loadMs,
    colliders: colliders.map((c) => ({ name: c.name, triangles: c.triangleCount })),
    pass,
    runs,
};
fs.writeFileSync(path.join(out, 'island-results.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass, loadAverage: report.loadAverage, runs: runs.map((run) => ({
    name: run.name,
    pass: run.pass,
    p95Ms: run.measures.cost.p95Ms,
    gearlings: run.gearlings.map((g) => ({ id: g.id, endGapM: g.endGapM, longestStallS: g.longestStallS })),
    C10: run.measures.C10.pass,
    C11: run.measures.C11.pass,
    C12: run.measures.C12.pass,
    C13: run.measures.C13.pass,
})) }, null, 2));
if (!pass) process.exitCode = 1;
