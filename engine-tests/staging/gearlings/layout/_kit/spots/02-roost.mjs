// Rafi's work spot. Metres, Y up, +Z south. Faces and fingers share one piece ID.
// The survey primitives replace the stand and its unreachable overhead decorations.
// The isolated hand shots use a second camera on the same world and the same actor.
const DECK = 0.116, YARD = 0.06;
const timber = '#864e31', edge = '#593626', brass = '#e4ad4e', ink = '#173444';
const solid = (id, kind, pos, size, colour, opts = {}) => ({ id, kind, pos, size, colour, ...opts });
const box = (id, pos, size, colour, opts) => solid(id, 'box', pos, size, colour, opts);
const ball = (id, pos, size, colour) => solid(id, 'sphere', pos, size, colour);
const round = (id, pos, size, colour, opts) => solid(id, 'cylinder', pos, size, colour, opts);
const view = (id, options) => ({ id, reach: false, ...options });
const stand = (pos, yaw, drop = 0, side = 'R') => ({ pos, yaw, side, drop });
const hand = (id, feet, face, options) => ({ id, stand: feet, face, reachKind: 'tap', ...options });
const grip = (id, feet, face, options) => hand(id, feet, face, { reachKind: 'grip', ...options });
const camera = (name, aim, offset, width, rect = [0, 0, 1, 1]) => ({
    name, aim, rect, eye: aim.map((v, i) => v + offset[i]), ortho: true,
    orthoHeight: width * 1080 * rect[3] / (2 * 1920 * rect[2]),
});
const crew = ['lift', 'rover', 'lamp', 'crawler', 'flyer', 'hopper', 'digger', 'tractor', 'grabber', 'paddleboat'];
const pad = crew.map((slug, i) => {
    const pos = [((i % 5) - 2) * 0.64, i < 5 ? 1.2 : 0.4, -0.274];
    const id = 'pad.' + (i + 1);
    // A deep upper shelf cuts through the rising hand. Keep 20 mm beyond the block.
    const depth = i < 5 ? 0.24 : 0.436;
    return {
        seat: box(id + '.empty', [pos[0], pos[1] - 0.03, pos[2]], [0.436, 0.06, depth], '#d8a35f'),
        friend: { id: id + '.' + ({ lamp: 'sunny', digger: 'rusty' }[slug] || slug), slug, pos, folded: true },
    };
});
function touchPad(i) {
    const { id, pos: [x] } = pad[i].friend;
    const left = i === 4 || i === 9;
    const offset = i < 5 ? 0.3 : 0.357;
    const feet = stand([x + (left ? offset : -offset), DECK, i < 5 ? 0.126 : 0.172], left ? -155 : 155,
        i < 5 ? 0 : 0.241, left ? 'L' : 'R');
    // Below the eye bezels on the high row. Touch the front edge of the low blocks' tops.
    return hand(id, feet, 'south', { liftFraction: i < 5 ? 0.25 : 1 });
}

