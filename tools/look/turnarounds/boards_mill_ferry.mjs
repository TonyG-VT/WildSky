#!/usr/bin/env node
// Boards for the user's changes at look checkpoint 1 (2026-12-06): the windmill (a windmill and watermill in one,
// its water bubbling up by magic) and the new sky-ferry (C1, its balloon raised up and back). Same page style as
// boards.mjs; 3840x2160 pages with 1920x1080 copies.
//
//   node tools/look/turnarounds/boards_mill_ferry.mjs [NAME ...]      (no names: every board whose pictures exist)
//
// Reads OUT/sheets/windmill/ and OUT/sheets/ferry/ (put there by build_sheets.mjs with
// picks-look5-windmill.json) and writes OUT/NAME.png and OUT/4k/NAME.png, where OUT is TURN_OUT (default
// ~/ai-runs/aetherwild-demo/look/look5-windmill). Nothing is drawn here: every picture on a board is a picked
// design picture or an enlargement of one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { title, foot, head, para, cap, tag, plate, render, size, fileUrl, crop } from './boards_lib.mjs';

const OUT = process.env.TURN_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/look5-windmill');
const SH = path.join(OUT, 'sheets');
const WORK = path.join(OUT, 'work');
const CROPS = path.join(WORK, 'crops');
const have = (...f) => f.every((x) => fs.existsSync(x));
const FOOT = 'Aetherwild · look checkpoint 1 · your changes of 6 December: the windmill and the sky-ferry';

// The subject's box in a picture on a flat background (as bbox.mjs): columns and rows with pixels that differ from
// the border's median colour by more than thr.
async function subjectBox(file, thr = 24) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x * C, ((H - 1) * W + x) * C);
  for (let y = 0; y < H; y++) border.push(y * W * C, (y * W + W - 1) * C);
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * C;
    if (Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > thr) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { x0, x1, y0, y1, W, H };
}

// A child (look 1's passed front view, lifted off its grey) standing at a given page spot and scale.
async function child(xLeft, yGround, pxPerMetre) {
  const boy = path.join(WORK, 'refs/boy/boy-look-front.png');
  const cut = path.join(CROPS, 'scale-child.png');
  if (!fs.existsSync(cut)) {
    const { data, info } = await sharp(boy).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const out = Buffer.alloc(info.width * info.height * 4);
    for (let i = 0, j = 0; i < data.length; i += info.channels, j += 4) {
      const d = Math.max(Math.abs(data[i] - 220), Math.abs(data[i + 1] - 220), Math.abs(data[i + 2] - 220));
      out[j] = data[i]; out[j + 1] = data[i + 1]; out[j + 2] = data[i + 2]; out[j + 3] = d <= 6 ? 0 : d >= 22 ? 255 : Math.round(255 * (d - 6) / 16);
    }
    fs.mkdirSync(CROPS, { recursive: true });
    await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toFile(cut);
  }
  const vj = JSON.parse(fs.readFileSync(path.join(WORK, 'refs/boy/boy-look-views.json'), 'utf8')).views[0];
  const img = await size(cut);
  const k = (1.25 * pxPerMetre) / vj.height;
  const soleFromBottom = (img.h - (vj.y1 - vj.crop.top + 1)) * k;
  return `<img src="${fileUrl(cut)}" style="left:${xLeft}px;top:${yGround - img.h * k + soleFromBottom}px;width:${img.w * k}px;height:${img.h * k}px">`;
}

const quote = (t) => `<span style="font-style:italic">“${t}”</span>`;

// ---------------------------------------------------------------- the windmill

