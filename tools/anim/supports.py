"""The support measures the fit and the check share (round 5), so the fit can verify its own supports on the skin
with the same code the check uses. Everything here works on skin points (numpy, world metres, Blender axes: the
climber faces +X, its left is +Y, up is +Z), from Blender's deformed mesh (the check) or from climb_lib.Skin (the fit).

- depth_into: how deep skin is inside a solid (the referee's measure: radial inside a rung, rail or bracket, the
  nearest face inside a box), one function for the close-ups, the check and the fit.
- patches: a support on a surface is one connected patch of skin on the face it claims (mesh edges, welded across
  the glTF seams), at least as wide as its minimum size (from the character's measures).
- grip: the four tests of a rung grip (seated on the README's bar line, closed as built, clear, across the fist).
- edge hook, feet (rung, ground, roof), knees, shins, torso, palms.
- face: the face and hair against every rung and every hand, surface to surface (BVH trees of the skin's
  triangles; a crossing reads 0).
- the rules R1 and R4 on a frame's measured supports.
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import climb_lib as L

NEAR = 0.003             # m: a support's skin within this of its surface touches it
INTO = 0.002             # m: and goes no more than this into it
BAND_IN = 0.002          # m: a patch counts skin from this far inside its face ...
BAND_OUT = 0.003         # m: ... to this far outside it
SLIDE = 0.002            # m: a planted palm, foot or knee moves no more than this while it stays
TORSO_PATCH = 0.06       # m: the torso's patch on the coping is at least this wide (the lead's number)
SEAT_M = 0.003           # m: a grip is seated when the rung's axis is this close to the README's bar line ...
SEAT_DEG = 5.0           # ... and this parallel to it
ENC_SHARE = 0.9          # a held grip's enclosure is at least this share of the grip's own reference enclosure
ENC_IN, ENC_OUT = 0.002, 0.005   # m: the enclosure counts a ray whose first hit is in this band round the surface
FACE_AIM, FACE_FAIL = 0.04, 0.02  # m: the face and hair this far from every rung and hand (aim; under FAIL fails)
FACING_DOWN = -0.5       # a sole vertex faces down when its normal's z is below this
KNEE_DEPTH = 0.001       # m: the knee's minimum patch is the chord a contact this deep cuts on its front radius
JOIN_M = 0.006           # m: pieces of one support's skin this close count as one patch (a boot sole's tread blocks
#                          lie apart by their grooves: measured, the Skywright's sole in the band is 20 such pieces)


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
    rest (world); J_rest: each bone's rest head (world); ch: character.json."""

    def __init__(self, topo, rg, wmask, P_rest, J_rest, ch):
        self.topo, self.rg, self.ch = topo, rg, ch
        B = rg.b
        n0 = topo.normals(P_rest)
        floor = float(P_rest[:, 2].min())
        self.hand, self.fingers, self.boot, self.sole, self.knee, self.shin, self.leg, self.arm = \
            {}, {}, {}, {}, {}, {}, {}, {}
        self.hand_tris, self.knuckle_span = {}, {}
        for x in ("L", "R"):
            self.hand[x] = wmask([B(x, "hand")] + rg.fingers(x), 0.5)
            self.fingers[x] = wmask(rg.fingers(x), 0.5)
            self.boot[x] = wmask([B(x, "foot"), B(x, "toe")], 0.5)
            # the sole: boot skin at the bottom of the boot at rest (within 8 mm of the floor), facing down
            self.sole[x] = self.boot[x] & (P_rest[:, 2] <= floor + 0.008) & (n0[:, 2] < FACING_DOWN)
            legb = [B(x, "thigh"), B(x, "calf"), B(x, "knee_share")] + B(x, "thigh_twist") + B(x, "calf_twist")
            self.leg[x] = wmask(legb, 0.2)
            self.arm[x] = wmask([B(x, "upperarm"), B(x, "forearm"), B(x, "elbow_share")] + B(x, "upperarm_twist") +
                                B(x, "forearm_twist"), 0.3)
            kj, aj = np.array(J_rest[B(x, "calf")]), np.array(J_rest[B(x, "foot")])
            r_front = ch["side"][x]["leg_profile"]["shin"]["bins"][0][1]
            # the knee: leg skin round the knee joint (within its front radius and a quarter more)
            self.knee[x] = wmask(legb, 0.3) & (np.linalg.norm(P_rest - kj, axis=1) <= 1.25 * r_front)
            ax = aj - kj
            t = (P_rest - kj) @ ax / float(ax @ ax)
            self.shin[x] = wmask([B(x, "calf"), B(x, "knee_share")] + B(x, "calf_twist"), 0.5) & (t >= 0.25) & (t <= 0.95)
            self.hand_tris[x] = topo.tris_within(self.hand[x])
            self.knuckle_span[x] = float(np.linalg.norm(np.array(J_rest[rg.finger(x, "index")[0]]) -
                                                        np.array(J_rest[rg.finger(x, "pinky")[0]])))
        torso_b = [rg.hips] + ([rg.pelvis] if rg.pelvis else []) + rg.spine
        spine_x = float(np.mean([J_rest[b][0] for b in rg.spine]))
        self.torso = wmask(torso_b, 0.5) & (P_rest[:, 0] > spine_x + 0.01)      # the front of the torso
        self.face = wmask([rg.head] + rg.head_parts, 0.5)                     # the face and hair
        self.face_tris = topo.tris_within(self.face)
        # minimum patch sizes, from the character's measures (reported by the check)
        sd = {x: ch["side"][x] for x in ("L", "R")}
        r_knee = min(sd[x]["leg_profile"]["shin"]["bins"][0][1] for x in ("L", "R"))
        self.min_size = dict(
            palm=round(0.5 * min(self.knuckle_span.values()), 4),
            knee=round(2.0 * math.sqrt(2.0 * r_knee * KNEE_DEPTH), 4),
            shin=round(0.3 * min(sd[x]["shin"] for x in ("L", "R")), 4),
            foot=round(0.4 * min(sd[x]["sole"]["length"] for x in ("L", "R")), 4),
            torso=TORSO_PATCH)
        self.min_size_why = dict(
            palm="half the knuckle span (index to little-finger knuckle, %.1f mm)" % (1000 * min(self.knuckle_span.values())),
            knee="the chord a 1 mm deep contact cuts on the knee's front radius (%.1f mm): the knee really on the "
                 "roof (round 5: 2 mm at first, but the knee's own skin is tighter than that radius and a knee 1.9 mm "
                 "in gave a 28 mm patch)" % (1000 * r_knee),
            shin="0.3 of the shin's length", foot="0.4 of the sole's length", torso="the lead's 6 cm")
        self.counts = {k: (int(v.sum()) if isinstance(v, np.ndarray) else {x: int(m.sum()) for x, m in v.items()})
                       for k, v in dict(hand=self.hand, sole=self.sole, knee=self.knee, shin=self.shin,
                                        torso=self.torso, face=self.face).items()}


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
        comps = self.b.topo.components(sel, P, JOIN_M)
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
        return self.top_patch(P, self.b.hand[x], self.roof, "palm")

    def knee_roof(self, P, x):
        return self.top_patch(P, self.b.knee[x], self.roof, "knee")

    def shin_roof(self, P, x):
        return self.top_patch(P, self.b.shin[x], self.roof, "shin")

    def foot_flat(self, P, x, where, normals):
        """A foot on the ground or the roof: its sole's skin, facing down, on the top face; no boot skin more than
        INTO into it."""
        box = self.roof if where == "roof" else self.ground
        ok, det, xr, pts = self.top_patch(P, self.b.sole[x], box, "foot", normals)
        deep = float(depth_into(P[self.b.boot[x]], "box", box).max())
        det["boot_deepest_mm"] = round(1000 * deep, 2)
        ok = ok and deep <= INTO
        return ok, det, xr, pts

    def torso_coping(self, P):
        """The torso on the coping: one connected piece of the torso's front skin within the band round the
        coping's top face, its front face or both across the corner, at least TORSO_PATCH across in space."""
        lo, hi = self.roof
        m = self.b.torso
        d = depth_into(P, "box", self.roof)
        on_top = (P[:, 2] >= hi[2] - BAND_IN) & (P[:, 0] >= lo[0] - BAND_OUT)
        on_front = (P[:, 0] <= lo[0] + BAND_IN) & (P[:, 2] >= lo[2]) & (P[:, 2] <= hi[2] + BAND_OUT)
        sel = m & (d >= -BAND_OUT) & (d <= BAND_IN) & (on_top | on_front) & (np.abs(P[:, 1]) <= hi[1])
        comps = self.b.topo.components(sel, P, JOIN_M)
        big = comps[0] if comps else np.zeros(0, dtype=np.int64)
        size = diameter(P[big]) if len(big) else 0.0
        deep = float(d[m].max())
        ok = size >= TORSO_PATCH and deep <= INTO
        return ok, dict(patch_mm=round(1000 * size, 1), min_mm=1000 * TORSO_PATCH, deepest_mm=round(1000 * deep, 2),
                        points=int(len(big)), top=int(on_top[big].sum()), front=int(on_front[big].sum())), \
            _xr(P[big]), P[big]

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

    # -------------------------------------------------------------------------------------------- rungs
    def rung_gap(self, Q, k):
        """Each point's distance to rung k's round surface (negative inside); points past the rung's ends far."""
        zc = L.rung_z(self.sp, k)
        d = np.hypot(Q[:, 0] - self.sp["rung_x"], Q[:, 2] - zc) - self.sp["rung_r"]
        d[np.abs(Q[:, 1]) > self.sp["rail_y"]] = 1.0
        return d

    def foot_rung(self, P, M, foot_bone, x, k):
        """A foot standing on rung k: boot skin within NEAR of the rung (INTO in at most), the rung under the sole
        (between 0.35 and 0.95 of the boot from the heel)."""
        Q = P[self.b.boot[x]]
        d = self.rung_gap(Q, k)
        g = float(d.min())
        sd = self.sole[x]
        Mf = M[foot_bone]
        Ax = Vector((self.sp["rung_x"], (Mf @ Vector(sd["point"])).y, L.rung_z(self.sp, k)))
        u = (Mf.inverted() @ Ax).dot(Vector(sd["forward"]).normalized())
        frac = (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
        ok = -INTO <= g <= NEAR and 0.35 <= frac <= 0.95
        return ok, dict(gap_mm=round(1000 * g, 2), along_boot=round(frac, 3)), _xr(Q[d <= NEAR]), Q[d <= NEAR]

    def grip(self, P, M, rg, x, k):
        """A hand holding rung k, the four tests: seated (the rung's axis within SEAT_M and SEAT_DEG of the
        README's bar line, in the PalmSocket's axes), closed as built (enclosure at least ENC_SHARE of the grip's own
        reference), clear (no hand skin more than INTO into the rung), across the fist (the index and little
        knuckles either side on the rung's length, near it)."""
        sp = self.sp
        zc = L.rung_z(sp, k)
        Ms = M[rg.b(x, "palm_socket")]
        Rs = L.rot_of(Ms)
        c_s, d_s = self.bars[x]
        c_w = Ms.translation + Rs @ Vector(c_s)
        d_w = (Rs @ Vector(d_s)).normalized()
        seat_m = math.hypot(c_w.x - sp["rung_x"], c_w.z - zc)
        seat_deg = math.degrees(math.acos(min(1.0, abs(d_w.y))))
        seated = seat_m <= SEAT_M and seat_deg <= SEAT_DEG
        ki = M[rg.finger(x, "index")[0]].translation
        kp = M[rg.finger(x, "pinky")[0]].translation
        lo, hi = sorted((ki.y, kp.y))
        enc = L.enclosure(P, self.b.hand_tris[x], (sp["rung_x"], 0.0, zc), (0.0, 1.0, 0.0), sp["rung_r"], lo, hi,
                          9, 72, ENC_IN, ENC_OUT)
        ref = self.ref_enc.get(x)
        closed = ref is not None and enc[0] >= ENC_SHARE * ref
        Q = P[self.b.hand[x]]
        d = self.rung_gap(Q, k)
        hin = float(-d.min())
        clear = hin <= INTO
        near_k = max(math.hypot(v.x - sp["rung_x"], v.z - zc) for v in (ki, kp))
        across = abs(lo) <= self.span and abs(hi) <= self.span and near_k < 0.07
        ok = seated and closed and clear and across
        return ok, dict(seated=seated, seat_mm=round(1000 * seat_m, 2), seat_deg=round(seat_deg, 2),
                        enclosure=round(enc[0], 3), reference=None if ref is None else round(ref, 3), closed=closed,
                        skin_in_mm=round(1000 * hin, 2), clear=clear, across=across), _xr(Q[d <= ENC_OUT]), \
            Q[d <= ENC_OUT]


    def claimed(self, key, kind, rung, P, M, rg, normals):
        """One claimed support on one frame, by its contact key (L_hand, R_foot, L_knee, R_shin, torso ...) and
        kind (rung, edge, roof, ground): (holds, detail, x range, the point that must stay planted or None)."""
        x = key[0]
        if key.endswith("_hand"):
            if kind == "rung":
                ok, det, xr, _ = self.grip(P, M, rg, x, rung)
                return ok, det, xr, None
            ok, det, xr, _ = self.edge_hook(P, x) if kind == "edge" else self.palm_roof(P, x)
            return ok, det, xr, M[rg.b(x, "palm_socket")].translation.copy()
        if key.endswith("_foot"):
            fb = rg.b(x, "foot")
            if kind == "rung":
                ok, det, xr, _ = self.foot_rung(P, M, fb, x, rung)
                fwd = (M[fb].to_quaternion().normalized() @ Vector(self.sole[x]["forward"])).normalized()
                det["pitch_deg"] = round(math.degrees(math.asin(max(-1.0, min(1.0, fwd.z)))), 1)
            else:
                ok, det, xr, _ = self.foot_flat(P, x, kind, normals)
            return ok, det, xr, M[fb].translation.copy()
        if key.endswith("_knee"):
            ok, det, xr, _ = self.knee_roof(P, x)
            return ok, det, xr, M[rg.b(x, "calf")].translation.copy()
        if key.endswith("_shin"):
            ok, det, xr, _ = self.shin_roof(P, x)
            return ok, det, xr, (M[rg.b(x, "calf")].translation + M[rg.b(x, "foot")].translation) / 2
        ok, det, xr, _ = self.torso_coping(P)
        return ok, det, xr, None


# ------------------------------------------------------------------------------------------------ the rules
PULL = ("rung", "edge")


def r1(sups, com, edge_x):
    """R1 on a frame's measured supports: (holds, which way). Both feet on the ground or the roof; or a hand with a
    hold that can pull (a rung grip or an edge hook); or the centre of mass behind the coping's front edge with two
    supports on the roof (a leg's knee, shin and foot count as one, the torso as one, each palm as one)."""
    feet = {s["key"] for s in sups if s["key"].endswith("_foot") and s["kind"] in ("ground", "roof")}
    if len(feet) == 2:
        return True, "feet"
    if any(s["key"].endswith("_hand") and s["kind"] in PULL for s in sups):
        return True, "pull"
    # round 5: one foot flat on the ground or the roof holds the child when the centre of mass is over that foot's own
    # patch, seen from the side and from the front (the stand-up's back foot coming up beside the front one, as in
    # any step; round 4 counted only two feet)
    for s in sups:
        if s["key"].endswith("_foot") and s["kind"] in ("ground", "roof") and s.get("x") is not None:
            yr = (s.get("det") or {}).get("y_range")
            if yr and s["x"][0] - 0.005 <= com[0] <= s["x"][1] + 0.005 and yr[0] - 0.005 <= com[1] <= yr[1] + 0.005:
                return True, "one foot"
    groups = set()
    for s in sups:
        if s["kind"] != "roof":
            continue
        k = s["key"]
        groups.add(k if (k.endswith("_hand") or k == "torso") else k[0] + "_leg")
    if com[0] > edge_x and len(groups) >= 2:
        return True, "roof"
    return False, "none"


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
    rung's radius; hands: crossing triangles read 0, otherwise the nearest of the hand's vertices to the face's
    triangles and of the face's vertices to the hand's triangles. Returns dict(rung=(m, rung k, place),
    hand={x: (m, crossing)}) (m: metres; 0.2 when nothing is that near)."""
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
    out = dict(rung=best, hand={})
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