const rackX = -4.33, rackZ = 0.24;
const bells = Array.from({ length: 10 }, (_, i) => {
    const n = i + 1;
    const x = rackX + (i % 5 - 2) * 0.36, y = n <= 5 ? 1.03 : 0.63;
    // The marked striker plate belongs to its own bell. Touch its lower edge below the digit.
    const plate = box('bell.' + n, [x, y, rackZ + 0.129], [0.182, 0.156, 0.02], ink,
        { text: String(n), bg: ink, fg: '#fff4d6', border: brass });
    return [
        solid('shell.' + n, 'cone', [x, y + 0.063, rackZ], [0.24, 0.275, 0.24], brass),
        round('rim.' + n, [x, y - 0.075, rackZ], [0.256, 0.035, 0.256], brass),
        ball('tongue.' + n, [x, y - 0.114, rackZ], [0.074, 0.074, 0.074], edge),
        plate,
    ];
});
const plates = bells.map(parts => parts.at(-1));
function tapBell(n, cameraIndex) {
    const { id, pos: [x, , z] } = plates[n - 1];
    return hand(id, stand([x - 0.33, YARD, z + 0.25], 132, n <= 5 ? 0 : 0.2), 'south',
        { liftFraction: 0.09, cameraIndex });
}
const rack = [
    ...[-1, 1].map(s => box('rack.post.' + s, [rackX + s * 0.911, 0.692, rackZ], [0.08, 1.264, 0.1], timber)),
    ...[0.82, 1.22].map(y => box('rack.bar.' + y, [rackX, y, rackZ], [1.89, 0.055, 0.085], edge)),
    box('rack.panel', [rackX, 0.839, rackZ - 0.141], [1.806, 0.883, 0.046], '#3b646c'),
    box('rack.sill', [rackX, 0.408, rackZ - 0.04], [1.888, 0.051, 0.222], edge),
    box('rack.cornice', [rackX, 1.289, rackZ - 0.04], [1.966, 0.078, 0.315], '#915435'),
    ...bells.flat(),
];
// Controlled by the last accepted count. No additional hand action at the large chime.
const chime = ringing => [
    box('chime.support', [1.714, 2.077, -0.38], [0.084, 0.724, 0.078], timber),
    box('chime.beam', [1.714, 2.439, -0.18], [0.08, 0.06, 0.49], edge),
    solid('chime.bell', 'cone', [1.714, 2.25, -0.03], [0.394, 0.364, 0.394], brass),
    round('chime.rim', [1.714, 2.07, -0.03], [0.42, 0.044, 0.42], brass),
    ball('chime.tongue', [ringing ? 1.59 : 1.714, 2.011, -0.03], [0.108, 0.119, 0.113], edge),
];

