"""Assembles the M1 Skywright, art/3d/m1/characters/skywright.glb, from two existing files (ruling M12).

Usage:
  /opt/homebrew/bin/python3 -I assemble_skywright.py --newest SKY.glb --climb CLIMB.glb --out OUT.glb --log LOG.json

  --newest  hands fix 5's newest Skywright (~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb; the game's own copy is
            art/3d/characters/skywright.glb)
  --climb   the motion proof's round 8b climb file (~/Code/nerdy-games/.helpers/motion-proof/local/out/skywright-climb.glb;
            the game's own copy is art/anim/climb/r8c/skywright-climb.glb)

What it does, in order (standard library only, through gltf_io.py):

1. Compares the two skeletons: the skin's joint names and order, every joint's parent, the rest translation,
   rotation and scale of every joint and of the Armature node, and the inverse bind matrices, to 0.1 mm and
   0.01 degrees. If they differ by more it stops: the clips would then need retargeting, which this script
   doesn't do.
2. Copies the newest file whole, JSON and binary, so every bone (finger bones, PalmSocket and PinchSocket
   included), the mesh, its skin weights, its materials and all its clips stay as they are.
3. Renames the newest file's clip `climb` (Tripo's ledge climb) to `mantle`, the stand-in for the auto-mantle,
   with extras saying so. Its keys are not touched.
4. Appends the climb file's six clips (every clip whose name starts with `climb_`): their key data copied byte
   for byte into new buffer views, their channels pointed at the joints of the same names (the same indices
   here, since the skeletons match), their extras (rung spacing, contacts and the rest) kept.
5. Adds the 32 empty nodes vis.00 to vis.31 the kit's spec asks for (assets.details.marked_nodes: "spread over
   its body, for the camera test"). Each sits on the skin, at the rest position of one skin vertex chosen by a
   rule (VIS_PLAN below: a ray out from a point inside the body part; among the skin vertices with at least half
   their weight on that part's joints, the outermost one within RADII of the ray; then, among the vertices
   within CANDIDATE_RADIUS of the ray and CANDIDATE_DEPTH of that outermost one and the joints each is weighted
   to, the vertex and joint pair whose node stays closest to the skin over every frame of every clip), and is a
   child of that joint, so it moves with the skin there. Head 5, torso 9 (the neck among them), arms 8, legs 10.
6. Writes the GLB and checks what it wrote: the original clips and the copied clips byte-identical to their
   sources, the original nodes unchanged, and each vis node at its vertex in the rest pose.
"""

import argparse
import copy
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltf_io  # noqa: E402

TOL_MM = 0.1
TOL_DEG = 0.01

# Character frame in glTF axes, measured on the newest file: the Skywright faces +X (FacialBone and the toes are
# at +x), +Y is up, and its left is -Z (the L_ joints are at -z).
F, B, U = (1.0, 0.0, 0.0), (-1.0, 0.0, 0.0), (0.0, 1.0, 0.0)
LEFT, RIGHT = (0.0, 0.0, -1.0), (0.0, 0.0, 1.0)


def _side(s, lat):
    """Plan rows for one arm and one leg; s is 'L' or 'R', lat the outward direction for that side."""
    word = "left" if s == "L" else "right"
    arm = [
        (f"{word} shoulder, top", ("at", f"{s}_Upperarm"), U, [f"{s}_Clavicle", f"{s}_Upperarm", f"{s}_UpperarmTwist01"]),
        (f"{word} upper arm, back", ("lerp", f"{s}_Upperarm", f"{s}_Forearm", 0.5), B,
         [f"{s}_Upperarm", f"{s}_UpperarmTwist01", f"{s}_UpperarmTwist02"]),
        (f"{word} forearm, outside", ("lerp", f"{s}_Forearm", f"{s}_Hand", 0.5), U,
         [f"{s}_Forearm", f"{s}_ForearmTwist01", f"{s}_ForearmTwist02", f"{s}_ElbowShareBone"]),
        (f"{word} hand, back", ("lerp", f"{s}_Hand", f"{s}_Mid1", 0.5), U, [f"{s}_Hand"]),
    ]
    leg = [
        (f"{word} thigh, front", ("lerp", f"{s}_Thigh", f"{s}_Calf", 0.45), F,
         [f"{s}_Thigh", f"{s}_ThighTwist01", f"{s}_ThighTwist02"]),
        (f"{word} thigh, outside", ("lerp", f"{s}_Thigh", f"{s}_Calf", 0.45), lat,
         [f"{s}_Thigh", f"{s}_ThighTwist01", f"{s}_ThighTwist02"]),
        (f"{word} knee, front", ("at", f"{s}_Calf"), F,
         [f"{s}_Calf", f"{s}_KneeShareBone", f"{s}_ThighTwist02", f"{s}_CalfTwist01"]),
        (f"{word} calf, back", ("lerp", f"{s}_Calf", f"{s}_Foot", 0.4), B,
         [f"{s}_Calf", f"{s}_CalfTwist01", f"{s}_CalfTwist02"]),
        (f"{word} boot, top of the toe", ("at", f"{s}_ToeBase"), U, [f"{s}_ToeBase", f"{s}_Foot"]),
    ]
    return arm, leg


