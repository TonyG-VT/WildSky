// Where Tassel sits in the picture: head and tail inside it, off the game's buttons and the caption, behind nobody and in
// front of nobody's face, on the side the player faces. The mark or the spot beside the player is the wish. This keeps the
// wish while it is good and otherwise finds the nearest good place. Plain geometry, like keep-clear.ts.
import { hiddenBy, insideRail, outOf, trouble, type Around, type Eye, type Face, type Frame } from './keep-clear.ts';
import { add, addScaled, clamp, cross, distance, dot, length, scale, smoothstep, sub, unit, type V3 } from './vec.ts';

export interface Wish {
    readonly goal: V3; readonly around: Around; readonly r: number;
    /** The picture the camera is in, or is on its way to, and what that has to keep free. */
    readonly eye?: Eye | undefined; readonly frame?: Frame | undefined;
    /** The player's head, the way they face, and where Tassel is now. */
    readonly home: V3; readonly facing?: V3 | undefined; readonly now: V3;
    readonly look: V3; readonly talking: boolean;
    /** Roughly where its tail hangs, `s` metres out, from a place: to the left (-1), the right (1) or straight back (0), and
     *  with `calm`, as if there were no wind. */
    readonly tail: (x: V3, side: number, s: number, calm?: boolean) => V3;
    /** Whether nothing solid stands between a place and the player or the camera. */
    readonly open?: ((x: V3) => boolean) | undefined;
}

const angle = (a: V3, b: V3) => Math.acos(clamp(dot(a, b) / ((length(a) * length(b)) || 1), -1, 1));
const worse = (short: number, step: number, slope: number) => short > 0 ? step * Math.min(1, 25 * short) + slope * short : 0;

function head(w: Wish, x: V3): number {
    const { rail, ...others } = w.around, people: Around = { ...others, ...(w.eye && { eye: w.eye }) }, away = distance(x, w.goal);
    let bad = 2.2 * (trouble(people, x, w.r + .01) + (rail ? trouble({ faces: [], bodies: [], rail }, x, w.r) : 0));
    bad += 1.1 * Math.min(away, .8) + .5 * Math.max(0, away - .8) + .3 * Math.min(1, distance(x, w.now));
    if (w.eye) {
        if (w.frame) bad += worse(outOf(w.eye, w.frame, x, w.r), 2, 10);
        bad += worse(.045 - hiddenBy(w.eye, w.around, x, w.r), 1.6, 8);
        const near = distance(x, w.eye.at), size = w.r / (2 * Math.tan(w.eye.fov / 2) * near);
        bad += 6 * Math.max(0, size - .15);
        if (w.talking) bad += .8 * smoothstep(1.4, 2.8, angle(sub(w.look, x), sub(w.eye.at, x)));
    }
    if (w.facing) bad += .5 * smoothstep(1.3, 2.4, angle(w.facing, sub([x[0], w.home[1], x[2]], w.home)));
    return bad;
}

/** The angle between a ball's edge and the nearest head in front of it, as the camera sees them. Infinity with none there. */
function headGap(eye: Eye, faces: readonly Face[], x: V3, r: number): number {
    const d = sub(x, eye.at), far = length(d);
    return faces.reduce((gap, f) => {
        const h = sub(f.at, eye.at), near = length(h);
        return near >= far || near < .05 ? gap : Math.min(gap, angle(h, d) - Math.asin(clamp(f.r / near, 0, 1)) - Math.asin(clamp(r / far, 0, 1)));
    }, Infinity);
}

/** The tail gives way to the rail by itself, so that weighs little. The picture's edge, a face or a body behind it weighs a lot.
 *  A head in front of it weighs a lot too: seen from the camera the tail lies over it. The wind takes the tail round less than
 *  the guess above says, so the tail straight back, level or hanging, has to keep clear air round every head as well. */
function tail(w: Wish, x: V3): number {
    const { rail, ...others } = w.around, people: Around = { ...others, ...(w.eye && { eye: w.eye }) };
    const hang = (side: number) => [.15, .29, .43].reduce((sum, s) => {
        const p = w.tail(x, side, s);
        return sum + trouble(people, p, .06) + (rail ? .05 * Math.min(2, trouble({ faces: [], bodies: [], rail }, p, .05)) : 0) +
            (w.eye && w.frame ? worse(outOf(w.eye, w.frame, p, .05), .6, 4) : 0) + (w.eye ? worse(-hiddenBy(w.eye, w.around, p, .03), .3, 1) : 0);
    }, 0);
    const eye = w.eye, clear = (p: V3) => eye ? worse(.05 - headGap(eye, w.around.faces, p, .05), .9, 8) : 0;
    const back = [.15, .29, .43].reduce((sum, s) => {
        const p = w.tail(x, 0, s, true);
        return sum + clear(p) + clear([p[0], x[1], p[2]]);
    }, 0);
    return .8 * Math.min(hang(-1), hang(1)) + .8 * back;
}

/** What is wrong with a place. Below about .3 it is a good one. */
export const price = (w: Wish, x: V3): number => head(w, x) + tail(w, x) + (w.open && !w.open(x) ? 1.5 : 0);

/** The best place there is, and its price. */
export function seat(w: Wish): [V3, number] {
    let best = w.goal, least = price(w, w.goal);
    const rail = w.around.rail, low = w.home[1] - .85, high = w.home[1] + 1.1;
    const weigh = (wanted: V3) => {
        const x = rail ? insideRail(rail, wanted, w.r, .055) : wanted;
        if (x[1] < Math.min(low, w.goal[1]) || x[1] > Math.max(high, w.goal[1])) return;
        let bad = head(w, x);
        if (bad >= least) return;
        bad += tail(w, x);
        if (bad < least && (!w.open || w.open(x))) { least = bad; best = x; }
    };
    if (least > .3) {
        for (const r of [.17, .34, .55, .8]) for (const y of [0, .26, -.2, .5]) for (let k = 0; k < 10; k++) {
            const a = k * Math.PI / 5 + r;
            weigh(add(w.goal, [Math.cos(a) * r, y, Math.sin(a) * r]));
        }
        // And all over the picture, at the player's depth, nearer and farther.
        if (w.eye && w.frame) {
            const { at, fov, aspect } = w.eye, f = unit(w.eye.forward), right = unit(cross(f, [0, 1, 0])), up = cross(right, f);
            const deep = (p: V3) => dot(sub(p, at), f), z = deep(w.home), wide = aspect / 2 - w.frame.edge - .07;
            for (const d of [z - .3, z, z + .35, z + .8, deep(w.goal)]) if (d > .6) for (const y of [.3, .2, .1, 0, -.12, -.22, -.3]) for (let k = -4; k <= 4; k++) {
                const m = 2 * Math.tan(fov / 2) * d;
                weigh(add(addScaled(at, f, d), add(scale(right, k / 4 * wide * m), scale(up, y * m))));
            }
        }
    }
    return [best, least];
}
