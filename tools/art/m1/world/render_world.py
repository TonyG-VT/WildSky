"""Renders the M1 world for review: the area from above (labelled), the start's view of the roost, the edge and the
underside, the islet from the bank and the far islands from the roost, with the Skywright for scale.

From aetherwild/, after build_world.py:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/render_world.py -- [--shots a,b] [--scale 0.5]

It imports the three .glb files (what the teams get), with any vertex-colour tint removed from their materials (the
grass amounts are data, not colour), and lights them with the kit's day sky (kit/assets/env/day-sky.hdr, turned so its
sun glow sits where anchor.sun is) and a sun lamp along anchor.sun. The roost frame, the chalk board and the post
come from the props job's files when they are there; the bakery, the dock and the barrel are plain grey stand-ins.
The cloud sea is a stand-in plane 150 m below the deck. Writes art/3d/m1/world/renders/*.png.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import layout as L  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "world")
RENDERS = os.path.join(OUT, "renders")
SKY_HDR = os.path.join(REPO, "kit", "assets", "env", "day-sky.hdr")
SKY_MAP_SUN_AZIMUTH = -45.0          # kit/assets/env/day-sky.json: the map's sun glow is 45 degrees toward -X
# hands fix 5's final7 Skywright (~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb, sha256 fe68eb51...): the game's own
# byte-identical copy
SKYWRIGHT = os.path.join(REPO, "art", "3d", "characters", "skywright.glb")
SKYWRIGHT_FACES_YAW = 90.0           # its feet point along glTF +X (yaw 90) in its own file
PROPS = os.path.join(REPO, "art", "3d", "m1", "props")
SUN_E = 5.352
SUN_RGB = (1.0, 0.929466, 0.805694)
CLOUD_SEEN = (1.17, 1.22, 1.30)      # the stand-in cloud sea as the camera sees it (about a white cloud top in this sun)
CLOUD_LIGHT = (0.50, 0.52, 0.56)     # the light it sends up into the scene (kept low so the renders show the rock's form)


def B(p):
    """glTF (x, y, z) to Blender (x, -z, y)."""
    return Vector((p[0], -p[2], p[1]))


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = d.to_track_quat("-Z", "Y")


def new_mat(name, rgb, emission=False, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    if emission:
        e = nt.nodes.new("ShaderNodeEmission")
        e.inputs["Color"].default_value = (*rgb, 1.0)
        e.inputs["Strength"].default_value = 1.0
        nt.links.new(e.outputs[0], out.inputs[0])
    else:
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*rgb, 1.0)
        b.inputs["Roughness"].default_value = rough
        nt.links.new(b.outputs[0], out.inputs[0])
    return m


def box(name, x0, x1, y0, y1, z0, z1, mat, coll):
    """A box from glTF ranges."""
    import bmesh
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    ob.scale = (x1 - x0, z1 - z0, y1 - y0)
    ob.location = B(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    me.materials.append(mat)
    return ob


def import_glb(path, coll):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    return new


def strip_vertex_colour(objs):
    """The grass amounts in COLOR_0 are data: render the materials without them, as a team must."""
    for o in objs:
        if o.type != "MESH":
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            nt = m.node_tree
            for n in [n for n in nt.nodes if n.type in ("VERTEX_COLOR", "ATTRIBUTE")]:
                for l in list(n.outputs[0].links):
                    to = l.to_node
                    if to.type == "MIX" or to.type == "MIX_RGB" or to.type == "VECT_MATH" or to.type == "MATH":
                        # the importer multiplies base colour by the vertex colour: pass the other input through
                        other = [s for s in to.inputs if s.is_linked and s.links[0].from_node != n]
                        if other:
                            src = other[0].links[0].from_socket
                            for ol in list(to.outputs[0].links):
                                nt.links.new(src, ol.to_socket)
                    nt.links.remove(l)
                nt.nodes.remove(n)


def roots_of(objs):
    return [o for o in objs if o.parent is None or o.parent not in objs]


def setup_scene(scale):
    sc = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.eevee.taa_render_samples = 64
    try:
        sc.eevee.use_shadows = True
    except AttributeError:
        pass
    sc.render.resolution_percentage = int(100 * scale)
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    # world: the kit's day sky, turned so the map's sun glow sits where anchor.sun is
    w = bpy.data.worlds.new("day-sky")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes.get("Background")
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(SKY_HDR)
    env.image.colorspace_settings.name = "Linear Rec.709"
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(90.0 - (L.SUN_AZIMUTH_DEG - SKY_MAP_SUN_AZIMUTH)))
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    below = nt.nodes.new("ShaderNodeMapRange")       # the cloud sea fills the sky below the horizon
    below.inputs["From Min"].default_value = -0.0015
    below.inputs["From Max"].default_value = 0.0005
    below.inputs["To Min"].default_value = 1.0
    below.inputs["To Max"].default_value = 0.0
    nt.links.new(sep.outputs["Z"], below.inputs["Value"])
    seen = nt.nodes.new("ShaderNodeMix")
    seen.data_type = "RGBA"
    seen.inputs[7].default_value = (*CLOUD_SEEN, 1.0)
    nt.links.new(below.outputs["Result"], seen.inputs["Factor"])
    nt.links.new(env.outputs["Color"], seen.inputs[6])
    lit = nt.nodes.new("ShaderNodeMix")
    lit.data_type = "RGBA"
    lit.inputs[7].default_value = (*CLOUD_LIGHT, 1.0)
    nt.links.new(below.outputs["Result"], lit.inputs["Factor"])
    nt.links.new(env.outputs["Color"], lit.inputs[6])
    lp = nt.nodes.new("ShaderNodeLightPath")
    pick = nt.nodes.new("ShaderNodeMix")
    pick.data_type = "RGBA"
    nt.links.new(lp.outputs["Is Camera Ray"], pick.inputs["Factor"])
    nt.links.new(lit.outputs[2], pick.inputs[6])
    nt.links.new(seen.outputs[2], pick.inputs[7])
    nt.links.new(pick.outputs[2], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.0
    try:
        w.sun_threshold = 0.0
    except AttributeError:
        pass
    # the sun lamp along anchor.sun
    sd = L.sun_direction()
    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy = SUN_E
    lamp.color = SUN_RGB
    lamp.angle = math.radians(0.545)
    so = bpy.data.objects.new("sun", lamp)
    sc.collection.objects.link(so)
    so.rotation_mode = "QUATERNION"
    so.rotation_quaternion = B((-sd[0], -sd[1], -sd[2])).to_track_quat("-Z", "Y")
    return sc


def stand_ins(coll):
    clay = new_mat("stand-in", (0.42, 0.42, 0.42), rough=0.8)
    wood = new_mat("stand-in-wood", (0.30, 0.22, 0.15), rough=0.8)
    x0, x1, z0, z1 = L.BAKERY_PAD
    # the bakery: house at the back of the pad, a yard in front with a low wall and a 1.5 m gate gap at x = -17
    box("bakery.house", x0 + 0.5, x0 + 9.5, 0.0, 5.0, -5.0, 5.0, clay, coll)
    box("bakery.roof", x0 + 0.2, x0 + 9.8, 5.0, 6.2, -5.3, 5.3, clay, coll)
    for name, a, b, c, d in (("yard.wall.n", x0 + 9.5, x1 - 0.3, -6.5, -6.2), ("yard.wall.s", x0 + 9.5, x1 - 0.3, 6.2, 6.5),
                             ("yard.wall.f1", x1 - 0.3, x1, -6.5, -0.75), ("yard.wall.f2", x1 - 0.3, x1, 0.75, 6.5)):
        box(name, a, b, 0.0, 0.9, c, d, clay, coll)
    # the dock: a 3 m wide deck from its land end at x = 24 out over the edge, rails along its sides
    dx = 24.0
    box("dock.deck", dx, dx + 11.0, -0.25, 0.05, 11.5, 14.5, wood, coll)
    for zz in (11.55, 14.45):
        box("dock.rail", dx + 1.0, dx + 11.0, 0.85, 0.95, zz - 0.04, zz + 0.04, wood, coll)
        for k in range(6):
            px = dx + 1.0 + 2.0 * k
            box("dock.post", px - 0.05, px + 0.05, 0.05, 0.95, zz - 0.05, zz + 0.05, wood, coll)
    box("dock.crane", dx + 8.5, dx + 8.8, 0.05, 4.0, 11.6, 11.9, wood, coll)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.3, depth=0.8, location=B((dx + 1.6, 0.45, 13.0)))
    bar = bpy.context.active_object
    bar.name = "barrel"
    for c in list(bar.users_collection):
        c.objects.unlink(bar)
    coll.objects.link(bar)
    bar.data.materials.append(wood)


def place_prop(path, place_obj, coll):
    if not os.path.exists(path):
        return False
    try:
        objs = import_glb(path, coll)
    except Exception as e:  # noqa: BLE001
        print("could not import", path, e)
        return False
    for o in objs:
        if o.name.endswith(".collision") or ".collision" in o.name:
            o.hide_render = True
    for rt in roots_of(objs):
        rt.matrix_world = place_obj.matrix_world @ rt.matrix_world
    return True


class Skywright:
    def __init__(self, coll):
        self.objs = import_glb(SKYWRIGHT, coll)
        for o in [o for o in self.objs if o.type == "MESH" and o.name.startswith("Icosphere")]:
            self.objs.remove(o)
            bpy.data.objects.remove(o)     # the glTF importer's bone-display shape, not part of the character
        self.root = bpy.data.objects.new("skywright", None)
        coll.objects.link(self.root)
        for rt in roots_of(self.objs):
            rt.parent = self.root
        arm = next((o for o in self.objs if o.type == "ARMATURE"), None)
        idle = next((a for a in bpy.data.actions if "idle" in a.name.lower()), None)
        if arm and idle:
            arm.animation_data_create()
            arm.animation_data.action = idle
            try:
                if idle.slots and arm.animation_data.action_slot is None:
                    arm.animation_data.action_slot = idle.slots[0]
            except AttributeError:
                pass
            bpy.context.scene.frame_set(int(idle.frame_range[0] + 10))
        for o in self.objs:
            if o.type in ("CAMERA", "LIGHT"):
                o.hide_render = True

    def put(self, p, yaw_deg):
        self.root.location = B(p)
        self.root.rotation_mode = "XYZ"
        self.root.rotation_euler = (0.0, 0.0, math.radians(yaw_deg - SKYWRIGHT_FACES_YAW))


# ------------------------------------------------------------------------------------------------------------
# Labels for the top view
# ------------------------------------------------------------------------------------------------------------

def text(name, body, p_b, size, mat, coll, align="LEFT"):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.align_x = align
    cu.align_y = "CENTER"
    ob = bpy.data.objects.new(name, cu)
    coll.objects.link(ob)
    ob.location = p_b
    cu.materials.append(mat)
    return ob


def flat_quad(name, cx, cy, w, h, z, mat, coll):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(cx - w / 2, cy - h / 2, z), (cx + w / 2, cy - h / 2, z), (cx + w / 2, cy + h / 2, z), (cx - w / 2, cy + h / 2, z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def segment(name, a, b, width, z, mat, coll):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    n = np.array([-d[1], d[0]]) / max(np.linalg.norm(d), 1e-9) * width / 2
    me = bpy.data.meshes.new(name)
    me.from_pydata([(*(a - n), z), (*(a + n), z), (*(b + n), z), (*(b - n), z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def arrow(name, p, d, length, width, z, mat, coll):
    """A flat arrow from p along d (Blender x, y)."""
    p, d = np.array(p, float), np.array(d, float) / max(np.linalg.norm(d), 1e-9)
    n = np.array([-d[1], d[0]])
    tip = p + d * length
    base = p + d * (length * 0.62)
    verts = [(*(p - n * width * 0.25), z), (*(base - n * width * 0.25), z), (*(base - n * width), z), (*tip, z),
             (*(base + n * width), z), (*(base + n * width * 0.25), z), (*(p + n * width * 0.25), z)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], [(0, 1, 5, 6), (2, 3, 4), (1, 2, 4, 5)])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def build_labels(coll, anchors, size=0.75):
    """anchors: list of (names, glTF position, +Z direction or None, kind). Places labels greedily without overlaps."""
    ink = new_mat("label-ink", (0.02, 0.02, 0.02), emission=True)
    paper = new_mat("label-paper", (0.95, 0.95, 0.92), emission=True)
    orange = new_mat("label-anchor", (1.0, 0.42, 0.05), emission=True)
    blue = new_mat("label-place", (0.05, 0.45, 1.0), emission=True)
    z_top = 12.0
    boxes = []
    marks = [(p[0], -p[2]) for _n, p, _d, _k in anchors]
    for k, (names, p, d, kind) in enumerate(anchors):
        u, v = p[0], -p[2]
        mat = orange if kind == "anchor" else blue
        bpy.ops.mesh.primitive_cylinder_add(radius=0.42, depth=0.05, location=(u, v, z_top - 0.2))
        mk = bpy.context.active_object
        for c in list(mk.users_collection):
            c.objects.unlink(mk)
        coll.objects.link(mk)
        mk.data.materials.append(mat)
        if d is not None:
            arrow(f"dir.{k}", (u, v), (d[0], -d[2]), 2.2, 0.55, z_top - 0.15, mat, coll)
        body = "\n".join(names)
        lines = len(names)
        w = 0.56 * size * max(len(n) for n in names) + 0.5
        h = 1.25 * size * lines + 0.35
        best = None
        for dist in (2.4, 3.6, 5.0, 6.8, 9.0, 11.5):
            for ang in (0, 45, -45, 90, -90, 135, -135, 180):
                a = math.radians(ang)
                cx = u + math.cos(a) * dist + (w / 2 if math.cos(a) >= -0.2 else -w / 2)
                cy = v + math.sin(a) * dist
                bx = (cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2)
                clash = any(not (bx[1] < o[0] or bx[0] > o[1] or bx[3] < o[2] or bx[2] > o[3]) for o in boxes)
                clash |= any(bx[0] - 0.5 < mu < bx[1] + 0.5 and bx[2] - 0.5 < mv < bx[3] + 0.5 for mu, mv in marks)
                if not clash:
                    best = (cx, cy, bx)
                    break
            if best:
                break
        if best is None:
            best = (u + 3 + w / 2, v, (u + 3, u + 3 + w, v - h / 2, v + h / 2))
        cx, cy, bx = best
        boxes.append(bx)
        flat_quad(f"paper.{k}", cx, cy, w, h, z_top, paper, coll)
        text(f"label.{k}", body, Vector((cx - w / 2 + 0.25, cy, z_top + 0.05)), size, ink, coll)
        edge_pt = (min(max(u, bx[0]), bx[1]), min(max(v, bx[2]), bx[3]))
        segment(f"lead.{k}", (u, v), edge_pt, 0.12, z_top - 0.1, ink, coll)
    return ink, paper


def top_view_extras(coll, ink, paper):
    # a 10 m scale bar and a legend in the bottom-left corner
    x0, y0 = -52.0, -33.0
    segment("scale.bar", (x0, y0), (x0 + 10.0, y0), 0.45, 12.0, ink, coll)
    for t in (0.0, 5.0, 10.0):
        segment(f"scale.tick.{t}", (x0 + t, y0 - 0.6), (x0 + t, y0 + 0.6), 0.15, 12.0, ink, coll)
    flat_quad("legend.paper", x0 + 15.5, y0 + 4.6, 31.5, 7.4, 11.95, paper, coll)
    text("legend", "10 m.  Orange: anchors (arrow = the node's +Z).  Blue: placement nodes.\n"
                   "Behind the roost (-Z) is up; +X is right.  Off this view: anchor.far.1 to .4\n"
                   "(480 m to 2 km away, far.png).  anchor.sun is drawn at its spot; its arrow\n"
                   "points along the sunlight.  anchor.wind's arrow points the way the wind blows.",
         Vector((x0 + 0.2, y0 + 4.9, 12.05)), 0.72, ink, coll)


# ------------------------------------------------------------------------------------------------------------
# Shots
# ------------------------------------------------------------------------------------------------------------

def camera(sc, name, p, target, lens=35.0, ortho=None, res=(1920, 1080)):
    cam = bpy.data.cameras.new(name)
    cam.clip_start = 0.05
    cam.clip_end = 14000.0
    if ortho:
        cam.type = "ORTHO"
        cam.ortho_scale = ortho
    else:
        cam.lens = lens
    ob = bpy.data.objects.new(name, cam)
    sc.collection.objects.link(ob)
    ob.location = B(p) if not ortho else Vector(p)
    if ortho:
        ob.rotation_euler = (0.0, 0.0, 0.0)
    else:
        look_at(ob, B(target))
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = res
    return ob


def render(sc, name):
    sc.render.filepath = os.path.join(RENDERS, name)
    bpy.ops.render.render(write_still=True)
    print("[m1-world] rendered", name, flush=True)


def grass_material(obj):
    """Shows the grass amounts (COLOR_0 red): grey-brown none, green lawn, yellow-green long grass."""
    me = obj.data
    attr = me.color_attributes[0].name if len(me.color_attributes) else None
    m = bpy.data.materials.new("grass-map")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    at = nt.nodes.new("ShaderNodeAttribute")
    at.attribute_name = attr or "Color"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "LINEAR"
    cr.elements[0].position, cr.elements[0].color = 0.0, (0.16, 0.12, 0.09, 1)
    cr.elements[1].position, cr.elements[1].color = 1.0, (0.85, 0.80, 0.10, 1)
    mid = cr.elements.new(0.5)
    mid.color = (0.10, 0.42, 0.08, 1)
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(at.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Red"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs[0])
    return m


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    shots = None
    scale = 1.0
    if "--shots" in argv:
        shots = set(argv[argv.index("--shots") + 1].split(","))
    if "--scale" in argv:
        scale = float(argv[argv.index("--scale") + 1])
    os.makedirs(RENDERS, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = setup_scene(scale)
    world = bpy.data.collections.new("world")
    sc.collection.children.link(world)
    props = bpy.data.collections.new("props")
    sc.collection.children.link(props)
    labels = bpy.data.collections.new("labels")
    sc.collection.children.link(labels)

    ground = import_glb(os.path.join(OUT, "haven-ground.glb"), world)
    isl = import_glb(os.path.join(OUT, "islet.glb"), world)
    far = import_glb(os.path.join(OUT, "far-islands.glb"), world)
    strip_vertex_colour(ground + isl + far)
    for o in ground + isl + far:
        if o.name.endswith(".collision"):
            o.hide_render = True
        if o.type == "EMPTY":
            o.hide_render = True
    byname = {o.name: o for o in ground}
    islet_root = next(o for o in isl if o.name == "islet")
    islet_root.matrix_world = byname["place.islet"].matrix_world.copy()
    # cloud-sea stand-in: unlit, soft billows about 250 m across, averaging to the sky's own cloud colour
    sea = bpy.data.materials.new("cloud-sea")
    sea.use_nodes = True
    nt = sea.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tco = nt.nodes.new("ShaderNodeTexCoord")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 0.004
    nz.inputs["Detail"].default_value = 6.0
    nz.inputs["Roughness"].default_value = 0.55
    nt.links.new(tco.outputs["Object"], nz.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*(c * 0.86 for c in CLOUD_SEEN), 1.0)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*(c * 1.12 for c in CLOUD_SEEN), 1.0)
    nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=24000.0, location=(0, 0, -150.0))
    pl = bpy.context.active_object
    pl.name = "cloud-sea (stand-in)"
    pl.data.materials.append(sea)
    pl.visible_shadow = False
    # props: the props job's models where they exist, grey stand-ins for the rest
    place_prop(os.path.join(PROPS, "roost-frame", "roost-frame.glb"), byname["place.roost-frame"], props)
    place_prop(os.path.join(PROPS, "chalk-board", "chalk-board.glb"), byname["place.chalk-board"], props)
    place_prop(os.path.join(PROPS, "collision-post", "collision-post.glb"), byname["place.collision-post"], props)
    stand_ins(props)
    sky = Skywright(props)

    A = L.anchor_table()
    pos = {n: tuple(byname[n].matrix_world.translation) for n in byname if n.startswith(("anchor.", "place."))}
    P = {n: (v[0], v[2], -v[1]) for n, v in pos.items()}      # back to glTF

    def want(s):
        return shots is None or s in shots

    labels.hide_render = True
    if want("top") or want("grass"):
        items, seen = [], {}
        for n in sorted(P):
            if n.startswith("anchor.far."):
                continue
            key = (round(P[n][0], 2), round(P[n][2], 2))
            if key in seen:
                items[seen[key]][0].append(n)
                continue
            m = byname[n].matrix_world
            zb = m.to_3x3() @ Vector((0, -1, 0))
            d = (zb[0], zb[2], -zb[1])
            if n == "anchor.sun":
                d = tuple(-c for c in d)
                d = (d[0], 0.0, d[2])
            elif n == "anchor.wind":
                d = tuple(-c for c in d)
            seen[key] = len(items)
            items.append(([n], P[n], d, "place" if n.startswith("place.") else "anchor"))
        ink, paper = build_labels(labels, items, size=0.9)
        top_view_extras(labels, ink, paper)
        for o in labels.objects:
            o.visible_shadow = False
        labels.hide_render = False
        sky.put(P["anchor.player_start"], 180.0)
        cx, cy = 2.0, 3.5
        if want("top"):
            camera(sc, "cam.top", (cx, cy, 300.0), None, ortho=112.0, res=(3200, 2200))
            render(sc, "top.png")
        if want("grass"):
            surf = next(o for o in ground if o.name == "haven-ground.surface")
            islt = next(o for o in isl if o.name == "islet.top")
            keep = {o: list(o.data.materials) for o in (surf, islt)}
            for o in (surf, islt):
                gm = grass_material(o)
                for i in range(len(o.data.materials)):
                    o.data.materials[i] = gm
            key = [flat_quad("grass.key.paper", 42.0, -29.5, 28.0, 6.2, 11.95, paper, labels),
                   text("grass.key", "Grass amounts (COLOR_0 red on haven-ground.surface\nand islet.top): brown 0 none, green 0.5 lawn,\n"
                                     "yellow 1.0 long grass. The grey bakery and dock\nare stand-ins; the walls are the real mesh.",
                        Vector((28.4, -29.5, 12.05)), 0.85, ink, labels)]
            for o in key:
                o.visible_shadow = False
            camera(sc, "cam.grass", (cx, cy, 300.0), None, ortho=112.0, res=(3200, 2200))
            render(sc, "grass-map.png")
            for o in key:
                bpy.data.objects.remove(o)
            for o, ms in keep.items():
                for i, m in enumerate(ms):
                    o.data.materials[i] = m
        labels.hide_render = True

    if want("start"):
        sky.put(P["anchor.player_start"], 180.0)
        camera(sc, "cam.start", (1.1, 2.1, 16.6), (0.0, 1.0, 1.0), lens=30.0)
        render(sc, "start.png")
    if want("edge"):
        sky.put((24.0, float(P["anchor.edge_walk_start"][1]) - 0.0, -6.0), 90.0)
        camera(sc, "cam.edge", (44.0, -12.0, 4.0), (24.0, -6.0, -10.0), lens=24.0)
        render(sc, "edge.png")
    if want("underside"):
        sky.put(P["anchor.player_start"], 180.0)
        camera(sc, "cam.underside", (190.0, -55.0, 75.0), (-8.0, -38.0, -4.0), lens=50.0)
        render(sc, "underside.png")
    if want("islet"):
        e = P["anchor.edge_walk_end"]
        il = P["anchor.islet"]
        yaw = math.degrees(math.atan2(il[0] - e[0], il[2] - e[2]))
        sky.put(e, yaw)
        camera(sc, "cam.islet", (21.0, 2.0, -12.0), ((il[0] + e[0]) / 2 + 2.0, (il[1] + e[1]) / 2 - 1.0, (il[2] + e[2]) / 2), lens=20.0)
        render(sc, "islet.png")
    if want("far"):
        sky.put((0.6, 0.0, 1.2), 180.0)
        camera(sc, "cam.far", (1.4, 1.75, 4.2), (0.0, 6.0, -400.0), lens=22.0)
        render(sc, "far.png")
    if want("farzoom"):
        sky.put((0.6, 0.0, 1.2), 180.0)
        eye = np.array([0.0, 1.75, 2.0])
        d1 = np.array(P["anchor.far.1"]) - eye
        d3 = np.array(P["anchor.far.3"]) - eye
        aim = eye + 100.0 * (d1 / np.linalg.norm(d1) + d3 / np.linalg.norm(d3)) / 2.0 + np.array([0.0, 1.5, 0.0])
        camera(sc, "cam.farzoom", tuple(eye), tuple(aim), lens=70.0)
        render(sc, "far-zoom.png")
    if want("far4"):
        f4 = P["anchor.far.4"]
        camera(sc, "cam.far4", (22.2, 1.5, 9.4), (f4[0], f4[1] - 18.0, f4[2]), lens=100.0)    # beside the dock, clear of its rails
        render(sc, "far-from-the-dock.png")


if __name__ == "__main__":
    main()
