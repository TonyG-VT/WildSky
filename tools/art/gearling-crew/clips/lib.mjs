// lib.mjs: small maths and kinematics helpers for Gearling clips written as code.
//
// A clip module (see write_clips.mjs for its format) imports what it needs from here:
//   import { v3, quat, ease, Rig } from './lib.mjs';
//
// Units and axes
//   vectors      [x, y, z]
//   quaternions  [x, y, z, w]  (glTF order)
//   angles       degrees
//   lengths      metres, times in seconds
//   glTF axes    +Y is up. A Gearling faces +Z, and +X is its own left (so -X is its right).
//
// Every function here is pure: it never changes its arguments, keeps no state and returns
// new arrays. No dependencies, no Date and no Math.random (ease.hash gives fixed numbers that
// look random, for variety that is the same on every run).

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------------------------
// Vectors [x, y, z]
// ---------------------------------------------------------------------------------------------

export const v3 = Object.freeze({
  /** a + b */
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  /** a - b */
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  /** a times the number s */
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  /** Dot product. */
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  /** Cross product a x b (right-handed: cross(X, Y) = Z). */
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  /** Length. */
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  /** Unit vector in the direction of a. A zero vector comes back as [0, 0, 0]. */
  norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
  },
  /** Straight-line blend: a at t = 0, b at t = 1. t is not clamped. */
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  /** Distance between two points. */
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
});

// ---------------------------------------------------------------------------------------------
// Quaternions [x, y, z, w]
// ---------------------------------------------------------------------------------------------

function qlen(q) {
  return Math.hypot(q[0], q[1], q[2], q[3]);
}

function qnorm(q, what = 'quat.norm') {
  const l = qlen(q);
  if (!(l > 0) || !Number.isFinite(l)) throw new Error(`${what}: [${q}] is not a rotation (its length is ${l})`);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

// Hamilton product a * b: the rotation b, then the rotation a.
function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

// Rotates v by the unit quaternion q (v + 2w(u x v) + 2u x (u x v), u = q's vector part).
function qrotateUnit(q, v) {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]);
  const ty = 2 * (q[2] * v[0] - q[0] * v[2]);
  const tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * tx + (q[1] * tz - q[2] * ty),
    v[1] + q[3] * ty + (q[2] * tx - q[0] * tz),
    v[2] + q[3] * tz + (q[0] * ty - q[1] * tx),
  ];
}

// A unit vector at right angles to the unit vector u.
function perpendicular(u) {
  const other = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return v3.norm(v3.cross(u, other));
}

