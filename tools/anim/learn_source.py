"""Step 1, learn the source: MoCap Online's Ladder Pro pack and the Skywright, measured.

Writes local/out/source/:
  pdf_text.txt        the pack's clip list (text pulled out of its PDF)
  ladders.json        each ladder mesh's rungs (height, depth, radius, width) and rails, and the rung spacing
  motusman.json       the capture actor's character: height, hip height, leg and arm lengths, hand and foot sizes
  skywright.json      the same measures on the Skywright (rest pose, final size), its bones and sockets
  clips/<clip>.json   per frame: root, hips, each hand (wrist, palm, palm normal, finger curl, speed, nearest rung,
                      skin gap to it) and each foot (ankle, ball, toe, sole, speed, nearest rung, skin gap)
  contacts.json       per clip: rise, travel, turn, and the frame runs where each hand grips and each foot stands
  summary.md          the readable version
Run:
  Blender -b --python-exit-code 1 --python tools/anim/learn_source.py -- [--sizes O12,I230,I400]
"""
import math
import os
import re
import sys
import zlib

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

A = C.args()
SIZES = (A[A.index("--sizes") + 1] if "--sizes" in A else "O12,I230,I400").split(",")
LADDER_FILES = {"O12": "SM_Ladder_OSHA_12_01.fbx", "I230": "SM_Ladder_ISO_230_01.fbx",
                "I400": "SM_Ladder_ISO_400_01.fbx"}
CLIPS = ["Std_Rlx_To_Ascd_{s}", "Ascd_{s}_Loop", "Ascd_{s}_To_Std_Rlx", "Std_Rlx_Rev_To_Dscd_{s}",
         "Dscd_{s}_Loop", "Dscd_{s}_To_Std_Rlx", "Std_Rlx_To_Dscd_{s}"]
RAILS_X = (-0.215, 0.215)   # m: the three ladders' side rails, 25.4 mm round, centred at x = +-0.215, y = 0
HAND_STILL = 0.12     # m/s: a palm slower than this may be holding on
FOOT_STILL = 0.12     # m/s: a foot slower than this may be standing
NEAR = 0.025          # m: skin this near a rung's surface touches it
SRC = C.out("source", "x")[:-1]
log = C.Log("learn_source")


# ------------------------------------------------------------------------------------------------ the PDF
def pdf_text(path):
    data = open(path, "rb").read()
    streams = []
    for m in re.finditer(rb"stream\r?\n", data):
        s = m.end()
        e = data.find(b"endstream", s)
        try:
            streams.append(zlib.decompressobj().decompress(data[s:e]))
        except Exception:
            streams.append(data[s:e])
    cmap = {}
    for st in streams:
        if b"beginbfchar" not in st and b"beginbfrange" not in st:
            continue
        for blk in re.findall(rb"beginbfchar(.*?)endbfchar", st, re.S):
            for a, b in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
                cmap[a.decode().upper()] = bytes.fromhex(b.decode()).decode("utf-16-be", "replace")
        for blk in re.findall(rb"beginbfrange(.*?)endbfrange", st, re.S):
            for a, b, c in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
                lo, hi, base = int(a, 16), int(b, 16), int(c, 16)
                w = len(a)
                for k in range(lo, hi + 1):
                    cmap[format(k, "0%dX" % w)] = chr(base + k - lo)
    width = max((len(k) for k in cmap), default=2)

    def hexdec(h):
        h = h.upper()
        if cmap:
            return "".join(cmap.get(h[i:i + width], "?") for i in range(0, len(h), width))
        return bytes.fromhex(h).decode("latin-1", "replace")
    def lit(s):
        """A PDF literal string's bytes (escapes undone). This PDF's font stores each letter 29 codes below
        its ASCII code, so the letters are shifted back up."""
        o, i = [], 0
        while i < len(s):
            ch = s[i]
            if ch == "\\" and i + 1 < len(s):
                nx = s[i + 1]
                if nx in "01234567":
                    j = i + 1
                    while j < len(s) and j < i + 4 and s[j] in "01234567":
                        j += 1
                    o.append(chr(int(s[i + 1:j], 8)))
                    i = j
                    continue
                o.append({"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f"}.get(nx, nx))
                i += 2
                continue
            o.append(ch)
            i += 1
        return "".join(chr(ord(c) + 29) if ord(c) + 29 < 0x250 else c for c in o)
    out = []
    for st in streams:
        if b"BT" not in st or b"ET" not in st:
            continue
        txt = st.decode("latin-1", "replace")
        line = []
        for tok in re.finditer(r"\[((?:\\.|[^\]])*?)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj|<([0-9A-Fa-f]+)>\s*Tj|(T\*|Td|TD|Tm|ET)", txt, re.S):
            if tok.group(1) is not None:
                for part in re.finditer(r"\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f]+)>|(-?\d+\.?\d*)", tok.group(1)):
                    if part.group(1) is not None:
                        line.append(lit(part.group(1)))
                    elif part.group(2) is not None:
                        line.append(hexdec(part.group(2)))
            elif tok.group(2) is not None:
                line.append(lit(tok.group(2)))
            elif tok.group(3) is not None:
                line.append(hexdec(tok.group(3)))
            else:
                if line:
                    out.append("".join(line))
                    line = []
        if line:
            out.append("".join(line))
    return "\n".join(s for s in out if s.strip())


