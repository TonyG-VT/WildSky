// One page per Gearling look: the ten working bodies at one size, one of them folding into its block, the
// block close up, ten blocks linked into a wheel beside Rafi for size, and a row of blocks measuring a plank.
//
//   node tools/look/gearlings/board_gearlings.mjs WORK_DIR OUT_DIR [A B C] [--rafi FILE]
//
// WORK_DIR holds the image tool's pictures (A/, B/, C/). The pages go to OUT_DIR/look-A.png (1920 wide) and
// OUT_DIR/big/look-A.png (3840 wide); the cut-outs, each page's html and a list of what was used go to
// WORK_DIR/cut, WORK_DIR/pages and WORK_DIR/used.json. Nothing is redrawn here: each figure is cut out of
// its own picture with a soft edge, the grey behind it evened to the plate's grey, and set on the page at a
// measured size. The table this prints (each figure's box and the row taken as its body's top) is the first
// thing to read when a figure sits at the wrong size.
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileUrl, css, esc, head, cap } from '../turnarounds/boards_lib.mjs';
import { LOOKS, SKILLS, BLOCK_CM, BODY_CM, RAFI_CM, WHEEL_CM } from './looks.mjs';

const PW = 3840; const M = 96; const CW = PW - 2 * M;
const PLATE = 220; // the plates' grey, #dcdcdc

const extraCss = `
.lead{position:absolute;left:100px;top:176px;font-size:47px;color:#4b4037;white-space:nowrap}
.corner{position:absolute;right:100px;top:92px;font-size:34px;color:#8a7a68;white-space:nowrap}
.step{position:absolute;text-align:center;font-size:33px;line-height:42px;font-weight:600;color:#34291f}
.step b{display:block;font-size:30px;font-weight:700;color:#7a4a2a}
.arrow{position:absolute;font-size:92px;line-height:92px;color:rgba(122,74,42,.75);font-weight:300}
.note{position:absolute;font-size:31px;line-height:41px;font-weight:600;color:#34291f}
.dim{position:absolute;font-size:31px;font-weight:700;color:#7a4a2a;white-space:nowrap}
.big{position:absolute;font-family:"Baskerville","Georgia",serif;font-size:84px;font-weight:600;color:#34291f;white-space:nowrap}
.unit{position:absolute;font-size:38px;line-height:54px;color:#4b4037}
.todo{position:absolute;font-size:40px;color:#a33}
svg.over{position:absolute;left:0;top:0;overflow:visible}
.footline{position:absolute;left:100px;font-size:30px;color:#8a7a68;white-space:nowrap}
`;

// ---- reading a picture ------------------------------------------------------------------------------

const pxCache = new Map();
async function loadPx(file) {
  if (pxCache.has(file)) return pxCache.get(file);
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x * C, ((H - 1) * W + x) * C);
  for (let y = 0; y < H; y++) border.push(y * W * C, (y * W + W - 1) * C);
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const px = { file, data, W, H, C, bg: [med(0), med(1), med(2)] };
  pxCache.set(file, px);
  return px;
}

const diff = (px, x, y) => {
  const i = (y * px.W + x) * px.C; const d = px.data; const b = px.bg;
  return Math.max(Math.abs(d[i] - b[0]), Math.abs(d[i + 1] - b[1]), Math.abs(d[i + 2] - b[2]));
};

// The n figures standing side by side on a picture's flat grey: the widest empty gaps between them are the
// cuts. Each comes back with its box, the limits it may be cropped to without touching its neighbour, and
// `top`, the highest row where it is at least a third as wide as its widest row (so thin antennae, masts
// and booms do not count as the top of the body).
function findFigures(px, n, thr = 36) {
  const { W, H } = px;
  const col = new Int32Array(W);
  for (let x = 0; x < W; x++) { let c = 0; for (let y = 0; y < H; y++) if (diff(px, x, y) > thr) c++; col[x] = c; }
  const full = (x) => col[x] >= 4;
  let first = 0; while (first < W && !full(first)) first++;
  let last = W - 1; while (last >= 0 && !full(last)) last--;
  if (first > last) throw new Error(`${px.file}: nothing stands on the grey`);
  const runs = []; let s = -1;
  for (let x = first; x <= last; x++) {
    if (!full(x)) { if (s < 0) s = x; } else if (s >= 0) { runs.push([s, x - 1]); s = -1; }
  }
  runs.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
  const cuts = runs.slice(0, n - 1).map(([a, b]) => (a + b) >> 1).sort((a, b) => a - b);
  if (cuts.length < n - 1) throw new Error(`${px.file}: wanted ${n} figures, found ${cuts.length + 1}`);
  const edges = [0, ...cuts, W];
  const figs = [];
  for (let k = 0; k < n; k++) {
    const limL = edges[k]; const limR = edges[k + 1] - 1;
    let x0 = limL; while (x0 < limR && !full(x0)) x0++;
    let x1 = limR; while (x1 > x0 && !full(x1)) x1--;
    figs.push(measure(px, { x0, x1, limL, limR }, thr));
  }
  return figs;
}

