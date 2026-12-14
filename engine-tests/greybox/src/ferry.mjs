// ferry.mjs: Captain Gale's sky-ferry as a grey box (the user's pick C1, a small galleon under a big patched
// balloon, with brass rotors on outriggers, fins and a gear-winged bird at the bow), its sailing route and its
// docking at Highwind Haven. No engine in it.
//
// The ferry's own frame: the origin is the middle of the main deck at deck height; +X is the bow (the way it
// flies), +Y up, +Z starboard. The approved model provides all artwork. Keep the old
// grey shapes for offline comparison only. The ride uses the measured board below.
import { C, part, box, prism, wall, hull, cyl, ellipsoid, movePart, tf, boxFaces, DEG } from './geom.mjs';

export const FERRY = {
    length: 14, beam: 5,
    // the deck's outline (convex), seen from above: square-ish stern, straight sides, a pointed bow
    outline: [[-7.0, -2.1], [-6.7, -2.42], [-6.2, -2.5], [3.4, -2.5], [4.8, -2.15], [5.9, -1.5], [6.7, -0.7], [7.0, 0], [6.7, 0.7], [5.9, 1.5], [4.8, 2.15], [3.4, 2.5], [-6.2, 2.5], [-6.7, 2.42], [-7.0, 2.1]],
    rail: { h: 1.0, t: 0.12 },
    keepIn: 5.0,                          // how high above what stands next to a rail its unseen keep-in reaches (its top out of any jump's reach)
    cabin: { x0: -6.55, x1: -2.48, z0: -1.66, z1: 1.66, wall: 0.10, ceiling: 1.98, door: [-1.3, -0.1], doorTop: 1.76 },
    helm: { top: 2.10, x0: -6.61, x1: -2.42 },
    stair: { z0: 1.3, z1: 2.26, treads: 8, run: 0.28 },
    gate: { x0: 2.0, x1: 3.2, side: -1 },   // port (its left hand: -Z)
    wheel: { x: -2.95, z: 0 },
    balloon: { c: [-7, 6.05, 0], r: [5.4, 2, 2] },
    outrigger: { x: -.855, out: 5.8, y: 0 },
    rotor: { r: 1.28, hub: 5.80 },
};
FERRY.stair.rise = FERRY.helm.top / (FERRY.stair.treads + 1);

// aw-haven-ferry 1.0.0. Local metres, deck centre origin, +X towards the bow,
// +Z starboard. The two render tiers share one collision layout. Reuse these
// exact parts in the ride simulation and for the hidden nodes under its model.
export const BOARD_MARKS = {
    wheel: [-2.805, 2.69, 0],           // centre of the hub, axle +X
    'horn.pull': [0.504, 1.23, 1.16],  // centre of the brass end on the cord
    'bow.stand': [5.7, 0, 0],
    'gale.stand': [-3.45, FERRY.helm.top, 0]
};
export const HORN_PULL_DIRECTION = [0, -1, 0];

