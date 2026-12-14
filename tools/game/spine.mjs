// From the real Start button through each installed scene to the seventh strike.
// Run after npm run build on Node 22.18. Optional argument: directory for 1920-wide pictures.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { builtPage } from '../../test/browser/built-page.ts';
import { screenPlayer } from '../morning/screen-player.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const order = ['pick', 'ferry', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1'];
const wide = { width: 1920, height: 1080 };
const stepLimit = 60_000;
const overruns = [];

async function play(tier) {
    const site = await builtPage({ touch: true, viewport: wide });
    const issues = [];
    site.context.on('console', msg => {
        if (['warning', 'error'].includes(msg.type())) issues.push(msg.type() + ': ' + msg.text());
    });
    site.context.on('requestfailed', req => issues.push(req.url() + ' ' + req.failure()?.errorText));
    site.context.on('response', res => { if (res.status() >= 400) issues.push(res.status() + ' ' + res.url()); });
    let page, generation, bank;
    const read = (fn) => page.evaluate(fn);
    const advance = (ms) => page.evaluate(n => window.__game.advance(n), ms);
    async function check() {
        const errors = await read(() => {
            const g = window.__game;
            return [...g.errors, ...(g.problem() ? [g.problem()] : [])];
        });
        assert.deepEqual([...issues, ...site.pageErrors, ...site.missing, ...site.outside, ...errors], []);
    }
    async function step(name, action) {
        const start = performance.now();
        let timeout, diagnostic;
        try {
            await Promise.race([
                (async () => { await action(); await check(); })(),
                new Promise((_, reject) => {
                    const stop = () => reject(Error('dead end or step over 60 seconds'));
                    timeout = setTimeout(() => {
                        if (name !== 'mound' && name !== 'flume') return stop();
                        // These trips include measuring, returning to the rack, choosing a
                        // spare and fitting it. Fail at the same limit, but allow one more
                        // minute to collect evidence about the ending and the other tier.
                        console.error(tier, name, 'over 60 seconds, continuing for diagnostics');
                        diagnostic = setTimeout(stop, stepLimit);
                        void read(() => {
                            const { hand, measured, heldUp, phase } = window.__game.save.read().sections['mill-morning'].hands;
                            return { hand, measured, heldUp, phase, position: window.__game.morning.read().position };
                        }).then(state => console.error(tier, name, state), () => {});
                    }, stepLimit);
                }),
            ]);
            const ms = performance.now() - start;
            const timing = `${tier} ${name} ${(ms / 1000).toFixed(2)}s`;
            if (diagnostic || ms > stepLimit) overruns.push(timing);
            console.log(timing);
        } catch (error) {
            throw Error(`${tier} ${name}: ${error.message}`, { cause: error });
        } finally { clearTimeout(timeout); clearTimeout(diagnostic); }
    }
    async function here(id) {
        await page.waitForFunction(expected => {
            const state = window.__game.run.state();
            return !state.busy && state.current === expected;
        }, id);
        const record = await read(async () => {
            const g = window.__game;
            await g.save.settled();
            return (await g.save.stored()).sections.run;
        });
        assert.equal(record.current, id);
        assert.deepEqual(record.done, order.slice(0, order.indexOf(id)));
        assert.deepEqual(record.order, order);
    }
    async function shot(name) {
        if (!pictures || tier !== 'high') return;
        await read(() => window.__game.waitFrames(3));
        await page.screenshot({ path: join(pictures, name + '.png'), animations: 'disabled' });
    }
    async function dockView() {
        return read(() => {
            const { child, camera } = window.__game.morning.read().movement;
            // Zero is +Z. Measure the actual eye relative to the boy, not the
            // desired camera yaw, which can lead the displayed view.
            const dx = child.position[0] - camera.pos[0], dz = child.position[2] - camera.pos[2];
            const bearing = Math.atan2(dx, dz) * 180 / Math.PI;
            const error = Math.abs((bearing - child.facing + 540) % 360 - 180);
            const caption = document.querySelector('.morning-caption');
            return { now: window.__game.now(), error, behind: Math.hypot(dx, dz) > 0 && error <= 15,
                prompted: !!caption?.textContent.trim() && caption.getClientRects().length > 0 };
        });
    }
    async function card(id) {
        await here(id);
        const panel = page.locator(`.aw-standin[data-part="${id}"]`);
        await panel.waitFor();
        assert.equal(await panel.locator('button').count(), 1);
        assert.ok(await panel.locator('h2').innerText());
        assert.ok(await panel.locator('p').innerText());
        await shot(id);
        await panel.getByRole('button', { name: 'Continue', exact: true }).click();
    }
    const hasCard = id => page.locator(`.aw-standin[data-part="${id}"]`).isVisible();
    async function until(label, ready, ms = 90_000) {
        for (let t = 0; t < ms; t += 250) {
            if (await read(ready)) return;
            await advance(250);
        }
        throw Error('Did not reach ' + label);
    }
    async function sail() {
        const task = async name => {
            for (let i = 0; i < 360; i++) {
                if (await read(() => window.__game.ferry.read()?.task) === name) return;
                await advance(250);
            }
            throw Error('Ferry did not reach ' + name);
        };
        // The ferry lane's real two-tap replies, name selection and horn walk.
        for (const [name, id] of [['sleep', '1.02'], ['bump', '1.17']]) {
            await step('Ferry ' + name, async () => {
                await task(name);
                const reply = page.locator(`[data-ferry-reply="${id}"]`);
                await reply.tap();
                assert.equal(await reply.getAttribute('data-armed'), 'true');
                for (let i = 0; i < 8; i++) await advance(250);
                assert.equal(await read(() => window.__game.ferry.read().task), name);
                await reply.tap();
            });
        }
        await step('Choose a name', async () => {
            await task('name');
            assert.equal(await page.locator('[data-ferry-name]').count(), 9);
            await page.locator('[data-ferry-name="sam"]').tap();
        });
        await step('Find the horn', async () => {
            await task('horn');
            await page.locator('[data-ferry-help]').tap();
            for (const [key, ms] of [['d', 80 * 1000 / 60], ['w', 2600]]) {
                await page.keyboard.down(key);
                try {
                    for (let t = 0; t < ms; t += 250) await advance(Math.min(250, ms - t));
                } finally { await page.keyboard.up(key); }
                await advance(250);
            }
            assert.ok(await read(() => window.__game.ferry.read().near), 'out of reach of the horn');
            await shot('ferry');
            if (tier === 'high') await page.keyboard.press('e');
            else await page.locator('.ferry-walk .morning-action[data-act="horn"]').tap();
        });
        await step('Dock', async () => {
            await task('dock');
            await until('disembark', () => {
                const state = window.__game.run.state();
                return state.current !== 'ferry' || state.busy;
            });
            await here('way-in');
        });
    }
    async function meetRafi() {
        if (await hasCard('way-in')) {
            await card('way-in');
            return;
        }
        await until('Rafi replies', () => window.__game.wayIn.state().repliesOpen);
        assert.equal(await page.locator('.aw-wayin-reply').count(), 3);
        await shot('way-in');
        const reply = page.locator('.aw-wayin-reply[data-choice="help"]');
        await reply.tap();
        assert.equal(await reply.getAttribute('data-armed'), 'true');
        assert.equal(await read(() => window.__game.wayIn.state().save.bankReply.status), 'open');
        for (let i = 0; i < 12; i++) await advance(250);
        // Releasing W leaves the boy braking on the bank. Measure from the
        // settled choice, immediately before the tap that commits the reply.
        const settled = await read(() => window.__game.morning.read().movement.child);
        assert.ok(settled.grounded, 'reply offered off the bank');
        console.log(tier, 'braking before reply (m)', Math.hypot(settled.position[0] - bank[0], settled.position[2] - bank[2]));
        bank = settled.position;
        await reply.tap();
        await until('Rafi leaving for town', () => window.__game.run.state().current === 'town');
        const saved = await read(async () => (await window.__game.save.stored()).sections['way-in']);
        assert.deepEqual(saved.bankReply, { status: 'answered', choice: 'help' });
        assert.ok(saved.rafiFinished && saved.crossedGap && saved.climbedCrates && saved.slidBank);
    }
    async function findGearlings() {
        const { play } = await import('../../engine-tests/staging/parts/roost/play.mjs');
        // The hunt has many separate beats. Time each one, with a continuous
        // walk between sites and the same persisted lesson checks as its own proof.
        let at = performance.now();
        const tick = async ms => {
            await advance(ms);
            await read(() => window.__game.save.settled());
            assert.ok(performance.now() - at <= stepLimit, 'roost beat over 60 seconds');
        };
        const beat = async name => {
            await check();
            await shot('roost-' + name);
            const elapsed = performance.now() - at;
            assert.ok(elapsed <= stepLimit, 'roost ' + name + ' over 60 seconds');
            console.log(tier, 'Roost', name, (elapsed / 1000).toFixed(2) + 's');
            at = performance.now();
        };
        const report = await play(page, tick, beat, { walk: true });
        await here('bakery-1');
        const loan = await read(() => window.__game.save.read().sections.roostStory);
        assert.ok(loan?.whistle, 'missing whistle loan');
        assert.deepEqual(loan.workers, ['crawler', 'tractor', 'lift', 'grabber']);
        await check();
        assert.ok(performance.now() - at <= stepLimit, 'roost handoff over 60 seconds');
        console.log(tier, 'Roost', (report.elapsedMs / 60000).toFixed(2), 'game minutes');
    }
    async function bakery(bot) {
        // Use the yard gate and the bakery lane's verified interior and hill
        // route. Leave time for both speakers, including the longer recordings.
        const loan = await read(() => window.__game.save.read().sections.roostStory?.workers);
        async function checkWorkers(stop) {
            if (!loan?.length) return; // An earlier roost card has no whistle loan.
            const { boy, crew } = await read(() => {
                const m = window.__game.morning.read();
                return { boy: m.movement.child.position, crew: m.followers };
            });
            assert.deepEqual(crew.map(f => f.id), loan);
            const distances = crew.map(f => Math.hypot(f.position[0] - boy[0], f.position[2] - boy[2]));
            console.log(tier, stop, 'worker distances (m)', distances.map(d => d.toFixed(2)).join(' '));
            assert.ok(distances[0] < 1.8, 'crawler separated from the boy');
            assert.ok(crew.slice(1).every(f => f.position[0] < boy[0]), 'workers behind the boy');
            if (stop === 'Mara') assert.ok(distances.every(d => d < 7), 'workers missed the hill');
        }
        async function walk(points) {
            for (const [x, z] of points) await bot.walk(x, z);
        }
        await step('Plum at the bread window', async () => {
            assert.equal(await read(() => window.__game.place()), 'part.island');
            await checkWorkers('Roost departure');
            if (await read(() => window.__game.morning.read().position[0] > -7)) await bot.walk(-7.1, 3.4);
            await walk([[-13.2, 0.7], [-17.2, 0], [-18.2, 3.95]]);
            await until('Plum at the window', () => window.__game.bakery1.state().heard.includes('plum.after.01'));
            assert.equal(await read(() => window.__game.morning.read().nextPlace?.id), 'mill-1');
            await shot('bakery-1');
            await until('Plum finishing', () => !window.__game.bakery1.state().speaking);
        });
        await step('Visit the cold oven', async () => {
            await walk([[-20.35, 0.35], [-22.84, 0.35], [-26.8, 2.6]]);
            assert.ok(await read(() => window.__game.bakery1.state().ovenSeen));
            await walk([[-22.84, 0.35], [-20.35, 0.35], [-17.2, 0]]);
        });
        await step('Bakery yard and village lane', async () => {
            await walk([[-14.2, 0.3], [-14.2, -5.8], [-22, -8.5], [-28, -11.5], [-34.4, -14.2], [-56, -14.2]]);
        });
        await step('Mara pins the sail', async () => {
            for (const [x, z] of [[-66.8, -22.2], [-69.7, -24.6], [-72, -29], [-75, -32.7], [-82.8, -37.4]]) {
                await bot.walk(x, z);
                await until('Mara finishing', () => !window.__game.bakery1.state().speaking);
            }
            const state = await read(() => window.__game.bakery1.state());
            assert.ok(state.heard.includes('mara.after.01') && state.sailPinned);
            await checkWorkers('Mara');
        });
        await step('Hill to the scaffold', async () => {
            await walk([[-88.5, -40.7], [-93, -42.5]]);
            // The apron hands over mid-stride, before the centre of the target.
            const keys = page.keyboard;
            await keys.down('w');
            try {
                for (let i = 0; i < 60; i++) {
                    const turn = await read(() => {
                        const g = window.__game;
                        if (g.run.state().current !== 'bakery-1' || g.bakery1.state().stage === 'done') return null;
                        const { position: [x, , z], facing } = g.morning.read().movement.child;
                        const bearing = Math.atan2(-95.2 - x, -48 - z) * 180 / Math.PI;
                        return (bearing - facing + 540) % 360 - 180;
                    });
                    if (turn === null) break;
                    if (turn > 12) await keys.down('a'); else await keys.up('a');
                    if (turn < -12) await keys.down('d'); else await keys.up('d');
                    await advance(160);
                }
            } finally {
                for (const key of ['w', 'a', 'd']) await keys.up(key);
            }
            await here('mill-1');
            assert.equal(await read(() => window.__game.save.read().sections['bakery-1'].stage), 'done');
        });
    }

    try {
        await step('Title', async () => {
            // Each tier has a new browser and an empty, persistent IndexedDB database.
            page = await site.open(`?still=1&tier=${tier}&seed=41`);
            assert.equal(await read(() => window.__game.device().isWebGPU), true);
            assert.equal(await read(() => window.__game.params.tier), tier);
            assert.equal(await read(() => window.__game.place()), 'start');
            await shot('pick');
            await page.getByRole('button', { name: 'Start', exact: true }).click();
            await page.locator('.aw-start').waitFor({ state: 'hidden' });
        });
        const bot = screenPlayer(page, advance, async round => {
            // Stepping the game clock does not step IndexedDB. The game publishes
            // the answer (and its Next or Return control) only after the write.
            await page.locator(`.morning-ui[data-round="${round}"][data-phase="answer"]`).waitFor({ state: 'attached' });
            const checkpoint = await read(async () => (await window.__game.save.stored()).sections['mill-morning']);
            assert.equal(checkpoint.hands.phase, 'answer', round + ' feedback preceded its save');
        });
        await step('Pick', async () => {
            await here('ferry');
            assert.equal(await read(() => window.__game.save.read().look), 'look-1');
            assert.equal(await page.locator('.aw-standin[data-part="pick"]').count(), 0);
        });
        if (await hasCard('ferry')) {
            await step('Ferry', async () => { await card('ferry'); await here('way-in'); });
        } else await sail();
        const wayIn = await read(() => !!window.__game.wayIn?.state().active);
        await step('Dock gap, crates and bank', async () => {
            assert.equal(await read(() => window.__game.morning.read().nextPlace.id), 'town');
            generation = await read(() => window.__game.morning.read().generation);
            assert.ok(generation > 0);
            assert.deepEqual(await read(() => window.__game.morning.read().followers), []);
            const keys = page.keyboard;
            let jumped = false, climbed = 0;
            const initial = await dockView();
            assert.ok(initial.behind || !initial.prompted, 'walk prompt before the dock camera was behind the boy');
            await keys.down('Shift');
            await keys.down('w');
            try {
                let settled;
                for (let i = 0; i < 240; i++) {
                    if (i <= 6) {
                        const view = await dockView();
                        const elapsed = view.now - initial.now;
                        assert.ok(view.behind || !view.prompted, 'walk prompt during dock camera return');
                        if (view.behind) settled ??= elapsed;
                        else settled = undefined;
                        if (i === 6) {
                            console.log(tier, 'dock camera behind after', settled, 'ms, heading error',
                                initial.error.toFixed(2), 'to', view.error.toFixed(2), 'degrees at', elapsed, 'ms');
                            assert.ok(elapsed >= 400 && settled <= 400, 'dock camera did not settle within 400 ms');
                        }
                    }
                    const { x, mode, mantle, arrived } = await read(() => {
                        const m = window.__game.morning.read().movement.child;
                        return { x: m.position[0], mode: m.mode,
                            mantle: !!document.querySelector('.morning-action[data-act="mantle"]:not([hidden]), .morning-key[data-for="mantle"]:not([hidden])'),
                            arrived: window.__game.wayIn?.state().save?.rafiMet ||
                                !!document.querySelector('.aw-standin[data-part="way-in"]:not([hidden])') };
                    });
                    if (arrived) break;
                    if (x <= 21.45 && !jumped) {
                        await keys.press('Space');
                        jumped = true;
                    }
                    if (mode === 'ground' && mantle) {
                        await keys.press('e');
                        climbed++;
                    }
                    await advance(75);
                }
            } finally {
                await keys.up('w');
                await keys.up('Shift');
            }
            assert.ok(jumped && climbed > 0, 'did not run, jump and climb');
            if (wayIn) {
                assert.ok(climbed >= 3 && await read(() => window.__game.wayIn.state().save.rafiMet), 'never reached Rafi');
            } else assert.ok(await hasCard('way-in'), 'never reached Rafi');
        });
        await step('Rafi', async () => {
            bank = await read(() => window.__game.morning.read().movement.child.position);
            await meetRafi();
            await here('town');
        });
        await step('Town', async () => {
            const town = await read(() => {
                const m = window.__game.morning.read();
                return { next: m.nextPlace?.id, generation: m.generation, position: m.movement.child.position };
            });
            assert.equal(town.next, 'roost');
            assert.equal(town.generation, generation);
            const delta = Math.hypot(town.position[0] - bank[0], town.position[2] - bank[2]);
            console.log(tier, 'live displacement during Rafi handoff (m)', delta);
            assert.ok(delta < 0.15, 'live position changed during Rafi handoff');
            const safe = await read(() => window.__game.safeSpot.last());
            assert.ok(Math.hypot(safe.x - 5.5673, safe.z - 13) <= 3.51, 'safe ground is not on the bank');
            assert.ok(Math.hypot(safe.x - bank[0], safe.z - bank[2]) < 0.15, 'boy moved during Rafi handoff');
            await page.keyboard.down('w');
            try {
                for (let i = 0; i < 80; i++) {
                    await advance(150);
                    if (await read(() => window.__game.run.state().current !== 'town')) break;
                }
            } finally { await page.keyboard.up('w'); }
            await here('roost');
        });
        if (await hasCard('roost')) {
            await step('Roost', async () => { await card('roost'); await here('bakery-1'); });
        } else await findGearlings();
        if (await hasCard('bakery-1')) {
            await step('Bakery', async () => { await card('bakery-1'); await here('mill-1'); });
        } else await bakery(bot);
        assert.equal(await read(() => window.__game.morning.read().generation), generation);
        const newMill = await read(() => !!window.__game.mill?.read());
        if (newMill) {
            assert.deepEqual(await read(() => window.__game.morning.read().followers), []);
            const { playMill } = await import('../../test/browser/part-mill-1-inputs.mjs');
            await playMill(page, { step });
        } else {
            // The older visit uses the tablet viewport and its own seven rounds.
            await step('To the rack', async () => {
                assert.deepEqual(await read(() => window.__game.morning.read().followers.map(friend => friend.id)),
                    ['crawler', 'tractor', 'lift', 'grabber']);
                await page.setViewportSize({ width: 1024, height: 768 });
                await advance(500);
                await bot.walk(-97.55, -49.5);
                await bot.walk(-97.55, -42.1);
            });
            await bot.mill('alone', { clockEnding: true, step });
            await step('Six strikes before the seventh', async () => {
                await read(() => window.__game.save.settled());
                await advance(7000);
                assert.equal(await read(() => window.__game.morning.read().bellCount), 6);
                await advance(500);
            });
        }
        await step('Seven strikes and end save', async () => {
            await page.locator('.aw-ending').waitFor();
            const save = await read(async () => {
                const g = window.__game;
                await g.save.settled();
                return g.save.stored();
            });
            assert.deepEqual(save.sections.run.done, order);
            assert.equal(save.sections.run.current, null);
            if (newMill) {
                const mill = save.sections['mill-1'];
                assert.equal(mill.phase, 'done');
                assert.equal(mill.strokes, 7);
                assert.equal(mill.braces, 3);
                assert.equal(mill.bars, 3);
                assert.equal(mill.branch, true);
                assert.equal(mill.beads, 10);
            } else {
                assert.equal(save.sections['mill-morning'].hands.phase, 'done');
                assert.equal(save.sections['mill-morning'].strikes, 7);
            }
            assert.equal(save.place, 'demo-end');
            assert.equal(save.look, 'look-1');
            assert.ok(save.docked && save.ended);
            await page.setViewportSize(wide);
            await shot('end');
        });
        await step('Explore', async () => {
            await page.locator('.aw-ending').getByRole('button', { name: 'Keep playing' }).click();
            await page.locator('.morning-ui[data-phase="explore"]').waitFor();
            assert.equal(await read(() => window.__game.morning.read().millTurning), true);
            assert.equal(await read(() => window.__game.morning.read().nextPlace), null);
            const before = await read(() => window.__game.morning.read().movement.child.position);
            await page.keyboard.down('w');
            try { await advance(350); } finally { await page.keyboard.up('w'); }
            const after = await read(() => window.__game.morning.read().movement.child.position);
            assert.ok(Math.hypot(after[0] - before[0], after[2] - before[2]) > 0.1, 'cannot walk after the ending');
        });
        await step('End reload and Start over', async () => {
            await page.reload();
            await page.locator('.aw-ending').waitFor();
            await page.locator('.aw-ending').getByText('Start over').click();
            await page.locator('.aw-restart').getByText('Cancel').click();
            assert.deepEqual(await read(() => window.__game.run.state().done), order);
            await page.locator('.aw-ending').getByText('Start over').click();
            await page.locator('.aw-restart').getByRole('button', { name: 'Start over' }).click();
            await here('ferry');
            assert.equal(await read(() => window.__game.save.read().sections['mill-morning']), undefined);
            assert.equal(await read(() => window.__game.save.read().sections['mill-1']), undefined);
            assert.equal(await read(() => window.__game.save.read().ended), false);
        });
    } catch (error) {
        console.error(error);
        if (page && !page.isClosed()) {
            console.error(await read(() => {
                const g = window.__game, m = g.morning?.read();
                return { state: g.run?.state(), errors: g.errors, position: m?.position, facing: m?.movement?.child.facing,
                    phase: document.querySelector('.morning-ui')?.dataset.phase };
            }).catch(() => 'page unavailable'));
        }
        throw error;
    } finally {
        await site.close();
        const failures = [...issues, ...site.pageErrors, ...site.missing, ...site.outside];
        if (failures.length) throw Error(`${tier} browser issues: ${failures.join('\n')}`);
    }
}

for (const tier of ['high', 'low']) await play(tier);
assert.deepEqual(overruns, [], 'Steps over 60 seconds');
console.log('PASS WebGPU high and low. No warnings, errors, dead ends or steps over 60 seconds.');
