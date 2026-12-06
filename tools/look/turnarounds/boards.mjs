#!/usr/bin/env node
// Builds the turnaround boards for look checkpoint 1 (job 9b): 1920x1080 pictures with plain words, one or
// two per piece, plus 3840x2160 copies.
//
//   node tools/look/turnarounds/boards.mjs [NAME ...]        (no names: every board whose pictures exist)
//
// Reads the picked pictures from OUT/sheets/ (put there by build_sheets.mjs) and writes OUT/NAME.png and
// OUT/4k/NAME.png, where OUT is ~/ai-runs/aetherwild-demo/look/turnarounds. Nothing is drawn here: every
// picture on a board is a picked design picture, a copy of the boy's passed sheets, or an enlargement of one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { title, foot, head, para, cap, tag, plate, chips, crop, render, size, fileUrl, gridCells } from './boards_lib.mjs';

// TURN_OUT points a later job at its own folder (the look5-windmill job, 2026-12-06); copy work/refs/boy there
// first (the passed boy's views, used for the child drawn for scale).
const OUT = process.env.TURN_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/turnarounds');
const SH = path.join(OUT, 'sheets');
const WORK = path.join(OUT, 'work');
const CROPS = path.join(WORK, 'crops');
const have = (...f) => f.every((x) => fs.existsSync(x));
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// The median colour of a picture (or of a box inside it), as #rrggbb.
async function median(file, box) {
  let im = sharp(file).removeAlpha();
  if (box) im = im.extract({ left: Math.round(box.x), top: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) });
  const { data, info } = await im.resize({ width: 64, height: 64, fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const ch = [[], [], []];
  for (let i = 0; i < data.length; i += info.channels) for (let c = 0; c < 3; c++) ch[c].push(data[i + c]);
  return '#' + ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1].toString(16).padStart(2, '0')).join('');
}

// Captions under each view of an assembled sheet (its .json says where each view stands).
function viewCaps(sheetJson, at, y, names) {
  return sheetJson.views.map((v, i) => {
    const cx = at.x + (v.x + v.w / 2) * at.k;
    const [t, s] = names[i];
    return cap(cx, y, t, s || '');
  }).join('');
}

// Dashed height lines across a plate, at the top and the sole line of the figures, with their labels.
function heightRule(box, at, sheetJson, label) {
  const top = at.y + sheetJson.views[0].y * at.k;
  const bottom = top + sheetJson.figureHeight * at.k;
  return `<div class="rule" style="left:${box.x + 30}px;top:${top}px;width:${box.w - 60}px"></div>`
    + `<div class="tick" style="left:${box.x + 40}px;top:${top - 42}px">${label}</div>`
    + `<div class="rule" style="left:${box.x + 30}px;top:${bottom}px;width:${box.w - 60}px"></div>`
    + `<div class="tick" style="left:${box.x + 40}px;top:${bottom + 8}px">the ground</div>`;
}

const COL = { x: 2800, w: 944 }; // the column of words at the right of a turnaround board
const FOOT = 'Aetherwild · look checkpoint 1 · turnaround sheets and close-ups for the pieces the course lessons model';

// ---------------------------------------------------------------- the four Skywright looks

const LOOKS = {
  2: { they: 'she', their: 'her', Their: 'Her', who: 'A girl of about eight.',
    words: 'Deep brown skin and dark brown eyes. Black coily hair, parted in the middle and combed back in neat rows into two high puffs, each tied with a cream band. A coral-red jacket, a scarf in teal, cream and mustard, and slate-blue trousers with cream knee patches.' },
  3: { they: 'she', their: 'her', Their: 'Her', who: 'A girl of about eight.',
    words: 'Light golden-tan skin, dark brown eyes and rosy cheeks. Straight black hair in a chin-length bob with a fringe, tucked behind her right ear. A moss-green jacket, a scarf in rose, cream and mustard, and stone-grey trousers with moss-green knee patches.' },
  4: { they: 'he', their: 'his', Their: 'His', who: 'A boy of about eight.',
    words: 'Medium brown skin, dark brown eyes and thick dark eyebrows. Thick wavy black hair, short at the sides and back and swept across on top. A saffron-yellow jacket, a scarf in indigo, cream and rust-orange, and chestnut trousers with indigo knee patches.' },
  5: { they: 'she', their: 'her', Their: 'Her', who: 'A girl of about eight, the look you added on 6 December.',
    words: 'Fair skin with freckles and rosy cheeks, and blue-grey eyes. Light golden-blonde hair in two long braids that hang forward over her shoulders, each tied with a cream band. A plum-purple jacket, a scarf in mustard, cream and sky blue, and deep navy trousers with plum knee patches.' },
};

