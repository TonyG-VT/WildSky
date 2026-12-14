// Proof runner for Part 2 (way-in):
// - Plays ?fresh=1&part=way-in end-to-end on WebGPU high and WebGL2 low (real controls).
// - Captures 1920x1080 PNGs per beat in engine-tests/staging/parts/way-in/ (no survey marks, no faces).
// - Records a 30 fps film with real synced game audio (way-in.mp4) passing shake.py.
//
// Usage (always through heavy-slot.zsh with Node v22 and AW_TEST_PORTS=5628-5631):
//   node engine-tests/staging/parts/way-in/prove.mjs --mode bot --tier high
//   node engine-tests/staging/parts/way-in/prove.mjs --mode bot --tier low-webgl2
//   node engine-tests/staging/parts/way-in/prove.mjs --mode pictures
//   node engine-tests/staging/parts/way-in/prove.mjs --mode film
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtPage } from '../../../../test/browser/built-page.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../..');
const SFX_DIR = join(REPO, 'audio/game/sfx');
const SFX_INDEX = JSON.parse(readFileSync(join(SFX_DIR, 'index.json'), 'utf8')).pools;

function parseArgs(argv) {
    const out = { mode: 'bot', tier: 'high' };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--mode') out.mode = argv[++i];
        else if (argv[i] === '--tier') out.tier = argv[++i];
    }
    return out;
}

function queryForTier(tier) {
    if (tier === 'low-webgl2') return '?fresh=1&part=way-in&still=1&graphics=webgl2&tier=low&seed=41';
    if (tier === 'low') return '?fresh=1&part=way-in&still=1&tier=low&seed=41';
    return '?fresh=1&part=way-in&still=1&tier=high&seed=41';
}

