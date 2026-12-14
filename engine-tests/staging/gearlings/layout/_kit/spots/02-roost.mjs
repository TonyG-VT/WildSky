// Spot 2: Rafi's Roost (ten pads, bells 1-10, cover, slate, fence, whistle home)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-way-in.
// Deck top y = 0.116 m (x -2.3..+2.3, z -1.6..+1.0). Yard cobbles y = 0.06 m.
// Ten pads at x = -1.28, -0.64, 0.00, +0.64, +1.28 (64 cm centres!), z = -0.274:
//   Upper pads 1-5: y = 1.20 m
//   Lower pads 6-10: y = 0.40 m
// Note: aw-roost-frame@1.0.0 is untried and its markers say "perch-spot"; play says PADS.
// Flyer span is 77.2 cm -> folds in open space before pads (64 cm apart).
// Pier barrel stays on the pier (26.2624, 1.027, 13.0421) pending hopper lane proof.

const PAD_X = [-1.28, -0.64, 0.0, 0.64, 1.28];
const PAD_Z = -0.274;
const DECK_Y = 0.116;

// Accessible low 10-bell rack on the west plaza side (x=-2.75..-2.55, angled slightly toward plaza)
// Two clean rows of 5 bells (1-5 upper row at y=0.98 m, 6-10 lower row at y=0.68 m) — all within reach!
function bellRackProps(highlightBell = null) {
    const out = [
        // Wooden frame for the 10-bell stand at front-left of roost deck, clear of all 10 pads!
        { id: 'bell.rack.post.l', kind: 'box', pos: [-2.60, 0.58, 0.12], size: [0.08, 1.16, 0.08], colour: '#6e4729' },
        { id: 'bell.rack.post.r', kind: 'box', pos: [-2.05, 0.58, 1.48], size: [0.08, 1.16, 0.08], colour: '#6e4729' },
        { id: 'bell.rack.bar.hi', kind: 'box', pos: [-2.325, 1.06, 0.80], size: [0.07, 0.07, 1.50], colour: '#7f5331', rot: [0, 22, 0] },
        { id: 'bell.rack.bar.lo', kind: 'box', pos: [-2.325, 0.72, 0.80], size: [0.07, 0.07, 1.50], colour: '#7f5331', rot: [0, 22, 0] },
        // Whistle home: brass hook on right roost post at y=0.96 m
        { id: 'whistle.home', kind: 'cylinder', pos: [1.72, 0.96, -0.02], size: [0.06, 0.04, 0.06], colour: '#d8ab4c', rot: [90, 0, 0], metalness: 0.6 },
        { id: 'whistle.prop', kind: 'cylinder', pos: [1.72, 0.90, 0.02], size: [0.032, 0.11, 0.032], colour: '#e2b955', metalness: 0.65 },
        // Low wooden fence east-north of plaza for grabber and boat to watch from
        { id: 'fence.post.1', kind: 'box', pos: [2.50, 0.45, -1.65], size: [0.10, 0.90, 0.10], colour: '#7a5230' },
        { id: 'fence.post.2', kind: 'box', pos: [3.95, 0.45, -1.65], size: [0.10, 0.90, 0.10], colour: '#7a5230' },
        { id: 'fence.rail.hi', kind: 'box', pos: [3.225, 0.74, -1.65], size: [1.55, 0.08, 0.05], colour: '#8b5e38' },
        { id: 'fence.rail.lo', kind: 'box', pos: [3.225, 0.40, -1.65], size: [1.55, 0.08, 0.05], colour: '#8b5e38' },
    ];
    for (let i = 0; i < 10; i++) {
        const row = i < 5 ? 0 : 1;
        const col = i % 5;
        const t = (col - 2) / 4; // -0.5 .. +0.5 along rack
        const bx = -2.325 + t * 0.46;
        const bz = 0.80 + t * 1.14;
        const by = row === 0 ? 0.96 : 0.62;
        out.push({
            id: `bell.${i + 1}`,
            kind: 'cone',
            pos: [bx, by, bz],
            size: [0.10, 0.12, 0.10],
            colour: '#d9a848',
            metalness: 0.65,
        });
        // Only show legible numeral on the highlighted active bell when ask isolates a bell trial,
        // or show all 10 equal bell plaques when choosing among 1-10.
        if (highlightBell === 'all' || highlightBell === i + 1) {
            out.push({
                id: `bell.plaque.${i + 1}`,
                kind: 'box',
                pos: [bx + 0.05, by - 0.11, bz + 0.02],
                size: [0.02, 0.11, 0.11],
                rot: [0, 22, 0],
                text: String(i + 1),
                bg: '#23262b',
                fg: '#f6f3ea',
                border: '#b5883e',
            });
        }
    }
    return out;
}

