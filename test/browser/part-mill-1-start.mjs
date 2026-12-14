// Follow the opening in tools/game/spine.mjs up to the new mill visit.
// The caller owns the pre-opened still-clock page, device checks and cleanup.
import assert from 'node:assert/strict';

const order = ['pick', 'ferry', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1'];

export async function playOpening(page) {
    const advance = ms => page.evaluate(n => window.__game.advance(n), ms);
    const keys = page.keyboard;
    const panel = id => page.locator(`.aw-standin[data-part="${id}"]`);

    async function arrived(id) {
        await page.waitForFunction(expected => {
            const g = window.__game;
            const state = g.run.state();
            return g.errors.length || g.problem() || (!state.busy && state.current === expected);
        }, id, { timeout: 60_000 });
        const { errors, run } = await page.evaluate(async () => {
            const g = window.__game;
            await g.save.settled();
            return {
                errors: [...g.errors, ...(g.problem() ? [g.problem()] : [])],
                run: (await g.save.stored()).sections.run,
            };
        });
        assert.deepEqual(errors, [], 'Opening ' + id);
        assert.equal(run.current, id);
        assert.deepEqual(run.done, order.slice(0, order.indexOf(id)));
        assert.deepEqual(run.order, order);
        console.log('Opening reached', id);
    }

    async function continueFrom(id, next) {
        const card = panel(id);
        await card.waitFor();
        assert.equal(await card.locator('button').count(), 1);
        assert.ok(await card.locator('h2').innerText());
        assert.ok(await card.locator('p').innerText());
        await card.getByRole('button', { name: 'Continue', exact: true }).click();
        await arrived(next);
    }

    assert.equal(await page.evaluate(() => window.__game.place()), 'start');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await arrived('pick');
    await page.locator('.aw-start').waitFor({ state: 'hidden' });
    await continueFrom('pick', 'ferry');
    await continueFrom('ferry', 'way-in');

    assert.equal(await page.evaluate(() => window.__game.morning.read().nextPlace.id), 'town');
    let jumped = false, climbs = 0;
    await keys.down('Shift');
    await keys.down('w');
    try {
        for (let i = 0; i < 240; ++i) {
            const { x, mode, mantle, atBank } = await page.evaluate(() => {
                const child = window.__game.morning.read().movement.child;
                return {
                    x: child.position[0], mode: child.mode,
                    mantle: !!document.querySelector('.morning-action[data-act="mantle"]:not([hidden])'),
                    atBank: !!document.querySelector('.aw-standin[data-part="way-in"]:not([hidden])'),
                };
            });
            if (atBank) break;
            if (!jumped && x <= 21.45) {
                await keys.press('Space');
                jumped = true;
            }
            if (mode === 'ground' && mantle) {
                await keys.press('e');
                ++climbs;
            }
            await advance(75);
        }
    } finally {
        await keys.up('w');
        await keys.up('Shift');
    }
    assert.ok(jumped && climbs > 0, 'Did not jump and climb at the dock');
    assert.ok(await panel('way-in').isVisible(), 'Did not reach Rafi');
    await continueFrom('way-in', 'town');

    assert.equal(await page.evaluate(() => window.__game.morning.read().nextPlace.id), 'roost');
    assert.ok(await page.evaluate(() => window.__game.safeSpot.last().x < 7), 'Safe ground is still on the dock');
    await keys.down('w');
    try {
        for (let i = 0; i < 80; ++i) {
            await advance(150);
            if (await page.evaluate(() => window.__game.run.state().current !== 'town')) break;
        }
    } finally {
        await keys.up('w');
    }
    await arrived('roost');
    await continueFrom('roost', 'bakery-1');
    await continueFrom('bakery-1', 'mill-1');
}
