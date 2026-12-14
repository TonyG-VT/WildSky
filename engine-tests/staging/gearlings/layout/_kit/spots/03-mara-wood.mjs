// Spot 3: Mara's wood (lower rack + crawler high post + tractor basket tread + cargo cage proposal
//         vs loading platform; upper 18 m landing shorter lift + grabber Pictures 10 and 06)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-windmill-v2 (mill.glb).
// Hilltop ground around scaffold foot: y = 12.00 m. Upper working landing: y = 18.00 m.
// Shorter lift: 84 x 50 cm deck at 59.73 cm above landing (y = 18.5973 m), head away from joint,
//   support feet down, grabbing 1st bolt at 103 cm (y = 19.03 m). NO tall single X, NO cable, NO height glow.
// Cargo cage: proposal clear floor 135 x 80 cm (NOT passed, does NOT replace loading platform).
// Loading platform: still holds 2.00 m stick and 2.40 m wrong cut.

const LOWER_Y = 12.00;
const UPPER_Y = 18.00;

// Lower hilltop wood rack, high post, tractor basket tread, cargo cage proposal, loading platform
const LOWER_PROPS = [
    // Wood rack at scaffold foot (x = -95.4, z = -48.0), 6 unlabelled bars 90..115 cm by 5 cm, common stop at north end
    { id: 'wood.rack.frame', kind: 'box', pos: [-95.55, LOWER_Y + 0.34, -48.0], size: [0.72, 0.68, 1.38], colour: '#754d2d' },
    { id: 'wood.rack.stop', kind: 'box', pos: [-95.55, LOWER_Y + 0.72, -48.66], size: [0.74, 0.08, 0.05], colour: '#c99b49', metalness: 0.5 },
    ...[0.90, 1.15, 0.95, 1.10, 1.00, 1.05].map((len, i) => ({
        id: `rack.bar.${i + 1}`,
        kind: 'box',
        pos: [-95.82 + i * 0.11, LOWER_Y + 0.715, -48.63 + len / 2],
        size: [0.065, 0.065, len],
        colour: i % 2 ? '#c79761' : '#ba8852',
    })),
    // Boy's measuring string laid along alignment stop beside rack
    { id: 'boy.string', kind: 'box', pos: [-95.18, LOWER_Y + 0.695, -48.13], size: [0.015, 0.015, 1.00], colour: '#f2ead9' },
    // High post beside scaffold (top lip at y = LOWER_Y + 2.35 = 14.35 m — far above boy's reach!)
    { id: 'high.post', kind: 'box', pos: [-94.15, LOWER_Y + 1.18, -46.85], size: [0.18, 2.36, 0.18], colour: '#664227' },
    { id: 'high.post.lip', kind: 'box', pos: [-94.15, LOWER_Y + 2.36, -46.85], size: [0.24, 0.06, 0.24], colour: '#c99b49', metalness: 0.55 },
    // Rope routed over high post lip down to cargo cage
    { id: 'hoist.rope', kind: 'cylinder', pos: [-94.15, LOWER_Y + 1.55, -46.45], size: [0.025, 1.65, 0.025], colour: '#d8c298' },
    // Crawler brass climbing hook catching high post lip
    { id: 'crawler.hook', kind: 'box', pos: [-94.20, LOWER_Y + 2.40, -46.85], size: [0.09, 0.04, 0.04], colour: '#e0b34c', metalness: 0.65 },
    // Tractor straight basket tread (1.10 x 0.58 m) with boy's travel lever beside it
    { id: 'basket.tread', kind: 'box', pos: [-94.15, LOWER_Y + 0.09, -49.15], size: [1.10, 0.18, 0.58], colour: '#3e3b38' },
    { id: 'basket.tread.rail', kind: 'box', pos: [-94.15, LOWER_Y + 0.185, -49.15], size: [1.12, 0.02, 0.60], colour: '#c99b49', metalness: 0.5 },
    { id: 'travel.control.post', kind: 'box', pos: [-94.80, LOWER_Y + 0.44, -48.72], size: [0.12, 0.88, 0.12], colour: '#6d482a' },
    { id: 'travel.control.lever', kind: 'cylinder', pos: [-94.80, LOWER_Y + 0.94, -48.72], size: [0.04, 0.14, 0.04], colour: '#d9a848', metalness: 0.6 },
    // Cargo cage PROPOSAL: clear floor 135 x 80 cm (outer 1.43 x 0.88 m), open ends for 125 cm distractor / folded crew
    { id: 'cargo.cage.floor', kind: 'box', pos: [-94.15, LOWER_Y + 0.05, -45.75], size: [0.80, 0.08, 1.35], colour: '#8f623d' },
    ...[-0.41, 0.41].flatMap((dx, i) => [-0.68, 0.68].map((dz, j) => ({
        id: `cargo.cage.post.${i}.${j}`, kind: 'box', pos: [-94.15 + dx, LOWER_Y + 0.62, -45.75 + dz], size: [0.05, 1.16, 0.05], colour: '#555c66', metalness: 0.4,
    }))),
    { id: 'cargo.cage.rail.w', kind: 'box', pos: [-94.56, LOWER_Y + 0.95, -45.75], size: [0.04, 0.05, 1.38], colour: '#555c66', metalness: 0.4 },
    { id: 'cargo.cage.rail.e', kind: 'box', pos: [-93.74, LOWER_Y + 0.95, -45.75], size: [0.04, 0.05, 1.38], colour: '#555c66', metalness: 0.4 },
    // Separate LOADING PLATFORM beside rack (NOT replaced by cargo cage!) — holds 2.00 m stick & 2.40 m wrong cut!
    { id: 'loading.platform', kind: 'box', pos: [-96.95, LOWER_Y + 0.25, -46.80], size: [1.10, 0.50, 2.75], colour: '#7f5737' },
    { id: 'platform.stick.2m', kind: 'stick', pos: [-97.25, LOWER_Y + 0.51, -45.75], yaw: 90, notched: false, length: 2.00 },
    { id: 'platform.wrong.240', kind: 'box', pos: [-96.75, LOWER_Y + 0.535, -46.80], size: [0.10, 0.07, 2.40], colour: '#b47a46' },
];

