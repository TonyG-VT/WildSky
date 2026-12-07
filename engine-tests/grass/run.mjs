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
            const view = approaches(gearlings[i], [1.5], [0])[0];
            await page.evaluate(() => __grass.clearTrails());
            const before = await measureGearling(page, i, view, 40);
            // it is found: it starts following, and the grass round it parts (grass.part)
            await page.evaluate((ii) => { __grass.measureMode.set(null); __grass.setTime(40); __grass.part(ii, 0.55, 3); }, i);
            await page.evaluate(() => __grass.frames(2));
            await page.evaluate(() => { __grass.setTime(40.9); });
            await page.evaluate(() => __grass.frames(2));
            const after = await measureGearling(page, i, view, 40.9);
            await page.evaluate(() => __grass.measureMode.set(null));
            rows.push({
                gearling: gearlings[i].name,
                eyesBefore: before.bare.red > 0 ? +(before.grassy.red / before.bare.red).toFixed(3) : null,
                eyesAfter: after.bare.red > 0 ? +(after.grassy.red / after.bare.red).toFixed(3) : null,
                eyesPixels: after.bare.red
            });
            await page.evaluate(([vv]) => { __grass.setTime(40.9); __grass.stand(vv.child[0], vv.child[1], vv.target[0], vv.target[1]); }, [view]);
            await page.evaluate(() => __grass.frames(3));
            await page.screenshot({ path: path.join(SHOTS, `near-${tier}-${gearlings[i].name}.png`) });
        }
        report.near[tier] = { load: load(), rows };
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
