// town-map.mjs: the town map for look checkpoint 1, drawn from the grey box itself (every outline, place and number
// comes from src/layout.mjs and src/ferry.mjs, at game size), in the first town map's style
// (tools/look/town_map.mjs). Walking distances are measured with the grey box's route finder. Writes
// OUT/town-map.png (3840x2160), OUT/town-map-1920.png and OUT/town-map.html, and OUT/town-map-words.md (every word
// on it, for the word checks).
//
//   node engine-tests/greybox/tools/town-map.mjs [--out DIR] [--cut DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as L from '../src/layout.mjs';
import { FERRY, BERTH, ferryRot } from '../src/ferry.mjs';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { GreySim } from '../src/world.mjs';
import { islandNav } from '../src/route.mjs';
import { qRot } from '../../movement/src/math.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/town-map')));
const CUT = path.resolve(opt('cut', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/look/work/cut')));
fs.mkdirSync(OUT, { recursive: true });
const built = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'built-pieces.json'), 'utf8'));

// ------------------------------------------------------------------------------------------- walking distances
const Ammo = await loadAmmo();
const sim = new GreySim(Ammo, { built, ferry: { docked: true } });
const nav = islandNav(sim, { cell: 0.25 });
const walk = (a, b) => {
    const r = nav.findPath({ x: a[0], y: a[1], z: a[2] }, { x: b[0], y: b[1], z: b[2] }, { maxOpen: 600000 });
    if (!r || !r.reachedGoal) return null;
    let d = 0, p = a;
    for (const c of r.corners) { d += Math.hypot(c.x - p[0], c.z - p[2]); p = [c.x, c.y, c.z]; }
    return Math.round(d);
};
const S = sim.spots;
const far = {
    dockRoost: walk(S['dock.gate'].pos, S['roost.front'].pos),
    roostTrellis: walk(S['roost.front'].pos, S['bakery.trellis-foot'].pos),
    roostGrass: walk(S['roost.front'].pos, [0, 0, -13.2]),
    roostSquare: walk(S['roost.front'].pos, S['square.middle'].pos),
    roostMill: walk(S['roost.front'].pos, S['mill.door'].pos),
};
console.log('walking distances (m):', JSON.stringify(far));

// ------------------------------------------------------------------------------------------- the frame
const SC = 12.5;                      // px a metre at 3840 x 2160
const X0 = -126, Z0 = -88;            // the map's top-left corner in metres
const OX = 30, OY = 40;
const px = (x) => OX + (x - X0) * SC, pz = (z) => OY + (z - Z0) * SC;
const P = (x, z) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`;
const poly = (pts) => 'M' + pts.map(([x, z]) => P(x, z)).join(' L') + 'Z';
const line = (pts) => 'M' + pts.map(([x, z]) => P(x, z)).join(' L');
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
const rect = (x0, z0, x1, z1, attrs) => `<rect x="${px(x0)}" y="${pz(z0)}" width="${(x1 - x0) * SC}" height="${(z1 - z0) * SC}" ${attrs}/>`;
const circle = (x, z, r, attrs) => `<circle cx="${px(x)}" cy="${pz(z)}" r="${r * SC}" ${attrs}/>`;
const fileUrl = (p) => 'file://' + encodeURI(path.resolve(p));

const ink = '#5d5142', inkSoft = 'stroke="#5d5142" stroke-width="3"';
let svg = '';
svg += `<defs>
  <radialGradient id="sea" cx="45%" cy="45%" r="80%"><stop offset="0%" stop-color="#eef4f8"/><stop offset="100%" stop-color="#d3e2ee"/></radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="26"/></filter>
  <filter id="softer" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter>
  <pattern id="longgrass" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><rect width="22" height="22" fill="#c9d98f"/><path d="M4 20 Q6 10 5 3 M12 21 Q15 12 13 5 M18 19 Q19 12 20 6" stroke="#93ad55" stroke-width="2.4" fill="none" stroke-linecap="round"/></pattern>
  <pattern id="slide" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(90)"><rect width="16" height="16" fill="#9fcf73"/><path d="M0 8 L16 8" stroke="#79aa4e" stroke-width="3"/></pattern>
  <pattern id="planks" width="12" height="40" patternUnits="userSpaceOnUse"><rect width="12" height="40" fill="#b08a63"/><line x1="0" y1="0" x2="0" y2="40" stroke="#7d5f43" stroke-width="2.4"/></pattern>
  <pattern id="cobbles" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#d9ccb2"/><circle cx="5" cy="5" r="3.2" fill="#cdbd9f"/><circle cx="13" cy="13" r="3.2" fill="#cdbd9f"/></pattern>
  <pattern id="awning" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#f1e6d2"/><rect width="8" height="16" fill="#c9605a"/></pattern>
  <clipPath id="island"><path d="${poly(L.OUTLINE)}"/></clipPath>
  <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#4f7fa3"/></marker>
