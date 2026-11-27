// Self-test for offstage.mjs: node offstage_selftest.mjs  ->  "selftest passed (N checks)", exit 0.
import { frustumPlanes, ballInView, pictureMiddle, outOfView, tripMs } from './offstage.mjs';

let n = 0;
const ok = (cond, what) => { n++; if (!cond) { console.error(`FAILED: ${what}`); process.exit(1); } console.log(`ok ${what}`); };

// Column-major 4x4 helpers, the way WebGL keeps them.
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const perspective = (fovY, aspect, near, far, depth) => {
  const f = 1 / Math.tan(fovY / 2), m = new Array(16).fill(0);
  m[0] = f / aspect; m[5] = f; m[11] = -1;
  if (depth === 'zero') { m[10] = far / (near - far); m[14] = (near * far) / (near - far); }
  else { m[10] = (far + near) / (near - far); m[14] = (2 * far * near) / (near - far); }
  return m;
};
const lookAt = (eye, at) => {
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const zc = norm([eye.x - at.x, eye.y - at.y, eye.z - at.z]);
  const xc = norm(cross([0, 1, 0], zc)), yc = cross(zc, xc), e = [eye.x, eye.y, eye.z];
  return [xc[0], yc[0], zc[0], 0, xc[1], yc[1], zc[1], 0, xc[2], yc[2], zc[2], 0, -dot(xc, e), -dot(yc, e), -dot(zc, e), 1];
};
const project = (m, p) => { const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14], w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]; return { x: x / w, y: y / w, z: z / w, w }; };

for (const depth of ['gl', 'zero']) {
  const eye = { x: 0, y: 10, z: -20 }, at = { x: 0, y: 0, z: 0 };
  const vp = mul(perspective((40 * Math.PI) / 180, 16 / 9, 0.1, 500, depth), lookAt(eye, at));
  const planes = frustumPlanes(vp, { depth });
  ok(ballInView(planes, at, 1), `${depth}: a ball at the picture's middle is in view`);
  ok(!ballInView(planes, { x: 0, y: 10, z: -40 }, 1), `${depth}: a ball behind the camera is not`);
  ok(!ballInView(planes, { x: 0, y: 0, z: 800 }, 1), `${depth}: a ball past the far plane is not`);
  // the right edge at the middle's depth: half-width = tan(half fov) * aspect * distance
  const dist = Math.hypot(20, 10), half = Math.tan((20 * Math.PI) / 180) * (16 / 9) * dist;
  ok(!ballInView(planes, { x: -(half + 3), y: 0, z: 0 }, 1), `${depth}: a ball 3 past the side edge, radius 1, is out`);
  ok(ballInView(planes, { x: -(half + 0.5), y: 0, z: 0 }, 1), `${depth}: a ball 0.5 past the side edge, radius 1, is still in view`);
  // points (radius 0): the planes agree with projecting the point, on 4,000 random points
  let differ = 0;
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 4000; i++) {
    const p = { x: (rnd() - 0.5) * 120, y: (rnd() - 0.5) * 60, z: (rnd() - 0.5) * 140 };
    const q = project(vp, p);
    const lo = depth === 'zero' ? 0 : -1;
    const inside = q.w > 0 && Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1 && q.z >= lo && q.z <= 1;
    if (inside !== ballInView(planes, p, 0)) differ++;
  }
  ok(differ === 0, `${depth}: planes and projection agree on 4,000 points (${differ} differ)`);
}

