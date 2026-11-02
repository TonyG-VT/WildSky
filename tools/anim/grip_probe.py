"""Where does the character's hand close round a rung? Writes <out>/grip_fit.json, which fit_climb.py and
climb_check.py read for this character only.

1. The grip pose as the file has it (rig map: hand_poses.grip): in each PalmSocket's axes, the bar line (the rig
   map's grip bar diameter) that the posed hand surrounds most, measured by enclosure (climb_lib.enclosure: in
   slices across the bar between the index and little-finger knuckles, the share of directions round the bar's
   axis in which the hand's skin lies within 5 mm of the bar's surface), with no skin more than 0.4 mm inside it;
   checked against the character kit's README (the table under "Sockets"): the two lines' distance apart, and the
   README line's own enclosure and how far skin goes into it.
2. Where that pose surrounds no bar (enclosure under 0.75: the files of 2026-11-01 hold their grip pose as an
   open hook, the thumb across the palm, and the README's line lies inside the ball of the thumb), a closed grip
   made from the file's own hand poses: each digit starts from the soft fist (hand_poses.soft_fist, the hands
   team's loosely closed hand) and opens along the way to the open pose by the least that keeps its skin out of
   the bar; the bar's place in the palm (its slant from the README) is searched for the closed hand that surrounds
   it most. The fit holds rungs with these fingers in full ("fingers") and seats each rung on this bar.
3. The plane the press pose (hand_poses.press) lies on.
Run: Blender -b --python-exit-code 1 --python tools/anim/grip_probe.py -- --character CHAR.glb
"""
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("grip_probe")
CH = C.read_json(C.out("character.json"), "character measurements")
C.empty_scene(CH["fps"])
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
RAD = rg.grip_bar_d / 2
MAX_IN = 0.0004          # m: no skin further inside the bar than this (the README's own figure for hand_grip)
AGREE = 0.003            # m: the probe's line and the README's must be this close
HELD = 0.75              # the enclosure a held grip needs (climb_check.py's verdict)
README = os.path.join(os.path.dirname(C.CHAR), "README.md")
ad = arm.animation_data
if ad:
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = None
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
sk = L.Skel(arm)
skin = L.Skin(mesh, arm, sk)
POS = L.pose_clip_bases(C.CHAR, rg)
for need in ("grip", "open", "soft_fist", "press"):
    if need not in POS:
        raise SystemExit("the character has no %s hand pose (rig map hand_poses)" % need)
TRIS = {x: L.hand_triangles(mesh, L.weight_mask(mesh, [rg.b(x, "hand")] + rg.fingers(x), 0.5)) for x in RIG.SIDES}
MASKS = {x: dict({f: skin.mask_of(rg.finger(x, f), 0.5) for f in RIG.FINGERS},
                 hand=skin.mask_of([rg.b(x, "hand")] + rg.fingers(x), 0.5), palm=skin.mask_of([rg.b(x, "hand")], 0.5))
         for x in RIG.SIDES}
bars = L.readme_grip_bars(README, CH["name"])
log("README grip bars for", CH["name"], bars)


def basis_with(pose):
    b = {n: Matrix() for n in sk.names}
    for bn, m in POS[pose].items():
        b[bn] = m.copy()
    return b


def socket_frame(M, x):
    Ms = M[rg.b(x, "palm_socket")]
    return np.array(Ms.translation), np.array(L.rot_of(Ms).to_matrix())


def bar_dist(Q, cn, dn):
    """Distance of points to the bar's surface (negative inside) and which lie near the bar along its length."""
    Q = Q - cn
    al = Q @ dn
    return np.linalg.norm(Q - np.outer(al, dn), axis=1) - RAD, np.abs(al) < 0.06


_POSED = {}