</defs>`;
svg += `<rect width="3840" height="2160" fill="url(#sea)"/>`;
for (const [x, z, r] of [[-110, 78, 30], [-10, -84, 26], [45, 58, 28], [60, -60, 34], [-124, -74, 30], [40, 80, 24], [80, 20, 26]]) svg += `<ellipse cx="${px(x)}" cy="${pz(z)}" rx="${r * SC}" ry="${r * SC * 0.5}" fill="#ffffff" opacity=".7" filter="url(#soft)"/>`;

// ------------------------------------------------------------------------------------------- the island
svg += `<path d="${poly(L.OUTLINE)}" transform="translate(0 44)" fill="#8d8271" opacity=".85"/>`;
svg += `<path d="${poly(L.OUTLINE)}" transform="translate(0 20)" fill="#a3978a"/>`;
svg += `<path d="${poly(L.OUTLINE)}" fill="#a9c787" stroke="#7f8f5e" stroke-width="5"/>`;
// the dock's spur, in the bay
svg += `<path d="${poly([[L.SPUR.x0, L.SPUR.z0], [L.SPUR.x1, L.SPUR.z0], [L.SPUR.x1, L.SPUR.z1], [L.SPUR.x0, L.SPUR.z1]])}" transform="translate(0 14)" fill="#8d8271"/>`;
svg += rect(L.SPUR.x0, L.SPUR.z0, L.SPUR.x1, L.SPUR.z1, `fill="#a9c787" stroke="#7f8f5e" stroke-width="4"`);
// the windmill's hill: contours every 3 m, clipped to the island
const H = L.HILL;
let hill = '';
for (const [h, fill] of [[1, '#a3c582'], [3, '#9dc07d'], [6, '#96bb76'], [9, '#8fb56f'], [12, '#88ae69']]) {
    const r = H.foot - (h / H.h) * (H.foot - H.top);
    hill += circle(H.c[0], H.c[1], h === 12 ? H.top : r, `fill="${fill}"`);
}
svg += `<g clip-path="url(#island)">${hill}</g>`;
svg += `<text x="${px(H.c[0] - 3)}" y="${pz(H.c[1] + 21)}" class="contour">3 m</text><text x="${px(H.c[0] - 3)}" y="${pz(H.c[1] + 15.2)}" class="contour">6 m</text><text x="${px(H.c[0] - 3)}" y="${pz(H.c[1] + 9.4)}" class="contour">12 m</text>`;
// the M1 bank on the east rim, the long grass
svg += `<path d="${poly([[L.BANK.x0, L.BANK.z0 + 2], [L.BANK.x1, L.BANK.z0 + 1], [24.6, L.BANK.z0 + 3], [24.6, L.BANK.z1], [L.BANK.x0 + 2, L.BANK.z1 + 1]])}" fill="#97b872" opacity=".85"/>`;
const G = L.ROOST.longGrass;
svg += rect(G.x0, G.z0, G.x1, G.z1, `fill="url(#longgrass)" stroke="#7f9c4f" stroke-width="4" rx="${G.r * SC}"`);
// paths
for (const p of L.PATHS) svg += `<path d="${curve(p.pts)}" fill="none" stroke="#a89878" stroke-width="${p.w * SC + 6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${curve(p.pts)}" fill="none" stroke="#d9ccb2" stroke-width="${p.w * SC}" stroke-linecap="round" stroke-linejoin="round"/>`;
// the square, the roost's plaza and deck
svg += rect(L.SQUARE.x0, L.SQUARE.z0, L.SQUARE.x1, L.SQUARE.z1, `fill="url(#cobbles)" stroke="#a89878" stroke-width="4" rx="20"`);
svg += rect(L.ROOST.plaza.x0, L.ROOST.plaza.z0, L.ROOST.plaza.x1, L.ROOST.plaza.z1, `fill="url(#cobbles)" stroke="#a89878" stroke-width="4" rx="16"`);
svg += rect(L.ROOST.deck.x0, L.ROOST.deck.z0, L.ROOST.deck.x1, L.ROOST.deck.z1, `fill="url(#planks)" ${inkSoft}`);
svg += `<line x1="${px(-1.95)}" y1="${pz(-0.26)}" x2="${px(1.95)}" y2="${pz(-0.26)}" stroke="#5a3d28" stroke-width="11" stroke-linecap="round"/>`;
svg += `<rect x="${px(3.25)}" y="${pz(0.05)}" width="${0.8 * SC}" height="${0.4 * SC}" fill="#2f2f2f" stroke="#5a3d28" stroke-width="3" transform="rotate(15 ${px(3.6)} ${pz(0.2)})"/>`;

// ------------------------------------------------------------------------------------------- the water
const ch = L.channelPoints(1.0);
svg += `<path d="${line(ch)}" fill="none" stroke="#8a8274" stroke-width="${(L.CHANNEL_W.water + 2 * L.CHANNEL_W.kerb) * SC}" stroke-linecap="butt" stroke-linejoin="round"/>`;
svg += `<path d="${line(ch)}" fill="none" stroke="#6fb3d8" stroke-width="${L.CHANNEL_W.water * SC}" stroke-linecap="butt" stroke-linejoin="round"/>`;
{
    const [ex, ez] = ch[ch.length - 1], [bx, bz] = ch[ch.length - 4];
    const ux = (ex - bx), uz = (ez - bz), l = Math.hypot(ux, uz), dx = ux / l, dz = uz / l, nx = -dz, nz = dx;
    const fall = [[ex + nx * 0.8, ez + nz * 0.8], [ex - nx * 0.8, ez - nz * 0.8], [ex + dx * 9 - nx * 2.4, ez + dz * 9 - nz * 2.4], [ex + dx * 9 + nx * 2.4, ez + dz * 9 + nz * 2.4]];
    svg += `<path d="${poly(fall)}" fill="#e6f3fa" stroke="#8fc4e0" stroke-width="3" opacity=".95"/>`;
    svg += `<ellipse cx="${px(ex + dx * 10)}" cy="${pz(ez + dz * 10)}" rx="${5 * SC}" ry="${2.4 * SC}" fill="#ffffff" opacity=".85" filter="url(#softer)"/>`;
}
const M = L.MILL;
// the spring on its mound, the flume, the wheel
svg += circle(M.spring.c[0], M.spring.c[1], M.spring.mound, `fill="#9a9284" stroke="${ink}" stroke-width="3"`);
svg += circle(M.spring.c[0], M.spring.c[1], 2.6, `fill="#fff6c8" opacity=".55" filter="url(#softer)"`);
svg += circle(M.spring.c[0], M.spring.c[1], M.spring.r + 0.3, `fill="#b5b0a4" stroke="#b8923e" stroke-width="5"`);
svg += circle(M.spring.c[0], M.spring.c[1], M.spring.r - 0.1, `fill="#9fd6ee"`);
svg += circle(M.spring.c[0], M.spring.c[1], 0.55, `fill="#fff3b0" opacity=".9"`);
svg += `<path d="${line([[M.wheel.c[0], M.spring.c[1] + M.spring.r + 0.2], [M.wheel.c[0], M.wheel.c[2] - 0.4]])}" stroke="#a07a52" stroke-width="${0.7 * SC}" stroke-linecap="round"/>`;
svg += rect(M.wheel.c[0] - M.wheel.w / 2, M.wheel.c[2] - M.wheel.r, M.wheel.c[0] + M.wheel.w / 2, M.wheel.c[2] + M.wheel.r, `fill="#9a7550" ${inkSoft} rx="4"`);

// ------------------------------------------------------------------------------------------- walls, trees, houses
const W = L.WALLS;
const wallStroke = 'stroke="#8f8779" stroke-width="9" stroke-linecap="round" fill="none"';
svg += `<path d="${line([[W.west.x, W.west.z0], [W.west.x, W.west.gate[0]]])}" ${wallStroke}/><path d="${line([[W.west.x, W.west.gate[1]], [W.west.x, W.west.z1]])}" ${wallStroke}/>`;
svg += `<path d="${line([[W.south.x0, W.south.z], [W.south.gate[0], W.south.z]])}" ${wallStroke}/><path d="${line([[W.south.gate[1], W.south.z], [W.south.x1, W.south.z]])}" ${wallStroke}/>`;
const roofs = { A: '#c98964', B: '#bd7d5c', C: '#c48a63', D: '#b8775a' };
for (const Hh of L.HOUSES) {
    const K = L.HOUSE_KINDS[Hh.kind];
    if (Hh.kind === 'C') { svg += circle(Hh.x, Hh.z, K.r, `fill="${roofs.C}" ${inkSoft}`); continue; }
    const cx = px(Hh.x), cy = pz(Hh.z), w = K.w * SC, d = K.d * SC;
    // the house's front (+Z, turned by its door's heading) is drawn with a little door mark
    const rot = -Hh.door;   // walker degrees: 0 faces +Z (down on the map); the map turns the other way round
    svg += `<g transform="rotate(${rot} ${cx} ${cy})"><rect x="${cx - w / 2}" y="${cy - d / 2}" width="${w}" height="${d}" fill="${roofs[Hh.kind]}" ${inkSoft} rx="4"/><line x1="${cx - w / 2}" y1="${cy}" x2="${cx + w / 2}" y2="${cy}" stroke="${ink}" stroke-width="2" opacity=".45"/><rect x="${cx + (Hh.doorOff ?? 0) * SC - 7}" y="${cy + d / 2 - 2}" width="14" height="7" fill="#ffd77a" stroke="${ink}" stroke-width="2"/></g>`;
}
// Lio's map room, Orin's clock tower and its workshop
const MR = L.MAPROOM;
svg += rect(MR.c[0] - MR.w / 2, MR.c[1] - MR.d / 2, MR.c[0] + MR.w / 2, MR.c[1] + MR.d / 2, `fill="#b99a66" ${inkSoft} rx="4"`);
svg += circle(MR.c[0], MR.c[1] - 0.6, 1.1, `fill="#ffd77a" stroke="${ink}" stroke-width="2"`);
const T = L.TOWER, th = T.w / 2;
svg += rect(T.c[0] - th + 0.3, T.c[1] - th - 4, T.c[0] + th - 0.3, T.c[1] - th, `fill="#a98562" ${inkSoft} rx="3"`);
svg += rect(T.c[0] - th, T.c[1] - th, T.c[0] + th, T.c[1] + th, `fill="#9b958c" stroke="${ink}" stroke-width="4" rx="4"`);
svg += `<circle cx="${px(T.c[0])}" cy="${pz(T.c[1])}" r="${1.5 * SC}" fill="#f3ead8" stroke="${ink}" stroke-width="3"/><path d="M${px(T.c[0])} ${pz(T.c[1])} l0 -14 M${px(T.c[0])} ${pz(T.c[1])} l11 7" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
svg += rect(T.c[0] + th + 1.2, T.c[1] + 2.6, T.c[0] + th + 2.8, T.c[1] + 3.6, `fill="#a98562" stroke="${ink}" stroke-width="2"`);
// Bea's stalls, her scale, the well
const BS = L.BEA.stall;
svg += rect(BS.x0, BS.z0, BS.x1, BS.z1 + 0.5, `fill="url(#awning)" ${inkSoft} rx="3"`);
svg += rect(-58.6, 0.2, -56.1, 2.3, `fill="#9fb3c9" ${inkSoft} rx="3"`) + rect(-71.6, 0.2, -69.1, 2.3, `fill="#a9c79a" ${inkSoft} rx="3"`);
{
    const bx = px(L.BEA.scale[0]), by = pz(L.BEA.scale[2]);
    svg += `<path d="M${bx - 18} ${by + 5} L${bx + 18} ${by - 4}" stroke="#8a6a1e" stroke-width="5" stroke-linecap="round"/><circle cx="${bx}" cy="${by}" r="5" fill="#8a6a1e"/>`;
    svg += `<path d="M${bx - 26} ${by + 7} a8 6 0 0 0 16 0z M${bx + 10} ${by - 2} a8 6 0 0 0 16 0z" fill="#d9b24a" stroke="#6d5521" stroke-width="2.5"/>`;
}
svg += circle(-56, 17, 0.7, `fill="#9d968b" stroke="${ink}" stroke-width="3"`) + circle(-56, 17, 0.45, `fill="#6fb3d8"`);
// the bakery (its built footprint), its yard and the trellis wing
svg += rect(-23.25, -3.85, -17.0, 2.45, `fill="#d6c8ac" stroke="#a89878" stroke-width="3" rx="3"`);
svg += rect(-32.35, -3.85, -23.25, 2.45, `fill="#c56a4a" stroke="${ink}" stroke-width="4" rx="4"`);
svg += `<line x1="${px(-32.35)}" y1="${pz(-0.7)}" x2="${px(-23.25)}" y2="${pz(-0.7)}" stroke="#7d3f2a" stroke-width="3"/>`;
svg += rect(-23.25, -3.85, -20.95, -1.35, `fill="#b9b1a4" stroke="${ink}" stroke-width="3" rx="2"`);
svg += `<rect x="${px(-20.86)}" y="${pz(-2.87)}" width="10" height="${0.54 * SC}" fill="#c9a24a" stroke="#6d5521" stroke-width="2"/>`;
// the windmill on its hilltop, its sails, Mara's scaffold
svg += rect(M.scaffold.x0, M.scaffold.z0, M.scaffold.x1, M.scaffold.z1, `fill="none" stroke="#7a5a3a" stroke-width="5" stroke-dasharray="8 6"`);
svg += circle(M.c[0], M.c[1], M.r0, `fill="#e7dcc4" stroke="${ink}" stroke-width="4"`);
svg += circle(M.c[0], M.c[1], M.rEave * 0.9, `fill="#c56a4a" stroke="${ink}" stroke-width="3"`);
{
    // the sails stand in front of the south face; seen from above, a bar across it
    const sx = px(M.c[0]), sz = pz(M.c[1] + M.hub.out + 0.4);
    svg += `<line x1="${sx - M.sail.len * SC}" y1="${sz}" x2="${sx + M.sail.len * SC}" y2="${sz}" stroke="#8f7e62" stroke-width="9" stroke-linecap="round"/><rect x="${sx - M.sail.len * SC}" y="${sz - 6}" width="${(M.sail.len * 2) * SC}" height="12" fill="#f3ead8" opacity=".75" stroke="#8f7e62" stroke-width="2"/>`;
}
// trees and the orchard, the bridge's footing, the islet
const tree = (x, z, r, dashed = false) => `<circle cx="${px(x)}" cy="${pz(z) + 8}" r="${r * SC}" fill="#5f7f4a" opacity=".35"/><circle cx="${px(x)}" cy="${pz(z)}" r="${r * SC}" fill="#7da35e" stroke="#5f7f4a" stroke-width="3"${dashed ? ' stroke-dasharray="8 6"' : ''}/>`;
for (const [x, z, r] of L.TREES) svg += tree(x, z, r);
for (let x = L.ORCHARD.x0; x <= L.ORCHARD.x1; x += L.ORCHARD.step) for (let z = L.ORCHARD.z0; z <= L.ORCHARD.z1; z += L.ORCHARD.step) svg += tree(x, z, 1.6);
svg += rect(-118.8, -0.4, -114.8, 3.6, `fill="#9b958c" ${inkSoft}`);
svg += `<path d="${line([[-118.8, 1.6], [-126, 1.2]])}" stroke="#8f7e62" stroke-width="14" stroke-dasharray="12 9" opacity=".5"/>`;
svg += circle(40, -24, 4, `fill="#9dbf7c" stroke="#7f8f5e" stroke-width="4"`);

