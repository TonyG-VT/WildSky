#!/usr/bin/env node
// One numbered sheet for the user's pass: a thumbnail of each picture or board, its number, a short title, a plain
// note and, where there is a choice, the pick. Rendered with Playwright at 3840 wide, with a 1920 wide copy.
//
//   node tools/look/turnarounds/pass_sheet.mjs SPEC.json OUT.png
//
// SPEC.json: { "title": "...", "sub": "...", "foot": "...", "cols": 4,
//              "groups": [ { "name": "...", "colour": "#7a4a2a", "items": [ { "file": "/abs/path.png",
//              "title": "...", "note": "...", "pick": "..." } ] } ], "ask": "..." }
// Items are numbered 1, 2, 3 ... in order across the groups. "ask" fills the last cell when the grid has room.
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const [specFile, outFile] = process.argv.slice(2);
if (!specFile || !outFile) { console.error('usage: pass_sheet.mjs SPEC.json OUT.png'); process.exit(2); }
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const fileUrl = (p) => 'file://' + encodeURI(path.resolve(p));
const W = 3840; const M = 90; const G = 44; const cols = spec.cols ?? 4;
const cellW = (W - 2 * M - G * (cols - 1)) / cols; const thumbH = Math.round(cellW * 9 / 16); const textH = 250;
const items = []; let n = 0;
for (const g of spec.groups) for (const it of g.items) items.push({ ...it, n: ++n, group: g.name, colour: g.colour });
const cells = items.length + (spec.ask ? 1 : 0);
const rows = Math.ceil(cells / cols);
const top = 300; const H = top + rows * (thumbH + textH + G) + 110;
let html = `<div class="title">${spec.title}</div><div class="sub">${spec.sub}</div>`;
for (let i = 0; i < items.length; i++) {
  const it = items[i]; const r = Math.floor(i / cols); const c = i % cols;
  const x = M + c * (cellW + G); const y = top + r * (thumbH + textH + G);
  const m = await sharp(it.file).metadata();
  const k = Math.min(cellW / m.width, thumbH / m.height); // the whole picture, fitted
  const w = m.width * k; const h = m.height * k;
  html += `<div class="thumb" style="left:${x}px;top:${y}px;width:${cellW}px;height:${thumbH}px"><img src="${fileUrl(it.file)}" style="left:${(cellW - w) / 2}px;top:${(thumbH - h) / 2}px;width:${w}px;height:${h}px"></div>`;
  html += `<div class="num" style="left:${x - 14}px;top:${y - 14}px;background:${it.colour}">${it.n}</div>`;
  html += `<div class="group" style="left:${x + cellW - 20}px;top:${y + 16}px;color:${it.colour}">${it.group}</div>`;
  html += `<div class="t" style="left:${x}px;top:${y + thumbH + 16}px;width:${cellW}px">${it.title}</div>`;
  html += `<div class="note" style="left:${x}px;top:${y + thumbH + 70}px;width:${cellW}px">${it.note}${it.pick ? `<div class="pick">${it.pick}</div>` : ''}</div>`;
}
if (spec.ask) {
  const i = items.length; const r = Math.floor(i / cols); const c = i % cols;
  const x = M + c * (cellW + G); const y = top + r * (thumbH + textH + G);
  html += `<div class="ask" style="left:${x}px;top:${y}px;width:${cellW}px;height:${thumbH + textH - 20}px">${spec.ask}</div>`;
}
html += `<div class="foot" style="top:${H - 70}px">${spec.foot ?? ''}</div>`;
const css = `*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px}
body{position:relative;overflow:hidden;font-family:"Avenir Next","Helvetica Neue",Arial,sans-serif;color:#3b332b;background:radial-gradient(ellipse at 50% 30%,#f7f3ec 0%,#f1ebe1 55%,#e9e1d4 100%)}
img{position:absolute;display:block}
.title{position:absolute;left:${M}px;top:54px;font-family:"Baskerville","Georgia",serif;font-size:92px;font-weight:600;color:#34291f;white-space:nowrap}
.sub{position:absolute;left:${M + 4}px;top:170px;font-size:38px;color:#6a5d4f;width:${W - 2 * M}px}
.thumb{position:absolute;border-radius:24px;background:#dcdcdc;overflow:hidden;box-shadow:0 8px 26px rgba(80,60,40,.16)}
.num{position:absolute;width:84px;height:84px;border-radius:50%;color:#fff;font-weight:700;font-size:46px;line-height:84px;text-align:center;box-shadow:0 3px 10px rgba(40,30,20,.35);border:4px solid #fffaf0}
.group{position:absolute;transform:translateX(-100%);font-size:26px;font-weight:700;background:rgba(255,250,240,.92);border-radius:10px;padding:2px 14px;white-space:nowrap}
.t{position:absolute;font-family:"Baskerville","Georgia",serif;font-size:42px;font-weight:600;color:#34291f;line-height:50px}
.note{position:absolute;font-size:29px;line-height:39px;color:#4b4037}
.pick{margin-top:6px;font-weight:700;color:#7a4a2a}
.ask{position:absolute;border-radius:24px;background:rgba(255,255,255,.6);box-shadow:0 6px 22px rgba(80,60,40,.12);padding:40px 44px;font-size:34px;line-height:48px;color:#3b332b}
.ask b{font-family:"Baskerville","Georgia",serif;font-size:46px;color:#7a4a2a;display:block;margin-bottom:14px}
.foot{position:absolute;left:${M}px;font-size:27px;color:#8a7a68;white-space:nowrap}`;
const page = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`;
const htmlFile = outFile.replace(/\.png$/, '.html');
fs.writeFileSync(htmlFile, page);
const browser = await chromium.launch({ args: (process.env.LOOK_CHROMIUM_ARGS ?? '').split(/\s+/).filter(Boolean) });
const pg = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
await pg.goto(fileUrl(htmlFile));
await pg.waitForLoadState('networkidle');
await pg.screenshot({ path: outFile });
await browser.close();
await sharp(outFile).resize({ width: 1920, kernel: 'lanczos3' }).png().toFile(outFile.replace(/\.png$/, '-1920.png'));
console.log('wrote', outFile, `${W}x${H}`, 'and a 1920 wide copy;', items.length, 'items');
