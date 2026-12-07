#!/usr/bin/env node
// WebKit: after this browser's GPU process is killed, can a new iframe's navigator.gpu give an adapter, and can
// a device from it draw into the top page's canvas? (If so, a page could come back without a reload.)
import { execFileSync } from 'node:child_process';
import { webkit } from 'playwright';
const gpuPids = () => execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).split('\n')
    .filter((l) => /ms-playwright\/webkit.*com\.apple\.WebKit\.GPU/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
const before = new Set(gpuPids());
const browser = await webkit.launch({ headless: true });
const PAGE = `<!doctype html><html><body><canvas id=c width=64 height=64></canvas><script>
window.__try = async () => {
  const out = {};
  const a0 = await navigator.gpu.requestAdapter(); out.top = !!a0;
  const f = document.createElement('iframe'); f.src = '/frame.html'; document.body.appendChild(f);
  await new Promise((r) => f.onload = r);
  try {
    const a = await f.contentWindow.navigator.gpu.requestAdapter(); out.iframe = !!a;
    if (a) {
      const d = await a.requestDevice(); out.device = true;
      const ctx = document.getElementById('c').getContext('webgpu');
      ctx.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
      const e = d.createCommandEncoder(); const p = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 0, b: 0, a: 1 } }] }); p.end(); d.queue.submit([e.finish()]);
      out.drew = true;
    }
  } catch (err) { out.error = err.message; }
  f.remove();
  return out;
};
(async () => { const a = await navigator.gpu.requestAdapter(); const d = await a.requestDevice(); window.__d = d; d.lost.then((i) => { window.__lost = i.reason; }); })();
</script></body></html>`;
const ctx = await browser.newContext();
await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: r.request().url().endsWith('frame.html') ? '<!doctype html><html><body></body></html>' : PAGE }));
const page = await ctx.newPage(); await page.goto('http://localhost/x.html'); await page.waitForTimeout(1000);
console.log('before kill', JSON.stringify(await page.evaluate(() => window.__try())));
const mine = gpuPids().filter((p) => !before.has(p));
if (mine.length === 1) process.kill(mine[0], 'SIGKILL'); else console.log('GPU pids not clear', mine);
await page.waitForTimeout(3000);
console.log('lost reason', await page.evaluate(() => window.__lost));
console.log('after kill', JSON.stringify(await page.evaluate(() => window.__try())));
await page.waitForTimeout(5000);
console.log('after kill +5 s', JSON.stringify(await page.evaluate(() => window.__try())));
await browser.close();
