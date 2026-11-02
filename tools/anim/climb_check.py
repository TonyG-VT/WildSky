"""Step 5: measure the climb on the exported files, frame by frame. Anyone can rerun it.

Reads local/out/skywright-climb.glb (the six clips), local/out/test-trellis.glb (its numbers are in the trellis
node's extras) and, for the contact timing, each clip's contacts_json extra (or local/out/climb-fit.json).
Checks:
  bones      82 joints, the same names, parents and rest transforms as the input skywright.glb, sockets included
  grip       while a hand grips: PalmSocket's distance to the rung's axis, and how far hand_grip's bar line (in the
             socket's axes) is off the rung's axis; the fingers' skin against the rung: the deepest it goes in, and
             for each finger the nearest its last two segments come (a finger farther than 2 mm has not closed)
  press      while a palm presses on the roof: PalmSocket's height over the roof top
  stand      while a foot stands on a rung: the boot's nearest skin to the rung (above 0: floating, below: in it),
             and how far the contact slides along the rung and round it (rocking on the rung moves the contact
             round it a little; sliding moves it more); on the roof or the ground: the lowest boot point over the
             surface and the foot's slide
  inside     the deepest any skin vertex goes into a rung, a rail, the wall, the roof edge (the roof slab) or the
             ground, in every frame, with climb_up and climb_down at each of their 5 places on the trellis
  landing    the two step-off clips' last 15 frames: each foot's lowest point over the roof or the ground
  seam       the loops: the last frame against the first moved by the rise (positions and local rotations)
Writes local/out/climb-check.json and local/out/climb-check.md (with --tag, climb-check-TAG.*, too).
Run: Blender -b --python-exit-code 1 --python tools/anim/climb_check.py -- [--tag r1]
"""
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

A = C.args()
TAG = A[A.index("--tag") + 1] if "--tag" in A else ""
log = C.Log("climb_check" + ("_" + TAG if TAG else ""))
T0 = time.time()
ORDER = ["climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down", "climb_off_bottom"]
FING = ("Thumb", "Index", "Mid", "Ring", "Pinky")

if os.path.exists(C.out("grip_fit.json")) and TAG != "r1":
    # the bar line hand_grip really closes on, measured on the character file by grip_probe.py (round 2 uses it)
    GF = json.load(open(C.out("grip_fit.json")))
    for x in "LR":
        L.GRIP_BAR[x] = (Vector(GF[x]["centre"]), Vector(GF[x]["dir"]).normalized())
C.empty_scene(30)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=C.out("test-trellis.glb"))
tro = [o for o in bpy.data.objects if o not in before]
sp = None
for o in tro:
    if "trellis_spec" in o.keys():
        sp = json.loads(o["trellis_spec"])
if sp is None:
    sp = L.load_spec()
log("trellis spec from", "test-trellis.glb" if any("trellis_spec" in o.keys() for o in tro) else "trellis.json", sp)
for o in tro:
    bpy.data.objects.remove(o, do_unlink=True)

# the input file's skeleton, for the bone check
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=C.SKYWRIGHT_GLB)
new = [o for o in bpy.data.objects if o not in before]
a0 = next(o for o in new if o.type == "ARMATURE")
ref_bones = {b.name: ((b.parent.name if b.parent else None), (a0.matrix_world @ b.matrix_local)) for b in a0.data.bones}
for o in new:
    bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

before = set(bpy.data.objects)
acts_before = set(bpy.data.actions)
bpy.ops.import_scene.gltf(filepath=C.out("skywright-climb.glb"))
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE")
mesh = next(o for o in new if o.type == "MESH" and len(o.vertex_groups))
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
log("clips in the file", sorted(acts))
res = dict(tag=TAG, file=C.out("skywright-climb.glb"), spec=sp, clips={}, worst={})

# ------------------------------------------------------------------------------------------------ bones
bones_out = {b.name: ((b.parent.name if b.parent else None), (arm.matrix_world @ b.matrix_local)) for b in arm.data.bones}
missing = sorted(set(ref_bones) - set(bones_out))
extra = sorted(set(bones_out) - set(ref_bones))
par_diff = sorted(n for n in ref_bones if n in bones_out and ref_bones[n][0] != bones_out[n][0])
rest_mm = max(((ref_bones[n][1].translation - bones_out[n][1].translation).length for n in ref_bones if n in bones_out),
              default=0) * 1000
