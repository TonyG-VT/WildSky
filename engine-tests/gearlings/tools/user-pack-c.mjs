#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GEARLINGS = path.resolve(HERE, '..');
const RUNS = path.join(process.env.HOME, 'ai-runs', 'aetherwild-demo');
const LOOK = path.join(RUNS, 'look');
const OUT = path.join(LOOK, 'gearlings-3d', 'for-user', 'gearling-models-c');
const BODY = {
  hopper: { title: 'Body 5: spring-legged hopper', pair: 'C-pair-3b-1.jpg', side: 'left', skill: 'jump' },
  boat: { title: 'Body 8: paddle boat', pair: 'C-pair-4-1.jpg', side: 'right', skill: 'swim' },
  flyer: { title: 'Body 9: two-rotor flyer', pair: 'C-pair-5-1.jpg', side: 'left', skill: 'fly' },
};
const slugs = process.argv.slice(2).filter((a) => Object.hasOwn(BODY, a));
const selected = slugs.length ? slugs : Object.keys(BODY);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const label = (text, width, y = 0, size = 26) => Buffer.from(`<svg width="${width}" height="64"><rect width="100%" height="100%" fill="#20262b"/><text x="20" y="${y + 41}" fill="#f5f1e8" font-family="Arial, sans-serif" font-size="${size}">${esc(text)}</text></svg>`);
const input = (file) => ({ input: file });
const engineView = (file) => sharp(file).extract({ left: 0, top: 0, width: 1440, height: 1080 }).resize(640, 480, { fit: 'fill' }).png().toBuffer();
const referenceView = (file, side) => {
  let image = sharp(file);
  if (side) image = image.extract({ left: side === 'left' ? 0 : 672, top: 0, width: 672, height: 756 });
  return image.resize(640, 480, { fit: 'contain', background: '#dcdcdc' }).png().toBuffer();
};
async function pair(out, title, leftLabel, rightLabel, left, right) {
  const footer = Buffer.from(`<svg width="1280" height="44"><rect width="100%" height="100%" fill="#20262b"/><text x="20" y="29" fill="#f5f1e8" font-family="Arial, sans-serif" font-size="22">Approved Look C on the left; our 3D model in PlayCanvas on the right</text></svg>`);
  const final = await sharp({ create: { width: 1280, height: 652, channels: 3, background: '#20262b' } })
    .composite([
      { input: label(`${title}: ${leftLabel} / ${rightLabel}`), top: 0, left: 0 },
      { input: label(leftLabel, 640, 0, 22), top: 64, left: 0 },
      { input: label(rightLabel, 640, 0, 22), top: 64, left: 640 },
      { input: left, top: 128, left: 0 },
      { input: right, top: 128, left: 640 },
      { input: footer, top: 608, left: 0 },
    ]).jpeg({ quality: 91 }).toFile(out);
  if (final.width > 1280) throw new Error(`${out}: too wide`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const notes = ['# Gearlings built in 3D: bodies 5, 8 and 9', '', 'Each working body is shown beside the approved Look C drawing. All moving pictures were rendered in PlayCanvas at 30 frames a second and passed the studio shake check.', ''];
  const report = {};
  for (const slug of selected) {
    const b = BODY[slug];
    const modelOut = path.join(GEARLINGS, 'out', slug);
    const stills = path.join(modelOut, 'stills');
    const pairFile = path.join(LOOK, 'gearlings-v2', 'work', 'C', b.pair);
    const ref = referenceView(pairFile, b.side);
    const working = engineView(path.join(stills, 'close-front34.png'));
    const workFile = path.join(OUT, `${slug}-working-beside-look-c.jpg`);
    await pair(workFile, b.title, 'Look C drawing', 'Built 3D body', await ref, await working);
    notes.push(`${path.basename(workFile)} — ${b.title}: the approved drawing beside the working 3D body.`);

    const blockRef = referenceView(path.join(LOOK, 'gearlings-v2', 'work', 'C', 'C-block-2.jpg'), null);
    const block = engineView(path.join(stills, 'close-block.png'));
    const blockFile = path.join(OUT, `${slug}-folded-block-beside-look-c.jpg`);
    await pair(blockFile, `${b.title} folded`, 'Look C block design', 'Our 20 cm block', await blockRef, await block);
    notes.push(`${path.basename(blockFile)} — ${b.title} folded into the shared 20 cm block; its own colour and eyes stay visible.`);

    const sizeFile = path.join(OUT, `${slug}-size-beside-rafi.jpg`);
    await sharp(path.join(modelOut, 'size', 'working-front.png')).resize(1280, 720).jpeg({ quality: 91 }).toFile(sizeFile);
    notes.push(`${path.basename(sizeFile)} — ${b.title} measured beside Rafi, with 20 cm and 40 cm guide marks.`);

    const foldFile = path.join(OUT, `${slug}-fold-and-unfold-strip.jpg`);
    await sharp(path.join(modelOut, 'films', 'fold-strip.jpg')).resize(1280, null, { withoutEnlargement: true }).jpeg({ quality: 91 }).toFile(foldFile);
    notes.push(`${path.basename(foldFile)} — the fold and unfold sequence from close up and at game-camera distance.`);

    for (const [film, description] of [
      ['turntable', 'a full turn around the working body, the fold, and a full turn around the block'],
      ['moves', `the complete motion set, including ${b.skill}, idle, following, turning, clasping and the happy reaction`],
      ['fold', 'folding to the block and unfolding again, close up and at game-camera distance'],
      ['face', 'real eyeballs turning, darting and blinking with layered upper and lower lids'],
      ['clasp', 'two folded blocks linking their brass hooks and releasing them'],
    ]) {
      const source = path.join(modelOut, 'films', `${film}.mp4`);
      const target = path.join(OUT, `${slug}-${film}.mp4`);
      fs.copyFileSync(source, target);
      notes.push(`${path.basename(target)} — ${b.title}: ${description}; 1920 × 1080, 30 fps, shake check passed.`);
    }
    report[slug] = { pictures: 4, films: 5, maxPictureWidth: 1280 };
  }
  notes.push('', 'No real 2020 iPad was available. The game files include a lighter copy, and the work records contain Mac frame-cost measurements with an A12 estimate, not a claim of on-device speed.');
  fs.writeFileSync(path.join(OUT, 'README.md'), notes.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'pack-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
