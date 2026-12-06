"""The builder's check (round 5): measures the exported climb frame by frame on Blender's own deformed mesh, with the
measures the fit uses for its own verification (tools/anim/supports.py). The lead's clearance_check.py is the
referee for skin inside the trellis.

Reads <out>/<character>-climb.glb (the clips; each clip's extras carry its contacts with their held windows, its
place on the trellis and its kind in the climb's chain), <out>/test-trellis.glb (its numbers in the trellis node's
extras), the character's input file (its rest skeleton) and the characters README beside it (the grip bar),
<out>/character.json (the elbow's hinge, the boot's sole, the legs' profiles), <out>/grip_fit.json (each hand's
reference enclosure on the README's bar) and the skeleton map (tools/anim/rigs/). Per clip and frame:
  inside    every body part's deepest skin in every solid, loops at every place they repeat
  supports  every support the contacts claim on that frame (inside its held window), measured on the skin
            (supports.Measures): a rung grip by its four tests (seated on the README's bar line within 3 mm and 5
            degrees, enclosure at least 0.9 of the grip's own reference, no hand skin more than 2 mm into the rung,
            the rung across the fist); an edge hook (one connected piece of finger skin on both faces); a palm, knee,
            shin or foot on the roof, a foot on the ground (its sole facing down): one connected patch of skin from
            2 mm under the face to 3 mm over it, at least its minimum size across, none of it more than 2 mm in; the
            torso on the coping (one connected patch at least 6 cm across, on the top, the front or both); a foot on
            a rung (boot skin within 3 mm, the rung under the sole); and every planted support staying put (a palm,
            knee, shin or foot moving more than 2 mm while it holds fails that frame)
  mass      the centre of mass at uniform density inside the skin (climb_lib.Mass)
  rules     R1 never unsupported; R2 every claimed support passes its measure on every held frame; R3 on the first
            frame after each held window (for a hold that runs to a clip's end, the next clip's first frame), R1 with
            what is measured there; R4 with no pulling hold, the centre of mass between the measured patches'
            outermost x, seen from the side
  wrists    the forearm's turn from the neutral (the elbow's bend about its hinge), extension, flexion, side bend,
            against the aims and limits (a palm on the roof: extension aim 75, limit 85), and how far each forearm
            lies out of its hinge's plane
  face      the face and hair against every rung (every place) and both hands, every frame, surface to surface
  feet, arms, the top clips (beats, key poses, head height, the centre of mass's path), seams and joins (the
            chain read from the clips' extras), empty held windows, the fit's hand misses on held frames
Round 8: a foot on a rung by four tests on the sole (touching, on the ball, square, level across); a grip's sixth
test, its wrist inside its limits; the shoulders at any elbow height; the roof share from the in-band sole; the
capture's head read only from the retargeted file the fit used (its hash, character, clips and frame rates in the
clips' extras), else the check fails; each join's correction measured on the mesh against the fit's frames as solved
before the join's ramp (<character>-climb-prejoin[-TAG].json beside the clips); on the top clips the three points of
contact and the trunk's lean.
Writes <out>/climb-check.json and .md (with --tag only climb-check-TAG.*, with --report PREFIX the two files
PREFIX.json/.md). Exits with 1 when the verdict fails.
Run: Blender -b --python-exit-code 1 --python tools/anim/climb_check.py -- --character CHAR.glb [--tag T]
"""
import hashlib
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402
import supports as SU  # noqa: E402

C.setup()
TAG = C.opt("--tag", "")
SFX = ("-" + TAG) if TAG else ""
log = C.Log("climb_check" + ("_" + TAG if TAG else ""))
T0 = time.time()
CH = C.read_json(C.out("character.json"), "character measurements")
GF = C.read_json(C.out("grip_fit.json"), "grip fit")
# round 7: a tagged fit writes tagged names only, so with --tag the check reads that run's files (unless --clips and
# --trellis name others)
CLIPS = C.opt("--clips") or C.out("%s-climb%s.glb" % (CH["name"], SFX))
TRELLIS = C.opt("--trellis") or C.out("test-trellis%s.glb" % SFX)
# round 8 (the brief's section 1.6): the fit's frames as solved before each join's ramp, beside the clips
PREJOIN = C.opt("--prejoin") or os.path.join(os.path.dirname(CLIPS), os.path.basename(CLIPS).replace(
    "-climb", "-climb-prejoin", 1)[:-4] + ".json")
README = os.path.join(os.path.dirname(C.CHAR), "README.md")
# the wrists' aims and limits (deg; the lead's numbers): from the rig map when it carries them (round 7, Grok S3),
# else these
AIM = dict(turn=75.0, extension=45.0, flexion=45.0, ulnar=30.0, radial=15.0)
LIMIT = dict(turn=85.0, extension=60.0, flexion=60.0, ulnar=35.0, radial=20.0)
AIM_PRESS, LIMIT_PRESS = 75.0, 85.0      # extension, on the frames a palm is on the roof (the lead's numbers)
SEAM_OK = 3.0            # mm
MISS_OK = 2.0            # mm: a hand meets its target this close on every held frame
HEAD_REST_MAX = 30.0     # deg (round 7): the head never more than this back past its rest pose against the chest
HEAD_CAP_AIM, HEAD_CAP_MAX = 10.0, 20.0   # deg: and within this of the capture's own (aim; fail). Round 8 (the brief's
#                          section 6.2 and (d)): either way, against the capture's own clamped to HEAD_REST_MAX (a head
#                          never follows the capture past its own limit), so a nod climbing down counts too
SWING_TURN_SLACK = 30.0  # deg (round 7): a swing turns the short way when it travels at most this much past the direct
#                          turn from its start to its end (reported); more than 90 past it is the long way round (fails)
JOIN_MOVE_MAX = 20.0     # mm (round 7): a transition's correction into its loop at most this ...
JOIN_FRAMES_MIN = 10     # ... spread over at least this many frames; round 8 (the brief's section 1.6): the correction
#                          measured on the mesh, the largest vertex distance between the frames as solved before the
#                          join's ramp and the exported ones, over the whole ramp
JOIN_SELF_MM = 0.1       # mm: the saved frames must give the exported pose outside the ramp to this (else not trusted)
LEAN_MAX, LEAN_AIM = 35.0, 30.0   # deg (round 8, the brief's section 1.7): the top clips' trunk lean (hips' joint to the
#                          neck) from the vertical, any direction: fails past 35, the aim is 30
KIND_ORDER = ["start_bottom", "loop_up", "end_top", "start_top", "loop_down", "end_bottom"]
NEXT_KIND = {"start_bottom": "loop_up", "loop_up": "end_top", "start_top": "loop_down", "loop_down": "end_bottom"}

sc = C.empty_scene(CH["fps"])
objs = C.import_glb(TRELLIS)
sp = next(json.loads(o["trellis_spec"]) for o in objs if "trellis_spec" in o.keys())
for o in objs:
    bpy.data.objects.remove(o, do_unlink=True)
solids = L.Solids(sp)
s_, r_ = sp["spacing"], sp["rung_r"]
EDGE, ROOF = sp["roof_edge_x"], sp["roof_z"]

objs = C.import_glb(C.CHAR)
a0 = next(o for o in objs if o.type == "ARMATURE")
ref = {b.name: ((b.parent.name if b.parent else None), a0.matrix_world @ b.matrix_local) for b in a0.data.bones}
rg = RIG.find(list(ref), CH["rig"])
for k_ in ("aim", "limit"):
    for kk_, v_ in (rg.spec.get("wrist_" + k_) or {}).items():
        if kk_ in AIM:
            (AIM if k_ == "aim" else LIMIT)[kk_] = float(v_)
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
KIND_OF = {v: k for k, v in kinds.items()}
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
J_REST = {b.name: tuple(arm.matrix_world @ b.head_local) for b in arm.data.bones}
TOPO = SU.Topology(mesh)
FOOT_REST = {x: arm.matrix_world @ arm.data.bones[B(x, "foot")].matrix_local for x in RIG.SIDES}
BODY = SU.Body(TOPO, rg, lambda names, w=0.5: L.weight_mask(mesh, names, w), P_REST, J_REST, CH, FOOT_REST)
BARS = L.readme_grip_bars(README, CH["name"])
if BARS is None:
    raise SystemExit("the characters README has no grip bar for %s" % CH["name"])
REF_ENC = {x: GF[x]["reference_enclosure"] for x in RIG.SIDES}
SOLE = {x: CH["side"][x]["sole"] for x in RIG.SIDES}
sk = L.Skel(arm)
HINGE = {x: Vector(CH["elbow_hinge"][x]["used"]) for x in RIG.SIDES}
# (round 8: the grips' sixth test, the wrist inside the rig map's limits, measured as the wrists' table below)
MS = SU.Measures(BODY, sp, solids, BARS, REF_ENC, SOLE, dict(sk=sk, hinge=HINGE, limit=LIMIT))
BOOT_TRIS = {x: TOPO.tris_within(BODY.boot[x]) for x in RIG.SIDES}
mass = L.Mass(mesh)
ARM_LEN = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
res["mass"] = dict(method=CH.get("mass", {}).get("method"), closure_mm=round(mass.closure_mm(P_REST), 3),
                   rest_com=C.r(mass.com(P_REST)))