const post = { x: 0.956, z: -0.01, lipY: 1.18, width: 0.11 };
const lip = box('climb.lip', [post.x, post.lipY, post.z], [0.15, 0.06, 0.15], '#ebc984');
const frame = [
    box('yard', [0.3, 0.018, -0.3], [13.4, 0.068, 11.4], '#857b68'),
    ...Array.from({ length: 9 }, (_, i) => box('yard.paving.' + i,
        [0.3, 0.056, -6 + (i + 0.5) * (11.4 / 9)], [13.4, 0.008, 11.4 / 9], ['#a09788', '#a39a8b', '#a19889'][i % 3])),
    box('green', [0, -0.14, -10], [48, 0.28, 34], '#7f9d62'),
    ...Array.from({ length: 24 }, (_, i) => ball('hedge.' + i, [i * 0.68 - 8, 0.06, -6.6 - 0.6 * Math.cos(i)],
        [1.55, 1.28 + 0.54 * Math.sin(i * 0.87), 1.2], ['#577a51', '#729354', '#688785'][i % 3])),
    box('deck.base', [0, 0.061, -0.3], [4.6, 0.072, 2.6], edge),
    ...Array.from({ length: 20 }, (_, i) => box('deck.plank.' + i,
        [-2.185 + i * 0.23, 0.106, -0.3], [0.227, 0.02, 2.6], ['#b77b4d', '#c48859', '#c19161'][i % 3])),
    ...[-1, 1].flatMap(s => [
        round('frame.post.' + s, [s * 1.66, 0.986, -0.274], [0.238, 1.74, 0.24], timber),
        ball('frame.crown.' + s, [s * 1.66, 1.857, -0.274], [0.157, 0.157, 0.157], brass),
        ...[0.287, 1.103, 1.722].map(y => round('frame.binding.' + s + '.' + y,
            [s * 1.66, y, -0.274], [0.248, 0.046, 0.252], brass)),
        box('frame.shoe.' + s, [s * 1.66, 0.196, -0.274], [0.335, 0.16, 0.41], '#79746a'),
    ]),
    box('frame.cap', [0, 1.8, -0.274], [3.62, 0.106, 0.23], timber),
    ...[0.28, 1.08].map(y => box('frame.beam.' + y, [0, y, -0.274], [3.19, 0.12, 0.174], edge)),
    ...pad.map(p => p.seat),
    ...[-1, 1].map(s => box('climb.runner.' + s, [post.x + 0.172 * s, 0.695, 0.023],
        [0.054, 0.754, 0.044], '#754c2f')),
    ...[0.336, 1.037].map(y => box('climb.tie.' + y, [post.x, y, -0.002],
        [0.388, 0.05, 0.044], edge)),
    box('climb.post', [post.x, (DECK + 1.15) / 2, post.z], [post.width, 1.15 - DECK, post.width], timber), lip,
    ...[2.5, 3.95].map(x => box('fence.post.' + x, [x, 0.48, -1.65], [0.1, 0.84, 0.1], timber)),
    ...[0.4, 0.74].map(y => box('fence.rail.' + y, [3.225, y, -1.65], [1.55, 0.08, 0.05], timber)),
    ...rack,
];
const slateX = 4.1;
const slate = (tally) => [
    box('slate.post', [slateX - 0.21, 0.623, 0.219], [0.093, 1.126, 0.09], timber),
    box('slate.back', [slateX, 0.82, 0.265], [0.592, 0.63, 0.076], edge),
    box('slate.face', [slateX, 0.82, 0.315], [0.524, 0.56, 0.024], ink,
        { text: tally ? String(tally) : '', tally, bg: ink, fg: '#fff9ed', border: '#c18c4b' }),
];
// Leave the upper five physically present when covered. Full overlap in depth at every camera.
const cover = [
    box('roost.cover', [0, 1.24, -0.06], [3.26, 0.74, 0.06], '#225275'),
    box('roost.cover.top', [0, 1.56, -0.24], [3.26, 0.08, 0.42], '#204461'),
    ...[-1, 1].map(s => box('roost.cover.binding.' + s, [s * 1.565, 1.249, -0.025], [0.022, 0.694, 0.012], '#7198a2')),
    box('roost.cover.hem', [0, 0.891, -0.024], [3.26, 0.042, 0.012], '#b9965c'),
];
// A 1.10 m faceless figure at the height of aw-rafi.
function rafi(x, y, z) {
    return [
        ball('rafi.head', [x, y + 0.927, z], [0.24, 0.25, 0.236], '#efbd96'),
        ball('rafi.hat', [x, y + 1.016, z], [0.279, 0.168, 0.263], '#cb8237'),
        round('rafi.coat', [x, y + 0.637, z], [0.286, 0.392, 0.211], '#a9472b'),
        round('rafi.denim', [x, y + 0.477, z], [0.301, 0.216, 0.234], '#375272'),
        ...[-1, 1].flatMap(s => [
            round('rafi.sleeve.' + s, [x + s * 0.173, y + 0.658, z], [0.081, 0.328, 0.081], '#9e4331'),
            ball('rafi.hand.' + s, [x + s * 0.173, y + 0.478, z], [0.088, 0.107, 0.088], '#efbd96'),
            round('rafi.leg.' + s, [x + s * 0.076, y + 0.235, z], [0.124, 0.384, 0.124], '#375272'),
            box('rafi.foot.' + s, [x + s * 0.076, y + 0.049, z], [0.125, 0.098, 0.161], edge),
        ]),
    ];
}
const flyer = { id: 'flyer.open', slug: 'flyer', pos: [2.52, 1.44, 0.35], yaw: -35, size: [0.772, 0.399, 0.574] };
const crawler = { id: 'crawler.climbing', slug: 'crawler', pos: [post.x, 0.875, post.z + post.width / 2],
    yaw: 180, pitch: -90, size: [0.391, 0.304, 0.511] };
