// Proof runner for Part 5 (bakery-1 — Plum's bakery):
//   node --disable-warning=ExperimentalWarning engine-tests/staging/parts/bakery-1/proof.mjs bot
//   node --disable-warning=ExperimentalWarning engine-tests/staging/parts/bakery-1/proof.mjs stills
//   node --disable-warning=ExperimentalWarning engine-tests/staging/parts/bakery-1/proof.mjs film
// Respects AW_TEST_PORTS (5636-5639). Always runs headless Chromium with zero visible windows.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtPage } from '../../../../test/browser/built-page.ts';
import { screenPlayer } from '../../../../tools/morning/screen-player.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(HERE, '../../../..');
const MODE = process.argv[2] ?? 'bot';

const SPOTS = {
    approach: [-12.4, 0.03, 2.2],
    yardGate: [-17.2, 0.03, 0.0],
    shopFront: [-18.2, 0.03, 3.95],
    doorOut: [-20.35, 0.15, 0.35],
    inside: [-22.84, 0.15, 0.35],
    ovenFront: [-26.8, 0.15, 2.6],
    roof: [-21.25, 3.611, -2.6],
    millScaffoldFoot: [-95.2, 11.9422, -48.0]
};

const UPHILL_WAYPOINTS = [
    [-14.2, 0.3],
    [-14.2, -5.8],
    [-22.0, -8.5],
    [-28.0, -11.5],
    [-34.4, -14.2],
    [-56.0, -14.2],
    [-66.8, -22.2],
    [-69.7, -24.6],
    [-72.0, -29.0],
    [-75.0, -32.7],
    [-82.8, -37.4]
];

const CREST_TO_SCAFFOLD = [
    [-88.5, -40.7],
    [-93.0, -42.5]
];

function checkDiskFree(dir) {
    const st = statfsSync(dir);
    const gb = (st.bavail * st.bsize) / 1e9;
    assert.ok(gb > 45, `Disk free ${gb.toFixed(1)} GB must stay above 45 GB`);
}

