"""Round 8 diagnostic (the brief's section 1.1): the boot test's proof, before any clip relies on it. Not part of the run.

Poses each of the character's own boots by script on a rung of the trellis's radius (the sole's rest skin moved
rigidly with the foot bone: laid with its forward pitched and turned, rolled about its own forward axis, the rung's
axis under the boot's centre line at a place along the boot, then lowered until its closest sole skin is at a gap from
the rung's surface) and runs supports.Measures.foot_rung, the check's own stance test, on it:
  must pass  level, touching at 0.5 mm, pitched 0, 3 and 6 deg toes up, turned -25..25 deg in 1-deg steps, the rung
             at every place 0.40..0.90 of the boot in 0.01 steps; the roll estimate within 2 deg of 0 on every one
  must pass  rolled 5 deg onto each edge at a few turns and places, the estimate within 2 deg of 5
  must fail  rolled 15 and 25 deg onto each edge; turned 40 and 90 deg; the rung at 0.97 (the toe tip) and 0.30 (the
             heel); 4 mm above the rung; 3 mm into it
and on every held frame of the loops' own planted boots in a fitted file (--clips, default the round's r7b).
Writes local/out/boot-test-<character>.txt (and .json).
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_boot.py -- --character local/inputs/characters/NAME.glb
     --out local/out/NAME [--clips local/out/NAME/NAME-climb-r7b.glb]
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
import supports as SU  # noqa: E402

C.setup()
T0 = time.time()
CH = C.read_json(C.out("character.json"), "character measurements")
CLIPS = C.opt("--clips") or C.out("%s-climb-r7b.glb" % CH["name"])
sp = L.load_trellis_spec()
solids = L.Solids(sp)
sc = C.empty_scene(CH["fps"])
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
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
P_REST = L.mesh_points(mesh)
J_REST = {b.name: tuple(arm.matrix_world @ b.head_local) for b in arm.data.bones}
TOPO = SU.Topology(mesh)
FOOT_REST = {x: arm.matrix_world @ arm.data.bones[rg.b(x, "foot")].matrix_local for x in RIG.SIDES}
BODY = SU.Body(TOPO, rg, lambda names, w=0.5: L.weight_mask(mesh, names, w), P_REST, J_REST, CH, FOOT_REST)
SOLE = {x: CH["side"][x]["sole"] for x in RIG.SIDES}
MS = SU.Measures(BODY, sp, solids, None, None, SOLE)
K = 5                                    # the test rung (any: its radius is the trellis's)
ZC = L.rung_z(sp, K)
out_lines, out_json = [], dict(character=CH["name"], clips=C.rel(CLIPS), rung_radius_m=sp["rung_r"],
                                lines=dict(square_deg=SU.FOOT_SQUARE_DEG, roll_deg=SU.FOOT_ROLL_DEG,
                                           touching_mm=[-1000 * SU.INTO, 1000 * SU.NEAR], along_boot=SU.BONE_FRAC,
                                           roll_window_share=SU.ROLL_WINDOW, roll_slice_share=SU.ROLL_SLICE))


def say(*a, quiet=False):
    s = " ".join(str(v) for v in a)
    if not quiet:
        print(s, flush=True)
    out_lines.append(s)


def pose(x, pitch, yaw, roll, frac, gap):
    """The boot's foot matrix and its full skin array (only the sole set; everything else far away) for a pose."""
    sd = SOLE[x]
    idx, Pl, Nl = BODY.sole_local[x]
    sig = BODY.foot_scale[x]
    f_l = Vector(sd["forward"]).normalized()
    d_l = Vector(sd["down"])
    d_l = (d_l - f_l * d_l.dot(f_l)).normalized()
    s_l = f_l.cross(d_l)
    p, q, r = math.radians(pitch), math.radians(yaw), math.radians(roll)
    f_w = Vector((math.cos(p) * math.cos(q), math.cos(p) * math.sin(q), math.sin(p)))
    h = Vector((0.0, 0.0, 1.0)).cross(f_w).normalized()
    s_w = (h * math.cos(r) + f_w.cross(h) * math.sin(r)).normalized()
    d_w = s_w.cross(f_w).normalized()
    A = Matrix((f_l, d_l, s_l)).transposed()
    Bm = Matrix((f_w, d_w, s_w)).transposed()
    R3 = Bm @ A.transposed()
    u = sd["heel_u"] + frac * (sd["toe_u"] - sd["heel_u"])
    p_l = Vector(sd["point"])
    c_l = p_l + f_l * (u - p_l.dot(f_l))                  # the centre line's point at that place (local)
    c_w = sig * (R3 @ c_l)
    pos = Vector((sp["rung_x"] - c_w.x, -c_w.y, ZC + sp["rung_r"] - c_w.z))
    Rn = np.array(R3)
    W0 = sig * (Pl @ Rn.T)

    def gap_at(z):
        W = W0 + np.array((pos.x, pos.y, z))
        d = np.hypot(W[:, 0] - sp["rung_x"], W[:, 2] - ZC) - sp["rung_r"]
        return float(np.where(np.abs(W[:, 1]) <= sp["rail_y"], d, 9.0).min())
    # (the centre line's point starts on the rung's top; lowered until the sole is inside the rung (under the arch that
    # takes more than a centimetre), and between there and well above, the closest sole skin's gap rises with the
    # boot: bisection)
    lo, hi = pos.z - 0.01, pos.z + 0.08
    while gap_at(lo) >= gap and lo > pos.z - 0.06:
        lo -= 0.005
    posable = gap_at(lo) < gap
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        lo, hi = (mid, hi) if gap_at(mid) < gap else (lo, mid)
    pos.z = 0.5 * (lo + hi)
    Mf = Matrix.Translation(pos) @ R3.to_4x4() @ Matrix.Scale(sig, 4)
    P = np.full((TOPO.nv, 3), 1.0e3)
    P[idx] = W0 + np.array(pos)
    N = np.zeros((TOPO.nv, 3))
    N[idx] = Nl @ Rn.T
    if not posable:
        # (no sole skin reaches the rung from above at this place and turn: the rung passes up into the arch's hollow,
        # between the heel's and the ball's sole skin; the boot is posed instead with its closest boot skin of any kind
        # at the gap, and that skin's own part is reported)
        bidx = np.nonzero(BODY.boot[x])[0]
        Bl = (np.array(FOOT_REST[x].inverted()) @ np.c_[P_REST[bidx], np.ones(len(bidx))].T).T[:, :3]
        WB = sig * (Bl @ Rn.T)

        def gap_b(z):
            W = WB + np.array((pos.x, pos.y, z))
            d = np.hypot(W[:, 0] - sp["rung_x"], W[:, 2] - ZC) - sp["rung_r"]
            return float(np.where(np.abs(W[:, 1]) <= sp["rail_y"], d, 9.0).min())
        lo, hi = pos.z, pos.z + 0.1
        for _ in range(50):
            mid = 0.5 * (lo + hi)
            lo, hi = (mid, hi) if gap_b(mid) < gap else (lo, mid)
        pos.z = 0.5 * (lo + hi)
        Mf = Matrix.Translation(pos) @ R3.to_4x4() @ Matrix.Scale(sig, 4)
        P[idx] = W0 + np.array(pos)
    return Mf, P, N, posable


