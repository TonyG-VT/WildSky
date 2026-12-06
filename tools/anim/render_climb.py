"""Step 6: show the climb, from the exported files <out>/<character>-climb.glb on <out>/test-trellis.glb (CPU Cycles).
  closeups  <out>/render/closeups_<clip>.png: one close-up of every grip, stance, roof hold and landing at its first
            held frame, looking straight along the rung (the contact in profile), orthographic, the near rail and
            brackets hidden; the skin is coloured by its distance to the nearest solid of the trellis (red more
            than 2 mm inside, orange up to 2 mm inside, green touching within 2 mm outside, grey clear), so contact
            and clipping show without shadows. Also <out>/render/closeup_<clip>_<n>.png one by one.
  sheets    <out>/render/sheet_<clip>.png: a row per key frame (side, three-quarter, the holding hand and the
            standing foot close up, distance-coloured), the rungs in use tinted (gripped yellow, stood on green).
  videos    <out>/climb-side.mp4 and <out>/climb-threequarter.mp4: the whole climb up (climb_on_bottom, climb_up at
            each of its places, climb_off_top) and back down, 1280x720 at the clips' rate, encoded with
            /opt/homebrew/bin/ffmpeg; each loop is placed by its own extras (rise_per_cycle_m and
            repeats_on_test_trellis); between climb_off_top and climb_on_top (turning round on the roof has no clip)
            the video holds each end for a third of a second.
Run: Blender -b --python-exit-code 1 --python tools/anim/render_climb.py -- --character CHAR.glb [closeups|sheets|videos|all]
"""
import json
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
FAILED = []
A = [a for a in C.args() if not a.startswith("--") and not a.endswith(".glb")]
WHAT = next((a for a in A if a in ("closeups", "strips", "sheets", "keys", "videos", "all")), "all")
TAG = C.opt("--tag", "")
SFX = ("-" + TAG) if TAG else ""
log = C.Log("render_climb_" + WHAT + ("_" + TAG if TAG else ""))
CH = C.read_json(C.out("character.json"), "character measurements")
# round 7: a tagged run renders that run's files into render-<tag>/ and climb-<view>-<tag>.mp4 (so it never writes
# over another run's renders; publish_final.py --final copies the videos to the usual names)
RD = C.out("render" + SFX)
os.makedirs(RD, exist_ok=True)
CLIPS = C.out("%s-climb%s.glb" % (CH["name"], SFX))
FPS = float(CH["fps"])


def clear_old(names):
    """Round 7 (Grok round 6 finding 8): before a part writes, the files it would write that an earlier run left in
    its own folder are deleted (only those names, only in this run's render folder)."""
    import re
    gone = 0
    for fn in os.listdir(RD):
        if any(re.match(p + r"$", fn) for p in names):
            os.remove(os.path.join(RD, fn))
            gone += 1
    if gone:
        log("deleted", gone, "files an earlier run left in", C.rel(RD), "matching", names)


sc = C.empty_scene(FPS)
tro = C.import_glb(C.out("test-trellis%s.glb" % SFX))
sp = next(json.loads(o["trellis_spec"]) for o in tro if "trellis_spec" in o.keys())
solids = L.Solids(sp)
acts_before = set(bpy.data.actions)
new = C.import_glb(CLIPS)
arm = next(o for o in new if o.type == "ARMATURE")
mesh = next(o for o in new if o.type == "MESH" and len(o.vertex_groups))
for o in new:
    if o.type == "MESH" and o is not mesh:
        o.hide_render = True
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
if arm.animation_data:
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
EX = C.glb_extras(CLIPS)
# round 5: the chain of clips from the clips' own extras (their kind and family), as climb_check.py reads it
KIND = {}
for nm_ in acts:
    k_ = EX.get(nm_, {}).get("climb_kind")
    if k_ == "loop":
        k_ = "loop_" + EX.get(nm_, {}).get("family", "")
    if k_:
        KIND[k_] = nm_
