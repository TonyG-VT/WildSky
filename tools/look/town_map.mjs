// Draws the town map for look checkpoint 1 and renders it to PNG with Playwright.
//
//   node tools/look/town_map.mjs CUT_DIR OUT_DIR
//
// The map is to scale, in metres, in the built roost corner's own frame (aetherwild/art/3d/m1/world/world.json:
// the origin is the roost, +X is to the right of someone facing the roost, +Z is toward them; on the map +X is
// right and +Z is down, as in the world job's own top view). What is built and measured is drawn with solid
// outlines; what this job proposes (the rest of the town, the dock route) is drawn with dashed outlines, so the
// user and the grey-box job can tell which is which. CUT_DIR holds the cast's cut-outs, used for the little
// portraits. Writes OUT_DIR/town-map.png (3840x2160).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const [cutDir, outDir] = process.argv.slice(2);
if (!cutDir || !outDir) {
  console.error('usage: node tools/look/town_map.mjs CUT_DIR OUT_DIR');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });
const fileUrl = (p) => 'file://' + encodeURI(path.resolve(p));
const cut = (n) => fileUrl(path.join(cutDir, n + '.png'));

// ---- the frame: metres to page pixels ----
const S = 13; // px per metre at 3840x2160
const X0 = -124, Z0 = -88; // the map's top-left corner in metres
const OX = 40, OY = 46; // where that corner sits on the page
const px = (x) => OX + (x - X0) * S;
const pz = (z) => OY + (z - Z0) * S;
const P = (x, z) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`;

// a smooth closed outline through points (Catmull-Rom to Bezier)
function blob(points, tension = 0.5) {
  const n = points.length;
  let d = `M${P(...points[0])}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    const c1 = [p1[0] + ((p2[0] - p0[0]) * tension) / 3, p1[1] + ((p2[1] - p0[1]) * tension) / 3];
    const c2 = [p2[0] - ((p3[0] - p1[0]) * tension) / 3, p2[1] - ((p3[1] - p1[1]) * tension) / 3];
    d += ` C${P(...c1)} ${P(...c2)} ${P(...p2)}`;
  }
  return d + 'Z';
}
const line = (pts) => 'M' + pts.map((p) => P(...p)).join(' L');
// a smooth open path through points
function curve(points, tension = 0.5) {
  let d = `M${P(...points[0])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = [p1[0] + ((p2[0] - p0[0]) * tension) / 3, p1[1] + ((p2[1] - p0[1]) * tension) / 3];
    const c2 = [p2[0] - ((p3[0] - p1[0]) * tension) / 3, p2[1] - ((p3[1] - p1[1]) * tension) / 3];
    d += ` C${P(...c1)} ${P(...c2)} ${P(...p2)}`;
  }
  return d;
}
const rect = (x, z, w, h, attrs) => `<rect x="${px(x)}" y="${pz(z)}" width="${w * S}" height="${h * S}" ${attrs}/>`;

// ---- the land ----
const island = [
  [25, -38], [27, -12], [26, 6], [25, 18], [22, 38], [8, 57], [-20, 65], [-55, 63], [-88, 51], [-110, 27],
  [-119, -4], [-113, -37], [-97, -63], [-70, -78], [-40, -73], [-18, -58], [2, -45],
];
const hillOuter = [[-58, -46], [-62, -26], [-80, -16], [-100, -24], [-108, -44], [-98, -62], [-78, -68], [-64, -60]];
const hillMid = [[-66, -46], [-70, -32], [-82, -26], [-96, -32], [-100, -46], [-92, -58], [-78, -61], [-69, -56]];
const hillTop = [[-74, -46], [-77, -37], [-85, -35], [-92, -41], [-92, -50], [-85, -55], [-77, -53]];

const cobble = 'fill="none" stroke="#d6c8ac" stroke-linecap="round" stroke-linejoin="round"';
const cobbleEdge = 'fill="none" stroke="#a89878" stroke-linecap="round" stroke-linejoin="round"';
function road(pts, wM, dashed = false, smooth = true) {
  const d = smooth ? curve(pts) : line(pts);
  const w = wM * S;
  if (dashed) {
    return `<path d="${d}" ${cobbleEdge} stroke-width="${w + 6}" stroke-dasharray="26 16" opacity=".75"/><path d="${d}" ${cobble} stroke-width="${w}" opacity=".9"/>`;
  }
  return `<path d="${d}" ${cobbleEdge} stroke-width="${w + 6}"/><path d="${d}" ${cobble} stroke-width="${w}"/>`;
}
const built = 'stroke="#5d5142" stroke-width="5"';
const proposed = 'stroke="#5d5142" stroke-width="4" stroke-dasharray="18 12"';
function house(x, z, w, h, roof = '#c98964', rot = 0) {
  const cx = px(x + w / 2), cy = pz(z + h / 2);
  return `<g transform="rotate(${rot} ${cx} ${cy})">${rect(x, z, w, h, `fill="${roof}" ${proposed} rx="6"`)}<line x1="${px(x)}" y1="${cy}" x2="${px(x + w)}" y2="${cy}" stroke="#5d5142" stroke-width="2" opacity=".5"/><rect x="${cx - 9}" y="${cy + (h * S) / 2 - 16}" width="18" height="12" fill="#ffd77a" stroke="#5d5142" stroke-width="2"/></g>`;
}

let svg = '';
// the cloud sea
svg += `<defs>
  <radialGradient id="sea" cx="50%" cy="45%" r="75%"><stop offset="0%" stop-color="#eef4f8"/><stop offset="100%" stop-color="#d5e3ee"/></radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="26"/></filter>
  <filter id="softer" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
  <pattern id="longgrass" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><rect width="22" height="22" fill="#c9d98f"/><path d="M4 20 Q6 10 5 3 M12 21 Q15 12 13 5 M18 19 Q19 12 20 6" stroke="#93ad55" stroke-width="2.4" fill="none" stroke-linecap="round"/></pattern>
  <pattern id="planks" width="14" height="40" patternUnits="userSpaceOnUse"><rect width="14" height="40" fill="#a98562"/><line x1="0" y1="0" x2="0" y2="40" stroke="#7d5f43" stroke-width="2.5"/></pattern>
  <pattern id="awning" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#f1e6d2"/><rect width="8" height="16" fill="#c9605a"/></pattern>
</defs>`;
svg += `<rect x="0" y="0" width="3840" height="2160" fill="url(#sea)"/>`;
for (const [x, z, r] of [[-100, 72, 30], [-20, -80, 26], [38, 50, 28], [45, -60, 34], [-125, -70, 30], [30, 78, 24], [-122, 40, 22]]) {
  svg += `<ellipse cx="${px(x)}" cy="${pz(z)}" rx="${r * S}" ry="${r * S * 0.5}" fill="#ffffff" opacity=".75" filter="url(#soft)"/>`;
}
// the island: rock shadow, rock rim, grass
svg += `<path d="${blob(island)}" transform="translate(0 46)" fill="#8d8271" opacity=".85"/>`;
svg += `<path d="${blob(island)}" transform="translate(0 22)" fill="#a3978a"/>`;
svg += `<path d="${blob(island)}" fill="#a9c787" stroke="#7f8f5e" stroke-width="6"/>`;
// the islet off the rim (measured: 10.5 m out, 11.5 m lower)
svg += `<path d="${blob([[36, -27], [40.5, -28.6], [44.6, -25.5], [44, -20.6], [39.5, -19.4], [35.8, -22.4]])}" transform="translate(0 16)" fill="#8d8271" opacity=".8"/><path d="${blob([[36, -27], [40.5, -28.6], [44.6, -25.5], [44, -20.6], [39.5, -19.4], [35.8, -22.4]])}" fill="#9dbf7c" stroke="#7f8f5e" stroke-width="4"/>`;
// the bank (measured): the ground steps down toward the rim here
svg += `<path d="${blob([[13, -36], [22, -36], [24, -22], [23, -12], [15, -16], [12, -26]])}" fill="#97b872" opacity=".9"/>`;
svg += `<path d="${curve([[14, -34], [13, -26], [15, -18]])}" fill="none" stroke="#7f9c5c" stroke-width="5" stroke-dasharray="4 10" stroke-linecap="round"/>`;
// the windmill's hill (proposed)
svg += `<path d="${blob(hillOuter)}" fill="#9dc07d"/><path d="${blob(hillMid)}" fill="#93b973"/><path d="${blob(hillTop)}" fill="#8ab26a"/>`;
// the long grass (measured)
svg += rect(-10, -27.5, 20, 15, `fill="url(#longgrass)" stroke="#7f9c4f" stroke-width="4" rx="46"`);
// a few trees (proposed dressing)
for (const [x, z, r] of [[-104, 6, 3.4], [-100, 14, 2.8], [-94, -8, 3], [-30, 50, 3.2], [-22, 54, 2.6], [10, 40, 3], [-8, -50, 3], [-30, -62, 3.4], [-46, -58, 2.8], [-60, 52, 3], [-108, -14, 2.6], [16, 30, 2.6]]) {
  svg += `<circle cx="${px(x)}" cy="${pz(z) + 8}" r="${r * S}" fill="#5f7f4a" opacity=".35"/><circle cx="${px(x)}" cy="${pz(z)}" r="${r * S}" fill="#7da35e" stroke="#5f7f4a" stroke-width="3" stroke-dasharray="10 7"/>`;
}

// ---- roads ----
// measured, in the roost corner
svg += road([[0, 4.5], [0, 12], [0, 20]], 2.2, false, false); // plaza to the south gate
svg += road([[0, -4.5], [0.5, -8.5], [0, -12.5]], 2.2); // plaza to the long grass
svg += road([[-6, 0], [-12, 0.4], [-17.2, 0]], 2.2); // plaza to the bakery's yard gate
svg += road([[5.5, 3.5], [11, 8], [17, 12], [23.5, 13]], 2.2); // plaza to the dock
// proposed, beyond the walls
svg += road([[-17.5, 7.5], [-28, 9.5], [-38, 9.5], [-49, 10]], 2.4, true); // past the shop front, through the gate, to the square
svg += road([[0, 20], [-2, 30], [-14, 38], [-34, 36], [-49, 26]], 2.2, true); // the south lane
svg += road([[-78, -1], [-70, -10], [-66, -22], [-74, -30], [-80, -36]], 2.0, true); // up the windmill's hill
svg += road([[-79, 12], [-96, 8], [-110, 2]], 2.0, true); // toward the bridge (later)

// ---- the square (proposed) ----
svg += rect(-79, -1, 30, 26, `fill="#d9ccb2" ${proposed} rx="22"`);
// ---- the roost's plaza (measured) ----
svg += rect(-6, -4.5, 12, 9, `fill="#d6c8ac" stroke="#a89878" stroke-width="4" rx="16"`);
svg += rect(-4, -2.6, 8, 5.2, `fill="url(#planks)" ${built}`);
// the roost frame: two posts and a bar
svg += `<line x1="${px(-1.95)}" y1="${pz(-0.2)}" x2="${px(1.95)}" y2="${pz(-0.2)}" stroke="#5a3d28" stroke-width="12" stroke-linecap="round"/>`;
// the chalk board
svg += `<rect x="${px(3.2)}" y="${pz(-0.3)}" width="${0.9 * S}" height="${0.5 * S}" fill="#2f2f2f" stroke="#5a3d28" stroke-width="4" transform="rotate(-15 ${px(3.6)} ${pz(0.3)})"/>`;

// ---- walls (measured) with their gates (the bakery gate and the south gate are proposed openings) ----
const wall = 'stroke="#8f8779" stroke-width="13" stroke-linecap="round" fill="none"';
svg += `<path d="${line([[-38, -70.5], [-38, -40]])}" stroke="#8f8779" stroke-width="11" stroke-dasharray="20 14" fill="none" opacity=".8"/>`;
svg += `<path d="${line([[-38, -40], [-38, 7.6]])}" ${wall}/><path d="${line([[-38, 11.4], [-38, 20], [-1.6, 20]])}" ${wall}/><path d="${line([[1.6, 20], [24.5, 20]])}" ${wall}/>`;

// ---- Plum's bakery (measured) ----
svg += rect(-33, -7, 16, 14, `fill="#d6c8ac" stroke="#a89878" stroke-width="4" rx="8"`); // its paving
svg += rect(-32.8, -3, 9.6, 8.3, `fill="#c56a4a" ${built} rx="6"`); // the tiled roof
svg += `<line x1="${px(-32.8)}" y1="${pz(1.15)}" x2="${px(-23.2)}" y2="${pz(1.15)}" stroke="#7d3f2a" stroke-width="4"/>`;
svg += rect(-23.1, -4.3, 2.9, 3.1, `fill="#b9b1a4" ${built} rx="3"`); // the stone top the trellis reaches
svg += `<path d="${line([[-23.2, 5], [-17.2, 5], [-17.2, 1.2]])}" stroke="#8f8779" stroke-width="8" fill="none" stroke-linecap="round"/><path d="${line([[-17.2, -1.2], [-17.2, -5], [-20.2, -5]])}" stroke="#8f8779" stroke-width="8" fill="none" stroke-linecap="round"/>`; // the yard's low wall
svg += `<rect x="${px(-20.4)}" y="${pz(-3.4)}" width="14" height="${1.6 * S}" fill="#c9a24a" stroke="#6d5521" stroke-width="2.5"/>`; // the trellis
svg += `<rect x="${px(-31.5)}" y="${pz(5.3)}" width="${6 * S}" height="14" fill="url(#awning)" stroke="#7d3f2a" stroke-width="2.5"/>`; // the awning over the bread window

// ---- the dock (measured), the ferry and the dock route (proposed) ----
svg += rect(23.6, 11.6, 8.6, 2.8, `fill="url(#planks)" ${built}`);
svg += `<circle cx="${px(26.3)}" cy="${pz(13)}" r="9" fill="#8a6846" stroke="#4d3a27" stroke-width="3"/>`; // the barrel
// the ferry
const fx = 41.5, fz = 13;
svg += `<path d="M${P(fx - 8.2, fz)} C${P(fx - 6.5, fz - 3.3)} ${P(fx + 4.5, fz - 3.3)} ${P(fx + 8.2, fz - 1.2)} L${P(fx + 8.2, fz + 1.2)} C${P(fx + 4.5, fz + 3.3)} ${P(fx - 6.5, fz + 3.3)} ${P(fx - 8.2, fz)}Z" fill="#b08a63" ${proposed}/>`;
svg += rect(fx + 2.2, fz - 1.9, 4.2, 3.8, `fill="#8f6b4a" stroke="#5d5142" stroke-width="3" rx="8"`); // the cabin
svg += `<circle cx="${px(fx - 1.4)}" cy="${pz(fz)}" r="8" fill="#5a3d28"/><path d="M${P(fx - 1.4, fz - 3.6)} Q${P(fx + 1.6, fz)} ${P(fx - 1.4, fz + 3.6)}" fill="#f3ead8" stroke="#8f7e62" stroke-width="3"/>`; // mast and sail
svg += `<path d="${curve([[87, -24], [74, -8], [60, 5], [50.6, 11.6]])}" fill="none" stroke="#6f8fa8" stroke-width="5" stroke-dasharray="6 14" stroke-linecap="round"/>`; // the way the ferry comes in
// the dock route: a proposed mound by the dock with the three moves in order
svg += `<path d="${blob([[13.5, 9.4], [18.2, 8], [22.2, 9.8], [22.2, 15.4], [18, 17], [13.5, 15.2]])}" fill="#93b973" ${proposed}/>`;
for (let i = 0; i < 5; i++) svg += `<path d="M${P(16.2 - i * 0.15, 10.4 + i * 1.2)} l-30 -9" stroke="#6f9450" stroke-width="5" stroke-linecap="round"/>`; // the bank: slide down this side
svg += rect(20.9, 11.2, 1.3, 1.3, `fill="#a98562" stroke="#4d3a27" stroke-width="3"`) + rect(21.3, 12.8, 1.5, 1.5, `fill="#b8946e" stroke="#4d3a27" stroke-width="3"`); // the crates
svg += rect(29.3, 11.6, 0.8, 2.8, `fill="#dbe7f0" stroke="#4d3a27" stroke-width="3" stroke-dasharray="7 5"`); // the plank gap

// ---- the town's buildings (proposed) ----
// Bea's market stalls and her scale
for (const [x, z] of [[-60, 1.5], [-68.5, 1.5], [-76, 6.5]]) svg += rect(x, z, 6, 3.4, `fill="url(#awning)" ${proposed} rx="4"`);
{
  const bx = px(-66.5), by = pz(13.2);
  svg += `<circle cx="${bx}" cy="${by}" r="${1.7 * S}" fill="#cbbf9f" ${proposed}/>`;
  svg += `<path d="M${bx} ${by + 16} L${bx} ${by - 14} M${bx - 17} ${by - 8} L${bx + 17} ${by - 14}" stroke="#8a6a1e" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  svg += `<path d="M${bx - 25} ${by + 4} a8 6 0 0 0 16 0z M${bx + 9} ${by - 2} a8 6 0 0 0 16 0z" fill="#d9b24a" stroke="#6d5521" stroke-width="2.5"/>`;
}
// Orin's clock tower
svg += rect(-88.5, 5, 7.5, 7.5, `fill="#9b958c" ${proposed} rx="6"`);
svg += `<circle cx="${px(-84.75)}" cy="${pz(8.75)}" r="30" fill="#f3ead8" stroke="#5d5142" stroke-width="4"/><path d="M${px(-84.75)} ${pz(8.75)} l0 -20 M${px(-84.75)} ${pz(8.75)} l14 8" stroke="#5d5142" stroke-width="4" stroke-linecap="round"/>`;
// Lio's map room
svg += house(-67, 27.5, 10, 7, '#b99a66');
// houses with lit windows
svg += house(-58, -13, 8, 7, '#c98964', -6) + house(-49, -12, 7, 6.5, '#bd7d5c', 4) + house(-96, 23, 8, 7, '#c98964', 12) + house(-82, 30, 8, 7, '#bd7d5c', -8) + house(-52, 29, 7.5, 6.5, '#c98964', 6) + house(-28, 40, 8, 7, '#bd7d5c', -10) + house(-12, 44, 7.5, 6.5, '#c98964', 8) + house(-44, -22, 7.5, 6.5, '#bd7d5c', -4);
// the windmill and Mara's scaffold
svg += `<circle cx="${px(-83)}" cy="${pz(-45)}" r="${4.2 * S}" fill="#e7dcc4" ${proposed}/>`;
svg += `<g transform="rotate(24 ${px(-83)} ${pz(-45)})"><path d="M${px(-83)} ${pz(-45) - 150} L${px(-83)} ${pz(-45) + 150} M${px(-83) - 150} ${pz(-45)} L${px(-83) + 150} ${pz(-45)}" stroke="#8f7e62" stroke-width="9" stroke-linecap="round"/><path d="M${px(-83) + 10} ${pz(-45) - 150} l46 0 l0 96 l-46 0z M${px(-83) - 10} ${pz(-45) + 150} l-46 0 l0 -96 l46 0z M${px(-83) + 150} ${pz(-45) + 10} l0 46 l-96 0 l0 -46z M${px(-83) - 150} ${pz(-45) - 10} l0 -46 l96 0 l0 46z" fill="#f3ead8" stroke="#8f7e62" stroke-width="3" opacity=".9"/></g>`;
svg += rect(-91.0, -47.3, 3.4, 4.6, `fill="none" stroke="#7a5a3a" stroke-width="5" stroke-dasharray="8 6"`); // scaffold, on the mill's west side (the user's pick E, 2026-12-06)
// ---- the water (the user, 2026-12-06: "It needs to have water, and the water will overflow over the archipelago and
// fall into the openness", "E's Big mill, D's fall", "The water source is magical and bubbles up from within the island").
// Its route is this job's proposal: the spring behind the wheel on the hilltop, the wheel on the mill's east side, the
// channel down the hill's north-east slope and along the island's north side, over the north rim in one long fall.
{
  const water = 'fill="none" stroke="#6fb3d8" stroke-linecap="round" stroke-linejoin="round"';
  const edge = 'fill="none" stroke="#8a8274" stroke-linecap="round" stroke-linejoin="round"';
  const chan = [[-77.4, -43.2], [-72, -46.5], [-66, -50.5], [-58, -55.5], [-50, -60], [-43, -63.6], [-37.5, -66.3], [-33.6, -68.6], [-31.6, -70.4]];
  svg += `<path d="${curve(chan)}" ${edge} stroke-width="${2.4 * S + 10}" stroke-dasharray="30 10" opacity=".85"/>`;
  svg += `<path d="${curve(chan)}" ${water} stroke-width="${1.5 * S}"/>`;
  // the water wheel on the mill's east side (seen from above: a thick bar across the channel's head)
  svg += `<rect x="${px(-79.0)}" y="${pz(-46.2)}" width="${1.3 * S}" height="${4.4 * S}" rx="6" fill="#9a7550" stroke="#5d5142" stroke-width="4" stroke-dasharray="10 6"/>`;
  // the flume from the spring onto the top of the wheel
  svg += `<path d="${line([[-76.2, -50.4], [-78.3, -46.4]])}" stroke="#a07a52" stroke-width="${0.9 * S}" stroke-linecap="round" fill="none"/>`;
  svg += `<path d="${line([[-76.2, -50.4], [-78.3, -46.4]])}" stroke="#8ccbe8" stroke-width="${0.4 * S}" stroke-linecap="round" fill="none"/>`;
  // the spring: a round basin of mossy stones with a brass rim, lit from below
  svg += `<circle cx="${px(-75.4)}" cy="${pz(-52)}" r="${2.6 * S}" fill="#fff6c8" opacity=".55" filter="url(#softer)"/>`;
  svg += `<circle cx="${px(-75.4)}" cy="${pz(-52)}" r="${1.55 * S}" fill="#b5b0a4" stroke="#b8923e" stroke-width="5"/>`;
  svg += `<circle cx="${px(-75.4)}" cy="${pz(-52)}" r="${1.15 * S}" fill="#9fd6ee"/>`;
  svg += `<circle cx="${px(-75.4)}" cy="${pz(-52)}" r="${0.55 * S}" fill="#fff3b0" opacity=".9"/>`;
  // the long fall over the north rim, into the clouds
  svg += `<path d="M${P(-33.2, -69.8)} C${P(-33.6, -73)} ${P(-34.5, -77)} ${P(-36.5, -82)} L${P(-29.5, -82.6)} C${P(-29.2, -77)} ${P(-29.4, -73)} ${P(-30, -70.9)}Z" fill="#e6f3fa" stroke="#8fc4e0" stroke-width="3" opacity=".95"/>`;
  svg += `<ellipse cx="${px(-33)}" cy="${pz(-83)}" rx="${5.5 * S}" ry="${2.4 * S}" fill="#ffffff" opacity=".85" filter="url(#softer)"/>`;
}
// the bridge, later
svg += `<path d="${line([[-112, 2], [-124, 0]])}" stroke="#8f7e62" stroke-width="16" stroke-dasharray="14 10" opacity=".55"/>`;