# ------------------------------------------------------------------------------------------------ ladders
def ladder(path):
    C.empty_scene()
    _, meshes, _ = C.import_fbx(path)
    o = meshes[0]
    mw = o.matrix_world
    me = o.data
    P = np.array([list(mw @ v.co) for v in me.vertices])
    parts = []
    for isl in C.islands(me):
        Q = P[isl]
        lo, hi = Q.min(axis=0), Q.max(axis=0)
        parts.append(dict(n=len(isl), lo=lo, hi=hi, size=hi - lo, centre=(lo + hi) / 2, idx=isl))
    rungs, rails, other = [], [], []
    for p in parts:
        sx, sy, sz = p["size"]
        if sx > 0.2 and sy < 0.08 and sz < 0.08:
            rungs.append(p)
        elif sz > 1.0:
            rails.append(p)
        else:
            other.append(p)
    rungs.sort(key=lambda p: p["centre"][2])
    rung_rows = []
    for p in rungs:
        Q = P[p["idx"]]
        c = p["centre"]
        # radius: the cylinder about the x axis through the centre
        rad = np.sqrt((Q[:, 1] - c[1]) ** 2 + (Q[:, 2] - c[2]) ** 2)
        rung_rows.append(dict(z=C.r(c[2]), y=C.r(c[1]), x0=C.r(p["lo"][0]), x1=C.r(p["hi"][0]),
                              r_mean=C.r(float(rad.mean()), 5), r_max=C.r(float(rad.max()), 5),
                              size=C.r(p["size"]), verts=p["n"]))
    zs = [rw["z"] for rw in rung_rows]
    gaps = [round(b - a, 4) for a, b in zip(zs, zs[1:])]
    res = dict(file=os.path.basename(path), object=o.name, bbox_lo=C.r(P.min(axis=0)), bbox_hi=C.r(P.max(axis=0)),
               parts=len(parts), rungs=rung_rows, spacing=gaps,
               spacing_median=C.r(float(np.median(gaps))) if gaps else None,
               rails=[dict(lo=C.r(p["lo"]), hi=C.r(p["hi"]), verts=p["n"]) for p in rails],
               other=[dict(lo=C.r(p["lo"]), hi=C.r(p["hi"]), verts=p["n"]) for p in other])
    return res


# ------------------------------------------------------------------------------------------------ characters
FINGERS_SRC = ("Thumb", "Index", "Middle", "Ring", "Pinky")


def group_verts(o, names, min_w=0.3):
    gi = {g.index: g.name for g in o.vertex_groups}
    want = set(names)
    out = []
    for v in o.data.vertices:
        w = sum(g.weight for g in v.groups if gi.get(g.group) in want)
        if w >= min_w:
            out.append(v.index)
    return out


def eval_points(o, deps=None):
    deps = deps or bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(deps)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    M = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    return co @ M[:3, :3].T + M[:3, 3]


