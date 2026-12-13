// Build the reverse of the walking gate's directed graph on the morning
// surfaces. A route down to a ledge says nothing about the way back up.
import { readFileSync } from 'node:fs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { plantCollision } from '../../engine-tests/greybox/library/aw-haven-plants/plant-collision.mjs';
import { trellisOf } from '../../engine-tests/greybox/src/world.mjs';
import { spotsOf } from '../../engine-tests/greybox/src/spots.mjs';
import { islandNav, RUN } from '../../engine-tests/greybox/src/route.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { CELL, packLevels } from '../../src/game/morning/return-grid.mjs';

const built = readWorld(process.argv[2]);
const terrain = worldCollision(built, built.collisionBytes, []).filter(p => p.place === 'island');
for (const p of terrain) if (!p.name.endsWith('.collision')) p.name += '.collision';
const plants = new URL('../../engine-tests/greybox/library/aw-haven-plants/plants-walking-v34.json', import.meta.url);
const trees = plantCollision(JSON.parse(readFileSync(plants)), built.collision.islandTiers[built.tier]);
const lanes = ['windmill', 'clock-tower', 'houses', 'square', 'water', 'bakery', 'way-in', 'map-room'];
const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, terrain, trees, lanes);
const child = new IslandWalk(world).child;
const nav = islandNav({ w: world, ch: child, trellis: trellisOf() }, { cell: CELL });
const home = spotsOf(built)['roost.front'].pos;
const levels = new Map(), nodes = [];
const key = (i, j) => j * nav.nx + i;
function add(i, j, y) {
    const k = key(i, j);
    if (!levels.has(k)) levels.set(k, []);
    const column = levels.get(k);
    let node = column.find(n => Math.abs(n.y - y) < 0.025);
    if (!node) {
        node = { i, j, y, parents: [], back: false };
        nodes.push(node);
        column.push(node);
    }
    return node;
}
function flood(start) {
    const queue = [start];
    start.back = true;
    for (const n of queue) for (const p of n.parents) {
        if (!p.back) {
            p.back = true;
            queue.push(p);
        }
    }
}
const [i, j] = nav.cellOf(home[0], home[2]);
const first = nav.sample(i, j, home[1]);
if (!first?.ok) throw Error('No walkable ground at the roost');
const root = add(i, j, first.y);
for (const n of nodes) nav.neighbours(n, (i, j, y) => add(i, j, y).parents.push(n));
flood(root);
const pending = nodes.filter(n => !n.back);

// A drop can go farther than the route planner would choose. Sample the
// remaining columns too, admitting only levels with an outgoing route.
const count = nodes.length, o = child.o;
const high = nodes.reduce((y, n) => Math.max(n.y, y), 0) + o.mantleMax;
const low = nodes.reduce((y, n) => Math.min(n.y, y), 0) - 0.5 * o.gravity * 1.95 ** 2;
for (let i = 0; i < nav.nx; i++) for (let j = 0; j < nav.nz; j++) {
    if (levels.has(key(i, j))) continue;
    const x = nav.cx(i), z = nav.cz(j);
    const hit = world.ray([x, high, z], [x, low, z], nav.mask);
    if (!hit.hit || child.tiltHere(hit.normal) > o.maxSlope) continue;
    const floor = nav.sample(i, j, hit.point[1]);
    if (floor?.ok && floor.y < high) add(i, j, floor.y);
}
for (let k = count; k < nodes.length; k++) {
    const n = nodes[k];
    nav.neighbours(n, (i, j, y) => {
        const target = add(i, j, y);
        if (target.back) flood(n);
        else target.parents.push(n);
    });
}