function createMovieWriter(stem, fps) {
    const picPath = stem + '-picture.mp4';
    rmSync(picPath, { force: true });
    rmSync(stem + '.mp4', { force: true });
    const ff = spawn(
        '/opt/homebrew/bin/ffmpeg',
        [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
            '-vcodec',
            'mjpeg',
            '-i',
            'pipe:0',
            '-c:v',
            'libx264',
            '-preset',
            'slow',
            '-crf',
            '25',
            '-pix_fmt',
            'yuv420p',
            picPath,
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const done = once(ff, 'exit');
    ff.stdin.on('error', () => {});

    return {
        async frame(jpeg) {
            if (!ff.stdin.write(jpeg)) await once(ff.stdin, 'drain');
        },
        async finish(events, zeroMs, durationSec) {
            ff.stdin.end();
            const [code] = await done;
            if (code) throw new Error(`ffmpeg picture exited ${code}`);

            // Resolve real shipped OGG files for every logged game sound cue + ambient beds + very faint Theme 4.
            const townBed = join(SFX_DIR, SFX_INDEX['town-morning-loop'][0].f);
            const millBed = join(SFX_DIR, SFX_INDEX['windmill-wobble-distant-loop'][0].f);
            const themeDay = join(REPO, 'library/aw-sound-music-haven-day/theme-4.ogg');
            const inputs = [
                '-i',
                picPath,
                '-stream_loop',
                '-1',
                '-i',
                townBed,
                '-stream_loop',
                '-1',
                '-i',
                millBed,
                '-stream_loop',
                '-1',
                '-i',
                themeDay,
            ];
            const poolCounter = new Map();
            const fileToIdx = new Map();

            const resolved = [];
            for (const ev of events) {
                const pool = SFX_INDEX[ev.url];
                if (!pool || !pool.length) continue;
                const k = poolCounter.get(ev.url) ?? 0;
                poolCounter.set(ev.url, k + 1);
                const file = join(SFX_DIR, pool[k % pool.length].f);
                if (!existsSync(file)) continue;
                let idx = fileToIdx.get(file);
                if (idx === undefined) {
                    idx = 4 + fileToIdx.size;
                    fileToIdx.set(file, idx);
                    inputs.push('-i', file);
                }
                const delayMs = Math.max(0, Math.round(ev.at - zeroMs));
                const gain = Math.min(0.85, Math.max(0.08, Number(ev.gain) || 0.25));
                resolved.push({ idx, delayMs, gain });
            }

            const filterLines = [
                `[1:a]atrim=0:${durationSec.toFixed(2)},volume=0.22[bed1]`,
                `[2:a]atrim=0:${durationSec.toFixed(2)},volume=0.07[bed2]`,
                `[3:a]atrim=0:${durationSec.toFixed(2)},volume=0.055[music]`,
            ];
            const mixTags = ['[bed1]', '[bed2]', '[music]'];
            resolved.forEach((s, i) => {
                const tag = `[s${i}]`;
                filterLines.push(`[${s.idx}:a]volume=${s.gain.toFixed(3)},adelay=${s.delayMs}:all=1${tag}`);
                mixTags.push(tag);
            });
            filterLines.push(
                `${mixTags.join('')}amix=inputs=${mixTags.length}:duration=first:normalize=0,alimiter=limit=0.90[mix]`,
            );
            const mixFile = stem + '-mix.txt';
            writeFileSync(mixFile, filterLines.join(';\n'));
            execFileSync('/opt/homebrew/bin/ffmpeg', [
                '-hide_banner',
                '-loglevel',
                'error',
                '-y',
                ...inputs,
                '-/filter_complex',
                mixFile,
                '-map',
                '0:v',
                '-map',
                '[mix]',
                '-t',
                durationSec.toFixed(3),
                '-c:v',
                'copy',
                '-c:a',
                'aac',
                '-b:a',
                '160k',
                '-movflags',
                '+faststart',
                stem + '.mp4',
            ]);
            rmSync(picPath, { force: true });
            rmSync(mixFile, { force: true });
        },
        abort() {
            ff.stdin.end();
            ff.kill();
        },
    };
}

async function runBot(tier) {
    const site = await builtPage({ browser: 'chromium', viewport: { width: 1280, height: 720 } });
    const issues = [];
    site.context.on('console', (msg) => {
        if (['warning', 'error'].includes(msg.type())) issues.push(`${msg.type()}: ${msg.text()}`);
    });
    site.context.on('requestfailed', (req) => issues.push(`${req.url()} ${req.failure()?.errorText}`));
    site.context.on('response', (res) => {
        if (res.status() >= 400) issues.push(`${res.status()} ${res.url()}`);
    });
    try {
        const page = await site.open(queryForTier(tier));
        const read = (fn) => page.evaluate(fn);
        const step = async (ms) => {
            let rem = ms;
            while (rem > 0) {
                const dt = Math.min(100, rem);
                await page.evaluate((n) => window.__game.advance(n), dt);
                rem -= dt;
            }
        };
        const dev = await read(() => window.__game.device());
        if (tier === 'low-webgl2') {
            assert.equal(dev.type, 'webgl2', `expected webgl2, got ${dev.type}`);
            assert.equal(dev.isWebGPU, false, 'expected WebGL2 fallback');
        } else {
            assert.equal(dev.isWebGPU, true, 'expected WebGPU');
        }

        const startState = await read(() => window.__game.wayIn.state());
        assert.equal(startState.active, true);
        assert.equal(startState.stage?.gearlingsVisible, 0, 'must arrive with 0 Gearlings');
        assert.equal(startState.nextPlace?.id, 'town');
        assert.ok(startState.spoken.some((s) => s.scriptId === '2.01'), '2.01 must play at gate');
        await step(500);

        // Walk west down pier to trigger gap warning (2.02 -> 2.03 -> 2.04).
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 65; i++) {
                await step(100);
                const x = await read(() => window.__game.morning.read().position[0]);
                if (x <= 22.8) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        await step(12_000);
        let wi = await read(() => window.__game.wayIn.state());
        assert.equal(wi.ropeClosed, true, 'boarding rope must close');
        for (const id of ['2.02', '2.03', '2.04']) {
            assert.ok(wi.spoken.some((s) => s.scriptId === id), `expected ${id}`);
        }

        // Standing walk into the 1.40 m gap -> fall rescue within 2 s + Tassel 2.05a.
        await page.evaluate(() => window.__game.morning.place([21.3, 0, 13], -90));
        await step(300);
        const fallsBefore = (await read(() => window.__game.wayIn.state())).save.fallCount;
        let rescued = false;
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 40; i++) {
                await step(100);
                if ((await read(() => window.__game.wayIn.state())).save.fallCount > fallsBefore) {
                    rescued = true;
                    break;
                }
            }
        } finally {
            await page.keyboard.up('w');
        }
        assert.ok(rescued, 'must catch fall in gap');
        await step(2500);

        // Running jump across gap, climb 3 crates with E, slide down bank to Rafi.
        await page.evaluate(() => window.__game.morning.place([27.5, 1.027, 12.7], -88.5));
        await step(150);
        let jumped = false;
        let climbed = 0;
        await page.keyboard.down('Shift');
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 240; i++) {
                const snap = await read(() => {
                    const g = window.__game;
                    const m = g.morning.read().movement.child;
                    return {
                        x: m.position[0],
                        mode: m.mode,
                        mantle: !!document.querySelector('.morning-key[data-for="mantle"]:not([hidden]), .morning-action[data-act="mantle"]:not([hidden])'),
                        rafiMet: g.wayIn.state().save.rafiMet,
                    };
                });
                if (snap.rafiMet) break;
                if (snap.x <= 21.45 && snap.x >= 20.5 && !jumped) {
                    await page.keyboard.press('Space');
                    jumped = true;
                }
                if (snap.mode === 'ground' && snap.mantle) {
                    await page.keyboard.press('e');
                    climbed++;
                }
                await step(75);
            }
        } finally {
            await page.keyboard.up('w');
            await page.keyboard.up('Shift');
        }
        assert.ok(jumped && climbed >= 3, `expected jump and >=3 climbs, got jumped=${jumped} climbed=${climbed}`);

        // Wait for Rafi 2.09 -> 2.13 and reply cards.
        for (let i = 0; i < 120; i++) {
            await step(250);
            if (await read(() => window.__game.wayIn.state().repliesOpen)) break;
        }
        assert.equal(await read(() => window.__game.wayIn.state().repliesOpen), true, 'replies must open');

        // Preview then commit 'help' (2.14 -> 2.17 -> 2.20).
        const helpBtn = page.locator('.aw-wayin-reply[data-choice="help"]');
        await helpBtn.click();
        await step(250);
        assert.equal(await helpBtn.getAttribute('data-armed'), 'true');
        await helpBtn.click();

        for (let i = 0; i < 100; i++) {
            await step(250);
            if ((await read(() => window.__game.run.state().current)) === 'town') break;
        }
        assert.equal(await read(() => window.__game.run.state().current), 'town', 'must hand over to town');
        const saved = await read(() => window.__game.save.read().sections['way-in']);
        assert.deepEqual(saved.bankReply, { status: 'answered', choice: 'help' });
        assert.equal(saved.rafiFinished, true);

        const errors = await read(() => [...window.__game.errors, ...(window.__game.problem() ? [window.__game.problem()] : [])]);
        assert.deepEqual([...site.pageErrors, ...site.missing, ...site.outside, ...errors], []);
        console.log(`PASS way-in bot [${tier}] (${dev.type}): jumped=${jumped}, climbed=${climbed}, falls=${saved.fallCount}, bankReply=${saved.bankReply.choice}, issues=${issues.length}`);
        await page.close();
    } finally {
        await site.close();
    }
}

