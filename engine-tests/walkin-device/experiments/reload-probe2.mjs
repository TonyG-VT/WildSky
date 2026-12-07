#!/usr/bin/env node
// Like reload-probe.mjs, but the page keeps a live WebGPU device drawing to a canvas every frame (as a game
// does) and makes a new one when it is lost, so Chrome sees a page whose device was lost.
//   node reload-probe2.mjs [--no-block]
import { chromium } from 'playwright';
const noBlock = process.argv.includes('--no-block');
const args = ['--enable-unsafe-webgpu'];
if (noBlock) args.push('--disable-domain-blocking-for-3d-apis');
const browser = await chromium.launch({ headless: true, channel: 'chromium', args });
const PAGE = `<!doctype html><html><body><canvas id=c width=320 height=180></canvas><script>
const log = []; window.__log = log;
async function live() {
  const a = await navigator.gpu.requestAdapter(); if (!a) { log.push('no adapter'); return; }
  const d = await a.requestDevice(); log.push('device');
  const ctx = document.getElementById('c').getContext('webgpu');
  ctx.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
  let alive = true;
  d.lost.then((info) => { alive = false; log.push('lost ' + info.reason); setTimeout(live, 50); });
  const frame = () => { if (!alive) return; const e = d.createCommandEncoder(); const p = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: Math.random(), g: 0.3, b: 0.5, a: 1 } }] }); p.end(); d.queue.submit([e.finish()]); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
live();
window.__probe = async () => { try { const a = await navigator.gpu.requestAdapter(); if (!a) return 'no adapter'; await a.requestDevice(); return 'adapter+device ok'; } catch (e) { return 'error ' + e.message; } };
</script></body></html>`;
async function newPage(ctx, origin) {
    await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const p = await ctx.newPage(); await p.goto(origin + '/x.html'); await p.waitForTimeout(500); return p;
}
const ctx = await browser.newContext();
let page = await newPage(ctx, 'http://localhost');
const cdp = await browser.newBrowserCDPSession();
const say = async (label, p) => console.log(label.padEnd(44), await p.evaluate(() => window.__probe()), JSON.stringify(await p.evaluate(() => window.__log)));
await say('start', page);
for (let i = 1; i <= 3; i++) {
    await cdp.send('Browser.crashGpuProcess').catch((e) => console.log('crash:', e.message));
    await page.waitForTimeout(3000);
    await say(`crash ${i}: same page after 3 s`, page);
    await page.waitForTimeout(12000);
    await say(`crash ${i}: same page 15 s after`, page);
    if (i === 2) {
        await page.reload(); await page.waitForTimeout(800); await say(`crash ${i}: same page reloaded`, page);
        const p2 = await newPage(ctx, 'http://localhost'); await say(`crash ${i}: new page, same site`, p2); await p2.close();
        const c3 = await browser.newContext(); const p3 = await newPage(c3, 'http://127.0.0.1'); await say(`crash ${i}: new context, other site`, p3); await c3.close();
        await page.waitForTimeout(60000);
        await page.reload(); await page.waitForTimeout(800); await say(`crash ${i}: reloaded 60 s later`, page);
    }
}
await browser.close();