def posed(x, b):
    """The skin in the PalmSocket's axes and the index and little-finger knuckles, for the hand posed by b (cached
    while the same pose is measured against many bars)."""
    key = (x, id(b))
    if key not in _POSED:
        M = sk.world(b)
        t, Rn = socket_frame(M, x)
        _POSED.clear()
        _POSED[key] = ((skin.points(M) - t) @ Rn, (np.array(M[rg.finger(x, "index")[0]].translation) - t) @ Rn,
                       (np.array(M[rg.finger(x, "pinky")[0]].translation) - t) @ Rn)
    return _POSED[key]


def measure(x, b, c_s, d_s, slices=9, dirs=72):
    """Enclosure, skin inside and each digit's gap for a bar (c_s, d_s: socket axes) in the hand posed by b."""
    d_s = np.asarray(d_s, dtype=float) / np.linalg.norm(d_s)
    c_s = np.asarray(c_s, dtype=float)
    S, Ki, Kp = posed(x, b)
    s_i, s_p = float((Ki - c_s) @ d_s), float((Kp - c_s) @ d_s)
    enc = L.enclosure(S, TRIS[x], c_s, d_s, RAD, min(s_i, s_p), max(s_i, s_p), slices, dirs)
    d, near = bar_dist(S[MASKS[x]["hand"]], c_s, d_s)
    gaps = {}
    for f in RIG.FINGERS:
        df, nf = bar_dist(S[MASKS[x][f]], c_s, d_s)
        gaps[f] = round(1000 * float(df[nf].min()), 2) if nf.any() else None
    return dict(enclosure=round(enc[0], 3), enclosure_min_slice=round(enc[1], 3), enclosure_any=round(enc[2], 3),
                slices=[round(v, 2) for v in enc[3]],
                inside_mm=round(max(0.0, -1000 * float(d[near].min())) if near.any() else 0.0, 2), finger_gap_mm=gaps)


# ------------------------------------------------------------------------------------------------ 1. the grip pose
out = {}
b_grip = basis_with("grip")
for x in RIG.SIDES:
    sgn = 1.0 if x == "R" else -1.0
    best = None
    for cy in np.arange(-0.010, 0.0501, 0.005):
        for cz in np.arange(0.005, 0.0401, 0.005):
            for a1 in np.radians(np.arange(-10, 41, 10)):
                for a2 in np.radians(np.arange(-20, 21, 10)):
                    c = np.array([0.0, cy, cz])
                    d = np.array([sgn, math.tan(a1), math.tan(a2)])
                    m = measure(x, b_grip, c, d, 5, 36)
                    s_ = m["enclosure"] if m["inside_mm"] <= 1000 * MAX_IN else -1.0 - m["inside_mm"]
                    if best is None or s_ > best[0]:
                        best = (s_, c, d / np.linalg.norm(d))
    m_p = measure(x, b_grip, best[1], best[2])
    rec = dict(radius=RAD, probe=dict(centre=[float(v) for v in best[1]], dir=[float(v) for v in best[2]], **m_p))
    log(x, "the file's grip pose, its best bar:", rec["probe"])
    if bars is not None:
        c_r, d_r = np.array(bars[x][0], dtype=float), np.array(bars[x][1], dtype=float)
        d_r = d_r / np.linalg.norm(d_r)
        m_r = measure(x, b_grip, c_r, d_r)
        v = c_r - best[1]
        apart = max(float(np.linalg.norm(v - (v @ best[2]) * best[2])), float(np.linalg.norm(-v - (-v @ d_r) * d_r)))
        b_open = basis_with("grip")
        for bn in rg.finger(x, "thumb"):
            b_open[bn] = POS["open"][bn].copy()
        rec["readme"] = dict(centre=[float(a) for a in c_r], dir=[float(a) for a in d_r], **m_r,
                             inside_with_open_thumb_mm=measure(x, b_open, c_r, d_r, 3, 12)["inside_mm"])
        rec["agreement"] = dict(apart_mm=round(1000 * apart, 2),
                                angle_deg=round(math.degrees(math.acos(min(1.0, abs(float(best[2] @ d_r))))), 1),
                                within_mm=1000 * AGREE, agree=apart <= AGREE)
        log(x, "the README's bar in the file's grip pose:", rec["readme"], rec["agreement"])
    out[x] = rec