// ------------------------------------------------------------------------------------------- the way in and the dock
const Wy = L.WAY;
svg += rect(Wy.rise.x0, Wy.rise.z0, Wy.rise.x1, Wy.rise.z1, `fill="#8fb56f" stroke="${ink}" stroke-width="3"`);
svg += rect(Wy.rise.x1, Wy.arms.n[0], Wy.arms.x1, Wy.arms.n[1], `fill="#8fb56f" stroke="${ink}" stroke-width="3"`);
svg += rect(Wy.rise.x1, Wy.arms.s[0], Wy.arms.x1, Wy.arms.s[1], `fill="#8fb56f" stroke="${ink}" stroke-width="3"`);
svg += rect(Wy.bank.x0, Wy.rise.z0, Wy.rise.x0, Wy.rise.z1, `fill="url(#slide)" stroke="${ink}" stroke-width="3"`);
Wy.crates.forEach((c, i) => { svg += rect(c.x0, Wy.cratesZ[0], c.x1, Wy.cratesZ[1], `fill="${['#c9a079', '#b88f69', '#a77f59'][i]}" stroke="${ink}" stroke-width="3"`); });
svg += rect(Wy.board.x0, Wy.z0, Wy.board.gap[0], Wy.z1, `fill="url(#planks)" stroke="${ink}" stroke-width="3"`);
svg += rect(Wy.board.gap[1], Wy.z0, Wy.board.x1, Wy.z1, `fill="url(#planks)" stroke="${ink}" stroke-width="3"`);
svg += rect(Wy.board.gap[0], Wy.z0, Wy.board.gap[1], Wy.z1, `fill="#dbe7f0" stroke="#b4573a" stroke-width="3" stroke-dasharray="6 4"`);
// the pier, its stairs, the barrel, the crane
const D = L.PIER;
svg += rect(D.x0, D.z0, D.x1, D.z1, `fill="url(#planks)" stroke="${ink}" stroke-width="4"`);
svg += rect(D.stairs.x0, D.stairs.z0, D.stairs.x1, D.stairs.z1, `fill="#c9a079" stroke="${ink}" stroke-width="3"`);
svg += circle(26.26, 13.04, 0.45, `fill="#8a6846" stroke="#4d3a27" stroke-width="3"`);
svg += circle(29.6, 14.0, 0.3, `fill="#5a3d28"`) + `<line x1="${px(29.6)}" y1="${pz(14.0)}" x2="${px(29.6 + 2.5 * 0.6)}" y2="${pz(14.0 + 2.5 * 0.8)}" stroke="#5a3d28" stroke-width="5" stroke-linecap="round"/>`;

