"""Build the round-seven scene from the game's own Tripo props."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from worldcheck.size import minimum_area_rectangle

TARGET = {"roost-frame": 3.4, "chalk-board": 1.5, "bakery": 12.0, "trellis": 3.5,
          "barrel": 1.0, "dock": 10.0, "island-a": 8.0}


def prop_root():
    override = os.environ.get("AW_TRIPO_PROPS")
    if override:
        return os.path.abspath(override)
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "art", "3d", "source", "tripo", "props"))


def prop_file(name):
    root = os.path.join(prop_root(), name, "low", "tripo-out")
    for folder, dirs, files in os.walk(root):
        if "model.glb" in files:
            return os.path.join(folder, "model.glb")
    raise FileNotFoundError(f"required Tripo prop is missing: {os.path.join(root, 'model.glb')}")


def reset(man):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    man.clear()
    man.update({"format": "aetherwild-world-manifest", "version": 5, "units": "m", "up": "+Z",
                "objects": [], "seams": [], "openings": [], "doors": [], "windows": [], "passages": [],
                "profiles": [{"id": "skywright", "height_m": 1.25, "radius_m": 0.2, "radius_provisional": True}],
                "controller": {"slope_deg": 40.0, "step_m": 0.2, "provisional": True}})


def entry(man, name, cls="hard", support=None, nominal=None, contacts=None):
    item = {"id": name, "class": cls, "role": "render", "collider": "self", "support": support,
            "contacts": contacts or []}
    if nominal is not None:
        item["nominal_size_m"] = nominal
    man["objects"].append(item)
    return item


def contact(host, kind="flush_ok", **extra):
    return {"with": host, "kind": kind, "reason": "measured game-prop contact", **extra}


def world_vertices(obj):
    matrix = obj.matrix_world
    return np.array([tuple(matrix @ v.co) for v in obj.data.vertices])


def dimensions(obj):
    points = world_vertices(obj)
    return [round(float(v), 6) for v in points.max(axis=0) - points.min(axis=0)]


def frozen_nominal(obj):
    _area, sides, _axes = minimum_area_rectangle(world_vertices(obj))
    height = float(np.ptp(world_vertices(obj)[:, 2]))
    return [round(float(sides[0]), 6), round(float(sides[1]), 6), round(height, 6)]


def import_prop(man, name, rotation=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=prop_file(name), merge_vertices=True)
    obj = next(o for o in set(bpy.data.objects) - before if o.type == "MESH")
    factor = TARGET[name] / max(dimensions(obj))
    for vertex in obj.data.vertices:
        vertex.co *= factor
    obj.scale = (1, 1, 1)
    obj.rotation_euler.z = rotation
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj["aw_id"] = name
    obj.name = name
    obj.location = (0, 0, 0)
    bpy.context.view_layer.update()
    nominal = frozen_nominal(obj)
    obj.location.z = -float(world_vertices(obj)[:, 2].min())
    bpy.context.view_layer.update()
    entry(man, name, nominal=nominal)
    return obj


def box(man, name, centre, size, cls="hard", support=None, contacts=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for vertex in bm.verts:
        vertex.co = Vector(centre) + Vector((vertex.co.x * size[0], vertex.co.y * size[1], vertex.co.z * size[2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh); obj["aw_id"] = name
    bpy.context.scene.collection.objects.link(obj)
    entry(man, name, cls, support, contacts=contacts)
    return obj


def ground(man):
    xs = [-35.0, 15.0, 20.0]
    ys = [-40.0, 20.0]
    slope = math.tan(math.radians(17.0))
    verts = []
    for y in ys:
        for x in xs:
            z = -max(0.0, x - 15.0) * slope
            verts.append((x, y, z))
    for y in ys:
        for x in xs:
            verts.append((x, y, -2.0))
    faces = [(0, 1, 4, 3), (1, 2, 5, 4), (6, 9, 10, 7), (7, 10, 11, 8)]
    faces += [(0, 6, 7, 1), (1, 7, 8, 2), (0, 3, 9, 6), (3, 4, 10, 9),
              (4, 5, 11, 10), (2, 8, 11, 5)]
    mesh = bpy.data.meshes.new("ground"); mesh.from_pydata(verts, [], faces); mesh.update()
    obj = bpy.data.objects.new("ground", mesh); obj["aw_id"] = "ground"
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data); bm.free()
    entry(man, "ground", "ground", {"mode": "ground"})
    return obj


def bvh(obj):
    points = world_vertices(obj)
    polygons = [tuple(p.vertices) for p in obj.data.polygons]
    return BVHTree.FromPolygons(points.tolist(), polygons, all_triangles=False)


def settle_on(obj, support, xy=None, land_only=False):
    if xy is not None:
        obj.location.x, obj.location.y = xy
        bpy.context.view_layer.update()
    tree = bvh(support)
    points = world_vertices(obj)
    zmin = float(points[:, 2].min())
    selected = points if not land_only else points[points[:, 0] <= np.percentile(points[:, 0], 25)]
    if not land_only:
        selected = points[points[:, 2] <= zmin + max(0.05, float(np.ptp(points[:, 2])) * 0.35)]
    shifts = []
    for point in selected:
        hit, _normal, _index, distance = tree.ray_cast(Vector(point + [0, 0, 100]), Vector((0, 0, -1)), 300)
        if hit is not None:
            shifts.append(hit[2] - point[2])
    if not shifts:
        raise RuntimeError(f"no measured support contact for {obj.name} on {support.name}")
    obj.location.z += max(shifts)
    bpy.context.view_layer.update()


def settle_against(obj, wall, direction=(1, 0, 0)):
    tree = bvh(wall)
    direction = Vector(direction).normalized()
    points = world_vertices(obj)
    shifts = []
    for point in points:
        hit, _normal, _index, _distance = tree.find_nearest(Vector(point))
        if hit is not None:
            shifts.append(abs(float((hit - Vector(point)).dot(direction))))
    if not shifts:
        raise RuntimeError(f"no measured wall contact for {obj.name} against {wall.name}")
    obj.location += direction * min(shifts)
    bpy.context.view_layer.update()


def authored_land_points(obj):
    points = world_vertices(obj)
    xmin = float(points[:, 0].min())
    selected = points[points[:, 0] <= xmin + 1.0]
    zmin = float(selected[:, 2].min())
    selected = selected[selected[:, 2] <= zmin + 0.05]
    result = []
    for x in (float(selected[:, 0].min()), float(selected[:, 0].max())):
        for y in (float(selected[:, 1].min()), float(selected[:, 1].max())):
            point = selected[np.argmin(np.linalg.norm(selected - [x, y, zmin], axis=1))]
            local = obj.matrix_world.inverted() @ Vector(point)
            result.append([round(float(v), 6) for v in local])
    return result


def build(man, mutation=None):
    reset(man)
    terrain = ground(man)
    deck = box(man, "roost_deck", (0, 0, 0.05), (5, 5, 0.1),
               support={"mode": "grounded", "on": ["ground"],
                        "points": [[x, y, -0.05] for x in (-2.5, 2.5) for y in (-2.5, 2.5)]},
               contacts=[contact("ground")])
    roost = import_prop(man, "roost-frame")
    settle_on(roost, deck, (0, 0))
    manifest_roost = next(e for e in man["objects"] if e["id"] == "roost-frame")
    manifest_roost["support"] = {"mode": "feet", "on": ["roost_deck"]}
    manifest_roost["contacts"] = [contact("roost_deck")]
    chalk = import_prop(man, "chalk-board")
    settle_on(chalk, terrain, (4.2, 0))
    manifest_chalk = next(e for e in man["objects"] if e["id"] == "chalk-board")
    manifest_chalk["support"] = {"mode": "feet", "on": ["ground"]}
    manifest_chalk["contacts"] = [contact("ground")]
    bakery = import_prop(man, "bakery", math.radians(90))
    settle_on(bakery, terrain, (-22, 2))
    manifest_bakery = next(e for e in man["objects"] if e["id"] == "bakery")
    manifest_bakery["support"] = {"mode": "feet", "on": ["ground"]}
    manifest_bakery["contacts"] = [contact("ground")]
    trellis = import_prop(man, "trellis", math.radians(90))
    settle_on(trellis, terrain, (-15.5, 2))
    settle_against(trellis, bakery, (1, 0, 0))
    manifest_trellis = next(e for e in man["objects"] if e["id"] == "trellis")
    manifest_trellis["support"] = {"mode": "feet", "on": ["ground"]}
    manifest_trellis["contacts"] = [contact("ground"), contact("bakery")]
    dock = import_prop(man, "dock")
    points = world_vertices(dock)
    dock.location.x = 15.0 - float(points[:, 0].min())
    dock.location.y = -25.0 - float((points[:, 1].min() + points[:, 1].max()) / 2)
    bpy.context.view_layer.update()
    settle_on(dock, terrain, land_only=True)
    manifest_dock = next(e for e in man["objects"] if e["id"] == "dock")
    land_points = authored_land_points(dock)
    manifest_dock["support"] = {"mode": "socket", "on": ["ground"], "points": land_points,
                                "gap_mm": [-1, 1], "via": "land-end game fixing"}
    manifest_dock["contacts"] = [contact("ground", "trim_overlap_ok", max_depth_mm=50.0)]
    barrel = import_prop(man, "barrel")
    settle_on(barrel, dock, (16.0, -25.0))
    manifest_barrel = next(e for e in man["objects"] if e["id"] == "barrel")
    bottom = world_vertices(barrel)[:, 2].min()
    rim = world_vertices(barrel)
    rim = rim[rim[:, 2] <= bottom + 0.01]
    barrel_points = []
    for x in (float(rim[:, 0].min()), float(rim[:, 0].max())):
        for y in (float(rim[:, 1].min()), float(rim[:, 1].max())):
            point = rim[np.argmin(np.linalg.norm(rim[:, :2] - [x, y], axis=1))]
            local = barrel.matrix_world.inverted() @ Vector(point)
            barrel_points.append([round(float(v), 6) for v in local])
    manifest_barrel["support"] = {"mode": "feet", "on": ["dock"], "points": barrel_points}
    manifest_barrel["contacts"] = [contact("dock")]
    islet = import_prop(man, "island-a")
    islet.location = (32, 14, -9)
    manifest_islet = next(e for e in man["objects"] if e["id"] == "island-a")
    manifest_islet["class"] = "ground"
    manifest_islet["support"] = {"mode": "ground"}
    manifest_islet["note"] = "floating island by design"
    portal = bpy.data.objects.new("PORTAL_roost", None); portal["aw_id"] = "PORTAL_roost"
    portal.location = (0, -12, 0); bpy.context.scene.collection.objects.link(portal)
    man["portals"] = [{"id": "PORTAL_roost", "object": "PORTAL_roost", "connects": ["roost"]}]
    barrel_z = float(world_vertices(barrel)[:, 2].min())
    man["walkable"] = {
        "frame": "ground", "start": "PORTAL_roost",
        "areas": [{"id": "roost_and_dock", "polygon_m": [[-4, -28], [18, -28], [18, 4], [-4, 4]],
                   "floor_z_m": [-2, 6]}],
        "destinations": [{"id": "roost_deck", "position_m": [0, 0, 0.1], "radius_m": 0.5},
                         {"id": "barrel", "position_m": [16, -25, barrel_z], "radius_m": 0.5}]}
    man["passages"] = [{"id": "bakery_front_door", "path_m": [[-14, 2, 0], [-20, 2, 0]],
                        "profiles": ["skywright"], "floor": ["ground"]}]
    bpy.context.view_layer.update()
    if mutation == "barrel_sunk":
        barrel.location.z -= 0.03
    elif mutation == "barrel_float":
        barrel.location.z += 0.02
    elif mutation == "chalk_overlap":
        chalk.location.x -= 0.08
    elif mutation == "roost_half":
        for vertex in roost.data.vertices:
            vertex.co *= 0.5
        settle_on(roost, deck)
    elif mutation == "dock_tips":
        manifest_dock["support"] = {"mode": "feet", "on": ["ground"], "points": land_points}
    elif mutation is not None:
        raise ValueError(f"unknown real-prop mutation {mutation}")
    bpy.context.view_layer.update()
    return {"land_points": land_points, "barrel_points": barrel_points}


def real_clean(man):
    build(man)


def real_barrel_sunk(man):
    build(man, "barrel_sunk")


def real_barrel_float(man):
    build(man, "barrel_float")


def real_chalk_overlap(man):
    build(man, "chalk_overlap")


def real_roost_half(man):
    build(man, "roost_half")


def real_dock_tips(man):
    build(man, "dock_tips")


CASES = [
    dict(name="real_roost", apply=real_clean, planted="the game's seven props at frozen real sizes in the roost layout",
         expect=[dict(check="mesh.validity", objects=["bakery", "chalk-board", "dock", "island-a", "roost-frame", "trellis"], count=6),
                 dict(check="passage.clearance", objects=["bakery_front_door"], with_=["bakery"], count=1)],
         allow=["*"], allow_reason="initial real-scene classification; replaced by exact findings after review"),
    dict(name="real_barrel_sunk", apply=real_barrel_sunk, planted="barrel sunk 30 mm into the dock deck",
         expect=[dict(check="support.contact", objects=["barrel"], value=-30.0, tol=1.0, count=4)], allow=["*"], allow_reason="classify real scene"),
    dict(name="real_barrel_float", apply=real_barrel_float, planted="barrel held 20 mm above the dock deck",
         expect=[dict(check="support.contact", objects=["barrel"], value=20.0, tol=1.0, count=4)], allow=["*"], allow_reason="classify real scene"),
    dict(name="real_chalk_overlap", apply=real_chalk_overlap, planted="chalk board pushed 80 mm into the roost frame",
         expect=[dict(check="overlap.depth", objects=["chalk-board", "roost-frame"], value=80.0, tol=2.0, count=1)],
         allow=["*"], allow_reason="classify real scene"),
    dict(name="real_roost_half", apply=real_roost_half, planted="roost frame at half its frozen size",
         expect=[dict(check="size.nominal", objects=["roost-frame"], value=0.5, rel_tol=0.02, count=1)],
         allow=["*"], allow_reason="classify real scene"),
    dict(name="real_dock_tips", apply=real_dock_tips, planted="dock fixing replaced with land-only feet; dock and barrel tip over the edge",
         expect=[dict(check="support.stability", objects=["dock"], key="hull_area_mm2", value=1.0, tol=1e6, count=1),
                 dict(check="support.stability", objects=["dock"], count=1)], allow=["*"], allow_reason="classify real scene"),
]
