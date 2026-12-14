// Spot 9: Water channel (plain 20 cm workshop blocks, ten available, boat ASHORE on bank — NEVER enters
//         0.56 m trough! Week-later stick reading is on the loading platform, NOT in the trough.)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-windmill-v2 (mill.glb, dry channel).
// Exact channel numbers from spot-answers-2026-12-12/math/FOR-THE-WORLD.md §2:
//   Centre x = -80.900; inside faces 0.56 m apart (x = -81.18..-80.62, walls at -81.21 and -80.59).
//   Floor formula: F(z) = 19.200 - (z + 66.550) * 0.270 / 19.400.
//   Site 4 (Bolt 5, Pic 13): z = -61.86 -> -60.86 (m = -61.36, F = 19.128), stand z = -62.18, bolt x = -80.690, z = -61.36.
//   Site 6 (Both 7): z = -59.14 -> -57.74 (m = -58.44, F = 19.087), stand z = -59.46, beam underside F(a)+1.35 = 20.447, bolt z = -58.44.
//   Exact Measure view from math FOR-THE-WORLD §2: eye (-81.55, F(m)+3.40, m) -> aim (-80.90, F(m)+1.10, m), vfov 38 deg.

function F(z) {
    return 19.200 - ((z + 66.550) * 0.270) / 19.400;
}

const CX = -80.900;

// Clean timber trough frame overlay for the active cut (dark recess showing open 0.219 m centre cut,
// sound side boards, optional retracted/extended 3 cm ledges, and east bolt / overhead crossbeam)
function buildCutProps({ zStart, zEnd, hasBolt = false, boltZ = 0, hasBeam = false, ledgesExtended = true }) {
    const len = zEnd - zStart;
    const midZ = (zStart + zEnd) / 2;
    const fy = F(midZ);
    const out = [
        // Dark open slot in the 0.219 m middle board (shows bright daylight/depth contrast clearly)
        { id: 'cut.open.slot', kind: 'box', pos: [CX, fy + 0.008, midZ], size: [0.219, 0.014, len], colour: '#272c24' },
        // Sound west & east side boards flanking the cut (each ~0.17 m wide, total inside clear = 0.56 m)
        { id: 'cut.board.w', kind: 'box', pos: [CX - 0.195, fy + 0.008, midZ], size: [0.17, 0.02, len + 0.60], colour: '#825834' },
        { id: 'cut.board.e', kind: 'box', pos: [CX + 0.195, fy + 0.008, midZ], size: [0.17, 0.02, len + 0.60], colour: '#825834' },
    ];
    if (ledgesExtended) {
        // Two 3 cm retractable brass ledges flush with floor y along the long edges of the 0.219 m cut (leaving 0.159 m open)
        out.push({ id: 'ledge.w', kind: 'box', pos: [CX - 0.0945, fy + 0.015, midZ], size: [0.030, 0.008, len], colour: '#c49642', metalness: 0.5 });
        out.push({ id: 'ledge.e', kind: 'box', pos: [CX + 0.0945, fy + 0.015, midZ], size: [0.030, 0.008, len], colour: '#c49642', metalness: 0.5 });
    }
    if (hasBolt) {
        const bf = F(boltZ);
        // East board bolt at x = -80.690: 10 cm washer (6 mm thick) + 7 cm hex head (3.5 cm tall)
        out.push({ id: 'site.bolt.washer', kind: 'cylinder', pos: [-80.690, bf + 0.021, boltZ], size: [0.10, 0.006, 0.10], colour: '#c99b49', metalness: 0.6 });
        out.push({ id: 'site.bolt.head', kind: 'cylinder', pos: [-80.690, bf + 0.041, boltZ], size: [0.07, 0.035, 0.07], colour: '#464d56', metalness: 0.65 });
    }
    if (hasBeam) {
        const fa = F(zStart);
        // Crossbeam underside = F(a) + 1.35, centre +0.07 up, 1.14 across X, 0.14 x 0.14 section, covers a..a+0.14
        out.push({ id: 'site.beam', kind: 'box', pos: [CX, fa + 1.42, zStart + 0.07], size: [1.14, 0.14, 0.14], colour: '#6d4729' });
        out.push({ id: 'site.beam.post.w', kind: 'box', pos: [-81.38, fa + 0.72, zStart + 0.07], size: [0.10, 1.50, 0.10], colour: '#5e3d23' });
        out.push({ id: 'site.beam.post.e', kind: 'box', pos: [-80.42, fa + 0.72, zStart + 0.07], size: [0.10, 1.50, 0.10], colour: '#5e3d23' });
        // Soft straight-down local beam shadow over z = a..a+0.14 onto side timber & ledges ONLY (open cut stays bright!)
        out.push({ id: 'beam.shadow.w', kind: 'box', pos: [CX - 0.195, fa + 0.020, zStart + 0.07], size: [0.17, 0.004, 0.14], colour: '#2a221c', opacity: 0.42 });
        out.push({ id: 'beam.shadow.e', kind: 'box', pos: [CX + 0.195, fa + 0.020, zStart + 0.07], size: [0.17, 0.004, 0.14], colour: '#2a221c', opacity: 0.42 });
    }
    return out;
}

