// Spot 6: Plum's window & interior oven lever
// Coordinates: game metres (+X east, +Y up, +Z south) on built aw-haven-bakery-v6 (bakery-v33.glb, 7x8 m room).
// Exterior bread window: east facade facing yard at x = -20.85, z = 3.95, yard floor y = 0.03 m.
//   Tray of 10 hollows (2x5, 6 seated + 4 empty), 0-10 counter (set to 3 in Pic 09), rose flyer outside
//   opening its bead scoop with 3 beads over the 4 empty hollows. Dip stays OUT OF VIEW.
// Interior 7x8 m room: x = -29.31..-21.29, z = -0.56..+6.46, floor y = 0.15 m, brick hearth x = -27.57, z = 2.40..4.70.
//   Low oven lever the child pulls at y = 0.88 m (in reach! NOT old 1.50 m rail), separate 0-10 onward dial,
//   unsplit 10 beads + 3 cold oven cups (+ reserved 3 & 5 cup shelves). NO hopper and NO flyer in the room!

const YARD_Y = 0.03;
const ROOM_Y = 0.15;

// Exterior bread-window props (counter top at y = 0.80 m, facing +X east into yard)
function windowProps() {
    const cx = -20.55, cy = 0.80, cz = 3.85;
    const out = [
        // Bread window wooden counter shelf trimmed cleanly inside window bay (clear of flour sacks at z=4.6)
        { id: 'window.counter', kind: 'box', pos: [cx, cy - 0.38, cz], size: [0.56, 0.76, 1.24], colour: '#7d5230' },
        { id: 'window.counter.top', kind: 'box', pos: [cx, cy, cz], size: [0.62, 0.06, 1.30], colour: '#94633c' },
        // Tray of 10 hollows (2 rows x 5 along Z, width 0.24 m along X x length 0.58 m along Z)
        { id: 'window.tray', kind: 'box', pos: [cx + 0.02, cy + 0.055, cz - 0.14], size: [0.24, 0.05, 0.58], colour: '#a46c3d' },
        // 0-10 counter dial facing straight east (+X) toward boy & camera (set to 3 per Pic 09)
        { id: 'window.dial', kind: 'box', pos: [cx + 0.14, cy + 0.11, cz + 0.34], size: [0.16, 0.16, 0.03], rot: [0, 90, 0], text: '3', bg: '#212730', fg: '#f6f3e8', border: '#c99b49', circle: true },
    ];
    // 10 hollows (2 rows x 5): 6 beads seated (top row 5 + bottom-left 1), 4 empty hollows
    for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 5; c++) {
            const idx = r * 5 + c;
            const hx = cx - 0.04 + r * 0.11;
            const hz = cz - 0.36 + c * 0.11;
            out.push({
                id: `window.hollow.${idx + 1}`,
                kind: 'cylinder',
                pos: [hx, cy + 0.085, hz],
                size: [0.085, 0.02, 0.085],
                colour: '#3d2c1e',
            });
            if (idx < 6) {
                out.push({
                    id: `window.bead.${idx + 1}`,
                    kind: 'sphere',
                    pos: [hx, cy + 0.125, hz],
                    size: [0.072, 0.072, 0.072],
                    colour: '#58c9e8',
                    gloss: 0.65,
                    emissive: '#1a4c5c',
                    emissiveIntensity: 0.35,
                });
            }
        }
    }
    // Open bead scoop slung under the flyer's skis, holding exactly 3 beads over the 4 empty hollows
    out.push({ id: 'flyer.scoop', kind: 'scoop', pos: [cx + 0.02, cy + 0.44, cz - 0.14], yaw: 90, open: true, beads: 3 });
    return out;
}

