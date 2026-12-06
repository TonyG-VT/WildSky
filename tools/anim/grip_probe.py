"""The character's own grip and flat press, measured from its file (round 5). Writes <out>/grip_fit.json, which
fit_climb.py and climb_check.py read for this character only. Nothing here is a fixed number of a grip: the bar
and the press surface come from the character kit's README (the table under "Sockets") and the poses from the
character's file, every run.

1. The grip: the file's hand_grip (rig map: hand_poses.grip) on the README's bar (3 cm, the rig map's diameter), in
   each PalmSocket's axes: its enclosure (climb_lib.enclosure, 9 slices by 72 rays between the index and
   little-finger knuckles, a ray counted when its first skin hit lies from 2 mm inside the bar's surface to 5 mm
   outside it): the grip's REFERENCE enclosure, which a held grip in the climb must reach 0.9 of; the deepest skin
   into the bar; each digit's gap to it. Then a search for the bar the pose surrounds best, round the README's
   line (offsets to 12 mm either way across the bar, tilts to 18 degrees either way, the README's line included,
   then finer round the best), with no skin more than 0.4 mm inside it (the README's own figure): reported beside
   the README's line with their distance and angle apart; they agree within 3 mm and 5 degrees. The README's line
   is the one used either way.
2. The flat press: the file's hand_flat_press, the palm socket on a plane with the README's "straight into the
   surface" direction pointing into it and the socket at the README's distance from it: how deep any skin goes
   into the plane, the patch of skin on it, and the lift that keeps every skin vertex within 1 mm of the plane
   (the climb's roof palms use that lift, so no skin goes past the check's 2 mm).
Run: Blender -b --python-exit-code 1 --python tools/anim/grip_probe.py -- --character CHAR.glb
"""
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("grip_probe")
T0 = time.time()
CH = C.read_json(C.out("character.json"), "character measurements")
C.empty_scene(CH["fps"])
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
# round 6 (Grok S2): the reference enclosure is measured on the bar the climb's hands actually hold, the trellis's
# own (its rungs and, since round 6, its rails: both 30 mm), not on the README's figure; the run stops if the rungs
# and rails differ, since one reference would then compare different bars
_SP = L.load_trellis_spec()
if abs(_SP["rail_r"] - _SP["rung_r"]) > 1e-6:
    raise SystemExit("the trellis's rails (r %.4f) and rungs (r %.4f) differ: each needs its own grip reference" % (
        _SP["rail_r"], _SP["rung_r"]))
RAD = _SP["rung_r"]
if abs(RAD - rg.grip_bar_d / 2) > 1e-6:
    print("grip_probe: the trellis's bar (r %.4f) is not the README's (r %.4f); the reference is the trellis's" % (
        RAD, rg.grip_bar_d / 2), flush=True)
MAX_IN = 0.0004          # m: no skin further inside a searched bar than this (the README's own figure for hand_grip)
AGREE_M, AGREE_DEG = 0.003, 5.0
PRESS_KEEP = 0.001       # m: the roof palm is lifted until no skin is more than this into the surface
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
for need in ("grip", "press"):
    if need not in POS:
        raise SystemExit("the character has no %s hand pose (rig map hand_poses)" % need)
TRIS = {x: L.hand_triangles(mesh, L.weight_mask(mesh, [rg.b(x, "hand")] + rg.fingers(x), 0.5)) for x in RIG.SIDES}
MASKS = {x: dict({f: skin.mask_of(rg.finger(x, f), 0.5) for f in RIG.FINGERS},
                 hand=skin.mask_of([rg.b(x, "hand")] + rg.fingers(x), 0.5)) for x in RIG.SIDES}
BARS = L.readme_grip_bars(README, CH["name"])
PRESS = L.readme_press(README, CH["name"])
log("README grip bars for", CH["name"], BARS, "press", PRESS)
if BARS is None:
    raise SystemExit("the characters README has no grip-bar column for %s (table under Sockets)" % CH["name"])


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


