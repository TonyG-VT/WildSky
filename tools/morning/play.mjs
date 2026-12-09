// self-check: movies and bots share the same screen player as the repository gate.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { mkdirSync, statfsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { builtPage } from '../../test/browser/built-page.ts';
import { movieWriter } from './record.mjs';
import { screenPlayer } from './screen-player.mjs';
const [visit = 'mill-morning', style = 'alone', dir = 'local/morning-self-check', mode] = process.argv.slice(2);
const out = resolve(dir);
mkdirSync(out, { recursive: true });
const film = mode === 'film',
    real = mode === 'real',
    fps = 48,
    world = await builtPage({ viewport: { width: film ? 864 : 1024, height: film ? 540 : 768 }, touch: true });
let movie;
try {
    const page = await world.open('?place=' + visit + '&fresh=1&seed=41' + (real ? '' : '&still=1'));
    await page.waitForTimeout(450);
    await page.mouse.click(12, 110);
    if (film) movie = movieWriter(join(out, visit), fps);
    let frames = 0;
    const zero = await page.evaluate(() => window.__game.now());
    async function step(ms) {
        if (real) {
            await page.waitForTimeout(ms);
            return;
        }
        if (!film) {
            await page.evaluate((n) => window.__game.advance(n), ms);
            return;
        }
        for (let i = 0; i < Math.max(1, Math.round((ms * fps) / 1000)); i++) {
            if (frames++ % 240 === 0) {
                const d = statfsSync(out);
                assert.ok(d.bavail * d.bsize > 10e9, 'Disk under 10 GB');
            }
            await page.evaluate(async (n) => {
                window.__game.advance(n);
                await window.__game.waitFrames(2);
            }, 1000 / fps);
            await movie.frame(await page.screenshot({ type: 'jpeg', quality: 87 }));
        }
    }
    const observations = [];
    const bot = screenPlayer(
        page,
        step,
        async (name) => {
            const pic = await page.evaluate(() => window.__game.morning.read().picture);
            const line = await page.locator('.morning-caption').innerText();
            observations.push({ name, line, ...pic });
            if (!film) {
                await page.evaluate(() => window.__game.waitFrames(2));
                await page.screenshot({
                    path: join(out, visit + '-' + style + '-' + name + '-' + observations.length + '.jpg'),
                });
            }
            assert.ok(pic.clear);
            assert.ok(
                pic.weightGaps.every((gap) => gap < 0.012),
                'A stack left its support',
            );
            assert.ok(pic.sackClear, 'The covered sack overlaps the known stack');
            assert.ok(pic.minHeight > 0.21, 'Child silhouette shrank along the route');
            assert.ok(
                pic.minBoneMargin > 0.025,
                'Animated head or carrying hand left the frame: ' + pic.minBoneMargin,
            );
            const screen = await page.screenshot({ type: 'png' });
            const channels = (
                await sharp(screen).extract({ left: 260, top: 140, width: 300, height: 220 }).stats()
            ).channels;
            assert.ok(
                channels.some((c) => c.stdev > 12),
                'Visible world required in the frame',
            );
            assert.ok(
                Math.abs(pic.feet.y - pic.head.y) > page.viewportSize().height * 0.21,
                'Child and hand readable ' + JSON.stringify(pic),
            );
            if (name === 'brake') assert.equal(pic.lamps, line.includes('caught') ? 6 : 7);
            console.log('self-check', name, line);
        },
        real,
    );
    if (film) await step(500);
    const { log, times } = visit === 'mill-morning' ? await bot.mill(style) : await bot.bea(style);
    assert.equal(await page.locator('.morning-ui').getAttribute('data-phase'), 'done');
    const result = await page.evaluate(() => window.__game.morning.read());
    if (visit === 'mill-morning') {
        assert.equal(result.bellCount, 7);
        if (style === 'alone') {
            assert.ok(log.includes('jump'));
            assert.ok(result.crossed > 0, 'Physical landing across the gap');
        }
    } else {
        const show = observations.slice(0, 3);
        assert.ok(show[0].tilt > show[1].tilt && show[1].tilt > show[2].tilt);
        assert.ok(Math.abs(show[2].tilt) < 1);
    }
    for (const skill of Object.values(result.evidence.skills))
        for (const row of skill.rows) {
            if (style === 'alone') {
                assert.equal(row.highest, 'world');
                assert.equal(row.firstResult.correct, true);
            }
            if (style === 'every' && visit === 'bea-weights') assert.ok(row.credit <= 8);
        }
    if (visit === 'mill-morning' && style === 'every')
        assert.ok(
            !(result.evidence.skills.ME1?.rows ?? []).some((r) =>
                ['stone-pier', 'spring-mound', 'under-flume'].includes(r.context),
            ),
        );
    assert.deepEqual(
        [
            ...world.pageErrors,
            ...world.outside,
            ...world.missing,
            ...(await page.evaluate(() => window.__game.errors)),
        ],
        [],
    );
    if (movie) {
        await step(400);
        await movie.finish(result.sounds, zero);
        movie = null;
    }
    writeFileSync(
        join(out, visit + '-' + style + '-' + (mode ?? 'play') + '.json'),
        JSON.stringify(
            {
                label: 'self-check',
                log,
                times,
                observations,
                frames,
                crossings: result.crossed,
                framing: result.picture,
                evidence: result.evidence,
            },
            null,
            2,
        ),
    );
    console.log('self-check finished', visit, style, log.length, 'actions');
} finally {
    movie?.abort();
    await world.close();
}