rest_deg = max((math.degrees(ref_bones[n][1].to_quaternion().rotation_difference(bones_out[n][1].to_quaternion()).angle)
                for n in ref_bones if n in bones_out), default=0)
res["bones"] = dict(count=len(bones_out), input_count=len(ref_bones), missing=missing, extra=extra, parent_changed=par_diff,
                    sockets=[n for n in bones_out if "Socket" in n], rest_max_move_mm=round(rest_mm, 3),
                    rest_max_turn_deg=round(rest_deg, 3))
log("bones", res["bones"])

# ------------------------------------------------------------------------------------------------ geometry
s, r = sp["spacing"], sp["rung_r"]
RX = sp["rung_x"]
P0 = L.mesh_points(mesh)
mainb = L.vertex_bones(mesh)
masks = {}
for x in "LR":
    masks[x + "_fingers"] = np.isin(mainb, L.FINGER_BONES[x])
    for f in FING:
        masks[x + "_" + f] = np.isin(mainb, ["%s_%s%d" % (x, f, k) for k in (2, 3)])
    masks[x + "_boot"] = np.isin(mainb, [x + "_Foot", x + "_ToeBase"])
    masks[x + "_handall"] = np.isin(mainb, L.FINGER_BONES[x] + [x + "_Hand"])


def rung_depth(P, k, dz=0.0):
    """Signed distance of points to rung k's surface (negative inside), with the rung's span in y."""
    zc = L.rung_z(sp, k) + dz
    d = np.sqrt((P[:, 0] - RX) ** 2 + (P[:, 2] - zc) ** 2) - r
    d[np.abs(P[:, 1]) > sp["rail_y"]] = 1.0
    return d


def obstacles(P, dz=0.0):
    """Deepest point inside each obstacle: (depth m, vertex index) per kind; dz shifts the trellis (repeats)."""
    out = {}
    best = (0.0, -1, 0)
    zc_all = np.array([L.rung_z(sp, k) + dz for k in range(1, sp["rungs"] + 1)])
    inband = np.abs(P[:, 1]) <= sp["rail_y"]
    dxz = (P[:, 0] - RX) ** 2
    for i, zc in enumerate(zc_all):
        near = inband & (np.abs(P[:, 2] - zc) < r)
        if not near.any():
            continue
        d = r - np.sqrt(dxz[near] + (P[near, 2] - zc) ** 2)
        j = int(np.argmax(d))
        if d[j] > best[0]:
            best = (float(d[j]), int(np.nonzero(near)[0][j]), i + 1)
    out["rung"] = best
    best = (0.0, -1)
    for yy in (-sp["rail_y"], sp["rail_y"]):
        d = sp["rail_r"] - np.sqrt((P[:, 0] - RX) ** 2 + (P[:, 1] - yy) ** 2)
        d[(P[:, 2] < 0 + dz * 0) | (P[:, 2] > sp["roof_z"])] = -1
        j = int(np.argmax(d))
        if d[j] > best[0]:
            best = (float(d[j]), j)
    out["rail"] = best
    wall_top = sp["roof_z"] - sp["roof_t"]
    inw = (P[:, 0] > sp["wall_x"]) & (P[:, 2] < wall_top) & (np.abs(P[:, 1]) < sp["half_width"])
    d = np.where(inw, np.minimum(P[:, 0] - sp["wall_x"], wall_top - P[:, 2]), -1)
    j = int(np.argmax(d))
    out["wall"] = (float(max(d[j], 0)), j)
    inr = (P[:, 0] > sp["roof_edge_x"]) & (P[:, 2] < sp["roof_z"]) & (P[:, 2] > sp["roof_z"] - sp["roof_t"]) & \
        (np.abs(P[:, 1]) < sp["half_width"])
    d = np.where(inr, np.minimum.reduce([P[:, 0] - sp["roof_edge_x"], sp["roof_z"] - P[:, 2],
                                         P[:, 2] - (sp["roof_z"] - sp["roof_t"])]), -1)
    j = int(np.argmax(d))
    out["roof_edge"] = (float(max(d[j], 0)), j)
    d = -P[:, 2]
    j = int(np.argmax(d))
    out["ground"] = (float(max(d[j], 0)), j)
    return out