async function windmillDesign() {
  const d = path.join(SH, 'windmill');
  const hero = path.join(d, 'whole-mill.png'); const island = path.join(d, 'water-across-the-island.jpg');
  if (!have(hero, island)) return null;
  let h = title('The Crooked Windmill: a windmill and watermill in one', 'Your picks, E\'s big mill and D\'s fall, with its water bubbling up from within the island. For the people who model it.');
  const hb = { x: 96, y: 270, w: 2300, h: 1290 };
  const ph = await plate(hero, hb);
  h += ph.html + cap(hb.x + hb.w / 2, hb.y + hb.h + 14, 'The whole mill', 'on a piece of its hilltop, the same mill as the flat views: the spring, the water wheel, the channel and the scaffold', hb.w);
  const ib = { x: 2450, y: 270, w: 1294, h: 724 };
  const pi = await plate(island, ib);
  h += pi.html + cap(ib.x + ib.w / 2, ib.y + ib.h + 14, 'The water\'s whole way', 'up from the spring, onto the wheel, across the island, over the edge', ib.w);
  let y = 1180;
  h += head(ib.x, y, ib.w, 'Your words');
  h += para(ib.x, y + 92, ib.w, `${quote('I want the windmill to be a little bit more grandiose. It needs to have water, and the water will overflow over the archipelago and fall into the openness.')} Then ${quote('E\'s Big mill, D\'s fall')} and ${quote('The water source is magical and bubbles up from within the island')}.`);
  y = 1720;
  h += head(96, y, 2300, 'In words');
  h += para(96, y + 92, 2300, 'A tall round tower, leaning a little: rough grey fieldstone below with a low arched door, weathered oak timber above, a cap of rust-red tiles and four big patched sails. On its side, a big wooden water wheel. Just behind the wheel, on a mound of the hilltop, the spring: a round stone basin with a brass rim where the water wells up from deep in the island. A wooden flume carries it onto the top of the wheel; from the wheel a stone channel carries it across the island and over the edge. Mara\'s scaffold stands on the other side of the tower.');
  y = 1700;
  h += head(ib.x, y, ib.w, 'My calls');
  h += para(ib.x, y + 92, ib.w, '<ul><li>The spring just behind the wheel, feeding it.</li><li>The wheel on the side facing the town, the scaffold on the other.</li><li>How the spring looks: on its own sheet.</li></ul>');
  h += foot(FOOT);
  return { name: 'windmill-design', html: h };
}

async function windmillViews() {
  const d = path.join(SH, 'windmill');
  const f = (n) => path.join(d, n);
  const views = ['front.png', 'wheel-side.png', 'back.png', 'scaffold-side.png'];
  if (!have(...views.map(f))) return null;
  let h = title('The windmill: from every side', 'Flat views of the same mill, all at one scale, for the people who model it. The small figure is a child, 1.25 m tall.');
  const y = 260; const s = 890; const g = 26;
  // one scale for the four: the tallest subject fills its plate; the others follow its pixels-per-metre
  const boxes = await Promise.all(views.map((v) => subjectBox(f(v))));
  const at = [];
  for (let i = 0; i < 4; i++) {
    const p = await plate(f(views[i]), { x: 96 + i * (s + g), y, w: s, h: s });
    h += p.html; at.push(p.at);
  }
  // the tower is about 16 m to the top of the cap; the front view's tower top is measured on its picture
  const names = [['From the front', 'the door; the wheel at the right'], ['The wheel side', 'the spring behind the wheel'], ['From behind', ''], ['The scaffold side', 'Mara\'s scaffold and ladder']];
  names.forEach(([t, sm], i) => { h += cap(96 + i * (s + g) + s / 2, y + s + 10, t, sm, s); });
  // the child: on the front view, standing on the slab's top at the door's left, at the scale of the door (2.2 m)
  const fb = boxes[0];
  const pxPerM = ((fb.y1 - fb.y0) * at[0].k) / 18.5; // the front view's whole height (slab to the top sail tip) is about 18.5 m
  const groundY = at[0].y + (fb.y0 + (fb.y1 - fb.y0) * 0.865) * at[0].k;
  h += await child(at[0].x + at[0].w * 0.235, groundY, pxPerM);
  const y2 = 1330; const hh = 590;
  const bottom = [['top.png', 'From above', 'the cap, the sails, the spring and the channel'], ['wheel.png', 'The water wheel', 'flat from the side'], ['spring.png', 'The spring', 'how it glows is my call'], ['sail.png', 'One sail', 'lattice and patched canvas']];
  const present = bottom.filter(([n]) => fs.existsSync(f(n)));
  if (present.length) {
    const w = (3648 - g * (present.length - 1)) / present.length;
    for (let i = 0; i < present.length; i++) {
      const [n, t, sm] = present[i];
      const p = await plate(f(n), { x: 96 + i * (w + g), y: y2, w, h: hh });
      h += p.html + cap(96 + i * (w + g) + w / 2, y2 + hh + 10, t, sm, w);
    }
  }
  h += foot(FOOT);
  return { name: 'windmill-views', html: h };
}

