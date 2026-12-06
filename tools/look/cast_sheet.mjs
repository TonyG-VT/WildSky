// Lays out the cast picture for look checkpoint 1 as one page and renders it to PNG with Playwright.
//
//   node tools/look/cast_sheet.mjs SPEC.json OUT_DIR
//
// SPEC.json names each figure's cut-out (a PNG with a see-through background, from tools/look/cutout.swift), its
// box inside that file (from the cut-out tool) and its real height, so everyone stands at one scale on one ground
// line. Nothing is redrawn: each figure is its own approved or proposed design picture, only cut out and scaled.
// Writes OUT_DIR/cast-picture.png (3840x2160), and one close-up page per part.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [specPath, outDir] = process.argv.slice(2);
if (!specPath || !outDir) {
  console.error('usage: node tools/look/cast_sheet.mjs SPEC.json OUT_DIR');
  process.exit(2);
}
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const fileUrl = (p) => 'file://' + encodeURI(path.resolve(p));

// A figure drawn so that its box's bottom sits on groundY and its box is `metres` tall at `pxPerM`.
// Returns the html and the box's on-page width.
function figure(f, pxPerM, leftX, groundY, opts = {}) {
  const k = (f.metres * pxPerM) / f.box.h; // page px per source px
  const w = f.box.width * k;
  const h = f.box.height * k;
  const left = leftX - f.box.x * k;
  const top = groundY - (f.box.y + f.box.h) * k;
  const boxW = f.box.w * k;
  const boxH = f.box.h * k;
  const shadowW = boxW * (opts.shadow ?? 0.86);
  const shadow = opts.noShadow
    ? ''
    : `<div class="shadow" style="left:${leftX + boxW / 2 - shadowW / 2}px;top:${groundY - shadowW * 0.07}px;width:${shadowW}px;height:${shadowW * 0.14}px"></div>`;
  const img = `<img src="${fileUrl(f.file)}" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px">`;
  return { html: shadow + img, boxW, boxH, k };
}

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:3840px;height:2160px}
body{position:relative;overflow:hidden;font-family:"Avenir Next","Helvetica Neue",Arial,sans-serif;color:#3b332b;
  background:radial-gradient(ellipse at 50% 38%,#f7f3ec 0%,#f1ebe1 55%,#e9e1d4 100%)}
img{position:absolute}
.shadow{position:absolute;border-radius:50%;background:radial-gradient(ellipse at center,rgba(60,45,30,.34) 0%,rgba(60,45,30,.16) 45%,rgba(60,45,30,0) 72%)}
.title{position:absolute;left:96px;top:54px;font-family:"Baskerville","Georgia",serif;font-size:92px;font-weight:600;letter-spacing:.5px;color:#34291f}
.sub{position:absolute;left:100px;top:166px;font-size:38px;color:#6a5d4f}
.floor{position:absolute;left:0;width:3840px;background:linear-gradient(#e3dacb 0%,#e9e1d4 60%,rgba(233,225,212,0) 100%)}
.rule{position:absolute;height:0;border-top:3px dashed rgba(90,70,50,.28)}
.tick{position:absolute;font-size:30px;color:#8a7a68;text-align:right;width:120px}
.name{position:absolute;text-align:center;font-size:44px;font-weight:700;color:#34291f;white-space:nowrap}
.role{position:absolute;text-align:center;font-size:30px;line-height:38px;color:#6a5d4f;white-space:nowrap}
.group{position:absolute;font-family:"Baskerville","Georgia",serif;font-size:50px;font-weight:600;color:#7a4a2a;white-space:nowrap}
.groupline{position:absolute;height:0;border-top:4px solid rgba(122,74,42,.45)}
.note{position:absolute;font-size:32px;line-height:42px;color:#6a5d4f}
.panel{position:absolute;border-radius:36px;background:rgba(255,255,255,.5);box-shadow:0 2px 0 rgba(255,255,255,.7) inset,0 6px 26px rgba(80,60,40,.10)}
.choice{position:absolute;font-size:36px;font-weight:700;color:#34291f;white-space:nowrap}
.choice small{font-weight:500;color:#6a5d4f;font-size:30px}
.pick{position:absolute;font-size:30px;color:#7a4a2a;white-space:nowrap;font-weight:600}
`;

function page(body, w = 3840, h = 2160) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}html,body{width:${w}px;height:${h}px}</style></head><body>${body}</body></html>`;
}

// ---------- the main sheet ----------
function mainSheet() {
  const S = spec.lineup.pxPerM;
  const groundY = spec.lineup.groundY;
  let html = '';
  html += `<div class="title">${spec.title}</div><div class="sub">${spec.subtitle}</div>`;
  html += `<div class="floor" style="top:${groundY - 26}px;height:150px"></div>`;
  // height rule
  const x0 = spec.lineup.left - 40;
  for (const m of spec.lineup.ticks) {
    const y = groundY - m.metres * S;
    html += `<div class="rule" style="left:${x0}px;top:${y}px;width:${3840 - x0 - 70}px"></div>`;
    html += `<div class="tick" style="left:${x0 - 132}px;top:${y - 20}px">${m.label}</div>`;
  }
  let x = spec.lineup.left;
  for (const g of spec.lineup.groups) {
    const gx0 = x;
    for (const f of g.figures) {
      const r = figure(f, S, x, groundY);
      html += r.html;
      const cx = x + r.boxW / 2;
      html += `<div class="name" style="left:${cx - 300}px;width:600px;top:${groundY + 42}px">${f.name ?? ''}</div>`;
      const lines = (f.role ?? '').split('|');
      html += `<div class="role" style="left:${cx - 300}px;width:600px;top:${groundY + (f.name ? 100 : 46)}px">${lines.join('<br>')}</div>`;
      for (const e of f.extras ?? []) {
        // small figures standing beside this one, at the same scale (dx metres from this figure's left edge)
        const er = figure(e, S, x + e.dx * S, groundY - (e.up ?? 0) * S, { noShadow: !!e.up, shadow: 0.8 });
        html += er.html;
        if (e.label) {
          const ecx = x + e.dx * S + er.boxW / 2;
          html += `<div class="role" style="left:${ecx - 150}px;width:300px;top:${groundY + 50}px">${e.label.split('|').join('<br>')}</div>`;
        }
      }
      x += r.boxW + (f.gapAfter ?? g.gap ?? 24);
    }
    const gx1 = x - (g.figures.at(-1).gapAfter ?? g.gap ?? 24);
    html += `<div class="group" style="left:${gx0}px;top:${spec.lineup.groupY}px">${g.title}</div>`;
    html += `<div class="groupline" style="left:${gx0}px;top:${spec.lineup.groupY + 66}px;width:${gx1 - gx0}px"></div>`;
    x = gx1 + (g.gapAfter ?? 90);
  }
  html += gearlingBlock(spec.gearlings);
  html += tasselPanel(spec.tassel);
  return page(html);
}

function gearlingBlock(G) {
  let html = '';
  html += `<div class="group" style="left:${G.left}px;top:${G.top}px">${G.title}</div>`;
  html += `<div class="groupline" style="left:${G.left}px;top:${G.top + 66}px;width:${G.cellW * G.perRow - 40}px"></div>`;
  html += `<div class="note" style="left:${G.left}px;top:${G.top + 80}px">${G.note}</div>`;
  G.figures.forEach((f, i) => {
    const row = Math.floor(i / G.perRow);
    const col = i % G.perRow;
    const groundY = G.firstGroundY + row * G.rowH;
    const k = (f.metres * G.pxPerM) / f.box.h;
    const boxW = f.box.w * k;
    const cx = G.left + col * G.cellW + G.cellW / 2 - 20;
    const r = figure(f, G.pxPerM, cx - boxW / 2, groundY, { shadow: 0.8 });
    html += r.html;
    html += `<div class="name" style="left:${cx - 220}px;width:440px;top:${groundY + 30}px">${f.name}</div>`;
    html += `<div class="role" style="left:${cx - 220}px;width:440px;top:${groundY + 86}px">${f.role}</div>`;
  });
  return html;
}

function tasselPanel(T) {
  let html = `<div class="panel" style="left:${T.left}px;top:${T.top}px;width:${T.width}px;height:${T.height}px"></div>`;
  html += `<div class="group" style="left:${T.left + 50}px;top:${T.top + 30}px">${T.title}</div>`;
  html += `<div class="note" style="left:${T.left + 52}px;top:${T.top + 100}px;width:${T.width - 100}px">${T.note}</div>`;
  // the big portrait
  const P = T.portrait;
  const kp = P.width / P.box.w;
  html += `<img src="${fileUrl(P.file)}" style="left:${T.left + P.dx - P.box.x * kp}px;top:${T.top + P.dy - P.box.y * kp}px;width:${P.box.width * kp}px;height:${P.box.height * kp}px">`;
  // the tail choice, at one true scale beside the child's head and shoulders
  const C = T.choice;
  html += `<div class="choice" style="left:${T.left + 52}px;top:${T.top + C.dy - 64}px">${C.title}</div>`;
  const S = C.pxPerM;
  // the child (clipped to head and shoulders, centred on the figure)
  const B = C.child;
  const kb = (B.metres * S) / B.box.h;
  const clipH = B.showMetres * S;
  const clipW = (B.showWidthMetres ?? B.showMetres) * S;
  const childLeft = T.left + C.childDx;
  const childTop = T.top + C.dy + (C.childDy ?? 0);
  const cxSrc = B.box.x + B.box.w / 2;
  html += `<div style="position:absolute;left:${childLeft}px;top:${childTop}px;width:${clipW}px;height:${clipH}px;overflow:hidden;-webkit-mask-image:linear-gradient(#000 80%,transparent 100%)"><img src="${fileUrl(B.file)}" style="left:${clipW / 2 - cxSrc * kb}px;top:${-B.box.y * kb}px;width:${B.box.width * kb}px;height:${B.box.height * kb}px"></div>`;
  C.options.forEach((o, i) => {
    const ko = (o.headMetres * S) / o.headPx; // page px per source px, from the head's width
    const y = T.top + C.dy + C.firstRowDy + i * C.rowH;
    const headRight = T.left + C.headRightDx; // every head's right edge sits here
    const left = headRight - (o.box.x + o.box.w) * ko;
    const top = y - (o.headCy ?? o.box.y + o.box.h / 2) * ko;
    html += `<img src="${fileUrl(o.file)}" style="left:${left}px;top:${top}px;width:${o.box.width * ko}px;height:${o.box.height * ko}px">`;
    html += `<div class="choice" style="left:${T.left + 52}px;top:${y - 44}px;line-height:44px">${o.label}<br><small>${o.detail}</small></div>`;
  });
  html += `<div class="pick" style="left:${T.left + 52}px;top:${T.top + T.height - 64}px">${C.pick}</div>`;
  return html;
}

// ---------- close-up pages (1920x1080 each, drawn at their own larger scale) ----------
function closeUp(c) {
  let html = `<div class="title" style="font-size:66px;left:60px;top:30px">${c.title}</div><div class="sub" style="font-size:30px;left:62px;top:112px">${c.subtitle ?? ''}</div>`;
  if (c.panel === 'tassel') {
    const T = { ...spec.tassel, left: 0, top: 0 };
    const k = c.scale ?? 1.2;
    return page(`<div style="position:absolute;left:${c.dx ?? 100}px;top:${c.dy ?? 10}px;width:${T.width}px;height:${T.height}px;transform:scale(${k});transform-origin:top left">${tasselPanel(T)}</div>`, 1920, 1080);
  }
  const rows = c.rows ?? [c];
  for (const row of rows) {
    const pxPerM = row.pxPerM ?? c.pxPerM;
    html += `<div class="floor" style="top:${row.groundY - 16}px;height:90px;width:1920px"></div>`;
    for (const m of row.ticks ?? []) {
      const y = row.groundY - m.metres * pxPerM;
      html += `<div class="rule" style="left:150px;top:${y}px;width:1710px;border-top-width:2px"></div><div class="tick" style="left:20px;top:${y - 15}px;font-size:22px">${m.label}</div>`;
    }
    const widths = row.figures.map((f) => (f.box.w * f.metres * pxPerM) / f.box.h);
    const gap = row.gap ?? 40;
    const total = widths.reduce((a, b) => a + b, 0) + gap * (row.figures.length - 1);
    let x = Math.max(row.minLeft ?? 150, (1920 - total) / 2 + (row.shift ?? 0));
    row.figures.forEach((f) => {
      const r = figure(f, pxPerM, x, row.groundY);
      html += r.html;
      const cx = x + r.boxW / 2;
      html += `<div class="name" style="left:${cx - 220}px;width:440px;top:${row.groundY + 26}px;font-size:32px">${f.name ?? ''}</div>`;
      html += `<div class="role" style="left:${cx - 220}px;width:440px;top:${row.groundY + (f.name ? 68 : 28)}px;font-size:23px;line-height:30px">${(f.closeRole ?? f.role ?? '').split('|').join('<br>')}</div>`;
      for (const e of f.extras ?? []) {
        html += figure(e, pxPerM, x + e.dx * pxPerM, row.groundY - (e.up ?? 0) * pxPerM, { noShadow: !!e.up, shadow: 0.8 }).html;
      }
      x += r.boxW + (f.closeGap ?? gap);
    });
  }
  return page(html, 1920, 1080);
}

// LOOK_CHROMIUM_ARGS adds launch switches. A job whose process can't reach macOS's launchd services (seen on
// 2026-12-06: `whoami` printed 502, Chromium died with "bootstrap_check_in ... MachPortRendezvousServer: unknown
// error code (141)") renders with LOOK_CHROMIUM_ARGS="--single-process --no-zygote". A single-process browser dies
// when a second context opens, so each page gets its own browser.
const launchArgs = (process.env.LOOK_CHROMIUM_ARGS ?? '').split(/\s+/).filter(Boolean);
async function shoot(htmlPath, pngPath, width, height, dpr) {
  const browser = await chromium.launch({ args: launchArgs });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const pg = await ctx.newPage();
  await pg.goto(fileUrl(htmlPath));
  await pg.waitForLoadState('networkidle');
  await pg.screenshot({ path: pngPath });
  await browser.close();
}
const mainHtml = mainSheet();
fs.writeFileSync(path.join(outDir, 'cast-picture.html'), mainHtml);
await shoot(path.join(outDir, 'cast-picture.html'), path.join(outDir, 'cast-picture.png'), 3840, 2160, 1);
for (const c of spec.closeUps ?? []) {
  const h = closeUp(c);
  const hp = path.join(outDir, c.file.replace(/\.png$/, '.html'));
  fs.writeFileSync(hp, h);
  await shoot(hp, path.join(outDir, c.file), 1920, 1080, c.dpr ?? 2);
}
console.log('wrote', path.join(outDir, 'cast-picture.png'), 'and', (spec.closeUps ?? []).length, 'close-ups');