def glb_extras(path):
    """Each animation's extras, read straight from the GLB's JSON chunk (what an engine gets)."""
    import struct
    with open(path, "rb") as f:
        head = f.read(12)
        ln, kind = struct.unpack("<II", f.read(8))
        js = json.loads(f.read(ln))
    return {a.get("name"): a.get("extras", {}) for a in js.get("animations", [])}, \
        sorted(a.get("name") for a in js.get("animations", []))


EXTRAS, ANIMS_IN_FILE = glb_extras(C.out("skywright-climb.glb"))
log("animations in the GLB", ANIMS_IN_FILE)


def contacts_of(name, act):
    ex = EXTRAS.get(name, {})
    if "contacts_json" in ex:
        return json.loads(ex["contacts_json"]), "GLB extras"
    fit = json.load(open(C.out("climb-fit.json")))
    return {k: [dict(kind=c["kind"], frames=[c["a"], c["b"]], rung=c.get("k_t")) for c in v]
            for k, v in fit["clips"][name]["contacts"].items()}, "climb-fit.json"


def meta(act, key, default):
    ex = EXTRAS.get(act.name.split(".")[0], {})
    if key in ex:
        return ex[key]
    fitc = (fit.get("clips", {}) if fit else {}).get(act.name.split(".")[0], {})
    alias = {"loops": "loop", "rise_per_cycle_m": None, "repeats_on_test_trellis": None}
    if key == "rise_per_cycle_m" and "rise_rungs" in fitc:
        return fitc["rise_rungs"] * sp["spacing"]
    if key == "repeats_on_test_trellis" and fitc.get("loop"):
        return 5
    if alias.get(key) and alias[key] in fitc:
        return fitc[alias[key]]
    return default


W = {}


def keep_worst(key, val, clip, frame, extra=None, bigger=True):
    cur = W.get(key)
    if cur is None or (val > cur["value"] if bigger else val < cur["value"]):
        W[key] = dict(value=round(val, 2), clip=clip, frame=frame, **(extra or {}))