// the sight line for the ending's last look
svg += `<path d="${line([[-2, -2], [-76, -42]])}" stroke="#b4573a" stroke-width="4" stroke-dasharray="3 14" stroke-linecap="round" opacity=".8"/>`;
// the way in: ferry, dock, the dock route, the path, the roost
svg += `<path d="${curve([[33, 13], [27.5, 13], [23, 13], [18, 12.4], [12, 8.6], [6, 4]])}" fill="none" stroke="#b4573a" stroke-width="7" stroke-dasharray="20 14" stroke-linecap="round"/>`;
svg += `<path d="M${P(6.9, 3.2)} L${P(5.2, 3.4)} L${P(6.2, 4.9)}Z" fill="#b4573a" stroke="#b4573a" stroke-width="6" stroke-linejoin="round"/>`;

// scale bar
const sbx = px(-120), sby = pz(64);
svg += `<g><rect x="${sbx}" y="${sby}" width="${10 * S}" height="14" fill="#3b332b"/><rect x="${sbx + 10 * S}" y="${sby}" width="${10 * S}" height="14" fill="#fff" stroke="#3b332b" stroke-width="3"/></g>`;

// ---- things laid over the drawing: portraits, Gearlings, labels ----
let html = '';
const portrait = (name, x, z, src, cx, cy, r, size = 96) => {
  const k = size / (2 * r);
  return `<div class="face" style="left:${px(x) - size / 2}px;top:${pz(z) - size / 2}px;width:${size}px;height:${size}px"><img src="${cut(src)}" style="left:${size / 2 - cx * k}px;top:${size / 2 - cy * k}px;transform-origin:0 0;transform:scale(${k})"></div>`;
};
const gear = (n, x, z, h = 56) => `<img class="gear" src="${cut('gearling-' + n + '-original')}" style="left:${px(x) - h / 2}px;top:${pz(z) - h / 2}px;height:${h}px">`;
const label = (x, z, text, cls = '', style = '') => `<div class="lab ${cls}" style="left:${px(x)}px;top:${pz(z)}px;${style}">${text}</div>`;
const leader = (x1, z1, x2, z2) => `<line x1="${px(x1)}" y1="${pz(z1)}" x2="${px(x2)}" y2="${pz(z2)}" stroke="#5d5142" stroke-width="3" opacity=".7"/>`;