async function lookTurnaround(n) {
  const L = LOOKS[n];
  const sheet = path.join(SH, `skywright-look-${n}`, 'turnaround.png');
  if (!have(sheet)) return null;
  const sj = json(sheet.replace(/\.png$/, '.json'));
  const box = { x: 96, y: 270, w: 2620, h: 1650 };
  const p = await plate(sheet, box);
  let h = title(`Skywright look ${n}: from every side`, `${L.who} The same body and the same clothes as look 1, piece for piece, in ${L.their} own colours, with ${L.their} own face and hair.`);
  h += p.html + heightRule(box, p.at, sj, '1.25 m');
  h += viewCaps(sj, p.at, box.y + box.h + 22, [['Front', `${L.their} design picture from the cast sheet`], [`${L.Their} left side`], ['Back'], [`${L.Their} right side`]]);
  let y = 270;
  h += head(COL.x, y, COL.w, 'What this is');
  h += para(COL.x, y + 92, COL.w, `The sheet the modellers build look ${n} from. The front view is ${L.their} design picture from the cast sheet, untouched. The other three views were drawn to match it.`);
  y += 380;
  h += head(COL.x, y, COL.w, `${L.Their} look in words`);
  h += para(COL.x, y + 92, COL.w, L.words);
  y += 520;
  // look 5 came after the user's word of 2026-12-06, about 4:30 PM, that concept pictures are Claude's calls, not theirs to approve
  h += head(COL.x, y, COL.w, n === 5 ? 'What this settles' : 'What your yes covers');
  h += para(COL.x, y + 92, COL.w, `<ul><li>${L.Their} face and hair from every side.</li><li>${L.Their} colours.</li><li>That ${L.they} wears look 1's clothes and gear, unchanged in shape.</li></ul>`);
  y += 400;
  h += para(COL.x, y, COL.w, `The close-ups of ${L.their} face, hair, eyes and cloth are on the next sheet.`, 'small');
  h += foot(FOOT);
  return { name: `skywright-look-${n}-turnaround`, html: h };
}

async function look1Turnaround() {
  const dir = path.join(SH, 'skywright-look-1');
  const sheet = path.join(dir, 'look_v2.png');
  if (!have(sheet)) return null;
  const vj = json(path.join(WORK, 'refs/boy/boy-look-views.json'));
  const box = { x: 96, y: 270, w: 2620, h: 1228 };
  const p = await plate(sheet, box);
  let h = title('Skywright look 1: from every side', 'The boy first drawn in October. These are the sheets you passed on 6 December, shown just as they are: nothing here is redrawn.');
  h += p.html;
  const names = ['Front', 'His left side', 'Back', 'His right side'];
  h += vj.views.map((v, i) => cap(p.at.x + ((v.x0 + v.x1) / 2) * p.at.k, box.y + box.h + 14, names[i])).join('');
  // his other three passed sheets, small
  const y2 = 1690; const hh = 330;
  const wBase = Math.round(hh * 2048 / 960);
  const b1 = await plate(path.join(dir, 'base_v1.png'), { x: 96, y: y2, w: wBase, h: hh });
  const x2 = 96 + wBase + 330;
  const b2 = await plate(path.join(dir, 'expressions_v1.png'), { x: x2, y: y2, w: hh, h: hh });
  const x3 = x2 + hh + 330;
  const b3 = await plate(path.join(dir, 'mouths_v1.png'), { x: x3, y: y2, w: hh, h: hh });
  h += b1.html + b2.html + b3.html;
  h += para(96 + wBase + 28, y2 + 86, 290, '<b>His base body</b><br>under the clothes; looks 2, 3 and 4 use this body too', 'small');
  h += para(x2 + hh + 28, y2 + 86, 290, '<b>Nine faces</b><br>calm, happy, surprised, sad and more', 'small');
  h += para(x3 + hh + 28, y2 + 86, 290, '<b>Nine mouth shapes</b><br>for talking', 'small');
  h += head(96, y2 - 104, 2620, 'His other passed sheets');
  let y = 270;
  h += head(COL.x, y, COL.w, 'What this is');
  h += para(COL.x, y + 92, COL.w, 'The sheets the 3D boy is being rebuilt from. They are here so that all four looks sit in one place.');
  y += 330;
  h += head(COL.x, y, COL.w, 'His look in words');
  h += para(COL.x, y + 92, COL.w, 'Light-olive skin, warm brown eyes and freckles. Tousled auburn hair with one curl standing up on top. A sky-blue hooded wool jacket with three toggles, a long scarf in rust-orange, mustard, cream and muted blue, a brown satchel, fingerless gloves, a brass ring tool on his belt, khaki cargo trousers with rust knee patches, cream socks and brown boots.');
  y += 640;
  h += head(COL.x, y, COL.w, 'Nothing to answer here');
  h += para(COL.x, y + 92, COL.w, 'You passed these sheets already. Looks 2, 3 and 4 follow them: the same body and the same clothes, each with its own face, hair and colours.');
  h += foot(FOOT);
  return { name: 'skywright-look-1-turnaround', html: h };
}

// A row of square samples with a name under each.
async function swatchRow(files, x, y, s, gap) {
  let h = '';
  for (let i = 0; i < files.length; i++) {
    const [file, name, small] = files[i];
    const p = await plate(file, { x: x + i * (s + gap), y, w: s, h: s }, { cover: true });
    h += p.html + cap(x + i * (s + gap) + s / 2, y + s + 12, `<span style="font-size:32px">${name}</span>`, small || '', s + gap);
  }
  return h;
}

