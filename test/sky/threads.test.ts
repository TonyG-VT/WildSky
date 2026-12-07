// The threads of light: taut when healthy, slack when drifted, with one control each (its slack).
import { describe, expect, it } from 'vitest';
import {
    BEADS, beadsOn, pointAlong, pointsFor, polylineLength, sagMetres, tangleOf, THREAD_SHAPE, threadFrame, threadLight, threadPoints,
    type ThreadSpec
} from '../../src/core/sky/threads.ts';
import { dot, sub, type V3 } from '../../src/core/sky/vec.ts';

const A: V3 = [0, -2, 0];
const B: V3 = [600, 20, -300];
const spec = (slack: number, seed = 'test'): ThreadSpec => ({ id: 't', from: A, to: B, slack, seed });
const pts = (s: ThreadSpec, t = 0): { p: Float32Array; n: number } => {
    const n = pointsFor(s);
    return { p: threadPoints(s, t, n), n };
};
const point = (p: Float32Array, i: number): V3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
const span = Math.hypot(600, 22, 300);

/** How far each point is from the straight line between the ends, at most. */
function furthestFromChord(p: Float32Array, n: number): number {
    const d = sub(B, A);
    const len2 = dot(d, d);
    let most = 0;
    for (let i = 0; i < n; i++) {
        const q = sub(point(p, i), A);
        const t = dot(q, d) / len2;
        const off = sub(q, [d[0] * t, d[1] * t, d[2] * t]);
        most = Math.max(most, Math.hypot(off[0], off[1], off[2]));
    }
    return most;
}

/** How far the thread hangs below its straight line, at most (metres). */
function deepestDrop(p: Float32Array, n: number): number {
    let most = 0;
    for (let i = 0; i < n; i++) {
        const s = i / (n - 1);
        const chordY = A[1] + (B[1] - A[1]) * s;
        most = Math.max(most, chordY - p[i * 3 + 1]!);
    }
    return most;
}

describe('a thread\'s shape', () => {
    it('is tied at both ends exactly, however slack and whenever', () => {
        for (const slack of [0, 0.3, 0.6, 1]) {
            for (const t of [0, 13.7, 600]) {
                const { p, n } = pts(spec(slack), t);
                expect(point(p, 0)).toEqual([A[0], A[1], A[2]]);
                expect(point(p, n - 1)).toEqual([B[0], B[1], B[2]]);
                for (const v of p) expect(Number.isFinite(v)).toBe(true);
            }
        }
    });

    it('taut: a near-straight line, never more than 0.6% of its span off the line between its ends', () => {
        for (const t of [0, 5, 31]) {
            const { p, n } = pts(spec(0), t);
            expect(furthestFromChord(p, n)).toBeLessThan(span * 0.006);
        }
    });

    it('slack: hangs deep, a fifth of its span or more below the line', () => {
        const { p, n } = pts(spec(1));
        expect(deepestDrop(p, n)).toBeGreaterThan(span * 0.2);
    });

    it('the slacker, the deeper it hangs and the longer it is', () => {
        let lastDrop = -1;
        let lastLength = 0;
        for (let i = 0; i <= 10; i++) {
            const s = spec(i / 10);
            const n = pointsFor(s);
            const p = threadPoints(s, 0, n);
            const drop = deepestDrop(p, n);
            const len = polylineLength(p, n);
            expect(drop).toBeGreaterThan(lastDrop);
            expect(len).toBeGreaterThanOrEqual(lastLength - 1e-3);
            lastDrop = drop;
            lastLength = len;
        }
        expect(sagMetres(100, 0)).toBeCloseTo(100 * THREAD_SHAPE.sagTaut, 9);
        expect(sagMetres(100, 1)).toBeCloseTo(100 * THREAD_SHAPE.sagSlack, 9);
    });

    it('no loops until it is past half slack; then it curls back on itself (tangled)', () => {
        expect(tangleOf(0.5)).toBe(0);
        expect(tangleOf(THREAD_SHAPE.tangleFrom)).toBe(0);
        expect(tangleOf(1)).toBe(1);
        const backwards = (s: ThreadSpec): boolean => {
            const n = pointsFor(s);
            const p = threadPoints(s, 0, n);
            const { along } = threadFrame(s);
            for (let i = 1; i < n; i++) if (dot(sub(point(p, i), point(p, i - 1)), along) < 0) return true;
            return false;
        };
        expect(backwards(spec(0.4))).toBe(false);
        expect(backwards(spec(0.95))).toBe(true);
    });

    it('sways slowly in the wind, more when slack, always the same for the same moment', () => {
        const a = pts(spec(0.7), 3).p;
        const b = pts(spec(0.7), 3).p;
        expect(Array.from(a)).toEqual(Array.from(b));
        const later = pts(spec(0.7), 4).p;
        expect(Array.from(later)).not.toEqual(Array.from(a));
        // a sixtieth of a second moves no point more than a few centimetres (slow sway, no jitter)
        const s = spec(1);
        const n = pointsFor(s);
        const p0 = threadPoints(s, 10, n);
        const p1 = threadPoints(s, 10 + 1 / 60, n);
        let most = 0;
        for (let i = 0; i < n; i++) most = Math.max(most, Math.hypot(p1[i * 3]! - p0[i * 3]!, p1[i * 3 + 1]! - p0[i * 3 + 1]!, p1[i * 3 + 2]! - p0[i * 3 + 2]!));
        expect(most).toBeLessThan(0.15);
        // two threads with their own seeds don't sway alike
        expect(Array.from(pts(spec(0.7, 'one'), 3).p)).not.toEqual(Array.from(pts(spec(0.7, 'two'), 3).p));
    });

    it('a thread tied at one point at both ends draws nothing strange', () => {
        const s: ThreadSpec = { id: 'zero', from: [5, 5, 5], to: [5, 5, 5], slack: 1 };
        const p = threadPoints(s, 2, pointsFor(s));
        for (const v of p) expect(v).toBe(5);
        expect(beadsOn(s, 1)).toEqual([]);
    });

    it('refuses too little room for its points', () => {
        expect(() => threadPoints(spec(0), 0, 50, new Float32Array(30))).toThrow(/room for 10 points/);
    });
});