_LARM, _LLEG = _side("L", LEFT)
_RARM, _RLEG = _side("R", RIGHT)
HEAD_C = ("headc",)
TRUNK = ["Spine02", "Spine01", "Waist", "L_Clavicle", "R_Clavicle"]
HIPS = ["Pelvis", "Hip", "Waist", "BoneRoot", "Spine01", "L_Thigh", "R_Thigh"]  # the skull's middle at eye height: Head's x and z, FacialBone's y
VIS_PLAN = [
    # head (5)
    ("head, top", HEAD_C, U, ["Head"]),
    ("face, between the eyes", HEAD_C, F, ["Head", "FacialBone"]),
    ("back of the head", HEAD_C, B, ["Head"]),
    ("left side of the head", HEAD_C, LEFT, ["Head"]),
    ("right side of the head", HEAD_C, RIGHT, ["Head"]),
    # torso (9). Tripo's auto-weights blend the torso over the spine, the waist and both clavicles (no chest
    # vertex has even 0.3 on Spine02), so the torso rows take the whole trunk as their part.
    ("chest", ("off", "Spine02", (0.0, 0.03, 0.0)), F, TRUNK),
    ("upper back", ("off", "Spine02", (0.0, 0.03, 0.0)), B, TRUNK),
    ("belly", ("at", "Spine01"), F, TRUNK),
    ("lower back", ("at", "Spine01"), B, TRUNK),
    ("left side of the waist", ("at", "Spine01"), LEFT, TRUNK),
    ("right side of the waist", ("at", "Spine01"), RIGHT, TRUNK),
    ("front of the hips", ("at", "Pelvis"), F, HIPS),
    ("seat", ("off", "Pelvis", (0.0, -0.03, 0.0)), B, HIPS),
    ("neck, front", ("at", "NeckTwist02"), F, ["NeckTwist01", "NeckTwist02", "Head"] + TRUNK),
] + _LARM + _RARM + _LLEG + _RLEG
assert len(VIS_PLAN) == 32

RADII = (0.010, 0.020, 0.030, 0.050)  # the ray's radius, tried in this order until a vertex is found
REGION_MIN = 0.5  # the vertex must carry at least half its skin weight on the plan row's joints
FPS = 30


def joint_names(js):
    return [js["nodes"][j]["name"] for j in js["skins"][0]["joints"]]


