// Run after npm run build through heavy-slot.zsh. No switches: both tiers and
// a separate visit using persistent storage. --high, --low or --reload for just one.
// For sound and 24 fps frames run film.mjs OUT. It calls play() with its own step.
// No live gameplay globals change on import. The joined run also uses play().
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtPage } from '../../../../test/browser/built-page.ts';

// Retakes can go alongside the original evidence until they have been inspected.
const here = process.env.ROOST_SHOTS || dirname(fileURLToPath(import.meta.url));
const viewport = { width: 1920, height: 1080 };

// Return only the current visible controls and evidence for this step. In particular,
// don't haul the entire log across the browser boundary for every frame.
function status() {
    const g = window.__game, { current, busy: advancing } = g.run.state(), r = g.roost?.read();
    const controls = Array.from(document.querySelectorAll('button[data-roost]'))
        .filter(b => !b.disabled && b.getClientRects().length && !b.hidden).map(b => b.dataset.roost);
    return {
        current, advancing, phase: r?.phase, busy: r?.busy, line: r?.line, shot: r?.shot, state: r?.state, controls,
        position: r?.position, pickupMs: r?.pickupMs, lastMove: r?.trace?.at(-1)?.action,
        now: g.now(), errors: [...g.errors, ...(g.problem() ? [g.problem()] : [])]
    };
}
async function persisted(page) {
    return page.evaluate(async () => {
        const g = window.__game;
        await g.save.settled();
        const save = await g.save.stored();
        return { run: save.sections.run, player: save.player, rules: save.sections.gearlingLessons.state };
    });
}