const hookY = lip.pos[1] + lip.size[1] / 2;
const gripZ = crawler.pos[2] + 0.21, bendZ = lip.pos[2] - lip.size[2] / 2 - 0.018;
const hookBase = crawler.pos[1] + 0.16;
const hook = [
    round('crawler.mount', [crawler.pos[0], crawler.pos[1] + 0.12, gripZ], [0.085, 0.17, 0.085], edge),
    box('crawler.arm', [post.x, (hookY + hookBase) / 2, gripZ], [0.045, hookY - hookBase + 0.04, 0.045], '#8b5622'),
    box('crawler.hook', [post.x, hookY + 0.02, (gripZ + bendZ) / 2], [0.05, 0.04, gripZ - bendZ + 0.036], '#dc8227'),
    box('crawler.return', [post.x, hookY - 0.014, bendZ], [0.046, 0.102, 0.036], '#dc8227'),
];
const hopper = { id: 'waiting.hopper', slug: 'hopper', pos: [-1.28, DECK, 0.705], size: [0.4035, 0.3264, 0.3701] };
const pair = [
    { id: 'line.rusty', slug: 'digger', pos: [-0.02, YARD, 2.11], yaw: 34, size: [0.35, 0.569, 0.705] },
    { id: 'line.tractor', slug: 'tractor', pos: [0.866, YARD, 2.11], yaw: -36, size: [0.41, 0.31, 0.666] },
];
const watchers = [
    { id: 'watch.grabber', slug: 'grabber', pos: [2.821, YARD, -1.155], yaw: -17, size: [0.367, 0.578, 0.636] },
    { id: 'watch.boat', slug: 'paddleboat', pos: [3.47, YARD, -1.125], yaw: -14, size: [0.4084, 0.3404, 0.7839] },
];
const nextPair = [
    { ...watchers[0], id: 'line.grabber', pos: [0.79, YARD, 2.11], yaw: 37 },
    { ...watchers[1], id: 'waiting.boat', pos: [1.72, YARD, 2.11], yaw: -31 },
];
const whistle = [
    round('whistle.home', [1.72, 0.96, -0.062], [0.062, 0.18, 0.062], brass, { rot: [90, 0, 0] }),
    round('whistle.prop', [1.72, 0.9, 0.02], [0.043, 0.113, 0.043], '#efbf57'),
    ball('whistle.cap', [1.72, 0.854, 0.02], [0.067, 0.067, 0.067], brass),
];

// Floor pivots are asymmetric. Project all four corners relative to the actual axle,
// including the boat's rudder and both paddles. Keep the kerb out of the support test.
const depth = { paddleboat: [-0.4028, 0.3811], grabber: [-0.357, 0.279],
    tractor: [-0.416, 0.25], digger: [-0.239, 0.466], flyer: [-0.3595, 0.215] };
function envelope(g) {
    const angle = g.yaw * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const corners = [-0.5, 0.5].flatMap(k => depth[g.slug].map(z => {
        const x = k * g.size[0];
        return [x * c + z * s, z * c - x * s];
    }));
    const [x, , z] = g.pos;
    const dx = corners.map(p => p[0]), dz = corners.map(p => p[1]);
    return {
        left: x + Math.min(...dx), right: x + Math.max(...dx),
        back: z + Math.min(...dz), front: z + Math.max(...dz),
        screenSize: [2 * Math.max(...dx.map(Math.abs)), g.size[1], 2 * Math.max(...dz.map(Math.abs))],
    };
}
for (const group of [pair, watchers, nextPair]) {
    const [a, b] = group.map(envelope);
    if (a.right >= b.left) throw Error('Waiting friends touch');
    for (const body of group) {
        const p = envelope(body);
        const onPaving = body.pos[1] === YARD && p.back >= -6 && p.front <= 5.4 && p.left >= -6.4 && p.right <= 7;
        const free = group === watchers ? p.left > 2.507 && p.back > -1.6 : p.back > 1.202;
        if (!onPaving || !free) throw Error('Floor or fence conflict at ' + body.id);
    }
}
const idle = { pos: [-2.03, DECK, 0.55], yaw: 125 };
function scene(id, title, beat, caption, input = {}) {
    const { seated = 3, tally = 0, covered = false, extra = [], props = [], boy = idle,
        contacts = [], active, chosen = 0, choice = false, detail, targets = [] } = input;
    const friends = pad.slice(0, seated).map(p => p.friend);
    const touch = new Map(contacts.map(t => [t.id, t]));
    const countTargets = pad.slice(covered ? 5 : 0).map(({ friend, seat }, i) => {
        if (i + (covered ? 5 : 0) >= seated) return view(seat.id);
        return touch.get(friend.id) || view(friend.id);
    });
    const cameras = [camera('roost', [choice ? 1.11 : 0.711, 0.65, -0.12],
        [0, extra.includes(hopper) || active === 'pad.6.hopper' ? 4.5 : 2.8, 10],
        choice ? 7.55 : 8.05, choice ? [0.34, 0.12, 0.66, 0.8] : undefined)];
    const selection = [];
    if (choice) {
        cameras.push(camera('all bells', [rackX, 0.765, rackZ], [0, 0.887, 4], 2.231, [0, 0.12, 0.34, 0.8]));
        selection.push(...plates.map((_, i) => tapBell(i + 1, 1)));
    } else if (chosen) {
        const [x, y, z] = plates[chosen - 1].pos;
        cameras.push(camera('hand on bell', [x - 0.014, y + 0.011, z], [0, 0.18, 4], 0.332, [0.03, 0.506, 0.149, 0.289]));
        selection.push(tapBell(chosen, 1));
    }
    if (detail) cameras.push(detail);
    return {
        id, title, beat, caption, cameras, active: chosen ? 'bell.' + chosen : active,
        boy: chosen || active ? undefined : boy,
        props: [...frame, ...chime(chosen === 10), ...slate(tally), ...whistle, ...(covered ? cover : []), ...props],
        gearlings: [...friends, ...extra],
        targets: [
            ...countTargets,
            touch.get('slate.face') || view('slate.face'),
            ...(covered ? [view('roost.cover')] : []),
            ...extra.map(g => touch.get(g.id) || view(g.id, depth[g.slug] ? { screenSize: envelope(g).screenSize } : {})),
            ...selection, ...targets, view('chime.bell'),
        ],
    };
}

