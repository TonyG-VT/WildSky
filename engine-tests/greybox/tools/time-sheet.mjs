// time-sheet.mjs: one labelled sheet for the user per proposed time of day: the two style frames they passed on
// top, then the game's own pictures from the same cameras at dawn, at midday and at the proposed time, from the
// player's eye and from afar, with one line saying what the sheet asks. A page drawn by Chromium from the pictures
// on disk and saved as one JPEG.
//
//   node engine-tests/greybox/tools/time-sheet.mjs --pictures DIR --time golden-hour --eye CAMERA --afar CAMERA
//        --out FILE.jpg [--title TEXT] [--ask TEXT] [--frames DIR]
//   node engine-tests/greybox/tools/time-sheet.mjs --clouds OFF_DIR,EDGE_DIR,OVER_DIR --eye CAMERA --afar CAMERA --out FILE.jpg
// DIR holds CAMERA--TIME.jpg pictures (tools/times.mjs makes them). --clouds makes the cloud shadows' sheet instead:
// the same views at midday with no cloud shadow, with a cloud's edge across the town, and under a cloud.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const DIR = path.resolve(opt('pictures', '.'));
const time = opt('time', 'golden-hour');
const eye = opt('eye', 'eye-w4-rise-top');
const afar = opt('afar', 'afar-3-from-the-ferry');
const OUT = path.resolve(opt('out', path.join(DIR, `sheet-${time}.jpg`)));
const FRAMES = path.resolve(opt('frames', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/look')));
const plain = { dawn: 'Dawn', midday: 'Midday', afternoon: 'Afternoon', 'golden-hour': 'Golden hour', dusk: 'Dusk' };
const title = opt('title', `Proposed light: ${plain[time] ?? time}`);
const ask = opt('ask', `Pass or fail this as the light for ${String(plain[time] ?? time).toLowerCase()}. It isn't used in the game until you pass it. The island is still grey stand-in shapes: judge the light, the sky and the air, not the buildings.`);

const CLOUDS = opt('clouds', null);
const src = (f) => `file://${f}`;
const need = (f) => { if (!fs.existsSync(f)) throw new Error(`time-sheet: missing ${f}`); return src(f); };
const pic = (cam, t) => need(path.join(DIR, `${cam}--${t}.jpg`));
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const cloudRows = () => {
    const [off, edge, over] = CLOUDS.split(',').map((d) => path.resolve(d));
    const row = (cam, label) => `<div class="label">${esc(label)}</div>
<div class="row game">
<figure><img src="${need(path.join(off, `${cam}--midday.jpg`))}"><figcaption><b>No cloud overhead</b> (the passed midday light)</figcaption></figure>
<figure class="new"><img src="${need(path.join(edge, `${cam}--midday.jpg`))}"><figcaption><b>A cloud's shadow</b> passing over part of the town</figcaption></figure>
<figure class="new"><img src="${need(path.join(over, `${cam}--midday.jpg`))}"><figcaption><b>Under a cloud</b> (the darkest it gets)</figcaption></figure>
</div>`;
    return row(eye, 'In the game: from the player\'s eye, on the way in from the dock') + row(afar, 'In the game: from afar, the whole island from the east');
};
const html = CLOUDS ? `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; background: #1b1f24; color: #eef1f4; font: 22px/1.35 -apple-system, "Helvetica Neue", Arial, sans-serif; width: 2400px; }
.wrap { padding: 28px 34px 30px; } h1 { font-size: 40px; margin: 0 0 6px; font-weight: 650; }
.ask { font-size: 23px; color: #c9d1da; margin: 0 0 22px; max-width: 2200px; }
.row { display: flex; gap: 22px; margin-bottom: 14px; } .label { font-size: 25px; font-weight: 600; margin: 18px 0 10px; }
figure { margin: 0; } figure img { display: block; border-radius: 6px; width: 760px; }
figcaption { font-size: 21px; color: #c9d1da; margin-top: 7px; } figcaption b { color: #fff; } .new figcaption b { color: #ffd27a; }
</style></head><body><div class="wrap">
<h1>${esc(opt('title', 'Clouds that drift over the island and cast soft shadows, by day'))}</h1>
<p class="ask">${esc(opt('ask', 'What you asked for: "clouds that move that cast soft shadows". They drift slowly with the sky\'s wind (about 3 m a second), only by day; at dawn, golden hour and dusk there are none. These are three moments at midday; the films show them moving. The island is still grey stand-in shapes.'))}</p>
${cloudRows()}
</div></body></html>` : `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; background: #1b1f24; color: #eef1f4; font: 22px/1.35 -apple-system, "Helvetica Neue", Arial, sans-serif; width: 2400px; }
.wrap { padding: 28px 34px 30px; }
h1 { font-size: 40px; margin: 0 0 6px; font-weight: 650; }
.ask { font-size: 23px; color: #c9d1da; margin: 0 0 22px; max-width: 2200px; }
.row { display: flex; gap: 22px; margin-bottom: 14px; align-items: flex-start; }
.label { font-size: 25px; font-weight: 600; margin: 18px 0 10px; color: #f3f5f7; }
figure { margin: 0; }
figure img { display: block; border-radius: 6px; }
figcaption { font-size: 21px; color: #c9d1da; margin-top: 7px; }
figcaption b { color: #fff; }
.new figcaption b { color: #ffd27a; }
.new img { outline: 5px solid #ffd27a; outline-offset: -1px; }
.frames img { width: 560px; }
.game img { width: 760px; }
</style></head><body><div class="wrap">
<h1>${esc(title)}</h1>
<p class="ask">${esc(ask)}</p>
<div class="label">The two pictures you passed (the look the game's dawn and midday are matched to)</div>
<div class="row frames">
<figure><img src="${need(path.join(FRAMES, 'style-frame-ferry-dawn.png'))}"><figcaption><b>Dawn</b>, on the ferry</figcaption></figure>
<figure><img src="${need(path.join(FRAMES, 'style-frame-roost-day.png'))}"><figcaption><b>Midday</b>, at the roost</figcaption></figure>
</div>
<div class="label">In the game: from the player's eye, on the way in from the dock (on top of the rise, the town ahead)</div>
<div class="row game">
<figure><img src="${pic(eye, 'dawn')}"><figcaption><b>Dawn</b> (passed)</figcaption></figure>
<figure><img src="${pic(eye, 'midday')}"><figcaption><b>Midday</b> (passed)</figcaption></figure>
<figure class="new"><img src="${pic(eye, time)}"><figcaption><b>${esc(String(plain[time] ?? time))}</b> (proposed)</figcaption></figure>
</div>
<div class="label">In the game: from afar (the child's first sight of the island from the ferry's bow)</div>
<div class="row game">
<figure><img src="${pic(afar, 'dawn')}"><figcaption><b>Dawn</b> (passed)</figcaption></figure>
<figure><img src="${pic(afar, 'midday')}"><figcaption><b>Midday</b> (passed)</figcaption></figure>
<figure class="new"><img src="${pic(afar, time)}"><figcaption><b>${esc(String(plain[time] ?? time))}</b> (proposed)</figcaption></figure>
</div>
</div></body></html>`;

const tmp = path.join(path.dirname(OUT), `.time-sheet-${process.pid}.html`);
fs.writeFileSync(tmp, html);
const browser = await chromium.launch({ headless: true, channel: 'chromium' });
try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 800 }, deviceScaleFactor: 1 });
    await page.goto(src(tmp));
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    await page.screenshot({ path: OUT, type: 'jpeg', quality: 86, fullPage: true });
} finally {
    await browser.close();
    fs.rmSync(tmp, { force: true });
}
console.log('wrote', OUT);
