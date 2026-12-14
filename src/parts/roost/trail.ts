import type { Point3 } from '../../core/child-pose.ts';
import { crew, groups, type LessonState, type Site } from './lesson.ts';

export const sites: Site[] = ['roof', 'pier', 'grass'];
export const spots: Record<number, Point3> = {
    4: [-21.535, 3.611, -1.75], 5: [-21.335, 3.611, -3.4], 6: [26.2624, 1.507, 13.0421],
    7: [-2.5, .0547, -17.5], 8: [1.5, .0547, -17], 9: [2, .0547, -21], 10: [-1.5, .0547, -21.5]
};
export const yard: Point3 = [0, .06, 1.8];
export const trellis: Point3 = [-20.37, .03, -2.6];
export const barrel: Point3 = [26.2624, 1.027, 13.0421];
export const bakery: Point3 = [-18.2, .03, 3.95];
export const snag = (n: number): Point3 => [n === 4 ? -22.08 : -21.88, 4.121, spots[n][2]];
export const distance = (a: Point3, b: Point3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const atHome = (p: Point3) => p[0] > -6.45 && p[0] < 5.6 && p[2] > -2.2 && p[2] < 5.6 && p[1] < 1.7;
export const siteOf = (n: number): Site => n < 6 ? 'roof' : n === 6 ? 'pier' : 'grass';
export const collected = (s: LessonState, site: Site) => groups[site].every(id => s.finds.includes(id));
export const waiting = (s: LessonState) => sites.filter(site => collected(s, site) && !s.yard.includes(site));
export const followers = (s: LessonState) => s.finds.map(id => crew.indexOf(id) + 1)
    .filter(n => n > s.seats && !s.yard.includes(siteOf(n)));
export const aimFor = (site: Site, s: LessonState, p: Point3): Point3 => {
    if (site === 'pier') {
        if (p[0] < 6) return [6.5, 0, 13];
        if (p[0] < 15) return [16.8, 0, 13];
        return barrel;
    }
    if (site === 'roof' && p[1] < 3.25) return trellis;
    return spots[crew.indexOf(groups[site].find(id => !s.finds.includes(id))!) + 1] ?? yard;
};

// The hopper makes its own trip. The child's controller and jump input are independent.
// Metres in the authored Haven frame. Paired top-edge marks make the grip visible.
type Leg = { to: Point3; seconds: number; arc?: number; action?: string };
export const crossing: readonly Leg[] = [
    { to: [24.95, 1.027, 13], seconds: .65, arc: .55, action: 'free' },
    { to: [22.6, 0, 13], seconds: 1.22 },
    { to: [21.06, 0, 13], seconds: .54, action: 'run' },
    { to: [18.92, 0, 13], seconds: .76, arc: .71, action: 'spring' },
    { to: [16.23, 0, 13], seconds: 1.02 },
    ...[15.9, 14.7, 13.5].flatMap((x, i): Leg[] => [
        { to: [x + .16, (i + 1) * .6 - .23, 13], seconds: .42, arc: .09, action: 'grip' },
        { to: [x + .16, (i + 1) * .6 + .08, 13], seconds: .32, action: 'lift' },
        { to: [x - .46, (i + 1) * .6, 13], seconds: .42, arc: .1, action: 'clear' },
        { to: [x - .85, (i + 1) * .6, 13], seconds: .23 }
    ]),
    { to: [10.3, 1.8, 13], seconds: 1.14 },
    { to: [6.7673, 0, 13], seconds: 1.55, action: 'slide' }
];
export const duration = crossing.reduce((t, leg) => t + leg.seconds, 0);
export function hopperAt(t: number) {
    let start = spots[6];
    for (const { to, seconds, arc = 0, action } of crossing) {
        if (t <= seconds) {
            const k = Math.max(0, t / seconds);
            const point = start.map((a, i) => a + (to[i] - a) * k) as Point3;
            point[1] += 4 * arc * k * (1 - k);
            return { point, action };
        }
        t -= seconds;
        start = to;
    }
    return { point: start, action: 'bank' };
}

// A grip stays on its crate lip while the spring compresses and extends.
export function gripAt(point: Point3): Point3 {
    const i = Math.round((16.06 - point[0]) / 1.2);
    return [15.9 - i*1.2, .618 + .6*i, 13];
}
