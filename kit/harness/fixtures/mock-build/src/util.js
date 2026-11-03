// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): vector and matrix helpers for the mock build. Not an
// example of good work; it exists so the harness has a build to prove itself on.

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a, b, k) => a + (b - a) * k;
export const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export function norm(a) {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

export function norm2(x, z) {
  const l = Math.hypot(x, z);
  return l > 1e-12 ? [x / l, z / l] : [0, 0];
}

/** A facing in degrees about +Y, from +Z toward +X (test_hook.frame), of a ground direction. */
export const facingOf = (dx, dz) => (Math.atan2(dx, dz) * 180) / Math.PI;

/** The ground direction of a facing. */
export function dirOf(deg) {
  const r = (deg * Math.PI) / 180;
  return [Math.sin(r), Math.cos(r)];
}

/** The player's right, for a facing: +Z facing has its right at -X (a right-handed frame, +Y up). */
export function rightOf(deg) {
  const [x, z] = dirOf(deg);
  return [-z, x];
}

export const round6 = (v) => Math.round(v * 1e6) / 1e6 + 0;
export const r3 = (p) => [round6(p[0]), round6(p[1]), round6(p[2])];

/** A small seeded random source (mulberry32), for ?seed=N. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 4 × 4 matrices, column-major -------------------------------------------------------------------------

export function lookAt(eye, target, up) {
  const f = norm(sub(target, eye));
  let s = cross(f, up);
  if (len(s) < 1e-9) s = cross(f, [0, 0, 1]);
  s = norm(s);
  const u = cross(s, f);
  return [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1];
}

/** A perspective projection; depth to [0, 1] for WebGPU (zeroToOne) or [-1, 1] for WebGL. */
export function perspective(fovDeg, aspect, near, far, zeroToOne) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const m = new Array(16).fill(0);
  m[0] = f / aspect;
  m[5] = f;
  m[11] = -1;
  if (zeroToOne) {
    m[10] = far / (near - far);
    m[14] = (near * far) / (near - far);
  } else {
    m[10] = (far + near) / (near - far);
    m[14] = (2 * far * near) / (near - far);
  }
  return m;
}

export function mul4(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

/** A camera's basis: forward, right and up unit vectors, and the projection numbers. */
export function camBasis(cam) {
  const f = norm(sub(cam.target, cam.position));
  let r = cross(f, cam.up ?? [0, 1, 0]);
  if (len(r) < 1e-9) r = cross(f, [0, 0, 1]);
  r = norm(r);
  const u = cross(r, f);
  return { f, r, u, t: Math.tan((cam.fov * Math.PI) / 360) };
}

/** A world point to CSS pixels of a w × h page, through the camera, or null behind it. */
export function project(cam, p, w, h) {
  const { f, r, u, t } = camBasis(cam);
  const d = sub(p, cam.position);
  const z = dot(d, f);
  if (z <= 1e-3) return null;
  const nx = dot(d, r) / (z * t * cam.aspect);
  const ny = dot(d, u) / (z * t);
  return { x: ((nx + 1) / 2) * w, y: ((1 - ny) / 2) * h, z };
}

/** The world ray through CSS pixel (x, y) of a w × h page. */
export function unproject(cam, x, y, w, h) {
  const { f, r, u, t } = camBasis(cam);
  const nx = (x / w) * 2 - 1;
  const ny = 1 - (y / h) * 2;
  const d = norm(add(add(f, scale(r, nx * t * cam.aspect)), scale(u, ny * t)));
  return { o: [...cam.position], d };
}
