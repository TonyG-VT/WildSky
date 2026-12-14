// Spot 7: Bea's stall (under-counter catch + drawer + 32 marked weights, Rusty at latch, boy pulling;
//         morning stiff hoop for open sack, claw OUT of scene; NO rover, NO lift at pans)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-square-v16 (square.glb).
// Bea's stall: x = -65.45..-62.55, z = -0.93..+0.60, ground cobbles y = 0.03 m, awning y = 1.80..3.06 m.
// Weights: 3 each of 1, 2, 3, 4 (12 pcs) + 20 ones (20 pcs) = 32 marked discs, 4 cm dia on 4.5 cm centres
//          (8 x 4 grid = 35.5 x 17.5 cm on a 60 x 35 cm counterbalanced drawer shelf).
// Note: aw-bea-weight-large/small@1.0.0 are unnumbered -> NOT this stock; drawer needs new marked weights.
// Scale pans: 44 cm outer rims with 40 cm equal level suspended inserts.
// Morning: stiff brass hoop (23 x 18.5 cm outer holding 22 x 17.5 cm open sack) beside fixed 2 opposite 9.

const GROUND_Y = 0.03;
const COUNTER_Y = 0.80;
const DRAWER_Y = 0.62;
const STALL_X = -64.00;
const STALL_FRONT_Z = 0.60;

// Build the 32 marked weight discs (4 cm dia, 4.5 cm centres, 8x4 grid = 35.5 x 17.5 cm) inside the 60x35 cm drawer
// Equal mass layers: 1 = 1.4 cm, 2 = 2.8 cm, 3 = 4.2 cm, 4 = 5.6 cm. Equally lit, zero highlighted choice!
function buildMarkedDrawerWeights(cx, floorY, cz) {
    // 20 ones + 3x1 + 3x2 + 3x3 + 3x4 = 32 discs (4 rows x 8 cols on 4.5 cm centres)
    const vals = [
        1, 1, 1, 1, 1, 1, 1, 1,
        1, 1, 1, 1, 1, 1, 1, 1,
        1, 1, 1, 1, 1, 1, 1, 2,
        2, 2, 3, 3, 3, 4, 4, 4,
    ];
    const out = [];
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 8; c++) {
            const v = vals[r * 8 + c];
            const h = 0.014 * v;
            const wx = cx - 0.1575 + c * 0.045;
            const wz = cz - 0.0675 + r * 0.045;
            out.push({
                id: `weight.disc.${r}.${c}`,
                kind: 'cylinder',
                pos: [wx, floorY + h / 2, wz],
                size: [0.040, h, 0.040],
                colour: '#b88940',
                metalness: 0.45,
            });
            // Top numeral cap facing flat upward (+Y) on each 4 cm brass weight disc
            out.push({
                id: `weight.cap.${r}.${c}`,
                kind: 'box',
                pos: [wx, floorY + h + 0.002, wz],
                size: [0.034, 0.004, 0.034],
                text: String(v),
                bg: '#2b2520',
                fg: '#f7f1e1',
                border: '#c99b49',
                circle: true,
            });
        }
    }
    return out;
}

