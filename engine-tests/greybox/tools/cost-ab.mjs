// cost-ab.mjs: what one feature costs per frame, priced as an A/B pair of whole pages (the look-and-light skill,
// step 7: uncapped, one part at a time; the playcanvas-web skill's older-device method: the same view drifts by
// several per cent between runs, so the pages are taken in turn, A B A B ..., and the quickest of five readings of each
// is kept). Unlike cost.mjs, which hides a part on one page, this compares two pages whose shaders differ: A is built
// without the feature at all, B with it (for the cloud shadows: ?clouds=none against the game's own page).
//
//   node engine-tests/greybox/tools/cost-ab.mjs [--a '?clouds=none'] [--b ''] [--tier high|low] [--size 1920x1080]
//        [--time midday] [--shots eye-roost,eye-hill,island-from-above] [--rounds 3] [--seconds 2] [--out DIR] [--name NAME]
import fs from 'node:fs';
import path from 'node:path';
import { openPage, frames, buildPage } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const A = opt('a', '?clouds=none').replace(/^\?/, '');
const B = opt('b', '').replace(/^\?/, '');
const tier = opt('tier', 'high');
const [width, height] = opt('size', tier === 'low' ? '1080x810' : '1920x1080').split('x').map(Number);
const time = opt('time', 'midday');
const shots = opt('shots', 'eye-roost,eye-hill,island-from-above').split(',');
const rounds = Number(opt('rounds', '3'));
const seconds = Number(opt('seconds', '2'));
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-world/time/cost')));
const name = opt('name', 'cloud-shadows');
fs.mkdirSync(OUT, { recursive: true });
buildPage();

async function reading(extra) {
    const query = `?time=${time}&tier=${tier}${extra ? `&${extra}` : ''}`;
    const { browser, page, info } = await openPage({ query, width, height, uncapped: true, build: false });
    if (info.failed || !info.isWebGPU) { await browser.close(); throw new Error(`page failed: ${JSON.stringify(info).slice(0, 300)}`); }
    await page.evaluate(() => window.__grey.caption(false));
    const out = {};
    for (const shot of shots) {
        await page.evaluate((n) => { window.__grey.shot(n); window.__grey.caption(false); }, shot);
        await frames(page, 90);
        const got = [];
        for (let i = 0; i < 5; i++) {
            const s = await page.evaluate((sec) => window.__grey.sample(sec), seconds);
            if (s.gpuMsAvg !== null) got.push(s);
        }
        got.sort((a, b) => a.gpuMsAvg - b.gpuMsAvg);
        out[shot] = { gpuMin: +got[0].gpuMsAvg.toFixed(3), gpuMedian: +got[Math.floor(got.length / 2)].gpuMsAvg.toFixed(3), cpuMin: +Math.min(...got.map((g) => g.cpuMsAvg)).toFixed(3) };
    }
    const clouds = await page.evaluate(() => window.__grey.cloudsState());
    await browser.close();
    return { out, clouds };
}

const load = () => { try { return fs.readFileSync('/proc/loadavg', 'utf8'); } catch { return null; } };
const rows = [];
for (let r = 0; r < rounds; r++) {
    for (const [label, extra] of [['A', A], ['B', B]]) {
        const { out, clouds } = await reading(extra);
        rows.push({ round: r + 1, page: label, query: extra, ...out, clouds: clouds.installed ? { strength: clouds.strength, map: clouds.map } : 'not installed' });
        console.log(JSON.stringify(rows[rows.length - 1]));
    }
}
// per view: the quickest A and the quickest B over all rounds, and the median difference of the rounds' pairs
const result = {};
for (const shot of shots) {
    const a = rows.filter((x) => x.page === 'A').map((x) => x[shot].gpuMin);
    const b = rows.filter((x) => x.page === 'B').map((x) => x[shot].gpuMin);
    const pairs = a.map((v, i) => +(b[i] - v).toFixed(3)).sort((x, y) => x - y);
    result[shot] = { aMin: Math.min(...a), bMin: Math.min(...b), minDiff: +(Math.min(...b) - Math.min(...a)).toFixed(3), pairDiffs: pairs, medianPairDiff: pairs[Math.floor(pairs.length / 2)] };
}
const file = path.join(OUT, `cost-ab-${name}-${tier}-${width}x${height}-${time}.json`);
fs.writeFileSync(file, JSON.stringify({ a: A, b: B, tier, size: [width, height], time, shots, rounds, rows, result, load: load() }, null, 1));
console.log('result (B less A, GPU ms):');
for (const [shot, r] of Object.entries(result)) console.log(`  ${shot.padEnd(20)} A ${r.aMin}  B ${r.bMin}  quickest-to-quickest ${r.minDiff}  pairs ${r.pairDiffs.join(' ')}`);
console.log('wrote', file);
