"""Makes kit/routes/ for the M1 roost piece and checks every camera, walk, path and spot in it on the assembled piece.

kit/m1-roost.yaml has the lead turn each capture route "into exact camera and walking samples from the ground asset,
with the moments of its stills (kit/routes/)" before the builds start (capture_routes.recording, kit_contents), and
kit/m1-scoring.yaml adds the movement measure's spots and solids (feel.measures.list[G14-movement], spots_and_solids,
BOC-99), K04's tap spots (G14's spots by touch), K14's ten pointing spots, K20's four close views and K26's jump
points. kit/harness/DESIGN.md section 3 has the formats, and `m1 kit-data --check` checks them.

Written into kit/routes/ (with --write):
  R1-vista.json ... R10-bakery.json  the capture routes R1 to R7, R9 and R10-bakery
  bot.json                           the bot's 12 paths, K26's 20 + 20 jump points and K14's 10 spots
  g14.json                           the movement measure's spots (each input's verbs, the bot's paths) and solids (walks)
  k20-close.json                     K20's four fixed close views at the edge and the islet, as a route file
  README.md                          what each file holds and how it was made and checked

Everything is made from the exported .glb files the teams get (assemble.py's Piece: the ground, the islet, the far
islands and every prop at its place node, the bakery with its door open), in glTF's axes (metres, +Y up). Positions
of the player are its feet on the surface. Cameras are sampled 60 times a second (test_hook.functions[camera.play]),
with the vertical field of view in degrees. Every file carries the SHA-256 of the ground's plain copy in kit/assets
(manifest.json), whose named nodes must match the ground the routes were made on.

The checks: every puppet walk and bot path keeps the player's capsule (0.28 m round, 1.25 m tall) clear of every
collision shape, on ground, with no step over 0.3 m; bot paths are checked along the line the bot really takes (it
turns for the next point 0.6 m early); every camera sample stays at least 0.3 m from every surface and outside every
solid; each still holds what it is meant to show; K14's and R5's goals hold whatever the long-grass Gearlings' 2 m
wander does; K26's points run off a ledge with clear ground below; each G14 solid's walks meet that solid first.

From aetherwild/:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/routes/make_routes.py -- [--write] [--render DIR] [--scale 0.5]
Without --write it checks and reports only. --render DIR renders the routes' stills with stand-ins for the bodies, and
top-down maps of every path, into DIR (for the lead's own look; the grass is the builds' and isn't drawn).
"""
import hashlib
import heapq
import json
import math
import os
import sys
import tempfile
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD_DIR = os.path.normpath(os.path.join(HERE, "..", "world"))
if WORLD_DIR not in sys.path:
    sys.path.insert(0, WORLD_DIR)
import assemble as A  # noqa: E402
import glbio  # noqa: E402
import render_world as RW  # noqa: E402

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

REPO = A.REPO
OUT = os.path.join(REPO, "kit", "routes")
ASSETS = os.path.join(REPO, "kit", "assets")
T0 = time.time()

# kit/m1-roost.yaml and kit/harness/ numbers the routes depend on
HZ = 60                          # test_hook.functions[camera.play]: samples 60 a second
WIN_W, WIN_H = 1600, 900         # measurement.window, CSS px; crops are in these
ASPECT = WIN_W / WIN_H
STILLS = 12                      # capture_routes.recording
PLAYER_R, PLAYER_H = 0.28, 1.25  # the bakery report's 0.56 m capsule; the Skywright 1.25 m tall, as built
SPHERES = (0.6, 0.8, 0.97)       # the capsule's sample spheres above the feet (radius PLAYER_R), all above a 0.3 m step
STEP_M = 0.31                    # player.movement step_up_m 0.3, and 1 cm for the meshes' own rounding
TOP = 2.2                        # rays for the ground's height start here: under the door frames (2.3) and eaves (2.9)
ROOF_TOP = 4.2
REACH_M, SIDE_M = 0.6, 2.0       # the bot counts a point reached within 0.6 m, or once past it (geom.ts reachedPoint)
WANDER_M = 2.0                   # the long-grass Gearlings' wander (BOC-30)
PUPPET_TOL_M = 0.2               # test_hook.functions[puppet.walk]
CAM_CLEAR_M = 0.3
SETUP_BACK_M, SETUP_GAP_M, SETUP_TASSEL_M = 1.5, 1.0, 1.5   # test_hook.setups.every_setup_but_start
R6_R1_MS, R6_R2_MS, R9_LAST_MS = 12000, 13000, 15000
JUMP_SPOTS = 20                  # g10_jumps: 20 each way (K26)
NEED = 0.12                      # paths keep the capsule at least this far from every solid (metres)
ROOF_Y = 3.6109                  # roof.corner.1 to .4
MAX_SLOPE_NY = math.cos(math.radians(34.0))   # player.movement: slopes to 35 degrees (a degree kept in hand)
FOOT_M = 0.12                    # the foot's support: the ground within this of the capsule's centre line
FOOT_DROP = PLAYER_R - math.sqrt(PLAYER_R ** 2 - FOOT_M ** 2)   # how far the capsule's round bottom rises there
FOOT_RING = [(FOOT_M * math.cos(k * math.pi / 4), FOOT_M * math.sin(k * math.pi / 4)) for k in range(8)]
BOT_NEED = 0.3                   # bot paths keep this clear (the bot turns 0.6 m early and cuts corners)
PUPPET_NEED = 0.25               # puppet walks: the build keeps the player within 0.2 m of them
DENSE_M = 0.4                    # bot paths get a point at least every this many metres, so the bot follows curves
# surfaces the player walks on, left out of the capsule's clearance test (their steps are the step test's)
WALKABLE = {"haven-ground.collision", "dock.deck.collision", "dock.stair.1.collision", "dock.stair.2.collision",
            "dock.stair.3.collision", "bakery.floor.collision", "bakery.door_step.collision",
            "bakery.door_threshold.collision", "bakery.yard.collision", "bakery.roof_part.collision"}

PROBLEMS, WARNINGS, NOTES = [], [], []


def log(msg):
    print(f"[routes {time.time() - T0:6.1f}s] {msg}", flush=True)


def problem(where, what):
    PROBLEMS.append(f"{where}: {what}")
    log(f"PROBLEM {where}: {what}")


def warn(where, what):
    WARNINGS.append(f"{where}: {what}")
    log(f"warning {where}: {what}")


def rnd(x, n=4):
    y = round(float(x), n)
    return 0.0 if y == 0 else y


def V3(p):
    return [rnd(p[0]), rnd(p[1]), rnd(p[2])]


def unit(a):
    a = np.asarray(a, np.float64)
    n = float(np.linalg.norm(a))
    return a / n if n > 1e-12 else a * 0.0


def dxz(a, b):
    return math.hypot(float(a[0]) - float(b[0]), float(a[2]) - float(b[2]))


def smooth(s):
    s = min(1.0, max(0.0, s))
    return s * s * (3 - 2 * s)


def seg_seg(p1, q1, p2, q2):
    """The closest distance between segments p1-q1 and p2-q2."""
    d1, d2, r = q1 - p1, q2 - p2, p1 - p2
    a, e, f = float(d1 @ d1), float(d2 @ d2), float(d2 @ r)
    if a <= 1e-12 and e <= 1e-12:
        return float(np.linalg.norm(r))
    if a <= 1e-12:
        s, t = 0.0, min(1.0, max(0.0, f / e))
    else:
        c = float(d1 @ r)
        if e <= 1e-12:
            s, t = min(1.0, max(0.0, -c / a)), 0.0
        else:
            b = float(d1 @ d2)
            den = a * e - b * b
            s = min(1.0, max(0.0, (b * f - c * e) / den)) if den > 1e-12 else 0.0
            t = (b * s + f) / e
            if t < 0.0:
                s, t = min(1.0, max(0.0, -c / a)), 0.0
            elif t > 1.0:
                s, t = min(1.0, max(0.0, (b - c) / a)), 1.0
    return float(np.linalg.norm((p1 + d1 * s) - (p2 + d2 * t)))


# ------------------------------------------------------------------------------------------------------------
# The piece
# ------------------------------------------------------------------------------------------------------------

class World:
    def __init__(self):
        S = self.S = A.Piece()
        g = S.g
        self.anchor = {n: g.p(n) for n in g.names if n and n.startswith(("anchor.", "place."))}
        self.props = [i for k, i in S.props.items() if k != "bakery"] + [S.bakery_open]
        col, obst = [], []
        for inst in [g] + self.props:
            for nm, P, T, _ in inst.parts("collision"):
                col.append(((inst.label, nm), P, T))
                if nm not in WALKABLE:
                    obst.append(((inst.label, nm), P, T))
        self.col_parts = {o: (P, T) for o, P, T in col}
        self.col = A.Solid(col)          # every collision shape the player meets (the door open)
        self.obst = A.Solid(obst)        # the same without the surfaces walked on, whose steps the step checks cover
        self.obst_without = {k: A.Solid([o for o in obst if o[0][0] != k]) for k in ("barrel", "trellis")}
        vis = []
        for inst in [g, S.islet, S.far] + self.props:
            for nm, P, T, _ in inst.parts("visible"):
                vis.append(((inst.label, nm), P, T))
        self.vis = A.Solid(vis)
        self.edge = np.asarray(g.extras()["m1_edge_points"], np.float64)
        self.gearling_at = {gid: inst.W[:3, 3].copy() for gid, inst in S.gearlings.items()}
        self.perch = [S.props["roost-frame"].p(f"perch-spot.{k:02d}") for k in range(1, 11)]
        self.chalk = self.anc("chalk_board")
        self.isl_top = self.vis_top(*self.anchor["anchor.islet"][[0, 2]], 0.0)
        log(f"the piece: collision {self.col.triangles} triangles, drawn {self.vis.triangles}; islet top {self.isl_top:.3f}")

    def anc(self, name):
        return self.anchor[name if name.startswith(("anchor.", "place.")) else "anchor." + name].copy()

    def surf4(self, x, z, top=TOP):
        """(height, owner, kind, normal's y) of the first collision surface straight down from (x, top, z): kind
        'ground', 'steep' (the ground's own surface steeper than player.movement's 35 degrees), 'void' (nothing
        below) or 'solid' (the ray starts inside a collision shape and meets it from behind)."""
        h = self.col.hit((x, top, z), A.DOWN, dist=top + 12.0)
        if h is None:
            return None, None, "void", 0.0
        loc, n, own, _ = h
        if n[1] < 0.0:
            return None, own, "solid", float(n[1])
        if own[1] == "haven-ground.collision" and n[1] < MAX_SLOPE_NY:
            return float(loc[1]), own, "steep", float(n[1])
        return float(loc[1]), own, "ground", float(n[1])

    def surface(self, x, z, top=TOP):
        """surf4's (height, owner, kind) for the player's foot: where the ray straight down meets the ground, the
        height the bottom of the capsule rests at, the highest support under it (a sphere of the capsule's radius
        touching the ground within FOOT_M of the centre), so it bridges the thin gaps between the dock's stair
        treads as a capsule does."""
        y, own, kind, _ = self.surf4(x, z, top)
        if kind != "ground":
            return y, own, kind
        for dx, dz in FOOT_RING:
            y2, own2, kind2, _ = self.surf4(x + dx, z + dz, top)
            if kind2 == "ground" and y2 - FOOT_DROP > y:
                y, own = y2 - FOOT_DROP, own2
        return y, own, kind

    def y(self, x, z, top=TOP):
        return self.surface(x, z, top)[0]

    def feet(self, x, z, top=TOP):
        y = self.y(x, z, top)
        if y is None:
            problem("feet", f"no ground at ({x:.2f}, {z:.2f})")
            y = 0.0
        return np.array([x, y, z], np.float64)

    def vis_top(self, x, z, y0):
        h = self.vis.hit((x, y0 + 30.0, z), A.DOWN, dist=200.0)
        return float(h[0][1]) if h else None

    def clear(self, x, y, z, cap=1.0, skip=None):
        """How far the capsule standing with its feet at (x, y, z) is from the nearest solid (negative: into one),
        and which solid; skip 'barrel' leaves out the barrel (after it is pushed over), 'trellis' the trellis."""
        best, who = cap, None
        solid = self.obst_without[skip] if skip else self.obst
        for hgt in SPHERES:
            r = solid.near((x, y + hgt, z), cap)
            if r is not None and r[2] < best:
                best, who = r[2], r[1]
        return best - PLAYER_R, who

    def inside(self, p, solid):
        h = solid.hit(p, A.UP, dist=80.0)
        return h is not None and h[1][1] > 0.0

    def edge_near(self, x, z):
        d = np.hypot(self.edge[:, 0] - x, self.edge[:, 2] - z)
        return self.edge[int(np.argmin(d))].copy()


