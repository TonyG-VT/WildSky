"""The support measures the fit and the check share (round 5), so the fit can verify its own supports on the skin
with the same code the check uses. Everything here works on skin points (numpy, world metres, Blender axes: the
climber faces +X, its left is +Y, up is +Z), from Blender's deformed mesh (the check) or from climb_lib.Skin (the fit).

- depth_into: how deep skin is inside a solid (the referee's measure: radial inside a rung, rail or bracket, the
  nearest face inside a box), one function for the close-ups, the check and the fit.
- patches: a support on a surface is one connected patch of skin on the face it claims (mesh edges, welded across
  the glTF seams), at least as wide as its minimum size (from the character's measures).
- grip: the six tests of a grip on a bar, a rung or (round 6) a rail (seated on the README's bar line, closed as
  built, clear, across the fist, round 7 the forearm across the bar, round 8 the wrist inside its limits), with the
  bar's own axis, radius and length.
- edge hook, feet (rung, round 8: the sole touching the rung, the rung under the ball, the boot square to the rung
  and level across, its roll read from the sole's lowest skin slice by slice so the tread's grooves don't count;
  ground; roof: round 8, two thirds of the in-band sole on the roof's top), palms (round 6: with skin of the palm
  itself; round 7: on the same face as the hand's patch). Round 6 removed the crawl's knee, shin and torso supports.
- face: the face and hair against every rung and every hand, surface to surface (BVH trees of the skin's
  triangles; a crossing reads 0).
- the rules R1 (round 7: a hand alone never holds the child) and R4 on a frame's measured supports; round 8 the top
  clips' three points of contact.
"""
import math

import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import climb_lib as L

NEAR = 0.003             # m: a support's skin within this of its surface touches it
INTO = 0.002             # m: and goes no more than this into it
BAND_IN = 0.002          # m: a patch counts skin from this far inside its face ...
BAND_OUT = 0.003         # m: ... to this far outside it
SLIDE = 0.002            # m: a planted palm or foot moves no more than this while it stays
SEAT_M = 0.003           # m: a grip is seated when the bar's axis is this close to the README's bar line ...
SEAT_DEG = 5.0           # ... and this parallel to it
ENC_SHARE = 0.9          # a held grip's enclosure is at least this share of the grip's own reference enclosure
ENC_IN, ENC_OUT = 0.002, 0.005   # m: the enclosure counts a ray whose first hit is in this band round the surface
FACE_AIM, FACE_FAIL = 0.04, 0.02  # m: the face and hair this far from every rung and hand (aim; under FAIL fails)
FACING_DOWN = -0.5       # a sole vertex faces down when its normal's z is below this
FACING_BAR = -0.3        # a sole vertex faces a rung when its normal points this much toward the rung's axis
JOIN_SHARE = 0.05        # pieces of one support's skin within this share of the sole's width count as one patch (a
#                          boot sole's tread blocks lie apart by their grooves; round 5 measured the Skywright's at
#                          6 mm, 0.05 of its 120 mm sole; round 6 takes it from each boot's own width)
FOOT_SEAT_SHARE = 0.75   # round 7's footprint share (no longer part of the stance test: round 8 replaced it, see below;
#                          Body.seated_width is kept for the lead's diagnostics)
BONE_FRAC = (0.35, 0.95)  # a foot on a rung: the rung between these shares of the boot from the heel (not a toe cap or a
#                          heel: kept from round 6)
# round 8 (Grok round 7 S1 and the lead's boot measurements): a foot on a rung is four tests on the check's own sole
# (Body.sole), which the fit also seats the boot on: touching (the sole's closest skin within NEAR of the rung's
# surface, none more than INTO inside it), on the ball (BONE_FRAC), square (the sole's forward, seen from above, at most
# FOOT_SQUARE_DEG from square to the rung) and level across (the boot's roll about its own forward axis at most
# FOOT_ROLL_DEG, read from the sole's lowest skin slice by slice: boot_roll). Round 7's footprint swung between 31 and
# 94 mm with a few degrees of yaw on a level boot, as the tread blocks lined up with the bar or fell between it
FOOT_SQUARE_DEG = 25.0   # deg (25 itself passes)
FOOT_ROLL_DEG = 10.0     # deg: the roll line, chosen from diag_boot.py's sweep (round 8, both characters, both boots:
#                          level boots read 0.00 deg on all 7803 poses each, boots rolled 5 read 4.96-5.04, rolled 15
#                          and 25 read 15 and 25): 10 lies halfway between 5, which must pass, and 15, which must fail,
#                          5 degrees from each, far beyond the estimate's own error
ROLL_WINDOW = 0.12       # the roll's window along the boot either side of the rung's line, a share of the boot's length
#                          (26 mm on the Skywright's 218 mm boot, 25 on Rafi's: wider than the tread's block spacing)
ROLL_SLICE = 0.035       # the roll's slices across the boot, a share of the sole's width (4.2 mm on the Skywright's)
ROLL_MIN_SPAN = 0.4      # the slices that see sole skin in the window span at least this share of the sole's width
FOREARM_MIN_DEG = 45.0   # a grip (round 7, Grok round 6 finding 7): the forearm, elbow to wrist, at least this far from
#                          the bar's axis on every held frame (a hand stood up on a rail with the forearm down it holds
#                          nothing)
ROOF_SOLE_SHARE = 2.0 / 3.0   # a stance on the roof (round 7, Gemini round 6 F17): at least this share of the sole's
#                          length over the roof's top (round 6's crouch hung a third of the boot past the coping); round
#                          8 (Grok round 7): measured on the sole skin in the roof top's band, not the sole's outline
THREE_POINT_LIMBS = ("L_hand", "R_hand", "L_foot", "R_foot")
PALM_SHARE = 0.5         # a palm on a surface: skin of the palm itself at least this share of the knuckle span


def depth_into(P, kind, prm):
    """How deep each point is inside the solid (positive), minus its distance outside (negative): the referee's
    measure inside (radial in a cylinder, nearest face in a box), a true distance outside."""
    return L.Solids.depth(P, kind, prm)


def solid_of(solids, name):
    return next((k, p) for nm, k, p in solids.items if nm == name)


def deepest(P, solids, part_of=None, dz=0.0):
    """(depth m, solid name, vertex) of the deepest skin inside any solid, and per part (when part_of, an array of
    each vertex's part name, is given) the deepest of each part inside each kind of solid."""
    Q = P + np.array([0.0, 0.0, dz]) if dz else P
    best = (-1.0, None, -1)
    per = {}
    for nm, kind, prm in solids.items:
        d = depth_into(Q, kind, prm)
        i = int(np.argmax(d))
        if d[i] > best[0]:
            best = (float(d[i]), nm, i)
        if part_of is not None and d[i] > -0.004:
            over = d > -0.004
            for part in np.unique(part_of[over]):
                dd = np.where(part_of == part, d, -1.0)
                j = int(np.argmax(dd))
                key = "%s|%s" % (part, nm.split(".")[0])
                if key not in per or dd[j] > per[key][0]:
                    per[key] = (float(dd[j]), nm, j)
    return best, per


