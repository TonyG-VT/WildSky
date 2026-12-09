"""Build Mara's visit parts on the authored v2 mill. Run with studio Blender on windmill-v2.blend."""
import json
import math
from pathlib import Path
import sys

sys.dont_write_bytecode = True
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
PIECE = Path.home() / "ai-runs/aetherwild-world/windmill"
WORK = PIECE / "visit-parts-r1"
sys.path[:0] = [str(HERE), str(PIECE / "src")]
import wm_kit as kit
from v2_surfaces import write_contact_uv
import earthwork
import joinery

KIT_TILE = {
    "stone": (1.2, 1.2), "ashlar": (1, 1), "mortar": (1, 1), "pine": (1, .5),
    "oak_frame": (1.4, .7), "oak_dark": (1.4, .7), "oak_siding": (1.4, .7),
    "wheel_wood": (1.4, .7), "iron": (.5, .5), "brass": (.5, .5),
    "rope": (.25, .25), "canvas": (1, 1), "tile": (.5, .5), "sack": (1, 1),
}


def color_joinery(objects):
    """Apply the mill's per-piece tint and a local ambient visibility bake in its ContactAO UV."""
    bpy.context.view_layer.update()
    vertices, polygons = [], []
    for obj in objects:
        mesh = obj.data
        index = len(vertices)
        vertices.extend(obj.matrix_world @ v.co for v in mesh.vertices)
        polygons.extend(tuple(index + k for k in face.vertices) for face in mesh.polygons)
    tree = BVHTree.FromPolygons(vertices, polygons)
    count = 16
    hemisphere = []
    for i in range(count):
        angle = i * 2.39996323
        angle_z = math.sqrt((i + .5) / count)
        r = math.sqrt(1 - angle_z * angle_z)
        hemisphere.append(Vector((r * math.cos(angle), r * math.sin(angle), angle_z)))
    for obj in objects:
        mesh = obj.data
        if not mesh.attributes.get("tint"):
            continue
        tints = np.empty((len(mesh.polygons), 4), dtype=np.float32)
        mesh.attributes["tint"].data.foreach_get("color", tints.ravel())
        mat = obj.matrix_world
        transform_normals = mat.to_3x3().inverted().transposed()
        colors = np.zeros((len(mesh.vertices), 4), dtype=np.float32)
        incidence = np.zeros(len(mesh.vertices), dtype=np.float32)
        for face, tint in zip(mesh.polygons, tints):
            ids = list(face.vertices)
            colors[ids] += tint
            incidence[ids] += 1
        colors /= np.maximum(1, incidence)[:, None]
        vis = np.ones(len(mesh.vertices), dtype=np.float32)
        for v in mesh.vertices:
            normal = (transform_normals @ v.normal).normalized()
            q = normal.to_track_quat("Z", "Y")
            p = mat @ v.co + normal * .0025
            occluded = 0.
            for sample in hemisphere:
                hit, _, _, dist = tree.ray_cast(p, q @ sample, .36)
                if hit is not None:
                    occluded += 1. - .55 * dist / .36
            vis[v.index] -= occluded / count
        # v2's cool stain in touched joints, with ambient light kept on a separate channel.
        colors[:, :3] *= (.45 + .55 * vis[:, None]) + (1. - vis[:, None]) * np.array([.018, .006, .060])
        colors[:, 3] = 1.
        col = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
        col.data.foreach_set("color", np.clip(colors, 0, 1).ravel())
        mesh.color_attributes.active_color = col
        mesh.color_attributes.render_color_index = mesh.color_attributes.find("Col")
        write_contact_uv(mesh, vis)


def main():
    assert Path(bpy.data.filepath).resolve() == (PIECE / "windmill-v2.blend").resolve()
    kit.TILE.update(KIT_TILE)
    kit.MATS.update({k: bpy.data.materials["wm_" + k] for k in KIT_TILE})
    work_coll = bpy.data.collections.new("AW_MARA_VISIT_PARTS")
    bpy.data.collections["AW_WINDMILL"].children.link(work_coll)
    roots = {}
    def make_part(part_id):
        assert part_id not in roots
        coll = bpy.data.collections.new("visit." + part_id)
        work_coll.children.link(coll)
        root = kit.empty(part_id, coll, size=.12)
        root["asset_id"] = part_id
        roots[part_id] = (coll, root)
        return coll, root
    earthwork.build(make_part)
    joinery.build(make_part)
    poses = json.loads((HERE / "placements.json").read_text())
    raw_dir = WORK / "source-glb"
    raw_dir.mkdir(parents=True, exist_ok=True)
    assert set(roots) == {p["asset"] for p in poses}
    for key, (coll, root) in roots.items():
        meshes = [o for o in coll.all_objects if o.type == "MESH"]
        assert meshes, key
        color_joinery(meshes)
        bpy.ops.object.select_all(action="DESELECT")
        for obj in coll.all_objects:
            obj.select_set(True)
        # Blender needs triangles to compute MikkTSpace tangents on the hand-cut caps.
        # The modifier preserves the kit’s editable faces in the master.
        for obj in meshes:
            obj.modifiers.new("Game triangulation", "TRIANGULATE")
        bpy.context.view_layer.objects.active = root
        result = bpy.ops.export_scene.gltf(
            filepath=str(raw_dir / (key + ".glb")), export_format="GLB", use_selection=True,
            export_animations=False, export_cameras=False, export_lights=False, export_extras=True,
            export_yup=True, export_vertex_color="MATERIAL", export_all_vertex_colors=False,
            export_apply=True, export_normals=True, export_tangents=True, export_texcoords=True, export_image_format="AUTO",
        )
        assert result == {"FINISHED"}
    mill = bpy.data.objects["windmill"]
    for p in poses:
        coll, root = roots[p["asset"]]
        if p.get("instance"):
            duplicate = bpy.data.collections.new("visit.sorting-rail")
            work_coll.children.link(duplicate)
            copies = {obj: obj.copy() for obj in coll.all_objects}
            for obj, copy in copies.items():
                duplicate.objects.link(copy)
                copy.parent = copies.get(obj.parent)
                copy.name = "sorting-rail." + obj.name
                if any(ancestor and ancestor.name == "rack_trick_stone" for ancestor in (obj, obj.parent)):
                    copy.hide_render = copy.hide_viewport = True
            root = copies[root]
            root.name = p["instance"]
        root.parent = mill
        root.location = mill.matrix_world.inverted() @ Vector(p["xyz"])
        root.rotation_euler.z = math.radians(p.get("yaw", 0))
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    result = bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "windmill-visits-r1.blend"), compress=True)
    assert result == {"FINISHED"}

if __name__ == "__main__":
    main()
