// Spot 4: Mara's brake (18 m six-metre landing, 10 north-facing lamps, bench rail of spare braces)
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-windmill-v2 (mill.glb).
// NO Gearling at the controls!
// Console placement from spot-answers-2026-12-12/math/FOR-THE-WORLD.md §1 & BRAKE.md:
//   Group at (-91.72, 18.00, -46.310), turned 180 deg to face north (-Z).
//   Oak top 2.70 wide x 0.460 deep x 0.13 thick, centre (-91.72, 18.70, -45.765), surface y = 18.765.
//   Ten bays pitch 0.24 m: bay_0 on left/east (x = -90.64) .. bay_9 on right/west (x = -92.80), globe y = 19.37, z = -45.72.
//   Dial 0-10 at (-91.72, 18.81, -46.005). Brake pivot west at (-92.97, 19.00, -45.89).

const DECK_Y = 18.00;
const CX = -91.72;

function brakeConsoleProps({ lit = 7, darkSet = 1, dialText = '8', includeSpareRail = false, spareDark = 5, sparePale = 3 } = {}) {
    const out = [
        // Oak bench top: 2.70 x 0.13 x 0.46 m, surface y = 18.765, z = -45.995..-45.535
        { id: 'brake.bench.top', kind: 'box', pos: [CX, 18.70, -45.765], size: [2.70, 0.13, 0.46], colour: '#7f5331' },
        { id: 'brake.bench.brass', kind: 'box', pos: [CX, 18.765, -45.985], size: [2.70, 0.045, 0.035], colour: '#d3a44a', metalness: 0.6 },
        { id: 'brake.trestle.e', kind: 'box', pos: [CX + 1.026, 18.318, -45.765], size: [0.13, 0.635, 0.40], colour: '#664126' },
        { id: 'brake.trestle.w', kind: 'box', pos: [CX - 1.026, 18.318, -45.765], size: [0.13, 0.635, 0.40], colour: '#664126' },
        // Backboard carrying 10 lamp bays (2.40 m wide, uprights +-1.26, cap +-1.28)
        { id: 'brake.backboard', kind: 'box', pos: [CX, 19.12, -45.64], size: [2.56, 0.70, 0.06], colour: '#6f482b' },
        { id: 'brake.cap', kind: 'box', pos: [CX, 19.49, -45.64], size: [2.58, 0.06, 0.12], colour: '#5d3b22' },
        // 0-10 Brass Dial at (-91.72, 18.81, -46.005) facing north (-Z)
        { id: 'brake.dial.body', kind: 'cylinder', pos: [CX, 18.88, -45.96], size: [0.24, 0.08, 0.24], colour: '#c99b49', rot: [90, 0, 0], metalness: 0.55 },
        { id: 'brake.dial.face', kind: 'box', pos: [CX, 18.88, -46.005], size: [0.18, 0.18, 0.015], text: dialText, bg: '#f4eedf', fg: '#23201b', border: '#b38332', circle: true },
        // Brake lever west of bay 9: pivot (-92.97, 19.00, -45.89), arm leaning up-west to grip tip (-93.036, 19.311, -45.89)
        { id: 'brake.lever.base', kind: 'box', pos: [-92.97, 18.88, -45.89], size: [0.14, 0.24, 0.14], colour: '#464d56', metalness: 0.5 },
        { id: 'brake.lever.arm', kind: 'box', pos: [-93.005, 19.155, -45.89], size: [0.036, 0.34, 0.036], rot: [0, 0, 12], colour: '#3d444d', metalness: 0.55 },
        { id: 'brake.lever.grip', kind: 'cylinder', pos: [-93.036, 19.311, -45.89], size: [0.055, 0.13, 0.055], rot: [90, 0, 0], colour: '#b84c35' },
    ];

    // Ten lamp bays: bay_0 on east/left (x = -90.64) .. bay_9 on west/right (x = -92.80), pitch 0.24 m
    for (let i = 0; i < 10; i++) {
        const bx = CX + (4.5 - i) * 0.24;
        const isLit = i < lit;
        const isDark = !isLit && i < lit + darkSet;
        const colour = isLit ? '#ffd25c' : isDark ? '#594b3a' : '#9aa6b2';
        const opts = isLit
            ? { emissive: '#ffbe2e', emissiveIntensity: 1.4, gloss: 0.6 }
            : isDark
                ? { gloss: 0.25 }
                : { opacity: 0.42, gloss: 0.5 };
        out.push({
            id: `lamp.bay.${i}`,
            kind: 'sphere',
            pos: [bx, 19.37, -45.72],
            size: [0.16, 0.16, 0.13],
            colour,
            ...opts,
        });
        // Bay socket below globe
        out.push({
            id: `lamp.socket.${i}`,
            kind: 'cylinder',
            pos: [bx, 19.24, -45.72],
            size: [0.11, 0.08, 0.11],
            colour: '#c49642',
            metalness: 0.55,
        });
    }

    // Four dark + three pale braces seated flush along the four real windmill sail spars (angles 45.8, 135.8, 225.8, 315.8 deg)
    const hub = [-85.4242, 25.1874, -44.10];
    const sailAngles = [45.8, 135.8, 225.8, 315.8];
    // 4 dark old braces (one per sail near inner spar) + 3 pale new braces (on first 3 sails outer spar)
    for (let s = 0; s < 4; s++) {
        const a = (sailAngles[s] * Math.PI) / 180;
        const rDark = 3.0;
        out.push({
            id: `rotor.brace.dark.${s + 1}`,
            kind: 'box',
            pos: [hub[0] + Math.cos(a) * rDark, hub[1] + Math.sin(a) * rDark, hub[2] + 0.55],
            size: [1.20, 0.24, 0.16],
            rot: [0, 0, sailAngles[s] + 90],
            colour: '#4a2d18',
        });
    }
    for (let s = 0; s < 3; s++) {
        const a = (sailAngles[s] * Math.PI) / 180;
        const rPale = 5.4;
        out.push({
            id: `rotor.brace.pale.${s + 1}`,
            kind: 'box',
            pos: [hub[0] + Math.cos(a) * rPale, hub[1] + Math.sin(a) * rPale, hub[2] + 0.55],
            size: [1.20, 0.24, 0.16],
            rot: [0, 0, sailAngles[s] + 90],
            colour: '#ebd19d',
        });
    }

    // Bench rail of spare dark and pale braces (for 2+3, 5+2, 3+3, 5+3, 2+2 without adding a 5th dark brace to rotor!)
    if (includeSpareRail) {
        // Mounted on a neat pickup bench rail at x = -90.25..-88.65, y = 18.00..18.88, z = -47.45 (or right above pickup)
        const rx0 = -92.55, ry = 18.86, rz = -47.85;
        out.push({ id: 'spare.rail.bench', kind: 'box', pos: [-91.60, 18.42, rz], size: [2.25, 0.84, 0.42], colour: '#6e492b' });
        out.push({ id: 'spare.rail.bar', kind: 'box', pos: [-91.60, 18.88, rz], size: [2.16, 0.05, 0.05], colour: '#c99b49', metalness: 0.55 });
        for (let i = 0; i < spareDark; i++) {
            out.push({
                id: `spare.dark.${i + 1}`,
                kind: 'box',
                pos: [rx0 + i * 0.22, ry + 0.16, rz],
                size: [0.13, 0.34, 0.09],
                colour: '#4a2d18',
            });
        }
        for (let i = 0; i < sparePale; i++) {
            out.push({
                id: `spare.pale.${i + 1}`,
                kind: 'box',
                pos: [rx0 + (spareDark + 0.45 + i) * 0.22, ry + 0.16, rz],
                size: [0.13, 0.34, 0.09],
                colour: '#ebd19d',
            });
        }
    }
    return out;
}

