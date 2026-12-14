// Spot 8: Sunset bridge (three flat-belt stations, 3 spans x 10 leaves of 1.50 m = 15 m, 1.80 m clear
//         between rails, Sunny broad dusk pool over hands & control, boy lifts sailcloth, resettable test
//         strip of up to 9 sample beads off main racks)
// Coordinates: game metres (+X east, +Y up, +Z south) from spot-answers-2026-12-12/staging/FOR-THE-WORLD.md.
// Sill: x = -121.2..-119.4, z = 7.2..10.4, top y = -0.40.
// Spans centred on z = 8.80, 1.80 m clear between rails (z = 7.90..9.70), 10 leaves x 1.50 m = 15 m each:
//   Span 1: x = -121.2..-136.2  -> Stone 1: x = -142.2..-136.2, z = 5.3..12.3 (6x7 m)
//   Span 2: x = -142.2..-157.2  -> Stone 2: x = -163.2..-157.2, z = 5.3..12.3 (6x7 m)
//   Span 3: x = -163.2..-178.2  -> Landing: x = -187.2..-178.2, z = 4.8..14.8 (9x10 m)
// Station NW corners (A, B): Town bank (-117.2, -0.70), Stone 1 (-141.6, 6.0), Stone 2 (-162.6, 6.0).
// Flat-belt frame size is "the belt lane's proved envelope" (check target: about 120 x 60 cm,
// roller centres about 80 cm, 10 cm radii, 56 cm belt). NO curved drum!

const SILL_Y = -0.40;

// Build bridge sill, span leaves (lockedCount of 10), rails (1.80 m clear z = 7.90..9.70), and stones
function buildBridgeLeaves(startX, lockedCount, y = SILL_Y) {
    const out = [];
    for (let i = 0; i < lockedCount; i++) {
        const lx = startX - 0.75 - i * 1.50;
        out.push({
            id: `leaf.${startX}.${i}`,
            kind: 'box',
            pos: [lx, y - 0.10, 8.80],
            size: [1.46, 0.20, 1.80],
            colour: i % 2 ? '#8f623a' : '#835833',
        });
        // Rails 0.90 m high outboard of 1.80 m clear walking path (z = 7.86 and 9.74)
        for (const rz of [7.84, 9.76]) {
            out.push({ id: `rail.${startX}.${i}.${rz}`, kind: 'box', pos: [lx, y + 0.84, rz], size: [1.48, 0.06, 0.06], colour: '#6e492b' });
            out.push({ id: `post.${startX}.${i}.${rz}`, kind: 'box', pos: [lx + 0.65, y + 0.45, rz], size: [0.07, 0.90, 0.07], colour: '#5e3d23' });
        }
    }
    return out;
}

function buildStoneDeck(id, x0, x1, z0, z1, topY = SILL_Y) {
    return [
        { id: `${id}.top`, kind: 'box', pos: [(x0 + x1) / 2, topY - 0.25, (z0 + z1) / 2], size: [x1 - x0, 0.50, z1 - z0], colour: '#7e7d75' },
        { id: `${id}.rock`, kind: 'box', pos: [(x0 + x1) / 2, topY - 2.25, (z0 + z1) / 2], size: [(x1 - x0) * 0.88, 3.60, (z1 - z0) * 0.88], colour: '#5f5e57' },
    ];
}

