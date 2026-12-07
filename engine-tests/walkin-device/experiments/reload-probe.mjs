#!/usr/bin/env node
// After a GPU crash in Playwright's Chromium, can the page get WebGPU again by reloading, or in a new page,
// or in a new browser context? (Chrome blocks 3D APIs for a page's site after GPU resets.)
//   node reload-probe.mjs [--no-block]
import { chromium } from 'playwright';
const noBlock = process.argv.includes('--no-block');
const args = ['--enable-unsafe-webgpu'];
if (noBlock) args.push('--disable-domain-blocking-for-3d-apis');
const browser = await chromium.launch({ headless: true, channel: 'chromium', args });
const PAGE = `<!doctype html><html><body><script>
window.__probe = async () => { try { const a = await navigator.gpu.requestAdapter(); if (!a) return 'no adapter'; const d = await a.requestDevice(); return 'adapter+device ok'; } catch (e) { return 'error ' + e.message; } };
</script></body></html>`;
async function newPage(ctx, origin) {
    await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const p = await ctx.newPage(); await p.goto(origin + '/x.html'); return p;
}
const ctx = await browser.newContext();
const page = await newPage(ctx, 'http://localhost');
const cdp = await browser.newBrowserCDPSession();
const say = async (label, p) => console.log(label.padEnd(44), await p.evaluate(() => window.__probe()));
await say('start', page);
for (let i = 1; i <= 3; i++) {
    await cdp.send('Browser.crashGpuProcess').catch((e) => console.log('crash:', e.message));
    await page.waitForTimeout(3000);
    await say(`crash ${i}: same page after 3 s`, page);
    await page.reload(); await say(`crash ${i}: same page reloaded`, page);
    const p2 = await newPage(ctx, 'http://localhost'); await say(`crash ${i}: new page, same site`, p2); await p2.close();
    const c3 = await browser.newContext(); const p3 = await newPage(c3, 'http://127.0.0.1'); await say(`crash ${i}: new context, other site`, p3); await c3.close();
    await page.waitForTimeout(12000);
    await say(`crash ${i}: same page 15 s after`, page);
}
await browser.close();