// people where they are when the child arrives
html += portrait('gale', 47.6, 6.9, 'captain-gale', 428, 200, 150);
html += portrait('rafi', 7.6, 0.6, 'rafi-original', 486, 250, 215);
html += portrait('plum', -28, 10.4, 'plum', 428, 215, 160);
html += portrait('bea', -60.4, 13, 'bea', 430, 215, 165);
html += portrait('orin', -84.8, 16.6, 'orin', 426, 195, 140);
html += portrait('mara', -95.6, -38.2, 'mara', 430, 215, 150); // on the scaffold, now on the mill's west side
html += portrait('trader', 36.5, 18.8, 'background-trader', 428, 250, 130, 76);
html += portrait('p1', 42.5, 19.6, 'background-passenger-1', 440, 215, 150, 76);
html += portrait('p2', 48.5, 18.8, 'background-passenger-2', 420, 195, 130, 76);
// the Gearlings where they are when the child arrives, with how many
const badge = (x, z, n) => `<div class="badge" style="left:${px(x) - 23}px;top:${pz(z) - 23}px">${n}</div>`;
html += gear('cubby', -3.5, -6.6) + gear('yawn', -0.2, -6.9) + gear('champ', 3.1, -6.6) + badge(6.3, -6.7, 3);
html += gear('boing', -22.4, -6.5) + gear('dandy', -18.8, -6.8) + badge(-15.6, -6.9, 2);
html += gear('nugget', 26.3, 9.2) + badge(29.2, 9.0, 1);
html += gear('zoom', -5.5, -17.5) + gear('wag', 4.5, -16.4) + gear('hike', 5.6, -22.6, 62) + gear('tock', -4.6, -23.2, 60) + badge(9.4, -28, 4);

