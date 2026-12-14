import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtPage } from './built-page.ts';
import { DOCK_TIME } from '../../src/parts/ferry/story.ts';

const [tier = 'high', dir, mode = 'play'] = process.argv.slice(2);
const low = tier === 'low';
const reload = mode === 'reload';
const touch = low;
const site = await builtPage({ touch, viewport: { width: 1920, height: 1080 } });
const issues = [];
const pictures = [];
site.context.on('console', m => { if (['warning', 'error'].includes(m.type()) && issues.length < 8) issues.push(m.text().slice(0, 380)); });
if (dir) mkdirSync(dir, { recursive: true });
let page;
const read = () => page.evaluate(() => window.__game.ferry.read());
const step = ms => page.evaluate(ms => window.__game.advance(ms), ms);
async function until(test) {
    for (let i = 0; i < 460; i++) {
        const state = await read();
        if (state && test(state)) return state;
        await step(200);
    }
    throw Error('No progress to ' + test.toString());
}
async function shot(name) {
    const s = await read();
    console.log(name, s?.time.toFixed(2), s?.task, s?.line, s?.shot, s?.position.map(n => n.toFixed(2)), s?.yaw.toFixed(1));
    if (!dir) return;
    await page.evaluate(() => window.__game.waitFrames(3));
    await page.screenshot({ path: join(dir, name + '.jpg'), type: 'jpeg', quality: 94 });
    pictures.push({ name, time: s.time, shot: s.shot, dock: s.dock, head: s.framing.head, feet: s.framing.feet });
}
const task = name => until(s => s.task === name);
async function line(id) {
    await until(s => s.line === id && s.ui.line === id);
    // Let a requested recording finish decoding before stepping game time.
    await page.waitForFunction(id => {
        const c = window.__game.captions();
        return c.line === id && c.playing && c.showing;
    }, id, { timeout: 10000 });
}
async function scene(id, name) {
    if (reload) return;
    await line(id);
    await step(560);
    await shot(name);
}
async function hold(key, ms, rest = 350) {
    await page.keyboard.down(key);
    await step(ms);
    await page.keyboard.up(key);
    await step(rest);
}
async function tap(selector) {
    const item = page.locator(selector);
    if (touch) await item.tap({ timeout: 4000 });
    else await item.click({ timeout: 4000 });
}
async function reply(id) {
    const selector = '[data-ferry-reply="' + id + '"]';
    await tap(selector);
    await step(500);
    assert.equal((await read()).ui.preview, id);
    await step(1900);
    await tap(selector);
}
async function goHorn(useStick = touch) {
    if (useStick) {
        const cdp = await page.context().newCDPSession(page);
        const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        await send('touchStart', [{ x: 150, y: 660, id: 1 }]);
        await send('touchMove', [{ x: 170, y: 710, id: 1 }]);
        await page.evaluate(() => window.__game.waitFrames(2));
        await step(1333.334);
        await send('touchEnd', []);
        await step(350);
        await cdp.detach();
    } else {
        await hold('d', 1333.334, 300);
        await hold('w', 2600);
    }
    await shot('15-cord');
    assert.ok((await read()).near, 'reached brass post');
}
try {
    page = await site.open('?' + (reload ? '' : 'fresh=1&part=ferry&') +
        'still=1&seed=41&tier=' + tier + '&graphics=' + (low ? 'webgl2' : 'webgpu'));
    if (reload) {
        await page.getByRole('button', { name: 'Start', exact: true }).click();
        await page.locator('.aw-standin[data-part="pick"] button').click();
    }
    assert.equal(await page.evaluate(() => window.__game.device().isWebGPU), !low);
    await page.waitForFunction(() => !!window.__game.ferry.read(), null, { timeout: 60000 });
    if (await page.locator('.aw-sound-on').isVisible()) await tap('.aw-sound-on');
    await page.locator('#aw-loading').waitFor({ state: 'hidden' });
    await step(350);
    await shot('01-helm');
    assert.deepEqual((await read()).ui.prompts, []);
    assert.deepEqual((await read()).spoken, []);
    if (touch && !reload) {
        await tap('.ferry-skip');
        await step(150);
        assert.equal((await read()).shot, 'return');
        assert.deepEqual((await read()).ui.prompts, []);
    } else {
        await step(4100);
        await shot('02-wake');
        assert.deepEqual((await read()).ui.prompts, []);
    }
    const landed = await until(s => s.shot === 'follow');
    assert.ok(landed.time <= (touch && !reload ? 0.75 : 8));
    assert.equal(landed.ui.prompts.length, touch ? 1 : 2);
    await shot('02-landing');
    await line('1.01');
    await step(520);
    await shot('02-morning');
    await task('sleep');
    await step(1350);
    await shot('03-reply');
    await reply('1.04');
    await line('1.07');
    await step(740);
    await shot('03-baker');
    await line('1.08');
    await step(700);
    await shot('04-mara');
    await scene('1.09', '04-rail');
    await line('1.12');
    await step(700);
    await shot('05-gust');
    await until(s => s.gust >= 0.94);
    await shot('06-knot');
    await until(s => s.gust >= 1.2);
    await shot('06-bump');
    await line('1.13');
    await step(520);
    await shot('07-awake');
    await scene('1.14', '07-gale');
    await scene('1.15', '07-hello');
    await task('bump');
    await shot('08-bonk');
    await reply('1.18');
    await scene('1.21', '08-glow');
    for (const [id, label] of [['1.23', '09-gale'], ['1.24', '10-loom']]) {
        await line(id);
        await step(1000);
        await shot(label);
    }
    await until(s => s.line === '1.25' || s.shot !== 'loom');
    assert.equal((await read()).shot, 'loom', 'the Skyloom look continues across the breath');
    await line('1.26');
    await step(530);
    await shot('10-loose-end');
    await task('name');
    assert.equal((await read()).ui.choices.length, 9);
    await shot('11-names');
    await tap('[data-ferry-name="sam"]');
    await line('1.28.sam');
    await step(700);
    await shot('12-sam');
    if (reload) {
        await page.evaluate(() => window.__game.save.settled());
        await page.reload();
        await page.waitForFunction(() => !!window.__game?.ready && !!window.__game.ferry.read(), null, { timeout: 60000 });
        assert.equal((await read()).name, 'sam');
        await task('sleep');
        await reply('1.03');
        // Retrace the same keyboard steps before the cabin. The stick
        // approaches at a different angle on the final visit.
        await goHorn(false);
        for (const expected of ['1.10a', '1.10b', '1.10c']) {
            const grip = (await read()).grip;
            if (expected === '1.10a' && grip) await page.mouse.click(grip.x, grip.y);
            else if (expected === '1.10b') await tap('.ferry-walk .morning-action[data-act="horn"]');
            else await page.keyboard.press('e');
            await line(expected);
            await step(420);
            await shot('early-' + expected);
            assert.equal((await read()).dock, -1);
            await until(s => !s.line && s.pull > 2.9);
        }
        await hold('s', 2600);
        await hold('a', 1333.334, 300);
        await task('bump');
        await reply('1.17');
        assert.deepEqual((await task('name')).ui.choices, ['sam']);
        await shot('saved-name');
        await line('1.28.sam');
        await hold('s', 5200);
        assert.equal((await read()).cabin, true);
    }
    await scene('1.29', '12-tail');
    await scene('1.30', '12-tassel');
    await scene('1.31', '12-together');
    await line('1.32');
    await step(610);
    await shot('13-help');
    if (reload) {
        await line('1.11');
        await shot('cabin');
        assert.equal((await read()).reveal, -1);
        await hold('w', 5200);
        assert.equal((await read()).cabin, false);
    }
    await line('1.33');
    await step(900);
    await shot('14-three');
    await line('1.34');
    await step(1580);
    await shot('14-four');
    await scene('1.35', '14-count');
    await line('1.36');
    // The audio start stages 1.36. The first simulation tick then requests
    // the outgoing shot, which needs a draw before we advance to the falls.
    await step(50);
    await page.evaluate(() => window.__game.waitFrames(2));
    await step(4610);
    await shot('14-fall');
    await line('1.37');
    await step(2160);
    await shot('14-mill');
    assert.equal((await read()).shot, 'haven');
    if (touch && !reload) {
        await tap('.ferry-skip');
        await step(100);
        assert.equal((await read()).shot, 'follow');
        assert.equal((await read()).line, '1.37');
    }
    await line(reload ? '1.39' : '1.40');
    await step(1000);
    await shot('14-callback');
    await scene('1.41', '14-horn');
    await task('horn');
    if (reload) {
        await line('1.42');
        await step(800);
        await shot('14-reminder');
        await until(s => !s.line);
    }
    await tap('[data-ferry-help]');
    await step(600);
    assert.ok((await read()).help > 0);
    await shot('14-guide');
    await goHorn();
    if (touch) await tap('.ferry-walk .morning-action[data-act="horn"]');
    else await page.keyboard.press('e');
    await step(560);
    await shot('16-pull');
    await line('1.43');
    await step(1050);
    await shot('16-answer');
    await until(s => s.dock > 4);
    await shot('17-dock');
    const gate = await until(s => s.open);
    await shot('18-gate');
    // The gate opens before the handover. Keep the last 60 Hz game tick
    // before the runner takes the ferry away, on both graphics backends.
    await step(1000 * (DOCK_TIME - 1 / 60 - gate.dock));
    const last = await read();
    assert.ok(last.open && last.dock >= DOCK_TIME - 1 / 60 - 1e-6 && last.dock < DOCK_TIME);
    await shot('18-last');
    if (dir) {
        writeFileSync(join(dir, 'run.json'), JSON.stringify(last, null, 2));
        writeFileSync(join(dir, 'pictures.json'), JSON.stringify(pictures, null, 2));
    }
    assert.ok(last.spoken.includes(reload ? '1.20' : '1.21'));
    assert.equal(last.earlyPulls, reload ? 3 : 0);
    assert.equal(last.progress, 1);
    assert.deepEqual(last.effects.misses, []);
    await step(1200);
    await page.waitForFunction(() => {
        const s = window.__game.run.state();
        return !s.busy && s.current === 'way-in';
    }, null, { timeout: 90000 });
    const saved = await page.evaluate(async () => {
        await window.__game.save.settled();
        return window.__game.save.stored();
    });
    assert.equal(saved.name, 'sam');
    assert.ok(saved.docked && saved.sections.run.done.includes('ferry'));
    assert.equal(saved.sections.run.current, 'way-in');
    assert.deepEqual([...(await page.evaluate(() => window.__game.errors)), ...site.pageErrors, ...issues, ...site.outside, ...site.missing], []);
    console.log('PASS', tier, mode, last.time, last.spoken.join(' '));
} catch (error) {
    console.error(error, issues, site.pageErrors, site.missing);
    if (page) {
        console.error(await page.evaluate(() => [window.__game.errors, window.__game.run?.state(), window.__game.ferry?.read()]).catch(() => null));
        if (dir) await page.screenshot({path:join(dir, 'failure.jpg')}).catch(() => {});
    }
    process.exitCode = 1;
} finally {
    await site.close();
}
