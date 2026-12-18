// Tassel's tail in strands: six strands of yarn that ride on the passed tail. The passed tail's turns go in and are never changed;
// the six strands' joint turns come out. No engine in here and no clock: one step() per 60 Hz tick, the same numbers every run.
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];
export interface StrandRest { name: string; joints: string[]; points: V3[]; radius: number[] }
export interface TailRest { scale: number; root: { rotation: Q4; translation: V3 }; strands: StrandRest[] }
/** clear: where a ball of yarn may be instead of where it is (off a face, out of a body, inside the rail). */
export interface TailPose { p: V3; q: Q4; yarn: readonly (readonly number[])[]; bead: V3; beadRadius: number; clear?: ((at: V3, radius: number) => readonly [number, number, number]) | undefined }

/** What makes each strand its own. delay: ticks behind the passed tail at the loose end (none at the cap). stiff: the spring in Hz, at the cap and at the loose end.
 *  damp: how quickly a swing dies (1 = no overshoot). swing: how much of the tail's own jerk it feels. breeze: metres at the loose end, two slow periods in seconds, a start. */
export const FEEL = [
  { delay: 2.5, stiff: [15, 7.4], damp: .40, swing: .70, breeze: [.010, 1.63, 2.71, .4] },
  { delay: 6.0, stiff: [13, 5.4], damp: .30, swing: .95, breeze: [.013, 1.97, 3.13, 2.9] },
  { delay: 3.5, stiff: [14, 6.6], damp: .36, swing: .80, breeze: [.011, 1.41, 2.39, 5.1] },
  { delay: 5.0, stiff: [13, 5.8], damp: .33, swing: .90, breeze: [.012, 1.79, 2.93, 1.7] },
  { delay: 2.0, stiff: [16, 8.2], damp: .44, swing: .60, breeze: [.009, 1.53, 2.53, 4.2] },
  { delay: 7.0, stiff: [12, 5.0], damp: .28, swing: 1.0, breeze: [.013, 2.11, 3.37, 3.5] },
];
/** The rules they share, in deck metres, metres a second and ticks. */
export const RULES = {
  fan: { slow: .18, fast: 1.0, reach: .036, open: 4, close: 20, joint: 13 },     // how far the loose ends stand off at full speed, and how quickly they open and gather
  lagReach: .080, reach: .110,                                                  // the most a loose end can trail, and be away from its place in all
  touch: .88, press: .84, side: .35, soft: .004,                                 // strands may press till their centres are `touch` of their two radii apart (or `press` of their spacing at rest, where the binding already squeezes them); and each stays at least `side` of it on its own side, so none can swap places or tangle
  even: .22,                                                                    // yarn bends smoothly: each joint's push is shared with its neighbours
  slide: .6,                                                                   // how much of the length a bend takes is made up by sliding; the rest is stretch
  bound: 1.5, fold: [.5, .78, .93],                                              // joints held by the binding, and how much of the fold at the cap the first cross-sections take
  passes: 8, steps: 4,
};

const DT = 1 / 60;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const qmul = (a: Q4, b: Q4): Q4 => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (q: Q4): Q4 => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q: Q4, v: V3): V3 => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
const qnorm = (q: Q4): Q4 => { const n = 1 / Math.hypot(...q); return [q[0] * n, q[1] * n, q[2] * n, q[3] * n]; };
const qmix = (a: Q4, b: Q4, t: number): Q4 => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qnorm([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t]); };
const turnTo = (a: V3, b: V3): Q4 => { const c = dot(a, b); if (c < -.999999) return [1, 0, 0, 0]; return qnorm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + c]); };
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hold = (e: V3, most: number): V3 => { const n = len(e); return n < 1e-9 ? e : mul(e, most * Math.tanh(n / most) / n); };          // never past `most`, with no corner on the way
const press = (short: number, w: number) => short <= -w ? 0 : short < w ? (short + w) ** 2 / (4 * w) : short;                          // a push that comes in softly over w

