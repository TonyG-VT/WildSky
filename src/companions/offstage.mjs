// offstage.mjs: plain-number helpers for taking someone out of the picture without them vanishing on
// screen. No engine and no packages: hand it the camera's view-projection matrix and the game's own
// ground functions.
//
//   frustumPlanes(viewProj, { depth })  the six planes of what the camera sees, from its view-projection
//                                       matrix (16 numbers, column-major, as WebGL, PlayCanvas and three.js
//                                       keep them). depth 'gl' (clip z from -w to w, the default) or 'zero'
//                                       (0 to w, WebGPU-style projections).
//   ballInView(planes, centre, radius)  true when any part of a ball may be in view (the usual sphere test:
//                                       out only when it lies wholly behind one plane; a ball just past a
//                                       corner can still read as in view, which is the safe side here).
//   pictureMiddle(eye, aim, y)          where the camera's aim meets the ground at height y, or null when it
//                                       doesn't look down (aim.y >= -0.05).
//   outOfView(opts)                     the nearest walkable spot out of the picture, searching outward from
//                                       the picture's middle first, so nobody walks across what the player
//                                       must see. opts: { from {x,y,z}, radius, seen(point, radius) -> bool,
//                                       walkable(x, z) -> bool, heightAt(x, z) -> y, middle {x,z} | null,
//                                       reach [ascending distances], ways (directions round), lift (added to
//                                       the ground height before seen() is asked) }. Returns {x, y, z, reach,
//                                       way} or null.
//   tripMs(a, b, { pace, min, max })    how long a hop takes: distance / pace in seconds, clamped (game ms).
//
// Where it came from: Riverheart's Stage (src/stage/focus.ts, the monday-stage lane, merged in Build 5 on
// 26 Nov 2026). There the camera's frustum.containsSphere did ballInView's job, a ball of 1.6 round one
// Thimbling (4.8 round a crowd), lifted 0.9 to its middle, reach [3, 5, 7, 9, 12, 15, 19, 24, 30, 38],
// 16 ways, a pace of 10 units a second within 700 to 1,800 ms, and a fresh look every 300 ms of game time.
// Those are that game's numbers; pass your own.

export function frustumPlanes(m, { depth = 'gl' } = {}) {
  if (!m || m.length !== 16) throw new Error('frustumPlanes: need 16 numbers (column-major)');
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const [r0, r1, r2, r3] = [row(0), row(1), row(2), row(3)];
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const near = depth === 'zero' ? r2 : add(r3, r2);
  const planes = [add(r3, r0), sub(r3, r0), add(r3, r1), sub(r3, r1), near, sub(r3, r2)];
  return planes.map(([a, b, c, d]) => {
    const n = Math.hypot(a, b, c);
    if (!(n > 0)) throw new Error('frustumPlanes: a plane with no direction (is the matrix singular?)');
    return [a / n, b / n, c / n, d / n];
  });
}

export function ballInView(planes, centre, radius = 0) {
  for (const [a, b, c, d] of planes) {
    if (a * centre.x + b * centre.y + c * centre.z + d < -radius) return false;
  }
  return true;
}

export function pictureMiddle(eye, aim, y) {
  if (!(aim.y < -0.05)) return null;
  const t = (y - eye.y) / aim.y;
  return { x: eye.x + aim.x * t, z: eye.z + aim.z * t };
}

export function outOfView({ from, radius, seen, walkable, heightAt, middle = null, reach, ways = 16, lift = 0 }) {
  if (!Array.isArray(reach) || reach.length === 0) throw new Error('outOfView: reach must list distances');
  const cx = middle ? middle.x : from.x, cz = middle ? middle.z : from.z;
  // away from the picture's middle first, then turning a step at a time to either side
  const out = Math.atan2(from.z - cz, from.x - cx);
  const step = (2 * Math.PI) / ways;
  const dirs = Array.from({ length: ways }, (_, i) => out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step);
  for (const r of reach) {
    for (let k = 0; k < dirs.length; k++) {
      const x = from.x + Math.cos(dirs[k]) * r, z = from.z + Math.sin(dirs[k]) * r;
      if (!walkable(x, z)) continue;
      const y = heightAt(x, z);
      if (seen({ x, y: y + lift, z }, radius)) continue;
      return { x, y, z, reach: r, way: k };
    }
  }
  return null;
}

export function tripMs(a, b, { pace, min, max }) {
  const ms = (Math.hypot(b.x - a.x, b.z - a.z) / pace) * 1000;
  return Math.min(max, Math.max(min, ms));
}