// The figures of a picture where one figure reaches over its neighbour, so no empty column stands between
// them: the data gives the cuts. A cut is a column, or [columnAbove, columnBelow, row] where the dividing
// line steps sideways at that row (a raised bucket over the next figure's track). Each figure comes back
// with `inside`, how far a pixel is on its own side of both its cuts; the cut-out fades along that line.
function splitFigures(px, cuts, thr = 36) {
  const { W, H } = px;
  const lineAt = (cut, y) => (typeof cut === 'number' ? cut : cut[0] + (cut[1] - cut[0]) * smooth(cut[2] - 5, cut[2] + 5, y));
  const figs = [];
  for (let k = 0; k <= cuts.length; k++) {
    const lc = k > 0 ? cuts[k - 1] : null; const rc = k < cuts.length ? cuts[k] : null;
    const inside = (x, y) => Math.min(lc == null ? 1e9 : x - lineAt(lc, y), rc == null ? 1e9 : lineAt(rc, y) - x);
    const col = new Int32Array(W); const row = new Int32Array(H); let maxRow = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x, y) >= 0 && diff(px, x, y) > thr) { col[x]++; row[y]++; }
    for (let y = 0; y < H; y++) if (row[y] > maxRow) maxRow = row[y];
    let x0 = 0; while (x0 < W && col[x0] < 4) x0++;
    let x1 = W - 1; while (x1 > x0 && col[x1] < 4) x1--;
    let y0 = 0; while (y0 < H && row[y0] < 3) y0++;
    let y1 = H - 1; while (y1 > y0 && row[y1] < 3) y1--;
    if (x0 >= W || y0 >= H) throw new Error(`${px.file}: nothing stands between cuts ${k} and ${k + 1}`);
    let top = y0; while (top < y1 && row[top] < 0.33 * maxRow) top++;
    figs.push({ x0, x1, y0, y1, top, inside });
  }
  return figs;
}

// Fill in a figure's rows (its top, its feet and the top of its body) from its columns.
function measure(px, f, thr = 36, rows = null) {
  const { H } = px;
  const row = new Int32Array(H); let maxRow = 0;
  for (let y = 0; y < H; y++) {
    let c = 0; for (let x = f.x0; x <= f.x1; x++) if (diff(px, x, y) > thr) c++;
    row[y] = c; if (c > maxRow) maxRow = c;
  }
  let y0 = rows ? rows[0] : 0; while (y0 < H && row[y0] < 3) y0++;
  let y1 = rows ? rows[1] : H - 1; while (y1 > y0 && row[y1] < 3) y1--;
  let top = y0; while (top < y1 && row[top] < 0.33 * maxRow) top++;
  return { ...f, y0, y1, top };
}

// Solve the 3x3 least-squares system for a plane v = a + b*x + c*y from its sums.
function solvePlane(s) {
  const [n, sx, sy, sxx, sxy, syy, sv, sxv, syv] = s;
  if (n < 200) return null;
  const det = n * (sxx * syy - sxy * sxy) - sx * (sx * syy - sxy * sy) + sy * (sx * sxy - sxx * sy);
  if (Math.abs(det) < 1e-6) return null;
  const a = (sv * (sxx * syy - sxy * sxy) - sx * (sxv * syy - sxy * syv) + sy * (sxv * sxy - sxx * syv)) / det;
  const b = (n * (sxv * syy - sxy * syv) - sv * (sx * syy - sxy * sy) + sy * (sx * syv - sxv * sy)) / det;
  const c = (n * (sxx * syv - sxv * sxy) - sx * (sx * syv - sxv * sy) + sv * (sx * sxy - sxx * sy)) / det;
  return [a, b, c];
}

