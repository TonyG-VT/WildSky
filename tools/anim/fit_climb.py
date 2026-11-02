"""Steps 2b-4: put the retargeted climb on the test trellis, solve hand and foot IK onto the rungs, the roof and
the ground, and export the six clips and the trellis.

Input: local/out/work/retargeted.blend (retarget_arp.py: Auto-Rig Pro's Remap baked onto the Skywright's bones,
in the capture's frame scaled by the leg ratio) and the capture's own contact timing (local/out/source/clips/).
For each clip:
  1. placement: the clip is moved up by a whole number of rungs (OFFSETS) so its rungs are the trellis's rungs;
  2. contacts are read from the capture: a hand grips a rung, or presses flat on the roof top; a foot stands
     on a rung, the roof or the ground (frame runs, the capture's own timing);
  3. each contact gets an exact target: a gripping hand's PalmSocket is placed so the rung's centre line runs
     through hand_grip's bar line (README, Sockets) with the bar along the rung and the thumb toward the middle,
     turned about the rung as the capture's hand turns; a pressing hand lies flat on the roof (hand_flat_press's
     surface); a standing foot's sole touches the rung's top (it may rock about the rung as the capture's foot
     does, never sliding) or lies flat on the roof or the ground, fixed;
  4. between contacts the hand or foot follows the retargeted path plus an offset eased from one contact's
     target to the next (smoothstep), so the swing keeps the capture's shape and arrives exactly;
  5. two-bone IK on the arms (Upperarm, Forearm) and legs (Thigh, Calf), elbows and knees kept in their
     retargeted planes; the hand's turn about the forearm shared with the two forearm twist bones; the fingers
     blended into hand_grip or hand_flat_press on contact (closing as the palm arrives, opening before it
     leaves), the retargeted capture fingers otherwise;
  6. loops (climb_up, climb_down) are closed: their last frame is their first, moved by the rise;
  7. the six actions are written for all 82 joints on every frame and exported with the Skywright's mesh to
     local/out/skywright-climb.glb; the trellis to local/out/test-trellis.glb.
Run: Blender -b --python-exit-code 1 --python tools/anim/fit_climb.py -- [--round N]
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402

A = C.args()
ROUND = int(A[A.index("--round") + 1]) if "--round" in A else 1
log = C.Log("fit_climb_r%d" % ROUND)
T0 = time.time()

CLIPS = [  # (name, source clip, offset in rungs, family, loop rise in rungs, landing rung in the clip's own frame)
    ("climb_on_bottom", "LDR_O12_Std_Rlx_To_Ascd_LU", 0, "up", 0, None),
    ("climb_up", "LDR_O12_Ascd_LU_Loop", 0, "up", 2, None),
    ("climb_off_top", "LDR_O12_Ascd_LU_To_Std_Rlx", 10, "up", 0, 7),
    ("climb_on_top", "LDR_O12_Std_Rlx_Rev_To_Dscd_LU", 9, "down", 0, 8),
    ("climb_down", "LDR_O12_Dscd_LU_Loop", 0, "down", -2, None),
    ("climb_off_bottom", "LDR_O12_Dscd_LU_To_Std_Rlx", 0, "down", 0, None),
]
REPEATS = 5                          # climb_up and climb_down on this trellis: 17 rungs = 7 + 2 x 5
SRC_SPACING = L.SOURCE_SPACING
GAP_FOOT = 0.0005                    # m between a standing sole and its rung or floor
HAND_EDGE = 0.05                     # m: a palm pressing on the roof stays this far behind its front edge
EASE = 20                            # frames over which an offset eases in before a clip's first contact
F_IN, F_OUT = 3, 3                   # frames over which fingers close on arrival and open before leaving
TUNE = {}                            # round-2 changes (filled from local/out/fix_round2.json when --round 2)
if ROUND >= 2 and os.path.exists(C.out("fix_round2.json")):
    TUNE = json.load(open(C.out("fix_round2.json")))
    log("round", ROUND, "tuning", TUNE)

sp = L.default_spec()          # each round starts from the same numbers (round 2 then applies its changes)
for k, v in TUNE.get("spec", {}).items():
    sp[k] = v
sp["roof_z"] = sp["rungs"] * sp["spacing"]
L.save_spec(sp)
s, r = sp["spacing"], sp["rung_r"]
log("spec", sp)

# ------------------------------------------------------------------------------------------------ scene
bpy.ops.wm.open_mainfile(filepath=C.out("work", "retargeted.blend"))
sc = bpy.context.scene
sc.render.fps = 30
arm = bpy.data.objects["Armature"]
mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm)
POSES = L.pose_clip_bases()
log("pose clips", list(POSES))
if ROUND >= 2 and os.path.exists(C.out("grip_fit.json")):
    # round 2: the bar hand_grip really closes on (measured by grip_probe.py on the file) and the index and little
    # fingers closed the last few degrees onto it, instead of the README's bar line (the thumb went 11-14 mm in)
    GF = json.load(open(C.out("grip_fit.json")))
    for x in "LR":
        L.GRIP_BAR[x] = (Vector(GF[x]["centre"]), Vector(GF[x]["dir"]).normalized())
        for b, q in GF[x]["fingers"].items():
            l0, _, s0 = POSES["hand_grip"][b].decompose()
            POSES["hand_grip"][b] = Matrix.LocRotScale(l0, Quaternion(q).normalized(), s0)
    log("round 2 grip bar", {x: (C.r(L.GRIP_BAR[x][0]), C.r(L.GRIP_BAR[x][1], 3)) for x in "LR"})
sk = L.Skel(arm)
NAMES = sk.names
REST = sk.rest
SIG = sk.sigma
REL_SOCK = {x: REST[x + "_Hand"].inverted() @ REST[x + "_PalmSocket"] for x in "LR"}


def sole_data(x):
    """The boot sole in the foot bone's frame: a sole point under the ankle, the sole's down normal, the
    forward axis, and the footprint's extent along it (from the rest mesh: the sole is at z = 0 at rest)."""
    Rf = REST[x + "_Foot"]
    Mw = sk.W @ Rf                                  # the foot bone's rest world matrix
    Mi = Mw.inverted()
    head = Mw.translation
    p_local = Mi @ Vector((head.x, head.y, 0.0))
    n_local = (Mi.to_3x3() @ Vector((0, 0, -1))).normalized()
    f_local = (Mi.to_3x3() @ Vector((1, 0, 0))).normalized()
    mask = L.group_mask(mesh, [x + "_Foot", x + "_ToeBase"], 0.5)
    P = L.mesh_points(mesh)                         # rest pose (no action assigned)
    Q = P[mask]
    Q = Q[Q[:, 2] < Q[:, 2].min() + 0.006]
    u = [(Mi @ Vector(q)).dot(f_local) for q in Q]
    return dict(p=p_local, n=n_local, f=f_local, u0=min(u), u1=max(u), toe=(Mi @ (sk.W @ REST[x + "_ToeBase"]).translation).dot(f_local))


