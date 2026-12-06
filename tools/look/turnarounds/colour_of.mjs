#!/usr/bin/env node
// The middle (median) colour of one material inside a box of a picture, to compare the same thing across
// pictures (is the hat the same yellow in every view?).
//   node tools/look/turnarounds/colour_of.mjs PICTURE x,y,w,h [--like warm-yellow|any]
// --like warm-yellow counts only yellow-to-orange pixels (so hair, skin shadows and the background are left out).
import sharp from 'sharp';
const args = process.argv.slice(2);
const li = args.indexOf('--like'); const like = li >= 0 ? args.splice(li, 2)[1] : 'any';
const [file, boxS] = args;
const [x, y, w, h] = boxS.split(',').map(Number);
const { data, info } = await sharp(file).removeAlpha().extract({ left: x, top: y, width: w, height: h }).raw().toBuffer({ resolveWithObject: true });
const ch = [[], [], []];
for (let i = 0; i < data.length; i += info.channels) {
  const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
  const ok = like === 'any' || (r > 170 && g > 0.55 * r && g < 0.9 * r && b < 0.55 * r);
  if (ok) { ch[0].push(r); ch[1].push(g); ch[2].push(b); }
}
const m = ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);
console.log(`${file.split('/').slice(-2).join('/')}: rgb(${m.join(', ')}) from ${ch[0].length} pixels`);