def motusman():
    C.empty_scene()
    arm, meshes, _ = C.import_fbx(os.path.join(C.MOCAP, "MotusMan_v55", "MotusMan_v55.fbx"))
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    P = np.vstack([eval_points(m) for m in meshes])
    mw = arm.matrix_world
    B = arm.data.bones
    hd = {b.name: mw @ b.head_local for b in B}
    tl = {b.name: mw @ b.tail_local for b in B}
    res = dict(height=C.r(P[:, 2].max() - P[:, 2].min()), floor=C.r(P[:, 2].min()), top=C.r(P[:, 2].max()),
               bones=len(B), meshes=[m.name for m in meshes])
    for s in ("Left", "Right"):
        thigh = (hd[s + "Leg"] - hd[s + "UpLeg"]).length
        shin = (hd[s + "Foot"] - hd[s + "Leg"]).length
        res[s] = dict(hip_z=C.r(hd[s + "UpLeg"].z), knee_z=C.r(hd[s + "Leg"].z), ankle_z=C.r(hd[s + "Foot"].z),
                      thigh=C.r(thigh), shin=C.r(shin), leg=C.r(thigh + shin), leg_to_floor=C.r(hd[s + "UpLeg"].z - P[:, 2].min()),
                      upperarm=C.r((hd[s + "ForeArm"] - hd[s + "Arm"]).length),
                      forearm=C.r((hd[s + "Hand"] - hd[s + "ForeArm"]).length),
                      hand_to_mid_tip=C.r((tl[s + "HandMiddle4"] - hd[s + "Hand"]).length),
                      ball_from_ankle=C.r((hd[s + "ToeBase"] - hd[s + "Foot"]).length))
        fv = group_verts(meshes[0], [s + "Foot", s + "ToeBase"])
        Q = P[fv]
        res[s]["foot_len_y"] = C.r(Q[:, 1].max() - Q[:, 1].min())
        res[s]["foot_width_x"] = C.r(Q[:, 0].max() - Q[:, 0].min())
        res[s]["sole_z"] = C.r(Q[:, 2].min())
    res["hip_height"] = C.r(hd["Hips"].z - P[:, 2].min())
    res["leg_length"] = C.r((res["Left"]["leg"] + res["Right"]["leg"]) / 2)
    res["leg_to_floor"] = C.r((res["Left"]["leg_to_floor"] + res["Right"]["leg_to_floor"]) / 2)
    res["arm_length"] = C.r((res["Left"]["upperarm"] + res["Left"]["forearm"] + res["Right"]["upperarm"] + res["Right"]["forearm"]) / 2)
    return res


def skywright():
    C.empty_scene()
    objs = C.import_glb(C.SKYWRIGHT_GLB)
    arm = next(o for o in objs if o.type == "ARMATURE")
    meshes = [o for o in objs if o.type == "MESH" and len(o.vertex_groups)]   # not the importer's bone-shape sphere
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    P = np.vstack([eval_points(m) for m in meshes])
    mw = arm.matrix_world
    B = arm.data.bones
    hd = {b.name: mw @ b.head_local for b in B}
    tl = {b.name: mw @ b.tail_local for b in B}
    res = dict(height=C.r(P[:, 2].max() - P[:, 2].min()), floor=C.r(P[:, 2].min()), bones=len(B),
               bone_names=[b.name for b in B], armature=arm.name, armature_scale=C.r(arm.scale),
               meshes=[(m.name, m.parent.name if m.parent else None, C.r(m.scale)) for m in meshes],
               actions=sorted(a.name for a in bpy.data.actions))
    for s in ("L", "R"):
        thigh = (hd[s + "_Calf"] - hd[s + "_Thigh"]).length
        shin = (hd[s + "_Foot"] - hd[s + "_Calf"]).length
        fv = group_verts(meshes[0], [s + "_Foot", s + "_ToeBase"])
        Q = P[fv]
        res[s] = dict(hip_z=C.r(hd[s + "_Thigh"].z), knee_z=C.r(hd[s + "_Calf"].z), ankle_z=C.r(hd[s + "_Foot"].z),
                      thigh=C.r(thigh), shin=C.r(shin), leg=C.r(thigh + shin),
                      leg_to_floor=C.r(hd[s + "_Thigh"].z - P[:, 2].min()),
                      upperarm=C.r((hd[s + "_Forearm"] - hd[s + "_Upperarm"]).length),
                      forearm=C.r((hd[s + "_Hand"] - hd[s + "_Forearm"]).length),
                      hand_to_mid_tip=C.r((tl[s + "_Mid3"] - hd[s + "_Hand"]).length),
                      ball_from_ankle=C.r((hd[s + "_ToeBase"] - hd[s + "_Foot"]).length),
                      foot_len_x=C.r(Q[:, 0].max() - Q[:, 0].min()), foot_width_y=C.r(Q[:, 1].max() - Q[:, 1].min()),
                      sole_z=C.r(Q[:, 2].min()),
                      palm_socket=C.r(hd.get(s + "_PalmSocket", Vector())),
                      pinch_socket=C.r(hd.get(s + "_PinchSocket", Vector())))
    res["hip_height"] = C.r(hd["Hip"].z - P[:, 2].min())
    res["leg_length"] = C.r((res["L"]["leg"] + res["R"]["leg"]) / 2)
    res["leg_to_floor"] = C.r((res["L"]["leg_to_floor"] + res["R"]["leg_to_floor"]) / 2)
    res["arm_length"] = C.r((res["L"]["upperarm"] + res["L"]["forearm"] + res["R"]["upperarm"] + res["R"]["forearm"]) / 2)
    return res


