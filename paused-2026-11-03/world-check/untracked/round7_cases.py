"""Round-seven constructed regressions. The main mutation runner supplies its scene helpers."""
import copy
import math

import bmesh
import bpy
from mathutils import Vector


def configure(helpers):
    globals().update({name: helpers[name] for name in (
        "ob", "mini_reset", "mini_entry", "mini_mesh", "mini_box", "mini_multibox", "mini_door_scene",
        "mini_walk_scene", "standing_box", "manifest_entry", "add_box", "prism_object", "apply_boolean",
        "stability_offcentre_tray", "mass_all_objects", "socket", "MM", "shell_scene")})


def contact(oid, host, kind="flush_ok", **extra):
    return {"with": host, "kind": kind, "reason": extra.pop("reason", "round-seven measured contact"), **extra}


def ground(name="ground", centre=(0, 0, -0.1), size=(12, 6, 0.2)):
    return mini_box(MAN, name, centre, size, cls="ground")


def mass(oid, value):
    manifest_entry(MAN, oid)["mass_kg"] = value


def bearing(name, x, top=0.2, base_half=0.08, centre_y=0.0):
    return mini_box(MAN, name, (x, centre_y, top - 0.1), (0.4, 0.3, 0.2),
                    support={"mode": "grounded", "on": ["ground"],
                             "points": [[dx, y, -0.1] for dx in (-base_half, base_half)
                                        for y in (-0.1, 0.1)]},
                    contacts=[contact(name, "ground")])


def bridge(name, centre, size, hosts, points):
    return mini_box(MAN, name, centre, size,
                    support={"mode": "grounded", "on": hosts, "points": points}, contacts=[contact(name, h) for h in hosts])


def point_count_scene(fine=False):
    ground(centre=(2, 0, -0.1), size=(10, 4, 0.2))
    names = ["left", "middle", "right"]
    for name, x in zip(names, (-1, 0, 1)):
        bearing(name, x)
    points = []
    counts = (8 if fine else 2, 8, 2) if fine else (2, 8, 2)
    for host, x, count in zip(names, (-1, 0, 1), counts):
        for k in range(count):
            y = -0.1 + 0.2 * (k % 4) / 3 if count > 2 else (-0.1 if k == 0 else 0.1)
            xx = x + (0.1 if count > 2 and k >= 4 else 0.0)
            points.append([xx, y, -0.05])
    bridge("deck", (0, 0, 0.25), (3, 0.3, 0.1), names, points)


def r7_support_point_count(man):
    global MAN
    MAN = man
    mini_reset(man)
    point_count_scene()