// The step callback is the sole source of elapsed time, including travel and waits.
// The navigation shortcut changes only the boy's position between sites. Use
// { walk: true } for a continuous walk on the ordinary movement keys. The taps
// work the same way on both routes, at the projected tablet controls.
export async function play(page, step, shot = async () => {}, { reload = false, walk = false } = {}) {
    const keys = page.keyboard, timings = [], cuts = [], pictures = new Set();
    let elapsedMs = 0, prefix = [], started = await page.evaluate(() => window.__game.now());
    let evidence = { log: [], sounds: [], trace: [] };
    async function advance(ms) {
        await step(ms);
        elapsedMs += ms;
    }
    async function mark(name) {
        const { phase, now, position, pickupMs } = await page.evaluate(status);
        timings.push({ name, phase, atMs: elapsedMs, now, position, pickupMs: pickupMs ?? undefined });
    }
    async function picture(name) {
        if (pictures.has(name)) return;
        pictures.add(name);
        await mark(name);
        await shot(name);
    }
    async function until(label, ready, max = 65000, increment = 175) {
        const end = elapsedMs + max;
        for (;;) {
            const view = await page.evaluate(status);
            assert.deepEqual(view.errors, []);
            if (ready(view)) return view;
            if (elapsedMs >= end || (!view.advancing && view.current !== 'roost')) {
                throw Error('Waiting for ' + label + ' at ' + elapsedMs + ' ms: ' + JSON.stringify(view));
            }
            await advance(increment);
        }
    }
    const idle = phase => until(phase, v => v.phase === phase && !v.busy);
    const offered = id => until(id, v => !v.busy && v.controls.includes(id));
    async function tap(id, consider = 840) {
        await offered(id);
        await advance(consider);
        await offered(id);
        const button = page.locator('button[data-roost="' + id + '"]:visible');
        await button.tap({ timeout: 3500 });
        await advance(150);
    }
    const child = () => page.evaluate(() => window.__game.morning.read().movement.child);
    async function place(pos, facing) {
        cuts.push({ atMs: elapsedMs, pos, facing });
        await page.evaluate(([p, yaw]) => window.__game.morning.place(p, yaw), [pos, facing]);
        await advance(350);
    }
    async function face(target) {
        for (let i = 0; i < 5; i++) {
            const delta = (target - (await child()).facing + 540) % 360 - 180;
            const angle = Math.abs(delta);
            if (angle < 1.5) return;
            const key = delta > 0 ? 'a' : 'd';
            await keys.down(key);
            try { await advance(1000 * (angle > 20 ? angle / 120 : Math.sqrt(angle / 720))); }
            finally { await keys.up(key); }
            // Finish braking before setting off in the next direction.
            await advance(550);
        }
        throw Error('Cannot turn to ' + target);
    }
    async function walkTo(x, z) {
        // W moves at 1.8 m/s. Allow braking distance and let the controller finish
        // any short drop on the path down to the dock before adjusting direction.
        for (let turn = 0; turn <= 4; turn++) {
            const { position: [px, , pz] } = await child();
            let distance = Math.hypot(x - px, z - pz);
            if (distance < .38) return;
            if (turn === 4) throw Error('Walk stopped short of ' + [x, z] + ' at ' + [px, pz]);
            await face(Math.atan2(x - px, z - pz) * 180 / Math.PI);
            await keys.down('w');
            try {
                for (let i = 0; i < 150; i++) {
                    await advance(Math.max(45, Math.min(220, (distance - .12) * 1000 / 1.8)));
                    const { position: [u, , v] } = await child();
                    const next = Math.hypot(x - u, z - v);
                    if (next < .17 || next > distance - .015) break;
                    distance = next;
                }
            } finally { await keys.up('w'); }
            await advance(550);
        }
    }
    async function travel(points, facing) {
        if (walk) {
            for (const [x, , z] of points) await walkTo(x, z);
            await face(facing);
        } else await place(points.at(-1), facing);
    }
    const home = async (...points) => travel([...points, [-1.95, .06, 1.6]], 180);
    async function climb(down) {
        if (!down && walk) {
            // Finish the approach until the action button offers the first rung.
            await keys.down('w');
            try {
                for (let i = 0; i < 20; i++) {
                    if (await page.locator('.morning-action[data-act="climb"]:visible').count()) break;
                    await advance(60);
                }
            } finally { await keys.up('w'); }
        }
        await keys.press('e');
        // The controller can spend up to one second lining up on the roof.
        for (let i = 0; i < 14 && (await child()).mode !== 'climb'; i++) await advance(100);
        const frame = await child();
        assert.equal(frame.mode, 'climb', 'Trellis mount at ' + frame.position);
        const key = down ? 's' : 'w';
        await keys.down(key);
        try {
            // The full trellis takes about 17 s including entry and exit clips.
            for (let i = 0; i < 180; i++) {
                await advance(125);
                const { position, mode } = await child();
                if (!down && position[1] > 1.2 && mode === 'climb') await picture('04-trellis');
                if (mode === 'ground' && (down ? position[1] < 1 : position[1] > 3.3)) return;
            }
            throw Error('Trellis did not finish at ' + (await child()).position);
        } finally { await keys.up(key); }
    }

    // Same takeoff and controls as the route from the ferry. No shared jump aid.
    async function cross(back) {
        const heading = back ? -90 : 90;
        await face(heading);
        let jumped = false, climbed = 0, landed = false;
        await keys.down('Shift');
        await keys.down('w');
        try {
            for (let i = 0; i < 280; i++) {
                const { position: [x, y], mode } = await child();
                if (back ? x <= 6.45 : x >= 25.28) {
                    assert.ok(jumped && landed, 'Must run and jump the open dock gap');
                    if (back) assert.equal(climbed, 3, 'Climb all three crates');
                    return;
                }
                if (!jumped && (back ? x <= 21.45 : x >= 18.55)) {
                    await keys.press('Space');
                    jumped = true;
                }
                if (jumped && mode === 'ground' && (back ? x < 19.3 : x > 20.7)) landed = true;
                if (back && mode === 'ground' && await page.locator('.morning-action[data-act="mantle"]:visible').count()) {
                    await keys.press('e');
                    climbed++;
                }
                if (back && mode === 'mantle' && y > .65) await picture('10b-crates');
                await advance(75);
            }
            throw Error('Dock crossing stalled at ' + (await child()).position + ', mantles ' + climbed);
        } finally {
            await keys.up('w');
            await keys.up('Shift');
            await advance(300);
        }
    }

    async function bell(n) {
        const view = await offered('bell.' + n);
        assert.equal(view.controls.filter(id => /^bell\.\d+$/.test(id)).length, 10);
        await tap('bell.' + n, 2400);
        await tap('bell.' + n, 900);
        if (n === 3) {
            const clear = await offered('pull');
            assert.equal(clear.controls.filter(id => id.startsWith('bell.')).length, 10);
            await picture('02-bells-set');
        }
        await tap('pull', 1100);
    }
    async function collectEvidence() {
        evidence = await page.evaluate(() => {
            const { log, sounds, trace } = window.__game.roost.read();
            return { log, sounds, trace };
        });
    }
    async function reopenAtFour() {
        await collectEvidence();
        prefix = evidence.log;
        const snapshot = await persisted(page);
        assert.equal(snapshot.rules.roost.seats.length, 4);
        assert.equal(snapshot.rules.roost.reservations[0]?.gearlingId, 'flyer');
        // ?part requests a new jump and would hide resume bugs. Keep the same
        // IndexedDB origin and reload without the jump.
        await page.evaluate(() => {
            const url = new URL(location.href);
            url.searchParams.delete('part');
            history.replaceState({}, '', url);
        });
        await page.reload();
        await page.waitForFunction(() => window.__game?.ready, undefined, { timeout: 120_000 });
        const run = await page.evaluate(() => window.__game.run.state());
        assert.equal(run.current, 'roost');
        assert.equal(run.resumed, true);
        assert.equal((await persisted(page)).player, snapshot.player);
        await mark('reload-at-four');
    }

    await until('first view', v => v.phase === 'intro' || v.phase === 'count');
    await advance(950);
    await picture('00-arrival');
    const centers = () => page.evaluate(() => [1,2,3].map(n => {
        const button = document.querySelector('button[data-roost="pad.' + n + '"]');
        const rect = button?.getBoundingClientRect();
        return rect && !button.disabled ? [rect.x + rect.width / 2, rect.y + rect.height / 2] : null;
    }));
    await until('invitation to count', v => v.line === '4.05');
    await advance(125);
    const invited = await centers();
    assert.ok(invited.every(Boolean), 'All three friends accept taps during the invitation');
    await picture('01-ask');
    await idle('count');
    assert.deepEqual(await centers(), invited, 'The first count stays where Rafi pointed');
    await picture('01-count');
    for (const pad of [2, 1, 3]) await tap('pad.' + pad, 1350);
    await offered('bell.3');
    await picture('02-bells');
    await bell(3);
    await until('Rafi calls for help', v => v.line === '4.12');
    await advance(600);
    assert.equal((await page.evaluate(status)).shot, 'wide');
    await picture('02a-question');
    await offered('reply.13');
    await picture('03-yard');
    await tap('reply.13');
    await tap('reply.13');
    await idle('hunt');
    // The straight diagonal hits the bakery wall. Take the open path into
    // Plum's yard, then turn its inside corner towards the trellis.
    const bakeryPath = [[-7.1, .06, 3.4], [-13.2, .06, .7], [-18.7, .05, 0]];
    // Turn at the bread window. Plum speaks through the bakery's encounter
    // even before part 5. Wait for his actual delivery, including clip loading.
    async function visitPlum(key, name) {
        const state = () => page.evaluate(() => window.__game.bakery1.state());
        for (let i = 0; i < 80 && !(await state()).heard.includes(key); i++) await advance(100);
        assert.ok((await state()).heard.includes(key), key + ' at the bread window');
        await advance(300);
        await picture(name);
        for (let i = 0; i < 120 && (await state()).speaking; i++) await advance(125);
        assert.equal((await state()).speaking, null);
    }
    await travel(bakeryPath, -13);
    await visitPlum('plum.alone.01', '03a-plum');
    await travel([[-18.7, .05, -2.6], [-20.37, .05, -2.6]], -90);
    await idle('hunt');
    await climb(false);
    await offered('find.4');
    await picture('05-plums-roof');
    await tap('find.4', 1400);
    await tap('find.5', 1400);
    await idle('hunt');
    await face(90);
    await climb(true);
    await advance(400);
    await travel([[-18.7, .05, -2.6]], 90);
    await idle('hunt');
    await travel([bakeryPath.at(-1)], -13);
    await visitPlum('plum.roof.01', '05-pigeons');
    await home(...bakeryPath.slice(0, -1).toReversed());
    await until('Rafi points to the three', v => v.line === '4.22');
    await advance(800);
    await picture('05a-watch');
    await until('reserved flyer', v => v.state.seats === 4 && v.line === '4.23', 55000, 90);
    await picture('06-four');
    if (reload) await reopenAtFour();
    await until('both from roof parked', v => v.state.seats === 5 && v.line === '4.24');
    await advance(1000);
    await picture('07-five');
    await idle('hunt');

    if (walk) {
        await travel([[6.5, 0, 13], [10.8, 1.8, 13], [17, 0, 13]], 90);
        await cross(false);
    } else await place([25.48, 1.027, 13.04], 90);
    await offered('find.6');
    await picture('08-pier');
    await tap('find.6', 1750);
    await until('barrel rolling', v => v.state.finds.includes('hopper'), 12000, 80);
    await advance(250);
    assert.equal((await page.evaluate(status)).shot, 'pier');
    await picture('08a-roll');
    await until('hopper spring', v => v.lastMove === 'spring', 12000, 80);
    await advance(270);
    await picture('09-spring');
    await until('hopper holds the crate', v => v.lastMove === 'lift', 6000, 70);
    await picture('10-grip');
    // Keep all three grip and lift phases in view, even in the fast proof where
    // a single turn advances 1.5 s and could skip the second grip's entire tick.
    await until('hopper reaches the bank', v => v.lastMove === 'slide', 15000, 100);
    await advance(450);
    await picture('10a-bank');
    await cross(true);
    await home([5.4, .05, 8]);
    await offered('board');
    await picture('11-count-on');
    await tap('board', 1500);
    await tap('pad.6', 1500);
    await until('five covered and sixth visible', v => v.state.seats === 6 && v.line === '+707');
    await picture('12-covered');
    await idle('hunt');

    await travel([[-6.9, .06, 3.2], [-6.9, .06, -10], [0, .055, -19]], 180);
    await offered('find.7');
    await picture('13-furrow');
    for (let n = 7; n <= 10; n++) await tap('find.' + n, 1450);
    await idle('hunt');
    await home([-6.9, .06, -10], [-6.9, .06, 3.2]);
    await until('two in the line', v => v.line === '4.34');
    await advance(700);
    await picture('13a-two-in-line');
    await offered('bell.7');
    await picture('14-watchers');
    for (const [wrong, name] of [[7, '15-rusty'], [9, '17-grabber']]) {
        await bell(wrong);
        await until('one waiting', v => v.line === '4.38', 30000, 120);
        await picture(name);
        const view = await offered('bell.' + (wrong + 1));
        assert.equal(view.state.seats, wrong - 1);
        assert.equal(view.state.bellRung, false);
        await bell(wrong + 1);
        if (wrong === 7) {
            await offered('bell.9');
            await picture('16-last-pair');
        }
    }
    await until('ten on the board', v => v.line === '3.09');
    await advance(520);
    await picture('17a-greetings');
    await offered('pad.1');
    await picture('18-full-rows');
    for (let n = 1; n <= 10; n++) await tap('pad.' + n, 1050);
    await offered('reply.55');
    await picture('19-drawing');
    await tap('reply.55');
    await tap('reply.55');
    await until('bridge loan', v => v.line === '4.60');
    await advance(720);
    await picture('19a-tractor');
    await offered('whistle');
    await picture('20-whistle');
    await tap('whistle', 1400);
    // The walk up depends on where the player stood when tapping the hook.
    // Take the exact grip, the turn over the curl and the straightened pipe.
    for (const [name, at] of [['20a-grip', 0], ['20b-lift', 560], ['20c-clear', 960]]) {
        const before = (await page.evaluate(status)).pickupMs;
        assert.ok(Number.isFinite(before) && before < at, 'Expected the live pickup before ' + name);
        await advance(at - before);
        const held = await page.evaluate(status);
        assert.equal(held.phase, 'loan');
        assert.ok(Math.abs(held.pickupMs - at) < .1);
        await picture(name);
    }
    await until('three more follow', v => v.line === '4.61');
    await advance(1740);
    await picture('20a-workers');
    await until('the dark thread', v => v.line === '4.62');
    await picture('20d-road-crew');
    await collectEvidence();
    await until('Mara', v => v.current === 'bakery-1' || v.line === '4.64');
    if ((await page.evaluate(status)).current === 'roost') {
        await picture('21-road');
        await collectEvidence();
    }
    await until('bakery', v => v.current === 'bakery-1');
    await page.waitForFunction(() => !window.__game.run.state().busy);
    const { rules, run } = await persisted(page);
    assert.equal(run.current, 'bakery-1');
    assert.ok(run.done.includes('roost'));
    assert.equal(rules.roost.seats.length, 10);
    assert.equal(rules.roost.reservations.length, 0);
    assert.equal(rules.moves.totals.chime, 1);
    const results = rules.attempts.results.filter(row => row.attemptKind === 'roost');
    assert.deepEqual(results.map(row => row.correct), [true, true, false, true, false, true]);
    assert.ok(results.every(row => row.point === 0));
    const log = [...prefix, ...evidence.log];
    if (!reload) {
        assert.equal(log.filter(row => row.id === '+707').length, 1);
        assert.ok(log.some(row => row.id === '4.59'), 'Drawing reply identifies Tassel');
        assert.equal(evidence.trace.filter(row => row.action === 'grip').length, 3);
        assert.equal(evidence.trace.filter(row => row.action === 'spring').length, 1);
        elapsedMs = await page.evaluate(() => window.__game.now()) - started;
    }
    return { elapsedMs, timings, cuts, ...evidence, log };
}