// Built bakery flat roof and rescue markers. Keep the trellis exit (-21.255, -2.6) free.
const roofY = 3.611;
const roofCrew = [
    { id: 'roof.crawler', slug: 'crawler', pos: [-21.535, roofY, -1.75], yaw: -65, size: [0.391, 0.304, 0.511] },
    { id: 'roof.flyer', slug: 'flyer', pos: [-21.335, roofY, -3.4], yaw: -90, size: [0.772, 0.399, 0.574] },
];
function roof(index) {
    // The caught lengths and loops are one removable snag. Show the grip at each end.
    const which = index ? 'flyer' : 'crawler';
    const props = [
        box('roof.stone', [-22.3925, roofY - 0.21, -2.36], [3.115, 0.42, 2.88], '#d2ad84'),
        box('roof.wall', [-22.3925, 1.58, -2.36], [3.01, 3.18, 2.76], '#ba7550'),
        ...[-3, -2.2].map(z => box('trellis.' + z, [-20.79, 1.91, z], [0.075, 3.81, 0.075], timber)),
        ...Array.from({ length: 12 }, (_, i) => box('rung.' + i, [-20.79, roofY - 0.08 - 0.29 * i, -2.6], [0.06, 0.056, 0.86], brass)),
    ];
    const targets = roofCrew.map(p => view(p.id));
    for (const body of roofCrew.slice(index)) {
        const [, , z] = body.pos;
        const x = body.pos[0] - 0.545;
        const name = body.id + '.snag';
        props.push(
            round(name + '.post', [x, roofY + 0.242, z], [0.08, 0.484, 0.08], timber),
            box(name + '.cord', [x + 0.215, roofY + 0.211, z], [0.454, 0.028, 0.042], '#dc7e3c',
                { rot: [0, 0, -28] }),
            round(name + '.wrap', [x, roofY + 0.28, z], [0.135, 0.052, 0.135], '#dc7e3c'),
            round(name, [x, roofY + 0.51, z], [0.083, 0.179, 0.083], '#f69d47', { rot: [90, 0, 0] }),
        );
        targets.push(grip(name, stand([x - 0.354, roofY, z - 0.092], 90, 0.26), 'west'));
    }
    return {
        id: index ? '09-roof-flyer' : '08-roof-crawler', title: 'Bakery roof · free the ' + which,
        beat: 'At the top of the trellis, take the caught cord off the roof peg beside the ' + which + '.',
        caption: 'Free the ' + which + '.', props, gearlings: roofCrew, targets,
        active: 'roof.' + which + '.snag',
        camera: camera('roof', [-21.881, roofY + 0.3, -2.435], [0, 7.6, 5], 6.12),
    };
}