async function look1Closeups() {
  const dir = path.join(SH, 'skywright-look-1');
  const orig = path.join(dir, 'original-front.png'); const sheet = path.join(dir, 'look_v2.png'); const faces = path.join(dir, 'expressions_v1.png');
  if (!have(orig, sheet, faces)) return null;
  const C = (n) => path.join(CROPS, `look-1-${n}.png`);
  const face = await crop(faces, C('face'), { x: 0, y: 0, w: 418, h: 418 }, 1254);
  const prof = await crop(sheet, C('profile'), { x: 690, y: 36, w: 245, h: 226 }, 980);
  const back = await crop(sheet, C('back'), { x: 1185, y: 36, w: 235, h: 226 }, 940);
  const eyes = await crop(orig, C('eyes'), { x: 410, y: 180, w: 200, h: 90 }, 1600);
  const cloth = [
    [await crop(orig, C('jacket'), { x: 598, y: 488, w: 90, h: 90 }, 450), 'Jacket', 'sky-blue wool'],
    [await crop(orig, C('lining'), { x: 664, y: 582, w: 72, h: 72 }, 450), 'Sleeve lining', 'cream, patterned'],
    [await crop(orig, C('scarf'), { x: 378, y: 500, w: 92, h: 92 }, 450), 'Scarf', 'woven, striped'],
    [await crop(orig, C('trousers'), { x: 522, y: 800, w: 80, h: 80 }, 450), 'Trousers', 'khaki canvas'],
    [await crop(orig, C('patch'), { x: 596, y: 975, w: 84, h: 84 }, 450), 'Knee patch', 'rust, hand-stitched'],
    [await crop(orig, C('cuff'), { x: 600, y: 1130, w: 100, h: 100 }, 450), 'Cuff and sock', 'cream'],
    [await crop(orig, C('leather'), { x: 630, y: 1290, w: 90, h: 90 }, 450), 'Leather', 'boots, gloves, satchel'],
    [await crop(orig, C('brass'), { x: 580, y: 735, w: 75, h: 75 }, 450), 'Brass', 'the ring tool'],
  ];
  let h = title('Skywright look 1: close up', 'Enlarged from his passed sheets and his original picture. Nothing is redrawn, so the smallest parts are soft.');
  const y = 270; const s = 800; const g = 44;
  const p1 = await plate(face, { x: 96, y, w: s, h: s });
  const p2 = await plate(prof, { x: 96 + s + g, y, w: s, h: s });
  const p3 = await plate(back, { x: 96 + 2 * (s + g), y, w: s, h: s });
  h += p1.html + p2.html + p3.html;
  h += cap(96 + s / 2, y + s + 14, 'Face', 'the calm face from his passed sheet of nine');
  h += cap(96 + s + g + s / 2, y + s + 14, 'In profile', 'enlarged from his passed sheet');
  h += cap(96 + 2 * (s + g) + s / 2, y + s + 14, 'Hair from behind', 'enlarged from his passed sheet');
  const ex = 96 + 3 * (s + g) + 20; const ew = 3744 - ex;
  const pe = await plate(eyes, { x: ex, y, w: ew, h: Math.round(ew * 90 / 200) }, { cover: true });
  h += pe.html + cap(ex + ew / 2, y + Math.round(ew * 90 / 200) + 14, 'Eyes: warm brown', 'enlarged from his original picture', ew);
  h += para(ex, y + Math.round(ew * 90 / 200) + 150, ew, 'His hair is auburn, his skin light olive with freckles across the nose and cheeks.');
  const y2 = 1290;
  h += head(96, y2, 3648, 'Cloth and gear');
  h += await swatchRow(cloth, 96, y2 + 100, 400, 64);
  h += para(96, y2 + 100 + 400 + 150, 3600, 'Each square is a piece of his original picture, enlarged. His satchel, belt tool, gloves and boots are drawn larger on the gear sheet.', 'small');
  h += foot(FOOT);
  return { name: 'skywright-look-1-closeups', html: h };
}

// The six cloth samples of a drawn sample board, cut apart (in reading order) with the inner part of each kept.
async function clothSamples(file, key, names) {
  const cells = await gridCells(file);
  if (cells.length !== names.length) throw new Error(`${file}: found ${cells.length} samples, expected ${names.length}`);
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]; const s = Math.min(c.w, c.h); const inset = Math.round(s * 0.04);
    const f = await crop(file, path.join(CROPS, `${key}-cloth-${i + 1}.png`), { x: c.x + (c.w - s) / 2 + inset, y: c.y + (c.h - s) / 2 + inset, w: s - 2 * inset, h: s - 2 * inset }, 450);
    out.push([f, names[i][0], names[i][1]]);
  }
  return out;
}

