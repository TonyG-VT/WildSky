// Part 3 (town) proof runner:
// 1. Plays Part 3 from ?fresh=1&part=town to its end (roost) on BOTH tiers:
//    - WebGPU high (?fresh=1&part=town&still=1&tier=high)
//    - WebGL2 low  (?fresh=1&part=town&still=1&tier=low&graphics=webgl2)
// 2. Captures one 1920x1080 PNG per beat in engine-tests/staging/parts/town/ (no survey marks, no faces).
// 3. Records a continuous 30 fps film of Part 3 with sound (town.mp4) from start (way.bank-foot)
//    through hill exchange, Bea's scale ("Sit still!" -> silence pause -> tap "Who, me?" -> "No, not you..."),
//    Orin's clock tower ("Listen. There! Just a click..."), and arrival at Rafi's roost.
// Run via heavy-slot.zsh with AW_TEST_PORTS=5632-5635 after npm run build.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { builtPage } from '../../../../test/browser/built-page.ts';

const OUT = resolve('engine-tests/staging/parts/town');
mkdirSync(OUT, { recursive: true });

const WIDE = { width: 1920, height: 1080 };
const FILM_VIEW = { width: 1280, height: 720 };
const FPS = 30;
const mode = process.argv[2] ?? 'all'; // 'all' | 'bots' | 'stills' | 'glances' | 'film'
const framingReport = { high: {}, low: {} };

function checkDisk() {
    const d = statfsSync(OUT);
    const freeGb = (d.bavail * d.bsize) / 1e9;
    assert.ok(freeGb > 45, `Free disk ${freeGb.toFixed(1)} GB is below the 45 GB floor`);
}

function findTheme4() {
    const assetsDir = resolve('dist/assets');
    const found = readdirSync(assetsDir).find((f) => /^theme-4-.*\.ogg$/.test(f));
    if (found) return join(assetsDir, found);
    throw new Error('Missing theme-4-*.ogg in dist/assets');
}

function attachIssueWatchers(site) {
    const issues = [];
    site.context.on('console', (msg) => {
        if (['warning', 'error'].includes(msg.type())) issues.push(`${msg.type()}: ${msg.text()}`);
    });
    site.context.on('requestfailed', (req) => issues.push(`${req.url()} ${req.failure()?.errorText ?? ''}`));
    site.context.on('response', (res) => {
        if (res.status() >= 400) issues.push(`${res.status()} ${res.url()}`);
    });
    return issues;
}

async function assertClean(page, site, issues, label) {
    const errors = await page.evaluate(() => {
        const g = window.__game;
        return [...g.errors, ...(g.problem() ? [g.problem()] : [])];
    });
    assert.deepEqual([...issues, ...site.pageErrors, ...site.missing, ...site.outside, ...errors], [], `${label} errors`);
}

