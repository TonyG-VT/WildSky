// Run with AW_TEST_PORTS=5616-5619 after a build, through the heavy queue.
// The shared bot still clicks a summary card for the ferry. Inject only the
// controls for that one call. Keep its start, checks, timeouts, island play,
// end-save assertions and reload entirely in the shared file.
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

async function sail(page, advance, here, shot, tier) {
    await here('ferry');
    const read = () => page.evaluate(() => window.__game.ferry.read());
    async function until(task) {
        for (let i = 0; i < 360; ++i) {
            const current = await page.evaluate(() => window.__game.ferry.read()?.task);
            if (current === task) return;
            await advance(250);
        }
        throw Error('Did not reach ' + task + ' from ' + JSON.stringify(await read()));
    }
    async function answer(task, id) {
        await until(task);
        const button = page.locator(`[data-ferry-reply="${id}"]`);
        await button.tap();
        assert.equal(await button.getAttribute('data-armed'), 'true');
        assert.equal((await read()).task, task);
        for (let i = 0; i < 8; ++i) await advance(250);
        await button.tap();
        assert.notEqual((await read()).task, task);
    }
    async function hold(key, ms) {
        await page.keyboard.down(key);
        try {
            while (ms > 250) {
                await advance(250);
                ms -= 250;
            }
            await advance(ms);
        } finally { await page.keyboard.up(key); }
        await advance(250); // Let the turn or stride settle.
    }

    await answer('sleep', '1.02');
    await answer('bump', '1.17');
    await until('name');
    assert.equal(await page.locator('[data-ferry-name]').count(), 9);
    await page.locator('[data-ferry-name="sam"]').tap();
    await until('horn');
    await page.locator('[data-ferry-help]').tap();
    await hold('d', 80 * 1000 / 60);
    await hold('w', 2600);
    const at = await read();
    assert.ok(at.near, 'Missed the grip at ' + JSON.stringify([at.position, at.yaw]));
    await shot('ferry');
    if (tier === 'high') await page.keyboard.press('e');
    else await page.locator('.ferry-walk .morning-action[data-act="horn"]').tap();
    await until('dock');
    for (let i = 0; i < 80; ++i) {
        const state = await page.evaluate(() => window.__game.run.state());
        if (state.current !== 'ferry' || state.busy) return;
        await advance(250);
    }
    throw Error('The ferry did not hand over to the dock');
}

const spine = new URL('../../tools/game/spine.mjs', import.meta.url);
const hook = registerHooks({
    load(url, context, nextLoad) {
        const loaded = nextLoad(url, context);
        if (url !== spine.href) return loaded;
        const source = loaded.source.toString();
        const card = "await card('ferry')";
        assert.equal(source.split(card).length, 2, 'Shared bot changed. Recheck its ferry step.');
        const drive = `await (${sail})(page, advance, here, shot, tier)`;
        return { ...loaded, source: source.replace(card, () => drive) };
    },
});
try { await import(spine.href); }
finally { hook.deregister(); }