res["supports_setup"] = dict(min_patch_mm={k: round(1000 * v, 1) for k, v in BODY.min_size.items()},
                             why=BODY.min_size_why, vertices=BODY.counts, grip_bar=BARS,
                             grip_reference_enclosure=REF_ENC, sole_cover=CH.get("sole_cover"),
                             band_mm=[-1000 * SU.BAND_IN, 1000 * SU.BAND_OUT],
                             foot_rung=dict(touching_mm=[-1000 * SU.INTO, 1000 * SU.NEAR], along_boot=SU.BONE_FRAC,
                                            square_deg=SU.FOOT_SQUARE_DEG, roll_deg=SU.FOOT_ROLL_DEG,
                                            roll_window_share=SU.ROLL_WINDOW, roll_slice_share=SU.ROLL_SLICE),
                             forearm_min_deg=SU.FOREARM_MIN_DEG, wrist_limit=LIMIT,
                             roof_sole_share=round(SU.ROOF_SOLE_SHARE, 3))
log("supports", res["supports_setup"])
# round 7: the capture's own head tilt per frame, from the retargeted capture before the fit changed anything (its
# raw actions, at each frame's source time from the clip's extras). Round 8 (the brief's section 1.5, Grok round 7):
# only the retargeted file the fit itself used, tied to the run by the record in the clips' extras (its file, its
# hash, the character, each clip's frame rate); a file that doesn't match, or no record, fails the check (no fallback
# to the fit's own head_ref_json)
CAPTURE, REF_WHY, REF = {}, None, None


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f_:
        for blk in iter(lambda: f_.read(1 << 20), b""):
            h.update(blk)
    return h.hexdigest()


_recs = sorted({e.get("retarget_json") for e in EX.values() if e.get("retarget_json")})
if len(_recs) != 1:
    REF_WHY = "the clips carry %d records of the retargeted file the fit used (one wanted)" % len(_recs)
else:
    REF = json.loads(_recs[0])
    RETARGETED = C.opt("--retargeted") or os.path.join(C.ROOT, REF["file"])
    if not os.path.exists(RETARGETED):
        REF_WHY = "the run's retargeted file %s is missing" % C.rel(RETARGETED)
    elif sha256_of(RETARGETED) != REF["sha256"]:
        REF_WHY = "%s is not the file the fit used (its hash differs from the run's record)" % C.rel(RETARGETED)
    elif REF.get("character") != CH["name"]:
        REF_WHY = "the run's retargeted file is %s's, not %s's" % (REF.get("character"), CH["name"])
    else:
        _want = {"raw_" + e.get("source_clip") for e in EX.values() if e.get("source_clip")}
        with bpy.data.libraries.load(RETARGETED) as (_src, _dst):
            _dst.actions = sorted(_want & set(_src.actions))
        for _a in _dst.actions:
            if _a is not None:
                CAPTURE[_a.name.split(".")[0][len("raw_"):]] = _a
        for _s in sorted(e.get("source_clip") for e in EX.values() if e.get("source_clip")):
            _fr = REF.get("clips", {}).get(_s)
            if _s not in CAPTURE:
                REF_WHY = "the run's retargeted file has no raw_%s" % _s
            elif _fr is None or "fps" not in CAPTURE[_s].keys() or abs(float(CAPTURE[_s]["fps"]) - float(_fr)) > 1e-4:
                REF_WHY = "raw_%s's frame rate (%s) is not the run's record (%s)" % (
                    _s, CAPTURE[_s].get("fps") if "fps" in CAPTURE[_s].keys() else None, _fr)
        log("the capture's own clips read from", C.rel(RETARGETED), "(sha256 %s...)" % REF["sha256"][:12],
            sorted(CAPTURE))
if REF_WHY:
    CAPTURE = {}
    log("the capture's head reference can't be tied to the run:", REF_WHY)
res["head_reference"] = dict(record=REF, tied=not REF_WHY, why=REF_WHY)


def contacts_of(name):
    cj = EX.get(name, {}).get("contacts_json", "{}")
    return json.loads(cj) if isinstance(cj, str) else cj


def held_window(c):
    return tuple(c["held"]) if "held" in c else tuple(c["frames"])


W = {}


def keep(key, val, clip, frame, extra=None, bigger=True):
    cur = W.get(key)
    if cur is None or (val > cur["value"] if bigger else val < cur["value"]):
        W[key] = dict(value=round(float(val), 3), clip=clip, frame=frame, **(extra or {}))


def measure(key, c, P, Mw, normals):
    """One claimed support on one frame (supports.Measures.claimed, the fit's own code): (holds, detail, x range,
    the point that must stay planted or None)."""
    return MS.claimed(key, c["kind"], c.get("rung"), P, Mw, rg, normals)


