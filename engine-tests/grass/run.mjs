// The grass's checks in the browser (PASS-MARKS.md): node engine-tests/grass/run.mjs [--only hide,near,wind,jolt,trails,ripple,cost,frames,webkit] [--tier high|low]
// Results go to ~/ai-runs/aetherwild-demo/grass/results.json (each step adds to the last), pictures to
// ~/ai-runs/aetherwild-demo/shots/grass/. Build the page first (vite build --config engine-tests/grass/vite.config.ts)
// and run setup.sh once.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { openPage } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : d; };
const ONLY = new Set(opt('only', 'hide,near,wind,jolt,trails,ripple,cost,frames,webkit').split(','));
const TIERS = opt('tier', 'high,low').split(',');
const EXTRA = opt('query', '');
const QUICK = args.includes('--quick');
const PART = Number(opt('part', '1.5'));
const OUT = path.join(process.env.HOME, 'ai-runs/aetherwild-demo/grass');
const SHOTS = path.join(process.env.HOME, 'ai-runs/aetherwild-demo/shots/grass');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
const load = () => execFileSync('/usr/sbin/sysctl', ['-n', 'vm.loadavg']).toString().trim();
const prevFile = path.join(OUT, 'results.json');
const report = fs.existsSync(prevFile) && !args.includes('--fresh') ? JSON.parse(fs.readFileSync(prevFile, 'utf8')) : {};
const save = () => fs.writeFileSync(prevFile, JSON.stringify(report, null, 1));
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };

/** Counts the flat colours of measuring mode in a screenshot: red (eyes), green (above the eyes), blue (the rest). */
async function countColours(buf) {
    const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let red = 0, green = 0, blue = 0;
    for (let i = 0; i < data.length; i += 3) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r > 160 && g < 70 && b < 70) red++;
        else if (g > 160 && r < 70 && b < 70) green++;
        else if (b > 160 && r < 70 && g < 70) blue++;
    }
    return { red, green, blue, pixels: info.width * info.height };
}

/** Child spots on the way in toward a Gearling: distances d, coming from the roost side at an angle. */
function approaches(g, distances, angles) {
    const out = [];
    for (const d of distances) {
        for (const a of angles) {
            // from the roost (0, 0) toward the Gearling, turned by a, then stepped back d from it, aiming 0.6 m beside it
            const bx = g.x, bz = g.z;
            const ang = Math.atan2(-bz, -bx) + (a * Math.PI) / 180; // the way from the Gearling back toward the roost
            const cx = bx + Math.cos(ang) * d, cz = bz + Math.sin(ang) * d;
            const sideX = -Math.sin(ang) * 0.6, sideZ = Math.cos(ang) * 0.6;
            out.push({ d, a, child: [cx, cz], target: [bx + sideX, bz + sideZ] });
        }
    }
    return out;
}

async function measureGearling(page, index, view, t) {
    await page.evaluate(([v, tt]) => { __grass.setTime(tt); __grass.stand(v.child[0], v.child[1], v.target[0], v.target[1]); }, [view, t]);
    await page.evaluate((i) => { __grass.measureMode.set(i); __grass.showGrass(false); }, index);
    await page.evaluate(() => __grass.frames(3));
    const bare = await countColours(await page.screenshot());
    await page.evaluate(() => __grass.showGrass(true));
    await page.evaluate(() => __grass.frames(3));
    const grassy = await countColours(await page.screenshot());
    return { bare, grassy };
}

