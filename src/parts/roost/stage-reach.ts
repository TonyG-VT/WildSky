// Presentation-only stand-in. No shared animation track, camera, input or saved
// position is edited. One model is visible at a time, including during cancellation.
import { readChildPose, type Point3 } from '../../core/child-pose.ts';
import { group, shapes } from '../../game/morning/props.ts';
import type { Shell } from '../../game/shell.ts';
import type { Stage } from './stage.ts';
import { ease, pad } from './stage-crew.ts';
import { plate } from './stage-furniture.ts';

type Stand = { feet: Point3; yaw: number; drop: number; hand: -1 | 1; touch: Point3 };
function stand(feet: Point3, yaw: number, drop: number, touch: Point3, hand: -1 | 1 = -1): Stand {
    return {feet, yaw, drop, touch, hand};
}

// Layout 94a398c. Work from the front edge of the block, not its centre.
// The final roost handoff calls for the 320 mm crouch at the waiting hopper.
export function workingStand(key: string): Stand | undefined {
    const [kind, suffix] = key.split('.'), n = Number(suffix);
    if (n >= 1 && n <= 10 && Number.isInteger(n)) {
        if (kind === 'bell') {
            const [x, y, z] = plate(n);
            return stand([x - .33, .06, .619], 132, n <= 5 ? 0 : .2, [x, y - .06396, z]);
        }
        if (kind === 'pad') {
            const [x, y, z] = pad(n);
            const hand = n % 5 ? -1 : 1;
            const high = n < 6;
            return stand([x + hand * (high ? .30 : .357), .116, high ? .126 : .172],
                -155 * hand, high ? 0 : .241, [x, y + (high ? .05 : .2), z + .10], hand);
        }
    }
    switch (key) {
        case 'board': return stand([3.696, .06, .515], 132, 0, [4.1, .708, .327]);
        case 'hopper': return stand([-1.687, .116, .760], 101, .32, [-1.28, .4424, .705]);
        case 'whistle': return stand([2.021, .116, .218], -127, 0, [1.72, .90, .0415], 1);
        case 'rope': return stand([-3.446, .06, .60], 132, .16, [-3.13, .68, .311]);
        case 'roof.4': return stand([-22.434, 3.611, -1.842], 90, .26, [-22.1215, 4.121, -1.75]);
        case 'roof.5': return stand([-22.234, 3.611, -3.492], 90, .26, [-21.9215, 4.121, -3.4]);
        case 'barrel': return stand([25.48, 1.027, 13.042], 90, 0, [25.8124, 1.747, 13.0421]);
    }
}

