// Pictures from set cameras, for judging the look by eye: node engine-tests/grass/look.mjs [query] [names...]
import path from 'node:path';
import { openPage } from './serve.mjs';
const out = '/Users/tony.guillaro/ai-runs/aetherwild-demo/shots/grass';
const query = process.argv[2] ?? '';
const only = process.argv.slice(3);
const VIEWS = {
    approach: { stand: [0, -9.5, 0, -20] },
    edge: { stand: [0, -12.2, 0, -20] },
    inside: { stand: [0.6, -15.2, -1, -20] },
    side: { from: [6, 0.35, -18], to: [0, 0.25, -18] },
    low: { from: [0.5, 0.55, -13.2], to: [-0.5, 0.2, -18.5] },
    lawn: { from: [6, 1.3, 5], to: [9, 0, 9] },
    field: { from: [14, 4.5, -6], to: [0, 0, -20] },
    island: { from: [30, 22, 30], to: [-5, 0, -5] },
};
const { browser, page, info } = await openPage({ query });
if (info.failed) { console.log(info); process.exit(1); }
await page.evaluate(() => __grass.setTime(30));
for (const [name, v] of Object.entries(VIEWS)) {
    if (only.length && !only.includes(name)) continue;
    if (v.stand) await page.evaluate((a) => { __grass.lookFrom(null); __grass.stand(...a); }, v.stand);
    else await page.evaluate(([f, t]) => { __grass.lookFrom(f, t); }, [v.from, v.to]);
    await page.evaluate(() => __grass.frames(6));
    await page.screenshot({ path: path.join(out, `look-${name}${query.replace(/[^a-z0-9]+/gi, '-')}.png`) });
    console.log('wrote', name);
}
await browser.close();
