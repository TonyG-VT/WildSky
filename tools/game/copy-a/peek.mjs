// A quick look at Copy A in Playwright's Chromium on WebGPU: opens the dev server (or a built copy), presses Start,
// waits, takes a picture and prints the game's errors and the roost's state. For the copy-A lane's own checks.
//
//   node tools/game/copy-a/peek.mjs [--url http://127.0.0.1:5417/] [--out FILE.png] [--wait 6] [--eval "js"] [--size 1920x1080]
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const url = opt('url', 'http://127.0.0.1:5417/?save=memory');
const out = opt('out', null);
const wait = Number(opt('wait', '6'));
const [w, h] = opt('size', '1600x900').split('x').map(Number);
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: w, height: h } });
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`.slice(0, 400)));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`.slice(0, 600)));
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__game?.ready === true || (window.__game?.errors?.length ?? 0) > 0 || !!window.__game?.problem?.(), undefined, { timeout: 180000 }).catch((e) => logs.push('wait ready: ' + e.message));
const readyMs = Date.now() - t0;
const early = await page.evaluate(() => ({ ready: window.__game?.ready, errors: window.__game?.errors, problem: window.__game?.problem?.() }));
console.log('ready in', readyMs, 'ms', JSON.stringify(early).slice(0, 1500));
if (early.ready) {
    await page.evaluate(() => window.__game.start.press());
    await page.evaluate(() => window.__game.start.press()).catch(() => undefined);
    await page.waitForTimeout(wait * 1000);
    const ev = opt('eval', null);
    if (ev) console.log('eval:', JSON.stringify(await page.evaluate(ev)).slice(0, 4000));
    const st = await page.evaluate(() => ({ place: window.__game.place?.(), errors: window.__game.errors, roost: window.__game.roost?.state?.() }));
    console.log('place', st.place, 'errors', JSON.stringify(st.errors).slice(0, 3000));
    if (st.roost) console.log('roost', JSON.stringify({ phase: st.roost.snapshot.phase, child: st.roost.child, boy: st.roost.boy, marks: st.roost.marks, speech: st.roost.snapshot.speech }).slice(0, 1500));
}
if (out) await page.screenshot({ path: out });
console.log(logs.filter((l) => !l.includes("Value was not set")).slice(0, 60).join('\n'));
await browser.close();
