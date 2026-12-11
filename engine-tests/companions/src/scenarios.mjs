import { performance } from 'node:perf_hooks';
import { Companions } from '../../../src/companions/index.mjs';
import { STEP, dirOf, toLocal, viewProjection } from '../../../src/companions/math.mjs';

export function followCamera(child) {
    const back = dirOf(child.yaw + 180);
    const pos = [child.pos[0] + back[0] * 3, child.pos[1] + 2, child.pos[2] + back[2] * 3];
    const look = [child.pos[0], child.pos[1] + 0.9, child.pos[2]];
    return { pos, look, viewProj: viewProjection({ pos, look }), middle: { x: child.pos[0], z: child.pos[2] } };
}

export function runWalk({ world, count = 1, frames, script, seed = 'walk', steps = 'ramp', ladders = 'wait', start = [0, 0, 0], gearlingSettings, tasselSettings, tasselRig, kinds }) {
    const companions = new Companions({ world, gearlingCount: count, seed, steps, ladders, gearlingSettings, tasselSettings: { perchEnabled: false, ...tasselSettings }, tasselRig, gearlingKinds: kinds });
    const log = [], costMs = [];
    let previous = start.slice(), yaw = 0;
    for (let frame = 0; frame < frames; frame++) {
        const t = frame * STEP;
        const command = script?.(frame, previous, companions) ?? {};
        command.before?.(companions);
        yaw = command.yaw ?? yaw;
        const speed = command.speed ?? 0;
        let pos;
        if (command.pos) pos = command.pos.slice();
        else {
            const d = dirOf(yaw);
            pos = frame === 0 ? start.slice() : [previous[0] + d[0] * speed * STEP, previous[1], previous[2] + d[2] * speed * STEP];
        }
        const ground = world.groundAt(pos[0], pos[2], previous[1]);
        if (command.ground !== false) pos[1] = ground?.y ?? previous[1];
        if (command.lift !== undefined) pos[1] = (ground?.y ?? previous[1]) + command.lift;
        const vel = frame === 0 ? [0, 0, 0] : pos.map((v, k) => (v - previous[k]) / STEP);
        const child = {
            t, pos, vel, yaw,
            grounded: command.grounded ?? true,
            onStairs: command.onStairs ?? false,
            jumping: command.jumping ?? false,
            carrying: command.carrying ?? false,
        };
        const extra = typeof command.context === 'function' ? command.context(child, companions) : command.context ?? {};
        const context = { ...extra, camera: extra.camera === undefined ? followCamera(child) : extra.camera };
        const nextPlace = command.nextPlace === undefined ? null : command.nextPlace;
        const began = performance.now();
        const output = companions.step(child, nextPlace, context);
        costMs.push(performance.now() - began);
        const probeGearlings = output.gearlings.map((g) => {
            const ground = world.groundAt(g.pos[0], g.pos[2], g.pos[1]);
            const frame = ground?.frame ?? null;
            return {
                id: g.id,
                groundY: ground?.y ?? null,
                frameId: frame?.id ?? 'world',
                ownPos: frame ? toLocal(frame.pose, g.pos) : g.pos.slice(),
            };
        });
        log.push({ t, child, ...output, context, nextPlace, event: command.event ?? null, probe: { gearlings: probeGearlings } });
        command.after?.(companions, output);
        previous = pos;
    }
    costMs.sort((a, b) => a - b);
    return { log, companions, cost: { p50Ms: costMs[Math.floor(costMs.length * 0.5)], p95Ms: costMs[Math.floor(costMs.length * 0.95)], maxMs: costMs.at(-1) } };
}

export function straightWalk(world, count = 1) {
    return runWalk({
        world, count, frames: 600, seed: `straight-${count}`,
        script: (frame) => ({ speed: frame >= 60 && frame < 360 ? 2.8 : 0, event: frame === 60 ? 'start' : frame === 360 ? 'stop' : null }),
    });
}

export function turningWalk(world, count = 3, options = {}) {
    return runWalk({
        ...options,
        world, count, frames: 960, seed: `turns-${count}`,
        script: (frame) => {
            const yaw = frame < 240 ? 0 : frame < 600 ? 90 : 180;
            let speed = 0, event = null;
            if (frame >= 60 && frame < 240) speed = 2.8;
            if (frame >= 240 && frame < 420) speed = 2.2;
            if (frame >= 600 && frame < 720) speed = 2.8;
            if (frame === 60 || frame === 600) event = 'start';
            if (frame === 240) event = 'turn';
            if (frame === 420 || frame === 720) event = 'stop';
            return { speed, yaw, event };
        },
    });
}

export function runJumpWalk(world, count = 3) {
    return runWalk({
        world, count, frames: 840, seed: `run-jump-${count}`,
        script: (frame) => {
            const jumping = frame >= 240 && frame < 288;
            const u = (frame - 240) / 47;
            return {
                speed: frame >= 60 && frame < 420 ? 3.5 : 0,
                lift: jumping ? 4 * 0.8 * u * (1 - u) : 0,
                jumping,
                grounded: !jumping,
                event: frame === 60 ? 'start' : frame === 420 ? 'stop' : frame === 240 ? 'jump' : null,
            };
        },
    });
}

export function guideWalk(world, count = 3) {
    const nextPlace = { id: 'mound', label: 'Spring mound', pos: [0, 0, 14], radius: 0.5 };
    return runWalk({
        world, count, frames: 660, seed: `guide-${count}`,
        script: (frame) => ({
            nextPlace,
            speed: frame < 60 ? 0 : frame < 300 ? 2.8 : frame < 480 ? 2.2 : 0,
            yaw: frame < 300 ? 0 : 180,
            event: frame === 60 ? 'start' : frame === 300 ? 'turnRound' : frame === 480 ? 'stop' : null,
        }),
    });
}

export function stairWalk(world, { mode = 'skills', kind = 'wheel', count = 1 } = {}) {
    return runWalk({
        world, count, kinds: [kind], frames: 1200, seed: `stairs-${mode}-${kind}`, steps: mode,
        script: (frame) => ({
            speed: frame >= 60 && frame < 390 ? 1.2 : 0,
            onStairs: frame >= 120 && frame < 390,
            event: frame === 60 ? 'start' : frame === 390 ? 'stop' : null,
        }),
    });
}