FR, EMPTY = {}, []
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
              grips={}, rules=dict(R1=[], R2=[], R3=[], R4=[]), timeline={}, how=[], wrist={}, stands={}, arms=[],
              face={}, com=[], planted={}, misses=[], empty=[], key_poses=json.loads(ex.get("key_poses_json", "[]")),
              stance_first=[], rail_holds=json.loads(ex.get("rail_holds_json", "null")))
    for key, lst in con.items():
        for c in lst:
            a, b = held_window(c)
            if b < a:
                e = dict(clip=name, contact=key, kind=c["kind"], rung=c.get("rung"), frames=c["frames"], held=[a, b])
                cr["empty"].append(e)
                EMPTY.append(e)
    press_fr = {x: set() for x in RIG.SIDES}
    held_fr = {x: set() for x in RIG.SIDES}
    for x in RIG.SIDES:
        for c in con.get(x + "_hand", []):
            if c["kind"] == "roof":
                press_fr[x].update(range(c["frames"][0], c["frames"][1] + 1))
            a, b = held_window(c)
            held_fr[x].update(range(a, b + 1))
    for k, lst in ikm.items():                      # the fit's own hand misses, on held frames
        if k.endswith("_hand"):
            for t, mm in lst:
                if t in held_fr[k[0]] and mm > MISS_OK:
                    cr["misses"].append(dict(frame=t, hand=k[0], mm=mm))
    wr = {x: {k: (0.0, None) for k in AIM} for x in RIG.SIDES}
    off_hinge = {x: (0.0, None) for x in RIG.SIDES}
    over_aim = {x: [] for x in RIG.SIDES}
    past_limit = []
    prev_turn = {x: None for x in RIG.SIDES}
    face_rung, face_hand, face_near = (9.0, None, None), (9.0, None, None), []
    face_rail = (9.0, None, None)
    cr.update(head_tilt=[], head_cap=[], boots=[], rail_clear={}, roof_stances={}, shoulder_past=[])
    head_low, spine_bend = (9.0, None), (0.0, None)
    sh_max = {x: (-90.0, None) for x in RIG.SIDES}
    ladder_frames, three_point = 0, 0
    cr.update(holding=[], lean=[])
    # round 7: the capture's own head tilt at each frame's source time (the clip's source_time_json, in seconds of the
    # capture for each of the clip's frames at its own rate); round 8: read at the capture's own recorded frame rate
    # from the file tied to the run, or not at all (no fallback: the head's line against it then fails, with why)
    _st = json.loads(ex["source_time_json"]) if ex.get("source_time_json") else None
    cap_tilt, cap_from = None, None
    if REF_WHY:
        cap_from = "not measured: %s" % REF_WHY
    elif not _st or len(_st) != n:
        cap_from = "not measured: the clip has no source time for each of its %d frames" % n
    elif ex.get("source_clip") not in CAPTURE:
        cap_from = "not measured: no raw_%s in the run's retargeted file" % ex.get("source_clip")
    else:
        _ca = CAPTURE[ex["source_clip"]]
        cap_tilt = L.capture_head_tilts(sk, rg, _ca, _st, float(_ca["fps"]))
        cap_from = "the retargeted capture's own %s (the run's file, at its %.3f frames a second)" % (
            ex["source_clip"], float(_ca["fps"]))
    first = last = None
    planted = {}
    ends_tr = {}
    FR[name] = []
    for t in range(n):
        sc.frame_set(f0 + t)
        P = L.mesh_points(mesh)
        first = P if first is None else first
        last = P
        Mw = {b.name: arm.matrix_world @ b.matrix for b in arm.pose.bones}
        normals = TOPO.normals(P)
        for pi, dz in enumerate(places):
            _, per = SU.deepest(P, solids, PART, dz)
            for kk, (d, nm, i) in per.items():
                cur = cr["inside"].get(kk)
                if cur is None or d > cur["mm"] / 1000:
                    cr["inside"][kk] = dict(mm=round(1000 * d, 2), frame=t, solid=nm, place=pi, bone=str(main[i]))
        com = mass.com(P)
        cr["com"].append([round(float(com[0]), 4), round(float(com[1]), 4), round(float(com[2]), 4)])
        sups = []
        for key, lst in con.items():
            for ci, c in enumerate(lst):
                a, b = held_window(c)
                if not a <= t <= b:
                    continue
                ok, det, xr, pos = measure(key, c, P, Mw, normals)
                if pos is not None:
                    ref0 = planted.setdefault((key, ci), pos)
                    mv = (pos - ref0).length
                    det["moved_mm"] = round(1000 * mv, 2)
                    pk = "%s f%d" % (SU.contact_label(key, c), a)
                    cur = cr["planted"].get(pk)
                    if cur is None or mv > cur["mm"] / 1000:
                        cr["planted"][pk] = dict(mm=round(1000 * mv, 2), frame=t)
                    if mv > SU.SLIDE:
                        ok = False
                if key.endswith("_hand") and c["kind"] in ("rung", "rail"):
                    g = cr["grips"].setdefault("%s %s f%d" % (key[0], det.get("bar", c["rung"]), c["frames"][0]),
                                               dict(hand=key[0], rung=c["rung"], bar=det.get("bar"), held=[a, b],
                                                    rows=[]))
                    g["rows"].append((t, det))
                if key.endswith("_foot") and t == a:     # (round 6: every stance on its surface from its first frame)
                    cr["stance_first"].append(dict(contact=SU.contact_label(key, c), frame=t, holds=ok,
                                                   **{k: v for k, v in det.items() if k in (
                                                       "gap_mm", "along_boot", "yaw_deg", "roll_deg", "failing",
                                                       "patch_mm", "deepest_mm", "on_roof_share")}))
                if key.endswith("_foot") and c["kind"] == "roof" and "on_roof_share" in det:
                    rs = cr["roof_stances"].setdefault("%s f%d" % (SU.contact_label(key, c), a),
                                                       dict(share_min=9.0, frame=None, frames=[a, b]))
                    if det["on_roof_share"] < rs["share_min"]:
                        rs.update(share_min=det["on_roof_share"], frame=t)
                s = dict(key=key, kind=c["kind"], rung=c.get("rung"), ok=ok, x=xr if ok else None, det=det, ci=ci,
                         window=(a, b))
                if not ok:
                    cr["rules"]["R2"].append(dict(frame=t, support=key, kind=c["kind"], rung=c.get("rung"), **det))
                sups.append(s)
        counted = [s for s in sups if s["ok"]]
        held1, how = SU.r1(counted, com, EDGE)
        if not held1:
            cr["rules"]["R1"].append(t)
        cr["how"].append(how)
        cr["holding"].append(SU.limbs_holding(counted))      # (round 8: the top clips' three points)
        if any(s["kind"] in ("rung", "rail") for s in counted):     # (round 7: three supports or more, for information)
            ladder_frames += 1
            three_point += SU.supports_count(counted) >= 3
        if not SU.pulling(counted):
            ok4, rng = SU.r4(counted, com)
            if not ok4:
                cr["rules"]["R4"].append(dict(frame=t, com_x=round(float(com[0]), 4), supports_x=rng))
        FR[name].append((counted, com, sups))
        for s in counted:
            lab = SU.contact_label(s["key"], s)
            cr["timeline"].setdefault(lab, []).append(t)
        # wrists (a palm on the roof: the press aim and limit for extension)
        Mk = sk.world({b.name: b.matrix_basis.copy() for b in arm.pose.bones})
        for x in RIG.SIDES:
            inf = {}
            tw, ext, side = L.wrist_angles(sk, Mk, rg, x, HINGE[x], prev_turn[x], inf)
            prev_turn[x] = tw
            if inf["off_hinge_deg"] > off_hinge[x][0]:
                off_hinge[x] = (inf["off_hinge_deg"], t)
            vals = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side),
                        ulnar=max(0.0, -side))
            press = t in press_fr[x]
            for kk, v in vals.items():
                aim = AIM_PRESS if (press and kk == "extension") else AIM[kk]
                lim = LIMIT_PRESS if (press and kk == "extension") else LIMIT[kk]
                if v > wr[x][kk][0]:
                    wr[x][kk] = (v, t)
                if v > aim:
                    over_aim[x].append((t, kk, round(v, 1)))
                if v > lim:
                    past_limit.append(dict(frame=t, hand=x, angle=kk, deg=round(v, 1), limit=lim))
        # the face and hair against every rung (every place) and both hands, surface to surface
        fc = SU.face_clearance(BODY, sp, P, places)
        if fc["rung"][0] < face_rung[0]:
            face_rung = (fc["rung"][0], t, fc["rung"][1])
        if fc["rung"][0] < SU.FACE_AIM:
            face_near.append(dict(frame=t, what="rung %s" % fc["rung"][1], mm=round(1000 * fc["rung"][0], 1)))
        if fc["rail"][0] < face_rail[0]:
            face_rail = (fc["rail"][0], t, fc["rail"][1])
        if fc["rail"][0] < SU.FACE_AIM:
            face_near.append(dict(frame=t, what="rail %s" % fc["rail"][1], mm=round(1000 * fc["rail"][0], 1)))
        # round 6: the head's tilt back against the chest (from its rest pose), the boots' closest distance, the
        # skin's closest distance to each rail
        ht = L.head_tilt(sk, Mk, rg)
        cr["head_tilt"].append(round(ht, 1))
        cr["head_cap"].append(round(float(cap_tilt[t]), 1) if cap_tilt and t < len(cap_tilt) else None)
        cr["lean"].append(round(L.trunk_lean(Mk, rg)[0], 1))         # (round 8: the trunk's lean, every clip)
        # round 7: the shoulders' extension (round 8: the upper arm behind the trunk's frontal plane, any elbow height)
        for x in RIG.SIDES:
            ext_, applies_ = L.shoulder_extension(sk, Mk, rg, x)
            if applies_ and ext_ > sh_max[x][0]:
                sh_max[x] = (ext_, t)
            if applies_ and ext_ > L.SHOULDER_EXT_MAX:
                cr["shoulder_past"].append(dict(frame=t, arm=x, deg=round(ext_, 1)))
        bt = SU.tree_of(P, BOOT_TRIS["R"])[0]
        dmin = 1.0
        QL = P[BODY.boot["L"]]
        lo_, hi_ = P[BODY.boot["R"]].min(0) - 0.05, P[BODY.boot["R"]].max(0) + 0.05
        cand = QL[np.all((QL > lo_) & (QL < hi_), axis=1)]
        for v in cand[::2].tolist():
            hit = bt.find_nearest(v, dmin)
            if hit[0] is not None:
                dmin = min(dmin, hit[3])
        cr["boots"].append(round(1000 * dmin, 1))
        for side in RIG.SIDES:
            nm_r = "rail." + side
            prm = next(p_ for n_, k_, p_ in solids.items if n_ == nm_r)
            for pi, dz in enumerate(places):
                d = -SU.depth_into(P + np.array([0.0, 0.0, dz]), "cyl", prm)
                i = int(np.argmin(d))
                cur = cr["rail_clear"].get(nm_r)
                if cur is None or d[i] < cur["mm"] / 1000:
                    cr["rail_clear"][nm_r] = dict(mm=round(1000 * float(d[i]), 2), frame=t, place=pi, part=str(PART[i]))
        for xh, (dm, crossing) in fc["hand"].items():
            if dm < face_hand[0]:
                face_hand = (dm, t, xh)
            if dm < SU.FACE_AIM:
                face_near.append(dict(frame=t, what="%s hand%s" % (xh, (" (crossing, %d triangle pairs)" % crossing)
                                                                    if crossing else ""),
                                      mm=round(1000 * dm, 1), held=t in held_fr[xh]))
        for x in RIG.SIDES:                       # (round 7: the swings, below)
            for limb in ("hand", "foot"):
                Me = Mk[B(x, limb)]
                ends_tr.setdefault(x + "_" + limb, []).append((Me.translation.copy(), Me.to_quaternion()))
        hz = Mk[rg.head].translation.z - Mk[rg.hips].translation.z
        if hz < head_low[0]:
            head_low = (hz, t)
        y0 = (Mk[rg.spine[0]].to_3x3() @ Vector((0, 1, 0))).normalized()
        y1 = (Mk[rg.spine[-1]].to_3x3() @ Vector((0, 1, 0))).normalized()
        bend = math.degrees(y0.angle(y1))
        if bend > spine_bend[0]:
            spine_bend = (bend, t)
    # grips: each of the six tests on each held frame (round 7: the forearm across the bar; round 8: the wrist inside
    # its limits, with each grip's worst wrist)
    for k, g in cr["grips"].items():
        rows = g.pop("rows")
        encs = [d["enclosure"] for _, d in rows]
        tw_ = max(rows, key=lambda td: td[1].get("wrist_share", 0.0))
        g.update(reference=REF_ENC[g["hand"]], needs=round(SU.ENC_SHARE * REF_ENC[g["hand"]], 3),
                 enclosure_min=round(min(encs), 3), enclosure_mean=round(float(np.mean(encs)), 3), held_frames=len(rows),
                 seat_mm_max=max(d["seat_mm"] for _, d in rows), seat_deg_max=max(d["seat_deg"] for _, d in rows),
                 skin_in_mm_max=max(d["skin_in_mm"] for _, d in rows),
                 forearm_deg_min=min(d.get("forearm_deg", 90.0) for _, d in rows),
                 wrist_worst=dict(angle=tw_[1].get("wrist_worst"), deg=tw_[1].get("wrist_worst_deg"),
                                  limit=LIMIT.get(tw_[1].get("wrist_worst")), share=tw_[1].get("wrist_share"),
                                  frame=tw_[0]),
                 failing={test: [t for t, d in rows if not d.get(test, True)]
                          for test in ("seated", "closed", "clear", "across", "forearm", "wrist")})
        keep("grip_wrist_share_of_limit", g["wrist_worst"]["share"] or 0.0, name, tw_[0], dict(grip=k))
        keep("grip_forearm_deg_lowest", g["forearm_deg_min"], name, None, dict(grip=k), bigger=False)
        keep("grip_enclosure_share_lowest", min(encs) / REF_ENC[g["hand"]], name, None, dict(grip=k), bigger=False)
        keep("grip_seat_mm", g["seat_mm_max"], name, None, dict(grip=k))
        keep("grip_skin_in_mm", g["skin_in_mm_max"], name, None, dict(grip=k))
    # feet on rungs (where the rung sits along the boot, the sole's pitch, the gap, how far the foot moved)
    st = {}
    for t, (_, _, sups) in enumerate(FR[name]):
        for s in sups:
            if s["key"].endswith("_foot") and s["kind"] == "rung":
                e = st.setdefault("%s %d" % (s["key"][0], s["window"][0]), dict(foot=s["key"][0], rung=s["rung"],
                                                                                frames=list(s["window"]), rows=[]))
                e["rows"].append((t, s["det"]))
    for k, e in st.items():
        rows = e.pop("rows")
        rolls = [d["roll_deg"] for _, d in rows if d.get("roll_deg") is not None]
        e.update(landing_frac=rows[0][1]["along_boot"], landing_pitch_deg=rows[0][1]["pitch_deg"],
                 frac=[min(d["along_boot"] for _, d in rows), max(d["along_boot"] for _, d in rows)],
                 pitch_deg=[min(d["pitch_deg"] for _, d in rows), max(d["pitch_deg"] for _, d in rows)],
                 gap_mm=[min(d["gap_mm"] for _, d in rows), max(d["gap_mm"] for _, d in rows)],
                 moved_mm=max(d.get("moved_mm", 0.0) for _, d in rows),
                 yaw_deg=[min(d["yaw_deg"] for _, d in rows), max(d["yaw_deg"] for _, d in rows)],
                 roll_deg=[min(rolls), max(rolls)] if rolls else None,
                 roll_unread_frames=sum(1 for _, d in rows if d.get("roll_deg") is None),
                 failing={tst: [t for t, d in rows if tst in d.get("failing", [])]
                          for tst in ("touching", "ball", "square", "level")},
                 first_holds=not rows[0][1].get("failing"))
        cr["stands"][k] = e
        keep("foot_on_rung_moved_mm", e["moved_mm"], name, e["frames"][0], dict(foot=e["foot"]))
        keep("foot_into_rung_mm", -e["gap_mm"][0], name, e["frames"][0], dict(foot=e["foot"]))
        keep("foot_roll_deg_most", max(abs(v) for v in e["roll_deg"]) if e["roll_deg"] else 99.0, name,
             e["frames"][0], dict(foot=e["foot"]))
        keep("foot_yaw_deg_most", max(abs(v) for v in e["yaw_deg"]), name, e["frames"][0], dict(foot=e["foot"]))
    for k, v in cr["roof_stances"].items():
        keep("roof_stance_share_lowest", v["share_min"], name, v["frame"], dict(stance=k), bigger=False)
    for k, v in cr["planted"].items():
        keep("planted_moved_mm|" + k.split()[0].split("_")[1], v["mm"], name, v["frame"], dict(support=k))
    # grips as they take hold: arms, shoulders, eyes, body
    for x in RIG.SIDES:
        for c in con.get(x + "_hand", []):
            a, b = held_window(c)
            if c["kind"] not in ("rung", "rail") or c["frames"][0] == 0 or b < a:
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
    cr["wrist"] = {x: {k: dict(deg=round(v[0], 1), frame=v[1]) for k, v in wr[x].items()} for x in RIG.SIDES}
    cr["wrist_over_aim"] = {x: dict(frames=sorted(set(t for t, _, _ in over_aim[x])), first=over_aim[x][:16])
                            for x in RIG.SIDES}
    cr["wrist_past_limit"] = past_limit
    cr["off_hinge_deg"] = {x: dict(deg=off_hinge[x][0], frame=off_hinge[x][1]) for x in RIG.SIDES}
    for x in RIG.SIDES:
        for k in AIM:
            keep("wrist_%s_deg" % k, wr[x][k][0], name, wr[x][k][1], dict(hand=x))
    cr["face"] = dict(rung_mm=round(1000 * face_rung[0], 1), rung_frame=face_rung[1], rung=face_rung[2],
                      rail_mm=round(1000 * face_rail[0], 1), rail_frame=face_rail[1], rail=face_rail[2],
                      hand_mm=round(1000 * face_hand[0], 1), hand_frame=face_hand[1], hand=face_hand[2],
                      under_aim=face_near, under_fail=[f for f in face_near if f["mm"] < 1000 * SU.FACE_FAIL])
    ht_ = cr.pop("head_tilt")
    hc_ = cr.pop("head_cap")
    # (round 8: against the capture's own clamped to HEAD_REST_MAX, either way: + further back, - further forward)
    over_ = [(t, round(h - min(c, HEAD_REST_MAX), 1)) for t, (h, c) in enumerate(zip(ht_, hc_)) if c is not None]
    cr["head_tilt_deg"] = dict(max=max(ht_), frame=int(np.argmax(ht_)), min=min(ht_), mean=round(float(np.mean(ht_)), 1),
                               frames_over_30=[t for t, v in enumerate(ht_) if v > HEAD_REST_MAX], per_frame=ht_,
                               capture_from=cap_from, capture=hc_,
                               capture_past_30=[t for t, c in enumerate(hc_) if c is not None and c > HEAD_REST_MAX],
                               over_capture_max=max((v for _, v in over_), default=None),
                               over_capture_frame=max(over_, key=lambda tv: tv[1])[0] if over_ else None,
                               under_capture_most=min((v for _, v in over_), default=None),
                               under_capture_frame=min(over_, key=lambda tv: tv[1])[0] if over_ else None,
                               over_capture_mean=round(float(np.mean([v for _, v in over_])), 1) if over_ else None,
                               frames_over_capture_aim=[t for t, v in over_ if abs(v) > HEAD_CAP_AIM],
                               frames_over_capture_max=[t for t, v in over_ if abs(v) > HEAD_CAP_MAX],
                               measured=len(over_) == n)
    lean_ = cr.pop("lean")
    cr["trunk_lean_deg"] = dict(max=max(lean_), frame=int(np.argmax(lean_)), per_frame=lean_,
                                frames_over_aim=[t for t, v in enumerate(lean_) if v > LEAN_AIM],
                                frames_over_line=[t for t, v in enumerate(lean_) if v > LEAN_MAX])
    # round 7 (the brief's section 6): each swing of a hand or foot from one contact to the next: its path and the
    # straight line, the turn from its start to its end, the turn it travels (summed frame to frame), its detour
    # (the most, over its frames, that the turns from its start and to its end add up past the direct turn: an out-
    # and-back turn through the wrist's neutral detours by twice its excursion, a turn the long way round by up to
    # 360 less twice the direct one), the fastest turn in one frame. The short way: a detour at most SWING_TURN_SLACK;
    # a detour past 180 degrees is the long way round and fails
    cr["swings"] = []
    for key, tr in ends_tr.items():
        lst = sorted(con.get(key, []), key=lambda c: c["frames"][0])
        for c0, c1 in zip(lst, lst[1:]):
            a_, b_ = c0["frames"][1], c1["frames"][0]
            if b_ - a_ < 2 or a_ < 0 or b_ > n - 1:
                continue
            seg = tr[a_:b_ + 1]

            def ang_(qa, qb):
                v_ = math.degrees(qa.rotation_difference(qb).angle)
                return min(v_, 360.0 - v_)
            path = sum((seg[i + 1][0] - seg[i][0]).length for i in range(len(seg) - 1))
            steps = [ang_(seg[i][1], seg[i + 1][1]) for i in range(len(seg) - 1)]
            direct = ang_(seg[0][1], seg[-1][1])
            detour = max(ang_(q_[1], seg[0][1]) + ang_(q_[1], seg[-1][1]) for q_ in seg) - direct
            cr["swings"].append(dict(limb=key, frames=[a_, b_], from_=SU.contact_label(key, c0),
                                     to=SU.contact_label(key, c1), path_m=round(path, 3),
                                     straight_m=round((seg[-1][0] - seg[0][0]).length, 3),
                                     turn_direct_deg=round(direct, 1), turn_travelled_deg=round(sum(steps), 1),
                                     detour_deg=round(detour, 1), fastest_deg_per_frame=round(max(steps), 1),
                                     short_way=detour <= SWING_TURN_SLACK, long_way=detour > 180.0))
    for sw_ in cr["swings"]:
        keep("swing_detour_deg", sw_["detour_deg"], name, sw_["frames"][0], dict(limb=sw_["limb"]))
        keep("swing_path_over_straight", sw_["path_m"] / max(1e-3, sw_["straight_m"]), name, sw_["frames"][0],
             dict(limb=sw_["limb"]))
    cr["shoulder_ext_deg"] = {x: dict(deg=round(sh_max[x][0], 1), frame=sh_max[x][1]) for x in RIG.SIDES}
    cr["three_point"] = dict(ladder_frames=ladder_frames, frames=int(three_point))
    for x in RIG.SIDES:
        keep("shoulder_extension_deg", sh_max[x][0], name, sh_max[x][1], dict(arm=x))
    if over_:
        keep("head_over_capture_deg", cr["head_tilt_deg"]["over_capture_max"], name, cr["head_tilt_deg"]["over_capture_frame"])
    jj = json.loads(ex["join_json"]) if ex.get("join_json") else None
    cr["join"] = jj
    bo_ = cr.pop("boots")
    cr["boots_closest_mm"] = dict(mm=min(bo_), frame=int(np.argmin(bo_)))
    keep("head_tilt_back_deg", cr["head_tilt_deg"]["max"], name, cr["head_tilt_deg"]["frame"])
    keep("face_to_rail_mm", 1000 * face_rail[0], name, face_rail[1], bigger=False)
    for k_, v_ in cr["rail_clear"].items():
        keep("skin_to_%s_mm" % k_, v_["mm"], name, v_["frame"], dict(part=v_["part"]), bigger=False)
    keep("face_to_rung_mm", 1000 * face_rung[0], name, face_rung[1], bigger=False)
    keep("face_to_hand_mm", 1000 * face_hand[0], name, face_hand[1], dict(hand=face_hand[2]), bigger=False)
    cr["ik"] = {}
    for k, lst in ikm.items():
        worst = max(lst, key=lambda m: m[1]) if lst else [None, 0.0]
        cr["ik"][k] = dict(fit_max_miss_mm=worst[1], frame=worst[0], frames_over_1mm=sum(1 for _, m in lst if m > 1.0))
    for m_ in cr["misses"]:
        keep("hand_miss_on_held_frame_mm", m_["mm"], name, m_["frame"], dict(hand=m_["hand"]))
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
    # round 8 (the brief's section 1.7): on the top clips, the three points of contact inside their window (from the
    # held windows: the step-on from the first foot leaving the roof to the first limb leaving for its swing into the
    # loop; the step-off from the first hand leaving its rung for a rail to both feet on the roof), each move with the
    # limbs holding during it; and the trunk's lean on every frame
    holding = cr.pop("holding")
    kind_ = KIND_OF.get(name, "")
    if kind_ in ("start_top", "end_top"):
        hw = {k: [(c["kind"], held_window(c)[0], held_window(c)[1]) for c in lst if held_window(c)[1] >= held_window(c)[0]]
              for k, lst in con.items()}
        win = SU.three_point_window(kind_, hw, n)
        if win is None:
            cr["three_points"] = dict(window=None, why="no window: the clip's contacts have no %s" % (
                "foot leaving the roof for a rung" if kind_ == "start_top" else "hand leaving its rung for a rail"),
                broken=[], moves=[])
        else:
            broken, moves = SU.three_points([set(h) for h in holding], win[0], win[1])
            cr["three_points"] = dict(window=[win[0], win[1]], why=win[2], broken=broken, moves=moves)
        keep("three_points_broken_frames", len(cr["three_points"]["broken"]), name, None)
        keep("trunk_lean_deg", cr["trunk_lean_deg"]["max"], name, cr["trunk_lean_deg"]["frame"])
    res["clips"][name] = cr
    log(name, "frames", n, "R1", len(cr["rules"]["R1"]), "R2", len(cr["rules"]["R2"]), "R4", len(cr["rules"]["R4"]),
        "grips", {k: (g["enclosure_min"], g["needs"], {t: len(v) for t, v in g["failing"].items() if v})
                  for k, g in cr["grips"].items()},
        "face", {k: cr["face"][k] for k in ("rung_mm", "rung_frame", "hand_mm", "hand_frame", "hand")},
        "worst inside", sorted(((v["mm"], k) for k, v in cr["inside"].items()), reverse=True)[:3],
        "(%.1f s)" % (time.time() - T0))

