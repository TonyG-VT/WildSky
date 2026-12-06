"""Step 1, learn the source: the capture pack's ladder, its actor and the climb's clips, measured. The source's map
(tools/anim/sources/<name>.json) says where its files are and which bone plays which part; nothing here names them.

Writes <out>/source/:
  pdf_text.txt        the pack's clip list (text pulled out of its PDF), when it has one
  ladders.json        each ladder mesh's rungs (height, depth, radius, span), rails and brackets, its spacing, and
                      its axes: along the rungs, out of the rungs' plane toward the climber, up
  actor.json          the capture actor: height, hip height, leg and arm lengths, hand and foot sizes
  clips/<clip>.json   per frame, in the ladder's axes (along, out, up; out > 0 is the climber's side): hips, each
                      hand (wrist, palm, speed, nearest rung, skin gap) and each foot (ankle, ball, sole, speed, nearest
                      rung, skin gap), and the clip's frame rate
  chain.json          the climb's clips with their contacts (frame runs: a hand on a rung or on the landing, a foot
                      on a rung, the floor or the landing), each loop's rise in rungs, the landing's rung level, and
                      how many rungs each transition sits from its loop where they meet
Run: Blender -b --python-exit-code 1 --python tools/anim/learn_source.py -- --character CHAR.glb [--source NAME]
"""
import math
import os
import re
import sys
import time
import zlib

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import source as SRC  # noqa: E402

C.setup()
log = C.Log("learn_source")
S = SRC.load(C.IN, C.opt("--source"))
SD = C.out("source", "x")[:-1]
log("source", S.name, "size", S.size)


# ------------------------------------------------------------------------------------------------ the PDF
def pdf_text(path):
    data = open(path, "rb").read()
    streams = []
    for m in re.finditer(rb"stream\r?\n", data):
        s = m.end()
        e = data.find(b"endstream", s)
        try:
            streams.append(zlib.decompressobj().decompress(data[s:e]))
        except Exception:  # noqa: BLE001
            streams.append(data[s:e])
    out = []
    for st in streams:
        if b"BT" not in st or b"ET" not in st:
            continue
        txt = st.decode("latin-1", "replace")
        line = []
        for tok in re.finditer(r"\(((?:\\.|[^\\)])*)\)\s*T[jJ]|\[((?:\\.|[^\]])*?)\]\s*TJ|(T\*|Td|TD|Tm|ET)", txt, re.S):
            parts = []
            if tok.group(1) is not None:
                parts = [tok.group(1)]
            elif tok.group(2) is not None:
                parts = re.findall(r"\(((?:\\.|[^\\)])*)\)", tok.group(2))
            else:
                if line:
                    out.append("".join(line))
                    line = []
                continue
            for p in parts:
                s = re.sub(r"\\([0-7]{1,3})", lambda m: chr(int(m.group(1), 8)), p).replace("\\(", "(").replace("\\)", ")")
                # this pack's PDF font stores each letter 29 codes below its ASCII code
                line.append("".join(chr(ord(c) + 29) if ord(c) + 29 < 0x250 else c for c in s))
        if line:
            out.append("".join(line))
    return "\n".join(s for s in out if s.strip())


