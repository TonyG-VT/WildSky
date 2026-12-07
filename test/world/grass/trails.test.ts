// Trails (kit/m1-roost.yaml grass.fixes F2): "Trampled grass bends away from the character along its path,
// stays down for a while and rises back gradually, so a trail follows the player and every Gearling. A trail
// stays visible for at least 2 seconds after the character passes and is gone within 20 seconds, rising
// smoothly, without a snap."
import { describe, expect, it } from 'vitest';
import { TrailMap } from '../../../src/world/grass/trails.ts';

const DT = 1 / 60;

/** Walks a pusher in a straight line from (x0, 0) to (x1, 0) at `speed`, pressing every frame. Returns the end time. */
function walk(map: TrailMap, x0: number, x1: number, speed: number, radius: number, start = 0): number {
    let t = start, x = x0;
    const dir = Math.sign(x1 - x0);
    while ((x1 - x) * dir > 0) {
        map.follow(x, 0);
        map.press(x, 0, radius, 1, dir * speed, 0, t);
        map.update(t);
        x += dir * speed * DT;
        t += DT;
    }
    return t;
}

describe('the trail map', () => {
    it('keeps a trail at least 2 s after the character passes, and has none left by 20 s', () => {
        const map = new TrailMap({ cell: 0.125, cells: 384 });
        const end = walk(map, -6, 6, 1.2, 0.45);
        // a spot on the path passed just now: still pressed 2 s later
        map.update(end + 2);
        expect(map.sample(5.5, 0, end + 2).strength).toBeGreaterThan(0.5);
        // everything recovers by 20 s after the last press
        map.update(end + 20);
        expect(map.sample(0, 0, end + 20).strength).toBe(0);
        expect(map.sample(5.5, 0, end + 20).strength).toBe(0);
        expect(map.liveCells).toBe(0);
    });

    it('rises back smoothly: no step bigger than 3% of a full press between two frames', () => {
        const map = new TrailMap({ cell: 0.125, cells: 384 });
        let worst = 0, prev = 1;
        for (let t = 0; t < 20; t += DT) {
            const r = map.recovery(t);
            if (t > 0) worst = Math.max(worst, prev - r);
            expect(r).toBeLessThanOrEqual(prev + 1e-12);
            prev = r;
        }
        expect(worst).toBeLessThan(0.03);
        expect(map.recovery(2)).toBeGreaterThan(0.5);
        expect(map.recovery(19.9)).toBeLessThan(0.001);
    });

    it('bends grass away from the path: forward in the middle, splayed outward at the sides', () => {
        const map = new TrailMap({ cell: 0.125, cells: 384 });
        const end = walk(map, -3, 3, 1.2, 0.45);
        const mid = map.sample(0, 0, end);
        expect(mid.dirX).toBeGreaterThan(0.9); // forward, the way the child walked (+X)
        const left = map.sample(0, 0.3, end);
        const right = map.sample(0, -0.3, end);
        expect(left.dirZ).toBeGreaterThan(0.3); // the +Z side leans +Z
        expect(right.dirZ).toBeLessThan(-0.3);
        expect(left.dirX).toBeGreaterThan(0); // and still forward
        expect(right.dirX).toBeGreaterThan(0);
    });

    it('a still pusher presses outward all round, and keeps it pressed while it stays', () => {
        const map = new TrailMap({ cell: 0.125, cells: 256 });
        map.follow(0, 0);
        for (let t = 0; t < 30; t += DT) { map.press(0, 0, 0.4, 1, 0, 0, t); map.update(t); }
        const e = map.sample(0.2, 0, 30);
        const n = map.sample(0, 0.2, 30);
        expect(e.strength).toBeGreaterThan(0.6);
        expect(e.dirX).toBeGreaterThan(0.9);
        expect(n.dirZ).toBeGreaterThan(0.9);
        expect(map.sample(0.06, 0.06, 30).strength).toBeGreaterThan(0.95);
    });

    it('a light press (a hidden Gearling rustling the grass) leaves a weaker trail', () => {
        const map = new TrailMap({ cell: 0.125, cells: 256 });
        map.follow(0, 0);
        map.press(0, 0, 0.3, 0.35, 0, 0, 0);
        map.update(0);
        expect(map.sample(0.03, 0.03, 0).strength).toBeCloseTo(0.35, 2);
        // a stronger press over it wins
        map.press(0, 0, 0.3, 1, 0, 0, 0.1);
        map.update(0.1);
        expect(map.sample(0.03, 0.03, 0.1).strength).toBeGreaterThan(0.95);
    });

    it('runs on game time: a paused clock holds the trail; the frame rate makes no difference', () => {
        const a = new TrailMap({ cell: 0.125, cells: 256 });
        const b = new TrailMap({ cell: 0.125, cells: 256 });
        a.follow(0, 0); b.follow(0, 0);
        a.press(0, 0, 0.4, 1, 1, 0, 0); b.press(0, 0, 0.4, 1, 1, 0, 0);
        for (let t = 0; t <= 4.0001; t += 1 / 30) a.update(t);
        for (let t = 0; t <= 4.0001; t += 1 / 144) b.update(t);
        expect(a.sample(0, 0, 4).strength).toBeCloseTo(b.sample(0, 0, 4).strength, 6);
        expect(Array.from(a.bytes)).toEqual(Array.from(b.bytes));
    });

    it('following the player keeps nearby trails and clears only what wraps round', () => {
        const map = new TrailMap({ cell: 0.25, cells: 64 }); // 16 m across
        map.follow(0, 0);
        map.press(1, 1, 0.5, 1, 0, 0, 0);
        map.update(0);
        expect(map.sample(1, 1, 0).strength).toBeGreaterThan(0.9);
        map.follow(4, 0); // 4 m on: the pressed spot is still inside the window
        expect(map.sample(1, 1, 0).strength).toBeGreaterThan(0.9);
        map.follow(30, 0); // far away: it has wrapped out
        expect(map.sample(1, 1, 0).strength).toBe(0);
        // the slot the old press used is clean for the new place
        expect(map.sample(30 + 1 - 16, 1, 0).strength).toBe(0);
    });

    it('writes premultiplied bytes the shader can blend: push = direction x strength', () => {
        const map = new TrailMap({ cell: 0.125, cells: 128 });
        map.follow(0, 0);
        map.press(0, 0, 0.3, 1, 0, 0, 0);
        map.update(0);
        const n = map.cells;
        const i = ((Math.floor(0.2 / 0.125) % n) + n) % n, j = 0;
        const o = (j * n + i) * 4;
        const st = map.bytes[o + 2]! / 255;
        const px = map.bytes[o]! / 255 * 2 - 1;
        expect(st).toBeGreaterThan(0.2);
        // pushed toward +X (and a little +Z, the cell's centre being off the axis), as far as its strength
        expect(px).toBeGreaterThan(st * 0.85);
        expect(px).toBeLessThanOrEqual(st + 0.01);
    });

    it('forgets every press when the game clock goes back (a rewind or restart)', () => {
        const map = new TrailMap({ cell: 0.125, cells: 128 });
        map.follow(0, 0);
        map.press(0, 0, 0.4, 1, 0, 0, 100);
        map.update(100);
        expect(map.sample(0, 0, 100).strength).toBeGreaterThan(0.9);
        map.update(3); // the clock went back to the start
        expect(map.sample(0, 0, 3).strength).toBe(0);
        expect(map.liveCells).toBe(0);
    });
});