def compare_skeletons(a, b):
    """Return a dict of the comparison; 'match' True when within TOL_MM and TOL_DEG everywhere."""
    ja, jb = a.json, b.json
    na, nb = joint_names(ja), joint_names(jb)
    out = {"joints_a": len(na), "joints_b": len(nb), "names_and_order_equal": na == nb}
    if na != nb:
        out["match"] = False
        out["name_differences"] = sorted(set(na) ^ set(nb))
        return out
    pa, pb = gltf_io.parents_of(ja), gltf_io.parents_of(jb)
    ia = {n.get("name"): i for i, n in enumerate(ja["nodes"])}
    ib = {n.get("name"): i for i, n in enumerate(jb["nodes"])}
    par_diff = []
    for name in na + ["Armature"]:
        x, y = ia[name], ib[name]
        px = ja["nodes"][pa[x]]["name"] if x in pa else None
        py = jb["nodes"][pb[y]]["name"] if y in pb else None
        if px != py:
            par_diff.append((name, px, py))
    out["parent_differences"] = par_diff
    worst_t = (0.0, None)
    worst_r = (0.0, None)
    worst_s = (0.0, None)
    for name in na + ["Armature"]:
        n1, n2 = ja["nodes"][ia[name]], jb["nodes"][ib[name]]
        t1, t2 = n1.get("translation", [0, 0, 0]), n2.get("translation", [0, 0, 0])
        r1, r2 = n1.get("rotation", [0, 0, 0, 1]), n2.get("rotation", [0, 0, 0, 1])
        s1, s2 = n1.get("scale", [1, 1, 1]), n2.get("scale", [1, 1, 1])
        d = math.dist(t1, t2) * 1000
        ang = gltf_io.quat_angle_deg(r1, r2)
        ds = max(abs(p - q) for p, q in zip(s1, s2))
        if d > worst_t[0]:
            worst_t = (d, name)
        if ang > worst_r[0]:
            worst_r = (ang, name)
        if ds > worst_s[0]:
            worst_s = (ds, name)
    out["rest_translation_worst_mm"] = worst_t
    out["rest_rotation_worst_deg"] = worst_r
    out["rest_scale_worst"] = worst_s
    ma, _ = a.accessor(ja["skins"][0]["inverseBindMatrices"])
    mb, _ = b.accessor(jb["skins"][0]["inverseBindMatrices"])
    wt, wr = (0.0, None), (0.0, None)
    for k, name in enumerate(na):
        m1, m2 = ma[16 * k:16 * k + 16], mb[16 * k:16 * k + 16]
        # world-space comparison of the bind: compare the inverses' translations (the joints' bind positions)
        i1, i2 = gltf_io.mat_inv(m1), gltf_io.mat_inv(m2)
        d = math.dist(i1[12:15], i2[12:15]) * 1000
        # rotation part, scale removed
        def unit(m):
            cols = []
            for c in range(3):
                v = m[4 * c:4 * c + 3]
                L = math.sqrt(sum(x * x for x in v)) or 1.0
                cols += [x / L for x in v] + [0.0]
            return cols + [0, 0, 0, 1]
        ang = gltf_io.mat3_angle_deg(unit(i1), unit(i2))
        if d > wt[0]:
            wt = (d, name)
        if ang > wr[0]:
            wr = (ang, name)
    out["ibm_bind_position_worst_mm"] = wt
    out["ibm_bind_rotation_worst_deg"] = wr
    out["skin_skeleton_equal"] = (ja["skins"][0].get("skeleton") is None) == (jb["skins"][0].get("skeleton") is None)
    out["match"] = (not par_diff and worst_t[0] <= TOL_MM and worst_r[0] <= TOL_DEG and worst_s[0] <= 1e-6
                    and wt[0] <= TOL_MM and wr[0] <= TOL_DEG)
    return out


def vertex_tables(g):
    js = g.json
    prims = js["meshes"][0]["primitives"]
    assert len(prims) == 1, "expected one primitive"
    at = prims[0]["attributes"]
    assert "JOINTS_1" not in at, "expected one joint set"
    pos, _ = g.accessor(at["POSITION"])
    J, _ = g.accessor(at["JOINTS_0"], as_float=False)
    W, _ = g.accessor(at["WEIGHTS_0"])
    n = len(pos) // 3
    dom_j, dom_w = [0] * n, [0.0] * n
    for i in range(n):
        acc = {}
        for k in range(4):
            w = W[4 * i + k]
            if w > 0:
                acc[J[4 * i + k]] = acc.get(J[4 * i + k], 0.0) + w
        if acc:
            j = max(acc, key=acc.get)
            dom_j[i], dom_w[i] = j, acc[j]
    return pos, J, W, dom_j, dom_w


def clip_frames(clip, fps=FPS):
    """Every frame time of a clip at 30 a second, and its end."""
    n = max(1, int(round((clip.end - clip.start) * fps)))
    return [clip.start + k / fps for k in range(n)] + [clip.end]