ORDER = [KIND[k_] for k_ in ("start_bottom", "loop_up", "end_top", "start_top", "loop_down", "end_bottom") if k_ in KIND]
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
s_ = sp["spacing"]

# ------------------------------------------------------------------------------------------------ look
# This headless Metal build aborts in Workbench, even on a cube. CPU Cycles works and leaves the export untouched.
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.use_denoising = False
sc.render.image_settings.file_format = "PNG"
if sc.world is None:
    sc.world = bpy.data.worlds.new("World")
sc.world.color = (0.62, 0.70, 0.80)
sc.world.use_nodes = True
world_bg = sc.world.node_tree.nodes.get("Background")
world_bg.inputs["Color"].default_value = (*sc.world.color, 1.0)
world_bg.inputs["Strength"].default_value = 0.65
FLAT = {}


def flat_mat(mat):
    if mat is None:
        return None
    if mat in FLAT:
        return FLAT[mat]
    m = mat.copy()
    m.name = mat.name + "_cpu"
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None:
        source = bsdf.inputs["Base Color"]
        emission = nt.nodes.new("ShaderNodeEmission")
        if source.is_linked:
            nt.links.new(source.links[0].from_socket, emission.inputs["Color"])
        else:
            emission.inputs["Color"].default_value = source.default_value
        output = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(emission.outputs[0], output.inputs["Surface"])
    FLAT[mat] = m
    return m


hi_grip = flat_mat(L._mat("highlight_grip", (1.0, 0.86, 0.05, 1.0), 0.0, 0.5))
hi_foot = flat_mat(L._mat("highlight_foot", (0.10, 0.85, 0.25, 1.0), 0.0, 0.5))
for ob in tro:
    if ob.type == "MESH":
        for i, mat in enumerate(ob.data.materials):
            ob.data.materials[i] = flat_mat(mat)
rungs = {int(o.name.split(".")[1]): o for o in bpy.data.objects if o.name.startswith("rung.")}
brass = {k: list(o.data.materials) for k, o in rungs.items()}
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.01
tc = bpy.data.curves.new("label", type="FONT")
txt = bpy.data.objects.new("label", tc)
sc.collection.objects.link(txt)
txt.parent = cam
txt.data.materials.append(flat_mat(L._mat("label_ink", (0.02, 0.02, 0.02, 1.0), 0.0, 1.0)))
# the distance colours: a colour attribute on the character's mesh, filled per frame
me = mesh.data
base_mats = [flat_mat(mat) for mat in me.materials]
if "contact" in me.color_attributes:
    me.color_attributes.remove(me.color_attributes["contact"])
CA = me.color_attributes.new("contact", "FLOAT_COLOR", "POINT")
GREY, GREEN, ORANGE, RED = (0.62, 0.62, 0.62, 1.0), (0.10, 0.80, 0.20, 1.0), (1.0, 0.55, 0.0, 1.0), (0.95, 0.05, 0.05, 1.0)
DIST = bpy.data.materials.new("contact_distance_cpu")
DIST.use_nodes = True
nodes = DIST.node_tree.nodes
nodes.clear()
vc = nodes.new("ShaderNodeVertexColor")
vc.layer_name = "contact"
em = nodes.new("ShaderNodeEmission")
out = nodes.new("ShaderNodeOutputMaterial")
DIST.node_tree.links.new(vc.outputs["Color"], em.inputs["Color"])
DIST.node_tree.links.new(em.outputs[0], out.inputs["Surface"])


def aim(eye, target, lens, label, ortho=None):
    cam.location = eye
    cam.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
        hw = ortho / 2
        txt.location = (-0.96 * hw, 0.47 * hw * 2 * 9 / 16 if False else 0.42 * hw, -0.5)
        txt.scale = (0.045 * hw, 0.045 * hw, 0.045 * hw)
    else:
        cam.data.type = "PERSP"
        cam.data.lens = lens
        hw = 18.0 / lens
        txt.location = (-0.96 * hw, 0.47 * hw, -1.0)
        txt.scale = (0.045 * hw, 0.045 * hw, 0.045 * hw)
    tc.body = label
    bpy.context.view_layer.update()


