// Read-only facts for a tester: what the playing line names, where that is,
// how much of a sample around it sits inside the frame, and the nearest
// edge of the surface under the player. Calling these changes nothing.

import { FERRY } from '../../engine-tests/greybox/src/ferry.mjs';
import { inside } from '../../engine-tests/greybox/src/geom.mjs';
import { OUTLINE, PIER } from '../../engine-tests/greybox/src/layout.mjs';

export type Point = [number, number, number];

export type WalkEdge = {
    /** Which surface, and which side when the surface is the pier. */
    name: string;
    /** Metres to the edge. Negative means the player is past it. */
    distance: number;
    point: Point;
};

export type LineSight = {
    line: string | null;
    names: string[];
    where: Point | null;
    /** Share of the sample inside the frame, from 0 to 1. This does not test cover. */
    inView: number;
    edge: WalkEdge;
};

const NAMED_RADIUS: Record<string, number> = {
    cloud: 8, bigWind: 8, approachCloud: 8, farIslands: 12,
    approachFalls: 6, approachMill: 5, windmill: 5, horn: 0.45,
    clock: 1.2, clockHammer: 0.8, tangle: 1.4,
};

export function namedRadius(name: string): number {
    return NAMED_RADIUS[name] ?? 0.8;
}

// The grey box ships plain arrays. A 2-long tuple is tighter than those files are.
type Poly = readonly (readonly number[])[];

function closest(poly: Poly, x: number, z: number, y: number, name: string): WalkEdge {
    let best = Infinity;
    let px = x;
    let pz = z;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const qx = a[0] + t * dx;
        const qz = a[1] + t * dz;
        const d = Math.hypot(x - qx, z - qz);
        if (d < best) {
            best = d;
            px = qx;
            pz = qz;
        }
    }
    const insidePoly = inside(poly as [number, number][], x, z);
    return { name, distance: insidePoly ? best : -best, point: [px, y, pz] };
}