# ------------------------------------------------------------------------------------------------ clips
def rung_gap(points, rungs):
    """Smallest (distance from a rung's axis minus its radius) over points, with the rung's index."""
    best = (1e9, -1)
    for i, rw in enumerate(rungs):
        inside = (points[:, 0] > rw["x0"] - 0.02) & (points[:, 0] < rw["x1"] + 0.02)
        if not inside.any():
            continue
        Q = points[inside]
        d = np.sqrt((Q[:, 1] - rw["y"]) ** 2 + (Q[:, 2] - rw["z"]) ** 2) - rw["r_mean"]
        g = float(d.min())
        if g < best[0]:
            best = (g, i)
    return best


def clip(path, rungs):
    sc = C.empty_scene()
    arm, meshes, act = C.import_fbx(path)
    f0, f1 = (int(round(x)) for x in act.frame_range)
    mesh = meshes[0]
    mw = arm.matrix_world
    pb = arm.pose.bones
    hv = {s: group_verts(mesh, [s + "Hand"] + [s + "Hand" + f + str(k) for f in FINGERS_SRC for k in (1, 2, 3, 4)])
          for s in ("Left", "Right")}
    fingv = {s: group_verts(mesh, [s + "Hand" + f + str(k) for f in FINGERS_SRC for k in (2, 3, 4)], 0.5)
             for s in ("Left", "Right")}
    fv = {s: group_verts(mesh, [s + "Foot", s + "ToeBase"]) for s in ("Left", "Right")}
    rows = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        P = eval_points(mesh)
        lhip, rhip = mw @ pb["LeftUpLeg"].head, mw @ pb["RightUpLeg"].head
        fwd = (lhip - rhip).cross(Vector((0, 0, 1)))
        row = dict(f=f, root=C.r(mw @ pb["Root"].head), hips=C.r(mw @ pb["Hips"].head),
                   root_yaw=C.r(math.degrees((mw.to_3x3() @ pb["Root"].matrix.to_3x3()).to_euler().z), 2),
                   hips_yaw=C.r(math.degrees(math.atan2(fwd.y, fwd.x)), 1),
                   head=C.r(mw @ pb["Head"].head), chest=C.r(mw @ pb["Spine2"].head))
        for s in ("Left", "Right"):
            row[s[0] + "arm"] = dict(shoulder=C.r(mw @ pb[s + "Arm"].head), elbow=C.r(mw @ pb[s + "ForeArm"].head),
                                     hip=C.r(mw @ pb[s + "UpLeg"].head), knee=C.r(mw @ pb[s + "Leg"].head))
        for s in ("Left", "Right"):
            wr = mw @ pb[s + "Hand"].head
            ks = [mw @ pb[s + "Hand" + f_ + "1"].head for f_ in ("Index", "Middle", "Ring", "Pinky")]
            palm = (wr + sum(ks, Vector()) / 4) / 2
            across = ks[0] - ks[3]
            along = (ks[1] - wr)
            n = along.cross(across).normalized() * (1 if s == "Left" else -1)
            # finger curl: angle between the hand's long axis and the middle finger's last segment
            tip = mw @ pb[s + "HandMiddle4"].head
            mid3 = mw @ pb[s + "HandMiddle3"].head
            curl = math.degrees(along.angle(tip - mid3)) if (tip - mid3).length > 1e-6 else 0
            g, ri = rung_gap(P[hv[s]], rungs)
            gf, rf = rung_gap(P[fingv[s]], rungs)
            H = P[hv[s]]
            rail = min(float(np.sqrt((H[:, 0] - xr) ** 2 + H[:, 1] ** 2).min()) - 0.0127 for xr in RAILS_X)
            row[s[0] + "hand"] = dict(wrist=C.r(wr), palm=C.r(palm), normal=C.r(n, 3), curl=C.r(curl, 1),
                                      gap=C.r(g), rung=ri, finger_gap=C.r(gf), finger_rung=rf, rail_gap=C.r(rail))
            Q = P[fv[s]]
            lo = Q[np.argmin(Q[:, 2])]
            g2, r2 = rung_gap(Q, rungs)
            row[s[0] + "foot"] = dict(ankle=C.r(mw @ pb[s + "Foot"].head), ball=C.r(mw @ pb[s + "ToeBase"].head),
                                      toe=C.r(mw @ pb[s + "ToeBase"].tail), sole=C.r(lo),
                                      toe_y_min=C.r(float(Q[:, 1].min())), gap=C.r(g2), rung=r2)
        rows.append(row)
    fps = sc.render.fps
    for side in ("Lhand", "Rhand", "Lfoot", "Rfoot"):
        key = "palm" if "hand" in side else "ball"
        for i, row in enumerate(rows):
            a = Vector(rows[max(i - 1, 0)][side][key])
            b = Vector(rows[min(i + 1, len(rows) - 1)][side][key])
            row[side]["speed"] = C.r((b - a).length * fps / max(1, (min(i + 1, len(rows) - 1) - max(i - 1, 0))), 3)
    return dict(file=os.path.basename(path), frames=[f0, f1], fps=fps, n=len(rows), rows=rows,
                bones=[b.name for b in arm.data.bones])