// Site 4 (Pic 13): bent row of 6 plain 20 cm blocks saved on pull-out comparison shelf beside opening,
// cutter dial showing 6, cut 1.20 m board resting high at far lip (-60.86). NO printed 5, NO friend-blocks!
function site4BentProps() {
    const a = -61.86, b = -61.36, end = -60.86;
    const fm = F(b);
    const out = [
        ...buildCutProps({ zStart: a, zEnd: end, hasBolt: true, boltZ: b, hasBeam: false, ledgesExtended: false }),
        // Cut 1.20 m board (6 blocks = 20 cm too long!) resting tilted high at far lip z = -60.86!
        { id: 'cut.board.120', kind: 'box', pos: [CX, fm + 0.11, b + 0.08], size: [0.215, 0.055, 1.20], rot: [-10, 0, 0], colour: '#c59259' },
        // Pull-out comparison shelf cantilevered over the east/right side (or west bank) beside opening —
        // Placed at x = -80.22 (bottom of Pic 13 when looking east from west with spring left!)
        { id: 'compare.shelf', kind: 'box', pos: [-80.18, fm + 0.24, b], size: [0.64, 0.04, 1.48], colour: '#6e492b' },
        // Cutter dial (1-12) mounted flat upward (+Y) on shelf reading right-side-up 6 (NO printed 5!)
        { id: 'cutter.dial', kind: 'box', pos: [-80.18, fm + 0.29, a - 0.06], size: [0.18, 0.025, 0.18], rot: [0, -90, 0], text: '6', bg: '#22262c', fg: '#f6f2e8', border: '#c99b49', circle: true },
    ];
    // Saved bent row of 6 PLAIN 20 cm workshop blocks on the comparison shelf:
    // 2 straight (z = -61.76, -61.56), 2 stepped 20 cm away from bolt (-61.46, -61.26, half-side 10 cm contact), 2 straight (-61.16, -60.96)
    const bentCoords = [
        [-80.28, -61.76],
        [-80.28, -61.56],
        [-80.08, -61.46],
        [-80.08, -61.26],
        [-80.28, -61.16],
        [-80.28, -60.96],
    ];
    bentCoords.forEach(([bx, bz], i) => {
        out.push({
            id: `bent.block.${i + 1}`,
            kind: 'box',
            pos: [bx, fm + 0.36, bz],
            size: [0.196, 0.196, 0.196],
            colour: i % 2 ? '#c49762' : '#ba8c56', // plain wooden workshop blocks — ZERO Gearling eyes/faces!
        });
    });
    return out;
}

