"""build_rig.py: Build the 85-joint rig-map 1 skeleton (exact Skywright/Rafi hierarchy with 15 finger
bones per hand, L_/R_PalmSocket & PinchSocket, twist & elbow/knee share bones, and exact L_Eye,
R_Eye, Jaw face bones) fitted anatomically from each character's reshaped CC0 body mesh face sets.

Skins:
  - <char>_body: Blender bone-heat + anatomical finger/face/foot separation + smooth zone blending +
                 elbow/knee share splits + upperarm/forearm/thigh/calf/neck twist splits +
                 harmonic carved Jaw weights (f40_jaw recipe) + exact L/R mirror symmetry +
                 strict cap-4 & normalize!
  - <char>_eyes: 100% L_Eye (+X) / R_Eye (-X)
  - <char>_mouth: exact Head (upper teeth/gums) & Jaw (lower teeth/gums + tongue)
  - hair / brows / cap / moustache: 100% Head (moustache moves cleanly with upper-lip morphs)
  - orin_beard: smooth KDTree transfer from body's Head/Jaw weights (moves naturally when talking!)
  - garments (shirt, trousers, waistcoat, apron, pocket, towel): KDTree transfer + clean skirt/hip drape
  - shoes/clogs: rigid L_/R_Foot behind ball, smooth transition at ball to L_/R_ToeBase
  - rigid props (cravat, buttons/belt, loupe/watch/key/garters, rolling pin): rigid single-bone islands!

Usage:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_rig.py -- orin
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_rig.py -- plum
"""
import os
import sys
import math
import json
import heapq
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from common import RAW_DIR, RUN_DIR, save_blend, smoothstep, render_single_view
from reshape_body import FS_HEAD, FS_NECK, FS_CHEST, FS_BELLY, FS_SHOULDER, FS_UPPERARM, FS_FOREARM, FS_HAND, FS_THIGH, FS_CALF, FS_FOOT

FWD = np.array([0.0, -1.0, 0.0], dtype=np.float64)
UP  = np.array([0.0,  0.0, 1.0], dtype=np.float64)
LEFT = np.array([1.0, 0.0, 0.0], dtype=np.float64)


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else np.array([0.0, 1.0, 0.0], dtype=np.float64)


def mirror_pt(p):
    q = np.asarray(p, dtype=np.float64).copy()
    q[0] = -q[0]
    return q