fit = json.load(open(C.out("climb-fit.json"))) if os.path.exists(C.out("climb-fit.json")) else {}
for name in ORDER:
    act = acts.get(name)
    if act is None:
        log("MISSING clip", name)
        continue
    L.assign(arm, act)
    f0, f1 = (int(round(v)) for v in act.frame_range)
    n = f1 - f0 + 1
    con, con_src = contacts_of(name, act)
    loops = bool(meta(act, "loops", fit.get("clips", {}).get(name, {}).get("loop", False)))
    rise = float(meta(act, "rise_per_cycle_m", 0.0))
    reps = int(meta(act, "repeats_on_test_trellis", 1)) if loops else 1
    shifts = [0.0]
    if loops:   # authored at the bottom; the game repeats it 2 rungs up each time (climb_down: from the top)
        shifts = [i * abs(rise) for i in range(reps)]
    cr = dict(frames=n, contacts_from=con_src, loops=loops, repeats=reps, grip=[], press=[], stand=[], inside={},
              landing=None)
    stand_track = {}
    anchor = {}
    seam_data = {}
    for t in range(n):
        f = f0 + t
        bpy.context.scene.frame_set(f)
        P = L.mesh_points(mesh)
        pb = arm.pose.bones
        mw = arm.matrix_world
        for key, lst in con.items():
            x, limb = key.split("_")
            for c in lst:
                a, b = c["frames"]
                if not (a <= t <= b):
                    continue
                if limb == "hand":
                    Ms = mw @ pb[x + "_PalmSocket"].matrix
                    R = Ms.to_quaternion().normalized()
                    if c["kind"] == "rung":
                        k = c["rung"]
                        zc = L.rung_z(sp, k)
                        sock = Ms.translation
                        palm_d = math.hypot(sock.x - RX, sock.z - zc)
                        bc, bd = L.GRIP_BAR[x]
                        B = sock + R @ bc
                        bar_err = math.hypot(B.x - RX, B.z - zc)
                        bar_ang = math.degrees((R @ bd).angle(Vector((0, 1, 0)) if x == "R" else Vector((0, -1, 0))))
                        dfing = rung_depth(P[masks[x + "_fingers"]], k)
                        deep = float(-dfing.min())
                        gaps = {}
                        for fn in FING:
                            dd = rung_depth(P[masks[x + "_" + fn]], k)
                            gaps[fn] = float(dd.min())
                        open_f = max(gaps.values())
                        # held: past the fingers' closing and before their opening (3 frames each end; a loop's
                        # contact running through the seam has no end there)
                        held = (t - a >= 3 or (loops and a == 0)) and (b - t >= 3 or (loops and b == n - 1))
                        cr["grip"].append(dict(hand=x, frame=t, rung=k, held=held, palm_axis_mm=1000 * palm_d,
                                               bar_axis_mm=1000 * bar_err, bar_angle_deg=bar_ang,
                                               finger_in_mm=1000 * deep, finger_gap_mm=1000 * open_f,
                                               open_finger=max(gaps, key=gaps.get)))
                        keep_worst("grip_bar_axis_mm", 1000 * bar_err, name, t, dict(hand=x))
                        keep_worst("grip_palm_axis_mm_max", 1000 * palm_d, name, t, dict(hand=x))
                        keep_worst("grip_palm_axis_mm_min", 1000 * palm_d, name, t, dict(hand=x), bigger=False)
                        keep_worst("finger_into_rung_mm", 1000 * deep, name, t, dict(hand=x, held=held))
                        if held:
                            keep_worst("finger_into_rung_held_mm", 1000 * deep, name, t, dict(hand=x))
                            keep_worst("finger_not_closed_held_mm", 1000 * open_f, name, t,
                                       dict(hand=x, finger=max(gaps, key=gaps.get)))
                    else:
                        h = Ms.translation.z - sp["roof_z"]
                        cr["press"].append(dict(hand=x, frame=t, socket_over_roof_mm=1000 * h,
                                                socket_behind_edge_mm=1000 * (Ms.translation.x - sp["roof_edge_x"])))
                        keep_worst("press_socket_off_roof_mm", abs(1000 * h), name, t, dict(hand=x))
                else:
                    Q = P[masks[x + "_boot"]]
                    if c["kind"] == "rung":
                        k = c["rung"]
                        d = rung_depth(Q, k)
                        zc = L.rung_z(sp, k)
                        if (x, a) not in anchor:     # the boot vertex touching the rung when the foot lands
                            anchor[(x, a)] = int(np.argmin(d))
                        q = Q[anchor[(x, a)]]
                        ang = math.atan2(q[0] - RX, q[2] - zc)
                        dist = math.hypot(q[0] - RX, q[2] - zc)
                        stand_track.setdefault((x, a), []).append((t, float(d.min()), q[1], ang, dist, "rung"))
                    else:
                        z_s = sp["roof_z"] if c["kind"] == "roof" else 0.0
                        lo = float(Q[:, 2].min()) - z_s
                        fpos = (mw @ pb[x + "_Foot"].matrix).translation
                        stand_track.setdefault((x, a), []).append((t, lo, fpos.x, fpos.y, c["kind"]))
        for si, dz in enumerate(shifts):    # each repeat: the character dz higher on the same trellis
            ob = obstacles(P + np.array([0.0, 0.0, dz]))
            for kind, v in ob.items():
                depth, vi = v[0], v[1]
                part = mainb[vi] if vi >= 0 else ""
                cur = cr["inside"].get(kind)
                if cur is None or depth * 1000 > cur["mm"]:
                    cr["inside"][kind] = dict(mm=round(depth * 1000, 2), frame=t, part=part, repeat=si)
                keep_worst("inside_" + kind + "_mm", depth * 1000, name, t, dict(part=part, repeat=si))
        if loops and t in (0, n - 1):
            seam_data[t] = {b.name: ((mw @ b.matrix).translation.copy(), b.matrix_basis.to_quaternion().copy())
                            for b in pb}
    # stands
    for (x, a), tr in stand_track.items():
        if len(tr[0]) == 6:
            gaps = [g for _, g, _, _, _, _ in tr]
            y0, a0_, d0 = tr[0][2], tr[0][3], tr[0][4]
            along = max(abs(y - y0) for _, _, y, _, _, _ in tr)
            around = max(abs(an - a0_) for _, _, _, an, _, _ in tr) * (r + 0.001)
            lift = max(abs(dd - d0) for _, _, _, _, dd, _ in tr)
            worst_t = tr[int(np.argmin(gaps))][0]
            cr["stand"].append(dict(foot=x, on="rung", frames=[tr[0][0], tr[-1][0]], gap_mm=[1000 * min(gaps), 1000 * max(gaps)],
                                    slide_along_mm=1000 * along, slide_round_mm=1000 * around, lift_mm=1000 * lift))
            keep_worst("foot_into_rung_mm", -1000 * min(gaps), name, worst_t, dict(foot=x))
            keep_worst("foot_off_rung_mm", 1000 * max(gaps), name, tr[int(np.argmax(gaps))][0], dict(foot=x))
            keep_worst("foot_slide_along_rung_mm", 1000 * along, name, tr[0][0], dict(foot=x))
            keep_worst("foot_slide_round_rung_mm", 1000 * around, name, tr[0][0], dict(foot=x))
            keep_worst("foot_lift_off_rung_mm", 1000 * lift, name, tr[0][0], dict(foot=x))
        else:
            lows = [lo for _, lo, _, _, _ in tr]
            x0, y0 = tr[0][2], tr[0][3]
            slide = max(math.hypot(px - x0, py - y0) for _, _, px, py, _ in tr)
            kind = tr[0][4]
            cr["stand"].append(dict(foot=x, on=kind, frames=[tr[0][0], tr[-1][0]], low_mm=[1000 * min(lows), 1000 * max(lows)],
                                    slide_mm=1000 * slide))
            keep_worst("foot_sinks_%s_mm" % kind, -1000 * min(lows), name, tr[int(np.argmin(lows))][0], dict(foot=x))
            keep_worst("foot_floats_%s_mm" % kind, 1000 * max(lows), name, tr[int(np.argmax(lows))][0], dict(foot=x))
            keep_worst("foot_slide_%s_mm" % kind, 1000 * slide, name, tr[0][0], dict(foot=x))
    # landing of the step-off clips
    if name in ("climb_off_top", "climb_off_bottom"):
        z_s = sp["roof_z"] if name == "climb_off_top" else 0.0
        lows = {"L": [], "R": []}
        for t in range(max(0, n - 15), n):
            bpy.context.scene.frame_set(f0 + t)
            P = L.mesh_points(mesh)
            for x in "LR":
                Q = P[masks[x + "_boot"]]
                lows[x].append(float(Q[:, 2].min()) - z_s)
                if name == "climb_off_top":
                    lows.setdefault(x + "_x", []).append(float(Q[:, 0].min()))
        cr["landing"] = {x: dict(low_mm=[round(1000 * min(lows[x]), 2), round(1000 * max(lows[x]), 2)],
                                 on="roof" if name == "climb_off_top" else "ground",
                                 boot_min_x=round(min(lows[x + "_x"]), 3) if x + "_x" in lows else None)
                         for x in "LR"}
    if loops and seam_data:
        a, b = seam_data[0], seam_data[n - 1]
        sh = Vector((0, 0, rise))
        hip_desc = set()
        stack = ["Hip"]
        while stack:
            c = stack.pop()
            hip_desc.add(c)
            stack.extend(ch.name for ch in arm.data.bones[c].children)
        pos = max(((b[k][0] - sh) - a[k][0]).length for k in a if k in hip_desc)
        rot = {k: math.degrees(a[k][1].rotation_difference(b[k][1]).angle) for k in a if k != "Hip"}
        worst_b = max(rot, key=rot.get)
        # the step into the seam (last two frames) against the clip's largest step elsewhere: a pop shows here
        steps = []
        for t in range(n - 1):
            q1 = [arm.pose.bones[k].matrix_basis.to_quaternion() for k in ()]   # placeholder, filled below
        prevq = None
        maxstep, seamstep = 0.0, 0.0
        for t in range(n):
            bpy.context.scene.frame_set(f0 + t)
            qs = {bb.name: bb.matrix_basis.to_quaternion().copy() for bb in arm.pose.bones}
            if prevq is not None:
                st_ = max(math.degrees(prevq[k].rotation_difference(qs[k]).angle) for k in qs if k != "Hip")
                if t == n - 1:
                    seamstep = st_
                else:
                    maxstep = max(maxstep, st_)
            prevq = qs
        cr["seam"] = dict(pos_mm=round(1000 * pos, 3), rot_deg=round(rot[worst_b], 3), worst_bone=worst_b,
                          last_step_deg=round(seamstep, 2), largest_other_step_deg=round(maxstep, 2))
        keep_worst("loop_last_step_over_largest", seamstep / max(maxstep, 1e-6), name, n - 1)
        keep_worst("loop_seam_mm", 1000 * pos, name, n - 1)
        keep_worst("loop_seam_deg", rot[worst_b], name, n - 1, dict(bone=worst_b))
    for k in ("grip", "press", "stand"):
        for d in cr[k]:
            for kk, vv in list(d.items()):
                if isinstance(vv, float):
                    d[kk] = round(vv, 2)
                elif isinstance(vv, list):
                    d[kk] = [round(v, 2) if isinstance(v, float) else v for v in vv]
    g = cr["grip"]
    gh = [d for d in g if d["held"]]
    cr["grip_summary"] = dict(frames=len(g), held_frames=len(gh),
                              palm_axis_mm=[min((d["palm_axis_mm"] for d in g), default=None),
                                            max((d["palm_axis_mm"] for d in g), default=None)],
                              bar_axis_mm_max=max((d["bar_axis_mm"] for d in g), default=None),
                              bar_axis_mm_max_held=max((d["bar_axis_mm"] for d in gh), default=None),
                              finger_in_mm_max=max((d["finger_in_mm"] for d in g), default=None),
                              finger_in_mm_max_held=max((d["finger_in_mm"] for d in gh), default=None),
                              finger_gap_mm_max_held=max((d["finger_gap_mm"] for d in gh), default=None),
                              held_frames_all_fingers_within_2mm=sum(1 for d in gh if d["finger_gap_mm"] <= 2.0))
    res["clips"][name] = cr
    log("clip", name, "grip", cr["grip_summary"], "inside", cr["inside"], "landing", cr["landing"], "seam", cr.get("seam"))
    log("   stands", [(d["foot"], d["on"], d["frames"], d.get("gap_mm", d.get("low_mm")),
                       d.get("slide_along_mm", d.get("slide_mm")), d.get("slide_round_mm")) for d in cr["stand"]])