// How far each pixel is from the nearest marked one (two-pass chamfer).
function distance(mask, w, h) {
  const d = new Float32Array(w * h); const D = Math.SQRT2;
  for (let i = 0; i < w * h; i++) d[i] = mask[i] ? 0 : 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) {
      v = Math.min(v, d[i - w] + 1);
      if (x > 0) v = Math.min(v, d[i - w - 1] + D);
      if (x < w - 1) v = Math.min(v, d[i - w + 1] + D);
    }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < h - 1) {
      v = Math.min(v, d[i + w] + 1);
      if (x < w - 1) v = Math.min(v, d[i + w + 1] + D);
      if (x > 0) v = Math.min(v, d[i + w - 1] + D);
    }
    d[i] = v;
  }
  return d;
}

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Cut one figure out of its picture as a PNG with a soft edge. The grey behind it is fitted as a plane and
// evened to the plate's grey, so the cut-out sits on a plate with no visible edge; its own soft shadow
// stays. Returns the file and where the figure's box, feet and body top are inside it.
async function cutout(px, f, dst, { margin = 46, near = 14, fade = 30, flip = false } = {}) {
  const { W, H, C, data, bg } = px;
  const L = Math.max(f.limL ?? 0, f.x0 - margin, 0); const R = Math.min(f.limR ?? W - 1, f.x1 + margin, W - 1);
  const T = Math.max(0, f.y0 - margin); const B = Math.min(H - 1, f.y1 + margin + 12);
  const w = R - L + 1; const h = B - T + 1;
  const at = (x, y) => ((T + y) * W + (L + x)) * C;
  let plane = [0, 1, 2].map((c) => [bg[c], 0, 0]);
  for (let pass = 0; pass < 3; pass++) {
    const acc = [0, 1, 2].map(() => new Float64Array(9));
    const tol = pass ? 7 : 26;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const i = at(x, y); let ok = true;
      for (let c = 0; c < 3 && ok; c++) { const p = plane[c]; if (Math.abs(data[i + c] - (p[0] + p[1] * x + p[2] * y)) > tol) ok = false; }
      if (!ok) continue;
      for (let c = 0; c < 3; c++) {
        const a = acc[c]; const v = data[i + c];
        a[0]++; a[1] += x; a[2] += y; a[3] += x * x; a[4] += x * y; a[5] += y * y; a[6] += v; a[7] += x * v; a[8] += y * v;
      }
    }
    plane = acc.map((a, c) => solvePlane(a) ?? plane[c]);
  }
  const soft = new Uint8Array(w * h); const hard = new Uint8Array(w * h); const rgb = new Uint8Array(w * h * 3);
  // a figure split from its neighbour by a cut keeps only its own side of it
  const own = f.inside ? (x, y) => f.inside(L + x, T + y) : () => 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = at(x, y); let dmax = 0;
    for (let c = 0; c < 3; c++) {
      const b = plane[c][0] + plane[c][1] * x + plane[c][2] * y; const v = data[i + c];
      dmax = Math.max(dmax, Math.abs(v - b));
      rgb[(y * w + x) * 3 + c] = Math.max(0, Math.min(255, Math.round((v * PLATE) / b)));
    }
    const mine = own(x, y) >= 0;
    soft[y * w + x] = dmax > 8 && mine ? 1 : 0;
    hard[y * w + x] = dmax > 36 && mine ? 1 : 0;
  }
  const d = distance(soft, w, h); const dh = distance(hard, w, h);
  // The figure itself keeps a crisp edge. Its soft shadow fades out before it reaches the crop's edge or a
  // cut line (over the room the crop leaves round the figure's box), so no straight edge shows on the plate.
  const room = (m) => Math.max(8, m - 4);
  const mL = room(f.x0 - L); const mR = room(R - f.x1); const mT = room(f.y0 - T); const mB = room(B - f.y1);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = flip ? w - 1 - x : x; const i = y * w + sx; const o = (y * w + x) * 4;
    const edge = Math.min(sx, y, w - 1 - sx, h - 1 - y); const side = own(sx, y);
    const body = (1 - smooth(2, 6, dh[i])) * smooth(1, 17, edge) * smooth(-3, 3, side);
    const shade = (1 - smooth(near, near + fade, d[i])) * smooth(0, 36, side)
      * smooth(1, mL, sx) * smooth(1, mR, w - 1 - sx) * smooth(1, mT, y) * smooth(1, mB, h - 1 - y);
    const a = Math.max(body, shade);
    out[o] = rgb[i * 3]; out[o + 1] = rgb[i * 3 + 1]; out[o + 2] = rgb[i * 3 + 2]; out[o + 3] = Math.round(255 * a);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toFile(dst);
  const bw = f.x1 - f.x0 + 1; const bx = f.x0 - L;
  return { file: dst, w, h, bx: flip ? w - (bx + bw) : bx, by: f.y0 - T, bw, bh: f.y1 - f.y0 + 1, feet: f.y1 - T, top: (f.top ?? f.y0) - T };
}