async function capturePictures() {
    mkdirSync(HERE, { recursive: true });
    const site = await builtPage({ browser: 'chromium', viewport: { width: 1920, height: 1080 } });
    try {
        const page = await site.open(queryForTier('high'));
        const read = (fn) => page.evaluate(fn);
        const step = async (ms) => {
            let rem = ms;
            while (rem > 0) {
                const dt = Math.min(80, rem);
                await page.evaluate((n) => window.__game.advance(n), dt);
                rem -= dt;
            }
        };
        const shot = async (name) => {
            await page.evaluate(() => window.__game.waitFrames(4));
            const outPath = join(HERE, `${name}.png`);
            await page.screenshot({ path: outPath, animations: 'disabled' });
            console.log(`SHOT ${name}.png`);
        };
        const dragOrbit = async (dx, dy) => {
            await page.mouse.move(960, 540);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(960 + dx, 540 + dy, { steps: 8 });
            await page.mouse.up({ button: 'right' });
            await step(120);
        };

        // Beat 01: Dock gate, Captain Gale on moored ferry deck, 2.01 caption, zero Gearlings.
        await step(350);
        await dragOrbit(-65, 10);
        await shot('01-dock-gate-gale');

        // Beat 02: Gap approach, two broken planks caught in roots below the 1.40 m gap, 2.02/2.03 caption.
        await page.evaluate(() => window.__game.morning.place([21.65, 0, 13.0], -90));
        await step(6400); // Into Tassel's 2.03 ("Ooh! They're stuck down there, in the roots.")
        await dragOrbit(0, 185); // Tilt down to clearly show the two planks caught in roots below the gap!
        await shot('02-gap-planks-roots');

        // Beat 03: Deliberate fall into the gap -> rescued onto safe boards + golden thread helix + 2.05a caption.
        await page.evaluate(() => window.__game.morning.place([21.3, 0, 13.0], -90));
        await step(350);
        const beforeFall = await read(() => window.__game.wayIn.state().save.fallCount);
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 40; i++) {
                await step(50);
                if ((await read(() => window.__game.wayIn.state().save.fallCount)) > beforeFall) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        await step(180);
        await shot('03-fall-catch-tassel');

        // Beat 04: Return to moored ferry & Captain Gale -> bobbing patched balloon, boarding rope closed, 2.06 caption.
        await step(2500);
        await page.evaluate(() => window.__game.morning.place([27.7, 1.027, 13.35], 132));
        await step(350);
        await dragOrbit(0, -65); // Pitch slightly up to frame Captain Gale, closed rope, AND the bobbing patched balloon!
        await shot('04-return-ferry-gale');

        // Beat 05: Running jump clearing the 1.40 m dock gap.
        await step(6000);
        await page.evaluate(() => window.__game.morning.place([24.5, 0.2, 13.0], -90));
        await step(150);
        await page.keyboard.down('Shift');
        await page.keyboard.down('w');
        let jumped = false;
        try {
            for (let i = 0; i < 90; i++) {
                const m = await read(() => window.__game.morning.read().movement.child);
                if (m.position[0] <= 21.35 && !jumped) {
                    await page.keyboard.press('Space');
                    jumped = true;
                }
                if (jumped && m.position[0] <= 20.1) {
                    await shot('05-running-jump-gap');
                    break;
                }
                await step(33);
            }
        } finally {
            await page.keyboard.up('w');
            await page.keyboard.up('Shift');
        }
        // Let the boy land cleanly across the gap before Beat 06.
        await step(600);

        // Beat 06: Climbing the three crate steps (note: check arm rule).
        await page.evaluate(() => window.__game.morning.place([16.5, 0, 13.0], -90));
        await step(150);
        await page.keyboard.down('w');
        let climbed = 0;
        let shotCrate = false;
        try {
            for (let i = 0; i < 160; i++) {
                const snap = await read(() => {
                    const m = window.__game.morning.read().movement.child;
                    return {
                        x: m.position[0],
                        y: m.position[1],
                        mode: m.mode,
                        mantle: !!document.querySelector('.morning-key[data-for="mantle"]:not([hidden]), .morning-action[data-act="mantle"]:not([hidden])'),
                    };
                });
                if (snap.mode === 'ground' && snap.mantle) {
                    await page.keyboard.press('e');
                    climbed++;
                }
                if (!shotCrate && climbed >= 2 && snap.mode === 'mantle') {
                    await step(120);
                    await shot('06-crates-climb');
                    shotCrate = true;
                }
                if (snap.y >= 1.75 && snap.x <= 12.2) break;
                await step(50);
            }
        } finally {
            await page.keyboard.up('w');
        }
        if (!shotCrate) await shot('06-crates-climb');

        // Beat 07: Sliding down the grassy bank toward the path & signpost.
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 60; i++) {
                await step(60);
                const x = await read(() => window.__game.morning.read().position[0]);
                if (x <= 8.6) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        await shot('07-bank-slide');

        // Beat 08: Rafi runs up at the foot of the bank (2.09 / 2.11).
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 60; i++) {
                await step(60);
                if (await read(() => window.__game.wayIn.state().save.rafiMet)) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        await step(1800); // Let Rafi arrive right in front of the boy!
        await dragOrbit(-50, 10);
        await shot('08-rafi-run-up');

        // Beat 09: Three optional replies open with one armed/previewed (2.09-2.13 takes ~25.9 s).
        for (let i = 0; i < 180; i++) {
            await step(200);
            if (await read(() => window.__game.wayIn.state().repliesOpen)) break;
        }
        assert.equal(await read(() => window.__game.wayIn.state().repliesOpen), true, 'replies must open for Beat 09');
        await page.locator('.aw-wayin-reply[data-choice="help"]').click();
        await step(250);
        await shot('09-rafi-replies');

        // Beat 10: Commit reply -> Rafi answers (2.17) and runs ahead toward roost (2.20).
        await page.locator('.aw-wayin-reply[data-choice="help"]').click();
        for (let i = 0; i < 160; i++) {
            await step(120);
            if ((await read(() => window.__game.wayIn.state().stage?.rafiMode)) === 'leading-to-roost') break;
        }
        await step(850); // Into 2.20 as Rafi leads along the path toward the roost!
        await shot('10-rafi-lead-roost');

        // Beat 11: Solo windmill scaffold detour (3.06) in a fresh tab before bank talk.
        const page2 = await site.open(queryForTier('high'));
        const step2 = async (ms) => {
            let rem = ms;
            while (rem > 0) {
                const dt = Math.min(100, rem);
                await page2.evaluate((n) => window.__game.advance(n), dt);
                rem -= dt;
            }
        };
        // Wake audio with a harmless pointer click so the top-left muted-sound badge dismisses cleanly.
        await page2.mouse.click(960, 540);
        await step2(5000);
        await page2.evaluate(() => window.__game.morning.place([-95.0, 11.95, -47.2], 25));
        await step2(500);
        await page2.evaluate(() => window.__game.waitFrames(4));
        await page2.screenshot({ path: join(HERE, '11-mara-detour-306.png'), animations: 'disabled' });
        console.log('SHOT 11-mara-detour-306.png');

        await page2.close();
        await page.close();
    } finally {
        await site.close();
    }
}