L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
SOLE = {x: sole_data(x) for x in "LR"}


def boot_points(x):
    """The boot's skin in the foot bone's frame (rest; with the toe straight the boot moves with the foot)."""
    mask = L.group_mask(mesh, [x + "_Foot", x + "_ToeBase"], 0.5)
    Mi = (sk.W @ REST[x + "_Foot"]).inverted()
    return np.array([list(Mi @ Vector(p)) for p in L.mesh_points(mesh)[mask]])


BOOTV = {x: boot_points(x) for x in "LR"}


def boot_fit(x, p, R, kind, k_t):
    """Moves a standing foot so its real boot skin is GAP_FOOT from its rung (along the rung's radius through the
    nearest skin) or its lowest skin GAP_FOOT over the roof or ground (round 2)."""
    V = BOOTV[x]
    for _ in range(4):
        Mf = np.array(sk.compose(p, R))
        Pw = V @ Mf[:3, :3].T + Mf[:3, 3]
        if kind != "rung":
            z_s = sp["roof_z"] if kind == "roof" else 0.0
            return p + Vector((0.0, 0.0, z_s + GAP_FOOT - float(Pw[:, 2].min())))
        zc = L.rung_z(sp, k_t)
        dx, dz = Pw[:, 0] - sp["rung_x"], Pw[:, 2] - zc
        d = np.sqrt(dx * dx + dz * dz) - r
        i = int(np.argmin(d))
        if abs(float(d[i]) - GAP_FOOT) < 2e-5:
            break
        p = p + Vector((float(dx[i]), 0.0, float(dz[i]))).normalized() * (GAP_FOOT - float(d[i]))
    return p
log("sole", {x: dict(u0=round(v["u0"], 4), u1=round(v["u1"], 4), toe=round(v["toe"], 4)) for x, v in SOLE.items()})


# ------------------------------------------------------------------------------------------------ contacts
def runs_of(flags, rungs=None, merge=2, min_len=4, edges=False):
    """Frame runs of a contact (same rung). With edges (round 2, loops), a short run touching the first or last
    frame is kept: it is the end of a contact that runs on through the seam."""
    out = []
    n = len(flags)
    for a, b in C.runs(flags, 1):
        k = None
        if rungs is not None:
            vals = [rungs[i] for i in range(a, b + 1)]
            k = max(set(vals), key=vals.count)
        if out and a - out[-1][1] - 1 <= merge and out[-1][2] == k:
            out[-1] = (out[-1][0], b, k)
        else:
            out.append((a, b, k))
    return [o for o in out if o[1] - o[0] + 1 >= min_len or (edges and (o[0] == 0 or o[1] == n - 1))]


LOOPS = {src: rise != 0 for _, src, _, _, rise, _ in CLIPS}


def detect(src, landing):
    ed = ROUND >= 2      # round 2: short contacts at a clip's first or last frame are kept (they continue next door)
    rows = json.load(open(C.out("source", "clips", src + ".json")))["rows"]
    n = len(rows)
    plat = landing * SRC_SPACING if landing else None
    con = {}
    for x in "LR":
        h = [rw[x + "hand"] for rw in rows]
        rung = [hh["rung"] for hh in h]
        grip = [hh["gap"] < 0.030 and hh["speed"] < 0.40 for hh in h]
        c = [dict(a=a, b=b, kind="rung", k=k) for a, b, k in runs_of(grip, rung, edges=ed)]
        if plat is not None:
            press = [plat - 0.03 < hh["palm"][2] < plat + 0.15 and hh["palm"][1] < -0.06 and hh["gap"] > 0.035
                     and hh["speed"] < 0.40 for hh in h]
            c += [dict(a=a, b=b, kind="roof") for a, b, _ in runs_of(press, None, 2, 5)]
        con[x + "_hand"] = sorted(c, key=lambda d: d["a"])
        ft = [rw[x + "foot"] for rw in rows]
        rung = [ff["rung"] for ff in ft]
        stand = [ff["gap"] < 0.022 and ff["speed"] < 0.35 for ff in ft]
        c = [dict(a=a, b=b, kind="rung", k=k) for a, b, k in runs_of(stand, rung, edges=ed)]
        ground = [ff["sole"][2] < 0.02 and ff["speed"] < 0.35 for ff in ft]
        c += [dict(a=a, b=b, kind="ground") for a, b, _ in runs_of(ground, None, 2, 3)]
        if plat is not None:
            roof = [abs(ff["sole"][2] - plat) < 0.02 and ff["ball"][1] < -0.12 and ff["speed"] < 0.35 for ff in ft]
            c += [dict(a=a, b=b, kind="roof") for a, b, _ in runs_of(roof, None, 2, 3)]
        con[x + "_foot"] = sorted(c, key=lambda d: d["a"])
    return n, con


# ------------------------------------------------------------------------------------------------ targets
def roll_y(u):
    return math.atan2(u.x, u.z)


