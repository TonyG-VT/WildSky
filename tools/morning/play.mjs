// Self-check. Physical inputs only. The observer exposes no answer keys or movement commands.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, statfsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { builtPage } from '../../test/browser/built-page.ts';
import { movieWriter } from './record.mjs';

const [visit = 'mill-morning', style = 'alone', outArg, filmFlag] = process.argv.slice(2);
const out = resolve(outArg ?? 'local/morning-self-check');
mkdirSync(out, { recursive: true });
const film = filmFlag === 'film',
    real = filmFlag === 'real',
    fps = 48;
const world = await builtPage({ viewport: { width: film ? 864 : 960, height: film ? 540 : 600 } });
let movie = null,
    page;
const log = [],
    roundTimes = [],
    helps = new Set(),
    seenSlips = new Set(),
    observations = [];
const save = (suffix, obj) =>
    writeFileSync(join(out, visit + '-' + style + suffix + '.json'), JSON.stringify(obj, null, 2) + '\n');
try {
    page = await world.open('?place=' + visit + '&fresh=1&seed=41' + (real ? '' : '&still=1'));
    const read = () => page.evaluate(() => window.__game.morning.read());
    assert.equal(
        await page.evaluate(() => window.__game.place()),
        visit,
        JSON.stringify(await page.evaluate(() => window.__game.errors)),
    );
    assert.equal(await page.evaluate(() => window.__game.device().isWebGPU), true);
    await page.waitForTimeout(400);
    // The first gesture wakes the shared sound mixer in the audible runs.
    await page.mouse.click(15, 90);
    if (film) movie = movieWriter(join(out, visit), fps);
    let frames = 0;
    let reachedEnd = false;
    const startClock = await page.evaluate(() => window.__game.now());
    async function step(n) {
        if (real) {
            await page.waitForTimeout(n);
            return;
        }
        if (!film) {
            await page.evaluate((ms) => window.__game.advance(ms), n);
            return;
        }
        for (let i = 0; i < Math.max(1, Math.round((n * fps) / 1000)); i++) {
            if (frames++ % 240 === 0) {
                const disk = statfsSync(out);
                assert.ok(disk.bavail * disk.bsize > 10e9, 'Disk under 10 GB; stopped film');
            }
            await page.evaluate(async (ms) => {
                window.__game.advance(ms);
                await window.__game.waitFrames(2);
            }, 1000 / fps);
            await movie.frame(await page.screenshot({ type: 'jpeg', quality: 88, timeout: 12000 }));
        }
    }
    const click = async (id) => {
        const b = page.locator('[data-act="' + id + '"]');
        assert.equal(await b.count(), 1, 'Missing physical action ' + id);
        // At the end of a trip the camera eases onto the work. Wait for the actual
        // target to enter the frame before tapping it, as a child would.
        for (let wait = 0; !(await b.isVisible()) && wait < 24; wait++) await step(100);
        const box = await b.boundingBox();
        const viewport = page.viewportSize();
        assert.ok(
            box &&
                box.x >= -1 &&
                box.y >= -1 &&
                box.x + box.width <= viewport.width + 1 &&
                box.y + box.height <= viewport.height + 1,
            'Off-screen ' + id,
        );
        // Position input is the same as tapping an object in game, including travel and blocking UI.
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    if (film) await step(1000);
    let lastRound = '',
        startWall = performance.now(),
        atWall = startWall,
        atGame = startClock,
        guesses = [];
    const milestones = new Set();
    for (let turns = 0; turns < 1800; turns++) {
        const s = await read(),
            h = s.hands,
            r = s.state.round,
            p = r?.problem;
        const clock = await page.evaluate(() => window.__game.now());
        if (lastRound !== (r?.template ?? 'done')) {
            if (lastRound)
                roundTimes.push({
                    part: lastRound,
                    wallSeconds: (performance.now() - atWall) / 1000,
                    gameSeconds: (clock - atGame) / 1000,
                });
            lastRound = r?.template ?? 'done';
            atWall = performance.now();
            atGame = clock;
            guesses = [];
            assert.equal(s.state.help, 'world');
            if (real || film) await step(1000);
        }
        if (s.jump) {
            await click('jump');
            log.push({ action: 'jump', at: h.at });
            await step(150);
            continue;
        }
        if (s.trip || h.phase === 'show') {
            await step(film || real ? 240 : 200);
            continue;
        }
        if (h.phase === 'done') {
            if (film) await step(1100);
            if (visit === 'mill-morning') {
                assert.equal(s.bellCount, 7);
                assert.equal(s.state.bracesFitted, 3);
            }
            if (style === 'every' && visit === 'mill-morning')
                assert.equal(s.evidence.skills.ME1?.rows.length ?? 0, 0);
            if (style === 'help')
                assert.deepEqual([...helps], ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together']);
            if (!['help', 'alone', 'every', 'pan-light', 'pan-heavy'].includes(style))
                assert.ok(seenSlips.has(style), 'Expected slip missing ' + style);
            if (['pan-light', 'pan-heavy'].includes(style)) {
                const bad = observations.find((v) => !v.correct);
                assert.equal(bad?.world.down, style === 'pan-light' ? 'left' : 'right');
            }
            if (style === 'alone' && visit === 'mill-morning') assert.ok(log.some((a) => a.action === 'jump'));
            if (style === 'help' && visit === 'mill-morning') assert.ok(!log.some((a) => a.action === 'jump'));
            if (style === 'alone')
                for (const rec of Object.values(s.evidence.skills))
                    for (const row of rec.rows) {
                        assert.equal(row.highest, 'world');
                        assert.ok(row.firstResult.correct);
                    }
            const issues = await page.evaluate(() => window.__game.errors);
            assert.deepEqual([...issues, ...world.pageErrors, ...world.missing, ...world.outside], []);
            save(real ? '-realtime' : film ? '-film' : '-run', {
                label: 'self-check',
                visit,
                style,
                realTime: real,
                wallSeconds: (performance.now() - startWall) / 1000,
                roundTimes,
                helps: [...helps],
                seenSlips: [...seenSlips],
                observations,
                actions: log,
                evidence: s.evidence,
                sounds: s.sounds,
                frames,
            });
            if (movie) await movie.finish(s.sounds, startClock);
            movie = null;
            reachedEnd = true;
            console.log(
                'self-check',
                visit,
                style,
                'finished',
                log.length,
                'physical actions',
                roundTimes.length,
                'parts',
            );
            break;
        }
        if (h.phase === 'answer') {
            const result = h.last;
            result.slips.forEach((v) => seenSlips.add(v));
            observations.push({
                round: r.template,
                correct: result.correct,
                world: result.world,
                help: s.state.help,
            });
            if (!result.correct) {
                assert.equal(s.state.help, 'world');
                if (result.world.kind === 'pans') {
                    await step(400);
                    const tilted = await read();
                    assert.equal(Math.sign(tilted.tilt), result.world.down === 'left' ? 1 : -1);
                }
            }
            if (!milestones.has(r.template + result.correct)) {
                milestones.add(r.template + result.correct);
                if (style === 'alone' || !result.correct) {
                    await page.evaluate(() => window.__game.waitFrames(1));
                    await page.screenshot({
                        path: join(
                            out,
                            visit + '-' + style + '-' + r.template + (result.correct ? '' : '-slip') + '.jpg',
                        ),
                    });
                }
            }
            if (film || real) await step(650);
            if (r.template === 'brake' && result.correct)
                while ((await read()).bellCount < 7 || (await page.locator('[data-act=next]').isDisabled()))
                    await step(200);
            await click(result.correct ? 'next' : 'return');
            log.push({ round: r.template, action: result.correct ? 'next' : 'return' });
            await step(120);
            continue;
        }
        const ids = await page.locator('[data-act]').evaluateAll((els) => els.map((e) => e.dataset.act));
        let act;
        if (style === 'every' && ids.includes('skipRack')) act = 'skipRack';
        else if (ids.includes('watch')) act = 'watch';
        else if (style === 'help' && ids.includes('help')) {
            helps.add(s.state.help);
            act = 'help';
        } else if (p.mode === 'order') {
            if (ids.includes('releaseRack')) act = 'releaseRack';
            else if (ids.includes('rail')) act = 'rail';
            else if (ids.includes('back')) act = 'back';
            else {
                const bad = style === 'ends-not-lined-up' && r.template === 'rack-stone' && !h.failed;
                if (ids.includes('align') && !bad) act = 'align';
                else {
                    const sorted = p.pieces
                        .slice()
                        .sort((a, b) => (bad ? a.start + a.length - (b.start + b.length) : a.length - b.length));
                    act = sorted.find((v) => !h.order.includes(v.id)).id;
                }
            }
        } else if (p.mode === 'fit' || p.mode === 'stick') {
            if (h.at === 'rack') {
                if (h.hand?.kind === 'spare') act = 'hold';
                else if (style === 'every' && ids.includes('tryAll')) act = 'tryAll';
                else if (ids.includes('stick')) act = 'stick';
                else {
                    const wanted = p.end - p.bolt;
                    const sizes = style === 'every' ? [wanted - 1, wanted + 1, wanted] : [];
                    const length =
                        style === 'every'
                            ? (sizes[guesses.length] ?? wanted)
                            : r.template === 'pier' && !h.failed && style === 'too-short'
                              ? wanted - 1
                              : r.template === 'pier' && !h.failed && style === 'too-long'
                                ? wanted + 1
                                : wanted;
                    const piece = p.pieces.find((v) => v.length === length);
                    act = piece.id;
                    guesses.push(piece.id);
                }
            } else if (h.hand?.kind === 'stick') {
                const bad = style === 'stick-off-bolt' && r.template === 'mound' && !h.failed;
                if (!bad && h.start > p.bolt) act = 'startDown';
                else if (bad && h.start === p.bolt) act = 'startUp';
                else if (h.collar < p.end) act = 'collarUp';
                else act = 'takeMeasure';
            } else act = style === 'every' ? 'trial' : 'releaseFit';
        } else if (p.mode === 'gauge') {
            const amount = style === 'counted-the-start' && !h.failed ? 6 : p.inPlace + p.found;
            act = h.at !== 'brake' ? 'brake' : h.dial < amount ? 'inc' : h.dial > amount ? 'dec' : 'brake';
        } else {
            const sum = (e) => e.reduce((a, v) => a + (v === '?' ? 0 : v), 0),
                unknown = p.left.includes('?') ? p.left : p.right,
                other = unknown === p.left ? p.right : p.left;
            const goal = sum(other) - sum(unknown),
                bad = style === 'answer-comes-next' && r.template === 'five-is-two-plus' && !h.failed;
            const values = [1, 2, 3, 4, 5, 1, 2, 3],
                total = h.loads.reduce((a, i) => a + values[i], 0);
            const want = style === 'every' && !h.failed ? values.reduce((a, b) => a + b) : bad ? sum(other) : goal;
            const desired =
                !h.failed && r.template === 'match-five' && ['pan-light', 'pan-heavy'].includes(style)
                    ? goal + (style === 'pan-light' ? -1 : 1)
                    : want;
            if (h.hand?.kind === 'weight')
                act = h.at === 'scale' ? (p.mode === 'sack' ? 'sack' : 'pan') : 'toScale';
            else if (h.at === 'scale') act = total === desired ? 'releaseScale' : 'weightTrip';
            else {
                const candidates = values
                    .map((n, i) => ({ n, i }))
                    .filter((v) => !h.loads.includes(v.i) && v.n <= desired - total)
                    .sort((a, b) => b.n - a.n);
                act = 'weight-' + candidates[0].i;
            }
        }
        if (style === 'help' && s.state.help === 'together') helps.add('together');
        assert.ok(ids.includes(act), JSON.stringify({ act, ids, h, round: r.template }));
        log.push({ round: r.template, at: h.at, action: act, help: s.state.help });
        await click(act);
        await step(film || real ? (act === 'watch' ? 320 : 420) : 155);
        if (turns === 1799) throw new Error('Bot did not finish');
    }
    assert.ok(reachedEnd, 'The bot reached the end of the visit');
} finally {
    movie?.abort();
    await world.close();
}
