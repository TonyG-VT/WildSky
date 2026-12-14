// Imported from a Playwright route on the kit page. A measurement fixture only.
import * as pc from 'playcanvas';
import { pad, soles, placement, padPhase } from './geometry.mjs';
import { evenSkinCounts, loadContainer } from '/page/lib/gearling.js';

const { app, gs: [hopper], rig, skinEngine, parts, ground } = window.__gt.internals();

function material(rgb, metal = 0) {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(...rgb);
    m.useMetalness = true;
    m.metalness = metal;
    m.gloss = metal ? .55 : .24;
    m.update();
    return m;
}

const timber = material([.48, .31, .19]);
const trim = material([.83, .61, .32], .57);
const boards = [[.67, .48, .32], [.73, .55, .37], [.72, .51, .34]].map(c => material(c));
const steel = material([.22, .27, .30], .32);

function piece(parent, x, y, z, width, height, depth, finish, type = 'box') {
    const e = new pc.Entity('fixture', app);
    e.addComponent('render', { type, material: finish, castShadows: true, receiveShadows: true });
    parent.addChild(e);
    e.setLocalPosition(x, y, z);
    e.setLocalScale(width, height, depth);
    return e;
}

const { halfX, halfZ, top, spacing, upper } = pad;
const fixture = new pc.Entity('pad stand-ins', app);
app.root.addChild(fixture);
ground.render.material = material([.65, .68, .67]);

// Each half carries two planks and an edge band. The first lower pair
// retracts front and back, leaving the whole launch volume clear.
function half(x, y, side) {
    const leaf = new pc.Entity('half', app);
    fixture.addChild(leaf);
    leaf.setLocalPosition(x, y, 0);
    piece(leaf, 0, -.023, side * halfZ / 2, halfX * 2, .028, halfZ, timber);
    for (let i = 0; i < 2; i++) {
        piece(leaf, 0, -.0045, side * (i + .5) * halfZ / 2, 2 * halfX - .018, .009, halfZ / 2 - .001, boards[i + (side > 0 ? 1 : 0)]);
    }
    for (const end of [-1, 1]) {
        piece(leaf, end * (halfX - .005), -.005, side * halfZ / 2, .01, .01, halfZ, trim);
        piece(leaf, end * (halfX - .032), -.021, side * (halfZ + .001), .039, .034, .005, trim);
        piece(leaf, end * (halfX - .032), -.02, side * (halfZ + .005), .009, .009, .006, steel, 'sphere');
    }
    return leaf;
}

const leaves = [];
for (let i = 0; i < 5; i++) {
    const x = spacing * i;
    for (const level of [top, upper]) {
        for (const side of [-1, 1]) {
            const leaf = half(x, level, side);
            if (i === 0 && level === top) leaves.push({ side, leaf });
            // Guide rails stay outside the open rectangle throughout.
            piece(fixture, x + side * (halfX + .013), level - .027, 0, .024, .05, .49, steel);
            piece(fixture, x + side * (halfX + .013), level - .003, 0, .024, .006, .49, trim);
        }
    }
    piece(fixture, x + halfX + .033, upper / 2, -.271, .044, upper, .054, timber);
    for (const level of [top, upper]) {
        piece(fixture, x, level - .065, -.251, .56, .044, .04, steel);
    }
}

export async function step(frame, cam) {
    // Sample the same phase as the file check, then measure the engine's
    // own feet before applying support. No changes to the clip or the rig.
    hopper.hold('jump', padPhase(frame, rig.clips.jump).clipTime);
    hopper.setStill(true, hopper.T);
    hopper.update(hopper.T);
    const raw = soles(skinEngine(hopper, parts), rig);
    const p = placement(raw, frame, rig.clips.jump);
    hopper.entity.setPosition(0, p.y, 0);
    for (const { side, leaf } of leaves) leaf.setLocalPosition(0, top, side * (1 - p.closed) * halfZ);
    const result = await window.__gt.run('step', { cam });
    const drawn = soles(skinEngine(hopper, parts), rig);
    const offset = hopper.entity.getPosition();
    if (offset.x !== 0 || offset.z !== 0) throw Error('Horizontal travel');
    const coreY = hopper.need('core').getPosition().y;
    return { ...result, frame, raw: drawn, offset: offset.y, coreY, closed: p.closed, state: hopper.state() };
}

// Separate, static scale view. Keep the original metric scale and standing feet.
// No child geometry is part of the game build or animated in this proof.
export async function addBoy() {
    const { filterClothing } = await import('./filter-fabric16c.mjs');
    const { poseClothing } = await import('./pose-clothing.mjs');
    const { container } = await loadContainer(app, '/fixture/child-clothed-rigged.glb', 'child-clothed-rigged.glb');
    const boy = container.instantiateRenderEntity();
    evenSkinCounts(boy);
    filterClothing(pc, app.graphicsDevice, boy, 'top');
    const meshes = boy.findComponents('render').flatMap(r => r.meshInstances);
    // Relax the outstretched arms for these three pictures only. Supply the
    // outfit's runtime controller the exact local changes from its bind pose.
    const deltas = {};
    for (const [name, x, z] of [['L_Upperarm', 0, -28], ['R_Upperarm', 0, 27],
        ['L_Forearm', -12, 0], ['R_Forearm', -16, 0]]) {
        const joint = boy.findByName(name);
        const rest = joint.getLocalRotation().clone();
        joint.rotate(x, 0, z);
        deltas[name] = rest.invert().mul(joint.getLocalRotation());
    }
    poseClothing(meshes, deltas);
    app.root.addChild(boy);
    boy.setLocalPosition(-.56, .0175, .34);
    boy.setLocalEulerAngles(0, 148, 0);
}

// A separate view of the end state in staging picture 05. No cut to
// this pose is spliced into the jump film.
export async function counted(cam) {
    hopper.entity.setPosition(0, top, 0);
    const result = await window.__gt.run('step', { cam, acts: [{ fold: 1, still: true }] });
    return { ...result, state: hopper.state() };
}