// Upper 18 m landing sail joint + bolts (two bolts at height 103 cm = y 19.03 m, spaced 95 cm or 100 cm)
// Positioned at z = -48.60 so the camera at z = -46.05 sits INSIDE the 18 m landing, completely clear of the south railing!
function upperJointProps({ gapLen = 1.00, braceLen = 1.00, swung = false }) {
    const b1 = [-91.65, UPPER_Y + 1.03, -48.60];
    const b2 = [-91.65 + gapLen, UPPER_Y + 1.03, -48.60];
    const out = [
        { id: 'sail.post.1', kind: 'box', pos: [b1[0], UPPER_Y + 0.90, b1[2] - 0.14], size: [0.14, 1.80, 0.14], colour: '#734a2b' },
        { id: 'sail.post.2', kind: 'box', pos: [b2[0], UPPER_Y + 0.90, b2[2] - 0.14], size: [0.14, 1.80, 0.14], colour: '#734a2b' },
        { id: 'sail.rib.top', kind: 'box', pos: [(b1[0] + b2[0]) / 2, UPPER_Y + 1.62, b1[2] - 0.16], size: [gapLen + 0.65, 0.12, 0.12], colour: '#855834' },
        { id: 'bolt.1', kind: 'cylinder', pos: [b1[0], b1[1], b1[2] - 0.04], size: [0.055, 0.12, 0.055], colour: '#3e454f', rot: [90, 0, 0], metalness: 0.6 },
        { id: 'bolt.2', kind: 'cylinder', pos: [b2[0], b2[1], b2[2] - 0.04], size: [0.055, 0.12, 0.055], colour: '#3e454f', rot: [90, 0, 0], metalness: 0.6 },
        { id: 'raise.post', kind: 'box', pos: [-93.15, UPPER_Y + 0.44, -48.60], size: [0.12, 0.88, 0.12], colour: '#6e492b' },
        { id: 'raise.button', kind: 'cylinder', pos: [-93.15, UPPER_Y + 0.90, -48.60], size: [0.08, 0.04, 0.08], colour: '#d8ab4c', metalness: 0.6 },
    ];

    if (!swung) {
        const angRad = (55 * Math.PI) / 180;
        const cx = b1[0] + (braceLen / 2) * Math.cos(angRad);
        const cy = b1[1] - (braceLen / 2) * Math.sin(angRad);
        out.push({
            id: 'wood.brace.100',
            kind: 'box',
            pos: [cx, cy, b1[2] + 0.02],
            size: [braceLen, 0.075, 0.065],
            rot: [0, 0, -55],
            colour: '#c89b63',
        });
    } else {
        out.push({
            id: 'wood.brace.90',
            kind: 'box',
            pos: [b1[0] + braceLen / 2, b1[1] - 0.02, b1[2] + 0.02],
            size: [braceLen, 0.075, 0.065],
            rot: [0, 0, -2.5],
            colour: '#c89b63',
        });
    }
    return out;
}

