import { group, type Shapes } from '../../game/morning/props.ts';
import { pad, type Point } from './stage-crew.ts';

type Node = ReturnType<typeof group>;
const brass = '#eba744', gold = '#ffdf8a', bark = '#593321', timber = '#925530', trim = '#c67942';
const sea = '#204b59', shadow = '#112d37', ink = '#263d47', white = '#fff9da';
export const suffix = (i: number) => String(i).padStart(2, '0');
export const plate = (n: number): Point => [-4.33 + ((n - 1) % 5 - 2) * .36, n < 6 ? 1.03 : .63, .379];
export const rope: Point = [-3.13, .68, .285];
export const paper: Point = [3.27, .88, .42];

// Stroke paths live on the objects, so orbiting, zooming or resizing keeps the
// numbers and the sketch on their surfaces. No extra screen layer or hit area.
function stroke(make: Shapes, parent: Node, colour: string, width: number, path: number[], z = 0) {
    for (let i = 2; i < path.length; i += 2) {
        const [x0, y0, x, y] = path.slice(i - 2, i + 2);
        const angle = Math.atan2(y - y0, x - x0) * 180 / Math.PI;
        make(parent, 'stroke', 'box', colour, (x0 + x) / 2, (y0 + y) / 2, z,
            Math.hypot(x - x0, y - y0) + width * .45, width, .002).setLocalEulerAngles(0, 0, angle);
    }
}
const numerals = [
    [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]],
    [[.4, 4.5, 2.2, 6, 2.2, 0], [.5, 0, 4, 0]],
    [[0, 4.5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]],
    [[0, 5, 1, 6, 3, 6, 4, 5, 3, 3.4, 1.5, 3.2], [3, 3.4, 4, 2, 4, 1, 3, 0, 1, 0, 0, 1]],
    [[3.2, 0, 3.2, 6, 0, 2, 4.3, 2]],
    [[4, 6, .3, 6, 0, 3, 2, 3.5, 3, 3.2, 4, 2, 4, 1, 3, 0, 1, 0, 0, .7]],
    [[3.7, 6, 2, 5.6, 0, 3.3, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1, 3, 0, 2]],
    [[0, 6, 4, 6, 1.2, 0]],
    [[1, 3, 0, 4, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3]],
    [[.7, 0, 2.5, .7, 4, 2.8, 4, 5, 3, 6, 1, 6, 0, 5, 0, 4, 1, 3, 3, 3, 4, 4]],
];
function number(make: Shapes, parent: Node, n: number, size: number) {
    for (const [i, digit] of [...String(n)].entries()) {
        const left = n < 10 ? -2 : (i === 0 ? -5 : 1);
        for (const path of numerals[Number(digit)]) {
            stroke(make, parent, white, size * .91, path.map((v, j) => (v + (j % 2 ? -3 : left)) * size), .002);
        }
    }
}

export function makeDrawing(parent: Node, make: Shapes) {
    const sheet = group(parent, 'Rafi.drawing', ...paper);
    sheet.setLocalEulerAngles(-8, -6, 2.5);
    make(sheet, 'backing', 'box', bark, 0, 0, -.022, .864, .712, .034);
    make(sheet, 'paper', 'box', '#ffedbf', 0, 0, -.004, .829, .676, .008);
    const chalk = (colour: string, width: number, points: number[], z = .004) => stroke(make, sheet, colour, width, points, z);
    // Plum's trellis and a climbing boy seen from behind. No human features.
    for (const x of [-.24, .04]) chalk(trim, .017, [x - .05, -.29, x + .037, .212]);
    for (let i = 0; i < 6; i++) {
        const y = -.254 + i * .087, x = -.278 + i * .015;
        chalk(trim, .013, [x, y, x + .28, y + .008]);
    }
    chalk('#ae4f37', .023, [-.38, .212, .135, .231, .257, .296]);
    chalk(ink, .021, [-.116, -.063, -.193, -.12, -.2, -.172, -.234, -.172], .009);
    chalk(ink, .021, [-.111, -.068, -.057, -.137, -.022, -.239, -.049, -.235], .009);
    chalk('#1d6675', .029, [-.145, .063, -.206, .133, -.19, .176], .009);
    chalk('#1d6675', .029, [-.077, .061, -.006, .02, .038, .088], .009);
    chalk('#1d6675', .095, [-.116, -.056, -.107, .066], .011);
    chalk('#bc452c', .021, [-.161, .072, -.067, .063, .033, .113, .106, .103], .014);
    make(sheet, 'back.of.head', 'sphere', '#d69667', -.103, .132, .018, .103, .11, .012);
    chalk('#66422a', .032, [-.151, .116, -.143, .168, -.107, .153, -.071, .18, -.057, .114], .03);
    chalk('#66422a', .024, [-.124, .12, -.112, .186, -.096, .148, -.082, .113], .032);
    chalk('#198884', .017, [.335, -.152, .257, -.15, .215, -.083, .291, -.049, .273, .016, .185, -.012, .156, .072, .224, .08], .012);
    chalk('#d78327', .021, [.222, .088, .254, .124, .222, .144, .193, .109, .222, .088], .015);
    sheet.enabled = false;
    return sheet;
}