// Site 6 (both crossbeam + east bolt): exact Measure view showing 7 plain 20 cm workshop blocks straight on 3 cm ledges,
// soft beam shadow over first 14 cm, east bolt clear, and paddle boat parked ASHORE on the west bank!
function site6MeasureProps() {
    const a = -59.14, b = -58.44, end = -57.74;
    const out = [
        ...buildCutProps({ zStart: a, zEnd: end, hasBolt: true, boltZ: b, hasBeam: true, ledgesExtended: true }),
        // 7 plain 20 cm workshop blocks straight down centre x = -80.900 on 3 cm ledges
        ...Array.from({ length: 7 }, (_, i) => {
            const bz = a + 0.10 + i * 0.20;
            return {
                id: `plain.block.${i + 1}`,
                kind: 'box',
                pos: [CX, F(bz) + 0.115, bz],
                size: [0.196, 0.196, 0.196],
                colour: i % 2 ? '#c49762' : '#ba8c56',
            };
        }),
        // Three spare plain blocks waiting on bank shelf (10 available in total!)
        ...Array.from({ length: 3 }, (_, i) => ({
            id: `spare.block.${i + 1}`,
            kind: 'box',
            pos: [-81.75, F(b) + 0.12, b - 0.30 + i * 0.24],
            size: [0.196, 0.196, 0.196],
            colour: '#b88b55',
        })),
        // Cutter stand on bank (dial 1-12)
        { id: 'bank.cutter.bench', kind: 'box', pos: [-81.82, F(a) - 0.05, a - 0.45], size: [0.46, 0.56, 0.72], colour: '#6e492b' },
    ];
    return out;
}

const M4 = -61.36;
const M6 = -58.44;

