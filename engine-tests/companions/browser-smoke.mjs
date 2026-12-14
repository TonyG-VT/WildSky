import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { builtPage } from '../../test/browser/built-page.ts';

const out = resolve(process.argv[2] ?? '/Users/tony.guillaro/ai-runs/aetherwild-demo/fix-2026-12-10/companions/smoke');
mkdirSync(out, { recursive: true });
const world = await builtPage({ viewport: { width: 1024, height: 640 } });
try {
    const page = await world.open('?place=mill-morning&fresh=1&seed=41&still=1&gearlings=3');
    await page.evaluate(() => window.__game.advance(1000));
    await page.evaluate(() => window.__game.waitFrames(2));
    const first = await page.evaluate(() => window.__game.morning.frames().at(-1));
    await page.keyboard.down('ArrowUp');
    await page.evaluate(() => window.__game.advance(2000));
    await page.keyboard.up('ArrowUp');
    await page.evaluate(() => window.__game.waitFrames(2));
    const last = await page.evaluate(() => window.__game.morning.frames().at(-1));
    const errors = [...world.pageErrors, ...world.outside, ...world.missing, ...(await page.evaluate(() => window.__game.errors))];
    assert.deepEqual(errors, [], JSON.stringify(errors));
    assert.ok(first?.companions, 'No full companion frame in the game trace');
    assert.equal(last.companions.gearlings.length, 3);
    assert.equal(last.companions.t, last.frame / 60);
    assert.ok(last.companions.gearlings.every((g) => g.pos.every(Number.isFinite)));
    assert.ok(last.companions.tassel.pos.every(Number.isFinite));
    const gearlingTravel = last.companions.gearlings.map((g, i) => Math.hypot(...g.pos.map((v, k) => v - first.companions.gearlings[i].pos[k])));
    assert.ok(gearlingTravel.some((travel) => travel > 0.001));
    const tasselTravel = Math.hypot(...last.companions.tassel.pos.map((v, k) => v - first.companions.tassel.pos[k]));
    assert.ok(tasselTravel > 0.001);
    await page.screenshot({ path: resolve(out, 'morning-three.jpg') });
    writeFileSync(resolve(out, 'smoke.json'), JSON.stringify({ first, last, errors }, null, 2));
    console.log(JSON.stringify({ ok: true, t: last.companions.t, gearlings: last.companions.gearlings.map((g) => ({ id: g.id, pos: g.pos, state: g.state })), tassel: last.companions.tassel.pos }));
} finally {
    await world.close();
}