export function ferryBoard() {
    const { cabin: c, helm, stair: s, gate, keepIn } = FERRY;
    const H = helm.top;
    const parts = [];
    const opts = (tag, group = 'ferry') => ({ draw: false, frame: 'ferry', place: 'ferry', tag, group });
    const floor = opts('deck'), solid = opts('wall'), rail = opts('thin', 'thin');
    const rect = (name, x0, x1, z0, z1, y0, y1, o = solid) =>
        parts.push(box(name, [x0, y0, z0], [x1, y1, z1], o));
    const edge = (name, a, b, y0, y1, width = 0.12, o = rail) =>
        parts.push(wall(name, a, b, width, y0, y1, o));
    const mirror = side => [...side, ...side.slice().reverse().map(([x, z]) => [x, -z])];

    // Shared edges at exactly the same Y. Never put a threshold across the arch.
    const round = (x, z, r) => Array.from({ length: 7 }, (_, i) => {
        const a = i * Math.PI / 12;
        return [x - r * Math.cos(a), z + r * Math.sin(a)];
    });
    const stern = round(-5.90, 1.01, .65);
    parts.push(prism('walk.cabin', mirror([...stern, [c.x1, c.z1]]), -.3, 0, floor));
    rect('walk.main', c.x1, 4.48, -2.5, 2.5, -.3, 0, floor);
    const bow = [[4.48, 2.5], [5.1, 2.385], [5.6, 2.154], [6.216, 1.682], [6.697, 1.079], [6.932, .588], [7.04, .12]];
    parts.push(prism('walk.bow', mirror(bow), -.3, 0, floor));

    // Rounded aft corners are strips, never a single hull across the room.
    const upper = round(-5.65, 1.3, .96);
    parts.push(prism('walk.helm', mirror([...upper, [helm.x1, s.z1]]), c.ceiling, H, floor));
    for (let k = 1; k <= s.treads; k++) {
        const x = helm.x1 + (s.treads - k) * s.run;
        rect('walk.step.' + k, x, x + s.run, s.z0, s.z1, 0, k * s.rise, floor);
    }

    // Continuous, full-height anti-climb walls have no intermediate ledge. Thin
    // means the camera can see through them. They still block the child's body.
    const line = [[-6.81, 1.42533], [-6.35, 2.14933], [-5.60, 2.44], [4.48, 2.44],
        [5.40, 2.20045], [6.21, 1.62827], [6.73, .96246], [7, 0]];
    for (const side of [-1, 1]) {
        const label = side < 0 ? 'port' : 'starboard';
        const run = (name, pts, bottom, top, width, mode) => {
            const p = pts.map(([x, z]) => [x, side * z]);
            for (let i = 1; i < p.length; i++)
                edge('wall.' + name + '.' + label + '.' + i, p[i - 1], p[i], bottom, top, width, mode);
        };
        if (side < 0) {
            run('rail', [...line.slice(0, 3), [gate.x0, 2.44]], 0, keepIn);
            run('rail.fore', [[gate.x1, 2.44], ...line.slice(3)], 0, keepIn);
        } else run('rail', line, 0, keepIn);
        run('helm', [...round(-5.65, 1.30, .84), [-2.48, 2.14]], H, H + keepIn);
        run('cabin', [...round(-5.90, 1.01, .60), [c.x1, 1.61]], 0, c.ceiling, c.wall, solid);
    }
    rect('wall.rail.stern', -6.87, -6.75, -1.43, 1.43, 0, keepIn, rail);
    rect('wall.helm.stern', -6.55, -6.43, -1.31, 1.31, H, H + keepIn, rail);
    rect('wall.helm.front', -2.60, -2.48, -2.14, 1.30, H, H + keepIn, rail);
    rect('wall.step.inner', helm.x1 - .07, -.10, 1.24, s.z0, 0, H + keepIn, rail);
    // Match the inside face of the upper rail from the very first step.
    // The tread slabs fill the entire volume from Y=0 to each walking surface.
    rect('wall.step.outer', helm.x1 - .09, -.10, 2.14 - .06, 2.38, 0, H + keepIn, rail);

    rect('wall.gate', gate.x0, gate.x1, -2.5, -2.38, 0, keepIn, { ...opts('gate', 'thin'), info: { gate: true } });
    // Folded leaves stand just inside both jambs only while berthed.
    rect('wall.gate.aft', 1.848, 2.117, -2.475, -1.817, 0, keepIn, opts('gate-open', 'thin'));
    rect('wall.gate.fore', 3.083, 3.352, -2.475, -1.844, 0, keepIn, opts('gate-open', 'thin'));

    const front = (name, lo, hi, y = 0) => rect('wall.cabin.' + name, c.x1 - c.wall, c.x1, lo, hi, y, c.ceiling);
    // Cap the narrow side gaps below the helm. No walkable shelf behind them.
    front('side.port', -2.50, c.z0);
    front('side.starboard', c.z1, 2.50);
    front('port', c.z0, c.door[0]);
    front('starboard', c.door[1], c.z1);
    front('lintel', ...c.door, c.doorTop);
    rect('wall.cabin.back', c.x0, c.x0 + c.wall, -1.01, 1.01, 0, c.ceiling);
    rect('wall.cabin.door', -3.762, -2.58, -1.333, -1.10, 0, 1.848);
    rect('wall.bench.port', -5.62, -3.945, -1.525, -1.14, 0, .9);
    rect('wall.bench.starboard', -5.605, -2.66, 1.14, 1.525, 0, .9);
    rect('wall.chart-table', -6.43, -5.89, -.62, .62, 0, .765);
    rect('wall.stove', -6.17, -5.718, -1.13, -.73, 0, 1.03);
    rect('wall.wheel', -3.034, -2.70, -.52, .52, H, 3.21);
    rect('wall.horn', .232, .456, 1.048, 1.272, 0, 1.59, rail);
    rect('wall.crate.1', -.124, .775, -2.076, -1.177, 0, .79);
    rect('wall.crate.2', .845, 1.649, -2.093, -1.166, 0, .605);
    parts.push(cyl('wall.rope', -.70, -1.355, .411, 0, .258, rail, { sides: 16 }));
    return parts;
}

