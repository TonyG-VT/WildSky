// Exercise the same registered shapes, collision groups, clock and capsule as the browser walk.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { CHAR_MASK } from '../../movement/src/controller.mjs';
import { GreySim, WHEEL_DEGREES_PER_SECOND } from '../src/world.mjs';
import { Bot } from '../src/route.mjs';
import built from '../tools/read-world.mjs';

const sim = new GreySim(await loadAmmo(), { built, ferry: { docked: true } });
const bot = new Bot(sim);
function ray(from, to) {
    const hit = sim.w.ray(from, to, CHAR_MASK);
    return { part: hit.hit ? sim.w.infoOf(hit.id).part : null, point: hit.point };
}
function surface(from, to, name) {
    const hit = ray(from, to);
    assert.equal(hit.part, name, 'Real-world ray ' + JSON.stringify([from, to]));
    return hit.point;
}
function stand(target, expected) {
    assert.equal(bot.walkTo(target, { tol: 0.08 }).ok, true, 'Walk to ' + JSON.stringify(target));
    bot.wait(0.12);
    assert.equal(sim.w.infoOf(sim.ch.groundId)?.part, expected, 'Standing support at ' + JSON.stringify(target));
}
function ground(x, z, waterY) {
    return surface([x, waterY + 3, z], [x, waterY - 2, z], 'island.ground');
}

assert.ok(!sim.parts.some(p => p.place === 'windmill' && p.name.startsWith('mill.')), 'Hidden grey mill must not collide');
surface([-86,13,-43.4], [-86,13,-44.45], null); // the old solid drum covered this door recess
surface([-86,13,-43.4], [-86,13,-44.9], 'windmill_tower_oak_frame');
// v32 splits the old fieldstone shell. Test the mortar seam and the face beside it.
surface([-86,13,-53.7], [-86,13,-48], 'windmill_tower_mortar');
surface([-85.5,13,-53.7], [-85.5,13,-48], 'windmill_tower_stone');
for (const x of [-88, -87, -86, -85, -84]) {
    // Sweep from the capsule centre, clear of the sloping ground behind the mill.
    const start = [x, 13.05, -53.7], end = [x, 13.05, -48];
    const body = sim.w.sweepCapsule(start, end, 0.28, 1.25, CHAR_MASK);
    assert.ok(body.hit && /^windmill_tower_(stone|mortar)$/.test(sim.w.infoOf(body.id).part), 'Open mill wall at ' + x);
}
const trough = surface([-80.9,20,-59], [-80.9,18.5,-59], 'windmill_works_oak_frame');
assert.ok(Math.abs(trough[1] - 19.095) < 0.005, 'Trough floor, below the v10 water surface');
surface([-80.75,11.7,-45.2], [-80.75,11.18,-45.2], 'windmill_works_stone');
surface([-91.9,19.5,-48], [-91.9,15.1,-48], 'windmill_works_pine'); // Mara's upper scaffold deck
// The broader hewn post now reaches z=-50.23. Check clear air and both sides of the post.
surface([-93.99,13.3,-50.16], [-93.49,13.3,-50.16], null);
surface([-93.99,13.3,-50.26], [-93.49,13.3,-50.26], 'windmill_scaffold_hewn_pine');
surface([-93.99,13.3,-50.38], [-93.49,13.3,-50.38], 'windmill_scaffold_hewn_pine');

// The spokes turn around the real axle. At this point there is air at rest and wood after 84 degrees.
const from = [-80.10,17.2975,-47.4], to = [-81.70,17.2975,-47.4];
sim.updateFrames(0);
surface(from, to, null);
assert.equal(WHEEL_DEGREES_PER_SECOND, 24.2);
sim.updateFrames(84 / WHEEL_DEGREES_PER_SECOND);
surface(from, to, 'windmill_wheel');
sim.updateFrames(0);

// c20 omits water.tail.kerb: the drawn bank in the island ground is the tail-race surface here.
surface([-58.625,2.892,-53.119], [-59.837,2.892,-54.709], 'island.ground');
surface([-34.229,0.903,-66.310], [-35.693,0.903,-67.673], 'water.meadow.keep-out');
surface([-63.368,13.231,-69.785], [-63.952,13.231,-71.698], 'water.hill.keep-out');
surface([-78.2828,20.33,-72.8988], [-78.2828,19.13,-72.8988], 'water.spring.rim');
surface([-86.052,20.49,-77.247], [-87.648,20.49,-78.453], 'water.spring.keep-out');
// No parted end walls facing one another inside the foot pool where the hill and meadow reaches join.
surface([-47.45,1,-64.78], [-47.63,1,-64.60], null);

const banks = JSON.parse(fs.readFileSync(new URL('../data/river-banks.json', import.meta.url)));
const shore = banks.meadow;
let minDryDistance = Infinity;
// Both banks of the meadow and both sides of the clapper deck.
for (const [reach,i] of [[shore,20],[shore,32],[banks.tail,67],[banks.tail,73]]) {
    const [x,z,waterY,halfWidth] = reach[i];
    const dx = reach[i+1][0] - reach[i-1][0], dz = reach[i+1][1] - reach[i-1][1];
    const length = Math.hypot(dx,dz);
    for (const side of [-1,1]) {
        const nx = -side*dz/length, nz = side*dx/length;
        const bankX = x + nx*halfWidth, bankZ = z + nz*halfWidth;
        for (const jump of [false,true]) {
            const start = ground(bankX + nx*1.4, bankZ + nz*1.4, waterY);
            sim.place({pos:start});
            bot.wait(0.4);
            const oldEvents = sim.ch.events.length;
            let closest = Infinity;
            for (let tick = 0; tick < 110; tick++) {
                bot.step({wish:[-nx*3.5,-nz*3.5], jump:jump && (tick === 16 || tick === 77)});
                closest = Math.min(closest, (sim.ch.pos[0]-bankX)*nx + (sim.ch.pos[2]-bankZ)*nz);
            }
            assert.ok(closest > 0 && closest < 0.30, 'A running child must reach the bank and stay dry: ' + closest);
            if (jump) assert.ok(sim.ch.events.slice(oldEvents).some(e => e.type === 'jump'), 'The child must actually jump');
            minDryDistance = Math.min(minDryDistance, closest);
        }
    }
}

