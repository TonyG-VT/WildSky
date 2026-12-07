import { openPage } from '../serve.mjs';
for (const tier of ['high', 'low']) {
    const { browser, page, info } = await openPage({ query: `?still=1&tier=${tier}` });
    const stats = await page.evaluate(() => __grass.stats());
    console.log(tier, JSON.stringify({ plantMs: info.plant.ms, results: info.plant.results, stats }));
    await browser.close();
}