def put(name, frame, dz=0.0):
    L.assign(arm, acts[name])
    arm.location = (0.0, 0.0, dz)
    sc.frame_set(int(frame))
    bpy.context.view_layer.update()


def wpos(bone):
    return (arm.matrix_world @ arm.pose.bones[bone].matrix).translation.copy()


def render(path, w, h):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    sc.cycles.samples = 1 if w >= 960 else 4
    bpy.ops.render.render(write_still=True)


def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]
    bpy.data.images.remove(im)
    return px


def save_px(arr, path):
    h, w = arr.shape[:2]
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    im.pixels.foreach_set(np.ascontiguousarray(arr[::-1]).ravel())
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    bpy.data.images.remove(im)


def contacts(name):
    return json.loads(EX.get(name, {}).get("contacts_json", "{}"))


def colour_by_distance():
    """Fills the colour attribute from the deformed skin's distance to the nearest solid (the loop's own place)."""
    P = L.mesh_points(mesh) + np.array(arm.location)
    d = np.full(len(P), -9.0)
    for nm, kind, prm in solids.items:
        d = np.maximum(d, L.Solids.depth(P, kind, prm))
    col = np.empty((len(P), 4), dtype=np.float32)
    col[:] = GREY
    col[d >= -0.002] = GREEN
    col[d > 0.0] = ORANGE
    col[d > 0.002] = RED
    CA.data.foreach_set("color", col.ravel())
    me.update()
    return float(d.max())


def shading(mode):
    for i, mat in enumerate(base_mats):
        me.materials[i] = DIST if mode == "distance" else mat
    if mode == "distance":
        me.color_attributes.active_color = CA


def hide_near(side, on):
    """The rails and brackets: looking along the rungs, the near ones stand between the camera and the contact and
    the far ones stand right behind it, so both go while a close-up renders."""
    for o in bpy.data.objects:
        if o.name.startswith(("rail.", "bracket.")):
            o.hide_render = on


def tint(active):
    for k, o in rungs.items():
        o.data.materials.clear()
        o.data.materials.append(brass[k][0])
    for kk, c in active.items():
        if c["kind"] == "rung" and c.get("rung") in rungs:
            o = rungs[c["rung"]]
            o.data.materials.clear()
            o.data.materials.append(hi_grip if kk.endswith("hand") else hi_foot)


MASKS = {}


def limb_mask(x, limb):
    if (x, limb) not in MASKS:
        names = {"hand": [rg.b(x, "hand")] + rg.fingers(x), "foot": [rg.b(x, "foot"), rg.b(x, "toe")],
                 "knee": [rg.b(x, "calf")], "shin": [rg.b(x, "calf")], "torso": list(rg.spine) + [rg.hips]}[limb]
        MASKS[(x, limb)] = L.weight_mask(mesh, names, 0.5)
    return MASKS[(x, limb)]


def contact_depth(x, limb, c):
    """Round 5: the contact's own limb in the contact's own solid (round 4's label gave the deepest skin of the whole
    body in any solid: climb_on_bottom f32 said 3.72 mm for the right foot on rung 1 while the foot was 0.5 mm clear;
    the 3.7 mm was the left arm in rung 4), with the same depth measure as the check and the referee."""
    P = (L.mesh_points(mesh) + np.array(arm.location))[limb_mask(x, limb)]
    want = ("rung.%02d" % c["rung"]) if c["kind"] == "rung" else ("rail.%s" % c["rung"]) if c["kind"] == "rail" \
        else c["kind"]
    for nm, kind, prm in solids.items:
        if nm == want or (want == "roof" and nm.startswith("roof")):
            return float(L.Solids.depth(P, kind, prm).max())
    return None