// One figure of a picture, by the data's own overrides where it has them.
async function figureOf(work, part, n, thr) {
  const px = await loadPx(path.join(work, part.file));
  let f = findFigures(px, n, thr ?? part.thr)[part.at ?? 0];
  if (part.box) f = measure(px, { ...f, x0: part.box[0], x1: part.box[2] }, thr ?? part.thr, [part.box[1], part.box[3]]);
  if (part.top != null) f = { ...f, top: part.top };
  return { px, f };
}

// An <img> placed so that the cut-out's box centre is at cx and its feet stand on the row `ground`.
const place = (c, k, cx, ground) => {
  const left = cx - k * (c.bx + c.bw / 2); const top = ground - k * c.feet;
  return { html: `<img src="${fileUrl(c.file)}" style="left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${(c.w * k).toFixed(1)}px;height:${(c.h * k).toFixed(1)}px">`, left, top, k };
};

const plateOpen = (x, y, w, h) => `<div class="plate" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">`;
const missing = (what) => `<div class="todo" style="left:60px;top:60px">${what}: not drawn yet</div>`;

// ---- the page's bands -------------------------------------------------------------------------------

async function bodiesBand(key, look, work, y0, log, used) {
  const H40 = look.h40 ?? 420; // how many page pixels stand for 40 cm in this band
  const up = H40 + (look.head ?? 220); // the ground is `up` below a row's top: room for wings, booms and antennae
  const rowH = up + 130; const gutter = 150; const slotW = (CW - gutter - 20) / 5;
  const cuts = [];
  for (let i = 0; i < look.bodies.length; i++) {
    const b = look.bodies[i];
    const { px, f } = await figureOf(work, b, 2);
    const c = await cutout(px, f, path.join(work, 'cut', `${key}-body-${i + 1}.png`));
    log.push(`${key} body ${String(i + 1).padStart(2)} ${b.file}[${b.at}]  x ${f.x0}-${f.x1}  y ${f.y0}-${f.y1}  top ${f.top}  wide ${c.bw}  tall ${f.y1 - f.y0 + 1}  body ${f.y1 - f.top}`);
    used.push({ part: `body ${i + 1} (${SKILLS[i][0].toLowerCase()}: ${b.body})`, file: b.file, figure: b.at ? 'right' : 'left' });
    cuts.push(c);
  }
  // Each body is sized by itself, so that its own body (feet to `top`) is 40 cm. One scale for all ten would
  // let the picture with the smallest figure shrink the other nine.
  const ks = cuts.map((c, i) => {
    const want = H40 / (c.feet - c.top); const fit = Math.min((slotW - 40) / c.bw, (up - 16) / (c.feet - c.by));
    if (fit < want) log.push(`${key} body ${i + 1} is too wide or tall for its place: drawn at ${Math.round((100 * fit) / want)}% of 40 cm`);
    return Math.min(want, fit);
  });
  const rule = H40; // where the 40 cm line sits above the ground
  const slotX = (i) => gutter + (i % 5 + 0.5) * slotW;
  let inner = '';
  for (let r = 0; r < 2; r++) {
    const ground = r * rowH + up; const bx = 78;
    inner += `<div class="rule" style="left:${bx + 26}px;top:${ground - rule - 1}px;width:${CW - bx - 70}px"></div>`
      + `<div class="abs" style="left:${bx + 26}px;top:${ground}px;width:${CW - bx - 70}px;height:0;border-top:3px solid rgba(60,45,30,.2)"></div>`
      + `<div class="abs" style="left:${bx}px;top:${ground - rule}px;width:0;height:${rule}px;border-left:4px solid #7a4a2a"></div>`
      + `<div class="abs" style="left:${bx - 14}px;top:${ground - rule - 2}px;width:32px;height:0;border-top:4px solid #7a4a2a"></div>`
      + `<div class="abs" style="left:${bx - 14}px;top:${ground - 2}px;width:32px;height:0;border-top:4px solid #7a4a2a"></div>`
      + `<div class="dim" style="left:${bx - 50}px;top:${ground - rule - 52}px">${BODY_CM} cm</div>`;
  }
  for (let i = 0; i < cuts.length; i++) {
    const ground = Math.floor(i / 5) * rowH + up;
    inner += place(cuts[i], ks[i], slotX(i), ground).html;
  }
  for (let i = 0; i < cuts.length; i++) {
    const ground = Math.floor(i / 5) * rowH + up;
    inner += cap(slotX(i), ground + 20, `${i + 1} · ${esc(SKILLS[i][0])}`, esc(look.bodies[i].body), slotW);
  }
  const html = head(M, y0, CW, `The ten working bodies, all about knee-high (${BODY_CM} cm)`)
    + plateOpen(M, y0 + 100, CW, 2 * rowH) + inner + '</div>';
  return { html, bottom: y0 + 100 + 2 * rowH, cuts };
}