// ------------------------------------------------------------------------------------------------ hide (H1, H2)
if (ONLY.has('hide')) {
    report.hide = report.hide ?? {};
    for (const tier of TIERS) {
        const { browser, page, info } = await openPage({ query: `?still=1&tier=${tier}${EXTRA}` });
        if (info.failed) throw new Error(info.failed);
        const gearlings = await page.evaluate(() => __grass.gearlings);
        const rows = [];
        for (let i = 0; i < gearlings.length; i++) {
            for (const view of approaches(gearlings[i], QUICK ? [5, 8] : [4, 6, 8, 10], QUICK ? [-20, 20] : [-25, 0, 25])) {
                for (const t of QUICK ? [15, 27.2] : [4, 15, 27.2]) {
                    const { bare, grassy } = await measureGearling(page, i, view, t);
                    rows.push({
                        gearling: gearlings[i].name, d: view.d, angle: view.a, t,
                        eyesBare: bare.red, eyesSeen: grassy.red, topBare: bare.green, topSeen: grassy.green, bodyBare: bare.blue, bodySeen: grassy.blue,
                        eyes: bare.red > 0 ? grassy.red / bare.red : null,
                        top: bare.green > 0 ? grassy.green / bare.green : null
                    });
                }
            }
        }
        await page.evaluate(() => __grass.measureMode.set(null));
        // one picture per Gearling at 6 m, straight on, at the strongest gust, for the eye
        for (let i = 0; i < gearlings.length; i++) {
            const v = approaches(gearlings[i], [6], [0])[0];
            await page.evaluate(([vv]) => { __grass.setTime(27.2); __grass.stand(vv.child[0], vv.child[1], vv.target[0], vv.target[1]); }, [v]);
            await page.evaluate(() => __grass.frames(4));
            await page.screenshot({ path: path.join(SHOTS, `hide-${tier}-${gearlings[i].name}-6m.png`) });
        }
        const summary = {};
        for (const g of gearlings) {
            const mine = rows.filter((r) => r.gearling === g.name);
            const eyes = mine.map((r) => r.eyes).filter((v) => v !== null);
            const tops = mine.map((r) => r.top).filter((v) => v !== null);
            summary[g.name] = {
                views: mine.length, eyesCounted: eyes.length,
                eyesMedian: +median(eyes).toFixed(3), eyesWorst: +Math.max(...eyes).toFixed(3),
                topMedian: +median(tops).toFixed(3), topWorst: +Math.min(...tops).toFixed(3),
                eyesPixelsBareMedian: median(mine.map((r) => r.eyesBare))
            };
        }
        report.hide[tier + EXTRA] = { load: load(), summary, rows };
        console.log('hide', tier, JSON.stringify(summary, null, 1));
        save();
        await browser.close();
    }
}

// ------------------------------------------------------------------------------------------------ near (H3)
if (ONLY.has('near')) {
    report.near = report.near ?? {};
    for (const tier of TIERS) {
        const { browser, page } = await openPage({ query: `?still=1&tier=${tier}` });
        const gearlings = await page.evaluate(() => __grass.gearlings);
        const rows = [];
        for (let i = 0; i < gearlings.length; i++) {
            const view = approaches(gearlings[i], [2.0], [-30])[0];
            await page.evaluate(() => __grass.clearTrails());
            const before = await measureGearling(page, i, view, 40);
            // it is found: the grass opens round it (grass.part, as the Gearlings' code calls it when one starts
            // to follow), seen a second later from the same spot
            await page.evaluate(([ii, pr]) => { __grass.measureMode.set(null); __grass.setTime(40); __grass.part(ii, pr, 2.5); }, [i, PART]);
            await page.evaluate(() => __grass.frames(2));
            const viewAfter = view;
            const after = await measureGearling(page, i, viewAfter, 41.0);
            await page.evaluate(() => __grass.measureMode.set(null));
            rows.push({
                gearling: gearlings[i].name,
                eyesBefore: before.bare.red > 0 ? +(before.grassy.red / before.bare.red).toFixed(3) : null,
                eyesAfter: after.bare.red > 0 ? +(after.grassy.red / after.bare.red).toFixed(3) : null,
                eyesPixels: after.bare.red
            });
            await page.evaluate(([vv]) => { __grass.setTime(41.0); __grass.stand(vv.child[0], vv.child[1], vv.target[0], vv.target[1]); }, [viewAfter]);
            await page.evaluate(() => __grass.frames(3));
            await page.screenshot({ path: path.join(SHOTS, `near-${tier}-${gearlings[i].name}.png`) });
        }
        report.near[tier + (PART === 1.5 ? '' : `&part=${PART}`)] = { load: load(), partRadius: PART, rows };
        console.log('near', tier, JSON.stringify(rows));
        save();
        await browser.close();
    }
}

