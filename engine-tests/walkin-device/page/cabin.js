// The sky-ferry's cabin as a grey box (the world-greybox lane's ferry isn't built yet): a 14 x 5 m deck with a
// 4 x 3.6 m cabin at the stern, a hinged door facing the bow, and a room inside (a floor, a table, a bench, a
// chart on the wall and a hanging lantern). Built as a walk-in the same way as the bakery, so the same warm-up
// and the same check run on it. Plain grey materials; its look comes from the ferry's style frame later.
import * as pc from 'playcanvas';
import { WalkIn } from './walkin.js';

function mat(rgb, extra = {}) {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(rgb[0], rgb[1], rgb[2]);
    m.useMetalness = true;
    m.metalness = extra.metal ?? 0;
    m.gloss = extra.gloss ?? 0.3;
    if (extra.emissive) { m.emissive = new pc.Color(...extra.emissive); m.emissiveIntensity = extra.intensity ?? 1; }
    if (extra.map) m.diffuseMap = extra.map;
    m.name = extra.name ?? 'grey';
    m.update();
    return m;
}

function box(parent, name, material, size, at, shadows = true) {
    const e = new pc.Entity(name);
    e.addComponent('render', { type: 'box', material, castShadows: shadows, receiveShadows: true });
    e.setLocalScale(size[0], size[1], size[2]);
    e.setLocalPosition(at[0], at[1], at[2]);
    parent.addChild(e);
    return e;
}

/** A node with parts under it (so a walk-in can show, hide or fade it as one). */
function group(parent, name) {
    const g = new pc.Entity(name);
    parent.addChild(g);
    return g;
}

export function buildFerry(app, device, at) {
    const root = new pc.Entity('ferry');
    root.setPosition(at);
    app.root.addChild(root);
    const deck = mat([0.55, 0.47, 0.38], { name: 'ferry deck' });
    const rail = mat([0.40, 0.33, 0.26], { name: 'ferry rail' });
    const wall = mat([0.70, 0.68, 0.64], { name: 'cabin wall' });
    const roofM = mat([0.36, 0.38, 0.42], { name: 'cabin roof', gloss: 0.45 });
    const floorM = mat([0.62, 0.52, 0.40], { name: 'cabin floor' });
    const wood = mat([0.48, 0.34, 0.22], { name: 'cabin table' });
    const cloth = mat([0.30, 0.42, 0.55], { name: 'cabin bench' });
    const brass = mat([0.78, 0.60, 0.30], { name: 'cabin brass', metal: 1, gloss: 0.7 });
    const glow = mat([0.2, 0.15, 0.1], { name: 'cabin lantern', emissive: [1.0, 0.78, 0.45], intensity: 3 });

    box(root, 'ferry.deck', deck, [14, 0.3, 5], [0, -0.15, 0]);
    const rails = group(root, 'ferry.rails');
    box(rails, 'rail.l', rail, [14, 0.9, 0.08], [0, 0.45, -2.46]);
    box(rails, 'rail.r', rail, [14, 0.9, 0.08], [0, 0.45, 2.46]);
    box(rails, 'rail.bow', rail, [0.08, 0.9, 5], [-6.96, 0.45, 0]);

    const shell = group(root, 'cabin.walls');
    box(shell, 'wall.front.l', wall, [0.12, 2.4, 1.3], [2.5, 1.2, -1.15]);
    box(shell, 'wall.front.r', wall, [0.12, 2.4, 1.3], [2.5, 1.2, 1.15]);
    box(shell, 'wall.lintel', wall, [0.12, 0.4, 1.0], [2.5, 2.2, 0]);
    box(shell, 'wall.back', wall, [0.12, 2.4, 3.6], [6.5, 1.2, 0]);
    box(shell, 'wall.side.l', wall, [4.0, 2.4, 0.12], [4.5, 1.2, -1.8]);
    box(shell, 'wall.side.r', wall, [4.0, 2.4, 0.12], [4.5, 1.2, 1.8]);
    const roof = group(root, 'cabin.roof');
    box(roof, 'roof.slab', roofM, [4.3, 0.15, 3.9], [4.5, 2.475, 0]);

    // the door leaf, its origin on the hinge (z = -0.5), opening inward about its own +Y
    const door = new pc.Entity('cabin.door');
    door.setLocalPosition(2.5, 0, -0.5);
    root.addChild(door);
    box(door, 'door.leaf', rail, [0.06, 2.0, 1.0], [0, 1.0, 0.5]);

    const room = group(root, 'cabin.room');
    box(room, 'room.floor', floorM, [3.9, 0.02, 3.5], [4.5, 0.01, 0], false);
    box(room, 'room.table', wood, [1.2, 0.75, 0.8], [5.2, 0.375, 0.9]);
    box(room, 'room.bench', cloth, [1.6, 0.45, 0.4], [5.0, 0.225, -1.4]);
    const lantern = new pc.Entity('room.lantern');
    lantern.addComponent('render', { type: 'sphere', material: glow, castShadows: false });
    lantern.setLocalScale(0.24, 0.24, 0.24);
    lantern.setLocalPosition(4.5, 2.1, 0);
    room.addChild(lantern);
    box(room, 'room.lantern.cap', brass, [0.2, 0.05, 0.2], [4.5, 2.25, 0]);
    // a chart on the back wall, drawn on a 2D canvas
    const c = document.createElement('canvas');
    c.width = 256; c.height = 192;
    const g = c.getContext('2d');
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, 256, 192);
    g.strokeStyle = '#5a4a32'; g.lineWidth = 3;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(40 + i * 45, 90 + (i % 2) * 30, 18, 0, Math.PI * 2); g.stroke(); }
    const tex = new pc.Texture(device, { width: 256, height: 192, format: pc.PIXELFORMAT_SRGBA8, name: 'chart' });
    tex.setSource(c);
    const chart = new pc.Entity('room.chart');
    chart.addComponent('render', { type: 'plane', material: mat([1, 1, 1], { name: 'cabin chart', map: tex }), castShadows: false });
    chart.setLocalScale(1.0, 1, 0.7);
    chart.setLocalPosition(6.43, 1.45, 0);
    chart.setLocalEulerAngles(0, 0, 90);
    room.addChild(chart);

    return new WalkIn(app, {
        root,
        interior: ['cabin.room'],
        shell: ['cabin.walls'],
        roof: ['cabin.roof'],
        door: 'cabin.door',
        lamps: [[4.5, 1.95, 0]],
        room: { min: [2.5, 0, -1.8], max: [6.5, 2.5, 1.8] },
        portal: [2.5, 1.0, 0],
        peek: [6.2, 2.2, 1.5]
    });
}

/** From the bow, into the cabin past the bench to the back wall, round, and back out on deck (ferry-local). */
export const CABIN_ROUTE = [
    [-5.5, 0, 0], [1.2, 0, 0], [2.5, 0, 0], [3.5, 0, -0.3], [5.6, 0, -0.4], [3.5, 0, -0.3], [2.5, 0, 0], [0.5, 0, 0], [-2.0, 0, 0]
];
