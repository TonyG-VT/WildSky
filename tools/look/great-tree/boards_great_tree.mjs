// One board per option for a pick: a tall page with the option's one line, its main view full width, and
// two close views side by side under it. Drawn like the other look boards (turnarounds/boards_lib.mjs: a web
// page with absolutely placed parts, rendered with Playwright), but taller than 16:9, so it has its own
// renderer. Every word on a board comes from the spec file, so the boards and the README can't disagree.
//
//   node tools/look/great-tree/boards_great_tree.mjs SPEC.json OUT_DIR WORK_DIR
//
// SPEC.json: { "foot": "...", "readme": { "title": "...", "intro": "...", "outro": "..." },
//   "options": [ { "name": "option-A", "title": "Option A", "line": "...",
//     "main": { "file": "...", "cap": "...", "small": "..." }, "left": { ... }, "right": { ... } } ] }
// Writes OUT_DIR/NAME.png (1920 wide), OUT_DIR/4k/NAME.png (3840 wide), WORK_DIR/pages/NAME.html (the page,
// for the words check) and, when the spec has "readme", OUT_DIR/README.md with each option's title and line.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { css, esc, fileUrl, plate, cap } from '../turnarounds/boards_lib.mjs';

const W = 3840;
const M = 96;
const GAP = 64;
const MAIN = { x: M, y: 330, w: W - 2 * M, h: Math.round((W - 2 * M) * 9 / 16) };
const HALF_W = (W - 2 * M - GAP) / 2;
const HALF_H = Math.round(HALF_W * 9 / 16);
const CAP_H = 150;
const ROW2_Y = MAIN.y + MAIN.h + CAP_H;
const LEFT = { x: M, y: ROW2_Y, w: HALF_W, h: HALF_H };
const RIGHT = { x: M + HALF_W + GAP, y: ROW2_Y, w: HALF_W, h: HALF_H };
const FOOT_Y = ROW2_Y + HALF_H + CAP_H + 30;
const H = FOOT_Y + 84;

const own = `
html,body{width:${W}px;height:${H}px}
.line{position:absolute;left:100px;top:172px;width:${W - 200}px;font-size:48px;line-height:64px;color:#4b4037}
.cap{font-size:46px}
.cap small{font-size:35px;line-height:46px}
.foot{top:${FOOT_Y}px;font-size:32px}
`;

const pageHtml = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}${own}</style></head><body>${body}</body></html>`;

async function board(o, foot) {
  let html = `<div class="title">${esc(o.title)}</div><div class="line">${esc(o.line)}</div>`;
  for (const [view, box] of [[o.main, MAIN], [o.left, LEFT], [o.right, RIGHT]]) {
    const p = await plate(view.file, box, { cover: true });
    html += p.html + cap(box.x + box.w / 2, box.y + box.h + 22, esc(view.cap), esc(view.small || ''), box.w);
  }
  if (foot) html += `<div class="foot">${esc(foot)}</div>`;
  return html;
}

async function main() {
  const [specPath, outDir, workDir] = process.argv.slice(2);
  if (!specPath || !outDir || !workDir) throw new Error('usage: boards_great_tree.mjs SPEC.json OUT_DIR WORK_DIR');
  const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  fs.mkdirSync(path.join(outDir, '4k'), { recursive: true });
  fs.mkdirSync(path.join(workDir, 'pages'), { recursive: true });
  // Single-process: inside a job's sandbox the usual launch dies at once (see boards_lib.mjs).
  const browser = await chromium.launch({ args: ['--single-process', '--no-zygote'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (const o of spec.options) {
    const htmlPath = path.join(workDir, 'pages', o.name + '.html');
    fs.writeFileSync(htmlPath, pageHtml(await board(o, spec.foot)));
    const pg = await ctx.newPage();
    await pg.goto(fileUrl(htmlPath));
    await pg.waitForLoadState('load');
    await pg.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.decode().catch(() => null))));
    const broken = await pg.evaluate(() => Array.from(document.images).filter((im) => !im.naturalWidth).map((im) => im.src));
    if (broken.length) throw new Error(`${o.name}: pictures did not load: ${broken.join(', ')}`);
    // A line too long for its box would run under the main picture: fail instead of hiding words.
    const lineBottom = await pg.evaluate(() => document.querySelector('.line').getBoundingClientRect().bottom);
    if (lineBottom > MAIN.y - 16) throw new Error(`${o.name}: the option's line is too long for the board (${Math.round(lineBottom)} > ${MAIN.y - 16})`);
    const wide = await pg.evaluate(() => Array.from(document.querySelectorAll('.cap')).filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent));
    if (wide.length) throw new Error(`${o.name}: caption too wide for its picture: ${wide.join(' | ')}`);
    const big = path.join(outDir, '4k', o.name + '.png');
    await pg.screenshot({ path: big, clip: { x: 0, y: 0, width: W, height: H } });
    await sharp(big).resize({ width: 1920, kernel: 'lanczos3' }).png().toFile(path.join(outDir, o.name + '.png'));
    await pg.close();
    console.log('  ' + o.name + '.png');
  }
  await browser.close();
  if (spec.readme) {
    const r = spec.readme;
    const lines = [`# ${r.title}`, '', r.intro, ''];
    for (const o of spec.options) lines.push(`- **${o.title}** (${o.name}.png): ${o.line}`, '');
    if (r.outro) lines.push(r.outro, '');
    fs.writeFileSync(path.join(outDir, 'README.md'), lines.join('\n'));
    console.log('  README.md');
  }
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