# ------------------------------------------------------------------------------------------------ the ladder
def ladder(path):
    C.empty_scene()
    _, meshes, _, _ = C.import_fbx(path)
    o = meshes[0]
    mw = o.matrix_world
    me = o.data
    P = np.array([list(mw @ v.co) for v in me.vertices])
    parts = []
    for isl in C.islands(me):
        Q = P[isl]
        lo, hi = Q.min(axis=0), Q.max(axis=0)
        parts.append(dict(n=len(isl), lo=lo, hi=hi, size=hi - lo, centre=(lo + hi) / 2, idx=isl))
    up = 2
    rails = [p for p in parts if p["size"][up] > 1.0]
    rest = [p for p in parts if p["size"][up] <= 1.0]
    # rungs: long thin parts lying across; their long axis is the "along" axis
    along = int(np.argmax(np.median([p["size"] for p in rest], axis=0)[:2])) if rest else 0
    rungs = sorted([p for p in rest if p["size"][along] > 0.2 and max(p["size"][i] for i in range(3) if i != along) < 0.08],
                   key=lambda p: p["centre"][up])
    rung_ids = set(id(p) for p in rungs)
    other = [p for p in rest if id(p) not in rung_ids]
    out_ax = 1 - along
    rows = []
    for p in rungs:
        Q = P[p["idx"]]
        c = p["centre"]
        rad = np.sqrt((Q[:, out_ax] - c[out_ax]) ** 2 + (Q[:, up] - c[up]) ** 2)
        rows.append(dict(z=C.r(c[up]), plane=C.r(c[out_ax]), a0=C.r(p["lo"][along]), a1=C.r(p["hi"][along]),
                         centre_along=C.r(c[along]), r=C.r(float(rad.mean()), 5), verts=p["n"]))
    zs = [rw["z"] for rw in rows]
    gaps = [round(b - a, 4) for a, b in zip(zs, zs[1:])]
    spacing = float(np.median(gaps)) if gaps else None
    for rw in rows:          # rung number k: its top is k spacings over the floor (0: a rung at floor level)
        rw["k"] = int(round((rw["z"] + rw["r"]) / spacing))
    plane = float(np.median([rw["plane"] for rw in rows]))
    # the wall is on the side of the rung plane where the brackets are
    br = [float(p["centre"][out_ax]) for p in other if p["size"][up] < 0.1]
    wall_side = -1.0 if (br and np.median(br) < plane) else 1.0
    res = dict(file=os.path.basename(path), rungs=rows, spacing=C.r(spacing) if spacing else None,
               spacing_all=gaps, rung_r=C.r(float(np.median([rw["r"] for rw in rows])), 5),
               axes=dict(along=along, out=out_ax, up=up, plane=C.r(plane), wall_side=wall_side,
                         why="out = (coordinate[out] - plane) * -wall_side: positive on the climber's side"),
               centre_along=C.r(float(np.median([rw["centre_along"] for rw in rows]))),
               first_rung_top=C.r(rows[0]["z"] + rows[0]["r"], 5) if rows else None,
               rails=[dict(lo=C.r(p["lo"]), hi=C.r(p["hi"])) for p in rails],
               brackets=[dict(lo=C.r(p["lo"]), hi=C.r(p["hi"])) for p in other])
    return res


lad_all = {}
for size in (C.opt("--sizes") or S.size).split(","):
    lad_all[size] = ladder(S.file(S.spec["ladders"][size]))
    l_ = lad_all[size]
    log("ladder", size, "rungs", len(l_["rungs"]), "spacing", l_["spacing"], "rung r", l_["rung_r"], "axes", l_["axes"],
        "first rung top", l_["first_rung_top"])
C.write_json(os.path.join(SD, "ladders.json"), lad_all)
LAD = lad_all[S.size]
AX = LAD["axes"]
A_, O_, U_ = AX["along"], AX["out"], AX["up"]


def lad(v):
    """A point in the ladder's axes: (along from the ladder's middle, out from the rung plane toward the climber,
    up)."""
    return [v[A_] - LAD["centre_along"], (v[O_] - AX["plane"]) * -AX["wall_side"], v[U_]]


# ------------------------------------------------------------------------------------------------ the actor
def group_verts(o, names, min_w=0.3):
    gi = {g.index: g.name for g in o.vertex_groups}
    want = set(names)
    return [v.index for v in o.data.vertices if sum(g.weight for g in v.groups if gi.get(g.group) in want) >= min_w]


def eval_points(o):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(deps)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    M = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    return co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


C.empty_scene()
arm, meshes, _, _ = C.import_fbx(S.file(S.spec["actor"]))
S.check([b.name for b in arm.data.bones])
log("actor bones", len(arm.data.bones), "all mapped or listed as unused; unused:", S.unused)
arm.data.pose_position = "REST"
bpy.context.view_layer.update()
P = np.vstack([eval_points(m) for m in meshes])
mw = arm.matrix_world
hd = {b.name: mw @ b.head_local for b in arm.data.bones}
actor = dict(height=C.r(P[:, 2].max() - P[:, 2].min()), floor=C.r(P[:, 2].min()), bones=len(arm.data.bones))
for x in S.sides:
    b = lambda role: S.b(x, role)  # noqa: E731
    thigh = (hd[b("leg")] - hd[b("upleg")]).length
    shin = (hd[b("foot")] - hd[b("leg")]).length
    fv = group_verts(meshes[0], [b("foot"), b("toe")])
    Q = P[fv]
    actor[x] = dict(thigh=C.r(thigh), shin=C.r(shin), leg=C.r(thigh + shin),
                    upperarm=C.r((hd[b("forearm")] - hd[b("upperarm")]).length),
                    forearm=C.r((hd[b("hand")] - hd[b("forearm")]).length),
                    ball_from_ankle=C.r((hd[b("toe")] - hd[b("foot")]).length),
                    foot_len=C.r(float(max(np.ptp(Q[:, 0]), np.ptp(Q[:, 1])))), ankle_z=C.r(hd[b("foot")].z - P[:, 2].min()))
