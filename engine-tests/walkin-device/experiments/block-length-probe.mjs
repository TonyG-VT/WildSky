#!/usr/bin/env node
// After the second GPU crash in a page, Chrome blocks that site's graphics for reloads the page starts itself.
// How long? The page reloads itself every 5 s (script) and says whether it got WebGPU, for up to 120 s.
// With --same, the page doesn't reload: the same document asks every 5 s (can a blocked page come back by itself?).
import { chromium } from 'playwright';
const PAGE = `<!doctype html><html><body><canvas id=c width=320 height=180></canvas><script>
const log = []; window.__log = log;
async function live() {
  const a = await navigator.gpu.requestAdapter(); if (!a) { log.push('no adapter'); return; }
  const d = await a.requestDevice(); log.push('device');
  const ctx = document.getElementById('c').getContext('webgpu');
  ctx.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
  let alive = true;
  d.lost.then((info) => { alive = false; log.push('lost ' + info.reason); setTimeout(live, 50); });
  const frame = () => { if (!alive) return; const e = d.createCommandEncoder(); const p = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0.2, g: 0.3, b: 0.5, a: 1 } }] }); p.end(); d.queue.submit([e.finish()]); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
live();
</script></body></html>`;
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const ctx = await browser.newContext();
await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
const page = await ctx.newPage(); await page.goto('http://localhost/x.html'); await page.waitForTimeout(800);
const cdp = await browser.newBrowserCDPSession();
await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
await page.waitForTimeout(2500);
await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
const t0 = Date.now();
for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(5000);
    if (process.argv.includes('--same')) await page.evaluate(async () => { const a = await navigator.gpu.requestAdapter(); window.__log.push(a ? 'device' : 'no adapter (same page)'); });
    else await page.evaluate(() => setTimeout(() => location.reload(), 0));
    await page.waitForTimeout(1200);
    const log = await page.evaluate(() => window.__log.slice(-1)).catch(() => ['?']);
    console.log(`+${Math.round((Date.now() - t0) / 1000)} s: the page's own reload -> ${JSON.stringify(log)}`);
    if (log.includes('device')) break;
}
await browser.close();