function attachIssueMonitor(site) {
    const issues = [];
    site.context.on('console', (msg) => {
        if (msg.type() === 'error') issues.push(`console.error: ${msg.text()}`);
    });
    site.context.on('requestfailed', (req) => {
        issues.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`);
    });
    site.context.on('response', (res) => {
        if (res.status() >= 400) issues.push(`http ${res.status()}: ${res.url()}`);
    });
    return issues;
}

async function assertClean(site, page, issues, { allowSharedWebGL2Shader = false } = {}) {
    const gameErrors = await page.evaluate(() => {
        const g = window.__game;
        return [...(g?.errors ?? []), ...(g?.problem?.() ? [g.problem()] : [])];
    });
    const all = [...issues, ...site.pageErrors, ...site.missing, ...site.outside, ...gameErrors];
    if (!allowSharedWebGL2Shader) {
        assert.deepEqual(all, []);
        return [];
    }
    const isKnownSharedAwSelect = (msg) =>
        typeof msg === 'string' && msg.includes("ERROR:") && msg.includes("'awSelect'") && msg.includes('awSpringLeaf');
    const sharedShader = all.filter(isKnownSharedAwSelect);
    const unexpected = all.filter((m) => !isKnownSharedAwSelect(m));
    assert.deepEqual(unexpected, []);
    return sharedShader;
}

async function stepDirect(page, ms) {
    const stepMs = 200;
    let remaining = ms;
    while (remaining > 0.5) {
        const dt = Math.min(stepMs, remaining);
        await page.evaluate(async (n) => {
            window.__game.advance(n);
            await window.__game.waitFrames(1);
        }, dt);
        remaining -= dt;
    }
}

async function runBotForTier(label, query, expectWebGPU) {
    const site = await builtPage({ touch: true, viewport: { width: 1280, height: 720 } });
    const issues = attachIssueMonitor(site);
    try {
        const page = await site.open(query);
        const device = await page.evaluate(() => window.__game.device());
        assert.equal(device.isWebGPU, expectWebGPU, `${label}: expected isWebGPU=${expectWebGPU}, got ${JSON.stringify(device)}`);
        assert.equal(await page.evaluate(() => window.__game.place()), 'part.island');
        assert.equal(await page.evaluate(() => window.__game.run.state().current), 'bakery-1');
        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
        await page.evaluate(() => window.__game.waitFrames(3));

        const t0 = await page.evaluate(() => window.__game.now());
        const milestones = [];
        const mark = async (name) => {
            const now = await page.evaluate(() => window.__game.now());
            const b = await page.evaluate(() => window.__game.bakery1.state());
            const pos = await page.evaluate(() => window.__game.morning.read().position);
            milestones.push({
                name,
                seconds: Number(((now - t0) / 1000).toFixed(2)),
                stage: b.stage,
                heard: b.heard,
                ovenSeen: b.ovenSeen,
                sailPinned: b.sailPinned,
                pos: pos.map((v) => Number(v.toFixed(2)))
            });
            console.log(`[${label}] ${name} @ ${((now - t0) / 1000).toFixed(2)}s stage=${b.stage} heard=${b.heard.join(',')}`);
        };

        await mark('start');
        const bot = screenPlayer(page, (ms) => stepDirect(page, ms));

        // 1. Approach -> Plum bread window (5.04)
        await bot.walk(SPOTS.yardGate[0], SPOTS.yardGate[2]);
        await bot.walk(SPOTS.shopFront[0], SPOTS.shopFront[2]);
        await stepDirect(page, 400);
        await mark('plum-5.04-triggered');
        const afterPlum = await page.evaluate(() => window.__game.bakery1.state());
        assert.ok(afterPlum.heard.includes('plum.after.01'), `${label}: expected 5.04 heard`);
        assert.equal(await page.evaluate(() => window.__game.morning.read().nextPlace?.id), 'mill-1');

        // Let 5.04 finish naturally
        await stepDirect(page, 13_000);
        await mark('plum-5.04-finished');

        // 2. Visit cold oven inside Plum's bakery
        await bot.walk(SPOTS.doorOut[0], SPOTS.doorOut[2]);
        await bot.walk(SPOTS.inside[0], SPOTS.inside[2]);
        await bot.walk(SPOTS.ovenFront[0], SPOTS.ovenFront[2]);
        await stepDirect(page, 400);
        await mark('cold-oven-seen');
        assert.equal(await page.evaluate(() => window.__game.bakery1.state().ovenSeen), true);

        // 3. Exit bakery and climb uphill to Mara's windmill
        await bot.walk(SPOTS.inside[0], SPOTS.inside[2]);
        await bot.walk(SPOTS.doorOut[0], SPOTS.doorOut[2]);
        await bot.walk(SPOTS.yardGate[0], SPOTS.yardGate[2]);
        let maraWaited = false;
        for (const [wx, wz] of UPHILL_WAYPOINTS) {
            await bot.walk(wx, wz);
            const st = await page.evaluate(() => window.__game.bakery1.state());
            if (!maraWaited && st.speaking === 'mara.after.01') {
                maraWaited = true;
                await mark('mara-3.13-triggered');
                await stepDirect(page, 13_000);
                await mark('mara-3.13-finished');
            }
        }
        await stepDirect(page, 400);
        if (!maraWaited) {
            await mark('mara-3.13-triggered');
            await stepDirect(page, 13_000);
            await mark('mara-3.13-finished');
        }
        const afterMara = await page.evaluate(() => window.__game.bakery1.state());
        assert.ok(afterMara.heard.includes('mara.after.01'), `${label}: expected Mara 3.13 heard`);
        assert.equal(afterMara.sailPinned, true, `${label}: expected sailPinned`);

        // Round the hilltop and walk smoothly into mill.scaffold-foot (radius 4.0 m hands off to mill-1 mid-walk)
        for (const [wx, wz] of CREST_TO_SCAFFOLD) {
            await bot.walk(wx, wz);
        }
        await page.keyboard.down('KeyW');
        try {
            for (let i = 0; i < 60; i++) {
                const state = await page.evaluate(() => {
                    const g = window.__game;
                    const r = g.morning.read();
                    return {
                        current: g.run.state().current,
                        move: r ? { pos: r.movement.child.position, facing: r.movement.child.facing } : null
                    };
                });
                if (state.current === 'mill-1' || !state.move) break;
                const want = Math.atan2(
                    SPOTS.millScaffoldFoot[0] - state.move.pos[0],
                    SPOTS.millScaffoldFoot[2] - state.move.pos[2]
                ) * 180 / Math.PI;
                const err = ((want - state.move.facing + 540) % 360) - 180;
                if (err > 12) { await page.keyboard.down('KeyA'); await page.keyboard.up('KeyD'); }
                else if (err < -12) { await page.keyboard.down('KeyD'); await page.keyboard.up('KeyA'); }
                else { await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD'); }
                await stepDirect(page, 160);
            }
        } finally {
            await page.keyboard.up('KeyW');
            await page.keyboard.up('KeyA');
            await page.keyboard.up('KeyD');
        }
        await stepDirect(page, 600);

        await page.waitForFunction(
            () => window.__game.run.state().current === 'mill-1' && window.__game.place() === 'part.island' && !!window.__game.mill?.read() && !!document.querySelector('.mill-work'),
            undefined,
            { timeout: 60_000 }
        );
        const endNow = await page.evaluate(() => window.__game.now());
        const totalSeconds = Number(((endNow - t0) / 1000).toFixed(2));
        console.log(`[${label}] handed off to mill-1 @ ${totalSeconds}s`);
        const sharedWebGL2ShaderErrors = await assertClean(site, page, issues, {
            allowSharedWebGL2Shader: !expectWebGPU
        });
        return {
            label,
            device,
            totalSeconds,
            milestones,
            ...(sharedWebGL2ShaderErrors.length > 0 ? { knownSharedWebGL2ShaderErrors: sharedWebGL2ShaderErrors.length } : {})
        };
    } finally {
        await site.close();
    }
}

async function runBots() {
    mkdirSync(HERE, { recursive: true });
    checkDiskFree(HERE);
    const webgpuHigh = await runBotForTier('webgpu-high', '?fresh=1&part=bakery-1&tier=high&still=1&seed=41', true);
    const webgpuLow = await runBotForTier('webgpu-low', '?fresh=1&part=bakery-1&tier=low&still=1&seed=41', true);
    const webgl2Low = await runBotForTier('webgl2-low', '?fresh=1&part=bakery-1&tier=low&graphics=webgl2&still=1&seed=41', false);
    const report = { high: webgpuHigh, webgpuLow, low: webgl2Low };
    writeFileSync(join(HERE, 'bot-report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log('Saved bot-report.json');
}

async function waitCaptionText(page, substring) {
    await page.waitForFunction(
        (sub) => {
            const el = document.querySelector('.aw-caption');
            if (!el) return false;
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.5) return false;
            return (el.textContent ?? '').includes(sub);
        },
        substring,
        { timeout: 15_000 }
    );
}

async function runStills() {
    mkdirSync(HERE, { recursive: true });
    checkDiskFree(HERE);
    const site = await builtPage({ touch: false, viewport: { width: 1920, height: 1080 } });
    const issues = attachIssueMonitor(site);
    const shot = async (page, file) => {
        await page.evaluate(() => window.__game.waitFrames(4));
        await page.screenshot({ path: join(HERE, file), type: 'png' });
        console.log('Captured 1920x1080 still:', file);
    };
    try {
        // --- A. Hunt beats (5.01, 5.02, 5.03) on part.island before Part 5 ---
        const huntPage = await site.open('?fresh=1&part=town&still=1&seed=41');
        assert.equal(await huntPage.evaluate(() => window.__game.device().isWebGPU), true);

        // Beat 2: Hunt 5.01 (alone before finds — boy inside paved bakery yard facing Plum)
        await huntPage.evaluate(() => {
            const g = window.__game;
            g.bakery1.resetHunt();
            g.morning.place([-18.0, 0.03, 3.6], -84);
            g.advance(250);
        });
        await stepDirect(huntPage, 1200);
        await waitCaptionText(huntPage, "My oven's stone cold!");
        await shot(huntPage, '02-hunt-501-cold-oven.png');
        await stepDirect(huntPage, 14_000);

        // Beat 3: Hunt 5.02 (with followers from pier, roof not cleared)
        await huntPage.evaluate(() => {
            const g = window.__game;
            g.morning.place([-11.5, 0.03, 2.2], 90);
            g.advance(200);
            g.bakery1.setHunt({ followers: 1, roofCleared: false, allHome: false });
            g.morning.place([-18.0, 0.03, 3.5], -82);
            g.advance(250);
        });
        await stepDirect(huntPage, 1200);
        await waitCaptionText(huntPage, "Look who's following you!");
        await shot(huntPage, '03-hunt-502-followers.png');
        await stepDirect(huntPage, 12_000);

        // Beat 4: Hunt 5.03 (roof priority after roof pair down — Plum glances up toward roof)
        await huntPage.evaluate(() => {
            const g = window.__game;
            g.bakery1.resetHunt();
            g.morning.place([-21.25, 3.611, -2.6], -90);
            g.bakery1.setHunt({ followers: 2, roofCleared: true, allHome: false });
            g.advance(250);
            // Confirm no speech on roof, then descend into paved yard
            g.morning.place([-18.0, 0.03, 3.6], -84);
            g.advance(250);
        });
        await stepDirect(huntPage, 1200);
        await waitCaptionText(huntPage, 'pigeons again');
        await shot(huntPage, '04-hunt-503-roof-priority.png');
        await assertClean(site, huntPage, issues);
        await huntPage.close();

        // --- B. Post-bell Part 5 beats (01, 05, 06, 07, 08, 09) ---
        const page = await site.open('?fresh=1&part=bakery-1&tier=high&still=1&seed=41');
        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
        await stepDirect(page, 600);

        // Beat 1: Shop approach on the village lane facing Plum's bakery, dark thread, and bread window
        await shot(page, '01-shop-approach.png');

        // Beat 5: Post-bell 5.04 at Plum's bread window inside the paved yard with waiting buns
        await page.evaluate(() => {
            window.__game.morning.place([-18.0, 0.03, 3.6], -84);
            window.__game.advance(250);
        });
        await stepDirect(page, 1400);
        await waitCaptionText(page, 'I heard the bell!');
        await shot(page, '05-post-bell-504-plum.png');
        await stepDirect(page, 13_000);

        // Beat 6: Inside Plum's bakery past the open door, framing cold stone hearth + waiting dough buns
        await page.evaluate(() => {
            window.__game.morning.place([-24.4, 0.15, 1.4], -35);
            window.__game.advance(250);
        });
        await stepDirect(page, 800);
        await shot(page, '06-cold-oven-interior.png');

        // Beat 7: Uphill walk on the open hill trail following Tassel toward the wobbling windmill
        await page.evaluate(() => {
            const g = window.__game;
            const y = g.morning.ground(-66.8, -22.2)?.y ?? 2.3;
            g.morning.place([-66.8, y, -22.2], -130);
            g.advance(250);
        });
        await stepDirect(page, 1000);
        await shot(page, '07-uphill-tassel-lead.png');

        // Beat 8: Uphill approach — Mara on the 15 m windmill scaffold calling 3.13 and pinning the sail
        await page.evaluate(() => {
            const g = window.__game;
            const y = g.morning.ground(-85.5, -39.5)?.y ?? 10.6;
            g.morning.place([-85.5, y, -39.5], -132);
            g.advance(250);
        });
        await stepDirect(page, 1400);
        await waitCaptionText(page, 'All ten Gearlings are back home!');
        await shot(page, '08-mara-313-scaffold.png');
        await stepDirect(page, 13_000);

        // Beat 9: Grounded arrival at mill.scaffold-foot handing off cleanly into Part 6 (mill-1)
        await page.evaluate(() => {
            const g = window.__game;
            const y = g.morning.ground(-95.2, -48.0)?.y ?? 11.9422;
            g.morning.place([-95.2, y, -48.0], 90);
            g.advance(300);
        });
        await stepDirect(page, 600);
        await page.waitForFunction(
            () => window.__game.run.state().current === 'mill-1' && window.__game.place() === 'part.island' && !!window.__game.mill?.read() && !!document.querySelector('.mill-work'),
            undefined,
            { timeout: 60_000 }
        );
        await stepDirect(page, 800);
        await shot(page, '09-mill-handoff.png');

        await assertClean(site, page, issues);
        await page.close();
    } finally {
        await site.close();
    }
}

function buildAudioTrack(stem, durationS, steps, sfxIndex) {
    // Mix the real Haven day music (level A = 0.08), Haven morning ambience, distant windmill wobble
    // transitioning to near broken mill groan as the child climbs uphill, and every real logged footstep!
    const musicPath = resolve(ROOT, 'library/aw-sound-music-haven-day/theme-4.ogg');
    const townBed = resolve(ROOT, 'audio/game/sfx', sfxIndex.pools['town-morning-loop'][0].f);
    const wobbleBed = resolve(ROOT, 'audio/game/sfx', sfxIndex.pools['windmill-wobble-distant-loop'][0].f);
    const millBrokenBed = resolve(ROOT, 'audio/game/sfx', sfxIndex.pools['mill-broken-loop'][0].f);

    const inputs = [
        '-i', stem + '-picture.mp4',
        '-stream_loop', '-1', '-i', musicPath,
        '-stream_loop', '-1', '-i', townBed,
        '-stream_loop', '-1', '-i', wobbleBed,
        '-stream_loop', '-1', '-i', millBrokenBed
    ];

    const stepPoolMap = {
        grass: sfxIndex.pools['steps.grass.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f)),
        dirt: sfxIndex.pools['steps.grass.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f)),
        paving: sfxIndex.pools['steps.paving.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f)),
        stone: sfxIndex.pools['steps.paving.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f)),
        rock: sfxIndex.pools['steps.rock.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f)),
        wood: sfxIndex.pools['steps.wood.walk'].map((e) => resolve(ROOT, 'audio/game/sfx', e.f))
    };

    const usedStepFiles = [];
    const stepFileIndex = new Map();
    const stepEvents = [];
    let stepCursor = 0;
    for (const s of steps) {
        const list = stepPoolMap[s.surface] ?? stepPoolMap.grass;
        const f = list[stepCursor++ % list.length];
        if (!existsSync(f)) continue;
        let idx = stepFileIndex.get(f);
        if (idx === undefined) {
            idx = 5 + usedStepFiles.length;
            stepFileIndex.set(f, idx);
            usedStepFiles.push(f);
            inputs.push('-i', f);
        }
        stepEvents.push({ idx, delayMs: Math.max(0, Math.round(s.ms)) });
    }

    const fadeOutStart = Math.max(1, durationS - 1.5).toFixed(2);
    const climbStart = Math.max(4, durationS * 0.58).toFixed(2);
    const climbFade = Math.max(4, durationS * 0.18).toFixed(2);
    const lines = [
        // 1: Haven day music at level A (0.08) with 4 s fade-in matching haven-music.ts
        `[1:a]atrim=0:${durationS.toFixed(2)},volume=0.14,afade=t=in:st=0:d=4,afade=t=out:st=${fadeOutStart}:d=1.4[m0]`,
        // 2: Town morning breeze & birds
        `[2:a]atrim=0:${durationS.toFixed(2)},volume=0.18,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart}:d=1.4[m1]`,
        // 3: Distant windmill wobble across town
        `[3:a]atrim=0:${durationS.toFixed(2)},volume=0.08,afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart}:d=1.4[m2]`,
        // 4: Near broken windmill groan fading in on the uphill climb
        `[4:a]atrim=0:${durationS.toFixed(2)},volume=0.14,afade=t=in:st=${climbStart}:d=${climbFade},afade=t=out:st=${fadeOutStart}:d=1.4[m3]`
    ];
    const mixInputs = ['[m0]', '[m1]', '[m2]', '[m3]'];

    // Cap to at most 180 footsteps so ffmpeg filtergraph stays nimble while keeping natural walking rhythm
    const stride = Math.max(1, Math.ceil(stepEvents.length / 180));
    let sCount = 0;
    for (let i = 0; i < stepEvents.length; i += stride) {
        const ev = stepEvents[i];
        lines.push(`[${ev.idx}:a]volume=0.22,adelay=${ev.delayMs}:all=1[s${sCount}]`);
        mixInputs.push(`[s${sCount}]`);
        sCount++;
    }

    lines.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:normalize=0:duration=first,alimiter=limit=0.92[mix]`);
    const filterPath = stem + '-mix.txt';
    writeFileSync(filterPath, lines.join(';\n') + '\n');
    const finalPath = stem + '.mp4';
    if (existsSync(finalPath)) unlinkSync(finalPath);

    execFileSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y',
        ...inputs,
        '-/filter_complex', filterPath,
        '-map', '0:v',
        '-map', '[mix]',
        '-shortest',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-movflags', '+faststart',
        finalPath
    ]);
    unlinkSync(filterPath);
    unlinkSync(stem + '-picture.mp4');
}