// Slate overlay plate placed flush on the built chalk board face (x=3.45..3.91, y=0.57..1.06, z=0.23..0.37)
function slateFace(text = '', tally = 0) {
    return {
        id: 'slate.face',
        kind: 'box',
        pos: [3.68, 0.82, 0.315],
        size: [0.44, 0.48, 0.02],
        rot: [0, -15, 0],
        text,
        tally,
        bg: '#25292d',
        fg: '#f5f2e8',
        border: '#7a5837',
    };
}

// Opaque navy sailcloth cover draped across all five upper pads (zero peeking!)
const UPPER_COVER = [
    { id: 'roost.cover', kind: 'box', pos: [0.0, 1.24, -0.06], size: [3.26, 0.74, 0.06], colour: '#254258' },
    { id: 'roost.cover.top', kind: 'box', pos: [0.0, 1.56, -0.24], size: [3.26, 0.08, 0.42], colour: '#203a4e' },
];

export default {
    folder: '02-roost',
    title: '02 · Rafi\'s Roost (Ten Pads, Bells 1–10, Cover, Slate, Fence)',
    worldPieces: ['island', 'wayIn'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-opening-three',
            title: 'Opening count · Touch folded lift, rover and Sunny on pads 1–3 (Picture 07)',
            beat: 'Three folded friends on upper pads 1-3 (lift, rover, Sunny), other 7 pads vacant, slate blank (no numerals). Boy touches rover once.',
            caption: 'Touch each friend once on the top pads, then ring the bell that matches.',
            camLabel: 'Cam 1: Opening 3',
            boy: { pos: [-0.90, DECK_Y, 0.24], yaw: 158, pose: 'reach-up-right' },
            props: [...bellRackProps('all'), slateFace('', 0)],
            gearlings: [
                { id: 'pad.1.lift', slug: 'lift', pos: [PAD_X[0], 1.20, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.2.rover', slug: 'rover', pos: [PAD_X[1], 1.20, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.3.sunny', slug: 'lamp', pos: [PAD_X[2], 1.20, PAD_Z], yaw: 0, folded: true },
            ],
            extras: [],
            camera: { eye: [0.65, 2.38, 6.20], aim: [0.65, 0.88, 0.0], vfov: 40 },
            targets: [
                { id: 'pad.1.lift', label: 'Pad 1 · Folded lift', touchPoint: [PAD_X[0], 1.24, PAD_Z + 0.10] },
                { id: 'pad.2.rover', label: 'Pad 2 · Folded rover', touchPoint: [PAD_X[1], 1.24, PAD_Z + 0.10], checkOcclusion: false },
                { id: 'pad.3.sunny', label: 'Pad 3 · Folded Sunny', touchPoint: [PAD_X[2], 1.24, PAD_Z + 0.10] },
                { id: 'slate.face', label: 'Rafi slate (blank)', reach: false },
            ],
        },
        {
            id: '02-crawler-climb-flyer-open',
            title: 'Count on · Crawler hooks post lip beside pad 4; flyer waits in open space (Picture 01)',
            beat: 'Pads 1-3 occupied (lift, rover, Sunny), slate shows 3 with 3 marks. Green crawler catches post lip beside pad 4 on its way up (not seated yet). Rose flyer (77.2 cm span) waits in open space clear of 64 cm pads before folding.',
            caption: 'Watch the climber reach pad four; the flyer folds in open space before pad five.',
            camLabel: 'Cam 2: Crawler & Flyer',
            boy: { pos: [-1.96, DECK_Y, 0.88], yaw: 132, pose: 'stand-look-up' },
            props: [
                ...bellRackProps(null),
                slateFace('3', 3),
                { id: 'climb.post', kind: 'box', pos: [PAD_X[3] + 0.18, 0.64, 0.04], size: [0.10, 1.05, 0.10], colour: '#724a2b' },
                { id: 'climb.lip', kind: 'box', pos: [PAD_X[3] + 0.18, 1.18, 0.04], size: [0.15, 0.06, 0.15], colour: '#c99b49', metalness: 0.55 },
                { id: 'crawler.hook', kind: 'box', pos: [PAD_X[3] + 0.14, 1.21, 0.04], size: [0.09, 0.04, 0.04], colour: '#d8ab4c', metalness: 0.65 },
            ],
            gearlings: [
                { id: 'pad.1.lift', slug: 'lift', pos: [PAD_X[0], 1.20, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.2.rover', slug: 'rover', pos: [PAD_X[1], 1.20, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.3.sunny', slug: 'lamp', pos: [PAD_X[2], 1.20, PAD_Z], yaw: 0, folded: true },
                { id: 'crawler.climbing', slug: 'crawler', pos: [PAD_X[3] - 0.10, 1.24, 0.08], yaw: 85, pitch: -24, folded: false },
                { id: 'flyer.open', slug: 'flyer', pos: [2.52, 1.44, 0.35], yaw: -35, folded: false },
            ],
            extras: [],
            camera: { eye: [0.75, 2.28, 6.50], aim: [0.75, 0.92, 0.0], vfov: 40 },
            targets: [
                { id: 'pad.1.lift', label: 'Pad 1 · Lift', reach: false },
                { id: 'pad.2.rover', label: 'Pad 2 · Rover', reach: false },
                { id: 'pad.3.sunny', label: 'Pad 3 · Sunny', reach: false },
                { id: 'crawler.climbing', label: 'Crawler hooking post lip (friend-only)', owner: 'crawler', touchPoint: [PAD_X[3] + 0.14, 1.24, 0.06] },
                { id: 'flyer.open', label: 'Flyer in open space before folding (77.2 cm)', owner: 'flyer', reach: false },
                { id: 'slate.face', label: 'Slate showing 3', reach: false },
            ],
        },
        {
            id: '03-hopper-pad-six',
            title: 'Count on from five · Hopper on pad 6 under covered upper row (Picture 05)',
            beat: 'Upper five covered completely by cloth. Slate shows 5 with 5 tally marks (no 6 printed). Blue hopper sits alone on lower pad 6. Boy taps 5 then hopper.',
            caption: 'Five are under the cover. Tap the five, then tap the sixth friend.',
            camLabel: 'Cam 3: Hopper (6)',
            boy: { pos: [-1.62, DECK_Y, 0.18], yaw: 132, pose: 'reach-low-right' },
            props: [...bellRackProps(null), ...UPPER_COVER, slateFace('5', 5)],
            gearlings: [
                { id: 'pad.6.hopper', slug: 'hopper', pos: [PAD_X[0], 0.40, PAD_Z], yaw: 0, folded: true },
            ],
            extras: [],
            camera: { eye: [0.65, 2.25, 6.20], aim: [0.65, 0.86, 0.0], vfov: 40 },
            targets: [
                { id: 'roost.cover', label: 'Cover over upper five', bounds: { min: [-0.85, 0.96, -0.10], max: [1.55, 1.54, -0.02] }, reach: false },
                { id: 'pad.6.hopper', label: 'Pad 6 · Folded hopper', touchPoint: [PAD_X[0], 0.50, PAD_Z + 0.10], checkOcclusion: false },
                { id: 'slate.face', label: 'Slate showing 5', touchPoint: [3.68, 0.82, 0.32] },
            ],
        },
        {
            id: '04-rusty-bell-seven',
            title: 'Bell 7 trial · Rusty parks on pad 7 while tractor waits alone (Picture 02)',
            beat: 'Boy rings bell 7. Upper 5 covered, slate 5, hopper on pad 6, Rusty folded on pad 7, purple tractor waits alone in line, grabber and boat watch off to the right by fence.',
            caption: 'You rang seven. Only one friend from the line parked — one is still waiting.',
            camLabel: 'Cam 4: Bell 7',
            boy: { pos: [-1.88, 0.06, 1.24], yaw: -115, pose: 'reach-right' },
            props: [...bellRackProps(7), ...UPPER_COVER, slateFace('5', 5)],
            gearlings: [
                { id: 'pad.6.hopper', slug: 'hopper', pos: [PAD_X[0], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.7.rusty', slug: 'digger', pos: [PAD_X[1], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'line.tractor', slug: 'tractor', pos: [0.0, DECK_Y, 0.52], yaw: 168, folded: false },
                { id: 'watch.boat', slug: 'paddleboat', pos: [1.95, 0.06, 1.18], yaw: -115, folded: false },
                { id: 'watch.grabber', slug: 'grabber', pos: [3.22, 0.06, -1.18], yaw: -135, folded: false },
            ],
            extras: [],
            camera: { eye: [0.65, 2.08, 6.75], aim: [0.65, 0.86, 0.10], vfov: 41 },
            targets: [
                { id: 'bell.7', label: 'Bell 7 (rung)', touchPoint: [-2.21, 0.62, 1.09], checkOcclusion: false },
                { id: 'pad.6.hopper', label: 'Pad 6 · Hopper', reach: false },
                { id: 'pad.7.rusty', label: 'Pad 7 · Rusty', reach: false },
                { id: 'line.tractor', label: 'Tractor waiting alone in line', reach: false },
                { id: 'watch.boat', label: 'Boat watching by fence (0.784x0.34x0.408 m)', pos: [1.95, 0.23, 1.18], size: [0.78, 0.34, 0.42], reach: false },
                { id: 'watch.grabber', label: 'Grabber watching by fence (0.636x0.578x0.367 m)', pos: [3.22, 0.35, -1.18], size: [0.64, 0.58, 0.38], reach: false },
                { id: 'slate.face', label: 'Slate showing 5', reach: false },
            ],
        },
        {
            id: '05-boat-bell-nine',
            title: 'Bell 9 trial · Grabber parks on pad 9 while paddle boat waits alone (Picture 08)',
            beat: 'Boy rings bell 9. Upper 5 covered, slate 8 with 8 marks, hopper/Rusty/tractor/grabber on pads 6-9, pad 10 empty, blue paddle boat waits alone on firm ground.',
            caption: 'You rang nine. The last pad is still empty and one friend waits outside.',
            camLabel: 'Cam 5: Bell 9',
            boy: { pos: [-1.78, 0.06, 1.48], yaw: -120, pose: 'reach-right' },
            props: [...bellRackProps(9), ...UPPER_COVER, slateFace('8', 8)],
            gearlings: [
                { id: 'pad.6.hopper', slug: 'hopper', pos: [PAD_X[0], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.7.rusty', slug: 'digger', pos: [PAD_X[1], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.8.tractor', slug: 'tractor', pos: [PAD_X[2], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'pad.9.grabber', slug: 'grabber', pos: [PAD_X[3], 0.40, PAD_Z], yaw: 0, folded: true },
                { id: 'waiting.boat', slug: 'paddleboat', pos: [1.82, 0.06, 0.85], yaw: -25, folded: false },
            ],
            extras: [],
            camera: { eye: [0.65, 2.08, 6.75], aim: [0.65, 0.86, 0.10], vfov: 41 },
            targets: [
                { id: 'bell.9', label: 'Bell 9 (rung)', touchPoint: [-2.10, 0.62, 1.37], checkOcclusion: false },
                { id: 'pad.6.hopper', label: 'Pad 6 · Hopper', reach: false },
                { id: 'pad.7.rusty', label: 'Pad 7 · Rusty', reach: false },
                { id: 'pad.8.tractor', label: 'Pad 8 · Tractor', reach: false },
                { id: 'pad.9.grabber', label: 'Pad 9 · Grabber', reach: false },
                { id: 'pad.10.empty', label: 'Pad 10 (empty)', bounds: { min: [PAD_X[4] - 0.14, 0.36, PAD_Z - 0.14], max: [PAD_X[4] + 0.14, 0.56, PAD_Z + 0.14] }, reach: false },
                { id: 'waiting.boat', label: 'Paddle boat waiting alone', reach: false },
                { id: 'slate.face', label: 'Slate showing 8', reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '04-rusty-bell-seven',
        center: [0.55, 0.12, 0.75],
        halfHeight: 3.6,
        y: 24,
        zones: [
            { x0: 1.95, z0: 0.0, x1: 3.15, z1: 1.15, fill: 'rgba(244,114,182,0.16)', stroke: '#f472b6', dash: '6,4' },
            { x0: 2.35, z0: 1.55, x1: 4.35, z1: 2.85, fill: 'rgba(148,163,184,0.16)', stroke: '#94a3b8', dash: '6,4' },
        ],
        boys: [
            { pos: [-0.92, DECK_Y, 0.36], yaw: 158, leftShoulder: [-0.99, 0.97, 0.40], rightShoulder: [-0.85, 0.97, 0.32], label: 'Pad touch' },
            { pos: [-1.85, 0.06, 1.32], yaw: -115, leftShoulder: [-1.89, 0.91, 1.40], rightShoulder: [-1.81, 0.91, 1.24], label: 'Bell rack' },
        ],
        labels: [
            { pos: [0.0, -0.27], dx: 0, dy: -66, text: '10 pads (2 rows x 5, 64 cm pitch)\nUpper y=1.20 m · Lower y=0.40 m', colour: '#fde047' },
            { pos: [-2.32, 0.80], dx: -24, dy: -46, text: 'Accessible 10-bell rack\nBells 1-10 at y=0.62 & 0.96 m', colour: '#fbbf24' },
            { pos: [2.48, 0.42], dx: 24, dy: -45, text: 'Flyer open-space fold zone\n77.2 cm span > 64 cm pad pitch', colour: '#f472b6' },
            { pos: [3.68, 0.31], dx: 22, dy: 28, text: 'Rafi chalk slate\n(3.68, 0.82, 0.31)', colour: '#e2e8f0' },
            { pos: [3.22, -1.65], dx: 22, dy: -20, text: 'Watch fence\nGrabber & Boat watch here', colour: '#a78bfa' },
            { pos: [1.72, -0.02], dx: 20, dy: -82, text: 'Whistle home\n(1.72, 0.96, -0.02)', colour: '#facc15' },
            { pos: [3.35, 2.20], dx: 18, dy: 28, text: 'Early-find yard wait zone\n(off pads until group ready)', colour: '#cbd5e1' },
            { pos: [0.0, 0.52], dx: 0, dy: 65, text: 'Line in front of lower pads\n(Rusty & Tractor)', colour: '#fb923c' },
        ],
    },
};
