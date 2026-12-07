// A close look at one Gearling from the follow camera: the normal picture and the measuring picture, cropped round it.
import path from 'node:path';
import sharp from 'sharp';
import { openPage } from '../serve.mjs';
const [, , name = 'hike', dist = '6', t = '15', extra = ''] = process.argv;
const out = '/Users/tony.guillaro/ai-runs/aetherwild-demo/shots/grass';
const { browser, page } = await openPage({ query: `?still=1${extra}` });
const gs = await page.evaluate(() => __grass.gearlings);
const i = gs.findIndex((g) => g.name === name);
const g = gs[i];
const ang = Math.atan2(-g.z, -g.x);
const cx = g.x + Math.cos(ang) * Number(dist), cz = g.z + Math.sin(ang) * Number(dist);
await page.evaluate(([x, z, tx, tz, tt]) => { __grass.setTime(tt); __grass.stand(x, z, tx, tz); }, [cx, cz, g.x - Math.sin(ang) * 0.6, g.z + Math.cos(ang) * 0.6, Number(t)]);
await page.evaluate(() => __grass.frames(4));
const a = await page.screenshot();
await page.evaluate((ii) => __grass.measureMode.set(ii), i);
await page.evaluate(() => __grass.frames(3));
const b = await page.screenshot();
// find the Gearling's box from the measuring picture without grass
await page.evaluate(() => __grass.showGrass(false));
await page.evaluate(() => __grass.frames(3));
const c = await page.screenshot();
const { data, info } = await sharp(c).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) { const o = (y * info.width + x) * 3; const r = data[o], gg = data[o + 1], bb = data[o + 2]; if ((r > 160 && gg < 70 && bb < 70) || (gg > 160 && r < 70 && bb < 70) || (bb > 160 && r < 70 && gg < 70)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
const pad = 60, left = Math.max(0, x0 - pad), top = Math.max(0, y0 - pad), w = Math.min(info.width - left, x1 - x0 + 2 * pad), h = Math.min(info.height - top, y1 - y0 + 2 * pad);
const crop = async (buf, file) => sharp(buf).extract({ left, top, width: w, height: h }).resize({ width: w * 4, kernel: 'nearest' }).toFile(path.join(out, file));
await crop(a, `peek-${name}-${dist}m-look.png`);
await crop(b, `peek-${name}-${dist}m-measure.png`);
await crop(c, `peek-${name}-${dist}m-bare.png`);
console.log({ box: [x0, y0, x1, y1] });
await browser.close();
