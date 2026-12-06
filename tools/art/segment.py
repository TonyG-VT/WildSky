# Split a character into parts with Tripo's segmentation, and use the parts for clean skin weights.
#
# The user asked for segmentation "so It look and works more natural, Like right now the feet, walking,
# boots look odd": Tripo's auto-weights blend most of each boot between Foot and ToeBase (and Calf), so
# the boots bent like rubber, and hard parts (buckles, a bag, tools) bent with the cloth under them.
#
# ---------------------------------------------------------------------------------------------------
# 1. In the build (tools/art/character_kit.py), inside Blender, right after the import and before
#    retarget, push, chalk, feet, hands, NLA tracks, scale and export, on the raw-size rig:
#
#        import segment                                    # the kit already has tools/art on sys.path
#        pm = segment.part_map_for(args.sources[0])        # the character's parts.json, or None
#        if pm:
#            skin = [o for o in bpy.data.objects if o.type == "MESH"
#                    and not (o.parent is None and o.name.startswith("Icosphere"))]  # not the bone-shape sphere
#            segment.apply_parts(arm, skin, pm, args.height)
#
#    (This is what character_kit.py's --parts option runs.) The part map is found by the first source
#    file: the character's "build" file in CHARACTERS below. With another first file (its rig file, say),
#    part_map_for warns and returns None; "transfer --build THAT.glb" makes the map for it.
#
#    apply_parts(arm, meshes, part_map_path, final_height) works offline from the part map (parts.json in
#    the character's segment folder): a part label for every vertex of the build mesh, plus the vertex
#    count and position checks; a mesh that doesn't match is refused with a ValueError. It reweights by
#    rule, per leg:
#      * boot body: Foot only;
#      * toe cap: ToeBase only, with a narrow blend band (crease_mm, 8 mm at final size) centred on the
#        vertical plane through the ball joint (ToeBase's head), so the boot creases only at the ball; the
#        band widens up the vamp and down the sole (crease_depth_gain, 0.5 mm per mm each way: about 30 mm at
#        the vamp's top, where bending the toes moves the boot most and a narrow band folded), and that
#        widening fades out above the ankle joint (crease_shaft_mm), so the shaft never rides the toes;
#      * sole: the same split - under the body on Foot, under the toe cap on ToeBase;
#      * boot shaft (the boot above the ankle joint): Foot at the ankle joint, Calf from just below its rim
#        up, blending over the whole shaft in every column (azimuth about the shin): slowly where the column
#        stands far in front of or behind the ankle's axis (the instep and tongue), faster near it, so bending
#        the foot squeezes the shaft evenly and the ankle creases smoothly (ankle_rim_mm; ankle_rim_mm=None:
#        the old fixed band ankle_mm, measured up the shin from the ankle joint, at final size); a column
#        shorter than ankle_min_band_mm (80 mm: a boot cut low at the back, and the short front of the
#        shaft over the instep, which a planted push or climb bends 40-48 degrees) stops short of a full Calf
#        weight at its rim, so its blend is no steeper than that (52 mm crushed the collar onto the laces:
#        shortest shaft edge 0.27-0.31x at 43-48 degrees in Skywright's push, 0.38-0.42x at 80 mm);
#      * hard parts (buckles, fittings, a bag, a pendant, tools): rigid on the one bone they ride on, the
#        dominant bone of their current weights, per object: a connected piece, with pieces of the same
#        part closer than merge_mm (5 mm) joined, such as a buckle's frame and hook (hard_bones, or a
#        part's own "bone" in the part map, overrides the bone by part); every vertex of an object gets
#        weight 1 on that bone, so it never bends; a part's "bone" may instead be "mean" (the mean of the
#        object's own weights) or a fixed blend, one set of weights for the whole object, for a part fixed to
#        cloth that blends several bones (see PART_SETTINGS below);
#      * cloth and skin keep their weights; only the seams these rules make are smoothed: the change a
#        rule made (new minus old weights) spreads into the cloth around it as a smooth (harmonic) field
#        that fades to nothing seam_mm (40 mm) away, so the cloth gains only the bones the rules gave and
#        nothing changes where a rule changed nothing; and cloth lying on a reweighted part (the bib under
#        a bell, a sock inside a boot, the belt under a buckle) takes the part's change within
#        follow_mm[0] (3 mm; boot_follow_mm, 6.5 mm, next to a boot, whose shaft blends Calf and Foot) of
#        its surface, fading out by follow_mm[1] (12 mm; 14 mm next to a boot), so a rigid part doesn't
#        slide over the cloth under it (which often has the part's colours painted on it) and cloth
#        doesn't poke through a boot; cloth between two ruled objects that changed differently follows
#        neither, so it blends from one to the other instead of tearing;
#      * hand and finger vertices are never changed (every vertex with any Hand or finger weight, and
#        every part of kind "hand").
#    Co-located vertices (the mesh is split along UV seams) always get identical weights, so it can't
#    tear. At most 4 bone influences per vertex, normalized. Weights change only on the boots (Calf, Foot,
#    ToeBase), on hard objects (one set of weights each) and in the seams around them. It also adds an integer point
#    attribute "_part" with the names in the mesh's "part_names" property (exported only with
#    export_attributes / export_extras), for selective editing, and on request (add_groups=True) a vertex
#    group per part ("part:<name>", weight 1, matching no bone, so it never deforms and the glTF exporter
#    skips it). Those groups are off by default: a step that picks each vertex's strongest vertex group
#    (the kit's fix_straps, after this step) would take a part group for it, at weight 1, and treat the
#    whole body as a strap (review-3 int-straps-parts: Skywright's cuffs repainted). It returns a report
#    dict.
#
# 2. From the command line (inside Blender), to redo or extend the part map:
#
#        seg() { /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
#                --python tools/art/segment.py -- "$@"; }                  # run from the repo root
#        seg prepare  --character skywright --out /tmp/sky_input.glb       # step 2: the rest-pose GLB for Tripo
#        seg segment  --character skywright --jobs detailed,balanced,v1    # step 3: Tripo (spends credits)
#        seg list     --character skywright --source detailed              # each Tripo part, piece by piece
#        seg transfer --character skywright                                # step 4: offline, writes parts.json
#        seg check    --character skywright [--build OTHER.glb]            # does a mesh match the part map?
#        seg apply    --character skywright --out /tmp/sky_parts.glb       # test: import, apply_parts, export
#        seg apply    --character skywright --out /tmp/x.glb --set seam_mm=30 --set follow_mm=0,0  # other settings
#
#    "segment" exports the input itself (as "prepare" does, after checking the build mesh against the
#    rig file's), runs each Tripo job (retrying while Tripo answers "concurrency limit" or an upload times
#    out), and saves each job's files in the segment folder's tripo/ folder and a record of it (task id,
#    settings, credits) in tripo_jobs.json. "transfer" fits each segmented model back onto the build mesh
#    (Tripo returns it centred and scaled to a height of 1; the fit is checked), finds the Tripo part
#    under every build-mesh triangle, and names the parts with the rules in the folder's labels.json.
#    Tripo's segment models return unnamed, numbered parts (smartsegment, which names its parts, failed
#    server-side for every input on 2026-10-26 and 27), so labels.json names them: each rule picks triangles by
#    their part numbers in one or more Tripo results (or by part name, for a named result), and
#    optionally by a box (armature space, raw size, metres), a side and the metallic map; the first
#    matching rule wins. A rule may also carry "bone" (the bone a hard part rides, instead of its
#    dominant one) and "merge_mm" (join that hard part's pieces closer than this into one object), which
#    go into parts.json for apply_parts. A re-run of Tripo numbers its parts afresh, so labels.json must
#    be redone after one ("list" shows each part's pieces with place, size, metal and bones). Where the
#    segmentation doesn't split what the weight rules need (a boot's toe cap, body and shaft), the rule
#    says "split": "boot" and the split is made from the bones; those parts are marked derived.
#
# 2026-11-02 (feet fix round 4, review-4 bag-belt-tear): cloth a hard part only rests on keeps its own weights
# (apply_parts' rest_hold, rest_release_mm, rest_keep_mm): the cloth welded to such a part is held at its own
# weights, another part's followers near it let go so the cloth between grades from one part to the other, and a
# resting part inside another part's full copy zone yields to it. Skywright's belt beside the bag's loop now steps
# 0.23 at most where it stepped 0.65, and opens 14.0 mm where it opened 73.5 (_seam_field has the numbers).
#
# 2026-11-05 (feet fix round 5, review-5 integ-r5-6): a part map made for another of a character's files (a rig
# v1.0 file) goes in that file's own folder. part_map_for's warning prints the whole command, with --out
# <the file's folder>/segment/parts.json (where part_map_for finds it), and transfer refuses to write over the
# character's own parts.json when --build names another file: run as the warning printed it before, it replaced
# Rafi's rig v3.0 map with a map for the v1.0 mesh, and the shipping build would have stopped on the vertex count.
# The weights apply_parts gives are unchanged.
#
# 2026-11-05 (feet fix round 5, review-5 deform-r5-2): _seam_field's docstring now says what a resting part inside
# a copied part's full copy zone still does: it releases the followers of the other copied parts near it, as every
# resting part does (Skywright's key ring and bag release the toggles' followers, so the jacket-toggles weld steps
# 0.22 and opens 13.3 mm at most, Tripo's weights 10.1). The code and the weights apply_parts gives are unchanged.
#
# Characters face +X, +Y is their left, +Z is up; the floor is z = 0. Distances given in mm are at the
# character's final size (final_height); the rig itself is raw size (about 0.98 m) when this runs.
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:
    import bpy
    import numpy as np
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
except ImportError:  # imported outside Blender: only the constants are usable
    bpy = None