// Stand-in for the world's roost. Uses the release names and the approved layout,
// including the narrower top shelves which keep the boy's reaching hand clear.
export function temporaryRoost(parent: Node, make: Shapes) {
    const root = group(parent, 'Rafi.roost');
    const box = (name: string, c: string, p: Point, size: Point) => make(root, name, 'box', c, ...p, ...size);
    const post = (name: string, c: string, p: Point, h: number, d: number) => make(root, name, 'cylinder', c, ...p, d, h, d);
    box('deck.base', bark, [0, .055, -.3], [4.6, .083, 2.6]);
    for (let i = 0; i < 20; i++) box('deck.plank.' + i, ['#be844a', '#c38d56', '#ae7548'][i % 3],
        [-2.185 + i * .23, .106, -.3], [.227, .02, 2.6]);
    for (const x of [-1.66, 1.66]) {
        post('frame.post', timber, [x, .986, -.274], 1.74, .238);
        post('frame.cap', brass, [x, 1.88, -.274], .12, .164);
        box('frame.shoe', '#777269', [x, .196, -.274], [.335, .16, .41]);
        for (const y of [.287, 1.103, 1.722]) post('frame.ring', brass, [x, y, -.274], .05, .252);
    }
    box('frame.beam', bark, [0, 1.80, -.274], [3.62, .108, .235]);
    for (const y of [.28, 1.08]) box('frame.rail', timber, [0, y, -.274], [3.19, .12, .174]);
    for (let n = 1; n <= 10; n++) {
        const [x, y, z] = pad(n), depth = n <= 5 ? .24 : .436;
        box('pad.' + suffix(n), trim, [x, y - .03, z], [.436, .06, depth]);
        box('edge.' + suffix(n), gold, [x, y - .012, z + depth * .5], [.438, .024, .012]);
    }
    const guide = group(root, 'climbing.post', .956, .633, -.01);
    make(guide, 'climb.post', 'box', timber, 0, 0, 0, .11, 1.034, .11);
    make(guide, 'climb.lip', 'box', brass, 0, .547, 0, .15, .06, .15);
    for (const x of [-.172, .172]) make(guide, 'climb.runner', 'box', bark, x, .062, .033, .054, .754, .044);
    for (const y of [-.297, .404]) make(guide, 'climb.tie', 'box', bark, 0, y, .008, .388, .05, .044);
    for (const x of [2.50, 3.95]) {
        post('fence.post', timber, [x, .48, -1.65], .84, .135);
        post('fence.cap', brass, [x, .895, -1.65], .033, .15);
    }
    for (const y of [.4, .74]) box('fence.rail', trim, [3.225, y, -1.65], [1.55, .08, .05]);
    box('chime.support', timber, [1.714, 2.077, -.38], [.084, .724, .078]);
    box('chime.beam', bark, [1.714, 2.439, -.18], [.08, .06, .49]);
    make(root, 'chime.bell', 'cone', brass, 1.714, 2.25, -.03, .394, .364, .394);
    post('chime.rim', gold, [1.714, 2.07, -.03], .044, .42);
    make(root, 'chime.clapper', 'sphere', timber, 1.714, 2.011, -.03, .108, .119, .113);

    const rack = group(root, 'bell.rack', -4.33, 0, .24);
    for (const x of [-.911, .911]) {
        make(rack, 'upright', 'box', timber, x, .692, 0, .08, 1.264, .10);
        make(rack, 'shoe', 'box', bark, x, .138, 0, .13, .156, .245);
    }
    make(rack, 'panel', 'box', sea, 0, .839, -.141, 1.806, .883, .046);
    make(rack, 'sill', 'box', bark, 0, .408, -.04, 1.888, .051, .222);
    make(rack, 'cornice', 'box', timber, 0, 1.289, -.04, 1.966, .078, .315);
    for (const y of [.82, 1.22]) make(rack, 'rail', 'box', bark, 0, y, 0, 1.89, .055, .085);
    for (let n = 1; n <= 10; n++) {
        const [x, y, z] = plate(n);
        const bell = group(rack, 'bell.' + suffix(n), x + 4.33, y + .19, 0);
        make(bell, 'shell', 'cone', brass, 0, -.127, 0, .24, .275, .24);
        make(bell, 'rim', 'cylinder', gold, 0, -.265, 0, .256, .035, .256);
        make(bell, 'tongue', 'sphere', bark, 0, -.304, 0, .074, .074, .074);
        const plateFace = group(root, 'plate.' + suffix(n), x, y, z);
        make(plateFace, 'bezel', 'box', brass, 0, 0, -.012, .19, .164, .019);
        make(plateFace, 'enamel', 'box', shadow, 0, 0, -.004, .178, .152, .008);
        number(make, plateFace, n, .015);
    }
    box('slate.post', timber, [3.89, .623, .219], [.093, 1.126, .09]);
    box('slate.back', bark, [4.1, .82, .265], [.592, .63, .076]);
    box('slate.face', shadow, [4.1, .82, .315], [.524, .56, .024]);
    for (const n of [0, 3, 4, 5, 8, 10]) {
        const chalk = group(root, 'chalk.' + (n || 'blank'), 4.1, .879, .331);
        chalk.enabled = !n;
        if (!n) continue;
        number(make, chalk, n, .04);
        for (let i = 0; i < n; i++) {
            const offset = n > 5 ? (i < 5 ? -.122 : .122) : 0;
            const x = offset + (i % 5 - 1.5) * .041;
            if (i % 5 === 4) stroke(make, chalk, white, .015, [offset - .089, -.231, offset + .09, -.137]);
            else stroke(make, chalk, white, .015, [x, -.241, x + .01, -.138]);
        }
    }
    const open = group(root, 'cover.open');
    make(open, 'roll', 'cylinder', sea, 0, 1.64, -.178, .158, 3.25, .158).setLocalEulerAngles(0, 0, 90);
    const closed = group(root, 'cover.dropped');
    make(closed, 'cover', 'box', sea, 0, 1.24, -.06, 3.26, .74, .06);
    make(closed, 'top', 'box', '#23657c', 0, 1.56, -.24, 3.26, .08, .42);
    make(closed, 'return', 'box', sea, 0, 1.24, -.41, 3.26, .74, .035);
    for (const x of [-1.565, 1.565]) make(closed, 'binding', 'box', '#73a3a8', x, 1.249, -.025, .022, .694, .012);
    make(closed, 'hem', 'box', gold, 0, .891, -.024, 3.26, .042, .012);
    closed.enabled = false;
    post('whistle.home', brass, [1.72, .96, -.062], .18, .034).setLocalEulerAngles(90, 0, 0);
    const whistle = group(root, 'whistle', 1.72, .96, .02);
    make(whistle, 'pipe', 'cylinder', gold, 0, -.053, 0, .043, .113, .043);
    make(whistle, 'cap', 'sphere', brass, 0, -.106, 0, .067, .067, .067);
    return root;
}

export function pullCord(parent: Node, make: Shapes) {
    make(parent, 'arm', 'box', timber, -3.227, 1.285, .24, .286, .06, .1);
    const cord = group(parent, 'rope', ...rope);
    make(cord, 'braid', 'cylinder', '#e2b973', 0, .303, 0, .036, .608, .036);
    make(cord, 'knob', 'sphere', gold, 0, 0, 0, .157, .162, .157);
    make(cord, 'knot', 'cylinder', bark, 0, .075, 0, .079, .055, .079);
    return cord;
}
