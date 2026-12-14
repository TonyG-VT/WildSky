// Spot 1: Dock (arrival run-and-jump + week-later 2 m stick reading & plank choices)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-way-in.
// Gap: 1.40 m open x = 19.30..20.70, z = 12..14, deck top y = 0.00 (wayIn.glb already carries these lips).
// NO Gearling. NO jump help. Pier barrel stays on pier at (26.2624, 1.027, 13.0421).

const LOST_PANELS = [
    // Two unmarked heavy panels: 2.00 along z x 0.70 along x x 0.05 thick, hanging at y = -0.60
    { id: 'panel.west', kind: 'box', pos: [19.65, -0.625, 13.0], size: [0.68, 0.05, 1.98], colour: '#7f5939' },
    { id: 'panel.east', kind: 'box', pos: [20.35, -0.625, 13.0], size: [0.68, 0.05, 1.98], colour: '#785334' },
    // Pier root collars under hanging panels
    { id: 'root.w.n', kind: 'cylinder', pos: [19.65, -1.60, 12.25], size: [0.11, 2.0, 0.11], colour: '#533b27' },
    { id: 'root.w.s', kind: 'cylinder', pos: [19.65, -1.60, 13.75], size: [0.11, 2.0, 0.11], colour: '#533b27' },
    { id: 'root.e.n', kind: 'cylinder', pos: [20.35, -1.60, 12.25], size: [0.11, 2.0, 0.11], colour: '#533b27' },
    { id: 'root.e.s', kind: 'cylinder', pos: [20.35, -1.60, 13.75], size: [0.11, 2.0, 0.11], colour: '#533b27' },
    // Pier barrel stays on pier (unproved hopper return: NOT moved to town side)
    { id: 'pier.barrel', kind: 'cylinder', pos: [26.2624, 1.027 + 0.36, 13.0421], size: [0.56, 0.72, 0.56], colour: '#7b5230' },
];