# ------------------------------------------------------------------------------------------------ 2. the closed grip
WS = np.arange(0.0, 1.0001, 0.05)


def digit_bases(x, f, w):
    """A digit's joints on the way from the soft fist (w = 0) to the open pose (w = 1)."""
    return {bn: L.blend_basis(POS["soft_fist"][bn], POS["open"][bn], w) for bn in rg.finger(x, f)}


class DigitSkin:
    """One digit's skin while only its own joints move (the rest of the body held): fast numpy skinning."""

    def __init__(self, x, f, base):
        self.bones = rg.finger(x, f)
        M0 = sk.world(base)
        self.S0 = skin.mats(M0)
        self.top = M0[sk.parent[self.bones[0]]]
        m = MASKS[x][f]
        self.idx, self.w, self.P = skin.idx[m], skin.w[m], skin.rest[m]
        self.bi = [skin.bidx[bn] for bn in self.bones]

    def points(self, bases):
        S = self.S0.copy()
        M = self.top
        for bn, j in zip(self.bones, self.bi):
            M = M @ sk.rel[bn] @ bases[bn]
            S[j] = np.array(M) @ skin.rest_inv[j]
        out_ = np.zeros_like(self.P)
        for k in range(self.idx.shape[1]):
            Sk = S[self.idx[:, k]]
            out_ += self.w[:, k, None] * (np.einsum("nij,nj->ni", Sk[:, :3, :3], self.P) + Sk[:, :3, 3])
        return out_


DSK = {x: {f: DigitSkin(x, f, basis_with("soft_fist")) for f in RIG.FINGERS} for x in RIG.SIDES}
PALM = {}
for x in RIG.SIDES:
    M0 = sk.world(basis_with("soft_fist"))
    PALM[x] = (skin.points(M0, MASKS[x]["palm"]), socket_frame(M0, x))


def flex_axis(bn):
    """A finger joint's bend axis in its rest frame: the turn from the open pose to the soft fist."""
    d = POS["soft_fist"][bn].to_quaternion() @ POS["open"][bn].to_quaternion().inverted()
    return d.axis.normalized() if d.angle > math.radians(3) else Vector((1.0, 0.0, 0.0))


FLEX = {bn: flex_axis(bn) for x in RIG.SIDES for bn in rg.fingers(x)}


def turned(base, bn, deg):
    l0, q0, s0 = base.decompose()
    from mathutils import Quaternion
    return Matrix.LocRotScale(l0, (Quaternion(FLEX[bn], math.radians(deg)) @ q0).normalized(), s0)


WRAP_IN = 0.001          # m: while a finger is wrapped, its skin may go this far in (the pinch of skin inside a bent
#                          joint); the grip as a whole is still measured against MAX_IN and the referee's 2 mm