// Build Station 1 (open rack, 7 original blue + 3 new amber + 1 tangled extra outside, setting 4, open padlock, flat belt + tractor)
function buildStation1Props() {
    const A = -117.2, B = -0.70, baseY = 0.00;
    const out = [
        // Bridge sill at x = -121.2..-119.4, z = 7.2..10.4, top y = -0.40 + 7 of 10 firm leaves (10.50 m)
        { id: 'bridge.sill', kind: 'box', pos: [-120.30, SILL_Y - 0.15, 8.80], size: [1.80, 0.30, 3.20], colour: '#767268' },
        { id: 'bridge.hinge', kind: 'cylinder', pos: [-121.15, SILL_Y + 0.05, 8.80], size: [0.16, 2.00, 0.16], rot: [90, 0, 0], colour: '#c49642', metalness: 0.6 },
        ...buildBridgeLeaves(-121.2, 7, SILL_Y),
        ...buildStoneDeck('stone.1', -142.2, -136.2, 5.3, 12.3, SILL_Y),
        // Station 1 wooden rack table (x = A..A+2.60 -> centred at A+1.30, z = B..B+0.60, top y = 0.50)
        { id: 'st1.rack.table', kind: 'box', pos: [A + 1.30, baseY + 0.25, B + 0.30], size: [1.35, 0.50, 0.62], colour: '#7a5230' },
        // Collecting tipping tray on east end (x = A+2.25, top y = 0.60)
        { id: 'st1.tray', kind: 'box', pos: [A + 2.25, baseY + 0.56, B + 0.30], size: [0.46, 0.16, 0.44], colour: '#8f6038' },
        { id: 'st1.tray.leg', kind: 'box', pos: [A + 2.25, baseY + 0.26, B + 0.30], size: [0.36, 0.52, 0.36], colour: '#664328' },
        // Setting dial reading 4 (Pic 03: NO 3, 10, or 11 printed!) facing south (+Z)
        { id: 'st1.dial', kind: 'box', pos: [A + 1.92, baseY + 0.44, B + 0.64], size: [0.18, 0.18, 0.03], text: '4', bg: '#222830', fg: '#f6f2e8', border: '#d1a249', circle: true },
        // Open brass padlock on front of rack (final lock stays OPEN on tangled overflow!)
        { id: 'st1.lock.body', kind: 'box', pos: [A + 1.30, baseY + 0.32, B + 0.63], size: [0.10, 0.11, 0.04], colour: '#d1a249', metalness: 0.6 },
        { id: 'st1.lock.shackle', kind: 'box', pos: [A + 1.26, baseY + 0.41, B + 0.63], size: [0.06, 0.06, 0.02], rot: [0, 0, 28], colour: '#b88c3a', metalness: 0.6 },
        // Flat-belt stand-in station (check target: ~120 x 60 cm, roller centres 80 cm, 56 cm belt, linked bead wheel — NO drum!)
        { id: 'st1.flat.belt', kind: 'flat_belt', pos: [A + 0.05, baseY, B + 0.25], yaw: -18 },
    ];
    // Ten cups in 2 x 5 layout on rack top (y = 0.50): 7 original blue beads + 3 new warm-amber beads
    for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 5; c++) {
            const idx = r * 5 + c;
            const cx = A + 1.72 - c * 0.21;
            const cz = B + 0.18 + r * 0.22;
            out.push({ id: `st1.cup.${idx}`, kind: 'cylinder', pos: [cx, baseY + 0.52, cz], size: [0.11, 0.04, 0.11], colour: '#c99b49', metalness: 0.55 });
            const isOrig = idx < 7;
            out.push({
                id: `st1.bead.${idx}`,
                kind: 'sphere',
                pos: [cx, baseY + 0.59, cz],
                size: [0.10, 0.10, 0.10],
                colour: isOrig ? '#58c9e8' : '#e8a84c',
                gloss: 0.65,
                emissive: isOrig ? '#1a4c5c' : '#6e4515',
                emissiveIntensity: 0.35,
            });
        }
    }
    // One tangled extra amber bead outside the 10 full cups (setting 4 produced 4 when only 3 fit!)
    out.push({ id: 'st1.tangled.bead', kind: 'sphere', pos: [A + 0.72, baseY + 0.56, B + 0.46], size: [0.10, 0.10, 0.10], colour: '#e8a84c', gloss: 0.65, emissive: '#6e4515', emissiveIntensity: 0.4 });
    out.push({ id: 'st1.tangled.cord', kind: 'cylinder', pos: [A + 0.72, baseY + 0.55, B + 0.46], size: [0.15, 0.015, 0.15], colour: '#e6d8bd' });
    return out;
}

