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

/** How far into the picture a point is: 1 in the middle, 0 at the edge, below 0 outside it or behind the camera. */
export function inPicture(eye: Eye, x: V3): number {
    const d = sub(x, eye.at), f = unit(eye.forward), z = dot(d, f);
    if (z < .05) return -1;
    const right = unit(cross(f, [0, 1, 0])), up = cross(right, f), tall = Math.tan(eye.fov / 2) * z;
    return 1 - Math.max(Math.abs(dot(d, up)) / tall, Math.abs(dot(d, right)) / (tall * eye.aspect));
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
export const CLEAR = { face: .007, soft: .035, body: .025, rail: .02 };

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

/** Where to fly when a face is in the way: over the head in the picture, never across it. Undefined when the way is clear. */
export function overFace(around: Around, from: V3, to: V3, r: number): V3 | undefined {
    const eye = around.eye, long = distance(from, to);
    if (!eye || long < .25) return undefined;
    for (const face of around.faces) for (const t of [.15, .3, .45, .6, .75, .9]) {
        const x = addScaled(from, sub(to, from), t);
        if (faceGap(eye, face, x, r) >= CLEAR.face) continue;
        const h = sub(face.at, eye.at), far = length(h), near = distance(x, eye.at), axis = cross(h, [0, 1, 0]);
        if (length(axis) < .05 * far) return undefined;
        const up = Math.asin(at01(face.r / far)) + Math.asin(at01(r / near)) + CLEAR.soft + .05;
        const over = add(eye.at, scale(qrot(qaxis(unit(axis), up), unit(h)), near));
        return distance(from, over) < .14 ? undefined : over;
    }
    return undefined;
}

export const along = (a: V3, dir: V3, s: number): V3 => add(a, scale(dir, s));