def test(x, pitch, yaw, roll, frac, gap):
    Mf, P, N, posable = pose(x, pitch, yaw, roll, frac, gap)
    ok, det, _, _ = MS.foot_rung(P, {rg.b(x, "foot"): Mf}, rg.b(x, "foot"), x, K, N)
    det["sole_posable"] = posable
    return ok, det


for x in RIG.SIDES:
    sd = SOLE[x]
    say("=== %s boot %s: sole %d vertices, width %.1f mm, length %.1f mm; roll window +-%.1f mm, slices %.1f mm" % (
        CH["name"], x, int(BODY.sole[x].sum()), 1000 * sd["width"], 1000 * sd["length"],
        1000 * SU.ROLL_WINDOW * sd["length"], 1000 * SU.ROLL_SLICE * sd["width"]))
    # 1. the sweep: level, touching at 0.5 mm
    fails, worst, worst_raw, n = [], (0.0, None), (0.0, None), 0
    per_pitch, arch = {}, []
    for pitch in (0.0, 3.0, 6.0):
        wp = 0.0
        for yaw in range(-25, 26):
            for fi in range(40, 91):
                frac = fi / 100.0
                ok, det = test(x, pitch, float(yaw), 0.0, frac, 0.0005)
                if not det["sole_posable"]:
                    arch.append(dict(pitch=pitch, yaw=yaw, at=frac, sole_gap_mm=det["gap_mm"], ok=ok))
                n += 1
                e = abs(det["roll_deg"]) if det["roll_deg"] is not None else 99.0
                er = abs(det["roll_raw_deg"]) if det["roll_raw_deg"] is not None else 99.0
                wp = max(wp, e)
                if e > worst[0]:
                    worst = (e, dict(pitch=pitch, yaw=yaw, at=frac, det=det))
                if er > worst_raw[0]:
                    worst_raw = (er, dict(pitch=pitch, yaw=yaw, at=frac, det=det))
                if not ok or e > 2.0:
                    fails.append(dict(pitch=pitch, yaw=yaw, at=frac, ok=ok, det=det))
        per_pitch[pitch] = round(wp, 2)
    say("  sweep (level, touching at 0.5 mm, pitch 0/3/6, turned -25..25 by 1, at 0.40..0.90 by 0.01): %d poses, %d "
        "fail or read the roll more than 2 deg off" % (n, len(fails)))
    if arch:
        say("  of them %d with the rung under the arch, where no sole skin reaches it from above (it passes up into the "
            "arch's hollow): posed with the arch's own skin at 0.5 mm, the sole is then %.1f-%.1f mm off and %d of "
            "them pass; places %s, turns %s..%s" % (
                len(arch), min(a["sole_gap_mm"] for a in arch), max(a["sole_gap_mm"] for a in arch),
                sum(1 for a in arch if a["ok"]), sorted({a["at"] for a in arch}), min(a["yaw"] for a in arch),
                max(a["yaw"] for a in arch)))
    say("  largest roll read on a level boot: %.2f deg (%s); by pitch %s" % (
        worst[0], {k: v for k, v in worst[1].items() if k != "det"} if worst[1] else None, per_pitch))
    say("  the gaps to the rung's own surface (roll_raw, the literal reading) at worst: %.2f deg (%s)" % (
        worst_raw[0], {k: v for k, v in worst_raw[1].items() if k != "det"} if worst_raw[1] else None))
    for f_ in fails[:25]:
        say("   FAIL", json.dumps(f_))
    out_json.setdefault("sweep", {})[x] = dict(poses=n, failing=len(fails), arch_unposable=arch,
                                               worst_roll_deg=round(worst[0], 2),
                                               worst_pose=worst[1], worst_by_pitch=per_pitch,
                                               worst_raw_roll_deg=round(worst_raw[0], 2),
                                               worst_raw_pose=worst_raw[1], fails=fails[:60])
    # 2. rolled 5 deg onto each edge, at a few turns and places (pitch 3): pass, the estimate within 2 of 5
    r5 = []
    for roll in (5.0, -5.0):
        for yaw in (-20.0, -10.0, 0.0, 10.0, 20.0):
            for frac in (0.5, 0.7, 0.85):
                ok, det = test(x, 3.0, yaw, roll, frac, 0.0005)
                good = ok and det["roll_deg"] is not None and abs(det["roll_deg"] - roll) <= 2.0
                r5.append(dict(roll=roll, yaw=yaw, at=frac, passes=ok, roll_read=det["roll_deg"], within_2=good,
                               failing=det["failing"]))
    bad5 = [r for r in r5 if not r["within_2"]]
    say("  rolled 5 deg each way (pitch 3, turned -20..20, at 0.5/0.7/0.85): %d poses, %d not passing within 2 deg; "
        "read %s..%s" % (len(r5), len(bad5), min(r["roll_read"] for r in r5 if r["roll_read"] is not None),
                         max(r["roll_read"] for r in r5 if r["roll_read"] is not None)))
    for r in bad5:
        say("   NOT WITHIN", json.dumps(r))
    # 3. must fail
    mf = []
    for roll in (15.0, -15.0, 25.0, -25.0):
        for yaw in (0.0, 10.0, -10.0):
            for frac in (0.55, 0.75):
                ok, det = test(x, 3.0, yaw, roll, frac, 0.0005)
                mf.append(dict(case="rolled %+g" % roll, yaw=yaw, at=frac, fails=not ok, failing=det["failing"],
                               roll_read=det["roll_deg"]))
    for yaw in (40.0, -40.0, 90.0, -90.0):
        ok, det = test(x, 3.0, yaw, 0.0, 0.7, 0.0005)
        mf.append(dict(case="turned %+g" % yaw, yaw=yaw, at=0.7, fails=not ok, failing=det["failing"],
                       roll_read=det["roll_deg"]))
    for frac, what in ((0.97, "toe tip"), (0.30, "heel")):
        for yaw in (0.0, 12.0):
            ok, det = test(x, 3.0, yaw, 0.0, frac, 0.0005)
            mf.append(dict(case="on the %s (%.2f)" % (what, frac), yaw=yaw, at=frac, fails=not ok,
                           failing=det["failing"], read_at=det["along_boot"]))
    for gap, what in ((0.004, "4 mm above"), (-0.003, "3 mm into")):
        for yaw in (0.0, 12.0):
            ok, det = test(x, 3.0, yaw, 0.0, 0.7, gap)
            mf.append(dict(case=what, yaw=yaw, at=0.7, fails=not ok, failing=det["failing"], gap_mm=det["gap_mm"]))
    wrong = [m for m in mf if not m["fails"]]
    say("  must fail: %d poses, %d pass (wrongly)" % (len(mf), len(wrong)))
    for m in mf:
        say("   %s %s" % ("ok  " if m["fails"] else "PASS", json.dumps(m)), quiet=m["fails"])
    out_json.setdefault("rolled_5", {})[x] = r5
    out_json.setdefault("must_fail", {})[x] = mf