// The search, on flat ground with the camera from above and behind.
const eye = { x: 0, y: 10, z: -20 }, at = { x: 0, y: 0, z: 0 };
const vp = mul(perspective((40 * Math.PI) / 180, 16 / 9, 0.1, 500, 'gl'), lookAt(eye, at));
const planes = frustumPlanes(vp);
const seen = (p, r) => ballInView(planes, p, r);
const aim = (() => { const d = [at.x - eye.x, at.y - eye.y, at.z - eye.z], l = Math.hypot(...d); return { x: d[0] / l, y: d[1] / l, z: d[2] / l }; })();
const middle = pictureMiddle(eye, aim, 0);
ok(middle && Math.abs(middle.x) < 1e-9 && Math.abs(middle.z) < 1e-9, 'the picture\'s middle is where the aim meets the ground');
ok(pictureMiddle(eye, { x: 0, y: 0, z: 1 }, 0) === null, 'no middle when the camera looks level');
const reach = [3, 5, 7, 9, 12, 15, 19, 24, 30, 38];
const flat = () => 0, all = () => true;
const someone = { x: 2, y: 0, z: 1 };
const spot = outOfView({ from: someone, radius: 1.6, seen, walkable: all, heightAt: flat, middle, reach, lift: 0.9 });
ok(spot && !seen({ x: spot.x, y: spot.y + 0.9, z: spot.z }, 1.6), 'the spot it finds is out of the picture');
// nearest first: no shorter reach in the same search has a spot out of view
const ways = 16, out = Math.atan2(someone.z - middle.z, someone.x - middle.x), step = (2 * Math.PI) / ways;
let shorter = false;
for (const r of reach.filter((r) => r < spot.reach)) for (let i = 0; i < ways; i++) {
  const a = out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step;
  if (!seen({ x: someone.x + Math.cos(a) * r, y: 0.9, z: someone.z + Math.sin(a) * r }, 1.6)) shorter = true;
}
ok(!shorter, `nearest first (found at reach ${spot.reach}, way ${spot.way})`);
// the first way tried points straight away from the picture's middle: with nothing in view it takes that one
const first = outOfView({ from: someone, radius: 1.6, seen: () => false, walkable: all, heightAt: flat, middle, reach });
const away = Math.hypot(first.x - middle.x, first.z - middle.z) - Math.hypot(someone.x - middle.x, someone.z - middle.z);
ok(first.way === 0 && first.reach === 3 && Math.abs(away - 3) < 1e-9, 'it starts straight away from the picture\'s middle');
// and the next ways turn a step to either side in turn
let order = [];
outOfView({ from: someone, radius: 1.6, seen: (q) => { order.push(Math.atan2(q.z - someone.z, q.x - someone.x)); return true; }, walkable: all, heightAt: flat, middle, reach: [3] });
const o = Math.atan2(someone.z - middle.z, someone.x - middle.x), turn = (a) => Math.round(((((a - o) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) / ((2 * Math.PI) / 16));
ok(JSON.stringify(order.slice(0, 5).map(turn)) === JSON.stringify([0, 1, -1, 2, -2]), `ways in turn: ${order.slice(0, 5).map(turn).join(', ')}`);
// walkable only: with the ground past x = -1 shut (a river on that side), it never goes there
const dry = (x) => x > -1;
const spot2 = outOfView({ from: { x: 0, y: 0, z: 0 }, radius: 1.6, seen, walkable: dry, heightAt: flat, middle, reach, lift: 0.9 });
ok(spot2 && spot2.x > -1 && !seen({ x: spot2.x, y: 0.9, z: spot2.z }, 1.6), 'it keeps to walkable ground');
ok(outOfView({ from: someone, radius: 1.6, seen, walkable: () => false, heightAt: flat, middle, reach }) === null, 'nothing walkable: null');
ok(outOfView({ from: someone, radius: 1.6, seen: () => true, walkable: all, heightAt: flat, middle, reach }) === null, 'everywhere in view: null');
// the ground's height is used for the spot and lifted for the look
const hill = (x, z) => 0.1 * x + 0.05 * z;
const spot3 = outOfView({ from: someone, radius: 1.6, seen, walkable: all, heightAt: hill, middle, reach, lift: 0.9 });
ok(spot3 && Math.abs(spot3.y - hill(spot3.x, spot3.z)) < 1e-12, 'the spot stands on the ground');
let threw = false; try { outOfView({ from: someone, radius: 1, seen, walkable: all, heightAt: flat, reach: [] }); } catch { threw = true; }
ok(threw, 'an empty reach list is refused');
threw = false; try { frustumPlanes([1, 2, 3]); } catch { threw = true; }
ok(threw, 'a matrix that is not 16 numbers is refused');

// trips
const T = { pace: 10, min: 700, max: 1800 };
ok(tripMs({ x: 0, z: 0 }, { x: 1, z: 0 }, T) === 700, 'a short hop takes the least time');
ok(tripMs({ x: 0, z: 0 }, { x: 100, z: 0 }, T) === 1800, 'a long hop takes the most');
ok(Math.abs(tripMs({ x: 0, z: 0 }, { x: 12, z: 0 }, T) - 1200) < 1e-9, '12 units at 10 a second take 1,200 ms');

console.log(`selftest passed (${n} checks)`);