const LOOK_CLOTH = {
  2: [['Jacket', 'coral-red wool'], ['Sleeve lining', 'cream, patterned'], ['Scarf', 'teal, cream, mustard'], ['Trousers', 'slate-blue canvas'], ['Knee patch', 'cream, hand-stitched'], ['Cuff and sock', 'cream']],
  3: [['Jacket', 'moss-green wool'], ['Sleeve lining', 'cream, patterned'], ['Scarf', 'rose, cream, mustard'], ['Trousers', 'stone-grey canvas'], ['Knee patch', 'moss green, hand-stitched'], ['Cuff and sock', 'cream']],
  4: [['Jacket', 'saffron-yellow wool'], ['Sleeve lining', 'cream, patterned'], ['Scarf', 'indigo, cream, rust-orange'], ['Trousers', 'chestnut canvas'], ['Knee patch', 'indigo, hand-stitched'], ['Cuff and sock', 'cream']],
  5: [['Jacket', 'plum-purple wool'], ['Sleeve lining', 'cream, patterned'], ['Scarf', 'mustard, cream, sky blue'], ['Trousers', 'deep navy canvas'], ['Knee patch', 'plum, hand-stitched'], ['Cuff and sock', 'cream']],
};
const LOOK_EYES = { 2: 'dark brown', 3: 'dark brown', 4: 'dark brown', 5: 'blue-grey' };

// Close-ups of one character: the head strip (front, profile, back), the eyes, the cloth, and at the lower
// right either a note or a picture of the things the character carries.
async function closeups({ name, dir, key, titleText, subText, backCap, eyesWord, clothNames, note, covers, coversHead, things, thingsCap }) {
  const headStrip = path.join(dir, 'head.png'); const eyes = path.join(dir, 'eyes.jpg'); const cloth = path.join(dir, 'cloth.jpg');
  if (!have(headStrip, eyes, cloth) || (things && !have(things))) return null;
  let h = title(titleText, subText);
  const y = 270;
  const hb = { x: 96, y, w: 2000, h: 960 };
  const hp = await plate(headStrip, hb);
  h += hp.html;
  const third = hp.at.w / 3;
  h += cap(hp.at.x + third * 0.5, y + hb.h + 14, 'Face') + cap(hp.at.x + third * 1.5, y + hb.h + 14, 'In profile') + cap(hp.at.x + third * 2.5, y + hb.h + 14, backCap);
  const ex = 2140; const ew = 3744 - ex;
  const es = await size(eyes); const eh = Math.min(Math.round(ew * es.h / es.w), 770);
  const pe = await plate(eyes, { x: ex, y, w: ew, h: eh }, { cover: true });
  h += pe.html + cap(ex + ew / 2, y + eh + 14, `Eyes: ${eyesWord}`, 'real eyes: an eyeball, an iris and lids that close', ew);
  const y2 = 1390;
  h += head(96, y2, 2000, 'Cloth');
  const samples = await clothSamples(cloth, key, clothNames);
  h += await swatchRow(samples, 96, y2 + 100, 290, 52);
  if (things) {
    // the things picture cut to its objects, so they show as large as the space allows
    const cells = await gridCells(things, { minGap: 4 });
    const x0 = Math.min(...cells.map((c) => c.x)); const y0 = Math.min(...cells.map((c) => c.y));
    const x1 = Math.max(...cells.map((c) => c.x + c.w)); const y1 = Math.max(...cells.map((c) => c.y + c.h));
    const ts = await size(things); const m = 24;
    const box = { x: Math.max(0, x0 - m), y: Math.max(0, y0 - m), w: Math.min(ts.w, x1 + m) - Math.max(0, x0 - m), h: Math.min(ts.h, y1 + m) - Math.max(0, y0 - m) };
    const cut = await crop(things, path.join(CROPS, `${key}-things.png`), box);
    const y3 = y + eh + 150;
    h += head(ex, y3, ew, 'The things he carries');
    const th = 2020 - (y3 + 100) - 70;
    const tp = await plate(cut, { x: ex, y: y3 + 100, w: ew, h: th }, { pad: 16 });
    h += tp.html + cap(ex + ew / 2, y3 + 100 + th + 10, `<span style="font-size:30px">${thingsCap}</span>`, '', ew);
  } else if (note) {
    const y3 = y + eh + 170;
    h += head(ex, y3, ew, 'Gear');
    h += para(ex, y3 + 100, ew, note);
    if (covers) {
      h += head(ex, y3 + 300, ew, coversHead ?? 'What your yes covers');
      h += para(ex, y3 + 400, ew, covers);
    }
  }
  h += foot(FOOT);
  return { name, html: h };
}

const lookCloseups = (n) => closeups({
  name: `skywright-look-${n}-closeups`, dir: path.join(SH, `skywright-look-${n}`), key: `look-${n}`,
  titleText: `Skywright look ${n}: close up`,
  subText: `${LOOKS[n].Their} face, ${LOOKS[n].their} hair from behind, ${LOOKS[n].their} eyes and ${LOOKS[n].their} cloth, for the people who model and paint ${LOOKS[n].their === 'his' ? 'him' : 'her'}.`,
  backCap: 'Hair from behind', eyesWord: LOOK_EYES[n], clothNames: LOOK_CLOTH[n],
  note: `${LOOKS[n].they === 'he' ? 'He' : 'She'} carries the same satchel, belt tool, gloves and boots as look 1, in the same leather and brass. They are drawn larger on the gear sheet.`,
  covers: `${LOOKS[n].Their} face from the front and the side, ${LOOKS[n].their} hair from behind, ${LOOKS[n].their} eye colour, and the colour of each cloth. The shapes of the clothes are look 1's.`,
  coversHead: n === 5 ? 'What this settles' : undefined,
});