# ------------------------------------------------------------------------------------------------ topology
class Topology:
    """The skin's triangles and its edges between welded vertices (glTF splits a vertex where its texture or
    shading changes; welding by position, to 0.01 mm, makes the surface one connected piece again)."""

    def __init__(self, mesh):
        me = mesh.data
        me.calc_loop_triangles()
        self.tris = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        _, weld = np.unique(np.round(co.reshape(-1, 3) * 1e5).astype(np.int64), axis=0, return_inverse=True)
        self.weld = weld.ravel()
        self.nv = len(me.vertices)
        T = self.weld[self.tris]
        e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        e = e[e[:, 0] != e[:, 1]]
        self.edges = np.unique(np.sort(e, axis=1), axis=0)          # welded vertex ids

    def normals(self, P):
        """Vertex normals of the posed skin (area-weighted face normals, shared across welded copies)."""
        a, b, c = P[self.tris[:, 0]], P[self.tris[:, 1]], P[self.tris[:, 2]]
        fn = np.cross(b - a, c - a)
        acc = np.zeros((self.weld.max() + 1, 3))
        for k in range(3):
            np.add.at(acc, self.weld[self.tris[:, k]], fn)
        n = acc[self.weld]
        ln = np.linalg.norm(n, axis=1)
        return n / np.maximum(ln, 1e-12)[:, None]

    def tris_within(self, mask):
        return self.tris[mask[self.tris].all(1)]

    def components(self, sel, P=None, join_m=0.0):
        """The connected pieces of the selected vertices (a boolean array over the skin's vertices), as a list of
        vertex index arrays, largest first: joined by the skin's own edges and, with join_m > 0 (and P, the posed
        skin), also wherever two selected vertices lie within join_m of each other (a boot's tread blocks, apart by
        their grooves, are one footprint; two touches further apart than join_m stay two)."""
        idx = np.nonzero(sel)[0]
        if not len(idx):
            return []
        w = self.weld[idx]
        uw, inv = np.unique(w, return_inverse=True)
        inv = inv.ravel()
        loc = -np.ones(self.weld.max() + 1, dtype=np.int64)
        loc[uw] = np.arange(len(uw))
        e = self.edges
        keep = (loc[e[:, 0]] >= 0) & (loc[e[:, 1]] >= 0)
        a, b = loc[e[keep, 0]], loc[e[keep, 1]]
        if join_m > 0 and P is not None and len(uw) > 1:
            Q = np.zeros((len(uw), 3))
            Q[inv] = P[idx]
            ea, eb = [a], [b]
            for i in range(0, len(Q), 400):
                d = np.linalg.norm(Q[i:i + 400, None, :] - Q[None, :, :], axis=2)
                ii, jj = np.nonzero(d <= join_m)
                ea.append(ii + i)
                eb.append(jj)
            a, b = np.concatenate(ea), np.concatenate(eb)
        lab = np.arange(len(uw))
        for _ in range(200):
            m = np.minimum(lab[a], lab[b])
            new = lab.copy()
            np.minimum.at(new, a, m)
            np.minimum.at(new, b, m)
            new = new[new]
            if np.array_equal(new, lab):
                break
            lab = new
        vl = lab[inv]
        out = [idx[vl == k] for k in np.unique(vl)]
        out.sort(key=len, reverse=True)
        return out


def footprint(topo, P, sel, join_m):
    """A support's footprint along a rung (round 7, Grok round 6 S1): the length along Y covered by every in-band piece
    of its skin, the union of the pieces' Y ranges (not only the largest piece: a tread's grooves split a planted
    sole). Returns (length m, pieces)."""
    comps = topo.components(sel, P, join_m)
    iv = sorted((float(P[c, 1].min()), float(P[c, 1].max())) for c in comps)
    tot, lo, hi = 0.0, None, None
    for a, b in iv:
        if lo is None:
            lo, hi = a, b
        elif a <= hi:
            hi = max(hi, b)
        else:
            tot += hi - lo
            lo, hi = a, b
    if lo is not None:
        tot += hi - lo
    return tot, len(comps)


def diameter(Q):
    """The largest distance between two of the points (all of them; above 3000 points an even sample on a 2 mm
    grid, which can only miss by its own cell)."""
    if len(Q) < 2:
        return 0.0
    if len(Q) > 3000:
        _, keep = np.unique(np.floor(Q / 0.002).astype(np.int64), axis=0, return_index=True)
        Q = Q[keep]
    best = 0.0
    for i in range(0, len(Q), 500):
        d = np.linalg.norm(Q[i:i + 500, None, :] - Q[None, :, :], axis=2)
        best = max(best, float(d.max()))
    return best


def lower_line(xs, ys, tol=0.001):
    """The line under the points (round 8, the boot's roll): of the edges of their lower convex hull, the one the most
    points rest on (within tol of it), then the one lying closest under them all (the least summed height of the
    points over it). A sole's tread blocks rest on that line and its grooves stand above it; diag_boot.py found that
    the closest line alone tilts toward a toe cap's raised slices (Rafi's boot read 4.8 degrees at 0.9 of the boot,
    turned 18-25 degrees), while the most-supported edge stays on the flat of the sole. Returns (slope, intercept), or
    None with fewer than two distinct xs."""
    pts = sorted(set(zip((float(v) for v in xs), (float(v) for v in ys))))
    if len(set(p[0] for p in pts)) < 2:
        return None
    hull = []
    for p in pts:
        while len(hull) >= 2 and ((hull[-1][0] - hull[-2][0]) * (p[1] - hull[-2][1]) -
                                  (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0])) <= 0.0:
            hull.pop()
        hull.append(p)
    X, Y = np.array([p[0] for p in pts]), np.array([p[1] for p in pts])
    best = None
    for (x0, y0), (x1, y1) in zip(hull, hull[1:]):
        if x1 - x0 < max(1e-12, 0.1 * (X.max() - X.min())):      # (no near-vertical edge between two close points)
            continue
        m = (y1 - y0) / (x1 - x0)
        res = Y - (y0 + m * (X - x0))
        key = (-int((res <= tol).sum()), float(res.sum()))
        if best is None or key < best[0]:
            best = (key, m, y0 - m * x0)
    return None if best is None else (best[1], best[2])