async function foldBand(key, look, work, y0, log, used) {
  const fw = 2200; const gap = 48; const bxPlate = M + fw + gap; const bw = CW - fw - gap; const ph = 860;
  let html = head(M, y0, fw, esc(look.fold.head)) + head(bxPlate, y0, bw, 'The block, close up');
  // the four steps
  let inner = `<div class="unit" style="left:70px;top:44px;white-space:nowrap">This fold is the only shape change.</div>`;
  const foldFile = path.join(work, look.fold.file);
  if (fs.existsSync(foldFile)) {
    const px = await loadPx(foldFile);
    const figs = look.fold.cuts ? splitFigures(px, look.fold.cuts) : findFigures(px, 4);
    const cuts = [];
    for (let i = 0; i < 4; i++) {
      cuts.push(await cutout(px, figs[i], path.join(work, 'cut', `${key}-fold-${i + 1}.png`), { flip: !!look.fold.flip?.[i] }));
      log.push(`${key} fold step ${i + 1}  x ${figs[i].x0}-${figs[i].x1}  y ${figs[i].y0}-${figs[i].y1}`);
    }
    used.push({ part: 'the fold, four steps', file: look.fold.file, figure: look.fold.flip ? 'all four (the last one mirrored)' : 'all four' });
    const slot = fw / 4; const ground = ph - 170;
    const k = Math.min(...cuts.map((c) => Math.min((slot - 70) / c.bw, (ground - 150) / c.bh)));
    const mid = ground - (k * Math.max(...cuts.map((c) => c.bh))) / 2;
    const spans = []; // each step's own left and right on the plate
    for (let i = 0; i < 4; i++) {
      const cx = (i + 0.5) * slot;
      const at = place(cuts[i], k, cx, ground);
      spans.push([at.left + k * cuts[i].bx, at.left + k * (cuts[i].bx + cuts[i].bw)]);
      inner += at.html;
      inner += `<div class="step" style="left:${cx - slot / 2 + 20}px;top:${ground + 26}px;width:${slot - 40}px"><b>${i + 1}</b>${esc(look.fold.steps[i])}</div>`;
    }
    // each arrow sits in the middle of the room between two steps, wherever a boom or a tail leaves it
    for (let i = 0; i < 3; i++) {
      const ax = (spans[i][1] + spans[i + 1][0]) / 2;
      inner += `<div class="arrow" style="left:${(ax - 60).toFixed(1)}px;top:${mid - 46}px;width:120px;text-align:center">&#8594;</div>`;
    }
  } else inner += missing('the fold');
  html += plateOpen(M, y0 + 100, fw, ph) + inner + '</div>';
  // the block close up, with its parts pointed out
  let binner = ''; let blockCut = null;
  const blockFile = path.join(work, look.block.file);
  if (fs.existsSync(blockFile)) {
    const { px, f } = await figureOf(work, look.block, 1);
    blockCut = await cutout(px, f, path.join(work, 'cut', `${key}-block.png`), { flip: !!look.block.flip });
    log.push(`${key} block  x ${f.x0}-${f.x1}  y ${f.y0}-${f.y1}`);
    used.push({ part: 'the block, close up', file: look.block.file, figure: look.block.flip ? 'mirrored' : 'as drawn' });
    const k = Math.min(620 / blockCut.bw, 620 / blockCut.bh);
    const cx = bw / 2; const ground = ph / 2 + (k * blockCut.bh) / 2 - 20;
    const at = place(blockCut, k, cx, ground);
    const bl = at.left + k * blockCut.bx; const bt = at.top + k * blockCut.by; const kw = k * blockCut.bw; const kh = k * blockCut.bh;
    const pt = ([fx, fy]) => [bl + (look.block.flip ? 1 - fx : fx) * kw, bt + fy * kh];
    const [cxp, cyp] = pt(look.block.clasp); const [sxp, syp] = pt(look.block.socket); const [fxp, fyp] = pt(look.block.face);
    const claspLeft = cxp < bl + kw / 2; // which side the clasp shows on
    const lw = Math.max(200, bl - 90); const rx = bl + kw + 50; const rw = bw - rx - 30;
    const side = (left, y, text) => (left
      ? `<div class="note" style="left:40px;top:${y - 62}px;width:${lw}px;text-align:right">${text}</div>`
      : `<div class="note" style="left:${rx}px;top:${y - 62}px;width:${rw}px">${text}</div>`);
    const lineTo = (left, y, tx, ty) => {
      const x = left ? 40 + lw + 14 : rx - 14;
      return `<line x1="${x}" y1="${y}" x2="${tx}" y2="${ty}" stroke="#7a4a2a" stroke-width="3.5"/><circle cx="${tx}" cy="${ty}" r="9" fill="#7a4a2a" stroke="#fff" stroke-width="3"/>`;
    };
    const socketY = Math.max(120, syp - 20);
    binner += at.html
      + side(claspLeft, cyp, 'The same brass clasp on both sides')
      + side(!claspLeft, fyp, 'Its face and colour still show')
      + side(!claspLeft, socketY - 150 < 60 ? 122 : socketY - 150, 'The same socket on top and underneath')
      + `<svg class="over" width="${bw}" height="${ph}">`
      + lineTo(claspLeft, cyp, cxp, cyp) + lineTo(!claspLeft, fyp, fxp, fyp)
      + lineTo(!claspLeft, socketY - 150 < 60 ? 122 : socketY - 150, sxp, syp)
      + '</svg>'
      + `<div class="dim" style="left:0;top:${Math.min(ph - 70, bt + kh + 30)}px;width:${bw}px;text-align:center">${BLOCK_CM} cm on every edge</div>`;
  } else binner = missing('the block');
  html += plateOpen(bxPlate, y0 + 100, bw, ph) + binner + '</div>';
  return { html, bottom: y0 + 100 + ph, blockCut };
}