// labels: short names on the map; the details are in the panel
html += label(8.6, -13, '<b>Rafi\'s roost</b>', 'place');
svg += leader(9.4, -9.6, 4.6, -4.2);
html += label(-24, 13.2, '<b>Plum\'s bakery</b>', 'place');
html += label(-9.6, -32.6, '<b>the long grass</b>', 'place');
html += label(27.6, 1.6, '<b>the sky-dock</b>', 'place');
html += label(52.5, 10.4, '<b>Captain Gale\'s sky-ferry</b>', 'place');
html += label(52.5, 16.4, 'passengers and a trader:<br>they walk into town and stay', 'small');
html += label(27.4, 26.6, '<b>the way in</b> (proposed): hop the plank gap,<br>climb the crates, slide down the grassy bank', 'route');
svg += leader(19.6, 15.4, 28.4, 26.4);
html += label(26.6, -30.4, 'the bank', 'small');
html += label(46.4, -26.4, 'a small islet,<br>out of reach', 'small');
html += label(-78.6, -4.6, '<b>the square</b> and Bea\'s market', 'place prop');
html += label(-112.5, -3.6, '<b>Orin\'s clock tower</b>', 'place prop');
html += label(-69.6, 36.2, '<b>Lio\'s map room</b>', 'place prop');
html += label(-121, -84.2, '<b>the Crooked Windmill</b>, a windmill and watermill in one, with Mara\'s scaffold', 'place prop');
html += label(-77.5, -73.0, 'the spring: the water<br>bubbles up from<br>within the island', 'water');
svg += leader(-73.4, -64.4, -75.1, -53.8);
html += label(-66.4, -44.6, 'the water wheel', 'water');
svg += leader(-66.8, -42.8, -77.6, -43.6);
html += label(-58.6, -52.6, 'the channel', 'water');
html += label(-27.4, -80.6, 'the long fall,<br>into the clouds', 'water');
html += label(-63.5, -17.4, 'houses', 'small');
html += label(-24.5, 49, 'houses', 'small');
html += label(-123, -9.4, 'the bridge<br>(a later copy)', 'small');
html += label(-63.6, -37.6, 'the last look, at the end:<br>from the roost to the windmill', 'route');
html += label(-37, 13.4, 'gate', 'small');
html += label(2.4, 16.2, 'gate', 'small');
html += label(-120.6, 59.6, '0', 'small') + label(-111.9, 59.6, '10 m', 'small') + label(-101.9, 59.6, '20 m', 'small');
html += label(64.5, -3.4, 'the ferry comes in<br>at dawn', 'small');
html += label(-18, -86.4, 'far islands and the threads of light, 500 m and more this way &uarr;', 'small');

