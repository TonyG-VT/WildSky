// The same lightness percentiles as ref-colours.mjs, on a render: node render-colours.mjs FILE x y w h
import sharp from 'sharp';
const [file, x, y, w, h] = process.argv.slice(2);
const { data } = await sharp(file).extract({ left: +x, top: +y, width: +w, height: +h }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const px = [];
for (let i = 0; i < data.length; i += 3) px.push([data[i], data[i + 1], data[i + 2]]);
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
px.sort((a, b) => luma(a) - luma(b));
const hex = (m) => '#' + m.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const at = (q) => { const s = px.slice(Math.floor(q * px.length * 0.9), Math.floor(q * px.length * 0.9 + px.length * 0.1)); return [0, 1, 2].map((k) => s.reduce((a, c) => a + c[k], 0) / s.length); };
const sat = (m) => (Math.max(...m) - Math.min(...m)) / Math.max(...m);
console.log(['dark', 'mid', 'light'].map((n, i) => { const m = at([0.05, 0.5, 0.95][i]); return `${n} ${hex(m)} sat ${sat(m).toFixed(2)}`; }).join(' | '));
