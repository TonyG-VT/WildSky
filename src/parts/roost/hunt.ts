import type { Point3 } from '../../core/child-pose.ts';
import { actor, brass, group, loadModel, shapes } from '../../game/morning/props.ts';
import type { Shell } from '../../game/shell.ts';
import type { Stage } from './stage.ts';
import { crew, type LessonState } from './lesson.ts';
import { atHome, barrel, distance, duration, followers, gripAt, hopperAt, snag, spots } from './trail.ts';
import type { Effects } from './sound.ts';
import barrelUrl from '../../../engine-tests/greybox/library/aw-barrel/barrel.glb?url';

const blend = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3 - 2*t);

export async function createHunt(shell: Shell, stage: Stage, s: LessonState, effects: Effects) {
    const cask = await loadModel(shell.stage.app, barrelUrl, shell.params.tier);
    const root = group(shell.stage.app.root, 'Roost search');
    const make = shapes();
    root.addChild(cask);
    cask.setEulerAngles(0, -90, 0);
    cask.setPosition(...barrel);
    const plum = actor(root, make, 'Plum', '#a24c64', 1.15).root;
    plum.setPosition(-20, .09, -1);
    plum.setEulerAngles(0, 75, 0);
    make(plum, 'apron', 'box', '#fff0c7', 0, .74, .17, .36, .4, .04);
    make(plum, 'hat', 'cylinder', '#fff0c7', 0, 1.51, -.01, .44, .22, .44);
    make(plum, 'cap', 'sphere', '#fff9e8', 0, 1.64, -.01, .52, .19, .5);
    const ties = [4, 5].map(n => {
        const loop = group(root, 'snag.' + n, ...snag(n));
        for (const k of [-1, 1]) {
            make(loop, 'strand', 'capsule', '#994027', .26, -.07, .11 * k, .035, .69, .035)
                .setLocalEulerAngles(0, 5 * k, 77);
        }
        make(loop, 'catch', 'cylinder', brass, 0, -.1, 0, .05, .4, .05);
        make(loop, 'pin', 'sphere', '#fece56', 0, .05, 0, .12, .12, .12);
        return loop;
    });
    // The grass reaches well above the meadow floor. Let the earth Rusty
    // pushed aside break the tops of the blades all the way to his tracks.
    for (let i = 0; i < 18; ++i) {
        const x = -2.5 + .16 * Math.sin(i * .47);
        for (const side of [-1, 1]) {
            const rise = .42 + .09 * Math.sin(i * 1.6 + side);
            const z = -13 - .248 * i + side * .046;
            make(root, 'upturned soil', 'sphere', (i + side) % 3 ? '#935432' : '#70412a',
                x + side * .19, .04, z, .34, rise * 2, .47)
                .setLocalEulerAngles(0, i * 21, side * 8);
            if (i % 2) make(root, 'clod', 'sphere', '#b67d4a',
                x + side * .156, rise + .012, z + .02, .108, .094, .15);
        }
    }
    const clumps = [7, 8, 9, 10].map(n => {
        const tuft = group(root, 'long grass', ...spots[n]);
        for (let i = 0; i < 24; ++i) {
            const angle = 2.4 * i;
            const h = .32 + (i * 7 % 13) * .027;
            const dist = .32 + (i % 4) * .06;
            make(tuft, 'blade', 'cone', ['#687734','#97a552','#8d9b46'][i % 3],
                dist * Math.sin(angle), h * .46, dist * Math.cos(angle), .092, h, .11)
                .setLocalEulerAngles(14 * Math.cos(angle), 0, -14 * Math.sin(angle));
        }
        return tuft;
    });
    // Give the hopper a pair of moving brass grips (the joint and the lip contact).
    const grips = [-1, 1].map(side => {
        const grip = group(root, 'hopper.grip');
        make(grip, 'reach', 'capsule', brass, .11, -.07, side * .111, .042, .33, .042)
            .setLocalEulerAngles(0, 0, 58);
        make(grip, 'palm', 'box', '#4e3941', -.025, 0, side * .111, .112, .036, .059);
        return grip;
    });
    let pushing = s.finds.includes('hopper') ? duration + 2 : -1;
    let metAtBank = s.finds.includes("hopper");
    let previous = '';
    const trace: { t:number; point:Point3; action?:string }[] = [];
    const following = new Map<number, Point3>();
    let seconds = 0;
    let lastLocationSound = -4;
    const trail: Point3[] = [];
    const freed = (n: number) => {
        if (n === 6) pushing = 0;
        else following.set(n, [...spots[n]]);
    };
    for (let n = 4; n <= 10; n++) {
        if (!s.finds.includes(crew[n-1])) stage.friend(n, spots[n], n < 6 ? 90 : 0);
    }
    function tick(dt: number, here: Point3, state: LessonState, departing: boolean) {
        seconds += dt;
        ties.forEach((node, i) => { node.enabled = !state.finds.includes(crew[3+i]); });
        clumps.forEach((node, i) => {
            const open = state.finds.includes(crew[6+i]);
            node.setLocalScale(open ? 1.3 : 1, open ? .24 : 1, open ? 1.3 : 1);
            node.setLocalEulerAngles(0, 0, Math.sin(seconds * 2.2+i) * 5);
        });
        if (pushing >= 0) pushing += dt;
        const roll = ease(pushing / 1.1);
        cask.setPosition(barrel[0] + roll, barrel[1] + Math.sin(roll * Math.PI) * .154, barrel[2]);
        cask.setEulerAngles(0, -90, -roll * 16 * (1-roll));
        const time = pushing - .48;
        const running = time >= 0 && time < duration;
        const hop = hopperAt(time);
        const grip = running && (hop.action === 'grip' || hop.action === 'lift');
        for (const hand of grips) {
            hand.enabled = grip;
            if (grip) {
                hand.setPosition(...gripAt(hop.point));
            }
        }
        if (running) {
            stage.friend(6, hop.point, -90);
            following.set(6, hop.point);
            if ((hop.action ?? '') !== previous) {
                previous = hop.action ?? '';
                trace.push({ t: time, point: hop.point, action: previous });
                if (previous === 'spring') effects.play('spring-02');
                if (previous === 'grip') effects.play('gearling-tap');
                if (previous === 'free') effects.play('barrel-climb-out');
            }
        }
        if (!metAtBank && time >= duration) {
            const bank = hopperAt(duration).point;
            stage.friend(6, bank, -90);
            following.set(6, bank);
            if (here[0] <= 7.5) {
                trail.length = 0;
                metAtBank = true;
            }
        }
        const tail = followers(state);
        if (!trail.length || distance(here, trail[0]) >= .13) {
            trail.unshift([...here]);
            if (trail.length > 72) trail.pop();
        }
        if (!departing) tail.forEach((n, i) => {
            if (n === 6 && !metAtBank) return;
            const roof = n <= 5 && here[1] > 1.7;
            const goal = roof ? spots[n] : trail[Math.min(trail.length - 1, (i+1) * 6)];
            const old = following.get(n) ?? [...goal];
            const len = distance(old, goal);
            const k = Math.min(1, dt * 5.4 / Math.max(len, .1));
            const point: Point3 = [blend(old[0], goal[0], k), blend(old[1], goal[1], Math.min(k, dt*5)), blend(old[2], goal[2], k)];
            if (n === 5) point[1] = Math.max(point[1], goal[1] + .66 + .045 * Math.sin(seconds * 4));
            if (n === 10 && goal[1] < .03) point[1] = .03;
            const yaw = Math.atan2(goal[0]-old[0], goal[2]-old[2]) * 180 / Math.PI;
            stage.friend(n, point, yaw);
            following.set(n, point);
        });
        if (!atHome(here) && seconds - lastLocationSound > 5.8) {
            const region = Object.keys(spots).map(Number).find(n =>
                !state.finds.includes(crew[n-1]) && distance(here, spots[n]) < 7);
            if (region) {
                effects.play(region <= 5 ? 'roof-gearling-thump' : region === 6 ? 'barrel-bang' : 'long-grass-push', .32);
                lastLocationSound = seconds;
            }
        }
    }
    return { tick, freed, trace, close: () => root.destroy(),
        crossing: () => pushing >= 0 && pushing < duration + .48,
        routeTime: () => pushing - .48 };
}