// Build Station 2 on Stone 1 at dusk (Pic 04): opaque sailcloth hood flush over rack, 2 incoming beads in chute,
// Sunny casting ONE broad warm pool over hands & whole control, tractor waiting beside flat belt, NO numerals!
function buildStation2Props() {
    const A = -141.6, B = 6.0, baseY = SILL_Y;
    return [
        ...buildStoneDeck('stone.1', -142.2, -136.2, 5.3, 12.3, baseY),
        // Rack base (top y = baseY + 0.50 = +0.10 m) completely hidden under opaque sailcloth hood (zero cups visible!)
        { id: 'st2.rack.table', kind: 'box', pos: [A + 1.30, baseY + 0.25, B + 0.30], size: [1.40, 0.50, 0.62], colour: '#7a5230' },
        { id: 'st2.sailcloth.hood', kind: 'box', pos: [A + 1.30, baseY + 0.68, B + 0.30], size: [1.46, 0.38, 0.68], colour: '#4d5d6e' },
        // Wooden feed chute entering east end with TWO incoming blue beads together just short of the cover
        { id: 'st2.chute', kind: 'box', pos: [A + 2.48, baseY + 0.54, B + 0.40], size: [1.05, 0.08, 0.18], rot: [0, 0, 8], colour: '#6e492b' },
        { id: 'st2.in.bead.1', kind: 'sphere', pos: [A + 2.25, baseY + 0.65, B + 0.40], size: [0.105, 0.105, 0.105], colour: '#58c9e8', gloss: 0.65, emissive: '#22657a', emissiveIntensity: 0.5 },
        { id: 'st2.in.bead.2', kind: 'sphere', pos: [A + 2.38, baseY + 0.67, B + 0.40], size: [0.105, 0.105, 0.105], colour: '#58c9e8', gloss: 0.65, emissive: '#22657a', emissiveIntensity: 0.5 },
        // Flat-belt station west of rack (tractor waits BESIDE belt, not on it)
        { id: 'st2.flat.belt', kind: 'flat_belt', pos: [A + 0.15, baseY, B + 0.35], yaw: 15 },
        // Sunny's broad, even warm lamp pool covering boy's hands, chute, hood, and whole belt control (NO narrow cue!)
        {
            id: 'sunny.lamp.pool',
            kind: 'light',
            lightType: 'point',
            pos: [A + 1.45, baseY + 1.25, B + 1.15],
            colour: '#ffe2a6',
            intensity: 4.8,
            range: 8.5,
        },
        // Warm glow bulb right on Sunny's lamp head
        { id: 'sunny.bulb', kind: 'sphere', pos: [A + 2.25, baseY + 0.54, B + 0.98], size: [0.12, 0.12, 0.12], colour: '#fff1b8', emissive: '#ffd56b', emissiveIntensity: 2.2 },
    ];
}