async function windmillSpring() {
  const d = path.join(SH, 'windmill');
  const a = path.join(d, 'spring-A-beads-of-light.jpg'); const b = path.join(d, 'spring-B-glow-only.jpg');
  if (!have(a, b)) return null;
  let h = title('The spring: how it could look', 'Your words: “The water source is magical and bubbles up from within the island”. How that looks is my call, drawn two ways.');
  const y = 270; const w = 1800; const hh = 1006;
  const pa = await plate(a, { x: 96, y, w, h: hh }, { cover: true });
  const pb = await plate(b, { x: 96 + w + 48, y, w, h: hh }, { cover: true });
  h += pa.html + pb.html;
  h += tag(126, y + 30, 'A') + tag(96 + w + 48 + 30, y + 30, 'B');
  h += cap(96 + w / 2, y + hh + 14, 'A: beads of light', 'the water wells up lit from deep below, and small beads of light rise through it', w);
  h += cap(96 + w + 48 + w / 2, y + hh + 14, 'B: a glow from below', 'the same spring and light, with no beads', w);
  const y2 = 1500;
  h += head(96, y2, 1800, 'Why A is my call');
  h += para(96, y2 + 92, 1800, 'Your plan says the Skyloom\'s threads carry wind, water and power "as countable beads of light". In A, the island\'s water comes up carried by those same beads, so the spring matches the rest of the world. The light is soft, like sunlight seen up through deep water: no sparkles and no rays.');
  h += head(96 + w + 48, y2, 1800, 'Either way');
  h += para(96 + w + 48, y2 + 92, 1800, 'The water only comes up from below; nothing pours into the basin. It spills out through a notch in the brass rim into the wooden flume, onto the top of the water wheel, and on to the channel and the long fall.');
  h += foot(FOOT);
  return { name: 'windmill-spring', html: h };
}

// ---------------------------------------------------------------- the sky-ferry

async function ferryOutside() {
  const d = path.join(SH, 'ferry');
  const hero = path.join(d, 'whole-ferry.png'); const sr = path.join(d, 'side-right.png'); const sl = path.join(d, 'side-left.png');
  if (!have(hero, sr, sl)) return null;
  let h = title('Captain Gale\'s sky-ferry: from outside', 'Your pick C1, a small galleon under a big patched balloon, with the balloon raised up and back so the sky shows from the deck.');
  const hb = { x: 96, y: 270, w: 2060, h: 1330 };
  const ph = await plate(hero, hb);
  h += ph.html + cap(hb.x + hb.w / 2, hb.y + hb.h + 14, 'The whole ferry', 'from its front-right quarter, the same ferry as the flat views', hb.w);
  const sx = 2200; const sw = 1544; const sh = 560;
  const p1 = await plate(sr, { x: sx, y: 270, w: sw, h: sh });
  const p2 = await plate(sl, { x: sx, y: 270 + sh + 130, w: sw, h: sh });
  h += p1.html + p2.html;
  // scale: the hull is about 14 m long; measured on the right side view below the balloon
  const bx = await subjectBox(sr);
  const pxPerM = ((bx.x1 - bx.x0) * p1.at.k * 0.80) / 14; // the hull with its figurehead and rudder fins is about 80% of the whole width
  h += await child(sx + sw - 130, 270 + sh - 28, pxPerM);
  h += cap(sx + sw / 2, 270 + sh + 8, 'Its right-hand side', 'the bow at the right; the small figure is a child, 1.25 m tall', sw);
  h += cap(sx + sw / 2, 270 + 2 * sh + 138, 'Its left-hand side', 'with the boarding gate', sw);
  const ty = 1720;
  h += head(96, ty, 2060, 'In words');
  h += para(96, ty + 92, 2060, 'About 14 m long and 5 m wide, of weathered oak with brass bands, a gear-winged bird at the bow, brass pipes and gears along the hull, glass-and-brass fins, and a big spinning rotor on an outrigger at each side. Above it, a big patched balloon in a rope net, raised high and set back over the cabin, so the sky over the main deck is open. No mast and no sail.');
  const cx = 2200;
  h += head(cx, 1720, sw, 'My calls');
  h += para(cx, 1812, sw, '<ul><li>The balloon as big as in C1, set up over the cabin and back.</li><li>A boarding gate in the left-hand rail, so the ferry can dock.</li></ul>');
  h += foot(FOOT);
  return { name: 'ferry-outside', html: h };
}