type Node = ReturnType<typeof group>;
const add = (a: Point3, b: Point3, scale: number): Point3 =>
    [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const delta = (a: Point3, b: Point3) => add(b, a, -1);
const lerp = (a: Point3, b: Point3, t: number) => add(a, delta(a, b), t);
const dot = (a: Point3, b: Point3) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const radians = Math.PI / 180;
export const whistleSeconds = .96;

function joint(a: Point3, b: Point3, bend: Point3, length: number) {
    const axis = delta(a, b), d2 = Math.max(.0001, dot(axis, axis));
    const normal = add(bend, axis, -dot(bend, axis)/d2);
    const rise = Math.sqrt(Math.max(0, length*length - d2/4));
    return add(lerp(a, b, .5), normal, rise / (Math.hypot(...normal) || 1));
}

function costume(root: Node) {
    const make = shapes();
    const skin = '#d8956c', coat = '#425c85', linen = '#e8c394', shoe = '#5c3a2e', slate = '#564439';
    const trunk = group(root, 'coat');
    make(trunk, 'vest', 'capsule', coat, 0, .727, 0, .289, .444, .212);
    make(trunk, 'trousers', 'sphere', slate, 0, .528, 0, .249, .191, .191);
    make(trunk, 'belt', 'cylinder', shoe, 0, .589, 0, .27, .046, .204);
    make(trunk, 'scarf', 'sphere', '#354d78', 0, .934, 0, .32, .139, .274);
    make(trunk, 'plain head', 'sphere', skin, 0, 1.098, .012, .281, .307, .269);
    make(trunk, 'hair', 'sphere', '#71351f', 0, 1.178, -.022, .319, .235, .32);
    for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5;
        make(trunk, 'curl', 'sphere', i % 3 ? '#72351f' : '#823e23', .114 * Math.sin(a),
            1.165 + .048 * Math.cos(a), .116 * Math.cos(a) - .018, .1, .134, .094);
    }
    make(trunk, 'satchel', 'box', shoe, 0, .721, -.104, .219, .212, .083);
    make(trunk, 'flap', 'box', '#96633f', 0, .78, -.141, .229, .105, .031);
    make(trunk, 'stud', 'sphere', '#e4ad4e', 0, .736, -.163, .036, .036, .018);
    function limb(name: string, colour: string, thickness: number) {
        const segment = make(root, name, 'cylinder', colour, 0, 0, 0, thickness, 1, thickness);
        return (a: Point3, b: Point3) => {
            const [dx, dy, dz] = delta(a, b);
            segment.setLocalPosition(...lerp(a, b, .5));
            segment.setLocalScale(thickness, Math.max(.001, Math.hypot(dx, dy, dz)), thickness);
            segment.setLocalEulerAngles(Math.atan2(Math.hypot(dx, dz), dy) / radians, Math.atan2(dx, dz) / radians, 0);
        };
    }
    const sides = [-1, 1].map(side => {
        const thigh = limb('trousers', slate, .116), shin = limb('gaiter', shoe, .097);
        const upper = limb('sleeve', coat, .089), lower = limb('cuff', linen, .075);
        const knee = make(root, 'knee', 'sphere', slate, 0, 0, 0, .117, .117, .117);
        const boot = make(root, 'boot', 'sphere', shoe, 0, 0, 0, .118, .113, .206);
        const shoulder = make(root, 'shoulder', 'sphere', coat, 0, 0, 0, .114, .114, .114);
        const elbow = make(root, 'elbow', 'sphere', coat, 0, 0, 0, .092, .092, .092);
        const glove = group(root, side < 0 ? 'right glove' : 'left glove');
        const mitten = make(glove, 'mitten', 'sphere', linen, 0, 0, 0, .085, .096, .083);
        const grasp = side > 0 ? group(glove, 'whistle grip') : null;
        if (grasp) {
            make(grasp, 'palm', 'sphere', linen, .040, .003, 0, .060, .047, .044);
            for (const y of [-.007, .004, .015]) {
                make(grasp, 'finger', 'sphere', linen, .009, y, .004, .047, .013, .016);
            }
            make(grasp, 'thumb', 'sphere', linen, .017, .018, -.019, .030, .018, .019);
        }
        return (drop: number, gait: number, lift: number, use: number, touch: Point3, yaw: number, pitch?: number) => {
            const ankle: Point3 = [side * .084, .064 + Math.max(0, lift * side), gait * side * .118];
            const hip: Point3 = [side * .072, .501 - drop, -.15 * drop];
            const bend = joint(hip, ankle, [side * .13, 0, 1], .233);
            thigh(hip, bend);
            shin(bend, ankle);
            knee.setLocalPosition(...bend);
            boot.setLocalPosition(...add(ankle, [0, -.008, .039], 1));
            const up = use * ease((touch[1] - .81 + drop) / .32);
            const origin: Point3 = [side * (.109 + up * .018), .8524 - drop + up * .052, .049 * use];
            const hand = lerp([side * .173, .479 - drop, .066 - gait * side * .105], touch, use);
            // At the pipe the surveyed contact is at the fingers. End the cuff
            // at the wrist, east of the barrel, so the opening stays visible.
            const close = pitch === undefined ? 0 : ease(use);
            const wrist = add(hand, [.058 * Math.cos(yaw), .004, .058 * Math.sin(yaw)], close);
            const pivot = joint(origin, wrist, [side * (.48 + up), -.83, -.43], .232);
            upper(origin, pivot);
            lower(pivot, wrist);
            shoulder.setLocalPosition(...origin);
            elbow.setLocalPosition(...pivot);
            glove.setLocalPosition(...hand);
            if (grasp) {
                const fold = ease((close - .25) / .6);
                mitten.enabled = fold < 1;
                mitten.setLocalScale(.085 * (1-fold), .096 * (1-fold), .083 * (1-fold));
                grasp.enabled = fold > 0;
                grasp.setLocalScale(fold, fold, fold);
                if (grasp.enabled) glove.setEulerAngles(pitch ?? 0, 0, 0);
                else glove.setLocalEulerAngles(0, 0, 0);
            }
        };
    });
    return (work: Stand, reach: number, gait: number, lift: number, pitch?: number) => {
        const drop = work.drop * reach;
        trunk.setLocalPosition(0, -drop, -.15 * drop);
        const [x, y, z] = delta(work.feet, work.touch);
        const c = Math.cos(work.yaw * radians), s = Math.sin(work.yaw * radians);
        const point: Point3 = [c*x - s*z, y, s*x + c*z];
        sides[0](drop, gait, lift, work.hand === -1 ? reach : 0, point, work.yaw * radians);
        sides[1](drop, gait, lift, work.hand === 1 ? reach : 0, point, work.yaw * radians, pitch);
    };
}

function route(a: Point3, b: Point3) {
    const path = [a];
    // Use the open strip just south of the deck when crossing between stations.
    if (Math.abs(b[0] - a[0]) > 1.70 && Math.abs(a[2]) < 6 && Math.abs(b[2]) < 6 && Math.abs(b[0]) < 6) {
        path.push([a[0], .06, 1.28], [b[0], .06, 1.28]);
    }
    path.push(b);
    const lengths = path.slice(1).map((p, i) => Math.hypot(...delta(path[i], p)));
    const distance = lengths.reduce((sum, d) => sum + d, 0);
    const seconds = Math.max(.10, distance / 3.4);
    return {
        seconds,
        sample(t: number) {
            let remaining = Math.max(0, Math.min(distance, distance * t));
            for (let i = 0; i < lengths.length; i++) {
                const d = lengths[i];
                if (remaining <= d || i === lengths.length - 1) {
                    const [dx, , dz] = delta(path[i], path[i + 1]);
                    const at = lerp(path[i], path[i + 1], d ? Math.min(1, remaining / d) : 1);
                    if (Math.abs(at[0]) < 6 && Math.abs(at[2]) < 6) {
                        at[1] = Math.abs(at[0]) < 2.3 && at[2] > -1.6 && at[2] < 1 ? .116 : .06;
                    }
                    return {at, yaw: Math.atan2(dx, dz) / radians};
                }
                remaining -= d;
            }
            return {at: b, yaw: 0};
        }
    };
}