# ------------------------------------------------------------------------------------------------ the body's sets
class Body:
    """The skin's vertex sets for the supports and their minimum patch sizes, from the character's own measures.
    wmask(bone_names, min_w): the vertices whose summed (top-4, normalised) weight on those bones is at least min_w
    (climb_lib.Skin.mask_of in the fit, climb_lib.weight_mask in the check: the same sets). P_rest: the skin at
    rest (world); J_rest: each bone's rest head (world); ch: character.json; foot_rest (round 7): each side's foot
    bone's rest world matrix, for the boot's seated width on a bar."""

    def __init__(self, topo, rg, wmask, P_rest, J_rest, ch, foot_rest=None):
        self.topo, self.rg, self.ch = topo, rg, ch
        B = rg.b
        n0 = topo.normals(P_rest)
        floor = float(P_rest[:, 2].min())
        self.hand, self.palm, self.fingers, self.boot, self.sole, self.leg, self.arm = {}, {}, {}, {}, {}, {}, {}
        self.hand_tris, self.knuckle_span = {}, {}
        for x in ("L", "R"):
            self.hand[x] = wmask([B(x, "hand")] + rg.fingers(x), 0.5)
            self.palm[x] = wmask([B(x, "hand")], 0.5)                      # the palm itself (round 6, Grok S2)
            self.fingers[x] = wmask(rg.fingers(x), 0.5)
            self.boot[x] = wmask([B(x, "foot"), B(x, "toe")], 0.5)
            # the sole: boot skin at the bottom of the boot at rest (within 8 mm of the floor), facing down
            self.sole[x] = self.boot[x] & (P_rest[:, 2] <= floor + 0.008) & (n0[:, 2] < FACING_DOWN)
            legb = [B(x, "thigh"), B(x, "calf"), B(x, "knee_share")] + B(x, "thigh_twist") + B(x, "calf_twist")
            self.leg[x] = wmask(legb, 0.2)
            self.arm[x] = wmask([B(x, "upperarm"), B(x, "forearm"), B(x, "elbow_share")] + B(x, "upperarm_twist") +
                                B(x, "forearm_twist"), 0.3)
            self.hand_tris[x] = topo.tris_within(self.hand[x])
            self.knuckle_span[x] = float(np.linalg.norm(np.array(J_rest[rg.finger(x, "index")[0]]) -
                                                        np.array(J_rest[rg.finger(x, "pinky")[0]])))
        self.face = wmask([rg.head] + rg.head_parts, 0.5)                     # the face and hair
        self.face_tris = topo.tris_within(self.face)
        # minimum patch sizes and the other lengths the measures use, from the character's measures (round 6:
        # nothing fixed to one rig; reported by the check)
        sd = {x: ch["side"][x] for x in ("L", "R")}
        sole_w = min(sd[x]["sole"]["width"] for x in ("L", "R"))
        self.join_m = round(JOIN_SHARE * sole_w, 4)
        self.knuckle_near = {x: self.knuckle_span[x] for x in ("L", "R")}
        self.min_size = dict(
            palm=round(PALM_SHARE * min(self.knuckle_span.values()), 4),
            foot=round(0.4 * min(sd[x]["sole"]["length"] for x in ("L", "R")), 4))
        self.min_size_why = dict(
            palm="skin of the palm itself (the hand bone's), at least half the knuckle span (index to little-finger "
                 "knuckle, %.1f mm), on the same face as the hand's patch" % (1000 * min(self.knuckle_span.values())),
            foot="0.4 of the sole's length; on the roof, at least %.2f of the sole's length over the roof's top" %
                 ROOF_SOLE_SHARE,
            foot_rung="four tests on the sole (boot skin within 8 mm of the floor at rest, facing down): touching (its "
                      "closest skin within %.0f mm of the rung's surface, none more than %.0f mm inside it); on the ball "
                      "(the rung between %.2f and %.2f of the boot from the heel, where the rung's axis passes under "
                      "the boot's centre line); square (the sole's forward, seen from above, at most %g deg from square "
                      "to the rung); level across (the boot's roll about its own forward axis at most %g deg: in slices "
                      "%.3f of the sole's width wide across the boot, the sole's lowest skin within %.2f of the boot's "
                      "length either side of the rung's line, measured from the level sole plane; the slope of the "
                      "line under those lows)" % (1000 * NEAR, 1000 * INTO, BONE_FRAC[0], BONE_FRAC[1], FOOT_SQUARE_DEG,
                                                  FOOT_ROLL_DEG, ROLL_SLICE, ROLL_WINDOW),
            join="pieces of one support's skin within %.2f of the sole's width (%.1f mm) are one patch (the boot's "
                 "tread blocks)" % (JOIN_SHARE, 1000 * self.join_m),
            knuckles="a grip's index and little-finger knuckles within one knuckle span of the bar's surface",
            forearm="a grip's forearm (elbow to wrist) at least %g degrees from the bar's axis" % FOREARM_MIN_DEG,
            wrist="a grip's wrist inside its limits (turn, extension, flexion, ulnar and radial bend: the rig map's "
                  "wrist_limit) on every held frame (round 8)")
        self.counts = {k: (int(v.sum()) if isinstance(v, np.ndarray) else {x: int(m.sum()) for x, m in v.items()})
                       for k, v in dict(hand=self.hand, palm=self.palm, sole=self.sole, face=self.face).items()}
        # round 7: each boot's sole in its foot bone's frame (rest; it moves rigidly with the foot while the toe is
        # straight, as on a stance), for its seated width on a bar
        self.sole_local, self.foot_scale, self._seat, self.sole_rest_e = {}, {}, {}, {}
        for x in ("L", "R"):
            if not foot_rest or x not in foot_rest:
                continue
            Mf = foot_rest[x]
            Mi = np.array(Mf.inverted())
            idx = np.nonzero(self.sole[x])[0]
            R = np.array(Mf.to_3x3().normalized())
            self.sole_local[x] = (idx, P_rest[idx] @ Mi[:3, :3].T + Mi[:3, 3], n0[idx] @ R)
            self.foot_scale[x] = float(Mf.to_scale()[0])
            # round 8: each sole vertex's height over the level sole plane with the boot standing level at rest (the
            # boot's own shape: its tread, arch and toe spring), so the roll reads how far the boot has rolled from it
            sd = ch["side"][x]["sole"]
            f = (Mf.to_quaternion().normalized() @ Vector(sd["forward"])).normalized()
            h = Vector((0.0, 0.0, 1.0)).cross(f).normalized()
            self.sole_rest_e[x] = (P_rest[idx] - np.array(Mf @ Vector(sd["point"]))) @ np.array(f.cross(h).normalized())

    def seated_width(self, x, frac, pitch_deg, r):
        """The boot's seated width (round 7): the footprint along the bar (footprint(), the same band and facing test
        as a stance) of the boot's sole laid level across on a bar of radius r (its axis along Y, square to the
        boot), the bar under the sole's line at frac of the boot from the heel, the sole pitched toes-up by pitch_deg
        and touching the bar. 0 when it can't be measured (no foot matrices given, or frac off the sole)."""
        if x not in self.sole_local or not 0.0 <= frac <= 1.0:
            return 0.0
        key = (x, round(frac * 50) / 50.0, int(round(pitch_deg)), round(r, 4))
        if key in self._seat:
            return self._seat[key]
        sd = self.ch["side"][x]["sole"]
        idx, Pl, Nl = self.sole_local[x]
        f_l = Vector(sd["forward"]).normalized()
        d_l = Vector(sd["down"])
        d_l = (d_l - f_l * d_l.dot(f_l)).normalized()
        p = math.radians(key[2])
        f_w = Vector((math.cos(p), 0.0, math.sin(p)))
        d_w = Vector((math.sin(p), 0.0, -math.cos(p)))
        A = Matrix((f_l, d_l, f_l.cross(d_l))).transposed()
        Bm = Matrix((f_w, d_w, f_w.cross(d_w))).transposed()
        R = np.array(Bm @ A.transposed())
        sig = self.foot_scale[x]
        W = sig * (Pl @ R.T)
        Nw = Nl @ R.T
        u = sd["heel_u"] + key[1] * (sd["toe_u"] - sd["heel_u"])
        p_l = Vector(sd["point"])
        c = sig * (R @ np.array(p_l + f_l * (u - p_l.dot(f_l))))
        ax = c + np.array(d_w) * r                     # the bar's axis under the sole's line, touching it
        for _ in range(12):
            dx, dz = W[:, 0] - ax[0], W[:, 2] - ax[2]
            dist = np.hypot(dx, dz)
            d = dist - r
            i = int(np.argmin(d))
            if abs(d[i]) < 1e-5:
                break
            ax[0] += dx[i] / max(dist[i], 1e-9) * d[i]
            ax[2] += dz[i] / max(dist[i], 1e-9) * d[i]
        d = np.hypot(W[:, 0] - ax[0], W[:, 2] - ax[2]) - r
        rad = W - ax
        rad[:, 1] = 0.0
        facing = (Nw * rad).sum(1) / np.maximum(np.linalg.norm(rad, axis=1), 1e-9)
        keep = (d >= -BAND_IN) & (d <= BAND_OUT) & (facing < FACING_BAR)
        Pfull = np.zeros((self.topo.nv, 3))
        Pfull[idx] = W
        sel = np.zeros(self.topo.nv, dtype=bool)
        sel[idx[keep]] = True
        w = footprint(self.topo, Pfull, sel, self.join_m)[0] if keep.any() else 0.0
        self._seat[key] = w
        return w

    def seated_report(self, r):
        """Each boot's seated width at its ball (the place a stance puts the rung) and 3 degrees toes up (m)."""
        out = {}
        for x in self.sole_local:
            sd = self.ch["side"][x]["sole"]
            frac = (sd["ball_u"] - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
            out[x] = dict(at=round(frac, 3), pitch_deg=3.0, seated_mm=round(1000 * self.seated_width(x, frac, 3.0, r), 1))
        return out


def _xr(Q):
    return (float(Q[:, 0].min()), float(Q[:, 0].max())) if len(Q) else None


# ------------------------------------------------------------------------------------------------ the measures
class Measures:
    """Each support's measure on posed skin P (and the posed bones M, world matrices, where it needs them). Each
    returns (holds, detail, the contact's x range seen from the side or None)."""

    def __init__(self, body, sp, solids, bars=None, ref_enc=None, sole=None, wrist=None):
        self.b, self.sp, self.solids = body, sp, solids
        self.roof = solid_of(solids, "roof")[1]
        self.ground = solid_of(solids, "ground")[1]
        self.bars = bars or {}            # per hand: (centre, direction) of the README's grip bar, PalmSocket axes
        self.ref_enc = ref_enc or {}      # per hand: the grip's own enclosure on that bar (grip_probe.py)
        self.sole = sole                  # per side: character.json's sole (heel, toe, point, forward)
        self.span = sp["rail_y"] - sp["rail_r"]
        # round 8 (the brief's section 1.2): a grip's sixth test, the wrist inside its limits: dict(sk: the skeleton
        # (climb_lib.Skel), hinge: per side the elbow's hinge at rest, limit: the rig map's wrist limits)
        self.wrist = wrist

    # -------------------------------------------------------------------------------------------- surfaces
    def top_patch(self, P, mask, box, kind, normals=None):
        """A support lying on a box's top face: the mask's skin from BAND_IN under the top to BAND_OUT over it,
        inside the face, as one connected patch at least min_size[kind] across, and none of the mask's skin more
        than INTO inside the box. normals: the sole must face down (feet)."""
        lo, hi = box
        z = hi[2]
        inface = mask & (P[:, 0] >= lo[0]) & (P[:, 0] <= hi[0]) & (P[:, 1] >= lo[1]) & (P[:, 1] <= hi[1])
        sel = inface & (P[:, 2] >= z - BAND_IN) & (P[:, 2] <= z + BAND_OUT)
        if normals is not None:
            sel &= normals[:, 2] < FACING_DOWN
        comps = self.b.topo.components(sel, P, self.b.join_m)
        big = comps[0] if comps else np.zeros(0, dtype=np.int64)
        size = diameter(P[big]) if len(big) else 0.0
        deep = float(depth_into(P[mask], "box", box).max()) if mask.any() else -1.0
        gap = float((P[inface, 2] - z).min()) if inface.any() else None
        need = self.b.min_size[kind]
        ok = size >= need and deep <= INTO
        # the x range seen from the side (R4): all of this support's skin on the face (a boot touches with its heel
        # and its ball, apart by the arch; the size test above is on the largest single patch)
        ys = P[sel][:, 1] if sel.any() else np.zeros(0)
        return ok, dict(patch_mm=round(1000 * size, 1), min_mm=round(1000 * need, 1), deepest_mm=round(1000 * deep, 2),
                        gap_mm=None if gap is None else round(1000 * gap, 2), points=int(len(big)),
                        pieces=len(comps),
                        y_range=[round(float(ys.min()), 4), round(float(ys.max()), 4)] if len(ys) else None), \
            _xr(P[sel]), P[big]

    def palm_roof(self, P, x):
        """A palm on the roof (round 6, Grok S2): the hand's patch on the top face must include skin of the palm
        itself (the hand bone's) at least the palm's minimum size across, not only fingertips; round 7 (Grok round 6,
        finding 6): that palm skin on the same face as the hand's patch (inside the top face's own extent, in its
        band), not merely at the roof's height beside the slab."""
        ok, det, xr, pts = self.top_patch(P, self.b.hand[x], self.roof, "palm")
        lo, hi = self.roof
        z = hi[2]
        pm = self.b.palm[x] & (P[:, 2] >= z - BAND_IN) & (P[:, 2] <= z + BAND_OUT) & \
            (P[:, 0] >= lo[0]) & (P[:, 0] <= hi[0]) & (P[:, 1] >= lo[1]) & (P[:, 1] <= hi[1])
        comps = self.b.topo.components(pm, P, self.b.join_m)
        own = diameter(P[comps[0]]) if comps else 0.0
        det["palm_skin_mm"] = round(1000 * own, 1)
        return ok and own >= self.b.min_size["palm"], det, xr, pts

    def foot_flat(self, P, x, where, normals, M=None, foot_bone=None):
        """A foot on the ground or the roof: its sole's skin, facing down, on the top face; no boot skin more than
        INTO into it. Round 7 (Gemini round 6 F17): on the roof, at least ROOF_SOLE_SHARE of the sole's length (along
        the boot) over the roof's top, so a boot hanging past the coping's edge is not a stance."""
        box = self.roof if where == "roof" else self.ground
        ok, det, xr, pts = self.top_patch(P, self.b.sole[x], box, "foot", normals)
        deep = float(depth_into(P[self.b.boot[x]], "box", box).max())
        det["boot_deepest_mm"] = round(1000 * deep, 2)
        ok = ok and deep <= INTO
        if where == "roof" and M is not None and foot_bone is not None:
            share = self.on_roof_share(P, x, M[foot_bone], normals)
            det["on_roof_share"] = round(share, 3)
            ok = ok and share >= ROOF_SOLE_SHARE
        return ok, det, xr, pts

    def on_roof_share(self, P, x, Mf, normals=None):
        """The share of the boot's sole length (along the boot, seen from above) that lies on the roof's top face: round
        8 (Grok round 7), the length the sole skin in the top face's band covers (the skin top_patch selects: inside
        the face, from BAND_IN under it to BAND_OUT over it, facing down), over the whole sole's length (round 7 took
        the sole's outline over the face's rectangle whatever its height, and read 1.0 with the sole 5-6 mm off it)."""
        lo, hi = self.roof
        f = (Mf.to_quaternion().normalized() @ Vector(self.sole[x]["forward"])).normalized()
        fh = np.array((f.x, f.y, 0.0))
        if np.linalg.norm(fh) < 1e-6:
            return 0.0
        fh /= np.linalg.norm(fh)
        sole = self.b.sole[x]
        Q = P[sole]
        s = Q @ fh
        whole = float(np.ptp(s)) if len(s) else 0.0
        z = hi[2]
        on = (Q[:, 0] >= lo[0]) & (Q[:, 0] <= hi[0]) & (Q[:, 1] >= lo[1]) & (Q[:, 1] <= hi[1]) & \
            (Q[:, 2] >= z - BAND_IN) & (Q[:, 2] <= z + BAND_OUT)
        if normals is not None:
            on &= normals[sole][:, 2] < FACING_DOWN
        return float(np.ptp(s[on])) / whole if whole > 1e-6 and on.sum() > 1 else 0.0

    def edge_hook(self, P, x):
        """Fingers hooked over the coping's edge: one connected piece of one hand's finger skin (mesh edges only: no
        merging across fingers) within NEAR of both the top face and the front face, inside the roof's width, and
        no finger skin more than INTO into the coping."""
        lo, hi = self.roof
        m = self.b.fingers[x]
        d = depth_into(P, "box", self.roof)
        near = m & (d >= -NEAR) & (d <= INTO) & (np.abs(P[:, 1]) <= hi[1]) & (P[:, 0] <= lo[0] + 0.05) & \
            (P[:, 2] >= hi[2] - 0.05)
        top = (np.abs(P[:, 2] - hi[2]) <= NEAR) & (P[:, 0] >= lo[0] - NEAR)
        front = (np.abs(P[:, 0] - lo[0]) <= NEAR) & (P[:, 2] <= hi[2] + NEAR)
        hook = None
        for c in self.b.topo.components(near):
            if top[c].any() and front[c].any():
                hook = c
                break
        deep = float(d[m].max())
        ok = hook is not None and deep <= INTO
        return ok, dict(hooked=hook is not None, points=0 if hook is None else int(len(hook)),
                        deepest_mm=round(1000 * deep, 2)), (_xr(P[hook]) if hook is not None else None), \
            (P[hook] if hook is not None else None)

    # -------------------------------------------------------------------------------------------- bars
    def bar(self, kind, which):
        """A bar a hand or foot can hold (round 6): rung k (along Y) or the rail on side "L"/"R" (along Z, from the
        ground to its top past the roof). dict(a: its axis's index, o: a point on its axis, ax: its direction, r,
        lo/hi: its extent along the axis, name)."""
        sp = self.sp
        if kind == "rail":
            yc = L.rail_y(sp, which)
            return dict(a=2, o=Vector((sp["rung_x"], yc, 0.0)), ax=Vector((0.0, 0.0, 1.0)), r=sp["rail_r"],
                        lo=0.0, hi=L.rail_top(sp), name="rail.%s" % which, inner=(sp["rail_r"], L.rail_top(sp)))
        zc = L.rung_z(sp, which)
        return dict(a=1, o=Vector((sp["rung_x"], 0.0, zc)), ax=Vector((0.0, 1.0, 0.0)), r=sp["rung_r"],
                    lo=-sp["rail_y"], hi=sp["rail_y"], name="rung.%02d" % which, inner=(-self.span, self.span))

    @staticmethod
    def bar_gap(Q, bar):
        """Each point's distance to the bar's round surface (negative inside); points past the bar's ends far."""
        o, a = bar["o"], bar["a"]
        b, c = [i for i in range(3) if i != a]
        d = np.hypot(Q[:, b] - o[b], Q[:, c] - o[c]) - bar["r"]
        d[(Q[:, a] < bar["lo"]) | (Q[:, a] > bar["hi"])] = 1.0
        return d

    def rung_gap(self, Q, k):
        return self.bar_gap(Q, self.bar("rung", k))

    def boot_axes(self, Mf, x):
        """The boot's own axes on a frame, world (round 8): its sole's forward (heel to toe), down and side (forward x
        down: the boot's left), from the foot bone's turn and character.json's sole, and the sole's reference point
        (under the ankle)."""
        sd = self.sole[x]
        R = Mf.to_quaternion().normalized()
        f_l = Vector(sd["forward"]).normalized()
        d_l = Vector(sd["down"])
        d_l = (d_l - f_l * d_l.dot(f_l)).normalized()
        f, d = (R @ f_l).normalized(), (R @ d_l).normalized()
        return f, d, f.cross(d).normalized(), Mf @ Vector(sd["point"])

    def rung_cross(self, Mf, x, k):
        """Where rung k's axis passes under the boot's centre line seen from above (round 8; round 7 took the rung's
        point level with the sole's reference point, which reads a turned boot's place short by the turn's cosine
        squared): (the point on the rung's axis there, the place along the boot from the heel, 0 to 1, of the centre
        line's point straight above it)."""
        sd = self.sole[x]
        f, _, _, O = self.boot_axes(Mf, x)
        t = (self.sp["rung_x"] - O.x) / f.x if abs(f.x) > 1e-6 else 0.0
        Cw = O + f * t
        A = Vector((self.sp["rung_x"], Cw.y, L.rung_z(self.sp, k)))
        u = (Mf.inverted() @ Cw).dot(Vector(sd["forward"]).normalized())
        return A, (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])

    def boot_roll(self, Q, g, Mf, x, k):
        """The boot's roll about its own forward axis (deg; + its left side up), read from its sole skin Q (world) near
        rung k (round 8, the brief's section 1.1). In slices across the boot (along its own side axis, ROLL_SLICE of
        the sole's width wide), the sole's lowest skin within ROLL_WINDOW of the boot's length either side of where the
        rung's line crosses that slice: a groove at the rung's line doesn't count, the tread block beside it does;
        then the line under those per-slice lows (lower_line); its slope is the roll. Each low is measured from the
        level sole plane (the plane of the boot's forward and the horizontal square to it), not as a gap to the rung's
        surface: a level sole on a boot both turned and pitched rises along the rung by the turn's tangent times the
        pitch's (2.8 degrees at 25 and 6; diag_boot.py found the gaps reading up to 17 degrees on level boots, reported
        as roll_raw); and against that same skin's height on the boot standing level at rest (Body.sole_rest_e), so
        the boot's own shape doesn't count either (the first version read 4.8 degrees on Rafi's level left boot with
        the rung at 0.87-0.90 and the boot turned 18-25, where the window reaches his toe spring). g: each point's gap
        to the rung's surface. Returns (deg or None when the slices that see the sole span less than ROLL_MIN_SPAN of
        its width, raw deg, slices, their span as a share of the width)."""
        sd = self.sole[x]
        f, _, s, O = self.boot_axes(Mf, x)
        h = Vector((0.0, 0.0, 1.0)).cross(f)
        h = h.normalized() if h.length > 1e-6 else s
        n_up = f.cross(h).normalized()
        rel = Q - np.array(O)
        u, v, e = rel @ np.array(f), rel @ np.array(s), rel @ np.array(n_up)
        if abs(s.y) < 0.2:                  # (the boot turned along the rung: no slice crosses it; square fails)
            return None, None, 0, 0.0
        A0 = np.array((self.sp["rung_x"], 0.0, L.rung_z(self.sp, k))) - np.array(O)
        uc = float(A0 @ np.array(f)) + (v - float(A0 @ np.array(s))) * f.y / s.y
        width = self.b.ch["side"][x]["sole"]["width"]
        win = ROLL_WINDOW * self.b.ch["side"][x]["sole"]["length"]
        keep = np.abs(u - uc) <= win
        if keep.sum() < 3:
            return None, None, 0, 0.0
        w_s = ROLL_SLICE * width
        bins = np.floor((v[keep] - v[keep].min()) / w_s).astype(int)
        vk, ek, gk = v[keep], e[keep], g[keep]
        er = self.b.sole_rest_e.get(x)
        dk = (e - er)[keep] if er is not None and len(er) == len(e) else ek
        lows, raws = [], []
        for bi in np.unique(bins):
            m = bins == bi
            i = int(np.argmin(np.where(m, ek, np.inf)))
            j = int(np.argmin(np.where(m, gk, np.inf)))
            lows.append((vk[i], dk[i]))
            raws.append((vk[j], gk[j]))
        span = (max(p[0] for p in lows) - min(p[0] for p in lows)) / width if lows else 0.0
        ln, lr = lower_line([p[0] for p in lows], [p[1] for p in lows]), \
            lower_line([p[0] for p in raws], [p[1] for p in raws])
        deg = None if ln is None or span < ROLL_MIN_SPAN else math.degrees(math.asin(max(-1.0, min(1.0, ln[0]))))
        raw = None if lr is None else math.degrees(math.asin(max(-1.0, min(1.0, lr[0]))))
        return deg, raw, len(lows), span

    def foot_rung(self, P, M, foot_bone, x, k, normals=None):
        """A foot standing on rung k (round 8, the brief's section 1.1, Grok round 7 S1): four tests on the check's own
        sole (Body.sole), the set the fit seats the boot on: touching (the sole's closest skin within NEAR of the
        rung's surface, none more than INTO inside it), on the ball (the rung's axis under the boot's centre line
        between BONE_FRAC of the boot from the heel), square (the sole's forward, seen from above, at most
        FOOT_SQUARE_DEG from square to the rung) and level across (boot_roll at most FOOT_ROLL_DEG). Round 7's
        footprint against a seated width swung with the tread's blocks and passed a boot lying along the rung. The x
        range for R4 is the sole's skin in the band round the rung's surface, facing it."""
        bar = self.bar("rung", k)
        sole = self.b.sole[x]
        Q = P[sole]
        g = self.bar_gap(Q, bar)
        gmin = float(g.min()) if len(g) else 1.0
        Mf = M[foot_bone]
        f, _, _, _ = self.boot_axes(Mf, x)
        _, frac = self.rung_cross(Mf, x, k)
        yaw = math.degrees(math.atan2(f.y, f.x))
        pitch = math.degrees(math.asin(max(-1.0, min(1.0, f.z))))
        roll, raw, nsl, spn = self.boot_roll(Q, g, Mf, x, k)
        tests = dict(touching=-INTO <= gmin <= NEAR, ball=BONE_FRAC[0] <= frac <= BONE_FRAC[1],
                     square=abs(yaw) <= FOOT_SQUARE_DEG + 1e-3,     # (mathutils' single precision: 25 passes)
                     level=roll is not None and abs(roll) <= FOOT_ROLL_DEG)
        ok = all(tests.values())
        dall = self.bar_gap(P, bar)
        sel = sole & (dall >= -BAND_IN) & (dall <= BAND_OUT)
        if normals is not None:
            o = bar["o"]
            rad = P - np.array(o)
            rad[:, 1] = 0.0                                    # (toward the rung's axis, square to it)
            rn = np.linalg.norm(rad, axis=1)
            facing = (normals * rad).sum(1) / np.maximum(rn, 1e-9)
            sel &= facing < FACING_BAR
        return ok, dict(gap_mm=round(1000 * gmin, 2), along_boot=round(frac, 3), yaw_deg=round(yaw, 1),
                        pitch_deg=round(pitch, 1), roll_deg=None if roll is None else round(roll, 2),
                        roll_raw_deg=None if raw is None else round(raw, 2), slices=nsl, slice_span=round(spn, 2),
                        failing=[t for t, v in tests.items() if not v]), _xr(P[sel]), P[sel]

    def wrist_of(self, M, rg, x):
        """The wrist's angles on this frame against their limits (round 8): (inside the limits, dict of the five
        angles in deg, the worst angle's name, its share of its limit). None without the wrist's setup."""
        if not self.wrist:
            return None
        tw, ext, side = L.wrist_angles(self.wrist["sk"], M, rg, x, self.wrist["hinge"][x])
        vals = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side),
                    ulnar=max(0.0, -side))
        lim = self.wrist["limit"]
        worst = max(vals, key=lambda k_: vals[k_] / lim[k_])
        return all(vals[k_] <= lim[k_] for k_ in vals), vals, worst, vals[worst] / lim[worst]

    def grip(self, P, M, rg, x, k, kind="rung"):
        """A hand holding a bar (rung k, or with kind "rail" the rail on side k), the six tests: seated (the bar's
        axis within SEAT_M and SEAT_DEG of the README's bar line, in the PalmSocket's axes), closed as built
        (enclosure at least ENC_SHARE of the grip's own reference on a bar of this radius), clear (no hand skin more
        than INTO into the bar), across the fist (the index and little knuckles both on the bar's length, inside the
        rails or below the rail's top, and within one knuckle span of the bar's surface), round 7 the forearm across
        the bar (elbow to wrist at least FOREARM_MIN_DEG from the bar's axis), and round 8 the wrist inside its limits
        (Grok round 7: a rail grip passed the forearm's test with the wrist at 162 degrees ulnar)."""
        bar = self.bar(kind, k)
        o, ax, a = bar["o"], bar["ax"], bar["a"]
        Ms = M[rg.b(x, "palm_socket")]
        Rs = L.rot_of(Ms)
        c_s, d_s = self.bars[x]
        c_w = Ms.translation + Rs @ Vector(c_s)
        d_w = (Rs @ Vector(d_s)).normalized()
        rel = c_w - o
        seat_m = (rel - ax * rel.dot(ax)).length
        seat_deg = math.degrees(math.acos(min(1.0, abs(d_w.dot(ax)))))
        seated = seat_m <= SEAT_M and seat_deg <= SEAT_DEG
        ki = M[rg.finger(x, "index")[0]].translation
        kp = M[rg.finger(x, "pinky")[0]].translation
        lo, hi = sorted(((ki - o).dot(ax), (kp - o).dot(ax)))
        enc = L.enclosure(P, self.b.hand_tris[x], tuple(o), tuple(ax), bar["r"], lo, hi, 9, 72, ENC_IN, ENC_OUT)
        ref = self.ref_enc.get(x)
        if isinstance(ref, dict):                        # (per bar radius: the reference measured on that bar)
            ref = ref.get("%.4f" % bar["r"])
        closed = ref is not None and enc[0] >= ENC_SHARE * ref
        Q = P[self.b.hand[x]]
        d = self.bar_gap(Q, bar)
        hin = float(-d.min())
        clear = hin <= INTO
        near_k = max(((v - o) - ax * (v - o).dot(ax)).length for v in (ki, kp))
        lo_in, hi_in = bar["inner"]
        across = lo >= lo_in and hi <= hi_in and near_k < bar["r"] + self.b.knuckle_near[x]
        fdeg = forearm_angle(M, rg, x, ax)
        forearm = fdeg >= FOREARM_MIN_DEG
        wr = self.wrist_of(M, rg, x)
        wrist = True if wr is None else wr[0]
        ok = seated and closed and clear and across and forearm and wrist
        det = dict(seated=seated, seat_mm=round(1000 * seat_m, 2), seat_deg=round(seat_deg, 2),
                   enclosure=round(enc[0], 3), reference=None if ref is None else round(ref, 3), closed=closed,
                   skin_in_mm=round(1000 * hin, 2), clear=clear, across=across, forearm=forearm,
                   forearm_deg=round(fdeg, 1), wrist=wrist, bar=bar["name"])
        if wr is not None:
            det.update(wrist_worst=wr[2], wrist_worst_deg=round(wr[1][wr[2]], 1), wrist_share=round(wr[3], 3))
        return ok, det, _xr(Q[d <= ENC_OUT]), Q[d <= ENC_OUT]


    def claimed(self, key, kind, rung, P, M, rg, normals):
        """One claimed support on one frame, by its contact key (L_hand, R_hand, L_foot, R_foot) and kind (rung,
        rail, edge, roof, ground; for a rail, rung is the rail's side "L"/"R"): (holds, detail, x range, the point
        that must stay planted or None). A grip's bar is its own seat, so it has no planted point."""
        x = key[0]
        if key.endswith("_hand"):
            if kind in ("rung", "rail"):
                ok, det, xr, _ = self.grip(P, M, rg, x, rung, kind)
                return ok, det, xr, None
            ok, det, xr, _ = self.edge_hook(P, x) if kind == "edge" else self.palm_roof(P, x)
            return ok, det, xr, M[rg.b(x, "palm_socket")].translation.copy()
        if key.endswith("_foot"):
            fb = rg.b(x, "foot")
            if kind == "rung":
                ok, det, xr, _ = self.foot_rung(P, M, fb, x, rung, normals)
            else:
                ok, det, xr, _ = self.foot_flat(P, x, kind, normals, M, fb)
            return ok, det, xr, M[fb].translation.copy()
        raise ValueError("no measure for a %s %s support (round 6 removed the crawl's knee, shin and torso)" % (key, kind))