# ------------------------------------------------------------------------------------------------ chaining
# the clips as a game plays them: each clip's last frame against the next clip's first frame, both placed on the
# test trellis (climb_up's fifth repeat is 8 rungs up; climb_down's first repeat is 8 rungs up)
s8 = 8 * sp["spacing"]
res["chain"] = []


def pose_at(name, frame_kind, dz):
    act = acts[name]
    L.assign(arm, act)
    f0, f1 = (int(round(v)) for v in act.frame_range)
    bpy.context.scene.frame_set(f0 if frame_kind == "first" else f1)
    mw = arm.matrix_world
    return {b.name: ((mw @ b.matrix).translation + Vector((0, 0, dz)), b.matrix_basis.to_quaternion().copy())
            for b in arm.pose.bones}


for a_name, a_dz, b_name, b_dz in (("climb_on_bottom", 0.0, "climb_up", 0.0), ("climb_up", s8, "climb_off_top", 0.0),
                                   ("climb_on_top", 0.0, "climb_down", s8), ("climb_down", 0.0, "climb_off_bottom", 0.0)):
    if a_name not in acts or b_name not in acts:
        continue
    pa_, pb_ = pose_at(a_name, "last", a_dz), pose_at(b_name, "first", b_dz)
    # the body only: BoneRoot is the file's fixed origin node (a game moves the whole character instead)
    dpos = {k: (pa_[k][0] - pb_[k][0]).length for k in pa_ if k != "BoneRoot"}
    drot = {k: math.degrees(pa_[k][1].rotation_difference(pb_[k][1]).angle) for k in pa_ if k != "Hip"}
    kp, kr = max(dpos, key=dpos.get), max(drot, key=drot.get)
    res["chain"].append(dict(pair="%s -> %s" % (a_name, b_name), jump_mm=round(1000 * dpos[kp], 1), bone=kp,
                             turn_deg=round(drot[kr], 1), turn_bone=kr))
    keep_worst("chain_jump_mm", 1000 * dpos[kp], "%s -> %s" % (a_name, b_name), 0, dict(bone=kp))
