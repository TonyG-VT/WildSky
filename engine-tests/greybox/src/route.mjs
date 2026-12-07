// route.mjs: a bot that plays the grey box with the real controller, the way the child's keys would: it finds a
// route on the movement proof's nav grid (walk, step, slopes, climbing onto ledges, drops, and two links: the
// plank gap, jumped, and the trellis, climbed), then walks it step by step on the physics clock, doing each move
// the route needs at the place it's needed (run and jump at the gap's edge, walk into a ledge to climb onto it,
// walk into the trellis and climb, walk down the bank and slide, walk into the barrel and push). Every move the
// controller makes is logged, so each spot's check can say which moves reached it.
import { NavGrid } from '../../movement/src/nav.mjs';
import { G } from '../../movement/src/ammo-world.mjs';
import { CHAR_MASK } from '../../movement/src/controller.mjs';
import { toWorld, toLocal, dirToWorld, headingOf, normH, sub, dot } from '../../movement/src/math.mjs';
import { WAY } from './layout.mjs';

export const ISLAND_BOUNDS = { minX: -122, maxX: 33, minZ: -81, maxZ: 68 };
export const WALK = 0.8, RUN = 3.5;

/** The plank gap's link (jumped both ways) and the trellis's (climbed both ways). */
export function linksOf(sim) {
    const tr = sim.trellis;
    const c = sim.ch.o.climb;
    const foot = toWorld(tr.pose, [0, 0, c.footBack]);
    const roof = toWorld(tr.pose, [0, tr.top, -c.roofBack]);
    const gz = (WAY.z0 + WAY.z1) / 2;
    return [
        { a: { x: WAY.board.gap[1] + 0.55, y: 0, z: gz }, b: { x: WAY.board.gap[0] - 0.55, y: 0, z: gz }, act: 'jump', back: 'jump', cost: 3 },
        { a: { x: foot[0], y: foot[1] - 0.03, z: foot[2] }, b: { x: roof[0], y: roof[1], z: roof[2] }, act: 'climb-up', back: 'climb-down', cost: 8 },
    ];
}

export function islandNav(sim, { cell = 0.25 } = {}) {
    return new NavGrid(sim.w, { bounds: ISLAND_BOUNDS, cell, mask: CHAR_MASK & ~G.FERRY, links: linksOf(sim) });
}
export function ferryNav(sim, { cell = 0.1 } = {}) {
    return new NavGrid(sim.w, { pose: () => sim.ferryFrame.pose, bounds: { minX: -7.2, maxX: 7.2, minZ: -2.6, maxZ: 2.6 }, cell, mask: G.FERRY | G.THIN });
}

/** The bot. */
export class Bot {
    constructor(sim, { nav = null } = {}) {
        this.sim = sim;
        this.nav = nav ?? islandNav(sim);
        this.events = [];
        this.maxDepth = 0;
        this.depthAt = null;
    }
    get ch() { return this.sim.ch; }
    /** One physics step with these controls; keeps the deepest the body went into anything. */
    step(input) {
        const ch = this.sim.step(input);
        if (ch.depth > this.maxDepth) { this.maxDepth = ch.depth; this.depthAt = { t: +this.sim.t.toFixed(3), pos: ch.pos.map((v) => +v.toFixed(3)), mode: ch.mode }; }
        return ch;
    }
    /** Moves the controller logged since `from` (its event list's index). */
    movesSince(from) {
        const kinds = new Set();
        for (const e of this.ch.events.slice(from)) {
            if (e.type === 'jump') kinds.add('jump');
            if (e.type === 'mantle') kinds.add('mantle');
            if (e.type === 'climb') kinds.add('climb');
            if (e.type === 'push') kinds.add('push');
            if (e.type === 'slide') kinds.add('slide');
            if (e.type === 'land' && e.kind) kinds.add('land');
        }
        return [...kinds];
    }

    /** Walks (or runs) straight toward a point (world, or the ferry's frame), sliding along what it meets. */
    walkTo(target, { frame = 'world', speed = WALK, tol = 0.22, maxT = 90, yTol = 0.6, keepGoing = false } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let best = Infinity, bestT = sim.t;
        for (;;) {
            const ch = this.ch;
            const tw = frame === 'ferry' ? toWorld(sim.ferryFrame.pose, target) : target;
            const d = [tw[0] - ch.pos[0], tw[2] - ch.pos[2]];
            const dist = Math.hypot(d[0], d[1]);
            if (!ch.task && dist <= tol && Math.abs(tw[1] - ch.pos[1]) <= yTol && ch.mode === 'ground') return { ok: true, t: sim.t - t0, d: dist };
            if (dist < best - 0.05) { best = dist; bestT = sim.t; }
            if (!ch.task && sim.t - bestT > 2.5) return { ok: false, why: 'stuck', t: sim.t - t0, d: dist, pos: ch.pos.slice(), mode: ch.mode };
            if (sim.t - t0 > maxT) return { ok: false, why: 'too long', t: sim.t - t0, d: dist, pos: ch.pos.slice() };
            const v = keepGoing ? speed : Math.min(speed, dist / sim.ch.o.radius * 0.6 + 0.3);
            const wish = dist > 1e-6 ? [(d[0] / dist) * v, (d[1] / dist) * v] : [0, 0];
            this.step({ wish });
        }
    }