async function sizeBand(key, look, work, y0, log, used, bodyCut, blockCut, rafi) {
  const ph = 1650; const S = 12; const ground = ph - 210; // S: pixels to a centimetre
  let inner = `<div class="abs" style="left:60px;top:${ground}px;width:${CW - 120}px;height:0;border-top:3px solid rgba(60,45,30,.25)"></div>`;
  const items = [];
  if (blockCut) {
    // the close-up looks down a little on the block, so its box is taller than its upright edge
    const k = (BLOCK_CM * S) / (blockCut.bh * (look.block.edge ?? 0.77));
    items.push({ c: blockCut, k, w: k * blockCut.bw, cm: BLOCK_CM, rise: BLOCK_CM * S, t: 'The block', s: `${BLOCK_CM} cm on every edge` });
  }
  {
    const k = (BODY_CM * S) / (bodyCut.feet - bodyCut.top);
    items.push({ c: bodyCut, k, w: k * bodyCut.bw, cm: BODY_CM, rise: BODY_CM * S, t: 'A working body', s: `about ${BODY_CM} cm tall` });
  }
  {
    const m = await sharp(rafi.file).metadata();
    const c = { file: rafi.file, w: m.width, h: m.height, bx: rafi.x, by: rafi.y, bw: rafi.w, bh: rafi.h, feet: rafi.y + rafi.h, top: rafi.y };
    const k = (RAFI_CM * S) / rafi.h;
    items.push({ c, k, w: k * rafi.w, cm: RAFI_CM, rise: RAFI_CM * S, t: 'Rafi', s: '1.10 m' });
  }
  const wheelFile = path.join(work, look.wheel.file);
  if (fs.existsSync(wheelFile)) {
    const { px, f } = await figureOf(work, look.wheel, 1);
    const c = await cutout(px, f, path.join(work, 'cut', `${key}-wheel.png`), { margin: 40 });
    log.push(`${key} wheel  x ${f.x0}-${f.x1}  y ${f.y0}-${f.y1}`);
    used.push({ part: 'ten blocks linked into a wheel', file: look.wheel.file, figure: 'whole picture' });
    const k = (WHEEL_CM * S) / c.bh;
    items.push({ c, k, w: k * c.bw, cm: WHEEL_CM, rise: WHEEL_CM * S, t: 'Ten blocks linked into a wheel', s: 'about 1 m across' });
  }
  const total = items.reduce((a, it) => a + it.w, 0);
  const gapX = (CW - 300 - total) / Math.max(1, items.length - 1);
  let x = 190;
  for (const it of items) {
    const cx = x + it.w / 2;
    inner += place(it.c, it.k, cx, ground).html;
    // a height mark at the figure's left
    const lx = x - 46; const ty = ground - it.rise;
    inner += `<div class="abs" style="left:${lx}px;top:${ty}px;width:0;height:${it.rise}px;border-left:4px solid #7a4a2a"></div>`
      + `<div class="abs" style="left:${lx - 14}px;top:${ty}px;width:32px;height:0;border-top:4px solid #7a4a2a"></div>`
      + `<div class="abs" style="left:${lx - 14}px;top:${ground - 2}px;width:32px;height:0;border-top:4px solid #7a4a2a"></div>`
      + `<div class="dim" style="left:${lx - 60}px;top:${ty - 50}px">${it.cm >= 100 ? (it.cm / 100).toFixed(2) + ' m' : it.cm + ' cm'}</div>`;
    inner += cap(cx, ground + 34, esc(it.t), esc(it.s), 900);
    x += it.w + gapX;
  }
  if (!fs.existsSync(wheelFile)) inner += missing('the wheel');
  inner += `<div class="big" style="left:110px;top:90px;font-size:64px">All drawn to one scale</div>`
    + `<div class="unit" style="left:110px;top:200px;width:1120px">The block is half as tall as a working body. Five in a row make 1&nbsp;m. Ten hooked side to side close into a wheel about as tall as Rafi.</div>`;
  const html = head(M, y0, CW, 'Ten blocks linked into a wheel, with Rafi for size')
    + plateOpen(M, y0 + 100, CW, ph) + inner + '</div>';
  return { html, bottom: y0 + 100 + ph };
}

