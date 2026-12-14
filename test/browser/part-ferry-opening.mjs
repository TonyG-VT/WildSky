// Headless, in the heavy queue. Each tier uses the real touch stick, the
// shipping camera and the same direct-start route as the full ride test.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtPage } from './built-page.ts';

const [out, ...tiers] = process.argv.slice(2);
assert.ok(out, 'supply a directory for the pictures and measurements');
const site = await builtPage({ touch: true, viewport: { width: 1920, height: 1080 } });
let page;
async function open(tier) {
    if (page) await page.close();
    const webgpu = tier === 'high';
    page = await site.open('?fresh=1&part=ferry&still=1&seed=41&tier=' + tier +
        '&graphics=' + (webgpu ? 'webgpu' : 'webgl2'));
    await page.waitForFunction(() => !!window.__game.ferry.read(), null, { timeout: 90000 });
    assert.equal(await page.evaluate(() => window.__game.device().isWebGPU), webgpu);
    if (await page.locator('.aw-sound-on').isVisible()) await page.locator('.aw-sound-on').tap();
    await page.locator('#aw-loading').waitFor({ state: 'hidden' });
}
const sample = ms => page.evaluate(async ms => {
    const g = window.__game;
    if (ms) g.advance(ms);
    await g.waitFrames(1);
    if (g.errors.length) throw Error(g.errors.join('\n'));
    const s = g.ferry.read();
    return { time: s.time, shot: s.shot, line: s.line, spoken: s.spoken, position: s.position,
        hints: s.ui.prompts.length, ...s.framing };
}, ms);
const settled = s => s.shot === 'follow' && s.eyeError < 0.001 && s.alignment > 0.99999 && s.fovError < 0.001;
const picture = async path => {
    await page.evaluate(() => window.__game.waitFrames(2));
    await page.screenshot({ path, type: 'jpeg', quality: 95 });
};

async function check(tier) {
    const dir = join(out, tier);
    mkdirSync(dir, { recursive: true });
    const shot = name => picture(join(dir, name + '.jpg'));
    await open(tier);
    const helm = await sample(350);
    await shot('01-helm');
    assert.equal(helm.shot, 'glide');
    assert.equal(helm.hints, 0);
    assert.deepEqual(helm.spoken, []);
    const before = await sample(6800);
    assert.equal(before.hints, 0);
    assert.deepEqual(before.spoken, []);
    const landing = await sample(50.01);
    await shot('02-landing');
    assert.ok(settled(landing), JSON.stringify(landing));
    assert.equal(landing.hints, 1);
    // Let Gale finish, then preview and choose the hungry reply. Record the
    // same game-clock instants even if decoding takes a different time.
    let chosen = false;
    for (const [end, file] of [[20000, '04-20s'], [38000, '05-38s']]) {
        for (;;) {
            const { time, task } = await page.evaluate(() => window.__game.ferry.read());
            const left = end - 1000 * time;
            if (left < 0.001) break;
            if (task === 'sleep' && !chosen && left >= 2500) {
                const hungry = page.locator('[data-ferry-reply="1.04"]');
                await hungry.tap();
                await sample(2400);
                await hungry.tap();
                chosen = true;
            } else await page.evaluate(dt => window.__game.advance(dt), Math.min(200, left));
        }
        await shot(file);
        const s = await sample(0);
        console.log(tier, file, s.time, s.spoken);
        assert.ok(Math.abs(s.time - end / 1000) < 0.001);
        assert.ok(settled(s));
        assert.equal(s.spoken[0], '1.01');
    }
    await open(tier);
    const input = await sample(1000);
    assert.equal(input.shot, 'glide');
    const session = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x: 150, y: 660, id: 1 }]);
    await send('touchMove', [{ x: 150, y: 610, id: 1 }]);
    const trace = [input];
    for (let n = 1; n <= 24; ++n) {
        const s = await sample(1000 / 60);
        trace.push(s);
        if (n === 1) await shot('03-stick');
        if (settled(s)) {
            await shot('03-settled');
            break;
        }
        if (n % 3 === 0) await shot('blend-' + String(n).padStart(2, '0'));
    }
    await send('touchEnd', []);
    await session.detach();
    const end = trace.at(-1);
    const seconds = end.time - input.time;
    writeFileSync(join(dir, 'opening.json'), JSON.stringify({ helm, before, landing, trace, seconds }, null, 2));
    console.log(tier, seconds.toFixed(4), 'seconds from stick to follow', end);
    assert.ok(settled(end) && seconds <= 0.400001);
    assert.notDeepEqual(end.position, input.position, 'the boy walked during the return');
    assert.equal(end.hints, 1);
    assert.ok(trace.every(s => s.head && s.feet), 'head and feet on screen throughout');
    assert.ok(trace.slice(0, -1).every(s => s.hints === 0 && s.spoken.length === 0));
    // Even a key pressed and released between two clock ticks must work.
    // With the reader on, the spoken instruction must wait for the camera.
    await open(tier);
    await page.evaluate(() => window.__game.settings.set({ readAloud: true }));
    const start = await sample(1000);
    assert.deepEqual(start.spoken, []);
    await page.keyboard.press('Shift');
    const during = await sample(150);
    assert.equal(during.shot, 'return');
    assert.deepEqual(during.spoken, []);
    const reading = await sample(160);
    assert.ok(settled(reading));
    assert.deepEqual(reading.spoken, ['0.11']);
    await page.waitForFunction(() => {
        const c = window.__game.captions();
        return c.playing && c.showing && c.line === '0.11';
    });
    await shot('reader');
    // Check the plain head from both sides, straight on,
    // and up from the scarf. Back off the bow rail first. Use a real drag
    // so every angle is reachable with the shipping camera.
    await page.keyboard.down('s');
    await sample(1750);
    await page.keyboard.up('s');
    await sample(500);
    await page.mouse.move(270, 560);
    await page.mouse.down({ button: 'right' });
    const views = [];
    for (const [name, x, y] of [
        ['profile-a', 679, 560], ['quarter-a', 884, 468], ['front', 1088, 468],
        ['under', 1088, 295], ['above', 1088, 660], ['quarter-b', 1293, 468], ['profile-b', 1497, 560],
    ]) {
        await page.mouse.move(x, y, { steps: 5 });
        const view = await sample(1000);
        assert.equal(view.shot, 'follow');
        assert.ok(view.head, 'head in view for ' + name);
        await shot('head-' + name);
        views.push({ name, ...view });
    }
    await page.mouse.up({ button: 'right' });
    writeFileSync(join(dir, 'heads.json'), JSON.stringify(views, null, 2));
    console.log('PASS', tier);
}
try {
    for (const tier of tiers.length ? tiers : ['low', 'high']) await check(tier);
    assert.deepEqual([...site.pageErrors, ...site.outside, ...site.missing], []);
} finally {
    await site.close();
}
