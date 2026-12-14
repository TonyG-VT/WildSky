#!/usr/bin/env node
// sheet.mjs: lays pictures side by side on one labelled page (a 1920 x 1080 PNG by default), for showing a
// Gearling beside its Look C picture.
//
//   node tools/art/gearling-crew/sheet.mjs SPEC.json
//
// SPEC: { out, width?, height?, title?, note?, panels: [{ file, x, y, w, h, label?, crop?: {left, top, width,
// height} }] }. Each picture is cropped (if asked), fitted inside its box on the page's grey and labelled under it.
import fs from 'node:fs';
import sharp from 'sharp';

const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const W = spec.width ?? 1920;
const H = spec.height ?? 1080;
const BG = { r: 226, g: 224, b: 220, alpha: 1 };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const layers = [];
for (const p of spec.panels) {
  let img = sharp(p.file);
  if (p.crop) img = img.extract(p.crop);
  const buf = await img.resize(p.w, p.h, { fit: 'contain', background: BG }).png().toBuffer();
  layers.push({ input: buf, left: p.x, top: p.y });
}
const text = [];
if (spec.title) text.push(`<text x="40" y="58" font-family="Avenir Next, Helvetica" font-size="38" font-weight="600" fill="#3a2a20">${esc(spec.title)}</text>`);
if (spec.note) text.push(`<text x="40" y="${H - 28}" font-family="Avenir Next, Helvetica" font-size="22" fill="#5a4a40">${esc(spec.note)}</text>`);
for (const p of spec.panels) {
  if (!p.label) continue;
  const lines = Array.isArray(p.label) ? p.label : [p.label];
  lines.forEach((ln, i) => {
    text.push(`<text x="${p.x + p.w / 2}" y="${p.y + p.h + 32 + i * 28}" text-anchor="middle" font-family="Avenir Next, Helvetica" font-size="${i ? 21 : 25}" font-weight="${i ? 400 : 600}" fill="#3a2a20">${esc(ln)}</text>`);
  });
}
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${text.join('')}</svg>`);
layers.push({ input: svg, left: 0, top: 0 });
await sharp({ create: { width: W, height: H, channels: 4, background: BG } }).composite(layers).png().toFile(spec.out);
console.log('wrote', spec.out);