# 4. the loops' own planted boots (every held frame of every rung stance in climb_up and climb_down)
EX = C.glb_extras(CLIPS)
say("=== the loops' own planted boots in %s" % C.rel(CLIPS))
loops_rows = []
for name in ("climb_up", "climb_down"):
    if name not in acts:
        continue
    act = acts[name]
    L.assign(arm, act)
    f0 = int(round(act.frame_range[0]))
    con = json.loads(EX[name]["contacts_json"])
    for key in ("L_foot", "R_foot"):
        x = key[0]
        for c in con.get(key, []):
            if c["kind"] != "rung":
                continue
            a, b = c.get("held", c["frames"])
            rows = []
            for t in range(a, b + 1):
                sc.frame_set(f0 + t)
                P = L.mesh_points(mesh)
                Mw = {pb.name: arm.matrix_world @ pb.matrix for pb in arm.pose.bones}
                ok, det, _, _ = MS.foot_rung(P, Mw, rg.b(x, "foot"), x, c["rung"], TOPO.normals(P))
                rows.append((t, ok, det))
            rl = [d["roll_deg"] for _, _, d in rows if d["roll_deg"] is not None]
            e = dict(clip=name, foot=x, rung=c["rung"], frames=[a, b], passing=sum(1 for _, o, _ in rows if o),
                     held_frames=len(rows), roll_deg=[min(rl), max(rl)] if rl else None,
                     roll_raw_deg=[min(d["roll_raw_deg"] for _, _, d in rows), max(d["roll_raw_deg"] for _, _, d in rows)],
                     yaw_deg=[min(d["yaw_deg"] for _, _, d in rows), max(d["yaw_deg"] for _, _, d in rows)],
                     pitch_deg=[min(d["pitch_deg"] for _, _, d in rows), max(d["pitch_deg"] for _, _, d in rows)],
                     gap_mm=[min(d["gap_mm"] for _, _, d in rows), max(d["gap_mm"] for _, _, d in rows)],
                     along_boot=[min(d["along_boot"] for _, _, d in rows), max(d["along_boot"] for _, _, d in rows)],
                     failing=sorted({tst for _, _, d in rows for tst in d["failing"]}))
            loops_rows.append(e)
            say("  %s %s rung %d f%d-%d: %d of %d held frames pass; roll %s (raw %s), turned %s, pitch %s, gap %s mm, "
                "at %s%s" % (name, x, c["rung"], a, b, e["passing"], e["held_frames"], e["roll_deg"], e["roll_raw_deg"],
                             e["yaw_deg"], e["pitch_deg"], e["gap_mm"], e["along_boot"],
                             (", failing " + ", ".join(e["failing"])) if e["failing"] else ""))
out_json["loops_planted"] = loops_rows
say("done in %.1f s" % (time.time() - T0))
with open(C.out_root("boot-test-%s.txt" % CH["name"]), "w") as f:
    f.write("\n".join(out_lines) + "\n")
C.write_json(C.out_root("boot-test-%s.json" % CH["name"]), out_json)
