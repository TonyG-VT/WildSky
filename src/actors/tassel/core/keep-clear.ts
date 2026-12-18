// Where Tassel may be: never between the camera and a face, never in a body, never past the ferry's rail. Plain
// geometry in one space (the deck's on board, the island's ashore), in metres and radians. No engine, no clock.
import { add, addScaled, cross, distance, dot, length, qaxis, qrot, scale, sub, unit, type V3 } from './vec.ts';

/** The camera: where it is and the way it looks. fov is the picture's whole height in radians. */
export interface Eye { readonly at: V3; readonly forward: V3; readonly fov: number; readonly aspect: number }
/** A head as a ball. Only what is nearer to the camera than the ball's middle can cover the face. */
export interface Face { readonly id: string; readonly at: V3; readonly r: number }
/** A body as a capsule from its feet to its crown. */
export interface Body { readonly id: string; readonly a: V3; readonly b: V3; readonly r: number }
/** A rail's inside, as a convex ring of [x, z] corners. */
export type Ring = readonly (readonly [number, number])[];

const cap = (x: number) => Math.max(-1, Math.min(1, x));
const at01 = (x: number) => Math.max(0, Math.min(1, x));

/** The angle between a face's edge and a ball's edge, as the camera sees them. Infinity once the ball is behind the face. */
export function faceGap(eye: Eye, face: Face, x: V3, r: number): number {
    const h = sub(face.at, eye.at), d = sub(x, eye.at), far = length(h), near = length(d);
    if (near > far + face.r * .55 || far < .05 || near < 1e-4) return Infinity;
    return Math.acos(cap(dot(h, d) / (far * near))) - Math.asin(at01(face.r / far)) - Math.asin(at01(r / near));
}

/** Slide a ball sideways in the picture, at the same distance from the camera, until `margin` radians clear of a face. */
export function offFace(eye: Eye, face: Face, x: V3, r: number, margin: number, hint: V3): V3 {
    const short = margin - faceGap(eye, face, x, r);
    if (!(short > 0)) return x;
    const h = sub(face.at, eye.at), d = sub(x, eye.at);
    let axis = cross(h, d);
    if (length(axis) < 1e-3 * length(h) * length(d)) axis = cross(h, hint);
    return add(eye.at, qrot(qaxis(unit(axis), short), d));
}

function nearest(body: Body, x: V3): V3 {
    const ab = sub(body.b, body.a), n = dot(ab, ab);
    return addScaled(body.a, ab, n ? at01(dot(sub(x, body.a), ab) / n) : 0);
}

/** Metres between a ball and a body's side. Below zero it is inside. */
export function bodyGap(body: Body, x: V3, r: number): number {
    return distance(x, nearest(body, x)) - body.r - r;
}

export function offBody(body: Body, x: V3, r: number, margin: number, hint: V3): V3 {
    const short = margin - bodyGap(body, x, r);
    if (!(short > 0)) return x;
    const out = sub(x, nearest(body, x));
    return addScaled(x, length(out) > 1e-4 ? unit(out) : hint, short);
}

/** Metres from a ball to the nearest side of the rail, from inside. Below zero it is past it. */
export function railGap(ring: Ring, x: V3, r: number): number {
    let gap = Infinity;
    ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, ex = b[0] - a[0], ez = b[1] - a[1], n = Math.hypot(ex, ez) || 1;
        gap = Math.min(gap, ((x[0] - a[0]) * -ez + (x[2] - a[1]) * ex) / n);
    });
    return gap - r;
}

export function insideRail(ring: Ring, x: V3, r: number, margin: number): V3 {
    let p = x;
    for (let pass = 0; pass < 3; pass++) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, ex = b[0] - a[0], ez = b[1] - a[1], n = Math.hypot(ex, ez) || 1;
        const short = r + margin - ((p[0] - a[0]) * -ez + (p[2] - a[1]) * ex) / n;
        if (short > 0) p = [p[0] - ez / n * short, p[1], p[2] + ex / n * short];
    });
    return p;
}