const waterFiles = built.pieces['aw-haven-water-v10'].files;
const waterFile = waterFiles?.find(f => /water-pieces-v\d+\.json$/.test(f));
assert.ok(waterFile, 'Missing water pack metadata');
const water = JSON.parse(fs.readFileSync(new URL('../' + waterFile, import.meta.url)));
const data = water.tiers[built.tier === 'low' ? 'lite' : 'high'];
const steps = data.collisions.filter(c => c.node.startsWith('crossing.step.'));
assert.equal(steps.length, 10);
// Sample every tick, including the gaps between stone centres. A walker can
// reach the next marker after walking on the submerged bed if the slot is too wide.
const first = steps[0].centre, last = steps.at(-1).centre;
const fordX = last[0]-first[0], fordZ = last[2]-first[2], fordLength = Math.hypot(fordX,fordZ);
let dryFordTicks = 0, dryStandingTicks = 0, followingStones = false;
const step = bot.step.bind(bot);
bot.step = input => {
    const child = step(input);
    const [x,y,z] = child.pos;
    const along = ((x-first[0])*fordX+(z-first[2])*fordZ)/fordLength;
    const across = (-(x-first[0])*fordZ+(z-first[2])*fordX)/fordLength;
    if (along > 0.12 && along < fordLength-0.12 && Math.abs(across) < 1.0) {
        assert.ok(y > -0.055, 'Feet sank into the ford water at ' + JSON.stringify(child.pos));
        if (child.grounded) {
            const name = sim.w.infoOf(child.groundId)?.part ?? '';
            if (followingStones || name !== 'water.meadow.kerb') {
                // At the side of a stone the solver can report its second, lateral
                // contact. Confirm the native stone immediately beneath the foot.
                if (!name.startsWith('crossing.step.')) {
                    const floor = ray([x,y+0.035,z], [x,y-0.07,z]);
                    assert.match(floor.part ?? '', /^crossing\.step\./, 'No dry ford support at ' + JSON.stringify(child.pos));
                }
                dryStandingTicks++;
            }
        }
        dryFordTicks++;
    }
    return child;
};
// The old straight slot admitted this angled unassisted run to the submerged bed.
// Also try jumping through the same entrance.
for (const jump of [false,true]) {
    const i = 13;
    const [x,z,level,half] = shore[i], dx = shore[i+1][0]-shore[i-1][0], dz = shore[i+1][1]-shore[i-1][1];
    const length = Math.hypot(dx,dz), nx = dz/length, nz = -dx/length;
    sim.place({pos:ground(x+nx*(half+1.4), z+nz*(half+1.4),level)});
    bot.wait(0.4);
    for (let tick=0;tick<110;tick++) {
        bot.step({wish:[-nx*3.5,-nz*3.5], jump: jump && (tick === 16 || tick === 77)});
    }
    if (!jump) {
        assert.equal(sim.w.infoOf(sim.ch.groundId)?.part, 'water.meadow.kerb');
        assert.ok(sim.ch.pos[1] > 0, 'Angled walk left the dry bank beside the ford');
    }
}
followingStones = true;
sim.place('water.channel-side');
bot.wait(0.3);
for (const c of [...steps].reverse().concat(steps.slice(1))) {
    stand([c.centre[0],c.top,c.centre[2]], c.node.replace(/\.collision$/, ''));
}

assert.ok(dryStandingTicks > 1000 && dryFordTicks >= dryStandingTicks, 'Check the whole ford walk at 60 Hz');
bot.step = step;

// The tail brook has a separately authored 2.425 m clapper. Reach its deck from either bank.
const bridge = data.collisions.find(c => c.node === 'crossing.clapper.slab.collision');
const [bx,,bz] = bridge.centre;
const dx = -1.185, dz = -1.383, length = Math.hypot(dx,dz);
const at = (along, y) => [bx+along*dx/length, y, bz+along*dz/length];
for (const side of [-1,1]) {
    const [x,,z] = at(side*1.8,0);
    sim.place({pos:ground(x,z,bridge.top)});
    bot.wait(0.3);
    for (const s of [0.85,0,-0.85]) stand(at(s*side,bridge.top), 'crossing.clapper.slab');
    const [u,,v] = at(-side*1.7,0);
    stand(ground(u,v,bridge.top), 'island.ground');
}
assert.ok(bot.maxDepth < 0.002, 'Body penetrated ' + (1000*bot.maxDepth).toFixed(3) + ' mm at ' + JSON.stringify(bot.depthAt));
console.log(`PASS ${built.tier} river and mill: 16 blocked bank approaches, two angled ford entries, ford and clapper crossed both ways, ${dryStandingTicks} grounded ford ticks on stone, ${(minDryDistance*100).toFixed(1)} cm minimum dry-side margin, ${(bot.maxDepth*1000).toFixed(3)} mm deepest contact`);