def forearm_angle(M, rg, x, ax):
    """The angle (deg) between the forearm (elbow to wrist) and a bar's axis: 90 square across it, 0 along it."""
    f = M[rg.b(x, "hand")].translation - M[rg.b(x, "forearm")].translation
    if f.length < 1e-9:
        return 0.0
    return math.degrees(math.acos(min(1.0, abs(f.normalized().dot(Vector(ax).normalized())))))


def contact_label(key, c):
    """A contact's short name for the reports: 'L_hand rung 7', 'R_hand rail R', 'L_foot roof'."""
    w = c.get("rung")
    return "%s %s%s" % (key, c["kind"], (" %s" % w) if w is not None else "")


# ------------------------------------------------------------------------------------------------ the rules
PULL = ("rung", "rail", "edge")


def r1(sups, com, edge_x=None):
    """R1 on a frame's measured supports: (holds, which way). Round 7 (Gemini round 6 F4: a hand alone held Rafi
    with both feet off): both feet stand (each on a rung, the ground or the roof); or one foot stands and a hand holds
    (a grip on a rung or a rail, or an edge hook); or one foot stands on the ground or the roof with the centre of
    mass over that foot's own patch, seen from the side and from the front (round 5). A hand or two hands with no
    foot standing never hold the child. (edge_x is no longer used: round 6's two-supports-on-the-roof way went with
    the crawl's knee and torso supports.)"""
    feet = {s["key"][0] for s in sups if s["key"].endswith("_foot")}
    hands = [s for s in sups if s["key"].endswith("_hand") and s["kind"] in PULL]
    if len(feet) == 2:
        return True, "feet"
    if feet and hands:
        return True, "foot and hand"
    for s in sups:
        if s["key"].endswith("_foot") and s["kind"] in ("ground", "roof") and s.get("x") is not None:
            yr = (s.get("det") or {}).get("y_range")
            if yr and s["x"][0] - 0.005 <= com[0] <= s["x"][1] + 0.005 and yr[0] - 0.005 <= com[1] <= yr[1] + 0.005:
                return True, "one foot"
    return False, ("hands only" if hands else "none")


