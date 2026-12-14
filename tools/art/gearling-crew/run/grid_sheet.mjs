// grid_sheet.mjs: lay pictures out in a labelled grid (a design picture beside the 3D, before beside after). Run from the lane's worktree root, where sharp is installed:
//   node tools/art/gearling-crew/run/grid_sheet.mjs SPEC.json
// SPEC: {out, title, paper?: '#8a8f96', cols, cell: [w, h], tiles: [{file, crop?: [x, y, w, h], label}]}
// Each tile is cut to `crop`, flattened on the paper colour and fitted inside the cell (never stretched).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const sharp = createRequire(path.resolve('package.json'))('sharp');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const paper = spec.paper || '#8a8f96';
const [cw, ch] = spec.cell;
const pad = 14, labelH = 34, titleH = spec.title ? 56 : 0;
const cols = spec.cols, rows = Math.ceil(spec.tiles.length / cols);
const width = pad + cols * (cw + pad), height = titleH + pad + rows * (ch + labelH + pad);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (s, w, h, size, weight) => Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="4" y="${Math.round(h * 0.72)}" ` +
    `font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="#101214">${esc(s)}</text></svg>`);
const layers = [];
if (spec.title) layers.push({input: text(spec.title, width - 2 * pad, titleH, 30, 700), left: pad, top: 0});
for (let i = 0; i < spec.tiles.length; i++) {
    const t = spec.tiles[i];
    let p = sharp(t.file);
    if (t.crop) p = sharp(await p.extract({left: t.crop[0], top: t.crop[1], width: t.crop[2], height: t.crop[3]}).png().toBuffer());
    const buf = await p.flatten({background: paper}).resize(cw, ch, {fit: 'contain', background: paper, kernel: t.nearest ? 'nearest' : 'lanczos3'}).png().toBuffer();
    const x = pad + (i % cols) * (cw + pad), y = titleH + pad + Math.floor(i / cols) * (ch + labelH + pad);
    layers.push({input: buf, left: x, top: y + labelH});
    layers.push({input: text(t.label || '', cw, labelH, 22, 600), left: x, top: y});
}
await sharp({create: {width, height, channels: 3, background: paper}}).composite(layers).png().toFile(spec.out);
console.log('SHEET', spec.out, width + 'x' + height);