async function gearBoard() {
  const dir = path.join(SH, 'skywright-gear');
  const a = path.join(dir, 'satchel-and-tool.png'); const b = path.join(dir, 'gloves-belt-boots.png');
  if (!have(a, b)) return null;
  let h = title("The Skywright's gear", 'All four looks carry the same satchel, belt tool, gloves and boots. Drawn larger here from look 1, for the people who model them.');
  const pa = await plate(a, { x: 96, y: 270, w: 2400, h: 800 }, { pad: 20 });
  const pb = await plate(b, { x: 96, y: 1170, w: 1300, h: 866 }, { pad: 16 });
  h += pa.html + pb.html;
  h += cap(96 + 1200, 270 + 800 + 12, 'The satchel from the front, the side and the back; its strap; the brass ring tool', '', 2400);
  h += para(96 + 1300 + 50, 1200, 1050, '<b>A glove</b> from the back and the palm, <b>the belt</b> buckle, and <b>a boot</b> from the side, the front and underneath.');
  const x = 2600; const cw = 3744 - x;
  h += head(x, 270, cw, 'What this is');
  h += para(x, 362, cw, 'Close views of the things the Skywright wears and carries, drawn from look 1\'s original picture and his passed sheet.');
  h += head(x, 700, cw, 'If they differ');
  h += para(x, 792, cw, 'Look 1\'s passed sheet wins. These views only add what the small sheet cannot show: stitching, buckles, the back of the satchel, the boot\'s tread.');
  h += head(x, 1200, cw, 'A question for you');
  h += para(x, 1292, cw, 'Do all four looks keep the satchel, the ring tool and the gloves? Every sheet here draws them as kept. The cast sheet\'s notes ask the same thing.');
  h += foot(FOOT);
  return { name: 'skywright-gear', html: h };
}

// ---------------------------------------------------------------- Rafi

async function rafiTurnaround() {
  const sheet = path.join(SH, 'rafi', 'turnaround.png');
  if (!have(sheet)) return null;
  const sj = json(sheet.replace(/\.png$/, '.json'));
  const box = { x: 96, y: 270, w: 2620, h: 1650 };
  const p = await plate(sheet, box);
  let h = title('Rafi: from every side', 'The Gearling keeper, seven years old. The front view is his original picture from October; the other three were drawn to match it.');
  h += p.html + heightRule(box, p.at, sj, '1.10 m');
  h += viewCaps(sj, p.at, box.y + box.h + 22, [['Front', 'his original picture, untouched'], ['His left side'], ['Back'], ['His right side']]);
  let y = 270;
  h += head(COL.x, y, COL.w, 'What this is');
  h += para(COL.x, y + 92, COL.w, 'The sheet the modellers build Rafi from. Nothing here comes from the 3D model, which had drifted from his picture.');
  y += 350;
  h += head(COL.x, y, COL.w, 'His look in words');
  h += para(COL.x, y + 92, COL.w, 'Warm tan skin, big brown eyes, freckles and thick dark eyebrows. Dark curls under a slouchy mustard hat with a big pom-pom. A rust-orange sweater, patched denim overalls, a brass whistle on a cord, a brush at his right hip, chalk and a small brass lantern at his left, and brown boots.');
  y += 620;
  h += head(COL.x, y, COL.w, 'What your yes covers');
  h += para(COL.x, y + 92, COL.w, '<ul><li>His back and both sides, which no picture showed before: the crossed straps, the back pockets, the curls under the hat.</li><li>Where each thing hangs: the brush on his right, the chalk and the lantern on his left.</li></ul>');
  h += foot(FOOT);
  return { name: 'rafi-turnaround', html: h };
}

const RAFI_CLOTH = [['Sweater', 'rust-orange knit'], ['Cuff and collar', 'cream rib'], ['Overalls', 'faded blue denim'], ['Knee patches', 'tan and grey, hand-stitched'], ['Hat', 'mustard cable knit'], ['Lining and boot', 'grey flannel, brown leather']];

const rafiCloseups = () => closeups({
  name: 'rafi-closeups', dir: path.join(SH, 'rafi'), key: 'rafi', titleText: 'Rafi: close up',
  subText: 'His face, his curls and hat from behind, his eyes, his cloth and the things he carries.',
  backCap: 'Curls and hat from behind', eyesWord: 'warm brown', clothNames: RAFI_CLOTH,
  things: path.join(SH, 'rafi', 'things.png'),
  thingsCap: 'Whistle, brush, the brush\'s holder, chalk pocket, a stick of chalk, lantern',
});

// ---------------------------------------------------------------- Tassel