// Counter balance scale (44 cm rims, 40 cm suspended level inserts) seated on Bea's stall front counter
function buildCounterScale({ cx = STALL_X, baseY = COUNTER_Y, cz = STALL_FRONT_Z - 0.14, leftLoad = '5', rightMode = 'empty' } = {}) {
    const out = [
        // Scale sits directly on Bea's real built stall counter (SQ_bea_stall_wood_stall, y = 0.80 m, z <= 0.60) — no z-fighting slab!
        // Central balance pillar & equal-arm beam (beam spans 96 cm -> 48 cm arms for two 44 cm pans with 4 cm clearance)
        { id: 'scale.base', kind: 'box', pos: [cx, baseY + 0.03, cz], size: [0.24, 0.06, 0.20], colour: '#5a3d24' },
        { id: 'scale.post', kind: 'cylinder', pos: [cx, baseY + 0.34, cz], size: [0.045, 0.62, 0.045], colour: '#c99b49', metalness: 0.6 },
        { id: 'scale.beam', kind: 'box', pos: [cx, baseY + 0.63, cz], size: [1.02, 0.035, 0.035], colour: '#d4a64c', metalness: 0.65 },
        { id: 'scale.pointer', kind: 'cone', pos: [cx, baseY + 0.69, cz], size: [0.03, 0.09, 0.03], colour: '#d4a64c', metalness: 0.65 },
    ];
    // Two pans: west (left) at cx - 0.48, east (right) at cx + 0.48; 44 cm rim / 40 cm level insert at baseY + 0.24
    const panY = baseY + 0.24;
    for (const [side, px] of [['west', cx - 0.48], ['east', cx + 0.48]]) {
        out.push({ id: `scale.pan.${side}.rim`, kind: 'cylinder', pos: [px, panY, cz], size: [0.44, 0.025, 0.44], colour: '#c99b49', metalness: 0.55 });
        out.push({ id: `scale.pan.${side}.insert`, kind: 'cylinder', pos: [px, panY + 0.016, cz], size: [0.40, 0.012, 0.40], colour: '#e2d4b5' });
        for (const [ci, dx, dz] of [[0, -0.18, 0], [1, 0.18, 0], [2, 0, -0.18]]) {
            out.push({
                id: `scale.chain.${side}.${ci}`,
                kind: 'cylinder',
                pos: [px + dx * 0.5, panY + 0.195, cz + dz * 0.5],
                size: [0.008, 0.41, 0.008],
                rot: [dz * 115, 0, -dx * 115],
                colour: '#b88f3d',
                metalness: 0.55,
            });
        }
    }
    // Locked left pan weight (Bea's 5 on day 1, or 9 on morning sack beat)
    if (leftLoad) {
        const isNine = leftLoad === '9';
        const w = isNine ? 0.13 : 0.11;
        const h = isNine ? 0.14 : 0.11;
        out.push({
            id: 'scale.locked.weight',
            kind: 'box',
            pos: [cx - 0.48, panY + 0.022 + h / 2, cz],
            size: [w, h, w],
            colour: '#3d3732',
            metalness: 0.4,
        });
        out.push({
            id: 'scale.locked.label',
            kind: 'box',
            pos: [cx - 0.48, panY + 0.022 + h / 2, cz + w / 2 + 0.003],
            size: [w * 0.82, h * 0.78, 0.006],
            text: leftLoad,
            bg: '#2c2723',
            fg: '#f7f2e3',
            border: '#c99b49',
        });
    }
    // Right pan contents
    if (rightMode === 'picking') {
        // Boy has set a 4-disc on the right pan (still light against 5; choosing next piece)
        out.push({ id: 'pan.right.w4', kind: 'cylinder', pos: [cx + 0.44, panY + 0.050, cz], size: [0.040, 0.056, 0.040], colour: '#b88940', metalness: 0.45 });
        out.push({ id: 'pan.right.w4.cap', kind: 'box', pos: [cx + 0.44, panY + 0.080, cz], size: [0.030, 0.003, 0.030], rot: [-90, 0, 0], text: '4', bg: '#2b2520', fg: '#f7f1e1', border: '#c99b49', circle: true });
    } else if (rightMode === 'stiff_hoop') {
        // Morning scene: stiff hoop (23 x 18.5 cm outer holding 22 x 17.5 cm open sack) beside fixed 2 (fits in 27.5 x 18.5 cm inside 40 cm insert!)
        out.push({ id: 'morning.stiff.hoop', kind: 'stiff_hoop', pos: [cx + 0.44, panY + 0.022, cz], yaw: 0 });
        out.push({ id: 'morning.fixed.2', kind: 'box', pos: [cx + 0.60, panY + 0.022 + 0.032, cz], size: [0.044, 0.064, 0.044], colour: '#3d3732', metalness: 0.4 });
        out.push({ id: 'morning.fixed.2.label', kind: 'box', pos: [cx + 0.60, panY + 0.022 + 0.032, cz + 0.024], size: [0.038, 0.048, 0.004], text: '2', bg: '#2c2723', fg: '#f7f2e3', border: '#c99b49' });
        // Sealed mystery sack waiting aside on counter (neutral shape, zero tell; aw-bea-covered-sack stand-in)
        out.push({ id: 'morning.mystery.sack', kind: 'cylinder', pos: [cx + 0.90, baseY + 0.095, cz + 0.16], size: [0.16, 0.19, 0.16], colour: '#a88c63' });
        out.push({ id: 'morning.mystery.tie', kind: 'cylinder', pos: [cx + 0.90, baseY + 0.195, cz + 0.16], size: [0.07, 0.03, 0.07], colour: '#755331' });
    }
    return out;
}