// ------------------------------------------------------------------------------------------------ cost (P1)
if (ONLY.has('cost')) {
    report.cost = report.cost ?? {};
    for (const tier of TIERS) {
        const size = tier === 'low' ? '1280x720' : '1920x1080';
        const runs = [];
        for (let k = 0; k < 3; k++) {
            const res = {};
            for (const grass of [true, false]) {
                const { browser, page } = await openPage({ query: `?tier=${tier}&size=${size}${grass ? '' : '&grass=0'}`, uncapped: true });
                await page.evaluate(() => { __grass.stand(0, -11.5, 0.5, -20); });
                await page.evaluate(() => __grass.frames(60));
                res[grass ? 'on' : 'off'] = await page.evaluate(() => __grass.cost(240));
                if (grass) res.stats = await page.evaluate(() => __grass.stats());
                await browser.close();
            }
            runs.push({ ...res, grassGpuMs: +(res.on.gpuMs - res.off.gpuMs).toFixed(3), grassCpuMs: +(res.on.cpuMs - res.off.cpuMs).toFixed(3) });
        }
        const best = runs.reduce((a, b) => (a.grassGpuMs <= b.grassGpuMs ? a : b));
        report.cost[tier] = { load: load(), size, view: 'child at (0, -11.5) facing the long grass', runs, grassGpuMs: best.grassGpuMs, grassCpuMs: best.grassCpuMs };
        console.log('cost', tier, JSON.stringify(report.cost[tier]));
        save();
    }
}

console.log('load', load());
save();

// ------------------------------------------------------------------------------------------------ helpers for the moving checks
async function shot(page) { return sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true }); }
function meanDiff(a, b, y0 = 0, y1 = 1) {
    const w = a.info.width, h = a.info.height;
    let sum = 0, n = 0;
    for (let y = Math.floor(h * y0); y < Math.floor(h * y1); y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 3; sum += Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2]); n += 3; }
    return sum / n;
}
/**
 * How much grass stands above the camera's height: the camera looks straight across at 0.25 m, so the share of
 * the picture's upper part (from 80 to 500 pixels above the horizon) that isn't sky is grass taller than that.
 */
function skyline(img) {
    const { data, info } = img;
    const horizon = Math.round(info.height / 2);
    let grass = 0, n = 0;
    for (let y = horizon - 500; y < horizon - 80; y++) {
        for (let x = 0; x < info.width; x++) {
            const o = (y * info.width + x) * 3; const r = data[o], b = data[o + 2];
            if (!(b > r + 25 && b > 120)) grass++;
            n++;
        }
    }
    return (100 * grass) / n;
}