export const quat = Object.freeze({
  /** No rotation. Frozen: copy it before changing it. */
  IDENT: Object.freeze([0, 0, 0, 1]),

  /** Turn of deg degrees about axis (any length but zero), right-handed. */
  axis(axis, deg) {
    const a = v3.norm(axis);
    if (a[0] === 0 && a[1] === 0 && a[2] === 0) throw new Error(`quat.axis: the axis [${axis}] has no direction`);
    const h = (deg * DEG) / 2;
    const s = Math.sin(h);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)];
  },

  /** a * b: the rotation b first, then a. rotate(mul(a, b), v) = rotate(a, rotate(b, v)). */
  mul: (a, b) => qmul(a, b),

  /** The inverse rotation (works for quaternions of any length but zero). */
  inv(q) {
    const l2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (!(l2 > 0)) throw new Error(`quat.inv: [${q}] is not a rotation`);
    return [-q[0] / l2, -q[1] / l2, -q[2] / l2, q[3] / l2];
  },

  /** Length 1. Throws on a zero quaternion, which is no rotation at all. */
  norm: (q) => qnorm(q),

  /** Rotates the vector v by q (q is normalised first). */
  rotate: (q, v) => qrotateUnit(qnorm(q, 'quat.rotate'), v),

  /** Smooth blend a (t = 0) to b (t = 1) the short way round. t is not clamped. */
  slerp(a, b, t) {
    const qa = qnorm(a, 'quat.slerp');
    let qb = qnorm(b, 'quat.slerp');
    let d = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];
    if (d < 0) {
      qb = [-qb[0], -qb[1], -qb[2], -qb[3]];
      d = -d;
    }
    let wa;
    let wb;
    if (d > 0.9999995) {
      // Nearly the same rotation: a straight blend is exact enough and avoids dividing by ~0.
      wa = 1 - t;
      wb = t;
    } else {
      const th = Math.acos(Math.min(1, d));
      const s = Math.sin(th);
      wa = Math.sin((1 - t) * th) / s;
      wb = Math.sin(t * th) / s;
    }
    return qnorm([qa[0] * wa + qb[0] * wb, qa[1] * wa + qb[1] * wb, qa[2] * wa + qb[2] * wb, qa[3] * wa + qb[3] * wb]);
  },

  /**
   * The shortest turn that takes direction u onto direction v (neither may be zero).
   * Stable when u and v are parallel (no turn) or opposite (half a turn about an axis at
   * right angles to u).
   */
  fromTo(u, v) {
    const a = v3.norm(u);
    const b = v3.norm(v);
    if (v3.len(a) === 0 || v3.len(b) === 0) throw new Error(`quat.fromTo: [${u}] and [${v}] must both have a direction`);
    const d = v3.dot(a, b);
    let c = v3.cross(a, b);
    // Rounding can leave a little of c along a; remove it so the axis is exactly at right angles.
    c = v3.sub(c, v3.mul(a, v3.dot(c, a)));
    const s = v3.len(c);
    if (s < 1e-30) {
      if (d > 0) return [0, 0, 0, 1];
      const p = perpendicular(a);
      return [p[0], p[1], p[2], 0];
    }
    const half = Math.atan2(s, d) / 2;
    const k = Math.sin(half) / s;
    return [c[0] * k, c[1] * k, c[2] * k, Math.cos(half)];
  },

  /** The angle between two rotations, 0 to 180 degrees (q and -q are the same rotation). */
  angle(a, b) {
    const qa = qnorm(a, 'quat.angle');
    const qb = qnorm(b, 'quat.angle');
    // r = inverse(a) * b; atan2 keeps small angles exact where acos would round them away.
    const r = qmul([-qa[0], -qa[1], -qa[2], qa[3]], qb);
    return (2 * Math.atan2(Math.hypot(r[0], r[1], r[2]), Math.abs(r[3]))) / DEG;
  },

  /** Turn about X by xDeg, then about Y by yDeg, then about Z by zDeg, all about the fixed parent axes. */
  euler(xDeg, yDeg, zDeg) {
    const qx = quat.axis([1, 0, 0], xDeg);
    const qy = quat.axis([0, 1, 0], yDeg);
    const qz = quat.axis([0, 0, 1], zDeg);
    return qmul(qz, qmul(qy, qx));
  },
});

// ---------------------------------------------------------------------------------------------
// Easing and timing. Functions of one time value t clamp it to 0..1 first.
// ---------------------------------------------------------------------------------------------

const clamp01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

function remap(x, a, b) {
  if (a === b) return x < a ? 0 : 1;
  return clamp01((x - a) / (b - a));
}

export const ease = Object.freeze({
  /** x held between lo and hi. */
  clamp: (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x)),
  /** a at t = 0, b at t = 1, not clamped. a and b may be numbers or arrays of the same length. */
  lerp(a, b, t) {
    if (typeof a === 'number') return a + (b - a) * t;
    if (a.length !== b.length) throw new Error(`ease.lerp: arrays of length ${a.length} and ${b.length}`);
    return Array.from(a, (x, i) => x + (b[i] - x) * t);
  },
  /** Where x sits between a (0) and b (1), clamped to 0..1. If a = b, a step at a. */
  remap,
  /** Smoothstep of remap(x, a, b): 0 at a, 1 at b, flat at both ends. */
  smooth(x, a, b) {
    const t = remap(x, a, b);
    return t * t * (3 - 2 * t);
  },
  /** Smootherstep of remap(x, a, b): like smooth, also with no jolt in speed at the ends. */
  smoother(x, a, b) {
    const t = remap(x, a, b);
    return t * t * t * (t * (6 * t - 15) + 10);
  },
  inQuad: (t) => clamp01(t) ** 2,
  outQuad: (t) => 1 - (1 - clamp01(t)) ** 2,
  inOutQuad(t) {
    const u = clamp01(t);
    return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
  },
  inCubic: (t) => clamp01(t) ** 3,
  outCubic: (t) => 1 - (1 - clamp01(t)) ** 3,
  inOutCubic(t) {
    const u = clamp01(t);
    return u < 0.5 ? 4 * u * u * u : 1 - 4 * (1 - u) ** 3;
  },
  /** Goes past 1 and comes back: 0 at t = 0, 1 at t = 1. s sets how far past (1.70158 is about 10%). */
  outBack(t, s = 1.70158) {
    const u = clamp01(t) - 1;
    return 1 + (s + 1) * u * u * u + s * u * u;
  },
  /** A damped spring settling on 1: 1 - exp(-damp t) cos(2 pi freq t). 0 at t <= 0. */
  settle(t, freq, damp) {
    if (t <= 0) return 0;
    return 1 - Math.exp(-damp * t) * Math.cos(2 * Math.PI * freq * t);
  },
  /** A hump: 0 at a, 1 halfway, 0 at b (sin squared), and 0 outside a..b. */
  bump(x, a, b) {
    const t = remap(x, a, b);
    if (t <= 0 || t >= 1) return 0;
    const s = Math.sin(Math.PI * t);
    return s * s;
  },
  /** A fixed number in 0..1 (1 excluded) for the integer n (rounded down). Same n, same number, every run. */
  hash(n) {
    if (!Number.isFinite(n)) throw new Error(`ease.hash: ${n} is not a finite number`);
    const k = Math.floor(n);
    const lo = k >>> 0;
    const hi = Math.floor(k / 4294967296) >>> 0;
    let h = Math.imul(lo ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((hi + 0x7f4a7c15) >>> 0, 0xc2b2ae35);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  },
});