// Build Station 3 on Stone 2: covered main rack with distinct 3 then 3 incoming beads + resettable test strip
// of up to 9 reusable wooden sample beads clearly OFF the main rack!
function buildStation3Props() {
    const A = -162.6, B = 6.0, baseY = SILL_Y;
    const out = [
        ...buildStoneDeck('stone.2', -163.2, -157.2, 5.3, 12.3, baseY),
        ...buildBridgeLeaves(-163.2, 4, baseY),
        // Main covered rack (distinct 3 then 3 incoming beads in chute)
        { id: 'st3.rack.table', kind: 'box', pos: [A + 1.30, baseY + 0.25, B + 0.30], size: [1.40, 0.50, 0.62], colour: '#7a5230' },
        { id: 'st3.sailcloth.hood', kind: 'box', pos: [A + 1.30, baseY + 0.68, B + 0.30], size: [1.46, 0.38, 0.68], colour: '#4d5d6e' },
        { id: 'st3.chute', kind: 'box', pos: [A + 2.65, baseY + 0.54, B + 0.35], size: [1.35, 0.08, 0.18], rot: [0, 0, 6], colour: '#6e492b' },
        // Group 1: 3 blue beads
        ...[0, 1, 2].map((i) => ({ id: `st3.in.a.${i}`, kind: 'sphere', pos: [A + 2.15 + i * 0.12, baseY + 0.63 + i * 0.012, B + 0.35], size: [0.095, 0.095, 0.095], colour: '#58c9e8', gloss: 0.65, emissive: '#1a4c5c', emissiveIntensity: 0.35 })),
        // Distinct gap + Group 2: 3 blue beads
        ...[0, 1, 2].map((i) => ({ id: `st3.in.b.${i}`, kind: 'sphere', pos: [A + 2.75 + i * 0.12, baseY + 0.69 + i * 0.012, B + 0.35], size: [0.095, 0.095, 0.095], colour: '#58c9e8', gloss: 0.65, emissive: '#1a4c5c', emissiveIntensity: 0.35 })),
        // Flat-belt station
        { id: 'st3.flat.belt', kind: 'flat_belt', pos: [A + 0.15, baseY, B + 0.35], yaw: 12 },
        // RESETTABLE TEST STRIP OFF THE MAIN RACKS (south-east side of Stone 2, holding 9 reusable wooden sample beads!)
        { id: 'test.strip.bench', kind: 'box', pos: [A + 3.55, baseY + 0.25, B + 2.40], size: [1.45, 0.50, 0.42], colour: '#6b492b' },
        { id: 'test.strip.rail', kind: 'box', pos: [A + 3.55, baseY + 0.53, B + 2.40], size: [1.36, 0.04, 0.18], colour: '#8f623a' },
        ...Array.from({ length: 9 }, (_, i) => ({
            id: `test.bead.${i + 1}`,
            kind: 'sphere',
            pos: [A + 2.95 + i * 0.145, baseY + 0.60, B + 2.40],
            size: [0.09, 0.09, 0.09],
            colour: '#cfa063', // natural wood sample beads, clearly distinct from real wind-beads!
        })),
    ];
    return out;
}

