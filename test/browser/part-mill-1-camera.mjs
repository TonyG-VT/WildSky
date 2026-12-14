// After building, run in the heavy queue with one tier (high or low).
// The still clock keeps browser event delivery and screenshots out of game time.
import assert from 'node:assert/strict';
import { mkdirSync, statfsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { builtPage } from './built-page.ts';

const tier = process.argv[2];
assert.ok(['high', 'low'].includes(tier), 'Expected high or low');
process.env.AW_TEST_PORTS ??= '5624-5627';
const out = resolve(process.env.MILL_OUT || 'engine-tests/staging/parts/mill-1');
mkdirSync(out, { recursive: true });
const disk = statfsSync(out);
assert.ok(disk.bavail * disk.bsize >= 46 * 1024 ** 3, 'disk space');
const stem = join(out, 'mill-1-camera-' + tier);
const query = '?fresh=1&part=mill-1&seed=41&still=1&tier=' + tier + (tier === 'low' ? '&graphics=webgl2' : '');
const tick = 1000 / 60;
const report = { tier, limitMs: 400, hz: 60, inputs: [], prompt: [] };
const site = await builtPage({ touch: true, viewport: { width: 1920, height: 1080 } });
let page;

async function start() {
    if (page) await page.reload({ waitUntil: 'load' });
    else page = await site.open(query);
    await page.waitForFunction(() => {
        const g = window.__game;
        return g && (g.errors.length || g.problem() || (g.ready && !!g.mill?.read()));
    }, undefined, { timeout: 120_000 });
    const { gpu, errors, problem } = await page.evaluate(() => {
        const g = window.__game;
        return { gpu: g.device().isWebGPU, errors: g.errors, problem: g.problem() };
    });
    assert.deepEqual(errors, []);
    assert.equal(problem, null);
    assert.equal(gpu, tier === 'high');
    await page.mouse.click(12, 115); // unlock sound
}

async function sample(ms = 0) {
    const pose = await page.evaluate(async dt => {
        const g = window.__game;
        if (dt) g.advance(dt);
        await g.save.settled();
        if (g.errors.length || g.problem()) throw Error(g.errors.join('\n') || g.problem());
        const { here, eye, shot, state, talking } = g.mill.read();
        const caption = document.querySelector('.aw-caption[data-shown="true"]')?.dataset.line;
        return { at: g.now(), here, eye, shot, line: state.lines[0], caption, talking,
            follow: g.morning.read().movement.camera.pos };
    }, ms);
    // Project the actual eye onto the child's rear axis. Yaw zero faces +Z.
    const [x, y, z, yaw] = pose.here;
    const a = yaw * Math.PI / 180;
    const dx = x - pose.eye[0], dz = z - pose.eye[2];
    const back = dx * Math.sin(a) + dz * Math.cos(a);
    const side = dx * Math.cos(a) - dz * Math.sin(a);
    const degrees = Math.atan2(Math.abs(side), back) * 180 / Math.PI;
    const followError = Math.hypot(...pose.eye.map((v, i) => v - pose.follow[i]));
    return { ...pose, back, height: pose.eye[1] - y, degrees, followError };
}

async function picture(name) {
    await page.evaluate(() => window.__game.waitFrames(2));
    await page.screenshot({ path: stem + '-' + name + '.jpg', type: 'jpeg', quality: 93 });
}

async function press(input) {
    if (input === 'stick') {
        const cdp = await site.context.newCDPSession(page);
        const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', {
            type, touchPoints: y ? [{ id: 1, x: 210, y }] : [],
        });
        await touch('touchStart', 775);
        await touch('touchMove', 749);
        await page.evaluate(() => window.__game.waitFrames(2)); // let Chromium deliver coalesced moves
        return async () => { await touch('touchEnd'); await cdp.detach(); };
    }
    if (input === 'look') {
        await page.mouse.move(1440, 680);
        await page.mouse.down();
        await page.mouse.move(1530, 680);
        return () => page.mouse.up();
    }
    const key = input === 'jump' ? 'Space' : 'w';
    await page.keyboard.down(key);
    return () => page.keyboard.up(key);
}

async function measure(input) {
    // Let the return to the bench finish, including any last turn to face it.
    let before = await sample(600);
    for (let i = 0; i < 50 && !(before.talking && before.shot === 'sails'); ++i) before = await sample(100);
    assert.ok(before.talking && before.shot === 'sails', 'Missing opening shot before ' + input);
    const frames = [];
    const release = await press(input);
    try {
        for (let i = 0; i < 30; ++i) {
            const frame = await sample(tick);
            frames.push({ ms: frame.at - before.at, ...frame });
        }
    } finally {
        await release();
    }
    // Require the camera to remain there through 500 ms. Allow the island
    // camera to shorten its normal 3.5 m reach around the workshop fixtures.
    const settled = frames.findLastIndex(f => !(f.shot === 'free' && f.followError < .001 &&
        f.back > .5 && f.back < 3.6 && f.height > 0 && f.degrees <= 10)) + 1;
    const settledMs = frames[settled]?.ms ?? null;
    report.inputs.push({ input, before, settledMs, frames });
    console.log(tier, input, 'settled ms', settledMs, 'final degrees', frames.at(-1).degrees);
    assert.ok(Math.abs(frames.at(-1).ms - 500) < .001, 'Clock stopped during ' + input);
    assert.ok(settledMs !== null && settledMs <= report.limitMs + 1e-6, 'Late return on ' + input);
    if (input === 'jump') assert.ok(frames.some(f => f.here[1] > before.here[1] + .1), 'Jump did not lift');
    if (input === 'key' || input === 'stick') {
        assert.ok(frames.some(f => Math.hypot(f.here[0] - before.here[0], f.here[2] - before.here[2]) > .02),
            'No walk on ' + input);
    }
}

async function prompt() {
    // No movement or resume on this visit. Observe the transition into Mara's
    // invitation at the movement tick rate, including the first visible caption.
    let frame = await sample(100);
    for (let i = 0; i < 240 && frame.line !== '6.08'; ++i) frame = await sample(250);
    assert.equal(frame.line, '6.08');
    for (let i = 0; i < 600; ++i) {
        frame = await sample(tick);
        if (frame.caption !== '6.09') continue;
        report.prompt.push(frame);
        assert.ok(frame.talking && frame.line === '6.09' && frame.shot === 'behind');
        assert.ok(frame.back > .5 && frame.back < 3.6 && frame.height > 0 && frame.degrees < .5,
            'Camera off axis during 6.09');
        if (report.prompt.length === 31) {
            await picture('6-09');
            return;
        }
    }
    throw Error('Missing 6.09 caption');
}

try {
    await start();
    for (const input of ['key', 'jump', 'stick', 'look']) {
        await measure(input);
        if (input === 'key') await picture('walk');
        if (input === 'look') break;
        await sample(500); // let the child land or stop before returning to the bench
        await page.locator('button[data-mill="resume"]').click({ timeout: 10_000 });
    }
    await start();
    await prompt();
    assert.deepEqual([...site.pageErrors, ...site.outside, ...site.missing], []);
    console.log('PASS', tier, 'mill camera and 6.09');
} finally {
    await site.close();
    writeFileSync(stem + '.json', JSON.stringify(report, null, 2) + '\n');
}
