import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { builtPage } from '../../test/browser/built-page.ts';
import { movieWriter } from '../../tools/morning/record.mjs';
import { screenPlayer } from '../../tools/morning/screen-player.mjs';
import { loadIsland } from './src/island-loader.mjs';
import { measureCompanions } from './src/metrics.mjs';
import { angleDelta, lengthH, viewProjection } from '../../src/companions/math.mjs';

const [mode = 'following', directory = '/Users/tony.guillaro/ai-runs/aetherwild-demo/fix-2026-12-10/companions/films', option] = process.argv.slice(2);
if (!['following', 'guide', 'skills'].includes(mode)) throw new Error(`Unknown film mode ${mode}`);
if (option && option !== '--all') throw new Error(`Unknown film option ${option}`);
const out = resolve(directory, mode);
mkdirSync(out, { recursive: true });
// The ten-slot test roster includes the flyer and rover plus four stand-ins.
const count = option === '--all' ? 10 : mode === 'skills' ? 4 : 3;
const world = await builtPage({ viewport: { width: 864, height: 540 }, touch: true });
let movie;
try {
    const page = await world.open(`?place=mill-morning&fresh=1&seed=41&still=1&gearlings=${count}&steps=skills`);
    await page.mouse.click(12, 110);
    if (mode === 'guide') {
        // Start on the spring path, facing back toward the rack. Starting at the
        // rack already counts as arrival and clears the shared destination.
        await page.evaluate(() => window.__game.morning.place([-96, 11.2, -51.2], 3.52));
        assert.equal(await page.evaluate(() => window.__game.morning.read().nextPlace?.id), 'rack');
        await page.keyboard.press('2');
        await page.evaluate(() => window.__game.advance(1000));
    } else {
        await page.evaluate(() => window.__game.morning.place([-92.3, 11.904694, -43.3], -113));
    }
    const zero = await page.evaluate(() => window.__game.now());
    movie = movieWriter(join(out, `${mode}-picture`), 48);
    let filmFrames = 0;
    const step = async (ms) => {
        for (let i = 0; i < Math.max(1, Math.round(ms * 48 / 1000)); i++) {
            await page.evaluate(async (n) => {
                window.__game.advance(n);
                await window.__game.waitFrames(2);
            }, 1000 / 48);
            await movie.frame(await page.screenshot({ type: 'jpeg', quality: 87 }));
            filmFrames++;
        }
    };
    const bot = screenPlayer(page, step);
    if (mode === 'following') {
        await bot.trail('Spring mound');
        await bot.trail('Spring mound', true);
    } else if (mode === 'guide') {
        await page.keyboard.down('ArrowUp');
        await step(2200);
        await page.keyboard.up('ArrowUp');
        await step(800);
        await page.keyboard.down('ArrowDown');
        await step(3000);
        await page.keyboard.up('ArrowDown');
        await step(1200);
    } else {
        await bot.trail('Spring mound');
    }
    const result = await page.evaluate(() => window.__game.morning.read());
    const errors = [...world.pageErrors, ...world.outside, ...world.missing, ...(await page.evaluate(() => window.__game.errors))];
    assert.deepEqual(errors, [], JSON.stringify(errors));
    console.log(JSON.stringify({ mode, filmFrames, soundClips: result.sounds.length }));
    assert.ok(filmFrames > 0, 'No frames reached the picture encoder');
    await movie.finish(result.sounds, zero);
    movie = null;
    const raw = await page.evaluate(() => window.__game.morning.frames());
    assert.ok(raw.length && raw.every((frame) => frame.companions.gearlings.length === count), `Expected ${count} followers throughout ${mode}`);
    const { world: collision } = await loadIsland({ file: resolve('dist/morning-assets/island.glb'), gameRamps: true });
    const log = raw.map((frame, index) => {
        const child = frame.child;
        const previous = raw[index - 1]?.child;
        const speed = lengthH(child.velocity);
        const previousSpeed = previous ? lengthH(previous.velocity) : 0;
        const turn = previous ? Math.abs(angleDelta(previous.facing, child.facing)) : 0;
        const event = previousSpeed <= 0.05 && speed > 0.05 ? 'start'
            : previousSpeed > 0.05 && speed <= 0.05 ? 'stop'
            : turn > 45 ? 'turnRound' : turn > 20 ? 'turn' : null;
        const camera = {
            pos: frame.camera.pos,
            look: frame.camera.look,
            viewProj: viewProjection({ pos: frame.camera.pos, look: frame.camera.look, fov: frame.camera.fov, aspect: 864 / 540 }),
            depth: 'gl',
            middle: { x: child.position[0], z: child.position[2] },
        };
        return {
            t: frame.companions.t,
            child: {
                t: frame.companions.t,
                pos: child.position,
                vel: child.velocity,
                yaw: child.facing,
                grounded: child.grounded,
                onStairs: child.onStairs,
                jumping: child.jumping,
                carrying: child.carried !== null,
            },
            ...frame.companions,
            context: { camera },
            nextPlace: null,
            event,
            probe: {
                gearlings: frame.companions.gearlings.map((g) => ({
                    id: g.id,
                    groundY: collision.groundAt(g.pos[0], g.pos[2], g.pos[1])?.y ?? null,
                    frameId: 'world',
                    ownPos: g.pos,
                })),
            },
        };
    });
    const measures = measureCompanions({ log, cost: null }, collision);
    for (const [id, c] of Object.entries(measures.C11.companions)) assert.equal(c.pass, true, `${mode} C11 ${id}: ${JSON.stringify(c)}`);
    for (const [id, c] of Object.entries(measures.C12.companions)) {
        assert.equal(c.overSpeedFrames, 0, `${mode} overspeed ${id}: ${JSON.stringify(c)}`);
        assert.equal(c.teleportsInView, 0, `${mode} teleports ${id}: ${JSON.stringify(c)}`);
    }
    assert.ok(measures.C13.maxStepM <= 4.55 / 60 + 1e-6, `${mode} Tassel overspeed ${measures.C13.maxStepM}`);
    const clips = [...new Set(log.flatMap((frame) => frame.gearlings.map((g) => g.clip)))];
    if (mode === 'skills') for (const clip of ['hop', 'winch', 'bump']) assert.ok(clips.includes(clip), `Missing spring skill ${clip}: ${clips}`);
    const guides = [...new Set(log.map((frame) => frame.tassel.guide))];
    if (mode === 'guide') {
        assert.ok(guides.includes('lead'), `No lead in guide film: ${guides}`);
        assert.ok(guides.includes('return'), `No wrong-way return: ${guides}`);
    }
    writeFileSync(join(out, 'log.ndjson'), log.map((frame) => JSON.stringify(frame)).join('\n') + '\n');
    writeFileSync(join(out, 'report.json'), JSON.stringify({ mode, count, errors, measures, clips, guides, frames: log.length }, null, 2));
    console.log(JSON.stringify({ mode, frames: log.length, C11: measures.C11.pass, C12: measures.C12.pass, C13: measures.C13.pass, clips, guides, film: join(out, `${mode}-picture.mp4`) }));
    assert.ok(measures.C12.pass, `${mode} C12: ${JSON.stringify(measures.C12)}`);
    assert.ok(measures.C13.pass, `${mode} C13: ${JSON.stringify(measures.C13)}`);
} finally {
    movie?.abort();
    await world.close();
}