function pierPoly(): Poly {
    const { x0, x1, z0, z1 } = PIER;
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

function pierSide(at: Point, edge: WalkEdge): WalkEdge {
    const [x, , z] = at;
    const [px, , pz] = edge.point;
    const onX = Math.abs(px - PIER.x0) < 0.05 || Math.abs(px - PIER.x1) < 0.05;
    const side = onX
        ? (Math.abs(px - PIER.x1) < Math.abs(px - PIER.x0) ? 'east' : 'west')
        : (Math.abs(pz - PIER.z1) <= Math.abs(pz - PIER.z0) ? 'south' : 'north');
    // A point just inside a corner still names the nearer side by the gap, not the corner pick above.
    const gaps = [
        ['east', PIER.x1 - x],
        ['west', x - PIER.x0],
        ['south', PIER.z1 - z],
        ['north', z - PIER.z0],
    ] as const;
    let name = side;
    let gap = Infinity;
    for (const [label, d] of gaps) {
        if (Math.abs(d) < gap) {
            gap = Math.abs(d);
            name = label;
        }
    }
    return { ...edge, name: 'pier ' + name };
}

/** Nearest edge of the surface under the player. Ferry `at` is ship-local. Ashore `at` is world. */
export function nearestWalkEdge(part: string, at: Point): WalkEdge {
    if (part === 'ferry') return closest(FERRY.outline, at[0], at[2], at[1], 'ferry deck');
    const pier = pierSide(at, closest(pierPoly(), at[0], at[2], at[1], 'pier'));
    const onPier = at[0] >= PIER.x0 - 2 && at[0] <= PIER.x1 + 2 && at[2] >= PIER.z0 - 2 && at[2] <= PIER.z1 + 2;
    if (onPier) return pier;
    return closest(OUTLINE, at[0], at[2], at[1], 'island');
}

export type Look = { eye: Point; aim: Point; fov: number };

/** Share of a small sphere around `point` that sits inside the camera frame. No cover test. */
export function frameShare(look: Look, point: Point, radius: number, aspect = 16 / 9): number {
    const [ex, ey, ez] = look.eye;
    const fx = look.aim[0] - ex;
    const fy = look.aim[1] - ey;
    const fz = look.aim[2] - ez;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const f: Point = [fx / fl, fy / fl, fz / fl];
    const rx = f[2];
    const rz = -f[0];
    const rl = Math.hypot(rx, rz) || 1;
    const right: Point = [rx / rl, 0, rz / rl];
    const up: Point = [
        right[1] * f[2] - right[2] * f[1],
        right[2] * f[0] - right[0] * f[2],
        right[0] * f[1] - right[1] * f[0],
    ];
    const tanV = Math.tan((look.fov / 2) * Math.PI / 180);
    const tanH = tanV * aspect;
    const offsets = [0, 0.65, -0.65];
    let seen = 0;
    let n = 0;
    for (const ox of offsets) {
        for (const oy of offsets) {
            for (const oz of offsets) {
                if (ox === 0 && oy === 0 && oz === 0) {
                    // centre once
                } else if (Math.abs(ox) + Math.abs(oy) + Math.abs(oz) < 0.6) continue;
                n++;
                const p: Point = [point[0] + ox * radius, point[1] + oy * radius, point[2] + oz * radius];
                const dx = p[0] - ex;
                const dy = p[1] - ey;
                const dz = p[2] - ez;
                const z = dx * f[0] + dy * f[1] + dz * f[2];
                if (z <= 0.05) continue;
                const x = (dx * right[0] + dy * right[1] + dz * right[2]) / z;
                const y = (dx * up[0] + dy * up[1] + dz * up[2]) / z;
                if (Math.abs(x) <= tanH && Math.abs(y) <= tanV) seen++;
            }
        }
    }
    return n ? seen / n : 0;
}

/**
 * A picture that keeps the boy and a named place inside the frame.
 * The eye first steps back from the pair, at most 14 m. A follow camera
 * that has climbed above the deck looks down: that step climbs further,
 * keeps the far place, and loses the boy. Then the eye stands behind him,
 * near his shoulders, on the side away from the place, and steps back from
 * him until both fit (at most 18 m from him). The aim sits between them,
 * closer to the boy.
 */
export function pairFrame(eye: Point, boy: Point, place: Point, fov: number,
    boyRadius = 0.45, placeRadius = 0.8, aspect = 16 / 9): { eye: Point; aim: Point } {
    const aimAt = (from: Point): Point => [
        boy[0] + (place[0] - boy[0]) * 0.4,
        boy[1] + (place[1] - boy[1]) * 0.4,
        boy[2] + (place[2] - boy[2]) * 0.4,
    ];
    const holds = (from: Point) => {
        const look = { eye: from, aim: aimAt(from), fov };
        return frameShare(look, boy, boyRadius, aspect) >= 0.5
            && frameShare(look, place, placeRadius, aspect) >= 0.5;
    };
    if (holds(eye)) return { eye: [eye[0], eye[1], eye[2]], aim: aimAt(eye) };
    const mid: Point = [
        boy[0] + (place[0] - boy[0]) * 0.35,
        boy[1] + (place[1] - boy[1]) * 0.35,
        boy[2] + (place[2] - boy[2]) * 0.35,
    ];
    let from: Point = [eye[0], eye[1], eye[2]];
    for (let i = 0; i < 16; i++) {
        const dx = from[0] - mid[0];
        const dy = from[1] - mid[1];
        const dz = from[2] - mid[2];
        const span = Math.hypot(dx, dy, dz) || 1;
        from = [from[0] + dx / span * 1.5, from[1] + dy / span * 1.5, from[2] + dz / span * 1.5];
        const moved = Math.hypot(from[0] - eye[0], from[1] - eye[1], from[2] - eye[2]);
        if (holds(from) || moved > 14) break;
    }
    if (holds(from)) return { eye: from, aim: aimAt(from) };
    // Behind the boy, away from the place. A place beside him uses the
    // way from the high eye down to him, so a tiny gap cannot flip the side.
    let awayX = boy[0] - place[0];
    let awayZ = boy[2] - place[2];
    let flat = Math.hypot(awayX, awayZ);
    if (flat < 1.5) {
        awayX = boy[0] - eye[0];
        awayZ = boy[2] - eye[2];
        flat = Math.hypot(awayX, awayZ) || 1;
    }
    const ux = awayX / flat;
    const uz = awayZ / flat;
    from = [boy[0] + ux * 3.2, boy[1] + 0.55, boy[2] + uz * 3.2];
    for (let i = 0; i < 12 && !holds(from); i++) {
        from = [from[0] + ux * 1.4, from[1], from[2] + uz * 1.4];
        if (Math.hypot(from[0] - boy[0], from[2] - boy[2]) > 18) break;
    }
    return { eye: from, aim: aimAt(from) };
}

type NamedLine = { subject?: string | null; caption?: string };

/**
 * What the line on screen names. A help reminder plays its caption while the
 * beat leaves `playing` empty, so the horn line would otherwise name nothing.
 * A beat that is already playing a line keeps that line.
 */
export function captionSubject(playing: string | null, caption: string | null,
    lines: Record<string, NamedLine | undefined>): { line: string | null; subject: string | null } {
    const spoken = playing ? lines[playing] : undefined;
    if (spoken?.subject) return { line: playing, subject: spoken.subject };
    if (caption) {
        const byKey = lines[caption];
        if (byKey) return { line: playing ?? caption, subject: byKey.subject ?? null };
        const match = Object.entries(lines).find(([, line]) => line?.caption === caption);
        if (match) return { line: playing ?? match[0], subject: match[1]?.subject ?? null };
    }
    return { line: playing, subject: spoken?.subject ?? null };
}

export function lineSight(part: string, at: Point, line: string | null, names: string[], where: Point | null,
    look: Look | null, radius = 0.8): LineSight {
    const inView = where && look ? frameShare(look, where, radius) : 0;
    return {
        line,
        names: names.slice(),
        where: where ? [where[0], where[1], where[2]] : null,
        inView,
        edge: nearestWalkEdge(part, at),
    };
}