async function recordFilm() {
    mkdirSync(HERE, { recursive: true });
    const fps = 30;
    const dtMs = 1000 / fps; // Exact 2 fixed 60 Hz ticks per frame -> zero stutter!
    const site = await builtPage({ browser: 'chromium', viewport: { width: 1280, height: 720 } });
    const movie = createMovieWriter(join(HERE, 'way-in'), fps);
    let frames = 0;
    const extraSounds = [];

    try {
        const page = await site.open(queryForTier('high'));
        const read = (fn) => page.evaluate(fn);
        // Wake audio with a neutral click before frame 1 so the top-left muted-sound badge is dismissed.
        await page.mouse.click(640, 360);
        await page.evaluate(() => window.__game.waitFrames(2));
        const zeroMs = await read(() => window.__game.now());

        async function filmStep(ms) {
            const count = Math.max(1, Math.round(ms / dtMs));
            for (let i = 0; i < count; i++) {
                if (frames++ % 180 === 0) {
                    const st = statfsSync(HERE);
                    assert.ok(st.bavail * st.bsize > 45e9, 'Disk below 45 GB safety floor');
                }
                await page.evaluate(async (n) => {
                    window.__game.advance(n);
                    await window.__game.waitFrames(2);
                }, dtMs);
                await movie.frame(await page.screenshot({ type: 'jpeg', quality: 88 }));
            }
        }

        // 1. Opening at dock.gate: hear Gale 2.01 (~5.5 s, finishing naturally as the boy walks down the pier).
        await filmStep(5500);

        // 2. Walk down pier & stairs onto boardwalk -> rope closes, gap warning 2.02 -> 2.03 -> 2.04 plays.
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 120; i++) {
                await filmStep(dtMs * 2);
                const x = await read(() => window.__game.morning.read().position[0]);
                if (x <= 21.55) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        // Pause at gap edge while Gale & Tassel finish ALL of 2.02 -> 2.03 -> 2.04 (~17.4 s).
        for (let i = 0; i < 380; i++) {
            await filmStep(dtMs * 2);
            const doneGap = await read(
                () =>
                    window.__game.wayIn.state().spoken.some((s) => s.scriptId === '2.04') &&
                    !window.__game.captions().playing,
            );
            if (doneGap) break;
        }
        await filmStep(700); // Clean quiet breath after 2.04 fades out.

        // 3. Deliberate standing walk into the 1.40 m gap -> caught by Tassel within 2 s (2.05a).
        const fallsBefore = await read(() => window.__game.wayIn.state().save.fallCount);
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 45; i++) {
                await filmStep(dtMs * 2);
                if ((await read(() => window.__game.wayIn.state().save.fallCount)) > fallsBefore) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        await filmStep(2450); // Show Tassel's golden thread helix, "Got you!" (1.74 s), and a clean 0.7 s breath.

        // 4. Back up a few steps on the spur for a running start, then sprint + jump across the 1.40 m gap!
        await page.keyboard.down('s');
        try {
            for (let i = 0; i < 55; i++) {
                await filmStep(dtMs * 2);
                const x = await read(() => window.__game.morning.read().position[0]);
                if (x >= 24.0) break;
            }
        } finally {
            await page.keyboard.up('s');
        }
        await filmStep(200);

        // Run west, jump across gap, climb all 3 crates with E, slide down the grassy bank to Rafi!
        let jumped = false;
        let climbed = 0;
        await page.keyboard.down('Shift');
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 240; i++) {
                const snap = await read(() => {
                    const g = window.__game;
                    const m = g.morning.read().movement.child;
                    return {
                        x: m.position[0],
                        mode: m.mode,
                        mantle: !!document.querySelector('.morning-key[data-for="mantle"]:not([hidden]), .morning-action[data-act="mantle"]:not([hidden])'),
                        rafiMet: g.wayIn.state().save.rafiMet,
                    };
                });
                if (snap.rafiMet) break;
                if (snap.x <= 21.4 && snap.x >= 20.5 && !jumped) {
                    await page.keyboard.press('Space');
                    jumped = true;
                }
                if (snap.mode === 'ground' && snap.mantle) {
                    await page.keyboard.press('e');
                    climbed++;
                }
                await filmStep(dtMs * 2);
            }
        } finally {
            await page.keyboard.up('w');
            await page.keyboard.up('Shift');
        }
        assert.ok(jumped && climbed >= 3, `film run: jumped=${jumped} climbed=${climbed}`);

        // 5. Watch Rafi run up and speak 2.09 -> 2.13 (~25.9 s) until the 3 optional replies open.
        for (let i = 0; i < 480; i++) {
            await filmStep(dtMs * 2);
            if (await read(() => window.__game.wayIn.state().repliesOpen)) break;
        }
        assert.equal(await read(() => window.__game.wayIn.state().repliesOpen), true, 'film run: replies must open');
        await filmStep(700);

        // 6. Preview "I'll help you look!" (1st tap -> 2.14), wait briefly, then commit (2nd tap -> 2.17 -> 2.20).
        extraSounds.push({ at: await read(() => window.__game.now()), url: 'screen-tap', gain: 0.35 });
        await page.locator('.aw-wayin-reply[data-choice="help"]').click();
        await filmStep(2100);

        extraSounds.push({ at: await read(() => window.__game.now()), url: 'screen-tap', gain: 0.35 });
        await page.locator('.aw-wayin-reply[data-choice="help"]').click();

        // 7. Film through Rafi's answer (2.17, 7.8 s), 2.20 lead-off (7.8 s), and handover to `town`!
        for (let i = 0; i < 360; i++) {
            await filmStep(dtMs * 2);
            if ((await read(() => window.__game.run.state().current)) === 'town') break;
        }
        assert.equal(await read(() => window.__game.run.state().current), 'town', 'film run: must hand over to town');
        await filmStep(600);

        const morningSounds = await read(() => window.__game.morning.read().sounds);
        const endMs = await read(() => window.__game.now());
        const durationSec = frames / fps;
        const errors = await read(() => [...window.__game.errors, ...(window.__game.problem() ? [window.__game.problem()] : [])]);
        assert.deepEqual([...site.pageErrors, ...site.missing, ...site.outside, ...errors], []);

        await movie.finish([...morningSounds, ...extraSounds], zeroMs, durationSec);
        console.log(
            `FILM way-in.mp4: ${frames} frames (${durationSec.toFixed(1)} s at ${fps} fps, game ${(
                (endMs - zeroMs) /
                1000
            ).toFixed(1)} s, ${morningSounds.length + extraSounds.length} audio cues)`,
        );
        await page.close();
    } catch (err) {
        movie.abort();
        throw err;
    } finally {
        await site.close();
    }
}

const args = parseArgs(process.argv.slice(2));
if (args.mode === 'bot') await runBot(args.tier);
else if (args.mode === 'pictures') await capturePictures();
else if (args.mode === 'film') await recordFilm();
else throw new Error(`Unknown mode: ${args.mode}`);