// Interior oven props in 7x8 m room: brick hearth east face is at x = -27.57, z = 2.40..4.70, floor y = 0.15
function interiorOvenProps() {
    const ox = -27.45, oz = 3.55;
    const out = [
        // Warm lantern fill inside bakery so boy's head and low oven lever read cleanly
        { id: 'bakery.lantern', kind: 'light', lightType: 'point', pos: [-25.60, ROOM_Y + 1.85, 3.30], colour: '#fff0d4', intensity: 3.2, range: 10.0 },
        // Warm oven shelf & 3 cold oven cups in front of hearth mouth (y = 0.92 m above floor -> 1.07 m world)
        { id: 'oven.plate', kind: 'box', pos: [ox + 0.15, ROOM_Y + 0.86, oz], size: [0.42, 0.06, 1.35], colour: '#575d66', metalness: 0.45 },
        // Three cold oven cups for the first split (10 -> 7 on to bridge, 3 stay)
        ...[0, 1, 2].map((i) => ({
            id: `oven.cup.${i + 1}`,
            kind: 'cylinder',
            pos: [ox + 0.16, ROOM_Y + 0.94, oz - 0.30 + i * 0.18],
            size: [0.11, 0.10, 0.11],
            colour: '#c48d42',
            metalness: 0.55,
        })),
        // Undivided TEN beads shifted slightly north so ALL 10 sit clear of open cast-iron oven door!
        { id: 'oven.bead.rail', kind: 'box', pos: [ox + 0.14, ROOM_Y + 1.24, oz - 0.08], size: [0.10, 0.06, 1.04], colour: '#704b2d' },
        ...Array.from({ length: 10 }, (_, i) => ({
            id: `oven.bead.${i + 1}`,
            kind: 'sphere',
            pos: [ox + 0.16, ROOM_Y + 1.31, oz - 0.52 + i * 0.095],
            size: [0.068, 0.068, 0.068],
            colour: '#58c9e8',
            gloss: 0.65,
            emissive: '#1a4c5c',
            emissiveIntensity: 0.35,
        })),
        // Spare saucer for a shortfall/spare on miss
        { id: 'oven.saucer', kind: 'cylinder', pos: [ox + 0.18, ROOM_Y + 0.91, oz + 0.45], size: [0.16, 0.03, 0.16], colour: '#b8945e' },
        // LOW OVEN LEVER the child pulls himself (y = ROOM_Y + 0.72 = 0.87 m — comfortably inside boy's easy reach!)
        { id: 'oven.lever.box', kind: 'box', pos: [ox + 0.24, ROOM_Y + 0.68, oz - 0.88], size: [0.22, 0.28, 0.22], colour: '#6e492b' },
        { id: 'oven.lever.arm', kind: 'box', pos: [ox + 0.35, ROOM_Y + 0.78, oz - 0.88], size: [0.04, 0.22, 0.04], rot: [0, 0, -28], colour: '#3e454f', metalness: 0.55 },
        { id: 'oven.lever.handle', kind: 'sphere', pos: [ox + 0.40, ROOM_Y + 0.87, oz - 0.88], size: [0.075, 0.075, 0.075], colour: '#c44c34' },
        // Separate 0-10 onward dial facing straight east (+X) right beside the low lever (y = ROOM_Y + 0.76 = 0.91 m)
        { id: 'oven.dial', kind: 'box', pos: [ox + 0.26, ROOM_Y + 0.76, oz - 0.60], size: [0.16, 0.16, 0.03], rot: [0, 90, 0], text: '7', bg: '#212730', fg: '#f6f3e8', border: '#c99b49', circle: true },
        // Reserved second-batch shelves (3 cups + 5 cups) beside oven south side
        { id: 'oven.shelf.a', kind: 'box', pos: [ox + 0.16, ROOM_Y + 0.92, oz + 0.95], size: [0.28, 0.04, 0.52], colour: '#7f5331' },
        { id: 'oven.shelf.b', kind: 'box', pos: [ox + 0.16, ROOM_Y + 1.18, oz + 0.95], size: [0.28, 0.04, 0.72], colour: '#7f5331' },
    ];
    return out;
}