log("chain", res["chain"])
res["worst"] = W
res["seconds"] = round(time.time() - T0, 1)
for p in [C.out("climb-check.json")] + ([C.out("climb-check-%s.json" % TAG)] if TAG else []):
    C.write_json(p, res)

# ------------------------------------------------------------------------------------------------ summary
md = ["# Climb check%s" % (" (" + TAG + ")" if TAG else ""), "",
      "Measured on `local/out/skywright-climb.glb` and `local/out/test-trellis.glb` by `tools/anim/climb_check.py`. "
      "Millimetres; frames from 0 in each clip. Rung %d mm round, spacing %.1f mm, %d rungs, roof top %.3f m." %
      (2000 * r, 1000 * s, sp["rungs"], sp["roof_z"]), "",
      "Bones: %d (input %d); missing %s; extra %s; parents changed %s; rest pose moved at most %.3f mm / %.3f deg; "
      "sockets %s." % (res["bones"]["count"], res["bones"]["input_count"], res["bones"]["missing"] or "none",
                       res["bones"]["extra"] or "none", res["bones"]["parent_changed"] or "none",
                       res["bones"]["rest_max_move_mm"], res["bones"]["rest_max_turn_deg"], ", ".join(res["bones"]["sockets"])),
      "", "## Worst frame of each measure", "", "| Measure | Worst | Clip | Frame | Where |", "|---|---|---|---|---|"]