def supports_count(sups):
    """How many limbs support the child on a frame (each hand or foot whose support passes counts once)."""
    return len({s["key"] for s in sups})


def r4(sups, com):
    """R4 (with no pulling hold): the centre of mass between the outermost supports, seen from the side (x)."""
    xr = [s["x"] for s in sups if s.get("x") is not None]
    if not xr:
        return False, None
    lo, hi = min(a for a, _ in xr), max(b for _, b in xr)
    return lo - 1e-6 <= com[0] <= hi + 1e-6, (round(lo, 4), round(hi, 4))


def pulling(sups):
    return any(s["key"].endswith("_hand") and s["kind"] in PULL for s in sups)


def limbs_holding(sups):
    """The limbs (L_hand, R_hand, L_foot, R_foot) whose support passes its measure on a frame (round 8)."""
    return {s["key"] for s in sups if s["key"] in THREE_POINT_LIMBS}


def three_points(holding, a, b):
    """The top clips' three points of contact (round 8, the brief's section 1.7): inside the window a..b one limb moves
    at a time (a foot leaves the roof or a rung only while both hands hold and the other foot stands; a hand leaves its
    hold only while both feet stand and the other hand holds), so on every frame of the window at least three of the
    four limbs hold; a hand keeping its grip while it slides along a rail is holding. holding: per frame, the set of
    limbs whose support passes its measure. Returns (the window's frames with fewer than three limbs holding, the
    moves: each limb's runs of frames free inside the window, with the limbs holding throughout the run and the
    fewest limbs holding on any of its frames)."""
    lo, hi = max(0, a), min(len(holding) - 1, b)
    broken = [t for t in range(lo, hi + 1) if len(holding[t]) < 3]
    moves = []
    for limb in THREE_POINT_LIMBS:
        run = None
        for t in range(lo, hi + 2):
            free = t <= hi and limb not in holding[t]
            if free and run is None:
                run = t
            elif not free and run is not None:
                fr = range(run, t)
                held = set.intersection(*[set(holding[u]) for u in fr]) - {limb}
                moves.append(dict(limb=limb, frames=[run, t - 1], held_throughout=sorted(held),
                                  fewest_holding=min(len(holding[u]) for u in fr)))
                run = None
    moves.sort(key=lambda m: m["frames"][0])
    return broken, moves