/** What the picture keeps free, in picture heights from its middle, right and up: a strip along every edge, and the game's own
 *  buttons and caption as [left, bottom, right, top]. */
export interface Frame { readonly edge: number; readonly areas: readonly (readonly [number, number, number, number])[] }

/** How far a ball sticks out into what the picture keeps free, in picture heights. Zero or less when it is clear. */
export function outOf(eye: Eye, frame: Frame, x: V3, r: number): number {
    const d = sub(x, eye.at), f = unit(eye.forward), z = dot(d, f);
    if (z < .1) return 2;
    const right = unit(cross(f, [0, 1, 0])), k = 1 / (2 * Math.tan(eye.fov / 2) * z);
    const a = dot(d, right) * k, b = dot(d, cross(right, f)) * k, R = r * k;
    let out = Math.max(Math.abs(a) + R - (eye.aspect / 2 - frame.edge), Math.abs(b) + R - (.5 - frame.edge));
    for (const [left, low, far, top] of frame.areas) out = Math.max(out, Math.min(a + R - left, far - (a - R), b + R - low, top - (b - R)));
    return out;
}

/** The angle between a ball's edge and the nearest person in front of it, as the camera sees them. Infinity with nobody there. */
export function hiddenBy(eye: Eye, around: Pick<Around, 'bodies'>, x: V3, r: number): number {
    const d = sub(x, eye.at), far = length(d);
    let gap = Infinity;
    for (const { a, b, r: thick } of around.bodies) for (const t of [0, .33, .66, 1]) {
        const h = sub(addScaled(a, sub(b, a), t), eye.at), near = length(h);
        if (near >= far || near < .05) continue;
        gap = Math.min(gap, Math.acos(cap(dot(h, d) / (near * far))) - Math.asin(at01(thick / near)) - Math.asin(at01(r / far)));
    }
    return gap;
}

export interface Around {
    readonly eye?: Eye;
    readonly faces: readonly Face[];
    readonly bodies: readonly Body[];
    readonly rail?: Ring;
    /** The one person a scene wants it to touch. */
    readonly touch?: string;
}

/** Margins: the picture's in radians (about 8 pixels of 1080 at a 45 degree lens), the rest in metres. */
export const CLEAR = { face: .007, soft: .035, body: .025, rail: .03 };

/** The last word on one ball of Tassel: clear of every body and face, and inside the rail. */
export function hold(around: Around, x: V3, r: number, hint: V3, face = CLEAR.face): V3 {
    let p = x;
    for (let pass = 0; pass < 3; pass++) {
        const before = p;
        for (const b of around.bodies) if (b.id !== around.touch) p = offBody(b, p, r, CLEAR.body, hint);
        if (around.eye) for (const f of around.faces) p = offFace(around.eye, f, p, r, face, hint);
        if (around.rail) p = insideRail(around.rail, p, r, CLEAR.rail);
        if (distance(p, before) < 1e-5) break;
    }
    return p;
}

/** What is wrong with a spot: 0 when it is clear with room to spare, rising quickly as it nears or breaks a rule. */
export function trouble(around: Around, x: V3, r: number): number {
    let bad = 0;
    const eye = around.eye;
    if (eye) for (const f of around.faces) {
        const short = CLEAR.soft - faceGap(eye, f, x, r);
        if (short > 0) bad += 12 * short + Math.min(1, 25 * short);
    }
    for (const b of around.bodies) if (b.id !== around.touch) {
        const short = .08 - bodyGap(b, x, r);
        if (short > 0) bad += 12 * short + Math.min(1, 25 * short);
    }
    if (around.rail) {
        const short = .05 - railGap(around.rail, x, r);
        if (short > 0) bad += 12 * short + Math.min(2, 50 * short);
    }
    return bad;
}