export function createStrands(rest: TailRest) {
  const S = rest.scale, J = 20, SEG = .015 * S, mouth = mul(add(rest.root.translation, qrot(rest.root.rotation, [0, .02, 0])), S), all = rest.strands, kids = all.slice(1), g = Array.from({ length: J + 1 }, (_, i) => Math.max(0, (i - RULES.bound) / (J - RULES.bound)) ** 1.1);
  // in the tail's own axes, at every joint: each strand's place beside the passed tail, the way out from the heart strand, and its links at rest
  const place = all.map(s => s.points.map((p): V3 => [p[0] * S, 0, p[2] * S])), side = kids.map((_, s) => place[s + 1].map((p, i) => unit(sub(p, place[0][i]))));
  const link = kids.map(s => s.points.slice(1).map((p, i) => mul(sub(p, s.points[i]), S))), size = link.map(a => a.map(len)), way = link.map(a => a.map(unit));
  const pairs: [number, number][] = []; for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) pairs.push([a, b]);
  const apart = pairs.map(([a, b]) => place[a].map((p, i) => { const d = sub(place[b][i], p); return { n: unit(d), d: len(d), near: Math.min(RULES.press * len(d), RULES.touch * S * (all[a].radius[i] + all[b].radius[i])) }; }));
  const still = () => kids.map(() => Array.from({ length: J + 1 }, (): V3 => [0, 0, 0])), e = still(), v = still(), past: Q4[][] = [];
  let was: V3[][] = [], before: V3[][] = [], middle: V3 | null = null, open = 0, tick = -1;
  /** The passed tail's joints from its 20 link turns, and the turn each joint's cross-section takes: half way between the links that meet there.
   *  The passed tail can fold almost square at the cap, so the first cross-sections ease round that fold instead of taking it in one go. */
  const spine = (cap: V3, O: Q4[], root: Q4) => { const P = [cap], T = [root]; for (let i = 0; i < J; i++) { P.push(add(P[i], qrot(O[i], [0, SEG, 0]))); const t = i < J - 1 ? qmix(O[i], O[i + 1], .5) : O[i]; T.push(i < RULES.fold.length ? qmix(root, t, RULES.fold[i]) : t); } return { P, T }; };
  const beside = (c: { P: V3[]; T: Q4[] }, s: number) => c.P.map((p, i) => add(p, qrot(c.T[i], place[s][i])));

  return {
    names: kids.map(s => s.joints),
    /** One tick. Returns each strand's 20 local joint turns and how much each link is drawn out or in, plus what the checks read: the strands' points, how far the fan is open and the tail's speed. */
    step(pose: TailPose) {
      tick++; const root = qmul(pose.q, rest.root.rotation), cap = add(pose.p, qrot(pose.q, mouth)), O: Q4[] = []; let w = root; for (let i = 0; i < J; i++) { w = qmul(w, pose.yarn[i] as Q4); O.push(w); }
      past.unshift(O); if (past.length > 12) past.pop();
      const back = (i: number, d: number): Q4 => { const k = Math.min(Math.floor(d), past.length - 1), a = past[k][i], b = past[Math.min(k + 1, past.length - 1)][i]; return qmix(a, b, d - Math.floor(d)); };
      const tail = spine(cap, O, root), core = beside(tail, 0), at = tail.P[RULES.fan.joint], speed = middle ? len(sub(at, middle)) / DT : 0; middle = at;
      const want = ease(RULES.fan.slow, RULES.fan.fast, speed); open += (want - open) * (1 - Math.exp(-1 / (want > open ? RULES.fan.open : RULES.fan.close)));
      const t = tick * DT, home = kids.map((_, s) => beside(tail, s + 1));
      const X = home.map((H, s) => {
        const f = FEEL[s], late = beside(spine(cap, O.map((_, i) => back(i, f.delay * g[i + 1])), root), s + 1), [A, T1, T2, start] = f.breeze;
        for (let i = 1; i <= J; i++) {
          const sway = A * g[i] ** 1.4, ph = start - i * .16, breeze = qrot(tail.T[i], [sway * Math.sin(2 * Math.PI * t / T1 + ph), 0, sway * .75 * Math.sin(2 * Math.PI * t / T2 + 1.9 * ph)]);
          const goal = add(add(hold(sub(late[i], H[i]), RULES.lagReach * g[i] + 1e-6), breeze), qrot(tail.T[i], side[s][i]), RULES.fan.reach * open * g[i] ** 1.25);
          if (tick === 0) { e[s][i] = goal; continue; }
          const a: V3 = tick < 2 ? [0, 0, 0] : mul(add(add(H[i], was[s][i], -2), before[s][i]), 1 / (DT * DT)), k = 2 * Math.PI * (f.stiff[0] + (f.stiff[1] - f.stiff[0]) * g[i]), h = DT / RULES.steps;
          for (let n = 0; n < RULES.steps; n++) { const pull = add(add(mul(sub(goal, e[s][i]), k * k), v[s][i], -2 * f.damp * k), a, -f.swing); v[s][i] = add(v[s][i], pull, h); e[s][i] = add(e[s][i], v[s][i], h); }
        }
        return H.map((h, i) => i ? add(h, hold(e[s][i], RULES.reach * g[i] + 1e-6)) : h);
      });
      before = was.length ? was : home; was = home;
      // strands press on each other, on the heart strand and on the head, and never go through: each pair keeps to its own side of a plane that rides on the passed tail
      for (let n = 0; n < RULES.passes; n++) for (let i = 1; i <= J; i++) {
        for (let k = 0; k < pairs.length; k++) { const [a, b] = pairs[k], { n: dir, d, near } = apart[k][i], N = qrot(tail.T[i], dir), A = a ? X[a - 1][i] : core[i], B = X[b - 1][i], AB = sub(B, A), out = dot(AB, N), across = dot(AB, AB) - out * out, push = press(Math.max(d * RULES.side, Math.sqrt(Math.max(0, near * near - across))) - out, RULES.soft); if (!push) continue; if (a) { X[a - 1][i] = add(A, N, -push / 2); X[b - 1][i] = add(B, N, push / 2); } else X[b - 1][i] = add(B, N, push); }
        for (let s = 0; s < X.length; s++) { const d = sub(X[s][i], pose.bead), far = len(d), push = press(pose.beadRadius + kids[s].radius[i] * S * .8 - far, RULES.soft); if (push) X[s][i] = add(X[s][i], d, push / far); }
        if (i > 1 && n < RULES.passes - 2) for (let s = 0; s < X.length; s++) { const k = i - 1, off = (j: number) => sub(X[s][j], home[s][j]); X[s][k] = add(X[s][k], sub(mul(add(off(k - 1), off(k + 1)), .5), off(k)), RULES.even); }
      }
      // yarn hardly stretches: each strand slides along its own path toward its own length, so in a bend the inner ends run out past the outer ones
      const P = X.map((Q, s) => { const far = [0]; for (let i = 0; i < J; i++) far.push(far[i] + len(sub(Q[i + 1], Q[i]))); const out: V3[] = [Q[0]]; let own = 0, k = 0;
        for (let i = 1; i <= J; i++) { own += size[s][i - 1]; const want = far[i] + (own - far[i]) * RULES.slide; while (k < J - 1 && far[k + 1] < want) k++; out.push(add(Q[k], sub(Q[k + 1], Q[k]), (want - far[k]) / (far[k + 1] - far[k]))); } return out; });
      // the last word on where yarn may be: a point that has to give way takes the rest of its strand along
      if (pose.clear) P.forEach((Q, s) => { let by: V3 = [0, 0, 0]; for (let i = 2; i <= J; i++) { const [x, y, z] = pose.clear!(add(Q[i], by, .85), kids[s].radius[i] * S), at: V3 = [x, y, z]; by = sub(at, Q[i]); Q[i] = at; } });
      const stretch = P.map((Q, s) => size[s].map((n, i) => len(sub(Q[i + 1], Q[i])) / n));
      const turns = P.map((Q, s) => { let W = root; return size[s].map((_, i) => { const N = qnorm(qmul(turnTo(qrot(W, way[s][i]), unit(sub(Q[i + 1], Q[i]))), W)), local = qnorm(qmul(qinv(W), N)); W = N; return local; }); });
      return { turns, stretch, points: P, heart: core, home, open, speed };
    },
  };
}