# ------------------------------------------------------------------------------------------------ R3
# on the first frame after each held window: R1 with what is measured there (a support whose window ended on the
# frame before is not counted there); for a hold that runs to its clip's last frame, the next clip's first frame
# in the chain (a loop: its own first frame, and the clip that follows it)
for name in ORDER:
    cr = res["clips"][name]
    n = cr["frames"]
    kind = KIND_OF.get(name)
    cr["r3_tested"], cr["r3_untested"] = 0, []
    for key, lst in contacts_of(name).items():
        for ci, c in enumerate(lst):
            a, b = held_window(c)
            if b < a:
                continue
            targets = []
            if b + 1 < n:
                targets.append((name, b + 1))
            else:
                if cr["loops"]:
                    targets.append((name, 0))
                nk = NEXT_KIND.get(kind)
                if nk in kinds:
                    targets.append((kinds[nk], 0))
            if not targets:
                cr["r3_untested"].append(dict(support=key, kind=c["kind"], frame=b,
                                              why="the chain has no clip after %s" % name))
            for tn, tf in targets:
                counted, com, _ = FR[tn][tf]
                cr["r3_tested"] += 1
                if not SU.r1(counted, com, EDGE)[0]:
                    cr["rules"]["R3"].append(dict(frame=b, support=key, kind=c["kind"], rung=c.get("rung"),
                                                  tested=[tn, tf]))
