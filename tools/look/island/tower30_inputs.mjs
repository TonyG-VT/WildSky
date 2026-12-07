#!/usr/bin/env node
// Inputs for redrawing Orin's clock tower 30 m tall (the clock-tower-30m job, 2026-12-06). The user, about the passed
// village pictures: "But the clock \"Tower\" looks tiny / I mean it has the word tower in its name", then "Yes, make it
// 30 m" (docs/decisions.md). Makes three reference pictures in WORK (default OUT/work/tower30/refs/):
//
//   guide-30m.png    a flat proportion guide, drawn here from the sizes in words: the tower (30 m to the tip of its
//                    roof, 5 m wide, clock faces 3 m across with their middles 20.5 m up, the bell loft above them, a
//                    steep spire, the workshop at its foot) between two two-storey houses (8.5 m to the ridge) and a
//                    1.25 m child, all at one scale on one ground line. Plain grey shapes, no words.
//   details.png      the passed close-ups of board 24 side by side (a clock face, the bell loft, the workshop and its
//                    cart), so the details carry over without the old tower's stocky shape.
//   square-houses.png the passed square picture (09a) cropped to its houses, well and stalls: the old tower at its
//                    left edge and Bea at her scale are cut off.
//
//   node tools/look/island/tower30_inputs.mjs [WORK]
import sharp from 'sharp';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const WORK = process.argv[2] ?? path.join(OUT, 'work', 'tower30', 'refs');
fs.mkdirSync(WORK, { recursive: true });
const OLD = (f) => path.join(OUT, 'work', 'codex-clocktower', 'out', f);

