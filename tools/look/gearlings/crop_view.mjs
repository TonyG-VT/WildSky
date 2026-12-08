// Cut a region out of a picture for a close look: node tools/look/gearlings/crop_view.mjs IN OUT X Y W H [OUT_WIDTH]
import sharp from 'sharp';
const [src, dst, x, y, w, h, ow] = process.argv.slice(2);
const m = await sharp(src).metadata();
const left = Math.max(0, +x); const top = Math.max(0, +y);
const width = Math.min(m.width - left, +w); const height = Math.min(m.height - top, +h);
let im = sharp(src).extract({ left, top, width, height });
if (ow) im = im.resize({ width: +ow, kernel: 'lanczos3' });
await im.png().toFile(dst);
console.log(dst, width, height);