for name in ORDER:
    for rk in ("R1", "R2", "R3", "R4"):
        keep("count_" + rk, len(res["clips"][name]["rules"][rk]), name, None)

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
# round 8 (the brief's section 1.6, Grok round 7): each transition's correction into its loop, measured on the mesh: the
# fit's frames as solved before the join's ramp (PREJOIN, tied to the clips by its hash in their join_json) skinned by
# Blender as the exported frames are, the largest vertex distance between the two over the whole ramp, its frame and
# the ramp's length; a frame just outside the ramp must match the export (the saved frames are then the export's own)
from mathutils import Matrix as _Mx, Quaternion as _Qt  # noqa: E402


def pose_from(bases):
    L.assign(arm, None)
    for pb in arm.pose.bones:
        v = bases.get(pb.name)
        pb.matrix_basis = _Mx.LocRotScale(Vector(v[0:3]), _Qt(v[3:7]), Vector(v[7:10])) if v else _Mx()
    bpy.context.view_layer.update()
    return L.mesh_points(mesh)


def exported_at(name, t):
    L.assign(arm, acts[name])
    sc.frame_set(int(round(acts[name].frame_range[0])) + t)
    return L.mesh_points(mesh)


JOIN_MESH, JOIN_WHY = {}, None
_pj = None
if not os.path.exists(PREJOIN):
    JOIN_WHY = "no file of the frames as solved before the joins' ramps (%s)" % C.rel(PREJOIN)
else:
    _pj = C.read_json(PREJOIN)
    _sha = sha256_of(PREJOIN)
for name in ORDER:
    kind_ = KIND_OF.get(name, "")
    if not kind_ or kind_.startswith("loop") or JOIN_WHY:
        continue
    jj = res["clips"][name].get("join") or {}
    rec = (_pj or {}).get("joins", {}).get(name)
    if rec is None:
        JOIN_MESH[name] = dict(why="not in %s" % C.rel(PREJOIN))
        continue
    if jj.get("prejoin_sha256") != _sha:
        JOIN_MESH[name] = dict(why="%s is not the file this clip's fit wrote (its hash differs)" % C.rel(PREJOIN))
        continue
    rows = []
    for t in rec["ramp"]:
        d = np.linalg.norm(pose_from(rec["bases"][str(t)]) - exported_at(name, t), axis=1)
        i = int(np.argmax(d))
        rows.append((t, round(1000 * float(d[i]), 2), str(PART[i])))
    selft = None
    if rec.get("beyond") is not None:
        selft = round(1000 * float(np.linalg.norm(pose_from(rec["bases"][str(rec["beyond"])]) -
                                                  exported_at(name, rec["beyond"]), axis=1).max()), 3)
    w_ = max(rows, key=lambda r: r[1]) if rows else (None, 0.0, None)
    JOIN_MESH[name] = dict(loop=rec.get("loop"), at=rec.get("at"), join_frame=rec.get("frame"),
                           ramp_frames=len(rec["ramp"]), correction_mm=w_[1], frame=w_[0], part=w_[2],
                           frames_over_tenth=sum(1 for r in rows if r[1] > 0.1 * max(w_[1], 1e-9)),
                           self_test_mm=selft, beyond_frame=rec.get("beyond"), per_frame=rows)
    keep("join_correction_mm", w_[1], name, w_[0], dict(part=w_[2]))
res["join_corrections"] = dict(file=C.rel(PREJOIN), why=JOIN_WHY, joins=JOIN_MESH)
log("joins measured on the mesh", JOIN_WHY or {k: (v.get("correction_mm"), v.get("frame"), v.get("ramp_frames"),
                                                    v.get("self_test_mm"), v.get("why")) for k, v in JOIN_MESH.items()})
for cr in res["clips"].values():
    cr.pop("ends", None)
res["worst"] = W
res["empty_held_windows"] = EMPTY

# ------------------------------------------------------------------------------------------------ verdict
fails = list(join_fail)
if REF_WHY:
    fails.append("the capture's head reference can't be tied to the run: %s" % REF_WHY)
if JOIN_WHY:
    fails.append("the joins can't be measured on the mesh: %s" % JOIN_WHY)
bo = res["bones"]
if bo["missing"] or bo["extra"] or bo["parent_changed"] or bo["rest_max_move_mm"] > 0.01:
    fails.append("bones changed")
if EMPTY:
    fails.append("%d planned contacts with an empty held window (%s)" % (len(EMPTY), ", ".join(
        "%s %s %s f%d-%d" % (e["clip"], e["contact"], e["kind"], e["frames"][0], e["frames"][1]) for e in EMPTY[:6])))