def three_point_window(kind, held, n):
    """The window the three points of contact hold in (round 8, the brief's section 1.7), from a top clip's held
    windows (held: per limb key, a list of (kind, a, b), each support's frames bearing weight). start_top (the
    step-on): from the first foot leaving the roof for a rung to the first of the limbs that swing at the loop's frame
    0 (those free at the clip's end) leaving for that swing; end_top (the step-off): from the first hand leaving its
    rung for a rail to the frame before both feet stand on the roof for good. Returns (a, b, why) or None."""
    srt = {k: sorted(v, key=lambda c: c[1]) for k, v in held.items()}
    if kind == "start_top":
        lv = [c0[2] + 1 for k in ("L_foot", "R_foot") for c0, c1 in zip(srt.get(k, []), srt.get(k, [])[1:])
              if c0[0] == "roof" and c1[0] == "rung"]
        if not lv:
            return None
        ends = [(v[-1][2] + 1, k) for k, v in srt.items() if v and v[-1][2] < n - 1]
        b, who = min(ends) if ends else (n - 1, None)
        return min(lv), b, "from the first foot leaving the roof (f%d) to %s leaving for its swing into the loop (f%s)" % (
            min(lv), who or "the clip's end", b)
    if kind == "end_top":
        lv = [c0[2] + 1 for k in ("L_hand", "R_hand") for c0, c1 in zip(srt.get(k, []), srt.get(k, [])[1:])
              if c0[0] == "rung" and c1[0] == "rail"]
        if not lv:
            return None
        down = None
        for t in range(n - 1, -1, -1):
            if all(any(c[0] == "roof" and c[1] <= t <= c[2] for c in srt.get(k, [])) for k in ("L_foot", "R_foot")):
                down = t
            else:
                break
        b = (down - 1) if down is not None else n - 1
        return min(lv), b, "from the first hand leaving its rung for a rail (f%d) to both feet on the roof (f%s)" % (
            min(lv), down)
    return None