REPO = Path(__file__).resolve().parents[2]
FORMAT = "aetherwild-part-map/1"
CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"  # one character per vertex
KIND_PRIORITY = {"hand": 3, "hard": 2, "boot": 1, "keep": 0}  # a vertex on a border takes the higher kind
# optional per-part keys a labels.json rule can carry into parts.json
PART_SETTINGS = ("bone", "merge_mm", "seam", "follow_mm", "seam_mm")
# bone (hard parts): the bone it rides rigidly, or "mean": the mean of its own weights on all its vertices, or a
# fixed blend {bone: weight, ...} (normalized, at most 4 bones) for every vertex of the part: it cannot bend
# under one bone, and it moves with cloth that blends those bones (a belt buckle on a belt that follows the hips
# and both thighs). A blend of bones that turn apart still shears a little (linear blend skinning).
# follow_mm (hard parts): [in, out] mm: the cloth it may reach (its "seam") within `in` of its surface takes the
# part's new weights there, as cloth next to a boot does, fading out by `out` (instead of the part's change
# within follow_mm), so a buckle and the belt and waistband around it move as one piece.
# seam_mm (hard parts): how far its change spreads into that cloth (instead of seam_mm).
# seam (hard parts): the cloth parts, by name, the part's change may spread into (its seam field and the cloth
# that follows its surface): [] for none, so cloth the part only rests on (a bag on a trouser leg) keeps its
# own weights and slides under it; absent: any cloth, as before
HAND_BONE = re.compile(r"^[LR]_(Hand|Thumb\d|Index\d|Mid\d|Ring\d|Pinky\d)$")

CHARACTERS = {
    "skywright": {
        "build": "art/3d/source/tripo/skywright/anim-a/tripo-out/sky-anim-a-bfb7503f/model.glb",
        "rig": "art/3d/source/tripo/skywright/rig/tripo-out/sky-rig-rig-1c557e92/model.glb",
        "folder": "art/3d/source/tripo/skywright/segment",
        "final_height": 1.25,
        "hint": ("hair, face, ears, neck, scarf, hood, jacket body, left upper sleeve, right upper sleeve, "
                 "left lower sleeve, right lower sleeve, left fleece cuff, right fleece cuff, jacket toggle "
                 "buttons, bag strap, strap buckle, satchel bag, bag buckle, belt, belt buckle, brass key ring, "
                 "left fingerless glove, right fingerless glove, left fingers, right fingers, pants seat, left "
                 "thigh, right thigh, left shin, right shin, cargo pockets, knee patches, left rolled pant cuff, "
                 "right rolled pant cuff, left sock, right sock, left boot collar, right boot collar, left boot "
                 "shaft with laces, right boot shaft with laces, left boot body, right boot body, left boot toe "
                 "cap, right boot toe cap, left boot sole, right boot sole, left boot heel, right boot heel"),
    },
    "rafi": {
        "build": "art/3d/source/tripo/rafi/anim3/tripo-out/rafi-anim3-45a9e079/model.glb",
        "rig": "art/3d/source/tripo/rafi/rig3/tripo-out/rafi-rig3-rig-df7e0748/model.glb",
        "folder": "art/3d/source/tripo/rafi/segment",
        "final_height": 1.1,
        "hint": ("knit beanie, curly hair, face, ears, neck, sweater body, left upper sleeve, right upper sleeve, "
                 "left lower sleeve, right lower sleeve, left fleece cuff, right fleece cuff, left hand, right "
                 "hand, overall bib, overall straps, strap buckles, overall buttons, necklace cord, brass bell "
                 "pendant, tools in bib pocket, overall seat, left thigh, right thigh, left shin, right shin, side "
                 "pockets, brush in pocket, oil can in pocket, knee patches, left rolled pant cuff, right rolled "
                 "pant cuff, left sock, right sock, left boot shaft with laces, right boot shaft with laces, left "
                 "boot body, right boot body, left boot toe cap, right boot toe cap, left boot sole, right boot "
                 "sole, left boot heel, right boot heel"),
    },
}

TRIPO_JOBS = {  # name -> (tripo mesh subcommand, its settings)
    "smart": ("smartsegment", ["--seg-type", "model", "--granularity", "fine"]),
    "detailed": ("segment", ["--model", "v2.0-20260430", "-p", "segmentation_granularity=detailed",
                             "-p", "split_by_connectivity=false"]),
    "balanced": ("segment", ["--model", "v2.0-20260430", "-p", "segmentation_granularity=balanced",
                             "-p", "split_by_connectivity=false"]),
    "v1": ("segment", ["--model", "v1.0-20250506"]),
}


def _log(verbose, *a):
    if verbose:
        print("[segment]", *a)


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _resolve(path):
    """An absolute path as is; a relative one from the current folder if it exists there, else the repo."""
    path = Path(path)
    if path.is_absolute():
        return path
    return path.resolve() if path.exists() else REPO / path


def _rel(path):
    try:
        return str(Path(path).resolve().relative_to(REPO))
    except ValueError:
        return str(path)