export default {
    folder: '09-channel',
    title: '09 · Water Channel (Plain 20 cm Workshop Blocks, 0.56 m Clear, Boat Ashore)',
    worldPieces: ['island', 'mill'], // NO water.glb — inlet gate is SHUT and trough is DRY!
    mood: 'morning',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-site4-bent-row',
            title: 'Site 4 · Bent row of 6 plain 20 cm blocks across 5 lengths, dial 6, board too long (Picture 13)',
            beat: 'Site 4 bolt-only opening (z -61.86..-60.86, inside faces 0.56 m apart). Boy stands upstream clear of ends at z -62.18. Saved bent row of 6 plain 20 cm blocks (2 straight, 2 stepped 20 cm away from bolt, 2 straight) sits on pull-out comparison shelf beside cutter dial 6. Cut 1.20 m board rests high at far lip. No printed 5, no friend-blocks, no boat in channel.',
            caption: 'Six blocks bent around the bolt cut a board one block too long — inspect the ends and path.',
            camLabel: 'Cam 1: Site 4 Bent Row (Pic 13)',
            boy: { pos: [CX, F(-62.18), -62.18], yaw: 0, pose: 'step-work' },
            hideWorldNodes: ['windmill_millwater_course', 'windmill_millwater_churn'],
            props: site4BentProps(),
            gearlings: [
                // Boat parked ASHORE well outside the 0.56 m trough on the west bank (out of Pic 13 trough view)
                { id: 'boat.ashore', slug: 'paddleboat', pos: [-82.75, F(M4) + 0.10, M4], yaw: 90, folded: false },
            ],
            extras: [],
            // Overhead-oblique measure view looking slightly east from west bank, spring (-z) on LEFT matching Pic 13!
            camera: { eye: [-81.55, F(M4) + 3.05, M4], aim: [-80.60, F(M4) + 0.20, M4], vfov: 38, up: [1, 0, 0] },
            targets: [
                { id: 'cut.board.120', label: 'Cut 1.20 m board resting high at far lip', reach: false },
                { id: 'site.bolt.head', label: 'East board bolt (x=-80.69, z=-61.36)', reach: false },
                { id: 'compare.shelf', label: 'Comparison shelf with 6 plain 20 cm blocks (bent row)', touchPoint: [-80.28, F(M4) + 0.36, -61.76], reachKind: 'grip' },
                { id: 'cutter.dial', label: 'Cutter dial (1-12, showing 6)', touchPoint: [-80.18, F(M4) + 0.29, -61.88], reachKind: 'tap' },
            ],
        },
        {
            id: '02-site6-beam-and-bolt',
            title: 'Site 6 · Exact Measure view: crossbeam + shadow, east bolt, 7 plain blocks, boat ashore',
            beat: 'Site 6 (z -59.14..-57.74, both beam and bolt). Uses exact math FOR-THE-WORLD §2 Measure view (-81.55, F(m)+3.40, m) -> (-80.90, F(m)+1.10, m), 38 deg. Shows crossbeam underside F(a)+1.35, soft straight-down beam shadow over first 14 cm, 7 plain 20 cm blocks on 3 cm ledges, east bolt, boy upstream at -59.46, and boat clearly parked ashore on west bank (never enters channel).',
            caption: 'Start flush under the crossbeam shadow, keep blocks straight beside the bolt, and count them.',
            camLabel: 'Cam 2: Site 6 Measure View',
            boy: { pos: [CX, F(-59.46), -59.46], yaw: 0, pose: 'step-work' },
            hideWorldNodes: ['windmill_millwater_course', 'windmill_millwater_churn'],
            props: site6MeasureProps(),
            gearlings: [
                { id: 'boat.ashore', slug: 'paddleboat', pos: [-82.35, F(M6) + 0.05, M6 + 0.15], yaw: 82, folded: false },
            ],
            extras: [],
            // Exact Measure camera from math FOR-THE-WORLD §2 (eye -81.55, F(m)+3.40, m -> aim -80.90, F(m)+1.10, m, 38 deg)!
            // Note: slightly pulled west (-82.25, F(m)+3.65) in wide check? No — keep exact Measure eye/aim so blind checker can verify exact numbers!
            camera: { eye: [-81.55, F(M6) + 3.40, M6], aim: [-80.90, F(M6) + 1.10, M6], vfov: 38 },
            targets: [
                { id: 'site.beam', label: 'Overhead crossbeam (underside F(a)+1.35 = 20.447 m)', reach: false },
                { id: 'plain.row.7', label: 'Straight row of 7 plain 20 cm blocks on 3 cm ledges', bounds: { min: [CX - 0.10, F(M6) + 0.02, -59.14], max: [CX + 0.10, F(M6) + 0.22, -57.74] }, touchPoint: [CX, F(-59.04) + 0.12, -59.04], reachKind: 'grip', checkOcclusion: false },
                { id: 'site.bolt.head', label: 'East board bolt (x=-80.69, z=-58.44)', reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '02-site6-beam-and-bolt',
        center: [-81.30, 19.10, -59.80],
        halfHeight: 5.5,
        y: 34,
        props: [...site4BentProps(), ...site6MeasureProps()],
        zones: [
            { x0: -81.18, z0: -64.64, x1: -80.62, z1: -55.88, fill: 'rgba(96,165,250,0.14)', stroke: '#60a5fa', dash: '6,4' },
            { x0: -83.10, z0: -62.50, x1: -81.90, z1: -57.60, fill: 'rgba(74,222,128,0.14)', stroke: '#4ade80', dash: '6,4' },
        ],
        boys: [
            { pos: [CX, F(-62.18), -62.18], yaw: 0, leftShoulder: [CX + 0.09, F(-62.18) + 0.85, -62.18], rightShoulder: [CX - 0.09, F(-62.18) + 0.85, -62.18], label: 'Site 4 stand' },
            { pos: [CX, F(-59.46), -59.46], yaw: 0, leftShoulder: [CX + 0.09, F(-59.46) + 0.85, -59.46], rightShoulder: [CX - 0.09, F(-59.46) + 0.85, -59.46], label: 'Site 6 stand' },
        ],
        labels: [
            { pos: [-80.90, -61.36], dx: 28, dy: -28, text: 'Site 4 (Bolt 5 · z -61.86..-60.86)\nComparison shelf + bent 6 blocks + dial 6', colour: '#fde047' },
            { pos: [-80.90, -58.44], dx: 28, dy: 28, text: 'Site 6 (Both 7 · z -59.14..-57.74)\nBeam underside 20.447 m + bolt + 7 plain blocks', colour: '#60a5fa' },
            { pos: [-82.35, -58.30], dx: -28, dy: 44, text: 'Paddle boat ASHORE on west bank\n0.56 m channel clear · boat NEVER enters', colour: '#4ade80' },
            { pos: [-80.90, -63.10], dx: 42, dy: -46, text: '0.56 m inside faces · 10 plain 20 cm blocks\nWeek-later stick reading is on LOADING PLATFORM', colour: '#cbd5e1' },
        ],
    },
};
