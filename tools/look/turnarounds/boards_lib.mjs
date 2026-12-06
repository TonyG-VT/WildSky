// Shared pieces for the turnaround boards: page style, small layout helpers, crops, and the renderer.
// A board is a 3840x2160 web page drawn with absolutely placed parts and rendered with Playwright; a
// 1920x1080 copy is made from it. The style follows the cast sheet (tools/look/cast_sheet.mjs).
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

export const fileUrl = (p) => 'file://' + encodeURI(path.resolve(p));

export const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:3840px;height:2160px}
body{position:relative;overflow:hidden;font-family:"Avenir Next","Helvetica Neue",Arial,sans-serif;color:#3b332b;
  background:radial-gradient(ellipse at 50% 38%,#f7f3ec 0%,#f1ebe1 55%,#e9e1d4 100%)}
.abs{position:absolute}
img{position:absolute;display:block}
.title{position:absolute;left:96px;top:50px;font-family:"Baskerville","Georgia",serif;font-size:92px;font-weight:600;letter-spacing:.5px;color:#34291f;white-space:nowrap}
.sub{position:absolute;left:100px;top:166px;font-size:38px;color:#6a5d4f;white-space:nowrap}
.plate{position:absolute;border-radius:30px;background:#dcdcdc;overflow:hidden;box-shadow:0 2px 0 rgba(255,255,255,.7) inset,0 8px 30px rgba(80,60,40,.13)}
.panel{position:absolute;border-radius:30px;background:rgba(255,255,255,.55);box-shadow:0 2px 0 rgba(255,255,255,.7) inset,0 6px 26px rgba(80,60,40,.10)}
.cap{position:absolute;text-align:center;font-size:40px;font-weight:700;color:#34291f;white-space:nowrap}
.cap small{display:block;font-weight:500;font-size:29px;line-height:38px;color:#6a5d4f;margin-top:4px}
.h{position:absolute;font-family:"Baskerville","Georgia",serif;font-size:50px;font-weight:600;color:#7a4a2a;white-space:nowrap}
.hline{position:absolute;height:0;border-top:4px solid rgba(122,74,42,.45)}
.p{position:absolute;font-size:33px;line-height:46px;color:#4b4037}
.p b{color:#34291f}
.p ul{margin-left:38px}
.p li{margin-bottom:8px}
.small{position:absolute;font-size:27px;line-height:36px;color:#7d6f60}
.rule{position:absolute;height:0;border-top:3px dashed rgba(60,45,30,.34)}
.tick{position:absolute;font-size:28px;color:#6a5d4f;white-space:nowrap}
.chip{position:absolute;border-radius:14px;box-shadow:0 0 0 2px rgba(255,255,255,.8),0 3px 10px rgba(60,45,30,.22)}
.chipname{position:absolute;font-size:28px;line-height:34px;color:#4b4037;white-space:nowrap}
.pick{position:absolute;font-size:36px;line-height:48px;color:#7a4a2a;font-weight:600}
.tag{position:absolute;font-size:30px;font-weight:700;color:#fff;background:#7a4a2a;border-radius:12px;padding:4px 18px;white-space:nowrap}
.foot{position:absolute;left:100px;top:2086px;font-size:27px;color:#8a7a68;white-space:nowrap}
`;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export async function size(file) {
  const m = await sharp(file).metadata();
  return { w: m.width, h: m.height };
}

// Where a picture lands when it is fitted whole inside a box (centred).
export function fit(img, box) {
  const k = Math.min(box.w / img.w, box.h / img.h);
  const w = img.w * k; const h = img.h * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, k };
}

export const title = (t, s) => `<div class="title">${t}</div><div class="sub">${s}</div>`;
export const foot = (t) => `<div class="foot">${t}</div>`;
export const head = (x, y, w, t) => `<div class="h" style="left:${x}px;top:${y}px">${t}</div><div class="hline" style="left:${x}px;top:${y + 66}px;width:${w}px"></div>`;
export const para = (x, y, w, html, cls = 'p') => `<div class="${cls}" style="left:${x}px;top:${y}px;width:${w}px">${html}</div>`;
export const cap = (cx, y, t, small = '', w = 700) => `<div class="cap" style="left:${cx - w / 2}px;top:${y}px;width:${w}px">${t}${small ? `<small>${small}</small>` : ''}</div>`;
export const tag = (x, y, t) => `<div class="tag" style="left:${x}px;top:${y}px">${t}</div>`;

// A grey plate (the modeller's own background) with one picture fitted inside it. Returns html and the
// picture's place on the page, so captions can be set under its parts.
export async function plate(file, box, { pad = 0, bg = '#dcdcdc', cover = false } = {}) {
  const img = await size(file);
  const inner = { x: box.x + pad, y: box.y + pad, w: box.w - 2 * pad, h: box.h - 2 * pad };
  let at = fit(img, inner);
  if (cover) {
    const k = Math.max(inner.w / img.w, inner.h / img.h);
    at = { x: inner.x + (inner.w - img.w * k) / 2, y: inner.y + (inner.h - img.h * k) / 2, w: img.w * k, h: img.h * k, k };
  }
  const html = `<div class="plate" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;background:${bg}">`
    + `<img src="${fileUrl(file)}" style="left:${at.x - box.x}px;top:${at.y - box.y}px;width:${at.w}px;height:${at.h}px"></div>`;
  return { html, at, img };
}

export const chips = (x, y, list, { size: s = 84, gap = 22, perRow = 99, colW = 420 } = {}) => list.map(([hex, name], i) => {
  const row = Math.floor(i / perRow); const col = i % perRow;
  const cx = x + col * colW; const cy = y + row * (s + gap);
  return `<div class="chip" style="left:${cx}px;top:${cy}px;width:${s}px;height:${s}px;background:${hex}"></div>`
    + `<div class="chipname" style="left:${cx + s + 20}px;top:${cy + (s - 34) / 2}px">${name}</div>`;
}).join('');

// A crop of a picture, enlarged with a clean filter, saved as its own file (nothing is redrawn).
export async function crop(src, dst, { x, y, w, h }, outW) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  let im = sharp(src).extract({ left: Math.round(x), top: Math.round(y), width: Math.round(w), height: Math.round(h) });
  if (outW) im = im.resize({ width: Math.round(outW), kernel: 'lanczos3' });
  await im.png().toFile(dst);
  return dst;
}

// Mean colour of a small square of a picture, as #rrggbb (for the colour chips).
export async function sample(src, x, y, r = 6) {
  const { data, info } = await sharp(src).removeAlpha().extract({ left: Math.round(x - r), top: Math.round(y - r), width: 2 * r, height: 2 * r }).raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height; const sum = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) sum[c] += data[i * info.channels + c];
  return '#' + sum.map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
}

// The separate things on a picture with one flat background (cloth samples, objects laid out in rows):
// their boxes, read row by row. Rows are bands with something in them; inside each band, columns likewise.
export async function gridCells(file, { thr = 24, minGap = 8, minSize = 30 } = {}) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x * C, ((H - 1) * W + x) * C);
  for (let y = 0; y < H; y++) border.push(y * W * C, (y * W + W - 1) * C);
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const fig = (x, y) => { const i = (y * W + x) * C; return Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > thr; };
  const runs = (n, test) => {
    const out = []; let s = -1; let gap = 0;
    for (let i = 0; i < n; i++) {
      if (test(i)) { if (s < 0) s = i; gap = 0; } else if (s >= 0) { gap++; if (gap >= minGap) { out.push([s, i - gap]); s = -1; gap = 0; } }
    }
    if (s >= 0) out.push([s, n - 1 - gap]);
    return out.filter(([a, b]) => b - a + 1 >= minSize);
  };
  const rowHas = (y) => { let n = 0; for (let x = 0; x < W; x++) if (fig(x, y)) n++; return n >= 3; };
  const cells = [];
  for (const [y0, y1] of runs(H, rowHas)) {
    const colHas = (x) => { let n = 0; for (let y = y0; y <= y1; y++) if (fig(x, y)) n++; return n >= 3; };
    for (const [x0, x1] of runs(W, colHas)) cells.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return cells;
}

export function page(body) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
}

// Render boards: [{ name, html }] -> OUT/4k/NAME.png (3840x2160) and OUT/NAME.png (1920x1080). Also keeps
// each page's html in WORK/pages/, so its words can be pulled out and checked.
export async function render(boards, outDir, workDir) {
  fs.mkdirSync(path.join(outDir, '4k'), { recursive: true });
  fs.mkdirSync(path.join(workDir, 'pages'), { recursive: true });
  // Single-process: inside a job's sandbox the usual launch dies at once (it may not register its Mach
  // port: 'bootstrap_check_in ... MachPortRendezvousServer ... error code (141)'); this form starts.
  const browser = await chromium.launch({ args: ['--single-process', '--no-zygote'] });
  const ctx = await browser.newContext({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 });
  for (const b of boards) {
    const htmlPath = path.join(workDir, 'pages', b.name + '.html');
    fs.writeFileSync(htmlPath, page(b.html));
    const pg = await ctx.newPage();
    await pg.goto(fileUrl(htmlPath));
    await pg.waitForLoadState('load');
    await pg.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.decode().catch(() => null))));
    const broken = await pg.evaluate(() => Array.from(document.images).filter((im) => !im.naturalWidth).map((im) => im.src));
    if (broken.length) throw new Error(`${b.name}: pictures did not load: ${broken.join(', ')}`);
    const big = path.join(outDir, '4k', b.name + '.png');
    await pg.screenshot({ path: big, clip: { x: 0, y: 0, width: 3840, height: 2160 } });
    await sharp(big).resize({ width: 1920, height: 1080, kernel: 'lanczos3' }).png().toFile(path.join(outDir, b.name + '.png'));
    await pg.close();
    console.log('  ' + b.name + '.png');
  }
  await browser.close();
}
