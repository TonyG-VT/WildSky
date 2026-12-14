// Plain layout diagrams for the Gearling look pictures: a ring of ten squares (the wheel of ten blocks) and
// a row of five squares in front of a plank. They go to the image tool as its third reference, to pin the
// counts, the places and the colours; the image tool paints the real blocks.
//
//   node tools/look/gearlings/layout_diagrams.mjs OUT_DIR
//
// Writes OUT_DIR/diagram-wheel.png and OUT_DIR/diagram-plank.png (1376x768, the image tool's own size).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

// The ten colours, in the order the blocks go round the wheel (clockwise from the top).
export const COLOURS = [
  ['leaf green', '#5d8a3a'], ['burnt orange', '#c8612a'], ['plum purple', '#7a4a78'], ['mustard yellow', '#d2a62c'],
  ['midnight blue', '#2c3e66'], ['poppy red', '#c23b2e'], ['charcoal grey', '#4a4d52'], ['sea blue', '#3f86a8'],
  ['rose pink', '#d78a9a'], ['cream white', '#efe6d2'],
];

const W = 1376; const H = 768; const BG = '#dcdcdc'; const BRASS = '#b08d3c'; const EDGE = '#3a3128';

// One block seen from the front, drawn round (0,0): a square, two eyes, a brass socket ring on the top edge
// and a brass clasp on each side edge.
function block(s, fill) {
  const e = s * 0.11; const ex = s * 0.2; const ey = -s * 0.04;
  return `<rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${s * 0.06}" fill="${fill}" stroke="${EDGE}" stroke-width="3"/>`
    + `<rect x="${-s * 0.14}" y="${-s / 2 - 5}" width="${s * 0.28}" height="10" rx="3" fill="${BRASS}" stroke="${EDGE}" stroke-width="2"/>`
    + [-1, 1].map((k) => `<circle cx="${k * s / 2}" cy="0" r="${s * 0.09}" fill="${BRASS}" stroke="${EDGE}" stroke-width="2"/>`).join('')
    + [-1, 1].map((k) => `<circle cx="${k * ex}" cy="${ey}" r="${e}" fill="#f4efe4" stroke="${BRASS}" stroke-width="5"/><circle cx="${k * ex}" cy="${ey}" r="${e * 0.45}" fill="#1d1a17"/>`).join('');
}

// Ten squares in a closed ring: each turned 36 degrees more than the last, its top pointing outward, and
// the inner corners of neighbours touching (the centres sit 2.039 sides from the middle).
export function wheelSvg() {
  const s = 128; const R = 2.039 * s; const cx = W / 2; const cy = H / 2;
  let g = '';
  COLOURS.forEach(([, hex], i) => {
    const a = i * 36; const r = (a * Math.PI) / 180;
    const x = cx + R * Math.sin(r); const y = cy - R * Math.cos(r);
    g += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a})">${block(s, hex)}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${BG}"/>${g}</svg>`;
}

// Five squares in a row, side against side, in front of a plank that is exactly as long as the row and a
// little taller.
export function plankSvg() {
  const s = 200; const x0 = (W - 5 * s) / 2; const y0 = 330;
  let g = `<rect x="${x0}" y="${y0 - 64}" width="${5 * s}" height="${s + 64}" fill="#a67c52" stroke="${EDGE}" stroke-width="3"/>`;
  for (let k = 1; k < 6; k++) g += `<line x1="${x0}" y1="${y0 - 64 + k * 9}" x2="${x0 + 5 * s}" y2="${y0 - 64 + k * 9}" stroke="#8a6440" stroke-width="1.5"/>`;
  COLOURS.slice(0, 5).forEach(([, hex], i) => {
    g += `<g transform="translate(${x0 + s / 2 + i * s} ${y0 + s / 2})">${block(s, hex)}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${BG}"/>${g}</svg>`;
}

async function main() {
  const out = process.argv[2];
  if (!out) { console.error('usage: node tools/look/gearlings/layout_diagrams.mjs OUT_DIR'); process.exit(2); }
  fs.mkdirSync(out, { recursive: true });
  await sharp(Buffer.from(wheelSvg())).png().toFile(path.join(out, 'diagram-wheel.png'));
  await sharp(Buffer.from(plankSvg())).png().toFile(path.join(out, 'diagram-plank.png'));
  console.log('wrote diagram-wheel.png and diagram-plank.png in ' + out);
}

if (import.meta.url === 'file://' + encodeURI(process.argv[1])) await main();