export default {
    folder: '04-mara-brake',
    title: '04 · Mara\'s Brake (18 m Landing, 10 North-Facing Lamps & Spare Brace Rail)',
    worldPieces: ['island', 'mill'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-dual-camera-rotor-and-console',
            title: 'Brake test · Dual live cameras: 4 dark + 3 pale rotor braces above, 10 lamps (8 set) below',
            beat: 'Six-metre landing at y=18 m. No Gearling at controls. Top 54% shows rotor with 4 dark and 3 pale braces. Middle 34% shows 10 north-facing lamps (8 set against 7 braces: 7 gold lit, 1 dark unlit, 2 empty rings — no equation on miss), dial, and brake lever on right. Bottom 12% caption strip.',
            caption: 'Set the lamps to match the braces on the sails, then pull the brake.',
            camLabel: 'Cam 1: Dual Sails + Console',
            boy: { pos: [-91.36, DECK_Y, -46.28], yaw: 15, pose: 'reach-right' },
            props: brakeConsoleProps({ lit: 7, darkSet: 1, dialText: '8', includeSpareRail: false }),
            gearlings: [],
            extras: [{ id: 'tassel', kind: 'tassel', pos: [-90.58, 19.02, -46.22], yaw: -165 }],
            cameras: [
                // Top 54%: Sails camera from math FOR-THE-WORLD §1
                {
                    name: 'sails',
                    label: 'Cam 1A: Sails',
                    rect: [0, 0.46, 1, 0.54],
                    eye: [-85.2785, 28.5244, -20.8336],
                    aim: [-85.4242, 25.1874, -44.6000],
                    vfov: 53,
                    clearColor: '#6ca9dc',
                },
                // Middle 34%: Controls orthographic camera from BRAKE.md (1.20 m vertical span, 32 deg down)
                {
                    name: 'controls',
                    label: 'Cam 1B: Controls',
                    rect: [0, 0.12, 1, 0.34],
                    ortho: true,
                    orthoHeight: 0.62,
                    eye: [-91.81, 20.24, -47.80],
                    aim: [-91.81, 19.065, -45.92],
                    clearColor: '#506478',
                },
                // Bottom 12%: Clean matte caption reserve backdrop (layers=[] renders zero geometry)
                {
                    name: 'caption-band',
                    label: 'Caption Band',
                    rect: [0, 0, 1, 0.12],
                    ortho: true,
                    orthoHeight: 1,
                    layers: [],
                    eye: [0, 0, 0],
                    aim: [0, 0, -1],
                    clearColor: '#161b22',
                },
            ],
            safe: { left: 0.03, top: 0.02, right: 0.97, bottom: 0.88 },
            targets: [
                // Project all 10 lamp globes, dial, and brake lever through camera 1 (controls strip)
                ...Array.from({ length: 10 }, (_, i) => ({
                    id: `lamp.bay.${i}`,
                    label: `Lamp bay ${i}`,
                    cameraIndex: 1,
                    touchPoint: [CX + (4.5 - i) * 0.24, 19.37, -45.72],
                    reach: false,
                })),
                { id: 'brake.dial.face', label: '0-10 Brass dial', cameraIndex: 1, touchPoint: [CX, 18.88, -46.005], reachKind: 'grip' },
                { id: 'brake.lever.grip', label: 'Brake lever grip (start)', cameraIndex: 1, touchPoint: [-93.036, 19.311, -45.89], reachKind: 'grip' },
            ],
        },
        {
            id: '02-bench-rail-spare-braces',
            title: 'Later loads · Bench rail of spare dark and pale braces (5 + 3) beside console, no Gearling',
            beat: 'For later addition loads (2+3, 5+2, 3+3, 5+3, 2+2), pickup switches to a small bench rail of spare dark and pale braces on the 18 m landing without adding a 5th dark brace to the rotor. No Gearling at controls.',
            caption: 'Check the brake with five dark and three pale spare braces on the rail.',
            camLabel: 'Cam 2: Spare Brace Rail',
            boy: { pos: [-92.58, DECK_Y, -46.92], yaw: 125, pose: 'step-work' },
            props: brakeConsoleProps({ lit: 0, darkSet: 0, dialText: '0', includeSpareRail: true, spareDark: 5, sparePale: 3 }),
            gearlings: [],
            extras: [],
            camera: { eye: [-89.45, 20.15, -46.65], aim: [-91.75, 18.88, -47.20], vfov: 44 },
            targets: [
                { id: 'spare.dark.group', label: 'Five dark spare braces on rail', bounds: { min: [-92.62, 18.85, -47.90], max: [-91.60, 19.20, -47.80] }, reach: false },
                { id: 'spare.pale.group', label: 'Three pale spare braces on rail', bounds: { min: [-91.42, 18.85, -47.90], max: [-90.84, 19.20, -47.80] }, reach: false },
                { id: 'brake.dial.face', label: '0-10 Brass dial', touchPoint: [CX, 18.88, -46.005], reachKind: 'grip' },
                { id: 'brake.lever.grip', label: 'Brake lever grip', touchPoint: [-93.036, 19.311, -45.89], reachKind: 'grip' },
            ],
        },
    ],
    topDown: {
        fromAsk: '02-bench-rail-spare-braces',
        center: [-91.75, DECK_Y, -47.00],
        halfHeight: 3.1,
        y: 34,
        zones: [
            { x0: -93.07, z0: -45.995, x1: -90.37, z1: -45.535, fill: 'rgba(250,204,21,0.18)', stroke: '#facc15', dash: '6,4' },
            { x0: -92.73, z0: -48.06, x1: -90.47, z1: -47.64, fill: 'rgba(96,165,250,0.18)', stroke: '#60a5fa', dash: '6,4' },
        ],
        boys: [
            { pos: [-91.36, DECK_Y, -46.28], yaw: 15, leftShoulder: [-91.27, 18.85, -46.30], rightShoulder: [-91.45, 18.85, -46.26], label: 'Dial stand' },
            { pos: [-93.45, DECK_Y, -46.25], yaw: 85, leftShoulder: [-93.45, 18.85, -46.34], rightShoulder: [-93.45, 18.85, -46.16], label: 'Brake stand' },
        ],
        labels: [
            { pos: [-91.72, -45.76], dx: 18, dy: 52, text: '10-lamp console (2.70 x 0.46 m)\nFaces north · y=18.765 surface · NO Gearling', colour: '#fde047' },
            { pos: [-92.97, -45.89], dx: -26, dy: 44, text: 'Brake lever west of bay 9\nReach gap flagged (y=19.31 m)', colour: '#f87171' },
            { pos: [-91.36, -46.28], dx: 30, dy: -22, text: 'Boy dial stand (-91.36, -46.28)\nDial 0.36 m from R shoulder', colour: '#4ade80' },
            { pos: [-93.45, -46.25], dx: -24, dy: -46, text: 'Boy brake stand (-93.45, -46.25)\nApproach via z=-47.03 around hatch', colour: '#fb923c' },
            { pos: [-91.60, -47.85], dx: 24, dy: -42, text: 'Spare brace rail (5 dark + 3 pale)\nLater loads 2+3..5+3, rotor stays 4+3', colour: '#60a5fa' },
            { pos: [-92.60, -47.03], dx: -24, dy: -16, text: 'Ladder hatch exit\n(-92.60, 18, -47.03)', colour: '#cbd5e1' },
        ],
    },
};