def r7_support_close_bearings(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground(centre=(2.5, 0, -0.1), size=(12, 4, 0.2))
    names = ["near", "next", "far"]
    for name, x in zip(names, (0, 0.05, 5)):
        bearing(name, x)
        for vertex in ob(name).data.vertices:
            vertex.co.x *= 0.02 / 0.4
    points = [[x - 2.5, y, -0.05] for x in (0, 0.05, 5) for y in (-0.1, 0.1)]
    bridge("deck", (2.5, 0, 0.25), (10.2, 0.3, 0.1), names, points)
    for v in ob("deck").data.vertices:
        v.co.x -= 2.49


def r7_support_patch_positions(man, fine=False):
    global MAN
    MAN = man
    mini_reset(man)
    ground(centre=(0.5, 0, -0.1), size=(5, 4, 0.2))
    names = ["left", "right"]
    for name, x in zip(names, (0, 1)):
        base = 0.02 if name == "left" else 0.2
        bearing(name, x, base_half=base)
    points = []
    for host, x in zip(names, (0, 1)):
        if fine:
            xs = [x - 0.2 + 0.4 * k / 4 for k in range(5)]
            ys = [-0.1, 0.1]
            points += [[xx - 0.5, y, -0.05] for xx in xs for y in ys]
        else:
            points += [[xx - 0.5, y, -0.05] for xx in (x - 0.2, x + 0.2) for y in (-0.1, 0.1)]
    bridge("deck", (0.5, 0, 0.25), (1.6, 0.3, 0.1), names, points)


def r7_support_patch_positions_fine(man):
    r7_support_patch_positions(man, True)


def r7_load_tray_chain(man):
    global MAN
    MAN = man
    stability_offcentre_tray(man)
    plinth = mini_box(man, "plinth", (0, 0, 0.05), (0.4, 0.4, 0.1),
                      support={"mode": "grounded", "on": ["ground"],
                               "points": [[x, y, -0.05] for x in (-0.15, 0.15) for y in (-0.15, 0.15)]},
                      contacts=[contact("plinth", "ground")])
    for oid in ("post", "tray", "crate"):
        ob(oid).location.z += 0.1
    post = manifest_entry(man, "post")
    post["support"]["on"] = ["plinth"]
    post["contacts"] = [contact("post", "plinth")]
    mass("plinth", 1.0)
    mini_box(man, "independent_table", (0.8, 0, 0.1), (0.3, 0.3, 0.2),
             support={"mode": "grounded", "on": ["ground"],
                      "points": [[x, y, -0.1] for x in (-0.1, 0.1) for y in (-0.1, 0.1)]},
             contacts=[contact("independent_table", "ground")])


def r7_load_embedded_planter(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    mini_box(man, "planter", (0.1, 0, 0.1), (0.5, 0.4, 0.2),
             support={"mode": "grounded", "on": ["ground"],
                      "points": [[x, y, -0.1] for x in (-0.1, -0.08) for y in (-0.1, 0.1)]},
             contacts=[contact("planter", "ground")])
    mini_box(man, "heavy_post", (0.32, 0, 0.3), (0.1, 0.1, 0.8),
             support={"mode": "embedded", "on": ["planter"], "points": [[0, 0, -0.4]],
                      "min_depth_mm": 250, "max_depth_mm": 350},
             contacts=[contact("heavy_post", "planter", "embed_ok", min_depth_mm=250, max_depth_mm=350,
                               host_plane={"point_m": [0, 0, 0.1], "normal": [0, 0, 1]})])
    for oid, value in (("ground", 1), ("planter", 1), ("heavy_post", 5)):
        mass(oid, value)


def rack(name, hook_x, base_x, narrow=False):
    half = 0.03 if narrow else 0.2
    obj = mini_box(man_global(), name, (base_x, 0, 0.4), (2 * half, 0.2, 0.8),
                   support={"mode": "grounded", "on": ["ground"],
                            "points": [[x, y, -0.4] for x in (-half, half) for y in (-0.1, 0.1)]},
                   contacts=[contact(name, "ground")])
    arm = name + "_arm"
    mini_box(man_global(), arm, ((base_x + hook_x) / 2, 0, 0.9),
             (abs(base_x - hook_x) + 0.1, 0.2, 0.2))
    apply_boolean(man_global(), name, arm, "UNION")
    return obj


def man_global():
    return MAN


def r7_load_sign_hooks(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    rack("left_rack", 0, -0.2)
    rack("right_rack", 1, 1.1, True)
    arm, block = 0.0005, 0.04
    length = (-0.03955 + math.sqrt(0.03955 ** 2 + 4 * 0.00025 * 0.032)) / 0.0005
    outline = [(0, 0.7995), (length, 0.7995), (length, 0.6),
               (length + 0.2, 0.6), (length + 0.2, 0.8), (0, 0.8)]
    prism_object(man, "sign", [(outline[::-1], -0.05, 0.05)],
                 support={"mode": "hung", "on": ["left_rack", "right_rack"],
                          "points": [[0, 0, 0.8], [1, 0, 0.8]]},
                 contacts=[contact("sign", "left_rack"), contact("sign", "right_rack")])
    for oid, value in (("ground", 1), ("left_rack", 1), ("right_rack", 1), ("sign", 10)):
        mass(oid, value)


def r7_load_distant_hook(man):
    r7_load_sign_hooks(man)
    ob("sign").location.z -= 0.02


def r7_load_hanger_without_host(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    mini_box(man, "hanger", (0, 0, 0.2), (0.2, 0.2, 0.2),
             support={"mode": "hung", "on": ["ground"], "points": [[0, 0, 0.1]]})
    mass("hanger", 1)


def r7_load_attachment_cycle(man):
    global MAN
    MAN = man
    mini_reset(man)
    mini_box(man, "a", (-0.25, 0, 0.5), (0.5, 0.2, 1),
             support=socket("a", "b", [0.25, 0, 0], -1, 1))
    mini_box(man, "b", (0.25, 0, 0.5), (0.5, 0.2, 1),
             support=socket("b", "a", [-0.25, 0, 0], -1, 1))


def r7_load_clean_fixture(man):
    pass


def shelf_cabinet(man, shelf_mass):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    mini_box(man, "cabinet", (0, 0, 0.25), (0.2, 0.2, 0.5),
             support={"mode": "grounded", "on": ["ground"],
                      "points": [[x, y, -0.25] for x in (-0.1, 0.1) for y in (-0.1, 0.1)]},
             contacts=[contact("cabinet", "ground")])
    mini_box(man, "shelf", (0.3, 0, 0.4), (0.5, 0.2, 0.05),
             support={"mode": "attached", "on": ["cabinet"], "points": [[-0.2, 0, 0]]},
             contacts=[contact("shelf", "cabinet")])
    for oid, value in (("ground", 1), ("cabinet", 1), ("shelf", shelf_mass)):
        mass(oid, value)


def r7_load_shelf_heavy(man):
    shelf_cabinet(man, 10)


def r7_load_shelf_light(man):
    shelf_cabinet(man, 0.1)


def r7_mass_spare_host(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    bearing("actual", 0)
    bearing("spare", 2)
    bridge("weighted", (0, 0, 0.3), (0.2, 0.2, 0.2), ["actual", "spare"],
           [[x, y, -0.1] for x in (-0.05, 0.05) for y in (-0.05, 0.05)])
    for oid in ("ground", "actual", "weighted"):
        mass(oid, 1)


def r7_mass_independent_furniture(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    for oid, x in (("weighted", -0.5), ("implicit", 0.5)):
        mini_box(man, oid, (x, 0, 0.1), (0.2, 0.2, 0.2),
                 support={"mode": "grounded", "on": ["ground"],
                          "points": [[dx, y, -0.1] for dx in (-0.08, 0.08) for y in (-0.08, 0.08)]},
                 contacts=[contact(oid, "ground")])
    mass("weighted", 1)


def r7_support_disconnected_shim(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground(size=(1, 1, 0.2))
    mini_multibox(man, "shim", [((-0.01, 0, 0.00015), (0.002, 0.002, 0.0003)),
                                ((0.01, 0, 0.00015), (0.002, 0.002, 0.0003))],
                  support={"mode": "grounded", "on": ["ground"],
                           "points": [[x, y, -0.00015] for x in (-0.011, 0.009) for y in (-0.001, 0.001)]},
                  contacts=[contact("shim", "ground")])
    mini_box(man, "crate", (0, 0, 0.0053), (0.04, 0.01, 0.01),
             support={"mode": "grounded", "on": ["shim"],
                      "points": [[x, y, -0.005] for x in (-0.011, 0.009) for y in (-0.001, 0.001)]},
             contacts=[contact("crate", "shim")])


def peg_mesh(man):
    obj = mini_box(man, "peg", (0, 0, 0.0005), (0.002, 0.002, 0.001),
                   support={"mode": "grounded", "on": ["ground"],
                            "points": [[x, y, -0.0005] for x in (-0.001, 0.001) for y in (-0.001, 0.001)]},
                   contacts=[contact("peg", "ground")])
    bm = bmesh.new(); bm.from_mesh(obj.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(obj.data); bm.free()
    return obj


def r7_support_fine_peg(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground(size=(1, 1, 0.2))
    peg_mesh(man)
    bm = bmesh.new(); bm.from_mesh(ob("peg").data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(ob("peg").data); bm.free()
    mini_box(man, "crate", (0, 0, 0.006), (0.01, 0.01, 0.01),
             support={"mode": "grounded", "on": ["peg"],
                      "points": [[x, y, -0.005] for x in (-0.001, 0.001) for y in (-0.001, 0.001)]},
             contacts=[contact("crate", "peg")])


def joined_stool(man, seat_bottom, short=False):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    mini_box(man, "stool", (0, 0, seat_bottom + 0.02), (0.5, 0.5, 0.04),
             support={"mode": "feet", "on": ["ground"]}, contacts=[contact("stool", "ground")])
    for ix, x in enumerate((-0.15, 0.15)):
        for iy, y in enumerate((-0.15, 0.15)):
            bottom = 0.25 if short and ix == 0 and iy == 0 else 0.0
            name = f"leg_{ix}_{iy}"
            mini_box(man, name, (x, y, (bottom + seat_bottom) / 2), (0.05, 0.05, seat_bottom - bottom))
            apply_boolean(man, "stool", name, "UNION")


def r7_feet_joined_stool(man):
    joined_stool(man, 0.2)


def r7_feet_joined_high_seat(man):
    joined_stool(man, 0.6)


def r7_feet_joined_short_leg(man):
    joined_stool(man, 0.46, True)


def r7_size_rectangular_panel(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    panel = mini_box(man, "panel", (0, 0, 0.0255), (1.0, 1.01, 0.051),
                     support={"mode": "grounded", "on": ["ground"],
                              "points": [[x, y, -0.0255] for x in (-0.45, 0.45) for y in (-0.45, 0.45)]},
                     contacts=[contact("panel", "ground")])
    manifest_entry(man, "panel")["nominal_size_m"] = [1.01, 1.0, 0.05]


def bevelled_prism(man, name, angle_deg):
    obj = mini_box(man, name, (0, 0, 0.3), (0.4, 0.2, 0.3),
                   support={"mode": "attached", "on": ["ground"], "points": [[0, 0, -0.3]],
                            "gap_mm": [-500, 500]}, contacts=[contact(name, "ground", "shell_ok", max_depth_mm=500)])
    group = obj.vertex_groups.new(name="one_corner")
    for v in obj.data.vertices:
        if v.co.x > 0 and v.co.y > 0:
            group.add([v.index], 1.0, "REPLACE")
    mod = obj.modifiers.new("asymmetric bevel", "BEVEL"); mod.limit_method = "VGROUP"
    mod.vertex_group = group.name; mod.width = 0.04; mod.segments = 1
    bpy.context.view_layer.objects.active = obj; bpy.ops.object.modifier_apply(modifier=mod.name)
    angle = math.radians(angle_deg)
    for v in obj.data.vertices:
        x, y = v.co.x, v.co.y
        v.co.x, v.co.y = math.cos(angle) * x - math.sin(angle) * y, math.sin(angle) * x + math.cos(angle) * y
    entry = manifest_entry(man, name); entry["nominal_size_m"] = [0.4, 0.2, 0.3]; entry["upright"] = False


def r7_size_signed_frames(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    bevelled_prism(man, "positive_frame", 30)
    bevelled_prism(man, "negative_frame", -30)
    ob("negative_frame").location.x = 1.0


def r7_size_degenerate_then_valid(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    obj = mini_box(man, "a_degenerate", (0, 0, 0), (0.4, 0.2, 0),
                   support={"mode": "grounded", "on": ["ground"], "points": [[0, 0, 0]]},
                   contacts=[contact("a_degenerate", "ground")])
    entry = manifest_entry(man, "a_degenerate"); entry["nominal_size_m"] = [0.4, 0.2, 0.3]; entry["upright"] = False
    valid = mini_box(man, "b_valid", (1, 0, 0.15), (0.4, 0.2, 0.3),
                     support={"mode": "grounded", "on": ["ground"],
                              "points": [[x + 1, y, -0.15] for x in (-0.15, 0.15) for y in (-0.05, 0.05)]},
                     contacts=[contact("b_valid", "ground")])
    manifest_entry(man, "b_valid")["nominal_size_m"] = [0.4, 0.2, 0.3]


def r7_walk_layered_floor(man):
    global MAN
    MAN = man
    mini_walk_scene(man)
    for v in ob("ground").data.vertices:
        v.co.z -= 0.02
    mini_box(man, "finished_floor", (0, 0, -0.01), (4, 4, 0.02),
             support={"mode": "grounded", "on": ["ground"],
                      "points": [[x, y, -0.01] for x in (-1, 1) for y in (-1, 1)]},
             contacts=[contact("finished_floor", "ground")])
    man["walkable"]["areas"][0]["floor_z_m"] = [0, 0]
    man["walkable"]["destinations"] = [{"id": "beyond", "position_m": [0.5, 0, 0], "radius_m": 0.05}]


def r7_walk_route_headroom(man):
    global MAN
    MAN = man
    mini_walk_scene(man)
    man["profiles"][0].update(height_m=1.25, radius_m=0.20)
    man["walkable"]["areas"][0].update(polygon_m=[[-1, -1], [1, -1], [1, 1], [-1, 1]], floor_z_m=[0, 0])
    man["walkable"]["destinations"] = [{"id": "beyond", "position_m": [0.5, 0, 0], "radius_m": 0.05}]
    standing_box(man, "spur_step", (0, 0.8, 0.075), (0.2, 0.2, 0.15))
    beam = mini_box(man, "route_beam", (0, 0, 1.45), (0.04, 0.4, 0.1))
    entry = manifest_entry(man, "route_beam"); entry["role"] = "collision"; entry["support"] = None


def r7_walk_tilted_nonzero(man):
    global MAN
    MAN = man
    ground_obj = mini_walk_scene(man)
    for v in ground_obj.data.vertices:
        v.co.z += 0.2
    ground_obj.data.update()
    man["walkable"]["areas"][0]["floor_z_m"] = [0.2, 0.2]
    man["walkable"]["destinations"] = [{"id": "tilted_end", "position_m": [0, 0.5, 0.2], "radius_m": 0.05}]
    ground_obj.rotation_euler.x = math.radians(30)
    bpy.context.view_layer.update()
    ob("PORTAL").location = ground_obj.matrix_world @ Vector((-0.5, 0, 0.2))


def r7_proxy_render_none(man):
    global MAN
    MAN = man
    mini_walk_scene(man)
    man["walkable"]["destinations"] = [{"id": "behind_proxy", "position_m": [0.5, 0, 0], "radius_m": 0.05}]
    mini_box(man, "owner", (-1, 0, 0.1), (0.1, 0.1, 0.2),
             support={"mode": "grounded", "on": ["ground"], "points": [[0, 0, -0.1]]},
             contacts=[contact("owner", "ground")])
    proxy = mini_box(man, "render_proxy", (0.25, 0, 1), (0.1, 2, 2))
    entry = manifest_entry(man, "render_proxy"); entry["collider"] = "none"
    entry["support"] = {"mode": "grounded", "on": ["ground"],
                        "points": [[x, y, -1] for x in (-0.05, 0.05) for y in (-1, 1)]}
    entry["contacts"] = [contact("render_proxy", "ground", "flush_ok")]
    manifest_entry(man, "owner")["collider"] = "render_proxy"


def r7_proxy_tagged_empty(man):
    global MAN
    MAN = man
    mini_walk_scene(man)
    obj = bpy.data.objects.new("tagged_empty", None); obj["aw_id"] = "tagged_empty"
    bpy.context.scene.collection.objects.link(obj)
    mini_entry(man, "tagged_empty", cls="ground")


def r7_manifest_missing_door_id(man):
    man["doors"][0].pop("id")


def r7_manifest_missing_window_id(man):
    man["windows"][0].pop("id")


def r7_manifest_through_width(man):
    global MAN
    MAN = man
    mini_door_scene(man)
    man["doors"][0]["axes"]["through"] = list(man["doors"][0]["axes"]["width"])


def r7_manifest_empty_door_profiles(man):
    global MAN
    MAN = man
    mini_door_scene(man)
    man["doors"][0]["profiles"] = []


def r7_manifest_empty_destination_profiles(man):
    global MAN
    MAN = man
    mini_walk_scene(man)
    man["walkable"]["destinations"] = [
        {"id": "invalid", "position_m": [0.2, 0, 0], "radius_m": 0.05, "profiles": []},
        {"id": "valid", "position_m": [0.5, 0, 0], "radius_m": 0.05}]


def r7_shell_crossing_outward(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    mini_multibox(man, "crossing", [((0, 0, 0.5), (1, 1, 1)), ((0.5, 0, 0.5), (1, 1, 1))],
                  support={"mode": "grounded", "on": ["ground"],
                           "points": [[x, y, -0.5] for x in (-0.5, 0.5, 1.0) for y in (-0.5, 0.5)]},
                  contacts=[contact("crossing", "ground")])


def r7_shell_casing(man):
    global MAN
    MAN = man
    shell_scene(man, with_insert=True)


def r7_shell_offcentre_insert(man):
    global MAN
    MAN = man
    shell_scene(man, with_insert=True)
    bm = bmesh.new(); bm.from_mesh(ob("shells").data)
    for vertex in bm.verts:
        if max(abs(vertex.co.x), abs(vertex.co.y), abs(vertex.co.z)) <= 0.100001:
            vertex.co.x += 0.4
    bm.to_mesh(ob("shells").data); bm.free()
    manifest_entry(man, "shells")["support"]["points"] = [[x, y, -0.5] for x in (-0.004, 0.004) for y in (-0.5, 0.5)]


def r7_shell_cavity_crosses(man):
    global MAN
    MAN = man
    shell_scene(man)
    bm = bmesh.new(); bm.from_mesh(ob("shells").data)
    for vertex in bm.verts:
        if max(abs(vertex.co.x), abs(vertex.co.y), abs(vertex.co.z)) <= 0.250001:
            vertex.co.x += 0.4
    bm.to_mesh(ob("shells").data); bm.free()


def r7_shell_signed_cancel(man):
    global MAN
    MAN = man
    mini_reset(man)
    ground()
    obj = mini_box(man, "cancel", (0, 0, 0.5), (1, 1, 1),
                   support={"mode": "grounded", "on": ["ground"],
                            "points": [[x, y, -0.5] for x in (-0.5, 0.5) for y in (-0.5, 0.5)]},
                   contacts=[contact("cancel", "ground")])
    bm = bmesh.new(); bm.from_mesh(obj.data)
    before = set(bm.faces)
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.reverse_faces(bm, faces=list(set(bm.faces) - before))
    bm.to_mesh(obj.data); bm.free()


CASES = [
    dict(name="r7_shell_crossing_outward", apply=r7_shell_crossing_outward,
         planted="two crossing outward boxes are one solid with the common volume counted once",
         expect=[dict(check="mesh.validity", objects=["crossing"], key="solid_volume_m3", value=1.5, tol=1e-5,
                      count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_shell_casing", apply=r7_shell_casing,
         planted="outer cube, cavity and central insert compose to .792 m³",
         expect=[dict(check="mesh.validity", objects=["shells"], key="solid_volume_m3", value=0.792, tol=1e-5,
                      count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_shell_offcentre_insert", apply=r7_shell_offcentre_insert,
         planted="an off-centre insert shifts the exact solid centre of mass outside a narrow base",
         expect=[dict(check="support.stability", objects=["shells"], value=-1.0505, tol=0.1, count=1)], allow=[]),
    dict(name="r7_shell_cavity_crosses", apply=r7_shell_cavity_crosses,
         planted="a cavity crossing its outer wall gives a mesh finding but a measurable clipped solid",
         expect=[dict(check="mesh.validity", objects=["shells"], count=1),
                 dict(check="mesh.validity", objects=["shells"], key="solid_volume_m3", value=0.928, tol=1e-5, count=1)], allow=[]),
    dict(name="r7_shell_signed_cancel", apply=r7_shell_signed_cancel,
         planted="equal outward and inward shells cancel to an empty solid",
         expect=[dict(check="mesh.validity", objects=["cancel"], count=1),
                 dict(check="mesh.solid", objects=["cancel"], value=None, count=1)], allow=[]),
    dict(name="r7_support_point_count", apply=r7_support_point_count,
         planted="three supports with 2, 8 and 2 contact points under a centred load",
         expect=[dict(check="support.stability", objects=["deck"], key="support_split",
                      value=[1/3, 1/3, 1/3], tol=1e-6, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_support_close_bearings", apply=r7_support_close_bearings,
         planted="bearings at x=0, 0.05 and 5 m under a resultant at 0.01 m",
         expect=[dict(check="support.stability", objects=["deck"], key="support_split",
                      value=[0.0, 0.8, 0.2], tol=5e-6, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_support_patch_positions", apply=r7_support_patch_positions,
         planted="two broad patches split evenly; reactions act at their patch centres, not arbitrary vertices",
         expect=[dict(check="support.stability", objects=["deck"], key="support_split",
                      value=[0.5, 0.5], tol=1e-6, count=1, status="pass"),
                 dict(check="support.stability", objects=["left"], value=20.0, tol=0.5, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_support_patch_positions_fine", apply=r7_support_patch_positions_fine,
         planted="the same patches remeshed with more contact points preserve shares and the pedestal margin",
         expect=[dict(check="support.stability", objects=["deck"], key="support_split",
                      value=[0.5, 0.5], tol=1e-6, count=1, status="pass"),
                 dict(check="support.stability", objects=["left"], value=20.0, tol=0.5, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_load_tray_chain", apply=r7_load_tray_chain,
         planted="an unbalanced tray makes the post and plinth below unknown while independent furniture is judged",
         expect=[dict(check="support.stability", objects=["tray"], value=-88.0, tol=0.5, count=1),
                 dict(check="support.stability", objects=["post"], value=None, count=1),
                 dict(check="support.stability", objects=["plinth"], value=None, count=1),
                 dict(check="support.stability", objects=["independent_table"], count=1, status="pass")], allow=[]),
    dict(name="r7_load_embedded_planter", apply=r7_load_embedded_planter,
         planted="a heavy embedded post transmits its force and moment to an overhanging planter",
         expect=[dict(check="support.stability", objects=["planter"], value=-263.333, tol=0.5, count=1)], allow=[]),
    dict(name="r7_load_sign_hooks", apply=r7_load_sign_hooks,
         planted="a 10 kg sign centred at x=.9 between hooks at 0 and 1 sends 1 kg and 9 kg",
         expect=[dict(check="support.stability", objects=["sign"], key="support_split",
                      value=[0.1, 0.9], tol=1e-6, count=1, status="pass"),
                 dict(check="support.stability", objects=["right_rack"], count=1)], allow=[]),
    dict(name="r7_load_distant_hook", apply=r7_load_distant_hook,
         planted="a hook 20 mm from its rack fails and transfers no load",
         expect=[dict(check="support.attach", objects=["sign"], value=20.0, tol=0.5, count=2),
                 dict(check="support.stability", objects=["sign"], value=None, count=1),
                 dict(check="support.stability", objects=["left_rack"], key="resultant_mass_kg",
                      value=1.0, tol=1e-6, count=1, status="pass"),
                 dict(check="support.stability", objects=["right_rack"], key="resultant_mass_kg",
                      value=1.0, tol=1e-6, count=1, status="pass")], allow=[]),
    dict(name="r7_load_hanger_without_host", apply=r7_load_hanger_without_host,
         planted="a hanger with no host cannot invent a reaction",
         expect=[dict(check="support.attach", objects=["hanger"], value=None, count=1),
                 dict(check="support.stability", objects=["hanger"], value=None, count=1)], allow=[]),
    dict(name="r7_load_attachment_cycle", apply=r7_load_attachment_cycle,
         planted="an attachment-only cycle is detected in the measured support graph",
         expect=[dict(check="support.stability", objects=["a", "b"], key="reason",
                      value="support_cycle", count=2)], allow=[]),
    dict(name="r7_load_clean_fixture", apply=r7_load_clean_fixture,
         planted="the clean roof transmits its weight once and the clean door transmits its cantilever moment",
         expect=[dict(check="support.stability", objects=["roof"], key="load_conservation_error",
                      value=0.0, tol=1e-8, count=1, status="pass"),
                 dict(check="support.stability", objects=["door_leaf"], count=1, status="pass"),
                 dict(check="support.stability", objects=["door_frame"], key="leaf_moment_mm",
                      value=467.0, tol=0.5, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_load_shelf_heavy", apply=r7_load_shelf_heavy,
         planted="a heavy shelf fixed to a freestanding cabinet tips it",
         expect=[dict(check="support.stability", objects=["cabinet"], value=-172.727, tol=0.5, count=1)], allow=[]),
    dict(name="r7_load_shelf_light", apply=r7_load_shelf_light,
         planted="a light shelf on the same fixing leaves the cabinet standing",
         expect=[dict(check="support.stability", objects=["cabinet"], value=72.727, tol=0.5,
                      count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_mass_spare_host", apply=r7_mass_spare_host,
         planted="an allowed but unused support does not join the measured mass stack",
         expect=[dict(check="support.stability", objects=["actual"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_mass_independent_furniture", apply=r7_mass_independent_furniture,
         planted="independent weighted and unweighted furniture on one fixed ground do not share a mass stack",
         expect=[dict(check="support.stability", objects=["implicit", "weighted"], count=2, status="pass")], allow=[], exit=0),
    dict(name="r7_support_disconnected_shim", apply=r7_support_disconnected_shim,
         planted="two disconnected 2 x 2 x .3 mm closed pads in one named host both bear",
         expect=[dict(check="support.contact", objects=["crate"], value=0.0, tol=0.5, count=4, status="pass")], allow=[], exit=0),
    dict(name="r7_support_fine_peg", apply=r7_support_fine_peg,
         planted="a named peg bears although each top triangle is below 1 mm²",
         expect=[dict(check="support.contact", objects=["crate"], value=0.0, tol=0.5, count=4, status="pass")], allow=[], exit=0),
    dict(name="r7_feet_joined_stool", apply=r7_feet_joined_stool,
         planted="a one-solid stool whose seat underside is 200 mm high uses its four real soles",
         expect=[dict(check="support.contact", objects=["stool"], value=0.0, tol=0.5, count=16, status="pass")], allow=[], exit=0),
    dict(name="r7_feet_joined_high_seat", apply=r7_feet_joined_high_seat,
         planted="a one-solid stool still derives its soles when the seat is above probe reach",
         expect=[dict(check="support.contact", objects=["stool"], value=0.0, tol=0.5, count=16, status="pass")], allow=[], exit=0),
    dict(name="r7_feet_joined_short_leg", apply=r7_feet_joined_short_leg,
         planted="a one-solid table retains a leg that is 250 mm short",
         expect=[dict(check="support.contact", objects=["stool"], value=None, count=4),
                 dict(check="support.contact", objects=["stool"], value=0.0, tol=0.5, count=12, status="pass")], allow=[]),
    dict(name="r7_size_rectangular_panel", apply=r7_size_rectangular_panel,
         planted="a 1.000 x 1.010 x .051 m panel passes only with the correct plan-side assignment",
         expect=[dict(check="size.nominal", objects=["panel"], value=1.02, tol=0.0001, count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_size_signed_frames", apply=r7_size_signed_frames,
         planted="asymmetric bevelled prisms at +30 and -30 degrees need distinct signed orientation keys",
         expect=[dict(check="size.nominal", objects=["negative_frame", "positive_frame"], key="measured_m",
                      value=[0.4, 0.2, 0.3], tol=0.0005, count=2, status="pass")], allow=[], exit=0),
    dict(name="r7_size_degenerate_then_valid", apply=r7_size_degenerate_then_valid,
         planted="a degenerate sized object gets its own finding and a later valid object is still measured",
         expect=[dict(check="mesh.validity", objects=["a_degenerate"], count=1),
                 dict(check="size.nominal", objects=["a_degenerate"], value=None, count=1),
                 dict(check="size.nominal", objects=["b_valid"], count=1, status="pass")], allow=[]),
    dict(name="r7_walk_layered_floor", apply=r7_walk_layered_floor,
         planted="a 20 mm finished floor on a subfloor remains the highest valid standing surface",
         expect=[dict(check="walk.reach", objects=["beyond"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_walk_route_headroom", apply=r7_walk_route_headroom,
         planted="a dead-end 150 mm spur does not change the flat route's 1.40 m available headroom",
         expect=[dict(check="walk.reach", objects=["beyond"], key="headroom_available_m", value=1.40, tol=0.0005,
                      count=1, status="pass"),
                 dict(check="walk.reach", objects=["beyond"], key="headroom_needed_m", value=1.30, tol=0.0005,
                      count=1, status="pass"),
                 dict(check="walk.reach", objects=["beyond"], key="headroom_spare_m", value=0.10, tol=0.0005,
                      count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_walk_tilted_nonzero", apply=r7_walk_tilted_nonzero,
         planted="a 30-degree frame with local floor z=.20 transforms every polygon point at that height",
         expect=[dict(check="walk.portal", objects=["PORTAL"], key="portal_floor_z", value=0.23094, tol=0.0005,
                      count=1, status="pass"),
                 dict(check="walk.reach", objects=["tilted_end"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_proxy_render_none", apply=r7_proxy_render_none,
         planted="a render-role proxy with collider none still blocks because its owner names it",
         expect=[dict(check="walk.reach", objects=["behind_proxy"], count=1)], allow=[]),
    dict(name="r7_proxy_tagged_empty", apply=r7_proxy_tagged_empty,
         planted="a tagged Empty used as a manifest prop fails the same mesh type check as a proxy",
         expect=[dict(check="manifest.valid", objects=["tagged_empty"], count=1)], allow=[]),
    dict(name="r7_manifest_missing_door_id", apply=r7_manifest_missing_door_id,
         planted="a missing door id is isolated and the valid window is still measured",
         expect=[dict(check="manifest.valid", count=1),
                 dict(check="window.fit", objects=["window_frame"], count=1, status="pass")], allow=[]),
    dict(name="r7_manifest_missing_window_id", apply=r7_manifest_missing_window_id,
         planted="a missing window id is isolated and the valid door hinge is still measured",
         expect=[dict(check="manifest.valid", count=1),
                 dict(check="door.hinge", objects=["HINGE_front_door"], count=1, status="pass")], allow=[]),
    dict(name="r7_manifest_through_width", apply=r7_manifest_through_width,
         planted="a through axis equal to width is malformed instead of silently replaced",
         expect=[dict(check="manifest.valid", count=1)], allow=[]),
    dict(name="r7_manifest_empty_door_profiles", apply=r7_manifest_empty_door_profiles,
         planted="profiles [] on a door is a manifest finding",
         expect=[dict(check="manifest.valid", count=1)], allow=[]),
    dict(name="r7_manifest_empty_destination_profiles", apply=r7_manifest_empty_destination_profiles,
         planted="profiles [] on a destination fails but the following valid destination still runs",
         expect=[dict(check="manifest.valid", count=1),
                 dict(check="walk.reach", objects=["valid"], count=1, status="pass")], allow=[]),
]