def contacts(cd, platform_z=None):
    rows = cd["rows"]
    res = {}
    for side in ("Lhand", "Rhand"):
        flags = [rw[side]["speed"] < HAND_STILL and rw[side]["gap"] < NEAR for rw in rows]
        rr = []
        for a, b in C.runs(flags, 3):
            rung = max(set(rows[i][side]["rung"] for i in range(a, b + 1)),
                       key=lambda k: sum(rows[i][side]["rung"] == k for i in range(a, b + 1)))
            rr.append(dict(frames=[rows[a]["f"], rows[b]["f"]], rung=rung,
                           gap_mm=[C.r(1000 * min(rows[i][side]["gap"] for i in range(a, b + 1)), 1),
                                   C.r(1000 * max(rows[i][side]["gap"] for i in range(a, b + 1)), 1)],
                           curl=C.r(sum(rows[i][side]["curl"] for i in range(a, b + 1)) / (b - a + 1), 1)))
        flags = [rw[side]["speed"] < HAND_STILL and rw[side]["rail_gap"] < NEAR and rw[side]["gap"] >= NEAR
                 for rw in rows]
        for a, b in C.runs(flags, 3):
            rr.append(dict(frames=[rows[a]["f"], rows[b]["f"]], rail=True, palm=rows[a][side]["palm"],
                           gap_mm=C.r(1000 * min(rows[i][side]["rail_gap"] for i in range(a, b + 1)), 1)))
        res[side] = rr
    for side in ("Lfoot", "Rfoot"):
        on_rung = [rw[side]["speed"] < FOOT_STILL and rw[side]["gap"] < NEAR for rw in rows]
        on_floor = [rw[side]["speed"] < FOOT_STILL and rw[side]["sole"][2] < 0.03 for rw in rows]
        rr = []
        for a, b in C.runs(on_rung, 3):
            rung = max(set(rows[i][side]["rung"] for i in range(a, b + 1)),
                       key=lambda k: sum(rows[i][side]["rung"] == k for i in range(a, b + 1)))
            rr.append(dict(frames=[rows[a]["f"], rows[b]["f"]], on="rung", rung=rung,
                           gap_mm=[C.r(1000 * min(rows[i][side]["gap"] for i in range(a, b + 1)), 1),
                                   C.r(1000 * max(rows[i][side]["gap"] for i in range(a, b + 1)), 1)]))
        for a, b in C.runs(on_floor, 3):
            rr.append(dict(frames=[rows[a]["f"], rows[b]["f"]], on="floor",
                           sole_z_mm=C.r(1000 * min(rows[i][side]["sole"][2] for i in range(a, b + 1)), 1)))
        still = [rw[side]["speed"] < FOOT_STILL for rw in rows]
        for a, b in C.runs(still, 4):
            z = [rows[i][side]["sole"][2] for i in range(a, b + 1)]
            rr.append(dict(frames=[rows[a]["f"], rows[b]["f"]], on="still", sole_z=[C.r(min(z)), C.r(max(z))],
                           ball=rows[a][side]["ball"], gap_mm=C.r(1000 * min(rows[i][side]["gap"] for i in range(a, b + 1)), 1)))
        res[side] = rr
    r0, r1 = rows[0], rows[-1]
    res["rise"] = C.r(r1["hips"][2] - r0["hips"][2])
    res["root_move"] = C.r(Vector(r1["root"]) - Vector(r0["root"]))
    res["hips_move"] = C.r(Vector(r1["hips"]) - Vector(r0["hips"]))
    res["yaw"] = [r0["root_yaw"], r1["root_yaw"]]
    res["frames"] = cd["frames"]
    return res