def foot_goal_rung(x, Mfk_ref, Mfk_t, k_t, yc):
    """A standing foot on rung k_t: its sole touches the rung's top; it may rock about the rung as the capture's
    foot pitches (no slide)."""
    sd = SOLE[x]
    Rref = L.rot_of(Mfk_ref)
    zc = L.rung_z(sp, k_t)
    Aax = Vector((sp["rung_x"], yc, zc))
    # where on the sole the rung sits (fixed for the stand): the sole point nearest the rung at the reference
    n_w = Rref @ sd["n"]
    P_w = Mfk_ref @ sd["p"]
    Cw = Aax - (Aax - P_w).dot(n_w) * n_w
    Cl = Mfk_ref.inverted() @ Cw
    u = Cl.dot(sd["f"])
    lo, hi = sd["u0"] + 0.40 * (sd["u1"] - sd["u0"]), sd["u0"] + 0.78 * (sd["u1"] - sd["u0"])
    if ROUND >= 2:   # round 2: the rung under the ball of the boot (just behind the toe joint), the shin further back
        lo = hi = sd["toe"] + 0.008
    if u < lo or u > hi:
        Cl = Cl + sd["f"] * ((min(max(u, lo), hi) - u))
    fr = L.rot_of(Mfk_ref) @ sd["f"]
    ft = L.rot_of(Mfk_t) @ sd["f"]
    th = math.atan2(-ft.z, ft.x) - math.atan2(-fr.z, fr.x)
    th = max(-0.26, min(0.26, th)) * 0.85
    R = Quaternion((0, 1, 0), th) @ Rref
    n_t = R @ sd["n"]
    Ct = Aax - (r + GAP_FOOT) * n_t
    pos = Ct - (sk.compose(Vector(), R) @ Cl)
    return pos, R, dict(u=round(Cl.dot(sd["f"]), 4))


def foot_goal_flat(x, Mfk_ref, z_s, roof):
    sd = SOLE[x]
    Rfk = L.rot_of(Mfk_ref)
    n_w = Rfk @ sd["n"]
    R = n_w.rotation_difference(Vector((0, 0, -1))) @ Rfk
    pos = Mfk_ref.translation.copy()
    if roof:     # the whole footprint on the roof, behind its edge
        f_w = R @ sd["f"]
        heel = pos + (sk.compose(Vector(), R) @ (sd["f"] * sd["u0"]))
        toe = pos + (sk.compose(Vector(), R) @ (sd["f"] * sd["u1"]))
        need = sp["roof_edge_x"] + 0.015 - min(heel.x, toe.x)
        if need > 0:
            pos.x += need
    Pw = sk.compose(pos, R) @ sd["p"]
    pos.z += z_s + GAP_FOOT - Pw.z
    return pos, R


def hand_goal_rung(x, Ms_ref, Ms_t, k_t, yb):
    bc, bd = L.GRIP_BAR[x]
    d_w = Vector((0, 1, 0)) if x == "R" else Vector((0, -1, 0))   # thumbs toward the middle
    Rfk = L.rot_of(Ms_ref)
    Rref = (Rfk @ bd).rotation_difference(d_w) @ Rfk
    a0 = roll_y(Rfk @ Vector((0, 0, 1)))
    at = roll_y(L.rot_of(Ms_t) @ Vector((0, 0, 1)))
    th = (at - a0 + math.pi) % (2 * math.pi) - math.pi
    th = max(-0.6, min(0.6, th)) * 0.8
    R = Quaternion((0, 1, 0), th) @ Rref
    B = Vector((sp["rung_x"], yb, L.rung_z(sp, k_t)))
    p = B - R @ bc
    Mh = sk.compose(p, R) @ REL_SOCK[x].inverted()
    return Mh.translation.copy(), L.rot_of(Mh)


def hand_goal_press(x, Ms_ref, shoulder, reach):
    din, short = L.PRESS[x]
    Rfk = L.rot_of(Ms_ref)
    R = (Rfk @ din).rotation_difference(Vector((0, 0, -1))) @ Rfk
    p = Ms_ref.translation.copy()
    p.z = sp["roof_z"] + short
    p.x = max(p.x, sp["roof_edge_x"] + HAND_EDGE)
    Mh = sk.compose(p, R) @ REL_SOCK[x].inverted()
    w = Mh.translation
    d = w - shoulder
    if d.length > 0.97 * reach:   # pull it toward the shoulder along the roof, keeping it on the roof
        hz = Vector((d.x, d.y, 0.0))
        need = d.length - 0.97 * reach
        if hz.length > 1e-6:
            step = min(need * d.length / max(hz.length, 1e-6), max(0.0, p.x - (sp["roof_edge_x"] + 0.035)) + 0.06)
            p -= hz.normalized() * step
            p.x = max(p.x, sp["roof_edge_x"] + 0.035)
            Mh = sk.compose(p, R) @ REL_SOCK[x].inverted()
    return Mh.translation.copy(), L.rot_of(Mh)


# ------------------------------------------------------------------------------------------------ per clip
report = dict(round=ROUND, spec=sp, clips={}, delta_hand={}, tune=TUNE)
raw = {}
FK = {}
CON = {}
for name, src, off, fam, rise, landing in CLIPS:
    act = bpy.data.actions["raw_" + src]
    frames = L.read_action(act, NAMES)
    n, con = detect(src, landing)
    assert n == len(frames), (src, n, len(frames))
    dz = off * s
    Ms = []
    for bas in frames:
        b2 = dict(bas)          # the placed copy; the raw keys stay as they are
        M = sk.world(b2)
        sk.set_world(M, b2, "Hip", Matrix.Translation((0, 0, dz)) @ M["Hip"])
        Ms.append(M)
    raw[name] = frames
    FK[name] = Ms               # placed, before the lean toward the trellis (the contacts' references)
    CON[name] = con
    log("\nclip", name, src, "frames", n, "offset", off, "contacts",
        {k: [(c["kind"], c["a"], c["b"], c.get("k")) for c in v] for k, v in con.items()})

LIMB = {"hand": ("_Upperarm", "_Forearm", "_Hand"), "foot": ("_Thigh", "_Calf", "_Foot")}
ARM_LEN = {x: (REST[x + "_Forearm"].translation - REST[x + "_Upperarm"].translation).length * SIG +
           (REST[x + "_Hand"].translation - REST[x + "_Forearm"].translation).length * SIG for x in "LR"}