for name, cr in res["clips"].items():
    deep = [(v["mm"], k, v["frame"]) for k, v in cr["inside"].items() if v["mm"] > 1000 * SU.INTO]
    if deep:
        fails.append("%s: skin more than 2 mm inside (%s)" % (name, ", ".join("%s %.1f mm f%d" % (k, mm, f)
                                                                          for mm, k, f in sorted(deep, reverse=True)[:4])))
    for rk in ("R1", "R2", "R3", "R4"):
        if cr["rules"][rk]:
            fr = cr["rules"][rk][0]
            fails.append("%s: %s %d (first f%s)" % (name, rk, len(cr["rules"][rk]), fr if isinstance(fr, int) else fr["frame"]))
    bad = {k: {t: len(v) for t, v in g["failing"].items() if v} for k, g in cr["grips"].items()}
    bad = {k: v for k, v in bad.items() if v}
    if bad:
        fails.append("%s: %d grips fail a test on held frames (%s)" % (name, len(bad), "; ".join(
            "%s %s" % (k, ", ".join("%s %d" % tv for tv in v.items())) for k, v in list(bad.items())[:5])))
    if cr["wrist_past_limit"]:
        w = max(cr["wrist_past_limit"], key=lambda r: r["deg"] - r["limit"])
        fails.append("%s: wrists past their limits on %d frames (worst %s %s %.1f deg, limit %g, f%d)" % (
            name, len(set((r["frame"], r["hand"]) for r in cr["wrist_past_limit"])), w["hand"], w["angle"], w["deg"],
            w["limit"], w["frame"]))
    if cr["face"]["under_fail"]:
        f = min(cr["face"]["under_fail"], key=lambda r: r["mm"])
        fails.append("%s: the face or hair under 2 cm from a rung or a hand on %d frames (closest %.1f mm, %s, f%d)" % (
            name, len(set(r["frame"] for r in cr["face"]["under_fail"])), f["mm"], f["what"], f["frame"]))
    moved = [(k, v) for k, v in cr["planted"].items() if v["mm"] > 1000 * SU.SLIDE]
    feet = [(k, v) for k, v in moved if "_foot" in k]
    if feet:
        k, v = max(feet, key=lambda kv: kv[1]["mm"])
        fails.append("%s: %d standing feet slide or lift more than 2 mm (worst %s %.1f mm f%d)" % (
            name, len(feet), k, v["mm"], v["frame"]))
    if cr["misses"]:
        m_ = max(cr["misses"], key=lambda r: r["mm"])
        fails.append("%s: a hand misses its target by more than 2 mm on %d held frames (worst %s %.1f mm f%d)" % (
            name, len(cr["misses"]), m_["hand"], m_["mm"], m_["frame"]))
    if cr.get("seam_mm", 0) > SEAM_OK:
        fails.append("%s: seam jump %.1f mm" % (name, cr["seam_mm"]))
    # round 7: the head's two lines, the shoulders' extension, the roof stances, the joins
    hd = cr["head_tilt_deg"]
    if hd["frames_over_30"]:
        fails.append("%s: the head more than %g deg back past rest on %d frames (most %.1f, f%d)" % (
            name, HEAD_REST_MAX, len(hd["frames_over_30"]), hd["max"], hd["frame"]))
    if not hd["measured"]:
        fails.append("%s: the head's line against the capture's own is not tested (%s)" % (name, hd["capture_from"]))
    elif hd["frames_over_capture_max"]:
        fails.append("%s: the head more than %g deg from the capture's own (clamped to %g) on %d frames (most %.1f "
                     "further back f%s, %.1f further forward f%s)" % (
                         name, HEAD_CAP_MAX, HEAD_REST_MAX, len(hd["frames_over_capture_max"]), hd["over_capture_max"],
                         hd["over_capture_frame"], -hd["under_capture_most"], hd["under_capture_frame"]))
    if cr["shoulder_past"]:
        w_ = max(cr["shoulder_past"], key=lambda r: r["deg"])
        fails.append("%s: a shoulder past its extension (the upper arm more than %g deg behind the trunk, at any elbow "
                     "height) on %d frames (worst %s %.1f deg, f%d)" % (
                         name, L.SHOULDER_EXT_MAX, len(set((r["frame"], r["arm"]) for r in cr["shoulder_past"])),
                         w_["arm"], w_["deg"], w_["frame"]))
    badst = [(k, st_) for k, st_ in cr["stands"].items() if any(st_["failing"].values())]
    if badst:
        fails.append("%s: %d rung stances fail the boot test (%s)" % (name, len(badst), "; ".join(
            "%s rung %s f%d-%d %s" % (st_["foot"], st_["rung"], st_["frames"][0], st_["frames"][1],
                                      ", ".join("%s %d" % (tst, len(v)) for tst, v in st_["failing"].items() if v))
            for _, st_ in badst[:5])))
    short = [(k, v) for k, v in cr["roof_stances"].items() if v["share_min"] < SU.ROOF_SOLE_SHARE]
    if short:
        k, v = min(short, key=lambda kv: kv[1]["share_min"])
        fails.append("%s: %d roof stances less than two thirds on the roof (worst %s %.2f of the sole, f%d)" % (
            name, len(short), k, v["share_min"], v["frame"]))
    lw = [sw_ for sw_ in cr.get("swings", []) if sw_["long_way"]]
    if lw:
        w_ = max(lw, key=lambda sw_: sw_["detour_deg"])
        fails.append("%s: %d swings turn the long way round (worst %s f%d-%d: a %.0f deg detour on a %.0f deg turn)" % (
            name, len(lw), w_["limb"], w_["frames"][0], w_["frames"][1], w_["detour_deg"], w_["turn_direct_deg"]))
    kind_ = KIND_OF.get(name, "")
    if kind_ and not kind_.startswith("loop") and not JOIN_WHY:
        jm = JOIN_MESH.get(name) or dict(why="not measured")
        if jm.get("why"):
            fails.append("%s: its join's correction can't be measured on the mesh (%s)" % (name, jm["why"]))
        else:
            if jm["self_test_mm"] is None or jm["self_test_mm"] > JOIN_SELF_MM:
                fails.append("%s: the saved frames before its join's ramp don't give the exported pose outside the ramp "
                             "(%s mm at f%s), so its correction can't be trusted" % (name, jm["self_test_mm"],
                                                                                   jm["beyond_frame"]))
            if jm["correction_mm"] > JOIN_MOVE_MAX:
                fails.append("%s: its join with %s corrects the mesh by %.1f mm (over %g; f%s, %s)" % (
                    name, jm["loop"], jm["correction_mm"], JOIN_MOVE_MAX, jm["frame"], jm["part"]))
            if jm["ramp_frames"] < JOIN_FRAMES_MIN:
                fails.append("%s: its join's correction is squeezed into %d frames (under %d)" % (
                    name, jm["ramp_frames"], JOIN_FRAMES_MIN))
    if kind_ in ("start_top", "end_top"):
        tp_ = cr.get("three_points") or {}
        if tp_.get("window") is None:
            fails.append("%s: the three points of contact can't be tested (%s)" % (name, tp_.get("why")))
        elif tp_["broken"]:
            fails.append("%s: the three points of contact break on %d frames of their window f%d-%d (first f%d; %s)" % (
                name, len(tp_["broken"]), tp_["window"][0], tp_["window"][1], tp_["broken"][0], "; ".join(
                    "%s free f%d-%d with %s" % (m["limb"], m["frames"][0], m["frames"][1], m["held_throughout"])
                    for m in tp_["moves"] if m["fewest_holding"] < 3)[:300]))
        tl_ = cr["trunk_lean_deg"]
        if tl_["frames_over_line"]:
            fails.append("%s: the trunk leans more than %g deg from the vertical on %d frames (most %.1f, f%d)" % (
                name, LEAN_MAX, len(tl_["frames_over_line"]), tl_["max"], tl_["frame"]))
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
      "Measured on `%s` and `%s` by `tools/anim/climb_check.py` (round 5), on Blender's own deformed mesh, with the "
      "measures the fit verifies itself with (`tools/anim/supports.py`). Millimetres and degrees; frames from 0 in "
      "each clip. Rungs %d mm round, %.1f mm apart, %d of them; roof top %.3f m; coping edge %.3f m behind the rung "
      "axis. Centre of mass: %s (closure %.2f mm)." % (
          C.rel(CLIPS), C.rel(TRELLIS), 2000 * r_, 1000 * s_, sp["rungs"], ROOF, EDGE, res["mass"]["method"],
          res["mass"]["closure_mm"]), "",
      "Bones: %(count)d (input %(input_count)d); missing %(missing)s; extra %(extra)s; parents changed %(parent_changed)s; "
      "rest pose moved at most %(rest_max_move_mm).3f mm / %(rest_max_turn_deg).3f deg." % res["bones"], "",
      "Supports: a patch counts skin from %.0f mm under its face to %.0f mm over it; minimum patch sizes (mm) %s (%s). "
      "Grip reference enclosure (the file's own hand_grip on the README's bar, grip_probe.py): %s; a held grip needs "
      "%.1f of it. Sole set against the boot skin that touches the floor at rest: %s." % (
          1000 * SU.BAND_IN, 1000 * SU.BAND_OUT, res["supports_setup"]["min_patch_mm"],
          "; ".join("%s: %s" % kv for kv in BODY.min_size_why.items()), REF_ENC, SU.ENC_SHARE,
          {x: v.get("share") for x, v in (CH.get("sole_cover") or {}).items()}), "",
      "**Verdict: %s**" % ("pass" if res["passed"] else "FAIL"), ""] + ["- " + f for f in res["fails"]] + [
      "", "## Worst of each measure", "", "| Measure | Worst | Clip | Frame | Where |", "|---|---|---|---|---|"]
for k in sorted(W):
    v = W[k]
    md.append("| %s | %s | %s | %s | %s |" % (k, v["value"], v["clip"], v["frame"],
                                            ", ".join("%s %s" % (a, b) for a, b in v.items() if a not in ("value", "clip", "frame"))))