def check_walk(W, pts, where, need, top=TOP, step=0.05, quiet=False, skip=None):
    """Walks the capsule along the polyline pts (V3s or (x, z)): the least clearance and where, the largest step up
    and down, and any place with no ground or inside a solid. Reports a problem when the clearance is under need."""
    P = [np.array([p[0], p[2]] if len(p) == 3 else p, np.float64) for p in pts]
    worst, at, who, up, down, bad = 9.0, None, None, 0.0, 0.0, None
    py = None
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]
        n = max(1, int(math.ceil(np.linalg.norm(b - a) / step)))
        for s in range(0 if i == 0 else 1, n + 1):
            x, z = a + (b - a) * (s / n)
            y, own, kind = W.surface(x, z, top)
            if kind != "ground":
                bad = bad or (f"{kind} at ({x:.2f}, {z:.2f})" + (f" {own[1]}" if own else ""))
                continue
            if py is not None:
                up, down = max(up, y - py), max(down, py - y)
            py = y
            c, w = W.clear(x, y, z, cap=max(1.0, need + 0.5), skip=skip)
            if c < worst:
                worst, at, who = c, (x, z), w
    res = {"min_clear": round(worst, 3), "at": None if at is None else [round(at[0], 2), round(at[1], 2)],
           "by": who[1] if who else None, "step_up": round(up, 3), "step_down": round(down, 3), "bad": bad}
    if not quiet:
        if bad:
            problem(where, f"leaves the ground: {bad}")
        if up > STEP_M:
            problem(where, f"a step up of {up:.3f} m")
        if worst < need:
            problem(where, f"comes within {worst:.3f} m of {who[1] if who else '?'} at {res['at']} (needs {need})")
    return res


# ------------------------------------------------------------------------------------------------------------
# The walkable ground as a grid, and paths on it
# ------------------------------------------------------------------------------------------------------------

MOVES = [(1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
         (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2))]