/** Plays Part 3 from ?fresh=1&part=town through all beats to roost on the requested tier. */
async function runTierBot(tier, graphics, stillMode) {
    // stillMode: 'none' | 'all' | 'glances'
    checkDisk();
    const site = await builtPage({ viewport: WIDE, touch: false });
    const issues = attachIssueWatchers(site);
    const query = `?fresh=1&part=town&still=1&tier=${tier}&seed=41${graphics === 'webgl2' ? '&graphics=webgl2' : ''}`;
    const page = await site.open(query);
    const advance = (ms) => page.evaluate((n) => window.__game.advance(n), ms);
    const shot = async (name, isGlance = false) => {
        if (stillMode === 'none') return;
        if (stillMode === 'glances' && !isGlance) return;
        await page.evaluate(() => window.__game.waitFrames(3));
        const suffix = tier === 'low' ? '-low' : '';
        await page.screenshot({ path: join(OUT, `${name}${suffix}.png`), animations: 'disabled' });
        console.log('still:', `${name}${suffix}.png`);
    };
    const recordGlance = async (beatKey, speaker) => {
        await page.evaluate(() => window.__game.waitFrames(3));
        const m = await page.evaluate((sp) => window.__game.town.measureFraming(sp), speaker);
        assert.ok(m, `${tier} ${beatKey}: missing framing measurement`);
        assert.equal(m.boy.inFrame, true, `${tier} ${beatKey}: boy not whole-body in frame (${JSON.stringify(m.boy)})`);
        assert.equal(
            m.boy.clearOfCaption,
            true,
            `${tier} ${beatKey}: boy overlaps caption (boyMaxY=${m.boy.maxY.toFixed(3)}, capTop=${m.captionTopNorm.toFixed(3)})`,
        );
        assert.equal(
            m.speaker.headShouldersInFrame,
            true,
            `${tier} ${beatKey}: speaker head & shoulders out of frame (${JSON.stringify(m.speaker.headShoulders)})`,
        );
        framingReport[tier][beatKey] = m;
        console.log(
            `framing [${tier}/${graphics}] ${beatKey} (${speaker}): boy=[${m.boy.minX.toFixed(3)}..${m.boy.maxX.toFixed(3)}, ${m.boy.minY.toFixed(3)}..${m.boy.maxY.toFixed(3)}] (${Math.round(m.boy.heightPx)}px, clearCap<${m.captionTopNorm.toFixed(3)}) | speaker=${Math.round(m.speaker.heightPx)}px (H&S=${Math.round(m.speaker.headShouldersHeightPx)}px, y=[${m.speaker.headShoulders.minY.toFixed(3)}..${m.speaker.headShoulders.maxY.toFixed(3)}]) | fov=${m.camera.fov.toFixed(1)}`,
        );
    };

    try {
        // Wake Web Audio with one neutral canvas tap (matching a player who clicked Start) so the muted icon hides.
        await page.mouse.click(WIDE.width / 2, WIDE.height / 2);
        const dev = await page.evaluate(() => window.__game.device());
        if (graphics === 'webgpu') {
            assert.equal(dev.isWebGPU, true, `${tier}/${graphics} expected WebGPU`);
        } else {
            assert.equal(dev.isWebGPU, false, `${tier}/${graphics} expected non-WebGPU`);
            assert.equal(dev.type, 'webgl2', `${tier}/${graphics} expected WebGL2`);
        }
        assert.equal(await page.evaluate(() => window.__game.run.state().current), 'town');
        assert.equal(await page.evaluate(() => window.__game.morning.read().nextPlace.id), 'roost');

        // Beat 1: Start at way.bank-foot with Rafi & Tassel 3.01.
        await advance(950);
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.01');
        await shot('beat-01-bank-tassel-301');

        // Wait for Rafi 3.02.
        for (let i = 0; i < 20; i++) {
            await advance(400);
            if ((await page.evaluate(() => window.__game.captions().line)) === 'town.3.02') break;
        }
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.02');
        await advance(600);
        await shot('beat-02-rafi-explains-302');

        // Step a few paces along the lane with Rafi before Mara calls down (matching real play & the film),
        // then wait for Mara 3.03 with camera glance framing the boy + windmill + unobstructed scaffold.
        await page.evaluate(() => {
            window.__game.morning.place([3.2, 0.02, 11.2], -125);
        });
        for (let i = 0; i < 40; i++) {
            await advance(400);
            if ((await page.evaluate(() => window.__game.captions().line)) === 'town.3.03') break;
        }
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.03');
        await advance(950); // Let look glance reach steady hold framing boy + Mara's scaffold.
        await recordGlance('beat-03-mara-scaffold-303', 'mara');
        await shot('beat-03-mara-scaffold-303', true);

        // Wait through 3.04 and 3.05.
        for (let i = 0; i < 60; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.hillExchangeDone)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().save.hillExchangeDone), true);

        // Beat 4: Solo scaffold detour (3.06) showing shut scaffold barrier, boy whole-body clear of grass & Mara calling down.
        await page.evaluate(() => {
            window.__game.morning.place([-97.0, 11.25, -47.8], 90);
            window.__game.advance(350);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.06');
        await advance(850);
        await recordGlance('beat-04-scaffold-solo-306', 'mara');
        await shot('beat-04-scaffold-solo-306', true);
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if ((await page.evaluate(() => window.__game.town.state().save.scaffoldSoloCount)) >= 1) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().save.scaffoldSoloCount), 1);

        // Beat 5: Orin at clock tower before-finds (3.07), framing clock & windmill.
        await page.evaluate(() => {
            window.__game.morning.place([-75.8, 0.05, 13.4], -125);
            window.__game.advance(350);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.07');
        await advance(950);
        await recordGlance('beat-05-orin-clock-307', 'orin');
        await shot('beat-05-orin-clock-307', true);
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.orin.alone)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().save.orin.alone), true);

        // Beat 6a & 6b: Bea at market scale (3.10a "Sit still!" -> "Who, me?" waiting button).
        await page.evaluate(() => {
            window.__game.morning.place([-64.2, 0.05, 6.7], 165);
            window.__game.advance(350);
        });
        for (let i = 0; i < 10; i++) {
            if ((await page.evaluate(() => window.__game.captions().line)) === 'town.3.10a') break;
            await advance(150);
        }
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.10a');
        await shot('beat-06a-bea-sit-still-310a');
        for (let i = 0; i < 12; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().beaPromptVisible)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().beaPromptVisible), true);
        await advance(250);
        await shot('beat-06b-bea-prompt-waiting');

        // Verify silence holds, walk away hides, return re-tips & re-shows!
        await advance(6000);
        assert.equal(await page.evaluate(() => window.__game.town.state().save.bea.aloneAnswered), false);
        await page.evaluate(() => {
            window.__game.morning.place([-48, 0.05, 12], 90);
            window.__game.advance(300);
        });
        assert.equal(await page.evaluate(() => window.__game.town.state().beaPromptVisible), false);
        await page.evaluate(() => {
            window.__game.morning.place([-64.2, 0.05, 6.7], 165);
            window.__game.advance(300);
        });
        for (let i = 0; i < 12; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().beaPromptVisible)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().beaPromptVisible), true);

        // Beat 7: Single tap "Who, me?" -> boy 3.10b -> Bea 3.10c.
        await page.locator('.aw-town-reply').click();
        for (let i = 0; i < 20; i++) {
            await advance(350);
            if ((await page.evaluate(() => window.__game.captions().line)) === 'town.3.10c') break;
        }
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.10c');
        await advance(500);
        await shot('beat-07-bea-reply-310c');
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.bea.aloneAnswered)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().save.bea.aloneAnswered), true);

        // Beat 8 & 9: Followers state (Orin 3.08 and Bea 3.11) with visible Gearlings.
        await page.evaluate(() => {
            window.__game.town.setContext({ followers: 3 });
            window.__game.morning.place([-76.2, 0.05, 12.6], -115);
            window.__game.advance(350);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.08');
        await advance(500);
        await shot('beat-08-orin-followers-308');
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.orin.followers)) break;
        }

        await page.evaluate(() => {
            window.__game.morning.place([-64.2, 0.05, 6.7], 165);
            window.__game.advance(350);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.11');
        await advance(500);
        await shot('beat-09-bea-followers-311');
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.bea.followers)) break;
        }

        // Beat 10a & 10b: Full-row calls supplied to Part 4 (Orin 3.09 and Bea 3.12).
        await page.evaluate(() => {
            window.__game.morning.place([-76.2, 0.05, 12.6], -115);
            void window.__game.town.triggerOrinAllHome();
            window.__game.advance(300);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.09');
        await advance(500);
        await shot('beat-10a-orin-all-home-309');
        for (let i = 0; i < 25; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.orin.after)) break;
        }

        await page.evaluate(() => {
            window.__game.morning.place([-64.2, 0.05, 6.7], 165);
            void window.__game.town.triggerBeaAllHome();
            window.__game.advance(300);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.12');
        await advance(500);
        await shot('beat-10b-bea-all-home-312');
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.bea.after)) break;
        }

        // Beat 11: Post-bell Mara uphill handoff supplied to Part 5 (3.13, scaffold open, sail pinned).
        await page.evaluate(() => {
            window.__game.morning.place([-97.0, 11.25, -47.8], 90);
            void window.__game.town.triggerMaraAfterBell();
            window.__game.advance(350);
        });
        assert.equal(await page.evaluate(() => window.__game.captions().line), 'town.3.13');
        await advance(850);
        await recordGlance('beat-11-mara-after-bell-313', 'mara');
        await shot('beat-11-mara-after-bell-313', true);
        for (let i = 0; i < 30; i++) {
            await advance(500);
            if (await page.evaluate(() => window.__game.town.state().save.scaffoldAfterDone)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().stage.maraPinned), true);
        assert.equal(await page.evaluate(() => window.__game.town.state().scaffoldShut), false);

        // Beat 12: Approach roost.front on foot and finish Part 3 cleanly into roost!
        await page.evaluate(() => {
            window.__game.town.setContext({ allHome: false, followers: 0 });
            window.__game.morning.place([-5.0, 0.05, 4.4], 116);
            window.__game.advance(250);
        });
        await page.keyboard.down('w');
        try {
            await advance(450);
        } finally {
            await page.keyboard.up('w');
        }
        await shot('beat-12-roost-approach');
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 40; i++) {
                await advance(150);
                if ((await page.evaluate(() => window.__game.run.state().current)) !== 'town') break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        assert.equal(await page.evaluate(() => window.__game.run.state().current), 'roost');
        await assertClean(page, site, issues, `bot-${tier}-${graphics}`);
        console.log(`PASS bot ${tier} (${graphics}): all beats + roost arrival clean`);
    } finally {
        await site.close();
    }
}