// ---------------------------------------------------------------- the proportion guide (1920 x 1080, 16:9)
// Sizes in metres; one scale for everything. Ground at y = 1010, 30 px a metre, so the weathervane's top (31.6 m)
// sits at y = 62.
export const SIZES = {
  towerTop: 30, shaftW: 5, plinthH: 0.6, clockC: 20.5, clockD: 3, clockStage: [18.6, 22.6], loft: [22.6, 25.6],
  roofBase: 25.6, vane: 1.6, house: { w: 6.5, eave: 5.7, ridge: 8.5, chimney: 9.6 }, child: 1.25,
  workshop: { w: 4, wallH: 3.8, outerH: 2.6 }, door: { w: 1.4, h: 2.4 },
};
const S = SIZES; const K = 30; const G = 1010; const CX = 960;
const y = (m) => G - m * K; const px = (m) => m * K;
const rect = (x, top, w, h, fill, extra = '') => `<rect x="${x}" y="${top}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
let svg = '';
svg += rect(0, 0, 1920, G, '#e4e8ec');
svg += rect(0, G, 1920, 1080 - G, '#b9b4aa');
// two houses either side of the tower, gable ends to us, with a gap
const house = (cx) => {
  const w = px(S.house.w); const x = cx - w / 2;
  let h = rect(x, y(S.house.eave), w, px(S.house.eave), '#a9a39a');
  h += `<polygon points="${x - 10},${y(S.house.eave)} ${cx},${y(S.house.ridge)} ${x + w + 10},${y(S.house.eave)}" fill="#8f7f74"/>`;
  h += rect(cx + w * 0.18, y(S.house.chimney), px(0.8), px(S.house.chimney - S.house.eave), '#8f7f74');
  for (const fx of [0.22, 0.62]) for (const fy of [1.6, 4.0]) h += rect(x + w * fx, y(fy + 1.1), px(1.0), px(1.1), '#c9c2b6');
  return h;
};
svg += house(CX - 420);
svg += house(CX + 470);
// the tower
const tx = CX - px(S.shaftW) / 2; const tw = px(S.shaftW);
svg += rect(tx - 6, y(S.plinthH), tw + 12, px(S.plinthH), '#8d877e');
svg += rect(tx, y(S.clockStage[0]), tw, px(S.clockStage[0] - S.plinthH), '#9e988f');
for (const m of [6.5, 12.5]) svg += rect(tx - 4, y(m), tw + 8, 8, '#6f6259'); // oak bands at the floors
for (const m of [8.5, 14.5]) svg += rect(CX - 8, y(m + 1.2), 16, px(1.2), '#6f6259'); // small slit windows
svg += rect(tx - 8, y(S.clockStage[1]), tw + 16, px(S.clockStage[1] - S.clockStage[0]), '#958f86');
svg += `<circle cx="${CX}" cy="${y(S.clockC)}" r="${px(S.clockD / 2)}" fill="#efe9dc" stroke="#8a7347" stroke-width="5"/>`;
svg += `<line x1="${CX}" y1="${y(S.clockC)}" x2="${CX}" y2="${y(S.clockC) - 34}" stroke="#5a4a32" stroke-width="5"/>`;
svg += `<line x1="${CX}" y1="${y(S.clockC)}" x2="${CX + 22}" y2="${y(S.clockC) + 30}" stroke="#5a4a32" stroke-width="5"/>`;
svg += rect(tx - 4, y(S.loft[1]), tw + 8, px(S.loft[1] - S.loft[0]), '#9e988f');
svg += `<path d="M ${tx + 14} ${y(S.loft[0]) - 4} L ${tx + 14} ${y(S.loft[1] - 1.0)} Q ${CX} ${y(S.loft[1] - 0.1)} ${tx + tw - 14} ${y(S.loft[1] - 1.0)} L ${tx + tw - 14} ${y(S.loft[0]) - 4} Z" fill="#5c5650"/>`;
for (const [bx, r] of [[-44, 8], [-20, 10], [6, 12], [32, 9], [52, 7]]) svg += `<circle cx="${CX + bx}" cy="${y(S.loft[0] + 1.3)}" r="${r}" fill="#b08d4a"/>`;
svg += `<polygon points="${tx - 16},${y(S.roofBase)} ${CX},${y(S.towerTop)} ${tx + tw + 16},${y(S.roofBase)}" fill="#8f6a5c"/>`;
svg += rect(CX - 2, y(S.towerTop + S.vane), 4, px(S.vane), '#8a7347');
svg += `<circle cx="${CX}" cy="${y(S.towerTop + S.vane) + 10}" r="11" fill="none" stroke="#8a7347" stroke-width="4"/>`;
// the brass rungs up the front-right corner, ground to the loft's sill
for (let m = 0.6; m < S.loft[0]; m += 0.6) svg += rect(tx + tw - 22, y(m), 15, 3, '#b39a62');
// the tower's door and the workshop lean-to on its right
svg += `<path d="M ${CX - px(S.door.w) / 2} ${G} L ${CX - px(S.door.w) / 2} ${y(S.door.h - 0.7)} Q ${CX} ${y(S.door.h + 0.1)} ${CX + px(S.door.w) / 2} ${y(S.door.h - 0.7)} L ${CX + px(S.door.w) / 2} ${G} Z" fill="#6f6259"/>`;
const wx = tx + tw; const ww = px(S.workshop.w);
svg += `<polygon points="${wx},${G} ${wx},${y(S.workshop.wallH)} ${wx + ww + 10},${y(S.workshop.outerH - 0.2)} ${wx + ww},${y(S.workshop.outerH - 0.2)} ${wx + ww},${G}" fill="#a49b8c"/>`;
svg += `<polygon points="${wx},${y(S.workshop.wallH) - 6} ${wx + ww + 14},${y(S.workshop.outerH - 0.2) - 6} ${wx + ww + 14},${y(S.workshop.outerH - 0.2) + 6} ${wx},${y(S.workshop.wallH) + 8}" fill="#8f6a5c"/>`;
svg += rect(wx + 22, y(2.3), px(2.3), px(1.3), '#d9b36a');
// the child for size, standing on the cobbles in front of the workshop
const cxk = wx + ww + 70; const ch = px(S.child);
svg += `<ellipse cx="${cxk}" cy="${G - ch + 6}" rx="6" ry="6.5" fill="#5f6f86"/>`;
svg += rect(cxk - 6, G - ch + 11, 12, ch * 0.48, '#5f6f86', 'rx="4"');
svg += rect(cxk - 6, G - ch * 0.44, 5, ch * 0.44, '#5f6f86');
svg += rect(cxk + 1, G - ch * 0.44, 5, ch * 0.44, '#5f6f86');
const guide = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${svg}</svg>`;
await sharp(Buffer.from(guide)).png().toFile(path.join(WORK, 'guide-30m.png'));
fs.writeFileSync(path.join(WORK, 'guide-30m.svg'), guide);

// ---------------------------------------------------------------- the passed details, side by side on the grey
const H = 760; const GAP = 40; const parts = [];
let x = GAP;
for (const f of ['clock_face.png', 'bell_loft.png', 'workshop.png']) {
  const buf = await sharp(OLD(f)).resize({ height: H }).png().toBuffer();
  const m = await sharp(buf).metadata();
  parts.push({ input: buf, left: x, top: GAP });
  x += m.width + GAP;
}
await sharp({ create: { width: x, height: H + 2 * GAP, channels: 3, background: '#dcdcdc' } }).composite(parts).png()
  .toFile(path.join(WORK, 'details.png'));

// ---------------------------------------------------------------- the square's houses, without the old tower or Bea
const SQ = path.join(OUT, 'work', 'picked', '09-square-market.jpg');
await sharp(SQ).extract({ left: 188, top: 0, width: 636, height: 768 }).png().toFile(path.join(WORK, 'square-houses.png'));
console.log('wrote', ['guide-30m.png', 'details.png', 'square-houses.png'].map((f) => path.join(WORK, f)).join('\n      '));
