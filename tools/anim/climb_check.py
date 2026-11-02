"""The builder's check: measures the exported climb frame by frame, on Blender's own deformed mesh. Anyone can rerun
it; the lead's clearance_check.py is the referee for skin inside the trellis.

Reads <out>/<character>-climb.glb (the clips, with each clip's contacts and placement in its glTF extras),
<out>/test-trellis.glb (its numbers in the trellis node's extras), the character's input file (its rest skeleton),
<out>/grip_fit.json (its grip bar and press plane) and its skeleton map (tools/anim/rigs/). Checks, per clip:
  bones     the same joints, parents and rest transforms as the input file, sockets included
  inside    every body part's deepest skin inside every solid (rungs, rails, brackets, the wall, the roof slab,
            the ground slab), every frame, loops at every place they repeat (the same vertex sets as the fit)
  grip      while a hand holds a rung: the grip bar off the rung's axis and its angle to it, the fingers' skin into
            the rung and each finger's gap (held frames: past the closing and before the opening, except where a
            hold runs on through a loop's seam or into the next clip)
  roof      while a palm holds the roof: its skin over the roof top (within 3 mm, not in it), behind the edge
  held      (b) every frame with no foot or knee on the ground or the roof has a hand holding a rung or the roof;
            a foot leaves the ground or the roof for a rung only once a hand holds
  ik        each hand's and foot's IK miss on every frame (the fit's own, from the clip's extras) and how
            stretched each arm and leg is on the file
  arms      (d) per grip as it takes hold: the hand against the shoulder and the eyes, the reach, the body's
            distance from the rungs, the elbow's distance out from the body
  wrists    (e) each wrist's twist, extension and side bend from the rest pose, every frame
  feet      (g) per stance on a rung: where along the boot the rung sits (heel 0 .. toe 1) and the sole's pitch,
            at landing and through the stance; the stance's slide along, round and off the rung (worst frame)
  top       (c) the top clips' length, the lowest the head comes relative to the hips, the most the spine bends
  seams     the loops: last frame against the first moved by the rise; joins between clips as a game plays them,
            each loop placed by its own extras (rise_per_cycle_m, repeats_on_test_trellis)
Writes <out>/climb-check.json and .md, or with --tag only <out>/climb-check-TAG.json and .md, or with
--report PREFIX the two files PREFIX.json and PREFIX.md (e.g. --report local/out/climb-check for the usual names).
Run: Blender -b --python-exit-code 1 --python tools/anim/climb_check.py -- --character CHAR.glb [--tag T]
"""
import json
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
TAG = C.opt("--tag", "")
log = C.Log("climb_check" + ("_" + TAG if TAG else ""))
T0 = time.time()
CH = C.read_json(C.out("character.json"), "character measurements")
GF = C.read_json(C.out("grip_fit.json"), "grip fit")
CLIPS = C.opt("--clips") or C.out("%s-climb.glb" % CH["name"])
TRELLIS = C.opt("--trellis") or C.out("test-trellis.glb")
HELD_S = 0.15            # s: a grip's first and last this long are its fingers closing or opening
ROOF_NEAR = 0.003        # m: a palm or boot within this of the roof top (or the ground) rests on it
GRIP_BAR_OK = 0.003      # m: a held grip's bar line within this of the rung's axis
FINGER_OK = 0.002        # m: each finger within this of the rung, none further in than this
AIMS = dict(twist=60.0, extension=45.0, side=20.0)

sc = C.empty_scene(CH["fps"])
objs = C.import_glb(TRELLIS)
sp = next(json.loads(o["trellis_spec"]) for o in objs if "trellis_spec" in o.keys())
for o in objs:
    bpy.data.objects.remove(o, do_unlink=True)
solids = L.Solids(sp)
s_, r_ = sp["spacing"], sp["rung_r"]

objs = C.import_glb(C.CHAR)
a0 = next(o for o in objs if o.type == "ARMATURE")
ref = {b.name: ((b.parent.name if b.parent else None), a0.matrix_world @ b.matrix_local) for b in a0.data.bones}
rg = RIG.find(list(ref), CH["rig"])
for o in objs:
    bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
acts_before = set(bpy.data.actions)
objs = C.import_glb(CLIPS)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
if arm.animation_data:
    for t in arm.animation_data.nla_tracks:
        t.mute = True
EX = C.glb_extras(CLIPS)
ORDER = [n for n in ("climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down", "climb_off_bottom")
         if n in acts]
res = dict(tag=TAG, clips_file=C.rel(CLIPS), trellis_file=C.rel(TRELLIS), character=CH["name"], spec=sp, clips={})
B = lambda x, role: rg.b(x, role)  # noqa: E731