for k in sorted(W):
    v = W[k]
    where = ", ".join("%s %s" % (kk, vv) for kk, vv in v.items() if kk not in ("value", "clip", "frame"))
    md.append("| %s | %s | %s | %s | %s |" % (k, v["value"], v["clip"], v["frame"], where))
md += ["", "## Chaining (last frame of a clip against the first of the next, both on the test trellis)", ""]
for c in res.get("chain", []):
    md.append("- %s: largest joint jump %.1f mm (%s), largest local turn %.1f deg (%s)" % (
        c["pair"], c["jump_mm"], c["bone"], c["turn_deg"], c["turn_bone"]))
md += ["", "## Per clip", ""]
for name in ORDER:
    cr = res["clips"].get(name)
    if not cr:
        continue
    gs = cr["grip_summary"]
    md.append("### %s (%d frames%s)" % (name, cr["frames"], ", loops, %d repeats checked" % cr["repeats"] if cr["loops"] else ""))
    md.append("- grip: %d hand-frames (%d held, the rest closing or opening); PalmSocket %s mm from the rung axis; "
              "hand_grip's bar line off the rung axis at most %s mm (held %s); skin into the rung at most %s mm (held %s); "
              "held: least-closed finger at most %s mm off the rung, %d hand-frames with all five fingers within 2 mm"
              % (gs["frames"], gs["held_frames"], gs["palm_axis_mm"], gs["bar_axis_mm_max"], gs["bar_axis_mm_max_held"],
                 gs["finger_in_mm_max"], gs["finger_in_mm_max_held"], gs["finger_gap_mm_max_held"],
                 gs["held_frames_all_fingers_within_2mm"]))
    if cr["press"]:
        hs = [d["socket_over_roof_mm"] for d in cr["press"]]
        md.append("- roof press: %d hand-frames, PalmSocket %.1f to %.1f mm over the roof top" % (len(hs), min(hs), max(hs)))
    for d in cr["stand"]:
        if d["on"] == "rung":
            md.append("- %s foot on a rung f%d-%d: nearest skin %s mm from the rung; its contact moves %s mm along the "
                      "rung, %s mm round it, %s mm off it" % (d["foot"], d["frames"][0], d["frames"][1], d["gap_mm"],
                                                             d["slide_along_mm"], d["slide_round_mm"], d["lift_mm"]))
        else:
            md.append("- %s foot on the %s f%d-%d: lowest point %s mm over it; slides %s mm" %
                      (d["foot"], d["on"], d["frames"][0], d["frames"][1], d["low_mm"], d["slide_mm"]))
    md.append("- deepest inside: " + "; ".join("%s %.2f mm (f%d, %s%s)" % (k, v["mm"], v["frame"], v["part"],
                                                                         ", repeat %d" % v["repeat"] if cr["loops"] else "")
                                               for k, v in cr["inside"].items()))
    if cr["landing"]:
        md.append("- landing (last 15 frames): " + "; ".join("%s foot %s mm over the %s" % (x, v["low_mm"], v["on"])
                                                             for x, v in cr["landing"].items()))
    if cr.get("seam"):
        md.append("- loop seam: %.3f mm, %.3f deg (%s)" % (cr["seam"]["pos_mm"], cr["seam"]["rot_deg"], cr["seam"]["worst_bone"]))
    md.append("")
txt = "\n".join(md) + "\n"
for p in [C.out("climb-check.md")] + ([C.out("climb-check-%s.md" % TAG)] if TAG else []):
    with open(p, "w") as f:
        f.write(txt)
for k in sorted(W):
    log("WORST", k, W[k]["value"], W[k]["clip"], W[k]["frame"])
log.done()