// The width of a round subject (Tassel's bead with its thread) in a picture with a flat background: the 90th
// percentile of the subject's row widths over the top 70% of its height (so a hanging tail is left out), with
// the subject's top row and the middle of its widest rows.
async function beadMeasure(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width; const H = info.height; const C = info.channels;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x * C, ((H - 1) * W + x) * C);
  for (let y = 0; y < H; y++) border.push(y * W * C, (y * W + W - 1) * C);
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const rows = [];
  for (let y = 0; y < H; y++) {
    let x0 = -1; let x1 = -1;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * C;
      if (Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > 24) { if (x0 < 0) x0 = x; x1 = x; }
    }
    if (x0 >= 0 && x1 - x0 > 3) rows.push({ y, x0, x1, w: x1 - x0 + 1 });
  }
  const top = rows[0].y; const bottom = rows[rows.length - 1].y;
  const upper = rows.filter((r) => r.y <= top + 0.7 * (bottom - top));
  const ws = upper.map((r) => r.w).sort((p, q) => p - q);
  const width = ws[Math.floor(ws.length * 0.9)];
  const wide = upper.filter((r) => r.w >= 0.9 * width);
  const cx = wide.reduce((s2, r) => s2 + (r.x0 + r.x1) / 2, 0) / wide.length;
  return { width, top, cx, W, H };
}

// A view shown in a grey cell at a given scale: the subject's middle at the cell's middle, its top a fixed
// distance below the cell's top; whatever runs past the cell (a tail) is cut off by the cell.
function scaledCell(file, m, box, k, topPad) {
  const w = m.W * k; const h = m.H * k;
  const left = box.w / 2 - m.cx * k; const top = topPad - m.top * k;
  return `<div class="plate" style="left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px">`
    + `<img src="${fileUrl(file)}" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px"></div>`;
}

async function tasselTurnaround() {
  const dir = path.join(SH, 'tassel');
  const v = ['front', 'left', 'back', 'top'].map((n) => path.join(dir, `view-${n}.png`));
  const full = path.join(dir, 'full-length.png');
  if (!have(...v, full)) return null;
  let h = title('Tassel: from every side', 'The child\'s companion: a loose end of the Skyloom that woke up. Its bead is the size of an apple, about 10 cm across.');
  const g = 36; const y = 270; const ph = 700; const vw = (2620 - 3 * g) / 4;
  const names = [['Front'], ['Its left side'], ['Back'], ['From above', 'the face is at the bottom']];
  const ms = [];
  for (const f of v) ms.push(await beadMeasure(f));
  const bead = 400; // the bead's width on the page, the same in every view
  for (let i = 0; i < 4; i++) {
    const k = bead / ms[i].width;
    const x = 96 + i * (vw + g);
    h += scaledCell(v[i], ms[i], { x, y, w: vw, h: ph }, k, i === 3 ? 120 : 60);
    h += cap(x + vw / 2, y + ph + 12, names[i][0], names[i][1] || '', vw + g);
  }
  const y2 = 1150;
  h += head(96, y2, 2620, 'Its tail at full length');
  const fw = 2620; const fh = 690;
  const pf = await plate(full, { x: 96, y: y2 + 100, w: fw, h: fh });
  h += pf.html;
  h += para(96, y2 + 100 + fh + 16, fw, 'Drawn at 30 cm, three times the bead\'s width: the middle one of the three lengths on the cast sheet (15, 30 and 50 cm). If you pick another length there, only the tail changes.', 'small');
  const x = 2800; const cw = 944;
  h += head(x, 270, cw, 'What this is');
  h += para(x, 362, cw, 'The sheet the modellers build Tassel from, drawn from its first picture of 26 October. Nothing here comes from the 3D model.');
  h += head(x, 690, cw, 'Its look in words');
  h += para(x, 782, cw, 'A polished brass bead with two big glass eyes, wrapped in fat twists of cream thread that glow a little. A brass cap on top, a brass foot below, and a brass collar low on the back that holds a tail of cream threads with a few pale-blue strands.');
  h += head(x, 1290, cw, 'What your yes covers');
  h += para(x, 1382, cw, '<ul><li>How the thread wraps the bead: a knot at the brow, a knot at the chin, and a cross over the back.</li><li>Where the tail joins: low on the back.</li><li>Its materials: brass, glass and soft thread.</li></ul>');
  h += para(x, 1860, cw, 'The tail is soft, so it is drawn hanging in some views and streaming in others. Its face is on the next sheet.', 'small');
  h += foot(FOOT);
  return { name: 'tassel-turnaround', html: h };
}