actor["hip_height"] = C.r(hd[S.hips].z - P[:, 2].min())
actor["leg_length"] = C.r((actor["L"]["leg"] + actor["R"]["leg"]) / 2)
actor["arm_length"] = C.r((actor["L"]["upperarm"] + actor["L"]["forearm"] + actor["R"]["upperarm"] + actor["R"]["forearm"]) / 2)
actor["shoulder_height"] = C.r((hd[S.b("L", "upperarm")].z + hd[S.b("R", "upperarm")].z) / 2 - P[:, 2].min())
C.write_json(os.path.join(SD, "actor.json"), actor)
log("actor", {k: v for k, v in actor.items() if k not in S.sides})


# ------------------------------------------------------------------------------------------------ clips
def rung_gap(points, rungs):
    """Smallest (distance from a rung's axis minus its radius) over points (in the source's own axes), with the
    rung's number k (its top k spacings over the floor)."""
    best = (1e9, -1)
    for rw in rungs:
        inside = (points[:, A_] > rw["a0"] - 0.02) & (points[:, A_] < rw["a1"] + 0.02)
        if not inside.any():
            continue
        Q = points[inside]
        d = np.sqrt((Q[:, O_] - rw["plane"]) ** 2 + (Q[:, U_] - rw["z"]) ** 2) - rw["r"]
        g = float(d.min())
        if g < best[0]:
            best = (g, rw["k"])
    return best


def clip(path):
    sc = C.empty_scene()
    a, ms, act, fps = C.import_fbx(path)
    S.check([b.name for b in a.data.bones])
    f0, f1 = (int(round(v)) for v in act.frame_range)
    mesh = ms[0]
    mw = a.matrix_world
    pb = a.pose.bones
    rungs = LAD["rungs"]
    hv = {x: group_verts(mesh, [S.b(x, "hand")] + S.fingers(x) + S.side[x]["finger_tips"]) for x in S.sides}
    fv = {x: group_verts(mesh, [S.b(x, "foot"), S.b(x, "toe")]) for x in S.sides}
    rows = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        P = eval_points(mesh)
        row = dict(f=f - f0, hips=C.r(lad(mw @ pb[S.hips].head)), head=C.r(lad(mw @ pb[S.head].head)))
        for x in S.sides:
            wr = mw @ pb[S.b(x, "hand")].head
            ks = [mw @ pb[S.side[x]["fingers"][f_][0]].head for f_ in ("index", "middle", "ring", "pinky")]
            palm = (wr + sum(ks, Vector()) / 4) / 2
            g, ri = rung_gap(P[hv[x]], rungs)
            row[x + "hand"] = dict(wrist=C.r(lad(wr)), palm=C.r(lad(palm)), gap=C.r(g), rung=ri,
                                   shoulder=C.r(lad(mw @ pb[S.b(x, "upperarm")].head)))
            Q = P[fv[x]]
            lo = Q[np.argmin(Q[:, U_])]
            g2, r2 = rung_gap(Q, rungs)
            row[x + "foot"] = dict(ankle=C.r(lad(mw @ pb[S.b(x, "foot")].head)), ball=C.r(lad(mw @ pb[S.b(x, "toe")].head)),
                                   sole=C.r(lad(lo)), gap=C.r(g2), rung=r2,
                                   knee=C.r(lad(mw @ pb[S.b(x, "leg")].head)), hip=C.r(lad(mw @ pb[S.b(x, "upleg")].head)))
        rows.append(row)
    for x in S.sides:
        for limb, key in (("hand", "palm"), ("foot", "ball")):
            for i, row in enumerate(rows):
                i0, i1 = max(i - 1, 0), min(i + 1, len(rows) - 1)
                d = (Vector(rows[i1][x + limb][key]) - Vector(rows[i0][x + limb][key])).length
                row[x + limb]["speed"] = C.r(d * fps / max(1, i1 - i0), 3)
    return dict(file=os.path.basename(path), fps=fps, n=len(rows), rows=rows)


