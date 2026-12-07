// A first look: opens the page, prints what it got, takes one picture from the follow camera at the long grass.
import path from 'node:path';
import { openPage } from './serve.mjs';
const out = process.argv[2] ?? '/Users/tony.guillaro/ai-runs/aetherwild-demo/shots/grass';
const query = process.argv[3] ?? '';
const { browser, page, log, info } = await openPage({ query });
console.log(JSON.stringify(info, null, 1));
await page.evaluate(() => { __grass.stand(0, -9.5, 0, -20); });
await page.evaluate(() => __grass.frames(30));
await page.screenshot({ path: path.join(out, `smoke${query.replace(/[^a-z0-9]+/gi, '-')}.png`) });
console.log(JSON.stringify(await page.evaluate(() => __grass.stats())));
console.log(JSON.stringify(log));
await browser.close();