export default {
    folder: '08-sunset-bridge',
    title: '08 · Sunset Bridge (Three Flat-Belt Stations, Sunny Dusk Pool & Off-Rack Test Strip)',
    worldPieces: ['island', 'far-islands'],
    mood: 'sunset',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-station1-tractor-tangle',
            title: 'Station 1 · Purple tractor on flat belt, setting 4 tangles extra bead, 7 of 10 leaves firm (Picture 03)',
            beat: 'Looking west at sunset from Town bank (-117.2, -0.70). Purple tractor stands on flat-belt station (belt lane proved envelope; check target ~120x60 cm, 80 cm roller centres, 56 cm belt — NO drum). Ten cups hold 7 original blue + 3 new amber beads; 1 extra amber bead tangles outside; lock stays open; dial reads 4; 7 leaves (10.50 m) firm on span 1.',
            caption: 'Seven cups were full and you ordered four — all ten filled and the extra tangled outside.',
            camLabel: 'Cam 1: Station 1 (Pic 03)',
            mood: 'sunset',
            boy: { pos: [-114.62, 0.0, 0.05], yaw: -115, pose: 'reach-left' },
            props: buildStation1Props(),
            gearlings: [
                // Passed purple tractor standing squarely on flat belt top (y = 0.23 m)
                { id: 'st1.tractor', slug: 'tractor', pos: [-117.15, 0.23, -0.45], yaw: -18, folded: false },
            ],
            extras: [{ id: 'tassel', kind: 'tassel', pos: [-117.75, 0.85, -0.55], yaw: 55 }],
            camera: { eye: [-112.90, 2.65, 2.35], aim: [-116.55, 0.42, 0.05], vfov: 44 },
            targets: [
                { id: 'st1.flat.belt', label: 'Flat-belt station (belt lane proved envelope; target ~120x60 cm)', owner: 'tractor', reach: false },
                { id: 'st1.tractor', label: 'Purple tractor on flat belt', pos: [-117.15, 0.38, -0.45], size: [0.45, 0.32, 0.68], owner: 'tractor', reach: false },
                { id: 'st1.rack.table', label: 'Ten-cup rack (7 original + 3 new)', touchPoint: [-115.48, 0.58, -0.35], reachKind: 'grip' },
                { id: 'st1.tangled.bead', label: 'Tangled 4th bead outside full rack', reach: false },
                { id: 'st1.dial', label: 'Setting dial (4)', touchPoint: [-115.28, 0.44, -0.06], reachKind: 'tap' },
                { id: 'st1.tray', label: 'Collecting tipping tray (boy tips)', touchPoint: [-114.95, 0.62, -0.40], reachKind: 'grip', checkOcclusion: false },
            ],
        },
        {
            id: '02-station2-sunny-dusk',
            title: 'Station 2 · Dusk on Stone 1: Sunny lights hands & whole control; boy lifts sailcloth (Picture 04)',
            beat: 'Stone 1 (-141.6, 6.0) at dusk. Opaque sailcloth hood hides all 10 cups (boy lifts cloth himself). Two incoming blue beads sit together in feed chute short of cover. Sunny casts one broad, even warm light pool over boy\'s hands and whole control (never aimed at a setting). Tractor waits beside flat belt. No numerals.',
            caption: 'Watch two beads pass under the cover. Lift the sailcloth yourself when you check.',
            camLabel: 'Cam 2: Station 2 Dusk (Pic 04)',
            mood: 'dusk',
            boy: { pos: [-140.42, SILL_Y, 7.02], yaw: -165, pose: 'reach-both' },
            props: buildStation2Props(),
            gearlings: [
                { id: 'st2.sunny', slug: 'lamp', pos: [-139.35, SILL_Y, 6.98], yaw: -115, folded: false },
                { id: 'st2.tractor', slug: 'tractor', pos: [-142.02, SILL_Y, 7.22], yaw: 25, folded: false },
            ],
            extras: [],
            camera: { eye: [-139.65, SILL_Y + 2.65, 10.65], aim: [-140.55, SILL_Y + 0.35, 6.55], vfov: 43 },
            targets: [
                { id: 'st2.sailcloth.hood', label: 'Opaque sailcloth cover (boy lifts himself)', touchPoint: [-140.30, SILL_Y + 0.85, 6.60], reachKind: 'grip', checkOcclusion: false },
                { id: 'st2.in.bead.1', label: 'Two incoming beads in chute', reach: false },
                { id: 'st2.flat.belt', label: 'Flat-belt station (in even light)', reach: false },
                { id: 'st2.sunny', label: 'Sunny casting broad even pool', pos: [-139.35, SILL_Y + 0.28, 6.98], size: [0.40, 0.58, 0.64], owner: 'lamp', reach: false },
                { id: 'st2.tractor', label: 'Tractor waiting beside belt', pos: [-142.02, SILL_Y + 0.18, 7.22], size: [0.44, 0.34, 0.68], owner: 'tractor', reach: false },
            ],
        },
        {
            id: '03-station3-test-strip',
            title: 'Station 3 · Stone 2 covered 3+3 rack plus resettable 9-bead sample test strip off main racks',
            beat: 'Stone 2 (-162.6, 6.0) at sunset. Main covered rack shows distinct 3 then 3 incoming beads in chute beside flat belt and tractor. Separate resettable test strip holding up to 9 reusable wooden sample beads sits clearly off the main racks for extra practice.',
            caption: 'Watch three then three arrive under the cover; extra practice uses the separate wooden test strip.',
            camLabel: 'Cam 3: Station 3 & Test Strip',
            mood: 'sunset',
            boy: { pos: [-160.25, SILL_Y, 7.55], yaw: -160, pose: 'step-work' },
            props: buildStation3Props(),
            gearlings: [
                { id: 'st3.tractor', slug: 'tractor', pos: [-162.45, SILL_Y + 0.23, 6.35], yaw: 12, folded: false },
            ],
            extras: [],
            camera: { eye: [-157.05, SILL_Y + 3.95, 12.75], aim: [-160.55, SILL_Y + 0.30, 7.45], vfov: 46 },
            targets: [
                { id: 'st3.sailcloth.hood', label: 'Main covered rack (3 then 3 arriving)', touchPoint: [-161.30, SILL_Y + 0.85, 6.60], reachKind: 'grip' },
                { id: 'st3.flat.belt', label: 'Station 3 flat belt', reach: false },
                { id: 'test.strip.bench', label: 'Resettable test strip (9 wooden sample beads, off main rack)', touchPoint: [-159.05, SILL_Y + 0.60, 8.40], reachKind: 'grip' },
            ],
        },
    ],
    topDown: {
        fromAsk: '01-station1-tractor-tangle',
        center: [-137.0, SILL_Y, 6.5],
        halfHeight: 18.5,
        y: 62,
        props: [...buildStation1Props(), ...buildStation2Props(), ...buildStation3Props()],
        zones: [
            { x0: -136.2, z0: 7.90, x1: -121.2, z1: 9.70, fill: 'rgba(250,204,21,0.16)', stroke: '#facc15', dash: '8,5' },
            { x0: -157.2, z0: 7.90, x1: -142.2, z1: 9.70, fill: 'rgba(96,165,250,0.14)', stroke: '#60a5fa', dash: '8,5' },
            { x0: -178.2, z0: 7.90, x1: -163.2, z1: 9.70, fill: 'rgba(167,139,250,0.14)', stroke: '#a78bfa', dash: '8,5' },
        ],
        boys: [
            { pos: [-114.62, 0, 0.05], yaw: -115, leftShoulder: [-114.66, 0.85, 0.14], rightShoulder: [-114.58, 0.85, -0.04], label: 'Station 1' },
            { pos: [-140.42, SILL_Y, 7.02], yaw: -165, leftShoulder: [-140.33, 0.45, 7.04], rightShoulder: [-140.51, 0.45, 7.00], label: 'Station 2' },
            { pos: [-160.25, SILL_Y, 7.55], yaw: -160, leftShoulder: [-160.16, 0.45, 7.58], rightShoulder: [-160.34, 0.45, 7.52], label: 'Station 3' },
        ],
        labels: [
            { pos: [-116.5, -0.4], dx: 18, dy: -66, text: 'Station 1 (Town bank -117.2,-0.7)\nFlat belt + tractor · 10 cups · NO drum', colour: '#fde047' },
            { pos: [-128.7, 8.8], dx: 0, dy: 64, text: 'Span 1: 10 x 1.50 m leaves = 15 m\n1.80 m clear between rails (z 7.9..9.7)', colour: '#facc15' },
            { pos: [-140.0, 6.2], dx: 0, dy: -74, text: 'Station 2 on Stone 1 (-141.6, 6.0)\nCovered rack + Sunny dusk pool (2 arrive)', colour: '#60a5fa' },
            { pos: [-160.5, 6.2], dx: 0, dy: -74, text: 'Station 3 on Stone 2 (-162.6, 6.0)\nCovered 3+3 + flat belt', colour: '#a78bfa' },
            { pos: [-159.0, 8.4], dx: 20, dy: 72, text: 'Resettable test strip (up to 9 wooden beads)\nOff main racks for extra practice', colour: '#4ade80' },
        ],
    },
};