export default {
    folder: '03-mara-wood',
    title: '03 · Mara\'s Wood (Lower Rack, Crawler, Tractor & Upper Lift/Grabber)',
    worldPieces: ['island', 'mill'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-lower-rack-crawler-tractor',
            title: 'Lower rack · Crawler on high post, boy with string & rack, tractor on basket tread, cage proposal & platform',
            beat: 'Crawler hooks high post lip (2.36 m up) to route basket rope. Boy aligns string at wood rack (6 unlabelled lengths 90-115 cm). Tractor runs straight basket tread while boy controls travel. Proposed 135x80 cm cargo cage sits beside separate loading platform (2 m stick + 2.40 m wrong cut).',
            caption: 'Send the crawler up the high post, match your string at the rack, and send your wood up.',
            camLabel: 'Cam 1: Lower Rack',
            boy: { pos: [-95.02, LOWER_Y, -48.28], yaw: -75, pose: 'reach-right' },
            props: LOWER_PROPS,
            gearlings: [
                { id: 'crawler.high', slug: 'crawler', pos: [-94.40, LOWER_Y + 2.32, -46.85], yaw: 90, pitch: -28, folded: false },
                { id: 'tractor.tread', slug: 'tractor', pos: [-94.15, LOWER_Y + 0.19, -49.15], yaw: 90, folded: false },
            ],
            extras: [],
            camera: { eye: [-96.35, LOWER_Y + 5.05, -40.25], aim: [-95.45, LOWER_Y + 0.85, -47.35], vfov: 45 },
            targets: [
                { id: 'crawler.high', label: 'Crawler on high post (friend-only, 2.36 m up)', owner: 'crawler', touchPoint: [-94.15, LOWER_Y + 2.36, -46.85] },
                { id: 'wood.rack.frame', label: 'Wood rack (6 unlabelled bars)', touchPoint: [-95.25, LOWER_Y + 0.72, -48.30], reachKind: 'grip', checkOcclusion: false },
                { id: 'travel.control.lever', label: 'Basket travel control (boy)', touchPoint: [-94.80, LOWER_Y + 0.94, -48.72], reachKind: 'grip', checkOcclusion: false },
                { id: 'tractor.tread', label: 'Tractor on basket tread', owner: 'tractor', reach: false },
                { id: 'cargo.cage.floor', label: 'Cargo cage proposal (135x80 cm)', bounds: { min: [-94.45, LOWER_Y + 0.05, -46.25], max: [-93.85, LOWER_Y + 0.30, -45.25] }, reach: false },
                { id: 'loading.platform', label: 'Loading platform (2 m + 2.40 m)', bounds: { min: [-97.35, LOWER_Y + 0.45, -47.90], max: [-96.55, LOWER_Y + 0.60, -45.70] }, reach: false },
            ],
        },
        {
            id: '02-lift-hold-before-swing',
            title: 'Upper landing · Shorter lift holds grabber at bolt 1 before swing (Picture 10)',
            beat: 'Picture 10 freezes before the swing. Boy presses Raise once at the control post. Shorter cream lift (84x50 cm deck at 59.73 cm, double short X, feet down, head facing away from joint) holds red grabber steady at bolt 1 (103 cm) gripping the 100 cm brace. Space clear to bolt 2. No numerals.',
            caption: 'Press once to raise the grabber to the first bolt. It holds steady while you swing the wood.',
            camLabel: 'Cam 2: Lift Hold (Pic 10)',
            boy: { pos: [-93.45, UPPER_Y, -48.60], yaw: 90, pose: 'reach-right' },
            props: upperJointProps({ gapLen: 1.00, braceLen: 1.00, swung: false }),
            gearlings: [
                { id: 'lift.shorter', slug: 'lift', pos: [-92.22, UPPER_Y, -48.60], yaw: -90, deckY: 0.5973, folded: false },
                { id: 'grabber.on-deck', slug: 'grabber', pos: [-91.96, UPPER_Y + 0.5973, -48.60], yaw: 90, folded: false },
            ],
            extras: [],
            // Camera INSIDE the 18 m landing (z = -45.80, well north of south rail at -45.35!), completely unobstructed!
            camera: { eye: [-92.35, UPPER_Y + 1.15, -45.70], aim: [-92.00, UPPER_Y + 0.72, -48.60], vfov: 46 },
            targets: [
                { id: 'raise.button', label: 'Lift single-stop Raise control', touchPoint: [-93.15, UPPER_Y + 0.90, -48.60], reachKind: 'tap', checkOcclusion: false },
                { id: 'lift.shorter', label: 'Shorter lift (84x50 cm deck @ 59.73 cm)', owner: 'lift', reach: false },
                { id: 'grabber.on-deck', label: 'Grabber on deck (claw @ 103 cm)', owner: 'grabber', reach: false },
                { id: 'bolt.1', label: 'First bolt (103 cm)', owner: 'grabber', reach: false },
                { id: 'bolt.2', label: 'Second bolt (100 cm span)', reach: false },
                { id: 'wood.brace.100', label: '100 cm brace (before swing)', reach: false },
            ],
        },
        {
            id: '03-grabber-swing-short-gap',
            title: 'Upper landing · Boy swings 90 cm wood across 95 cm gap (Picture 06)',
            beat: 'Picture 06: Grabber on steady shorter lift holds near end at bolt 1. Boy stands beside bolt 2 swinging the free end of a 90 cm piece across a 95 cm span, revealing a real 5 cm gap to bolt 2. No numerals.',
            caption: 'Swing the free end to the second bolt. Check if the wood reaches.',
            camLabel: 'Cam 3: Swing Gap (Pic 06)',
            boy: { pos: [-90.42, UPPER_Y, -48.42], yaw: -70, pose: 'reach-left' },
            props: upperJointProps({ gapLen: 0.95, braceLen: 0.90, swung: true }),
            gearlings: [
                { id: 'lift.shorter', slug: 'lift', pos: [-92.22, UPPER_Y, -48.60], yaw: -90, deckY: 0.5973, folded: false },
                { id: 'grabber.on-deck', slug: 'grabber', pos: [-91.96, UPPER_Y + 0.5973, -48.60], yaw: 90, folded: false },
            ],
            extras: [],
            camera: { eye: [-91.20, UPPER_Y + 1.15, -45.95], aim: [-91.40, UPPER_Y + 0.80, -48.60], vfov: 45 },
            targets: [
                { id: 'grabber.on-deck', label: 'Grabber holding bolt 1', owner: 'grabber', reach: false },
                { id: 'bolt.1', label: 'First bolt (103 cm)', owner: 'grabber', reach: false },
                { id: 'wood.brace.90', label: '90 cm brace free end (boy swings)', touchPoint: [-90.75, UPPER_Y + 1.00, -48.58], reachKind: 'grip', checkOcclusion: false },
                { id: 'bolt.2', label: 'Second bolt (95 cm gap — 5 cm short)', touchPoint: [-90.70, UPPER_Y + 1.03, -48.60], reachKind: 'tap', checkOcclusion: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '01-lower-rack-crawler-tractor',
        center: [-94.2, LOWER_Y, -47.5],
        halfHeight: 4.0,
        y: 28,
        clipAboveY: 16.5, // clip upper 18 m deck so lower rack, tread, cage, and platform read cleanly
        zones: [
            { x0: -94.55, z0: -46.425, x1: -93.75, z1: -45.075, fill: 'rgba(250,204,21,0.18)', stroke: '#facc15', dash: '6,4' },
            { x0: -97.50, z0: -48.18, x1: -96.40, z1: -45.42, fill: 'rgba(96,165,250,0.16)', stroke: '#60a5fa', dash: '6,4' },
        ],
        boys: [
            { pos: [-94.88, LOWER_Y, -48.35], yaw: -75, leftShoulder: [-94.90, 12.85, -48.26], rightShoulder: [-94.86, 12.85, -48.44], label: 'Lower rack & lever' },
            { pos: [-93.45, UPPER_Y, -47.00], yaw: 90, leftShoulder: [-93.45, 18.85, -47.09], rightShoulder: [-93.45, 18.85, -46.91], label: 'Upper Raise (y=18m)' },
            { pos: [-90.52, UPPER_Y, -46.78], yaw: -68, leftShoulder: [-90.55, 18.85, -46.69], rightShoulder: [-90.49, 18.85, -46.87], label: 'Upper Swing (y=18m)' },
        ],
        labels: [
            { pos: [-95.55, -48.0], dx: -24, dy: -50, text: 'Wood rack + boy string\n6 unlabelled bars 90–115 cm', colour: '#fde047' },
            { pos: [-94.15, -49.15], dx: 22, dy: -40, text: 'Tractor on basket tread\nBoy lever at (-94.80,-48.72)', colour: '#c084fc' },
            { pos: [-94.15, -46.85], dx: 26, dy: -16, text: 'High post + Crawler hook\nLip at y=14.36 m (2.36 m up)', colour: '#4ade80' },
            { pos: [-94.15, -45.75], dx: 24, dy: 34, text: 'Cargo cage PROPOSAL\nClear floor 135x80 cm (not passed)', colour: '#facc15' },
            { pos: [-96.95, -46.80], dx: -18, dy: 52, text: 'Loading platform (kept!)\n2.00 m stick + 2.40 m wrong cut', colour: '#60a5fa' },
            { pos: [-92.22, -47.00], dx: 22, dy: -60, text: 'Upper landing (y=18 m):\nShorter lift 84x50 cm + Grabber', colour: '#f87171' },
            { pos: [-90.80, -47.00], dx: 20, dy: 40, text: 'Upper bolts 1 & 2 (y=19.03 m)\n95 / 100 cm span · Boy swings', colour: '#fb923c' },
        ],
    },
};