# ------------------------------------------------------------------------------------------- mesh basics
def _local_coords(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def _to_space(co, matrix):
    m = np.array(matrix)
    return co @ m[:3, :3].T + m[:3, 3]


def _arm_coords(arm, obj):
    """Rest positions of obj's vertices in the armature's own space (raw size, whatever the object scale)."""
    return _to_space(_local_coords(obj), arm.matrix_world.inverted() @ obj.matrix_world)


def _weld(co, decimals=6):
    """Group co-located vertices: (weld id per vertex, number of welds, one vertex per weld)."""
    _, first, inv = np.unique(np.round(co, decimals), axis=0, return_index=True, return_inverse=True)
    return inv.ravel(), len(first), first


def _neighbors(obj, weld, nw):
    ev = np.empty(len(obj.data.edges) * 2, dtype=np.int64)
    obj.data.edges.foreach_get("vertices", ev)
    e = weld[ev.reshape(-1, 2)]
    e = np.unique(np.sort(e[e[:, 0] != e[:, 1]], axis=1), axis=0)
    nb = [[] for _ in range(nw)]
    for a, b in e:
        nb[a].append(b)
        nb[b].append(a)
    return nb


def _components(members, nb):
    """Connected pieces among the given weld ids, through the welded edges."""
    members = set(int(m) for m in members)
    seen, comps = set(), []
    for m in members:
        if m in seen:
            continue
        stack, comp = [m], []
        seen.add(m)
        while stack:
            a = stack.pop()
            comp.append(a)
            for b in nb[a]:
                if b in members and b not in seen:
                    seen.add(b)
                    stack.append(b)
        comps.append(comp)
    return comps


def _hard_objects(members, nb, wco, merge_dist):
    """The objects of a hard part: its connected pieces, with pieces closer than merge_dist to each other
    (a buckle's frame and its hook, a toggle and its loop) joined into one object, as lists of weld ids."""
    comps = [np.array(c) for c in _components(members, nb)]
    if len(comps) < 2 or merge_dist <= 0:
        return [[c] for c in comps]
    owner = np.full(len(wco), -1)
    kd = KDTree(int(sum(len(c) for c in comps)))
    for ci, c in enumerate(comps):
        owner[c] = ci
        for w in c.tolist():
            kd.insert(wco[w], w)
    kd.balance()
    parent = list(range(len(comps)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for ci, c in enumerate(comps):
        for w in c.tolist():
            for _, other, _ in kd.find_range(wco[w], merge_dist):
                a, b = find(ci), find(int(owner[other]))
                if a != b:
                    parent[a] = b
    groups = {}
    for ci, c in enumerate(comps):
        groups.setdefault(find(ci), []).append(c)
    return list(groups.values())


def _triangles(obj):
    """(vertex ids, loop ids) of every triangle of obj's mesh."""
    me = obj.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    tv = np.empty(n * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tv)
    tl = np.empty(n * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", tl)
    return tv.reshape(-1, 3), tl.reshape(-1, 3)


# -------------------------------------------------------------------------------------- part map files
def _encode(labels):
    return "".join(CODES[i] for i in labels)


def _decode(text):
    look = {c: i for i, c in enumerate(CODES)}
    return np.array([look[c] for c in text], dtype=np.int64)


def load_part_map(path):
    path = _resolve(path)
    pm = json.loads(path.read_text())
    if pm.get("format") != FORMAT:
        raise ValueError(f"{path}: not a part map ({pm.get('format')!r})")
    pm["_labels"] = _decode(pm["vertex_parts"])
    pm["_derived"] = np.array([c == "1" for c in pm.get("vertex_derived", "0" * len(pm["_labels"]))])
    pm["_path"] = str(path)
    return pm


def _own_map(build):
    """Where a part map made for this file (not a character's first source file) belongs: its own folder's
    segment/parts.json, which part_map_for finds by the map's mesh source (2026-11-05, review-5 integ-r5-6)."""
    return _resolve(build).resolve().parent / "segment" / "parts.json"


def part_map_for(source):
    """The part map made for this build GLB (a character's first source file), or None. It finds the map by
    file, so it warns when the file is another of a character's Tripo files (such as its rig file), whose
    mesh the map wasn't made for."""
    src = _resolve(source).resolve()
    for c in CHARACTERS.values():
        pm = REPO / c["folder"] / "parts.json"
        if pm.exists() and (REPO / c["build"]).resolve() == src:
            return str(pm)
    for pm in sorted((REPO / "art/3d/source").glob("**/segment/parts.json")):
        try:
            if _resolve(json.loads(pm.read_text())["mesh"]["source"]).resolve() == src:
                return str(pm)
        except (KeyError, ValueError):
            continue
    for name, c in CHARACTERS.items():
        if (REPO / c["folder"]).parent.resolve() in src.parents:
            print(f"[segment] WARNING: no part map for {_rel(src)}, so no part weights ({name}'s part map is for "
                  f"{c['build']}); for this file run: segment.py transfer --character {name} --build {_rel(src)} "
                  f"--out {_rel(_own_map(src))}")
    return None


def mesh_matches(pm, obj):
    """'' if obj is the mesh this part map was made for, else why it isn't."""
    m = pm["mesh"]
    if len(obj.data.vertices) != m["verts"]:
        return f"{obj.name}: {len(obj.data.vertices)} vertices, the part map has {m['verts']}"
    if len(obj.data.polygons) != m["faces"]:
        return f"{obj.name}: {len(obj.data.polygons)} faces, the part map has {m['faces']}"
    tol = m.get("tolerance", 1e-5)
    for i, x, y, z in m["checks"]:
        c = obj.data.vertices[i].co
        if abs(c.x - x) > tol or abs(c.y - y) > tol or abs(c.z - z) > tol:
            return f"{obj.name}: vertex {i} is at {tuple(round(v, 6) for v in c)}, the part map has {(x, y, z)}"
    return ""


def _mesh_record(obj, source, raw_height, n_checks=32):
    co = _local_coords(obj)
    rng = np.random.default_rng(7)
    picks = sorted(set([0, len(co) - 1] + rng.choice(len(co), n_checks - 2, replace=False).tolist()))
    return {"source": source, "object": obj.name, "verts": len(co), "faces": len(obj.data.polygons),
            "raw_height": round(float(raw_height), 6), "tolerance": 1e-5,
            "checks": [[int(i)] + [round(float(v), 7) for v in co[i]] for i in picks]}


# ------------------------------------------------------------------------------------ the boot geometry
def _leg_frames(arm, final_height, raw_height):
    """Per side: the ankle, ball and knee joints (armature space), the forward and shin directions, and
    raw metres per final millimetre."""
    mm = 0.001 * raw_height / final_height
    out = {}
    for s in "LR":
        b = arm.data.bones
        ankle = np.array(b[f"{s}_Foot"].head_local)
        ball = np.array(b[f"{s}_ToeBase"].head_local)
        knee = np.array(b[f"{s}_Calf"].head_local)
        fwd = ball - ankle
        fwd[2] = 0.0
        fwd /= np.linalg.norm(fwd)
        shin = (knee - ankle) / np.linalg.norm(knee - ankle)
        out[s] = dict(ankle=ankle, ball=ball, knee=knee, fwd=fwd, shin=shin, mm=mm)
    return out


def _ankle_band(p, leg, shaft, ankle_mm, rim_mm, lever_floor_mm=15.0, bins=24, slice_mm=6.0, min_band_mm=None):
    """The shaft's Calf weight for boot points p: 0 at the ankle joint's height (ankle_mm[0] up the shin), 1 at
    rim_mm below the shaft's own rim, in every column of the shaft (azimuth about the shin). Bending the foot up
    or down squeezes or stretches the shaft by (distance from the ankle's lateral axis) x (angle), so within a
    column the weight rises in proportion to the integral of dt / lever (lever = that distance, at least
    lever_floor_mm): slowly where the instep and tongue stand far in front of the axis, faster near the shin and
    at the sides, which gives the same squeeze all the way up instead of folding one edge ring. Columns are
    bins of 360/bins degrees (profiles per bin from its shaft points in slice_mm slices, interpolated between
    bins by azimuth). Points below the ankle joint (the boot body, the toe cap) get 0. min_band_mm: a column
    shorter than this tops out at (its height) / min_band_mm instead of 1 (eased round the circle)."""
    mm = leg["mm"]
    fn = leg["fwd"] - leg["shin"] * float(leg["fwd"] @ leg["shin"])
    fn = fn / np.linalg.norm(fn)
    ln = np.cross(leg["shin"], fn)
    r = p - leg["ankle"]
    t = r @ leg["shin"]
    front = r @ fn
    az = np.arctan2(r @ ln, front)
    t0 = ankle_mm[0] * mm
    k = np.floor((az + np.pi) / (2 * np.pi) * bins).astype(int) % bins
    rim = np.full(bins, np.nan)
    for b_ in range(bins):
        m = shaft & (k == b_)
        if m.any():
            rim[b_] = float(t[m].max())
    if np.isnan(rim).all():
        return _smoothstep(t0, ankle_mm[1] * mm, t)
    good = np.where(~np.isnan(rim))[0]  # empty bins: the nearest bin's rim, round the circle
    for b_ in np.where(np.isnan(rim))[0]:
        dist = np.minimum(np.abs(good - b_), bins - np.abs(good - b_))
        rim[b_] = rim[good[np.argmin(dist)]]
    rim = (np.roll(rim, 1) + 2 * rim + np.roll(rim, -1)) / 4.0
    top = np.maximum(rim - rim_mm * mm, t0 + ankle_mm[1] * mm)  # never steeper than the old band
    floor = lever_floor_mm * mm
    step = slice_mm * mm
    grid_n = 64
    prof = np.zeros((bins, grid_n))  # per bin: the weight at grid_n heights from t0 to that bin's top
    for b_ in range(bins):
        m = shaft & (k == b_)
        if not m.any():
            m = shaft & (np.minimum(np.abs(k - b_), bins - np.abs(k - b_)) <= 1)
        tg = np.linspace(t0, top[b_], grid_n)
        lev = np.full(grid_n, np.nan)
        if m.any():
            tb, fb = t[m], np.abs(front[m])
            for g in range(grid_n):
                sl = np.abs(tb - tg[g]) <= 0.5 * step
                if sl.any():
                    lev[g] = float(np.median(fb[sl]))
        if np.isnan(lev).all():
            lev[:] = floor
        else:
            ok = ~np.isnan(lev)
            lev = np.interp(np.arange(grid_n), np.where(ok)[0], lev[ok])
        inv = 1.0 / np.maximum(lev, floor)
        G = np.concatenate([[0.0], np.cumsum(0.5 * (inv[1:] + inv[:-1]) * np.diff(tg))])
        prof[b_] = G / max(G[-1], 1e-12)
        if min_band_mm:  # a short column (a boot cut low at the back) stops short of a full Calf weight
            prof[b_] *= min(1.0, (top[b_] - t0) / (min_band_mm * mm))
    centers = -np.pi + (np.arange(bins) + 0.5) * 2 * np.pi / bins
    x = (az - centers[0]) / (2 * np.pi / bins)  # fractional bin index
    i0 = np.floor(x).astype(int) % bins
    i1 = (i0 + 1) % bins
    f = x - np.floor(x)
    w = np.zeros(len(p))
    for ib, wb in ((i0, 1.0 - f), (i1, f)):
        u = np.clip((t - t0) / np.maximum(top[ib] - t0, 1e-12), 0.0, 1.0) * (grid_n - 1)
        g0 = np.minimum(np.floor(u).astype(int), grid_n - 2)
        fr = u - g0
        val = prof[ib, g0] * (1.0 - fr) + prof[ib, g0 + 1] * fr
        w += wb * val
    return np.where(t <= t0, 0.0, np.clip(w, 0.0, 1.0))


def _boot_field(p, leg, crease_mm, crease_depth_gain, ankle_mm, w_calf=None, crease_shaft_mm=15.0):
    """(w_calf, w_foot, w_toe) for boot points p (N x 3, armature space). w_calf: the shaft's Calf weight per
    point (_ankle_band), else the band ankle_mm all round. crease_shaft_mm: the crease's widening above the ball
    joint fades out over this above the ankle joint (None: no fade)."""
    mm = leg["mm"]
    d = (p - leg["ball"]) @ leg["fwd"]  # ahead of the vertical plane through the ball joint
    t = (p - leg["ankle"]) @ leg["shin"]  # above the ankle joint, along the shin
    above, below = (crease_depth_gain, crease_depth_gain) if np.isscalar(crease_depth_gain) else crease_depth_gain
    dz = p[:, 2] - leg["ball"][2]  # the band widens with height above / depth below the ball joint
    if crease_shaft_mm:  # ... up the vamp, not into the shaft
        above = above * (1.0 - _smoothstep(0.0, crease_shaft_mm * mm, t))
    half = 0.5 * crease_mm * mm + 0.5 * np.where(dz > 0, above * dz, -below * dz)
    w_toe0 = _smoothstep(-half, half, d)
    # the ankle band: Calf rises from 0 to 1 up the shin (over the whole shaft: _ankle_band)
    if w_calf is None:
        w_calf = _smoothstep(ankle_mm[0] * mm, ankle_mm[1] * mm, t)
    return w_calf, (1.0 - w_calf) * (1.0 - w_toe0), (1.0 - w_calf) * w_toe0


def _smooth_shaft(w, sel, shaft, nb, passes):
    """Smooth a boot's Calf weights w (one per weld of sel) over the mesh's edges, on the shaft only (the boot
    body and toe cap keep theirs): each pass moves every shaft weld half way to the mean of its boot
    neighbours. Returns the new w."""
    if passes <= 0 or not shaft.any():
        return w
    pos = {int(g): k for k, g in enumerate(sel)}
    nbk = [[pos[j] for j in nb[int(g)] if j in pos] for g in sel]
    idx = np.where(shaft)[0]
    w = w.copy()
    for _ in range(int(passes)):
        new = w.copy()
        for k in idx.tolist():
            if nbk[k]:
                new[k] = 0.5 * w[k] + 0.5 * float(np.mean(w[nbk[k]]))
        w = new
    return w


def _boot_sub_part(p, leg):
    """'toe', 'shaft' or 'body' for points of a boot's upper: the derived split."""
    d = (p - leg["ball"]) @ leg["fwd"]
    t = (p - leg["ankle"]) @ leg["shin"]
    return np.where(d > 0, "toe", np.where(t > 0, "shaft", "body"))


# ------------------------------------------------------------------------------------------ the seams
def _seam_field(W0, W, owner, protected, wco, weld, obj, mm, seam_mm, follow_mm, conflict=0.2, tol=1e-6,
                max_iter=5000, follow_by_owner=None, reach=None, band_by_owner=None, rest_hold=True,
                rest_release_mm=(70.0, 90.0), rest_keep_mm=6.0):
    """Spread the rules' change into the cloth around the ruled vertices; changes W in place.

    owner: per weld, the ruled object it belongs to (a boot, a hard object), -1 for the rest. Cloth (not
    ruled, not protected) closer than seam_mm to a ruled vertex is free; elsewhere the change is 0, and on
    ruled vertices it is fixed. The free change is harmonic over the mesh edges (each free vertex the
    length-weighted mean of its neighbours: smooth, no jumps), and a free vertex within follow_mm[1] of a
    ruled object's surface is also pulled to the change at the nearest point of that surface, fully within
    follow_mm[0], unless another ruled object whose change differs from that by more than `conflict` lies
    within 2 * follow_mm[1] of it (fully free within follow_mm[1]). follow_by_owner: {owner: (in, out) mm} for
    ruled objects whose followers copy the object's new weights at the nearest point instead of taking its
    change, within those radii (the boots: a sock or cuff touching a boot's shaft must move with it exactly, and
    the source weights often differ between the two, which made them slide over each other by 10-25 mm).
    reach: {owner: per-weld bool mask} for ruled objects whose change may reach only that cloth (a part's
    "seam" setting): elsewhere their change neither spreads (no seam band, no edge into the field) nor pulls.
    band_by_owner: {owner: seam_mm} for objects whose change spreads farther or nearer than seam_mm. A follower is
    released by objects whose change differs from its own by more than `conflict` (above).
    rest_hold (2026-11-02, fix round 4, review-4 bag-belt-tear): cloth a restricted part only rests on keeps its own
    weights, and the cloth between it and a copied part grades from one to the other.
      * Held: every cloth weld that shares a mesh edge with a part whose change may not reach it is held (not free,
        its change 0), and the field around it takes it as a fixed value, as it takes a ruled vertex.
      * Released: a follower of another part (a buckle's belt) within rest_release_mm[1] of such a part lets go,
        fully within rest_release_mm[0], where its target change is larger than `conflict`: it is then free, and
        the field grades it from the cloth touching its part to the held welds. 70 mm reaches past the buckle's
        near half from Skywright's bag; 50-60 mm left a one-edge step where the freed cloth met the copied cloth
        (0.45-0.48, opening 55-64 mm in the turn).
      * rest_keep_mm: a follower this close to its own part's surface never lets go (the cloth under a buckle moves
        with it, so the buckle can't sink into it).
      * Inside a copied part's full copy zone (follow_by_owner's `in`, a part that may reach the cloth) that part
        wins: a weld there is not held, and a resting part with any vertex within that `in` holds none of its own
        welds and releases none of that copied part's followers. It still releases the followers of any other
        copied part within rest_release_mm, as every resting part does. Skywright's key ring hangs 4-20 mm from the
        buckle, inside its 30 mm, so its welds and the buckle's followers stay as review set 4 had them (holding its
        welds past 30 mm made five new one-edge steps, 0.32-0.37, between them and the buckle's copied cloth); the
        bag's loop is outside it. The key ring and the bag do release the toggles' followers, so that jacket takes
        the field's blend, not the toggles' weights: the jacket-toggles weld steps 0.22 (review set 4's weights 0,
        Tripo's 0.18) and opens 13.3 mm at most (the climb, f69; review set 4's weights 0, Tripo's 10.1).
    Before, those welds were left free and only the restricted part's own edges were dropped, so the buckle's blend
    (R_Thigh .39, L_Thigh .24, Pelvis .23, Waist .15) ran up to the bag's loop (R_Thigh .92): a .65 step on one edge
    that opened 73.5 mm in the turn. Now that weld steps 0.23 at most and opens 14.1 mm in the turn (Tripo's weights
    8.2; 14.0 and 8.1 on review set 5's motion), and the belt between steps as Tripo's does (no step over 0.3 that
    is more than 0.15 over the source's). False: as before.
    Returns (free welds that changed, report)."""
    ruled = owner >= 0
    D0 = np.zeros_like(W)
    D0[ruled] = W[ruled] - W0[ruled]
    cols = np.where(np.abs(D0).max(0) > 1e-9)[0]
    report = {"seam_welds": 0, "follower_welds": 0, "followers_released": 0, "seam_iterations": 0,
              "copy_followers": 0}
    if not len(cols) or seam_mm <= 0:
        return np.zeros(0, dtype=np.int64), report
    band, r_in, r_out = seam_mm * mm, follow_mm[0] * mm, follow_mm[1] * mm
    radii = {o: (a * mm, b * mm) for o, (a, b) in (follow_by_owner or {}).items()}
    r_max = max([r_out] + [b for _, b in radii.values()])
    reach = {int(o): m for o, m in (reach or {}).items()}
    bands = {int(o): b * mm for o, b in (band_by_owner or {}).items()}
    rw = np.where(ruled)[0]
    special = set(reach) | set(bands)  # objects with their own reach or band: one tree each
    restricted = np.isin(owner, list(special)) if special else np.zeros(len(owner), bool)
    rw_open = np.where(ruled & ~restricted)[0]
    kd = KDTree(max(1, len(rw_open)))
    for w in rw_open.tolist():
        kd.insert(wco[w], w)
    kd.balance()
    kdr = {}
    for o in special:
        ws = np.where(owner == o)[0]
        kdr[o] = KDTree(max(1, len(ws)))
        for w in ws.tolist():
            kdr[o].insert(wco[w], w)
        kdr[o].balance()
    cand = np.where(~ruled & ~protected)[0]
    bmax = max([band] + list(bands.values()))
    lo, hi = wco[rw].min(0) - bmax, wco[rw].max(0) + bmax
    cand = cand[np.all((wco[cand] >= lo) & (wco[cand] <= hi), axis=1)]

    def near(c):
        if len(rw_open) and kd.find(wco[c])[2] <= band:
            return True
        for o in special:
            if o in reach and not reach[o][c]:
                continue
            d = kdr[o].find(wco[c])[2]
            if d is not None and d <= bands.get(o, band):
                return True
        return False
    free = np.array([c for c in cand.tolist() if near(c)], dtype=np.int64)
    if not len(free):
        return free, report
    # the mesh's edges between welds (once each)
    ev = np.empty(len(obj.data.edges) * 2, dtype=np.int64)
    obj.data.edges.foreach_get("vertices", ev)
    e = weld[ev.reshape(-1, 2)]
    e = np.unique(np.sort(e[e[:, 0] != e[:, 1]], axis=1), axis=0)
    rest_held = np.zeros(len(W), bool)
    inside = set()  # (resting part, copied part): the resting part lies inside the other's full copy zone
    if rest_hold and reach:
        kd_copy = {}
        for o, (a_in, _) in radii.items():
            if a_in <= 0:
                continue
            ws = np.where(owner == o)[0]
            kd_copy[o] = KDTree(len(ws))
            for w in ws.tolist():
                kd_copy[o].insert(wco[w], w)
            kd_copy[o].balance()
            for r in reach:
                if r != o and min(kd_copy[o].find(wco[w])[2] for w in np.where(owner == r)[0].tolist()) <= a_in:
                    inside.add((r, o))
        # cloth a restricted part only rests on (it shares an edge with the part, which may not reach it) keeps
        # its own weights: held, a fixed value for the field around it (see the docstring); not round a part that
        # lies inside another part's full copy zone, where that part's weights win
        for o, m in reach.items():
            if any(r == o for r, _ in inside):
                continue
            ow = owner == o
            for x, y in ((0, 1), (1, 0)):
                sel = ow[e[:, x]] & ~ruled[e[:, y]] & ~m[e[:, y]]
                rest_held[e[sel, y]] = True
        for o, kd_c in kd_copy.items():  # inside a part's full copy zone that part's weights win
            a_in = radii[o][0]
            if not rest_held.any():
                break
            for c in np.where(rest_held)[0].tolist():
                if o in reach and not reach[o][c]:
                    continue
                if kd_c.find(wco[c])[2] <= a_in:
                    rest_held[c] = False
        report["rest_held_welds"] = int(rest_held[free].sum())
        free = free[~rest_held[free]]
        if not len(free):
            return free, report
    rel_in, rel_out = (rest_release_mm[0] * mm, rest_release_mm[1] * mm) if rest_release_mm else (0.0, 0.0)

    # pulls toward the change on a nearby ruled surface (delta, not weights: the cloth keeps its own)
    tv, _ = _triangles(obj)
    tw = weld[tv]
    rt = tw[ruled[tw].all(1)]
    pull = np.zeros(len(free))
    strength = np.full(len(free), 20.0)  # a full pull outweighs the neighbours 20 to 1 (copying a boot: 400)
    target = np.zeros((len(free), W.shape[1]))
    if r_max > 0 and len(rt):
        bvh = BVHTree.FromPolygons([tuple(p) for p in wco], [tuple(int(x) for x in t) for t in rt])
        kds = {}  # one tree per ruled object, for the conflicts
        for o in np.unique(owner[ruled]).tolist():
            ws = np.where(owner == o)[0]
            kds[o] = KDTree(len(ws))
            for w in ws.tolist():
                kds[o].insert(wco[w], w)
            kds[o].balance()
        for i, c in enumerate(free.tolist()):
            loc, _, ti, dist = bvh.find_nearest(tuple(wco[c]), r_max)
            if ti is None:
                continue
            o_in, o_out = radii.get(int(owner[rt[ti][0]]), (r_in, r_out))
            s = 1.0 - float(_smoothstep(o_in, o_out, dist)) if o_out > o_in else float(dist <= o_in)
            if s <= 1e-4:
                continue
            a, b, cc = wco[rt[ti]]
            v0, v1, v2 = b - a, cc - a, np.array(loc) - a  # barycentric weights of the nearest point
            d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
            den = d00 * d11 - d01 * d01
            bw = np.array([1.0, 0.0, 0.0]) if abs(den) < 1e-20 else np.array(
                [0.0, (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den])
            bw[0] = 1.0 - bw[1] - bw[2]
            bwc = np.clip(bw, 0, 1) / max(np.clip(bw, 0, 1).sum(), 1e-12)
            t = bwc @ D0[rt[ti]]
            mine = owner[rt[ti][int(np.argmax(bw))]]
            if int(mine) in reach and not reach[int(mine)][c]:
                continue  # cloth the part only rests on: it keeps its own weights
            copy = int(mine) in radii
            t_eff = (bwc @ W[rt[ti]] - W0[c]) if copy else t  # the change this follower would take
            keep_r = (rest_keep_mm * mm if rest_keep_mm is not None else radii.get(int(mine), (r_in, r_out))[0])
            touching = dist <= keep_r  # the cloth right under its own part never lets go
            for o, kd_o in kds.items():  # cloth between two objects that moved differently follows neither
                if o == mine:
                    continue
                _, wb, db = kd_o.find(wco[c])
                if o in reach and not reach[o][c]:
                    # a part that only rests on this cloth: the cloth beside it keeps its own weights (rest_hold),
                    # so a follower near it lets go where its change is large
                    if (rest_hold and rel_out > 0 and not touching and db < rel_out
                            and np.abs(t_eff).max() > conflict and (o, int(mine)) not in inside):
                        s *= float(_smoothstep(rel_in, rel_out, db))
                    continue
                if db < 2 * r_out and np.abs(D0[wb] - t).max() > conflict:
                    s *= float(_smoothstep(r_out, 2 * r_out, db))
            if s <= 1e-4:
                report["followers_released"] += 1
                continue
            if copy:  # copy: the change that gives the cloth the surface's new weights
                t = t_eff
                report["copy_followers"] += 1
                strength[i] = 400.0
            target[i] = t
            pull[i] = s
    report["follower_welds"] = int((pull > 0).sum())
    cols = np.where((np.abs(D0).max(0) > 1e-9) | (np.abs(target).max(0) > 1e-9))[0]
    target = target[:, cols]

    # the harmonic change: Jacobi iterations over the directed edges into free vertices
    isfree = np.zeros(len(W), bool)
    isfree[free] = True
    dst = np.concatenate([e[isfree[e[:, 0]], 0], e[isfree[e[:, 1]], 1]])
    src = np.concatenate([e[isfree[e[:, 0]], 1], e[isfree[e[:, 1]], 0]])
    for o, m in reach.items():  # a restricted part's change enters only the cloth it may reach
        keep = ~((owner[src] == o) & ~m[dst])
        dst, src = dst[keep], src[keep]
    ew = 1.0 / np.maximum(np.linalg.norm(wco[dst] - wco[src], axis=1), 1e-6)
    order = np.argsort(dst, kind="stable")
    dst, src, ew = dst[order], src[order], ew[order]
    starts = np.r_[0, np.where(np.diff(dst))[0] + 1]
    rows = dst[starts]  # free vertices with at least one edge
    pos = {int(w): i for i, w in enumerate(free.tolist())}
    ri = np.array([pos[int(w)] for w in rows], dtype=np.int64)
    deg = np.add.reduceat(ew, starts)
    lw = strength[ri] * pull[ri] * deg
    tgt = target[ri]
    D = D0[:, cols].copy()
    it = 0
    for it in range(1, max_iter + 1):
        acc = np.add.reduceat(ew[:, None] * D[src], starts, axis=0)
        new = (acc + lw[:, None] * tgt) / (deg + lw)[:, None]
        step = float(np.abs(new - D[rows]).max()) if len(rows) else 0.0
        D[rows] = new
        if step < tol:
            break
    lonely = free[~np.isin(free, rows)]  # free vertices with no edges: only their pull
    li = np.array([pos[int(w)] for w in lonely.tolist()], dtype=np.int64)
    if len(li):
        D[lonely] = pull[li, None] * target[li]
    W[np.ix_(free, cols)] = np.maximum(W0[np.ix_(free, cols)] + D[free], 0.0)
    moved = free[np.abs(D[free]).max(1) > 1e-6]
    report.update(seam_welds=int(len(moved)), seam_iterations=int(it))
    return moved, report


# ------------------------------------------------------------------------------------------ apply_parts
def apply_parts(arm, meshes, part_map_path, final_height, *, crease_mm=8.0, crease_depth_gain=(0.5, 0.5),
                crease_shaft_mm=15.0,
                ankle_mm=(0.0, 24.0), ankle_rim_mm=8.0, ankle_min_band_mm=80.0, shaft_smooth=0, seam_mm=40.0,
                follow_mm=(3.0, 12.0), boot_follow_mm=(6.5, 14.0),
                merge_mm=5.0, hard_bones=None, add_groups=False, add_attribute=True, verbose=True, rest_hold=True,
                rest_release_mm=(70.0, 90.0), rest_keep_mm=6.0):
    """Give the build mesh its part groups and rule-based weights (see the top of this file).

    arm: the armature object (raw size, rest bones as imported). meshes: its mesh objects; the one that
    matches the part map is changed, the others are left alone. part_map_path: parts.json (absolute or
    relative to the repo). final_height: the character's standing height in metres after the build's
    scaling (the mm distances are at that size). crease_mm: width of the Foot/ToeBase blend band at the
    ball joint's height. crease_depth_gain: how much wider that band gets per mm above and below the ball
    joint, (above, below) or one number for both; the default lets the sole, about 30 mm below the joint,
    bend over about 24 mm instead of folding at one edge, and the vamp's top, about 50 mm above it, over
    about 30 mm (with 0 above, toes bent 30-35 degrees turned 13-16 faces over there). crease_shaft_mm: the
    widening above the joint fades out over this above the ankle joint, so the shaft (whose front reaches to
    within 5-15 mm of the ball's plane on Skywright) keeps Foot and Calf only (None: no fade). ankle_mm:
    where the shaft's Calf weight rises from 0 to 1, up the shin from the ankle joint (at the sides and back of
    the ankle) when ankle_rim_mm is None. ankle_rim_mm: the shaft's Calf weight instead rises from the ankle
    joint to this far below the shaft's own rim, in every column, slowly where the column stands far from the
    ankle's axis (the instep and tongue, which bending the foot squeezes most) and faster near it
    (_ankle_band). ankle_min_band_mm: a column shorter than this (a boot cut low at the back: Rafi's) reaches only
    (its height) / ankle_min_band_mm of the Calf weight at its top, eased round the boot, so its blend is no
    steeper than that (None: every column reaches 1). shaft_smooth: passes of smoothing the shaft's Calf weights over the mesh's edges (0: none;
    smoothing the per-column profile only steepens it where the shaft meets the boot body). seam_mm: how far
    into the cloth the rules' change fades out (0: a hard edge). follow_mm: cloth closer than
    follow_mm[0] to a ruled part's surface (boot or hard part) takes the part's change there, fading out by
    follow_mm[1] ((0, 0): off). boot_follow_mm: the same for cloth next to a boot (the sock or cuff close to the
    shaft, which blends Calf and Foot, has to move with it exactly; None: follow_mm). merge_mm: pieces of one
    hard part closer than this are one object on one bone (a part's own "merge_mm" in the part map wins). hard_bones: {part name: bone} to put a hard part on
    another bone than its dominant one (as does a part's own "bone" in the part map). add_groups: also add a
    "part:<name>" vertex group per part (off by default: see the top of this file); add_attribute: the "_part"
    point attribute and "part_names". rest_hold, rest_release_mm, rest_keep_mm: cloth a hard part only rests on
    (outside its "seam" list) keeps its own weights, and another part's followers near it let go so the cloth
    between grades from one to the other (2026-11-02; _seam_field says how; rest_hold=False: as before). Returns a
    report dict.
    """
    pm = load_part_map(part_map_path)
    obj, reasons = None, []
    for o in meshes:
        r = mesh_matches(pm, o)
        if not r:
            obj = o
            break
        reasons.append(r)
    if obj is None:
        raise ValueError(f"no mesh matches {pm['_path']}: " + "; ".join(reasons) +
                         " - redo the part map with: segment.py transfer --character NAME --build FILE")
    me = obj.data
    nv = len(me.vertices)
    labels = pm["_labels"]
    parts = pm["parts"]
    co = _arm_coords(arm, obj)
    raw_h = float(co[:, 2].max() - co[:, 2].min())
    legs = _leg_frames(arm, final_height, raw_h)
    weld, nw, rep = _weld(co)
    wco = co[rep]
    nb = _neighbors(obj, weld, nw)

    bones = [b.name for b in arm.data.bones if b.use_deform]
    col = {n: i for i, n in enumerate(bones)}
    gname = {g.index: g.name for g in obj.vertex_groups}
    W0v = np.zeros((nv, len(bones)))
    for v in me.vertices:
        for g in v.groups:
            j = col.get(gname.get(g.group))
            if j is not None:
                W0v[v.index, j] = g.weight
    W0 = np.zeros((nw, len(bones)))  # one row per weld (co-located vertices should agree; average if not)
    np.add.at(W0, weld, W0v)
    W0 /= np.bincount(weld, minlength=nw)[:, None]

    wlab = labels[rep]
    kind = np.array([parts[i]["kind"] for i in wlab])
    side = np.array([parts[i].get("side", "") for i in wlab])
    hand_cols = [col[n] for n in bones if HAND_BONE.match(n)]
    protected = (W0[:, hand_cols].sum(1) > 0) | (kind == "hand")

    W = W0.copy()
    ruled = np.zeros(nw, bool)
    owner = np.full(nw, -1, dtype=np.int64)  # per weld: which ruled object (a boot, a hard object), -1: none
    report = {"mesh": obj.name, "part_map": pm["_path"], "raw_height": round(raw_h, 5),
              "final_height": final_height, "settings": {"crease_mm": crease_mm,
              "crease_depth_gain": crease_depth_gain, "crease_shaft_mm": crease_shaft_mm, "ankle_mm": list(ankle_mm),
              "ankle_rim_mm": ankle_rim_mm, "ankle_min_band_mm": ankle_min_band_mm, "shaft_smooth": shaft_smooth,
              "seam_mm": seam_mm,
              "boot_follow_mm": list(boot_follow_mm) if boot_follow_mm else None,
              "follow_mm": list(follow_mm), "merge_mm": merge_mm},
              "duplicate_weight_spread": float(np.abs(W0v - W0[weld]).max()), "boots": {}, "hard": []}

    boot_owner = []
    for s in "LR":  # boots
        leg = legs[s]
        sel = np.where((kind == "boot") & (side == s) & ~protected)[0]
        if not len(sel):
            continue
        ps = wco[sel]
        shaft = (((ps - leg["ankle"]) @ leg["shin"]) > 0) & (((ps - leg["ball"]) @ leg["fwd"]) <= 0)
        wc0 = None if ankle_rim_mm is None else _ankle_band(ps, leg, shaft, ankle_mm, ankle_rim_mm,
                                                             min_band_mm=ankle_min_band_mm)
        wc, wf, wt = _boot_field(ps, leg, crease_mm, crease_depth_gain, ankle_mm, wc0, crease_shaft_mm)
        if shaft_smooth:
            wt0 = np.where(wc < 1.0, wt / np.maximum(1.0 - wc, 1e-12), 0.0)
            wc = _smooth_shaft(wc, sel, shaft, nb, shaft_smooth)
            wf, wt = (1.0 - wc) * (1.0 - wt0), (1.0 - wc) * wt0
        W[sel] = 0.0
        W[sel, col[f"{s}_Calf"]] = wc
        W[sel, col[f"{s}_Foot"]] = wf
        W[sel, col[f"{s}_ToeBase"]] = wt
        ruled[sel] = True
        owner[sel] = owner.max() + 1
        boot_owner.append(int(owner[sel[0]]))
        report["boots"][s] = {"welds": int(len(sel)), "foot_only": int((wf > 0.999).sum()),
                              "toe_only": int((wt > 0.999).sum()), "calf_only": int((wc > 0.999).sum())}

    hard_bones = hard_bones or {}  # hard parts: each object rigid on one bone
    reach = {}  # owner: the welds its change may reach (the part's "seam" setting)
    part_follow, part_band = {}, {}  # owner: the part's own follow_mm (copied weights) and seam_mm
    for pi, part in enumerate(parts):
        if part["kind"] != "hard":
            continue
        md = part.get("merge_mm", merge_mm) * legs["L"]["mm"]
        for group in _hard_objects(np.where((wlab == pi) & ~protected)[0], nb, wco, md):
            comp = np.concatenate(group)
            forced = hard_bones.get(part["name"]) or part.get("bone")
            if isinstance(forced, dict):
                # one fixed blend for the whole object (normalized, at most 4 bones): it cannot bend under one
                # bone, and it moves with cloth that blends those bones
                mw = np.zeros(len(bones))
                for bn, x in forced.items():
                    mw[col[bn]] = float(x)
                mw[np.argsort(-mw)[4:]] = 0.0
                mw /= max(float(mw.sum()), 1e-12)
                j = int(np.argmax(mw))
                W[comp] = mw
            elif forced == "mean":
                # one set of weights for the whole object, the mean of its own (at most 4 bones): it cannot
                # bend, and it moves with the cloth it is fixed to (a buckle on a belt that blends Pelvis and
                # the thighs), where one bone would pull it off that cloth
                mw = W0[comp].mean(0)
                mw[np.argsort(-mw)[4:]] = 0.0
                mw[mw < 1e-4] = 0.0
                mw /= max(float(mw.sum()), 1e-12)
                j = int(np.argmax(mw))
                W[comp] = mw
            else:
                j = col[forced] if forced else int(np.argmax(W0[comp].sum(0)))  # the dominant bone of its weights
                W[comp] = 0.0
                W[comp, j] = 1.0
            ruled[comp] = True
            owner[comp] = owner.max() + 1
            if part.get("seam") is not None:
                ok = [i for i, q in enumerate(parts) if q["name"] in set(part["seam"])]
                reach[int(owner[comp[0]])] = np.isin(wlab, ok)
            if part.get("follow_mm"):
                part_follow[int(owner[comp[0]])] = tuple(float(x) for x in part["follow_mm"])
            if part.get("seam_mm") is not None:
                part_band[int(owner[comp[0]])] = float(part["seam_mm"])
            spread = float(np.abs(W0[comp] - W0[comp].mean(0)).sum(1).max())  # how unevenly Tripo weighted it
            report["hard"].append({"part": part["name"], "welds": int(len(comp)), "pieces": len(group),
                                   "bone": ("mean" if forced == "mean" else "blend" if isinstance(forced, dict)
                                            else bones[j]), "forced": bool(forced),
                                   "seam": part.get("seam"),
                                   "bone_share_before": round(float(W0[comp, j].mean()), 3),
                                   "spread_before": round(spread, 3),
                                   "center": np.round(wco[comp].mean(0), 3).tolist()})

    # The seams: what the rules changed (D = new - old weights of the ruled vertices) spreads into the
    # cloth around them as a smooth field that fades to nothing seam_mm away, and cloth close to a ruled
    # part's surface (the bib under a bell, a sock inside a boot, the belt under a buckle) takes the part's
    # change there, fading out between follow_mm[0] and follow_mm[1], so a rigid part doesn't slide over the cloth
    # under it and cloth doesn't poke through a boot. Moving the change rather than the weights keeps the
    # cloth's own smooth weights; where two parts on different bones sit close (a buckle and the hook of a
    # key ring on one belt) the cloth between them blends from one change to the other instead of
    # neighbouring vertices jumping between bones, which tore the cloth in a run.
    fbo = {o: boot_follow_mm for o in boot_owner} if boot_follow_mm else {}
    fbo.update(part_follow)
    free, seam = _seam_field(W0, W, owner, protected, wco, weld, obj, legs["L"]["mm"], seam_mm, follow_mm,
                             follow_by_owner=fbo or None, reach=reach, band_by_owner=part_band,
                             rest_hold=rest_hold, rest_release_mm=rest_release_mm, rest_keep_mm=rest_keep_mm)
    report.update(seam)

    touched = np.where(ruled)[0].tolist() + free.tolist()  # at most 4 influences, normalized
    Wt = W[touched]
    order = np.argsort(-Wt, axis=1)
    Wt[np.arange(len(Wt))[:, None], order[:, 4:]] = 0.0
    Wt[Wt < 1e-4] = 0.0
    Wt /= np.maximum(Wt.sum(1, keepdims=True), 1e-12)
    W[touched] = Wt

    Wv = W[weld]  # write back, only where something changed
    changed = np.where(np.abs(Wv - W0v).max(1) > 1e-6)[0]
    groups = {g.name: g for g in obj.vertex_groups}
    for j, n in enumerate(bones):
        if n not in groups and Wv[:, j].max() > 0:
            groups[n] = obj.vertex_groups.new(name=n)
    for i in changed.tolist():
        for j in np.where((Wv[i] > 0) | (W0v[i] > 0))[0].tolist():
            if Wv[i, j] > 0:
                groups[bones[j]].add([i], float(Wv[i, j]), "REPLACE")
            elif bones[j] in groups:
                groups[bones[j]].remove([i])
    prot_v = protected[weld]
    report.update(changed_vertices=int(len(changed)), protected_vertices=int(prot_v.sum()),
                  hand_vertices_changed=int(prot_v[changed].sum()),
                  bones_changed=sorted({bones[j] for j in np.where(np.abs(Wv - W0v).max(0) > 1e-6)[0]}),
                  bones_gained=sorted({bones[j] for j in np.where(((Wv > 0) & (W0v <= 0)).any(0))[0]}),
                  max_influences=int((Wv > 0).sum(1).max()),
                  weight_sum_range=[round(float(Wv.sum(1).min()), 6), round(float(Wv.sum(1).max()), 6)])

    if add_groups:
        for pi, part in enumerate(parts):
            name = f"part:{part['name']}"
            g = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
            idx = np.where(labels == pi)[0].tolist()
            if idx:
                g.add(idx, 1.0, "REPLACE")
    if add_attribute:
        a = me.attributes.get("_part") or me.attributes.new("_part", "INT", "POINT")
        a.data.foreach_set("value", labels.astype(np.int32))
        me["part_names"] = [p["name"] for p in parts]
    report["parts"] = {p["name"]: int((labels == i).sum()) for i, p in enumerate(parts)}
    if verbose:
        _log(True, f"{obj.name}: {report['changed_vertices']} vertices reweighted, seam band "
                   f"{report['seam_welds']} welds, cloth following a part {report['follower_welds']} welds, "
                   f"bones changed {report['bones_changed']}, bones gained "
                   f"by any vertex {report['bones_gained']}, max influences "
                   f"{report['max_influences']}, sums {report['weight_sum_range']}, hand vertices changed "
                   f"{report['hand_vertices_changed']}")
        for s, b in report["boots"].items():
            _log(True, f"  {s} boot: {b}")
        for h in report["hard"]:
            _log(True, f"  hard {h['part']}: {h['welds']} welds in {h['pieces']} piece(s) rigid on {h['bone']} "
                       f"({'forced' if h['forced'] else 'its dominant bone'}, {h['bone_share_before']:.0%} of its "
                       f"weights before, which varied by up to {h['spread_before']:.2f}) at {h['center']}")
    return report


def apply_for(arm, meshes, character, **kw):
    """apply_parts with the character's part map and final height from CHARACTERS."""
    c = CHARACTERS[character]
    return apply_parts(arm, meshes, REPO / c["folder"] / "parts.json", c["final_height"], **kw)


# ------------------------------------------------------------------------------------ Blender helpers
def _import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in new if o.type == "ARMATURE"), None)
    if arm:
        for pb in arm.pose.bones:
            pb.custom_shape = None
    for o in list(new):  # the importer's bone-shape sphere
        if o.type == "MESH" and o.parent is None and o.name.startswith("Icosphere"):
            new.remove(o)
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, [o for o in new if o.type == "MESH"]


def _build_mesh(character, build=None):
    path = _resolve(build or CHARACTERS[character]["build"])
    arm, meshes = _import_glb(path)
    arm.data.pose_position = "REST"
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    return arm, obj, path


def _rig_check(character, arm, obj, tol=1e-4):
    """The build mesh and the rig file's mesh must be the same surface (their vertex splits may differ)."""
    co = _arm_coords(arm, obj)
    keep = set(bpy.data.objects)
    rarm, rmeshes = _import_glb(_resolve(CHARACTERS[character]["rig"]))
    rco = np.concatenate([_arm_coords(rarm, o) for o in rmeshes])
    for o in [o for o in bpy.data.objects if o not in keep]:
        bpy.data.objects.remove(o, do_unlink=True)
    worst = 0.0
    for a, b in ((co, rco), (rco, co)):
        kd = KDTree(len(b))
        for i, p in enumerate(b):
            kd.insert(p, i)
        kd.balance()
        worst = max(worst, max(kd.find(p)[2] for p in a))
    print(f"RIG CHECK build {len(co)} verts, rig {len(rco)} verts, farthest unmatched point {worst * 1000:.4f} mm")
    if worst > tol:
        raise ValueError(f"the build mesh doesn't match the rig file's mesh ({worst * 1000:.2f} mm apart)")
    return worst


# ------------------------------------------------------------------------------- step 2: Tripo's input
def prepare(character, out, build=None, normal_px=2048, metallic_px=1024, rig_check=True):
    """Export the build mesh in its rest pose as a static GLB (no skin, no animation) with its textures;
    the base colour stays full size, the normal and metallic maps are shrunk so the upload stays small
    (Tripo's file upload times out after 60 s)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, obj, path = _build_mesh(character, build)
    if rig_check:
        _rig_check(character, arm, obj)
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    me.transform(obj.matrix_world)
    ob = bpy.data.objects.new("seg_input", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.vertex_groups.clear()
    for o in list(bpy.data.objects):
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    for img in bpy.data.images:
        if "Metallic" in img.name and img.size[0] > metallic_px:
            img.scale(metallic_px, metallic_px)
        elif "Normal" in img.name and img.size[0] > normal_px:
            img.scale(normal_px, normal_px)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_skins=False,
                              export_animations=False, export_morph=False, export_yup=True)
    print("PREPARED", out, os.path.getsize(out), "bytes from", _rel(path))
    return out


# --------------------------------------------------------------------------------- step 3: run Tripo
def _tripo(args, log_base, tries=120):
    env = dict(os.environ)
    env["PATH"] = str(Path.home() / ".local/share/fnm/aliases/default/bin") + os.pathsep + env.get("PATH", "")
    env["TRIPO_ANALYTICS_ENABLED"] = "0"
    for attempt in range(1, tries + 1):
        r = subprocess.run(["tripo"] + args, capture_output=True, text=True, env=env)
        Path(str(log_base) + ".log").write_text(r.stderr)
        text = r.stdout + r.stderr
        if r.returncode == 0:
            return json.loads(r.stdout)
        if re.search(r"concurren", text, re.I) or re.search(r"timed out after.*POST /v3/files", text):
            print(f"  tripo busy, or the upload timed out (attempt {attempt}); waiting 30 s")
            time.sleep(30)
            continue
        task = re.search(r"task created ([0-9a-f-]{36})", text)
        raise RuntimeError((task.group(1) + ": " if task else "") + text.strip().splitlines()[-1][-300:])
    raise RuntimeError("gave up after repeated concurrency limits")


def run_tripo(character, jobs=("detailed", "balanced", "v1"), hint=None, build=None):
    """Step 3: segment the build mesh with Tripo; keep each job's files and its record in the segment folder."""
    c = CHARACTERS[character]
    folder = REPO / c["folder"]
    (folder / "tripo").mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="segment-"))
    inp = prepare(character, tmp / f"{character}_input.glb", build)
    record_path = folder / "tripo_jobs.json"
    record = json.loads(record_path.read_text()) if record_path.exists() else {"character": character, "jobs": []}
    for job in jobs:
        sub, settings = TRIPO_JOBS[job]
        settings = settings + (["--hint", hint or c["hint"]] if job == "smart" else [])
        out = tmp / job
        args = ["mesh", sub, str(inp)] + settings + ["-o", str(out), "--name", f"{character}-{job}",
                                                     "--json", "--yes", "--no-open", "--timeout", "3600"]
        print("TRIPO", job, sub, " ".join(settings[:6]))
        entry = {"job": job, "command": f"tripo mesh {sub}", "settings": settings,
                 "input": f"segment.py prepare --character {character}" + (f" --build {_rel(build)}" if build else ""),
                 "date": time.strftime("%Y-%m-%d %H:%M")}
        try:
            res = _tripo(args, tmp / job)
        except RuntimeError as e:
            tid = re.match(r"([0-9a-f-]{36}): ", str(e))
            entry.update(status="failed", task_id=tid.group(1) if tid else None, error=str(e), credits=0)
            record["jobs"].append(entry)
            print("  FAILED", e)
            continue
        src = Path(res["output_dir"])
        dest = folder / "tripo" / f"{job}-{res['task_id'][:8]}"
        dest.mkdir(parents=True, exist_ok=True)
        for f in ("model.glb", "preview.png", "task.json"):
            if (src / f).exists():
                shutil.copy2(src / f, dest / f)
        for f in src.iterdir():  # anything else the job returned (smartsegment's mask)
            if f.is_file() and f.suffix in (".glb", ".png", ".json", ".npy", ".bin") and not (dest / f.name).exists():
                shutil.copy2(f, dest / f.name)
        entry.update(status="success", task_id=res["task_id"], type=res.get("type"),
                     credits=res.get("credits_consumed"), files=_rel(dest))
        record["jobs"].append(entry)
        print("  saved", _rel(dest), "credits", entry["credits"])
    record["credits_spent"] = sum(j.get("credits") or 0 for j in record["jobs"])
    record_path.write_text(json.dumps(record, indent=1) + "\n")
    shutil.rmtree(tmp, ignore_errors=True)
    return record


# --------------------------------------------------------------------------- step 4: parts onto the mesh
def _seg_parts(path, target_co):
    """Import a Tripo segmentation GLB and fit it onto the build mesh: (BVH over its triangles, part number
    per triangle, part name per number, fit report). Tripo returns the model centred on the origin with a
    height of 1 (the importer turns its Y-up into Z-up); the fit undoes that from the bounding boxes."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    verts, tris, tpart, names = [], [], [], {}
    base = 0
    for k, o in enumerate(sorted(objs, key=lambda o: o.name)):
        m = re.search(r"(\d+)$", o.name.split(".")[0])
        pnum = int(m.group(1)) if m else 1000 + k
        names[pnum] = o.name.split(".")[0]
        co = _to_space(_local_coords(o), o.matrix_world)
        t, _ = _triangles(o)
        verts.append(co)
        tris.append(t + base)
        tpart.append(np.full(len(t), pnum))
        base += len(co)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    V, T, P = np.concatenate(verts), np.concatenate(tris), np.concatenate(tpart)
    lo, hi = V.min(0), V.max(0)
    tlo, thi = target_co.min(0), target_co.max(0)
    s = (thi[2] - tlo[2]) / (hi[2] - lo[2])
    V = (V - (lo + hi) / 2) * s + (tlo + thi) / 2
    bvh = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(t) for t in T])
    sample = target_co[:: max(1, len(target_co) // 3000)]
    d = np.array([bvh.find_nearest(tuple(p))[3] for p in sample])
    fit = {"scale": round(float(s), 6), "median_gap_m": float(np.median(d)), "max_gap_m": float(d.max()),
           "parts": len(names)}
    return bvh, P, names, fit


def _metal_per_triangle(obj, tl, size=1024):
    """The metallic map (glTF metallicRoughness, blue channel) sampled at each triangle's UV centre."""
    mat = obj.active_material
    img, chan = None, 2
    if mat and mat.node_tree:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        link = bsdf.inputs["Metallic"].links[0] if bsdf and bsdf.inputs["Metallic"].links else None
        node = link.from_node if link else None
        if node is not None and node.type in ("SEPARATE_COLOR", "SEPRGB"):
            chan = {"Red": 0, "R": 0, "Green": 1, "G": 1, "Blue": 2, "B": 2}.get(link.from_socket.name, 2)
            node = node.inputs[0].links[0].from_node if node.inputs[0].links else None
        if node is not None and node.type == "TEX_IMAGE":
            img = node.image
    if img is None:
        img = next((i for i in bpy.data.images if "Metallic" in i.name), None)
    if img is None:
        raise ValueError(f"{obj.name}: no metallic map, so a rule can't use 'metal'")
    im = img.copy()
    im.scale(size, size)
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    px = px.reshape(size, size, 4)
    uv = np.empty(len(obj.data.loops) * 2)
    obj.data.uv_layers.active.data.foreach_get("uv", uv)
    tuv = uv.reshape(-1, 2)[tl].mean(1)
    x = np.clip((tuv[:, 0] % 1.0) * size, 0, size - 1).astype(int)
    y = np.clip((tuv[:, 1] % 1.0) * size, 0, size - 1).astype(int)
    return px[y, x, chan]


def _tri_parts(character, build, sources):
    """Shared by list and transfer: the build mesh and, per Tripo source, the part under each triangle."""
    folder = REPO / CHARACTERS[character]["folder"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, obj, path = _build_mesh(character, build)
    co = _arm_coords(arm, obj)
    tv, tl = _triangles(obj)
    cent = co[tv].mean(1)
    tri_part, part_names, fits = {}, {}, {}
    for key, rel in sources.items():
        bvh, P, names, fit = _seg_parts(folder / rel, co)
        if fit["median_gap_m"] > 1e-4 or fit["max_gap_m"] > 5e-3:
            raise ValueError(f"{rel}: the segmented model doesn't sit on the build mesh after the fit ({fit})")
        tri_part[key] = np.array([P[bvh.find_nearest(tuple(p))[2]] for p in cent])
        part_names[key], fits[key] = names, fit
    return arm, obj, path, co, tv, tl, cent, tri_part, part_names, fits


def list_parts(character, source, build=None, min_area_cm2=2.0):
    """Print each part of one Tripo result, piece by piece (connected on the build mesh), to write rules."""
    folder = REPO / CHARACTERS[character]["folder"]
    rules = json.loads((folder / "labels.json").read_text()) if (folder / "labels.json").exists() else {}
    rel = rules.get("sources", {}).get(source) or source
    arm, obj, path, co, tv, tl, cent, tri_part, names, fits = _tri_parts(character, build, {source: rel})
    tp = tri_part[source]
    metal = _metal_per_triangle(obj, tl)
    area = 0.5 * np.linalg.norm(np.cross(co[tv[:, 1]] - co[tv[:, 0]], co[tv[:, 2]] - co[tv[:, 0]]), axis=1)
    weld, nw, rep = _weld(co)
    tw = weld[tv]
    gname = {g.index: g.name for g in obj.vertex_groups}
    dom = {}
    for v in obj.data.vertices:
        if v.groups:
            g = max(v.groups, key=lambda g: g.weight)
            dom[v.index] = gname[g.group]
    parent = np.arange(len(tp))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    owner = {}
    for t in range(len(tp)):
        for w in tw[t]:
            k = (int(w), int(tp[t]))
            if k in owner:
                ra, rb = find(t), find(owner[k])
                if ra != rb:
                    parent[ra] = rb
            else:
                owner[k] = t
    roots = np.array([find(t) for t in range(len(tp))])
    print(f"PARTS of {rel} on {_rel(path)} (fit {fits[source]}); boxes in armature space, metres")
    rows = []
    for r in np.unique(roots):
        m = roots == r
        a = area[m]
        if a.sum() * 1e4 < min_area_cm2:
            continue
        c = cent[m]
        bones = {}
        for t in np.where(m)[0]:
            for v in tv[t]:
                bones[dom.get(int(v), "-")] = bones.get(dom.get(int(v), "-"), 0) + 1
        top = sorted(bones.items(), key=lambda kv: -kv[1])[:3]
        rows.append((int(tp[m][0]), -a.sum(), f"part {int(tp[m][0]):3d} {names[source][int(tp[m][0])]:<16} "
                     f"area {a.sum() * 1e4:7.1f} cm2  centre {np.round((c * a[:, None]).sum(0) / a.sum(), 3).tolist()}  "
                     f"box {np.round(c.min(0), 3).tolist()} {np.round(c.max(0), 3).tolist()}  "
                     f"metal {a[metal[m] > 0.5].sum() / a.sum():.2f}  bones {top}"))
    for _, _, line in sorted(rows):
        print(line)


def transfer(character, build=None, labels_path=None, out=None, verbose=True):
    """Step 4: name Tripo's parts on the build mesh with the labels.json rules, and write parts.json. For another
    build file than the character's first source file (build=), out must name that file's own map (_own_map):
    the character's parts.json is its first source file's and is never written over for another mesh."""
    c = CHARACTERS[character]
    folder = REPO / c["folder"]
    if build is not None and _resolve(build).resolve() != (REPO / c["build"]).resolve():
        dest = (Path(out) if out else folder / "parts.json").resolve()
        if dest == (folder / "parts.json").resolve():
            raise SystemExit(f"[segment] transfer: {_rel(folder / 'parts.json')} is {character}'s part map for "
                             f"{c['build']}, not for {_rel(_resolve(build))}; write this file's own map: --out "
                             f"{_rel(_own_map(build))}")
    labels_path = Path(labels_path) if labels_path else folder / "labels.json"
    rules = json.loads(labels_path.read_text())
    arm, obj, path, co, tv, tl, cent, tri_part, part_names, fits = _tri_parts(character, build, rules["sources"])
    raw_h = float(co[:, 2].max() - co[:, 2].min())
    legs = _leg_frames(arm, c["final_height"], raw_h)
    metal = _metal_per_triangle(obj, tl) if any("metal_min" in r or "metal_max" in r for r in rules["rules"]) else None

    names, kinds, sides, splits, froms, extras = [], [], [], [], [], []

    def part_index(r):
        if r["name"] not in names:
            names.append(r["name"]); kinds.append(r["kind"]); sides.append(r.get("side", ""))
            splits.append(r.get("split")); froms.append(r.get("where", {})); extras.append({})
        i = names.index(r["name"])
        extras[i].update({k: r[k] for k in PART_SETTINGS if k in r})  # per-part apply_parts settings
        return i

    default = rules.get("default", {"name": "body", "kind": "keep"})
    tri_lab = np.full(len(tv), part_index(default))
    done = np.zeros(len(tv), bool)
    for r in rules["rules"]:
        if r["kind"] not in KIND_PRIORITY:
            raise ValueError(f"rule {r['name']}: kind must be one of {sorted(KIND_PRIORITY)}")
        m = ~done
        for key, ids in r.get("where", {}).items():
            nums = [i for i in ids if isinstance(i, int)]
            nums += [n for n, nm in part_names[key].items() if nm.lower() in [str(i).lower() for i in ids]]
            m &= np.isin(tri_part[key], nums)
        if "box" in r:
            lo, hi = np.array(r["box"][0]), np.array(r["box"][1])
            m &= np.all((cent >= lo) & (cent <= hi), axis=1)
        if r.get("side"):
            m &= np.sign(cent[:, 1]) == (1 if r["side"] == "L" else -1)
        if "metal_min" in r:
            m &= metal >= r["metal_min"]
        if "metal_max" in r:
            m &= metal < r["metal_max"]
        tri_lab[m] = part_index(r)
        done |= m
        _log(verbose, f"rule {r['name']:<20} {int(m.sum()):6d} triangles")

    weld, nw, rep = _weld(co)  # triangles -> welded vertices: the highest kind around, then the most common
    votes = [dict() for _ in range(nw)]
    for t, lab in zip(weld[tv], tri_lab):
        for w in t:
            votes[w][lab] = votes[w].get(lab, 0) + 1
    wl = np.array([max(v.items(), key=lambda kv: (KIND_PRIORITY[kinds[kv[0]]], kv[1]))[0] for v in votes])

    final, derived = [], np.zeros(nw, bool)  # the derived split of boot uppers into toe / body / shaft

    def final_index(name, kind, side, source, frm, extra=None):
        if name not in [f["name"] for f in final]:
            final.append({"name": name, "kind": kind, "side": side, "source": source, "from": frm, **(extra or {})})
        return [f["name"] for f in final].index(name)

    wfinal = np.zeros(nw, dtype=np.int64)
    for pi, name in enumerate(names):
        sel = np.where(wl == pi)[0]
        if not len(sel):
            continue
        if splits[pi] == "boot":
            sub = _boot_sub_part(co[rep[sel]], legs[sides[pi]])
            for part in ("toe", "body", "shaft"):
                k = sel[sub == part]
                if len(k):
                    wfinal[k] = final_index(f"{sides[pi]}_boot_{part}", "boot", sides[pi], "derived", froms[pi])
                    derived[k] = True
        else:
            src = "default" if name == default["name"] and not froms[pi] else "tripo"
            wfinal[sel] = final_index(name, kinds[pi], sides[pi], src, froms[pi], extras[pi])
    vlab, vder = wfinal[weld], derived[weld]
    for i, f in enumerate(final):
        f["verts"] = int((vlab == i).sum())
    pm = {
        "format": FORMAT,
        "character": character,
        "made": time.strftime("%Y-%m-%d"),
        "mesh": _mesh_record(obj, _rel(path), raw_h),
        "sources": {k: {"file": v, "fit": fits[k]} for k, v in rules["sources"].items()},
        "labels": _rel(labels_path),
        "notes": ["kind boot: weights from the boot rules; hard: one set of weights per object (its 'bone': one "
                  "bone, 'mean' of its own weights, or a fixed blend); keep: weights kept; hand: never changed",
                  "source tripo: the part's triangles are the Tripo parts named in 'from' (labels.json); "
                  "derived: split from the bones (toe = ahead of the vertical plane through ToeBase's head; "
                  "shaft = above the ankle joint, along the shin; body = the rest of the boot's upper)",
                  "vertex_parts: one character per vertex of the build mesh, in its import order, indexing "
                  "'parts' (" + CODES[:10] + "... = 0, 1, 2, ...); vertex_derived: 1 where the split was derived"],
        "parts": final,
        "vertex_parts": _encode(vlab),
        "vertex_derived": "".join("1" if d else "0" for d in vder),
    }
    out = Path(out) if out else folder / "parts.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(pm, indent=1) + "\n")
    _log(verbose, f"wrote {_rel(out)}: {len(final)} parts on {len(vlab)} vertices")
    for f in final:
        _log(verbose, f"  {f['name']:<22} {f['kind']:<5} {f['side']:<2} {f['source']:<8} {f['verts']}")
    return pm


def check(character, build=None, part_map=None):
    c = CHARACTERS[character]
    pm = load_part_map(part_map or REPO / c["folder"] / "parts.json")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, obj, path = _build_mesh(character, build)
    r = mesh_matches(pm, obj)
    print("CHECK", _rel(path), "OK" if not r else "MISMATCH: " + r)
    return not r


def apply_test(character, out, build=None, **kw):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, obj, path = _build_mesh(character, build)
    arm.data.pose_position = "POSE"
    rep = apply_for(arm, [obj], character, **kw)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True)
    print("APPLIED", out)
    return rep


def main(argv):
    p = argparse.ArgumentParser(prog="segment.py")
    p.add_argument("command", choices=["prepare", "segment", "list", "transfer", "check", "apply"])
    p.add_argument("--character", required=True, choices=sorted(CHARACTERS))
    p.add_argument("--build", help="another build GLB than the character's first source file")
    p.add_argument("--out")
    p.add_argument("--jobs", default="detailed,balanced,v1", help="segment: any of " + ",".join(TRIPO_JOBS))
    p.add_argument("--hint", help="segment: smartsegment's hint (default: the character's)")
    p.add_argument("--source", default="detailed", help="list: which Tripo result (a labels.json source name)")
    p.add_argument("--labels")
    p.add_argument("--set", action="append", default=[], metavar="KEY=VALUE",
                   help="apply: an apply_parts setting, such as seam_mm=30 or follow_mm=0,0 (repeatable)")
    a = p.parse_args(argv)
    if a.command == "prepare":
        prepare(a.character, a.out or f"{a.character}_input.glb", a.build)
    elif a.command == "segment":
        run_tripo(a.character, a.jobs.split(","), a.hint, a.build)
    elif a.command == "list":
        list_parts(a.character, a.source, a.build)
    elif a.command == "transfer":
        transfer(a.character, a.build, a.labels, a.out)
    elif a.command == "check":
        sys.exit(0 if check(a.character, a.build) else 1)
    elif a.command == "apply":
        kw = {}
        for item in a.set:
            k, _, v = item.partition("=")
            kw[k] = tuple(float(x) for x in v.split(",")) if "," in v else float(v)
        apply_test(a.character, a.out or f"{a.character}_parts.glb", a.build, **kw)


if __name__ == "__main__" and bpy is not None and "--" in sys.argv:
    main(sys.argv[sys.argv.index("--") + 1:])
