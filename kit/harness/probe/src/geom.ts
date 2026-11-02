// Geometry for the bot and the crops: metres, anchor.roost's frame (right-handed, +Y up; DESIGN.md §4).
// Pure functions, tested in Node.

import type { V3, XZ } from './types.ts';

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export function norm(a: V3): V3 {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

/** Ground-plane (x, z) helpers. */
export const xz = (a: V3): XZ => [a[0], a[2]];
export const dist2 = (a: XZ, b: XZ): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const groundDist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
export function normXZ(v: XZ): XZ {
  const l = Math.hypot(v[0], v[1]);
  return l > 1e-12 ? [v[0] / l, v[1] / l] : [0, 0];
}
export const dotXZ = (a: XZ, b: XZ): number => a[0] * b[0] + a[1] * b[1];
/** The ground direction to the right of d, seen from above with +Y up: (−dz, dx). */
export const rightOf = (d: XZ): XZ => [-d[1], d[0]];

/** Where the player is now, from a state read `ageMs` old: position + velocity × age (DESIGN.md §5.6). */
export function predict(pos: V3, vel: V3, ageMs: number): V3 {
  const a = Math.max(0, Math.min(ageMs, 1000)) / 1000;
  return [pos[0] + vel[0] * a, pos[1] + vel[1] * a, pos[2] + vel[2] * a];
}

/** The camera's flattened forward and right on the ground (DESIGN.md §5.6). Falls back to −Z and +X. */
export function cameraBasis(camPos: V3, camTarget: V3): { forward: XZ; right: XZ } {
  let f = normXZ([camTarget[0] - camPos[0], camTarget[2] - camPos[2]]);
  if (f[0] === 0 && f[1] === 0) f = [0, -1];
  return { forward: f, right: rightOf(f) };
}

/** The pad's left stick for ground direction d: (d·right, −(d·forward)), at length `mag` (DESIGN.md §5.6). */
export function padStick(d: XZ, camPos: V3, camTarget: V3, mag: number): [number, number] {
  const { forward, right } = cameraBasis(camPos, camTarget);
  const sx = dotXZ(d, right);
  const sy = -dotXZ(d, forward);
  const l = Math.hypot(sx, sy);
  if (l < 1e-9) return [0, 0];
  return [(sx / l) * mag, (sy / l) * mag];
}

/** The nearest of the 8 W A S D directions for ground direction d, as camera-relative moves (DESIGN.md §5.6). */
export type Move = 'move_forward' | 'move_back' | 'move_left' | 'move_right';
export const EIGHT: Move[][] = [
  ['move_forward'],
  ['move_forward', 'move_right'],
  ['move_right'],
  ['move_back', 'move_right'],
  ['move_back'],
  ['move_back', 'move_left'],
  ['move_left'],
  ['move_forward', 'move_left'],
];
export function keysFor(d: XZ, camPos: V3, camTarget: V3): Move[] {
  const { forward, right } = cameraBasis(camPos, camTarget);
  const a = Math.atan2(dotXZ(d, right), dotXZ(d, forward)); // 0 = forward, +π/2 = right
  const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return EIGHT[k];
}

export interface Cam {
  position: V3;
  target: V3;
  up: V3;
  fov: number; // vertical, degrees
  aspect: number;
  near: number;
}

/**
 * Projects a world point to viewport CSS pixels through the camera (width w, height h). Null when it is behind
 * the near plane. `visible` says whether it lands inside the viewport.
 */
export function project(cam: Cam, p: V3, w: number, h: number): { x: number; y: number; depth: number; visible: boolean } | null {
  const f = norm(sub(cam.target, cam.position));
  let r = norm(cross(f, cam.up));
  if (len(r) < 1e-9) r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  const v = sub(p, cam.position);
  const zc = dot(v, f);
  const near = cam.near > 0 ? cam.near : 0.01;
  if (zc <= near) return null;
  const t = Math.tan(((cam.fov > 0 ? cam.fov : 50) * Math.PI) / 360);
  const aspect = cam.aspect > 0 ? cam.aspect : w / h;
  const nx = dot(v, r) / (zc * t * aspect);
  const ny = dot(v, u) / (zc * t);
  const x = ((nx + 1) / 2) * w;
  const y = ((1 - ny) / 2) * h;
  return { x, y, depth: zc, visible: x >= 0 && x <= w && y >= 0 && y <= h };
}

/** The index of the point nearest to p on the ground. */
export function nearestIndex(points: V3[], p: V3): number {
  let best = -1;
  let bd = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = groundDist(points[i], p);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/**
 * Whether the bot has reached target (DESIGN.md §5.6: within 0.6 m), or passed it: beyond the target along the
 * segment from prev, within `side` metres of the segment's line. The pass test keeps a 5 Hz bot from orbiting.
 */
export function reachedPoint(p: V3, target: V3, prev: V3 | null, reach: number, side = 2): boolean {
  if (groundDist(p, target) <= reach) return true;
  if (!prev) return false;
  const seg = normXZ([target[0] - prev[0], target[2] - prev[2]]);
  if (seg[0] === 0 && seg[1] === 0) return false;
  const rel: XZ = [p[0] - target[0], p[2] - target[2]];
  const along = dotXZ(rel, seg);
  const across = Math.abs(dotXZ(rel, rightOf(seg)));
  return along >= 0 && across <= side;
}

/**
 * Ground waypoints from a to b that keep out of the circle (centre c, radius r): straight when the segment stays
 * outside, otherwise round the shorter arc, every `stepM` metres. a and b keep their own heights.
 */
export function aroundCircle(a: V3, b: V3, c: V3, r: number, stepM = 0.75): V3[] {
  const ax: XZ = [a[0] - c[0], a[2] - c[2]];
  const bx: XZ = [b[0] - c[0], b[2] - c[2]];
  const d: XZ = [bx[0] - ax[0], bx[1] - ax[1]];
  const dd = dotXZ(d, d);
  let tClosest = dd > 0 ? -dotXZ(ax, d) / dd : 0;
  tClosest = Math.max(0, Math.min(1, tClosest));
  const closest: XZ = [ax[0] + d[0] * tClosest, ax[1] + d[1] * tClosest];
  if (Math.hypot(closest[0], closest[1]) >= r) return [b];
  const ra = Math.max(r, Math.hypot(ax[0], ax[1]));
  const rb = Math.max(r, Math.hypot(bx[0], bx[1]));
  const angA = Math.atan2(ax[1], ax[0]);
  const angB = Math.atan2(bx[1], bx[0]);
  let delta = angB - angA;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const arcLen = Math.abs(delta) * Math.max(ra, rb);
  const steps = Math.max(2, Math.ceil(arcLen / stepM));
  const out: V3[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ang = angA + delta * t;
    const rad = ra + (rb - ra) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    out.push([c[0] + Math.cos(ang) * rad, y, c[2] + Math.sin(ang) * rad]);
  }
  out.push(b);
  return out;
}
