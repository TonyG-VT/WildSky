// light-cards.mjs: measures the light on the grey box's grey cards (albedo 0.35: flat in the sun, flat in shade,
// standing toward and away from the sun, an overhang's underside), for the look's own numbers or for tries, so the
// light can be tuned against the passed frames' measured values (src/world/sky/look.ts). Pictures and numbers go
// to OUT; the numbers are the look-and-light skill's regions.mjs readings (Rec. 709 gray of the sRGB picture, %).
//
//   node engine-tests/greybox/tools/light-cards.mjs --time day|dawn [--tries FILE.json] [--out DIR]
// FILE.json: [{ "name": "a", "day": { "sunIntensity": 1.2 } }, ...] (partial look records, src/world/sky/look.ts)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage, frames } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const time = opt('time', 'day');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-world/look/calib')));
const tries = opt('tries', null) ? JSON.parse(fs.readFileSync(opt('tries'), 'utf8')) : [{ name: 'look' }];
const REGIONS = path.join(process.env.HOME, '.claude/skills/look-and-light/scripts/regions.mjs');
fs.mkdirSync(OUT, { recursive: true });

const { browser, page, info } = await openPage({ query: `?time=${time}&hide=people` });
if (info.failed || !info.isWebGPU) { console.log('page failed', info); process.exit(2); }
await page.evaluate(() => { window.__grey.caption(false); window.__grey.cards(true); window.__grey.shot('calib'); window.__grey.caption(false); });
const rows = [];
for (const t of tries) {
    await page.evaluate((p) => window.__grey.tune(p), { dawn: t.dawn ?? {}, day: t.day ?? {} });
    await frames(page, 45);
    const boxes = await page.evaluate(() => window.__grey.cardBoxes());
    const file = path.join(OUT, `${time}-${t.name}.png`);
    await page.screenshot({ path: file });
    // the middle of each card's box (a quarter in from each side), so the ground round it is left out
    const regs = Object.entries(boxes).filter(([n]) => /card\.(flat|wall|overhang)/.test(n)).map(([n, b]) => {
        const [x, y, w, h] = b;
        const cx = Math.round(x + w * 0.3), cy = Math.round(y + h * (n.includes('overhang') ? 0.55 : 0.3)), cw = Math.max(4, Math.round(w * 0.4)), ch = Math.max(3, Math.round(h * (n.includes('overhang') ? 0.25 : 0.4)));
        return `${n.replace('card.', '')}:${cx},${cy},${cw},${ch}`;
    });
    const res = JSON.parse(execFileSync(process.execPath, [REGIONS, file, ...regs, '--json']).toString());
    const row = { name: t.name, ...Object.fromEntries((res.regions ?? res).map((r) => [r.name, `${r.mean.toFixed(1)}% ${r.colour}`])) };
    rows.push(row);
    console.log(JSON.stringify(row));
}
fs.writeFileSync(path.join(OUT, `${time}.json`), JSON.stringify(rows, null, 1));
await browser.close();
