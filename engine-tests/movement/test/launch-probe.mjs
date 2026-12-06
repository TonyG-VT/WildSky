import { chromium } from 'playwright';
for (const opts of [{ headless: true }, { headless: true, channel: 'chromium' }, { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] }]) {
  try { const b = await chromium.launch(opts); const p = await b.newPage(); const gpu = await p.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? 'adapter' : 'none'; }); console.log(JSON.stringify(opts), 'OK', b.version(), gpu); await b.close(); }
  catch (e) { console.log(JSON.stringify(opts), 'FAIL', String(e).split('\n')[0]); }
}
