#!/usr/bin/env node
// After the second GPU crash in a page (Chrome gives that page no adapter), how soon can a reload of the page
// get one? Each delay in its own fresh browser: crash, let the page make a new device, crash again, wait D, reload.
//   node reload-delay-probe.mjs 0 1 3 6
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
for (const d of process.argv.slice(2).map(Number)) {
    const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
    const ctx = await browser.newContext();
    await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const page = await ctx.newPage(); await page.goto('http://localhost/x.html'); await page.waitForTimeout(800);
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
    await page.waitForTimeout(2000);
    const after1 = await page.evaluate(() => window.__log.slice());
    await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
    await page.waitForTimeout(d * 1000);
    await page.reload(); await page.waitForTimeout(1500);
    const reloaded = await page.evaluate(() => window.__log.slice());
    await page.waitForTimeout(4000);
    await page.reload(); await page.waitForTimeout(1500);
    const again = await page.evaluate(() => window.__log.slice());
    console.log(`delay ${d}s: after crash 1 ${JSON.stringify(after1)} | reloaded ${JSON.stringify(reloaded)} | reloaded 5.5 s later ${JSON.stringify(again)}`);
    await browser.close();
}
