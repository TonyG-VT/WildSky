#!/usr/bin/env node
// Diagnostic: the proof page in Chromium, a loss while loading (back in place), then a second loss while the
// Gearlings follow (the page reopens itself). Then every 2 s for 40 s: can the reopened page, and a brand-new
// page of the same site, get a WebGPU adapter?
import { openRun, waitReady, loseDevice, newSalt } from '../run.mjs';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const run = await openRun({ browserName: 'chromium', query: `mode=session&warm=plan&salt=${newSalt()}` });
const t0 = Date.now();
const ask = (p) => p.evaluate(async () => { try { const a = await navigator.gpu.requestAdapter(); return a ? 'adapter' : 'null'; } catch (e) { return 'error ' + e.message; } }).catch((e) => 'eval error ' + e.message.split('\n')[0]);
await run.page.waitForFunction(() => window.__proof && window.__proof.phase === 'warming', null, { timeout: 240000, polling: 20 });
await pause(250);
await loseDevice(run);
console.log('loss 1 at', Date.now() - t0);
await waitReady(run);
console.log('ready at', Date.now() - t0, 'reopened?', await run.page.evaluate(() => window.__proof.reopened));
await pause(20000);
await loseDevice(run);
console.log('loss 2 at', Date.now() - t0);
for (let i = 0; i < 20; i++) {
    await pause(2000);
    const st = await run.page.evaluate(() => ({ reopened: window.__proof?.reopened, problem: window.__proof?.problem, ready: window.__proof?.ready, tries: window.__proof?.adapterTries, errors: window.__proof?.errors?.slice(0, 2) })).catch(() => null);
    const fresh = await run.context.newPage();
    await fresh.goto('http://localhost/page/build/missing.html').catch(() => undefined);
    const other = await ask(fresh);
    await fresh.close();
    console.log(`+${Date.now() - t0} ms: navs ${run.navigations.length}, page ${JSON.stringify(st)}, same page asks: ${await ask(run.page)}, new page asks: ${other}`);
}
await run.browser.close();