async function plankBand(key, look, work, y0, log, used) {
  const ph = 800; const each = 400; const rowW = 5 * each; const left = 190;
  let inner = '';
  const file = path.join(work, look.plank.file);
  if (fs.existsSync(file)) {
    const { px, f } = await figureOf(work, look.plank, 1);
    const c = await cutout(px, f, path.join(work, 'cut', `${key}-plank.png`), { margin: 40 });
    log.push(`${key} plank  x ${f.x0}-${f.x1}  y ${f.y0}-${f.y1}`);
    used.push({ part: 'a row of blocks measuring a plank', file: look.plank.file, figure: 'whole picture' });
    // the row's own two ends, in the picture's own pixels (the plank and the end clasps run a little past it)
    const [r0, r1] = look.plank.row ? look.plank.row.map((x) => (x - f.x0) / c.bw) : [0, 1];
    const k = rowW / (c.bw * (r1 - r0));
    const ground = 70 + k * c.bh;
    const cx = left + rowW / 2 + k * c.bw * (0.5 - (r0 + r1) / 2);
    inner += place(c, k, cx, ground).html;
    const ry = ground + 34;
    inner += `<div class="abs" style="left:${left}px;top:${ry}px;width:${rowW}px;height:0;border-top:4px solid #7a4a2a"></div>`;
    for (let i = 0; i <= 5; i++) {
      const tx = left + i * each;
      inner += `<div class="abs" style="left:${tx - 2}px;top:${ry - 16}px;width:0;height:36px;border-left:4px solid #7a4a2a"></div>`
        + `<div class="dim" style="left:${tx - 100}px;top:${ry + 30}px;width:200px;text-align:center">${i === 0 ? '0' : i === 5 ? '1 m' : i * BLOCK_CM + ' cm'}</div>`;
    }
  } else inner = missing('the measuring row');
  const tx = left + rowW + 150; const tw = CW - tx - 90;
  inner += `<div class="big" style="left:${tx}px;top:150px">5 blocks × ${BLOCK_CM} cm = 1 m</div>`
    + `<div class="unit" style="left:${tx}px;top:290px;width:${tw}px">Five blocks hook together by their clasps and lie along the plank: it is five blocks long.</div>`
    + `<div class="unit" style="left:${tx}px;top:480px;width:${tw}px">The block is the world’s unit for anything: a length, a weight, a part of a whole, a square, a cube.</div>`;
  const html = head(M, y0, CW, 'A short row of blocks measuring a plank')
    + plateOpen(M, y0 + 100, CW, ph) + inner + '</div>';
  return { html, bottom: y0 + 100 + ph };
}

