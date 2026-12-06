// films.mjs: what each film shows, played on the same controller as the scenarios, one physics step a film frame
// (60 a second). Each yields after a step; ctx.caption says, in plain words, what is happening.
import { toWorld } from './math.mjs';

function* say(ctx, text, frames = 0) { ctx.caption = text; for (let i = 0; i < frames; i++) { ctx.step({ keys: null }); yield; } }
function* walk(ctx, n, keys, speed) { for (let i = 0; i < n; i++) { ctx.step({ keys, speed }); yield; } }
function* until(ctx, cond, max, controls = {}) { for (let i = 0; i < max && !cond(); i++) { ctx.step(controls); yield; } }

export const FILMS = {
    'steps-slopes': {
        sim: { ferry: 'still' },
        *run(ctx) {
            ctx.place('step-0.3');
            yield* say(ctx, 'A 0.3 m step: walking up it, across and down the far side', 40);
            yield* walk(ctx, 60 * 11, [0, 0, 1], 0.8);
            ctx.place('step-0.45');
            yield* say(ctx, 'A 0.45 m step is too high to step up: the child stops at it', 30);
            yield* walk(ctx, 60 * 4, [0, 0, 1], 0.8);
            ctx.place('ramp-35');
            yield* say(ctx, 'A 35-degree slope: up, over and down at a run', 30);
            yield* walk(ctx, 60 * 4, [0, 0, 1], 3.5);
            ctx.place('ramp-50');
            yield* say(ctx, 'A 50-degree slope is too steep: no climbing it', 30);
            yield* walk(ctx, 60 * 3, [0, 0, 1], 0.8);
            yield* say(ctx, 'A 50-degree slope is too steep: no climbing it', 30);
        },
    },
    'ledges-jumps': {
        sim: { ferry: 'still' },
        *run(ctx) {
            for (const h of [0.5, 1.0, 1.335]) {
                ctx.place(`ledge-${h}`);
                yield* say(ctx, `Walking into a ${h} m ledge climbs onto it`, 20);
                yield* walk(ctx, 60 * 5.2, [0, 0, 1], 0.8);
            }
            ctx.place('wall-1.5');
            yield* say(ctx, 'A 1.5 m wall is too high to climb', 20);
            yield* walk(ctx, 60 * 4, [0, 0, 1], 0.8);
            ctx.place({ pos: [4, 0, 1], yaw: 0 });
            yield* say(ctx, 'A standing jump: 0.8 m', 40);
            ctx.step({ jump: true }); yield;
            yield* say(ctx, 'A standing jump: 0.8 m', 80);
            ctx.place('jump-stand');
            yield* say(ctx, 'Walking off a 2 m ledge, jump pressed just after the feet leave it: it still jumps', 20);
            let left = null;
            for (let i = 0; i < 60 * 5; i++) {
                const jump = left !== null && ctx.sim.t - left >= 0.1 && !ctx.jumped;
                if (jump) ctx.jumped = true;
                ctx.step({ keys: [0, 0, -1], jump });
                yield;
                if (left === null && ctx.ch.mode === 'air') left = ctx.sim.t;
            }
        },
    },
    trellis: {
        sim: { ferry: 'still' },
        *run(ctx) {
            ctx.place('trellis');
            yield* say(ctx, 'A click on the trellis: the child walks to it and climbs up (each part as long as its climbing clip)', 30);
            ctx.step({ click: { kind: 'trellis' } }); yield;
            yield* until(ctx, () => !ctx.pl.route && !ctx.ch.task, 60 * 30);
            yield* say(ctx, 'On the roof. A click on the ground below: back down the trellis', 40);
            ctx.step({ click: { kind: 'ground', point: toWorld(ctx.sim.course.trellis.pose, [0, 0, 2.5]), frame: 'world' } }); yield;
            yield* until(ctx, () => !ctx.pl.route && !ctx.ch.task, 60 * 30);
            yield* say(ctx, 'Back on the ground', 40);
        },
    },
    barrel: {
        sim: { ferry: 'still' },
        *run(ctx) {
            ctx.place('barrel');
            yield* say(ctx, 'Walking into the barrel pushes it, the hands kept on its side', 20);
            yield* walk(ctx, 60 * 5, [0, 0, 1], 0.8);
            yield* say(ctx, 'Turning while pushing: the child walks round it', 0);
            yield* walk(ctx, 100, [1, 0, 0]);
            yield* walk(ctx, 100, [0, 0, -1]);
            yield* say(ctx, 'And pushing it back', 0);
            yield* walk(ctx, 60 * 4.5, [0, 0, -1]);
            yield* say(ctx, 'Letting go: the barrel stays where it stopped', 60);
            const b = ctx.sim.course.barrel;
            ctx.place({ pos: [b.pos[0], 0, b.pos[2] - 1.3], yaw: 0 });
            yield* say(ctx, 'Pushed into the end wall, it stops short of it, and nothing shakes', 10);
            yield* walk(ctx, 60 * 13, [0, 0, 1]);
        },
    },
    clicks: {
        sim: { ferry: 'still' },
        *run(ctx) {
            ctx.place('ob-start');
            const go = function* (text, point) {
                ctx.caption = text;
                ctx.step({ click: { kind: 'ground', point, frame: 'world' } }); yield;
                yield* until(ctx, () => !ctx.pl.route && !ctx.ch.task, 60 * 40);
                yield* say(ctx, text, 30);
            };
            yield* go('A click beyond a wall: the child walks round it', [79, 0, 9]);
            yield* go('Through the 1 m gap between two walls', [87, 0, 10]);
            yield* go('Up the step and across', [94, 0.3, 5]);
            yield* go('Into the dead end, round its open side', [86.5, 0, 24.5]);
            yield* go('A click inside the closed pen: as near as it can get, then still', [74.5, 0, 24.5]);
        },
    },
    ferry: {
        sim: { ferry: 'lurch', lurchAt: 14 },
        *run(ctx) {
            ctx.place('deck-aft');
            yield* say(ctx, 'On the sailing ferry: standing still, carried by the deck', 60 * 3);
            ctx.caption = 'Walking on the deck while it sails';
            for (const [n, d] of [[100, [1, 0]], [60, [0, -1]], [140, [1, 0]]]) for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; }
            ctx.caption = 'Into the cabin: the camera comes closer';
            for (const [n, d] of [[120, [1, 0]], [80, [0, 1]], [100, [-1, 0]]]) for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; }
            ctx.caption = 'Out again';
            for (const [n, d] of [[100, [-1, 0]], [60, [0, -1]]]) for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; }
            yield* say(ctx, 'A gust lurches the deck; the child jumps as it hits', 20);
            while (ctx.sim.t < 14.2) { ctx.step({ keys: null }); yield; }
            ctx.step({ jump: true }); yield;
            yield* say(ctx, 'A gust lurches the deck; the child jumps as it hits', 120);
            ctx.caption = 'Up the steps to the stern';
            ctx.step({ click: { kind: 'ground', point: toWorld(ctx.sim.ferry.pose, [-5.5, 0.6, 0]), frame: 'ferry' } }); yield;
            yield* until(ctx, () => !ctx.pl.route && !ctx.ch.task, 60 * 20);
            yield* say(ctx, 'Up the steps to the stern', 40);
        },
    },
    dock: {
        sim: { ferry: 'dock', dockAt: 12 },
        *run(ctx) {
            ctx.place('deck-mid');
            yield* say(ctx, 'The ferry comes alongside the dock and stops', 0);
            while (ctx.sim.t < 12.4) { ctx.step({ keys: null }); yield; }
            const gate = ctx.sim.course.byName.get('gate');
            ctx.sim.w.setEnabled(gate.id, false);
            ctx.gateOpen = true;
            ctx.caption = 'Docked and still: off through the gangway onto the dock';
            for (const [n, d] of [[55, [1, 0]], [400, [0, 1]]]) for (let i = 0; i < n; i++) { ctx.step({ keysLocal: d }); yield; }
            ctx.caption = 'And back on board';
            for (let i = 0; i < 360; i++) { ctx.step({ keysLocal: [0, -1] }); yield; }
            yield* say(ctx, 'And back on board', 30);
        },
    },
};
