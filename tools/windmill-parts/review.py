"""Render the shipped GLBs beside Rafi, or the assembled master on the released landscape."""
import json
import math
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Vector

WORLD = Path.home() / "ai-runs/aetherwild-world"
PIECE = WORLD / "windmill"
WORK = PIECE / "visit-parts-r1"
RAW = WORK / "final-renders"
RAW.mkdir(exist_ok=True)
SC = bpy.context.scene
MODE, *ONLY = sys.argv[sys.argv.index("--") + 1:]
if MODE not in ("parts", "site"):
    raise ValueError(MODE)


def settings():
    SC.render.engine = "CYCLES"
    SC.cycles.device = "CPU"
    SC.cycles.samples = 10 if MODE == "parts" else 8
    SC.cycles.use_denoising = True
    SC.cycles.max_bounces = 4
    SC.cycles.transparent_max_bounces = 6
    SC.render.use_persistent_data = True
    SC.render.use_sequencer = SC.render.use_compositing = False
    SC.render.resolution_percentage = 100
    SC.render.image_settings.file_format = "JPEG"
    SC.render.image_settings.quality = 96
    SC.render.image_settings.color_mode = "RGB"
    SC.view_settings.view_transform = "AgX"
    SC.world = bpy.data.worlds.new("Review daylight")
    SC.world.use_nodes = True
    background = SC.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (.63, .76, .91, 1)
    background.inputs["Strength"].default_value = .65
    # The horizon stays blue in site pictures while diffuse daylight remains neutral.
    if MODE == "site":
        tree = SC.world.node_tree
        sky = tree.nodes.new("ShaderNodeBackground")
        sky.inputs["Color"].default_value = (.26, .55, .88, 1)
        sky.inputs["Strength"].default_value = 1.1
        mix = tree.nodes.new("ShaderNodeMixShader")
        tree.links.new(tree.nodes.new("ShaderNodeLightPath").outputs["Is Camera Ray"], mix.inputs[0])
        tree.links.new(background.outputs[0], mix.inputs[1])
        tree.links.new(sky.outputs[0], mix.inputs[2])
        tree.links.new(mix.outputs[0], tree.nodes["World Output"].inputs["Surface"])
    cam = bpy.data.objects.new("Review camera", bpy.data.cameras.new("Review lens"))
    SC.collection.objects.link(cam)
    SC.camera = cam
    cam.data.clip_start, cam.data.clip_end = .02, 2000
    sun = bpy.data.objects.new("Workshop daylight", bpy.data.lights.new("Daylight", "SUN"))
    SC.collection.objects.link(sun)
    sun.data.energy = 2.45
    sun.data.angle = math.radians(10 if MODE == "parts" else 4)
    sun.data.color = (1, .90, .75)
    sun.rotation_euler = Vector((-.52, .36, -.83)).to_track_quat("-Z", "Y").to_euler()
    return cam, sun


def shoot(name, cam, target, eye, width, dims):
    SC.render.resolution_x, SC.render.resolution_y = dims
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = width
    cam.location = eye
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    SC.render.filepath = str(RAW / (name + ".jpg"))
    print("RENDER", name, flush=True)
    bpy.ops.render.render(write_still=True)


def import_glb(path):
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return list(set(bpy.data.objects) - old)


