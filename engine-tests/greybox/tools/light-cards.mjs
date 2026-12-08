// light-cards.mjs: measures the light on the grey box's grey cards (albedo 0.35: flat in the sun, flat in shade,
// standing toward and away from the sun, an overhang's underside), for the look's own numbers or for tries, so the
// light can be tuned against the passed frames' measured values (src/world/sky/look.ts). Pictures and numbers go
// to OUT; the numbers are the look-and-light skill's regions.mjs readings (Rec. 709 gray of the sRGB picture, %).
//
//   node engine-tests/greybox/tools/light-cards.mjs --time day|dawn|midday|afternoon|golden-hour|dusk [--tries FILE.json] [--out DIR] [--jpeg]
// FILE.json: [{ "name": "a", "day": { "sunIntensity": 1.2 } }, ...] (partial look records, src/world/sky/look.ts);
// for a time by name, the record goes under its name: [{ "name": "a", "golden-hour": { "sunIntensity": 2 } }].
// The cards are lifted 25 m into open air for a low sun (dawn, golden hour, dusk), out of the island's long shadows.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage, frames } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const time = opt('time', 'day');
const LOW = ['dawn', 'golden-hour', 'dusk'];
const NAMED = ['midday', 'afternoon', 'golden-hour', 'dusk'];
const lift = Number(opt('lift', LOW.includes(time) ? '25' : '0'));
const jpeg = args.includes('--jpeg');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-world/look/calib')));
const tries = opt('tries', null) ? JSON.parse(fs.readFileSync(opt('tries'), 'utf8')) : [{ name: 'look' }];
const REGIONS = path.join(process.env.HOME, '.claude/skills/look-and-light/scripts/regions.mjs');
fs.mkdirSync(OUT, { recursive: true });

// the drifting cloud shadows off: the cards measure the light itself, the same on every run
const { browser, page, info } = await openPage({ query: `?time=${time}&hide=people&clouds=0` });
if (info.failed || !info.isWebGPU) { console.log('page failed', info); process.exit(2); }
await page.evaluate((l) => { window.__grey.caption(false); window.__grey.cards(true, l); window.__grey.shot('calib'); window.__grey.caption(false); }, lift);
const rows = [];
for (const t of tries) {
    if (NAMED.includes(time)) await page.evaluate(([n, p]) => window.__grey.tuneTime({ [n]: p }), [time, t[time] ?? {}]);
    else await page.evaluate((p) => window.__grey.tune(p), { dawn: t.dawn ?? {}, day: t.day ?? {} });
    await frames(page, 45);
    // the cards turned to this try's sun (a try may move it)
    await page.evaluate((l) => { window.__grey.cards(true, l); window.__grey.shot('calib'); window.__grey.caption(false); }, lift);
    await frames(page, 30);
    const boxes = await page.evaluate(() => window.__grey.cardBoxes());
    const file = path.join(OUT, `${time}-${t.name}.${jpeg ? 'jpg' : 'png'}`);
    await page.screenshot(jpeg ? { path: file, type: 'jpeg', quality: 92 } : { path: file });
    // a small box round the middle of each card's measured face (the page projects it)
    const regs = Object.entries(boxes).map(([n, b]) => `${n}:${b[0]},${b[1]},${b[2]},${b[3]}`);
    const res = JSON.parse(execFileSync(process.execPath, [REGIONS, file, ...regs, '--json']).toString());
    const row = { name: t.name, ...Object.fromEntries((res.regions ?? res).map((r) => [r.name, `${r.mean.toFixed(1)}% ${r.colour}`])) };
    rows.push(row);
    console.log(JSON.stringify(row));
}
fs.writeFileSync(path.join(OUT, `${time}.json`), JSON.stringify(rows, null, 1));
await browser.close();