/**
 * Records a smooth, continuous 30 fps film of Part 3 with sound:
 * Start at way.bank-foot -> hill exchange (3.01-3.05, Mara scaffold glance) -> walk through town
 * -> Bea's scale (3.10a "Sit still!" -> waiting silence pause -> tap "Who, me?" -> 3.10b/c)
 * -> walk to Orin's clock tower (3.07 clock click + glance) -> walk back to Rafi's roost (finish).
 */
async function recordTownFilm() {
    checkDisk();
    const stem = join(OUT, 'town');
    const picFile = `${stem}-picture.mp4`;
    const mixFile = `${stem}-mix.txt`;
    const finalFile = `${stem}.mp4`;
    for (const f of [picFile, mixFile, finalFile]) {
        if (existsSync(f)) rmSync(f);
    }

    const site = await builtPage({ viewport: FILM_VIEW, touch: false });
    const issues = attachIssueWatchers(site);
    const page = await site.open('?fresh=1&part=town&still=1&tier=high&seed=41');
    // Wake Web Audio cleanly (matching a real player who clicked Start) so the muted icon stays off screen.
    await page.mouse.click(FILM_VIEW.width / 2, FILM_VIEW.height / 2);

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
            String(FPS),
            '-vcodec',
            'mjpeg',
            '-i',
            'pipe:0',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            picFile,
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const ffDone = once(ff, 'exit');
    ff.stdin.on('error', () => {});

    let frameCount = 0;
    const dtMs = 1000 / FPS;

    async function captureFrames(ms) {
        const n = Math.max(1, Math.round((ms * FPS) / 1000));
        for (let i = 0; i < n; i++) {
            if (frameCount++ % 300 === 0) checkDisk();
            await page.evaluate(async (step) => {
                window.__game.advance(step);
                await window.__game.waitFrames(2);
            }, dtMs);
            const buf = await page.screenshot({ type: 'jpeg', quality: 88 });
            if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
        }
    }

    /**
     * Smooth two-phase navigation (turn cleanly in one continuous sweep while standing, settle briefly,
     * then walk straight with a wide deadband so A/D never micro-toggles mid-stride). Keeps camera shake well below bar.
     */
    async function walkTo(tx, tz, { tol = 1.4, run = false, maxSec = 45, stopOnLine = null } = {}) {
        const maxFrames = Math.round(maxSec * FPS);
        let turning = null;
        let walking = false;
        let running = false;
        let mode = 'check'; // 'check' | 'turn' | 'settle' | 'walk'
        let settleFrames = 0;
        const releaseAll = async () => {
            if (turning) { await page.keyboard.up(turning); turning = null; }
            if (running) { await page.keyboard.up('Shift'); running = false; }
            if (walking) { await page.keyboard.up('w'); walking = false; }
        };
        try {
            for (let i = 0; i < maxFrames; i++) {
                const { pos, facing, current, line } = await page.evaluate(() => {
                    const current = window.__game.run.state().current;
                    const m = window.__game.morning.read()?.movement?.child;
                    return {
                        pos: m?.position ?? null,
                        facing: m?.facing ?? 0,
                        current,
                        line: window.__game.captions().line,
                    };
                });
                if (current !== 'town' || !pos) break;
                if (stopOnLine && line === stopOnLine) break;
                const dx = tx - pos[0];
                const dz = tz - pos[2];
                const dist = Math.hypot(dx, dz);
                if (dist <= tol) break;

                const desired = (Math.atan2(dx, dz) * 180) / Math.PI;
                let diff = ((desired - facing + 540) % 360) - 180;
                if (diff < -180) diff += 360;

                if (mode === 'check') {
                    if (Math.abs(diff) > 12) {
                        mode = 'turn';
                    } else {
                        mode = 'walk';
                    }
                }
                if (mode === 'turn') {
                    if (walking) { await page.keyboard.up('w'); walking = false; }
                    if (running) { await page.keyboard.up('Shift'); running = false; }
                    if (Math.abs(diff) <= 3.5) {
                        if (turning) { await page.keyboard.up(turning); turning = null; }
                        mode = 'settle';
                        settleFrames = 8;
                    } else {
                        const want = diff > 0 ? 'a' : 'd';
                        if (turning !== want) {
                            if (turning) await page.keyboard.up(turning);
                            await page.keyboard.down(want);
                            turning = want;
                        }
                    }
                } else if (mode === 'settle') {
                    if (--settleFrames <= 0) mode = 'walk';
                } else {
                    // Walking straight: only re-enter turn mode if drift exceeds 18 deg.
                    if (Math.abs(diff) > 18) {
                        await releaseAll();
                        mode = 'turn';
                    } else {
                        const wantRun = run && dist > 8 && Math.abs(diff) < 10;
                        if (wantRun !== running) {
                            if (wantRun) await page.keyboard.down('Shift');
                            else await page.keyboard.up('Shift');
                            running = wantRun;
                        }
                        if (!walking) {
                            await page.keyboard.down('w');
                            walking = true;
                        }
                    }
                }
                await captureFrames(dtMs);
            }
        } finally {
            await releaseAll();
        }
    }

    const zeroMs = await page.evaluate(() => window.__game.now());
    try {
        // 1. Opening at way.bank-foot: step calmly into town lane while listening to full 3.01 -> 3.05 (with Mara scaffold glance).
        await captureFrames(1200);
        await walkTo(3.2, 11.2, { tol: 0.9, run: false, maxSec: 6 });
        // Stand calmly facing town & windmill as Rafi & Mara finish 3.02 -> 3.05 cleanly.
        for (let i = 0; i < 80; i++) {
            await captureFrames(600);
            if (await page.evaluate(() => window.__game.town.state().save.hillExchangeDone)) break;
        }
        await captureFrames(600);

        // 2. Walk calmly around the south gate & along the open town lane (through gate.west) to Bea's market scale!
        const toBea = [
            [2.0, 20.5, false, 1.5],
            [-6.0, 20.5, false, 1.5],
            [-8.0, 6.8, false, 1.4],
            [-24.0, 7.8, false, 1.5],
            [-38.3, 9.5, false, 1.6],
            [-52.0, 9.5, false, 1.6],
            [-64.0, 9.5, false, 1.6],
            [-64.0, 6.0, false, 1.2],
        ];
        for (const [wx, wz, run, tol] of toBea) {
            await walkTo(wx, wz, { tol, run, maxSec: 40 });
        }

        // Wait for Bea 3.10a ("Sit still!") and the "Who, me?" button.
        for (let i = 0; i < 20; i++) {
            await captureFrames(300);
            if (await page.evaluate(() => window.__game.town.state().beaPromptVisible)) break;
        }
        assert.equal(await page.evaluate(() => window.__game.town.state().beaPromptVisible), true, 'Bea prompt never appeared in film');

        // Hold 1.8 s showing silence waits calmly with "Who, me?" on screen, then tap once!
        await captureFrames(1800);
        await page.locator('.aw-town-reply').click();

        // Capture boy's "Who, me?" (3.10b) and Bea's "No, not you... The scale." (3.10c).
        for (let i = 0; i < 35; i++) {
            await captureFrames(400);
            if (await page.evaluate(() => window.__game.town.state().save.bea.aloneAnswered)) break;
        }
        await captureFrames(600);

        // 3. Walk across the square to Orin at the clock tower, stopping as soon as 3.07 starts so the glance stays smooth!
        await walkTo(-68.0, 10.8, { tol: 1.5, run: false, maxSec: 15, stopOnLine: 'town.3.07' });
        if (!(await page.evaluate(() => window.__game.town.state().save.orin.alone))) {
            await walkTo(-76.5, 11.2, { tol: 1.2, run: false, maxSec: 18, stopOnLine: 'town.3.07' });
        }
        for (let i = 0; i < 35; i++) {
            await captureFrames(400);
            if (await page.evaluate(() => window.__game.town.state().save.orin.alone)) break;
        }
        await captureFrames(700);

        // 4. Walk calmly back along the sunny town avenue to Rafi's roost (finishing Part 3 cleanly into roost!).
        const toRoost = [
            [-64.0, 10.8, false, 1.6],
            [-48.0, 9.5, false, 1.6],
            [-38.3, 9.5, false, 1.6],
            [-24.0, 7.8, false, 1.5],
            [-8.0, 6.8, false, 1.4],
            [-4.8, 3.8, false, 1.4],
            [0.0, 1.8, false, 1.5],
        ];
        for (const [wx, wz, run, tol] of toRoost) {
            await walkTo(wx, wz, { tol, run, maxSec: 40 });
            if ((await page.evaluate(() => window.__game.run.state().current)) !== 'town') break;
        }
        // Hold 1.2 s at arrival / transition to roost.
        await captureFrames(1200);
        assert.equal(await page.evaluate(() => window.__game.run.state().current), 'roost', 'Film did not arrive at roost');

        const cueEvents = await page.evaluate(() => window.__game.cues.report().played);
        const endMs = await page.evaluate(() => window.__game.now());
        await assertClean(page, site, issues, 'film');

        ff.stdin.end();
        const [code] = await ffDone;
        assert.equal(code, 0, `ffmpeg picture encode failed (${code})`);

        // Mix authentic built game sound: Theme 4 daytime music + town morning loop + distant mill wobble + all logged SFX cues!
        const durationSec = Math.max(1, (endMs - zeroMs) / 1000);
        const theme4 = findTheme4();
        const townLoop = resolve('audio/game/sfx/town-morning-loop/03-town-t2.ogg');
        const millLoop = resolve('audio/game/sfx/windmill-wobble-distant-loop/03-town-t4.ogg');

        const sfxEvents = cueEvents
            .filter((ev) => ev.file && ev.at >= zeroMs - 50 && ev.at <= endMs + 200)
            .map((ev) => ({ ...ev, path: resolve('audio/game/sfx', ev.file) }))
            .filter((ev) => existsSync(ev.path));

        const uniqueSfxPaths = [...new Set(sfxEvents.map((e) => e.path))];
        const inputs = [
            '-i', picFile,
            '-stream_loop', '-1', '-i', theme4,
            '-stream_loop', '-1', '-i', townLoop,
            '-stream_loop', '-1', '-i', millLoop,
            ...uniqueSfxPaths.flatMap((p) => ['-i', p]),
        ];

        const filters = [
            `[1:a]atrim=0:${durationSec.toFixed(3)},volume=0.08,afade=t=in:d=1.2,afade=t=out:st=${Math.max(0, durationSec - 1.5).toFixed(3)}:d=1.5[bg_music]`,
            `[2:a]atrim=0:${durationSec.toFixed(3)},volume=0.14[bg_town]`,
            `[3:a]atrim=0:${durationSec.toFixed(3)},volume=0.06[bg_mill]`,
        ];
        const mixInputs = ['[bg_music]', '[bg_town]', '[bg_mill]'];
        sfxEvents.forEach((ev, idx) => {
            const inputIndex = 4 + uniqueSfxPaths.indexOf(ev.path);
            const delayMs = Math.max(0, Math.round(ev.at - zeroMs));
            const vol = Math.min(1.0, Math.max(0.05, Number(ev.gain || 0.35))).toFixed(3);
            filters.push(`[${inputIndex}:a]volume=${vol},adelay=${delayMs}:all=1[s${idx}]`);
            mixInputs.push(`[s${idx}]`);
        });
        filters.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:normalize=0,alimiter=limit=0.92,apad=pad_dur=0.2[mix]`);
        writeFileSync(mixFile, filters.join(';\n'));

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
            '-shortest',
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            finalFile,
        ]);

        // Clean up intermediate picture/mix files to keep disk lean.
        rmSync(picFile, { force: true });
        rmSync(mixFile, { force: true });

        console.log(
            `PASS film ${finalFile}: ${frameCount} frames (${durationSec.toFixed(1)}s game time, ${sfxEvents.length} SFX cues + Theme 4 + town & mill loops)`,
        );
    } finally {
        await site.close();
    }
}

if (mode === 'all' || mode === 'bots' || mode === 'stills' || mode === 'glances') {
    const highMode = mode === 'bots' ? 'none' : mode === 'glances' ? 'glances' : 'all';
    await runTierBot('high', 'webgpu', highMode);
}
if (mode === 'all' || mode === 'bots' || mode === 'glances') {
    const lowMode = mode === 'bots' ? 'none' : 'glances';
    await runTierBot('low', 'webgl2', lowMode);
}
if (Object.keys(framingReport.high).length || Object.keys(framingReport.low).length) {
    writeFileSync(join(OUT, 'framing-report.json'), JSON.stringify(framingReport, null, 2) + '\n');
    console.log('wrote framing-report.json');
}
if (mode === 'all' || mode === 'film') {
    await recordTownFilm();
}
console.log('ALL TOWN CAPTURE CHECKS PASSED');
