#!/usr/bin/env node
// A contact sheet of pictures for a quick look: each picture fitted into a cell with its file name under it.
//   node tools/look/island/contact.mjs OUT.jpg [--cols 4] [--cell 640] PICTURE...
import sharp from 'sharp';
import path from 'node:path';
const args = process.argv.slice(2);
const out = args.shift();
let cols = 4; let cell = 640; const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--cols') cols = Number(args[++i]); else if (args[i] === '--cell') cell = Number(args[++i]); else files.push(args[i]);
}
const ch = Math.round(cell * 0.62); const label = 34; const rows = Math.ceil(files.length / cols);
const comps = [];
for (let i = 0; i < files.length; i++) {
  const r = Math.floor(i / cols); const c = i % cols;
  const img = await sharp(files[i]).resize({ width: cell - 10, height: ch - 10, fit: 'inside' }).png().toBuffer();
  const m = await sharp(img).metadata();
  comps.push({ input: img, left: c * cell + Math.round((cell - m.width) / 2), top: r * (ch + label) + Math.round((ch - m.height) / 2) });
  const name = path.basename(path.dirname(path.dirname(files[i]))).replace('codex-', '') + '/' + path.basename(files[i]);
  const svg = `<svg width="${cell}" height="${label}"><text x="${cell / 2}" y="24" font-size="20" text-anchor="middle" font-family="Helvetica" fill="#333">${name}</text></svg>`;
  comps.push({ input: Buffer.from(svg), left: c * cell, top: r * (ch + label) + ch });
}
await sharp({ create: { width: cols * cell, height: rows * (ch + label), channels: 3, background: '#f4f1ea' } }).composite(comps).jpeg({ quality: 86 }).toFile(out);
console.log('wrote', out, files.length, 'pictures');