def runs_of(flags, labels, fps, merge_s, min_s, keep_edges):
    """Frame runs of a contact: gaps of up to merge_s seconds joined when the label (rung) is the same, runs shorter
    than min_s seconds dropped unless they touch the clip's first or last frame (keep_edges)."""
    merge, min_len = C.frames(merge_s, fps), C.frames(min_s, fps)
    out = []
    n = len(flags)
    for a, b in C.runs(flags, 1):
        k = None
        if labels is not None:
            vals = [labels[i] for i in range(a, b + 1)]
            k = max(set(vals), key=vals.count)
        if out and a - out[-1][1] - 1 <= merge and out[-1][2] == k:
            out[-1] = (out[-1][0], b, k)
        else:
            out.append((a, b, k))
    return [o for o in out if o[1] - o[0] + 1 >= min_len or (keep_edges and (o[0] == 0 or o[1] == n - 1))]


def contacts(cd, platform_z):
    """Each hand and foot's contacts: rung (with its number), floor (the ground) or landing (the platform)."""
    ct = S.contacts
    rows, fps = cd["rows"], cd["fps"]
    con = {}
    for x in S.sides:
        h = [rw[x + "hand"] for rw in rows]
        grip = [hh["gap"] < ct["hand_gap_m"] and hh["speed"] < ct["hand_speed_m_s"] for hh in h]
        c = [dict(a=a, b=b, kind="rung", k=k) for a, b, k in
             runs_of(grip, [hh["rung"] for hh in h], fps, ct["merge_gap_s"], ct["min_run_s"], True)]
        if platform_z is not None:
            press = [platform_z - 0.03 < hh["palm"][2] < platform_z + 0.15 and hh["palm"][1] < -ct["palm_beyond_rungs_m"]
                     and hh["gap"] > ct["hand_gap_m"] + 0.005 and hh["speed"] < ct["hand_speed_m_s"] for hh in h]
            c += [dict(a=a, b=b, kind="landing") for a, b, _ in
                  runs_of(press, None, fps, ct["merge_gap_s"], ct["min_run_s"], True)]
        con[x + "_hand"] = sorted(c, key=lambda d: d["a"])
        ft = [rw[x + "foot"] for rw in rows]
        stand = [ff["gap"] < ct["foot_gap_m"] and ff["speed"] < ct["foot_speed_m_s"] for ff in ft]
        c = [dict(a=a, b=b, kind="rung", k=k) for a, b, k in
             runs_of(stand, [ff["rung"] for ff in ft], fps, ct["merge_gap_s"], ct["min_run_s"], True)]
        floor = [ff["sole"][2] < ct["floor_sole_m"] and ff["speed"] < ct["foot_speed_m_s"] for ff in ft]
        c += [dict(a=a, b=b, kind="floor") for a, b, _ in runs_of(floor, None, fps, ct["merge_gap_s"], ct["min_run_s"], True)]
        if platform_z is not None:
            land = [abs(ff["sole"][2] - platform_z) < ct["landing_sole_m"] and ff["ball"][1] < -ct["ball_beyond_rungs_m"]
                    and ff["speed"] < ct["foot_speed_m_s"] for ff in ft]
            c += [dict(a=a, b=b, kind="landing") for a, b, _ in
                  runs_of(land, None, fps, ct["merge_gap_s"], ct["min_run_s"], True)]
        con[x + "_foot"] = sorted(c, key=lambda d: d["a"])
    return con


sp_src = LAD["spacing"]
chain = dict(source=S.name, size=S.size, spacing=sp_src, rung_r=LAD["rung_r"], clips=[])
datas = {}


