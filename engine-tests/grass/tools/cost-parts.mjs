// The grass's GPU cost part by part in one uncapped session (relative numbers on a busy Mac).
import { openPage } from '../serve.mjs';
const tier = process.argv[2] ?? 'high';
const size = tier === 'low' ? '1280x720' : '1920x1080';
const { browser, page } = await openPage({ query: `?tier=${tier}&size=${size}`, uncapped: true });
await page.evaluate(() => { __grass.stand(0, -11.5, 0.5, -20); });
await page.evaluate(() => __grass.frames(60));
const cases = [
    ['all', { tall: true, short: true, shadows: true }],
    ['none', { tall: false, short: false, shadows: true }],
    ['tall only', { tall: true, short: false, shadows: true }],
    ['lawn only', { tall: false, short: true, shadows: true }],
    ['all, no shadows', { tall: true, short: true, shadows: false }],
    ['all again', { tall: true, short: true, shadows: true }]
];
for (const [name, o] of cases) {
    await page.evaluate((oo) => __grass.debugParts(oo), o);
    await page.evaluate(() => __grass.frames(30));
    const c = await page.evaluate(() => __grass.cost(200));
    console.log(name.padEnd(18), 'gpu', c.gpuMs.toFixed(2), 'cpu', c.cpuMs.toFixed(2));
}
await browser.close();
