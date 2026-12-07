#!/usr/bin/env node
// WebKit: kill the GPU process that belongs to this browser (new since launch, by pid), then see what the page
// sees (device.lost? errors?), and whether the same page, a reload or a new page gets WebGPU again.
import { execFileSync } from 'node:child_process';
import { webkit } from 'playwright';
const gpuPids = () => execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).split('\n')
    .filter((l) => /ms-playwright\/webkit.*com\.apple\.WebKit\.GPU/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
const before = new Set(gpuPids());
const browser = await webkit.launch({ headless: true });
const PAGE = `<!doctype html><html><body><canvas id=c width=320 height=180></canvas><script>
const log = []; window.__log = log; let frames = 0; window.__frames = () => frames;
window.addEventListener('error', (e) => log.push('window error: ' + e.message));
async function live() {
  const a = await navigator.gpu.requestAdapter(); if (!a) { log.push('no adapter'); return; }
  const d = await a.requestDevice(); log.push('device');
  d.addEventListener('uncapturederror', (e) => log.push('uncapturederror: ' + e.error.message));
  const ctx = document.getElementById('c').getContext('webgpu');
  ctx.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
  let alive = true;
  d.lost.then((info) => { alive = false; log.push('lost ' + info.reason + ' ' + info.message); setTimeout(live, 50); });
  const frame = () => { if (!alive) return; try { const e = d.createCommandEncoder(); const p = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0.2, g: 0.3, b: 0.5, a: 1 } }] }); p.end(); d.queue.submit([e.finish()]); frames++; } catch (err) { if (!window.__threw) { window.__threw = true; log.push('frame threw: ' + err.message); } } requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
live();
window.__probe = async () => { try { const a = await navigator.gpu.requestAdapter(); if (!a) return 'no adapter'; await a.requestDevice(); return 'adapter+device ok'; } catch (e) { return 'error ' + e.message; } };
</script></body></html>`;
const ctx = await browser.newContext();
await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
const page = await ctx.newPage(); await page.goto('http://localhost/x.html'); await page.waitForTimeout(1000);
const say = async (label, p) => console.log(label.padEnd(40), await p.evaluate(() => window.__probe()), 'frames', await p.evaluate(() => window.__frames()), JSON.stringify(await p.evaluate(() => window.__log)));
await say('start', page);
const mine = gpuPids().filter((p) => !before.has(p));
console.log('my GPU pid(s):', mine);
for (let i = 1; i <= 2; i++) {
    const now = gpuPids().filter((p) => !before.has(p));
    if (now.length !== 1) { console.log('not exactly one GPU process of mine:', now); break; }
    process.kill(now[0], 'SIGKILL');
    await page.waitForTimeout(3000);
    await say(`kill ${i}: same page after 3 s`, page);
    await page.waitForTimeout(7000);
    await say(`kill ${i}: same page after 10 s`, page);
    await page.reload(); await page.waitForTimeout(1500);
    await say(`kill ${i}: same page reloaded`, page);
    const p2 = await ctx.newPage(); await p2.goto('http://localhost/y.html'); await p2.waitForTimeout(1500);
    await say(`kill ${i}: new page`, p2); await p2.close();
}
await browser.close();