def skin_frames(g):
    """For every frame of every clip: the skinning matrix (joint world x inverse bind) of every joint."""
    js = g.json
    joints = js["skins"][0]["joints"]
    ibm, _ = g.accessor(js["skins"][0]["inverseBindMatrices"])
    IBM = [ibm[16 * k:16 * k + 16] for k in range(len(joints))]
    frames, spans = [], []
    for an in js["animations"]:
        clip = gltf_io.Clip(g, an)
        a = len(frames)
        for t in clip_frames(clip):
            wmt = clip.pose(t)
            frames.append([gltf_io.mat_mul(wmt[joints[k]], IBM[k]) for k in range(len(joints))])
        spans.append((an.get("name"), a, len(frames)))
    return frames, spans


def _tp(m, v):
    return (m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
            m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14])


def _tv(m, v):
    return (m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
            m[2] * v[0] + m[6] * v[1] + m[10] * v[2])


def drift_of(frames, v, n0, skin, parent, spans=None):
    """How far a node that is a rigid child of `parent` strays from its skin vertex over the frames: the
    largest distance, the 95th percentile, and the largest offsets outside and inside along the skin's normal.
    With the rest bind equal to the rest pose (checked: joint world x inverse bind = identity), a rigid child's
    position is the parent's skinning matrix times the vertex."""
    worst, out_max, in_max = 0.0, 0.0, 0.0
    ds = []
    by_clip = {}
    for f, ms in enumerate(frames):
        sx = sy = sz = nx = ny = nz = 0.0
        for j, w in skin:
            p = _tp(ms[j], v)
            q = _tv(ms[j], n0)
            sx += w * p[0]; sy += w * p[1]; sz += w * p[2]
            nx += w * q[0]; ny += w * q[1]; nz += w * q[2]
        r = _tp(ms[parent], v)
        dx, dy, dz = r[0] - sx, r[1] - sy, r[2] - sz
        d = math.sqrt(dx * dx + dy * dy + dz * dz)
        ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        o = (dx * nx + dy * ny + dz * nz) / ln
        ds.append(d)
        worst = max(worst, d)
        out_max = max(out_max, o)
        in_max = max(in_max, -o)
    if spans:
        for name, a, b in spans:
            by_clip[name] = round(max(ds[a:b]) * 1000, 1)
    ds.sort()
    return {"max_mm": round(worst * 1000, 2), "p95_mm": round(ds[int(0.95 * (len(ds) - 1))] * 1000, 2),
            "outside_max_mm": round(out_max * 1000, 2), "inside_max_mm": round(in_max * 1000, 2), "by_clip_max_mm": by_clip}


CANDIDATE_RADIUS = 0.025   # look for a steadier vertex within 2.5 cm of the ray ...
CANDIDATE_DEPTH = 0.010    # ... and within 1 cm of the outermost depth, so it is still on the outside
MAX_CANDIDATES = 80


