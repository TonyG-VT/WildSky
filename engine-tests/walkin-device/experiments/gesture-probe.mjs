#!/usr/bin/env node
// After the second GPU crash in a page (Chrome blocks its graphics), does a reload started by the page's own script
// get WebGPU back, and does a reload started by a tap? Each in its own fresh browser.
import { chromium } from 'playwright';
const PAGE = `<!doctype html><html><body><button id=b onclick="location.reload()" style="width:200px;height:80px">Try again</button>
<canvas id=c width=320 height=180></canvas><script>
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
for (const how of ['script', 'script', 'tap', 'tap']) {
    const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
    const ctx = await browser.newContext();
    await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const page = await ctx.newPage(); await page.goto('http://localhost/x.html'); await page.waitForTimeout(800);
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
    await page.waitForTimeout(2500);
    await cdp.send('Browser.crashGpuProcess').catch(() => undefined);
    await page.waitForTimeout(2000);
    const blocked = await page.evaluate(() => window.__log.slice());
    if (how === 'script') await page.evaluate(() => setTimeout(() => location.reload(), 0));
    else await page.click('#b');
    await page.waitForTimeout(2500);
    const after = await page.evaluate(() => window.__log.slice()).catch((e) => 'eval: ' + e.message.split('\n')[0]);
    console.log(`${how} reload 2 s after the second crash: before ${JSON.stringify(blocked)} | after the reload ${JSON.stringify(after)}`);
    await browser.close();
}