// Same pier marker, east push and stand as engine-tests/greybox/src/spots.mjs.
// 88 × 95 × 90 cm open barrel, turned -90 degrees. Use the real west hoop segment.
function pier(pushed) {
    const x = 26.2624 + pushed, z = 13.0421, y = 1.027;
    const props = [
        ...Array.from({ length: 27 }, (_, i) => box('pier.plank.' + i, [25.1 + i * 0.205, y - 0.074, 13],
            [0.201, 0.148, 2.7], [timber, '#a77146', '#be865a'][i % 3])),
        box('pier.kerb', [27.8, 1.15, 14.333], [5.6, 0.246, 0.12], edge),
        round('pier.barrel.base', [x, y + 0.24, z], [0.828, 0.48, 0.808], edge),
    ];
    const steps = 24;
    for (let i = 0; i < steps; ++i) {
        const a = 2 * Math.PI * i / steps;
        const seg = (rx, rz, height) => [x - rx * Math.cos(a), y + height, z + rz * Math.sin(a)];
        const facing = { rot: [0, i * 360 / steps, 0] };
        props.push(box('pier.barrel.stave.' + i, seg(0.416, 0.406, 0.475), [0.044, 0.95, 0.109], i % 2 ? '#ce9050' : '#bd7638', facing));
        for (const h of [0.1, 0.72, 0.9]) {
            const id = i === 0 && h === 0.72 ? 'pier.barrel.push' : 'pier.barrel.hoop.' + i + '.' + h;
            props.push(box(id, seg(0.441, 0.431, h), [0.018, 0.046, 0.119], ink, facing));
        }
    }
    return {
        id: pushed ? '13-barrel-aside' : '12-barrel-push',
        title: pushed ? 'Pier · end of the push' : 'Pier · roll the barrel aside',
        beat: 'Contact the west side of the oak barrel on the pier. Only the search pose is reserved here.',
        caption: pushed ? 'The barrel is out of the way.' : 'Roll the barrel aside.',
        camera: camera('pier', [26.92, 1.56, 13], [-1.3, 3.4, 6], 4.176),
        props,
        gearlings: [{ id: 'pier.hopper', slug: 'hopper', pos: pushed ? [x + 0.861, y, z] : [x, y + 0.48, z], yaw: 0, size: hopper.size }],
        targets: [grip('pier.barrel.push', stand([25.48 + pushed, y, 13.042], 90), 'west'), ...(pushed ? [view('pier.hopper')] : [])],
        active: 'pier.barrel.push',
    };
}

const approach = { seated: 5, tally: 5, extra: [hopper] };
const first = { seated: 6, covered: true, tally: 5, extra: [...pair, ...watchers] };
const second = { seated: 8, covered: true, tally: 8, extra: nextPair };
const full = { seated: 10, tally: 10 };
const allBells = 'All ten plates are equal choices. Rest clear of the digits while deciding.';
const walkToSlate = hand('slate.face', stand([slateX - 0.404, YARD, 0.515], 132), 'south', { liftFraction: 0.3 });
const touchWaiting = hand(hopper.id, stand([-1.687, DECK, 0.76], 101, 0.36), 'top');
const seatedHopper = touchPad(5);
const hookView = {
    ...camera('hook at the lip', [post.x, 0.856, 0.103], [3.4, 1.5, 1.65], 1.14,
        [0.79, 0.624, 0.186, 0.302]),
    near: 3.594, far: 4.65,
};
const before = [touchPad(0), touchPad(1), touchPad(2)];
const firstTrial = 'Only Rusty parked. The tractor waits alone. Watchers stay at the fence. The slate holds five.';
const finalTrial = 'Only the grabber parked. The last pad is vacant. The boat waits on the paving. The slate holds eight.';