async function ferryViews() {
  const d = path.join(SH, 'ferry');
  const f = (n) => path.join(d, n);
  if (!have(f('top.png'), f('bow.png'), f('stern.png'))) return null;
  let h = title('The sky-ferry: top, ends, below, balloon, cabin and parts', 'The same ferry from above (balloon left off so the deck shows), from the front and the back, from below, and its parts close up.');
  const y = 260;
  // the top view cut to the ferry itself (Codex draws it small in a square picture), with a margin
  const tb = await subjectBox(f('top.png'));
  const m = Math.round(0.05 * (tb.x1 - tb.x0));
  const topCut = await crop(f('top.png'), path.join(CROPS, 'ferry-top-cut.png'), { x: Math.max(0, tb.x0 - m), y: Math.max(0, tb.y0 - m), w: Math.min(tb.W, tb.x1 + m) - Math.max(0, tb.x0 - m), h: Math.min(tb.H, tb.y1 + m) - Math.max(0, tb.y0 - m) });
  const tw = 1150; const pbw = 1223; const bx = 96 + tw + 26; const sx2 = bx + pbw + 26;
  const pt = await plate(topCut, { x: 96, y, w: tw, h: 900 });
  const pb = await plate(f('bow.png'), { x: bx, y, w: pbw, h: 900 });
  const ps = await plate(f('stern.png'), { x: sx2, y, w: pbw, h: 900 });
  h += pt.html + pb.html + ps.html;
  h += cap(96 + tw / 2, y + 900 + 8, 'From above', 'the bow at the right; the balloon left off so the deck shows', tw);
  h += cap(bx + pbw / 2, y + 900 + 8, 'From the front', 'the bird at the bow, a rotor at each side', pbw) + cap(sx2 + pbw / 2, y + 900 + 8, 'From the back', 'the stern fins under the balloon', pbw);
  const y2 = 1290; const hh = 640;
  const row = [['cabin-front.png', 'The cabin\'s front', 'steps, porthole, lantern, door'], ['hull-from-below.png', 'From below', 'the belly, fins and rotors'], ['balloon.png', 'The balloon', 'patched canvas, rope net, brass band'], ['parts.png', 'Parts close up', 'the bird, a rotor, a fin']];
  const present = row.filter(([n]) => fs.existsSync(f(n)));
  const g = 26; const w = (3648 - g * (present.length - 1)) / present.length;
  for (let i = 0; i < present.length; i++) {
    const [n, t, sm] = present[i];
    const p = await plate(f(n), { x: 96 + i * (w + g), y: y2, w, h: hh });
    h += p.html + cap(96 + i * (w + g) + w / 2, y2 + hh + 8, t, sm, w);
  }
  h += foot(FOOT);
  return { name: 'ferry-views', html: h };
}

// ---------------------------------------------------------------- run

const all = {
  'windmill-design': windmillDesign,
  'windmill-views': windmillViews,
  'windmill-spring': windmillSpring,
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