def choose_vis(newest, g_all):
    """For each VIS_PLAN row, a skin vertex on the outside of the row's body part, near the row's ray, and the
    joint to parent its node to: among the vertices within CANDIDATE_RADIUS of the ray and CANDIDATE_DEPTH of the
    outermost one, and the joints each is weighted to, the pair whose node stays closest to the skin over every
    frame of every clip."""
    js = newest.json
    names = joint_names(js)
    jidx = {nm: k for k, nm in enumerate(names)}
    joints = js["skins"][0]["joints"]
    wm = gltf_io.world_matrices(js)
    P = {nm: tuple(wm[joints[k]][12:15]) for k, nm in enumerate(names)}
    pos, J, W, _, _ = vertex_tables(newest)
    nrm, _ = newest.accessor(js["meshes"][0]["primitives"][0]["attributes"]["NORMAL"])
    nv = len(pos) // 3
    frames, spans = skin_frames(g_all)
    rows, used_pos = [], set()
    for vi, (where, orig, d, allowed) in enumerate(VIS_PLAN):
        if orig[0] == "headc":
            o = (P["Head"][0], P["FacialBone"][1], P["Head"][2])
        elif orig[0] == "at":
            o = P[orig[1]]
        elif orig[0] == "off":
            o = tuple(p + q for p, q in zip(P[orig[1]], orig[2]))
        else:  # lerp
            a, b, f = P[orig[1]], P[orig[2]], orig[3]
            o = tuple(x + f * (y - x) for x, y in zip(a, b))
        allow = {jidx[a] for a in allowed}
        near = []  # (t, perp, i)
        for i in range(nv):
            share = sum(W[4 * i + k] for k in range(4) if J[4 * i + k] in allow)
            if share < REGION_MIN:
                continue
            rx, ry, rz = pos[3 * i] - o[0], pos[3 * i + 1] - o[1], pos[3 * i + 2] - o[2]
            t = rx * d[0] + ry * d[1] + rz * d[2]
            if t <= 0:
                continue
            perp = math.sqrt(max(0.0, rx * rx + ry * ry + rz * rz - t * t))
            if perp <= max(RADII[-1], CANDIDATE_RADIUS):
                near.append((t, perp, i))
        top, radius = None, None
        for r in RADII:
            inside = [x for x in near if x[1] <= r]
            if inside:
                top, radius = max(inside), r
                break
        if top is None:
            raise SystemExit(f"no vertex found for vis.{vi:02d} ({where})")
        reach = max(radius, CANDIDATE_RADIUS)
        cand = sorted((x for x in near if x[1] <= reach and x[0] >= top[0] - CANDIDATE_DEPTH), key=lambda x: x[1])
        seen, pool = set(), []
        for t, perp, i in cand:
            key = (round(pos[3 * i], 5), round(pos[3 * i + 1], 5), round(pos[3 * i + 2], 5))
            if key in seen or key in used_pos:
                continue
            seen.add(key)
            pool.append((t, perp, i))
            if len(pool) >= MAX_CANDIDATES:
                break
        best = None
        for t, perp, i in pool:
            skin = {}
            for k in range(4):
                if W[4 * i + k] > 0:
                    skin[J[4 * i + k]] = skin.get(J[4 * i + k], 0.0) + W[4 * i + k]
            skin = list(skin.items())
            v = (pos[3 * i], pos[3 * i + 1], pos[3 * i + 2])
            n0 = (nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2])
            for j, _ in skin:
                dr = drift_of(frames, v, n0, skin, j)
                score = (dr["max_mm"], perp)
                if best is None or score < best[0]:
                    best = (score, i, j, skin, v, n0, t, perp)
        _, i, j, skin, v, n0, t, perp = best
        used_pos.add((round(v[0], 5), round(v[1], 5), round(v[2], 5)))
        first = top[2]
        dr = drift_of(frames, v, n0, skin, j, spans)
        local = gltf_io.mat_point(gltf_io.mat_inv(wm[joints[j]]), v)
        rows.append({"name": f"vis.{vi:02d}", "where": where, "joint": names[j], "joint_node": joints[j],
                     "vertex": i, "rest_world_m": [round(x, 6) for x in v], "local_translation": list(local),
                     "weights": {names[jj]: round(w, 4) for jj, w in sorted(skin, key=lambda x: -x[1])},
                     "origin_m": [round(x, 4) for x in o], "direction": list(d), "ray_radius_m": radius,
                     "off_ray_m": round(perp, 4), "below_outermost_m": round(top[0] - t, 4),
                     "outermost_vertex": first, "candidates": len(pool), "drift": dr})
    return rows, len(frames)


def append_bytes(binc, data):
    """Append data at a 4-byte boundary; return its offset."""
    while len(binc) % 4:
        binc.append(0)
    off = len(binc)
    binc += data
    return off


def accessor_raw(g, ai):
    a = g.json["accessors"][ai]
    assert "sparse" not in a, "sparse animation accessors not expected"
    bv = g.json["bufferViews"][a["bufferView"]]
    size = gltf_io.COMPONENT[a["componentType"]][1] * gltf_io.NCOMP[a["type"]]
    assert bv.get("byteStride", size) == size, "strided animation data not expected"
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return g.bin[off:off + size * a["count"]]