export default {
    folder: '01-dock',
    title: '01 · Dock (Arrival Gap & Week-Later Stick)',
    worldPieces: ['island', 'wayIn'],
    mood: 'day',
    asks: [
        {
            id: '01-arrival-jump',
            title: 'Arrival · Run and jump the 1.40 m gap (no Gearling, no jump help)',
            beat: 'Arrival at dock. Boy runs from east boardwalk (x 22.00..20.70) and jumps 1.40 m open gap (x 19.30..20.70, z 12..14). No Gearling, no jump help.',
            caption: 'Run and jump across the 1.40 m gap on your own.',
            camLabel: 'Cam 1: Arrival',
            boy: { pos: [21.05, 0.0, 13.0], yaw: -90, pose: 'run-ready' },
            props: [...LOST_PANELS],
            gearlings: [],
            extras: [{ id: 'tassel', kind: 'tassel', pos: [18.95, 1.05, 12.65], yaw: 85 }],
            camera: { eye: [22.85, 4.45, 16.45], aim: [19.80, 0.05, 12.90], vfov: 38 },
            targets: [
                { id: 'gap.east-lip', label: 'East takeoff lip (x=20.70)', bounds: { min: [20.66, -0.02, 12.15], max: [20.82, 0.05, 12.60] }, owner: 'boy', reach: false },
                { id: 'gap.west-lip', label: 'West landing lip (x=19.30)', bounds: { min: [19.18, -0.02, 12.75], max: [19.34, 0.05, 13.25] }, owner: 'boy', reach: false },
                { id: 'lost.panels', label: 'Two 70 cm lost panels below (y=-0.60)', bounds: { min: [19.55, -0.64, 12.30], max: [20.15, -0.58, 12.95] }, reach: false },
            ],
        },
        {
            id: '02-week-later-stick',
            title: 'Week later · Align bare 2.00 m stick start with near lip (Picture 14)',
            beat: 'Returning to dock alone with Tassel. Boy crouches at west boards (x=18.96), aligning bare zero end of notched 2 m stick at x=19.30; 7th notch hits far lip x=20.70, 3 intervals overhang to x=21.30. No crew, no numerals, no jump help.',
            caption: 'Line the bare start of the stick up with the near lip and count the notches.',
            camLabel: 'Cam 2: Stick',
            boy: { pos: [18.98, 0.0, 13.48], yaw: 132, pose: 'hold-stick' },
            props: [
                ...LOST_PANELS,
                // 2.00 m stick aligned at near lip x=19.30..21.30, z=12.98, 10 unnumbered end notches
                { id: 'stick.2m', kind: 'stick', pos: [19.30, 0.005, 12.98], yaw: 0, notched: true, length: 2.00 },
                // Chalk piece beside boy's hand
                { id: 'chalk', kind: 'cylinder', pos: [19.14, 0.36, 13.24], size: [0.018, 0.09, 0.018], colour: '#f4f2eb', rot: [0, 0, 72] },
            ],
            gearlings: [],
            extras: [{ id: 'tassel', kind: 'tassel', pos: [19.15, 1.25, 12.15], yaw: 145 }],
            camera: { eye: [17.15, 3.65, 14.95], aim: [20.15, -0.08, 12.95], vfov: 38 },
            targets: [
                { id: 'stick.zero', label: 'Bare stick zero end (x=19.30)', bounds: { min: [19.26, 0.0, 12.92], max: [19.44, 0.06, 13.06] }, owner: 'boy', touchPoint: [19.30, 0.03, 12.98], reachKind: 'grip', checkOcclusion: false },
                { id: 'stick.notch7', label: '7th end notch at far lip (x=20.70)', bounds: { min: [20.64, 0.0, 12.92], max: [20.76, 0.06, 13.06] }, owner: 'boy', reach: false },
                { id: 'stick.end10', label: '10th end notch (x=21.30, 3 beyond)', bounds: { min: [21.22, 0.0, 12.92], max: [21.34, 0.06, 13.06] }, owner: 'boy', reach: false },
            ],
        },
        {
            id: '03-week-later-planks',
            title: 'Week later · Three 0.80 m plank choices laid clear of the walk on west landing',
            beat: 'After chalking 7, boy inspects the three 0.80 m wide plank choices (1.40, 1.60, 1.00 m — labels 7, 8, 5 revealed after chalk) laid flat with 0.95 m spacing on the west gravel landing clear of posts, walls and gap.',
            caption: 'Pick the plank that matches your chalk mark.',
            camLabel: 'Cam 3: Planks',
            boy: { pos: [18.30, 0.0, 13.68], yaw: -78, pose: 'step-work' },
            props: [
                ...LOST_PANELS,
                // Three 0.80 m wide x 0.05 m thick plank choices cleanly on west gravel landing (x=16.25..17.85, completely clear of fence post at x=18.1!)
                { id: 'plank.support.a', kind: 'box', pos: [16.80, 0.05, 12.78], size: [0.10, 0.10, 0.82], colour: '#5e4026' },
                { id: 'plank.support.b', kind: 'box', pos: [17.50, 0.05, 12.78], size: [0.10, 0.10, 0.82], colour: '#5e4026' },
                { id: 'plank.choice.8', kind: 'box', pos: [17.05, 0.055, 11.78], size: [1.60, 0.05, 0.80], colour: '#a8723e' },
                { id: 'plank.choice.7', kind: 'box', pos: [17.15, 0.13, 12.78], size: [1.40, 0.05, 0.80], colour: '#bd8750' },
                { id: 'plank.choice.5', kind: 'box', pos: [17.25, 0.055, 13.78], size: [1.00, 0.05, 0.80], colour: '#c9965e' },
            ],
            gearlings: [],
            extras: [{ id: 'tassel', kind: 'tassel', pos: [18.85, 1.15, 12.22], yaw: -115 }],
            camera: { eye: [14.20, 3.85, 12.82], aim: [18.15, 0.05, 12.88], vfov: 44 },
            targets: [
                { id: 'plank.choice.8', label: 'Plank 8 (1.60 x 0.80 m)', bounds: { min: [16.50, 0.03, 11.55], max: [17.60, 0.08, 12.00] }, touchPoint: [17.75, 0.08, 12.00], reachKind: 'grip' },
                { id: 'plank.choice.7', label: 'Plank 7 (1.40 x 0.80 m)', bounds: { min: [16.65, 0.10, 12.55], max: [17.65, 0.16, 13.00] }, touchPoint: [17.85, 0.155, 12.90], reachKind: 'grip' },
                { id: 'plank.choice.5', label: 'Plank 5 (1.00 x 0.80 m)', bounds: { min: [16.85, 0.03, 13.55], max: [17.65, 0.08, 14.00] }, touchPoint: [17.75, 0.08, 13.70], reachKind: 'grip' },
                { id: 'gap.open', label: '1.40 m gap ahead', bounds: { min: [19.55, -0.04, 12.40], max: [20.45, 0.04, 12.95] }, reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '02-week-later-stick',
        center: [21.0, 0.0, 13.2],
        halfHeight: 4.5,
        y: 26,
        zones: [
            { x0: 19.30, z0: 12.0, x1: 20.70, z1: 14.0, fill: 'rgba(239,68,68,0.18)', stroke: '#ef4444', dash: '6,4' },
            { x0: 25.50, z0: 13.30, x1: 26.30, z1: 14.10, fill: 'rgba(250,204,21,0.16)', stroke: '#facc15', dash: '5,4' },
        ],
        boys: [
            { pos: [21.05, 0, 13.0], yaw: -90, leftShoulder: [21.05, 0.85, 13.0935], rightShoulder: [21.05, 0.85, 12.9065], label: 'Arrival takeoff' },
            { pos: [18.98, 0, 13.48], yaw: 132, leftShoulder: [19.04, 0.56, 13.42], rightShoulder: [18.92, 0.56, 13.54], label: 'Week-later stick' },
        ],
        labels: [
            { pos: [20.0, 12.3], dx: -16, dy: -96, text: 'Open gap 1.40 m (x 19.30..20.70)\n2 lost panels 200x70 cm at y=-0.60', colour: '#f87171' },
            { pos: [21.05, 13.0], dx: 42, dy: -66, text: 'Boy arrival run & jump\nNo Gearling · No jump help', colour: '#facc15' },
            { pos: [18.98, 13.48], dx: 18, dy: 96, text: 'Boy week-later stick (crouch)\nx=18.98, bare end at 19.30', colour: '#4ade80' },
            { pos: [20.30, 12.98], dx: 44, dy: 42, text: '2.00 m notched stick\n19.30..21.30 (7th at 20.70)', colour: '#fde047' },
            { pos: [17.15, 12.78], dx: -44, dy: 112, text: 'Plank choices (0.80 m wide)\n1.60 / 1.40 / 1.00 m on gravel', colour: '#60a5fa' },
            { pos: [14.70, 13.0], dx: -18, dy: -62, text: '3 crate steps\n0.6 / 1.2 / 1.8 m', colour: '#cbd5e1' },
            { pos: [26.26, 13.04], dx: -16, dy: -66, text: 'Pier barrel stays on pier\n(26.26, 13.04) y=1.027', colour: '#fb923c' },
            { pos: [25.90, 13.70], dx: -14, dy: 64, text: 'After-miss retry frame\n0.60 m (x 25.5..26.3)', colour: '#facc15' },
        ],
    },
};