// ------------------------------------------------------------------------------------------------ wind (W1)
if (ONLY.has('wind')) {
    const { browser, page } = await openPage({ query: '?still=1' });
    await page.evaluate(() => { __grass.stand(0, -11.5, 0.5, -20); });
    const at = async (t) => { await page.evaluate((tt) => __grass.setTime(tt), t); await page.evaluate(() => __grass.frames(3)); return shot(page); };
    const rows = [];
    for (const t of [10, 15, 20.8, 27.2, 40]) {
        const a = await at(t), b = await at(t + 0.5);
        rows.push({ t, change: +meanDiff(a, b, 0.4, 1).toFixed(2), gust: await page.evaluate((tt) => __grass.windAt(0, -20), t) });
    }
    report.wind = { load: load(), what: 'mean change of the picture under its top 40% between two moments half a second apart (0-255 a channel)', rows };
    console.log('wind', JSON.stringify(rows));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ jolt (W3)
if (ONLY.has('jolt')) {
    const { browser, page } = await openPage({ query: '?still=1' });
    // from the side, at grass height, across the long grass, the sky behind
    await page.evaluate(() => { __grass.lookFrom([12, 0.25, -20], [-12, 0.25, -20]); });
    const at = async (t) => { await page.evaluate((tt) => __grass.setTime(tt), t); await page.evaluate(() => __grass.frames(3)); return shot(page); };
    const t0 = 60;
    const calm = skyline(await at(t0 + 2.6));
    // the jolt sets off at t0 from 20 m away and reaches the field about 2.2 s later; peak about 2.6 s after it set off
    await page.evaluate((tt) => { __grass.setTime(tt); __grass.jolt(20, -20, 1.5, 3); }, t0);
    await page.evaluate(() => __grass.frames(2));
    const peakImg = await at(t0 + 2.6);
    const peak = skyline(peakImg);
    await page.screenshot({ path: path.join(SHOTS, 'jolt-peak-side.png') });
    const after = skyline(await at(t0 + 2.2 + 3 + 1.2 + 5));
    await page.evaluate((tt) => { __grass.calm(); __grass.setTime(tt); }, t0 + 2.2 + 3 + 1.2 + 5);
    await page.evaluate(() => __grass.frames(2));
    const calmAfter = skyline(await shot(page));
    await page.evaluate((tt) => __grass.setTime(tt), t0 + 2.6);
    await page.evaluate(() => __grass.frames(3));
    await page.screenshot({ path: path.join(SHOTS, 'jolt-calm-side.png') });
    report.jolt = { load: load(), what: 'per cent of the view above the horizon (camera at 0.25 m looking across the long grass) that is grass', calm: +calm.toFixed(1), peak: +peak.toFixed(1), lower: +(1 - peak / calm).toFixed(3), fiveSecondsAfter: +after.toFixed(1), calmThen: +calmAfter.toFixed(1) };
    console.log('jolt', JSON.stringify(report.jolt));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ trails (T1)
if (ONLY.has('trails')) {
    const { browser, page } = await openPage({ query: '' });
    const path0 = [{ x: -3, z: -12.5 }, { x: -1, z: -17 }, { x: 1.5, z: -22 }];
    const seconds = await page.evaluate((p) => __grass.walk(p, 1.2), path0);
    // mid-walk, from the follow camera: the lane the child presses runs from the camera to the child
    await page.waitForTimeout(6000);
    await page.screenshot({ path: path.join(SHOTS, 'trail-walking-follow-camera.png') });
    await page.waitForFunction(() => !__grass.walking(), null, { timeout: 60000 });
    const tEnd = await page.evaluate(() => __grass.time());
    // a spot passed about 2.5 s before the end, and one passed early
    const spot = { x: 0.5, z: -20 }, early = { x: -2.6, z: -13.4 };
    const samples = [];
    for (const wait of [0, 2, 5, 10, 15, 20]) {
        await page.evaluate((tt) => __grass.setTime(tt), tEnd + wait);
        await page.evaluate(() => __grass.frames(2));
        const s = await page.evaluate(([a, b]) => ({ late: __grass.sampleTrail(a.x, a.z), early: __grass.sampleTrail(b.x, b.z) }), [spot, early]);
        samples.push({ afterEnd: wait, late: +s.late.strength.toFixed(3), early: +s.early.strength.toFixed(3) });
        if (wait === 2) {
            await page.evaluate(() => __grass.lookFrom([3.5, 3.2, -11.5], [-0.5, 0, -18]));
            await page.evaluate(() => __grass.frames(3));
            await page.screenshot({ path: path.join(SHOTS, 'trail-2s.png') });
        }
        if (wait === 20) {
            await page.evaluate(() => __grass.frames(3));
            await page.screenshot({ path: path.join(SHOTS, 'trail-20s.png') });
        }
    }
    report.trails = { load: load(), walkSeconds: +seconds.toFixed(2), samples };
    console.log('trails', JSON.stringify(report.trails));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ ripple (R1)
if (ONLY.has('ripple')) {
    const { browser, page } = await openPage({ query: '?still=1' });
    const child = { x: 0, z: -9.5 }, goal = { x: 2, z: -21 };
    await page.evaluate(([c, g]) => { __grass.setTime(50); __grass.stand(c.x, c.z, g.x, g.z); }, [child, goal]);
    await page.evaluate(() => __grass.frames(3));
    const plan = await page.evaluate(([c, g]) => __grass.ripple(c, g), [child, goal]);
    const rows = [];
    for (let k = 0; k <= 8; k++) {
        const t = 50 + k * 0.25;
        await page.evaluate((tt) => __grass.setTime(tt), t);
        await page.evaluate(() => __grass.frames(2));
        const withR = await shot(page);
        const st = await page.evaluate(() => __grass.rippleNow());
        // the same moment without the ripple: hide it by moving the clock past its end, then back
        rows.push({ t: +(t - 50).toFixed(2), front: st ? +st.front.toFixed(2) : null, strength: st ? +st.strength.toFixed(2) : null, img: withR });
        if (k === 4) await page.screenshot({ path: path.join(SHOTS, 'ripple-mid.png') });
    }
    // the picture with no ripple at each moment, for the difference
    await page.evaluate((tt) => __grass.setTime(tt), 80);
    await page.evaluate(() => __grass.frames(2));
    for (const r of rows) {
        await page.evaluate((tt) => __grass.setTime(tt), 50 + r.t);
        await page.evaluate(() => __grass.frames(2));
        const without = await shot(page);
        // where the picture changed: the changed pixels' middle, in screen rows (a ripple running away from the camera rises)
        const { data, info } = r.img;
        let n = 0, sy = 0;
        for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) { const o = (y * info.width + x) * 3; const d = Math.abs(data[o] - without.data[o]) + Math.abs(data[o + 1] - without.data[o + 1]) + Math.abs(data[o + 2] - without.data[o + 2]); if (d > 30) { n++; sy += y; } }
        r.changed = n;
        r.changedRow = n ? Math.round(sy / n) : null;
        delete r.img;
    }
    const fronts = rows.filter((r) => r.front !== null && r.t > 0 && r.t <= 1.25);
    const speed = fronts.length > 1 ? (fronts[fronts.length - 1].front - fronts[0].front) / (fronts[fronts.length - 1].t - fronts[0].t) : null;
    report.ripple = { load: load(), from: child, to: goal, length: plan?.length, speed, rows };
    console.log('ripple', JSON.stringify(report.ripple));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ webkit (G1)
if (ONLY.has('webkit')) {
    const { browser, page, log, info } = await openPage({ browser: 'webkit', query: '?still=1' });
    await page.evaluate(() => { __grass.setTime(30); __grass.stand(0.6, -15.2, -1, -20); });
    await page.evaluate(() => __grass.frames(6));
    await page.screenshot({ path: path.join(SHOTS, 'webkit-inside.png') });
    const stats = await page.evaluate(() => __grass.stats());
    report.webkit = { version: browser.version(), info, stats, pageErrors: log.pageErrors, consoleErrors: log.consoleErrors.slice(0, 5), outside: log.outside };
    console.log('webkit', JSON.stringify({ version: browser.version(), deviceType: info.deviceType, isWebGPU: info.isWebGPU, failed: info.failed, planted: stats?.planted, errors: log.pageErrors.length + log.consoleErrors.length }));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ frames (P2)
if (ONLY.has('frames')) {
    const { browser, page } = await openPage({ query: '?tier=high' });
    await page.evaluate(() => { __grass.stand(-0.3, -9.5, 0, -14); });
    await page.evaluate(() => __grass.frames(90));
    // a 20 s walk: into the long grass, across it and back toward the roost, the follow camera behind
    await page.evaluate(() => __grass.walk([{ x: -0.3, z: -9.5 }, { x: 0.5, z: -16 }, { x: -4, z: -22 }, { x: 4, z: -24 }, { x: 6, z: -15 }, { x: 1, z: -11 }], 1.6));
    const times = await page.evaluate(() => __grass.frameTimes(20));
    const s = [...times].sort((a, b) => a - b);
    const pct = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    report.frames = {
        load: load(), frames: times.length,
        p50: +pct(0.5).toFixed(2), p95: +pct(0.95).toFixed(2), p99: +pct(0.99).toFixed(2), max: +s[s.length - 1].toFixed(2),
        under17: +(times.filter((t) => t < 17).length / times.length).toFixed(4), under20: +(times.filter((t) => t < 20).length / times.length).toFixed(4)
    };
    console.log('frames', JSON.stringify(report.frames));
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------------ device loss
if (ONLY.has('device')) {
    const { browser, context, page } = await openPage({ query: '?still=1' });
    await page.evaluate(() => { __grass.setTime(30); __grass.stand(0.6, -15.2, -1, -20); });
    await page.evaluate(() => __grass.frames(6));
    const before = await shot(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Browser.crashGpuProcess').catch((e) => console.log('crash call:', e.message));
    let restored = false;
    try { await page.waitForFunction(() => window.__grass.deviceEvents.includes('devicerestored'), null, { timeout: 20000 }); restored = true; } catch { /* not restored */ }
    await page.evaluate(() => __grass.frames(10)).catch(() => {});
    const after = await shot(page);
    await page.screenshot({ path: path.join(SHOTS, 'device-restored.png') });
    // the grass part of the picture (the lower 60%) against before: the sky's own picture (made by the page) may come back black, the grass must not
    const diff = meanDiff(before, after, 0.4, 1);
    report.device = { restored, events: await page.evaluate(() => window.__grass.deviceEvents), grassChange: +diff.toFixed(2), stats: await page.evaluate(() => __grass.stats()) };
    console.log('device', JSON.stringify(report.device));
    save();
    await browser.close();
}