// ---- the side panel ----
const panel = `
<div class="panel">
  <div class="title">Highwind Haven</div>
  <div class="sub">The town map for the demo, to scale.</div>
  <div class="h">How to read it</div>
  <div class="key"><span class="sw solid"></span>Solid outline: built and measured. That is the roost corner: the roost, Plum's bakery, the dock, the long grass, the walls and the paths.</div>
  <div class="key"><span class="sw dash"></span>Dashed outline: proposed here, not built. That is the square, the clock tower, the map room, the houses, the windmill's hill, the two gates, the ferry and the way in from the dock.</div>
  <div class="key"><span class="sw route"></span>Red dashes: the way the child comes in. Red dots: the last look, at the end.</div>
  <div class="key"><span class="sw water"></span>Blue: the windmill's water, new today. Its route is my proposal.</div>
  <div class="key"><span class="sw num">3</span>How many Gearlings are there when the child arrives. People and Gearlings are drawn much bigger than life.</div>
  <div class="h">What the child can walk into</div>
  <div class="p">The ferry's deck and cabin, and Plum's bakery. Every other door stays shut, with its windows lit.</div>
  <div class="h">The lesson's ten Gearlings</div>
  <div class="p">3 are home on the roost. 2 are on Plum's roof, up the brass-rung trellis. 1 is in the barrel on the dock. 4 are in the long grass.</div>
  <div class="h">Who is where</div>
  <div class="p">Captain Gale on the ferry. Rafi at the roost. Plum at the bakery. Bea at her scale and Orin at the clock tower, on the square. Mara up on the windmill's scaffold.</div>
  <div class="h">How far</div>
  <div class="p">Dock to roost: 27 m. Roost to the trellis: 21 m. Roost to the long grass: 13 m. Roost to the square: about 50 m.</div>
  <div class="h">The windmill's water (new)</div>
  <div class="p">It bubbles up from within the island in a spring on the hilltop, turns the big water wheel, runs in a stone channel across the island's north side and falls off the edge into the clouds, in sight of the roost and of the ferry coming in.</div>
  <div class="h">For your yes</div>
  <div class="p">The dashed parts and the water's route: the square past a gate by the bakery, the windmill on its hill beyond, in sight of the roost for the ending. Say if anything should sit differently.</div>
</div>`;

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:3840px;height:2160px;overflow:hidden;font-family:"Avenir Next","Helvetica Neue",Arial,sans-serif;color:#3b332b}
svg{position:absolute;left:0;top:0}
.face{position:absolute;border-radius:50%;overflow:hidden;background:#f4eee3;border:5px solid #fffaf0;box-shadow:0 3px 10px rgba(40,30,20,.45)}
.face img{position:absolute;max-width:none}
.gear{position:absolute;filter:drop-shadow(0 3px 4px rgba(40,30,20,.5))}
.lab{position:absolute;font-size:30px;line-height:36px;white-space:nowrap;color:#3b332b;text-shadow:0 0 6px #f7f3ea,0 0 6px #f7f3ea,0 0 10px #f7f3ea,0 0 14px #f7f3ea}
.lab b{font-size:36px;font-family:"Baskerville","Georgia",serif;color:#34291f}
.lab.small{font-size:26px;line-height:31px;color:#5d5142}
.lab.route{color:#8c3f27;font-size:28px;line-height:34px}
.lab.route b{color:#8c3f27;font-family:inherit;font-size:28px}
.lab.prop b{font-style:italic}
.lab.water{color:#2f6f93;font-size:27px;line-height:32px}
.badge{position:absolute;width:46px;height:46px;border-radius:50%;background:#a8472c;color:#fff;font-weight:700;font-size:30px;line-height:46px;text-align:center;box-shadow:0 2px 6px rgba(40,30,20,.45);border:3px solid #fffaf0}
.panel{position:absolute;left:2806px;top:50px;width:990px;height:2060px;border-radius:36px;background:rgba(250,246,238,.95);box-shadow:0 8px 30px rgba(60,50,40,.22);padding:38px 44px}
.title{font-family:"Baskerville","Georgia",serif;font-size:88px;font-weight:600;color:#34291f}
.sub{font-size:32px;color:#6a5d4f;margin-top:2px}
.h{font-family:"Baskerville","Georgia",serif;font-size:43px;font-weight:600;color:#7a4a2a;margin-top:22px;margin-bottom:6px;border-bottom:3px solid rgba(122,74,42,.35);padding-bottom:4px}
.p,.key{font-size:30px;line-height:40px;margin-top:10px}
.key{padding-left:92px;position:relative}
.sw{position:absolute;left:0;top:8px;width:72px;height:28px;border-radius:6px}
.sw.solid{border:5px solid #5d5142;background:#c56a4a}
.sw.dash{border:4px dashed #5d5142;background:#c98964}
.sw.route{border-top:8px dashed #b4573a;top:18px;height:0;border-radius:0}
.sw.water{border-top:14px solid #6fb3d8;top:14px;height:0;border-radius:0}
.sw.num{left:14px;top:0;width:44px;height:44px;border-radius:50%;background:#a8472c;color:#fff;font-weight:700;font-size:28px;line-height:44px;text-align:center}
`;

const pageHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><svg width="3840" height="2160" viewBox="0 0 3840 2160">${svg}</svg>${html}${panel}</body></html>`;
fs.writeFileSync(path.join(outDir, 'town-map.html'), pageHtml);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 });
const pg = await ctx.newPage();
await pg.goto(fileUrl(path.join(outDir, 'town-map.html')));
await pg.waitForLoadState('networkidle');
await pg.screenshot({ path: path.join(outDir, 'town-map.png') });
await browser.close();
console.log('wrote', path.join(outDir, 'town-map.png'));
