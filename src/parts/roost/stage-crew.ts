// A single holder per identity, from the search site to the yard and the numbered shelf.
import type { Shell } from '../../game/shell.ts';
import { Gearling, loadContainer, type Rig } from '../../actors/gearlings/gearling.js';
import bounds from '../../actors/gearlings/shell-bounds.json';
import { group, type Shapes } from '../../game/morning/props.ts';
import { crew, type Gear } from './lesson.ts';

type AppBase = Shell["stage"]["app"];
type Entity = ReturnType<typeof group>;
export type Point = [number, number, number];
export type Placement = 'seat' | 'line' | 'fence' | 'yard' | 'hidden' | Point;
export type Miss = 'bump' | 'skip' | 'no-pad';
export const pad = (n: number): Point => [((n - 1) % 5 - 2) * .64, n <= 5 ? 1.2 : .4, -.274];
export const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const blend = (a: Point, b: Point, k: number): Point => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const heading = (a: Point, b: Point) => Math.atan2(b[0] - a[0], b[2] - a[2]) * 180 / Math.PI;
const turn = (a: number, b: number, k: number) => a + (((b - a + 540) % 360) - 180) * k;
const haul = (climb: number) => ease((climb - .30) / .48);
const files = import.meta.glob<string>([
    '../../../library/aw-gearling-*/*.glb', '../../../library/aw-gearling-*/rig-map.json',
    '../../../engine-tests/gearlings/models/{crawler,lift,lamp,hopper}/*.glb',
    '../../../engine-tests/gearlings/models/{crawler,lift,lamp,hopper}/rig-map.json',
], { query: '?url', import: 'default', eager: true });

async function model(app: AppBase, slug: Gear, light: boolean) {
    const name = slug + (light ? '.lite.glb' : '.glb');
    const dir = ['../../../library/aw-gearling-' + slug + '/', '../../../engine-tests/gearlings/models/' + slug + '/']
        .find(folder => files[folder + name] && files[folder + 'rig-map.json']);
    if (!dir) {
        if (!(slug in pending)) throw Error('Missing Gearling ' + slug);
        return null;
    }
    const [loaded, response] = await Promise.all([
        loadContainer(app, files[dir + name], name),
        fetch(files[dir + 'rig-map.json']),
    ]);
    if (!response.ok) throw Error('Missing Gearling rig ' + slug);
    const rig: Rig = await response.json();
    if (rig.slug !== slug || !rig.clips.fold) throw Error('Wrong Gearling rig ' + slug);
    return { loaded, rig };
}

const pending = { lift: '#f1dcae', lamp: '#ffba28', hopper: '#298cc4', crawler: '#58a856' };
const coal = '#253843', brass = '#dc9135', cream = '#fff6d5';

interface Body {
    entity: Entity;
    pose(time: number, fold: number, speed: number, climb: number): void;
    destroy(): void;
}