/** Grey comparison artwork plus the same hidden hulls used by the controller. */
export function ferryParts() {
    const P = [];
    const F = FERRY;
    const opt = (o) => ({ frame: 'ferry', group: 'ferry', place: 'ferry', ...o });
    // the deck: one convex slab, its top at 0
    P.push(prism('ferry.deck', F.outline, -0.3, 0, opt({ tag: 'deck', colour: C.ferry })));
    // the hull below it (drawn only): the outline tapering down to a round belly 2.3 m below
    const belly = F.outline.map(([x, z]) => [x * 0.86, -2.3, z * 0.5]);
    P.push(hull('ferry.hull', [...F.outline.map(([x, z]) => [x, -0.3, z]), ...belly], opt({ col: null, tag: 'decor', colour: C.ferryDark })));
    P.push(hull('ferry.keel', [[-6.0, -2.3, -0.08], [-6.0, -2.3, 0.08], [-2.6, -2.3, -0.08], [-2.6, -2.3, 0.08], [-6.6, -3.5, 0], [-5.2, -3.3, 0.05]], opt({ col: null, tag: 'decor', colour: C.fin })));
    // the rails: a solid bulwark round the deck's edge, 1 m tall, with the gate's gap on the port side; the camera
    // looks through them (thin). Over each, an unseen keep-in to 5 m, so no jump (from a crate, the steps or the back
    // deck) carries over it, and its top is out of reach (a lower one, 2.2 m, was a ledge a jump could land on).
    const n = F.outline.length;
    for (let i = 0; i < n; i++) {
        const a = F.outline[i], b = F.outline[(i + 1) % n];
        // inset by half the rail's thickness, so its outer face is the deck's edge
        const segs = [];
        if (a[1] === -2.5 && b[1] === -2.5) {
            // the port side's straight run (from bow to stern as listed): split at the gate
            const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
            if (x0 < F.gate.x0) segs.push([[x0, -2.5], [F.gate.x0, -2.5]]);
            if (x1 > F.gate.x1) segs.push([[F.gate.x1, -2.5], [x1, -2.5]]);
        } else segs.push([a, b]);
        for (const [s0, s1] of segs) {
            const k = `${String(i + 1).padStart(2, '0')}${segs.length > 1 ? (s0[0] < F.gate.x0 ? 'a' : 'b') : ''}`;
            const ins = insetSeg(s0, s1, F.rail.t / 2);
            const aft = Math.min(s0[0], s1[0]) < F.helm.x1 + 0.01;
            // along the raised back deck the hull's side rises with it: its rail then stands on the back deck
            P.push(wall(`ferry.rail.${k}`, ins[0], ins[1], F.rail.t, 0, F.rail.h, opt({ tag: 'thin', group: 'thin', colour: C.ferryDark })));
            P.push(wall(`ferry.keep-in.${k}`, ins[0], ins[1], F.rail.t, F.rail.h, F.keepIn, opt({ tag: 'keep-in', group: 'thin', draw: false, colour: C.keepIn })));
            void aft;
        }
    }
    // the gate: a rail-high leaf with its own keep-in, both taken away when the ferry has docked
    P.push(box('ferry.gate', [F.gate.x0, 0, -2.5], [F.gate.x1, F.rail.h, -2.5 + F.rail.t], opt({ tag: 'gate', group: 'thin', colour: C.awning, info: { gate: true } })));
    P.push(box('ferry.gate.keep-in', [F.gate.x0, F.rail.h, -2.5], [F.gate.x1, F.keepIn, -2.5 + F.rail.t], opt({ tag: 'gate', group: 'thin', draw: false, colour: C.keepIn, info: { gate: true } })));
    // the cabin, under the raised back deck: a room 4 m long and the hull's whole width (the passed drawings: about
    // 5 m wide, 4 m deep), 2.3 m to its ceiling; its door in the front wall on the port side; its side walls are the
    // hull's own sides (the planks curve with the hull in the drawings; straight here), so the back deck above it is
    // the hull's full width
    const c = F.cabin, t = c.wall, H = F.helm.top;
    const w = (name, x0, x1, z0, z1, y0, y1, o = {}) => P.push(box(`ferry.cabin.${name}`, [x0, y0, z0], [x1, y1, z1], opt({ tag: 'wall', colour: C.cabin, ...o })));
    w('front.port', c.x1, c.x1 + t, c.z0, c.door[0], 0, c.ceiling);
    w('front.lintel', c.x1, c.x1 + t, c.door[0], c.door[1], c.doorTop, c.ceiling);
    w('front.starboard', c.x1, c.x1 + t, c.door[1], c.z1, 0, c.ceiling);
    w('back', c.x0 - t, c.x0, c.z0, c.z1, 0, c.ceiling);
    // the side walls: the hull's sides, from its edge in to 3 mm in front of the inside face of the hull's rail (the
    // same plane, so the two never flicker), following the hull where it narrows toward the stern (the drawings' walls
    // curve with the hull): two straight pieces each side, so each stays convex
    const edgeAt = (x) => outlineHalfWidth(x);
    const inside = (x) => Math.min(c.z1 - 0.003, edgeAt(x) - F.rail.t - 0.003);
    for (const [s, name] of [[-1, 'port'], [1, 'starboard']]) {
        for (const [xa, xb, part] of [[c.x0 - t, -6.2, 'aft'], [-6.2, c.x1 + t, 'main']]) {
            const pts = [];
            for (const x of [xa, xb]) for (const y of [0, c.ceiling]) pts.push([x, y, s * inside(x)], [x, y, s * edgeAt(x)]);
            // the hull's own planks, in its dark wood inside and out (the cabin's cream on the hull's outside read as a
            // pale panel on the ferry's side; the drawings' cabin walls are wood planks)
            P.push(hull(`ferry.cabin.side.${name}${part === 'aft' ? '.aft' : ''}`, pts, opt({ tag: 'wall', colour: C.ferryDark })));
        }
    }
    // behind the back wall, the stern's last 0.36 m (too shallow to stand in): filled
    w('locker.stern', -7.0, c.x0 - t, -1.95, 1.95, 0, c.ceiling, { colour: C.ferryDark });
    // inside, as the drawings place them (island-refs 06b, from above): a bench along each side wall (0.45 m: not a
    // step, not a ledge), the chart table in the middle of the back wall, the stove in the back corner on the port
    // side (06a: on the right, seen from the door) with the port bench starting past it
    w('bench.port', c.x0 + 0.9, c.x1 - 0.6, c.z0, c.z0 + 0.5, 0, 0.45, { colour: C.ferryDark });
    w('bench.starboard', c.x0 + 0.3, c.x1 - 0.6, c.z1 - 0.5, c.z1, 0, 0.45, { colour: C.ferryDark });
    w('chart-table', c.x0, c.x0 + 0.6, -0.7, 0.7, 0, 0.8, { colour: C.wood });
    P.push(cyl('ferry.cabin.stove', c.x0 + 0.4, c.z0 + 0.4, 0.28, 0, 0.8, opt({ tag: 'wall', colour: C.stoneDark }), { sides: 12 }));
    // the raised back deck (the cabin's roof): Gale's wheel stands at its front
    P.push(box('ferry.helm-deck', [F.helm.x0, c.ceiling, -2.38], [F.helm.x1, H, 2.38], opt({ tag: 'deck', colour: C.ferry })));
    // its rails: along the front (but where the steps come up), both sides and the stern; keep-ins over them
    const hr = (name, a, b) => {
        P.push(wall(`ferry.helm-rail.${name}`, a, b, F.rail.t, H, H + F.rail.h, opt({ tag: 'thin', group: 'thin', colour: C.ferryDark })));
        P.push(wall(`ferry.helm-keep-in.${name}`, a, b, F.rail.t, H + F.rail.h, H + F.keepIn, opt({ tag: 'keep-in', group: 'thin', draw: false, colour: C.keepIn })));
    };
    hr('front', [F.helm.x1 - 0.06, -2.38], [F.helm.x1 - 0.06, F.stair.z0]);
    hr('port', [F.helm.x0, -2.32], [F.helm.x1, -2.32]);
    hr('starboard', [F.helm.x0, 2.32], [F.helm.x1 - 0.1, 2.32]);
    hr('stern', [F.helm.x0 + 0.06, -2.38], [F.helm.x0 + 0.06, 2.38]);
    // the steps up to it, on the starboard side, rising aft against the cabin's front (eight treads, 0.27 m each)
    const S = F.stair;
    for (let k = 1; k <= S.treads; k++) {
        const x0 = F.helm.x1 + (S.treads - k) * S.run, x1 = x0 + S.run;
        P.push(box(`ferry.step.${k}`, [x0, 0, S.z0], [x1, k * S.rise, S.z1], opt({ tag: 'deck', colour: C.ferry })));
    }
    // a handrail on the steps' open side, sloping with them, with its keep-in
    const xb = F.helm.x1 + S.treads * S.run;
    P.push(hull('ferry.step-rail', [[xb, S.rise + 0.0, S.z0 - 0.06], [xb, S.rise + F.rail.h, S.z0 - 0.06], [xb, S.rise, S.z0], [xb, S.rise + F.rail.h, S.z0], [F.helm.x1, H, S.z0 - 0.06], [F.helm.x1, H + F.rail.h, S.z0 - 0.06], [F.helm.x1, H, S.z0], [F.helm.x1, H + F.rail.h, S.z0]], opt({ tag: 'thin', group: 'thin', colour: C.ferryDark })));
    P.push(hull('ferry.step-keep-in', [[xb, S.rise + F.rail.h, S.z0 - 0.06], [xb, S.rise + F.keepIn, S.z0 - 0.06], [xb, S.rise + F.rail.h, S.z0], [xb, S.rise + F.keepIn, S.z0], [F.helm.x1, H + F.rail.h, S.z0 - 0.06], [F.helm.x1, H + F.keepIn, S.z0 - 0.06], [F.helm.x1, H + F.rail.h, S.z0], [F.helm.x1, H + F.keepIn, S.z0]], opt({ tag: 'keep-in', group: 'thin', draw: false, colour: C.keepIn })));
    // and on the hull's side beside the steps, the rail rises with them
    P.push(hull('ferry.step-side-keep-in', [[xb, F.rail.h, 2.38], [xb, S.rise + F.keepIn, 2.38], [xb, F.rail.h, 2.5], [xb, S.rise + F.keepIn, 2.5], [F.helm.x1, F.rail.h, 2.38], [F.helm.x1, H + F.keepIn, 2.38], [F.helm.x1, F.rail.h, 2.5], [F.helm.x1, H + F.keepIn, 2.5]], opt({ tag: 'keep-in', group: 'thin', draw: false, colour: C.keepIn })));
    // Gale's wheel on its stand
    P.push(box('ferry.wheel-stand', [F.wheel.x - 0.15, H, F.wheel.z - 0.15], [F.wheel.x + 0.15, H + 0.95, F.wheel.z + 0.15], opt({ tag: 'wall', colour: C.ferryDark })));
    P.push(movePart(cyl('ferry.wheel', 0, 0, 0.55, -0.04, 0.04, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 16 }), (p) => [F.wheel.x + 0.18 + p[1], H + 1.15 + p[2], F.wheel.z + p[0]]));
    // on the foredeck: the horn on its post at the steps' foot, two crates and a coil of rope by the starboard rail
    // (beside the steps' foot, on their inboard side, so the way up them is clear)
    P.push(box('ferry.horn-post', [xb + 0.05, 0, S.z0 - 0.2], [xb + 0.17, 1.3, S.z0 - 0.08], opt({ tag: 'thin', group: 'thin', colour: C.ferryDark })));
    P.push(cyl('ferry.horn', 0, 0, 0.16, 0, 0.5, opt({ col: null, tag: 'decor', colour: C.brass }), { r1: 0.05, sides: 12 }));
    P[P.length - 1].faces = movePart({ faces: P[P.length - 1].faces }, (p) => [xb + 0.11 + p[1], 1.3 + p[2] * 0.4, S.z0 - 0.14 + p[0]]).faces;
    P.push(box('ferry.crate.1', [0.9, 0, 1.55], [1.5, 0.6, 2.15], opt({ tag: 'wall', colour: C.wood })));
    P.push(box('ferry.crate.2', [1.5, 0, 1.55], [2.1, 0.6, 2.15], opt({ tag: 'wall', colour: C.wood })));
    P.push(cyl('ferry.rope', 3.0, 1.85, 0.33, 0, 0.22, opt({ tag: 'thin', group: 'thin', colour: C.canvas }), { sides: 12 }));
    // the bird at the bow, outside the rail (its head just over the rail's line, so the child looks out past it)
    // (its head kept under the rail's top, so from the bow the child's eyes, 1.15 m up, look out over it)
    P.push(hull('ferry.figurehead', [[6.9, -0.6, -0.3], [6.9, -0.6, 0.3], [6.9, 0.7, -0.25], [6.9, 0.7, 0.25], [8.2, 0.1, -0.15], [8.2, 0.1, 0.15], [8.0, 0.88, 0], [7.4, 0.95, 0], [7.6, -0.4, 0]], opt({ col: null, tag: 'decor', colour: C.brass })));
    for (const s of [-1, 1]) P.push(hull(`ferry.figurehead.wing.${s < 0 ? 'port' : 'starboard'}`, [[6.7, 0.1, s * 0.28], [6.7, 0.7, s * 0.28], [7.4, 0.45, s * 0.3], [6.2, 0.35, s * 1.15], [6.3, 0.75, s * 1.05]], opt({ col: null, tag: 'decor', colour: C.brass })));
    // the outriggers: lattice beams out each side just forward of the cabin, a six-bladed rotor on each end, its
    // axle along the ship (drawn only: out of reach beyond the rails)
    const O = F.outrigger;
    for (const s of [-1, 1]) {
        const side = s < 0 ? 'port' : 'starboard';
        P.push(box(`ferry.outrigger.${side}`, [O.x - 0.22, O.y - 0.22, s < 0 ? -O.out : 2.5], [O.x + 0.22, O.y + 0.22, s < 0 ? -2.5 : O.out], opt({ col: null, tag: 'decor', colour: C.ferryDark })));
        const hz = s * F.rotor.hub;
        P.push(movePart(cyl(`ferry.rotor.hub.${side}`, 0, 0, 0.2, -0.25, 0.35, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 12 }), (p) => [O.x + p[1], O.y + p[2], hz + p[0]]));
        for (let b = 0; b < 6; b++) {
            const a = (b * 60 + 15) * DEG;
            const blade = { faces: boxFaces([0.18, -0.09, -0.02], [F.rotor.r, 0.09, 0.02]) };
            P.push(part(`ferry.rotor.blade.${side}.${b + 1}`, movePart(blade, (p) => [O.x + 0.3 + p[2], O.y + p[0] * Math.sin(a) + p[1] * Math.cos(a), hz + p[0] * Math.cos(a) - p[1] * Math.sin(a)]).faces, opt({ col: null, tag: 'decor', colour: C.rotor })));
        }
    }
    // fins near the stern
    for (const s of [-1, 1]) P.push(hull(`ferry.fin.${s < 0 ? 'port' : 'starboard'}`, [[-6.6, -0.4, s * 2.45], [-5.6, -0.2, s * 2.45], [-6.9, 0.7, s * 2.55], [-6.8, -0.1, s * 3.4], [-6.3, 0.2, s * 3.3]], opt({ col: null, tag: 'decor', colour: C.fin })));
    // the balloon, up and back: from the cabin's front to well past the stern, its underside 2.6 m over the back
    // deck, so the sky ahead of the bow and over the foredeck is open; four tethers each side, tied to the top of the
    // back deck's side rails (tied lower, at the main rails' height under the back deck, they ran down through the
    // back deck and, once the cabin took the hull's whole width, through the cabin)
    const B = F.balloon;
    P.push(ellipsoid('ferry.balloon', B.c, B.r, opt({ tag: 'decor', colour: C.balloon }), 28, 14));
    P.push(movePart(cyl('ferry.balloon.band', 0, 0, B.r[1] + 0.04, -0.15, 0.15, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 28 }), (p) => [B.c[0] + p[1], B.c[1] + p[0], B.c[2] + p[2]]));
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
        const top = [B.c[0] + 2.6 - k * 1.8, B.c[1] - B.r[1] * 0.75, s * B.r[2] * 0.62];
        const foot = [-2.7 - k * 1.25, F.helm.top + F.rail.h, s * 2.32];
        P.push(tether(`ferry.tether.${s < 0 ? 'port' : 'starboard'}.${k + 1}`, top, foot, opt({ col: null, tag: 'decor', colour: C.canvas })));
    }
    return [...P.filter(p => p.draw).map(p => ({ ...p, col: null })), ...ferryBoard()];
}
/** The deck outline's half width at x (its edge, port or starboard: the outline is mirrored), metres. */
export function outlineHalfWidth(x) {
    const pts = FERRY.outline.filter(([, z]) => z > 0).sort((a, b) => a[0] - b[0]);
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
        if (x <= x1) return z0 + (z1 - z0) * (x - x0) / (x1 - x0);
    }
    return pts[pts.length - 1][1];
}
function insetSeg(a, b, d) {
    // move a segment toward the deck's middle (the origin) by d
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    let nx = -dz / L, nz = dx / L;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (nx * -mx + nz * -mz < 0) { nx = -nx; nz = -nz; }
    return [[a[0] + nx * d, a[1] + nz * d], [b[0] + nx * d, b[1] + nz * d]];
}
function tether(name, a, b, o) {
    const r = 0.025;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d);
    const u = d.map((v) => v / L);
    const side = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const n1 = norm(cross(u, side)), n2 = cross(u, n1);
    const ring = (p) => [0, 1, 2, 3].map((i) => { const a2 = (i / 4) * Math.PI * 2; return [p[0] + (n1[0] * Math.cos(a2) + n2[0] * Math.sin(a2)) * r, p[1] + (n1[1] * Math.cos(a2) + n2[1] * Math.sin(a2)) * r, p[2] + (n1[2] * Math.cos(a2) + n2[2] * Math.sin(a2)) * r]; });
    return hull(name, [...ring(a), ...ring(b)], o);
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