// ------------------------------------------------------------------------------------------- the ferry at its berth, and its way in
{
    const rot = ferryRot(BERTH.heading);
    const toW = (l) => { const v = qRot(rot, [l[0], 0, l[1]]); return [BERTH.pos[0] + v[0], BERTH.pos[2] + v[2]]; };
    // the balloon's shadow on the map (it is 5 m up and well aft)
    const B = FERRY.balloon;
    const bc = toW([B.c[0], B.c[2]]);
    svg += `<ellipse cx="${px(bc[0])}" cy="${pz(bc[1])}" rx="${B.r[0] * SC}" ry="${B.r[2] * SC}" fill="#f3ead8" opacity=".55" stroke="#8f7e62" stroke-width="3" stroke-dasharray="10 7"/>`;
    // the outriggers and rotors
    for (const s of [-1, 1]) {
        const a = toW([FERRY.outrigger.x, s * 2.5]), b = toW([FERRY.outrigger.x, s * FERRY.outrigger.out]), r = toW([FERRY.outrigger.x, s * FERRY.rotor.hub]);
        svg += `<line x1="${px(a[0])}" y1="${pz(a[1])}" x2="${px(b[0])}" y2="${pz(b[1])}" stroke="#7d5f43" stroke-width="6"/>`;
        svg += `<line x1="${px(r[0])}" y1="${pz(r[1]) - FERRY.rotor.r * SC}" x2="${px(r[0])}" y2="${pz(r[1]) + FERRY.rotor.r * SC}" stroke="#c9a24a" stroke-width="7" stroke-linecap="round"/>`;
    }
    svg += `<path d="${poly(FERRY.outline.map(([x, z]) => toW([x, z])))}" fill="#b08a63" stroke="${ink}" stroke-width="4"/>`;
    const aft = [[-7, -2.38], [FERRY.helm.x1, -2.38], [FERRY.helm.x1, 2.38], [-7, 2.38]].map(toW);
    svg += `<path d="${poly(aft)}" fill="#8f6b4a" stroke="${ink}" stroke-width="3"/>`;
    // the bird at the bow
    const bow = toW([7.0, 0]), beak = toW([8.2, 0]);
    svg += `<line x1="${px(bow[0])}" y1="${pz(bow[1])}" x2="${px(beak[0])}" y2="${pz(beak[1])}" stroke="#c9a24a" stroke-width="9" stroke-linecap="round"/>`;
    // the way it flies in: from the east along the north side of the pier, bow first
    const z = BERTH.pos[2];
    svg += `<path d="M${px(96)} ${pz(z)} L${px(44)} ${pz(z)}" fill="none" stroke="#4f7fa3" stroke-width="5" stroke-dasharray="14 12" stroke-linecap="round" marker-end="url(#arrow)"/>`;
}

