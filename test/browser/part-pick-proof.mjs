// Real title buttons on both graphics paths. Run after building, with AW_TEST_PORTS set.
// Optional directory for the title, settings, saved game and restart pictures.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { builtPage } from './built-page.ts';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const viewport = { width: 1920, height: 1080 };
const ready = async page => {
    await page.waitForFunction(() => window.__game?.ready || window.__game?.errors?.length, undefined, { timeout: 120000 });
    assert.deepEqual(await page.evaluate(() => window.__game.errors), []);
};
async function test(tier) {
    const high = tier === 'high';
    const renderer = high ? 'webgpu' : 'webgl2';
    const site = await builtPage({ viewport, touch: !high });
    const query = '?fresh=1&part=pick&tier=' + tier + '&graphics=' + renderer;
    const issues = [];
    site.context.on('console', m => {
        if (['error','warning'].includes(m.type())) issues.push(m.text().slice(0,200));
    });
    try {
        let page = await site.open(query, { waitReady: false });
        const read = fn => page.evaluate(fn);
        const click = selector => high ? page.click(selector) : page.tap(selector);
        async function shot(id) {
            if (!out || !high) return;
            await page.screenshot({ path: join(out, id + '.png'), animations: 'disabled' });
        }
        assert.equal(await page.locator('#aw-loading-words').textContent(), 'Getting the ferry ready');
        await shot('0.02-loading');
        await ready(page);
        assert.equal(await read(() => window.__game.device().isWebGPU), high);
        assert.equal(await read(() => window.__game.params.tier), tier);
        assert.equal(await read(() => window.__game.settings.read().readAloud), false);
        assert.equal(await page.locator('.aw-start-name').innerText(), 'WildSky');
        assert.equal(await page.locator('.aw-start-go').textContent(), 'Start');
        await shot('0.01-title');
        if (!high) {
            for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
                await page.setViewportSize(size);
                for (const item of ['.aw-start-name', '.aw-start-go', '.aw-start-settings']) {
                    const box = await page.locator(item).boundingBox();
                    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height);
                }
            }
        }
        await click('.aw-start-settings');
        assert.equal(await page.locator('.aw-menu-title').innerText(), 'Settings');
        assert.equal(await page.isVisible('.aw-menu-quit'), false);
        await shot('0.06-settings');
        await click('.aw-menu-read-aloud');
        await click('.aw-menu-resume');
        assert.equal(await page.isVisible('.aw-menu-card'), true);
        await click('.aw-menu-resume');
        await click('.aw-start-settings');
        assert.equal(await read(() => window.__game.sound().said.at(-1).id), 'ui.settings.01');
        await click('.aw-start-go');
        assert.equal(await read(() => window.__game.place()), 'start');
        assert.deepEqual(await read(() => window.__game.sound().said.at(-1)), { id: 'ui.start.01', how: 'recording' });
        await shot('0.03-start');
        await click('.aw-start-go');
        const ferry = async () => {
            await page.waitForFunction(() => {
                const run = window.__game.run.state();
                return !run.busy && run.current === 'ferry';
            });
            const save = await read(async () => { await window.__game.save.settled(); return window.__game.save.stored(); });
            assert.equal(save.look, 'look-1');
            assert.equal(save.sections.run.current, 'ferry');
            assert.deepEqual(save.sections.run.done, ['pick']);
            assert.equal(await page.locator('.aw-standin[data-part="pick"]').count(), 0);
            return save.player;
        };
        await ferry();
        assert.equal(await page.locator('.aw-start-go').textContent(), 'Start', 'the departing title must not switch to Keep playing');
        await shot('0.06-handoff');
        assert.deepEqual(await read(() => window.__game.errors), []);
        await page.close();
        console.log('PASS', renderer, tier, 'title, Settings, voice A, boy and direct ferry');
        if (high) {
            // Temporary players are deliberately memory-only. On a separate persistent
            // player interrupt the *transition* out of pick after the boy is safe.
            const init = `(() => {
                const put = IDBObjectStore.prototype.put;
                IDBObjectStore.prototype.put = function(record, ...args) {
                    if (window.holdFerry && record?.sections?.run?.current === 'ferry') {
                        this.transaction.abort();
                        return;
                    }
                    return put.call(this, record, ...args);
                };
            })()`;
            page = await site.open('?tier=high', { init });
            await read(() => { window.holdFerry = true; });
            await click('.aw-start-go');
            await page.locator('.aw-save-notice-again').waitFor();
            const interrupted = await read(async () => window.__game.save.stored());
            assert.equal(interrupted.sections.run.current, 'pick');
            assert.equal(interrupted.look, 'look-1');
            await page.reload();
            await ready(page);
            assert.equal(await ferry(), interrupted.player);
            await page.reload();
            await ready(page);
            assert.equal(await ferry(), interrupted.player);
            assert.equal(await read(() => window.__game.run.state().resumed), true);
            await page.keyboard.press('Escape');
            await click('.aw-menu-quit');
            await page.locator('.aw-start-new').waitFor();
            await shot('0.05-keep-playing');
            await click('.aw-start-new');
            await shot('0.04-new-game');
            await click('.aw-restart .aw-secondary');
            assert.equal(await read(() => window.__game.save.read().player), interrupted.player);
            await click('.aw-start-go');
            assert.equal(await ferry(), interrupted.player);
            await page.keyboard.press('Control+Alt+KeyG');
            await click('.aw-grownup-page [data-part="roost"]');
            await page.waitForFunction(() => window.__game.run.state().current === 'roost' && !window.__game.run.state().busy);
            await page.keyboard.press('Control+Alt+KeyN');
            await click('.aw-restart .aw-secondary');
            assert.equal(await read(() => window.__game.run.state().current), 'roost');
            await page.keyboard.press('Escape');
            await click('.aw-menu-quit');
            await click('.aw-start-new');
            await click('.aw-restart button:not(.aw-secondary)');
            assert.notEqual(await ferry(), interrupted.player);
            assert.deepEqual(await read(() => window.__game.errors), []);
            await page.keyboard.press('Escape');
            await click('.aw-menu-quit');
            await click('.aw-start-settings');
            await click('.aw-menu-read-aloud');
            await click('.aw-menu-resume');
            await click('.aw-menu-resume');
            for (const [selector, id] of [['.aw-start-new', 'ui.new-game.01'], ['.aw-start-go', 'ui.continue.01']]) {
                await click(selector);
                assert.equal(await read(() => window.__game.place()), 'start');
                assert.deepEqual(await read(() => window.__game.sound().said.at(-1)), { id, how: 'recording' });
            }
            await click('.aw-start-go');
            await ferry();
            assert.equal(await read(() => window.__game.settings.read().readAloud), true);
            console.log('PASS interrupted pick, ferry reload, cancel, keep, presenter jump, cancel, confirmed reset, saved labels and takes');
            page = await site.open('?fresh=1&part=pick&tier=high');
            const t = performance.now();
            await page.waitForTimeout(2200);
            await click('.aw-start-go');
            await ferry();
            console.log('PASS direct title to ferry seconds (2.2s decision)', ((performance.now() - t) / 1000).toFixed(2));
            await read(() => window.__game.run.jump('way-in'));
            const names = ['rusty', 'sunny', 'boat', 'flyer', 'rover', 'crawler', 'tractor', 'lift', 'hopper', 'grabber'];
            await page.evaluate(ids => window.__game.morning.setFollowers(ids), names);
            assert.deepEqual(await read(() => window.__game.morning.read().followers.map(f => f.id)),
                ['digger', 'lamp', 'paddleboat', ...names.slice(3)]);
            await read(() => window.__game.morning.setFollowers([]));
            assert.deepEqual(await read(() => window.__game.morning.read().followers), []);
            assert.deepEqual(await read(() => window.__game.errors), []);
            console.log('PASS 10 followers in supplied order, then none');
        }
        assert.deepEqual([...site.missing, ...site.outside, ...site.pageErrors, ...issues], []);
    } finally {
        await site.close();
    }
}
for (const tier of ['high', 'low']) await test(tier);