async function buildPage(key, work, rafi) {
  const look = LOOKS[key]; const log = []; const used = [];
  let body = `<div class="title">Look ${key}</div><div class="lead">${esc(look.line)}</div>`
    + '<div class="corner">Aetherwild · the Gearlings’ new look · one of three to pick from</div>';
  const a = await bodiesBand(key, look, work, 300, log, used);
  const b = await foldBand(key, look, work, a.bottom + 60, log, used);
  const c = await sizeBand(key, look, work, b.bottom + 60, log, used, a.cuts[1], b.blockCut, rafi);
  const d = await plankBand(key, look, work, c.bottom + 60, log, used);
  body += a.html + b.html + c.html + d.html
    + `<div class="footline" style="top:${d.bottom + 34}px">The ten skills and colours are the same in all three looks, so you can compare body for body. No names yet.</div>`;
  return { key, body, height: d.bottom + 110, log, used };
}

const pageHtml = (body, height) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}${extraCss}html,body{width:${PW}px;height:${height}px}</style></head><body>${body}</body></html>`;

async function main() {
  const args = process.argv.slice(2);
  const ri = args.indexOf('--rafi');
  const rafiArg = ri >= 0 ? args.splice(ri, 2)[1] : null;
  const [work, out, ...keys] = args;
  if (!work || !out) { console.error('usage: node tools/look/gearlings/board_gearlings.mjs WORK_DIR OUT_DIR [A B C] [--rafi FILE]'); process.exit(2); }
  const which = keys.length ? keys : Object.keys(LOOKS);
  // Rafi's cut-out from the cast sheet's work folder, with the box its figure fills
  const rafiFile = rafiArg ?? path.resolve(work, '../../work/cut/rafi-original.png');
  const boxes = JSON.parse(fs.readFileSync(path.join(path.dirname(rafiFile), 'boxes.json'), 'utf8'));
  const rb = boxes[path.basename(rafiFile, '.png')];
  const rafi = { file: rafiFile, x: rb.x, y: rb.y, w: rb.w, h: rb.h };
  fs.mkdirSync(path.join(out, 'big'), { recursive: true });
  fs.mkdirSync(path.join(work, 'pages'), { recursive: true });
  const pages = [];
  for (const key of which) pages.push(await buildPage(key, work, rafi));
  const allUsed = fs.existsSync(path.join(work, 'used.json')) ? JSON.parse(fs.readFileSync(path.join(work, 'used.json'), 'utf8')) : {};
  for (const p of pages) {
    const name = `look-${p.key}`;
    const htmlPath = path.join(work, 'pages', name + '.html');
    fs.writeFileSync(htmlPath, pageHtml(p.body, p.height));
    // Single-process: inside a job's sandbox the usual launch dies at once; this form starts. In that form
    // closing a page's context takes the browser down with it, so each page gets a browser of its own.
    const browser = await chromium.launch({ args: ['--single-process', '--no-zygote'] });
    try {
      const ctx = await browser.newContext({ viewport: { width: PW, height: p.height }, deviceScaleFactor: 1 });
      const pg = await ctx.newPage();
      await pg.goto(fileUrl(htmlPath));
      await pg.waitForLoadState('load');
      await pg.evaluate(() => Promise.all(Array.from(document.images).map((im) => im.decode().catch(() => null))));
      const broken = await pg.evaluate(() => Array.from(document.images).filter((im) => !im.naturalWidth).map((im) => im.src));
      if (broken.length) throw new Error(`${name}: pictures did not load: ${broken.join(', ')}`);
      const big = path.join(out, 'big', name + '.png');
      await pg.screenshot({ path: big, clip: { x: 0, y: 0, width: PW, height: p.height } });
      await sharp(big).resize({ width: 1920, kernel: 'lanczos3' }).png().toFile(path.join(out, name + '.png'));
    } finally {
      await browser.close().catch(() => null);
    }
    allUsed[p.key] = p.used;
    console.log(p.log.join('\n'));
    console.log(`  ${name}.png  ${PW / 2} x ${Math.round(p.height / 2)}`);
  }
  fs.writeFileSync(path.join(work, 'used.json'), JSON.stringify(allUsed, null, 1));
}

await main();
