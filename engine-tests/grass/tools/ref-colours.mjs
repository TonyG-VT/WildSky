// Reads the grass colours off the approved long-grass pictures (island-refs boards 18 and 19), so the grass's
// colours start from what the user passed: percentiles of lightness in a few patches, as sRGB hex and linear.
import sharp from 'sharp';
const REF = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/island-refs';
const patches = [
  { file: '08a-long-grass.png', name: 'long grass, middle distance', x: 330, y: 560, w: 380, h: 70 },
  { file: '08a-long-grass.png', name: 'long grass, near', x: 60, y: 700, w: 200, h: 110 },
  { file: '08a-long-grass.png', name: 'long grass, far (by the wall)', x: 300, y: 380, w: 500, h: 50 },
  { file: '08a-long-grass.png', name: 'seed heads', x: 60, y: 560, w: 200, h: 140 },
  { file: '08b-long-grass-kit.png', name: 'patch from above', x: 420, y: 450, w: 420, h: 420 },
  { file: '08b-long-grass-kit.png', name: 'edge turf (side)', x: 1180, y: 690, w: 150, h: 40 },
];
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
for (const p of patches) {
  const { data, info } = await sharp(`${REF}/${p.file}`).extract({ left: p.x, top: p.y, width: p.w, height: p.h }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < data.length; i += 3) px.push([data[i], data[i + 1], data[i + 2]]);
  const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  px.sort((a, b) => luma(a) - luma(b));
  const at = (q) => { const s = px.slice(Math.floor(q * px.length * 0.9), Math.floor(q * px.length * 0.9 + px.length * 0.1)); const m = [0, 1, 2].map((k) => s.reduce((a, c) => a + c[k], 0) / s.length); return m; };
  const out = [0.05, 0.5, 0.95].map((q) => { const m = at(q); return `${hex(...m)} (lin ${m.map((v) => lin(v).toFixed(3)).join(',')})`; });
  console.log(p.name.padEnd(30), 'dark', out[0], '| mid', out[1], '| light', out[2]);
}
