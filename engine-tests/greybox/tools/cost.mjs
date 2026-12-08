// cost.mjs: what each part of the light and air costs per frame, on the grey box's page, uncapped (the look-and-light
// skill, step 7: "Measure with the frame rate unlocked... cost parts one at a time"). For each view, the whole
// picture, then each part off in turn; three readings each, the quickest kept (the same view drifts by several per
// cent between runs). GPU ms from the engine's own timer (src/stage/frame.ts sample()).
//
//   node engine-tests/greybox/tools/cost.mjs [--tier high|low] [--size 1920x1080] [--time day|dawn]
//                                            [--shots eye-roost,eye-hill] [--seconds 2] [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { openPage, frames } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const tier = opt('tier', 'high');
const [width, height] = opt('size', tier === 'low' ? '1080x810' : '1920x1080').split('x').map(Number);
const time = opt('time', 'day');
const shots = opt('shots', 'eye-roost,eye-hill,island-from-above').split(',');
const seconds = Number(opt('seconds', '2'));
const extra = opt('query', '');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-world/look/cost')));
fs.mkdirSync(OUT, { recursive: true });

// each part off in turn (then on again); 'all' is the whole picture
const PARTS = [
    { name: 'all', off: async () => {}, on: async () => {} },
    { name: 'sky (dome, cloud sea, far islands, threads)', off: (p) => p.evaluate(() => window.__grey.hideNow('sky', true)), on: (p) => p.evaluate(() => window.__grey.hideNow('sky', false)) },
    { name: 'cloud sea', off: (p) => p.evaluate(() => window.__grey.hideNow('sea', true)), on: (p) => p.evaluate(() => window.__grey.hideNow('sea', false)) },
    { name: 'water', off: (p) => p.evaluate(() => window.__grey.hideNow('water', true)), on: (p) => p.evaluate(() => window.__grey.hideNow('water', false)) },
    { name: 'grass', off: (p) => p.evaluate(() => window.__grey.hideNow('grass', true)), on: (p) => p.evaluate(() => window.__grey.hideNow('grass', false)) },
    { name: 'sun shadows', off: (p) => p.evaluate(() => window.__grey.shadows(false)), on: (p) => p.evaluate(() => window.__grey.shadows(true)) },
    { name: 'bloom', off: (p) => p.evaluate(() => window.__grey.bloom(false)), on: (p) => p.evaluate(() => window.__grey.bloom(true)) },
    { name: 'drawn pieces (against their grey stand-ins)', off: (p) => p.evaluate(() => window.__grey.hideNow('drawn', true)), on: (p) => p.evaluate(() => window.__grey.hideNow('drawn', false)) }
];

const query = `?time=${time}&tier=${tier}${extra ? `&${extra.replace(/^\?/, '')}` : ''}`;
const { browser, page, info } = await openPage({ query, width, height, uncapped: true });
if (info.failed || !info.isWebGPU) { console.log('page failed', info); process.exit(2); }
await page.evaluate(() => window.__grey.caption(false));
const sample = async () => {
    let best = null;
    for (let i = 0; i < 5; i++) {
        const s = await page.evaluate((sec) => window.__grey.sample(sec), seconds);
        if (s.gpuMsAvg !== null && (best === null || s.gpuMsAvg < best.gpuMsAvg)) best = s;
    }
    return best;
};
const rows = [];
for (const shot of shots) {
    await page.evaluate((n) => { window.__grey.shot(n); window.__grey.caption(false); }, shot);
    await frames(page, 60);
    for (const part of [...PARTS, PARTS[0]]) {
        await part.off(page);
        await frames(page, 40);
        const s = await sample();
        await part.on(page);
        await frames(page, 10);
        rows.push({ shot, part: part.name, gpuMs: s ? +s.gpuMsAvg.toFixed(3) : null, cpuMs: s ? +s.cpuMsAvg.toFixed(3) : null, fps: s ? +s.fps.toFixed(1) : null, p95: s ? s.frameMsP95 : null });
        console.log(JSON.stringify(rows[rows.length - 1]));
    }
}
// what each part costs: the whole picture less the picture without it
const costs = [];
for (const shot of shots) {
    const alls = rows.filter((r) => r.shot === shot && r.part === 'all' && r.gpuMs !== null).sort((a, b) => a.gpuMs - b.gpuMs);
    const all = alls[0];
    for (const r of rows.filter((x) => x.shot === shot && x.part !== 'all')) costs.push({ shot, part: r.part, gpuMs: all && r.gpuMs !== null ? +(all.gpuMs - r.gpuMs).toFixed(3) : null });
}
const file = path.join(OUT, `cost-${tier}-${width}x${height}-${time}.json`);
fs.writeFileSync(file, JSON.stringify({ tier, size: [width, height], time, info, rows, costs }, null, 1));
console.log('costs (all less without):');
for (const c of costs) console.log(`  ${c.shot.padEnd(20)} ${c.part.padEnd(46)} ${c.gpuMs} ms`);
await browser.close();