def coverage(Q, cn, dn, bins=36):
    """The share of directions round the bar in which these skin points lie within 5 mm of its surface (none of
    them more than WRAP_IN inside: else -1)."""
    d, near = bar_dist(Q, cn, dn)
    if near.any() and -float(d[near].min()) > WRAP_IN:
        return -1.0
    m = near & (d <= 0.005)
    if not m.any():
        return 0.0
    v = Q[m] - cn
    v = v - np.outer(v @ dn, dn)
    e1 = np.cross(dn, [0.0, 0.0, 1.0] if abs(dn[2]) < 0.9 else [1.0, 0.0, 0.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(dn, e1)
    ang = np.arctan2(v @ e2, v @ e1)
    return len(np.unique(((ang + math.pi) / (2 * math.pi) * bins).astype(int) % bins)) / float(bins)


def wrap_digit(x, f, cn, dn):
    """A finger's three joints (turned about their own bend axes from the soft fist) that cover the most of the bar's
    round with the finger's skin within 5 mm of it and nowhere inside it: a coarse grid, then finer."""
    bones = rg.finger(x, f)
    base = {bn: POS["soft_fist"][bn] for bn in bones}

    def val(a):
        bs = {bn: turned(base[bn], bn, ang) for bn, ang in zip(bones, a)}
        return coverage(DSK[x][f].points(bs), cn, dn) - 0.0004 * abs(a[2] - 0.7 * a[1]) / 10.0, bs
    best = None
    for a0 in np.arange(-30.0, 51.0, 10.0):
        for a1 in np.arange(-50.0, 61.0, 10.0):
            for a2 in np.arange(-30.0, 61.0, 10.0):
                v, bs = val((a0, a1, a2))
                if best is None or v > best[0]:
                    best = (v, (a0, a1, a2), bs)
    for step in (5.0, 2.5):
        _, a, _ = best
        for d0 in (-step, 0.0, step):
            for d1 in (-step, 0.0, step):
                for d2 in (-step, 0.0, step):
                    v, bs = val((a[0] + d0, a[1] + d1, a[2] + d2))
                    if v > best[0]:
                        best = (v, (a[0] + d0, a[1] + d1, a[2] + d2), bs)
    return best


def close_on(x, c_s, d_s, fine=False):
    """The closed grip on a bar (socket axes): the thumb opened from the soft fist by the least that keeps it out of
    the bar, each finger wrapped round it (wrap_digit). None when the palm itself is in the bar."""
    t, Rn = PALM[x][1]
    d_s = np.asarray(d_s, dtype=float) / np.linalg.norm(d_s)
    cn, dn = t + Rn @ np.asarray(c_s, dtype=float), Rn @ d_s
    dp, near = bar_dist(PALM[x][0], cn, dn)
    if near.any() and -float(dp[near].min()) > MAX_IN:
        return None
    b = basis_with("soft_fist")
    shape = {}
    for w in WS:
        bs = digit_bases(x, "thumb", w)
        d, nr = bar_dist(DSK[x]["thumb"].points(bs), cn, dn)
        if not nr.any() or -float(d[nr].min()) <= MAX_IN:
            break
    b.update(bs)
    shape["thumb_opened"] = round(float(w), 2)
    for f in ("index", "middle", "ring", "pinky"):
        v, a, bs = wrap_digit(x, f, cn, dn)
        if v < 0:
            return None
        b.update(bs)
        shape[f] = dict(turn_deg=list(a), cover=round(v, 2))
    m = measure(x, b, c_s, d_s, *((9, 72) if fine else (5, 36)))
    m["shape"] = shape
    return b, m


for x in RIG.SIDES:
    rec = out[x]
    if rec["probe"]["enclosure"] >= HELD:
        rec.update(centre=rec["probe"]["centre"], dir=rec["probe"]["dir"], used="the file's grip pose (enclosure %.2f)"
                   % rec["probe"]["enclosure"],
                   fingers={bn: list(m.to_quaternion()) for bn, m in POS["grip"].items() if bn in rg.fingers(x)})
        continue
    d_use = np.array(rec["readme"]["dir"] if "readme" in rec else rec["probe"]["dir"], dtype=float)
    d_use = d_use / np.linalg.norm(d_use)
    c_ref = np.array(rec["readme"]["centre"] if "readme" in rec else rec["probe"]["centre"], dtype=float)
    t0 = time.time()
    cands = []
    for cy in np.arange(-0.006, 0.0461, 0.008):
        for cz in np.arange(0.008, 0.0401, 0.008):
            r = close_on(x, (0.0, cy, cz), d_use)
            if r is not None and r[1]["inside_mm"] <= 1000 * WRAP_IN:
                cands.append((r[1]["enclosure"], -math.hypot(cy - c_ref[1], cz - c_ref[2]), cy, cz))
    if not cands:
        raise SystemExit("%s hand: no closed grip keeps its skin out of a %d mm bar" % (x, 1000 * rg.grip_bar_d))
    cands.sort(reverse=True)
    log(x, "closed-grip candidates (enclosure, -mm from README point, cy, cz):", [tuple(round(v, 3) for v in c) for c in cands[:6]])
    best = None
    for _, _, cy, cz in cands[:2]:
        for dy in (-0.003, 0.0, 0.003):
            for dz in (-0.003, 0.0, 0.003):
                r = close_on(x, (0.0, cy + dy, cz + dz), d_use, fine=True)
                if r is None or r[1]["inside_mm"] > 1000 * WRAP_IN:
                    continue
                key = (r[1]["enclosure"], -math.hypot(cy + dy - c_ref[1], cz + dz - c_ref[2]))
                if best is None or key > best[0]:
                    best = (key, (0.0, cy + dy, cz + dz), r)
    _, c_f, (b_f, m_f) = best
    rec["closed"] = dict(how="the file's soft fist, each digit opened toward the open pose by the least that keeps it "
                             "out of the bar; the bar's place searched over the palm (its slant from the README)",
                         centre=[float(v) for v in c_f], dir=[float(v) for v in d_use],
                         from_readme_point_mm=round(1000 * math.hypot(c_f[1] - c_ref[1], c_f[2] - c_ref[2]), 2),
                         candidates=len(cands), search_s=round(time.time() - t0, 1), **m_f)
    rec.update(centre=rec["closed"]["centre"], dir=rec["closed"]["dir"],
               used="the closed grip (enclosure %.2f; the file's grip pose reaches %.2f at best, and the README's line "
                    "is %.1f mm inside its hand)" % (m_f["enclosure"], rec["probe"]["enclosure"],
                                                     rec.get("readme", {}).get("inside_mm", float("nan"))),
               fingers={bn: list(b_f[bn].to_quaternion()) for bn in rg.fingers(x)})
    log(x, "closed grip:", rec["closed"])

# ------------------------------------------------------------------------------------------------ 3. the press
# the flat press: the plane the press pose's palm and fingertips lie on (rig map: hand_poses.press), in the socket's
# axes: the direction straight into the surface and how far the socket is from it, with no skin past the plane
M = sk.world(basis_with("press"))
P = skin.points(M)
mainb = skin.main
for x in RIG.SIDES:
    t, Rn = socket_frame(M, x)
    hand = np.isin(mainb, rg.fingers(x) + [rg.b(x, "hand")])
    S = (P[hand] - t) @ Rn
    names = mainb[hand]
    palm = names == rg.b(x, "hand")
    tipm = {f: np.isin(names, rg.finger(x, f)[-1:]) for f in RIG.FINGERS}
    best = None
    for a1 in np.radians(np.arange(-10, 41, 1.0)):          # tipped toward the fingers (about socket X)
        for a2 in np.radians(np.arange(-20, 21, 1.0)):      # tipped sideways (about socket Y)
            n = np.array([math.sin(a2), math.sin(a1) * math.cos(a2), math.cos(a1) * math.cos(a2)])
            h = S @ n
            sup = h.max()
            d = sup - h
            pg = float(d[palm].min())
            tg = [float(d[m].min()) for m in tipm.values() if m.any()]
            sc_ = pg + 0.5 * float(np.mean(tg)) + 0.25 * float(np.max(tg))
            if best is None or sc_ < best[0]:
                best = (sc_, n, float(sup), pg, tg)
    _, n, sup, pg, tg = best
    out[x]["press"] = dict(into=[float(v) for v in n], socket_to_surface=sup, palm_gap_mm=1000 * pg,
                           tip_gaps_mm=[round(1000 * v, 2) for v in tg])
    log(x, "press plane: into", np.round(n, 3), "socket %.1f mm short of it, palm %.1f mm off, fingertips mm" %
        (1000 * sup, 1000 * pg), [round(1000 * v, 1) for v in tg])
C.write_json(C.out("grip_fit.json"), out)
log.done()