class Posed:
    """One hand in one pose, in its PalmSocket's axes: the skin, its BVH tree, the knuckles."""

    def __init__(self, x, b):
        M = sk.world(b)
        t, Rn = socket_frame(M, x)
        self.S = (skin.points(M) - t) @ Rn
        self.Ki = (np.array(M[rg.finger(x, "index")[0]].translation) - t) @ Rn
        self.Kp = (np.array(M[rg.finger(x, "pinky")[0]].translation) - t) @ Rn
        used = np.unique(TRIS[x])
        remap = -np.ones(len(self.S), dtype=np.int64)
        remap[used] = np.arange(len(used))
        self.tree = BVHTree.FromPolygons(self.S[used].tolist(), remap[TRIS[x]].tolist(), all_triangles=True)
        self.x = x

    def measure(self, c_s, d_s, slices=9, dirs=72, gaps=True):
        d_s = np.asarray(d_s, dtype=float) / np.linalg.norm(d_s)
        c_s = np.asarray(c_s, dtype=float)
        s_i, s_p = float((self.Ki - c_s) @ d_s), float((self.Kp - c_s) @ d_s)
        enc = L.enclosure(None, None, c_s, d_s, RAD, min(s_i, s_p), max(s_i, s_p), slices, dirs, tree=self.tree)
        d, near = bar_dist(self.S[MASKS[self.x]["hand"]], c_s, d_s)
        out = dict(enclosure=round(enc[0], 4), enclosure_min_slice=round(enc[1], 3), enclosure_any=round(enc[2], 3),
                   inside_mm=round(max(0.0, -1000 * float(d[near].min())) if near.any() else 0.0, 3))
        if gaps:
            out["slices"] = [round(v, 3) for v in enc[3]]
            g = {}
            for f in RIG.FINGERS:
                df, nf = bar_dist(self.S[MASKS[self.x][f]], c_s, d_s)
                g[f] = round(1000 * float(df[nf].min()), 2) if nf.any() else None
            out["finger_gap_mm"] = g
        return out


def frame_of(d):
    """Two directions square to the bar's direction d (socket axes): e1 in the plane of d and the socket's Y."""
    d = d / np.linalg.norm(d)
    e2 = np.cross(d, [0.0, 1.0, 0.0])
    e2 /= np.linalg.norm(e2)
    e1 = np.cross(e2, d)
    return e1 / np.linalg.norm(e1), e2


def tilted(d, e1, e2, a1, a2):
    q = Quaternion(Vector(e2), a1) @ Quaternion(Vector(e1), a2)
    v = np.array(q @ Vector(d))
    return v / np.linalg.norm(v)