// At rock steps and mill banks the grid can miss exits between centres.
// Try the real controller towards the nearest good floor first. A single
// successful walk out certifies every cell with a route to that exit.
const offsets = [];
for (let di = -10; di <= 10; di++) for (let dj = -10; dj <= 10; dj++) {
    offsets.push({ di, dj, d: Math.hypot(di, dj) * CELL });
}
offsets.sort((a, b) => a.d - b.d);
function* targets(n) {
    for (const { di, dj, d } of offsets) {
        if (n.i + di < 0 || n.i + di >= nav.nx) continue;
        for (const b of levels.get(key(n.i + di, n.j + dj)) ?? []) {
            if (b.back) yield { b, di, dj, d };
        }
    }
}
function closest(n) {
    n.cost = Infinity;
    for (const { b, di, dj, d } of targets(n)) {
        if (d >= n.cost) break;
        const dy = b.y - n.y, cost = Math.hypot(d, dy * (dy > 0 ? 1.5 : 0.25));
        if (cost < n.cost) {
            n.cost = cost;
            n.bearing = Math.atan2(di, dj);
        }
    }
}
function escape(n, angle, jump) {
    const wish = [RUN * Math.sin(angle), RUN * Math.cos(angle)], yaw = angle * 180 / Math.PI;
    child.place([nav.cx(n.i), n.y, nav.cz(n.j)], yaw);
    if (!child.grounded || Math.abs(child.pos[1] - n.y) > o.stepUp) return false;
    let stalled = 0;
    for (let t = 0; t < 150; t++) {
        const [x, , z] = child.pos;
        child.step(1 / 60, { wish, jump: jump && t % 52 === 0, yaw, runRequested: true });
        child.events.length = 0;
        if (child.depth > 0.002 || child.pos[1] < n.y - 12) break;
        const column = levels.get(key(...nav.cellOf(child.pos[0], child.pos[2])));
        if (child.grounded && column?.some(b => b.back && Math.abs(b.y - child.pos[1]) < 0.26)) return true;
        stalled = child.grounded && Math.hypot(x - child.pos[0], z - child.pos[2]) < 1e-5 ? stalled + 1 : 0;
        if (stalled > 6) break;
    }
    return false;
}
for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    for (const n of pending) if (!n.back) closest(n);
    pending.sort((a, b) => a.cost - b.cost);
    for (const n of pending) {
        if (n.back) continue;
        const angle = (n.bearing ?? 0) + turn;
        if (escape(n, angle, true) || escape(n, angle, false)) flood(n);
    }
}

// For outer ledges test a short, clear outgoing jump, sweeping the whole
// capsule along the arc. Never connect levels just because they overlap.
function canHop(a, b, distance) {
    const dy = b.y - a.y;
    if (dy > o.jumpHeight || dy < -o.height * 3) return false;
    const apex = Math.sqrt(2 * o.jumpHeight / o.gravity);
    const time = apex + Math.sqrt(2 * (o.jumpHeight - dy) / o.gravity);
    if (distance > time * RUN) return false;
    const steps = Math.ceil(time * 6);
    let last;
    for (let k = 0; k <= steps; k++) {
        const f = k / steps, t = f * time;
        const y = a.y + o.height / 2 + 0.055 + o.gravity * t * (apex - t * 0.5);
        const p = [nav.cx(a.i) + (b.i - a.i) * CELL * f, y, nav.cz(a.j) + (b.j - a.j) * CELL * f];
        if (last && world.sweepCapsule(last, p, o.radius * 0.9, o.height, nav.mask).hit) return false;
        last = p;
    }
    return true;
}
const outer = nodes.filter(n => !n.back);
outer.forEach(closest);
outer.sort((a, b) => a.cost - b.cost);
for (let pass = 0; pass < 4; pass++) {
    let found = false;
    for (const a of outer) {
        if (a.back) continue;
        for (const { b, d } of targets(a)) {
            if (d > 3.8) break;
            if (canHop(a, b, d)) {
                flood(a);
                found = true;
                break;
            }
        }
    }
    if (!found) break;
}
process.stdout.write(Buffer.from(packLevels(nodes).buffer));