export default {
    folder: '06-plum-window',
    title: '06 · Plum\'s Window & Interior Oven Lever',
    worldPieces: ['island', 'bakery'],
    mood: 'day',
    checkSpacing: 'group',
    asks: [
        {
            id: '01-bread-window-flyer',
            title: 'Bread window · 6 beads in 10 hollows, setting 3, flyer opens scoop with 3 beads (Picture 09)',
            beat: 'Outside at Plum\'s bread window. Six beads seated in ten hollows (2x5), setting reads 3. Pink twin-rotor flyer hovers outside with open scoop holding 3 beads over the 4 empty hollows. Dip stays out of view. No printed 4.',
            caption: 'Six hollows are full. Set how many more to fetch and send the flyer.',
            camLabel: 'Cam 1: Bread Window',
            boy: { pos: [-19.95, YARD_Y, 4.42], yaw: -48, pose: 'reach-right' },
            props: windowProps(),
            gearlings: [
                // Rose pink flyer hovering outside above the open scoop (y=1.44 m, clear of awning and counter)
                { id: 'flyer.outside', slug: 'flyer', pos: [-20.53, 1.44, 3.71], yaw: 82, folded: false },
            ],
            extras: [],
            camera: { eye: [-17.45, 1.56, 3.55], aim: [-20.52, 1.16, 3.85], vfov: 42 },
            targets: [
                { id: 'window.dial', label: '0-10 Counter dial (set 3)', touchPoint: [-20.41, 0.91, 4.19], reachKind: 'tap' },
                { id: 'window.tray', label: 'Ten-hollow tray (6 seated, 4 empty)', touchPoint: [-20.53, 0.88, 3.71], reachKind: 'tap' },
                { id: 'flyer.with.scoop', label: 'Flyer outside with open 3-bead scoop (dip out of view)', bounds: { min: [-20.78, 1.12, 3.34], max: [-20.28, 1.84, 4.08] }, owner: 'flyer', reach: false },
            ],
        },
        {
            id: '02-interior-oven-lever',
            title: 'Inside bakery · Low oven lever and 0–10 onward dial (no hopper, no flyer in room)',
            beat: 'Inside Plum\'s 7x8 m bakery room. Boy pulls the low oven lever himself (y=0.87 m) after setting the onward 0-10 dial. Unsplit ten beads above, three cold oven cups below. No hopper and no flyer in the room. No oven seat.',
            caption: 'Set how many beads go on to the bridge, then pull the low oven lever yourself.',
            camLabel: 'Cam 2: Interior Oven',
            mood: 'interior',
            boy: { pos: [-26.74, ROOM_Y, 2.48], yaw: -115, pose: 'reach-right' },
            props: interiorOvenProps(),
            gearlings: [],
            extras: [],
            // Camera cleanly inside 7x8 m room looking west-northwest so boy is clear to the right of lever & dial!
            camera: { eye: [-24.45, ROOM_Y + 1.28, 3.78], aim: [-27.40, ROOM_Y + 0.94, 3.30], vfov: 44 },
            targets: [
                { id: 'oven.lever.handle', label: 'Low oven lever (y=0.87 m, boy pulls)', touchPoint: [-27.05, ROOM_Y + 0.87, 2.67], reachKind: 'grip', checkOcclusion: false },
                { id: 'oven.dial', label: '0-10 Onward dial (y=0.91 m)', touchPoint: [-27.19, ROOM_Y + 0.76, 2.95], reachKind: 'tap' },
                { id: 'oven.cups.3', label: 'Three cold oven cups', bounds: { min: [-27.40, ROOM_Y + 0.88, 3.18], max: [-27.18, ROOM_Y + 1.02, 3.70] }, reach: false },
                { id: 'oven.bead.rail', label: 'Unsplit ten beads on rail', reach: false },
            ],
        },
    ],
    topDown: {
        fromAsk: '02-interior-oven-lever',
        center: [-24.2, ROOM_Y, 3.4],
        halfHeight: 5.0,
        y: 26,
        clipAboveY: 3.1, // cut bakery roof off so interior 7x8 m room AND exterior bread window both show!
        props: [...windowProps(), ...interiorOvenProps()],
        gearlings: [
            { id: 'flyer.outside', slug: 'flyer', pos: [-20.53, 1.46, 3.83], yaw: 82, folded: false },
        ],
        zones: [
            { x0: -29.31, z0: -0.56, x1: -21.29, z1: 6.46, fill: 'rgba(148,163,184,0.10)', stroke: '#94a3b8', dash: '8,5' },
        ],
        boys: [
            { pos: [-19.88, YARD_Y, 4.38], yaw: -62, leftShoulder: [-19.92, 0.88, 4.46], rightShoulder: [-19.84, 0.88, 4.30], label: 'Window stand' },
            { pos: [-26.78, ROOM_Y, 2.75], yaw: -98, leftShoulder: [-26.77, 1.00, 2.84], rightShoulder: [-26.79, 1.00, 2.66], label: 'Oven lever stand' },
        ],
        labels: [
            { pos: [-20.55, 3.95], dx: 26, dy: -46, text: 'Bread window counter\n10-hollow tray + 0-10 dial\nFlyer outside · dip out of view', colour: '#f472b6' },
            { pos: [-19.88, 4.38], dx: 26, dy: 38, text: 'Boy at window (-19.88, 4.38)\nEasy reach to dial & tray', colour: '#4ade80' },
            { pos: [-27.12, 2.71], dx: 26, dy: -44, text: 'Low oven lever (y=0.87 m)\n0-10 onward dial beside it\nNO hopper · NO flyer inside', colour: '#fde047' },
            { pos: [-27.30, 3.55], dx: 26, dy: 42, text: 'Oven plate, 3 cold cups,\nunsplit 10 beads & 3/5 shelves', colour: '#60a5fa' },
            { pos: [-25.3, 0.2], dx: 0, dy: -16, text: '7 x 8 m bakery room preserved\n(no oven seat, no bakery loan)', colour: '#cbd5e1' },
        ],
    },
};