// the last look at the end, from the roost to the windmill
svg += `<path d="${line([[-1.5, -1.5], [M.c[0] + 5, M.c[1] + 3.5]])}" stroke="#b4573a" stroke-width="4" stroke-dasharray="3 14" stroke-linecap="round" opacity=".85"/>`;
// the way the child comes in: off the ferry, the way in, to the roost
svg += `<path d="${curve([[30.0, 11.1], [29.4, 12.4], [26.4, 12.2], [24.2, 13.0], [21.4, 13.0], [16.6, 13.0], [11.4, 13.0], [7.6, 11.0], [5.4, 6.0], [1.8, 2.6]])}" fill="none" stroke="#b4573a" stroke-width="6" stroke-dasharray="18 13" stroke-linecap="round"/>`;
svg += `<path d="M${P(1.2, 1.9)} L${P(2.9, 2.5)} L${P(1.9, 3.7)}Z" fill="#b4573a" stroke="#b4573a" stroke-width="5" stroke-linejoin="round"/>`;

// scale bar and north
const sbx = px(-122), sby = pz(76);
svg += `<g><rect x="${sbx}" y="${sby}" width="${10 * SC}" height="13" fill="#3b332b"/><rect x="${sbx + 10 * SC}" y="${sby}" width="${10 * SC}" height="13" fill="#fff" stroke="#3b332b" stroke-width="3"/></g>`;

