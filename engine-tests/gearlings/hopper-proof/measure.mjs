// node engine-tests/gearlings/hopper-proof/measure.mjs [model directory]
// Keep stdout as the evidence. A STOP is a route finding, never permission
// to stage a crossing. A failed fold or unsafe pad throws.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGlb } from '../page/lib/glb.js';
import { skinFile, skinnedParts } from '../page/lib/skin.js';
import { contactTolerance, folded, fps, pad, padPhase, placement, soles } from './geometry.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(process.argv[2] ?? join(here, '../models/hopper'));
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const rig = json(join(dir, 'rig-map.json'));
const bytes = readFileSync(join(dir, 'hopper.glb'));
const file = await parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const parts = skinnedParts(file);
assert.equal(rig.root, 'gearling.05');
const root = file.byName.get(rig.root).index;
const sample = (clip, frame) => skinFile(file, parts, file.pose(clip, frame / fps), root);
const [foldName] = Object.entries(rig.clips).find(([, c]) => c.ends_in === 'block' && c.starts_in !== 'block');
const foldTime = file.animations.get(foldName).duration;
const fold = folded(sample(foldName, foldTime * fps), rig);
const jump = rig.clips.jump;
const takeoff = Math.round(jump.takeoff_s * fps), land = Math.round(jump.land_s * fps);
const apex = (takeoff + land) / 2;
assert.equal(jump.ground_speed_mps ?? 0, 0);

// Stand-ins in world coordinates. Return faces -X, so local +Z projects
// onto -X. The most generous launch puts the leading edge at the board lip.
const layoutPath = 'art/3d/greybox/layout.json';
const layout = json(resolve(here, '../../..', layoutPath));
const { board, z0, z1, crates, cratesZ } = layout.sizes.way_in;
assert.deepEqual([board.gap, z0, z1, cratesZ], [[19.3, 20.7], 12, 14, [12, 14]]);
assert.equal(crates.length, 3);
const [west, east] = board.gap;
const boards = [[board.x0, west], [east, board.x1]].map(x => ({ x, z: [z0, z1], top: board.y }));
const steps = crates.map(({ x0, x1, top }, i) => {
    const id = 'way.crate-' + (i + 1);
    const [x, y, z] = layout.spots[id].pos;
    assert.ok(x >= x0 && x <= x1 && y === top && z >= cratesZ[0] && z <= cratesZ[1]);
    return { id, x: [x0, x1], z: cratesZ, top, rise: top - (i ? crates[i - 1].top : layout.spots['way.landing'].pos[1]) };
});

const trials = {};
for (const [name, clip] of Object.entries(rig.clips)) {
    if (name !== 'jump' && clip.ground_speed_mps == null) continue;
    const frames = name === 'jump' ? land - takeoff : clip.flight_frames;
    const start = name === 'jump' ? takeoff : clip.stance_frames;
    const rise = clip.jump_height_m ?? clip.hop_height_m;
    const speed = clip.ground_speed_mps ?? 0;
    assert.ok(Number.isInteger(frames) && frames > 0 && Number.isFinite(rise));
    const carry = speed * frames / fps;
    const startX = east + soles(sample(name, start), rig).front;
    let nearestX = Infinity, peakSole = -Infinity;
    for (let f = 0; f <= frames; f++) {
        const pose = soles(sample(name, start + f), rig);
        nearestX = Math.min(nearestX, startX - speed * f / fps - pose.front);
        peakSole = Math.max(peakSole, pose.min);
        assert.ok(pose.x < (z1 - z0) / 2);
    }
    trials[name] = { frames, speed, carry, rise, nearestX, peakSole,
        reachesBank: carry >= east - west && nearestX <= west,
        clearsRises: steps.map(s => rise >= s.rise && peakSole >= s.rise) };
}
const attempts = Object.values(trials);
const possible = attempts.some(t => t.reachesBank) && steps.every((_, i) => attempts.some(t => t.clearsRises[i]));
const pier = { layoutPath, boards, gap: east - west, steps, trials,
    result: possible ? 'Requires a crossing film' : 'STOP. Review a town-side barrel before using this route. Barrel unchanged.' };

// Pair every captured frame with file geometry. Check the moving supports
// between frames as well. The pier trials above always use the original clock.
const frames = [], contacts = {};
const core = file.byName.get('core').index;
const { touchdown } = padPhase(0, jump);
let peakClearance = -Infinity, minBodyClearance = Infinity, minMargin = Infinity;
for (let tick = 0; tick <= Math.round(jump.length * fps) * 4; tick++) {
    const f = tick / 4;
    const pose = file.pose('jump', padPhase(f, jump).clipTime);
    const raw = soles(skinFile(file, parts, pose, root), rig);
    const placed = placement(raw, f, jump);
    const coreY = pose.world[core][13] + placed.y;
    if (f >= touchdown) {
        assert.ok(Math.abs(placed.y - pad.top) < .001, 'Excessive support adjustment at ' + f);
        assert.ok(Math.max(...Object.values(placed.gap)) <= contactTolerance, 'Floating foot at ' + f);
    }
    minMargin = Math.min(minMargin, pad.halfX - raw.x, pad.halfZ - raw.z);
    peakClearance = Math.max(peakClearance, raw.min - pad.top);
    if (placed.closed > 0) minBodyClearance = Math.min(minBodyClearance, placed.minBodyY - pad.top);
    if (f > takeoff && f <= apex) assert.equal(placed.y, 0);
    if (f > apex) {
        for (const [id, gap] of Object.entries(placed.gap)) {
            if (gap <= contactTolerance) contacts[id] ??= f;
        }
    }
    if (tick % 4 === 0) frames.push({ ...placed, raw, coreY });
}
assert.ok(peakClearance >= 0 && jump.jump_height_m >= pad.top);
assert.equal(frames[apex].closed, 1);
assert.equal(Object.keys(contacts).length, 4);
assert.ok(touchdown <= land && Object.values(contacts).every(f => f === touchdown));
const compression = frames.slice(touchdown).reduce((a, b) => a.coreY < b.coreY ? a : b).frame;
assert.ok(compression > touchdown && compression <= land);
for (let f = apex + 1; f <= compression; f++) {
    const drop = frames[f - 1].coreY - frames[f].coreY;
    assert.ok(drop > 0 && drop < .035, 'Reversal or abrupt landing at ' + f);
}
const result = {
    webSha256: createHash('sha256').update(bytes).digest('hex'), foldTime, fold, pier,
    landing: { pad, takeoff, apex, land, touchdown, compression, nominalClearance: jump.jump_height_m - pad.top,
        peakClearance, minBodyClearance, minMargin, contacts, contactTolerance, frames }
};
console.log(JSON.stringify(result, null, 2));