// Until the four new files join, keep the same contacts, colours, block size and floor pivots.
// The feet and working parts draw in before the clasp closes. Nothing switches scale on landing.
function waitingBody(parent: Entity, make: Shapes, slug: keyof typeof pending): Body {
    const entity = group(parent, 'waiting.' + slug);
    const shell = group(entity, 'hood');
    const gear = group(entity, 'tool');
    const colour = pending[slug];
    const spring = slug === 'hopper';
    make(shell, 'case', 'box', colour, 0, .1, 0, .198, .198, .195);
    make(shell, 'band', 'box', brass, 0, .029, 0, .2, .019, .2);
    make(shell, 'clasp', 'box', coal, 0, .028, .099, .06, .043, .012);
    const eyes: Entity[] = [];
    const wheels: Entity[] = [];
    for (const sign of [-1, 1]) {
        const eye = group(shell, 'eye', .046 * sign, .126, .092);
        eyes.push(eye);
        make(eye, 'rim', 'sphere', coal, 0, 0, 0, .083, .083, .028);
        make(eye, 'ivory', 'sphere', cream, 0, 0, .004, .069, .069, .021);
        make(eye, 'lens', 'sphere', '#0e2633', 0, 0, .01, .047, .054, .016);
        make(eye, 'glint', 'sphere', '#ffffff', -.009, .012, .016, .014, .014, .004);
        if (spring) {
            make(gear, 'foot', 'capsule', coal, sign * .128, .027, 0, .105, .28, .055)
                .setLocalEulerAngles(90, 0, 0);
            for (let j = 0; j < 4; j++) {
                make(gear, 'spring', 'cylinder', j % 2 ? brass : cream, .132 * sign, .063 + .025 * j, 0, .087, .022, .087);
            }
            make(gear, 'pad', 'box', colour, sign * .14, .156, 0, .11, .039, .17);
        } else {
            for (const z of [-.15, .15]) {
                const wheel = group(gear, 'wheel', .17 * sign, .082, z);
                wheels.push(wheel);
                make(wheel, 'tyre', 'cylinder', coal, 0, 0, 0, .164, .054, .164).setLocalEulerAngles(0, 0, 90);
                make(wheel, 'hub', 'cylinder', brass, .025 * sign, 0, 0, .09, .012, .09).setLocalEulerAngles(0, 0, 90);
                make(wheel, 'lug', 'sphere', cream, .031 * sign, .03, 0, .012, .02, .02);
            }
        }
    }
    if (!spring) make(gear, 'chassis', 'box', coal, 0, .093, 0, .301, .073, .39);
    if (slug === 'lift') {
        for (const x of [-.12, .12]) for (const sign of [-1, 1]) {
            make(gear, 'scissors', 'box', brass, x, .4, 0, .022, .43, .026).setLocalEulerAngles(40 * sign, 0, 0);
        }
        make(gear, 'rim', 'box', coal, 0, .571, 0, .38, .037, .48);
        make(gear, 'deck', 'box', colour, 0, .59, 0, .37, .014, .47);
    }
    if (slug === 'lamp') {
        make(gear, 'stem', 'cylinder', coal, 0, .29, -.13, .062, .38, .062);
        make(gear, 'hood', 'cylinder', brass, 0, .43, -.016, .23, .226, .23).setLocalEulerAngles(90, 0, 0);
        make(gear, 'light', 'sphere', cream, 0, .43, .096, .175, .175, .08);
    }
    let winch: ((climb: number) => void) | undefined;
    if (slug === 'crawler') {
        const arm = group(gear, 'winch'), hook = group(arm, 'catch');
        make(arm, 'mount', 'cylinder', coal, 0, .158, .202, .081, .172, .08);
        const shaft = make(arm, 'arm', 'box', brass, 0, .21, .275, .043, .045, .186);
        make(hook, 'hook', 'box', brass, 0, .04, .355, .05, .381, .04);
        make(hook, 'return', 'box', brass, 0, -.13, .305, .046, .036, .118);
        winch = climb => {
            const cast = ease(climb / .28) * ease((1 - climb) / .16);
            const length = .49 * (1 - haul(climb));
            shaft.setLocalScale(.043, .045, .186 + length);
            shaft.setLocalPosition(0, .21, .275 + length * .5);
            hook.setLocalPosition(0, 0, length);
            arm.setLocalScale(1, .07 + .93 * cast, .16 + .84 * cast);
            arm.setLocalPosition(0, .17 * (1 - cast), 0);
        };
    }
    let wheelDegrees = 0, previous = 0;
    return {
        entity,
        pose(time, fold, speed, climb) {
            const open = 1 - fold;
            gear.enabled = open > .001;
            gear.setLocalScale(.05 + open * .95, .05 + open * .95, .05 + open * .95);
            gear.setLocalPosition(0, fold * .079, 0);
            shell.setLocalScale(1 + .37 * open, 1, 1 + .51 * open);
            shell.setLocalPosition(0, open * ((spring ? .126 : .104) + .005 * Math.sin(time * 3)), open * .06);
            for (const eye of eyes) eye.setLocalScale(1, 1 - .93 * Math.pow(Math.max(0, Math.sin(time * 1.67 + colour.length + colour.charCodeAt(3))), 130), 1);
            wheelDegrees += speed * Math.min(.2, time - previous) / .082 * 180 / Math.PI;
            previous = time;
            for (const wheel of wheels) wheel.setLocalEulerAngles(wheelDegrees, 0, 0);
            winch?.(climb);
        },
        destroy: () => entity.destroy(),
    };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof model>>>;
function riggedBody(app: AppBase, parent: Entity, {loaded, rig}: Loaded): Body {
    const body = new Gearling(app, loaded, rig, { name: 'roost.' + rig.slug, seed: Number(rig.id.split('.').at(-1)),
        parent, cullBoxes: bounds[rig.slug as keyof typeof bounds] ?? {} });
    let last = '';
    return {
        entity: body.entity,
        pose(time, fold, speed, climb) {
            if (fold > 0) {
                body.setFold(fold);
                last = 'fold';
            } else if (climb > 0 && rig.clips.climb) {
                body.play('climb', { at: time - rig.clips.climb.length * climb, speed: 1, fade: 0 });
                last = 'climb';
            } else {
                const name = speed > .025 && rig.clips.drive ? 'drive' : 'idle';
                const rate = name === 'drive' ? Math.min(5, speed / (rig.clips.drive.ground_speed_mps || 1)) : 1;
                if (name !== last) body.play(name, {at: time, speed: rate, fade: last === 'fold' || !last ? 0 : .15});
                else body.setRate(rate, time);
                last = name;
            }
            body.update(time);
        },
        destroy: () => body.destroy(),
    };
}

type Pose = { at: Point; yaw: number; fold: number; pitch: number; climb: number };
function rest(n: number, where: Placement, yaw = 0, folded = false): Pose {
    let at: Point = [0, 0, 0];
    if (Array.isArray(where)) at = [...where];
    if (where === 'seat') { at = pad(n); folded = true; }
    if (where === 'yard') {
        at = [2.60 + (n - 4) % 4 * .49, .06, n < 8 ? 1.83 : 2.52];
        if (n === 5) at[1] = 1.12;
        yaw = -18;
    }
    if (where === 'line') {
        const line: Record<number, [Point, number]> = {
            4: [[.956, .116, .55], 180], 5: [[2.52, 1.44, .35], -35],
            6: [[-1.28, .116, .705], 0], 7: [[-.02, .06, 2.11], 34],
            8: [[.866, .06, 2.11], -36], 9: [[.79, .06, 2.11], 37],
            10: [[1.72, .06, 2.11], -31],
        };
        [at, yaw] = line[n] ?? [at, yaw];
    }
    if (where === 'fence') {
        at = n === 9 ? [2.821, .06, -1.155] : [3.47, .06, -1.125];
        yaw = n === 9 ? -17 : -14;
    }
    return { at, yaw, pitch: 0, fold: +folded, climb: 0 };
}

function flight(n: number, start: Pose, end: Pose, t: number, leaving: boolean, miss?: Miss): Pose {
    const k = ease(t);
    let at = blend(start.at, end.at, k);
    let yaw = turn(start.yaw, end.yaw, k), fold = mix(start.fold, end.fold, k);
    let pitch = 0, climb = 0;
    const hop = (u: number, height: number) => 4 * height * u * (1 - u);
    if (miss) {
        // Retry only after a visible excursion. Reach the occupied front, pass the gap
        // or run beyond the last pad, then come all the way back to the waiting spot.
        const contact: Point = miss === 'bump' ? [-1.28, 1.14, .029]
            : miss === 'skip' ? [-.64, .415, -.23] : [1.997, .26, .34];
        const u = Math.min(1, t / .47, (1 - t) / .4);
        at = blend(end.at, contact, ease(u));
        at[1] += hop(u, .32);
        fold = ease(u * 1.3);
        pitch = (miss === 'bump' ? -10 : 8) * u;
    } else if (end.fold === 1 && start.fold < 1) {
        if (n === 4) {
            // Tip onto the post. At full extension the wheel plane is z=.045,
            // and the hook underside is y=1.210. Release before leaving the guides.
            const reach: Point = [.956, .385, .045], hang: Point = [.956, .875, .045];
            const cast = ease(t / .18);
            const seat = ease((t - .76) / .24);
            climb = Math.max(0, Math.min(1, (t - .18) / .54));
            at = blend(blend(blend(start.at, reach, cast), hang, haul(climb)), end.at, seat);
            at[1] += hop(seat, .21);
            pitch = -90 * cast * (1 - seat);
            yaw = 180 * (1 - seat);
            fold = ease((t - .72) / .24);
        } else if (n === 5) {
            // Both rotors must be folded before travelling between the frame uprights.
            fold = ease(t / .53);
            const fly = ease((t - .53) / .47);
            at = blend(start.at, end.at, fly);
            at[1] += hop(fly, .095);
            at[2] += hop(fly, .37);
        } else {
            const jump = Math.min(1, Math.max(0, (t - .15) / .85));
            at = blend(start.at, end.at, ease(jump));
            at[1] += hop(jump, n === 6 ? .39 : .32);
            fold = ease((t - .07) / .57);
            pitch = 7 * Math.sin(2 * Math.PI * jump);
        }
    } else if (leaving && start.fold) {
        // Come clear of the neighbouring blocks before opening out to full width.
        const drop = Math.min(1, t / .26), run = ease((t - .26) / .74);
        const ground: Point = [start.at[0], .116, .84];
        at = blend(blend(start.at, ground, ease(drop)), end.at, run);
        at[1] += hop(drop, .22);
        fold = 1 - ease((drop - .39) / .61);
        yaw = turn(start.yaw, end.yaw, ease((t - .18) / .16));
    } else if (start.fold > end.fold) {
        at[1] += hop(t, .34);
        fold = start.fold * (1 - ease((t - .4) / .6));
    } else {
        const facing = heading(start.at, end.at);
        yaw = turn(turn(start.yaw, facing, ease(t / .22)), end.yaw, ease((t - .78) / .22));
    }
    return { at, yaw, fold, pitch, climb };
}

export async function loadCrew(app: AppBase, parent: Entity, make: Shapes, low: boolean) {
    const models = await Promise.all(crew.map(slug => model(app, slug, low)));
    const friends = models.map((data, i) => {
        const n = i + 1;
        const body = data ? riggedBody(app, parent, data) : waitingBody(parent, make, crew[i] as keyof typeof pending);
        const entity = body.entity;
        let pose = rest(n, n <= 3 ? 'seat' : 'hidden');
        let motion: { from: Pose; to: Pose; duration: number; t: number; leaving: boolean; miss?: Miss } | null = null;
        let previous = pose.at;
        entity.enabled = n <= 3;
        const mark = group(parent, 'tick.' + n);
        make(mark, 'short', 'box', cream, -.023, 0, 0, .021, .077, .01).setLocalEulerAngles(0, 0, 43);
        make(mark, 'long', 'box', cream, .033, .019, 0, .021, .133, .01).setLocalEulerAngles(0, 0, -32);
        mark.enabled = false;
        return {
            set(where: Placement, yaw?: number, folded?: boolean) {
                motion = null;
                entity.enabled = where !== 'hidden';
                pose = rest(n, where, yaw, folded);
                entity.setLocalPosition(...pose.at);
            },
            move(where: Placement, duration: number, miss?: Miss) {
                if (where === 'hidden') { this.set(where); return; }
                entity.enabled = true;
                const to = rest(n, where), leaving = Array.isArray(where);
                if (leaving) to.yaw = heading([pose.at[0], .116, .84], to.at);
                motion = { from: pose, to, t: 0, duration: Math.max(.001, duration), leaving, miss };
            },
            mark,
            get centre(): Point {
                const [x, y, z] = pose.at;
                const h = mix([.36, .22, .23, .155, .2, .165, .28, .16, .28, .17][i], .10, pose.fold);
                return [x, y + h, z + pose.fold * .105];
            },
            draw(dt: number, time: number, shake: number) {
                if (!entity.enabled) return;
                if (motion) {
                    const t = Math.min(1, (motion.t += dt) / motion.duration);
                    pose = flight(n, motion.from, motion.to, t, motion.leaving, motion.miss);
                    if (t >= 1) { pose = motion.to; motion = null; }
                }
                const [x, y, z] = pose.at;
                const speed = dt > 0 ? Math.min(6, Math.hypot(x - previous[0], z - previous[2]) / dt) : 0;
                previous = pose.at;
                entity.setLocalPosition(x, y, z);
                entity.setLocalEulerAngles(pose.pitch, pose.yaw, pose.fold === 1 ? shake * (n % 2 ? -1 : 1) : 0);
                body.pose(time, pose.fold, speed, pose.climb);
                if (mark.enabled) mark.setLocalPosition(x, y + (pose.fold === 1 ? .274 : .665), z + .128);
            },
            dispose: () => body.destroy(),
        };
    });
    return { friends, standins: crew.filter((_, i) => !models[i]) };
}