class Grid:
    def __init__(self, W, box, cell=0.2, top=TOP, blocks=()):
        x0, x1, z0, z1 = box
        self.W, self.x0, self.z0, self.c = W, x0, z0, cell
        self.nx = int(round((x1 - x0) / cell)) + 1
        self.nz = int(round((z1 - z0) / cell)) + 1
        n = self.nx * self.nz
        self.y = [None] * n
        self.cl = [-9.0] * n
        void = []
        for i in range(self.nx):
            x = x0 + i * cell
            for k in range(self.nz):
                z = z0 + k * cell
                j = i * self.nz + k
                y, _, kind = W.surface(x, z, top)
                if kind == "void" or (y is not None and y < -5.0):
                    void.append(j)
                    continue
                if kind != "ground":
                    continue
                self.y[j] = y
                c, _ = W.clear(x, y, z, cap=1.0)
                for bx, bz, br in blocks:
                    c = min(c, math.hypot(x - bx, z - bz) - br - PLAYER_R)
                self.cl[j] = c
        self.rim = self._distance_from(void, 4.0)
        self.pen = [0.0] * n
        for j in range(n):
            if self.y[j] is not None:
                p = 1.5 * max(0.0, 0.45 - (self.cl[j] - NEED)) / 0.45
                if self.rim[j] < 1.5:
                    p += 2.5
                self.pen[j] = p
        log(f"grid {self.nx} x {self.nz} at {cell} m: {sum(1 for v in self.y if v is not None)} cells with ground")

    def xz(self, j):
        i, k = divmod(j, self.nz)
        return (self.x0 + i * self.c, self.z0 + k * self.c)

    def cell(self, x, z):
        i = int(round((x - self.x0) / self.c))
        k = int(round((z - self.z0) / self.c))
        if 0 <= i < self.nx and 0 <= k < self.nz:
            return i * self.nz + k
        return None

    def ok(self, j, need):
        return j is not None and self.y[j] is not None and self.cl[j] >= need

    def _distance_from(self, src, cap):
        d = [cap] * (self.nx * self.nz)
        heap = []
        for j in src:
            d[j] = 0.0
            heap.append((0.0, j))
        heapq.heapify(heap)
        while heap:
            g, j = heapq.heappop(heap)
            if g > d[j]:
                continue
            i, k = divmod(j, self.nz)
            for di, dk, L in MOVES:
                ii, kk = i + di, k + dk
                if 0 <= ii < self.nx and 0 <= kk < self.nz:
                    nj = ii * self.nz + kk
                    ng = g + L * self.c
                    if ng < d[nj] and ng < cap:
                        d[nj] = ng
                        heapq.heappush(heap, (ng, nj))
        return d

    def snap(self, x, z, need, reach=2.5):
        """The cells from (x, z)'s own cell to the nearest cell that keeps need clear, through cells the capsule fits
        in, so the way out of a tight spot never crosses a wall; None if there is none within reach."""
        j0 = self.cell(x, z)
        if j0 is None or self.y[j0] is None or self.cl[j0] < 0.0:
            best, j0 = 9.0, None
            i0, k0 = int(round((x - self.x0) / self.c)), int(round((z - self.z0) / self.c))
            for i in range(i0 - 2, i0 + 3):
                for k in range(k0 - 2, k0 + 3):
                    if 0 <= i < self.nx and 0 <= k < self.nz:
                        j = i * self.nz + k
                        if self.y[j] is not None and self.cl[j] >= 0.0:
                            cx, cz = self.xz(j)
                            d = math.hypot(cx - x, cz - z)
                            if d < best:
                                best, j0 = d, j
            if j0 is None:
                return None
        dist, par, heap = {j0: 0.0}, {j0: -1}, [(0.0, j0)]
        while heap:
            g, j = heapq.heappop(heap)
            if g > dist[j]:
                continue
            if self.ok(j, need):
                return self.cells_to(par, j)
            if g > reach:
                break
            i, k = divmod(j, self.nz)
            for di_, dk, L in MOVES:
                ii, kk = i + di_, k + dk
                if not (0 <= ii < self.nx and 0 <= kk < self.nz):
                    continue
                nj = ii * self.nz + kk
                if self.y[nj] is None or self.cl[nj] < 0.0 or abs(self.y[nj] - self.y[j]) > STEP_M:
                    continue
                ng = g + L * self.c
                if ng < dist.get(nj, 1e18):
                    dist[nj], par[nj] = ng, j
                    heapq.heappush(heap, (ng, nj))
        return None

    def search(self, a, b=None, need=NEED):
        """A* from a to b, or (b None) Dijkstra from a over all the ground it reaches: (cost, parent). The ways from
        a and b to the cells that keep need clear are left in self.snaps."""
        sa = self.snap(a[0], a[1], need)
        sb = self.snap(b[0], b[1], need) if b is not None else None
        self.snaps = (sa, sb)
        si = sa[-1] if sa else None
        di = sb[-1] if sb else None
        if si is None or (b is not None and di is None):
            return None, None, si, di
        nz = self.nz
        bx, bz = (b[0], b[1]) if b is not None else (0.0, 0.0)
        dist = {si: 0.0}
        par = {si: -1}
        done = set()
        heap = [(0.0, 0.0, si)]
        while heap:
            f, g, j = heapq.heappop(heap)
            if j in done:
                continue
            done.add(j)
            if j == di:
                break
            i, k = divmod(j, nz)
            yj = self.y[j]
            for di_, dk, L in MOVES:
                ii, kk = i + di_, k + dk
                if not (0 <= ii < self.nx and 0 <= kk < nz):
                    continue
                nj = ii * nz + kk
                if nj in done:
                    continue
                yn = self.y[nj]
                if yn is None or self.cl[nj] < need or abs(yn - yj) > STEP_M:
                    continue
                if di_ and dk:
                    a1, b1 = (i + di_) * nz + k, i * nz + kk
                    if not (self.ok(a1, need) and self.ok(b1, need)):
                        continue
                ng = g + L * self.c * (1.0 + 0.5 * (self.pen[j] + self.pen[nj]))
                if ng < dist.get(nj, 1e18):
                    dist[nj] = ng
                    par[nj] = j
                    hh = 0.0
                    if b is not None:
                        cx, cz = self.x0 + ii * self.c, self.z0 + kk * self.c
                        hh = math.hypot(cx - bx, cz - bz)
                    heapq.heappush(heap, (ng + hh, ng, nj))
        return dist, par, si, di

    def cells_to(self, par, j):
        out = []
        while j is not None and j != -1:
            out.append(j)
            j = par.get(j)
        return out[::-1]

    def seg_ok(self, a, b, need, rim_floor):
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(d / 0.05))
        py = None
        for s in range(n + 1):
            t = s / n
            j = self.cell(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            if not self.ok(j, need) or self.rim[j] < rim_floor - 1e-9:
                return False
            if py is not None and abs(self.y[j] - py) > STEP_M:
                return False
            py = self.y[j]
        return True

    def pull(self, pts, need):
        """Fewer points: from each kept point, the farthest later one it reaches in a straight, clear line."""
        if len(pts) <= 2:
            return list(range(len(pts)))
        keep = [0]
        i = 0
        last = len(pts) - 1
        while i < last:
            rf = min(1.5, self.rim[self.cell(*pts[i])])
            def good(j):
                return self.seg_ok(pts[i], pts[j], need, min(rf, self.rim[self.cell(*pts[j])], 1.5))
            j, step = i + 1, 1
            while j + step <= last and good(j + step):
                j += step
                step *= 2
            lo, hi = j, min(last, j + step)
            while hi - lo > 1:
                mid = (lo + hi) // 2
                if good(mid):
                    lo = mid
                else:
                    hi = mid
            j = hi if (hi > lo and good(hi)) else lo
            keep.append(j)
            i = j
        return keep

    def path(self, a, b, need=NEED, where="path"):
        """A straight-as-possible walkable polyline (x, z) from a to b keeping need clear (the grid's cells keep a
        little more, for the exact check between them), checked exactly; a lower need only where no way keeps it."""
        for nd in [need] + [n for n in (0.2, NEED) if n < need - 1e-9]:
            dist, par, si, di = self.search(a, b, nd + 0.06)
            if dist is not None and di in par:
                break
        else:
            problem(where, f"no walkable way from {a} to {b}")
            return [tuple(a), tuple(b)]
        if nd < need - 1e-9:
            NOTES.append(f"{where}: {a} to {b} keeps {nd} m clear, not {need}")
        sa, sb = self.snaps
        cells = sa + self.cells_to(par, di)[1:] + list(reversed(sb))[1:]
        pts = [tuple(a)] + [self.xz(j) for j in cells[1:-1]] + [tuple(b)]
        # each point's own room: a segment keeps nd, or as much as its tighter end has (the ways out of tight spots)
        room = []
        for k, p in enumerate(pts):
            if 0 < k < len(pts) - 1:
                room.append(self.cl[cells[k]])
            else:
                y, _, kind = self.W.surface(p[0], p[1])
                room.append(self.W.clear(p[0], y, p[1])[0] if kind == "ground" else 0.0)
        keep = self.pull(pts, nd + 0.06)
        stuck = set()
        for _ in range(400):
            poly = [pts[k] for k in keep]
            bad = None
            for q in range(len(keep) - 1):
                if (keep[q], keep[q + 1]) in stuck:
                    continue
                want = min(nd, room[keep[q]] - 0.02, room[keep[q + 1]] - 0.02)
                r = check_walk(self.W, [poly[q], poly[q + 1]], where, want, quiet=True)
                if r["min_clear"] < want or r["bad"] or r["step_up"] > STEP_M or r["step_down"] > STEP_M:
                    if keep[q + 1] - keep[q] < 2:
                        stuck.add((keep[q], keep[q + 1]))
                        continue
                    bad = q
                    break
            if bad is None:
                break
            keep.insert(bad + 1, (keep[bad] + keep[bad + 1]) // 2)
        return [pts[k] for k in keep]


# Openings every path through them goes straight across: (outer side, inner side)
PORTALS = {
    "door": ((-22.0, 0.0), (-24.8, 0.0)),      # the bakery's door: the yard side, the room side
    "gate": ((-16.0, 0.0), (-18.4, 0.0)),      # the yard's gate gap: outside, the yard side
    "stairs": ((23.3, 13.0), (25.15, 13.0)),   # the dock's stairs: the pad, the deck
}


def zone(x, z):
    if -32.0 < x < -23.6 and -3.5 < z < 2.1:
        return "room"
    if -23.25 <= x <= -17.0 and -3.85 <= z <= 2.45:
        return "yard"
    if x > 24.85 and 11.9 <= z <= 14.2:
        return "deck"
    return "out"


CHAIN = ["room", "yard", "out", "deck"]
LINK = {("room", "yard"): ("door", 1, 0), ("yard", "room"): ("door", 0, 1),
        ("yard", "out"): ("gate", 1, 0), ("out", "yard"): ("gate", 0, 1),
        ("out", "deck"): ("stairs", 0, 1), ("deck", "out"): ("stairs", 1, 0)}


def plan(G, a, b, where, need=NEED):
    """A walkable polyline of (x, z) from a to b, straight across the door, the gate and the stairs on the way."""
    za, zb = zone(*a), zone(*b)
    ia, ib = CHAIN.index(za), CHAIN.index(zb)
    stops = [tuple(a)]
    fixed = []
    step = 1 if ib > ia else -1
    for q in range(ia, ib, step):
        name, i_from, i_to = LINK[(CHAIN[q], CHAIN[q + step])]
        pa, pb = PORTALS[name][i_from], PORTALS[name][i_to]
        stops += [pa, pb]
        fixed.append(len(stops) - 2)
    stops.append(tuple(b))
    out = [stops[0]]
    for q in range(len(stops) - 1):
        s, e = stops[q], stops[q + 1]
        if math.hypot(e[0] - s[0], e[1] - s[1]) < 1e-6:
            continue
        leg = [s, e] if q in fixed else G.path(s, e, need, where)
        out += leg[1:]
    clean = [out[0]]
    for p in out[1:]:
        if math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 0.05:
            clean.append(p)
    return clean


def lift(W, pts, top=TOP):
    return [W.feet(p[0], p[1], top) for p in pts]


def densify(pts, most=DENSE_M):
    """The same polyline with a point at least every most metres, so a bot that turns early still follows it."""
    out = [tuple(pts[0])]
    for p, q in zip(pts[:-1], pts[1:]):
        n = max(1, int(math.ceil(math.hypot(q[0] - p[0], q[1] - p[1]) / most)))
        for k in range(1, n + 1):
            out.append((p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n))
    return out


def bot_way(G, a, b, where, need=BOT_NEED):
    """A bot path's points (x, z) from a to b: planned keeping need clear, then made dense."""
    return densify(plan(G, a, b, where, need))


def bot_line(start, pts, step=0.04, from_nearest=False):
    """The line the bot takes along pts from start: it heads for each point and turns for the next once within 0.6 m
    of it or past it (geom.ts reachedPoint); with from_nearest, it starts at the point after the nearest one when
    that is within 1.2 m (bot.ts walk, fromNearest)."""
    p = np.array([start[0], start[-1]], np.float64)
    P = [np.array([q[0], q[-1]], np.float64) for q in pts]
    line = [p.copy()]
    first = 0
    if from_nearest:
        dd = [float(np.linalg.norm(q - p)) for q in P]
        first = int(np.argmin(dd))
        if first < len(P) - 1 and dd[first] <= 2 * REACH_M:
            first += 1
    for i, t in enumerate(P):
        if i < first:
            continue
        prev = P[i - 1] if i > 0 else None
        for _ in range(200000):
            d = t - p
            L = float(np.linalg.norm(d))
            if L <= REACH_M and i < len(P) - 1:
                break
            if prev is not None and i < len(P) - 1:
                seg = unit(t - prev)
                rel = p - t
                if rel @ seg >= 0 and abs(rel[0] * seg[1] - rel[1] * seg[0]) <= SIDE_M:
                    break
            if L < 1e-3:
                break
            p = p + d / L * min(step, L)
            line.append(p.copy())
    return [(q[0], q[1]) for q in line]


def check_bot(W, start, path, where, need=0.05, from_nearest=False, skip=None):
    if path["on"] != "ground":
        return None
    return check_walk(W, bot_line(start, path["points"], from_nearest=from_nearest), where + " (the bot's line)", need,
                      skip=skip)


# ------------------------------------------------------------------------------------------------------------
# Setups, puppet walks and cameras
# ------------------------------------------------------------------------------------------------------------

def yaw_dir(yaw_deg):
    a = math.radians(yaw_deg)
    return np.array([math.sin(a), 0.0, math.cos(a)])


def right_of(f):
    return np.array([-f[2], 0.0, f[0]])


def left_of(f):
    return -right_of(f)


def setups(W):
    """test_hook.setups: the player's feet and facing, who follows, and Tassel."""
    roost = W.anc("roost")

    def face(p, q):
        return unit([q[0] - p[0], 0.0, q[2] - p[2]])
    out = {}
    st = W.anc("player_start")
    out["start"] = dict(p=st, f=yaw_dir(180.0), followers=[])
    p = W.feet(0.0, 4.0)
    out["at-roost"] = dict(p=p, f=face(p, roost), followers=[])
    gn, gf = W.anc("grass_near"), W.anc("grass_far")
    out["grass-four-following"] = dict(p=gn, f=face(gn, gf), followers=[f"gearling.{k:02d}" for k in (7, 8, 9, 10)])
    out["all-following"] = dict(p=gf, f=face(gf, gn), followers=[f"gearling.{k:02d}" for k in range(4, 11)])
    p = W.feet(0.0, 6.0)
    out["seven-at-roost"] = dict(p=p, f=face(p, roost), followers=[f"gearling.{k:02d}" for k in range(4, 11)])
    es, ee = W.anc("edge_walk_start"), W.anc("edge_walk_end")
    out["edge-walk"] = dict(p=es, f=face(es, ee), followers=[])
    return out


class Walk:
    """Where puppet walks have the player at each time: legs [(at_ms, points, speed)], each from where the last one
    ended, along the points at the speed (3D lengths)."""

    def __init__(self, start, legs):
        self.start = np.asarray(start, np.float64)
        self.legs = []
        p = self.start
        for at_ms, pts, speed in legs:
            poly = [p] + [np.asarray(q, np.float64) for q in pts]
            seg = [float(np.linalg.norm(poly[i + 1] - poly[i])) for i in range(len(poly) - 1)]
            self.legs.append((at_ms, poly, seg, speed))
            p = poly[-1]

    def at(self, t):
        cur = self.start
        for at_ms, poly, seg, speed in self.legs:
            if t < at_ms:
                return cur.copy()
            d = (t - at_ms) / 1000.0 * speed
            for i, s in enumerate(seg):
                if d <= s:
                    return poly[i] + (poly[i + 1] - poly[i]) * (d / s if s > 1e-9 else 1.0)
                d -= s
            cur = poly[-1]
        return cur.copy()

    def end_ms(self):
        at_ms, poly, seg, speed = self.legs[-1]
        return at_ms + sum(seg) / speed * 1000.0

    def when(self, pred, t0=0.0, t1=None, step=10.0):
        t = t0
        t1 = self.end_ms() if t1 is None else t1
        while t <= t1:
            if pred(self.at(t)):
                return t
            t += step
        return None

    def heading(self, t, dt=250.0):
        for _ in range(60):
            d = self.at(t + dt) - self.at(t - dt)
            d[1] = 0.0
            if np.linalg.norm(d) > 1e-3:
                return unit(d)
            t -= 500.0
        return unit(self.legs[0][1][1] - self.legs[0][1][0])

    def trail(self, t, back_m):
        """The point back_m behind the player along the way it walked (before the walk: behind the start)."""
        pts = [self.at(tt) for tt in np.arange(0.0, t + 1e-6, 50.0)] if t > 0 else [self.at(0.0)]
        d = back_m
        for i in range(len(pts) - 1, 0, -1):
            s = float(np.linalg.norm(pts[i][[0, 2]] - pts[i - 1][[0, 2]]))
            if d <= s and s > 1e-9:
                return pts[i] + (pts[i - 1] - pts[i]) * (d / s)
            d -= s
        f = self.heading(0.0)
        return pts[0] - f * d


def hermite(p0, p1, m0, m1, s):
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1


def curve(ts, vals, t):
    """A Catmull-Rom curve through (ts, vals), at rest at both ends."""
    if t <= ts[0]:
        return vals[0].copy()
    if t >= ts[-1]:
        return vals[-1].copy()
    i = max(k for k in range(len(ts) - 1) if ts[k] <= t)
    h = ts[i + 1] - ts[i]
    s = (t - ts[i]) / h

    def tan(k):
        if k == 0 or k == len(ts) - 1:
            return vals[k] * 0.0
        return (vals[k + 1] - vals[k - 1]) / (ts[k + 1] - ts[k - 1])
    return hermite(vals[i], vals[i + 1], tan(i) * h, tan(i + 1) * h, s)


class Keyed:
    """A camera through keyframes (t_ms, position, target, vertical fov): its position, look direction and fov each on
    a Catmull-Rom curve through the keys."""

    def __init__(self, keys):
        self.ts = [float(k[0]) for k in keys]
        self.ps = [np.asarray(k[1], np.float64) for k in keys]
        dirs = [unit(np.asarray(k[2], np.float64) - np.asarray(k[1], np.float64)) for k in keys]
        yaw = np.unwrap([math.atan2(d[0], d[2]) for d in dirs])
        pitch = [math.asin(max(-1.0, min(1.0, d[1]))) for d in dirs]
        self.av = [np.array([yaw[i], pitch[i], float(keys[i][3])]) for i in range(len(keys))]

    def __call__(self, t):
        p = curve(self.ts, self.ps, t)
        a = curve(self.ts, self.av, t)
        d = np.array([math.cos(a[1]) * math.sin(a[0]), math.sin(a[1]), math.cos(a[1]) * math.cos(a[0])])
        return p, p + d * 10.0, float(a[2])


def samples(cam, t0, t1):
    out = []
    for k in range(int(math.ceil(t0 * HZ / 1000.0 - 1e-9)), int(math.floor(t1 * HZ / 1000.0 + 1e-9)) + 1):
        t = k * 1000.0 / HZ
        p, q, fov = cam(t)
        out.append({"t_ms": rnd(t, 3), "position": V3(p), "target": V3(q), "fov": rnd(fov, 2)})
    return out


def sample_at(samps, t):
    best = min(samps, key=lambda s: abs(s["t_ms"] - t))
    return np.array(best["position"]), np.array(best["target"]), best["fov"]


def project(pos, tgt, fov, p):
    f = unit(np.asarray(tgt) - np.asarray(pos))
    r = unit(np.cross(f, [0.0, 1.0, 0.0]))
    u = np.cross(r, f)
    d = np.asarray(p, np.float64) - np.asarray(pos)
    z = float(d @ f)
    if z <= 0.05:
        return None
    th = math.tan(math.radians(fov) / 2.0)
    return float(d @ r) / (z * th * ASPECT), float(d @ u) / (z * th), z


def to_css(nx, ny):
    return (nx + 1.0) / 2.0 * WIN_W, (1.0 - ny) / 2.0 * WIN_H


def in_frame(pos, tgt, fov, p, margin=0.92):
    pr = project(pos, tgt, fov, p)
    return pr is not None and abs(pr[0]) <= margin and abs(pr[1]) <= margin


def sees(W, pos, p, pad=0.3):
    d = np.asarray(p, np.float64) - np.asarray(pos, np.float64)
    L = float(np.linalg.norm(d))
    if L <= pad:
        return True
    return W.vis.hit(pos, d, dist=L - pad) is None


def why_not(W, pos, tgt, fov, p, margin=0.92, pad=0.3, own=None):
    """None when p is in frame and in clear view from the camera (or the view meets the node named own), else why not."""
    pr = project(pos, tgt, fov, p)
    if pr is None:
        return "behind the camera"
    if abs(pr[0]) > margin or abs(pr[1]) > margin:
        return f"out of frame at ({pr[0]:.2f}, {pr[1]:.2f})"
    d = np.asarray(p, np.float64) - np.asarray(pos, np.float64)
    L = float(np.linalg.norm(d))
    if L > pad:
        h = W.vis.hit(pos, d, dist=L - pad)
        if h is not None and not (own and h[2] and h[2][1].startswith(own)):
            return f"hidden by {h[2][1] if h[2] else '?'} {L - float(np.linalg.norm(np.asarray(h[0]) - pos)):.2f} m before it"
    return None


def rect_at(pos, tgt, fov, p, size):
    pr = project(pos, tgt, fov, p)
    if pr is None or abs(pr[0]) > 1.0 or abs(pr[1]) > 1.0:
        return None
    x, y = to_css(pr[0], pr[1])
    w, h = size
    x = min(max(0.0, x - w / 2), WIN_W - w)
    y = min(max(0.0, y - h / 2), WIN_H - h)
    return [rnd(x, 1), rnd(y, 1), w, h]


def check_cam(W, where, samps, clear_m=CAM_CLEAR_M):
    worst, wt, who = 9.0, None, None
    for s in samps:
        p = np.array(s["position"])
        for solid in (W.col, W.vis):
            r = solid.near(p, 3.0)
            if r is not None and r[2] < worst:
                worst, wt, who = r[2], s["t_ms"], r[1]
    for s in samps[::6] + samps[-1:]:
        p = np.array(s["position"])
        if W.inside(p, W.col) or W.inside(p, W.vis):
            problem(where, f"the camera is inside something at {s['t_ms']} ms ({s['position']})")
            break
    if worst < clear_m:
        problem(where, f"the camera comes within {worst:.2f} m of {who} at {wt} ms")
    return {"samples": len(samps), "nearest_m": round(worst, 3), "at_ms": wt, "by": who[1] if who else None}


def stills12(prefix, ms, n=STILLS, first=1):
    return [{"name": f"{prefix}-{i + first:02d}", "at_ms": int(round((i + 0.5) * ms / n))} for i in range(n)]


def part(setup, tier="top", ms=None, camera=None, walk=None, inputs=None, bot=None, stills=None, crops=None, moments=None):
    p = {"setup": setup, "tier": tier, "ms": ms, "camera": camera, "walk": walk or [], "inputs": inputs or [],
         "bot": bot, "stills": stills if stills is not None else [], "crops": crops or []}
    if moments is not None:
        p["moments"] = moments
    return p


def route(rid, parts, critic_stills=(), expected=None):
    return {"format": "m1-route/1", "route": rid, "ground_sha256": None, "parts": parts,
            "critic_stills": list(critic_stills), "expected": expected or {}}


def walk_json(legs):
    return [{"at_ms": int(at), "points": [V3(p) for p in pts], "speed": sp} for at, pts, sp in legs]


# ------------------------------------------------------------------------------------------------------------
# The capture routes
# ------------------------------------------------------------------------------------------------------------

def make_routes(W, G, SU):
    R, info = {}, {}

    # R1-vista: "starts about 3 m in front of the roost at eye height, rises and pulls back over the long grass to the
    # edge, then turns out over the cloud sea toward the far islands"
    r1 = Keyed([
        (0, (1.3, 1.35, 3.6), (1.25, 0.75, -0.3), 56),
        (2600, (1.25, 1.65, 3.75), (1.15, 0.72, -0.4), 55),
        (6000, (0.3, 4.3, -1.0), (0.0, 0.5, -8.5), 50),
        (9000, (0.0, 5.1, -7.5), (-0.3, 0.2, -17.5), 50),
        (12000, (0.0, 5.6, -16.0), (0.0, 0.0, -26.5), 50),
        (15000, (0.0, 6.2, -25.5), (0.0, -1.2, -37.5), 50),
        (17500, (0.0, 6.7, -32.0), (-2.0, 1.5, -90.0), 50),
        (20000, (0.0, 7.0, -35.0), (-25.0, 21.0, -600.0), 50),
    ])
    s1 = samples(r1, 0, 20000)
    st1 = stills12("r1", 20000)
    rim_back = W.edge_near(0.0, -40.0)
    crops1 = [{"name": "chalk-board", "still": "r1-01", "anchor": "anchor.chalk_board", "size": [480, 270]},
              {"name": "rafi", "still": "r1-01", "body": "rafi", "size": [360, 480]},
              {"name": "gearling-02", "still": "r1-02", "body": "gearling.02", "size": [300, 300]}]
    for name, still, p, size in (("long-grass", "r1-07", (-1.0, 0.1, -19.0), (480, 270)),
                                 ("edge", "r1-10", rim_back, (480, 270)),
                                 ("far-islands", "r1-12", W.anc("far.1"), (640, 360))):
        t = next(s["at_ms"] for s in st1 if s["name"] == still)
        rc = rect_at(*sample_at(s1, t), p, size)
        if rc is None:
            problem("R1-vista", f"crop {name} at {still}: its point isn't in the frame")
        else:
            crops1.append({"name": name, "still": still, "rect": rc})
    R["R1-vista"] = route("R1-vista", [part("at-roost", ms=20000, camera={"samples": s1, "auto": []}, stills=st1, crops=crops1)],
                          ["r1-01", "r1-04", "r1-08", "r1-12"])
    info["R1-vista"] = {"cam": s1, "walk": Walk(SU["at-roost"]["p"], [(0, [SU["at-roost"]["p"]], 1.0)]), "setup": "at-roost",
                        "frame": {(0, 2600): [W.perch[k] + [0, 0.15, 0] for k in range(10)] + [W.chalk, W.anc("rafi") + [0, 0.9, 0]],
                                  (9000, 11500): [np.array([0.0, 0.1, -20.0])],
                                  (15000, 16500): [rim_back],
                                  # an island's anchor is inside it: a ray that meets the island itself has seen it
                                  (19500, 20000): [(W.anc(f"far.{k}"), f"far.{k}") for k in (1, 2, 3)]}}

    # R2-grass-walk: "the player walks a curve through the long grass with the four Gearlings following"; "low and
    # close, tracking from the side, then from behind"
    su = SU["grass-four-following"]
    r2_pts = lift(W, [(-1.0, -15.0), (-3.4, -18.0), (-4.4, -21.4), (-2.6, -24.4), (0.8, -25.6), (4.2, -24.4), (5.8, -21.6)])
    r2_speed = 1.1
    w2 = Walk(su["p"], [(0, r2_pts, r2_speed)])
    check_walk(W, [su["p"]] + r2_pts, "R2-grass-walk walk", NEED + 0.1)

    def r2cam(t):
        ps = np.mean([w2.at(t + dt) for dt in np.linspace(-900, 900, 19)], axis=0)
        f = w2.heading(t, 400.0)
        side_p = ps + left_of(f) * 3.1
        side_p[1] = (W.y(side_p[0], side_p[2]) or 0.0) + 0.62
        side_t = ps - f * 1.1
        side_t[1] = (W.y(side_t[0], side_t[2]) or 0.0) + 0.32
        b = w2.trail(t, 5.6)
        fb = w2.heading(max(0.0, t - 5.6 / r2_speed * 1000.0), 400.0)
        back_p = b + left_of(fb) * 0.5
        back_p[1] = (W.y(back_p[0], back_p[2]) or 0.0) + 1.0
        back_t = ps + f * 0.8
        back_t[1] = (W.y(back_t[0], back_t[2]) or 0.0) + 0.3
        k = smooth((t - 10500.0) / 3000.0)
        return side_p * (1 - k) + back_p * k, side_t * (1 - k) + back_t * k, 46.0

    raw = [(k * 1000.0 / HZ,) + r2cam(k * 1000.0 / HZ) for k in range(0, 25 * HZ + 1)]

    def r2smooth(t):
        win = [x for x in raw if abs(x[0] - t) <= 300.0]
        return np.mean([x[1] for x in win], axis=0), np.mean([x[2] for x in win], axis=0), 46.0
    s2 = samples(r2smooth, 0, 25000)
    st2 = stills12("r2", 25000)
    crops2 = [{"name": f"gearling-{k:02d}", "still": "*", "body": f"gearling.{k:02d}", "size": [320, 320]} for k in (7, 8, 9, 10)]
    for name, still in (("trail", "r2-06"), ("trail-later", "r2-11")):
        t = next(s["at_ms"] for s in st2 if s["name"] == still)
        p = w2.trail(t, 1.2)
        rc = rect_at(*sample_at(s2, t), p, (480, 270))
        if rc is None:
            problem("R2-grass-walk", f"crop {name}: its point isn't in the frame")
        else:
            crops2.append({"name": name, "still": still, "rect": rc})
    walk2 = walk_json([(0, r2_pts, r2_speed)])
    R["R2-grass-walk"] = route("R2-grass-walk", [part("grass-four-following", ms=25000, camera={"samples": s2, "auto": []},
                                                      walk=walk2, stills=st2, crops=crops2)],
                               ["r2-02", "r2-05", "r2-08", "r2-11"])
    info["R2-grass-walk"] = {"cam": s2, "walk": w2, "setup": "grass-four-following", "player": (0, 25000)}
    log(f"R2's walk ends at {w2.end_ms():.0f} ms")

    # R3-homecoming: the player walks 4 m toward the roost; "a slow arc in front of the roost and the chalk board, which
    # holds its last framing until the route ends"
    su = SU["seven-at-roost"]
    r3_end = W.feet(0.0, 2.0)
    w3 = Walk(su["p"], [(0, [r3_end], 1.0)])
    check_walk(W, [su["p"], r3_end], "R3-homecoming walk", NEED + 0.1)
    c3, rad3, h3, a0, a1, arc_ms = np.array([1.05, 0.0, -0.15]), 6.9, 3.2, -36.0, 30.0, 24000.0
    look3 = np.array([1.15, 0.8, -0.15])

    def r3cam(t):
        a = math.radians(a0 + (a1 - a0) * smooth(t / arc_ms))
        p = c3 + np.array([math.sin(a) * rad3, h3, math.cos(a) * rad3])
        return p, look3.copy(), 42.0
    s3 = samples(r3cam, 0, 60000)
    R["R3-homecoming"] = route("R3-homecoming", [part("seven-at-roost", ms=None, camera={"samples": s3, "auto": []},
                                                      walk=walk_json([(0, [r3_end], 1.0)]), stills="r3-events",
                                                      crops=[{"name": "chalk-board", "still": "*", "anchor": "anchor.chalk_board", "size": [480, 270]},
                                                             {"name": "roost", "still": "*", "anchor": "anchor.roost", "size": [720, 600]},
                                                             {"name": "rafi", "still": "*", "body": "rafi", "size": [360, 480]}])],
                               ["perch-1", "perch-7", "chime-10", "after-cheer"])
    info["R3-homecoming"] = {"cam": s3, "walk": w3, "setup": "seven-at-roost"}

    # R4-edge: along the edge at the foot of the bank; "beside and just below the edge, looking along it, then up at
    # the edge from below, down at the islet, and across the bank"
    su = SU["edge-walk"]
    ee = W.anc("edge_walk_end")
    w4 = Walk(su["p"], [(0, [ee], 1.0)])
    check_walk(W, [su["p"], ee], "R4-edge walk", NEED + 0.1)
    isl = W.anc("islet").copy()
    isl[1] = W.isl_top
    r4 = Keyed([
        (0, (27.2, -0.6, 2.0), (23.6, -0.2, -6.0), 50),
        (5000, (27.6, -1.6, -5.0), (23.8, -1.2, -13.0), 50),
        (9500, (28.6, -6.0, -11.0), (24.6, -2.6, -14.0), 50),
        (13500, (30.5, -4.5, -16.5), tuple(isl), 50),
        (17000, (29.0, -1.5, -22.5), (22.0, -2.5, -15.0), 50),
        (20000, (27.8, 0.4, -24.6), (16.0, -1.0, -13.0), 50),
    ])
    s4 = samples(r4, 0, 20000)
    st4 = stills12("r4", 20000)
    crops4 = []
    lip = W.edge_near(25.0, -8.0)
    lip2 = W.edge_near(25.0, -14.0)
    # the bank: the ground the camera's centre looks at as it looks across the bank, midway through r4-11 to the end
    pos, tgt, fov = sample_at(s4, 18750.0)
    h = W.vis.hit(pos, tgt - pos, dist=200.0)
    bank = h[0] if h is not None else W.anc("bank")
    if h is None:
        problem("R4-edge", "the camera's centre meets no ground at 18750 ms")
    for name, still, p, size in (("edge", "r4-02", lip, (640, 360)), ("underside", "r4-06", lip2 + [0, -1.5, 0], (640, 360)),
                                 ("islet", "r4-08", isl, (640, 360)), ("bank", "r4-11", bank, (640, 360))):
        t = next(s["at_ms"] for s in st4 if s["name"] == still)
        rc = rect_at(*sample_at(s4, t), p, size)
        if rc is None:
            problem("R4-edge", f"crop {name} at {still}: its point isn't in the frame")
        else:
            crops4.append({"name": name, "still": still, "rect": rc})
    R["R4-edge"] = route("R4-edge", [part("edge-walk", ms=20000, camera={"samples": s4, "auto": []},
                                          walk=walk_json([(0, [ee], 1.0)]), stills=st4, crops=crops4)],
                         ["r4-02", "r4-06", "r4-08", "r4-11"])
    info["R4-edge"] = {"cam": s4, "walk": w4, "setup": "edge-walk", "clear_m": 0.8,
                       "frame": {(0, 4000): [lip], (12500, 14500): [isl], (17500, 20000): [bank]},
                       "bank": V3(bank)}

    # R5-tassel: the player calls Tassel, then walks a few steps the way the ripple went; the expected goal where the
    # long-grass Gearlings' wander can't change it
    su = SU["at-roost"]
    call = W.feet(-5.5, 5.5)
    goal_dir = unit([W.anc("trellis_bottom")[0] - call[0], 0.0, W.anc("trellis_bottom")[2] - call[2]])
    after = W.feet(*(call[[0, 2]] + goal_dir[[0, 2]] * 4.0))
    legs5 = [(0, [call], 1.5), (8000, [after], 1.2)]
    w5 = Walk(su["p"], legs5)
    check_walk(W, [su["p"], call, after], "R5-tassel walk", NEED + 0.1)
    goal, margin = ask_way(W, call)
    if goal != "roof" or margin < 0.5:
        problem("R5-tassel", f"the goal at the call is {goal} with a margin of {margin:.2f} m")
    r5 = Keyed([
        (0, (-0.6, 3.0, 11.0), (-3.5, 0.9, 3.8), 50),
        (4500, (-1.2, 3.05, 11.1), (-7.2, 0.9, 2.7), 50),
        (10000, (-2.0, 3.1, 11.3), (-8.6, 0.8, 2.0), 50),
        (20000, (-3.6, 3.2, 11.6), (-10.5, 0.6, 1.2), 50),
    ])
    s5 = samples(r5, 0, 20000)
    st5 = stills12("r5", 20000)
    crops5 = [{"name": "tassel", "still": "*", "body": "tassel", "size": [300, 300]}]
    t = next(s["at_ms"] for s in st5 if s["name"] == "r5-04")
    rc = rect_at(*sample_at(s5, t), call + goal_dir * 4.0, (480, 270))
    if rc is None:
        problem("R5-tassel", "crop ripple: its point isn't in the frame")
    else:
        crops5.append({"name": "ripple", "still": "r5-04", "rect": rc})
    R["R5-tassel"] = route("R5-tassel", [part("at-roost", ms=20000, camera={"samples": s5, "auto": []}, walk=walk_json(legs5),
                                              inputs=[{"at_ms": 5000, "action": "call_tassel", "hold_ms": 100}],
                                              stills=st5, crops=crops5)],
                           ["r5-04", "r5-05", "r5-08", "r5-11"], {"ask_way_goal": "roof"})
    info["R5-tassel"] = {"cam": s5, "walk": w5, "setup": "at-roost", "player": (0, 20000), "tassel": True,
                         "frame": {(5000, 12000): [call + goal_dir * d + [0, 0.35, 0] for d in (2.0, 5.0, 8.0)]},
                         "ask_way": {"at": V3(call), "goal": goal, "margin_m": round(margin, 2)}}

    # R6-lowest: R1's first 12 s from at-roost, then R2's first 13 s from grass-four-following, at the lowest tier
    s6a = [s for s in s1 if s["t_ms"] <= R6_R1_MS + 1e-6]
    s6b = [s for s in s2 if s["t_ms"] <= R6_R2_MS + 1e-6]
    st6a = [{"name": f"r6-{i + 1:02d}", "at_ms": int(round((i + 0.5) * R6_R1_MS / 6))} for i in range(6)]
    st6b = [{"name": f"r6-{i + 7:02d}", "at_ms": int(round((i + 0.5) * R6_R2_MS / 6))} for i in range(6)]
    R["R6-lowest"] = route("R6-lowest", [
        part("at-roost", tier="lowest", ms=R6_R1_MS, camera={"samples": s6a, "auto": []}, stills=st6a,
             crops=[{"name": "chalk-board", "still": "r6-01", "anchor": "anchor.chalk_board", "size": [480, 270]},
                    {"name": "rafi", "still": "r6-01", "body": "rafi", "size": [360, 480]}]),
        part("grass-four-following", tier="lowest", ms=R6_R2_MS, camera={"samples": s6b, "auto": []}, walk=walk2, stills=st6b,
             crops=[{"name": "gearling-07", "still": "*", "body": "gearling.07", "size": [320, 320]}]),
    ], ["r6-01", "r6-04", "r6-08", "r6-11"])

    # R7-playthrough: the bot with the automatic camera (its paths are bot.json's)
    R["R7-playthrough"] = route("R7-playthrough", [part("start", bot="full")])

    # R9-busiest: through the long grass, in and back out through the yard gate, and back toward the roost with all
    # seven following, stopping 5 m in front of the roost; the build's camera, then 15 s of a fixed camera path
    su = SU["all-following"]
    r9_pts = lift(W, [(-2.0, -22.0), (-6.0, -16.5), (-11.0, -10.0), (-14.5, -2.0), (-16.0, -0.15), (-18.4, -0.25),
                      (-20.2, 0.2), (-19.8, 1.3), (-18.7, 0.6), (-18.2, 0.05), (-16.0, 0.0), (-11.0, 2.0), (-5.0, 4.6), (0.0, 5.0)])
    r9_speed = 2.0
    w9 = Walk(su["p"], [(0, r9_pts, r9_speed)])
    check_walk(W, [su["p"]] + r9_pts, "R9-busiest walk", NEED + 0.1)
    if w9.end_ms() > 45000 - R9_LAST_MS:
        warn("R9-busiest", f"the walk ends at {w9.end_ms():.0f} ms, after the fixed camera starts")
    r9 = Keyed([(30000, (-4.2, 4.0, 14.2), (-1.6, 0.8, 2.6), 50), (45000, (1.2, 4.4, 14.8), (-0.6, 0.8, 2.4), 50)])
    s9 = samples(r9, 30000, 45000)
    R["R9-busiest"] = route("R9-busiest", [part("all-following", tier=tier, ms=45000, camera={"samples": s9, "auto": [[0, 30000]]},
                                                walk=walk_json([(0, r9_pts, r9_speed)])) for tier in ("top", "lowest")])
    end9 = r9_pts[-1]
    f9 = w9.heading(w9.end_ms() - 100.0)
    crowd = [end9 - f9 * d for d in (1.2, 1.9, 2.6, 3.3, 4.0, 4.7, 5.4)]
    info["R9-busiest"] = {"cam": s9, "walk": w9, "setup": "all-following", "player": (30000, 45000), "tassel": True,
                          "frame": {(30000, 45000): [W.perch[0], W.perch[4], W.perch[5], W.perch[9], W.chalk, W.anc("rafi") + [0, 0.9, 0]]
                                    + [c + [0, 0.25, 0] for c in crowd]}}

    # R10-bakery: to the yard, in through the yard gate and the door, round the room past the oven and back out
    # through the door into the yard, nobody following; the build's camera; K27's moments
    su = SU["at-roost"]
    r10_pts = lift(W, [(-4.0, 3.2), (-8.6, 1.9), (-13.2, 0.8), (-16.0, 0.0), (-18.4, 0.0), (-22.0, 0.0), (-24.8, -0.1),
                       (-26.4, -0.8), (-28.3, -1.3), (-29.45, -1.45), (-29.6, -0.55), (-27.6, -0.35), (-25.6, -0.1),
                       (-24.8, 0.0), (-22.0, 0.0), (-20.4, 0.4)])
    r10_speed = 1.2
    w10 = Walk(su["p"], [(0, r10_pts, r10_speed)])
    check_walk(W, [su["p"]] + r10_pts, "R10-bakery walk", NEED)
    door_x = -23.425
    t_in = w10.when(lambda p: p[0] <= door_x)
    t_room = w10.when(lambda p: dxz(p, r10_pts[9]) < 0.05, t_in or 0.0)
    t_out = w10.when(lambda p: p[0] >= door_x, t_room or 0.0)
    mom = [("yard-before", t_in - 2000.0), ("way-in", t_in), ("inside", t_in + 1500.0), ("room", t_room),
           ("yard-from-door", t_out - 800.0), ("way-out", t_out), ("yard-after", t_out + 2000.0)]
    R["R10-bakery"] = route("R10-bakery", [part("at-roost", walk=walk_json([(0, r10_pts, r10_speed)]),
                                                moments=[{"name": n, "at_ms": int(round(t))} for n, t in mom])])
    info["R10-bakery"] = {"walk": w10, "setup": "at-roost", "end_ms": w10.end_ms(), "moments": {n: int(round(t)) for n, t in mom}}
    log(f"R10's walk takes {w10.end_ms() / 1000:.1f} s; in at {t_in:.0f}, oven {t_room:.0f}, out at {t_out:.0f} ms")

    # K20: "four fixed close views at the edge and the islet (kit/routes/)": held cameras, one still each
    views = k20_views(W)
    parts20, crops_ok = [], True
    for i, (name, pos, tgt, fov) in enumerate(views):
        cam = Keyed([(0, pos, tgt, fov), (3000, pos, tgt, fov)])
        s = samples(cam, 0, 3000)
        sname = f"k20-{i + 1}"
        rc = rect_at(np.array(pos), np.array(tgt), fov, np.array(tgt), (640, 360))
        parts20.append(part("edge-walk", ms=3000, camera={"samples": s, "auto": []}, stills=[{"name": sname, "at_ms": 2500}],
                            crops=[{"name": name, "still": sname, "rect": rc}]))
        info[f"K20-close {name}"] = {"cam": s, "setup": "edge-walk", "clear_m": 0.5,
                                     "frame": {(0, 3000): [np.array(tgt)]}}
    R["K20-close"] = route("K20-close", parts20, [f"k20-{i + 1}" for i in range(4)])
    return R, info


def k20_views(W):
    """K20's close views: two at the main island's rim (the back edge from above, the right edge's lip from beyond,
    level with it) and two at the islet (its top, and its rim from beside)."""
    out = []
    e1 = W.edge_near(-3.0, -40.0)
    inward = np.array([0.0, 0.0, 1.0])
    p1 = e1 + inward * 3.0
    p1[1] = (W.y(p1[0], p1[2]) or e1[1]) + 1.05
    out.append(("back-rim", V3(p1), V3(e1 + inward * 0.2 + [0, 0.05, 0]), 50.0))
    e2 = W.edge_near(25.0, -10.0)
    p2 = e2 + np.array([2.4, 0.3, 0.6])
    out.append(("right-lip", V3(p2), V3(e2 + np.array([-0.25, 0.05, 0.0])), 50.0))
    c = W.anc("islet").copy()
    c[1] = W.isl_top
    out.append(("islet-top", V3(c + np.array([-4.0, 2.6, 3.4])), V3(c + [0, 0.1, 0]), 50.0))
    rim = c + np.array([3.7, -0.15, 1.3])
    out.append(("islet-rim", V3(c + np.array([7.0, -0.6, 3.3])), V3(rim), 50.0))
    return out


# ------------------------------------------------------------------------------------------------------------
# Tassel's goal (roost-core askWay) and K14
# ------------------------------------------------------------------------------------------------------------

def ask_way(W, p):
    """askWay's goal at p with nobody following (roost-core: roof at anchor.trellis_bottom, barrel at gearling.06,
    long-grass at the nearest lost long-grass Gearling; ties go roof, barrel, long-grass), and by how much it holds
    when the long-grass Gearlings wander up to 2 m and the player stands up to 0.2 m off."""
    d = {"roof": dxz(p, W.anc("trellis_bottom")), "barrel": dxz(p, W.gearling_at["gearling.06"]),
         "long-grass": min(dxz(p, W.anc(f"gearling.{k:02d}")) for k in (7, 8, 9, 10))}
    goal = min(("roof", "barrel", "long-grass"), key=lambda k: d[k])
    if goal == "long-grass":
        margin = min(d["roof"], d["barrel"]) - (d["long-grass"] + WANDER_M)
    else:
        other = "barrel" if goal == "roof" else "roof"
        margin = min(d[other], d["long-grass"] - WANDER_M) - d[goal]
    return goal, margin - 2 * PUPPET_TOL_M


K14 = [("k14.01", (-8.0, 6.0)), ("k14.02", (-12.0, -4.0)), ("k14.03", (-6.0, -8.0)), ("k14.04", (4.0, -9.0)),
       ("k14.05", (10.0, 8.0)), ("k14.06", (16.0, 12.0)), ("k14.07", (14.0, 2.0)), ("k14.08", (12.0, -8.0)),
       ("k14.09", (-4.0, 10.0)), ("k14.10", (-16.0, 8.0))]


# ------------------------------------------------------------------------------------------------------------
# bot.json
# ------------------------------------------------------------------------------------------------------------

def bp(W, pts, on="ground", speed="run", top=None):
    tp = top if top is not None else (ROOF_TOP if on == "roof" else TOP)
    P = []
    for p in pts:
        if len(p) == 3:
            P.append(V3(p))
        else:
            P.append(V3(W.feet(p[0], p[1], tp)))
    return {"points": P, "on": on, "speed": speed}


def trellis_up(W):
    return {"points": [V3((-20.45, 0.03, -2.6)), V3((-20.55, 3.3, -2.6))], "on": "trellis", "speed": "walk"}


def trellis_down(W):
    return {"points": [V3(W.feet(-20.35, -2.6))], "on": "trellis", "speed": "walk"}


def make_bot(W, G, SU):
    a = SU["at-roost"]["p"]
    trellis_foot = (-20.25, -2.6)
    paths = {}
    paths["start-roost"] = bp(W, [(0.0, 10.0), (0.0, 7.0), (0.0, 4.0)])
    paths["roost-yard"] = bp(W, bot_way(G, (0.0, 4.0), (-18.6, -0.4), "bot roost-yard")[1:])
    paths["yard-trellis"] = bp(W, bot_way(G, (-18.6, -0.4), trellis_foot, "bot yard-trellis")[1:], speed="walk")
    paths["roof-pair"] = bp(W, [(-22.1, -2.45), (-21.7, -2.6)], on="roof", speed="walk")
    paths["roof-trellis"] = bp(W, [(-21.6, -2.6), (-21.0, -2.6)], on="roof", speed="walk")
    paths["trellis-roost"] = bp(W, bot_way(G, (-19.9, -2.0), (-1.4, 2.0), "bot trellis-roost"))
    paths["roost-barrel"] = bp(W, bot_way(G, (-1.4, 2.0), (25.2, 13.0), "bot roost-barrel")[1:])
    paths["barrel-push"] = bp(W, [(25.4, 13.04), (27.6, 13.04)], speed="walk")
    paths["barrel-roost"] = bp(W, bot_way(G, (25.3, 13.0), (1.6, 2.0), "bot barrel-roost"))
    paths["roost-grass"] = bp(W, bot_way(G, (1.6, 2.0), (0.0, -13.6), "bot roost-grass")[1:])
    paths["grass-roost"] = bp(W, bot_way(G, (0.0, -18.0), (-1.2, 2.2), "bot grass-roost"))
    paths["edge-grass"] = bp(W, bot_way(G, (22.4, -1.6), (6.0, -16.5), "bot edge-grass"))
    starts = {"start-roost": SU["start"]["p"], "roost-yard": a, "yard-trellis": (-18.6, 0, -0.4), "trellis-roost": (-20.3, 0, -2.6),
              "roost-barrel": (-1.4, 0, 2.0), "barrel-push": (25.2, 0, 13.0), "barrel-roost": (26.0, 0, 13.04),
              "roost-grass": (1.6, 0, 2.0), "grass-roost": (0.0, 0, -18.0), "edge-grass": SU["edge-walk"]["p"]}
    # the plans walk these from the nearest point on (bot.ts playOrder, group's approach), after any of the paths
    # that end at the roost
    nearest = {"start-roost", "roost-yard", "roost-barrel", "roost-grass", "edge-grass"}
    ends = {"start-roost": (0.0, 0, 4.0), "trellis-roost": (-1.4, 0, 2.0), "barrel-roost": (1.6, 0, 2.0), "grass-roost": (-1.2, 0, 2.2)}
    checks = {}
    for k, p in paths.items():
        if p["on"] == "ground" and k != "barrel-push":
            skip = "barrel" if k == "barrel-roost" else None      # the push has moved the barrel by then
            checks[k] = {"path": check_walk(W, p["points"], f"bot {k}", NEED, skip=skip),
                         "bot_line": check_bot(W, starts[k], p, f"bot {k}", from_nearest=k in nearest, skip=skip)}
            if k in ("roost-yard", "roost-barrel", "roost-grass"):
                for e, q in ends.items():
                    checks[f"{k} after {e}"] = check_bot(W, q, p, f"bot {k} after {e}", from_nearest=True)
    # the roof's paths: on the roof part, clear of its edges
    for k in ("roof-pair", "roof-trellis"):
        for q in paths[k]["points"]:
            if not (-23.25 + 0.3 <= q[0] <= -20.835 and -3.85 + 0.3 <= q[2] <= -1.235 - 0.3) or abs(q[1] - ROOF_Y) > 0.02:
                problem(f"bot {k}", f"point {q} isn't on the roof's walkable part")
        # roof-trellis's last point is where the bot reaches the trellis to climb down
        checks[k] = check_walk(W, paths[k]["points"], f"bot {k}", 0.05, top=ROOF_TOP,
                               skip="trellis" if k == "roof-trellis" else None)
    # K26: 20 points each way, on the roof's -Z edge, with the way up to them
    there = jump_there(W, G)
    jumps, jinfo = jump_spots(W, there)
    # K14: 10 spots, each with the walk from at-roost's spot and the goal the wander can't change
    k14, kinfo = [], {}
    for sid, (x, z) in K14:
        at = W.feet(x, z)
        goal, margin = ask_way(W, at)
        if margin < 0.5:
            problem(sid, f"the goal {goal} holds by only {margin:.2f} m")
        pts = lift(W, plan(G, (0.0, 4.0), (x, z), sid, PUPPET_NEED)[1:])
        check_walk(W, [a] + pts, f"{sid} walk", NEED)
        k14.append({"id": sid, "at": V3(at), "goal": goal, "path": [V3(p) for p in pts]})
        kinfo[sid] = {"goal": goal, "margin_m": round(margin, 2)}
    goals = [s["goal"] for s in k14]
    log(f"K14 goals: {', '.join(goals)}")
    bot = {"format": "m1-bot/1", "ground_sha256": None, "paths": paths, "jumps": jumps, "k14_spots": k14}
    return bot, {"paths": checks, "jumps": jinfo, "k14": kinfo}


def jump_there(W, G):
    """The bot's way from at-roost's spot onto the roof: to the trellis's foot, up it, and onto the roof part."""
    ground = bp(W, bot_way(G, (0.0, 4.0), (-20.25, -2.6), "K26 the way to the trellis")[1:])
    check_walk(W, [W.feet(0.0, 4.0)] + ground["points"], "K26 the way to the trellis", NEED)
    check_bot(W, (0.0, 0.0, 4.0), ground, "K26 the way to the trellis")
    return [ground, trellis_up(W), bp(W, [(-21.7, -2.5)], on="roof", speed="walk")]


def jump_spots(W, there):
    """K26 (player.jump_forgiveness: 'a jump pressed up to 0.15 seconds after walking off a ledge still jumps, and a
    jump pressed up to 0.15 seconds before landing jumps on landing'): runs off the roof part's -Z edge, 3.6 m above
    open ground, away from the roof's two Gearlings and the bakery's corner post."""
    out = {"coyote": [], "buffer": []}
    info = []
    g04, g05 = W.anc("gearling.04"), W.anc("gearling.05")
    for i in range(JUMP_SPOTS):
        x = -22.55 + 0.1 * (i % 5)
        ang = [0.0, 6.0, -6.0, 3.0][i // 5]
        a = math.radians(ang)
        d = np.array([math.sin(a), 0.0, -math.cos(a)])
        frm = np.array([x, ROOF_Y, -2.3])
        res = check_jump(W, frm, d)
        res["gearlings_m"] = round(min(dxz(frm, g04), dxz(frm, g05)), 2)
        if res["gearlings_m"] < 0.75:
            problem(f"K26 point {i + 1}", f"{res['gearlings_m']} m from a roof Gearling")
        info.append(res)
        for kind in ("coyote", "buffer"):
            out[kind].append({"id": f"roof-edge.{i + 1:02d}", "from": V3(frm), "dir": V3(d), "there": there})
    return out, info


def check_jump(W, frm, d):
    """The run from frm along d on the roof to its edge, then a fall or a jump of up to 7.5 m out to clear ground: the
    roof under the run, nothing in the way, and flat open ground under the whole landing."""
    res = {"from": V3(frm), "dir": V3(d)}
    s, last_roof = 0.0, None
    while s < 3.0:
        p = frm + d * s
        y, own, kind = W.surface(p[0], p[2], ROOF_TOP)
        if kind != "ground" or y < ROOF_Y - 0.05:
            break
        c, who = W.clear(p[0], y, p[2], cap=0.6)
        if c < 0.05:
            problem("K26", f"the run from {V3(frm)} meets {who[1] if who else '?'} on the roof at {s:.2f} m")
            break
        last_roof = s
        s += 0.02
    if last_roof is None:
        problem("K26", f"{V3(frm)} isn't on the roof")
        return res
    res["run_to_edge_m"] = round(last_roof, 2)
    edge = frm + d * last_roof
    worst, low, high = 9.0, 9.0, -9.0
    for q in np.arange(0.3, 7.6, 0.1):
        p = edge + d * q
        y, own, kind = W.surface(p[0], p[2], TOP)
        if kind != "ground":
            problem("K26", f"no open ground {q:.1f} m out from the edge from {V3(frm)} ({kind})")
            break
        low, high = min(low, y), max(high, y)
        if q < 0.6 - 1e-9:
            continue        # just past the edge the body is beside the wall it leaves, moving away from it
        for hgt in np.arange(0.4, ROOF_Y + 1.0, 0.3):
            r = W.obst.near((p[0], y + hgt, p[2]), PLAYER_R + 0.1)
            if r is not None:
                worst = min(worst, r[2] - PLAYER_R)
                problem("K26", f"the fall from {V3(frm)} meets {r[1][1]} {q:.1f} m out at {hgt:.1f} m up")
                break
    res["landing_heights"] = [round(low, 3), round(high, 3)]
    res["drop_m"] = round(ROOF_Y - low, 3)
    if ROOF_Y - low > 4.0:
        problem("K26", f"a drop of {ROOF_Y - low:.2f} m from {V3(frm)}, over the kit's 4 m")
    if high - low > 0.3:
        problem("K26", f"the landing ground from {V3(frm)} isn't flat ({low:.2f} to {high:.2f})")
    return res


# ------------------------------------------------------------------------------------------------------------
# g14.json
# ------------------------------------------------------------------------------------------------------------

G14_SPOTS = [
    ("start-left", (-6.0, 14.5), "ground"), ("start-right", (6.0, 15.0), "ground"), ("front-wall", (-12.0, 17.6), "ground"),
    ("front-right", (14.0, 16.5), "ground"), ("post", (-3.5, 10.5), "ground"), ("plaza-left", (-6.5, 5.5), "ground"),
    ("plaza-right", (7.0, 5.0), "ground"), ("deck-front", (-3.2, 2.2), "ground"), ("deck-back", (2.8, -2.4), "ground"),
    ("chalk-side", (5.4, 1.0), "ground"), ("bakery-path", (-11.0, 2.4), "ground"), ("bakery-front", (-14.5, 6.5), "ground"),
    ("bakery-left", (-27.5, 5.5), "ground"), ("bakery-back", (-27.5, -7.0), "ground"), ("left-wall", (-35.5, -2.0), "ground"),
    ("grass-near", (0.0, -13.5), "ground"), ("grass-mid", (-6.0, -20.0), "ground"), ("grass-far", (5.0, -26.0), "ground"),
    ("back-edge", (-4.0, -35.0), "ground"), ("back-left", (-22.0, -30.0), "ground"), ("mid-left", (-20.0, -14.0), "ground"),
    ("bank-top", (12.5, -6.0), "ground"), ("bank-foot", (20.5, -15.0), "ground"), ("edge-start", (22.5, -1.0), "ground"),
    ("right-mid", (14.0, 8.0), "ground"), ("dock-pad", (22.5, 13.0), "ground"),
    ("yard", (-19.8, 1.0), "yard"), ("yard-side", (-18.6, -2.4), "yard"),
    ("room-middle", (-27.4, -0.6), "room"), ("room-oven", (-29.4, -1.4), "room"), ("room-shelves", (-25.6, -2.4), "room"),
    ("dock-deck", (25.3, 13.0), "deck"),
    ("roof-near", (-21.5, -2.4), "roof"), ("roof-far", (-22.7, -2.9), "roof"),
    ("barrel", (26.0, 13.04), "barrel"),
]
WALK_VERBS = {"keys": ["walk", "run"], "pad": ["walk", "run"], "touch": ["walk"]}
ROOF_VERBS = {"keys": ["climb", "auto-mantle", "climb-down"], "pad": ["climb", "auto-mantle", "climb-down"],
              "touch": ["climb", "auto-mantle", "climb-down"]}
PUSH_VERBS = {"keys": ["push"], "pad": ["push"], "touch": ["push"]}

# The solids: those too tall to step over that the player can walk against (spots_and_solids), each by its own
# .collision node; the door (it moves), the barrel (it tips), the perches (no place node), the climbable trellis, the
# dock's low rails and the parts out of reach (roofs, chimney, gables, the dock's lantern and crane arm) are left off.
SOLID_NODES = [
    ("haven-ground", "wall.collision"), ("collision-post", "collision-post.collision"),
    ("roost-frame", "roost-frame.post.L.collision"), ("roost-frame", "roost-frame.post.R.collision"),
    ("roost-frame", "roost-frame.pennant-lantern.collision"), ("roost-frame", "roost-frame.beam.low.collision"),
    ("chalk-board", "chalk-board.board.collision"), ("chalk-board", "chalk-board.post.collision"),
    ("chalk-board", "chalk-board.bucket.collision"),
    ("dock", "dock.bollard.1.collision"), ("dock", "dock.bollard.2.collision"), ("dock", "dock.bollard.3.collision"),
    ("dock", "dock.bollard.4.collision"), ("dock", "dock.bollard.5.collision"), ("dock", "dock.crane.collision"),
    ("dock", "dock.crate.collision"), ("dock", "dock.lamp-post.collision"), ("dock", "dock.sack.collision"),
    ("dock", "dock.sack.2.collision"),
]
BAKERY_SKIP = ("bakery.door.collision", "bakery.door_frame.", "bakery.door_jamb.", "bakery.door_step.", "bakery.door_threshold.",
               "bakery.floor.", "bakery.yard.collision", "bakery.roof_", "bakery.ridge.", "bakery.chimney.",
               "bakery.wall.front-gable.", "bakery.wall.front-over-door.")
WALL_WALKS = [((-6.0, 17.9), (0.0, 1.0)), ((10.0, 17.9), (0.0, 1.0)), ((-35.8, 8.0), (-1.0, 0.0)), ((-35.8, -20.0), (-1.0, 0.0))]


def place_of(label):
    return "ground" if label == "haven-ground" else f"place.{label}"


def first_block(W, a, d, max_m):
    """Moves the capsule from a along d (XZ) up to max_m: what it meets first, how far it got and how."""
    py = None
    s = 0.0
    while s <= max_m:
        x, z = a[0] + d[0] * s, a[1] + d[1] * s
        y, own, kind = W.surface(x, z, TOP)
        if kind == "void":
            return None, s, "void"
        if kind in ("solid", "steep"):
            return own, s, kind
        if py is not None and y - py > STEP_M:
            return own, s, "step"
        c, who = W.clear(x, y, z, cap=0.6)
        if c < 0.0:
            return who, s, "touch"
        py = y
        s += 0.02
    return None, s, "none"


def make_g14(W, G, SU):
    st = SU["start"]["p"]
    home = (float(st[0]), float(st[2]))
    spots, sinfo = [], {}
    for sid, (x, z), kind in G14_SPOTS:
        if kind == "roof":
            at = np.array([x, ROOF_Y, z])
            up = bot_way(G, home, (-20.25, -2.6), f"g14 {sid} there")
            roof_pts = [(-21.5, -2.45), (x, z)] if abs(x + 21.5) > 0.3 else [(x, z)]
            there = [bp(W, up[1:]), trellis_up(W), bp(W, roof_pts, on="roof", speed="walk")]
            down = bot_way(G, (-20.3, -2.6), home, f"g14 {sid} back")
            back = [bp(W, [(-21.05, -2.6)], on="roof", speed="walk"), trellis_down(W), bp(W, down[1:])]
            verbs = ROOF_VERBS
            check_walk(W, [st] + there[0]["points"], f"g14 {sid} there", NEED)
            check_bot(W, st, there[0], f"g14 {sid} there")
            check_walk(W, back[2]["points"], f"g14 {sid} back", NEED)
            check_bot(W, (-20.3, 0, -2.6), back[2], f"g14 {sid} back")
            check_walk(W, [(-21.5, -2.45), (x, z), (-21.05, -2.6)], f"g14 {sid} on the roof", 0.05, top=ROOF_TOP)
        elif kind == "barrel":
            at = np.array([x, W.y(25.3, z), z])      # on the deck, where the barrel stood
            way = bot_way(G, home, (25.2, 13.0), f"g14 {sid} there")
            there = [bp(W, way[1:]), bp(W, [(25.4, 13.04), (27.6, 13.04)], speed="walk")]
            back = [bp(W, bot_way(G, (25.3, 13.0), home, f"g14 {sid} back"))]
            verbs = PUSH_VERBS
            check_walk(W, [st] + there[0]["points"], f"g14 {sid} there", NEED)
            check_bot(W, st, there[0], f"g14 {sid} there")
            check_walk(W, back[0]["points"], f"g14 {sid} back", NEED, skip="barrel")
            check_bot(W, (26.0, 0, 13.04), back[0], f"g14 {sid} back", skip="barrel")
        else:
            at = W.feet(x, z)
            way = bot_way(G, home, (x, z), f"g14 {sid} there")
            there = [bp(W, way[1:])]
            back = [bp(W, bot_way(G, (x, z), home, f"g14 {sid} back")[1:])]
            verbs = WALK_VERBS
            c, who = W.clear(x, at[1], z)
            if c < 0.25:
                problem(f"g14 {sid}", f"the spot is {c:.2f} m from {who[1] if who else '?'}")
            check_walk(W, [st] + there[0]["points"], f"g14 {sid} there", NEED)
            check_bot(W, st, there[0], f"g14 {sid} there")
            check_walk(W, [at] + back[0]["points"], f"g14 {sid} back", NEED)
            check_bot(W, at, back[0], f"g14 {sid} back")
        spots.append({"id": "spot." + sid, "at": V3(at), "verbs": verbs, "there": there, "back": back})
        sinfo[sid] = kind
    # the solids
    nodes = list(SOLID_NODES)
    bakery = W.S.bakery_open
    for nm, P, T, _ in bakery.parts("collision"):
        if not nm.startswith(BAKERY_SKIP):
            nodes.append(("bakery", nm))
    # the setups' reach at the least a planned walk keeps (Grid.path's last fallback)
    fields = {k: G.search((float(SU[k]["p"][0]), float(SU[k]["p"][2])), None, NEED + 0.06)[:2]
              for k in ("start", "at-roost", "edge-walk")}
    solids, skipped, winfo = [], [], {}
    for label, node in nodes:
        key = (label, node)
        if key not in W.col_parts:
            problem("g14", f"no collision node {node} in {label}")
            continue
        P, _ = W.col_parts[key]
        lo, hi = P.min(0), P.max(0)
        most = 2 if node == "wall.collision" or max(hi[0] - lo[0], hi[2] - lo[2]) >= 1.2 else 1
        cands = []
        if node == "wall.collision":
            for a, d in WALL_WALKS:
                cands.append((a, d, 4.0))
        else:
            c = (lo + hi) / 2
            for d in ((1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)):
                hd = (hi[0] - lo[0]) / 2 if d[0] else (hi[2] - lo[2]) / 2
                hl = (hi[2] - lo[2]) / 2 if d[0] else (hi[0] - lo[0]) / 2
                lat = np.array([-d[1], d[0]])
                offs = [0.0]
                k = 1
                while 0.5 * k <= hl - 0.05:          # every 0.5 m along the face, from its middle outward
                    offs += [0.5 * k, -0.5 * k]
                    k += 1
                for off in offs:
                    for back in (1.5, 1.0, 2.2):
                        a = np.array([c[0], c[2]]) - np.array(d) * (hd + back) + lat * off
                        cands.append((tuple(a), d, 2 * hd + back + 1.0))
        walks = []
        used = set()
        why = {}
        for a, d, span in cands:
            if d in used or len(walks) >= most:
                continue
            ya, _, kind = W.surface(a[0], a[1], TOP)
            if kind != "ground" or zone(*a) == "deck" and label != "dock":
                why["start off the ground"] = why.get("start off the ground", 0) + 1
                continue
            if W.clear(a[0], ya, a[1])[0] < 0.15:
                why["start too tight"] = why.get("start too tight", 0) + 1
                continue
            j = G.cell(*a)
            if j is None or not any(j in f[0] for f in fields.values() if f[0]):
                why["start out of reach"] = why.get("start out of reach", 0) + 1
                continue
            own, s, how = first_block(W, a, d, span)
            if own != key or s < 0.5:
                k_ = f"meets {own[1] if own else how} first" if own != key else "starts too near"
                why[k_] = why.get(k_, 0) + 1
                continue
            setup = min(fields, key=lambda k: fields[k][0].get(j, 1e18) if fields[k][0] else 1e18)
            sp = SU[setup]["p"]
            way = plan(G, (float(sp[0]), float(sp[2])), a, f"g14 {node} walk", PUPPET_NEED)
            beyond = np.array(a) + np.array(d) * (s + 1.2)
            by = W.y(beyond[0], beyond[1])
            pts = lift(W, way[1:])
            r = check_walk(W, [sp] + pts, f"g14 {node} walk", NEED, quiet=True)
            if r["bad"] or r["min_clear"] < NEED - 0.04 or r["step_up"] > STEP_M:
                why["the walk there fails"] = why.get("the walk there fails", 0) + 1
                continue
            walks.append({"setup": setup, "points": [V3(p) for p in pts],
                          "beyond": V3((beyond[0], by if by is not None else float(pts[-1][1]), beyond[1]))})
            used.add(d)
            winfo[f"{node} {len(walks)}"] = {"setup": setup, "meets_after_m": round(s, 2), "how": how}
        if walks:
            solids.append({"id": node[:-len(".collision")], "node": node, "place": place_of(label), "walks": walks})
        else:
            skipped.append(node)
            winfo[f"{node} skipped"] = {"box": [V3(lo), V3(hi)], "why": why}
    log(f"g14: {len(spots)} spots, {len(solids)} solids; no clear walk at: {', '.join(skipped) or 'none'}")
    g14 = {"format": "m1-g14/1", "ground_sha256": None, "solids": solids, "spots": spots}
    return g14, {"spots": sinfo, "solids_skipped": skipped, "walks": winfo}


# ------------------------------------------------------------------------------------------------------------
# Checks over the routes' cameras and framing
# ------------------------------------------------------------------------------------------------------------

def check_routes(W, SU, info):
    out = {}
    for rid, inf in info.items():
        res = {}
        if "cam" in inf:
            res["camera"] = check_cam(W, rid, inf["cam"], inf.get("clear_m", CAM_CLEAR_M))
            missing, detail = 0, {}
            for (t0, t1), pts in inf.get("frame", {}).items():
                for s in inf["cam"]:
                    if not (t0 <= s["t_ms"] <= t1):
                        continue
                    pos, tgt, fov = np.array(s["position"]), np.array(s["target"]), s["fov"]
                    for p in pts:
                        own = None
                        if isinstance(p, tuple):
                            p, own = p
                        why = why_not(W, pos, tgt, fov, p, own=own)
                        if why:
                            missing += 1
                            d = detail.setdefault(f"{V3(p)}", {"count": 0, "from_ms": s["t_ms"], "first": why})
                            d["count"] += 1
                            d["to_ms"], d["last"] = s["t_ms"], why
            if missing:
                res["frame_misses"] = detail
                problem(rid, f"{missing} times a subject isn't in frame or is hidden: " + "; ".join(
                    f"{k} x{v['count']} {v['from_ms']:.0f}-{v['to_ms']:.0f} ms ({v['first']}; last {v['last']})"
                    for k, v in detail.items()))
            if "player" in inf and "walk" in inf:
                t0, t1 = inf["player"]
                bad, bt = 0, []
                for s in inf["cam"]:
                    if t0 <= s["t_ms"] <= t1:
                        p = inf["walk"].at(s["t_ms"]) + [0, 0.7, 0]
                        if not in_frame(np.array(s["position"]), np.array(s["target"]), s["fov"], p, 0.85):
                            bad += 1
                            bt.append((s["t_ms"], project(np.array(s["position"]), np.array(s["target"]), s["fov"], p)))
                if bad:
                    pr = bt[0][1]
                    problem(rid, f"the player is out of frame in {bad} samples, {bt[0][0]:.0f} to {bt[-1][0]:.0f} ms"
                                 + (f" (first at ({pr[0]:.2f}, {pr[1]:.2f}))" if pr else " (behind the camera)"))
                res["player_in_frame"] = bad == 0
        out[rid] = res
    # R3: the perches, the board and Rafi in view past the player and Tassel, once the walk is done
    inf = info["R3-homecoming"]
    pl = inf["walk"].at(1e9)
    f = SU["seven-at-roost"]["f"]
    tas = pl + right_of(f) * SETUP_TASSEL_M + [0, 1.0, 0]
    subs = [p + [0, 0.18, 0] for p in W.perch] + [W.chalk, W.anc("rafi") + [0, 1.0, 0]]
    names = [f"perch.{k + 1}" for k in range(10)] + ["chalk board", "Rafi"]
    worst, why3 = 99, {}
    for s in inf["cam"]:
        if s["t_ms"] < 4500:
            continue
        pos, tgt, fov = np.array(s["position"]), np.array(s["target"]), s["fov"]
        seen = 0
        for nm, q in zip(names, subs):
            why = why_not(W, pos, tgt, fov, q, 0.95, 0.25)
            if not why and seg_seg(pos, q, pl + [0, PLAYER_R, 0], pl + [0, PLAYER_H - PLAYER_R, 0]) < 0.36:
                why = "behind the player"
            if not why and seg_seg(pos, q, tas, tas) < 0.15:
                why = "behind Tassel"
            if why:
                d = why3.setdefault(nm, {"count": 0, "from_ms": s["t_ms"], "first": why})
                d["count"] += 1
                d["to_ms"] = s["t_ms"]
            else:
                seen += 1
        worst = min(worst, seen)
    out["R3-homecoming"]["seen_of_12_at_worst"] = worst
    out["R3-homecoming"]["not_seen"] = why3
    if worst < 12:
        problem("R3-homecoming", f"only {worst} of the 10 perches, the board and Rafi in clear view at worst: " + "; ".join(
            f"{k} x{v['count']} {v['from_ms']:.0f}-{v['to_ms']:.0f} ms ({v['first']})" for k, v in why3.items()))
    return out


# ------------------------------------------------------------------------------------------------------------
# The ground's plain copy, writing, the README
# ------------------------------------------------------------------------------------------------------------

def ground_copy(W):
    man = os.path.join(ASSETS, "manifest.json")
    if not os.path.exists(man):
        return None
    m = json.load(open(man, encoding="utf-8"))
    e = next((f for f in m.get("files", []) if f.get("id") == "haven-ground" and f.get("kind") == "model"), None)
    rel = (e or {}).get("plain", {}).get("path")
    if not rel:
        problem("kit/assets", "manifest.json has no plain copy of haven-ground")
        return None
    path = os.path.join(ASSETS, *rel.split("/"))
    body = open(path, "rb").read()
    js = glbio.read_glb(path)[0] if path.endswith(".glb") else json.loads(body)
    mats, _ = glbio.world_matrices(js)
    names = glbio.by_name(js)
    worst, missing = 0.0, []
    for n in W.S.g.names:
        if n and n.startswith(("anchor.", "place.")):
            if n not in names:
                missing.append(n)
            else:
                worst = max(worst, float(np.abs(mats[names[n]][:3, 3] - W.S.g.p(n)).max()))
    if missing or worst > 1e-4:
        problem("kit/assets", f"the plain copy's nodes differ from the ground the routes use (off {worst:.2e} m, missing {missing})")
    return {"path": "kit/assets/" + rel, "sha256": hashlib.sha256(body).hexdigest(), "nodes_off_m": worst}


def dumps(obj, ind=0):
    sp = " " * ind
    if isinstance(obj, dict) or isinstance(obj, list):
        flat = json.dumps(obj, separators=(", ", ": "))
        if len(flat) + ind <= 150 or not obj:
            return flat
        if isinstance(obj, dict):
            items = [f'{sp} {json.dumps(k)}: {dumps(v, ind + 1)}' for k, v in obj.items()]
            return "{\n" + ",\n".join(items) + "\n" + sp + "}"
        return "[\n" + ",\n".join(sp + " " + dumps(v, ind + 1) for v in obj) + "\n" + sp + "]"
    return json.dumps(obj)


ABOUT = ("Made by tools/art/m1/routes/make_routes.py from the exported ground and props (the lead's kit/routes/, "
         "kit/m1-roost.yaml capture_routes); formats in kit/harness/DESIGN.md section 3.")


def write_all(files, ground):
    os.makedirs(OUT, exist_ok=True)
    names = []
    for name, doc in files.items():
        doc = dict(doc)
        doc["ground_sha256"] = ground["sha256"]
        doc = {"format": doc.pop("format"), "about": ABOUT, **doc}
        path = os.path.join(OUT, f"{name}.json")
        text = dumps(doc) + "\n"
        json.loads(text)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        names.append(f"{name}.json ({len(text) // 1024} KB)")
    log("wrote kit/routes/: " + ", ".join(names))


# ------------------------------------------------------------------------------------------------------------
# Renders for the lead's own look
# ------------------------------------------------------------------------------------------------------------

def render_all(W, SU, files, info, out_dir, scale):
    os.makedirs(out_dir, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        sc, byname, placed, sky, _ = A.build_scene(W.S, scale, tmp)
        sc.eevee.taa_render_samples = 16
        sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
        sc.render.resolution_percentage = int(100 * scale)
        coll = bpy.data.collections.new("stand-ins")
        sc.collection.children.link(coll)
        stand = RW.new_mat("stand-in", (0.85, 0.35, 0.25))
        teal = RW.new_mat("tassel", (0.2, 0.9, 0.8), emission=True)

        def body(name, r, h, mat):
            bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h)
            ob = bpy.context.active_object
            ob.name = name
            for c in list(ob.users_collection):
                c.objects.unlink(ob)
            coll.objects.link(ob)
            ob.data.materials.append(mat)
            return ob
        rafi = body("rafi (stand-in)", 0.17, 1.1, stand)
        rafi.location = RW.B(W.anc("rafi") + [0, 0.55, 0])
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.08)
        tassel = bpy.context.active_object
        for c in list(tassel.users_collection):
            c.objects.unlink(tassel)
        coll.objects.link(tassel)
        tassel.data.materials.append(teal)
        roots = {gid: (RW.roots_of(placed[gid]), [rt.matrix_world.copy() for rt in RW.roots_of(placed[gid])],
                       W.S.gearlings[gid].W.copy()) for gid in W.S.gearlings}

        def put_gearling(gid, p, yaw=0.0):
            rts, m0, w0 = roots[gid]
            c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
            Wn = np.array([[c, 0, s, p[0]], [0, 1, 0, p[1]], [-s, 0, c, p[2]], [0, 0, 0, 1]], np.float64)
            dm = A.to_blender(Wn @ np.linalg.inv(w0))
            for rt, m in zip(rts, m0):
                rt.matrix_world = dm @ m

        def reset_gearlings():
            for gid, (rts, m0, w0) in roots.items():
                for rt, m in zip(rts, m0):
                    rt.matrix_world = m
        cam_d = bpy.data.cameras.new("route-cam")
        cam_d.sensor_fit = "VERTICAL"
        cam_d.sensor_height = 24.0
        cam_d.clip_start, cam_d.clip_end = 0.05, 20000.0
        cam = bpy.data.objects.new("route-cam", cam_d)
        sc.collection.objects.link(cam)
        sc.camera = cam

        def shoot(path, pos, tgt, fov):
            cam.location = RW.B(pos)
            RW.look_at(cam, RW.B(tgt))
            cam_d.lens = 12.0 / math.tan(math.radians(fov) / 2.0)
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)

        def pose(setup, walk, t):
            reset_gearlings()
            su = SU[setup]
            p = walk.at(t) if walk else su["p"]
            f = walk.heading(t) if walk and t > 0 else su["f"]
            sky.put(tuple(p), math.degrees(math.atan2(f[0], f[2])))
            for j, gid in enumerate(su["followers"]):
                back = SETUP_BACK_M + SETUP_GAP_M * j
                q = walk.trail(t, back) if walk else su["p"] - su["f"] * back
                q = W.feet(q[0], q[2])
                put_gearling(gid, q, math.degrees(math.atan2(f[0], f[2])))
            tassel.location = RW.B(p + right_of(f) * SETUP_TASSEL_M + [0, 1.05, 0])
        made = 0
        for rid, doc in files.items():
            if not rid.startswith(("R", "K20")):
                continue
            for pi, prt in enumerate(doc["parts"]):
                if not prt.get("camera") or not prt["camera"]["samples"]:
                    continue
                inf = info.get(rid) or {}
                walk = inf.get("walk") if pi == 0 or rid != "R6-lowest" else info["R2-grass-walk"]["walk"]
                if rid == "R6-lowest" and pi == 0:
                    walk = None
                stl = prt["stills"] if isinstance(prt["stills"], list) else [{"name": f"r3-{k:02d}", "at_ms": t} for k, t in
                                                                           enumerate((2000, 6000, 12000, 20000, 30000, 45000))]
                if rid == "R9-busiest":
                    if prt["tier"] != "top":
                        continue
                    stl = [{"name": f"r9-{k}", "at_ms": t} for k, t in enumerate((30500, 37500, 44500))]
                for s in stl:
                    pos, tgt, fov = sample_at(prt["camera"]["samples"], s["at_ms"] - (30000 if rid == "R9-busiest" else 0)) \
                        if rid != "R9-busiest" else sample_at(prt["camera"]["samples"], s["at_ms"])
                    pose(prt["setup"], walk if prt["setup"] != "edge-walk" or rid == "R4-edge" else None, s["at_ms"])
                    d = os.path.join(out_dir, rid)
                    os.makedirs(d, exist_ok=True)
                    shoot(os.path.join(d, f"{s['name']}.png"), pos, tgt, fov)
                    made += 1
            log(f"rendered {rid}")
        log(f"rendered {made} stills into {out_dir}")
        # top-down maps of every path
        reset_gearlings()
        sky.put((0.0, -200.0, 0.0), 0.0)
        tassel.location = RW.B((0.0, -200.0, 0.0))
        mats = {k: RW.new_mat(f"map-{k}", c, emission=True) for k, c in
                {"walk": (1.0, 0.55, 0.1), "bot": (0.1, 0.8, 1.0), "g14": (0.2, 1.0, 0.3), "sweep": (1.0, 0.2, 0.9),
                 "k14": (1.0, 0.95, 0.2), "jump": (1.0, 0.1, 0.1)}.items()}

        def line(pts, kind, lift_m=0.25):
            cu = bpy.data.curves.new(f"map-{kind}", "CURVE")
            cu.dimensions = "3D"
            cu.bevel_depth = 0.07
            spl = cu.splines.new("POLY")
            spl.points.add(len(pts) - 1)
            for i, p in enumerate(pts):
                b = RW.B((p[0], p[1] + lift_m, p[2]))
                spl.points[i].co = (b[0], b[1], b[2], 1.0)
            ob = bpy.data.objects.new(f"map-{kind}", cu)
            coll.objects.link(ob)
            cu.materials.append(mats[kind])
        for rid, doc in files.items():
            if rid.startswith("R"):
                for prt in doc["parts"]:
                    for wk in prt["walk"]:
                        start = SU[prt["setup"]]["p"]
                        line([start] + wk["points"], "walk")
        bot = files["bot"]
        for k, p in bot["paths"].items():
            if len(p["points"]) > 1:
                line(p["points"], "bot")
        for s in bot["k14_spots"]:
            line([SU["at-roost"]["p"]] + s["path"], "k14")
        for s in bot["jumps"]["coyote"]:
            f = np.array(s["from"])
            line([f, f + np.array(s["dir"]) * 2.0], "jump", 0.05)
        g14 = files["g14"]
        for s in g14["spots"]:
            for bpth in s["there"]:
                if bpth["on"] == "ground" and len(bpth["points"]) > 1:
                    line(bpth["points"], "g14", 0.15)
        for so in g14["solids"]:
            for wk in so["walks"]:
                line([SU[wk["setup"]]["p"]] + wk["points"] + [wk["beyond"]], "sweep", 0.35)
        cam.data.type = "ORTHO"
        for name, (cx, cz, size) in {"map-all": (-6.5, -9.5, 72.0), "map-bakery": (-22.0, 0.0, 22.0),
                                     "map-dock": (23.0, 12.0, 14.0), "map-roost": (0.0, 2.0, 18.0)}.items():
            cam.location = Vector((cx, -cz, 60.0))
            cam.rotation_mode = "XYZ"
            cam.rotation_euler = (0.0, 0.0, 0.0)
            cam.data.ortho_scale = size
            sc.render.filepath = os.path.join(out_dir, f"{name}.png")
            bpy.ops.render.render(write_still=True)
        log("rendered the maps")


# ------------------------------------------------------------------------------------------------------------

README = """# kit/routes/

The lead's fixed routes, spots and solids for the M1 roost piece, made before the builds start
(kit/m1-roost.yaml, kit_contents and capture_routes; kit/m1-scoring.yaml, feel.measures.list[G14-movement]). The
formats are in kit/harness/DESIGN.md, section 3, and `m1 kit-data --check` checks them. Every file carries the
SHA-256 of the ground's plain copy in kit/assets (manifest.json), the ground they were made on.

| File | What |
|---|---|
| R1-vista.json to R10-bakery.json | The capture routes R1 to R7, R9 and R10-bakery: camera samples, puppet walks, inputs, the bot's plan, stills, crops and (R10) K27's moments |
| bot.json | The bot's 12 paths for R7 and the check runs, K26's 20 jump points each way, K14's 10 pointing spots with their goals and walks |
| g14.json | The movement measure's spots (with each input's verbs and the bot's paths there and back) and solids (with the walks aimed through each) |
| k20-close.json | K20's four fixed close views at the edge and the islet, as a route file (four held cameras, one still each) |

How to read them:
- Positions are in the ground's frame (glTF axes: metres, +Y up, the origin at anchor.roost). A player position is
  its feet, on the surface.
- Camera samples come 60 a second (test_hook.functions[camera.play]), in part time from the part's start; `fov` is
  the vertical field of view in degrees. Between samples the camera moves straight.
- Puppet walks run from where the setup puts the player, through `points` at `speed` (m/s), from `at_ms`.
- Crops are in the CSS pixels of the 1600 by 900 test window (measurement.window); a crop with `still` '*' is taken
  from every still of its part.
- Each jump point in bot.json also has `there`: the bot's paths from at-roost's spot onto the bakery's roof (to the
  trellis's foot, up the trellis, onto the roof part), walked before the puppet walk to `from`. Every point is on the
  roof part's -Z edge, 3.6 m above open ground: the piece has no other ledge with ground below it.

How they were made and checked (tools/art/m1/routes/make_routes.py, run in Blender on the exported .glb files the
teams get, with the bakery's door open):
- Paths are planned on a 0.2 m grid of the walkable ground (no step over 0.3 m, no slope over 35 degrees) around
  the player's capsule (0.28 m round, 1.25 m tall), straight across the bakery's door, the yard's gate and the
  dock's stairs. Bot paths keep 0.3 m clear of every collision shape where the ground allows and have a point at
  least every 0.4 m; puppet walks keep 0.25 m; every path keeps at least 0.12 m, apart from the last steps into a
  spot that is itself tighter. Every path is then walked again exactly, and each bot path along the line the bot
  really takes (bot.ts: it turns for the next point 0.6 m early, and starts at the nearest point where its plan
  says so), from each place it can start.
- The foot's support is the highest walkable ground within 0.12 m of the capsule's centre line, as a capsule's
  round bottom rests on it. The dock's stair treads have thin gaps between their collision shapes, so a single ray
  straight down at a gap falls through to the ground below; a capsule can't.
- Every camera sample stays at least 0.3 m from every surface and outside every solid, and each route's subjects
  stay in frame and in view.
- K14's and R5's goals are listed only where they hold whatever the long-grass Gearlings' 2 m wander does and with
  the player 0.2 m off its spot.
- Each solid's walks meet that solid first, after a clear run of at least 0.5 m. Solids with no walk are those
  the player can't walk straight at from a setup without meeting something else first (the perches in front of
  the roost's low beam, the board in front of its bucket, the outside display in front of the shop window's posts
  and sills, the plinths along the bakery's front and right walls), and those on the dock's far deck, which the
  barrel blocks until it is pushed.
"""


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    write = "--write" in argv
    render_dir = os.path.expanduser(argv[argv.index("--render") + 1]) if "--render" in argv else None
    scale = float(argv[argv.index("--scale") + 1]) if "--scale" in argv else 0.5
    W = World()
    SU = setups(W)
    G = Grid(W, (-38.6, 30.8, -40.2, 20.8), 0.2, TOP, blocks=[(float(W.anc("rafi")[0]), float(W.anc("rafi")[2]), 0.3)])
    routes, info = make_routes(W, G, SU)
    bot, binfo = make_bot(W, G, SU)
    g14, ginfo = make_g14(W, G, SU)
    rinfo = check_routes(W, SU, info)
    files = dict(routes)
    files["bot"] = bot
    files["g14"] = g14
    names = {"K20-close": "k20-close"}
    files = {names.get(k, k): v for k, v in files.items()}
    ground = ground_copy(W)
    report = {"problems": PROBLEMS, "warnings": WARNINGS, "ground": ground, "routes": rinfo, "bot": binfo, "g14": ginfo,
              "r10": info["R10-bakery"]["moments"], "r5": info["R5-tassel"]["ask_way"], "seconds": round(time.time() - T0, 1)}
    rep_dir = render_dir or os.path.expanduser("~/ai-runs/kit-routes")
    os.makedirs(rep_dir, exist_ok=True)
    with open(os.path.join(rep_dir, "report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1, default=str)
    log(f"{len(PROBLEMS)} problems, {len(WARNINGS)} warnings; report in {rep_dir}/report.json")
    if write:
        if PROBLEMS:
            log("not writing: there are problems")
        elif not ground:
            log("not writing: kit/assets/manifest.json has no ground yet")
        else:
            write_all(files, ground)
            with open(os.path.join(OUT, "README.md"), "w", encoding="utf-8") as fh:
                fh.write(README)
    if render_dir:
        render_all(W, SU, files, info, render_dir, scale)


if __name__ == "__main__":
    main()