async function tasselFace() {
  const dir = path.join(SH, 'tassel');
  const face = path.join(dir, 'face.jpg'); const blink = path.join(dir, 'face-blink.jpg');
  const opts = ['a', 'b', 'c'].map((o) => path.join(dir, `face-option-${o}.jpg`));
  if (!have(face, blink, ...opts)) return null;
  let h = title('Tassel\'s face: brows and cheeks?', 'As first drawn, Tassel has two glass eyes and a small mouth on smooth brass. The face rig builds only what the face has, so this needs your pick.');
  const fy = 270; const fs1 = 1010;
  const pf = await plate(face, { x: 96, y: fy, w: fs1, h: fs1 }, { cover: true });
  h += pf.html + cap(96 + fs1 / 2, fy + fs1 + 12, 'The face as first drawn', 'eyes: warm amber-brown, behind glass', fs1);
  const by = fy + fs1 + 130; const bs = 560;
  const pb = await plate(blink, { x: 96, y: by, w: bs, h: bs }, { cover: true });
  h += pb.html;
  h += para(96 + bs + 40, by + 20, fs1 - bs - 40, '<b>Lids.</b> To blink it needs lids. Proposed: a smooth brass lid slides down over each glass eye, like a doll\'s sleeping eyes.');
  const ox = 1190; const ow = 900; const oh = Math.round(ow * 768 / 1376); const gap = 38;
  const T = [
    ['A', 'As first drawn', 'No brows and no cheeks. Only the eyes, the lids and the mouth move.'],
    ['B', 'Thread brows', 'A short twist of its own thread above each eye. The brows lift, drop and tilt.'],
    ['C', 'Thread brows and cheeks', 'As B, plus a small tuft of thread beside the mouth on each side, which lifts when it smiles.'],
  ];
  for (let i = 0; i < 3; i++) {
    const y = fy + i * (oh + gap);
    const p = await plate(opts[i], { x: ox, y, w: ow, h: oh }, { cover: true });
    h += p.html + tag(ox + 24, y + 22, T[i][0]);
    const tx = ox + ow + 50; const tw = 3744 - tx;
    h += `<div class="h" style="left:${tx}px;top:${y + 30}px">${T[i][0]}&nbsp; ${T[i][1]}</div>`;
    h += para(tx, y + 120, tw, T[i][2]);
    h += para(tx, y + oh - 70, tw, 'Left: calm. Right: delighted.', 'small');
  }
  h += `<div class="pick" style="left:${ox}px;top:${fy + 3 * (oh + gap) + 6}px;width:${3744 - ox}px">I'd pick B. The brows show curious, worried and delighted from across the screen, and the brass face stays clean. The cheeks are small and fussy on a bead this size.</div>`;
  h += foot(FOOT);
  return { name: 'tassel-face', html: h };
}

// ---------------------------------------------------------------- the sky-ferry

// A child (look 1's passed front view) standing in a plate's corner at the plate's own scale.
async function scaleChild(platePos, pxPerMetre, label) {
  const boy = path.join(WORK, 'refs/boy/boy-look-front.png');
  const cut = path.join(CROPS, 'scale-child.png');
  if (!fs.existsSync(cut)) {
    // lift him off his grey plate so only the figure shows
    const { data, info } = await sharp(boy).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const out = Buffer.alloc(info.width * info.height * 4);
    for (let i = 0, j = 0; i < data.length; i += info.channels, j += 4) {
      const d = Math.max(Math.abs(data[i] - 220), Math.abs(data[i + 1] - 220), Math.abs(data[i + 2] - 220));
      out[j] = data[i]; out[j + 1] = data[i + 1]; out[j + 2] = data[i + 2]; out[j + 3] = d <= 6 ? 0 : d >= 22 ? 255 : Math.round(255 * (d - 6) / 16);
    }
    fs.mkdirSync(CROPS, { recursive: true });
    await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(cut);
  }
  const vj = json(path.join(WORK, 'refs/boy/boy-look-views.json')).views[0];
  const figH = vj.height; const img = await size(cut);
  const k = (1.25 * pxPerMetre) / figH;
  const w = img.w * k; const h = img.h * k;
  // bottom-right corner of the plate, under the bow's curve, with its label to the left
  const x = platePos.x + platePos.w - 44 - w; const yBottom = platePos.y + platePos.h - 30;
  const soleFromBottom = (img.h - (vj.y1 - vj.crop.top + 1)) * k;
  return `<img src="${fileUrl(cut)}" style="left:${x}px;top:${yBottom - h + soleFromBottom}px;width:${w}px;height:${h}px">`;
}

