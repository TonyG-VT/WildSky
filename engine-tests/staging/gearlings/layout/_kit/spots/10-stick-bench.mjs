// Spot 10: Stick bench (bare 2.00 m wooden blank on the wide spring bank beside the upper flume,
//          room for ten 20 cm faces in a straight line in ANY order — NO numbered positions, NO painted order,
//          NO notches before pull; plus fallback ask with ten plain 20 cm workshop blocks)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-windmill-v2 (mill.glb + island.glb).
// Placed on the wide flat spring bank west of the upper channel/flume: centre (-84.60, 19.20, -63.40).
// Note: aw-mara-measuring-stick@1.0.0 is the OLD 1.48 m sliding-collar stave — DO NOT USE.
// Picture 11 example order (left to right facing outward):
//   boat, crawler, lift, Rusty (digger), hopper, Sunny (lamp), flyer, rover, grabber, tractor.

const BANK_Y = 19.22;
const BENCH_X = -86.25;
const BENCH_Z = -63.10;
const BENCH_TOP_Y = BANK_Y + 0.68; // 68 cm tall broad bank bench (comfortable waist-height work for 1.25 m boy!)

// Broad wooden bank bench (2.40 m wide x 0.60 m deep x 0.68 m tall) + bare 2.00 m wooden blank along front edge
// Runs along X from BENCH_X - 1.00 to BENCH_X + 1.00 (2.00 m exact measuring span!)
function buildBenchAndBlank({ notched = false, plainBlocks = false } = {}) {
    const out = [
        // Gentle warm fill light from south-west so boy's plain head and all 10 faces are evenly lit
        { id: 'bench.fill', kind: 'light', lightType: 'point', pos: [BENCH_X + 0.4, BENCH_TOP_Y + 1.4, BENCH_Z + 1.8], colour: '#fff7e8', intensity: 2.2, range: 10 },
        // Broad timber tabletop: 2.40 m wide x 0.07 m thick x 0.60 m deep, top flush at BENCH_TOP_Y
        { id: 'stick.bench.top', kind: 'box', pos: [BENCH_X, BENCH_TOP_Y - 0.035, BENCH_Z], size: [2.40, 0.07, 0.60], colour: '#825735' },
        // Four sturdy timber legs grounded onto the wide flat meadow bank
        ...[-1.02, 1.02].flatMap((dx, i) => [-0.22, 0.22].map((dz, j) => ({
            id: `stick.bench.leg.${i}.${j}`,
            kind: 'box',
            pos: [BENCH_X + dx, BANK_Y + 0.28, BENCH_Z + dz],
            size: [0.10, 0.72, 0.10],
            colour: '#664328',
        }))),
        // Cross stretchers
        { id: 'stick.bench.stretcher', kind: 'box', pos: [BENCH_X, BANK_Y + 0.18, BENCH_Z], size: [2.04, 0.07, 0.08], colour: '#5e3d23' },
        // Bare 2.00 m blank laid flush along front edge of bench (x = BENCH_X - 1.00 .. BENCH_X + 1.00, z = BENCH_Z + 0.17)
        // NO printed numbers, NO notches before pull (Ask 1), 10 clean end notches after pull (Ask 2 fallback)!
        { id: 'stick.blank.2m', kind: 'stick', pos: [BENCH_X - 1.00, BENCH_TOP_Y + 0.002, BENCH_Z + 0.17], yaw: 0, notched, length: 2.00 },
    ];
    if (plainBlocks) {
        // Fallback if final 10-body fold check fails: ten equal plain 20 cm workshop blocks side to side = 2.00 m!
        for (let i = 0; i < 10; i++) {
            out.push({
                id: `plain.stick.block.${i + 1}`,
                kind: 'box',
                pos: [BENCH_X - 0.90 + i * 0.20, BENCH_TOP_Y + 0.10, BENCH_Z - 0.02],
                size: [0.198, 0.20, 0.20],
                colour: i % 2 ? '#c79a65' : '#ba8d58',
            });
        }
    }
    return out;
}

// Picture 11 example order (any order allowed; no numbered slots, no friend owns an end):
// boat, crawler, lift, Rusty (digger), hopper, Sunny (lamp), flyer, rover, grabber, tractor
const PIC11_ORDER = [
    'paddleboat', 'crawler', 'lift', 'digger', 'hopper',
    'lamp', 'flyer', 'rover', 'grabber', 'tractor',
];