# ------------------------------------------------------------------------------------------------ bones
out_b = {b.name: ((b.parent.name if b.parent else None), arm.matrix_world @ b.matrix_local) for b in arm.data.bones}
res["bones"] = dict(count=len(out_b), input_count=len(ref), missing=sorted(set(ref) - set(out_b)),
                    extra=sorted(set(out_b) - set(ref)),
                    parent_changed=sorted(n for n in ref if n in out_b and ref[n][0] != out_b[n][0]),
                    rest_max_move_mm=round(1000 * max((ref[n][1].translation - out_b[n][1].translation).length
                                                      for n in ref if n in out_b), 3),
                    rest_max_turn_deg=round(max(math.degrees(ref[n][1].to_quaternion().rotation_difference(
                        out_b[n][1].to_quaternion()).angle) for n in ref if n in out_b), 3),
                    sockets=sorted(n for n in out_b if "Socket" in n))
log("bones", res["bones"])

# ------------------------------------------------------------------------------------------------ vertex sets
main = L.main_bones(mesh)
PART = np.array([rg.part_of(b) for b in main])
PARTS = sorted(set(PART))
M_HAND = {x: L.weight_mask(mesh, [B(x, "hand")] + rg.fingers(x), 0.5) for x in RIG.SIDES}
M_FING = {x: L.weight_mask(mesh, rg.fingers(x), 0.5) for x in RIG.SIDES}
M_TIP = {x: {f: L.weight_mask(mesh, rg.finger(x, f)[1:], 0.5) for f in RIG.FINGERS} for x in RIG.SIDES}
M_PALM = {x: L.weight_mask(mesh, [B(x, "hand")], 0.5) for x in RIG.SIDES}
M_BOOT = {x: L.weight_mask(mesh, [B(x, "foot"), B(x, "toe")], 0.5) for x in RIG.SIDES}
M_KNEE = {x: L.weight_mask(mesh, [B(x, "calf"), B(x, "knee_share")], 0.5) for x in RIG.SIDES}
BAR = {x: (Vector(GF[x]["centre"]), Vector(GF[x]["dir"]).normalized()) for x in RIG.SIDES}
SOLE = {x: CH["side"][x]["sole"] for x in RIG.SIDES}
sk = L.Skel(arm)
ARM_LEN = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
LEG_LEN = {x: sk.length(B(x, "thigh"), B(x, "calf")) + sk.length(B(x, "calf"), B(x, "foot")) for x in RIG.SIDES}
# is the rest pose a neutral wrist? the hand's long axis (wrist to middle knuckle) against the forearm's
rest_w = {}
for x in RIG.SIDES:
    fa = (sk.rest[B(x, "hand")].translation - sk.rest[B(x, "forearm")].translation).normalized()
    hd = (sk.rest[rg.finger(x, "middle")[0]].translation - sk.rest[B(x, "hand")].translation).normalized()
    rest_w[x] = round(math.degrees(fa.angle(hd)), 1)
res["wrist_rest_bend_deg"] = rest_w
log("rest wrist: angle between forearm and hand", rest_w)


def rung_dist(P, k, dz=0.0):
    """Signed distance of points to rung k's surface (negative inside); points beyond the rung's ends are far."""
    zc = L.rung_z(sp, k) - dz
    d = np.hypot(P[:, 0] - sp["rung_x"], P[:, 2] - zc) - r_
    d[np.abs(P[:, 1]) > sp["rail_y"]] = 1.0
    return d


def on_roof_or_ground(P):
    """How far a set of skin points is over the ground or the roof top under it (None: over neither)."""
    over_roof = (P[:, 0] > sp["roof_edge_x"]) & (P[:, 2] > sp["roof_z"] - sp["roof_t"])
    best = None
    if over_roof.any():
        best = float((P[over_roof, 2] - sp["roof_z"]).min())
    low = float(P[:, 2].min())
    if low < 0.2:
        best = low if best is None else min(best, low)
    return best


def contacts_of(name):
    cj = EX.get(name, {}).get("contacts_json", "{}")
    return json.loads(cj) if isinstance(cj, str) else cj


# ------------------------------------------------------------------------------------------------ per clip
W = {}


def keep(key, val, clip, frame, extra=None, bigger=True):
    cur = W.get(key)
    if cur is None or (val > cur["value"] if bigger else val < cur["value"]):
        W[key] = dict(value=round(float(val), 3), clip=clip, frame=frame, **(extra or {}))