async function runFilm() {
    mkdirSync(HERE, { recursive: true });
    checkDiskFree(HERE);
    const fps = 30;
    const stem = join(HERE, 'bakery-1');
    const picPath = stem + '-picture.mp4';
    if (existsSync(picPath)) unlinkSync(picPath);

    const ff = spawn(
        'ffmpeg',
        [
            '-hide_banner', '-loglevel', 'error', '-y',
            '-f', 'image2pipe',
            '-framerate', String(fps),
            '-vcodec', 'mjpeg',
            '-i', 'pipe:0',
            '-c:v', 'libx264',
            '-preset', 'medium',
            '-crf', '25',
            '-maxrate', '3000k',
            '-bufsize', '6000k',
            '-pix_fmt', 'yuv420p',
            picPath
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] }
    );
    const ffDone = once(ff, 'exit');
    ff.stdin.on('error', () => {});

    const site = await builtPage({ touch: true, viewport: { width: 1280, height: 720 } });
    const issues = attachIssueMonitor(site);
    let frames = 0;
    try {
        const page = await site.open('?fresh=1&part=bakery-1&tier=high&still=1&seed=41');
        assert.equal(await page.evaluate(() => window.__game.device().isWebGPU), true);
        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
        await page.evaluate(() => window.__game.waitFrames(4));
        const t0 = await page.evaluate(() => window.__game.now());

        const captureFrame = async () => {
            if (frames++ % 180 === 0) checkDiskFree(HERE);
            const jpeg = await page.screenshot({ type: 'jpeg', quality: 88 });
            if (!ff.stdin.write(jpeg)) await once(ff.stdin, 'drain');
        };

        const stepFrame = async () => {
            const dt = 1000 / fps;
            await page.evaluate(async (n) => {
                window.__game.advance(n);
                await window.__game.waitFrames(2);
            }, dt);
            await captureFrame();
        };

        const stepFilm = async (ms) => {
            const count = Math.max(1, Math.round((ms * fps) / 1000));
            for (let i = 0; i < count; i++) await stepFrame();
        };

        const waitQuiet = async (maxMs = 15_000) => {
            let waited = 0;
            while (waited < maxMs) {
                const speaking = await page.evaluate(() => window.__game.bakery1.state().speaking);
                if (!speaking) break;
                await stepFilm(200);
                waited += 200;
            }
            await stepFilm(500);
        };

        // Smooth touch-stick walker + cosine-eased right-side camera pan:
        // Touch steering turns only the boy while TouchCamera drifts softly behind (no 120 deg/s
        // keyboard yaw pulses or instant screenPlayer swipe snaps), keeping shake.py jitter well under 0.3%.
        const cdp = await page.context().newCDPSession(page);
        const touchEv = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
        const readMove = () => page.evaluate(() => {
            const g = window.__game;
            if (g.run.state().current !== 'bakery-1') return null;
            const r = g.morning.read();
            if (!r) return null;
            const { child: m, camera: c } = r.movement;
            const view = Math.atan2(c.look[0] - c.pos[0], c.look[2] - c.pos[2]);
            return { pos: m.position, facing: m.facing, view, camYaw: c.yaw };
        });
        const angleErr = (want, cur) => ((want - cur + 540) % 360) - 180;

        const panSmooth = async (targetHeading) => {
            const mv = await readMove();
            if (!mv) return;
            const totalErr = angleErr(targetHeading, mv.camYaw);
            if (Math.abs(totalErr) < 8) return;
            // Hold briefly (> 2 frames) before and after panning so endpoint acceleration never registers as a repeated frame.
            await stepFilm(250);
            // Gentle eased pan (~1.5-3.5 s, peak ~1.7 deg/frame) with non-zero linear floor so no mid-pan frame sits still.
            const steps = Math.max(45, Math.min(110, Math.round(Math.abs(totalErr) * 0.9)));
            const totalPx = totalErr / 0.30;
            const startX = totalPx > 0 ? 650 : 1220;
            const startY = 380;
            const thresh = Math.sign(totalPx) * 8;
            await touchEv('touchStart', [{ x: startX, y: startY, id: 2, radiusX: 6, radiusY: 6 }]);
            try {
                // Consume DRAG_THRESHOLD gently before eased movement without emitting an idle frame mid-motion
                await touchEv('touchMove', [{ x: startX + thresh, y: startY, id: 2, radiusX: 6, radiusY: 6 }]);
                for (let i = 1; i <= steps; i++) {
                    const t = i / steps;
                    const frac = 0.15 * t + 0.85 * 0.5 * (1 - Math.cos(Math.PI * t));
                    const nx = startX + thresh + totalPx * frac;
                    await touchEv('touchMove', [{ x: nx, y: startY, id: 2, radiusX: 6, radiusY: 6 }]);
                    await stepFrame();
                }
            } finally {
                await touchEv('touchEnd', []);
            }
            await stepFilm(250);
        };

        const walkSmoothPath = async (legs) => {
            // Plant left thumb at (140, 420) — strictly on canvas left half and well above bottom captions.
            const cx = 140;
            const cy = 420;
            const radius = 32; // moderate ~0.72 stick push = calm ~2.2 m/s walk with steady camera
            await touchEv('touchStart', [{ x: cx, y: cy, id: 1, radiusX: 6, radiusY: 6 }]);
            let smoothX = 0;
            let smoothY = 0;
            try {
                for (const leg of legs) {
                    const [tx, tz] = leg;
                    const stopDist = leg[2] ?? 0.65;
                    let best = Infinity;
                    let stallFrames = 0;
                    for (let i = 0; i < 900; i++) {
                        const mv = await readMove();
                        if (!mv) return; // Handed off cleanly to mill-1
                        const { pos: [x, , z], view } = mv;
                        const dx = tx - x;
                        const dz = tz - z;
                        const dist = Math.hypot(dx, dz);
                        if (dist <= stopDist) break;
                        if (dist < best - 0.02) { best = dist; stallFrames = 0; }
                        else stallFrames++;
                        assert.ok(stallFrames < 180, `Film walker stalled heading to [${tx}, ${tz}] at [${x.toFixed(2)}, ${z.toFixed(2)}]`);
                        const baseAngle = Math.atan2(dx, dz) - view;
                        // If a small wall corner or step lip catches a boot, smoothly arc around it instead of stalling.
                        const avoid = stallFrames >= 90 ? -0.9 : stallFrames >= 40 ? 0.9 : 0;
                        const angle = baseAngle + avoid;
                        const push = Math.min(1, Math.max(0.45, dist / 1.6));
                        const goalX = -Math.sin(angle) * push;
                        const goalY = Math.cos(angle) * push;
                        // Low-pass filter stick direction so corners round smoothly with zero camera reversals.
                        smoothX += (goalX - smoothX) * 0.22;
                        smoothY += (goalY - smoothY) * 0.22;
                        const mag = Math.hypot(smoothX, smoothY);
                        const px = mag > 0.01 ? cx + (smoothX / Math.max(1, mag)) * radius + (smoothX / mag) * 8 : cx;
                        const py = mag > 0.01 ? cy - (smoothY / Math.max(1, mag)) * radius - (smoothY / mag) * 8 : cy;
                        await touchEv('touchMove', [{ x: px, y: py, id: 1, radiusX: 6, radiusY: 6 }]);
                        await stepFrame();
                    }
                }
            } finally {
                await touchEv('touchEnd', []);
            }
        };

        // Opening establishing beat on the shop approach
        await stepFilm(1200);

        // 1. Walk cleanly into Plum's paved yard to his bread window -> triggers 5.04
        await walkSmoothPath([
            [-15.2, 0.6, 0.55],
            [-18.2, 0.7, 0.55],
            [-18.2, 3.4, 0.45]
        ]);
        await panSmooth(-82);
        await stepFilm(300);
        await waitQuiet(15_000);

        // 2. Walk centered through the open archway into Plum's bakery to inspect the cold oven & waiting buns
        await panSmooth(-168);
        await walkSmoothPath([
            [-18.8, 0.55, 0.45]
        ]);
        await panSmooth(-90);
        await walkSmoothPath([
            [-20.35, 0.55, 0.45],
            [-23.5, 0.55, 0.45],
            [-25.2, 2.0, 0.55]
        ]);
        await panSmooth(-45);
        await stepFilm(1800);

        // 3. Turn cleanly in the open bakery room, exit straight through the archway & yard gate onto the village lane
        await panSmooth(90);
        await walkSmoothPath([
            [-23.2, 0.55, 0.45],
            [-18.8, 0.55, 0.45],
            [-14.2, 0.55, 0.55]
        ]);

        // 4. Pan smoothly north then northwest and climb the town + hillside trail toward Mara's windmill
        await panSmooth(-165);
        await walkSmoothPath([
            [-14.2, -5.8, 0.75]
        ]);
        await panSmooth(-112);
        await walkSmoothPath([
            [-22.0, -8.5, 0.85],
            [-28.0, -11.5, 0.85],
            [-34.4, -14.2, 0.85],
            [-42.0, -12.6, 0.85],
            [-50.5, -12.6, 0.85],
            [-56.0, -14.2, 0.85]
        ]);
        await panSmooth(-131);
        await walkSmoothPath([
            [-66.8, -22.2, 0.85],
            [-69.7, -24.6, 0.85],
            [-72.0, -29.0, 0.85],
            [-75.0, -32.7, 0.85],
            [-82.8, -37.4, 0.85],
            [-88.5, -40.7, 0.85],
            [-93.0, -42.5, 0.75]
        ]);

        // Wait cleanly for Mara's 3.13 + sail pin, log footsteps while still on part.island, then step into mill.scaffold-foot
        await stepFilm(300);
        await waitQuiet(15_000);
        const loggedBeforeHandoff = await page.evaluate((zero) => {
            const r = window.__game.morning.read();
            const steps = r?.steps ?? [];
            return steps.map((s) => ({ ms: s.at - zero, surface: s.surface }));
        }, t0);

        await walkSmoothPath([
            [SPOTS.millScaffoldFoot[0], SPOTS.millScaffoldFoot[2], 1.5]
        ]);
        await stepFilm(600);
        await page.waitForFunction(
            () => window.__game.run.state().current === 'mill-1' && window.__game.place() === 'part.island' && !!window.__game.mill?.read() && !!document.querySelector('.mill-work'),
            undefined,
            { timeout: 60_000 }
        );
        // Hold 1.8 s on the clean arrival at Mara's windmill so the hand-off reads naturally
        await stepFilm(1800);

        await assertClean(site, page, issues);
        ff.stdin.end();
        const [code] = await ffDone;
        assert.equal(code, 0, `ffmpeg picture failed with ${code}`);

        const durationS = frames / fps;
        const sfxIndex = JSON.parse(readFileSync(resolve(ROOT, 'audio/game/sfx/index.json'), 'utf8'));
        buildAudioTrack(stem, durationS, loggedBeforeHandoff, sfxIndex);
        console.log(`Built film ${stem}.mp4 (${frames} frames, ${durationS.toFixed(1)}s, ${loggedBeforeHandoff.length} footsteps)`);
        await page.close();
    } catch (err) {
        ff.stdin.end();
        ff.kill();
        throw err;
    } finally {
        await site.close();
    }
}

if (MODE === 'bot') await runBots();
else if (MODE === 'stills') await runStills();
else if (MODE === 'film') await runFilm();
else throw new Error(`Unknown mode "${MODE}" (expected bot | stills | film)`);