// ------------------------------------------------------------------------------------------- portraits, Gearlings, labels
let html = '';
const cut = (n) => fileUrl(path.join(CUT, n + '.png'));
const portrait = (x, z, src, cx, cy, r, size = 92) => { const k = size / (2 * r); return `<div class="face" style="left:${px(x) - size / 2}px;top:${pz(z) - size / 2}px;width:${size}px;height:${size}px"><img src="${cut(src)}" style="left:${size / 2 - cx * k}px;top:${size / 2 - cy * k}px;transform-origin:0 0;transform:scale(${k})"></div>`; };
const gear = (n, x, z, h = 50) => `<img class="gear" src="${cut('gearling-' + n + '-original')}" style="left:${px(x) - h / 2}px;top:${pz(z) - h / 2}px;height:${h}px">`;
const label = (x, z, text, cls = '') => `<div class="lab ${cls}" style="left:${px(x)}px;top:${pz(z)}px">${text}</div>`;
const leader = (x1, z1, x2, z2) => `<line x1="${px(x1)}" y1="${pz(z1)}" x2="${px(x2)}" y2="${pz(z2)}" stroke="${ink}" stroke-width="2.5" opacity=".7"/>`;
const badge = (x, z, n) => `<div class="badge" style="left:${px(x) - 21}px;top:${pz(z) - 21}px">${n}</div>`;
// people where they are when the child arrives
html += portrait(34.6, 3.0, 'captain-gale', 428, 200, 150);
html += portrait(6.6, 1.6, 'rafi-original', 486, 250, 215);
html += portrait(-27.2, 8.2, 'plum', 428, 215, 160);
html += portrait(-60.4, 5.6, 'bea', 430, 215, 165);
html += portrait(-77.8, 13.6, 'orin', 426, 195, 140);
html += portrait(-96.4, -45.0, 'mara', 430, 215, 150);
html += portrait(46.6, 19.0, 'background-trader', 428, 250, 130, 70) + portrait(51.4, 19.6, 'background-passenger-1', 440, 215, 150, 70) + portrait(56.2, 19.0, 'background-passenger-2', 420, 195, 130, 70);
// the Gearlings where they are when the child arrives, with how many
html += gear('cubby', -3.0, -4.4) + gear('yawn', 0, -4.6) + gear('champ', 3.0, -4.4) + badge(5.9, -4.6, 3);
html += gear('boing', -22.2, -6.2) + gear('dandy', -19.0, -6.4) + badge(-16.2, -6.5, 2);
html += gear('nugget', 26.3, 9.6) + badge(28.9, 9.4, 1);
html += gear('zoom', -2.5, -17.5) + gear('wag', 1.5, -17.0) + gear('hike', 2.0, -21.0, 56) + gear('tock', -1.5, -21.5, 54) + badge(9.0, -27.2, 4);
// place names
html += label(8.6, -9.4, '<b>Rafi\'s roost</b>', 'place');
svg += leader(8.8, -8.0, 3.0, -1.2);
html += label(-33.2, -13.6, '<b>Plum\'s bakery</b>', 'place');
svg += leader(-25, -10.8, -26, -4.2);
html += label(-11.4, -31.6, '<b>the long grass</b>', 'place');
html += label(25.4, 18.0, '<b>the sky-dock</b>', 'place');
svg += leader(27.6, 18.2, 27.8, 14.4);
html += label(39.8, 0.2, '<b>Captain Gale\'s sky-ferry</b>', 'place');
html += label(39.8, 3.4, 'at its berth, its bow to the island', 'small');
html += label(56.0, 11.4, 'it flies in bow first,<br>from the east', 'route2');
html += label(43.2, 23.2, 'passengers and a trader:<br>they walk into town and stay', 'small');
html += label(-79.6, -4.2, '<b>the square</b> and Bea\'s market', 'place');
html += label(-114.6, 10.4, '<b>Orin\'s clock tower</b>', 'place');
html += label(-114.6, 13.4, '30 m tall', 'small');
html += label(-71.0, 37.6, '<b>Lio\'s map room</b>', 'place');
html += label(-121.4, -84.6, '<b>the windmill</b>, a windmill and watermill in one, on its hill', 'place');
html += label(-121.4, -81.4, 'Mara works up on its scaffold', 'small');
html += label(-75.6, -66.6, 'the spring: the water<br>bubbles up from<br>within the island', 'water');
svg += leader(-75.4, -60.2, -79.4, -55.2);
html += label(-74.6, -42.2, 'the water wheel', 'water');
svg += leader(-75.0, -42.6, -80.2, -46.0);
html += label(-57.6, -50.6, 'the channel', 'water');
html += label(-32.0, -82.6, 'the long fall,<br>into the clouds', 'water');
html += label(-123.6, -3.4, 'the bridge<br>(a later copy)', 'small');
html += label(-63.6, -33.0, 'the last look, at the end:<br>from the roost to the windmill', 'route');
html += label(24.6, 28.2, '<b>the way in</b>: jump the gap,<br>climb the crates, slide down the bank', 'route');
svg += leader(24.8, 28.4, 16.6, 15.6);
html += label(-41.2, 6.2, 'gate', 'small') + label(2.4, 21.4, 'gate', 'small');
html += label(-24.6, 51.6, 'houses', 'small') + label(-57.6, -15.4, 'houses', 'small');
html += label(46.6, -28.6, 'a small islet,<br>out of reach', 'small');
html += label(-122.4, 71.4, '0', 'small') + label(-113.4, 71.4, '10 m', 'small') + label(-103.4, 71.4, '20 m', 'small');
html += label(-22, -88.0, 'far islands and the threads of light, 500 m and more this way &uarr;', 'small');