# ------------------------------------------------------------------------------------------------ the face
def tree_of(P, tris):
    """A BVH tree of the skin's triangles (only the vertices they use), for surface distances."""
    used = np.unique(tris)
    remap = -np.ones(len(P), dtype=np.int64)
    remap[used] = np.arange(len(used))
    return BVHTree.FromPolygons(P[used].tolist(), remap[tris].tolist(), all_triangles=True), P[used]


def face_clearance(body, sp, P, places=(0.0,), hands=("L", "R")):
    """The face and hair against every rung (at every place a loop repeats) and every hand, surface to surface:
    rungs: the distance from the rung's axis to the face's triangles (sampled every 3 mm along the rung) less the
    rung's radius; rails (round 6) the same along each rail's axis; hands: crossing triangles read 0, otherwise the
    nearest of the hand's vertices to the face's triangles and of the face's vertices to the hand's triangles.
    Returns dict(rung=(m, rung k, place), rail=(m, side, place), hand={x: (m, crossing)}) (m: metres; 0.2 when
    nothing is that near)."""
    ft, FP = tree_of(P, body.face_tris)
    lo, hi = FP.min(0), FP.max(0)
    r = sp["rung_r"]
    best = (0.2, None, None)
    for pi, dz in enumerate(places):
        for k in range(1, sp["rungs"] + 1):
            zc = L.rung_z(sp, k) - dz
            if zc < lo[2] - 0.2 or zc > hi[2] + 0.2 or sp["rung_x"] < lo[0] - 0.2 or sp["rung_x"] > hi[0] + 0.2:
                continue
            y0, y1 = max(-sp["rail_y"], lo[1] - 0.05), min(sp["rail_y"], hi[1] + 0.05)
            for y in np.arange(y0, y1 + 1e-9, 0.003):
                hit = ft.find_nearest(Vector((sp["rung_x"], float(y), zc)), best[0] + r)
                if hit[0] is not None and hit[3] - r < best[0]:
                    best = (hit[3] - r, k, pi)
    # round 6: the rails too (their extensions above the roof stand beside the face while the child steps off), as
    # rungs: the distance from the rail's axis (every 3 mm along it) to the face's triangles, less its radius
    rr = sp["rail_r"]
    best_rail = (0.2, None, None)
    for pi, dz in enumerate(places):
        for side in ("L", "R"):
            yc = L.rail_y(sp, side)
            if np.hypot(max(0.0, lo[0] - sp["rung_x"], sp["rung_x"] - hi[0]),
                        max(0.0, lo[1] - yc, yc - hi[1])) > 0.2:
                continue
            z0, z1 = max(-dz, lo[2] - 0.05), min(L.rail_top(sp) - dz, hi[2] + 0.05)
            for z in np.arange(z0, z1 + 1e-9, 0.003):
                hit = ft.find_nearest(Vector((sp["rung_x"], yc, float(z))), best_rail[0] + rr)
                if hit[0] is not None and hit[3] - rr < best_rail[0]:
                    best_rail = (hit[3] - rr, side, pi)
    out = dict(rung=best, rail=best_rail, hand={})
    for x in hands:
        ht, HP = tree_of(P, body.hand_tris[x])
        pairs = ft.overlap(ht)
        if pairs:
            out["hand"][x] = (0.0, len(pairs))          # crossing: how many face-hand triangle pairs cross
            continue
        hlo, hhi = HP.min(0) - 0.06, HP.max(0) + 0.06
        d = 0.2
        cand = FP[np.all((FP > hlo) & (FP < hhi), axis=1)]
        for v in cand.tolist():
            hit = ht.find_nearest(v, d)
            if hit[0] is not None:
                d = min(d, hit[3])
        cand = HP[np.all((HP > lo - 0.06) & (HP < hi + 0.06), axis=1)]
        for v in cand.tolist():
            hit = ft.find_nearest(v, d)
            if hit[0] is not None:
                d = min(d, hit[3])
        out["hand"][x] = (d, 0)
    return out