describe('a thread\'s light and its beads', () => {
    it('lit when taut, its light going out as it slackens', () => {
        expect(threadLight(0)).toBe(1);
        expect(threadLight(1)).toBe(0);
        let last = 2;
        for (let i = 0; i <= 20; i++) {
            const v = threadLight(i / 20);
            expect(v).toBeLessThanOrEqual(last);
            last = v;
        }
    });

    it('beads glide from one end to the other at a steady speed, the same number all the time', () => {
        const s = spec(0);
        const count = Math.round(span / BEADS.spacing);
        const t0 = beadsOn(s, 20);
        const t1 = beadsOn(s, 21);
        expect(t0).toHaveLength(count);
        expect(t1).toHaveLength(count);
        for (let i = 0; i < count; i++) {
            let du = t1[i]!.u - t0[i]!.u;
            if (du < 0) du += 1;
            expect(du * span).toBeCloseTo(BEADS.speed, 6);
            expect(t0[i]!.u).toBeGreaterThanOrEqual(0);
            expect(t0[i]!.u).toBeLessThan(1);
        }
        // fully lit in the middle of a taut thread, faded at the very ends
        const mid = t0.find((b) => b.u > 0.2 && b.u < 0.8)!;
        expect(mid.light).toBe(1);
    });

    it('a drifted thread carries no beads', () => {
        for (const b of beadsOn(spec(BEADS.goneAt), 3)) expect(b.light).toBe(0);
        for (const b of beadsOn(spec(1), 3)) expect(b.light).toBe(0);
    });

    it('a bead sits on the thread: at the ends of the line, and on it in between', () => {
        const s = spec(0.2);
        const n = pointsFor(s);
        const p = threadPoints(s, 0, n);
        const out: [number, number, number] = [0, 0, 0];
        expect(pointAlong(p, n, 0, out)).toEqual([A[0], A[1], A[2]]);
        expect(pointAlong(p, n, 1, out)).toEqual([B[0], B[1], B[2]]);
        const m = pointAlong(p, n, 0.5, [0, 0, 0]);
        // within a sample's reach of some point of the line
        let near = Infinity;
        for (let i = 0; i < n; i++) near = Math.min(near, Math.hypot(m[0] - p[i * 3]!, m[1] - p[i * 3 + 1]!, m[2] - p[i * 3 + 2]!));
        expect(near).toBeLessThan(polylineLength(p, n) / (n - 1));
    });
});
