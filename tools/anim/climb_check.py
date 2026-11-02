"""The builder's check: measures the exported climb frame by frame on Blender's own deformed mesh. Anyone can rerun it;
the lead's clearance_check.py is the referee for skin inside the trellis.

Reads <out>/<character>-climb.glb (the clips; each clip's extras carry its contacts with their held windows, its
place on the trellis and its kind in the climb's chain), <out>/test-trellis.glb (its numbers in the trellis node's
extras), the character's input file (its rest skeleton), <out>/character.json (the elbow's hinge, the boot's sole),
<out>/grip_fit.json (the grip bar) and the skeleton map (tools/anim/rigs/). Per clip and frame:
  inside    every body part's deepest skin in every solid, loops at every place they repeat
  supports  every support the contacts claim on that frame (inside its held window), measured on the skin:
            rung grip: the rung inside the fist (enclosure: in slices across the rung between the index and little
              knuckles, the share of directions round the rung's axis that meet the hand's skin within 5 mm of the
              rung's surface; held at 0.75 or more, the knuckles either side within the rung's length);
            edge hook: fingers' skin within 3 mm of both the coping's top and its front face;
            palm, knee or shin on the roof: skin within 3 mm of the roof's top and not more than 2 mm in (a palm
              also not sliding more than 2 mm while it stays);
            torso on the roof: belly or chest skin within 3 mm of the roof's top or front face, not more than 2 mm
              in, over a patch at least 6 cm across;
            foot on a rung: boot skin within 3 mm of the rung (2 mm in at most), the rung under the sole; foot on
              the roof or the ground: sole skin within 3 mm of it, 2 mm in at most
  mass      the centre of mass at uniform density inside the skin (climb_lib.Mass)
  rules     R1 never unsupported (both feet down on the ground or roof, or a hand with a hold that can pull, or the
            centre of mass behind the coping's front edge with two supports on the roof); R2 every counted hold
            passes its measure (each miss listed); R3 a hand, foot, knee or the torso lets go only where R1 holds
            without it; R4 with no pulling hold, the centre of mass between the outermost supports, seen from the side
  wrists    the forearm's turn from the neutral mid-position (against the elbow's hinge, unwrapped frame to frame),
            extension/flexion and side bend from the rest pose, against the aims and the limits
  face      how near the face and hair come to any rung and to a hand holding a rung
  feet, arms, top clips, seams and joins (the chain read from the clips' extras)
Writes <out>/climb-check.json and .md (with --tag only climb-check-TAG.*, with --report PREFIX the two files
PREFIX.json/.md). Exits with 1 when the verdict fails.
Run: Blender -b --python-exit-code 1 --python tools/anim/climb_check.py -- --character CHAR.glb [--tag T]
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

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
NEAR = 0.003             # m: a support's skin within this of its surface touches it
INTO = 0.002             # m: and goes no more than this into it
SLIDE = 0.002            # m: a palm on the roof slides no more than this while it stays
PATCH = 0.06             # m: the torso's contact patch is at least this wide
ENC_HELD = 0.75          # a rung grip holds when its enclosure is at least this
ENC_WITHIN = 0.005       # m: ... counting skin within this of the rung's surface
FACE_AIM = 0.04          # m: the face and hair this far from any rung and any holding hand
AIM = dict(turn=75.0, extension=45.0, flexion=45.0, ulnar=30.0, radial=15.0)
LIMIT = dict(turn=85.0, extension=60.0, flexion=60.0, ulnar=35.0, radial=20.0)
SEAM_OK = 3.0            # mm
KIND_ORDER = ["start_bottom", "loop_up", "end_top", "start_top", "loop_down", "end_bottom"]

sc = C.empty_scene(CH["fps"])
objs = C.import_glb(TRELLIS)
sp = next(json.loads(o["trellis_spec"]) for o in objs if "trellis_spec" in o.keys())
for o in objs:
    bpy.data.objects.remove(o, do_unlink=True)
solids = L.Solids(sp)
s_, r_ = sp["spacing"], sp["rung_r"]
EDGE, ROOF = sp["roof_edge_x"], sp["roof_z"]
ROOF_BOX = next(p for nm, k, p in solids.items if nm == "roof")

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
B = lambda x, role: rg.b(x, role)  # noqa: E731

# ------------------------------------------------------------------------------------------------ the chain
kinds = {}
for nm in acts:
    ex = EX.get(nm, {})
    k = ex.get("climb_kind")
    if k == "loop":
        k = "loop_" + ex.get("family", "")
    if k:
        kinds[k] = nm
ORDER = [kinds[k] for k in KIND_ORDER if k in kinds] + sorted(n for n in acts if n not in kinds.values()
                                                              and not n.startswith("hand_"))
missing_kinds = [k for k in KIND_ORDER if k not in kinds]
res = dict(tag=TAG, clips_file=C.rel(CLIPS), trellis_file=C.rel(TRELLIS), character=CH["name"], spec=sp, clips={},
           chain={k: kinds.get(k) for k in KIND_ORDER})
log("chain", res["chain"])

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
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
P_REST = L.mesh_points(mesh)
main = L.main_bones(mesh)
PART = np.array([rg.part_of(b) for b in main])
wm = lambda names, w=0.5: L.weight_mask(mesh, names, w)  # noqa: E731
M_HAND = {x: wm([B(x, "hand")] + rg.fingers(x)) for x in RIG.SIDES}
M_PALM = {x: wm([B(x, "hand")]) for x in RIG.SIDES}
M_FING = {x: wm(rg.fingers(x)) for x in RIG.SIDES}
M_BOOT = {x: wm([B(x, "foot"), B(x, "toe")]) for x in RIG.SIDES}
M_KNEE = {x: wm([B(x, "calf"), B(x, "knee_share")] + B(x, "calf_twist") + B(x, "thigh_twist")[-1:], 0.3)
          for x in RIG.SIDES}
torso_bones = [rg.hips] + ([rg.pelvis] if rg.pelvis else []) + rg.spine
spine_x = float(np.mean([(arm.matrix_world @ arm.data.bones[b].head_local).x for b in rg.spine]))
M_TORSO = wm(torso_bones) & (P_REST[:, 0] > spine_x + 0.01)          # belly and chest: the front of the torso
M_FACE = wm([rg.head] + rg.head_parts)
HAND_TRIS = {x: L.hand_triangles(mesh, M_HAND[x]) for x in RIG.SIDES}
mass = L.Mass(mesh)
sk = L.Skel(arm)
HINGE = {x: Vector(CH["elbow_hinge"][x]["used"]) for x in RIG.SIDES}
SOLE = {x: CH["side"][x]["sole"] for x in RIG.SIDES}
ARM_LEN = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
LEG_LEN = {x: sk.length(B(x, "thigh"), B(x, "calf")) + sk.length(B(x, "calf"), B(x, "foot")) for x in RIG.SIDES}
res["mass"] = dict(method=CH.get("mass", {}).get("method"), closure_mm=round(mass.closure_mm(P_REST), 3),
                   rest_com=C.r(mass.com(P_REST)), rest_com_over_ankles=CH.get("mass", {}).get("rest_com_over_ankles"))
log("mass", res["mass"])
RUNG_ITEMS = [(nm, k, p) for nm, k, p in solids.items if nm.startswith("rung")]


def rung_dist(P, k, dz=0.0):
    """Signed distance of points to rung k's surface (negative inside); points beyond the rung's ends are far."""
    zc = L.rung_z(sp, k) - dz
    d = np.hypot(P[:, 0] - sp["rung_x"], P[:, 2] - zc) - r_
    d[np.abs(P[:, 1]) > sp["rail_y"]] = 1.0
    return d


def over_roof(P):
    return (P[:, 0] > EDGE) & (np.abs(P[:, 1]) < sp["half_width"])


def contacts_of(name):
    cj = EX.get(name, {}).get("contacts_json", "{}")
    return json.loads(cj) if isinstance(cj, str) else cj


def held_window(key, c, n, fps):
    if "held" in c:
        return tuple(c["held"])
    a, b = c["frames"]
    if key.endswith("_hand") and c["kind"] == "rung":       # files from before round 4: the closing and opening
        k = C.frames(0.15, fps)                              # time left out
        return (a if a == 0 else a + k, b if b == n - 1 else b - k)
    return (a, b)


# ------------------------------------------------------------------------------------------------ support measures
def m_grip(P, M, x, k):
    """(holds, detail, contact x range) for a hand holding rung k."""
    zc = L.rung_z(sp, k)
    yi = M[rg.finger(x, "index")[0]].translation
    yp = M[rg.finger(x, "pinky")[0]].translation
    span = sp["rail_y"] - sp["rail_r"]
    near_k = max(math.hypot(v.x - sp["rung_x"], v.z - zc) for v in (yi, yp))
    lo, hi = sorted((yi.y, yp.y))
    enc = L.enclosure(P, HAND_TRIS[x], (sp["rung_x"], 0.0, zc), (0.0, 1.0, 0.0), r_, lo, hi, 9, 72, ENC_WITHIN)
    hin = float(-rung_dist(P[M_HAND[x]], k).min())
    through = abs(lo) <= span and abs(hi) <= span and near_k < 0.07
    ok = enc[0] >= ENC_HELD and through and hin <= INTO
    # seated: the hand's grip bar (grip_fit.json) on the rung's axis within 3 mm (reported apart from the verdict)
    Ms = M[B(x, "palm_socket")]
    Bp = Ms.translation + L.rot_of(Ms) @ Vector(GF[x]["centre"])
    bar = math.hypot(Bp.x - sp["rung_x"], Bp.z - zc)
    d = rung_dist(P[M_HAND[x]], k)
    xs = P[M_HAND[x]][d <= ENC_WITHIN][:, 0]
    return ok, dict(enclosure=round(enc[0], 3), enclosure_min_slice=round(enc[1], 3), skin_in_mm=round(1000 * hin, 2),
                    knuckles_on_rung=through, bar_off_axis_mm=round(1000 * bar, 2),
                    seated=bar <= 0.003 and hin <= INTO and through), \
        (float(xs.min()), float(xs.max())) if len(xs) else None


def m_edge(P, x):
    F = P[M_FING[x]]
    top = (np.abs(F[:, 2] - ROOF) <= NEAR) & (F[:, 0] >= EDGE - NEAR) & (F[:, 0] <= EDGE + 0.05)
    front = (np.abs(F[:, 0] - EDGE) <= NEAR) & (F[:, 2] <= ROOF + NEAR) & (F[:, 2] >= ROOF - 0.05)
    deep = float(L.Solids.depth(F, "box", ROOF_BOX).max())
    ok = top.any() and front.any() and deep <= INTO
    xs = F[top | front][:, 0]
    return ok, dict(on_top=int(top.sum()), on_front=int(front.sum()), deepest_mm=round(1000 * deep, 2)), \
        (float(xs.min()), float(xs.max())) if len(xs) else None


def m_flat(Q):
    """Skin points resting on the roof's top: (holds, detail, contact x range, the contact points)."""
    o = over_roof(Q)
    if not o.any():
        return False, dict(gap_mm=None, note="nothing over the roof"), None, None
    gap = Q[o, 2] - ROOF
    deep = float(L.Solids.depth(Q, "box", ROOF_BOX).max())
    g = float(gap.min())
    ok = g <= NEAR and deep <= INTO
    cm = o.copy()
    cm[o] = gap <= NEAR
    xs = Q[cm][:, 0]
    return ok, dict(gap_mm=round(1000 * g, 2), deepest_mm=round(1000 * deep, 2)), \
        ((float(xs.min()), float(xs.max())) if len(xs) else None), Q[cm]


