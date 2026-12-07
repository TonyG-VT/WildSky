// The way in, played with the real controller: off the ferry's gate onto the pier, down its stairs, over the plank
// gap, up the crates, down the grassy bank, to the roost; then back the other way to the barrel.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { GreySim } from '../src/world.mjs';
import { Bot } from '../src/route.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const built = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'built-pieces.json'), 'utf8'));
const barrelGlb = readGlb(fs.readFileSync(path.join(here, '..', '..', 'movement', 'library', 'aw-barrel', 'barrel.glb')));
const Ammo = await loadAmmo();
const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true } });
const bot = new Bot(sim);
const S = sim.spots;
const t0 = performance.now();
sim.place('dock.gate');
bot.wait(0.3);
const legs = [];
for (const name of ['dock.land-end', 'dock.spur', 'way.boardwalk-east', 'way.boardwalk-west', 'way.landing', 'way.crate-1', 'way.crate-2', 'way.crate-3', 'way.rise-top', 'way.bank-foot', 'roost.front']) {
    const e0 = sim.ch.events.length;
    const r = bot.go(S[name].pos);
    legs.push({ to: name, ok: r.ok, why: r.why ?? null, moves: bot.movesSince(e0), pos: sim.ch.pos.map((v) => +v.toFixed(2)), t: +sim.t.toFixed(1) });
    if (!r.ok) { console.log(JSON.stringify(r).slice(0, 1500)); break; }
}
for (const l of legs) console.log(JSON.stringify(l));
console.log('deepest', bot.maxDepth.toFixed(4), JSON.stringify(bot.depthAt), 'ms', (performance.now() - t0).toFixed(0));
// back to the barrel
const back = [];
for (const name of ['way.rise-top', 'way.landing', 'way.boardwalk-east', 'dock.land-end', 'dock.barrel-push']) {
    const e0 = sim.ch.events.length;
    const r = bot.go(S[name].pos);
    back.push({ to: name, ok: r.ok, why: r.why ?? null, moves: bot.movesSince(e0), pos: sim.ch.pos.map((v) => +v.toFixed(2)), t: +sim.t.toFixed(1) });
    if (!r.ok) { console.log(JSON.stringify(r).slice(0, 1500)); break; }
}
for (const l of back) console.log('back', JSON.stringify(l));
const e0 = sim.ch.events.length;
const pr = bot.push([1, 0, 0], 1.0);
console.log('push', JSON.stringify(pr), bot.movesSince(e0), 'barrel at', sim.barrel.pos.map((v) => +v.toFixed(3)));