def main():
    pdf = os.path.join(C.MOCAP, "Ladder Pro - Animation List - MocapOnline.pdf")
    try:
        txt = pdf_text(pdf)
    except Exception as e:  # noqa: BLE001
        txt = "could not read: %r" % e
    with open(os.path.join(SRC, "pdf_text.txt"), "w") as f:
        f.write(txt + "\n")
    log("pdf text lines", txt.count("\n") + 1)

    lad = {}
    for k, fn in LADDER_FILES.items():
        lad[k] = ladder(os.path.join(C.MOCAP, "Ladders", fn))
        log("ladder", k, "rungs", len(lad[k]["rungs"]), "spacing median", lad[k]["spacing_median"],
            "bbox", lad[k]["bbox_lo"], lad[k]["bbox_hi"], "rails", len(lad[k]["rails"]), "other", len(lad[k]["other"]))
        for rw in lad[k]["rungs"]:
            log("   rung", rw)
        for rl in lad[k]["rails"]:
            log("   rail", rl)
        for ot in lad[k]["other"][:20]:
            log("   other", ot)
    C.write_json(os.path.join(SRC, "ladders.json"), lad)

    mm = motusman()
    log("motusman", {k: v for k, v in mm.items() if k not in ("Left", "Right")})
    log("  left", mm["Left"])
    C.write_json(os.path.join(SRC, "motusman.json"), mm)
    sk = skywright()
    log("skywright", {k: v for k, v in sk.items() if k not in ("L", "R", "bone_names", "actions")})
    log("  left", sk["L"])
    log("  right", sk["R"])
    C.write_json(os.path.join(SRC, "skywright.json"), sk)
    log("leg ratio (hip joint to ankle)", round(sk["leg_length"] / mm["leg_length"], 4),
        "hip height ratio", round(sk["hip_height"] / mm["hip_height"], 4),
        "height ratio", round(sk["height"] / mm["height"], 4))

    allc = {}
    for size in SIZES:
        rungs = lad[size]["rungs"]
        for tmpl in CLIPS:
            for s in ("LU", "RU"):
                name = "LDR_%s_%s" % (size, tmpl.format(s=s))
                path = os.path.join(C.MOCAP, "Animation", "Root_Motion", name + ".fbx")
                if not os.path.exists(path):
                    log("missing", name)
                    continue
                cd = clip(path, rungs)
                C.write_json(os.path.join(SRC, "clips", name + ".json"), cd)
                ct = contacts(cd)
                allc[name] = ct
                log("\nCLIP", name, "frames", ct["frames"], "rise", ct["rise"], "root", ct["root_move"],
                    "hips", ct["hips_move"], "yaw", ct["yaw"])
                for k in ("Lhand", "Rhand", "Lfoot", "Rfoot"):
                    log("  ", k, ct[k])
    C.write_json(os.path.join(SRC, "contacts.json"), allc)
    log.done()


main()