md += ["", "## (b) Held: the rules on every frame", "", "| Clip | R1 unsupported | R2 claimed but not held | "
       "R3 let go unsupported (windows tested) | R4 off balance |", "|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    rr = cr["rules"]
    md.append("| %s | %d %s | %d | %d (%d) | %d |" % (
        name, len(rr["R1"]), C.runs([t in set(rr["R1"]) for t in range(cr["frames"])])[:4] if rr["R1"] else "",
        len(rr["R2"]), len(rr["R3"]), cr["r3_tested"], len(rr["R4"])))
md += ["", "### Support timelines (frame ranges each support is held and passes its measure; what holds the child)", ""]
for name, cr in res["clips"].items():
    md.append("- **%s** (%d frames): held by %s" % (name, cr["frames"], ", ".join("f%d-%d %s" % tuple(r) for r in cr["held_by"])))
    for lab, rs in sorted(cr["timeline"].items()):
        md.append("  - %s: %s" % (lab, ", ".join("f%d-%d" % tuple(r) for r in rs)))
md += ["", "### R2 misses (first 12 per clip) and R3", ""]
for name, cr in res["clips"].items():
    for r in cr["rules"]["R2"][:12]:
        md.append("- %s f%d %s %s%s: %s" % (name, r["frame"], r["support"], r["kind"], (" %s" % r["rung"]) if r["rung"] else "",
                                          ", ".join("%s %s" % (k, v) for k, v in r.items()
                                                    if k not in ("frame", "support", "kind", "rung"))))
    for r in cr["rules"]["R3"]:
        md.append("- %s R3: %s %s let go at f%d, tested on %s f%d" % (name, r["support"], r["kind"], r["frame"], *r["tested"]))
    for r in cr["r3_untested"]:
        md.append("- %s R3 not tested: %s %s ends at f%d (%s)" % (name, r["support"], r["kind"], r["frame"], r["why"]))
md += ["", "### Three supports or more (for information): ladder frames with at least three limbs holding", ""]
md += ["- %s: %d of %d ladder frames" % (name, cr["three_point"]["frames"], cr["three_point"]["ladder_frames"])
       for name, cr in res["clips"].items()]
md += ["", "### Grips (the six tests on every held frame; round 7 the forearm at least %g deg from the bar; round 8 the "
       "wrist inside its limits, each grip's worst wrist given)" % SU.FOREARM_MIN_DEG, "",
       "| Clip | Grip | Held | Enclosure lowest / mean (needs) | Seat mm / deg, most | Skin in mm, most | Forearm to the "
       "bar, smallest deg | Worst wrist (deg / limit, frame) | Frames failing |", "|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for k, g in cr["grips"].items():
        ww = g.get("wrist_worst") or {}
        md.append("| %s | %s | %d-%d | %.3f / %.3f (%.3f) | %.2f / %.2f | %.2f | %.1f | %s %s / %s (f%s) | %s |" % (
            name, k, g["held"][0], g["held"][1], g["enclosure_min"], g["enclosure_mean"], g["needs"], g["seat_mm_max"],
            g["seat_deg_max"], g["skin_in_mm_max"], g["forearm_deg_min"], ww.get("angle"), ww.get("deg"),
            ww.get("limit"), ww.get("frame"),
            ", ".join("%s %d" % (t, len(v)) for t, v in g["failing"].items() if v) or "-"))
md += ["", "### Planted supports: how far each moved while it held (mm; 2 at most)", ""]
for name, cr in res["clips"].items():
    if cr["planted"]:
        md.append("- %s: %s" % (name, ", ".join("%s %.2f (f%d)" % (k, v["mm"], v["frame"]) for k, v in cr["planted"].items())))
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
for name, cr in res["clips"].items():
    if cr["key_poses"]:
        md.append("- %s key poses: %s" % (name, "; ".join("f%d %s" % (k["frame"], k["name"]) for k in cr["key_poses"])))
md += ["", "## (d) Grips as they take hold, and the face", "", "| Clip | Hand | Rung | Frame | Over shoulder m | Over eyes m | "
       "Reach | Hips from rungs m | Shoulder from rungs m | Elbow out m |", "|---|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for g in cr["arms"]:
        md.append("| %s | %s | %s | %d | %.3f | %.3f | %.3f | %.3f | %.3f | %.3f |" % (
            name, g["hand"], g["rung"], g["frame"], g["over_shoulder_m"], g["over_eyes_m"], g["reach"], g["hips_from_rungs_m"],
            g["shoulder_from_rungs_m"], g["elbow_out_m"]))
md += ["", "| Clip | Face and hair to a rung, closest mm (frame, rung) | to a rail (frame, rail) | to a hand, closest mm "
       "(frame, hand) | Frames under 40 mm (under 20 mm) | Head tilt back, most deg (frame; frames over 30) | Boots "
       "apart, closest mm (frame) |", "|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    fc = cr["face"]
    ht = cr["head_tilt_deg"]
    md.append("| %s | %.1f (f%s, %s) | %.1f (f%s, %s) | %.1f (f%s, %s) | %d (%d) | %.1f (f%d; %d) | %.1f (f%d) |" % (
        name, fc["rung_mm"], fc["rung_frame"], fc["rung"], fc["rail_mm"], fc["rail_frame"], fc["rail"],
        fc["hand_mm"], fc["hand_frame"], fc["hand"],
        len(set(f["frame"] for f in fc["under_aim"])), len(set(f["frame"] for f in fc["under_fail"])),
        ht["max"], ht["frame"], len(ht["frames_over_30"]), cr["boots_closest_mm"]["mm"], cr["boots_closest_mm"]["frame"]))
md += ["", "### The head against the capture's own and the shoulders (round 8)", "",
       "Lines: the head at most %g deg back past rest, and within %g deg of the capture's own clamped to %g, either way "
       "(aim %g); the shoulders at most %g deg of extension at any elbow height. The capture's own is read from the "
       "run's retargeted file: %s." % (
           HEAD_REST_MAX, HEAD_CAP_MAX, HEAD_REST_MAX, HEAD_CAP_AIM, L.SHOULDER_EXT_MAX,
           ("`%s`, sha256 %s..." % (REF["file"], REF["sha256"][:12])) if REF and not REF_WHY else "NOT TIED: %s" % REF_WHY),
       "", "| Clip | Head back, most / min / mean | Against the capture's: most back (frame) / most forward (frame) / mean "
       "| Frames over the aim (over the line) | The capture's own past 30 | Measured from | Shoulder extension, most L / R |",
       "|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    hd = cr["head_tilt_deg"]
    md.append("| %s | %.1f / %.1f / %.1f | %s (f%s) / %s (f%s) / %s | %d (%d) | %d | %s | %.1f (f%s) / %.1f (f%s) |" % (
        name, hd["max"], hd["min"], hd["mean"], hd["over_capture_max"], hd["over_capture_frame"],
        hd["under_capture_most"], hd["under_capture_frame"], hd["over_capture_mean"],
        len(hd["frames_over_capture_aim"]), len(hd["frames_over_capture_max"]), len(hd["capture_past_30"]),
        hd["capture_from"], cr["shoulder_ext_deg"]["L"]["deg"], cr["shoulder_ext_deg"]["L"]["frame"],
        cr["shoulder_ext_deg"]["R"]["deg"], cr["shoulder_ext_deg"]["R"]["frame"]))
md += ["", "Skin's closest distance to each rail (mm; negative: inside), per clip: " + "; ".join(
    "%s %s" % (name, ", ".join("%s %.1f (f%d, %s)" % (k, v["mm"], v["frame"], v["part"]) for k, v in cr["rail_clear"].items()))
    for name, cr in res["clips"].items())]
for name, cr in res["clips"].items():
    rh = cr.get("rail_holds")
    if rh:
        md += ["", "### %s: the hands' planned holds by the rails (bar, height over the roof's top, frames, held "
               "frames, reach at the held window's ends, the planner's forearm angle; reach limits %s)" % (
                   name, rh["reach_limits"]), ""]
        md += ["- %s hand on %s: %.3f m, f%d-%d, held f%d-%d, reach %.3f .. %.3f%s" % (
            h["hand"], h.get("bar", "rail"), h["height_above_roof_m"], h["frames"][0], h["frames"][1], h["held"][0],
            h["held"][1], h["reach_at_ends"][0], h["reach_at_ends"][1],
            ", forearm %s deg" % h["forearm_deg"] if h.get("forearm_deg") is not None else "") for h in rh["holds"]]
        md += ["- the holds end: %s; the rung holds next to them: %s" % (rh["ends"], rh["rung_holds"])]
        md += ["- note: " + s for s in rh.get("notes", [])]
md += ["", "### Swings (round 7): each hand and foot between two contacts: frames, path / straight line (m), turn "
       "travelled / direct (deg), the detour (deg), fastest turn in one frame; the short way: a detour of at most %g; "
       "the long way round (a detour over 180) fails. The swings that are not the short way are listed" %
       SWING_TURN_SLACK, ""]
for name, cr in res["clips"].items():
    sw = cr.get("swings", [])
    if not sw:
        continue
    nl = sum(1 for sw_ in sw if not sw_["short_way"])
    md.append("- %s: %d swings, %d not the short way; longest path over straight %.2f; largest detour %.0f deg; "
              "fastest %.0f deg/frame" % (name, len(sw), nl, max(sw_["path_m"] / max(1e-3, sw_["straight_m"]) for sw_ in sw),
                                          max(sw_["detour_deg"] for sw_ in sw),
                                          max(sw_["fastest_deg_per_frame"] for sw_ in sw)))
    md += ["  - %s f%d-%d %s -> %s: %.3f / %.3f m, %.0f / %.0f deg, detour %.0f, %.0f deg/frame%s" % (
        sw_["limb"], sw_["frames"][0], sw_["frames"][1], sw_["from_"], sw_["to"], sw_["path_m"], sw_["straight_m"],
        sw_["turn_travelled_deg"], sw_["turn_direct_deg"], sw_["detour_deg"], sw_["fastest_deg_per_frame"],
        " (LONG WAY)" if sw_["long_way"] else "") for sw_ in sw if not sw_["short_way"]]
md += ["", "### Every stance on its surface from its first held frame", ""]
for name, cr in res["clips"].items():
    bad = [s for s in cr["stance_first"] if not s["holds"]]
    md.append("- %s: %d stances, %s" % (name, len(cr["stance_first"]), "all on their surface on their first frame"
                                        if not bad else "not on it: " + "; ".join("%s f%d %s" % (
                                            s["contact"], s["frame"], {k: v for k, v in s.items() if k.endswith("_mm")})
                                            for s in bad)))
for name, cr in res["clips"].items():
    if cr["face"]["under_aim"]:
        md.append("- %s, under 40 mm: %s" % (name, ", ".join("f%d %s %.1f" % (f["frame"], f["what"], f["mm"])
                                                            for f in cr["face"]["under_aim"][:40])))
md += ["", "## (e) Wrists (turn from the neutral, + pronation; extension, flexion, side bend from rest)", "",
       "Aims: turn %(turn)g, extension %(extension)g, flexion %(flexion)g, ulnar %(ulnar)g, radial %(radial)g." % AIM +
       " Limits (fail): turn %(turn)g, extension %(extension)g, flexion %(flexion)g, ulnar %(ulnar)g, radial %(radial)g." % LIMIT +
       " A palm on the roof: extension aim %g, limit %g." % (AIM_PRESS, LIMIT_PRESS), "",
       "| Clip | Hand | Turn | Extension | Flexion | Ulnar | Radial | Off the hinge's plane | Frames over an aim | "
       "Frames past a limit |", "|---|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for x in RIG.SIDES:
        w = cr["wrist"][x]
        md.append("| %s | %s | %s | %s | %s | %s | %s | %.1f (f%s) | %d | %d |" % (
            name, x, *["%.1f (f%s)" % (w[k]["deg"], w[k]["frame"]) for k in ("turn", "extension", "flexion", "ulnar", "radial")],
            cr["off_hinge_deg"][x]["deg"], cr["off_hinge_deg"][x]["frame"],
            len(cr["wrist_over_aim"][x]["frames"]), len(set(r["frame"] for r in cr["wrist_past_limit"] if r["hand"] == x))))
for name, cr in res["clips"].items():
    for x in RIG.SIDES:
        if cr["wrist_over_aim"][x]["first"]:
            md.append("- %s %s over an aim: %s" % (name, x, ", ".join("f%d %s %.1f" % r for r in cr["wrist_over_aim"][x]["first"])))
md += ["", "## (g) Feet on rungs (where the rung sits along the boot, heel 0 to toe 1; sole pitch, toes up +)", "",
       "Round 8's boot test on the sole: touching (closest skin %.0f mm in to %.0f mm out), on the ball (%.2f-%.2f), square "
       "(turned at most %g deg), level across (roll at most %g deg, read from the sole's lowest skin in slices across the "
       "boot). Frames failing each test are listed when any do." % (
           1000 * SU.INTO, 1000 * SU.NEAR, SU.BONE_FRAC[0], SU.BONE_FRAC[1], SU.FOOT_SQUARE_DEG, SU.FOOT_ROLL_DEG), "",
       "| Clip | Foot | Rung | Frames | Landing: place, pitch | Stance: place, pitch | Gap mm | Turned deg | Roll deg | "
       "Moved mm | First frame holds | Failing |", "|---|---|---|---|---|---|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for st in cr["stands"].values():
        md.append("| %s | %s | %d | %d-%d | %.2f, %.1f | %.2f-%.2f, %.1f..%.1f | %.2f..%.2f | %.1f..%.1f | %s | %.2f | %s | "
                  "%s |" % (
                      name, st["foot"], st["rung"], st["frames"][0], st["frames"][1], st["landing_frac"],
                      st["landing_pitch_deg"], st["frac"][0], st["frac"][1], st["pitch_deg"][0], st["pitch_deg"][1],
                      st["gap_mm"][0], st["gap_mm"][1], st["yaw_deg"][0], st["yaw_deg"][1],
                      ("%.1f..%.1f" % tuple(st["roll_deg"])) if st["roll_deg"] else "unread", st["moved_mm"],
                      "yes" if st["first_holds"] else "NO",
                      ", ".join("%s %d" % (k, len(v)) for k, v in st["failing"].items() if v) or "-"))
md += ["", "Roof stances (round 8: at least %.2f of the in-band sole on the roof's top): " % SU.ROOF_SOLE_SHARE + ("; ".join(
    "%s %s %.2f (f%s)" % (name, k, v["share_min"], v["frame"]) for name, cr in res["clips"].items()
    for k, v in cr["roof_stances"].items()) or "none")]
md += ["", "## (f) Joins: each transition's correction into its loop, measured on the mesh (round 8: the largest vertex "
       "distance between the fit's frames as solved before the join's ramp and the exported ones, over the whole "
       "ramp; fails over %g mm or under %d frames; the saved frames checked against the export just outside the "
       "ramp)" % (JOIN_MOVE_MAX, JOIN_FRAMES_MIN), "", "From `%s`%s." % (C.rel(PREJOIN), (": " + JOIN_WHY) if JOIN_WHY else ""),
       ""]
for name, jm in JOIN_MESH.items():
    if jm.get("why"):
        md.append("- %s: not measured (%s)" % (name, jm["why"]))
    else:
        md.append("- %s (with %s, at its %s): %.2f mm at f%s (%s), ramp %d frames (%d over a tenth of the most), the "
                  "saved frames %.3f mm off the export at f%s; the fit's own record %s" % (
                      name, jm["loop"], jm["at"], jm["correction_mm"], jm["frame"], jm["part"], jm["ramp_frames"],
                      jm["frames_over_tenth"], jm["self_test_mm"] or 0.0, jm["beyond_frame"],
                      {k: v for k, v in (res["clips"][name].get("join") or {}).items() if k != "prejoin_sha256"}))
md += ["", "## (c) The top clips: three points of contact and the trunk's lean (round 8)", ""]
for name, cr in res["clips"].items():
    tp_ = cr.get("three_points")
    if tp_ is None:
        continue
    tl_ = cr["trunk_lean_deg"]
    md.append("- **%s**: window %s (%s); frames breaking it: %s. Trunk lean most %.1f deg (f%d), frames over %g: %s, over "
              "%g: %s" % (name, tp_["window"], tp_["why"], C.runs([t in set(tp_["broken"]) for t in range(cr["frames"])])
                         or "none", tl_["max"], tl_["frame"], LEAN_AIM, C.runs([t in set(tl_["frames_over_aim"])
                                                                                for t in range(cr["frames"])]) or "none",
                         LEAN_MAX, len(tl_["frames_over_line"])))
    md += ["  - %s free f%d-%d, held throughout by %s%s" % (m["limb"], m["frames"][0], m["frames"][1],
                                                            ", ".join(m["held_throughout"]) or "nothing",
                                                            "" if m["fewest_holding"] >= 3 else " (BREAKS IT)")
           for m in tp_["moves"]]
    md.append("  - trunk lean per frame (deg): %s" % " ".join("%.0f" % v for v in tl_["per_frame"]))
md += ["", "## Inside the trellis (deepest per body part and kind of solid, mm; loops at every place)", "",
       "| Clip | Part and solid | Deepest | Frame | Solid | Place |", "|---|---|---|---|---|---|"]
for name, cr in res["clips"].items():
    for kk, v in sorted(cr["inside"].items(), key=lambda kv: -kv[1]["mm"]):
        if v["mm"] > -2.0:
            md.append("| %s | %s | %.2f | %d | %s | %d |" % (name, kk, v["mm"], v["frame"], v["solid"], v["place"]))
md += ["", "## IK (the fit's own misses from the clip's extras; on held frames they fail over 2 mm)", ""]
for name, cr in res["clips"].items():
    md.append("- %s: " % name + "; ".join("%s %.1f mm (f%s, %d frames over 1 mm)" % (
        k, v["fit_max_miss_mm"], v["frame"], v["frames_over_1mm"]) for k, v in cr["ik"].items()) +
        ("; held-frame misses over 2 mm: %d" % len(cr["misses"]) if cr["misses"] else ""))
md += ["", "## Empty held windows", ""] + (["- %s %s %s frames %s held %s" % (e["clip"], e["contact"], e["kind"], e["frames"], e["held"])
                                            for e in EMPTY] or ["- none"])
md += ["", "## Seams and joins (largest vertex jump, mm)", ""]
md += ["- %s seam: %s" % (k, v["seam_mm"]) for k, v in res["clips"].items() if "seam_mm" in v]
md += ["- %s: %s" % (k, v) for k, v in joins.items()] + ["- " + f for f in join_fail]
with open(OUTP + ".md", "w") as f:
    f.write("\n".join(md) + "\n")
log("worst", {k: (v["value"], v["clip"], v["frame"]) for k, v in W.items()})
log.done()
if fails:
    sys.exit(1)
