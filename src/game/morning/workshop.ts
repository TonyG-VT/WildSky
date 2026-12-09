import { createTassel } from '../../actors/tassel/index.ts';
import type { Sky } from '../../world/sky/sky.ts';
import {
    Entity,
    Vec3,
    Texture,
    StandardMaterial,
    PIXELFORMAT_RGBA8,
    type Asset,
    type AnimTrack,
    type RenderComponent,
} from 'playcanvas';
import type { Shell } from '../shell.ts';
import {
    actor,
    BLOCK,
    brace,
    brass,
    containerFor,
    cream,
    floorOf,
    gearling,
    group,
    iron,
    loadModel,
    sea,
    shapes,
    weight,
    wood,
} from './props.ts';
import { stock, type Morning } from './play.ts';
import { stops, type Stop } from './route.ts';
import townUrl from '../../../art/3d/greybox/haven-greybox.glb?url';
import type { VisitId } from './adapter.ts';

export async function workshop(shell: Shell, id: VisitId, sky: Sky) {
    const mill = id === 'mill-morning',
        app = shell.stage.app,
        cam = shell.stage.camera;
    const root = group(app.root, 'Morning in Highwind Haven'),
        make = shapes();
    const base = import.meta.env.BASE_URL + 'morning-assets/';
    const installed: Entity[] = [];
    try {
        for (const model of ['island', 'tower', ...(mill ? ['mill', 'water', 'tree'] : ['square', 'houses'])]) {
            const e = await loadModel(app, base + model + '.glb');
            root.addChild(e);
            installed.push(e);
        }
    } catch (error) {
        root.destroy();
        throw error;
    }
    // The neutral town silhouettes fill the coast around the two rebuilt hero models.
    const town = await loadModel(app, townUrl);
    root.addChild(town);
    for (const r of town.findComponents('render') as RenderComponent[])
        r.enabled =
            (/^(tree|orchard)\./.test(r.entity.name) || (mill && r.entity.name.startsWith('house.'))) &&
            !r.entity.name.endsWith('.collision');
    const floor = floorOf(installed[0]);
    sky.setTime('midday');
    sky.show();
    sky.addWorldMaterials(root);
    const board = (at: Stop, parent = root) => {
        const [x, z] = stops[at];
        return group(parent, at, x, at === 'brake' ? 15 : floor(x, z), z);
    };
    const racks = board('rack'),
        rail = board('rail'),
        baskets = board('weights'),
        gauge = board('brake');
    function bench(parent: Entity, w: number, top: number, z: number) {
        make(parent, 'plank', 'box', wood, 0, top, z, w, 0.13, 0.57);
        for (const side of [-1, 1])
            make(parent, 'trestle', 'box', '#71492f', side * w * 0.38, top * 0.5, z, 0.13, top, 0.4);
        make(parent, 'edge', 'box', brass, 0, top + 0.065, z + 0.275, w, 0.045, 0.035);
    }
    racks.enabled = rail.enabled = gauge.enabled = mill;
    baskets.enabled = !mill;
    if (mill) {
        bench(racks, 2.5, 0.42, -0.68);
        bench(rail, 2.3, 0.42, -0.68);
        bench(gauge, 2.1, 0.7, -0.6);
    } else bench(baskets, 3.7, 0.44, -0.7);
    // The number is painted on the instrument itself; it stays legible with captions off.
    const surface = document.createElement('canvas');
    surface.width = 512;
    surface.height = 160;
    const ctx = surface.getContext('2d')!;
    const texture = new Texture(app.graphicsDevice, {
        width: 512,
        height: 160,
        format: PIXELFORMAT_RGBA8,
        mipmaps: false,
    });
    const lettering = new StandardMaterial();
    lettering.diffuseMap = texture;
    lettering.emissiveMap = texture;
    lettering.emissive.set(0.42, 0.42, 0.42);
    lettering.update();
    const slate = group(root, 'Market slate');
    const slateFace = make(slate, 'Chalk face', 'box', iron, 0, 0, 0, 1, 0.32, 0.035);
    slateFace.render!.meshInstances[0].material = lettering;
    let inscription = '';
    function chalk(text: string, at: Stop) {
        const [xx, zz] = stops[at];
        slate.setPosition(xx, at === 'brake' ? 16.73 : 1.84, at === 'brake' ? zz - 0.62 : 3.73);
        if (text === inscription) return;
        inscription = text;
        ctx.fillStyle = '#263e39';
        ctx.fillRect(0, 0, 512, 160);
        ctx.strokeStyle = '#c39758';
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, 502, 150);
        ctx.font = 'bold 70px Georgia';
        ctx.fillStyle = '#fff1cb';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 256, 83, 475);
        texture.setSource(surface);
    }
    if (mill) {
        const benchHome = group(root, 'Mara’s cutting bench', -96, floor(-96, -44.5), -44.5);
        bench(benchHome, 1.75, 0.71, 0);
        make(benchHome, 'cutting fence', 'box', iron, 0, 0.86, -0.13, 1.38, 0.19, 0.05);
        make(benchHome, 'bench dial', 'cylinder', brass, 0.55, 0.84, 0.17, 0.18, 0.07, 0.18).setLocalEulerAngles(
            64,
            0,
            0,
        );
    }
    const guide = actor(root, make, mill ? 'Mara' : 'Bea', mill ? '#357477' : '#af5841', 1.15);
    const [gx, gz] = mill ? [-93.91, -44.29] : [-62.75, 3.66];
    guide.root.setPosition(gx, floor(gx, gz), gz);
    const orin = actor(root, make, 'Orin', '#725680', 1.18);
    orin.root.setPosition(-80.45, floor(-80.45, 10.95), 10.95);
    const clockBells = Array.from(
        { length: 5 },
        (_, i) => root.findByName('clock_tower_bell_' + (i + 1)) as Entity,
    );
    const clockHands = ['north', 'east', 'south', 'west'].flatMap((face) =>
        ['hour', 'minute'].map((kind) => {
            const hand = root.findByName('clock_tower_hand_' + face + '_' + kind) as Entity;
            return { hand, rest: hand.getLocalRotation().clone(), turn: kind === 'hour' ? 90 : 160 };
        }),
    );
    // The two landing boards meet the mill's elevated trough. The gap is left open.
    if (mill)
        for (const x of [-82.6, -78.75]) {
            const z = -61.35,
                bottom = floor(x, z),
                rise = 18.45 - bottom;
            make(root, 'Landing', 'box', wood, x, 18.38, z, 0.92, 0.14, 1.15);
            for (const side of [-1, 1]) {
                make(
                    root,
                    'Ladder side',
                    'box',
                    '#684831',
                    x + side * 0.25,
                    bottom + rise / 2,
                    z - 0.5,
                    0.09,
                    rise,
                    0.11,
                );
                make(
                    root,
                    'Landing post',
                    'box',
                    '#684831',
                    x + side * 0.36,
                    bottom + rise / 2,
                    z + 0.39,
                    0.12,
                    rise,
                    0.13,
                );
            }
            for (let h = 0.22; h < rise; h += 0.28)
                make(
                    root,
                    'Rung',
                    'cylinder',
                    brass,
                    x,
                    bottom + h,
                    z - 0.52,
                    0.065,
                    0.55,
                    0.065,
                ).setLocalEulerAngles(0, 0, 90);
        }
    for (const side of ['west', 'east']) {
        const sack = root.findByName('SQ_scale_pan_' + side + '_parts_burlap');
        if (sack) sack.enabled = false;
    }
    const childContainer = await containerFor(app, base + 'child.glb');
    const body = childContainer.instantiateRenderEntity();
    const player = { root: group(root, 'Skywright') };
    player.root.addChild(body);
    body.setLocalEulerAngles(0, -90, 0);
    body.addComponent('anim', { activate: true });
    for (const a of (childContainer as unknown as { animations: Asset[] }).animations) {
        const track = a.resource as AnimTrack;
        if (['idle', 'walk', 'run', 'jump', 'climb_up', 'climb_down'].includes(track.name))
            body.anim!.assignAnimation(track.name, track);
    }
    body.anim!.baseLayer!.transition('idle', 0);
    let playing = 'idle';
    const palm = body.findByName('R_PalmSocket') as Entity;
    const friend = gearling(root, make);
    const tassel = createTassel(await containerFor(app, base + 'tassel.glb'), {
        seed: 'morning',
        position: [gx, 1, gz],
    });
    root.addChild(tassel.entity);
    sky.addWorldMaterials(root);
    const sails = root.findByName('windmill_sails') as Entity | null,
        wheel = root.findByName('windmill_wheel') as Entity | null;
    const beam = root.findByName('SQ_scale_beam') as Entity | null;
    const pans = ['west', 'east'].map((k) => root.findByName('SQ_scale_pan_' + k) as Entity | null);
    const catchArm = group(root, 'Scale catch', -63.1, 1.13, 3.93);
    catchArm.enabled = !mill;
    make(catchArm, 'hinge', 'sphere', iron, 0, 0, 0, 0.14, 0.14, 0.14);
    make(catchArm, 'handle', 'box', brass, 0, 0.15, 0, 0.075, 0.38, 0.07);
    const fruit = group(root, 'Apples ready for sale', -62.1, 0.95, 4.2);
    if (!mill)
        for (let i = 0; i < 7; i++)
            make(
                fruit,
                'apple',
                'sphere',
                i % 2 ? '#bf4639' : '#c76931',
                (i % 4) * 0.14,
                Math.floor(i / 4) * 0.13,
                0,
                0.17,
                0.16,
                0.17,
            );
    const customer = group(root, 'Market basket', -63.3, 0.96, 4.14);
    make(customer, 'basket', 'box', '#aa7945', 0, 0.08, 0, 0.41, 0.17, 0.3);
    const sold = make(root, 'Sold apple', 'sphere', '#c55834', 0, 0, 0, 0.16, 0.16, 0.16);
    const paid = make(root, 'Coin', 'cylinder', brass, 0, 0, 0, 0.11, 0.026, 0.11);
    customer.enabled = sold.enabled = paid.enabled = !mill;
    // The spring art owns the reveal pivots. Reserve one fork and one root depth for this repair.
    const tree = root.findByName('AWST_YoungSpring') as Entity | null;
    const roots = tree?.findByName('AWST_RootDepth_002') as Entity | undefined;
    const growth = tree?.findByName('AWST_Branch_001') as Entity | undefined;
    let dynamic = group(root, 'Work in hand'),
        carried = group(player.root, 'Carried piece');
    let panLoads: Entity[] = [],
        tilt = 0,
        wantedTilt = 0,
        finishing = false,
        showTime = 0,
        helplevel = 'world';
    const anchors = new Map<string, Entity>();
    let slideStick: Entity | null = null,
        collar: Entity | null = null,
        shown: Entity[] = [],
        raised: Entity | null = null;
    let guideTarget: Entity | null = null,
        secondTarget: Entity | null = null;
    let demoBase = 0,
        demoLift = 0,
        lampRow: Entity[] = [];
    let focus = new Vec3(),
        cameraAt = new Vec3(),
        aim = new Vec3(),
        lastAt: Stop = mill ? 'rack' : 'scale';
    // A critically damped follow keeps velocity continuous when a child puts something down.
    const eyeVelocity = new Vec3(),
        lookVelocity = new Vec3();
    function follow(current: Vec3, velocity: Vec3, destination: Vec3, dt: number, snap: boolean) {
        if (snap) {
            current.copy(destination);
            velocity.set(0, 0, 0);
            return;
        }
        const frequency = 5.0,
            decay = Math.exp(-frequency * dt);
        for (const axis of ['x', 'y', 'z'] as const) {
            const offset = current[axis] - destination[axis],
                slope = velocity[axis] + frequency * offset;
            current[axis] = destination[axis] + (offset + slope * dt) * decay;
            velocity[axis] = (velocity[axis] - frequency * slope * dt) * decay;
        }
    }
    const node = (key: string, e: Entity) => {
        anchors.set(key, e);
        return e;
    };
    const spotHeight = (at: Stop) => (at === 'brake' ? 15 : floor(stops[at][0], stops[at][1]));
    function dot(parent: Entity, key: string, x: number, y: number, z: number) {
        return node(key, group(parent, key, x, y, z));
    }
    function stick(parent: Entity, length: number, ring: number) {
        make(parent, 'plain oak', 'box', '#e3bb7b', length / 2, 0, 0, length, 0.048, 0.06);
        collar = make(parent, 'sliding collar', 'box', sea, ring, 0, 0, 0.076, 0.1, 0.093);
    }
    function draw(game: Morning) {
        const s = game.hands(),
            snap = game.state(),
            p = snap.round?.problem ?? s.finalProblem;
        dynamic.destroy();
        carried.destroy();
        panLoads.forEach((e) => e.destroy());
        panLoads = [];
        anchors.clear();
        dynamic = group(root, 'Work in hand');
        carried = group(player.root, 'Carried piece', 0.23, 0.78, 0.21);
        const completedEnding = finishing && s.phase === 'done';
        showTime = completedEnding ? Math.max(7, showTime) : 0;
        shown = [];
        raised = slideStick = collar = null;
        lampRow = [];
        lastAt = s.at;
        helplevel = snap.help;
        guideTarget = secondTarget = null;
        finishing =
            s.phase === 'done' ||
            (s.phase === 'answer' &&
                !!s.last?.correct &&
                (p?.mode === 'gauge' || snap.round?.template === 'both-sides'));
        fruit.enabled = !mill && finishing;
        if (growth && roots) {
            growth.enabled = roots.enabled = finishing;
            const amount = finishing ? 1 : 0;
            roots.setLocalScale(amount, amount, amount);
        }
        if (finishing && mill)
            for (const { hand, rest, turn } of clockHands) {
                hand.setLocalRotation(rest);
                hand.rotateLocal(0, turn, 0);
            }
        wantedTilt = 0;
        slate.enabled = !mill || p?.mode === 'gauge' || s.phase === 'done';
        if (p?.kind === 'balance') chalk(p.left.join(' + ') + ' = ' + p.right.join(' + '), 'scale');
        if (!mill && s.last?.world.kind === 'pans' && s.last.correct)
            chalk(s.last.world.left + ' = ' + s.last.world.right, 'scale');
        if (mill && slate.enabled) chalk(finishing ? '4 + 3 = 7' : String(s.dial), 'brake');
        if (p?.kind === 'length' && (p.mode === 'order' || p.mode === 'stick' || p.mode === 'fit')) {
            const rack = board('rack', dynamic),
                laid = board('rail', dynamic);
            const bottoms = p.pieces.map((v) => v.start),
                low = Math.min(...bottoms);
            const isDemo = snap.round?.template === 'rack-show';
            // Show the two extremes in Mara's lesson. The two practice sets use all three.
            const example = isDemo ? [...p.pieces].sort((a, b) => a.length - b.length) : p.pieces;
            example.forEach((piece, i) => {
                const carriedPiece = s.hand?.kind === 'spare' && s.hand.id === piece.id;
                const slot = s.order.indexOf(piece.id);
                const trap = isDemo && i === 0 && s.phase !== 'answer' ? 3 : !s.aligned ? piece.start - low : 0;
                const x = (i - (example.length - 1) / 2) * 0.74,
                    y = 0.5;
                if (trap)
                    make(
                        slot < 0 ? rack : laid,
                        'stone',
                        'box',
                        '#8b9088',
                        slot < 0 ? x : (slot - 1) * 0.64,
                        y + (trap * BLOCK) / 2,
                        -0.68,
                        0.32,
                        trap * BLOCK,
                        0.29,
                    );
                if (s.hand?.kind === 'spares') {
                    const item = brace(carried, make, piece.length, piece.id);
                    item.setLocalPosition(i * 0.095, 0, 0);
                    item.setLocalEulerAngles(0, 0, -58);
                } else if (carriedPiece && !s.heldUp) {
                    const item = brace(carried, make, piece.length, piece.id);
                    item.setLocalEulerAngles(0, 0, -27);
                } else if (!carriedPiece) {
                    const item = brace(slot < 0 ? rack : laid, make, piece.length, piece.id);
                    item.setLocalPosition(slot < 0 ? x : (slot - 1) * 0.64, y + trap * BLOCK, -0.68);
                    dot(item, piece.id, 0, piece.length * BLOCK * 0.54, 0.08);
                    if (isDemo && i === 0) {
                        raised = item;
                        demoBase = y;
                        demoLift = trap * BLOCK;
                    }
                    if (s.last?.world.kind === 'rack' && !s.last.correct && slot >= 0)
                        make(
                            laid,
                            'tip witness',
                            'box',
                            cream,
                            (slot - 1) * 0.64,
                            y + piece.length * BLOCK,
                            -0.66,
                            0.39,
                            0.025,
                            0.08,
                        );
                }
            });
            if (p.mode === 'stick' && s.measured && s.at === 'rack') {
                const saved = group(rack, 'Carried measure', -1.08, 0.5, -0.4);
                saved.setLocalEulerAngles(0, 0, 90);
                stick(saved, (p.end - p.bolt + 2) * BLOCK, (s.collar - s.start) * BLOCK);
            }
            if (p.mode === 'stick' || p.mode === 'fit') {
                const at =
                    snap.round!.template === 'mound'
                        ? 'mound'
                        : snap.round!.template === 'flume'
                          ? 'flume'
                          : 'pier';
                const frame = board(at, dynamic),
                    width = (p.end - p.bolt) * BLOCK;
                const rig = group(frame, 'Bolt spacing', -width / 2, 1.03, -0.72);
                for (const x of [0, width]) {
                    make(rig, 'pier stone', 'box', '#787f79', x, -0.52, 0, 0.23, 1.03, 0.27);
                    make(rig, 'bolt', 'sphere', brass, x, 0, 0.15, 0.105, 0.105, 0.085);
                }
                dot(rig, 'bolts', 0, 0, 0.18);
                dot(rig, 'far-bolt', width, 0, 0.18);
                if (s.hand?.kind === 'stick' && (s.at === at || !s.measured)) {
                    if (s.at === at && !s.measured) {
                        slideStick = group(rig, 'Stick on bolts', (s.start - p.bolt) * BLOCK, 0, 0.2);
                        stick(slideStick, width + 0.6, (s.collar - s.start) * BLOCK);
                        dot(slideStick, 'stick-foot', 0, 0, 0.04);
                        dot(slideStick, 'ring', (s.collar - s.start) * BLOCK, 0, 0.05);
                    } else stick(carried, width + 0.6, (s.collar - s.start) * BLOCK);
                } else if (s.hand?.kind === 'stick') stick(carried, width + 0.6, (s.collar - s.start) * BLOCK);
                const attempt = s.last?.world;
                if (
                    s.phase === 'answer' &&
                    !s.last?.correct &&
                    attempt?.kind === 'brace' &&
                    attempt.start !== null &&
                    attempt.collar !== null &&
                    (attempt.start !== p.bolt || attempt.collar !== p.end)
                ) {
                    // Show the carried measurement below the held timber, in the exact
                    // position the child chose. Both bolt centres remain visible above it.
                    const comparison = group(
                        rig,
                        'Returned measure',
                        (attempt.start - p.bolt) * BLOCK,
                        -0.19,
                        0.23,
                    );
                    stick(comparison, width + 0.6, (attempt.collar - attempt.start) * BLOCK);
                    for (const end of [0, width])
                        make(rig, 'bolt centre line', 'box', cream, end, -0.115, 0.22, 0.018, 0.2, 0.014);
                }
                if (s.heldUp && s.hand?.kind === 'spare') {
                    const piece = p.pieces.find((v) => v.id === (s.hand as { id: string }).id)!;
                    const held = brace(rig, make, piece.length, piece.id);
                    held.setLocalPosition(0, 0, 0.185);
                    held.setLocalEulerAngles(
                        0,
                        0,
                        s.last?.world.kind === 'brace' && s.last.world.fit === 'too-short' ? -157 : -90,
                    );
                    if (s.last?.world.kind === 'brace' && s.last.world.fit === 'too-long')
                        make(rig, 'overhang', 'box', '#f6be5d', width + 0.1, 0.01, 0.24, 0.17, 0.06, 0.02);
                }
            }
        }
        if (p?.kind === 'balance' || (!mill && !p)) {
            const balance = p?.kind === 'balance' ? p : null;
            const result = s.last?.world.kind === 'pans' ? s.last.world : null;
            wantedTilt = result
                ? (result.down === 'left' ? 1 : result.down === 'right' ? -1 : 0) *
                  Math.min(21, 9 + result.notches * 2)
                : 0;
            const pile = board('weights', dynamic);
            stock.forEach((n, i) => {
                if (s.loads.includes(i) || (s.hand?.kind === 'weight' && s.hand.index === i)) return;
                const e = weight(pile, make, n, 'Weight ' + i);
                e.setLocalPosition(((i % 4) - 1.5) * 0.86, 0.516, -0.2 - Math.floor(i / 4) * 0.86);
                dot(e, 'weight-' + i, 0, n * 0.05 + 0.08, 0.012);
            });
            if (s.hand?.kind === 'weight') weight(carried, make, stock[s.hand.index], 'Weight in hand');
            if (s.hand?.kind === 'basket') {
                make(carried, 'return basket', 'box', wood, 0, 0, 0, 0.38, 0.18, 0.25);
                s.loads.forEach((index, k) =>
                    weight(carried, make, stock[index], 'Returned weights', true).setLocalPosition(
                        ((k % 2) - 0.5) * 0.13,
                        0.09,
                        0,
                    ),
                );
            }
            pans.forEach((pan, side) => {
                if (!pan || !balance) return;
                const tray = group(pan, 'Loose weights', 0, -0.5, 0.015);
                panLoads.push(tray);
                anchors.set(side ? 'right-pan' : 'left-pan', tray);
                const terms = side === 0 ? balance.left : balance.right;
                let k = 0;
                for (const term of terms) {
                    if (term === '?' && balance.mode === 'sack') {
                        make(tray, 'covered sack', 'sphere', '#b38a60', 0.01, 0.11, 0.03, 0.24, 0.23, 0.21);
                        make(tray, 'sack tie', 'sphere', sea, 0.01, 0.228, 0.03, 0.1, 0.04, 0.1);
                        continue;
                    }
                    const amounts =
                        term === '?' ? (s.hand?.kind === 'basket' ? [] : s.loads.map((i) => stock[i])) : [term];
                    for (const amount of amounts) {
                        if (balance.mode === 'show') {
                            for (let u = 0; u < amount; u++, k++) {
                                const e = weight(tray, make, 1, 'Bea’s weight', true);
                                e.setLocalScale(0.67, 1, 0.67);
                                e.setLocalPosition(
                                    ((k % 3) - 1) * 0.12,
                                    Math.floor(k / 6) * 0.057,
                                    ((Math.floor(k / 3) % 2) - 0.5) * 0.115,
                                );
                                if (side === 1) shown.push(e);
                            }
                        } else {
                            const e = weight(tray, make, amount, 'Pan weight', true);
                            e.setLocalPosition(
                                ((k % 2) - 0.5) * 0.154,
                                Math.floor(k / 4) * 0.12,
                                ((Math.floor(k / 2) % 2) - 0.5) * 0.13,
                            );
                            e.setLocalScale(0.78, 0.88, 0.78);
                            k++;
                        }
                    }
                }
            });
            if (!balance && !mill) wantedTilt = 0;
        }
        if (mill) {
            const fixed = ['pier', 'mound', 'flume'] as const;
            fixed.slice(0, snap.bracesFitted).forEach((spot, i) => {
                const mount = board(spot, dynamic);
                if (spot !== s.at || !s.heldUp) {
                    const entry = s.repairs?.[spot] ?? i + 4;
                    const timber = brace(mount, make, entry, 'Bolted repair');
                    timber.setLocalPosition((-entry * BLOCK) / 2, 1.03, -0.54);
                    timber.setLocalEulerAngles(0, 0, -90);
                }
            });

            const g = board('brake', dynamic),
                complete = snap.bracesFitted,
                on = (p?.mode === 'gauge' && s.last?.correct) || s.phase === 'done';
            for (let i = 0; i < 7; i++) {
                const x = (i - 3) * 0.24;
                make(g, 'brace socket', 'box', iron, x, 1.01, -0.61, 0.18, 0.44, 0.12);
                if (i < 4 + complete)
                    make(
                        g,
                        'installed brace',
                        'box',
                        i < 4 ? '#bd9453' : '#ce7858',
                        x,
                        1.02,
                        -0.53,
                        0.095,
                        0.37,
                        0.07,
                    );
                lampRow.push(
                    make(
                        g,
                        'lamp',
                        'sphere',
                        on || (s.last?.world.kind === 'gauge' && i < s.last.world.lamps)
                            ? i < 4
                                ? '#ffd25c'
                                : '#f0a06a'
                            : '#594b3a',
                        x,
                        1.37,
                        -0.59,
                        0.16,
                        0.16,
                        0.13,
                    ),
                );
            }
            const dial = make(g, 'gauge wheel', 'cylinder', iron, 0, 0.81, -0.35, 0.29, 0.08, 0.29);
            dial.setLocalEulerAngles(90, 0, 0);
            dot(g, 'dial', 0, 0.81, -0.297);
            const pointer = make(g, 'needle', 'box', cream, 0, 0.81, -0.297, 0.032, 0.23, 0.02);
            pointer.setLocalEulerAngles(0, 0, 130 - s.dial * 26);
            const lever = make(g, 'brake', 'box', brass, 0.89, 1.0, -0.42, 0.07, 0.63, 0.07);
            lever.setLocalEulerAngles(0, 0, finishing ? -50 : -12);
        }
        if (helplevel !== 'world' && p) {
            if (s.at === 'weights' || s.at === 'rack' || s.at === 'rail') {
                const face = board(s.at, dynamic);
                guideTarget = dot(face, 'near end', -0.6, 0.5, -0.47);
                secondTarget = dot(face, 'other end', 0.6, 0.5, -0.47);
            } else if (s.at === 'brake') {
                const face = board(s.at, dynamic);
                guideTarget = dot(face, 'old group', -0.7, 1.25, -0.53);
                secondTarget = dot(face, 'new group', 0.26, 1.25, -0.53);
            } else if (p.kind === 'balance') {
                const loadLeft = p.left.includes('?');
                guideTarget = anchors.get(loadLeft ? 'left-pan' : 'right-pan') ?? null;
                secondTarget = anchors.get(loadLeft ? 'right-pan' : 'left-pan') ?? null;
            } else {
                guideTarget = anchors.get('bolts') ?? null;
                secondTarget = anchors.get('far-bolt') ?? null;
            }
            if (['scaffold', 'steps', 'together'].includes(helplevel)) {
                const line = board(s.at, dynamic);
                if (p.mode === 'order')
                    make(line, 'Tassel’s starting line', 'box', cream, 0, 0.5, -0.49, 2.0, 0.025, 0.055);
                if (guideTarget) make(guideTarget, 'chalk mark', 'box', cream, 0, 0.08, 0.012, 0.25, 0.025, 0.035);
            }
        }
    }
    function pose(x: number, y: number, z: number, yaw: number, stride: number, moving: boolean, motion = 'run') {
        player.root.setPosition(x, y, z);
        player.root.setLocalEulerAngles(0, yaw, 0);
        const clip = moving ? motion : 'idle';
        if (clip !== playing) {
            body.anim!.baseLayer!.transition(clip, 0.14);
            playing = clip;
        }
        carried.setPosition(palm.getPosition());
        friend.setPosition(x + 0.5, y + 0.025 + (moving ? Math.abs(Math.sin(stride)) * 0.05 : 0), z + 0.15);
    }
    function frame(dt: number, time: number, s: Morning, travel: boolean, snap = false) {
        const h = s.hands(),
            pos = player.root.getPosition();
        showTime += dt;
        guide.mouth.setLocalScale(
            0.1,
            h.phase === 'show' ? 0.026 + 0.019 * Math.abs(Math.sin(time * 9)) : 0.022,
            0.022,
        );
        if (raised && h.phase === 'show') {
            const t = Math.min(1, Math.max(0, (showTime - 0.65) / 1.4));
            raised.setLocalPosition(-0.37 + t * 0.12, demoBase + demoLift * (1 - t), -0.68 + t * 0.32);
        }
        if (shown.length)
            shown.forEach(
                (e, i) =>
                    (e.enabled =
                        h.phase !== 'plan' &&
                        (h.phase !== 'show' || showTime > (i < 3 ? 0.35 + i * 0.17 : 1.55 + (i - 3) * 0.17))),
            );
        if (h.phase === 'show' && showTime > 3.5) s.completeShow();
        const step = Math.min(1, 1 - Math.exp(-5 * dt));
        tilt += (wantedTilt - tilt) * step;
        const released = h.phase === 'answer' || h.phase === 'done';
        catchArm.setLocalEulerAngles(0, 0, released ? -46 * Math.min(1, showTime * 3) : 0);
        if (released && !travel && showTime < 1.4) {
            const p = friend.getPosition(),
                goal = mill ? anchors.get('far-bolt')?.getPosition() : catchArm.getPosition();
            if (goal) {
                const blend = Math.min(1, showTime * 2.2);
                friend.setPosition(
                    p.x + (goal.x - p.x) * blend,
                    p.y + (goal.y - p.y) * blend + 0.14 * Math.sin(blend * Math.PI),
                    p.z + (goal.z + 0.1 - p.z) * blend,
                );
            }
        }
        if (beam) beam.setLocalEulerAngles(0, 0, tilt);
        pans.forEach((e) => e?.setLocalEulerAngles(0, 0, -tilt));
        if (sails) sails.setLocalEulerAngles(0, 0, finishing ? -45 - time * 28 : -45 + Math.sin(time * 2.3) * 1.6);
        if (wheel) wheel.setLocalEulerAngles(finishing ? time * 34 : Math.sin(time * 2.3) * 2, 0, 0);
        if (!mill) {
            const t = finishing ? Math.min(1, showTime / 1.3) : 0;
            sold.setPosition(-62.66 - 0.64 * t, 1.14 + 0.26 * Math.sin(t * Math.PI), 3.97 + 0.17 * t);
            paid.setPosition(-63.3 + 0.55 * t, 1.07 + 0.17 * Math.sin(t * Math.PI), 4.14 - 0.16 * t);
        }
        if (finishing && growth) {
            const g = 0.1 + 0.9 * Math.min(1, showTime / 2);
            growth.setLocalScale(g, g, g);
        }
        const indication = helplevel !== 'world';
        const [x, z] = stops[lastAt],
            y = spotHeight(lastAt);
        const baseY = h.at === 'scale' ? 1.2 : h.at === 'weights' ? 0.72 : 1;
        const fx = travel ? pos.x : x,
            fz = travel ? pos.z : z - (h.at === 'scale' ? 1.45 : 0.64),
            fy = travel ? pos.y + 0.88 : y + baseY;
        const d = travel
            ? mill
                ? 4.9
                : 4.0
            : lastAt === 'scale'
              ? 2.95
              : lastAt === 'weights'
                ? 4.65
                : lastAt === 'brake'
                  ? 2.35
                  : 3.8;
        // Stay outside the scaffold on the west path and outside the wheel on the east path.
        // Looking through the trestle on the walk back would hide the carried length.
        const side = Math.max(-1, Math.min(1, (pos.x + 85.7) / 4));
        const cameraX = travel ? (mill ? side * 5.4 : 0.2) : lastAt === 'scale' ? -0.19 : 0.34;
        focus.set(fx, fy, fz);
        const target = new Vec3(fx + cameraX, fy + (travel ? (mill ? 3.2 : 1.55) : 1.08), fz + d);
        follow(cameraAt, eyeVelocity, target, dt, snap);
        follow(aim, lookVelocity, focus, dt, snap);
        if (mill) {
            // Keep the camera and its sightline above the steep mound in both directions.
            // The deck also overhangs the hillside, so use the actual terrain, not player height.
            for (let n = 1; n <= 8; n++) {
                const t = n / 8;
                const sx = aim.x + (cameraAt.x - aim.x) * t;
                const sz = aim.z + (cameraAt.z - aim.z) * t;
                const minimum = floor(sx, sz) + 0.14 + 0.27 * t;
                const sightHeight = aim.y + (cameraAt.y - aim.y) * t;
                if (sightHeight < minimum) {
                    cameraAt.y += (minimum - sightHeight) / t;
                    eyeVelocity.y = Math.max(0, eyeVelocity.y);
                }
            }
        }
        cam.setPosition(cameraAt);
        cam.lookAt(aim);
        cam.camera!.fov = 47;
        if (mill && finishing && tree && roots && growth && showTime > 1.15) {
            if (showTime < 3.1) {
                cam.setPosition(-72, 23, -28);
                cam.lookAt(-86, 20, -48);
            } else if (showTime < 5.2) {
                cam.setPosition(-82.6, 22.7, 20.5);
                cam.lookAt(-84.75, 22.1, 8.75);
                for (const bell of clockBells) bell.setLocalEulerAngles(0, 0, Math.sin(showTime * 9.67) * 19);
            } else {
                const t = tree.getPosition();
                cam.setPosition(t.x + 4.8, t.y + 2.8, t.z + 5.4);
                cam.lookAt(t.x, t.y + 2.3, t.z);
                const grow = Math.min(1, (showTime - 5.2) / 1.1);
                growth.setLocalScale(0.05 + 0.95 * grow, 0.05 + 0.95 * grow, 0.05 + 0.95 * grow);
                roots.setLocalScale(grow, grow, grow);
            }
        }
        const guideX = indication ? fx - 0.56 + 0.37 * Math.sin(time * 1.5) : pos.x - 0.53;
        const indicated =
            helplevel === 'together' && Math.floor(time * 1.4) % 2 ? (secondTarget ?? guideTarget) : guideTarget;
        if (indication && indicated && !travel) {
            const v = indicated.getPosition();
            tassel.place([v.x - 0.25, v.y + 0.22, v.z + 0.15]);
            tassel.pointTail([v.x, v.y, v.z]);
            tassel.lookAt([v.x, v.y, v.z]);
        } else {
            tassel.releaseTail();
            tassel.place([guideX, pos.y + 1.42 + 0.035 * Math.sin(time * 2), pos.z - 0.1]);
            tassel.lookAt([fx, fy, fz]);
        }
        tassel.update(Math.min(0.12, dt));
    }
    function screen(e: Entity) {
        const p = cam.camera!.worldToScreen(e.getPosition()),
            canvas = app.graphicsDevice.canvas as HTMLCanvasElement;
        // PlayCanvas projects into CSS pixels using the device clientRect.
        const rect = canvas.getBoundingClientRect();
        return { x: p.x + rect.left, y: p.y + rect.top };
    }
    function close() {
        sky.hide();
        root.destroy();
        lettering.destroy();
        texture.destroy();
    }
    return { draw, pose, frame, screen, anchors, floor, close, tilt: () => tilt };
}