/** Named spots on board, in the ferry's frame (heading: walker degrees in the ferry's frame, 90 faces the bow). */
export const FERRY_SPOTS = {
    'ferry.bow': { pos: BOARD_MARKS['bow.stand'], yaw: 90, moves: ['walk'], what: 'the bow rail: the child looks ahead the way the ferry flies' },
    'ferry.start': { pos: [5.2, 0, -0.4], yaw: 90, moves: [], what: 'where the child stands at the start (the opening shot ends here)' },
    'ferry.foredeck': { pos: [1.0, 0, -0.6], yaw: 90, moves: ['walk', 'run', 'jump'], what: 'the open foredeck' },
    'ferry.gangway': { pos: [2.6, 0, -1.8], yaw: 0, moves: ['walk'], what: 'inside the gate, on the port side' },
    'ferry.cabin': { pos: [-4.5, 0, 0], yaw: -90, moves: ['walk'], what: 'inside the cabin' },
    'ferry.cabin-door': { pos: [-1.6, 0, -0.7], yaw: -90, moves: ['walk'], what: 'in front of the cabin door' },
    'ferry.helm': { pos: [-3.7, FERRY.helm.top, 0.5], yaw: 90, moves: ['walk'], what: "the back deck by Gale's wheel (up the steps)" },
    'ferry.gale': { pos: BOARD_MARKS['gale.stand'], yaw: 90, moves: [], what: 'where Captain Gale stands, at the wheel, facing the bow' },
    'ferry.crates': { pos: [1.247, .605, -1.63], yaw: 90, moves: ['mantle'], what: 'on the crates (climbed onto)' },
};