def closeup(name, frame, key, c, path, dz=0.0, size=480):
    """A side close-up (looking along the rung) of one contact, distance-coloured; labelled with the contact's own
    limb's depth in its own solid, and the frame's deepest skin anywhere."""
    x, limb = key.split("_") if "_" in key else ("R", key)
    put(name, frame, dz)
    deep = colour_by_distance()
    own = contact_depth(x, limb, c)
    shading("distance")
    if limb == "hand":
        p = wpos(rg.b(x, "palm_socket"))
    elif limb == "knee":
        p = wpos(rg.b(x, "calf"))
    elif limb == "torso":
        p = wpos(rg.spine[-1])
    else:
        p = (wpos(rg.b(x, "foot")) + wpos(rg.b(x, "toe"))) / 2
    sg = 1.0 if x == "L" else -1.0
    eye_off = Vector((0.0, sg * 0.9, 0.0))
    if c["kind"] == "rung":
        tgt = Vector((sp["rung_x"], p.y, L.rung_z(sp, c["rung"]) + dz))
    elif c["kind"] == "rail":
        # round 6: a grip on a rail, seen along the rail (from above), the rail in the curl of the fingers
        tgt = Vector((sp["rung_x"], L.rail_y(sp, c["rung"]), p.z))
        eye_off = Vector((0.0, 0.0, 0.9))
    elif c["kind"] == "roof":
        tgt = Vector((max(p.x, sp["roof_edge_x"]), p.y, sp["roof_z"]))
    else:
        tgt = Vector((p.x, p.y, 0.0))
    side = x
    hide_near(side, c["kind"] != "rail")
    what = {"rung": "rung %s" % c.get("rung"), "rail": "rail %s" % c.get("rung"), "roof": "the roof",
            "ground": "the ground"}.get(c["kind"], c["kind"])
    aim(tgt + eye_off, tgt, None,
        "%s f%d  %s %s on %s: %s  (frame's deepest skin %.1f mm %s)" % (
            name, frame, x, limb, what, ("its skin %.1f mm %s" % (abs(1000 * own), "in" if own > 0 else "clear"))
            if own is not None else "-", abs(1000 * deep), "in" if deep > 0 else "out"), ortho=0.36)
    render(path, size, size)
    hide_near(side, False)
    shading("texture")
    return own if own is not None else deep


# ------------------------------------------------------------------------------------------------ close-ups
def held_window(c, n):
    """The frames the contact bears weight (the clip's own held window; files from before round 4: the closing and
    opening time left out of a hand's)."""
    if "held" in c:
        return tuple(c["held"])
    a, b = c["frames"]
    k = C.frames(0.15, FPS)
    return (a if a == 0 else min(a + k, b), b)