def add_clips(newest, climb):
    """Steps 2 to 4: the newest file's JSON and binary, mantle renamed, the climb clips appended."""
    js = copy.deepcopy(newest.json)
    binc = bytearray(newest.bin)
    report = {"newest": newest.path, "climb": climb.path}
    # 3. rename climb -> mantle
    names = [a.get("name") for a in js["animations"]]
    assert names.count("climb") == 1, f"expected one clip named climb, found {names.count('climb')}"
    ci = names.index("climb")
    js["animations"][ci]["name"] = "mantle"
    js["animations"][ci]["extras"] = {
        "renamed_from": "climb",
        "stand_in_for": "auto-mantle",
        "source": "Tripo's ledge climb as it is in hands fix 5's newest file (sky_final7.glb); keys unchanged",
    }
    report["mantle"] = {"index": ci, "renamed_from": "climb"}
    # 4. append climb clips
    by_name = {n.get("name"): i for i, n in enumerate(js["nodes"])}
    cnodes = climb.json["nodes"]
    copied = []
    for an in climb.json["animations"]:
        if not an.get("name", "").startswith("climb_"):
            continue
        if an["name"] in names:
            raise SystemExit(f"clip {an['name']} already in the newest file")
        amap = {}
        new_samplers = []
        for s in an["samplers"]:
            ns = dict(s)
            for key in ("input", "output"):
                old = s[key]
                if old not in amap:
                    src = climb.json["accessors"][old]
                    data = accessor_raw(climb, old)
                    off = append_bytes(binc, data)
                    js["bufferViews"].append({"buffer": 0, "byteOffset": off, "byteLength": len(data)})
                    acc = {k: v for k, v in src.items() if k in ("componentType", "type", "count", "min", "max",
                                                                  "normalized", "name")}
                    acc["bufferView"] = len(js["bufferViews"]) - 1
                    js["accessors"].append(acc)
                    amap[old] = len(js["accessors"]) - 1
                ns[key] = amap[old]
            new_samplers.append(ns)
        chans = []
        for ch in an["channels"]:
            tgt = dict(ch["target"])
            nm = cnodes[tgt["node"]].get("name")
            if nm not in by_name:
                raise SystemExit(f"{an['name']}: node {nm} is not in the newest file")
            tgt["node"] = by_name[nm]
            chans.append({"sampler": ch["sampler"], "target": tgt})
        na = {"name": an["name"], "channels": chans, "samplers": new_samplers}
        if "extras" in an:
            na["extras"] = copy.deepcopy(an["extras"])
        js["animations"].append(na)
        copied.append(an["name"])
    report["climb_clips_copied"] = copied
    return js, binc, report


def pick_vis_points(newest, js, binc):
    """Step 5's choices, made on the newest file's rest pose and every frame of every clip (mantle and climb too)."""
    return choose_vis(newest, gltf_io.GLB.from_parts(js, binc))


def build(newest, climb, out_path):
    js, binc, report = add_clips(newest, climb)
    # 5. vis nodes
    picks, nframes = pick_vis_points(newest, js, binc)
    report["vis_frames_checked"] = nframes
    for p in picks:
        node = {"name": p["name"], "translation": p["local_translation"], "extras": {"vis_point": p["where"]}}
        js["nodes"].append(node)
        k = len(js["nodes"]) - 1
        js["nodes"][p["joint_node"]].setdefault("children", []).append(k)
        p["node"] = k
    report["vis_points"] = picks
    while len(binc) % 4:
        binc.append(0)
    js["buffers"][0]["byteLength"] = len(binc)
    gen = js.get("asset", {}).get("generator", "")
    js["asset"]["generator"] = (gen + "; clips and vis nodes added by aetherwild "
                                "tools/art/m1/characters/assemble_skywright.py").lstrip("; ")
    gltf_io.write_glb(out_path, js, binc)
    return report