def points(objects):
    """Measure the actual posed skin and the actual shipped vertices in metre coordinates."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = []
    for source in objects:
        if source.type != "MESH":
            continue
        obj = source.evaluated_get(dg)
        local = np.empty((len(obj.data.vertices), 3), dtype=np.float32)
        obj.data.vertices.foreach_get("co", local.ravel())
        m = np.asarray(obj.matrix_world)
        meshes.append(local @ m[:3, :3].T + m[:3, 3])
    return np.vstack(meshes)


def studio(cam, sun):
    loaded = import_glb(Path.home() / "Code/nerdy-games/aetherwild/art/3d/m1/characters/rafi.glb")
    rig = next(o for o in loaded if o.type == "ARMATURE")
    # The glTF importer also creates a hidden two-metre Icosphere as its bone display shape.
    loaded = list(rig.children_recursive)
    assert len([o for o in loaded if o.type == "MESH"]) == 1
    rig.animation_data.action = bpy.data.actions["standing_relax"]
    rig.animation_data.action_slot = rig.animation_data.action.slots[0]
    SC.frame_set(18)
    figure = bpy.data.objects.new("Rafi scale stand", None)
    SC.collection.objects.link(figure)
    rig.parent = figure
    body = points(loaded)
    raw_height = float(np.ptp(body[:, 2]))
    assert 1.04 < raw_height < 1.16, raw_height
    figure.scale = (1.1 / raw_height,) * 3
    body = points(loaded)
    mid = (body.max(axis=0) + body.min(axis=0)) / 2
    figure_z = -body.min(axis=0)[2]
    bpy.ops.mesh.primitive_plane_add(size=200)
    plane = bpy.context.object
    plane.location.z = -.004
    mat = bpy.data.materials.new("Dust grey-green studio floor")
    mat.use_nodes = True
    pbr = mat.node_tree.nodes.get("Principled BSDF")
    pbr.inputs["Base Color"].default_value = (.17, .216, .208, 1)
    pbr.inputs["Roughness"].default_value = .96
    plane.data.materials.append(mat)
    parts = PIECE / "game/visit-parts-r1"
    directions = {"front": (0, -1, .14), "side": (1, 0, .14), "back": (0, 1, .14),
                  "three-quarter": (.75, -1, .52)}
    report = {"rafiAuthoredRest_m": 1.10, "standingRelaxPose_m": round(raw_height, 5), "referenceOnBoard_m": 1.10,
              "assets": {}}
    for path in sorted(parts.glob("*.glb")):
        key = path.stem
        if ONLY and key not in ONLY:
            continue
        obs = import_glb(path)
        coords = points(obs)
        lower, upper = coords.min(axis=0), coords.max(axis=0)
        above = coords[coords[:, 2] >= -.02]
        assert len(above), key
        record = {"min": lower.tolist(), "max": upper.tolist(), "sizeXYZ": (upper - lower).tolist(), "views": {}}
        report["assets"][key] = record
        for label, vec in directions.items():
            out = Vector(vec).normalized()
            right = Vector((-out.y, out.x, 0)).normalized()
            up = out.cross(right).normalized()
            proj = above @ np.array(right)
            top = above @ np.array(up)
            # Keep the scale child beside the piece in all four cameras, boots on the same working plane.
            az = math.atan2(out.y, out.x)
            figure.rotation_euler.z = az + .10
            co, si = math.cos(figure.rotation_euler.z), math.sin(figure.rotation_euler.z)
            offset = Vector((co*mid[0] - si*mid[1], si*mid[0] + co*mid[1], 0))
            reference_x = float(proj.max()) + max(.36, float(np.ptp(proj))*.09)
            figure.location = right * reference_x - offset + Vector((0, 0, figure_z))
            body = points(loaded)
            horizontal = np.r_[proj, body @ np.array(right)]
            vertical = np.r_[top, body @ np.array(up), 0.]
            lo, hi = horizontal.min(), horizontal.max()
            bottom, ceiling = vertical.min(), vertical.max()
            width = max((hi-lo)*1.19, (ceiling-bottom)*1.24*1.50, 1.92)
            center = right * ((lo+hi)/2) + up * ((bottom+ceiling)/2)
            sun_vec = -out*.60 + right*.45 + Vector((0, 0, -.95))
            sun.rotation_euler = sun_vec.to_track_quat("-Z", "Y").to_euler()
            shoot(key + "--" + label, cam, center, center+out*16, width, (900,600))
            record["views"][label] = {"orthoWidth_m": float(width), "rafiHeight_m": round(float(np.ptp(body[:,2])),4)}
        for obj in obs:
            obj.hide_render = True
    (RAW / ("gallery-measures" + ("-" + "-".join(ONLY) if ONLY else "") + ".json")).write_text(json.dumps(report, indent=2)+"\n")


def append_site():
    # Load only the landscape, water, and mill. Other character and location lanes have no role in this proof.
    for path, key in ((WORLD / "island/island-v25.blend", "AW_ISLAND"), (WORLD / "water/water-v10.blend", "AW_WATER")):
        with bpy.data.libraries.load(str(path), link=False) as (src, dst):
            assert key in src.collections
            dst.collections = [key]
        SC.collection.children.link(dst.collections[0])
    for ob in bpy.data.objects:
        if ob.name.startswith(("AWW_Mill.flume-pour", "AWW_Mill.flume-water")):
            ob.hide_render = ob.hide_viewport = False


def site(cam):
    append_site()
    parts = bpy.data.collections.get("AW_MARA_VISIT_PARTS")
    views = {
        "windmill": ((-85.2,54.0,20.2),(.98,-.57,.70),40.),
        "rack-and-pier": ((-89.5,43.0,12.8),(.24,-1,.48),9.8),
        "flume": ((-79.95,63.86,18.72),(.67,-1,.69),4.9),
        "spring": ((-86.35,73.28,20.1),(.40,-1,.45),4.25),
        "under-flume": ((-79.0,58.6,14.40),(.65,-1,.38),6.55)
    }
    for name, (center, direction, width) in views.items():
        if ONLY and name not in ONLY:
            continue
        target = Vector(center)
        eye = target + Vector(direction).normalized()*60
        for state in os.environ.get("MILL_REVIEW_STATES", "before after").split():
            if state == "open" and name != "flume":
                continue
            for letter in "abc":
                c = bpy.data.collections.get("visit.flume-slat-" + letter)
                if c:
                    c.hide_render = state == "open"
            if parts:
                parts.hide_render = state == "before"
            else:
                assert state == "before"
            shoot("site-" + name + "--" + state, cam, target, eye, width, (1120,720))

if MODE == "parts":
    bpy.ops.wm.read_homefile(use_empty=True)
    SC = bpy.context.scene
cam, sun = settings()
if MODE == "parts":
    studio(cam,sun)
else:
    site(cam)
