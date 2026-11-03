"""The support measures the fit and the check share (round 5), so the fit can verify its own supports on the skin
with the same code the check uses. Everything here works on skin points (numpy, world metres, Blender axes: the
climber faces +X, its left is +Y, up is +Z), from Blender's deformed mesh (the check) or from climb_lib.Skin (the fit).

- depth_into: how deep skin is inside a solid (the referee's measure: radial inside a rung, rail or bracket, the
  nearest face inside a box), one function for the close-ups, the check and the fit.
- patches: a support on a surface is one connected patch of skin on the face it claims (mesh edges, welded across
  the glTF seams), at least as wide as its minimum size (from the character's measures).
- grip: the five tests of a grip on a bar, a rung or (round 6) a rail (seated on the README's bar line, closed as
  built, clear, across the fist, and round 7 the forearm across the bar), with the bar's own axis, radius and length.
- edge hook, feet (rung: round 7, the sole's footprint along the rung against the boot's own seated width there;
  ground; roof: round 7, two thirds of the sole on the roof's top), palms (round 6: with skin of the palm itself;
  round 7: on the same face as the hand's patch). Round 6 removed the crawl's knee, shin and torso supports.
- face: the face and hair against every rung and every hand, surface to surface (BVH trees of the skin's
  triangles; a crossing reads 0).
- the rules R1 (round 7: a hand alone never holds the child) and R4 on a frame's measured supports.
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
FOOT_SEAT_SHARE = 0.75   # a foot on a rung (round 7, Grok round 6 S1): its footprint along the rung at least this share
#                          of its seated width, the footprint the same boot makes laid level on a bar of the trellis's
#                          radius at the stance's own place along the boot and its own pitch, in the same band and with
#                          the same facing test (round 6's 0.3 of the sole's bounding width was fitted to one boot: it
#                          failed Rafi's real stances, 31.7-34.5 mm against 36.8)
BONE_FRAC = (0.35, 0.95)  # a foot on a rung: the rung between these shares of the boot from the heel (not a toe cap or a
#                          heel: kept from round 6)
FOREARM_MIN_DEG = 45.0   # a grip (round 7, Grok round 6 finding 7): the forearm, elbow to wrist, at least this far from
#                          the bar's axis on every held frame (a hand stood up on a rail with the forearm down it holds
#                          nothing)
ROOF_SOLE_SHARE = 2.0 / 3.0   # a stance on the roof (round 7, Gemini round 6 F17): at least this share of the sole's
#                          length over the roof's top (round 6's crouch hung a third of the boot past the coping)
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
            foot_rung="a footprint of sole skin facing the rung, in the band round its surface (every in-band piece, "
                      "their union along the rung), at least %.2f of the boot's seated width there: the footprint the "
                      "same boot makes laid level on a bar of the rung's radius at the stance's own place along the "
                      "boot and its own pitch (each boot's seated width at its ball and 3 degrees is reported); the "
                      "rung between %.2f and %.2f of the boot from the heel" % (FOOT_SEAT_SHARE, BONE_FRAC[0],
                                                                                BONE_FRAC[1]),
            join="pieces of one support's skin within %.2f of the sole's width (%.1f mm) are one patch (the boot's "
                 "tread blocks)" % (JOIN_SHARE, 1000 * self.join_m),
            knuckles="a grip's index and little-finger knuckles within one knuckle span of the bar's surface",
            forearm="a grip's forearm (elbow to wrist) at least %g degrees from the bar's axis" % FOREARM_MIN_DEG)
        self.counts = {k: (int(v.sum()) if isinstance(v, np.ndarray) else {x: int(m.sum()) for x, m in v.items()})
                       for k, v in dict(hand=self.hand, palm=self.palm, sole=self.sole, face=self.face).items()}
        # round 7: each boot's sole in its foot bone's frame (rest; it moves rigidly with the foot while the toe is
        # straight, as on a stance), for its seated width on a bar
        self.sole_local, self.foot_scale, self._seat = {}, {}, {}
        for x in ("L", "R"):
            if not foot_rest or x not in foot_rest:
                continue
            Mf = foot_rest[x]
            Mi = np.array(Mf.inverted())
            idx = np.nonzero(self.sole[x])[0]
            R = np.array(Mf.to_3x3().normalized())
            self.sole_local[x] = (idx, P_rest[idx] @ Mi[:3, :3].T + Mi[:3, 3], n0[idx] @ R)
            self.foot_scale[x] = float(Mf.to_scale()[0])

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

    def __init__(self, body, sp, solids, bars=None, ref_enc=None, sole=None):
        self.b, self.sp, self.solids = body, sp, solids
        self.roof = solid_of(solids, "roof")[1]
        self.ground = solid_of(solids, "ground")[1]
        self.bars = bars or {}            # per hand: (centre, direction) of the README's grip bar, PalmSocket axes
        self.ref_enc = ref_enc or {}      # per hand: the grip's own enclosure on that bar (grip_probe.py)
        self.sole = sole                  # per side: character.json's sole (heel, toe, point, forward)
        self.span = sp["rail_y"] - sp["rail_r"]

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
            share = self.on_roof_share(P, x, M[foot_bone])
            det["on_roof_share"] = round(share, 3)
            ok = ok and share >= ROOF_SOLE_SHARE
        return ok, det, xr, pts

    def on_roof_share(self, P, x, Mf):
        """The share of the boot's sole length (along the boot, seen from above) that lies over the roof's top face."""
        lo, hi = self.roof
        f = (Mf.to_quaternion().normalized() @ Vector(self.sole[x]["forward"])).normalized()
        fh = np.array((f.x, f.y, 0.0))
        if np.linalg.norm(fh) < 1e-6:
            return 0.0
        fh /= np.linalg.norm(fh)
        Q = P[self.b.sole[x]]
        s = Q @ fh
        whole = float(np.ptp(s)) if len(s) else 0.0
        on = (Q[:, 0] >= lo[0]) & (Q[:, 0] <= hi[0]) & (Q[:, 1] >= lo[1]) & (Q[:, 1] <= hi[1])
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

    def foot_rung(self, P, M, foot_bone, x, k, normals=None):
        """A foot standing on rung k (round 7, Grok round 6 S1): its footprint along the rung (sole skin facing the
        rung, its normal toward the rung's axis, in the band from BAND_IN inside the rung's surface to BAND_OUT
        outside it; every in-band piece, their union along the rung) at least FOOT_SEAT_SHARE of the boot's own
        seated width at the stance's place along the boot and its pitch (Body.seated_width); no boot skin more than
        INTO into the rung, the closest within NEAR; and the rung under the sole (BONE_FRAC of the boot from the
        heel). A toe cap or a heel touching the rung is not a stance. The x range for R4 is the footprint's own skin
        (round 6 took every boot vertex within 3 mm)."""
        bar = self.bar("rung", k)
        Q = P[self.b.boot[x]]
        d = self.bar_gap(Q, bar)
        g = float(d.min())
        sd = self.sole[x]
        Mf = M[foot_bone]
        Ax = Vector((self.sp["rung_x"], (Mf @ Vector(sd["point"])).y, L.rung_z(self.sp, k)))
        u = (Mf.inverted() @ Ax).dot(Vector(sd["forward"]).normalized())
        frac = (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
        fwd = (Mf.to_quaternion().normalized() @ Vector(sd["forward"])).normalized()
        pitch = math.degrees(math.asin(max(-1.0, min(1.0, fwd.z))))
        dall = self.bar_gap(P, bar)
        sel = self.b.sole[x] & (dall >= -BAND_IN) & (dall <= BAND_OUT)
        if normals is not None:
            o = bar["o"]
            rad = P - np.array(o)
            rad[:, 1] = 0.0                                    # (toward the rung's axis, square to it)
            rn = np.linalg.norm(rad, axis=1)
            facing = (normals * rad).sum(1) / np.maximum(rn, 1e-9)
            sel &= facing < FACING_BAR
        fp, pieces = footprint(self.b.topo, P, sel, self.b.join_m) if sel.any() else (0.0, 0)
        seat = self.b.seated_width(x, frac, pitch, bar["r"])
        share = fp / seat if seat > 0 else 0.0
        ok = -INTO <= g <= NEAR and BONE_FRAC[0] <= frac <= BONE_FRAC[1] and seat > 0 and share >= FOOT_SEAT_SHARE
        return ok, dict(gap_mm=round(1000 * g, 2), along_boot=round(frac, 3), footprint_mm=round(1000 * fp, 1),
                        seated_mm=round(1000 * seat, 1), seat_share=round(share, 3), pieces=pieces,
                        pitch_deg=round(pitch, 1)), _xr(P[sel]), P[sel]

    def grip(self, P, M, rg, x, k, kind="rung"):
        """A hand holding a bar (rung k, or with kind "rail" the rail on side k), the five tests: seated (the bar's
        axis within SEAT_M and SEAT_DEG of the README's bar line, in the PalmSocket's axes), closed as built
        (enclosure at least ENC_SHARE of the grip's own reference on a bar of this radius), clear (no hand skin more
        than INTO into the bar), across the fist (the index and little knuckles both on the bar's length, inside the
        rails or below the rail's top, and within one knuckle span of the bar's surface), and round 7 the forearm
        across the bar (elbow to wrist at least FOREARM_MIN_DEG from the bar's axis)."""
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
        ok = seated and closed and clear and across and forearm
        return ok, dict(seated=seated, seat_mm=round(1000 * seat_m, 2), seat_deg=round(seat_deg, 2),
                        enclosure=round(enc[0], 3), reference=None if ref is None else round(ref, 3), closed=closed,
                        skin_in_mm=round(1000 * hin, 2), clear=clear, across=across, forearm=forearm,
                        forearm_deg=round(fdeg, 1), bar=bar["name"]), \
            _xr(Q[d <= ENC_OUT]), Q[d <= ENC_OUT]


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
