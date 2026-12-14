// Spot 5: Water wheel, next morning (wind-driven basket, separate locked flour wheel,
//         three private string measures 85, 95, 80 cm hidden until all three are in, NO helper at choices)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-windmill-v2 (mill.glb).
// Water wheel / flour wheel sits on the east side of the mill: c = (-80.90, 15.30, -47.50), hilltop y = 12.00 m.
// Work deck beside the locked flour wheel at x = -79.20..-76.40, y = 12.00 m, z = -47.20..-44.20.
// NO Gearling helper at any choice!

const GROUND_Y = 12.00;
const BENCH_Y = GROUND_Y + 0.72; // 72 cm tall bench -> string & bars right at easy reach!

const WHEEL_PROPS = [
    // Wind-driven basket arrival dock (north of wheel pier on dry bank, open wooden slat cage, NO tractor!)
    { id: 'wind.basket.post', kind: 'box', pos: [-78.80, GROUND_Y + 1.45, -48.20], size: [0.16, 2.90, 0.16], colour: '#6b472a' },
    { id: 'wind.basket.arm', kind: 'box', pos: [-78.25, GROUND_Y + 2.75, -48.20], size: [1.25, 0.12, 0.12], colour: '#7d5432' },
    { id: 'wind.basket.rope', kind: 'cylinder', pos: [-77.75, GROUND_Y + 1.95, -48.20], size: [0.025, 1.55, 0.025], colour: '#d8c298' },
    { id: 'wind.basket.floor', kind: 'box', pos: [-77.75, GROUND_Y + 0.08, -48.20], size: [0.80, 0.08, 1.15], colour: '#754d2d' },
    ...[-0.37, 0.37].flatMap((dx, i) => [-0.54, 0.54].map((dz, j) => ({
        id: `wind.basket.p.${i}.${j}`, kind: 'box', pos: [-77.75 + dx, GROUND_Y + 0.62, -48.20 + dz], size: [0.06, 1.06, 0.06], colour: '#8b5e38',
    }))),
    { id: 'wind.basket.rail.n', kind: 'box', pos: [-77.75, GROUND_Y + 1.08, -48.74], size: [0.80, 0.06, 0.06], colour: '#9b6a41' },
    { id: 'wind.basket.rail.s', kind: 'box', pos: [-77.75, GROUND_Y + 1.08, -47.66], size: [0.80, 0.06, 0.06], colour: '#9b6a41' },
    { id: 'wind.basket.rail.w', kind: 'box', pos: [-78.12, GROUND_Y + 1.08, -48.20], size: [0.06, 0.06, 1.14], colour: '#9b6a41' },
    { id: 'wind.basket.rail.e', kind: 'box', pos: [-77.38, GROUND_Y + 1.08, -48.20], size: [0.06, 0.06, 1.14], colour: '#9b6a41' },
    // Separate flour-wheel lock lever beside wheel pier (locked while boy measures)
    { id: 'wheel.lock.post', kind: 'box', pos: [-79.25, GROUND_Y + 0.44, -46.85], size: [0.14, 0.88, 0.14], colour: '#5e4026' },
    { id: 'wheel.lock.lever', kind: 'box', pos: [-79.25, GROUND_Y + 0.94, -46.85], size: [0.05, 0.24, 0.05], rot: [0, 0, -25], colour: '#b84c35' },
    // Three private string-measure frames on DRY south-east meadow terrace (z = -44.70..-43.70, clear of water!)
    // Frame 1 (85 cm taut): z = -44.70, x = -78.10..-77.25
    { id: 'bay.1.rail', kind: 'box', pos: [-77.68, BENCH_Y - 0.03, -44.70], size: [1.20, 0.06, 0.22], colour: '#7a5230' },
    { id: 'bay.1.bolt.a', kind: 'cylinder', pos: [-78.10, BENCH_Y + 0.04, -44.70], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.1.bolt.b', kind: 'cylinder', pos: [-77.25, BENCH_Y + 0.04, -44.70], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.1.string', kind: 'box', pos: [-77.675, BENCH_Y + 0.06, -44.70], size: [0.85, 0.012, 0.012], colour: '#f4ecdc' },
    // Frame 2 (95 cm, slack string!): z = -44.20, x = -78.15..-77.20
    { id: 'bay.2.rail', kind: 'box', pos: [-77.68, BENCH_Y - 0.03, -44.20], size: [1.20, 0.06, 0.22], colour: '#7a5230' },
    { id: 'bay.2.bolt.a', kind: 'cylinder', pos: [-78.15, BENCH_Y + 0.04, -44.20], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.2.bolt.b', kind: 'cylinder', pos: [-77.20, BENCH_Y + 0.04, -44.20], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.2.string.a', kind: 'box', pos: [-77.91, BENCH_Y + 0.055, -44.14], size: [0.50, 0.012, 0.012], rot: [0, -14, 0], colour: '#f4ecdc' },
    { id: 'bay.2.string.b', kind: 'box', pos: [-77.44, BENCH_Y + 0.055, -44.14], size: [0.50, 0.012, 0.012], rot: [0, 14, 0], colour: '#f4ecdc' },
    // Frame 3 (80 cm, far bolt under cloth!): z = -43.70, x = -78.08..-77.28
    { id: 'bay.3.rail', kind: 'box', pos: [-77.68, BENCH_Y - 0.03, -43.70], size: [1.20, 0.06, 0.22], colour: '#7a5230' },
    { id: 'bay.3.bolt.a', kind: 'cylinder', pos: [-78.08, BENCH_Y + 0.04, -43.70], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.3.bolt.b', kind: 'cylinder', pos: [-77.28, BENCH_Y + 0.04, -43.70], size: [0.045, 0.08, 0.045], colour: '#3e454f', metalness: 0.6 },
    { id: 'bay.3.cloth', kind: 'box', pos: [-77.28, BENCH_Y + 0.08, -43.70], size: [0.28, 0.05, 0.24], colour: '#4e677a' },
    // Bench base under the three measure frames (dry ground!)
    { id: 'measure.bench.base', kind: 'box', pos: [-77.68, GROUND_Y + 0.34, -44.20], size: [1.24, 0.68, 1.28], colour: '#664328' },
    // Six-bar unlabelled choice rack east of bench on DRY ground (75-100 cm by 5 cm, common alignment stop on left/west, NO numerals)
    { id: 'choice.rack.base', kind: 'box', pos: [-76.00, GROUND_Y + 0.34, -44.20], size: [1.22, 0.68, 0.86], colour: '#754d2d' },
    { id: 'choice.rack.stop', kind: 'box', pos: [-76.58, BENCH_Y + 0.03, -44.20], size: [0.05, 0.08, 0.84], colour: '#c99b49', metalness: 0.5 },
    ...[0.75, 0.95, 0.85, 1.00, 0.80, 0.90].map((len, i) => ({
        id: `choice.bar.${i + 1}`,
        kind: 'box',
        pos: [-76.55 + len / 2, BENCH_Y + 0.025, -44.53 + i * 0.13],
        size: [len, 0.05, 0.065],
        colour: i % 2 ? '#c79862' : '#b7854f',
    })),
    // Private-hold box on DRY ground east-north of choice rack (stores the 3 chosen pieces hidden until all 3 are in)
    { id: 'private.hold.box', kind: 'box', pos: [-75.05, GROUND_Y + 0.38, -45.25], size: [1.20, 0.76, 0.42], colour: '#55463a' },
    { id: 'private.hold.lid', kind: 'box', pos: [-75.05, GROUND_Y + 0.78, -45.25], size: [1.24, 0.05, 0.46], colour: '#465d70' },
];

export default {
    folder: '05-water-wheel',
    title: '05 · Water Wheel, Next Morning (Three Private String Measures, No Helper)',
    worldPieces: ['island', 'mill', 'water'],
    mood: 'morning',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-wind-basket-and-flour-wheel',
            title: 'Next morning · Wind-driven basket, locked separate flour wheel, and solo work benches',
            beat: 'Morning arrival by wind-driven basket. Separate flour wheel is locked. Three private string measures (85, 95 slack, 80 cloth-covered) and six-bar unlabelled choice rack sit on the dry bank beside it. No Gearling helper at the choices.',
            caption: 'Lock the flour wheel and measure all three gaps with your string before any fit is revealed.',
            camLabel: 'Cam 1: Wheel & Basket',
            boy: { pos: [-76.92, GROUND_Y, -43.18], yaw: -165, pose: 'step-work' },
            props: WHEEL_PROPS,
            gearlings: [],
            extras: [],
            camera: { eye: [-71.60, GROUND_Y + 4.35, -39.15], aim: [-77.45, GROUND_Y + 1.15, -45.25], vfov: 44 },
            targets: [
                { id: 'wind.basket.floor', label: 'Wind-driven basket stop', reach: false },
                { id: 'wheel.lock.lever', label: 'Flour wheel lock lever', touchPoint: [-79.25, GROUND_Y + 0.94, -46.85], reachKind: 'grip' },
                { id: 'measure.bench.base', label: 'Three string-measure bays (85/95/80 cm)', bounds: { min: [-78.25, BENCH_Y - 0.10, -44.80], max: [-77.15, BENCH_Y + 0.12, -43.65] }, touchPoint: [-77.28, BENCH_Y + 0.08, -43.70], reachKind: 'grip' },
                { id: 'choice.rack.base', label: 'Six unlabelled bars (75–100 cm)', bounds: { min: [-76.55, BENCH_Y - 0.10, -44.60], max: [-75.45, BENCH_Y + 0.10, -43.80] }, touchPoint: [-76.40, BENCH_Y + 0.04, -43.88], reachKind: 'grip' },
                { id: 'private.hold.lid', label: 'Covered private-hold box (hidden until all 3 in)', reach: false },
            ],
        },
        {
            id: '02-private-string-choices',
            title: 'Private measures · Boy aligns string and picks from six unlabelled bars (no helper)',
            beat: 'Close view of the boy alone matching his string against the 3 bays (85 taut, 95 slack, 80 bolt under cloth) and six unlabelled choices (5 cm steps). Answers, fits, sounds and looks stay hidden until all three are saved. No helper.',
            caption: 'Measure with the string, lift the cloth yourself, and pick one bar for each gap.',
            camLabel: 'Cam 2: String & Rack',
            boy: { pos: [-76.82, GROUND_Y, -43.40], yaw: 145, pose: 'reach-left' },
            props: WHEEL_PROPS,
            gearlings: [],
            extras: [],
            camera: { eye: [-74.75, GROUND_Y + 3.05, -40.85], aim: [-76.65, BENCH_Y + 0.05, -44.35], vfov: 44 },
            targets: [
                { id: 'bay.1.string', label: 'Bay 1 string (85 cm, hidden)', touchPoint: [-77.68, BENCH_Y + 0.06, -44.70], reachKind: 'grip' },
                { id: 'bay.2.string.a', label: 'Bay 2 slack string (95 cm, hidden)', touchPoint: [-77.68, BENCH_Y + 0.06, -44.20], reachKind: 'grip' },
                { id: 'bay.3.cloth', label: 'Bay 3 cloth over far bolt (80 cm, boy lifts)', touchPoint: [-77.28, BENCH_Y + 0.08, -43.70], reachKind: 'grip', checkOcclusion: false },
                { id: 'choice.rack.6bars', label: 'Six unlabelled bars (75–100 cm by 5 cm)', bounds: { min: [-76.55, BENCH_Y, -44.58], max: [-75.55, BENCH_Y + 0.08, -43.84] }, touchPoint: [-76.40, BENCH_Y + 0.04, -43.88], reachKind: 'grip' },
                { id: 'private.hold.lid', label: 'Private-hold box (hidden until all 3 in)', reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '01-wind-basket-and-flour-wheel',
        center: [-77.8, GROUND_Y, -45.6],
        halfHeight: 4.3,
        y: 28,
        zones: [
            { x0: -78.30, z0: -44.84, x1: -77.06, z1: -43.56, fill: 'rgba(250,204,21,0.16)', stroke: '#facc15', dash: '6,4' },
            { x0: -76.62, z0: -44.64, x1: -75.38, z1: -43.76, fill: 'rgba(96,165,250,0.16)', stroke: '#60a5fa', dash: '6,4' },
        ],
        boys: [
            { pos: [-76.82, GROUND_Y, -43.40], yaw: 145, leftShoulder: [-76.90, 12.85, -43.35], rightShoulder: [-76.74, 12.85, -43.45], label: 'String & choice stand' },
        ],
        labels: [
            { pos: [-80.50, -47.50], dx: -26, dy: -36, text: 'Separate flour wheel\n(locked during measures)', colour: '#cbd5e1' },
            { pos: [-77.75, -48.20], dx: 24, dy: -40, text: 'Wind-driven basket stop\n(no tractor here)', colour: '#a78bfa' },
            { pos: [-79.25, -46.85], dx: -24, dy: 44, text: 'Wheel lock lever\n(-79.25, -46.85)', colour: '#f87171' },
            { pos: [-77.68, -44.20], dx: -30, dy: 68, text: '3 private string bays\n85 taut · 95 slack · 80 cloth', colour: '#fde047' },
            { pos: [-76.00, -44.20], dx: 28, dy: 52, text: '6 unlabelled bars (5 cm step)\n75–100 / 90–115 / 60–85 cm\nNO helper at choices', colour: '#60a5fa' },
            { pos: [-75.05, -45.25], dx: 24, dy: -32, text: 'Private-hold box\nHidden until all 3 saved', colour: '#94a3b8' },
        ],
    },
};