async function ferryOutside() {
  const dir = path.join(SH, 'ferry');
  const hero = path.join(dir, 'whole-ferry.png'); const sr = path.join(dir, 'side-right.png'); const sl = path.join(dir, 'side-left.png');
  if (!have(hero, sr, sl)) return null;
  let h = title('Captain Gale\'s sky-ferry: from outside', 'The dawn style frame shows its deck from on board. These sheets show the same ferry from outside, for the people who model it.');
  const hb = { x: 96, y: 270, w: 1330, h: 1750 };
  const ph = await plate(hero, hb);
  h += ph.html;
  const s = 1130; const x1 = 96 + 1330 + 40; const x2 = x1 + s + 28;
  const p1 = await plate(sr, { x: x1, y: 270, w: s, h: s });
  const p2 = await plate(sl, { x: x2, y: 270, w: s, h: s });
  h += p1.html + p2.html;
  // scale: the hull is about 14 m from stern post to stem; measured on the side view as a share of its width
  const pxPerM = (p1.at.w * 0.90) / 14;
  h += await scaleChild({ x: x1, y: 270, w: s, h: s }, pxPerM, 'a child, 1.25 m');
  h += cap(x1 + s / 2, 270 + s + 12, 'Its right-hand side', 'the bow at the right; the small figure is a child, 1.25 m tall', s);
  h += cap(x2 + s / 2, 270 + s + 12, 'Its left-hand side', 'with the boarding gate', s);
  const ty = 270 + s + 150; const cw = (3744 - x1 - 60) / 2;
  h += head(x1, ty, cw, 'In words');
  h += para(x1, ty + 92, cw, 'About 14 m long and 5 m wide. A round wooden hull with a keel and a rudder. One mast and one big patched sail. A cabin at the back, under a raised deck that carries the wheel. Nothing lifts or drives it but the sail.');
  h += head(x1 + cw + 60, ty, cw, 'What your yes covers');
  h += para(x1 + cw + 60, ty + 92, cw, '<ul><li>The hull below the rail, which no picture showed before.</li><li>A boarding gate in the left-hand rail, added here so the ferry can dock.</li><li>One mast and one sail, as the dawn frame shows.</li></ul>');
  h += para(x1 + cw + 60, ty + 92 + 330, cw, 'In the slice contract, a later mission at Meadowwake has this ferry rigging 1 to 9 sails. The dawn frame and these sheets show one mast and one sail, so that mission\'s rig is still to settle.', 'small');
  h += foot(FOOT);
  return { name: 'ferry-outside', html: h };
}

async function ferryViews() {
  const dir = path.join(SH, 'ferry');
  const f = (n) => path.join(dir, n);
  if (!have(f('top.png'), f('bow.png'), f('stern.png'), f('hull-from-below.png'), f('sail.png'), f('cabin-front.png'))) return null;
  let h = title('The sky-ferry: top, ends, hull, sail and cabin', 'The same ferry from above, from the front and the back, from below, and its sail and cabin close up.');
  const y = 270;
  const pt = await plate(f('top.png'), { x: 96, y, w: 2330, h: 832 });
  const pbw = 630; const pbh = 832;
  const pb = await plate(f('bow.png'), { x: 2470, y, w: pbw, h: pbh });
  const ps = await plate(f('stern.png'), { x: 2470 + pbw + 14, y, w: pbw, h: pbh });
  h += pt.html + pb.html + ps.html;
  h += cap(96 + 2330 / 2, y + 832 + 10, 'From above', 'the bow at the right; the sail is rolled up along its yard so the deck shows', 2330);
  h += cap(2470 + pbw / 2, y + 832 + 10, 'From the front', '', pbw) + cap(2470 + pbw + 14 + pbw / 2, y + 832 + 10, 'From the back', '', pbw);
  const y2 = 1250; const hh = 690;
  const w1 = Math.round(hh * 1672 / 941); const w2 = Math.round(hh * 1536 / 1024);
  const p1 = await plate(f('cabin-front.png'), { x: 96, y: y2, w: w1, h: hh });
  const p2 = await plate(f('hull-from-below.png'), { x: 96 + w1 + 30, y: y2, w: w2, h: hh });
  const x3 = 96 + w1 + 30 + w2 + 30; const w3 = 3744 - x3;
  const p3 = await plate(f('sail.png'), { x: x3, y: y2, w: w3, h: hh });
  h += p1.html + p2.html + p3.html;
  h += cap(96 + w1 / 2, y2 + hh + 10, 'The cabin\'s front', 'seven steps, a porthole, the lantern and the arched door', w1);
  h += cap(96 + w1 + 30 + w2 / 2, y2 + hh + 10, 'The hull from below', 'keel, brass shoe and rudder', w2);
  h += cap(x3 + w3 / 2, y2 + hh + 10, 'The sail', 'patched cream canvas on one yard', w3);
  h += foot(FOOT);
  return { name: 'ferry-views', html: h };
}

// ---------------------------------------------------------------- run

const all = {
  'skywright-look-1-turnaround': look1Turnaround,
  'skywright-look-1-closeups': look1Closeups,
  'skywright-look-2-turnaround': () => lookTurnaround(2),
  'skywright-look-2-closeups': () => lookCloseups(2),
  'skywright-look-3-turnaround': () => lookTurnaround(3),
  'skywright-look-3-closeups': () => lookCloseups(3),
  'skywright-look-4-turnaround': () => lookTurnaround(4),
  'skywright-look-4-closeups': () => lookCloseups(4),
  'skywright-look-5-turnaround': () => lookTurnaround(5),
  'skywright-look-5-closeups': () => lookCloseups(5),
  'skywright-gear': gearBoard,
  'rafi-turnaround': rafiTurnaround,
  'rafi-closeups': rafiCloseups,
  'tassel-turnaround': tasselTurnaround,
  'tassel-face': tasselFace,
  'ferry-outside': ferryOutside,
  'ferry-views': ferryViews,
};
const want = process.argv.slice(2);
const boards = [];
for (const [name, fn] of Object.entries(all)) {
  if (want.length && !want.includes(name)) continue;
  const b = await fn();
  if (b) boards.push(b); else console.log(`  (skipped ${name}: its pictures are not there yet)`);
}
await render(boards, OUT, WORK);
