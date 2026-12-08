// run.mjs: the grey box's pictures, in Playwright's Chromium on WebGPU (served with no server and no port: every
// request to http://localhost is answered from this repo's own files; anything else is refused and counted).
//
//   node engine-tests/greybox/run.mjs [--out DIR] [--only a,b] [--time dawn|day|0..1|NAME] [--query '?tier=low'] [--webkit]
//                                     [--no-caption] [--settle N] [--clouds on] [--ad all|GROUP|name,name [--cams FILE]]
// The drifting cloud shadows are off in these pictures unless --clouds on: pieces are judged in the passed light,
// the same from one round to the next (the cloud shadows would fall wherever the clock had got to).
import fs from 'node:fs';
import path from 'node:path';
import { openPage, frames } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/pictures')));
const ONLY = opt('only', null)?.split(',') ?? null;
const time = opt('time', 'day');
const extra = opt('query', '');
const settle = Number(opt('settle', '40'));
const kind = args.includes('--webkit') ? 'webkit' : 'chromium';
fs.mkdirSync(OUT, { recursive: true });

const cloudsOn = opt('clouds', 'off') === 'on';
const query = `?time=${time}${cloudsOn ? '' : '&clouds=0'}${extra ? `&${extra.replace(/^\?/, '')}` : ''}`;
const { browser, page, log, info } = await openPage({ browser: kind, query });
console.log(browser.browserType().name(), browser.version(), JSON.stringify({ ...info, shots: undefined }));
if (info.failed || !info.isWebGPU) { console.log('not WebGPU or failed: stopping', info.failed); await browser.close(); process.exit(2); }
if (args.includes('--no-caption')) await page.evaluate(() => window.__grey.caption(false));
// --ad all|GROUP|name,name: the art director's cameras (~/ai-runs/art-director/world/cameras.json) instead of the page's shots
const AD = opt('ad', null);
let list = (ONLY ?? info.shots).map((name) => ({ name, k: info.shots.indexOf(name) + 1, ad: null }));
let follow = null;
let indoor = null;
if (AD) {
    // --cams FILE: another cameras file in the same format (default: the art director's)
    const cams = JSON.parse(fs.readFileSync(opt('cams', path.join(process.env.HOME, 'ai-runs/art-director/world/cameras.json')), 'utf8'));
    follow = cams.follow_camera;
    indoor = cams.indoor_camera ?? null;
    const pick = cams.views.filter((v) => AD === 'all' || v.group === AD || AD.split(',').includes(v.name));
    list = pick.map((v, i) => ({ name: v.name, k: i + 1, ad: v }));
}
const made = [];
for (const { name, k, ad } of list) {
    if (ad) await page.evaluate(([v, f, i]) => window.__grey.view(v, f, i), [ad, follow, indoor]);
    else await page.evaluate((n) => window.__grey.shot(n), name);
    // let frames draw (shadows, the sky's light bake gliding in, the grass settling)
    await frames(page, settle);
    const file = path.join(OUT, `${ad ? '' : `${String(k).padStart(2, '0')}-`}${name}${time === 'day' ? '' : `-${time}`}${kind === 'webkit' ? '-webkit' : ''}.png`);
    await page.screenshot({ path: file });
    made.push(file);
    console.log('wrote', file);
}
const state = await page.evaluate(() => ({ air: window.__grey.air(), errors: window.__grey.errors, grass: window.__grey.grassPlant, sway: window.__grey.sway }));
fs.writeFileSync(path.join(OUT, `pictures-${time}${kind === 'webkit' ? '-webkit' : ''}.json`), JSON.stringify({ browser: `${browser.browserType().name()} ${browser.version()}`, info, state, made, log }, null, 1));
await browser.close();
console.log('requests to other sites:', log.outside.length, 'missing:', log.missing.length, 'page errors:', log.pageErrors.length, 'console errors:', log.consoleErrors.length, 'hook errors:', state.errors.length);
if (log.pageErrors.length || log.consoleErrors.length || state.errors.length) console.log(JSON.stringify({ ...log, hook: state.errors }, null, 1).slice(0, 4000));