if WHAT in ("closeups", "all"):
    clear_old([r"closeup_%s_\d+\.png" % n for n in ORDER] + [r"closeups_%s\.png" % n for n in ORDER] +
              [r"closeups\.json"])
    summary = {}
    for name in ORDER:
        con = contacts(name)
        n = int(round(acts[name].frame_range[1] - acts[name].frame_range[0])) + 1
        items = []
        for key, lst in con.items():
            for c in lst:
                a, b = held_window(c, n)
                items.append((a, key, c))                     # the first held frame and the middle of the hold
                if b - a >= 4:
                    items.append(((a + b) // 2, key, c))
        items.sort(key=lambda it: (it[0], it[1]))
        tiles, rows = [], []
        for i, (f, key, c) in enumerate(items):
            p = os.path.join(RD, "closeup_%s_%02d.png" % (name, i))
            deep = closeup(name, f, key, c, p)
            summary.setdefault(name, []).append(dict(frame=f, contact=key, kind=c["kind"], rung=c.get("rung"),
                                                     deepest_mm=round(1000 * deep, 2), file=C.rel(p)))
            tiles.append(load_px(p))
            if len(tiles) == 6:
                rows.append(np.concatenate(tiles, axis=1))
                tiles = []
        if tiles:
            blank = np.ones_like(rows[0][:, :tiles[0].shape[1]]) if rows else None
            while rows and len(tiles) < 6:
                tiles.append(blank)
            rows.append(np.concatenate(tiles, axis=1))
        if rows:
            save_px(np.concatenate(rows, axis=0), os.path.join(RD, "closeups_%s.png" % name))
        log("close-ups", name, len(items))
    C.write_json(os.path.join(RD, "closeups.json"), summary)

# ------------------------------------------------------------------------------------------------ strips
# the top clips (their kind in the clips' extras) every 0.1 s, side and three-quarter, the child big in the frame
if WHAT in ("strips", "all"):
    clear_old([r"strip_%s_(side|threequarter)\.png" % n for n in ORDER] + [r"strip_tile\.png"])
    EXS = C.glb_extras(CLIPS)
    for name in ORDER:
        if EXS.get(name, {}).get("climb_kind") not in ("end_top", "start_top"):
            continue
        n = int(round(acts[name].frame_range[1] - acts[name].frame_range[0])) + 1
        step = max(1, int(round(0.1 * FPS)))
        for view, off in (("side", Vector((0.0, -3.0, 0.15))), ("threequarter", Vector((-2.0, -2.2, 0.9)))):
            tiles, rows = [], []
            for f in range(0, n, step):
                put(name, f)
                shading("texture")
                tgt = wpos(rg.hips) + Vector((0.08, 0.0, 0.08))
                aim(tgt + off, tgt, None, "%s f%d  %.1f s" % (name, f, f / FPS), ortho=1.35)
                p = os.path.join(RD, "strip_tile.png")
                render(p, 256, 256)
                tiles.append(load_px(p))
                if len(tiles) == 10:
                    rows.append(np.concatenate(tiles, axis=1))
                    tiles = []
            if tiles:
                while rows and len(tiles) < 10:
                    tiles.append(np.ones_like(tiles[0]))
                rows.append(np.concatenate(tiles, axis=1))
            save_px(np.concatenate(rows, axis=0), os.path.join(RD, "strip_%s_%s.png" % (name, view)))
            log("strip", name, view, "frames", n, "every", step)

# ------------------------------------------------------------------------------------------------ sheets
if WHAT in ("sheets", "all"):
    clear_old([r"sheet_%s\.png" % n for n in ORDER] + [r"tile\.png"])
    W1, H1 = 560, 400
    for name in ORDER:
        con = contacts(name)
        events = []
        for key, lst in con.items():
            x, limb = key.split("_") if "_" in key else ("", key)
            for c in lst:
                f = held_window(c, 0)[0]
                if limb == "hand":
                    what = ("%s hand on rung %s" % (x, c["rung"])) if c["kind"] == "rung" else \
                        ("%s hand on rail %s" % (x, c["rung"])) if c["kind"] == "rail" else "%s palm on the roof" % x
                elif limb in ("knee", "torso"):
                    what = ("%s knee on the roof" % x) if limb == "knee" else "torso on the roof"
                else:
                    what = ("%s foot on rung %s" % (x, c["rung"]) if c["kind"] == "rung" else
                            "%s foot on the %s" % (x, c["kind"]))
                events.append((f, what, key))
        events.sort()
        if len(events) > 8:
            events = sorted(set(events[int(round(i * (len(events) - 1) / 7.0))] for i in range(8)))
        rows = []
        for f, what, key in events:
            put(name, f)
            active = {kk: c for kk, lst in con.items() for c in lst if c["frames"][0] <= f <= c["frames"][1]}
            tint(active)
            hip = wpos(rg.hips)
            tgt = Vector((0.0, 0.0, hip.z + 0.05))
            tiles = []
            for vn, eye, lens in (("side", tgt + Vector((-0.25, -3.4, 0.25)), 48),
                                  ("three-quarter", tgt + Vector((-2.3, -2.5, 0.85)), 48)):
                aim(eye, tgt, lens, "%s  f%d  %s  [%s]" % (name, f, what, vn))
                render(os.path.join(RD, "tile.png"), W1, H1)
                tiles.append(load_px(os.path.join(RD, "tile.png")))
            tint({})
            for kk in (next((k for k in active if k.endswith("hand")), None), next((k for k in active if k.endswith("foot")), None)):
                if kk is None:
                    tiles.append(np.ones((H1, W1, 4), dtype=np.float32))
                    continue
                closeup(name, f, kk, active[kk], os.path.join(RD, "tile.png"), size=H1)
                t2 = load_px(os.path.join(RD, "tile.png"))
                pad = np.ones((H1, W1, 4), dtype=np.float32)
                pad[:, (W1 - H1) // 2:(W1 - H1) // 2 + H1] = t2
                tiles.append(pad)
            rows.append(np.concatenate(tiles, axis=1))
        if rows:
            save_px(np.concatenate(rows, axis=0), os.path.join(RD, "sheet_%s.png" % name))
        log("sheet", name, [(f, w) for f, w, _ in events])
    tint({})

# ------------------------------------------------------------------------------------------------ key poses
# round 5: one sheet per top clip, a row per key pose (its frame and name from the clip's extras): from the side and
# from three-quarters, distance-coloured (red more than 2 mm in, orange up to 2 mm, green touching, grey clear)
if WHAT in ("keys", "all"):
    W1, H1 = 520, 400
    ONE = C.opt("--key")                  # (a diagnostic: one key pose of --clip, bigger)
    if ONE is None:                       # (round 7: a clip without key poses leaves no earlier sheet behind)
        clear_old([r"keyposes_%s\.png" % n for n in ORDER])
    for name in ORDER:
        kp = json.loads(EX.get(name, {}).get("key_poses_json", "[]"))
        if ONE is not None:
            if name != C.opt("--clip", name):
                continue
            kp = [kp[int(ONE)]] if kp else []
            W1, H1 = 900, 700
        if not kp:
            continue
        rows = []
        for k in kp:
            put(name, k["frame"])
            deep = colour_by_distance()
            shading("distance")
            tgt = wpos(rg.hips) + Vector((0.10, 0.0, 0.05))
            tiles = []
            for vn, off in (("side", Vector((0.0, -2.6, 0.1))), ("three-quarter", Vector((-1.8, -1.9, 0.8)))):
                aim(tgt + off, tgt, 40, "%s f%d  %s  [%s]  deepest %.1f mm %s" % (
                    name, k["frame"], k["name"], vn, abs(1000 * deep), "in" if deep > 0 else "out"))
                render(os.path.join(RD, "tile.png"), W1, H1)
                tiles.append(load_px(os.path.join(RD, "tile.png")))
            rows.append(np.concatenate(tiles, axis=1))
            shading("texture")
        save_px(np.concatenate(rows, axis=0), os.path.join(RD, ("keyposes_%s.png" % name) if ONE is None else
                                                                 os.path.join("..", "work", "key_%s_%s.png" % (name, ONE))))
        log("key poses", name, [(k["frame"], k["name"]) for k in kp])

# ------------------------------------------------------------------------------------------------ videos
if WHAT in ("videos", "all"):
    seq = []

    def add(name, dz, drop_last=False):
        n = int(round(acts[name].frame_range[1] - acts[name].frame_range[0])) + 1
        for f in range(n - (1 if drop_last else 0)):
            seq.append((name, f, dz, name))

    def places(name):
        ex = EX.get(name, {})
        return [i * abs(float(ex.get("rise_per_cycle_m", 0.0))) for i in range(int(ex.get("repeats_on_test_trellis", 1)))]
    hold = C.frames(1.0 / 3.0, FPS)
    add(KIND["start_bottom"], 0.0, True)
    for dz in places(KIND["loop_up"]):
        add(KIND["loop_up"], dz, True)
    add(KIND["end_top"], 0.0)
    seq += [seq[-1]] * hold
    first_on_top = len(seq)
    add(KIND["start_top"], 0.0, True)
    seq[first_on_top:first_on_top] = [(KIND["start_top"], 0, 0.0, KIND["start_top"])] * hold
    for dz in reversed(places(KIND["loop_down"])):
        add(KIND["loop_down"], dz, True)
    add(KIND["end_bottom"], 0.0)
    zs = []
    for name, f, dz, _ in seq:
        put(name, f, dz)
        zs.append(wpos(rg.hips).z)
    k = C.frames(0.6, FPS)
    zsm = [sum(zs[max(0, i - k):i + k + 1]) / len(zs[max(0, i - k):i + k + 1]) for i in range(len(zs))]
    log("video frames", len(seq), "hip z", round(min(zs), 2), round(max(zs), 2))
    sc.display.render_aa = "5"
    for vn, off, lens in (("side", Vector((-0.35, -4.2, 0.35)), 38), ("threequarter", Vector((-2.9, -3.1, 1.0)), 38)):
        fd = os.path.join(RD, "frames_" + vn)
        os.makedirs(fd, exist_ok=True)
        # round 7 (Grok round 6 finding 8): the frames an earlier, longer run left here are deleted first (round 6's
        # 859-frame videos carried 117 of round 5's frames at their end)
        old = [fn for fn in os.listdir(fd) if fn.endswith(".png") and fn[:-4].isdigit()]
        for fn in old:
            os.remove(os.path.join(fd, fn))
        if old:
            log("deleted", len(old), "earlier frames in", C.rel(fd))
        for i, (name, f, dz, lab) in enumerate(seq):
            put(name, f, dz)
            tgt = Vector((0.05, 0.0, zsm[i] + 0.1))
            aim(tgt + off, tgt, lens, "%s  frame %d" % (lab, f))
            render(os.path.join(fd, "%05d.png" % i), 1280, 720)
        mp4 = C.out("climb-%s%s.mp4" % (vn, SFX))
        r = subprocess.run([C.FFMPEG, "-y", "-loglevel", "error", "-framerate", "%g" % FPS, "-i",
                            os.path.join(fd, "%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
                            "-r", "%g" % FPS, mp4], capture_output=True, text=True)
        log("video", C.rel(mp4), "ffmpeg", r.returncode, r.stderr[-400:], os.path.getsize(mp4) if os.path.exists(mp4) else None)
        # round 6 (Grok S2): a failed encode or a missing file fails the step, so run_all.py stops there
        if r.returncode != 0 or not os.path.exists(mp4) or os.path.getsize(mp4) == 0:
            FAILED.append("%s: ffmpeg exit %s, file %s" % (C.rel(mp4), r.returncode,
                                                           "missing" if not os.path.exists(mp4) else "empty or bad"))
            continue
        # round 7: the video must hold exactly the sequence's frames (decoded and counted by ffmpeg itself)
        q = subprocess.run([C.FFMPEG, "-v", "info", "-i", mp4, "-map", "0:v:0", "-f", "null", "-"],
                           capture_output=True, text=True)
        import re as _re
        got = [int(v) for v in _re.findall(r"frame=\s*(\d+)", q.stderr)]
        log("video", C.rel(mp4), "frames", got[-1] if got else None, "sequence", len(seq))
        if not got or got[-1] != len(seq):
            FAILED.append("%s holds %s frames, its sequence %d" % (C.rel(mp4), got[-1] if got else "?", len(seq)))
log.done()
if FAILED:
    print("render_climb: failed:", FAILED, flush=True)
    sys.exit(1)
