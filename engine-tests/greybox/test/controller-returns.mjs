// Physically replay the 40 cm flood's one-way starts. Navigation and previously walked
// paths only nominate inputs. A pass requires the controller itself to stand at the roost.
import { Bot, RUN, standingAt } from '../src/route.mjs';

export const MAX_DEPTH = 0.002;

export function checkDepth(bot) {
    if (!(bot.maxDepth < MAX_DEPTH)) {
        throw new Error(`Body penetration ${(bot.maxDepth * 1000).toFixed(3)} mm at ${JSON.stringify(bot.depthAt)}`);
    }
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const bearing = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]) * 180 / Math.PI;

export function controllerReturns(sim, home, returnable, cellSize = 0.4) {
    const bot = new Bot(sim);
    const walks = [];
    const escapes = [];
    const barrelHome = sim.barrel?.pos.slice();
    const atHome = () => standingAt(sim.ch, home, 0.35) && Math.abs(sim.ch.pos[1] - home[1]) < 0.1;
    let firstTick;

    function reachHome() {
        const pos = sim.ch.pos;
        const near = walks.filter(w => Math.abs(w.point[1] - pos[1]) < 0.45 && distance(w.point, pos) < 4);
        near.sort((a, b) => distance(pos, a.point) - distance(pos, b.point));
        if (near.length && near[0].points.every(p => bot.walkTo(p, { speed: 2.7, tol: 0.2 }).ok) && atHome()) return true;
        const route = bot.go(home, { speed: 2.7 });
        if (!route.ok || !atHome()) return false;
        const suffix = [];
        for (const leg of route.legs.toReversed()) {
            if (leg.act !== 'walk') break;
            suffix.unshift(leg.to);
            if (!walks.some(w => Math.abs(w.point[1] - leg.to[1]) < 0.4 && distance(w.point, leg.to) < 1)) {
                walks.push({ point: leg.to, points: suffix.slice() });
            }
        }
        return true;
    }

    function drive(control) {
        if (control.to) return bot.walkTo(control.to, { speed: 1.2, tol: 0.045, yTol: 0.14, maxT: 10 }).ok;
        const { angle, jump, ticks } = control;
        const rad = angle * Math.PI / 180;
        const wish = [RUN * Math.sin(rad), RUN * Math.cos(rad)];
        let last = -60;
        for (let i = 0; i < ticks; i++) {
            const pressed = jump && i - last > 42 && sim.ch.mode === 'ground';
            if (pressed) last = i;
            bot.step({ wish, jump: pressed, yaw: angle });
            if (sim.ch.pos[1] < -15) return false;
        }
        return true;
    }

    function startAt(start) {
        if (barrelHome) {
            sim.barrel.pos = barrelHome.slice();
            sim.barrel.pushing = false;
            sim.w.setPose(sim.barrel.id, sim.barrel.pos, sim.barrel.rot);
        }
        firstTick = sim.steps;
        sim.place({ pos: start });
        const p = sim.ch.pos;
        if (Math.abs(p[0] - start[0]) >= cellSize / 2 || Math.abs(p[2] - start[2]) >= cellSize / 2 ||
            Math.abs(p[1] - start[1]) > sim.ch.o.stepUp) {
            throw new Error('Settling the capsule moved it off the flagged cell or floor: ' + JSON.stringify({ start, settled: p }));
        }
    }

    function attempt(start, controls) {
        startAt(start);
        bot.wait(0.35);
        if (!controls.every(drive)) return false;
        bot.wait(0.2);
        const ok = reachHome();
        checkDepth(bot);
        return ok;
    }

    function prove(start) {
        bot.maxDepth = 0;
        bot.depthAt = null;
        let tries = 0;
        const tested = new Set();
        const test = controls => {
            const key = JSON.stringify(controls);
            if (tested.has(key)) return false;
            tested.add(key);
            tries++;
            const ok = attempt(start, controls);
            checkDepth(bot);
            return ok;
        };
        const nearby = escapes.filter(p => distance(p.start, start) < 6 && Math.abs(p.start[1] - start[1]) < 2)
            .sort((a, b) => distance(a.start, start) - distance(b.start, start));
        const pass = controls => {
            escapes.push({ start, controls });
            return { ok: true, start, end: sim.ch.pos.slice(), tries, controls, ticks: sim.steps - firstTick, deepestMm: bot.maxDepth * 1000 };
        };
        for (const hint of nearby) if (test(hint.controls)) return pass(hint.controls);
        if (test([])) return pass([]);

        const towardHome = Math.round(bearing(start, home) / 22.5) * 22.5;
        const angles = [0, 45, -45, 90, -90, 180, 135, -135, 22.5, -22.5, 67.5, -67.5, 112.5, -112.5, 157.5, -157.5]
            .map(turn => (towardHome + turn + 360) % 360);
        for (const jump of [false, true]) for (const angle of angles) {
            // Scout a ray with real controls and try actual routes from its first stable
            // way back onto the reverse flood as well as from farther along that ray.
            startAt(start);
            bot.wait(0.35);
            let elapsed = 0;
            for (const ticks of [24, 60, 120, 240, 480, 840]) {
                if (!drive({ angle, jump, ticks: ticks - elapsed })) break;
                elapsed = ticks;
                if (sim.ch.mode !== 'ground' || !returnable(sim.ch.pos)) continue;
                const control = [{ angle, jump, ticks }];
                if (test(control)) return pass(control);
                startAt(start);
                bot.wait(0.35);
                if (!drive(control[0])) break;
            }
            checkDepth(bot);
        }
        // A cell on a narrow ledge may need a turn before its run-up. Use a neighbouring
        // start visited in this run as a waypoint, then replay its successful inputs.
        for (const hint of nearby.slice(0, 16)) {
            const plan = [{ to: hint.start }, ...hint.controls];
            if (test(plan)) return pass(plan);
        }
        // Repeated jumps can leave the scout airborne at every checkpoint.
        // Also try one jump followed by a run, so the bot can land before routing home.
        for (const angle of angles) {
            for (const ticks of [96, 216]) {
                const controls = [{ angle, jump: true, ticks: 24 }, { angle, jump: false, ticks }];
                if (test(controls)) return pass(controls);
            }
        }
        return { ok: false, start, end: sim.ch.pos.slice(), tries, deepestMm: bot.maxDepth * 1000 };
    }
    return prove;
}