// Counterbalanced pull-out drawer (60 x 35 cm usable shelf inside wooden drawer frame on self-supporting guides)
function buildPullOutDrawer({ cx = STALL_X - 0.08, floorY = DRAWER_Y, cz = STALL_FRONT_Z + 0.34, includeMudLatch = false } = {}) {
    const out = [
        // Drawer shelf (60 x 35 cm clear inside) + low rim walls + brass pull handles + side steel guides
        { id: 'drawer.shelf', kind: 'box', pos: [cx, floorY - 0.015, cz], size: [0.64, 0.03, 0.39], colour: '#825735' },
        { id: 'drawer.front', kind: 'box', pos: [cx, floorY + 0.035, cz + 0.19], size: [0.66, 0.10, 0.025], colour: '#6e4729' },
        { id: 'drawer.side.w', kind: 'box', pos: [cx - 0.315, floorY + 0.035, cz], size: [0.025, 0.10, 0.38], colour: '#6e4729' },
        { id: 'drawer.side.e', kind: 'box', pos: [cx + 0.315, floorY + 0.035, cz], size: [0.025, 0.10, 0.38], colour: '#6e4729' },
        { id: 'drawer.handle', kind: 'box', pos: [cx, floorY + 0.035, cz + 0.215], size: [0.14, 0.022, 0.025], colour: '#d3a44a', metalness: 0.6 },
        { id: 'drawer.guide.w', kind: 'box', pos: [cx - 0.335, floorY + 0.02, cz - 0.12], size: [0.018, 0.032, 0.56], colour: '#6c7480', metalness: 0.6 },
        { id: 'drawer.guide.e', kind: 'box', pos: [cx + 0.335, floorY + 0.02, cz - 0.12], size: [0.018, 0.032, 0.56], colour: '#6c7480', metalness: 0.6 },
        ...buildMarkedDrawerWeights(cx, floorY, cz),
    ];
    if (includeMudLatch) {
        // Under-counter jammed catch at ground level beside Bea's real east stall leg (x = -62.62, z = 0.65)
        out.push({ id: 'under.catch.bracket', kind: 'box', pos: [STALL_X + 1.38, GROUND_Y + 0.07, STALL_FRONT_Z + 0.06], size: [0.14, 0.14, 0.12], colour: '#464d56', metalness: 0.55 });
        out.push({ id: 'under.catch.mud', kind: 'sphere', pos: [STALL_X + 1.42, GROUND_Y + 0.05, STALL_FRONT_Z + 0.14], size: [0.22, 0.10, 0.20], colour: '#5c432c' });
    }
    return out;
}