LEG_LEN = {x: (REST[x + "_Calf"].translation - REST[x + "_Thigh"].translation).length * SIG +
           (REST[x + "_Foot"].translation - REST[x + "_Calf"].translation).length * SIG for x in "LR"}
log("arm length", ARM_LEN, "leg length", LEG_LEN)


def trellis_weight(name):
    """1 while the climber is on the trellis (a hand or a foot on a rung), 0 when standing on the ground or the
    roof with no rung held, eased over about 16 frames: how much of the lean toward the trellis applies."""
    _, _, _, _, rise, _ = next(c for c in CLIPS if c[0] == name)
    n = len(FK[name])
    if rise:
        return [1.0] * n
    on = [0.0] * n
    for v in CON[name].values():
        for c in v:
            if c["kind"] == "rung":
                for t in range(c["a"], c["b"] + 1):
                    on[t] = 1.0
    rad = 8
    sm = [sum(on[max(0, t - rad):t + rad + 1]) / float(len(on[max(0, t - rad):t + rad + 1])) for t in range(n)]
    return [L.smoothstep(v * 1.6 - 0.3) for v in sm]


WT = {nm: trellis_weight(nm) for nm, *_ in CLIPS}


def grip_needs(name, delta):
    """Per grip at its middle frame: the wrist target, the shoulder and the lean weight there."""
    out = []
    off = next(c[2] for c in CLIPS if c[0] == name)
    for x in "LR":
        for c in CON[name][x + "_hand"]:
            if c["kind"] != "rung":
                continue
            fr = (c["a"] + c["b"]) // 2
            M = FK[name][fr]
            Ms_ref = M[x + "_PalmSocket"]
            bc, bd = L.GRIP_BAR[x]
            yb = (Ms_ref.translation + L.rot_of(Ms_ref) @ bc).y
            w, _ = hand_goal_rung(x, Ms_ref, Ms_ref, c["k"] + off + delta, yb)
            out.append((w, M[x + "_Upperarm"].translation.copy(), WT[name][fr], ARM_LEN[x]))
    return out


def lean_needed(d, Larm, aim=0.90):
    """How far the shoulder must come toward the trellis (+x) to reach d (wrist minus shoulder) at aim x arm."""
    q = (aim * Larm) ** 2 - d.y ** 2 - d.z ** 2
    if q <= 0:
        return d.x
    return max(0.0, d.x - math.sqrt(q))


