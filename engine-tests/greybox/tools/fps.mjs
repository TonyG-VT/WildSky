// fps.mjs: the Mac's speed gate on the grey box's page (aetherwild docs/performance.md: "60 fps steady on this Mac
// (95% of frames under 17 ms, 99% under 20 ms)"), with the frame rate capped as a player has it. The walk from the
// roost into the long grass is played back in real time with the real controller's recorded path and the follow
// camera, and every frame's time is read from the browser's own animation frames; then two still views.
//
//   node engine-tests/greybox/tools/fps.mjs [--tier high|low] [--size 1920x1080] [--time day|dawn] [--browser chromium|webkit] [--seconds 20]
import fs from 'node:fs';
import path from 'node:path';
import { openPage, frames } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const tier = opt('tier', 'high');
const [width, height] = opt('size', tier === 'low' ? '1080x810' : '1920x1080').split('x').map(Number);
const time = opt('time', 'day');
const browserKind = opt('browser', 'chromium');
const seconds = Number(opt('seconds', '20'));
const extra = opt('query', '');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-world/look/cost')));
fs.mkdirSync(OUT, { recursive: true });

const { browser, page, info, log } = await openPage({ browser: browserKind, query: `?time=${time}&tier=${tier}${extra ? `&${extra.replace(/^\?/, '')}` : ''}`, width, height });
if (info.failed || !info.isWebGPU) { console.log('page failed or not WebGPU', info); await browser.close(); process.exit(2); }
await page.evaluate(() => window.__grey.caption(false));
const stats = (ms) => {
    const s = [...ms].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    return { frames: s.length, p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), max: +s[s.length - 1].toFixed(2), under17: +(100 * s.filter((v) => v < 17).length / s.length).toFixed(2), under20: +(100 * s.filter((v) => v < 20).length / s.length).toFixed(2) };
};
const results = {};
// the walk, in real time: the page plays the recorded path by the clock, frame by frame as the browser draws
const setup = await page.evaluate(() => window.__grey.walkSetup([[-1.0, 0, -8.5], [-2.5, 0, -17.5]], [-2.5, 0, 3.4], 180));
const walkMs = await page.evaluate((sec) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const t0 = last;
    const tick = (now) => {
        times.push(now - last);
        last = now;
        // the browser's frame time can be a hair before the loop began: never a frame before the first
        const k = Math.max(0, Math.floor(((now - t0) / 1000) * 30));
        try { window.__grey.walkFrame(k, 30); } catch (e) { resolve(times.slice(5)); return; }
        if (now - t0 < sec * 1000) requestAnimationFrame(tick); else resolve(times.slice(5));
    };
    requestAnimationFrame(tick);
}), Math.min(seconds, setup.seconds));
results.walk = stats(walkMs);
console.log('walk', JSON.stringify(results.walk));
for (const shot of ['eye-hill', 'island-from-above']) {
    await page.evaluate((s) => { window.__grey.shot(s); window.__grey.caption(false); }, shot);
    await frames(page, 60);
    const ms = await page.evaluate((sec) => new Promise((resolve) => {
        const times = [];
        let last = performance.now();
        const t0 = last;
        const tick = (now) => { times.push(now - last); last = now; if (now - t0 < sec * 1000) requestAnimationFrame(tick); else resolve(times.slice(5)); };
        requestAnimationFrame(tick);
    }), Math.min(10, seconds));
    results[shot] = stats(ms);
    console.log(shot, JSON.stringify(results[shot]));
}
const file = path.join(OUT, `fps-${browserKind}-${tier}-${width}x${height}-${time}${extra ? `-${extra.replace(/[^a-z0-9]+/gi, '_')}` : ''}.json`);
fs.writeFileSync(file, JSON.stringify({ browser: `${browser.browserType().name()} ${browser.version()}`, tier, size: [width, height], time, info, results, errors: log.pageErrors.concat(log.consoleErrors) }, null, 1));
console.log('wrote', file);
await browser.close();