def measure_entry(c, src):
    """One chain entry measured from the source clip src (its own source, or round 7: its fallback)."""
    cd = clip(S.clip_path(src))
    datas[src] = cd
    C.write_json(os.path.join(SD, "clips", src + ".json"), cd)
    r0, r1 = cd["rows"][0], cd["rows"][-1]
    entry = dict({k: v for k, v in c.items() if k not in ("fallback", "fallback_why")}, source=src, frames=cd["n"],
                 fps=cd["fps"], seconds=round((cd["n"] - 1) / cd["fps"], 4), rise_m=C.r(r1["hips"][2] - r0["hips"][2]))
    plat = None
    if c["kind"] in ("end_top", "start_top"):
        # the landing: the level the feet stand on beyond the rungs at the clip's top end
        row = r1 if c["kind"] == "end_top" else r0
        z = min(row[x + "foot"]["sole"][2] for x in S.sides)
        entry["landing_rung"] = int(round(z / sp_src))
        plat = entry["landing_rung"] * sp_src
    if c["kind"] == "loop":
        entry["rise_rungs"] = int(round(entry["rise_m"] / sp_src))
    entry["contacts"] = contacts(cd, plat)
    log("clip", c["clip"], src, "frames", cd["n"], "fps", cd["fps"], "rise", entry["rise_m"],
        "landing rung", entry.get("landing_rung"), "loop rise", entry.get("rise_rungs"))
    for k, v in entry["contacts"].items():
        log("   ", k, [(d["kind"], d["a"], d["b"], d.get("k")) for d in v])
    return entry


for c in S.chain:
    entry = measure_entry(c, c["source"])
    if c.get("fallback"):
        entry["fallback"] = measure_entry(c, c["fallback"])
        entry["fallback"]["why"] = c.get("fallback_why", "")
    chain["clips"].append(entry)


def end_contacts(entry, at_end):
    n = entry["frames"]
    out = {}
    for key, lst in entry["contacts"].items():
        for d in lst:
            if (at_end and d["b"] == n - 1) or (not at_end and d["a"] == 0):
                out[key] = d
    return out


# how many rungs a transition sits above its loop where they meet: the shift that puts the most limbs held at the
# meeting frame on the same rungs (and the hips at the same height)
by = {c["kind"]: c for c in chain["clips"]}
loops = {c["family"]: c for c in chain["clips"] if c["kind"] == "loop"}
for c in chain["clips"] + [c_["fallback"] for c_ in chain["clips"] if c_.get("fallback")]:
    if c["kind"] == "loop":
        continue
    lp = loops[c["family"]]
    t_end = c["kind"].startswith("start")          # a start clip meets its loop at its end
    a = end_contacts(c, t_end)
    b = end_contacts(lp, not t_end)
    ha = datas[c["source"]]["rows"][-1 if t_end else 0]["hips"][2]
    hb = datas[lp["source"]]["rows"][0 if t_end else -1]["hips"][2]
    best = None
    for k in range(-12, 13):
        same = sum(1 for key in a if key in b and a[key]["kind"] == b[key]["kind"] == "rung" and
                   a[key]["k"] == b[key]["k"] + k)
        dz = abs(ha - (hb + k * sp_src))
        sc_ = (same, -dz)
        if best is None or sc_ > best[0]:
            best = (sc_, k)
    c["meets_loop"] = dict(loop=lp["clip"], at="end" if t_end else "start", rung_shift=best[1],
                           shared_contacts=best[0][0], hips_gap_m=C.r(-best[0][1]))
    log("join", c["clip"], c["meets_loop"])
# round 7: a chain.json from an earlier run with other clips is kept beside the new one (source/chain-<its clips'
# date>.json), so a change of clips (round 7's step-on) doesn't lose the earlier measurements
_old = os.path.join(SD, "chain.json")
if os.path.exists(_old):
    _prev = C.read_json(_old)
    if [c_["source"] for c_ in _prev.get("clips", [])] != [c_["source"] for c_ in chain["clips"]]:
        _keep = os.path.join(SD, "chain-%s.json" % time.strftime("%Y%m%d-%H%M%S", time.localtime(os.path.getmtime(_old))))
        if not os.path.exists(_keep):
            C.write_json(_keep, _prev)
            log("kept the earlier chain (other clips) as", C.rel(_keep))
C.write_json(os.path.join(SD, "chain.json"), chain)
try:
    txt = pdf_text(S.file(S.spec["pdf"])) if S.spec.get("pdf") else ""
except Exception as e:  # noqa: BLE001
    txt = "could not read: %r" % e
with open(os.path.join(SD, "pdf_text.txt"), "w") as f:
    f.write(txt + "\n")
log("pdf text lines", txt.count("\n") + 1)
log.done()