// ------------------------------------------------------------------------------------------------ the route
// Bow first all the way: the ferry flies toward Highwind Haven with its bow pointing along the way it flies, and the
// child at the bow rail looks ahead at the island. It comes in from the east and north-east at dawn (the town map's
// "the ferry comes in at dawn"), turning onto a straight run from the east along the north side of the pier, and
// stops alongside it, its port side (and gate) to the pier, its bow toward the island.
export const BERTH = { pos: [32.5, 1.027, 8.85], heading: 270 };   // heading: walker degrees (270 faces -X, west)
export const ROUTE_CTRL = [[640, 30, -360], [500, 24, -270], [360, 16, -150], [240, 9, -45], [150, 4.5, 6.5], [90, 2.2, 8.85], [55, 1.2, 8.85], [32.5, 1.027, 8.85]];
export const SAIL = { cruise: 3.0, dockSlow: 22, holdBack: 95, bob: { heave: 0.12, hHz: 0.18, roll: 2.0, rHz: 0.15, pitch: 1.0, pHz: 0.11 } };

/** The route as a dense polyline with arc length: [{ p: [x, y, z], s }]. */
export function routeSamples(step = 0.5) {
    const pts = ROUTE_CTRL;
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n - 1; i++) {
        const p1 = pts[i], p2 = pts[i + 1];
        const p0 = i > 0 ? pts[i - 1] : pts[i].map((v, k) => 2 * v - p2[k]);
        const p3 = i + 2 < n ? pts[i + 2] : p2.map((v, k) => 2 * v - p1[k]);
        const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
        const m = Math.max(2, Math.ceil(L / step));
        for (let j = 0; j < m; j++) {
            const t = j / m, t2 = t * t, t3 = t2 * t;
            out.push([0, 1, 2].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
        }
    }
    out.push(pts[n - 1].slice());
    let s = 0;
    return out.map((p, i) => { if (i) s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1], p[2] - out[i - 1][2]); return { p, s }; });
}
const ROUTE = routeSamples();
export const ROUTE_LENGTH = ROUTE[ROUTE.length - 1].s;
/** Position and heading (walker degrees) at arc length s along the route; the heading is the way it flies. */
export function routeAt(s) {
    s = Math.max(0, Math.min(ROUTE_LENGTH, s));
    let lo = 0, hi = ROUTE.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ROUTE[m].s <= s) lo = m; else hi = m; }
    const a = ROUTE[lo], b = ROUTE[hi];
    const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    const p = a.p.map((v, k) => v + (b.p[k] - v) * t);
    // heading from a short chord round s (smooth)
    const s0 = Math.max(0, s - 1.5), s1 = Math.min(ROUTE_LENGTH, s + 1.5);
    const pa = pointAt(s0), pb = pointAt(s1);
    let heading = Math.atan2(pb[0] - pa[0], pb[2] - pa[2]) / DEG;
    if (s1 - s0 < 0.5) heading = BERTH.heading;
    return { p, heading };
}
function pointAt(s) {
    let lo = 0, hi = ROUTE.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ROUTE[m].s <= s) lo = m; else hi = m; }
    const a = ROUTE[lo], b = ROUTE[hi];
    const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    return a.p.map((v, k) => v + (b.p[k] - v) * t);
}
/** How hard the route turns at s (degrees a metre, + to the left). */
export function turnRate(s) {
    const h0 = routeAt(s - 2).heading, h1 = routeAt(s + 2).heading;
    let d = h1 - h0; d = ((d + 180) % 360 + 360) % 360 - 180;
    return d / 4;
}