export default {
    folder: '10-stick-bench',
    title: '10 · Stick Bench (Bare 2.00 m Blank on Wide Bank · 10 Folded Friends / Plain Fallback)',
    worldPieces: ['island', 'mill', 'water', 'far-islands'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-ten-folded-stick',
            title: 'Making the stick · Ten upright folded friends touching side to side by bare 2.00 m blank (Picture 11)',
            beat: 'On the wide spring bank beside the flume after the water wheel starts. Broad wooden bench (2.40 x 0.60 m) holds a bare 2.00 m blank (no numerals, no notches before pull). All ten folded friends sit upright side to side (2.00 m total, faces looking outward, clasps down, touching sides, Pic 11 example order: boat, crawler, lift, Rusty, hopper, Sunny, flyer, rover, grabber, tractor). Boy sets the last block at the right end. Any order works; no numbered positions.',
            caption: 'Line all ten folded friends side to side in any order along the bare stick before notching.',
            camLabel: 'Cam 1: Ten Folded (Pic 11)',
            boy: { pos: [BENCH_X + 1.38, BANK_Y, BENCH_Z + 0.18], yaw: -115, pose: 'reach-left' },
            props: buildBenchAndBlank({ notched: false, plainBlocks: false }),
            gearlings: PIC11_ORDER.map((slug, i) => ({
                id: `stick.friend.${i + 1}.${slug}`,
                slug,
                pos: [BENCH_X - 0.90 + i * 0.20, BENCH_TOP_Y, BENCH_Z - 0.02],
                yaw: 0, // coloured faces look straight outward (+Z) toward camera!
                folded: true,
            })),
            extras: [],
            camera: { eye: [BENCH_X + 0.28, BENCH_TOP_Y + 0.85, BENCH_Z + 2.45], aim: [BENCH_X + 0.22, BENCH_TOP_Y + 0.05, BENCH_Z - 0.05], vfov: 40 },
            targets: [
                { id: 'stick.row.10', label: 'All ten upright 20 cm folded friends (2.00 m straight run)', bounds: { min: [BENCH_X - 1.00, BENCH_TOP_Y, BENCH_Z - 0.12], max: [BENCH_X + 1.00, BENCH_TOP_Y + 0.21, BENCH_Z + 0.10] }, touchPoint: [BENCH_X + 0.90, BENCH_TOP_Y + 0.10, BENCH_Z + 0.08], reachKind: 'grip', checkOcclusion: false },
                { id: 'stick.blank.2m', label: 'Bare 2.00 m blank (no numerals, no notches before pull)', touchPoint: [BENCH_X + 0.95, BENCH_TOP_Y + 0.02, BENCH_Z + 0.17], reachKind: 'grip' },
                { id: 'stick.bench.top', label: 'Broad bank bench (2.40 x 0.60 m)', reach: false },
            ],
        },
        {
            id: '02-plain-blocks-fallback',
            title: 'Fallback · Same bench and bare 2.00 m blank measured with ten plain 20 cm workshop blocks',
            beat: 'PLAN.md fallback if the final ten-body fold measurement fails: same broad bank bench and bare 2.00 m blank using ten plain 20 cm workshop blocks (2.00 m total, ten end notches cut after verifying straight contacts, bare zero start, no numerals).',
            caption: 'Verify all ten plain 20 cm blocks sit straight and flush, then cut the ten end notches.',
            camLabel: 'Cam 2: Plain Blocks Fallback',
            boy: { pos: [BENCH_X + 1.38, BANK_Y, BENCH_Z + 0.18], yaw: -115, pose: 'reach-left' },
            props: buildBenchAndBlank({ notched: true, plainBlocks: true }),
            gearlings: [],
            extras: [],
            camera: { eye: [BENCH_X + 0.28, BENCH_TOP_Y + 0.85, BENCH_Z + 2.45], aim: [BENCH_X + 0.22, BENCH_TOP_Y + 0.05, BENCH_Z - 0.05], vfov: 40 },
            targets: [
                { id: 'plain.row.10', label: 'Ten plain 20 cm workshop blocks (2.00 m fallback)', bounds: { min: [BENCH_X - 1.00, BENCH_TOP_Y, BENCH_Z - 0.12], max: [BENCH_X + 1.00, BENCH_TOP_Y + 0.21, BENCH_Z + 0.10] }, touchPoint: [BENCH_X + 0.90, BENCH_TOP_Y + 0.10, BENCH_Z + 0.08], reachKind: 'grip', checkOcclusion: false },
                { id: 'stick.blank.2m', label: 'Notched 2.00 m blank (10 end marks, bare zero, no numerals)', touchPoint: [BENCH_X + 0.95, BENCH_TOP_Y + 0.02, BENCH_Z + 0.17], reachKind: 'grip' },
            ],
        },
    ],
    topDown: {
        fromAsk: '01-ten-folded-stick',
        center: [BENCH_X + 0.8, BANK_Y, BENCH_Z],
        halfHeight: 3.4,
        y: 34,
        zones: [
            { x0: BENCH_X - 1.20, z0: BENCH_Z - 0.30, x1: BENCH_X + 1.20, z1: BENCH_Z + 0.30, fill: 'rgba(250,204,21,0.18)', stroke: '#facc15', dash: '6,4' },
        ],
        boys: [
            { pos: [BENCH_X + 1.38, BANK_Y, BENCH_Z + 0.18], yaw: -115, leftShoulder: [BENCH_X + 1.34, BANK_Y + 0.85, BENCH_Z + 0.26], rightShoulder: [BENCH_X + 1.42, BANK_Y + 0.85, BENCH_Z + 0.10], label: 'End-block stand' },
        ],
        labels: [
            { pos: [BENCH_X, BENCH_Z - 0.02], dx: 0, dy: -66, text: '10 upright 20 cm folded faces = 2.00 m\nAny order · clasps down · faces outward (+Z)\nPlain 20 cm blocks fallback if fold fails', colour: '#fde047' },
            { pos: [BENCH_X, BENCH_Z + 0.17], dx: -24, dy: 64, text: 'Bare 2.00 m blank (no printed numbers)\nNOT aw-mara-measuring-stick (old 1.48 m collar)', colour: '#60a5fa' },
            { pos: [BENCH_X + 1.38, BENCH_Z + 0.18], dx: 34, dy: 46, text: 'Boy stand at right end\nSteps along 2.40 m bench to place & notch', colour: '#4ade80' },
            { pos: [-80.90, BENCH_Z], dx: 26, dy: -40, text: 'Upper flume / channel beside bank\n(water running again after channel work)', colour: '#cbd5e1' },
        ],
    },
};