def verify(out_path, newest, climb, report):
    g = gltf_io.GLB(out_path)
    js = g.json
    res = {}
    # original nodes unchanged (apart from joints gaining vis children)
    diffs = []
    for i, n in enumerate(newest.json["nodes"]):
        m = dict(js["nodes"][i])
        o = dict(n)
        mc = [c for c in m.get("children", []) if c < len(newest.json["nodes"])]
        if mc:
            m["children"] = mc
        else:
            m.pop("children", None)
        if m != o:
            diffs.append(n.get("name"))
    res["original_nodes_unchanged"] = not diffs
    res["original_node_differences"] = diffs

    def anim_bytes(gl, an):
        return [(accessor_raw(gl, s["input"]), accessor_raw(gl, s["output"]), s.get("interpolation", "LINEAR"))
                for s in an["samplers"]]

    def chan_sig(gl, an):
        return [(gl.json["nodes"][c["target"]["node"]].get("name"), c["target"]["path"], c["sampler"])
                for c in an["channels"]]

    same = []
    for i, an in enumerate(newest.json["animations"]):
        bn = js["animations"][i]
        ok = anim_bytes(newest, an) == anim_bytes(g, bn) and chan_sig(newest, an) == chan_sig(g, bn)
        same.append((an["name"], bn["name"], ok))
    res["newest_clips_byte_identical"] = all(x[2] for x in same)
    res["newest_clips"] = same
    src = {a["name"]: a for a in climb.json["animations"]}
    cp = []
    for bn in js["animations"][len(newest.json["animations"]):]:
        an = src[bn["name"]]
        ok = (anim_bytes(climb, an) == anim_bytes(g, bn) and chan_sig(climb, an) == chan_sig(g, bn)
              and an.get("extras") == bn.get("extras"))
        cp.append((bn["name"], ok))
    res["climb_clips_byte_identical"] = all(x[1] for x in cp)
    res["climb_clips"] = cp
    wm = gltf_io.world_matrices(js)
    worst = 0.0
    for p in report["vis_points"]:
        w = wm[p["node"]][12:15]
        worst = max(worst, math.dist(w, p["rest_world_m"]))
    res["vis_rest_worst_offset_mm"] = round(worst * 1000, 4)
    res["mesh_skin_materials_unchanged"] = (js["meshes"] == newest.json["meshes"] and js["skins"] == newest.json["skins"]
                                            and js["materials"] == newest.json["materials"]
                                            and js.get("images") == newest.json.get("images")
                                            and js.get("textures") == newest.json.get("textures"))
    res["original_binary_prefix_identical"] = g.bin[:len(newest.bin)] == newest.bin
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--newest", required=True)
    ap.add_argument("--climb", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--log", required=True)
    ap.add_argument("--dry-run", action="store_true", help="compare and pick the vis points only")
    a = ap.parse_args()
    newest, climb = gltf_io.GLB(a.newest), gltf_io.GLB(a.climb)
    cmp_ = compare_skeletons(newest, climb)
    print("skeleton:", json.dumps(cmp_))
    log = {"inputs": {"newest": {"path": a.newest, "sha256": gltf_io.sha256_file(a.newest)},
                      "climb": {"path": a.climb, "sha256": gltf_io.sha256_file(a.climb)}},
           "skeleton_comparison": cmp_, "tolerances": {"mm": TOL_MM, "deg": TOL_DEG}}
    if not cmp_["match"]:
        log["result"] = "skeletons differ: not assembled (the clips would need retargeting)"
        with open(a.log, "w") as f:
            json.dump(log, f, indent=1)
        raise SystemExit("skeletons differ beyond the tolerances; stopping")
    if a.dry_run:
        js, binc, _ = add_clips(newest, climb)
        rows, nframes = pick_vis_points(newest, js, binc)
        print("frames checked", nframes)
        for p in rows:
            dr = p["drift"]
            worst_clip = max(dr["by_clip_max_mm"].items(), key=lambda x: x[1])
            print(p["name"], f"{p['where']:<30}", f"{p['joint']:<18}", p["rest_world_m"], "off ray", p["off_ray_m"],
                  "below", p["below_outermost_m"], "cands", p["candidates"], "| drift max", dr["max_mm"], "p95",
                  dr["p95_mm"], "out", dr["outside_max_mm"], "in", dr["inside_max_mm"], "worst clip", worst_clip,
                  p["weights"])
        return
    rep = build(newest, climb, a.out)
    ver = verify(a.out, newest, climb, rep)
    log.update({"build": rep, "verify": ver, "output": {"path": a.out, "sha256": gltf_io.sha256_file(a.out),
                                                         "bytes": os.path.getsize(a.out)}})
    with open(a.log, "w") as f:
        json.dump(log, f, indent=1)
    print("verify:", json.dumps({k: v for k, v in ver.items() if k not in ("newest_clips", "climb_clips")}))
    ok = (ver["original_nodes_unchanged"] and ver["newest_clips_byte_identical"] and ver["climb_clips_byte_identical"]
          and ver["vis_rest_worst_offset_mm"] < 0.01 and ver["mesh_skin_materials_unchanged"]
          and ver["original_binary_prefix_identical"])
    print("ASSEMBLED" if ok else "ASSEMBLY CHECK FAILED", a.out)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