LEAN_MAX = TUNE.get("lean_max", 0.12)
report["lean"] = {}
for fam in ("up", "down"):
    best = None
    for dlt in (0, -1, -2):
        needs = [g for nm, _, _, f, _, _ in CLIPS if f == fam for g in grip_needs(nm, dlt)]
        req = sorted(lean_needed(w - sh, La) for w, sh, wt, La in needs)
        lean = min(LEAN_MAX, req[int(0.75 * (len(req) - 1))])
        vals = [((w - (sh + Vector((lean * wt, 0, 0)))).length / La) for w, sh, wt, La in needs]
        worst, mean = max(vals), sum(vals) / len(vals)
        score = max(0.0, worst - 0.97) * 50 + abs(mean - 0.86) + 2.0 * lean
        log("family", fam, "hand rung offset", dlt, "lean %.3f" % lean, "reach ratio mean", round(mean, 3),
            "worst", round(worst, 3), "least", round(min(vals), 3), "lean wanted (min/median/max)",
            [round(req[0], 3), round(req[len(req) // 2], 3), round(req[-1], 3)])
        report.setdefault("reach_options", {})["%s %d" % (fam, dlt)] = dict(
            lean=round(lean, 3), mean=round(mean, 3), worst=round(worst, 3), least=round(min(vals), 3))
        if best is None or score < best[0]:
            best = (score, dlt, lean)
    report["delta_hand"][fam] = TUNE.get("delta_hand", {}).get(fam, best[1])
    report["lean"][fam] = TUNE.get("lean", {}).get(fam, best[2])
log("hand rung offset per family", report["delta_hand"], "lean toward the trellis", report["lean"])
FAM = {nm: f for nm, _, _, f, _, _ in CLIPS}


def placed(name, t, bas):
    """The clip's placement on the trellis (whole rungs up) and its lean toward the trellis at frame t."""
    off = next(c[2] for c in CLIPS if c[0] == name)
    M = sk.world(bas)
    lean = report["lean"][FAM[name]] * WT[name][t]
    sk.set_world(M, bas, "Hip", Matrix.Translation((lean, 0, off * s)) @ M["Hip"])
    return M


FKS = {nm: [placed(nm, t, dict(raw[nm][t])) for t in range(len(raw[nm]))] for nm, *_ in CLIPS}
HEADV = None


def head_front(M):
    """The face's front: the most forward head vertices (rest offsets in the Head bone's frame)."""
    global HEADV
    if HEADV is None:
        mask = L.group_mask(mesh, ["Head", "FacialBone", "L_Eye", "R_Eye"], 0.5)
        P = L.mesh_points(mesh)[mask]
        Mi = (sk.W @ REST["Head"]).inverted()
        loc = [Mi @ Vector(p) for p in P]
        loc.sort(key=lambda v: -(sk.W @ REST["Head"] @ v).x)
        HEADV = loc[:400]
    return max((M["Head"] @ v).x for v in HEADV)


for nm, *_ in CLIPS:
    hx = [head_front(FKS[nm][t]) for t in range(0, len(FKS[nm]), 3)]
    shx = [FKS[nm][t]["L_Upperarm"].translation.x for t in range(len(FKS[nm]))]
    log("leaned body", nm, "face front x max %.3f" % max(hx), "shoulder x %.3f..%.3f" % (min(shx), max(shx)),
        "hip x %.3f..%.3f" % (min(FKS[nm][t]["Hip"].translation.x for t in range(len(FKS[nm]))),
                              max(FKS[nm][t]["Hip"].translation.x for t in range(len(FKS[nm])))))


# round 2: where the transitions meet the loops on the test trellis: (which end, loop, the loop's repeat in rungs)
BOUND = {"climb_on_bottom": ("end", "climb_up", 0), "climb_on_top": ("end", "climb_down", 8),
         "climb_off_top": ("start", "climb_up", 8), "climb_off_bottom": ("start", "climb_down", 0)}


def cross_ref(name, key, c, n):
    """For a transition's rung contact still held at its end (or already held at its start), the reference the
    neighbouring loop uses for the same contact, placed in this clip's frame: (FK frame, extra lift, frame)."""
    if name not in BOUND or c["kind"] != "rung":
        return None
    side, partner, rep = BOUND[name]
    if (side == "end" and c["b"] != n - 1) or (side == "start" and c["a"] != 0):
        return None
    off_a = next(cc[2] for cc in CLIPS if cc[0] == name)
    _, _, off_p, _, rise_p, _ = next(cc for cc in CLIPS if cc[0] == partner)
    cons_p = CON[partner][key]
    n_p = len(FK[partner])
    first_p = next((d for d in cons_p if d["a"] == 0), None)
    last_p = next((d for d in cons_p if d["b"] == n_p - 1), None)
    cand = first_p if side == "end" else last_p
    cdz = 0
    if cand is None and side == "end" and last_p is not None:     # held through the loop's seam into its start
        cand, cdz = last_p, -rise_p
    elif cand is None and side == "start" and first_p is not None:  # held from the loop's start back to its end
        cand, cdz = first_p, rise_p
    if cand is None or cand["kind"] != "rung" or c["k"] + off_a != cand["k"] + cdz + off_p + rep:
        return None
    dz = (rep + cdz) * s
    ref_c = cand
    if cdz == 0 and cand is first_p and last_p is not None and last_p["kind"] == "rung" and \
            last_p["k"] == first_p["k"] + rise_p:
        ref_c, dz = last_p, dz - rise_p * s
    fr = (ref_c["a"] + ref_c["b"]) // 2
    return {k: Matrix.Translation((0, 0, dz)) @ v for k, v in FK[partner][fr].items()}, 0.0, fr


def build_goals(name):
    _, src, off, fam, rise, landing = next(c for c in CLIPS if c[0] == name)
    Ms = FK[name]
    n = len(Ms)
    loop = rise != 0
    per = n - 1
    dl = report["delta_hand"][fam]
    goals = {}
    info = {}
    for limb in ("hand", "foot"):
        for x in "LR":
            key = x + "_" + limb
            end = x + LIMB[limb][2]
            cons = [dict(c) for c in CON[name][key]]
            g = [None] * n
            # loops: a contact running into the seam continues at the start, one cycle on
            links = {}
            if loop:
                first = next((c for c in cons if c["a"] == 0), None)
                last = next((c for c in cons if c["b"] == n - 1), None)
                if first and last and first["kind"] == last["kind"] and \
                        (first["kind"] != "rung" or last["k"] == first["k"] + rise):
                    links[id(first)] = last
            for c in cons:
                ref_c = links.get(id(c), c)
                fr = (ref_c["a"] + ref_c["b"]) // 2
                shift = (ref_c is not c)
                Mref = Ms[fr]
                dzs = -rise * s if shift else 0.0
                c["ref"] = fr
                xr = cross_ref(name, key, c, n) if ROUND >= 2 else None
                if xr is not None:     # round 2: a contact that runs on into the next clip uses that clip's target
                    Mref, dzs, c["ref"] = xr
                    c["ref_from"] = BOUND[name][1]
                if limb == "foot":
                    Mf_ref = Matrix.Translation((0, 0, dzs)) @ Mref[end]
                    if c["kind"] == "rung":
                        k_t = c["k"] + off
                        sd = SOLE[x]
                        yc = Mf_ref.translation.y
                        for t in range(c["a"], c["b"] + 1):
                            p, R, meta = foot_goal_rung(x, Mf_ref, Ms[t][end], k_t, yc)
                            g[t] = (p, R)
                        c["k_t"] = k_t
                        c.update(meta)
                    else:
                        z_s = sp["roof_z"] if c["kind"] == "roof" else 0.0
                        p, R = foot_goal_flat(x, Mf_ref, z_s, c["kind"] == "roof")
                        for t in range(c["a"], c["b"] + 1):
                            g[t] = (p, R)
                else:
                    Ms_ref = Matrix.Translation((0, 0, dzs)) @ Mref[x + "_PalmSocket"]
                    if c["kind"] == "rung":
                        k_t = c["k"] + off + dl
                        bc, bd = L.GRIP_BAR[x]
                        yb = (Ms_ref.translation + L.rot_of(Ms_ref) @ bc).y
                        lim = sp["rail_y"] - 0.07
                        yb = max(-lim, min(lim, yb))
                        for t in range(c["a"], c["b"] + 1):
                            g[t] = hand_goal_rung(x, Ms_ref, Ms[t][x + "_PalmSocket"], k_t, yb)
                        c["k_t"] = k_t
                    else:
                        sh = Matrix.Translation((0, 0, dzs)) @ FKS[name][fr][x + "_Upperarm"]
                        p, R = hand_goal_press(x, Ms_ref, sh.translation, ARM_LEN[x])
                        for t in range(c["a"], c["b"] + 1):
                            g[t] = (p, R)
                    if ROUND >= 2:   # round 2: a hand takes hold only once its arm can reach (and lets go before)
                        def far(t):
                            return (g[t][0] - FKS[name][t][x + "_Upperarm"].translation).length / ARM_LEN[x] > 0.985
                        a0, b0 = c["a"], c["b"]
                        while c["a"] <= c["b"] and far(c["a"]) and not (loop and c["a"] == 0):
                            g[c["a"]] = None
                            c["a"] += 1
                        while c["b"] >= c["a"] and far(c["b"]) and not (loop and c["b"] == n - 1):
                            g[c["b"]] = None
                            c["b"] -= 1
                        if c["b"] - c["a"] + 1 < 3:
                            for t in range(a0, b0 + 1):
                                g[t] = None
                            c["dropped"] = True
                        elif (c["a"], c["b"]) != (a0, b0):
                            c["trimmed_from"] = [a0, b0]
                if limb == "foot" and ROUND >= 2:   # round 2: the real boot touches its rung or floor by 0.5 mm
                    for t in range(c["a"], c["b"] + 1):
                        g[t] = (boot_fit(x, g[t][0], g[t][1], c["kind"], c.get("k_t")), g[t][1])
                    if c["kind"] == "rung":   # and a foot leaves its rung once the leg can no longer reach it
                        def far(t):
                            return (g[t][0] - FKS[name][t][x + "_Thigh"].translation).length / LEG_LEN[x] > 0.995
                        while c["b"] > c["a"] + 2 and far(c["b"]) and not (loop and c["b"] == n - 1):
                            g[c["b"]] = None
                            c["b"] -= 1
                        while c["a"] < c["b"] - 2 and far(c["a"]) and not (loop and c["a"] == 0):
                            g[c["a"]] = None
                            c["a"] += 1
            cons = [c for c in cons if not c.get("dropped")]
            for fc_, lc_ in [(f_, l_) for f_ in cons for l_ in cons if links.get(id(f_)) is l_]:
                lc_["b_eff"] = (n - 1) + fc_["b"]      # a loop contact through the seam ends in the next cycle
            kind_at = {}
            for c in cons:
                for t in range(c["a"], c["b"] + 1):
                    kind_at[t] = c["kind"]
            # offsets between contacts, on the leaned body the solve starts from
            fk = [(FKS[name][t][end].translation.copy(), L.rot_of(FKS[name][t][end])) for t in range(n)]
            offs = [None] * n
            for t in range(n):
                if g[t] is not None:
                    offs[t] = (g[t][0] - fk[t][0], g[t][1] @ fk[t][1].inverted())
            idx = [t for t in range(n) if offs[t] is not None]
            for t in range(n):
                if offs[t] is not None:
                    continue
                if not idx:
                    offs[t] = (Vector(), Quaternion())
                    continue
                prev = [i for i in idx if i < t]
                nxt = [i for i in idx if i > t]
                if loop:     # the neighbouring contacts round the seam, one cycle on or back
                    pa, oa = (prev[-1], offs[prev[-1]]) if prev else (idx[-1] - per, offs[idx[-1]])
                    nb, ob = (nxt[0], offs[nxt[0]]) if nxt else (idx[0] + per, offs[idx[0]])
                    w = L.smoothstep((t - pa) / float(nb - pa))
                elif prev and nxt:
                    pa, nb = prev[-1], nxt[0]
                    oa, ob = offs[pa], offs[nb]
                    w = L.smoothstep((t - pa) / float(nb - pa))
                elif nxt:   # before the first contact: ease in from the retargeted pose
                    nb = nxt[0]
                    oa, ob = (Vector(), Quaternion()), offs[nb]
                    w = L.smoothstep((t - (nb - EASE)) / float(EASE))
                else:       # after the last contact: ease out to the retargeted pose
                    pa = prev[-1]
                    oa, ob = offs[pa], (Vector(), Quaternion())
                    w = L.smoothstep((t - pa) / float(EASE))
                pos = oa[0].lerp(ob[0], w)
                if ROUND >= 2 and limb == "hand" and (prev or loop) and (nxt or loop):
                    ka, kb = kind_at.get(pa % per if loop else pa), kind_at.get(nb % per if loop else nb)
                    if "roof" in (ka, kb) and ka != kb:
                        # round 2: to or from the roof top the hand rises clear of the coping first, then moves over
                        # it (or back over it, then down), with a 5 cm arc, instead of cutting through its corner
                        u = (t - pa) / float(nb - pa)
                        if kb == "roof":
                            wx, wz = L.smoothstep((u - 0.35) / 0.65), L.smoothstep(u / 0.65)
                        else:
                            wx, wz = L.smoothstep(u / 0.65), L.smoothstep((u - 0.35) / 0.65)
                        pos = Vector((oa[0].x + (ob[0].x - oa[0].x) * wx, oa[0].y + (ob[0].y - oa[0].y) * w,
                                      oa[0].z + (ob[0].z - oa[0].z) * wz + 0.05 * math.sin(math.pi * u)))
                offs[t] = (pos, oa[1].slerp(ob[1], w))
            goals[key] = [(fk[t][0] + offs[t][0], (offs[t][1] @ fk[t][1]).normalized()) for t in range(n)]
            info[key] = [{k: v for k, v in c.items() if k != "id"} for c in cons]
    return goals, info


def finger_weights(cons, n, kind, loop=False, extra=None):
    """How far a hand's fingers close (hand_grip or hand_flat_press) or a boot's toe straightens, per frame: 1
    through a contact, eased over F_IN frames as it starts and F_OUT before it ends. Round 2: a loop's contacts
    repeat one cycle either side, and a transition sees the neighbouring loop's contacts (extra: (contact, frame
    shift) pairs) before or after it, so the weights run on through seams and joins; a contact already there at a
    transition's first frame, or still there at its last with nothing next door, does not ease there."""
    w = [0.0] * n
    ivs = [(c["a"], c["b"]) for c in cons if c["kind"] == kind]
    if ROUND >= 2:
        per = n - 1
        if loop:
            ivs = [(a + k * per, b + k * per) for a, b in ivs for k in (-1, 0, 1)]
        ext = extra or {}
        ivs += [(c["a"] + sh, c["b"] + sh) for c, sh in ext.get("pairs", []) if c["kind"] == kind]
        ivs.sort()
        merged = []
        for a, b in ivs:
            if merged and a <= merged[-1][1] + 1:
                merged[-1] = (merged[-1][0], max(merged[-1][1], b))
            else:
                merged.append((a, b))
        ivs = merged
    for a, b in ivs:
        a_e, b_e = a, b
        if ROUND >= 2 and not loop:
            if a <= 0 and not (extra or {}).get("before"):
                a_e = -100
            if b >= n - 1 and not (extra or {}).get("after"):
                b_e = n + 100
        if b < -1 or a > n:
            continue
        for t in range(max(0, a - 1), min(n, b + 2)):
            if t < a_e + F_IN:
                v = L.smoothstep((t - (a_e - 1)) / float(F_IN + 1))
            elif t > b_e - F_OUT:
                v = L.smoothstep(((b_e + 1) - t) / float(F_OUT + 1))
            else:
                v = 1.0
            w[t] = max(w[t], v)
    return w


def blend_basis(a, b, w):
    la, qa, sa = a.decompose()
    lb, qb, sb = b.decompose()
    return Matrix.LocRotScale(la.lerp(lb, w), qa.slerp(qb, w), sa.lerp(sb, w))


FINAL = {}
GOALS = {nm: build_goals(nm) for nm, *_ in CLIPS}
BLEND = 8


def join_inputs(name, t):
    """Round 2: in a transition's BLEND frames next to a loop, the solve's inputs (the retargeted pose and every
    hand and foot target) are eased into the loop's own inputs at its joining frame, placed where the game plays
    it, so the solved poses meet exactly while every contact the two share stays on its target. Returns
    (weight, raw pose, goals) or None."""
    if ROUND < 2 or name not in BOUND:
        return None
    side, partner, rep = BOUND[name]
    n = len(FK[name])
    i = (n - 1 - t) if side == "end" else t
    if i > BLEND:
        return None
    w = L.smoothstep((BLEND - i) / float(BLEND))
    bf = 0 if side == "end" else len(FK[partner]) - 1
    off_a = next(cc[2] for cc in CLIPS if cc[0] == name)
    off_p = next(cc[2] for cc in CLIPS if cc[0] == partner)
    rb = dict(raw[partner][bf])
    Mb = sk.world(rb)
    sk.set_world(Mb, rb, "Hip", Matrix.Translation((0, 0, (off_p + rep - off_a) * s)) @ Mb["Hip"])
    gp = GOALS[partner][0]
    lift = Vector((0, 0, rep * s))
    return w, rb, {k: (v[bf][0] + lift, v[bf][1]) for k, v in gp.items()}


def weights_for(name):
    """Per frame: each hand's grip and press weights (fingers) and each boot's standing weight (toe)."""
    goals, info = GOALS[name]
    n = len(FK[name])
    loop = next(cc[4] for cc in CLIPS if cc[0] == name) != 0
    hc = info if ROUND >= 2 else CON[name]     # round 2: the reach-trimmed contacts

    def nb(key):
        """Round 2: the neighbouring loop's contacts in this transition's frame count (see finger_weights)."""
        if ROUND < 2 or name not in BOUND:
            return None
        side, partner, rep = BOUND[name]
        n_p = len(FK[partner])
        cons_p = CON[partner][key]
        if side == "end":
            return dict(after=True, pairs=[(c, n - 1) for c in cons_p] +
                        [(c, n - 1 - (n_p - 1)) for c in cons_p if c["b"] == n_p - 1])
        return dict(before=True, pairs=[(c, -(n_p - 1)) for c in cons_p])
    fw = {x: (finger_weights(hc[x + "_hand"], n, "rung", loop, nb(x + "_hand")),
              finger_weights(hc[x + "_hand"], n, "roof", loop, nb(x + "_hand"))) for x in "LR"}
    ws = {x: finger_weights(info[x + "_foot"], n, "rung", loop, nb(x + "_foot")) for x in "LR"}
    for x in "LR":
        for kd in ("ground", "roof"):
            ws[x] = [max(u, v) for u, v in zip(ws[x], finger_weights(info[x + "_foot"], n, kd, loop, nb(x + "_foot")))]
    return fw, ws


WEIGHTS = {nm: weights_for(nm) for nm, *_ in CLIPS}
if ROUND >= 2:
    # round 2: in the joining frames the finger and toe weights ease into the loop's too (the loop lets go of a
    # rung at its seam a few frames before climb_off_bottom does, which left the fingers 25 mm apart at the join)
    for nm, (side, partner, rep) in BOUND.items():
        fw, ws = WEIGHTS[nm]
        fwp, wsp = WEIGHTS[partner]
        n = len(FK[nm])
        bf = 0 if side == "end" else len(FK[partner]) - 1
        for i in range(BLEND + 1):
            t = n - 1 - i if side == "end" else i
            wj = L.smoothstep((BLEND - i) / float(BLEND))
            for x in "LR":
                for j in (0, 1):
                    fw[x][j][t] += (fwp[x][j][bf] - fw[x][j][t]) * wj
                ws[x][t] += (wsp[x][bf] - ws[x][t]) * wj

for name, src, off, fam, rise, landing in CLIPS:
    t0 = time.time()
    goals, info = GOALS[name]
    n = len(FK[name])
    loop = rise != 0
    fw, ws = WEIGHTS[name]
    out = []
    stats = {k: dict(miss=0.0, ratio=0.0, miss_f=None) for k in goals}
    twist = {x: 0.0 for x in "LR"}
    for t in range(n):
        bas = {k: v.copy() for k, v in raw[name][t].items()}
        jn = join_inputs(name, t)
        if jn is not None:
            bas = {k: blend_basis(v, jn[1][k], jn[0]) for k, v in bas.items()}
        M = placed(name, t, bas)
        for limb in ("foot", "hand"):
            for x in "LR":
                key = x + "_" + limb
                up, lo, en = (x + b for b in LIMB[limb])
                p, R = goals[key][t]
                if jn is not None:
                    pj, Rj = jn[2][key]
                    p, R = p.lerp(pj, jn[0]), R.slerp(Rj, jn[0])
                ratio, miss = L.solve_limb(sk, M, bas, up, lo, en, p, R)
                st = stats[key]
                st["ratio"] = max(st["ratio"], ratio)
                if miss > st["miss"]:
                    st["miss"], st["miss_f"] = miss, t
                if limb == "foot" and ROUND >= 2 and ws[x][t] > 0:
                    # round 2: a standing boot keeps its toe straight (the stiff boot lies on the rung or floor)
                    tb = x + "_ToeBase"
                    bas[tb] = blend_basis(bas[tb], Matrix.Translation(bas[tb].translation), ws[x][t])
                    sk.subtree(M, bas, en)
        for x in "LR":
            wg, wp = fw[x]
            for bn in L.FINGER_BONES[x]:
                b = bas[bn]
                if wg[t] > 0 and "hand_grip" in POSES:
                    b = blend_basis(b, POSES["hand_grip"][bn], wg[t])
                if wp[t] > 0 and "hand_flat_press" in POSES:
                    b = blend_basis(b, POSES["hand_flat_press"][bn], wp[t])
                bas[bn] = b
            sk.subtree(M, bas, x + "_Hand")
            twist[x] = max(twist[x], abs(L.share_twist(sk, M, bas, x)))
        out.append(bas)
    seam = None
    if loop:
        M0 = sk.world(out[0])
        M1 = sk.world(out[-1])
        seam_pos = max(((M1[b].translation - Vector((0, 0, rise * s))) - M0[b].translation).length for b in NAMES)
        seam_rot = max(math.degrees(out[0][b].to_quaternion().rotation_difference(out[-1][b].to_quaternion()).angle)
                       for b in NAMES if b != "Hip")
        seam = dict(pos_mm=round(1000 * seam_pos, 2), rot_deg=round(seam_rot, 2))
        last = {k: v.copy() for k, v in out[0].items()}
        Ml = sk.world(last)
        sk.set_world(Ml, last, "Hip", Matrix.Translation((0, 0, rise * s)) @ Ml["Hip"])
        out[-1] = last
    FINAL[name] = out
    report["clips"][name] = dict(
        source=src, frames=n, offset_rungs=off, loop=loop, rise_rungs=rise, seam_before_closing=seam,
        ik={k: dict(max_reach_ratio=round(v["ratio"], 3), max_miss_mm=round(1000 * v["miss"], 2),
                    miss_frame=v["miss_f"]) for k, v in stats.items()},
        twist_max_deg={x: round(v, 1) for x, v in twist.items()},
        contacts=info, seconds=round(time.time() - t0, 1))
    log("solved", name, "in", round(time.time() - t0, 1), "s; ik", report["clips"][name]["ik"], "seam", seam,
        "twist", report["clips"][name]["twist_max_deg"])

if ROUND >= 2:
    # round 2: how well the transitions now meet the loops (the inputs were joined in join_inputs; round 2's first
    # check had found up to 7.5 cm between climb_on_bottom's last frame and climb_up's first)
    for name, (side, partner, rep) in BOUND.items():
        tgt = dict(FINAL[partner][0] if side == "end" else FINAL[partner][-1])
        Mt = sk.world(tgt)
        sk.set_world(Mt, tgt, "Hip", Matrix.Translation((0, 0, rep * s)) @ Mt["Hip"])
        Ma = sk.world(FINAL[name][-1 if side == "end" else 0])
        jump = max((Ma[b].translation - Mt[b].translation).length for b in NAMES if b != "BoneRoot")
        report["clips"][name]["joined_to"] = dict(loop=partner, side=side, repeat_rungs=rep, frames=BLEND,
                                                  jump_mm=round(1000 * jump, 2))
        log("joined", name, side, "to", partner, "remaining jump %.2f mm" % (1000 * jump))

# ------------------------------------------------------------------------------------------------ write and export
for o in list(bpy.data.actions):
    if o.name.startswith("climb_"):
        bpy.data.actions.remove(o)
acts = []
for name, src, off, fam, rise, landing in CLIPS:
    info = report["clips"][name]
    ex = dict(climb_clip=name, source_clip=src, source="MoCap Online Ladder Pro (OSHA 12 in), retargeted with "
              "Auto-Rig Pro Quick Rig + Remap, contacts by tools/anim/fit_climb.py",
              rung_spacing_m=round(s, 5), rung_diameter_m=round(2 * r, 4), trellis_rungs=sp["rungs"],
              roof_top_m=round(sp["roof_z"], 4), placed_offset_rungs=off, placed_offset_m=round(off * s, 5),
              loops=rise != 0, rise_per_cycle_m=round(rise * s, 5),
              repeats_on_test_trellis=REPEATS if rise else 1,
              contacts_json=json.dumps({k: [dict(kind=c["kind"], frames=[c["a"], c["b"]], rung=c.get("k_t"))
                                            for c in v] for k, v in info["contacts"].items()}))
    acts.append(L.write_action(arm, name, FINAL[name], NAMES, ex))
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
for tr in list(ad.nla_tracks):
    ad.nla_tracks.remove(tr)
for act in acts:
    tr = ad.nla_tracks.new()
    tr.name = act.name
    st = tr.strips.new(act.name, 0, act)
    if hasattr(st, "action_slot") and len(act.slots):
        st.action_slot = act.slots[0]
    tr.mute = True
for a in list(bpy.data.actions):
    if a.name.startswith("raw_"):
        if ROUND >= 2:     # round 2: only the six clips go in the file (round 1 also wrote the raw retargets)
            bpy.data.actions.remove(a)
        else:
            a.use_fake_user = False
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects:
    o.select_set(False)
arm.select_set(True)
mesh.select_set(True)
glb = C.out("skywright-climb.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True,
                          export_anim_slide_to_zero=True, export_extras=True)
log("exported", glb, os.path.getsize(glb), "bytes")
coll, tobjs = L.build_trellis(sp)
tg = C.out("test-trellis.glb")
L.export_trellis(tg, tobjs, sp)
log("exported", tg, os.path.getsize(tg), "bytes")
bpy.ops.wm.save_as_mainfile(filepath=C.out("work", "fit_r%d.blend" % ROUND))
report["seconds"] = round(time.time() - T0, 1)
C.write_json(C.out("climb-fit-r%d.json" % ROUND), report)
C.write_json(C.out("climb-fit.json"), report)
log.done()