out = {}
for x in RIG.SIDES:
    t1 = time.time()
    ps = Posed(x, basis_with("grip"))
    c_r = np.array(BARS[x][0], dtype=float)
    d_r = np.array(BARS[x][1], dtype=float)
    d_r /= np.linalg.norm(d_r)
    ref = ps.measure(c_r, d_r)
    log(x, "the file's hand_grip on the README's bar:", ref)
    e1, e2 = frame_of(d_r)

    def score(m):
        return m["enclosure"] if m["inside_mm"] <= 1000 * MAX_IN else -1.0 - m["inside_mm"]
    coarse = []
    evals = 0
    for o1 in np.arange(-0.012, 0.01201, 0.002):
        for o2 in np.arange(-0.012, 0.01201, 0.002):
            for a1 in np.radians(np.arange(-18, 18.1, 3.0)):
                for a2 in np.radians(np.arange(-18, 18.1, 3.0)):
                    dd = tilted(d_r, e1, e2, a1, a2)
                    coarse.append((score(ps.measure(c_r + o1 * e1 + o2 * e2, dd, 5, 36, False)), o1, o2, a1, a2))
                    evals += 1
    # the coarse grid's best few and the README's own line, measured finely; the best of them is refined
    coarse.sort(key=lambda c: -c[0])
    fine = [(score(ps.measure(c_r, d_r, 9, 72, False)), 0.0, 0.0, 0.0, 0.0)]
    for _, o1, o2, a1, a2 in coarse[:24]:
        fine.append((score(ps.measure(c_r + o1 * e1 + o2 * e2, tilted(d_r, e1, e2, a1, a2), 9, 72, False)),
                     o1, o2, a1, a2))
        evals += 1
    best = max(fine, key=lambda c: c[0])
    for step_o, step_a in ((0.001, math.radians(1.5)), (0.0005, math.radians(0.75))):
        _, b1, b2, b3, b4 = best
        for o1 in (b1 - step_o, b1, b1 + step_o):
            for o2 in (b2 - step_o, b2, b2 + step_o):
                for a1 in (b3 - step_a, b3, b3 + step_a):
                    for a2 in (b4 - step_a, b4, b4 + step_a):
                        dd = tilted(d_r, e1, e2, a1, a2)
                        s_ = score(ps.measure(c_r + o1 * e1 + o2 * e2, dd, 9, 72, False))
                        evals += 1
                        if s_ > best[0]:
                            best = (s_, o1, o2, a1, a2)
    _, o1, o2, a1, a2 = best
    c_b, d_b = c_r + o1 * e1 + o2 * e2, tilted(d_r, e1, e2, a1, a2)
    m_b = ps.measure(c_b, d_b)
    v = c_r - c_b
    apart = float(np.linalg.norm(v - (v @ d_b) * d_b))
    ang = math.degrees(math.acos(min(1.0, abs(float(d_b @ d_r)))))
    out[x] = dict(radius=RAD, readme=dict(centre=[float(a) for a in c_r], dir=[float(a) for a in d_r], **ref),
                  reference_enclosure=ref["enclosure"],
                  probe=dict(centre=[round(float(a), 5) for a in c_b], dir=[round(float(a), 5) for a in d_b], **m_b,
                             searched=dict(offsets_mm=[-12, 12], tilts_deg=[-18, 18], evaluations=evals,
                                           readme_line_included=True)),
                  agreement=dict(apart_mm=round(1000 * apart, 2), angle_deg=round(ang, 2), within=[1000 * AGREE_M, AGREE_DEG],
                                 agree=apart <= AGREE_M and ang <= AGREE_DEG),
                  centre=[float(a) for a in c_r], dir=[float(a) for a in d_r],
                  used="the README's bar line (the file's own hand_grip, every finger joint as the file has it)")
    log(x, "best bar round the README's line:", out[x]["probe"], out[x]["agreement"], "(%.1f s)" % (time.time() - t1))

# ------------------------------------------------------------------------------------------------ 2. the press
# the README's placement: the palm socket at its distance from the surface, the "into" direction into it (socket
# axes); heights of the hand's skin over that plane (+ outside), before and after the lift that keeps it 1 mm in
M = sk.world(basis_with("press"))
P = skin.points(M)
for x in RIG.SIDES:
    t, Rn = socket_frame(M, x)
    S = (P[MASKS[x]["hand"]] - t) @ Rn
    if PRESS is None:
        raise SystemExit("the characters README has no hand_flat_press rows for %s (table under Sockets)" % CH["name"])
    n = np.array(PRESS[x][0], dtype=float)
    n /= np.linalg.norm(n)
    short = float(PRESS[x][1])
    h = short - S @ n                                    # height over the surface (negative: into it)
    deep = float(-h.min())
    lift = max(0.0, deep - PRESS_KEEP)

    def band(hh):
        sel = (hh >= -0.002) & (hh <= 0.003)
        Q = S[sel]
        ext = float(np.linalg.norm(Q.max(0) - Q.min(0))) if len(Q) else 0.0
        return int(sel.sum()), round(1000 * ext, 1)
    n0, e0 = band(h)
    n1, e1_ = band(h + lift)
    out[x]["press"] = dict(into=[float(v) for v in n], short_m=short, deepest_into_mm=round(1000 * deep, 2),
                           lift_m=round(lift, 5), keep_mm=1000 * PRESS_KEEP,
                           on_surface=dict(at_readme=dict(points=n0, extent_mm=e0),
                                           lifted=dict(points=n1, extent_mm=e1_)),
                           why_lift="the README's placement puts skin %.1f mm into the surface (the check allows 2 mm); "
                                    "the palm is lifted %.1f mm so none is more than %.0f mm in" %
                                    (1000 * deep, 1000 * lift, 1000 * PRESS_KEEP))
    log(x, "flat press:", out[x]["press"])
C.write_json(C.out("grip_fit.json"), out)
log("written", C.rel(C.out("grip_fit.json")), "in %.1f s" % (time.time() - T0))
log.done()