export default {
    folder: '07-bea-stall',
    title: '07 · Bea\'s Stall (Under-Counter Catch, 32 Marked Weights & Morning Stiff Hoop)',
    worldPieces: ['island', 'square', 'houses'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-drawer-rusty-pull',
            title: 'First market · Rusty pries under-counter latch while boy pulls drawer of 32 weights (Picture 12)',
            beat: 'At Bea\'s striped stall. Rusty levers the muddy under-counter catch at ground level beside the east stall leg while the boy pulls the counterbalanced 60x35 cm drawer revealing all 32 marked weights (3x{1,2,3,4} + 20 ones, 4 cm discs on 4.5 cm centres). Bea\'s locked pan holds 5; right pan empty. NO rover, NO lift.',
            caption: 'Pull the drawer together while Rusty frees the muddy catch below.',
            camLabel: 'Cam 1: Drawer & Rusty (Pic 12)',
            boy: { pos: [-64.62, GROUND_Y, 1.24], yaw: 142, pose: 'pull-drawer' },
            props: [
                ...buildCounterScale({ leftLoad: '5', rightMode: 'empty' }),
                ...buildPullOutDrawer({ includeMudLatch: true }),
            ],
            gearlings: [
                // Rusty (passed digger) at ground level beside Bea's real east stall leg prying muddy catch
                { id: 'rusty.latch', slug: 'digger', pos: [-62.08, GROUND_Y, 0.88], yaw: -118, folded: false },
            ],
            extras: [],
            // Camera stays strictly NORTH of the square's standalone scale at z=3.74 so nothing crosses foreground!
            camera: { eye: [-63.48, 1.78, 3.22], aim: [-63.48, 0.56, 0.78], vfov: 49 },
            targets: [
                { id: 'scale.locked.weight', label: 'Bea locked pan (5)', reach: false },
                { id: 'scale.pan.east.insert', label: 'Open right pan (empty)', reach: false },
                { id: 'drawer.shelf', label: 'Counterbalanced drawer (32 marked weights, 60x35 cm)', touchPoint: [STALL_X - 0.08, DRAWER_Y + 0.035, STALL_FRONT_Z + 0.55], reachKind: 'grip' },
                { id: 'under.catch.mud', label: 'Under-counter muddy catch (Rusty only)', owner: 'digger', touchPoint: [STALL_X + 1.40, GROUND_Y + 0.06, STALL_FRONT_Z + 0.10] },
                { id: 'rusty.latch', label: 'Rusty prying latch at ground level', pos: [-62.08, 0.31, 0.88], size: [0.71, 0.57, 0.36], owner: 'digger', reach: false },
            ],
        },
        {
            id: '02-weighing-closeup',
            title: 'Weighing · Boy picks marked discs by hand from open drawer onto free pan (Rusty clear)',
            beat: 'Rusty has moved clear before the first weighing. Boy stands directly in front of the open 60x35 cm drawer choosing marked 4 cm discs by hand for the free pan against Bea\'s 5. All 32 weights equally lit, no highlighted choice, no rover, no lift.',
            caption: 'Pick weights from the drawer by hand until both pans balance.',
            camLabel: 'Cam 2: Weighing Close-up',
            boy: { pos: [-64.48, GROUND_Y, 1.32], yaw: 158, pose: 'reach-right' },
            props: [
                ...buildCounterScale({ leftLoad: '5', rightMode: 'picking' }),
                ...buildPullOutDrawer({ includeMudLatch: false }),
            ],
            gearlings: [],
            extras: [],
            camera: { eye: [-63.35, 1.72, 2.98], aim: [-63.98, 0.74, 0.78], vfov: 40 },
            targets: [
                { id: 'scale.locked.weight', label: 'Bea locked pan (5)', reach: false },
                { id: 'scale.pan.east.insert', label: 'Free right pan (40 cm insert)', touchPoint: [STALL_X + 0.48, COUNTER_Y + 0.28, STALL_FRONT_Z - 0.12], reachKind: 'grip' },
                { id: 'drawer.shelf', label: 'Open drawer of 32 marked 4 cm discs', touchPoint: [STALL_X - 0.08, DRAWER_Y + 0.04, STALL_FRONT_Z + 0.34], reachKind: 'grip' },
            ],
        },
        {
            id: '03-morning-stiff-hoop',
            title: 'Morning at Bea\'s · Stiff hoop open sack beside fixed 2 opposite 9 (claw out of scene)',
            beat: 'Next morning at Bea\'s stall. No Gearling on any pan and claw completely out of the scene. Left pan holds 9; right pan holds stiff brass hoop (23x18.5 cm) keeping the 22x17.5 cm sack mouth open beside fixed 2 (all fitting inside the 40 cm insert). Boy adds ones by hand. Neutral mystery sack waits aside.',
            caption: 'Add ones into the open sack by hand until the pans level.',
            camLabel: 'Cam 3: Morning Stiff Hoop',
            mood: 'morning',
            boy: { pos: [-63.05, GROUND_Y, 1.24], yaw: -148, pose: 'reach-left' },
            props: [
                ...buildCounterScale({ leftLoad: '9', rightMode: 'stiff_hoop' }),
                ...buildPullOutDrawer({ includeMudLatch: false }),
            ],
            gearlings: [],
            extras: [],
            camera: { eye: [-64.08, 1.66, 3.05], aim: [-63.78, 0.80, 0.70], vfov: 41 },
            targets: [
                { id: 'scale.locked.weight', label: 'Fixed 9 on left pan', reach: false },
                { id: 'morning.stiff.hoop', label: 'Stiff hoop open sack (23x18.5 cm) + fixed 2', touchPoint: [STALL_X + 0.44, COUNTER_Y + 0.42, STALL_FRONT_Z - 0.12], reachKind: 'grip' },
                { id: 'drawer.shelf', label: 'Drawer of marked weights (ones added by hand)', touchPoint: [STALL_X - 0.08, DRAWER_Y + 0.04, STALL_FRONT_Z + 0.34], reachKind: 'grip' },
                { id: 'morning.mystery.sack', label: 'Sealed mystery sack (neutral, no tell)', reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '01-drawer-rusty-pull',
        center: [-63.85, GROUND_Y, 1.25],
        halfHeight: 3.0,
        y: 22,
        clipAboveY: 1.75, // clip striped awning above y=1.75 m so counter scale, drawer, and Rusty read cleanly!
        zones: [
            { x0: -64.43, z0: 0.84, x1: -63.77, z1: 1.24, fill: 'rgba(250,204,21,0.18)', stroke: '#facc15', dash: '5,3' },
            { x0: -63.15, z0: 0.78, x1: -62.75, z1: 1.18, fill: 'rgba(251,146,60,0.20)', stroke: '#fb923c', dash: '5,3' },
        ],
        boys: [
            { pos: [-64.62, GROUND_Y, 1.38], yaw: 140, leftShoulder: [-64.69, 0.88, 1.44], rightShoulder: [-64.55, 0.88, 1.32], label: 'Drawer pull' },
            { pos: [-63.10, GROUND_Y, 1.38], yaw: -155, leftShoulder: [-63.18, 0.88, 1.34], rightShoulder: [-63.02, 0.88, 1.42], label: 'Morning sack' },
        ],
        labels: [
            { pos: [-64.00, 0.52], dx: 0, dy: -66, text: 'Counter balance scale (44 cm rims / 40 cm inserts)\nLocked 5 or 9 · Morning stiff hoop (23x18.5 cm) · NO Gearling on pans', colour: '#fde047' },
            { pos: [-64.10, 1.04], dx: -44, dy: 64, text: 'Pull-out drawer (60x35 cm shelf)\n32 marked 4 cm discs on 4.5 cm centres\n(3x{1,2,3,4} + 20 ones)', colour: '#60a5fa' },
            { pos: [-62.95, 0.96], dx: 36, dy: -36, text: 'Under-counter catch (ground)\nRusty pries here · NOT 4.08 m away', colour: '#fb923c' },
            { pos: [-62.38, 1.15], dx: 36, dy: 42, text: 'Rusty clears before first weighing\nNO rover · NO lift · NO morning claw', colour: '#f87171' },
        ],
    },
};