const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
/** The ferry frame's rotation for a heading (walker degrees, the bow's way) with roll and pitch (degrees). The
 * ferry's +X (bow) points along the heading. */
export function ferryRot(heading, roll = 0, pitch = 0) {
    // yaw so that the frame's +X points at the heading: +X turned by y degrees about +Y points at heading y + 90
    const yaw = qAxis([0, 1, 0], (heading - 90) * DEG);
    return qMul(qMul(yaw, qAxis([0, 0, 1], pitch * DEG)), qAxis([1, 0, 0], roll * DEG));
}

/**
 * The ferry's motion at game time t: (t) -> { pos, rot, s, heading, speed }. Options:
 * - start: where along the route it is at t = 0 (metres from the route's start)
 * - goAt: the game time it may go in to dock (the names traded). Before it reaches its hold point (`holdBack`
 *   metres out, the island ahead) it simply sails on in; later, it stops at the hold point and leaves from there at
 *   goAt. null: it holds there for good.
 * - docked: true: at rest at the berth
 * - lurchAt: the gust (a roll of 6 degrees and a shove of 0.4 m toward its port side, quick in and slow out)
 * - calm: no bob, sway or roll (the route alone)
 * Its .arriveAt is the game time it comes to rest at the berth (Infinity when it never goes in).
 */