// ---------------------------------------------------------------------------------------------
// Rig: the node tree of a model, for working out where things are in a pose.
//
// A pose is { 'node name': { translation?, rotation?, scale?, weights? } }, as a clip's fn returns.
// A value a pose leaves out is the node's rest value. Every method takes the pose first; pass
// null for the rest pose. Matrices are 16 numbers, column-major, as glTF stores them.
// ---------------------------------------------------------------------------------------------

function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = keep;
    }
  }
  return prev[b.length];
}

function nearest(name, names, count = 3) {
  return [...names]
    .map((n) => [editDistance(name.toLowerCase(), n.toLowerCase()), n])
    .sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1))
    .slice(0, count)
    .map((x) => x[1]);
}

function vec(value, n, fallback, what) {
  if (value === undefined || value === null) return fallback.slice();
  if (!(Array.isArray(value) || ArrayBuffer.isView(value)) || value.length !== n) {
    throw new Error(`${what} must be ${n} numbers, not ${JSON.stringify(Array.from(value ?? []))}`);
  }
  const out = Array.from(value, Number);
  if (!out.every(Number.isFinite)) throw new Error(`${what} has a number that is not finite: [${out}]`);
  return out;
}

// Column-major 4x4 matrix of translation t, unit rotation q and scale s (T * R * S).
function trs(t, q, s) {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function mat4mul(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export class Rig {
  /**
   * nodes: [{ name, parent, translation, rotation, scale }] in any order. parent is a node name
   * or null; translation, rotation and scale default to the glTF defaults. Names must be unique.
   */
  constructor(nodes) {
    if (!Array.isArray(nodes)) throw new Error('Rig: nodes must be an array');
    const recs = new Map();
    nodes.forEach((n, i) => {
      if (!n || typeof n.name !== 'string' || n.name === '') throw new Error(`Rig: node ${i} has no name`);
      if (recs.has(n.name)) throw new Error(`Rig: two nodes are named "${n.name}"; poses name nodes, so names must be unique`);
      recs.set(n.name, {
        name: n.name,
        parent: n.parent ?? null,
        translation: vec(n.translation, 3, [0, 0, 0], `Rig: translation of "${n.name}"`),
        rotation: qnorm(vec(n.rotation, 4, [0, 0, 0, 1], `Rig: rotation of "${n.name}"`), `Rig: rotation of "${n.name}"`),
        scale: vec(n.scale, 3, [1, 1, 1], `Rig: scale of "${n.name}"`),
      });
    });
    const children = new Map([...recs.keys()].map((k) => [k, []]));
    for (const rec of recs.values()) {
      if (rec.parent === null) continue;
      if (!recs.has(rec.parent)) throw new Error(`Rig: the parent "${rec.parent}" of "${rec.name}" is not in the rig`);
      children.get(rec.parent).push(rec.name);
    }
    for (const rec of recs.values()) {
      let p = rec.parent;
      for (let steps = 0; p !== null; steps++) {
        if (p === rec.name || steps > recs.size) throw new Error(`Rig: "${rec.name}" is its own ancestor`);
        p = recs.get(p).parent;
      }
    }
    this._recs = recs;
    this._children = children;
    /** Every node name, in the order given (the file's node order for fromDocument). */
    this.names = Object.freeze(nodes.map((n) => n.name));
    Object.freeze(this);
  }

  /** A Rig of every node in a glTF-Transform Document, in the file's node order. */
  static fromDocument(doc) {
    const nodes = doc.getRoot().listNodes().map((node, i) => {
      const name = node.getName();
      if (!name) throw new Error(`Rig.fromDocument: node ${i} has no name`);
      const parent = node.getParentNode();
      return {
        name,
        parent: parent ? parent.getName() : null,
        translation: node.getTranslation(),
        rotation: node.getRotation(),
        scale: node.getScale(),
      };
    });
    return new Rig(nodes);
  }

  _rec(name) {
    const rec = this._recs.get(name);
    if (!rec) throw new Error(`Rig: no node named "${name}". Nearest names: ${nearest(String(name), this.names).join(', ')}`);
    return rec;
  }

  // The node and its ancestors, root first.
  _chain(name) {
    const chain = [];
    for (let rec = this._rec(name); rec; rec = rec.parent === null ? null : this._recs.get(rec.parent)) chain.push(rec);
    return chain.reverse();
  }

  /** Whether the rig has a node with this name. */
  has(name) {
    return this._recs.has(name);
  }

  /** The parent's name, or null at the top. */
  parent(name) {
    return this._rec(name).parent;
  }

  /** The children's names, in the order given. */
  children(name) {
    this._rec(name);
    return this._children.get(name).slice();
  }

  /** The rest transform { translation, rotation, scale }, as copies. */
  rest(name) {
    const r = this._rec(name);
    return { translation: r.translation.slice(), rotation: r.rotation.slice(), scale: r.scale.slice() };
  }

  /** The local transform in the pose: the pose's values, else rest. The rotation comes back normalised. */
  local(pose, name) {
    const r = this._rec(name);
    const p = pose ? pose[name] : undefined;
    return {
      translation: vec(p?.translation, 3, r.translation, `pose translation of "${name}"`),
      rotation: qnorm(vec(p?.rotation, 4, r.rotation, `pose rotation of "${name}"`), `pose rotation of "${name}"`),
      scale: vec(p?.scale, 3, r.scale, `pose scale of "${name}"`),
    };
  }

  /** The node's world matrix in the pose: 16 numbers, column-major. */
  matrix(pose, name) {
    let m = null;
    for (const rec of this._chain(name)) {
      const l = this.local(pose, rec.name);
      const own = trs(l.translation, l.rotation, l.scale);
      m = m ? mat4mul(m, own) : own;
    }
    return m;
  }

  /** Where the point local (in the node's own frame, default its origin) is in the world. */
  point(pose, name, local = [0, 0, 0]) {
    const m = this.matrix(pose, name);
    const [x, y, z] = local;
    return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  }

  /** The world rotation: the node's and its ancestors' rotations together (scale ignored). */
  rotation(pose, name) {
    let q = [0, 0, 0, 1];
    for (const rec of this._chain(name)) q = qmul(q, this.local(pose, rec.name).rotation);
    return qnorm(q);
  }

  /** The node's local direction localDir in the world, as a unit vector (scale ignored). */
  direction(pose, name, localDir) {
    const d = v3.norm(localDir);
    if (v3.len(d) === 0) throw new Error(`Rig.direction: [${localDir}] has no direction`);
    return v3.norm(qrotateUnit(this.rotation(pose, name), d));
  }

  /** The world point worldPoint in the node's own frame (the inverse of point). */
  toLocal(pose, name, worldPoint) {
    let p = vec(worldPoint, 3, [0, 0, 0], 'Rig.toLocal: worldPoint');
    for (const rec of this._chain(name)) {
      const l = this.local(pose, rec.name);
      if (l.scale.some((s) => s === 0)) throw new Error(`Rig.toLocal: "${rec.name}" has a zero scale, so nothing maps back through it`);
      const q = l.rotation;
      const r = qrotateUnit([-q[0], -q[1], -q[2], q[3]], v3.sub(p, l.translation));
      p = [r[0] / l.scale[0], r[1] / l.scale[1], r[2] / l.scale[2]];
    }
    return p;
  }

  /**
   * The local rotation for the node (in its parent's frame) that points its own axis localAxis
   * at worldTarget: the shortest turn from the parent's axes. The pose's rotation of this node is
   * ignored; its translation and scale are used. To keep the rest twist instead, start from rest:
   *   quat.mul(quat.fromTo(quat.rotate(rest, axis), dirInParent), rest).
   */
  aim(pose, name, localAxis, worldTarget) {
    const r = this._rec(name);
    const l = this.local(pose, name);
    const target = r.parent === null ? vec(worldTarget, 3, [0, 0, 0], 'Rig.aim: worldTarget') : this.toLocal(pose, r.parent, worldTarget);
    const dir = v3.sub(target, l.translation);
    if (v3.len(dir) < 1e-12) throw new Error(`Rig.aim: the target is at the origin of "${name}", so there is no direction to aim along`);
    const axis = [localAxis[0] * l.scale[0], localAxis[1] * l.scale[1], localAxis[2] * l.scale[2]];
    if (v3.len(axis) < 1e-12) throw new Error(`Rig.aim: the axis [${localAxis}] of "${name}" has no direction`);
    return quat.fromTo(axis, dir);
  }
}