def m_torso(P):
    Q = P[M_TORSO]
    d = L.Solids.depth(Q, "box", ROOF_BOX)                  # inside + / outside -
    face_ok = (Q[:, 2] >= ROOF - sp["roof_t"]) & ((Q[:, 0] >= EDGE - NEAR) | (Q[:, 2] >= ROOF - NEAR))
    cm = face_ok & (d >= -NEAR)
    deep = float(d.max())
    width = 0.0
    if cm.sum() > 1:
        S = Q[cm]
        if len(S) > 400:
            S = S[np.linspace(0, len(S) - 1, 400).astype(int)]
        width = float(np.sqrt(((S[:, None, :] - S[None, :, :]) ** 2).sum(-1)).max())
    ok = cm.any() and width >= PATCH and deep <= INTO
    xs = Q[cm][:, 0]
    return ok, dict(patch_mm=round(1000 * width, 1), deepest_mm=round(1000 * deep, 2), points=int(cm.sum())), \
        (float(xs.min()), float(xs.max())) if len(xs) else None


def m_foot(P, M, x, c):
    Q = P[M_BOOT[x]]
    if c["kind"] == "rung":
        k = c["rung"]
        d = rung_dist(Q, k)
        g = float(d.min())
        sd = SOLE[x]
        Mf = M[B(x, "foot")]
        Ax = Vector((sp["rung_x"], (Mf @ Vector(sd["point"])).y, L.rung_z(sp, k)))
        u = (Mf.inverted() @ Ax).dot(Vector(sd["forward"]).normalized())
        frac = (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
        ok = -INTO <= g <= NEAR and 0.35 <= frac <= 0.95
        xs = Q[d <= NEAR][:, 0]
        return ok, dict(gap_mm=round(1000 * g, 2), along_boot=round(frac, 3)), \
            (float(xs.min()), float(xs.max())) if len(xs) else None
    if c["kind"] == "roof":
        ok, det, xr, _ = m_flat(Q)
        return ok, det, xr
    g = float(Q[:, 2].min())
    xs = Q[Q[:, 2] <= NEAR][:, 0]
    return (-INTO <= g <= NEAR), dict(gap_mm=round(1000 * g, 2)), (float(xs.min()), float(xs.max())) if len(xs) else None


PULL = ("rung", "edge")


def r1(sups, com):
    """R1 on a frame's counted supports: (holds, which way)."""
    feet = {s["key"] for s in sups if s["key"].endswith("_foot") and s["kind"] in ("ground", "roof")}
    if len(feet) == 2:
        return True, "feet"
    if any(s["key"].endswith("_hand") and s["kind"] in PULL for s in sups):
        return True, "pull"
    on_roof = [s for s in sups if s["kind"] == "roof"]
    if com[0] > EDGE and len(on_roof) >= 2:
        return True, "roof"
    return False, "none"


def r4(sups, com):
    xr = [s["x"] for s in sups if s["x"] is not None]
    if not xr:
        return False, None
    lo, hi = min(a for a, _ in xr), max(b for _, b in xr)
    return lo - 1e-6 <= com[0] <= hi + 1e-6, (round(lo, 4), round(hi, 4))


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
    con = contacts_of(name)
    loops = bool(ex.get("loops"))
    rise = float(ex.get("rise_per_cycle_m", 0.0))
    reps = int(ex.get("repeats_on_test_trellis", 1)) if loops else 1
    places = [i * abs(rise) for i in range(reps)] if loops else [0.0]
    ikm = json.loads(ex.get("ik_miss_json", "{}"))
    cr = dict(frames=n, fps=fps, seconds=round((n - 1) / fps, 3), loops=loops, places=len(places), inside={},
              grips={}, rules=dict(R1=[], R2=[], R3=[], R4=[]), rules_seated=dict(R1=[], R3=[], R4=[]), timeline={},
              how=[], wrist={}, stands={}, arms=[], face={}, com=[])
    stance = {}
    palm_track = {}
    wr = {x: dict(turn=(0.0, None), extension=(0.0, None), flexion=(0.0, None), ulnar=(0.0, None),
                  radial=(0.0, None)) for x in RIG.SIDES}
    over_aim = {x: [] for x in RIG.SIDES}
    past_limit = []
    prev_turn = {x: None for x in RIG.SIDES}
    face_rung, face_hand = (9.0, None, None), (9.0, None, None)
    head_low, spine_bend = (9.0, None), (0.0, None)
    first = last = None
    frames_sup = []
    for t in range(n):
        sc.frame_set(f0 + t)
        P = L.mesh_points(mesh)
        first = P if first is None else first
        last = P
        Mw = {b.name: arm.matrix_world @ b.matrix for b in arm.pose.bones}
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
                    kk = "%s|%s" % (part, nm.split(".")[0])
                    cur = cr["inside"].get(kk)
                    if cur is None or dd[i] > cur["mm"] / 1000:
                        cr["inside"][kk] = dict(mm=round(1000 * float(dd[i]), 2), frame=t, solid=nm, place=pi,
                                                bone=str(main[i]))
        com = mass.com(P)
        cr["com"].append([round(float(com[0]), 4), round(float(com[1]), 4), round(float(com[2]), 4)])
        # the supports the contacts claim this frame, measured
        sups = []
        for key, lst in con.items():
            for ci, c in enumerate(lst):
                a, b = held_window(key, c, n, fps)
                if not a <= t <= b:
                    continue
                x = key[0]
                if key.endswith("_hand"):
                    if c["kind"] == "rung":
                        ok, det, xr = m_grip(P, Mw, x, c["rung"])
                        g = cr["grips"].setdefault("%s r%d f%d" % (x, c["rung"], c["frames"][0]),
                                                   dict(hand=x, rung=c["rung"], held=[a, b], enclosure=[]))
                        g["enclosure"].append(det["enclosure"])
                        keep("grip_enclosure_lowest", det["enclosure"], name, t, dict(hand=x), bigger=False)
                        keep("grip_skin_in_mm", det["skin_in_mm"], name, t, dict(hand=x))
                    elif c["kind"] == "edge":
                        ok, det, xr = m_edge(P, x)
                    else:
                        ok, det, xr, pts = m_flat(P[M_PALM[x]])
                        tr = palm_track.setdefault((key, ci), dict(ref=None, worst=0.0, frame=None))
                        if pts is not None and len(pts):
                            ctr = pts[:, :2].mean(0)
                            if tr["ref"] is None:
                                tr["ref"] = ctr
                            sl = float(np.linalg.norm(ctr - tr["ref"]))
                            if sl > tr["worst"]:
                                tr["worst"], tr["frame"] = sl, t
                            if sl > SLIDE:
                                ok = False
                                det["slide_mm"] = round(1000 * sl, 2)
                elif key.endswith("_foot"):
                    ok, det, xr = m_foot(P, Mw, x, c)
                elif key.endswith("_knee"):
                    ok, det, xr, _ = m_flat(P[M_KNEE[x]])
                elif key == "torso":
                    ok, det, xr = m_torso(P)
                else:
                    continue
                s = dict(key=key, kind=c["kind"], rung=c.get("rung"), ok=ok, x=xr, det=det, ci=ci, window=(a, b),
                         seated=ok or det.get("seated", False))
                if not ok:
                    cr["rules"]["R2"].append(dict(frame=t, support=key, kind=c["kind"], rung=c.get("rung"), **det))
                sups.append(s)
        counted = [s for s in sups if s["ok"]]
        held1, how = r1(counted, com)
        if not held1:
            cr["rules"]["R1"].append(t)
        cr["how"].append(how)
        pulling = any(s["key"].endswith("_hand") and s["kind"] in PULL for s in counted)
        if not pulling:
            ok4, rng = r4(counted, com)
            if not ok4:
                cr["rules"]["R4"].append(dict(frame=t, com_x=round(float(com[0]), 4), supports_x=rng))
        # the same rules with each rung grip counted when merely seated on its rung (bar on the axis): what the
        # rules would give with a grip pose that closes round the rung (reported beside the verdict, not in it)
        seated = [s for s in sups if s["seated"]]
        if not r1(seated, com)[0]:
            cr["rules_seated"]["R1"].append(t)
        if not any(s["key"].endswith("_hand") and s["kind"] in PULL for s in seated) and not r4(seated, com)[0]:
            cr["rules_seated"]["R4"].append(t)
        frames_sup.append((counted, com, seated))
        labelled_grips = [s["key"][0] for s in sups if s["key"].endswith("_hand") and s["kind"] == "rung"]
        for s in counted:
            lab = "%s %s%s" % (s["key"], s["kind"], (" %d" % s["rung"]) if s["rung"] else "")
            cr["timeline"].setdefault(lab, []).append(t)
        # stances on rungs (where the rung sits along the boot, the sole's pitch, the slide)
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
                u = (Mf.inverted() @ Ax).dot(Vector(sd["forward"]).normalized())
                frac = (u - sd["heel_u"]) / (sd["toe_u"] - sd["heel_u"])
                gap = float(rung_dist(P[M_BOOT[x]], c["rung"]).min())
                st = stance.setdefault((x, a), dict(foot=x, rung=c["rung"], frames=[a, b], rows=[]))
                st["rows"].append((t, frac, pitch, gap, Mf.copy()))
        # wrists
        Mk = sk.world({b.name: b.matrix_basis.copy() for b in arm.pose.bones})
        for x in RIG.SIDES:
            tw, ext, side = L.wrist_angles(sk, Mk, rg, x, HINGE[x], prev_turn[x])
            prev_turn[x] = tw
            vals = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side),
                        ulnar=max(0.0, -side))
            for kk, v in vals.items():
                if v > wr[x][kk][0]:
                    wr[x][kk] = (v, t)
                if v > AIM[kk]:
                    over_aim[x].append((t, kk, round(v, 1)))
                if v > LIMIT[kk]:
                    past_limit.append(dict(frame=t, hand=x, angle=kk, deg=round(v, 1)))
        # the face and hair against the rungs and the holding hands
        Fp = P[M_FACE]
        for nm, kind, prm in RUNG_ITEMS:
            d = -L.Solids.depth(Fp, kind, prm)
            if float(d.min()) < face_rung[0]:
                face_rung = (float(d.min()), t, nm)
        for xh in labelled_grips:
            if True:
                H = P[M_HAND[xh]]
                lo_, hi_ = H.min(0) - 0.2, H.max(0) + 0.2
                cand = Fp[np.all((Fp > lo_) & (Fp < hi_), axis=1)]
                if not len(cand):
                    continue
                kd = KDTree(len(H))
                for i, v in enumerate(H):
                    kd.insert(v, i)
                kd.balance()
                dmin = min(kd.find(v)[2] for v in cand)
                if dmin < face_hand[0]:
                    face_hand = (dmin, t, xh)
        # head against the hips, the spine's bend
        hz = Mk[rg.head].translation.z - Mk[rg.hips].translation.z
        if hz < head_low[0]:
            head_low = (hz, t)
        y0 = (Mk[rg.spine[0]].to_3x3() @ Vector((0, 1, 0))).normalized()
        y1 = (Mk[rg.spine[-1]].to_3x3() @ Vector((0, 1, 0))).normalized()
        bend = math.degrees(y0.angle(y1))
        if bend > spine_bend[0]:
            spine_bend = (bend, t)
    # R3: a support lets go only where R1 still holds without it (at its last held frame)
    for key, lst in con.items():
        for ci, c in enumerate(lst):
            a, b = held_window(key, c, n, fps)
            if b >= n - 1 or b < a or b < 0:
                continue
            counted, com, seated = frames_sup[b]
            rest = [s for s in counted if not (s["key"] == key and s["ci"] == ci)]
            if not r1(rest, com)[0]:
                cr["rules"]["R3"].append(dict(frame=b, support=key, kind=c["kind"], rung=c.get("rung")))
            if not r1([s for s in seated if not (s["key"] == key and s["ci"] == ci)], com)[0]:
                cr["rules_seated"]["R3"].append(b)
    # palms that slid
    for (key, ci), tr in palm_track.items():
        keep("roof_palm_slide_mm", 1000 * tr["worst"], name, tr["frame"], dict(hand=key[0]))
    # grips as they take hold: arms, shoulders, eyes, body
    for x in RIG.SIDES:
        for c in con.get(x + "_hand", []):
            a, b = held_window(x + "_hand", c, n, fps)
            if c["kind"] != "rung" or c["frames"][0] == 0:
                continue
            sc.frame_set(f0 + a)
            Mk = sk.world({bb.name: bb.matrix_basis.copy() for bb in arm.pose.bones})
            S_ = Mk[B(x, "upperarm")].translation
            Ps = Mk[B(x, "palm_socket")].translation
            eyes = rg.eyes or [rg.head]
            eye = sum((Mk[e].translation for e in eyes), Vector()) / len(eyes)
            cr["arms"].append(dict(hand=x, rung=c["rung"], frame=a, over_shoulder_m=round(Ps.z - S_.z, 3),
                                   over_eyes_m=round(Ps.z - eye.z, 3),
                                   reach=round((Mk[B(x, "hand")].translation - S_).length / ARM_LEN[x], 3),
                                   hips_from_rungs_m=round(sp["rung_x"] - Mk[rg.hips].translation.x, 3),
                                   shoulder_from_rungs_m=round(sp["rung_x"] - S_.x, 3),
                                   elbow_out_m=round(abs(Mk[B(x, "forearm")].translation.y - Mk[rg.hips].translation.y), 3)))
    # stances
    for (x, a), st in stance.items():
        rows = st["rows"]
        ts = [rw[0] for rw in rows]
        mid = rows[len(rows) // 2][4]
        sd = SOLE[x]
        zr = L.rung_z(sp, st["rung"])
        sole_w = mid @ Vector(sd["point"])
        rad = Vector((sole_w.x - sp["rung_x"], 0.0, sole_w.z - zr))
        rad = rad.normalized() if rad.length > 1e-6 else Vector((0.0, 0.0, 1.0))
        Pc = mid.inverted() @ (Vector((sp["rung_x"], sole_w.y, zr)) + rad * r_)
        pts = [(rw[4] @ Pc) for rw in rows]
        along = max(abs(p.y - pts[0].y) for p in pts)
        angs = [math.atan2(p.x - sp["rung_x"], p.z - zr) for p in pts]
        dists = [math.hypot(p.x - sp["rung_x"], p.z - zr) for p in pts]
        i_al = max(range(len(pts)), key=lambda i: abs(pts[i].y - pts[0].y))
        i_ro = max(range(len(pts)), key=lambda i: abs(angs[i] - angs[0]))
        i_of = max(range(len(pts)), key=lambda i: abs(dists[i] - dists[0]))
        gaps = [rw[3] for rw in rows]
        i_g = min(range(len(rows)), key=lambda i: gaps[i])
        so = dict(foot=x, rung=st["rung"], frames=st["frames"], landing_frame=ts[0], landing_frac=round(rows[0][1], 3),
                  landing_pitch_deg=round(rows[0][2], 1), frac=[round(min(rw[1] for rw in rows), 3),
                                                                round(max(rw[1] for rw in rows), 3)],
                  pitch_deg=[round(min(rw[2] for rw in rows), 1), round(max(rw[2] for rw in rows), 1)],
                  gap_mm=[round(1000 * min(gaps), 2), round(1000 * max(gaps), 2)], gap_min_frame=ts[i_g],
                  slide_along_mm=round(1000 * along, 2), slide_along_frame=ts[i_al],
                  slide_round_mm=round(1000 * abs(angs[i_ro] - angs[0]) * (r_ + 0.001), 2), slide_round_frame=ts[i_ro],
                  lift_mm=round(1000 * abs(dists[i_of] - dists[0]), 2), lift_frame=ts[i_of])
        cr["stands"]["%s %d" % (x, a)] = so
        keep("foot_slide_along_mm", so["slide_along_mm"], name, so["slide_along_frame"], dict(foot=x))
        keep("foot_slide_round_mm", so["slide_round_mm"], name, so["slide_round_frame"], dict(foot=x))
        keep("foot_lift_off_rung_mm", so["lift_mm"], name, so["lift_frame"], dict(foot=x))
        keep("foot_gap_max_mm", 1000 * max(gaps), name, ts[gaps.index(max(gaps))], dict(foot=x))
        keep("foot_into_rung_mm", -1000 * min(gaps), name, ts[i_g], dict(foot=x))
    cr["wrist"] = {x: {k: dict(deg=round(v[0], 1), frame=v[1]) for k, v in wr[x].items()} for x in RIG.SIDES}
    cr["wrist_over_aim"] = {x: dict(frames=sorted(set(t for t, _, _ in over_aim[x])), first=over_aim[x][:12])
                            for x in RIG.SIDES}
    cr["wrist_past_limit"] = past_limit
    for x in RIG.SIDES:
        for k in AIM:
            keep("wrist_%s_deg" % k, wr[x][k][0], name, wr[x][k][1], dict(hand=x))
    cr["face"] = dict(rung_mm=round(1000 * face_rung[0], 1), rung_frame=face_rung[1], rung=face_rung[2],
                      hand_mm=round(1000 * face_hand[0], 1) if face_hand[1] is not None else None,
                      hand_frame=face_hand[1], hand=face_hand[2])
    keep("face_to_rung_mm", 1000 * face_rung[0], name, face_rung[1], bigger=False)
    if face_hand[1] is not None:
        keep("face_to_holding_hand_mm", 1000 * face_hand[0], name, face_hand[1], dict(hand=face_hand[2]), bigger=False)
    cr["ik"] = {}
    for k, lst in ikm.items():
        worst = max(lst, key=lambda m: m[1]) if lst else [None, 0.0]
        cr["ik"][k] = dict(fit_max_miss_mm=worst[1], frame=worst[0], frames_over_1mm=sum(1 for _, m in lst if m > 1.0))
        keep("ik_miss_mm", worst[1], name, worst[0], dict(limb=k))
    cr["top"] = dict(seconds=cr["seconds"], head_over_hips_min_m=round(head_low[0], 3), head_low_frame=head_low[1],
                     spine_bend_max_deg=round(spine_bend[0], 1), spine_bend_frame=spine_bend[1],
                     beats=json.loads(ex.get("beats_json", "[]")),
                     com_x_range_m=[round(min(c[0] for c in cr["com"]), 3), round(max(c[0] for c in cr["com"]), 3)],
                     com_behind_edge_frames=[t for t, c in enumerate(cr["com"]) if c[0] > EDGE])
    if loops:
        cr["seam_mm"] = round(1000 * float(np.linalg.norm(last - (first + np.array([0.0, 0.0, rise])), axis=1).max()), 3)
    cr["ends"] = (first, last)
    for kk, v in cr["inside"].items():
        keep("inside|" + kk, v["mm"], name, v["frame"], dict(solid=v["solid"], place=v["place"]))
    for g in cr["grips"].values():
        g["enclosure_min"], g["enclosure_mean"] = round(min(g["enclosure"]), 3), round(float(np.mean(g["enclosure"])), 3)
        g["held_frames_below"] = sum(1 for e in g["enclosure"] if e < ENC_HELD)
        g.pop("enclosure")
    cr["timeline"] = {k: [list(r) for r in C.runs([t in set(v) for t in range(n)])] for k, v in cr["timeline"].items()}
    runs_how, cur = [], None
    for t, h in enumerate(cr["how"]):
        if cur is None or cur[2] != h:
            cur = [t, t, h]
            runs_how.append(cur)
        else:
            cur[1] = t
    cr["held_by"] = runs_how
    cr.pop("how")
    for rk in ("R1", "R2", "R3", "R4"):
        keep("count_" + rk, len(cr["rules"][rk]), name, None)
    res["clips"][name] = cr
    log(name, "frames", n, "R1", len(cr["rules"]["R1"]), "R2", len(cr["rules"]["R2"]), "R3", len(cr["rules"]["R3"]),
        "R4", len(cr["rules"]["R4"]), "grips", {k: (g["enclosure_min"], g["enclosure_mean"]) for k, g in cr["grips"].items()},
        "face", cr["face"], "worst inside", sorted(((v["mm"], k) for k, v in cr["inside"].items()), reverse=True)[:3])

# ------------------------------------------------------------------------------------------------ joins
joins, join_fail = {}, []
if missing_kinds:
    join_fail.append("the chain lacks %s: the joins next to them can't be tested" % missing_kinds)
else:
    u, d = res["clips"][kinds["loop_up"]], res["clips"][kinds["loop_down"]]
    eu, ed = EX[kinds["loop_up"]], EX[kinds["loop_down"]]
    ru, rd = float(eu["rise_per_cycle_m"]), float(ed["rise_per_cycle_m"])
    nu, nd = int(eu["repeats_on_test_trellis"]), int(ed["repeats_on_test_trellis"])
    pairs = {"%s -> %s" % (kinds["start_bottom"], kinds["loop_up"]): (res["clips"][kinds["start_bottom"]]["ends"][1], u["ends"][0]),
             "%s -> %s" % (kinds["loop_up"], kinds["end_top"]): (u["ends"][0] + np.array([0, 0, nu * abs(ru)]),
                                                                 res["clips"][kinds["end_top"]]["ends"][0]),
             "%s -> %s" % (kinds["start_top"], kinds["loop_down"]): (res["clips"][kinds["start_top"]]["ends"][1],
                                                                     d["ends"][0] + np.array([0, 0, (nd - 1) * abs(rd)])),
             "%s -> %s" % (kinds["loop_down"], kinds["end_bottom"]): (d["ends"][1], res["clips"][kinds["end_bottom"]]["ends"][0])}
    joins = {k: round(1000 * float(np.linalg.norm(a - b, axis=1).max()), 3) for k, (a, b) in pairs.items()}
for k, v in joins.items():
    keep("join_jump_mm", v, k, 0)
res["joins_mm"] = joins
for cr in res["clips"].values():
    cr.pop("ends", None)
res["worst"] = W

# ------------------------------------------------------------------------------------------------ verdict
fails = list(join_fail)
bo = res["bones"]
if bo["missing"] or bo["extra"] or bo["parent_changed"] or bo["rest_max_move_mm"] > 0.01:
    fails.append("bones changed")
for name, cr in res["clips"].items():
    deep = [(v["mm"], k, v["frame"]) for k, v in cr["inside"].items() if v["mm"] > 2.0]
    if deep:
        fails.append("%s: skin more than 2 mm inside (%s)" % (name, ", ".join("%s %.1f mm f%d" % (k, mm, f)
                                                                          for mm, k, f in sorted(deep, reverse=True)[:4])))
    for rk in ("R1", "R2", "R3", "R4"):
        if cr["rules"][rk]:
            fr = cr["rules"][rk][0]
            fails.append("%s: %s %d (first f%s)" % (name, rk, len(cr["rules"][rk]), fr if isinstance(fr, int) else fr["frame"]))
    low = [k for k, g in cr["grips"].items() if g["held_frames_below"]]
    if low:
        fails.append("%s: %d grips under %.2f enclosure on held frames (%s)" % (name, len(low), ENC_HELD, ", ".join(low[:6])))
    if cr["wrist_past_limit"]:
        w = max(cr["wrist_past_limit"], key=lambda r: r["deg"])
        fails.append("%s: wrists past their limits on %d frames (worst %s %s %.1f deg f%d)" % (
            name, len(set((r["frame"], r["hand"]) for r in cr["wrist_past_limit"])), w["hand"], w["angle"], w["deg"],
            w["frame"]))
    if cr.get("seam_mm", 0) > SEAM_OK:
        fails.append("%s: seam jump %.1f mm" % (name, cr["seam_mm"]))
for k, v in joins.items():
    if v > SEAM_OK:
        fails.append("join %s: %.1f mm" % (k, v))
res["fails"], res["passed"] = fails, not fails
log("verdict", "pass" if not fails else "FAIL", fails)
res["seconds"] = round(time.time() - T0, 1)
nm_ = "climb-check" + ("-" + TAG if TAG else "")
REPORT = C.opt("--report")
OUTP = (REPORT if os.path.isabs(REPORT) else os.path.join(C.ROOT, REPORT)) if REPORT else C.out(nm_)
C.write_json(OUTP + ".json", res)

# ------------------------------------------------------------------------------------------------ summary
md = ["# Climb check" + (" (" + TAG + ")" if TAG else ""), "",
      "Measured on `%s` and `%s` by `tools/anim/climb_check.py`, on Blender's own deformed mesh. Millimetres and degrees; "
      "frames from 0 in each clip. Rungs %d mm round, %.1f mm apart, %d of them; roof top %.3f m; coping edge %.3f m "
      "behind the rung axis. Centre of mass: %s (closure %.2f mm)." % (
          C.rel(CLIPS), C.rel(TRELLIS), 2000 * r_, 1000 * s_, sp["rungs"], ROOF, EDGE, res["mass"]["method"],
          res["mass"]["closure_mm"]), "",
      "Bones: %(count)d (input %(input_count)d); missing %(missing)s; extra %(extra)s; parents changed %(parent_changed)s; "
      "rest pose moved at most %(rest_max_move_mm).3f mm / %(rest_max_turn_deg).3f deg; sockets %(sockets)s." % res["bones"],
      "", "**Verdict: %s**" % ("pass" if res["passed"] else "FAIL"), ""] + ["- " + f for f in res["fails"]] + [
      "", "## Worst of each measure", "", "| Measure | Worst | Clip | Frame | Where |", "|---|---|---|---|---|"]
for k in sorted(W):
    v = W[k]
    md.append("| %s | %s | %s | %s | %s |" % (k, v["value"], v["clip"], v["frame"],
                                            ", ".join("%s %s" % (a, b) for a, b in v.items() if a not in ("value", "clip", "frame"))))
md += ["", "## (b) Held: the rules on every frame", "", "| Clip | R1 unsupported | R2 claimed but not held | R3 let go unsupported | "
       "R4 off balance | with grips counted when seated: R1 / R3 / R4 |", "|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    rr, rs = cr["rules"], cr["rules_seated"]
    md.append("| %s | %d %s | %d | %d | %d | %d / %d / %d |" % (
        name, len(rr["R1"]), C.runs([t in set(rr["R1"]) for t in range(cr["frames"])])[:4] if rr["R1"] else "",
        len(rr["R2"]), len(rr["R3"]), len(rr["R4"]), len(rs["R1"]), len(rs["R3"]), len(rs["R4"])))
md += ["", "### Support timelines (frame ranges each support is held and passes its measure; what holds the child)", ""]
for name, cr in res["clips"].items():
    md.append("- **%s** (%d frames): held by %s" % (name, cr["frames"], ", ".join("f%d-%d %s" % tuple(r) for r in cr["held_by"])))
    for lab, rs in sorted(cr["timeline"].items()):
        md.append("  - %s: %s" % (lab, ", ".join("f%d-%d" % tuple(r) for r in rs)))
md += ["", "### R2 misses (first 12 per clip)", ""]
for name, cr in res["clips"].items():
    for r in cr["rules"]["R2"][:12]:
        md.append("- %s f%d %s %s%s: %s" % (name, r["frame"], r["support"], r["kind"], (" %s" % r["rung"]) if r["rung"] else "",
                                          ", ".join("%s %s" % (k, v) for k, v in r.items()
                                                    if k not in ("frame", "support", "kind", "rung"))))
md += ["", "### Grips (enclosure over the held frames; held needs %.2f)" % ENC_HELD, "",
       "| Clip | Grip | Held frames | Enclosure lowest | mean | Frames below |", "|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for k, g in cr["grips"].items():
        md.append("| %s | %s | %d-%d | %.3f | %.3f | %d |" % (name, k, g["held"][0], g["held"][1], g["enclosure_min"],
                                                           g["enclosure_mean"], g["held_frames_below"]))
md += ["", "## (c) The top clips and the centre of mass", "",
       "| Clip | Seconds | Beats | Head over hips, lowest (m) | Spine bend, most (deg) | COM x range (m) | COM behind the edge |",
       "|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    tp = cr["top"]
    md.append("| %s | %.2f | %s | %.3f (f%s) | %.1f (f%s) | %s | %s |" % (
        name, tp["seconds"], ", ".join("%s f%d" % (b["beat"], b["frame"]) for b in tp["beats"]) or "-",
        tp["head_over_hips_min_m"], tp["head_low_frame"], tp["spine_bend_max_deg"], tp["spine_bend_frame"],
        tp["com_x_range_m"], ("f%d-%d" % (tp["com_behind_edge_frames"][0], tp["com_behind_edge_frames"][-1]))
        if tp["com_behind_edge_frames"] else "never"))
md += ["", "## (d) Grips as they take hold, and the face", "", "| Clip | Hand | Rung | Frame | Over shoulder m | Over eyes m | "
       "Reach | Hips from rungs m | Shoulder from rungs m | Elbow out m |", "|---|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for g in cr["arms"]:
        md.append("| %s | %s | %d | %d | %.3f | %.3f | %.3f | %.3f | %.3f | %.3f |" % (
            name, g["hand"], g["rung"], g["frame"], g["over_shoulder_m"], g["over_eyes_m"], g["reach"], g["hips_from_rungs_m"],
            g["shoulder_from_rungs_m"], g["elbow_out_m"]))
md += ["", "| Clip | Face and hair to a rung, closest mm (frame, rung) | to a holding hand, closest mm (frame, hand) |",
       "|---|---|---|"]
for name, cr in res["clips"].items():
    fc = cr["face"]
    md.append("| %s | %.1f (f%s, %s) | %s |" % (name, fc["rung_mm"], fc["rung_frame"], fc["rung"],
                                             "%.1f (f%s, %s)" % (fc["hand_mm"], fc["hand_frame"], fc["hand"]) if fc["hand_mm"] is not None else "-"))
md += ["", "## (e) Wrists (turn from the neutral mid-position, + pronation; extension, flexion, side bend from rest)", "",
       "Aims: turn %(turn)g, extension %(extension)g, flexion %(flexion)g, ulnar %(ulnar)g, radial %(radial)g." % AIM +
       " Limits (fail): turn %(turn)g, extension %(extension)g, flexion %(flexion)g, ulnar %(ulnar)g, radial %(radial)g." % LIMIT,
       "", "| Clip | Hand | Turn | Extension | Flexion | Ulnar | Radial | Frames over an aim | Frames past a limit |",
       "|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for x in RIG.SIDES:
        w = cr["wrist"][x]
        md.append("| %s | %s | %s | %s | %s | %s | %s | %d | %d |" % (
            name, x, *["%.1f (f%s)" % (w[k]["deg"], w[k]["frame"]) for k in ("turn", "extension", "flexion", "ulnar", "radial")],
            len(cr["wrist_over_aim"][x]["frames"]), len(set(r["frame"] for r in cr["wrist_past_limit"] if r["hand"] == x))))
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
md += ["", "## IK (the fit's own misses from the clip's extras)", ""]
for name, cr in res["clips"].items():
    md.append("- %s: " % name + "; ".join("%s %.1f mm (f%s, %d frames over 1 mm)" % (
        k, v["fit_max_miss_mm"], v["frame"], v["frames_over_1mm"]) for k, v in cr["ik"].items()))
md += ["", "## Seams and joins (largest vertex jump, mm)", ""]
md += ["- %s seam: %s" % (k, v["seam_mm"]) for k, v in res["clips"].items() if "seam_mm" in v]
md += ["- %s: %s" % (k, v) for k, v in joins.items()] + ["- " + f for f in join_fail]
with open(OUTP + ".md", "w") as f:
    f.write("\n".join(md) + "\n")
log("worst", {k: (v["value"], v["clip"], v["frame"]) for k, v in W.items()})
log.done()
if fails:
    sys.exit(1)