/** Whether a ball here breaks a rule, or as good as. */
const blocked = (around: Around, x: V3, r: number): boolean =>
    around.bodies.some((b) => b.id !== around.touch && bodyGap(b, x, r) < CLEAR.body + .004) ||
    around.eye !== undefined && around.faces.some((f) => faceGap(around.eye!, f, x, r) < CLEAR.face + .003) ||
    around.rail !== undefined && railGap(around.rail, x, r) < CLEAR.rail - .002;

/** A straight stretch: its length, and a great deal more for every bit of it that breaks a rule. */
function stretch(around: Around, a: V3, b: V3, r: number): number {
    const far = distance(a, b), n = Math.max(1, Math.ceil(far / .1));
    let bad = 0;
    for (let k = 1; k <= n; k++) {
        const x = addScaled(a, sub(b, a), k / n);
        bad += blocked(around, x, r) ? 14 : Math.min(2, trouble(around, x, r));
    }
    return far * (1 + bad / n);
}

/** Whether it can fly straight there. */
export function straight(around: Around, a: V3, b: V3, r: number): boolean {
    const n = Math.max(1, Math.ceil(distance(a, b) / .1));
    for (let k = 1; k <= n; k++) if (blocked(around, addScaled(a, sub(b, a), k / n), r)) return false;
    return true;
}

/** The way from one place to another past every face and body, and inside the rail: the places to fly through, none when the way
 *  is clear. It joins up places round each head and body near the way, by the shortest way through them. */
export function route(around: Around, from: V3, to: V3, r: number): V3[] {
    if (straight(around, from, to, r)) return [];
    const nodes: V3[] = [to], eye = around.eye, way = sub(to, from), long = dot(way, way) || 1;
    const beside = (x: V3) => distance(x, addScaled(from, way, Math.max(0, Math.min(1, dot(sub(x, from), way) / long))));
    const put = (wanted: V3) => {
        const x = around.rail ? insideRail(around.rail, wanted, r, .03) : wanted;
        if (!blocked(around, x, r)) nodes.push(x);
    };
    const turns = [0, 1, 2, 3, 4, 5, 6, 7].map((k): [number, number] => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
    for (const b of around.bodies) if (b.id !== around.touch && Math.min(beside(b.a), beside(b.b)) < b.r + r + .5) {
        const top = b.a[1] > b.b[1] ? b.a : b.b, out = b.r + r + .1;
        put(add(top, [0, out, 0]));
        for (const [c, s] of turns) { put(add(top, [c * out, 0, s * out])); put(add(top, [c * out * .74, out * .74, s * out * .74])); }
    }
    if (eye) for (const face of around.faces) if (beside(face.at) < 1.6) {
        const h = sub(face.at, eye.at), far = length(h), ahead = unit(h), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
        for (const near of [distance(from, eye.at), distance(to, eye.at)]) {
            const wide = Math.asin(at01(face.r / far)) + Math.asin(at01(r / near)) + CLEAR.soft + .02;
            for (const [c, s] of turns) put(add(eye.at, scale(add(scale(ahead, Math.cos(wide)), scale(add(scale(right, c), scale(up, s)), Math.sin(wide))), near)));
        }
    }
    const cost = nodes.map((x) => stretch(around, from, x, r)), before = nodes.map(() => -1), done = nodes.map(() => false);
    for (;;) {
        let at = -1, least = Infinity;
        nodes.forEach((x, i) => { const all = cost[i]! + distance(x, to); if (!done[i] && all < least) { least = all; at = i; } });
        if (at <= 0) break;
        done[at] = true;
        nodes.forEach((x, i) => {
            if (done[i] || cost[at]! + distance(nodes[at]!, x) >= cost[i]!) return;
            const all = cost[at]! + stretch(around, nodes[at]!, x, r);
            if (all < cost[i]!) { cost[i] = all; before[i] = at; }
        });
    }
    const path: V3[] = [];
    for (let i = before[0]!; i >= 0; i = before[i]!) path.unshift(nodes[i]!);
    return path;
}

export const along = (a: V3, dir: V3, s: number): V3 => add(a, scale(dir, s));
