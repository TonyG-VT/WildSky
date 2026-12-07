// Plays Copy A's roost lesson through with the in-page bot (bot.js) in Playwright's Chromium on WebGPU, and reports
// the phases it passed, the time it took, the errors and the grown-up record. A quick functional run with --teleport
// (the bot skips its walks), or the full walk.
//
//   node tools/game/copy-a/play.mjs [--url URL] [--teleport] [--speed 3] [--order roof,barrel,grass] [--out DIR]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(`--${n}`);
const speed = Number(opt('speed', '1'));
const url = opt('url', `http://127.0.0.1:5417/?save=memory&speed=${speed}`);
const out = opt('out', null);
const order = opt('order', 'roof,barrel,grass').split(',');
const shots = opt('shots', null);
const every = Number(opt('every', '0'));
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const logs = [];
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__game?.ready === true, undefined, { timeout: 180000 });
if (flag('soundoff')) await page.evaluate(() => window.__game.settings.set({ sound: false }));
await page.evaluate(() => window.__game.start.press());
await page.evaluate(() => window.__game.start.press()).catch(() => undefined);
await page.waitForFunction(() => window.__game.place?.() === 'roost', undefined, { timeout: 60000 });
await page.addScriptTag({ content: readFileSync(new URL('./bot.js', import.meta.url), 'utf8') });
const t0 = Date.now();
let result = null, failed = null;
const phases = [];
let shotN = 0, lastShot = Date.now();
const watch = setInterval(async () => {
    try {
        const p = await page.evaluate(() => window.__game.roost.state()?.snapshot?.phase);
        const changed = p && phases[phases.length - 1] !== p;
        if (changed) phases.push(p);
        if (shots && (changed || (every > 0 && Date.now() - lastShot > every * 1000))) {
            lastShot = Date.now();
            shotN++;
            await page.screenshot({ path: `${shots}/${String(shotN).padStart(3, '0')}-${p}.png` });
        }
    } catch { /* page busy */ }
}, 400);
try {
    result = await page.evaluate((o) => window.__copyABot(o), { teleport: flag('teleport'), order, stuckAt: opt('stuck', null) });
} catch (e) {
    failed = e.message;
}
clearInterval(watch);
const state = await page.evaluate(() => ({ errors: window.__game.errors, roost: window.__game.roost.state(), sounds: window.__game.roost.soundLog().length, prompt: !!document.querySelector('.aw-roost-sound-prompt') && getComputedStyle(document.querySelector('.aw-roost-sound-prompt')).display !== 'none' }));
if (out) { mkdirSync(out, { recursive: true }); await page.screenshot({ path: `${out}/end.png` }); writeFileSync(`${out}/play.json`, JSON.stringify({ failed, phases, result, state }, null, 1)); }
console.log(JSON.stringify({ failed, seconds: (Date.now() - t0) / 1000, phases, errors: state.errors, end: state.roost?.snapshot?.phase, log: result?.log?.slice(-12), pageErrors: logs.slice(0, 10) }, null, 1));
if (failed) console.log('last log:', JSON.stringify(state.roost?.snapshot && { phase: state.roost.snapshot.phase, line: state.roost.snapshot.line, following: state.roost.snapshot.following, help: state.roost.snapshot.help, child: state.roost.child }));
await browser.close();
process.exit(failed ? 1 : 0);