export default {
    folder: '02-roost', title: '02 · Rafi’s roost', fixed: true,
    worldPieces: [],
    asks: [
        scene('01-opening-three', 'Opening count · Picture 07',
            'Tap each folded friend once, in any order. Seven pads are empty. The slate stays blank until the bell is accepted.',
            'Touch each friend once.', { active: before[1].id, contacts: before }),
        scene('02-crawler-climb-flyer-open', 'Hook and climb · Picture 01',
            'Rafi stands beside the boy. Wheels still below the fourth pad, the hook catches the lip. The flyer stays out in the clear.',
            'Watch the climber.', {
                tally: 3, extra: [crawler, flyer], props: [...rafi(-2.724, YARD, 0.568), ...hook], detail: hookView,
                targets: [view('rafi.head'), view('crawler.hook', { cameraIndex: 1 })],
            }),
        scene('03-hopper-pad-six', 'After the jump · Picture 05',
            'Contact on the now seated hopper. The gust has covered the whole row. The slate still shows five.',
            'The hopper landed beside the covered group.', {
                seated: 6, tally: 5, covered: true, active: seatedHopper.id, contacts: [seatedHopper],
            }),
        scene('04-rusty-bell-seven', 'Short trial · Picture 02', firstTrial,
            'One friend is still waiting in line.', { ...first, seated: 7, extra: [pair[1], ...watchers], chosen: 7 }),
        scene('05-boat-bell-nine', 'Short trial · Picture 08', finalTrial,
            'The last pad is empty.', { ...second, seated: 9, extra: [nextPair[1]], chosen: 9 }),
        scene('06-opening-bells', 'Opening bell choice', allBells,
            'How many friends are on the stand?', { choice: true }),
        scene('07-accepted-three', 'Opening count accepted', 'Only after acceptance does Rafi write three marks and the total.',
            'Three are home.', { tally: 3, chosen: 3 }),
        roof(0), roof(1),
        scene('10-accepted-four', 'Crawler seated', 'Four marks. The flyer stays clear of the row until the next arrival.',
            'The climber makes four.', { seated: 4, tally: 4, extra: [flyer] }),
        scene('11-accepted-five', 'Flyer seated', 'Fold in open space before crossing the posts. All five are still visible.',
            'The flyer makes five.', { seated: 5, tally: 5 }),
        pier(0), pier(1),
        scene('14-touch-five', 'Count on · first touch', 'Step to the board. The hopper has not jumped. No cover yet.',
            'Tap the five on the board.', { ...approach, contacts: [walkToSlate], active: walkToSlate.id }),
        scene('15-touch-waiting', 'Count on · second touch',
            'Walk back from the board and crouch. The next count belongs to this touch. No jump or gust until contact.',
            'Now tap the hopper.', { ...approach, contacts: [touchWaiting], active: touchWaiting.id }),
        scene('16-first-pair', 'First pair waiting', allBells + ' Rusty and tractor in front. Watchers stay at the fence.',
            'How many will be on the pads when both park?', { ...first, choice: true }),
        scene('17-reset-six', 'Retry from six', 'Rusty rejoins the tractor before another selection. Five still covered.',
            'Both are back in line.', first),
        scene('18-accepted-eight', 'First pair parked',
            'On the accepted eight, both park. Keep the watchers at the fence until this result.',
            'Both parked together.', { ...second, extra: watchers, chosen: 8 }),
        scene('19-second-pair', 'Last pair waiting', allBells + ' The grabber and boat have come forward.',
            'How many will be on the pads when both park?', { ...second, choice: true }),
        scene('20-reset-eight', 'Retry from eight', 'Restore the last pair before retry. No change to the slate.',
            'Both are back in line.', second),
        scene('21-accepted-ten', 'Last boat parked', 'Only the exact final ten rings the large bell. The cover lifts.',
            'Everyone is home.', { ...full, chosen: 10 }),
        scene('22-recount', 'Separate recount', 'Count every friend in order once. The final bell press adds no count.',
            'Count the friends again.', { ...full, contacts: pad.map((_, i) => touchPad(i)) }),
        scene('23-whistle', 'Borrow Rafi’s whistle', 'After the recount, Rafi lends the whistle from its hook.',
            'Take the whistle.', { ...full, props: rafi(2.736, YARD, -0.03), active: 'whistle.prop',
                targets: [grip('whistle.prop', stand([2.021, DECK, 0.218], -127, 0, 'L'), 'south'), view('rafi.head')],
            }),
    ],
};