// ------------------------------------------------------------------------------------------- the side panel
const m = (v) => (v === null ? 'not reachable' : `about ${v} m`);
const words = {
    title: 'Highwind Haven',
    sub: 'The town map for the demo, to scale. It is drawn from the grey box: the whole town in plain grey at the game\'s real size, which the finished art is built on.',
    keys: [
        ['solid', 'Solid outlines: laid out at game size, with walls and ground the child really walks on.'],
        ['dash', 'Dashes: high overhead or in the air (the ferry\'s balloon, Mara\'s scaffold seen from above).'],
        ['route', 'Red dashes: the way the child comes in. Red dots: the last look, at the end.'],
        ['water', 'Blue: the windmill\'s water. Blue dashes: the ferry flying in.'],
        ['num', 'How many Gearlings are there when the child arrives. People and Gearlings are drawn much bigger than life.'],
    ],
    changed: [
        'The windmill is a windmill and watermill in one (E\'s big mill, D\'s fall): a 16 m mill on a hill 12 m above the town, a 7 m water wheel on the side facing the town, the spring on a mound just behind the wheel, the channel along the north side, and the long fall over the rim.',
        'Orin\'s clock tower is 30 m tall.',
        'The way in is the one in the village pictures: a boardwalk over a notch in the rim with a gap to jump, three crate steps up a rise, and a grassy bank to slide down.',
        'The new sky-ferry (C1) flies in bow first and ties up beside the pier, its gate to the pier and its bow toward the island.',
    ],
    walk: 'The ferry\'s deck and cabin, and Plum\'s bakery. Every other door stays shut, with its windows lit.',
    gearlings: '3 are home on the roost. 2 are on Plum\'s roof, up the brass-rung trellis. 1 is in the barrel on the dock. 4 are in the long grass.',
    who: 'Captain Gale at the ferry\'s wheel. Rafi at the roost. Plum at the bakery. Bea at her scale and Orin by his tower, on the square. Mara up on the windmill\'s scaffold.',
    far: `Walking, as the grey box measures it: dock to roost by the way in, ${m(far.dockRoost)}. Roost to the trellis, ${m(far.roostTrellis)}. Roost to the long grass, ${m(far.roostGrass)}. Roost to the square, ${m(far.roostSquare)}. Roost up the hill to the windmill's door, ${m(far.roostMill)}.`,
    checked: 'In the grey box, a test script playing a child walked to every place on this map with the moves each needs (jumping the gap, climbing onto the crates, the trellis up and down, sliding down the bank, pushing the barrel). It found nowhere a child could get stuck, and no way to fall off the ferry. Nobody has played it yet.',
    yes: 'The town as laid out here, and the ferry\'s berth beside the pier. Say if anything should sit differently.',
};
fs.writeFileSync(path.join(OUT, 'town-map-words.md'), [words.title, words.sub, ...words.keys.map((k) => k[1]), ...words.changed, words.walk, words.gearlings, words.who, words.far, words.checked, words.yes,
    'Rafi\'s roost', 'Plum\'s bakery', 'the long grass', 'the sky-dock', 'Captain Gale\'s sky-ferry', 'at its berth, its bow to the island', 'it flies in bow first, from the east', 'passengers and a trader: they walk into town and stay', 'the square and Bea\'s market', 'Orin\'s clock tower', '30 m tall', 'Lio\'s map room', 'the windmill, a windmill and watermill in one, on its hill', 'Mara works up on its scaffold', 'the spring: the water bubbles up from within the island', 'the water wheel', 'the channel', 'the long fall, into the clouds', 'the bridge (a later copy)', 'the last look, at the end: from the roost to the windmill', 'the way in: jump the gap, climb the crates, slide down the bank', 'gate', 'houses', 'a small islet, out of reach', 'far islands and the threads of light, 500 m and more this way'].join('\n\n') + '\n');