export function ferryMotion({ start = 0, goAt = null, docked = false, lurchAt = null, calm = false } = {}) {
    const v = SAIL.cruise, a = (v * v) / (2 * SAIL.dockSlow);   // slowing to a stop over dockSlow metres
    const sEnd = ROUTE_LENGTH, sHold = sEnd - SAIL.holdBack;
    const t1 = Math.max(0, (sHold - SAIL.dockSlow - start) / v);  // starts slowing for the hold
    const t2 = t1 + v / a;                                         // at rest at the hold
    const direct = goAt !== null && goAt <= t1;
    const tSlowIn = (sEnd - SAIL.dockSlow - start) / v;           // sailing straight in: starts slowing for the berth
    const a2 = v / 10, d2 = 0.5 * a2 * 100;                        // leaving the hold: 10 s to cruise speed, 15 m
    const tLeave = goAt === null ? Infinity : Math.max(goAt, t2);
    const cruiseIn = (SAIL.holdBack - d2 - SAIL.dockSlow) / v;
    const arriveAt = docked ? 0 : goAt === null ? Infinity : direct ? tSlowIn + v / a : tLeave + 10 + cruiseIn + v / a;
    const sOf = (t) => {
        if (docked) return sEnd;
        if (direct) {
            if (t <= tSlowIn) return start + v * t;
            const u = Math.min(v / a, t - tSlowIn);
            return sEnd - SAIL.dockSlow + v * u - 0.5 * a * u * u;
        }
        if (t <= t1) return start + v * t;
        if (t <= t2) { const u = t - t1; return sHold - SAIL.dockSlow + v * u - 0.5 * a * u * u; }
        if (t <= tLeave) return sHold;
        const u = t - tLeave;
        if (u <= 10) return sHold + 0.5 * a2 * u * u;
        if (u <= 10 + cruiseIn) return sHold + d2 + v * (u - 10);
        const w = Math.min(v / a, u - 10 - cruiseIn);
        return sEnd - SAIL.dockSlow + v * w - 0.5 * a * w * w;
    };
    const B = SAIL.bob;
    const gust = (t) => {
        if (lurchAt === null || t < lurchAt) return 0;
        const u = t - lurchAt;
        if (u < 0.4) return (1 - Math.cos((Math.PI * u) / 0.4)) / 2;
        if (u < 2.9) return (1 + Math.cos((Math.PI * (u - 0.4)) / 2.5)) / 2;
        return 0;
    };
    const motion = (t) => {
        const s = sOf(t);
        const { p, heading } = routeAt(s);
        // the sway fades out over the last stretch to the berth, and is gone at rest there
        const fade = calm ? 0 : Math.max(0, Math.min(1, (sEnd - s) / 14));
        const speed = Math.max(0, (sOf(t + 0.05) - sOf(Math.max(0, t - 0.05))) / 0.1);
        const bank = calm ? 0 : Math.max(-4, Math.min(4, -turnRate(s) * speed * 6));
        const g = gust(t);
        const roll = fade * B.roll * Math.sin(2 * Math.PI * B.rHz * t) + bank + 6 * g;
        const pitch = fade * B.pitch * Math.sin(2 * Math.PI * B.pHz * t + 1);
        const heave = fade * B.heave * Math.sin(2 * Math.PI * B.hHz * t);
        const rot = ferryRot(heading, roll, pitch);
        const sx = Math.sin((heading - 90) * DEG), sz = Math.cos((heading - 90) * DEG);   // the frame's +Z (starboard)
        const shove = 0.4 * g;
        return { pos: [p[0] + sx * shove, p[1] + heave - 0.1 * g, p[2] + sz * shove], rot, s, heading, speed };
    };
    motion.arriveAt = arriveAt;
    motion.holdAt = t2;
    return motion;
}