for name in ORDER:
    act = acts[name]
    ex = EX.get(name, {})
    L.assign(arm, act)
    f0, f1 = (int(round(v)) for v in act.frame_range)
    n = f1 - f0 + 1
    fps = float(ex.get("fps", CH["fps"]))
    held_n = C.frames(HELD_S, fps)
    con = contacts_of(name)
    loops = bool(ex.get("loops"))
    rise = float(ex.get("rise_per_cycle_m", 0.0))
    reps = int(ex.get("repeats_on_test_trellis", 1)) if loops else 1
    places = [i * abs(rise) for i in range(reps)] if loops else [0.0]
    ikm = json.loads(ex.get("ik_miss_json", "{}"))
    cr = dict(frames=n, fps=fps, seconds=round((n - 1) / fps, 3), loops=loops, places=len(places), inside={},
              grip=[], roof=[], stands={}, wrist={}, held=dict(frames_unheld=0, unheld=[], foot_left_without_hold=[]),
              ik={}, arms=[], top=None)
    stance = {}
    stretch = {k: (0.0, None) for k in ("L_hand", "R_hand", "L_foot", "R_foot")}
    wr = {x: {k: (0.0, None) for k in AIMS} for x in RIG.SIDES}
    wr_over = {x: [] for x in RIG.SIDES}
    head_low, spine_bend = (9.0, None), (0.0, None)
    first = last = None
    for t in range(n):
        sc.frame_set(f0 + t)
        P = L.mesh_points(mesh)
        first = P if first is None else first
        last = P
        pb = arm.pose.bones
        mw = arm.matrix_world
        Mw = {b.name: mw @ b.matrix for b in pb}
        # every part against every solid, at every place
        for pi, dz in enumerate(places):
            Q = P + np.array([0.0, 0.0, dz])
            for nm, kind, prm in solids.items:
                d = L.Solids.depth(Q, kind, prm)
                over = d > -0.004
                if not over.any():
                    continue
                for part in np.unique(PART[over]):
                    dd = np.where(PART == part, d, -1.0)
                    i = int(np.argmax(dd))
                    kk = "%s|%s" % (part, nm.split(".")[0] if not nm.startswith("rung") else "rung")
                    cur = cr["inside"].get(kk)
                    if cur is None or dd[i] > cur["mm"] / 1000:
                        cr["inside"][kk] = dict(mm=round(1000 * float(dd[i]), 2), frame=t, solid=nm, place=pi,
                                                bone=str(main[i]))
        # holds and supports this frame
        holds, supports = [], []
        for x in RIG.SIDES:
            for c in con.get(x + "_hand", []):
                a, b = c["frames"]
                if not a <= t <= b:
                    continue
                Ms = Mw[B(x, "palm_socket")]
                R = Ms.to_quaternion().normalized()
                if c["kind"] == "rung":
                    k = c["rung"]
                    zc = L.rung_z(sp, k)
                    bc, bd = BAR[x]
                    Bp = Ms.translation + R @ bc
                    bar = math.hypot(Bp.x - sp["rung_x"], Bp.z - zc)
                    ang = math.degrees((R @ bd).angle(Vector((0, 1, 0)) if x == "R" else Vector((0, -1, 0))))
                    din = float(-rung_dist(P[M_FING[x]], k).min())
                    hin = float(-rung_dist(P[M_HAND[x]], k).min())
                    gaps = {f: float(rung_dist(P[M_TIP[x][f]], k).min()) for f in RIG.FINGERS}
                    held = (t - a >= held_n or a == 0) and (b - t >= held_n or b == n - 1)
                    ok = bar <= GRIP_BAR_OK and max(gaps.values()) <= FINGER_OK and hin <= FINGER_OK
                    cr["grip"].append(dict(hand=x, frame=t, rung=k, held=held, bar_mm=round(1000 * bar, 2),
                                           bar_angle_deg=round(ang, 1), fingers_in_mm=round(1000 * din, 2),
                                           hand_in_mm=round(1000 * hin, 2), gap_mm=round(1000 * max(gaps.values()), 2),
                                           open_finger=max(gaps, key=gaps.get), holds=ok))
                    if ok:
                        holds.append((x, "rung %d" % k))
                    if held:
                        keep("grip_bar_off_axis_held_mm", 1000 * bar, name, t, dict(hand=x))
                        keep("grip_finger_gap_held_mm", 1000 * max(gaps.values()), name, t, dict(hand=x))
                        keep("grip_skin_in_held_mm", 1000 * max(din, hin), name, t, dict(hand=x))
                        keep("grip_bar_angle_held_deg", ang, name, t, dict(hand=x))
                elif c["kind"] == "roof":
                    Q = P[M_PALM[x]]
                    over = Q[:, 0] > sp["roof_edge_x"]
                    gap = float((Q[over, 2] - sp["roof_z"]).min()) if over.any() else 9.0
                    allh = P[M_HAND[x]]
                    o2 = allh[:, 0] > sp["roof_edge_x"]
                    deepest = float(-(allh[o2, 2] - sp["roof_z"]).min()) if o2.any() else -9.0
                    behind = float(Ms.translation.x - sp["roof_edge_x"])
                    ok = 0.0 - 0.0005 <= gap <= ROOF_NEAR and deepest <= 0.002
                    cr["roof"].append(dict(hand=x, frame=t, palm_over_roof_mm=round(1000 * gap, 2),
                                           deepest_in_mm=round(1000 * deepest, 2),
                                           socket_behind_edge_mm=round(1000 * behind, 1), holds=ok))
                    keep("roof_palm_gap_mm", 1000 * abs(gap), name, t, dict(hand=x))
                    if ok:
                        holds.append((x, "roof"))
            for c in con.get(x + "_foot", []):
                a, b = c["frames"]
                if a <= t <= b and c["kind"] in ("roof", "ground"):
                    g = on_roof_or_ground(P[M_BOOT[x]])
                    if g is not None and g <= ROOF_NEAR:
                        supports.append((x, c["kind"]))
            g = on_roof_or_ground(P[M_KNEE[x]])
            if g is not None and g <= ROOF_NEAR and P[M_KNEE[x]][:, 2].min() > 0.2:
                supports.append((x, "knee on the roof"))
        if not supports and not holds:
            cr["held"]["frames_unheld"] += 1
            cr["held"]["unheld"].append(t)
        # feet leaving the ground or roof for a rung: a hand must already hold
        for x in RIG.SIDES:
            lst = sorted(con.get(x + "_foot", []), key=lambda c: c["frames"][0])
            for c0, c1 in zip(lst, lst[1:]):
                if c0["kind"] in ("roof", "ground") and c1["kind"] == "rung" and t == c0["frames"][1] + 1:
                    if not holds:
                        cr["held"]["foot_left_without_hold"].append(dict(foot=x, frame=t, to_rung=c1["rung"]))
        # stances on rungs: where the rung sits along the boot, the sole's pitch, the slide
        for x in RIG.SIDES:
            for c in con.get(x + "_foot", []):
                a, b = c["frames"]
                if not (a <= t <= b and c["kind"] == "rung"):
                    continue
                sd = SOLE[x]
                Mf = Mw[B(x, "foot")]
                R = Mf.to_quaternion().normalized()
                fwd = (R @ Vector(sd["forward"])).normalized()
                pitch = math.degrees(math.asin(max(-1.0, min(1.0, fwd.z))))
                Ax = Vector((sp["rung_x"], (Mf @ Vector(sd["point"])).y, L.rung_z(sp, c["rung"])))
                Al = Mf.inverted() @ Ax
                u = Al.dot(Vector(sd["forward"]).normalized())
                frac = (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
                gap = float(rung_dist(P[M_BOOT[x]], c["rung"]).min())
                key = (x, a)
                st = stance.setdefault(key, dict(foot=x, rung=c["rung"], frames=[a, b], rows=[]))
                st["rows"].append((t, frac, pitch, gap, Mf.copy()))
        # wrists
        Mloc = {b.name: b.matrix_basis.copy() for b in pb}
        Mk = sk.world(Mloc)
        for x in RIG.SIDES:
            tw, ext, side = L.wrist_angles(sk, Mk, rg, x)
            for kk, v in (("twist", tw), ("extension", ext), ("side", side)):
                if abs(v) > abs(wr[x][kk][0]):
                    wr[x][kk] = (v, t)
                if abs(v) > AIMS[kk]:
                    wr_over[x].append((t, kk, round(v, 1)))
        # limbs' stretch (a stretched limb is where an IK target lay past its reach)
        for x in RIG.SIDES:
            for limb, up_, en in (("hand", "upperarm", "hand"), ("foot", "thigh", "foot")):
                d = (Mk[B(x, en)].translation - Mk[B(x, up_)].translation).length / (ARM_LEN[x] if limb == "hand" else LEG_LEN[x])
                if d > stretch[x + "_" + limb][0]:
                    stretch[x + "_" + limb] = (d, t)
        # head against the hips, the spine's bend
        hz = Mk[rg.head].translation.z - Mk[rg.hips].translation.z
        if hz < head_low[0]:
            head_low = (hz, t)
        y0 = (Mk[rg.spine[0]].to_3x3() @ Vector((0, 1, 0))).normalized()
        y1 = (Mk[rg.spine[-1]].to_3x3() @ Vector((0, 1, 0))).normalized()
        bend = math.degrees(y0.angle(y1))
        if bend > spine_bend[0]:
            spine_bend = (bend, t)
    # grips as they take hold: arms, shoulders, eyes, body
    for x in RIG.SIDES:
        for c in con.get(x + "_hand", []):
            a, b = c["frames"]
            if c["kind"] != "rung" or (loops and a == 0) or a == 0:
                continue
            t = min(a + held_n, b)
            sc.frame_set(f0 + t)
            Mk = sk.world({bb.name: bb.matrix_basis.copy() for bb in arm.pose.bones})
            S_ = Mk[B(x, "upperarm")].translation
            Ps = Mk[B(x, "palm_socket")].translation
            eyes = rg.eyes or [rg.head]
            eye = sum((Mk[e].translation for e in eyes), Vector()) / len(eyes)
            cr["arms"].append(dict(hand=x, rung=c["rung"], frame=t, over_shoulder_m=round(Ps.z - S_.z, 3),
                                   over_eyes_m=round(Ps.z - eye.z, 3),
                                   reach=round((Mk[B(x, "hand")].translation - S_).length / ARM_LEN[x], 3),
                                   hips_from_rungs_m=round(sp["rung_x"] - Mk[rg.hips].translation.x, 3),
                                   shoulder_from_rungs_m=round(sp["rung_x"] - S_.x, 3),
                                   elbow_out_m=round(abs(Mk[B(x, "forearm")].translation.y - Mk[rg.hips].translation.y), 3)))
    # stances
    for (x, a), st in stance.items():
        rows = st["rows"]
        ts = [r[0] for r in rows]
        mid = rows[len(rows) // 2][4]
        sd = SOLE[x]
        # the point of the rung's surface under the sole at mid-stance, carried with the boot frame by frame (a
        # point on the axis itself has no angle round it)
        zr = L.rung_z(sp, st["rung"])
        sole_w = mid @ Vector(sd["point"])
        rad = Vector((sole_w.x - sp["rung_x"], 0.0, sole_w.z - zr))
        rad = rad.normalized() if rad.length > 1e-6 else Vector((0.0, 0.0, 1.0))
        Pc = mid.inverted() @ (Vector((sp["rung_x"], sole_w.y, zr)) + rad * r_)
        pts = [(r[4] @ Pc) for r in rows]
        along = max(abs(p.y - pts[0].y) for p in pts)
        angs = [math.atan2(p.x - sp["rung_x"], p.z - L.rung_z(sp, st["rung"])) for p in pts]
        dists = [math.hypot(p.x - sp["rung_x"], p.z - L.rung_z(sp, st["rung"])) for p in pts]
        i_al = max(range(len(pts)), key=lambda i: abs(pts[i].y - pts[0].y))
        i_ro = max(range(len(pts)), key=lambda i: abs(angs[i] - angs[0]))
        i_of = max(range(len(pts)), key=lambda i: abs(dists[i] - dists[0]))
        gaps = [r[3] for r in rows]
        i_g = min(range(len(rows)), key=lambda i: gaps[i])
        st_out = dict(foot=x, rung=st["rung"], frames=st["frames"], landing_frame=ts[0],
                      landing_frac=round(rows[0][1], 3), landing_pitch_deg=round(rows[0][2], 1),
                      frac=[round(min(r[1] for r in rows), 3), round(max(r[1] for r in rows), 3)],
                      pitch_deg=[round(min(r[2] for r in rows), 1), round(max(r[2] for r in rows), 1)],
                      gap_mm=[round(1000 * min(gaps), 2), round(1000 * max(gaps), 2)], gap_min_frame=ts[i_g],
                      slide_along_mm=round(1000 * along, 2), slide_along_frame=ts[i_al],
                      slide_round_mm=round(1000 * abs(angs[i_ro] - angs[0]) * (r_ + 0.001), 2), slide_round_frame=ts[i_ro],
                      lift_mm=round(1000 * abs(dists[i_of] - dists[0]), 2), lift_frame=ts[i_of])
        cr["stands"]["%s %d" % (x, a)] = st_out
        keep("foot_slide_along_mm", st_out["slide_along_mm"], name, st_out["slide_along_frame"], dict(foot=x))
        keep("foot_slide_round_mm", st_out["slide_round_mm"], name, st_out["slide_round_frame"], dict(foot=x))
        keep("foot_lift_off_rung_mm", st_out["lift_mm"], name, st_out["lift_frame"], dict(foot=x))
        keep("foot_gap_max_mm", 1000 * max(gaps), name, ts[gaps.index(max(gaps))], dict(foot=x))
        keep("foot_into_rung_mm", -1000 * min(gaps), name, ts[i_g], dict(foot=x))
    cr["wrist"] = {x: {k: dict(deg=round(v[0], 1), frame=v[1]) for k, v in wr[x].items()} for x in RIG.SIDES}
    cr["wrist_over_aim"] = {x: dict(frames=len(set(t for t, _, _ in wr_over[x])),
                                    first=wr_over[x][:6]) for x in RIG.SIDES}
    for x in RIG.SIDES:
        for k in AIMS:
            keep("wrist_%s_deg" % k, abs(wr[x][k][0]), name, wr[x][k][1], dict(hand=x))
    cr["ik"] = {k: dict(fit_max_miss_mm=max([m for _, m in ikm.get(k, [])] or [0.0]),
                        fit_frames_over_1mm=sum(1 for _, m in ikm.get(k, []) if m > 1.0),
                        stretch=round(v[0], 3), stretch_frame=v[1]) for k, v in stretch.items()}
    for k, v in cr["ik"].items():
        keep("ik_miss_mm", v["fit_max_miss_mm"], name, None, dict(limb=k))
    cr["top"] = dict(seconds=cr["seconds"], head_over_hips_min_m=round(head_low[0], 3), head_low_frame=head_low[1],
                     spine_bend_max_deg=round(spine_bend[0], 1), spine_bend_frame=spine_bend[1])
    if loops:
        sh = np.array([0.0, 0.0, rise])
        cr["seam_mm"] = round(1000 * float(np.linalg.norm(last - (first + sh), axis=1).max()), 3)
    cr["ends"] = (first, last)
    for kk, v in cr["inside"].items():
        keep("inside|" + kk, v["mm"], name, v["frame"], dict(solid=v["solid"], place=v["place"]))
    keep("frames_with_no_hold", cr["held"]["frames_unheld"], name, cr["held"]["unheld"][0] if cr["held"]["unheld"] else None)
    res["clips"][name] = cr
    log(name, "frames", n, "unheld", cr["held"]["frames_unheld"], "stands", len(cr["stands"]), "grips", len(cr["grip"]),
        "roof", len(cr["roof"]), "top", cr["top"], "worst inside", sorted(((v["mm"], k) for k, v in cr["inside"].items()),
                                                                           reverse=True)[:3])

# ------------------------------------------------------------------------------------------------ joins
joins = {}
if all(k in res["clips"] for k in ("climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down",
                                   "climb_off_bottom")):
    up, dn = res["clips"]["climb_up"], res["clips"]["climb_down"]
    eu, ed = EX["climb_up"], EX["climb_down"]
    ru, rd = float(eu["rise_per_cycle_m"]), float(ed["rise_per_cycle_m"])
    nu, nd = int(eu["repeats_on_test_trellis"]), int(ed["repeats_on_test_trellis"])
    pairs = {"climb_on_bottom -> climb_up": (res["clips"]["climb_on_bottom"]["ends"][1], up["ends"][0]),
             "climb_up -> climb_off_top": (up["ends"][1] + np.array([0, 0, (nu - 1) * abs(ru)]),
                                           res["clips"]["climb_off_top"]["ends"][0]),
             "climb_on_top -> climb_down": (res["clips"]["climb_on_top"]["ends"][1],
                                            dn["ends"][0] + np.array([0, 0, (nd - 1) * abs(rd)])),
             "climb_down -> climb_off_bottom": (dn["ends"][1], res["clips"]["climb_off_bottom"]["ends"][0])}
    joins = {k: round(1000 * float(np.linalg.norm(a - b, axis=1).max()), 3) for k, (a, b) in pairs.items()}
for k, v in joins.items():
    keep("join_jump_mm", v, k, 0)
res["joins_mm"] = joins
for cr in res["clips"].values():
    cr.pop("ends", None)
res["worst"] = W
# the verdict: what must hold (the wrist and foot numbers are aims, reported but not failed on)
fails = []
bo = res["bones"]
if bo["missing"] or bo["extra"] or bo["parent_changed"] or bo["rest_max_move_mm"] > 0.01:
    fails.append("bones changed")
for name, cr in res["clips"].items():
    deep = [(v["mm"], k, v["frame"]) for k, v in cr["inside"].items() if v["mm"] > 2.0]
    if deep:
        fails.append("%s: skin more than 2 mm inside (%s)" % (name, ", ".join("%s %.1f mm f%d" % (k, mm, f)
                                                                          for mm, k, f in sorted(deep, reverse=True)[:4])))
    if cr["held"]["frames_unheld"]:
        fails.append("%s: %d frames with no hold" % (name, cr["held"]["frames_unheld"]))
    if cr["held"]["foot_left_without_hold"]:
        fails.append("%s: a foot left the ground or roof for a rung with no hand holding" % name)
    bad = [g for g in cr["grip"] if g["held"] and not g["holds"]]
    if bad:
        fails.append("%s: %d held grip frames that don't hold by the measure (first f%d)" % (name, len(bad), bad[0]["frame"]))
    if cr.get("seam_mm", 0) > 3.0:
        fails.append("%s: seam jump %.1f mm" % (name, cr["seam_mm"]))
for k, v in joins.items():
    if v > 3.0:
        fails.append("join %s: %.1f mm" % (k, v))
res["fails"], res["passed"] = fails, not fails
log("verdict", "pass" if not fails else "FAIL", fails)
res["seconds"] = round(time.time() - T0, 1)
nm = "climb-check" + ("-" + TAG if TAG else "")
REPORT = C.opt("--report")        # a path prefix for the two files instead (e.g. local/out/climb-check)
OUTP = (REPORT if os.path.isabs(REPORT) else os.path.join(C.ROOT, REPORT)) if REPORT else C.out(nm)
C.write_json(OUTP + ".json", res)

# ------------------------------------------------------------------------------------------------ summary
md = ["# Climb check" + (" (" + TAG + ")" if TAG else ""), "",
      "Measured on `%s` and `%s` by `tools/anim/climb_check.py`, on Blender's own deformed mesh. Millimetres and degrees; "
      "frames from 0 in each clip. Rungs %d mm round, %.1f mm apart, %d of them; roof top %.3f m; coping edge %.3f m "
      "behind the rung axis." % (C.rel(CLIPS), C.rel(TRELLIS), 2000 * r_, 1000 * s_, sp["rungs"], sp["roof_z"],
                                 sp["roof_edge_x"]), "",
      "Bones: %(count)d (input %(input_count)d); missing %(missing)s; extra %(extra)s; parents changed %(parent_changed)s; "
      "rest pose moved at most %(rest_max_move_mm).3f mm / %(rest_max_turn_deg).3f deg; sockets %(sockets)s." % res["bones"],
      "", "**Verdict: %s**" % ("pass" if res["passed"] else "FAIL"), ""] + ["- " + f for f in res["fails"]] + [
      "", "## Worst of each measure", "", "| Measure | Worst | Clip | Frame | Where |", "|---|---|---|---|---|"]
for k in sorted(W):
    v = W[k]
    md.append("| %s | %s | %s | %s | %s |" % (k, v["value"], v["clip"], v["frame"],
                                            ", ".join("%s %s" % (a, b) for a, b in v.items() if a not in ("value", "clip", "frame"))))
md += ["", "## (b) Always held", ""]
for name, cr in res["clips"].items():
    md.append("- %s: %d frames with no foot or knee on the ground or roof and no hand holding%s; feet leaving the ground "
              "or roof for a rung with no hand holding: %s" % (name, cr["held"]["frames_unheld"],
                                                               (" (%s)" % cr["held"]["unheld"][:12]) if cr["held"]["unheld"] else "",
                                                               cr["held"]["foot_left_without_hold"] or "none"))
md += ["", "## (c) The top clips", "", "| Clip | Seconds | Head over hips, lowest (m) | Spine bend, most (deg) |", "|---|---|---|---|"]
for name, cr in res["clips"].items():
    tp = cr["top"]
    md.append("| %s | %.2f | %.3f (f%s) | %.1f (f%s) |" % (name, tp["seconds"], tp["head_over_hips_min_m"],
                                                         tp["head_low_frame"], tp["spine_bend_max_deg"], tp["spine_bend_frame"]))
md += ["", "## (d) Grips as they take hold", "", "| Clip | Hand | Rung | Frame | Over shoulder m | Over eyes m | Reach | "
       "Hips from rungs m | Shoulder from rungs m | Elbow out m |", "|---|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for g in cr["arms"]:
        md.append("| %s | %s | %d | %d | %.3f | %.3f | %.3f | %.3f | %.3f | %.3f |" % (
            name, g["hand"], g["rung"], g["frame"], g["over_shoulder_m"], g["over_eyes_m"], g["reach"], g["hips_from_rungs_m"],
            g["shoulder_from_rungs_m"], g["elbow_out_m"]))
md += ["", "## (e) Wrists (from the rest pose; rest wrist bend %s deg)" % rest_w, "",
       "| Clip | Hand | Twist (frame) | Extension (frame) | Side bend (frame) | Frames over an aim |", "|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for x in RIG.SIDES:
        w = cr["wrist"][x]
        md.append("| %s | %s | %.1f (f%s) | %.1f (f%s) | %.1f (f%s) | %d |" % (
            name, x, w["twist"]["deg"], w["twist"]["frame"], w["extension"]["deg"], w["extension"]["frame"],
            w["side"]["deg"], w["side"]["frame"], cr["wrist_over_aim"][x]["frames"]))
md += ["", "## (g) Feet on rungs (where the rung sits along the boot, heel 0 to toe 1; sole pitch, toes up +)", "",
       "| Clip | Foot | Rung | Frames | Landing: place, pitch | Stance: place, pitch | Gap mm | Slide along / round / off mm |",
       "|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for st in cr["stands"].values():
        md.append("| %s | %s | %d | %d-%d | %.2f, %.1f | %.2f-%.2f, %.1f..%.1f | %.2f..%.2f | %.2f (f%d) / %.2f (f%d) / %.2f (f%d) |" % (
            name, st["foot"], st["rung"], st["frames"][0], st["frames"][1], st["landing_frac"], st["landing_pitch_deg"],
            st["frac"][0], st["frac"][1], st["pitch_deg"][0], st["pitch_deg"][1], st["gap_mm"][0], st["gap_mm"][1],
            st["slide_along_mm"], st["slide_along_frame"], st["slide_round_mm"], st["slide_round_frame"], st["lift_mm"],
            st["lift_frame"]))
md += ["", "## Inside the trellis (deepest per body part and kind of solid, mm; loops at every place)", "",
       "| Clip | Part and solid | Deepest | Frame | Solid | Place |", "|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for kk, v in sorted(cr["inside"].items(), key=lambda kv: -kv[1]["mm"]):
        if v["mm"] > -2.0:
            md.append("| %s | %s | %.2f | %d | %s | %d |" % (name, kk, v["mm"], v["frame"], v["solid"], v["place"]))
md += ["", "## IK (the fit's own misses from the clip's extras; stretch measured on the file)", ""]
for name, cr in res["clips"].items():
    md.append("- %s: " % name + "; ".join("%s miss %.1f mm (%d frames over 1 mm), stretch %.3f (f%s)" % (
        k, v["fit_max_miss_mm"], v["fit_frames_over_1mm"], v["stretch"], v["stretch_frame"]) for k, v in cr["ik"].items()))
md += ["", "## Grips and roof holds", ""]
for name, cr in res["clips"].items():
    gh = [g for g in cr["grip"] if g["held"]]
    if cr["grip"]:
        md.append("- %s grips: %d hand-frames (%d held): held bar off the axis <= %.2f mm, bar angle <= %.1f deg, "
                  "skin in <= %.2f mm, least-closed finger <= %.2f mm; %d held frames hold by the measure" % (
                      name, len(cr["grip"]), len(gh), max([g["bar_mm"] for g in gh] or [0]),
                      max([g["bar_angle_deg"] for g in gh] or [0]), max([max(g["fingers_in_mm"], g["hand_in_mm"]) for g in gh] or [0]),
                      max([g["gap_mm"] for g in gh] or [0]), sum(1 for g in gh if g["holds"])))
    if cr["roof"]:
        md.append("- %s roof holds: %d hand-frames: palm skin %.2f..%.2f mm over the roof top, deepest skin in %.2f mm, "
                  "palm socket %.0f..%.0f mm behind the edge" % (
                      name, len(cr["roof"]), min(g["palm_over_roof_mm"] for g in cr["roof"]),
                      max(g["palm_over_roof_mm"] for g in cr["roof"]), max(g["deepest_in_mm"] for g in cr["roof"]),
                      min(g["socket_behind_edge_mm"] for g in cr["roof"]), max(g["socket_behind_edge_mm"] for g in cr["roof"])))
md += ["", "## Seams and joins (largest vertex jump, mm)", ""]
md += ["- %s seam: %s" % (k, v["seam_mm"]) for k, v in res["clips"].items() if "seam_mm" in v]
md += ["- %s: %s" % (k, v) for k, v in joins.items()]
with open(OUTP + ".md", "w") as f:
    f.write("\n".join(md) + "\n")
log("worst", {k: (v["value"], v["clip"], v["frame"]) for k, v in W.items()})
log.done()
