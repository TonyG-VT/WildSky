#!/usr/bin/env node
// Print the mean colour at named points of a picture, and save a strip of chips to look at.
//   node tools/look/turnarounds/sample_points.mjs PICTURE OUT.png name:x,y name:x,y ...
import sharp from 'sharp';
import { sample } from './boards_lib.mjs';
const [pic, out, ...pts] = process.argv.slice(2);
const chips = [];
for (const p of pts) {
  const [name, xy] = p.split(':'); const [x, y] = xy.split(',').map(Number);
  const hex = await sample(pic, x, y, 7);
  chips.push({ name, hex });
}
console.log(chips.map((c) => `${c.name} ${c.hex}`).join('  '));
const S = 90;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S * chips.length}" height="${S}">` + chips.map((c, i) => `<rect x="${i * S}" y="0" width="${S}" height="${S}" fill="${c.hex}"/>`).join('') + '</svg>';
await sharp(Buffer.from(svg)).png().toFile(out);