const panel = `
<div class="panel">
  <div class="title">${words.title}</div>
  <div class="sub">${words.sub}</div>
  <div class="h">How to read it</div>
  ${words.keys.map(([k, t]) => `<div class="key"><span class="sw ${k}">${k === 'num' ? '3' : ''}</span>${t}</div>`).join('')}
  <div class="h">What changed since the first map</div>
  ${words.changed.map((t) => `<div class="p dot">${t}</div>`).join('')}
  <div class="h">What the child can walk into</div>
  <div class="p">${words.walk}</div>
  <div class="h">The lesson's ten Gearlings</div>
  <div class="p">${words.gearlings}</div>
  <div class="h">Who is where</div>
  <div class="p">${words.who}</div>
  <div class="h">How far</div>
  <div class="p">${words.far}</div>
  <div class="h">Checked</div>
  <div class="p">${words.checked}</div>
  <div class="h">For your yes</div>
  <div class="p">${words.yes}</div>
</div>`;
const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:3840px;height:2160px;overflow:hidden;font-family:"Avenir Next","Helvetica Neue",Arial,sans-serif;color:#3b332b}
svg{position:absolute;left:0;top:0}
.contour{font-size:22px;fill:#5f7f4a;font-weight:600}
.face{position:absolute;border-radius:50%;overflow:hidden;background:#f4eee3;border:5px solid #fffaf0;box-shadow:0 3px 10px rgba(40,30,20,.45)}
.face img{position:absolute;max-width:none}
.gear{position:absolute;filter:drop-shadow(0 3px 4px rgba(40,30,20,.5))}
.lab{position:absolute;font-size:28px;line-height:34px;white-space:nowrap;color:#3b332b;text-shadow:0 0 6px #f7f3ea,0 0 6px #f7f3ea,0 0 10px #f7f3ea,0 0 14px #f7f3ea}
.lab b{font-size:34px;font-family:"Baskerville","Georgia",serif;color:#34291f}
.lab.small{font-size:24px;line-height:29px;color:#5d5142}
.lab.route{color:#8c3f27;font-size:26px;line-height:31px}
.lab.route b{color:#8c3f27;font-family:inherit;font-size:26px}
.lab.route2{color:#3d6c8f;font-size:26px;line-height:31px}
.lab.water{color:#2f6f93;font-size:25px;line-height:30px}
.badge{position:absolute;width:42px;height:42px;border-radius:50%;background:#a8472c;color:#fff;font-weight:700;font-size:27px;line-height:42px;text-align:center;box-shadow:0 2px 6px rgba(40,30,20,.45);border:3px solid #fffaf0}
.panel{position:absolute;left:2800px;top:34px;width:1006px;height:2092px;border-radius:34px;background:rgba(250,246,238,.96);box-shadow:0 8px 30px rgba(60,50,40,.22);padding:34px 42px}
.title{font-family:"Baskerville","Georgia",serif;font-size:82px;font-weight:600;color:#34291f}
.sub{font-size:28px;line-height:36px;color:#6a5d4f;margin-top:4px}
.h{font-family:"Baskerville","Georgia",serif;font-size:38px;font-weight:600;color:#7a4a2a;margin-top:18px;margin-bottom:4px;border-bottom:3px solid rgba(122,74,42,.35);padding-bottom:3px}
.p,.key{font-size:26px;line-height:34px;margin-top:7px}
.p.dot{padding-left:22px;position:relative}
.p.dot:before{content:"";position:absolute;left:4px;top:13px;width:8px;height:8px;border-radius:50%;background:#7a4a2a}
.key{padding-left:88px;position:relative}
.sw{position:absolute;left:0;top:6px;width:68px;height:24px;border-radius:6px}
.sw.solid{border:5px solid #5d5142;background:#c56a4a}
.sw.dash{border:4px dashed #8f7e62;background:#f3ead8}
.sw.route{border-top:8px dashed #b4573a;top:14px;height:0;border-radius:0}
.sw.water{border-top:13px solid #6fb3d8;top:11px;height:0;border-radius:0}
.sw.num{left:12px;top:0;width:40px;height:40px;border-radius:50%;background:#a8472c;color:#fff;font-weight:700;font-size:25px;line-height:40px;text-align:center}
`;
const pageHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><svg width="3840" height="2160" viewBox="0 0 3840 2160">${svg}</svg>${html}${panel}</body></html>`;
fs.writeFileSync(path.join(OUT, 'town-map.html'), pageHtml);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 });
const pg = await ctx.newPage();
await pg.goto(fileUrl(path.join(OUT, 'town-map.html')));
await pg.waitForLoadState('networkidle');
await pg.screenshot({ path: path.join(OUT, 'town-map.png') });
const ctx2 = await browser.newContext({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 0.5 });
const pg2 = await ctx2.newPage();
await pg2.goto(fileUrl(path.join(OUT, 'town-map.html')));
await pg2.waitForLoadState('networkidle');
await pg2.screenshot({ path: path.join(OUT, 'town-map-1920.png') });
await browser.close();
fs.writeFileSync(path.join(OUT, 'distances.json'), JSON.stringify(far, null, 1));
console.log('wrote', path.join(OUT, 'town-map.png'), 'and town-map-1920.png');