export function stageReach(shell: Shell, stage: Stage) {
    const scene = shell.stage.app.root;
    const player = scene.findByName('Skywright') as Node | null;
    const mannequin = group(scene, 'Skywright at a work spot');
    mannequin.enabled = false;
    const pose = costume(mannequin);
    const hidden: NonNullable<Node['render']>[] = [];
    let at: Point3 = [0, 0, 0], yaw = 0;
    let lifted = false;
    let action: { from: Point3; work: Stand; push: boolean; pipe: boolean; elapsed: number; there: ReturnType<typeof route>; back: ReturnType<typeof route> } | null = null;
    function feet(): Point3 {
        const live = readChildPose();
        if (live) return live.position;
        const p = player?.getPosition();
        return p ? [p.x, p.y, p.z] : [0, .06, 1.53];
    }
    function cancel() {
        if (action?.pipe && !lifted && action.elapsed > action.there.seconds + .36) stage.liftWhistle(0);
        action = null;
        mannequin.enabled = false;
        for (const part of hidden) part.enabled = true;
        hidden.length = 0;
    }
    function tap(key: string) {
        const work = workingStand(key);
        if (!work || !player) return 0;
        if (key === 'rope') work.touch = stage.point('rope');
        const from: Point3 = [...feet()];
        if (!action) {
            at = from;
            yaw = readChildPose()?.facing ?? player.getEulerAngles().y;
            for (const part of player.findComponents('render') as NonNullable<Node['render']>[]) {
                if (!part.enabled) continue;
                part.enabled = false;
                hidden.push(part);
            }
            mannequin.enabled = true;
        }
        const there = route(at, work.feet);
        const push = key === 'barrel';
        const end = push ? add(work.feet, [1, 0, 0], 1) : work.feet;
        if (key === 'whistle') lifted = false;
        action = {from, work, push, pipe: key === 'whistle', elapsed: 0, there, back: route(end, from)};
        tick(0);
        return there.seconds + .36;
    }
    function tick(dt: number) {
        if (!action) return;
        const {work, from, there, back, push, pipe} = action;
        const elapsed = action.elapsed += dt;
        const away = elapsed - there.seconds - .95 - (push ? 1.1 : pipe ? whistleSeconds : 0);
        if (Math.hypot(...delta(from, feet())) > .135) return cancel();
        let target = work;
        if (pipe && elapsed > there.seconds + .36) {
            const progress = (elapsed - there.seconds - .36) / whistleSeconds;
            target = {...work, touch: stage.liftWhistle(progress)};
            if (progress >= 1 - 1e-8) lifted = true;
        }
        if (away >= back.seconds) return cancel();
        const moving = elapsed < there.seconds || away > 0;
        const leg = away > 0 ? back : there;
        const motion = leg.sample((away > 0 ? away : elapsed) / leg.seconds);
        at = motion.at;
        const slide = push && !moving ? ease((elapsed - there.seconds - .36) / 1.1) : 0;
        at[0] += slide;
        const goal = moving ? motion.yaw : work.yaw;
        yaw += (((goal - yaw + 540) % 360 + 360) % 360 - 180) * (moving ? 1 - Math.exp(-18 * dt) : Math.min(1, dt * 26));
        const reach = ease((elapsed - there.seconds) / .36) * ease(-away / .32);
        if (reach >= .98) yaw = work.yaw;
        const swing = moving ? Math.sin(elapsed * 15) : .68 * Math.sin(slide * Math.PI * 4);
        mannequin.setLocalPosition(...at);
        mannequin.setLocalEulerAngles(0, yaw, 0);
        // Follow the rim as the barrel tips on its bottom hoop.
        if (slide) target = {...work, touch: add(work.touch, [0, 1, 0], .154 * Math.sin(slide * Math.PI))};
        pose(target, reach, swing, moving ? .094 * Math.sin(elapsed * 15 + 1.57) : 0,
            pipe ? stage.pipePitch() : undefined);
    }
    return {
        tap, tick, cancel, active: () => !!action, lifted: () => lifted,
        // Signed time from the surveyed grip, independent of the walk up.
        pickupMs: () => action?.pipe ? 1000 * (action.elapsed - action.there.seconds - .36) : null,
        point(): Point3 {
            if (!action) return add(feet(), [0, 1.65, 0], 1);
            return add(at, [0, 1.4 - action.work.drop, 0], 1);
        },
        destroy() { cancel(); mannequin.destroy(); },
    };
}