def frame_from(y, ref, ref_axis="X"):
    y = unit(y)
    r = np.asarray(ref, dtype=np.float64)
    r = r - np.dot(r, y) * y
    if np.linalg.norm(r) < 1e-6:
        r = np.array([0.0, 0.0, 1.0]) if abs(y[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        r = r - np.dot(r, y) * y
    r = unit(r)
    if ref_axis == "X":
        x = r
        z = unit(np.cross(x, y))
    else:
        z = r
        x = unit(np.cross(y, z))
    return np.column_stack([x, y, z])


def read_body_topology(body):
    me = body.data
    n = len(me.vertices)
    co = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    fs_attr = me.attributes.get(".sculpt_face_set")
    vfs = [set() for _ in range(n)]
    if fs_attr:
        for pi, p in enumerate(me.polygons):
            fid = int(fs_attr.data[pi].value)
            for vi in p.vertices:
                vfs[vi].add(fid)
    nb = [set() for _ in range(n)]
    edges = []
    for e in me.edges:
        a, b = e.vertices[0], e.vertices[1]
        nb[a].add(b)
        nb[b].add(a)
        edges.append((a, b))
    nb = [sorted(s) for s in nb]
    edges = np.array(edges, dtype=np.int32)
    return co, vfs, nb, edges


def find_mirror_map(co):
    n = len(co)
    kd = KDTree(n)
    for i in range(n):
        kd.insert(Vector(co[i]), i)
    kd.balance()
    mi = np.arange(n, dtype=np.int32)
    for i in range(n):
        _, idx, _ = kd.find(Vector((-co[i, 0], co[i, 1], co[i, 2])))
        mi[i] = idx
    return mi


def geodesic_dist(co, nb, seeds, limit=0.25, allowed=None):
    n = len(co)
    dist = np.full(n, np.inf, dtype=np.float64)
    h = []
    for s in seeds:
        s = int(s)
        dist[s] = 0.0
        heapq.heappush(h, (0.0, s))
    while h:
        d, a = heapq.heappop(h)
        if d > dist[a] or d > limit:
            continue
        pa = co[a]
        for b in nb[a]:
            if allowed is not None and not allowed[b]:
                continue
            nd = d + float(np.linalg.norm(pa - co[b]))
            if nd < dist[b] and nd <= limit:
                dist[b] = nd
                heapq.heappush(h, (nd, b))
    return dist


def extract_anatomical_joints(body, co, vfs, nb, lm):
    """Derive exact anatomical joint centers from reshaped GEO-body_male_stylized face sets (r10_skeleton rules)."""
    n = len(co)
    side_of = np.sign(co[:, 0])
    H = float(lm.get("dressed_height_m", co[:, 2].max() - co[:, 2].min()))

    def border(a, b, s=1):
        if s == 0:
            return np.array([i for i in range(n) if a in vfs[i] and b in vfs[i]], dtype=np.int32)
        return np.array([i for i in range(n) if a in vfs[i] and b in vfs[i] and side_of[i] == s], dtype=np.int32)

    def layers(start, keep, maxn=60):
        cur = set(int(i) for i in start)
        seen = set(cur)
        out = [sorted(cur)]
        for _ in range(maxn):
            nxt = {w for v in cur for w in nb[v] if w not in seen and keep(w)}
            if not nxt:
                break
            seen |= nxt
            cur = nxt
            out.append(sorted(cur))
        return out

    J = {}
    crotch_pts = co[(np.abs(co[:, 0]) < 0.015) & (co[:, 2] > 0.30) & (co[:, 2] < 0.90)]
    crotch_z = float(crotch_pts[:, 2].min()) if len(crotch_pts) else float(lm["crotch_z"])
    hip_ring = border(258, 256, 1)
    hc = co[hip_ring].mean(axis=0)
    J["hip"] = np.array([hc[0], hc[1], crotch_z + 0.045 * H])

    foot_sets = set(range(288, 330))
    leg = layers(border(257, 288, 1), keep=lambda i: co[i, 0] > 0 and not (vfs[i] & foot_sets), maxn=60)
    k_border = next((k for k, r in enumerate(leg) if 256 in set().union(*[vfs[i] for i in r])), len(leg) // 2)
    J["knee"] = co[leg[min(k_border + 1, len(leg) - 1)]].mean(axis=0)

    footside = layers(border(257, 288, 1), keep=lambda i: co[i, 0] > 0 and (vfs[i] & foot_sets) and not (vfs[i] & {257}), maxn=8)
    ankle_ring = footside[min(5, len(footside) - 1)]
    J["ankle"] = co[ankle_ring].mean(axis=0)
    # Place ankle at realistic height inside shoe (~0.075 m for Orin, ~0.072 m for Plum)
    J["ankle"][2] = max(0.068, float(J["ankle"][2]))

    # Foot ball & toe tip from actual shoe sole (since shoes cover bare feet!)
    shoe_obj = bpy.data.objects.get(f"{lm['char_id']}_shoes")
    if shoe_obj is not None:
        s_co = np.array([v.co[:] for v in shoe_obj.data.vertices], dtype=np.float64)
        s_L = s_co[s_co[:, 0] > 0.0]
        sx_mid = float(0.5 * (s_L[:, 0].min() + s_L[:, 0].max()))
        sy_back = float(s_L[:, 1].max())
        sy_front = float(s_L[:, 1].min())
        slen = sy_back - sy_front
        # Ball at 68% forward from heel back, height ~0.025 m; toe tip at front of shoe sole
        J["heel"] = np.array([sx_mid, sy_back - 0.015, 0.0])
        J["ball"] = np.array([sx_mid, sy_back - 0.68 * slen, 0.024])
        J["ball_ground"] = np.array([sx_mid, sy_back - 0.68 * slen, 0.0])
        J["toe_tip"] = np.array([sx_mid, sy_front + 0.008, 0.020])
        J["toe_ground"] = np.array([sx_mid, sy_front + 0.008, 0.0])
        J["ankle"][0] = sx_mid
        J["ankle"][1] = sy_back - 0.24 * slen
    else:
        fb = lm["foot_L_bbox"]
        sx_mid = 0.5 * (fb["min"][0] + fb["max"][0])
        J["heel"] = np.array([sx_mid, fb["max"][1], 0.0])
        J["ball"] = np.array([sx_mid, fb["min"][1] + 0.055, 0.024])
        J["ball_ground"] = np.array([sx_mid, fb["min"][1] + 0.055, 0.0])
        J["toe_tip"] = np.array([sx_mid, fb["min"][1], 0.018])
        J["toe_ground"] = np.array([sx_mid, fb["min"][1], 0.0])

    # Neck & head
    nk_b = border(6, 259, 0)
    nk_base = co[nk_b].mean(axis=0)
    top_idx = np.array([i for i in range(n) if 6 in vfs[i] and (vfs[i] & FS_HEAD)], dtype=np.int32)
    J["neck_base"] = np.array([0.0, nk_base[1], nk_base[2]])
    J["neck_top"] = np.array([0.0, co[top_idx, 1].mean(), co[top_idx, 2].mean()])

    # Shoulder, elbow, wrist
    sh_b = co[border(260, 263, 1)].mean(axis=0)
    el_b = co[border(263, 262, 1)].mean(axis=0)
    wr_b = co[border(262, 273, 1)].mean(axis=0)
    # Pull shoulder joint slightly inward & down into the deltoid socket for clean rotation (r10 sphere rule!)
    sh_in = sh_b.copy()
    sh_in[0] -= 0.022
    sh_in[2] -= 0.014
    J["shoulder"] = sh_in
    J["elbow"] = el_b
    J["wrist"] = wr_b

    # All 5 finger chains from exact CC0 face sets!
    FINGERS = ["thumb", "index", "middle", "ring", "pinky"]
    palm = np.array([i for i in range(n) if 273 in vfs[i] and side_of[i] == 1], dtype=np.int32)
    segsets = [272] + list(range(274, 287)) + [359]
    seg_pts = {t: np.array([i for i in range(n) if t in vfs[i] and side_of[i] == 1], dtype=np.int32) for t in segsets}
    seg_pts = {t: v for t, v in seg_pts.items() if len(v)}
    palm_set = set(palm.tolist())
    sets_v = {t: set(v.tolist()) for t, v in seg_pts.items()}
    prox = [t for t in seg_pts if len(sets_v[t] & palm_set) >= 7]
    chains = []
    for p in prox:
        chain = [p]
        used = {p}
        while True:
            nxt = [(len(sets_v[chain[-1]] & sets_v[t]), t) for t in seg_pts if t not in used and t not in prox]
            nxt = [a for a in nxt if a[0] >= 7]
            if not nxt:
                break
            nxt.sort(reverse=True)
            chain.append(nxt[0][1])
            used.add(nxt[0][1])
        chains.append(chain)
    bases = {c[0]: co[border(273, c[0], 1)].mean(axis=0) for c in chains}
    bc = np.array([bases[c[0]] for c in chains])
    far = [np.linalg.norm(bc - b, axis=1).sum() for b in bc]
    ti_ = int(np.argmax(far))
    thumb = chains[ti_]
    rest_ch = [c for k, c in enumerate(chains) if k != ti_]
    tb = bases[thumb[0]]
    rest_ch.sort(key=lambda c: np.linalg.norm(bases[c[0]] - tb))

    J["finger_sets"] = {}
    for name, c in zip(FINGERS, [thumb] + rest_ch):
        pts = [bases[c[0]]]
        for a, b in zip(c[:-1], c[1:]):
            pts.append(co[border(a, b, 1)].mean(axis=0))
        last = seg_pts[c[-1]]
        dd = np.linalg.norm(co[last] - pts[-1], axis=1)
        pts.append(co[last[np.argmax(dd)]])
        if name == "thumb":
            J["thumb"] = [np.asarray(p, dtype=np.float64) for p in pts]
        else:
            web, pip, dip, tip = [np.asarray(p, dtype=np.float64) for p in pts]
            mcp = web - 0.35 * (pip - web)
            J[name] = [mcp, pip, dip, tip]
        J["finger_sets"][name] = c
    J["palm_pts"] = palm

    # Hand dorsal & palm socket
    Pp = co[palm]
    pc = Pp.mean(axis=0)
    _, _, Vt = np.linalg.svd(Pp - pc)
    dorsal = Vt[2].copy()
    if (J["thumb"][3] - pc) @ dorsal > 0:
        dorsal = -dorsal
    J["dorsal_L"] = unit(dorsal)
    # PalmSocket on palm skin center, PinchSocket midway between thumb tip & index tip
    palm_skin = Pp[np.argmin((Pp - pc) @ J["dorsal_L"])]
    J["palm_socket"] = pc - J["dorsal_L"] * (abs(float((palm_skin - pc) @ J["dorsal_L"])) + 0.004)
    J["pinch_socket"] = 0.5 * (J["thumb"][3] + J["index"][3])

    # Eyes & Jaw hinge
    J["eye_L"] = np.array(lm["eye_L"], dtype=np.float64)
    J["eye_R"] = np.array(lm["eye_R"], dtype=np.float64)
    ears = np.array([i for i in range(n) if 29 in vfs[i] and co[i, 0] > 0], dtype=np.int32)
    ez0, ez1 = float(co[ears, 2].min()), float(co[ears, 2].max())
    zh = ez0 + 0.40 * (ez1 - ez0)
    front_ear = ears[np.abs(co[ears, 2] - zh) < 0.012]
    y_ear_front = float(co[front_ear, 1].min()) if len(front_ear) else float(np.median(co[ears, 1])) - 0.02
    J["jaw_hinge"] = np.array([0.0, y_ear_front - 0.008, zh])
    J["chin"] = np.array(lm["chin"], dtype=np.float64)

    # Torso centerline Y at spine fractions
    def torso_mid_y(z):
        band = co[(np.abs(co[:, 0]) < 0.03) & (np.abs(co[:, 2] - z) < 0.035)]
        if len(band) < 4:
            return float(J["hip"][1])
        return float(0.5 * (band[:, 1].min() + band[:, 1].max()))

    J["torso_mid_y"] = torso_mid_y
    return J


def build_bone_spec(J):
    """Build exact 85-bone table (name -> {head, tail, frame, parent, deform}) with exact mirror symmetry."""
    hipc = np.array([0.0, J["hip"][1], J["hip"][2]])
    z0, z1 = J["hip"][2], J["neck_base"][2]
    tmid = J["torso_mid_y"]

    def spine_pt(f):
        z = z0 + f * (z1 - z0)
        return np.array([0.0, tmid(z), z])

    P = {}
    P["BoneRoot"] = hipc.copy()
    P["Hip"] = hipc + np.array([0.0, 0.0, 0.010])
    P["Pelvis"] = np.array([0.0, hipc[1], z0 + 0.06 * (z1 - z0)])
    P["Waist"] = spine_pt(0.24)
    P["Spine01"] = spine_pt(0.48)
    P["Spine02"] = spine_pt(0.74)
    P["NeckTwist01"] = J["neck_base"].copy()
    P["Head"] = J["neck_top"].copy()
    P["NeckTwist02"] = 0.5 * (P["NeckTwist01"] + P["Head"])
    P["FacialBone"] = 0.5 * (J["eye_L"] + J["eye_R"])
    P["L_Eye"] = J["eye_L"].copy()
    P["R_Eye"] = J["eye_R"].copy()
    P["Jaw"] = J["jaw_hinge"].copy()

    clav_z = z0 + 0.88 * (z1 - z0)
    for S, sg in (("L", 1), ("R", -1)):
        m = (lambda p: np.asarray(p, float).copy()) if sg == 1 else mirror_pt
        P[f"{S}_Clavicle"] = m(np.array([0.28 * J["shoulder"][0], J["neck_base"][1] - 0.010, clav_z]))
        P[f"{S}_Upperarm"] = m(J["shoulder"])
        P[f"{S}_Forearm"] = m(J["elbow"])
        P[f"{S}_UpperarmTwist01"] = m(0.5 * (J["shoulder"] + J["elbow"]))
        P[f"{S}_UpperarmTwist02"] = m(J["shoulder"] + 0.16 * (J["elbow"] - J["shoulder"]))
        P[f"{S}_ElbowShareBone"] = m(J["elbow"])
        P[f"{S}_Hand"] = m(J["wrist"])
        P[f"{S}_ForearmTwist01"] = m(0.5 * (J["elbow"] + J["wrist"]))
        P[f"{S}_ForearmTwist02"] = m(J["elbow"] + 0.84 * (J["wrist"] - J["elbow"]))
        P[f"{S}_PalmSocket"] = m(J["palm_socket"])
        P[f"{S}_PinchSocket"] = m(J["pinch_socket"])
        for fn, tn in (("thumb", "Thumb"), ("index", "Index"), ("middle", "Mid"), ("ring", "Ring"), ("pinky", "Pinky")):
            for k in range(3):
                P[f"{S}_{tn}{k + 1}"] = m(J[fn][k])
        P[f"{S}_Thigh"] = m(J["hip"])
        P[f"{S}_Calf"] = m(J["knee"])
        P[f"{S}_ThighTwist01"] = m(0.5 * (J["hip"] + J["knee"]))
        P[f"{S}_ThighTwist02"] = m(J["hip"] + 0.16 * (J["knee"] - J["hip"]))
        P[f"{S}_KneeShareBone"] = m(J["knee"])
        P[f"{S}_Foot"] = m(J["ankle"])
        P[f"{S}_CalfTwist01"] = m(0.5 * (J["knee"] + J["ankle"]))
        P[f"{S}_CalfTwist02"] = m(J["knee"] + 0.84 * (J["ankle"] - J["knee"]))
        P[f"{S}_ToeBase"] = m(J["ball"])

    PARENTS = {
        "BoneRoot": None, "Hip": "BoneRoot", "Pelvis": "Hip", "Waist": "Pelvis",
        "Spine01": "Waist", "Spine02": "Spine01", "NeckTwist01": "Spine02",
        "NeckTwist02": "NeckTwist01", "Head": "NeckTwist02",
        "FacialBone": "Head", "L_Eye": "Head", "R_Eye": "Head", "Jaw": "Head",
    }
    for S in ("L", "R"):
        PARENTS.update({
            f"{S}_Clavicle": "Spine02",
            f"{S}_Upperarm": f"{S}_Clavicle",
            f"{S}_UpperarmTwist01": f"{S}_Upperarm",
            f"{S}_UpperarmTwist02": f"{S}_Upperarm",
            f"{S}_ElbowShareBone": f"{S}_Upperarm",
            f"{S}_Forearm": f"{S}_Upperarm",
            f"{S}_ForearmTwist01": f"{S}_Forearm",
            f"{S}_ForearmTwist02": f"{S}_Forearm",
            f"{S}_Hand": f"{S}_Forearm",
            f"{S}_PalmSocket": f"{S}_Hand",
            f"{S}_PinchSocket": f"{S}_Hand",
            f"{S}_Thigh": "Pelvis",
            f"{S}_ThighTwist01": f"{S}_Thigh",
            f"{S}_ThighTwist02": f"{S}_Thigh",
            f"{S}_KneeShareBone": f"{S}_Thigh",
            f"{S}_Calf": f"{S}_Thigh",
            f"{S}_CalfTwist01": f"{S}_Calf",
            f"{S}_CalfTwist02": f"{S}_Calf",
            f"{S}_Foot": f"{S}_Calf",
            f"{S}_ToeBase": f"{S}_Foot",
        })
        for tn in ("Thumb", "Index", "Mid", "Ring", "Pinky"):
            PARENTS[f"{S}_{tn}1"] = f"{S}_Hand"
            PARENTS[f"{S}_{tn}2"] = f"{S}_{tn}1"
            PARENTS[f"{S}_{tn}3"] = f"{S}_{tn}2"

    NON_DEFORM = {"BoneRoot", "Hip", "FacialBone", "L_PalmSocket", "R_PalmSocket", "L_PinchSocket", "R_PinchSocket"}

    # Build clean anatomical local frames & tails for all 85 bones!
    BONES = {}

    def add_bone(nm, head, tail, ref, ref_axis="X"):
        head = np.asarray(head, float)
        tail = np.asarray(tail, float)
        if np.linalg.norm(tail - head) < 0.008:
            tail = head + unit(tail - head if np.linalg.norm(tail - head) > 1e-6 else UP) * 0.03
        F = frame_from(tail - head, ref, ref_axis)
        BONES[nm] = {
            "head": head,
            "tail": tail,
            "frame": F,
            "parent": PARENTS[nm],
            "deform": nm not in NON_DEFORM,
        }

    # Core spine: +Y up along spine, +X left (+1,0,0), +Z forward (0,-1,0)
    add_bone("BoneRoot", P["BoneRoot"], P["BoneRoot"] + np.array([0.0, 0.0, 0.08]), LEFT, "X")
    add_bone("Hip", P["Hip"], P["Hip"] + np.array([0.0, 0.0, 0.07]), LEFT, "X")
    add_bone("Pelvis", P["Pelvis"], P["Waist"], LEFT, "X")
    add_bone("Waist", P["Waist"], P["Spine01"], LEFT, "X")
    add_bone("Spine01", P["Spine01"], P["Spine02"], LEFT, "X")
    add_bone("Spine02", P["Spine02"], P["NeckTwist01"], LEFT, "X")
    add_bone("NeckTwist01", P["NeckTwist01"], P["NeckTwist02"], LEFT, "X")
    add_bone("NeckTwist02", P["NeckTwist02"], P["Head"], LEFT, "X")
    add_bone("Head", P["Head"], P["Head"] + np.array([0.0, 0.0, 0.16]), LEFT, "X")
    add_bone("FacialBone", P["FacialBone"], P["FacialBone"] + np.array([0.0, -0.04, 0.0]), LEFT, "X")
    # EXACT face-joints.md convention:
    # Eyes: +Y out of face (FWD), +X to character's left (LEFT)
    add_bone("L_Eye", P["L_Eye"], P["L_Eye"] + FWD * 0.04, LEFT, "X")
    add_bone("R_Eye", P["R_Eye"], P["R_Eye"] + FWD * 0.04, LEFT, "X")
    # Jaw: +Y from hinge to chin, +X to character's left (positive +X opens mouth!)
    add_bone("Jaw", P["Jaw"], J["chin"], LEFT, "X")

    for S, sg in (("L", 1), ("R", -1)):
        m = (lambda p: np.asarray(p, float).copy()) if sg == 1 else mirror_pt
        dorsal = J["dorsal_L"] if sg == 1 else mirror_pt(J["dorsal_L"])

        # Arms: +Y along limb, +X forward-ish (or dorsal Z) so L/R bends are clean and intuitive!
        # Using +Z = -FWD (+Y world, back) on arms/clavicles:
        # Check: Upperarm points down-and-out. With Z = back (+Y), positive X raises arm forward, Z raises sideways!
        BACK = np.array([0.0, 1.0, 0.0])
        add_bone(f"{S}_Clavicle", P[f"{S}_Clavicle"], P[f"{S}_Upperarm"], BACK, "Z")
        ua_dir = unit(P[f"{S}_Forearm"] - P[f"{S}_Upperarm"])
        add_bone(f"{S}_Upperarm", P[f"{S}_Upperarm"], P[f"{S}_Forearm"], BACK, "Z")
        add_bone(f"{S}_UpperarmTwist01", P[f"{S}_UpperarmTwist01"], P[f"{S}_UpperarmTwist01"] + ua_dir * 0.06, BACK, "Z")
        add_bone(f"{S}_UpperarmTwist02", P[f"{S}_UpperarmTwist02"], P[f"{S}_UpperarmTwist02"] + ua_dir * 0.06, BACK, "Z")
        fa_dir = unit(P[f"{S}_Hand"] - P[f"{S}_Forearm"])
        add_bone(f"{S}_ElbowShareBone", P[f"{S}_ElbowShareBone"], P[f"{S}_ElbowShareBone"] + 0.5 * (ua_dir + fa_dir) * 0.05, BACK, "Z")
        add_bone(f"{S}_Forearm", P[f"{S}_Forearm"], P[f"{S}_Hand"], BACK, "Z")
        add_bone(f"{S}_ForearmTwist01", P[f"{S}_ForearmTwist01"], P[f"{S}_ForearmTwist01"] + fa_dir * 0.06, BACK, "Z")
        add_bone(f"{S}_ForearmTwist02", P[f"{S}_ForearmTwist02"], P[f"{S}_ForearmTwist02"] + fa_dir * 0.06, BACK, "Z")

        # Hand & Sockets: +Y toward middle finger, +Z = dorsal (out of back of hand)
        hand_dir = unit(P[f"{S}_Mid1"] - P[f"{S}_Hand"])
        add_bone(f"{S}_Hand", P[f"{S}_Hand"], P[f"{S}_Mid1"], dorsal, "Z")
        # PalmSocket: +Y toward middle finger, +Z OUT of palm (-dorsal!)
        add_bone(f"{S}_PalmSocket", P[f"{S}_PalmSocket"], P[f"{S}_PalmSocket"] + hand_dir * 0.04, -dorsal, "Z")
        add_bone(f"{S}_PinchSocket", P[f"{S}_PinchSocket"], P[f"{S}_PinchSocket"] + hand_dir * 0.03, -dorsal, "Z")

        # 15 Finger bones per hand: +Y along phalanx, +Z = dorsal (back of hand)!
        # Note: for thumb, curl axis is roughly toward palm center (perpendicular to thumb plane)
        for fn, tn in (("thumb", "Thumb"), ("index", "Index"), ("middle", "Mid"), ("ring", "Ring"), ("pinky", "Pinky")):
            fpts = [m(p) for p in J[fn]]
            ref_z = dorsal if fn != "thumb" else unit(dorsal * 0.5 + np.array([sg * 0.85, 0.0, 0.2]))
            for k in range(3):
                add_bone(f"{S}_{tn}{k + 1}", fpts[k], fpts[k + 1], ref_z, "Z")

        # Legs: +Y down along leg, +X = LEFT (+1, 0, 0)!
        # Check: negative X swings thigh FORWARD, positive X bends knee BACKWARD, negative X flexes ankle UP!
        th_dir = unit(P[f"{S}_Calf"] - P[f"{S}_Thigh"])
        cf_dir = unit(P[f"{S}_Foot"] - P[f"{S}_Calf"])
        add_bone(f"{S}_Thigh", P[f"{S}_Thigh"], P[f"{S}_Calf"], LEFT, "X")
        add_bone(f"{S}_ThighTwist01", P[f"{S}_ThighTwist01"], P[f"{S}_ThighTwist01"] + th_dir * 0.08, LEFT, "X")
        add_bone(f"{S}_ThighTwist02", P[f"{S}_ThighTwist02"], P[f"{S}_ThighTwist02"] + th_dir * 0.08, LEFT, "X")
        add_bone(f"{S}_KneeShareBone", P[f"{S}_KneeShareBone"], P[f"{S}_KneeShareBone"] + 0.5 * (th_dir + cf_dir) * 0.06, LEFT, "X")
        add_bone(f"{S}_Calf", P[f"{S}_Calf"], P[f"{S}_Foot"], LEFT, "X")
        add_bone(f"{S}_CalfTwist01", P[f"{S}_CalfTwist01"], P[f"{S}_CalfTwist01"] + cf_dir * 0.08, LEFT, "X")
        add_bone(f"{S}_CalfTwist02", P[f"{S}_CalfTwist02"], P[f"{S}_CalfTwist02"] + cf_dir * 0.08, LEFT, "X")
        add_bone(f"{S}_Foot", P[f"{S}_Foot"], P[f"{S}_ToeBase"], LEFT, "X")
        add_bone(f"{S}_ToeBase", P[f"{S}_ToeBase"], m(J["toe_tip"]), LEFT, "X")

    return BONES


def create_armature(name, BONES):
    arm_data = bpy.data.armatures.new(name + "_Armature")
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for nm, spec in BONES.items():
        eb = arm_data.edit_bones.new(nm)
        eb.head = Vector(spec["head"])
        eb.tail = Vector(spec["tail"])
        # Align exact roll from anatomical frame's Z column!
        eb.align_roll(Vector(spec["frame"][:, 2]))
        eb.use_deform = spec["deform"]
        eb.use_connect = False
        ebones[nm] = eb

    for nm, spec in BONES.items():
        if spec["parent"] is not None:
            ebones[nm].parent = ebones[spec["parent"]]

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.show_in_front = True
    return arm_obj


def set_vertex_weights(obj, weights_dict):
    """Replace all bone vertex groups on obj from {bone_name: np.ndarray(n)}."""
    # Keep anatomical non-bone helper groups (lip_seam, eyelid_L, etc.) untouched if needed!
    me = obj.data
    n = len(me.vertices)
    for bname, arr in weights_dict.items():
        if bname in obj.vertex_groups:
            obj.vertex_groups.remove(obj.vertex_groups[bname])
        nz = np.where(arr > 1e-4)[0]
        if len(nz) == 0:
            continue
        vg = obj.vertex_groups.new(name=bname)
        for vi in nz:
            vg.add([int(vi)], float(arr[vi]), "REPLACE")


def cap_and_normalize(W, max_inf=4):
    names = sorted(W.keys())
    n = len(next(iter(W.values())))
    M = np.stack([W[k] for k in names], axis=1)
    M[M < 1e-4] = 0.0
    order = np.argsort(-M, axis=1)
    keep = np.zeros_like(M, dtype=bool)
    rows = np.arange(n)[:, None]
    keep[rows, order[:, :max_inf]] = True
    M = np.where(keep, M, 0.0)
    tot = M.sum(axis=1, keepdims=True)
    # Fallback for any zero-weight vertex: put 1.0 on Pelvis or first bone
    zero = (tot[:, 0] < 1e-8)
    if np.any(zero):
        fb_i = names.index("Pelvis") if "Pelvis" in names else 0
        M[zero, fb_i] = 1.0
        tot = M.sum(axis=1, keepdims=True)
    M /= tot
    return {names[j]: M[:, j] for j in range(len(names))}


def flip_bone(nm):
    if nm.startswith("L_"):
        return "R_" + nm[2:]
    if nm.startswith("R_"):
        return "L_" + nm[2:]
    return nm


def symmetrize_weights(W, mi):
    out = {}
    for k in W:
        fk = flip_bone(k)
        if fk in W:
            out[k] = 0.5 * (W[k] + W[fk][mi])
        else:
            out[k] = W[k].copy()
    return out


def carve_jaw_weights(co, vfs, nb, mi, BONES, W):
    """Carve clean, connected, tear-free anatomical Jaw weights out of Head using the TRUE outer/inner
    lip rims on GEO-body_male_stylized:
      - border(44, 47) = upper lip inner wet line (FS 44 outer upper lip <-> FS 47 inner upper mouth roof)
      - border(46, 48) = lower lip inner wet line (FS 46 outer lower lip <-> FS 48 inner lower mouth floor)
    Guarantees:
      - Upper lip & upper mouth roof: Jaw == 0.0 at center, smoothly rising to wc=0.36 at mouth corners
      - Lower lip, lower mouth floor & chin: Jaw == 1.0 at center (matching lower teeth/gums 1-to-1!),
        smoothly tapering to wc=0.36 at mouth corners so corners stretch cleanly without tearing!
      - Back throat (FS 49): smooth Head -> Jaw vertical blend!
    """
    n = len(co)
    Hh = BONES["Jaw"]["head"]
    chin = BONES["Jaw"]["tail"]

    # True anatomical lip wet rims!
    rim_u = np.array([i for i in range(n) if 44 in vfs[i] and 47 in vfs[i]], dtype=np.int32)
    rim_l = np.array([i for i in range(n) if 46 in vfs[i] and 48 in vfs[i]], dtype=np.int32)
    inner_u = np.array([47 in s for s in vfs], dtype=bool)
    inner_l = np.array([48 in s for s in vfs], dtype=bool)
    bag = np.array([49 in s for s in vfs], dtype=bool)
    inner_all = inner_u | inner_l | bag

    # Grow outer upper & lower lip rings (rings 0..4 strictly on FS 44 / FS 46!)
    def grow_rings(seeds, allowed_fs, max_r=4):
        rid = np.full(n, -1, dtype=np.int32)
        cur = set(int(i) for i in seeds)
        for s in cur:
            rid[s] = 0
        for r in range(1, max_r + 1):
            nxt = set()
            for a in cur:
                for b in nb[a]:
                    if rid[b] < 0 and (allowed_fs in vfs[b]):
                        nxt.add(b)
            for b in nxt:
                rid[b] = r
            cur = nxt
        return rid

    ring_u = grow_rings(rim_u, 44, max_r=5)
    ring_l = grow_rings(rim_l, 46, max_r=5)

    # True outer mouth corner (+X left side)
    cor_u_L = co[rim_u[np.argmax(co[rim_u, 0])]]
    cor_l_L = co[rim_l[np.argmax(co[rim_l, 0])]]
    corner_L = 0.5 * (cor_u_L + cor_l_L)
    x_max = max(0.024, float(corner_L[0]))

    # Smooth corner blend fraction (upper lip & lower lip meet at EXACT same weight wc at mouth corner!)
    wc = 0.36
    tau = np.clip(np.abs(co[:, 0]) / x_max, 0.0, 1.0)
    j_up_profile = wc * (smoothstep(tau, 0.52, 1.0) ** 1.6)
    j_lo_profile = 1.0 - (1.0 - wc) * (smoothstep(tau, 0.48, 1.0) ** 1.4)

    # 1. Base outer cheek/jaw geometric falloff from Jaw hinge through true outer mouth corner
    c_vec = corner_L - Hh
    c_vec[0] = 0.0
    c_hat = unit(c_vec)
    n_down = np.array([0.0, -c_hat[2], c_hat[1]])
    if n_down[2] > 0:
        n_down = -n_down
    sd = (co - Hh) @ n_down
    plane = smoothstep(sd, -0.015, 0.015)
    fwd = -(co[:, 1] - Hh[1])
    along = smoothstep(fwd, 0.010, 0.052)
    chin_z = float(chin[2]) - 0.008
    ang_z = float(Hh[2]) - 0.032
    zb = chin_z + (ang_z - chin_z) * smoothstep((co[:, 1] - chin[1]) / max(0.05, Hh[1] - chin[1]), 0.0, 1.0)
    under = 1.0 - smoothstep(zb - co[:, 2], 0.002, 0.034)
    j = plane * along * under
    # Hard safety cap: nothing above cheekbone/nose level EVER moves with Jaw!
    j *= smoothstep(co[:, 2], corner_L[2] + 0.030, corner_L[2] + 0.004)

    # 2. Pin outer upper lip (rings 0..4 on FS 44 within mouth width) strictly to Head (0 at center -> wc at corner!)
    outer_u_pin = (ring_u >= 0) & (ring_u <= 4) & (np.abs(co[:, 0]) <= x_max * 1.06)
    outer_l_pin = (ring_l >= 0) & (ring_l <= 4) & (np.abs(co[:, 0]) <= x_max * 1.06)
    j[outer_u_pin] = j_up_profile[outer_u_pin]
    j[outer_l_pin] = j_lo_profile[outer_l_pin]

    # 3. Skin ENTIRE inner mouth cavity (FS 47 upper roof, FS 48 lower floor, FS 49 throat) cleanly!
    # border(47, 48) is the inner cheek crease running backward from the mouth corner -> pin it smoothly to wc!
    cheek_seam = np.array([i for i in range(n) if 47 in vfs[i] and 48 in vfs[i]], dtype=np.int32)
    d_seam = geodesic_dist(co, nb, cheek_seam, limit=0.06) if len(cheek_seam) else np.full(n, np.inf)
    seam_w = 1.0 - smoothstep(d_seam, 0.002, 0.022)
    # Upper inner mouth (FS 47): 0 on palate/upper vestibule, blending smoothly to wc at cheek seam & mouth corner!
    j_in_u = np.maximum(j_up_profile, wc * seam_w)
    # Lower inner mouth (FS 48): 1.0 on floor/lower vestibule, blending smoothly to wc at cheek seam & mouth corner!
    j_in_l = 1.0 - (1.0 - wc) * np.maximum(smoothstep(tau, 0.48, 1.0) ** 1.4, seam_w)
    j[inner_u & (~inner_l)] = j_in_u[inner_u & (~inner_l)]
    j[inner_l & (~inner_u)] = j_in_l[inner_l & (~inner_u)]
    if len(cheek_seam):
        j[cheek_seam] = wc
    # Back throat (FS 49): smooth vertical blend from Head (top) to Jaw (bottom)!
    b4749 = np.array([i for i in range(n) if 47 in vfs[i] and 49 in vfs[i]], dtype=np.int32)
    b4849 = np.array([i for i in range(n) if 48 in vfs[i] and 49 in vfs[i]], dtype=np.int32)
    if len(b4749) and len(b4849):
        z_t_top = float(co[b4749, 2].mean())
        z_t_bot = float(co[b4849, 2].mean())
        t_throat = smoothstep(co[:, 2], z_t_top, z_t_bot)
        j[bag & (~inner_u) & (~inner_l)] = t_throat[bag & (~inner_u) & (~inner_l)]

    # Keep upper face / eyes / ears / nose strictly 100% Head!
    upper_face_lock = np.array([bool(s & {27, 28, 29, 37, 45}) for s in vfs], dtype=bool)
    j[upper_face_lock] = 0.0
    j[co[:, 2] < float(BONES["NeckTwist01"]["head"][2])] = 0.0

    # 4. Harmonic relaxation on outer cheek/chin skin AROUND mouth corners (NEVER crossing lip wet seam!)
    pinned = outer_u_pin | outer_l_pin | inner_all | upper_face_lock
    lip_seeds = np.concatenate([rim_u, rim_l])
    d_lip = geodesic_dist(co, nb, lip_seeds, limit=0.055)
    free_idx = np.where((d_lip < 0.048) & (~pinned) & (co[:, 2] > float(BONES["NeckTwist01"]["head"][2])))[0]
    for _ in range(36):
        nxt = j.copy()
        for i in free_idx:
            # Never pull weights from inner mouth bag across thin cheek!
            ns = [b for b in nb[i] if not inner_all[b]]
            if ns:
                nxt[i] = float(np.mean(j[ns]))
        j = nxt

    j = np.clip(0.5 * (j + j[mi]), 0.0, 1.0)
    j[j < 1e-4] = 0.0

    # Diagnostic check: verify exact upper vs lower lip & corner Jaw weights!
    u_mid_i = rim_u[np.argmin(np.abs(co[rim_u, 0]))]
    l_mid_i = rim_l[np.argmin(np.abs(co[rim_l, 0]))]
    cor_i = rim_u[np.argmax(co[rim_u, 0])]
    print(f"  Jaw weights verified: upper_lip_mid={j[u_mid_i]:.3f}, lower_lip_mid={j[l_mid_i]:.3f}, corner={j[cor_i]:.3f}")

    head_w = W["Head"].copy()
    W["Jaw"] = j * head_w
    W["Head"] = head_w - W["Jaw"]
    return W


def compute_body_weights(body, arm_obj, co, vfs, nb, mi, J, BONES):
    """Compute clean, tear-free, symmetric, twist+share-split skin weights for <char>_body!"""
    n = len(co)
    # Step 1: Run Blender automatic bone-heat on CORE segment bones only (disable deform on twists/shares/eyes/jaw temporarily!)
    aux_deform = set()
    for nm, spec in BONES.items():
        if not spec["deform"]:
            continue
        if any(tag in nm for tag in ("Twist0", "ShareBone", "_Eye", "Jaw")) and nm != "NeckTwist01":
            aux_deform.add(nm)
        if nm == "NeckTwist02":
            aux_deform.add(nm)

    for b in arm_obj.data.bones:
        b.use_deform = (BONES[b.name]["deform"] and b.name not in aux_deform)

    # Clear existing bone vertex groups on body (keep helper groups!)
    for vg in list(body.vertex_groups):
        if vg.name in BONES:
            body.vertex_groups.remove(vg)

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Restore deform flags!
    for b in arm_obj.data.bones:
        b.use_deform = BONES[b.name]["deform"]

    # Read heat weights into numpy dict
    W = {nm: np.zeros(n, dtype=np.float64) for nm, sp in BONES.items() if sp["deform"]}
    vg_names = [g.name for g in body.vertex_groups]
    for vi, v in enumerate(body.data.vertices):
        for g in v.groups:
            gn = vg_names[g.group]
            if gn in W:
                W[gn][vi] = g.weight

    # Step 2: Clean anatomical isolation for HEAD (100% Head above neck top) & FINGERS (prevent adjacent finger cross-bleed!)
    nk_top_z = float(BONES["Head"]["head"][2])
    for i in range(n):
        if (vfs[i] & FS_HEAD) and not (vfs[i] & FS_NECK) and co[i, 2] > nk_top_z + 0.015:
            for k in W:
                W[k][i] = 0.0
            W["Head"][i] = 1.0

    # Isolate each finger's phalanx vertices cleanly to ONLY its own finger chain (zero sticky webbing between fingers!)
    fn_map = {"thumb": "Thumb", "index": "Index", "middle": "Mid", "ring": "Ring", "pinky": "Pinky"}
    all_finger_bones = [f"{S}_{tn}{k}" for S in ("L", "R") for tn in fn_map.values() for k in (1, 2, 3)]
    for fn, seg_ids in J["finger_sets"].items():
        tn = fn_map[fn]
        seg_set = set(seg_ids)
        for S, sg in (("L", 1), ("R", -1)):
            own = {f"{S}_{tn}1", f"{S}_{tn}2", f"{S}_{tn}3", f"{S}_Hand"}
            for i in range(n):
                if (vfs[i] & seg_set) and not (vfs[i] & {273}) and co[i, 0] * sg > 0.05:
                    # Keep only weights belonging to this finger chain (zero out neighboring fingers!)
                    for fb in all_finger_bones:
                        if fb not in own:
                            W[fb][i] = 0.0
                    # If bone heat missed this finger tip, assign cleanly by nearest segment along finger!
                    tot_own = sum(W[k][i] for k in own)
                    if tot_own < 0.05:
                        p0 = BONES[f"{S}_{tn}1"]["head"]
                        p1 = BONES[f"{S}_{tn}2"]["head"]
                        p2 = BONES[f"{S}_{tn}3"]["head"]
                        p3 = BONES[f"{S}_{tn}3"]["tail"]
                        d1 = np.linalg.norm(co[i] - 0.5 * (p0 + p1))
                        d2 = np.linalg.norm(co[i] - 0.5 * (p1 + p2))
                        d3 = np.linalg.norm(co[i] - 0.5 * (p2 + p3))
                        best = [f"{S}_{tn}1", f"{S}_{tn}2", f"{S}_{tn}3"][int(np.argmin([d1, d2, d3]))]
                        W[best][i] = 1.0

    # Clean normalize + exact L/R symmetrize + strip opposite-side weights!
    def norm_w(Wdict):
        tot = sum(Wdict.values())
        tot = np.where(tot < 1e-12, 1.0, tot)
        for k in Wdict:
            Wdict[k] /= tot
        return Wdict

    W = norm_w(W)
    W = symmetrize_weights(W, mi)
    x = co[:, 0]
    for k in W:
        if k.startswith("L_"):
            W[k] *= smoothstep(x, -0.015, 0.0)
        elif k.startswith("R_"):
            W[k] *= (1.0 - smoothstep(x, 0.0, 0.015))
    W = norm_w(W)

    # Step 3: Smooth joint transition zones (shoulders, neck, hips, knees, elbows)
    for zone_bones, passes in [
        (("NeckTwist01", "Head"), 4),
        (("L_Clavicle", "R_Clavicle", "L_Upperarm", "R_Upperarm", "Spine02"), 5),
        (("Pelvis", "Waist", "L_Thigh", "R_Thigh"), 4),
        (("L_Thigh", "L_Calf", "R_Thigh", "R_Calf"), 2),
        (("L_Upperarm", "L_Forearm", "R_Upperarm", "R_Forearm"), 2),
    ]:
        sel = np.zeros(n, dtype=bool)
        for b in zone_bones:
            sel |= (W[b] > 0.02) & (W[b] < 0.98)
        idx = np.where(sel)[0]
        if len(idx) == 0:
            continue
        active_k = [k for k in W if W[k][idx].max() > 1e-3]
        for _ in range(passes):
            nxt = {k: W[k].copy() for k in active_k}
            for i in idx:
                for k in active_k:
                    nxt[k][i] = 0.5 * W[k][i] + 0.5 * float(np.mean(W[k][nb[i]]))
            W.update(nxt)
            W = norm_w(W)
    W = symmetrize_weights(W, mi)

    # Step 4: Elbow & Knee Share Bones (r21_weights.py step 3: volume-preserving 50% hinge share!)
    for S in ("L", "R"):
        for upper, lower, share in (
            (f"{S}_Thigh", f"{S}_Calf", f"{S}_KneeShareBone"),
            (f"{S}_Upperarm", f"{S}_Forearm", f"{S}_ElbowShareBone"),
        ):
            u, l = W[upper], W[lower]
            both = u + l
            m = both > 0.5
            a = np.where(both > 1e-6, u / np.maximum(both, 1e-6), 0.0)
            W[upper] = np.where(m, both * np.clip(2.0 * a - 1.0, 0.0, 1.0), u)
            W[lower] = np.where(m, both * np.clip(1.0 - 2.0 * a, 0.0, 1.0), l)
            W[share] = np.where(m, both * (1.0 - np.abs(2.0 * a - 1.0)), 0.0)

    # Step 5: Twist bone splits (r21_weights.py step 4: real skin on every twist bone!)
    def along(p0, p1):
        v = p1 - p0
        return ((co - p0) @ v) / (float(v @ v) + 1e-12)

    def split3(w, t, a=0.10, m=0.50, b=0.90):
        w0 = w * (1.0 - smoothstep(t, a, m))
        w2 = w * smoothstep(t, m, b)
        w1 = np.clip(w - w0 - w2, 0.0, 1.0)
        return w0, w1, w2

    for S in ("L", "R"):
        p = S + "_"
        t = along(BONES[p + "Upperarm"]["head"], BONES[p + "Forearm"]["head"])
        W[p + "UpperarmTwist02"], W[p + "UpperarmTwist01"], W[p + "Upperarm"] = split3(W[p + "Upperarm"], t)
        t = along(BONES[p + "Forearm"]["head"], BONES[p + "Hand"]["head"])
        W[p + "Forearm"], W[p + "ForearmTwist01"], W[p + "ForearmTwist02"] = split3(W[p + "Forearm"], t)
        t = along(BONES[p + "Thigh"]["head"], BONES[p + "Calf"]["head"])
        W[p + "ThighTwist02"], W[p + "ThighTwist01"], W[p + "Thigh"] = split3(W[p + "Thigh"], t)
        t = along(BONES[p + "Calf"]["head"], BONES[p + "Foot"]["head"])
        W[p + "Calf"], W[p + "CalfTwist01"], W[p + "CalfTwist02"] = split3(W[p + "Calf"], t)
    t = along(BONES["NeckTwist01"]["head"], BONES["Head"]["head"])
    w0, w1, w2 = split3(W["NeckTwist01"], t, 0.15, 0.50, 0.85)
    W["NeckTwist01"], W["NeckTwist02"] = w0, w1
    W["Head"] = W["Head"] + w2

    # Step 6: Carve smooth anatomical Jaw skinning out of Head!
    W = carve_jaw_weights(co, vfs, nb, mi, BONES, W)

    # Step 7: Final opposite-side strip (after smoothing so 0 crossed weights!), strict cap-4, normalize, symmetrize!
    for k in W:
        if k.startswith("L_"):
            W[k] *= smoothstep(x, -0.014, 0.0)
        elif k.startswith("R_"):
            W[k] *= (1.0 - smoothstep(x, 0.0, 0.014))
    W = cap_and_normalize(W, max_inf=4)
    W = symmetrize_weights(W, mi)
    W = cap_and_normalize(W, max_inf=4)
    return W


def transfer_weights_kdtree(src_co, src_W, dst_obj, k=6, allowed_bones=None):
    """Smooth 6-NN inverse-distance weight transfer from body to garment, capped at 4 & normalized."""
    n_src = len(src_co)
    kd = KDTree(n_src)
    for i in range(n_src):
        kd.insert(Vector(src_co[i]), i)
    kd.balance()

    bone_names = [b for b in sorted(src_W.keys()) if (allowed_bones is None or b in allowed_bones)]
    src_mat = np.stack([src_W[b] for b in bone_names], axis=1)
    dst_co = np.array([v.co[:] for v in dst_obj.data.vertices], dtype=np.float64)
    n_dst = len(dst_co)
    out_mat = np.zeros((n_dst, len(bone_names)), dtype=np.float64)

    for i in range(n_dst):
        hits = kd.find_n(Vector(dst_co[i]), k)
        wsum = 0.0
        acc = np.zeros(len(bone_names), dtype=np.float64)
        for _, idx, dist in hits:
            inv_d = 1.0 / (dist + 0.004)
            acc += src_mat[idx] * inv_d
            wsum += inv_d
        if wsum > 1e-12:
            out_mat[i] = acc / wsum

    W_dst = {bone_names[j]: out_mat[:, j] for j in range(len(bone_names))}
    return cap_and_normalize(W_dst, max_inf=4)


def bind_mesh_to_armature(mesh_obj, arm_obj):
    mesh_obj.parent = arm_obj
    mesh_obj.matrix_parent_inverse = Matrix.Identity(4)
    for m in list(mesh_obj.modifiers):
        if m.type == "ARMATURE":
            mesh_obj.modifiers.remove(m)
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True
    mod.use_deform_preserve_volume = False


def skin_garments_and_props(char_id, body, arm_obj, co, W_body, J, BONES):
    """Assign clean, tailored skin weights to every clothing, hair, eye, mouth, shoe, and prop mesh!"""
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and o != body]
    crotch_z = float(J["hip"][2] - 0.075)
    ball_y = float(J["ball"][1])

    for obj in all_meshes:
        nm = obj.name
        n_v = len(obj.data.vertices)
        vco = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float64)
        W_o = {}

        if nm.endswith("_eyes"):
            W_o["L_Eye"] = (vco[:, 0] > 0.0).astype(np.float64)
            W_o["R_Eye"] = (vco[:, 0] <= 0.0).astype(np.float64)

        elif nm.endswith("_mouth"):
            # Keep face_parts.py's exact Head (upper teeth/gums) & Jaw (lower teeth/gums/tongue) vertex groups!
            bind_mesh_to_armature(obj, arm_obj)
            continue

        elif any(nm.endswith(s) for s in ("_hair_tufts", "_hair", "_brows", "_cap", "_moustache")):
            W_o["Head"] = np.ones(n_v, dtype=np.float64)

        elif nm.endswith("_beard"):
            # Transfer ONLY Head & Jaw smoothly from face so Orin's white beard moves naturally when speaking!
            W_o = transfer_weights_kdtree(co, W_body, obj, k=8, allowed_bones={"Head", "Jaw"})

        elif nm.endswith("_shoes"):
            # Rigid L_/R_Foot behind ball, smooth transition over 2.5 cm at ball to L_/R_ToeBase!
            for S, sg in (("L", 1.0), ("R", -1.0)):
                m_side = (vco[:, 0] * sg > 0.0).astype(np.float64)
                t_toe = smoothstep(ball_y - vco[:, 1], -0.012, 0.016)
                W_o[f"{S}_ToeBase"] = m_side * t_toe
                W_o[f"{S}_Foot"] = m_side * (1.0 - t_toe)
            W_o = cap_and_normalize(W_o, max_inf=2)

        elif nm.endswith("_cravat"):
            # Upper neckband follows NeckTwist01/02 gently; chest bib follows Spine02 cleanly!
            nk_z = float(BONES["NeckTwist01"]["head"][2])
            t_nk = smoothstep(vco[:, 2], nk_z - 0.02, nk_z + 0.03)
            W_o["NeckTwist01"] = t_nk
            W_o["Spine02"] = 1.0 - t_nk
            W_o = cap_and_normalize(W_o, max_inf=2)

        elif nm.endswith("_rolling_pin"):
            # Rigid wooden rolling pin tucked into Plum's pocket -> 100% Waist/Pelvis!
            W_o["Pelvis"] = np.ones(n_v, dtype=np.float64)

        elif nm.endswith("_towel"):
            # Folded towel over Plum's left shoulder -> smooth Spine02 / L_Clavicle transfer!
            W_o = transfer_weights_kdtree(co, W_body, obj, k=10, allowed_bones={"Spine02", "L_Clavicle", "Spine01"})

        elif nm.endswith("_waistcoat_trim"):
            # Rigid buttons (Spine02/Spine01/Waist) and belt/buckle (Pelvis) — rigid per connected island!
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bm.verts.ensure_lookup_table()
            visited = set()
            islands = []
            for v in bm.verts:
                if v.index in visited:
                    continue
                comp = []
                stack = [v]
                visited.add(v.index)
                while stack:
                    cur = stack.pop()
                    comp.append(cur.index)
                    for e in cur.link_edges:
                        ov = e.other_vert(cur)
                        if ov.index not in visited:
                            visited.add(ov.index)
                            stack.append(ov)
                islands.append(comp)
            bm.free()
            for bn in ("Pelvis", "Waist", "Spine01", "Spine02"):
                W_o[bn] = np.zeros(n_v, dtype=np.float64)
            for comp in islands:
                cz = float(vco[comp, 2].mean())
                if cz < 0.89:
                    b = "Pelvis"
                elif cz < 0.96:
                    b = "Waist"
                elif cz < 1.03:
                    b = "Spine01"
                else:
                    b = "Spine02"
                W_o[b][comp] = 1.0

        elif nm.endswith("_props"):
            # Orin's rigid brass props:
            # - Sleeve garters (|cx| > 0.165, cz > 0.94): rigid L_Upperarm / R_Upperarm
            # - Magnifying loupe & cord (|cx| <= 0.165, cz > 1.03): rigid Spine02
            # - Clock-winding key + leather fob + split-ring + hanging chain (cx < -0.10, cz <= 0.94): rigid Pelvis
            # - Pocket watch + individual linked fob chain links: rigid per link using smooth Pelvis/Waist/Spine01 by Z
            #   so the chain stays attached cleanly to BOTH button #3 AND the pocket watch as the waist bends!
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bm.verts.ensure_lookup_table()
            visited = set()
            islands = []
            for v in bm.verts:
                if v.index in visited:
                    continue
                comp = []
                stack = [v]
                visited.add(v.index)
                while stack:
                    cur = stack.pop()
                    comp.append(cur.index)
                    for e in cur.link_edges:
                        ov = e.other_vert(cur)
                        if ov.index not in visited:
                            visited.add(ov.index)
                            stack.append(ov)
                islands.append(comp)
            bm.free()
            for bn in ("Pelvis", "Waist", "Spine01", "Spine02", "L_Upperarm", "R_Upperarm"):
                W_o[bn] = np.zeros(n_v, dtype=np.float64)
            for comp in islands:
                cx = float(vco[comp, 0].mean())
                cz = float(vco[comp, 2].mean())
                if abs(cx) > 0.165 and cz > 0.94:
                    bn = "L_Upperarm" if cx > 0 else "R_Upperarm"
                    W_o[bn][comp] = 1.0
                elif cz > 1.03:
                    W_o["Spine02"][comp] = 1.0
                elif cx < -0.095:
                    W_o["Pelvis"][comp] = 1.0
                else:
                    # Pocket watch & individual watch-chain links: smooth spine follow by height (100% rigid per link!)
                    if cz < 0.875:
                        W_o["Pelvis"][comp] = 1.0
                    elif cz < 0.935:
                        t_w = (cz - 0.875) / 0.060
                        W_o["Pelvis"][comp] = 1.0 - t_w
                        W_o["Waist"][comp] = t_w
                    else:
                        t_s = min(1.0, (cz - 0.935) / 0.055)
                        W_o["Waist"][comp] = 1.0 - t_s
                        W_o["Spine01"][comp] = t_s

        elif nm.endswith("_waistcoat"):
            # Smooth 12-NN KDTree transfer from body (matching Thigh/ThighTwist underneath!) so thigh NEVER pokes through coat skirt!
            allowed = {
                "Pelvis", "Waist", "Spine01", "Spine02", "NeckTwist01",
                "L_Clavicle", "R_Clavicle", "L_UpperarmTwist02", "R_UpperarmTwist02",
                "L_Thigh", "L_ThighTwist01", "L_ThighTwist02",
                "R_Thigh", "R_ThighTwist01", "R_ThighTwist02",
            }
            W_o = transfer_weights_kdtree(co, W_body, obj, k=12, allowed_bones=allowed)

        elif nm.endswith("_apron") or nm.endswith("_apron_pocket"):
            # Smooth 14-NN KDTree transfer from body (matching Thigh/ThighTwist underneath!) so knee/thigh NEVER pokes through apron!
            allowed = {
                "Pelvis", "Waist", "Spine01", "Spine02", "NeckTwist01",
                "L_Thigh", "L_ThighTwist01", "L_ThighTwist02",
                "R_Thigh", "R_ThighTwist01", "R_ThighTwist02",
            }
            W_o = transfer_weights_kdtree(co, W_body, obj, k=14, allowed_bones=allowed)

        elif nm.endswith("_trousers"):
            # Tight 3-NN transfer from legs so trouser skinning matches thigh/knee bends millimeter-for-millimeter!
            W_o = transfer_weights_kdtree(co, W_body, obj, k=3)

        else:
            # Shirts: clean 6-NN inverse-distance transfer from body!
            W_o = transfer_weights_kdtree(co, W_body, obj, k=6)

        # Strip opposite-side bone leakage beyond 2% height from midline on garments
        H = float(J["eye_L"][2] * 1.12)
        edge_x = 0.018 * H
        for k in list(W_o.keys()):
            if k.startswith("L_"):
                W_o[k] *= smoothstep(vco[:, 0], -edge_x, 0.0)
            elif k.startswith("R_"):
                W_o[k] *= (1.0 - smoothstep(vco[:, 0], 0.0, edge_x))
        W_o = cap_and_normalize(W_o, max_inf=4)

        set_vertex_weights(obj, W_o)
        bind_mesh_to_armature(obj, arm_obj)


def render_rig_bend_check(char_id, arm_obj, H, out_path):
    """Pose character in an expressive bend + curled hands + open jaw check and render!"""
    pb = arm_obj.pose.bones
    for b in pb:
        b.rotation_mode = "XYZ"
        b.rotation_euler = (0.0, 0.0, 0.0)

    # Dynamic bend test: bend L elbow 85 deg, raise L arm 45 deg, curl fingers, bend R knee 55 deg, open jaw 18 deg!
    pb["L_Upperarm"].rotation_euler = (math.radians(-42), 0.0, math.radians(-22))
    pb["L_Forearm"].rotation_euler = (math.radians(-82), 0.0, 0.0)
    pb["L_ElbowShareBone"].rotation_euler = (math.radians(-41), 0.0, 0.0)
    pb["R_Upperarm"].rotation_euler = (math.radians(20), 0.0, math.radians(15))
    pb["R_Forearm"].rotation_euler = (math.radians(-48), 0.0, 0.0)
    pb["R_ElbowShareBone"].rotation_euler = (math.radians(-24), 0.0, 0.0)
    for tn in ("Index", "Mid", "Ring", "Pinky"):
        pb[f"L_{tn}1"].rotation_euler = (math.radians(-55), 0.0, 0.0)
        pb[f"L_{tn}2"].rotation_euler = (math.radians(-65), 0.0, 0.0)
        pb[f"L_{tn}3"].rotation_euler = (math.radians(-40), 0.0, 0.0)
    pb["L_Thumb1"].rotation_euler = (math.radians(-25), 0.0, math.radians(25))
    pb["L_Thumb2"].rotation_euler = (math.radians(-35), 0.0, 0.0)
    # Point R index finger, curl R mid/ring/pinky INTO palm (-X curls inward on both hands!)
    for tn in ("Mid", "Ring", "Pinky"):
        pb[f"R_{tn}1"].rotation_euler = (math.radians(-65), 0.0, 0.0)
        pb[f"R_{tn}2"].rotation_euler = (math.radians(-75), 0.0, 0.0)
        pb[f"R_{tn}3"].rotation_euler = (math.radians(-45), 0.0, 0.0)
    pb["R_Thumb1"].rotation_euler = (math.radians(-20), 0.0, math.radians(-22))
    pb["R_Thumb2"].rotation_euler = (math.radians(-30), 0.0, 0.0)
    pb["R_Thigh"].rotation_euler = (math.radians(-38), 0.0, 0.0)
    pb["R_Calf"].rotation_euler = (math.radians(56), 0.0, 0.0)
    pb["R_KneeShareBone"].rotation_euler = (math.radians(28), 0.0, 0.0)
    pb["R_Foot"].rotation_euler = (math.radians(-18), 0.0, 0.0)
    pb["NeckTwist01"].rotation_euler = (0.0, math.radians(-6), 0.0)
    pb["NeckTwist02"].rotation_euler = (0.0, math.radians(-6), 0.0)
    pb["Head"].rotation_euler = (0.0, math.radians(-6), 0.0)
    pb["Jaw"].rotation_euler = (math.radians(18), 0.0, 0.0)
    bpy.context.view_layer.update()

    render_single_view(out_path, (0.75 * H, -2.20 * H, 0.54 * H), (0.0, 0.0, 0.50 * H), res=(900, 1200), lens=65.0)

    for b in pb:
        b.rotation_euler = (0.0, 0.0, 0.0)
        b.location = (0.0, 0.0, 0.0)
        b.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def rig_character(char_id):
    in_blend = os.path.join(RAW_DIR, f"{char_id}_body.blend")
    out_blend = os.path.join(RAW_DIR, f"{char_id}_rig.blend")
    lm_path = os.path.join(RUN_DIR, f"{char_id}_landmarks.json")
    assert os.path.exists(in_blend), f"Missing {in_blend}"
    lm = json.load(open(lm_path))

    bpy.ops.wm.open_mainfile(filepath=in_blend)
    body = bpy.data.objects[f"{char_id}_body"]
    co, vfs, nb, edges = read_body_topology(body)
    mi = find_mirror_map(co)

    J = extract_anatomical_joints(body, co, vfs, nb, lm)
    BONES = build_bone_spec(J)
    arm_obj = create_armature(f"{char_id}_rig", BONES)

    W_body = compute_body_weights(body, arm_obj, co, vfs, nb, mi, J, BONES)
    set_vertex_weights(body, W_body)
    bind_mesh_to_armature(body, arm_obj)

    skin_garments_and_props(char_id, body, arm_obj, co, W_body, J, BONES)

    # Extra safety tuck on fully covered leg/belly bare skin so skin NEVER pokes out of trousers/apron at deep bends!
    me_b = body.data
    me_b.update()
    for i, v in enumerate(me_b.vertices):
        if (vfs[i] & (FS_THIGH | FS_CALF | FS_BELLY)) and not (vfs[i] & (FS_HEAD | FS_NECK | FS_HAND | FS_FOREARM)):
            v.co -= v.normal * 0.012
    me_b.update()

    # Save exact rig joint metadata for build_face.py & build_moves.py!
    rig_meta = {
        "char_id": char_id,
        "height_m": float(lm["dressed_height_m"]),
        "bone_count": len(BONES),
        "deform_count": sum(1 for sp in BONES.values() if sp["deform"]),
        "feet": {
            "L": {
                "heel": J["heel"].tolist(),
                "ball": J["ball"].tolist(),
                "ball_ground": J["ball_ground"].tolist(),
                "toe_tip": J["toe_tip"].tolist(),
                "toe_ground": J["toe_ground"].tolist(),
                "ankle": J["ankle"].tolist(),
            },
            "R": {
                "heel": mirror_pt(J["heel"]).tolist(),
                "ball": mirror_pt(J["ball"]).tolist(),
                "ball_ground": mirror_pt(J["ball_ground"]).tolist(),
                "toe_tip": mirror_pt(J["toe_tip"]).tolist(),
                "toe_ground": mirror_pt(J["toe_ground"]).tolist(),
                "ankle": mirror_pt(J["ankle"]).tolist(),
            },
        },
        "jaw_hinge": J["jaw_hinge"].tolist(),
        "chin": J["chin"].tolist(),
        "eye_L": J["eye_L"].tolist(),
        "eye_R": J["eye_R"].tolist(),
        "bones": {
            nm: {
                "head": sp["head"].tolist(),
                "tail": sp["tail"].tolist(),
                "parent": sp["parent"],
                "deform": sp["deform"],
            }
            for nm, sp in BONES.items()
        },
    }
    meta_path = os.path.join(RUN_DIR, f"{char_id}_rig_joints.json")
    with open(meta_path, "w") as f:
        json.dump(rig_meta, f, indent=2)

    # Save clean rest-pose rigged .blend first, then render bend check!
    save_blend(out_blend)
    print(f"RIGGED {char_id}: {len(BONES)} bones ({rig_meta['deform_count']} deform), saved {out_blend}")

    bend_img = os.path.join(RUN_DIR, "inspect", f"{char_id}_rig_bend.png")
    render_rig_bend_check(char_id, arm_obj, lm["dressed_height_m"], bend_img)
    print(f"Rendered bend check: {bend_img}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["orin", "plum"]
    for cid in argv:
        rig_character(cid)