async function run(tier, reload, walk, shots) {
    const site = await builtPage({ touch: true, viewport });
    const label = reload ? 'reload' : tier;
    const issues = [];
    site.context.on('console', msg => {
        if (['warning', 'error'].includes(msg.type())) issues.push(msg.type() + ': ' + msg.text());
    });
    site.context.on('requestfailed', req => issues.push(new URL(req.url()).pathname + ' ' + req.failure()?.errorText));
    site.context.on('response', res => {
        if (res.status() >= 400) issues.push(res.status() + ' ' + new URL(res.url()).pathname);
    });
    let page;
    const step = ms => page.evaluate(async n => {
        const g = window.__game;
        g.advance(n);
        await g.save.settled();
    }, ms);
    async function shot(name) {
        if (!shots) return;
        await page.evaluate(() => window.__game.waitFrames(3));
        await page.screenshot({ path: join(here, name + '.jpg'), quality: 94, animations: 'disabled' });
    }
    try {
        const query = (reload ? '?' : '?fresh=1&') + 'part=roost&still=1&seed=41&tier=' + tier +
            (tier === 'low' ? '&graphics=webgl2' : '');
        page = await site.open(query);
        await page.keyboard.press('Shift');
        const device = await page.evaluate(() => ({
            gpu: window.__game.device().isWebGPU, tier: window.__game.params.tier, db: window.__game.save.kind
        }));
        assert.deepEqual(device, { gpu: tier === 'high', tier, db: reload ? 'indexeddb' : 'memory' });
        const report = await play(page, step, shot, { reload, walk });
        assert.deepEqual((await page.evaluate(status)).errors, []);
        assert.deepEqual(report.log.filter(row => row.speaker === 'plum').map(row => row.key),
            ['plum.alone.01', 'plum.roof.01'], 'One greeting per visit, from the bakery');
        const failures = [...issues, ...site.pageErrors, ...site.outside, ...site.missing];
        assert.deepEqual(failures, []);
        writeFileSync(join(here, label + '.json'), JSON.stringify({ ...report, device }, null, 2) + '\n');
        console.log('PASS', label, (report.elapsedMs / 60000).toFixed(2), 'game minutes,',
            report.log.length, 'spoken or captioned lines,', report.cuts.length, 'travel placements');
    } catch (error) {
        if (page && !page.isClosed()) {
            console.error(await page.evaluate(status).catch(() => 'Scene not available'));
            console.error([...issues, ...site.pageErrors, ...site.outside, ...site.missing].slice(0, 8));
            await page.screenshot({ path: join(here, 'debug-' + label + '.png') }).catch(() => {});
        }
        throw error;
    } finally { await site.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.env.AW_TEST_PORTS = '5620-5623';
    const args = process.argv.slice(2);
    if (args.includes('--film')) throw Error('Run film.mjs OUT [--walk] [--720] for the film');
    const all = !args.some(s => ['--high', '--low', '--reload'].includes(s));
    const walk = args.includes('--walk');
    if (all || args.includes('--high')) await run('high', false, walk, true);
    if (all || args.includes('--low')) await run('low', false, walk, false);
    if (all || args.includes('--reload')) await run('high', true, walk, false);
}