    /** Runs at an edge and jumps it at the last moment, landing past it. */
    jumpTo(target, { speed = RUN, maxT = 6 } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let jumped = false, airborne = false;
        for (;;) {
            const ch = this.ch;
            const d = [target[0] - ch.pos[0], target[2] - ch.pos[2]];
            const dist = Math.hypot(d[0], d[1]);
            const u = [d[0] / (dist || 1), d[1] / (dist || 1)];
            if (ch.mode === 'air') airborne = true;
            if (airborne && ch.mode === 'ground' && dist < 0.8) return { ok: jumped, t: sim.t - t0, d: dist, why: jumped ? null : 'never jumped' };
            if (sim.t - t0 > maxT) return { ok: false, why: 'too long', t: sim.t - t0, d: dist, pos: ch.pos.slice() };
            // the edge: no ground 0.3 m ahead of the body within a metre down
            let jump = false;
            if (!jumped && ch.mode === 'ground') {
                const ahead = [ch.pos[0] + u[0] * (ch.o.radius + 0.12), ch.pos[1] + 0.2, ch.pos[2] + u[1] * (ch.o.radius + 0.12)];
                const g = sim.w.ray(ahead, [ahead[0], ahead[1] - 1.2, ahead[2]], ch.mask);
                if (!g.hit) { jump = true; jumped = true; }
            }
            this.step({ wish: [u[0] * speed, u[1] * speed], jump });
        }
    }

    /** Walks into the trellis and climbs it to the roof (or down from the roof to its foot). */
    climb(dir = 1, { maxT = 40 } = {}) {
        const sim = this.sim, tr = sim.trellis;
        const t0 = sim.t;
        const into = dir > 0 ? [-tr.face[0], -tr.face[2]] : [tr.face[0], tr.face[2]];
        let started = false;
        for (;;) {
            const ch = this.ch;
            if (ch.task?.kind === 'climb') started = true;
            if (started && !ch.task) return { ok: true, t: sim.t - t0, where: ch.events.filter((e) => e.type === 'climb-end').slice(-1)[0]?.where };
            if (sim.t - t0 > maxT) return { ok: false, why: started ? 'climb never ended' : 'never started', t: sim.t - t0, pos: ch.pos.slice() };
            this.step({ wish: started ? [0, 0] : [into[0] * WALK, into[1] * WALK], climb: started ? dir : 0 });
        }
    }

    /** Walks into the barrel and pushes it `metres` along `dir`. */
    push(dir, metres, { maxT = 20 } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let started = false, moved = 0;
        for (;;) {
            const ch = this.ch;
            if (ch.task?.kind === 'push') { started = true; moved = ch.task.moved; }
            if (started && moved >= metres) {
                for (let i = 0; i < 3; i++) this.step({ wish: [0, 0], release: true });
                return { ok: true, t: sim.t - t0, moved };
            }
            if (sim.t - t0 > maxT) return { ok: false, why: started ? 'blocked' : 'never started', moved, t: sim.t - t0 };
            this.step({ wish: [dir[0] * WALK, dir[2] * WALK] });
        }
    }

    /** Stands still for a while (the ferry sails on). */
    wait(seconds) { const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) this.step({ wish: [0, 0] }); }

    /** Finds a route on the island and plays it. Returns { ok, legs, moves, why }. */
    go(goal, { speed = WALK } = {}) {
        const ch = this.ch;
        const from = { x: ch.pos[0], y: ch.pos[1], z: ch.pos[2] };
        const res = this.nav.findPath(from, { x: goal[0], y: goal[1], z: goal[2] }, { maxOpen: 400000 });
        if (!res || !res.reachedGoal) return { ok: false, why: 'no route', reached: res?.reached ?? false };
        const legs = [];
        const corners = res.corners;
        for (let i = 0; i < corners.length; i++) {
            const c = corners[i];
            const p = [c.x, c.y, c.z];
            let r;
            if (c.act === 'jump') r = this.jumpTo(p);
            else if (c.act === 'climb-up') r = this.climb(1);
            else if (c.act === 'climb-down') r = this.climb(-1);
            else if (c.act === 'drop') r = this.walkTo(p, { speed, tol: 0.35, yTol: 0.6 });
            else if (c.act === 'mantle') r = this.walkTo(p, { speed, tol: 0.35, yTol: 0.4 });
            else r = this.walkTo(p, { speed, tol: i === corners.length - 1 ? 0.22 : 0.3, yTol: 0.6 });
            legs.push({ act: c.act, to: p.map((v) => +v.toFixed(2)), ok: r.ok, t: +r.t.toFixed(2), why: r.why ?? null });
            if (!r.ok) return { ok: false, why: `${c.act} leg failed: ${r.why}`, legs, at: this.ch.pos.map((v) => +v.toFixed(2)) };
        }
        return { ok: true, legs };
    }
}

/** The route's own check: is the child standing at the goal (on the right level)? */
export function standingAt(ch, goal, tol = 0.6) {
    return ch.mode === 'ground' && Math.hypot(ch.pos[0] - goal[0], ch.pos[2] - goal[2]) <= tol && Math.abs(ch.pos[1] - goal[1]) < 0.5;
}
