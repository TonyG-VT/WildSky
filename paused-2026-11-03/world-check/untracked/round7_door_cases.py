"""Round-seven door, reveal, passage and budget regressions."""
import math

import bmesh
import bpy
from mathutils import Vector


def configure(helpers):
    globals().update({name: helpers[name] for name in (
        "ob", "move_vertices", "mini_reset", "mini_entry", "mini_mesh", "mini_box", "mini_multibox",
        "mini_door_scene", "manifest_entry", "prism_part", "prism_object", "add_box", "apply_boolean",
        "arc_point", "recess_scene", "hinge_test_frame", "door_between_poses", "door_large_surface",
        "door_integral_sill", "MM")})


def contact(oid, host, kind="flush_ok", **extra):
    return {"with": host, "kind": kind, "reason": extra.pop("reason", "round-seven door contact"), **extra}


def replace_box_triangles(obj, opposite=False):
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for face in list(bm.faces):
        if len(face.verts) != 4:
            continue
        v = list(face.verts)
        triangles = [(v[0], v[1], v[3]), (v[1], v[2], v[3])] if opposite else \
                    [(v[0], v[1], v[2]), (v[0], v[2], v[3])]
        for triangle in triangles:
            bm.faces.new(triangle)
        bmesh.ops.delete(bm, geom=[face], context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(obj.data); bm.free()


def r7_reveal_opposite_49(man):
    mini_door_scene(man, reveal=0.0049)
    replace_box_triangles(ob("door_leaf"), False)
    replace_box_triangles(ob("door_frame"), True)


def r7_reveal_opposite_50(man):
    mini_door_scene(man, reveal=0.005)
    replace_box_triangles(ob("door_leaf"), False)
    replace_box_triangles(ob("door_frame"), True)


def dented_frame(man, mouth, depth):
    mini_door_scene(man, reveal=0.0049)
    bm = bmesh.new()
    width, height, thick, frame_t = 0.94, 2.0, 0.10, 0.10
    prism_part(bm, [(-width/2-frame_t, 0), (-width/2, 0),
                    (-width/2, height-0.0001), (-width/2-frame_t, height-0.0001)], -thick/2, thick/2)
    prism_part(bm, [(width/2, 0), (width/2+frame_t, 0), (width/2+frame_t, height-0.0001),
                    (width/2, height-0.0001), (width/2, 0.75+mouth),
                    (width/2+depth, 0.75+mouth), (width/2+depth, 0.75-mouth),
                    (width/2, 0.75-mouth)], -thick/2, thick/2)
    prism_part(bm, [(-width/2-frame_t, height), (width/2+frame_t, height),
                    (width/2+frame_t, height+frame_t), (-width/2-frame_t, height+frame_t)], -thick/2, thick/2)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(ob("door_frame").data); bm.free()


def r7_reveal_wide_dent(man):
    dented_frame(man, 0.005, 0.0003)


def r7_reveal_narrow_dent(man):
    dented_frame(man, 0.00075, 0.0003)


def r7_reveal_noisy_frame(man):
    mini_door_scene(man, reveal=0.004)
    frame = ob("door_frame")
    for v in frame.data.vertices:
        if abs(abs(v.co.x) - 0.47) < 1e-7:
            v.co.x += (0.0005 if v.co.z > 1.0 else -0.0005) * (1 if v.co.x > 0 else -1)
    frame.data.update()


def r7_swing_jamb_cap(man):
    info = mini_door_scene(man)
    door = man["doors"][0]; door["angle_limits_deg"] = [45, 50]; door["reveal_mm"]["hinge"] = [2, 55]
    p0 = Vector(info["hinge"])
    cap = mini_box(man, "jamb_cap", p0 + Vector((0, 0, 0.6)), (0.12, 0.12, 0.10),
                   support={"mode": "grounded", "on": ["ground"], "points": [[x, y, -0.65]
                            for x in (-0.06, 0.06) for y in (-0.06, 0.06)]},
                   contacts=[contact("jamb_cap", "ground", "trim_overlap_ok", max_depth_mm=1000),
                             contact("jamb_cap", "door_leaf", "hinge_ok", max_depth_mm=1)])
    p = arc_point(info, 47.5, 0.6)
    knuckle = mini_box(man, "knuckle_tool", p, (0.004, 0.004, 0.01))
    apply_boolean(man, "door_leaf", "knuckle_tool", "UNION")


def r7_swing_cam(man):
    info = mini_door_scene(man)
    p = arc_point(info, 47.5, 0.6)
    cam = mini_box(man, "cam", p, (0.025, 0.012, 0.1),
                   support={"mode": "grounded", "on": ["ground"], "points": [[x, y, -0.6]
                            for x in (-0.0125, 0.0125) for y in (-0.006, 0.006)]},
                   contacts=[contact("cam", "ground", "trim_overlap_ok", max_depth_mm=1000),
                             contact("cam", "door_leaf", "hinge_ok", max_depth_mm=1)])
    cam.rotation_euler.z = math.radians(47.5)


def r7_swing_shallow_corners(man):
    mini_door_scene(man)
    leaf = ob("door_leaf")
    coords = [leaf.matrix_world @ v.co for v in leaf.data.vertices]
    lo = [min(v[k] for v in coords) for k in range(3)]; hi = [max(v[k] for v in coords) for k in range(3)]
    centre = [(lo[k]+hi[k])/2 for k in range(3)]
    size = [hi[0]-lo[0]+0.001, hi[1]-lo[1]+0.010, hi[2]-lo[2]+0.010]
    obj = mini_box(man, "thick_stop", centre, size)
    entry = manifest_entry(man, "thick_stop"); entry["role"] = "collision"; entry["support"] = None


def swing_limit(man, limit):
    info = mini_door_scene(man)
    man["doors"][0]["angle_limits_deg"] = [0, 0]
    p = Vector((info["leaf_right"] - 0.02, info["leaf_y"], 0.6))
    obj = mini_box(man, "declared_stop", p, (0.04, 0.04, 0.1))
    entry = manifest_entry(man, "declared_stop"); entry["role"] = "collision"; entry["support"] = None
    entry["contacts"] = [contact("declared_stop", "door_leaf", "door_rebate_ok", max_depth_mm=limit)]


def r7_swing_limit_zero(man):
    swing_limit(man, 0)


def r7_swing_limit_five(man):
    swing_limit(man, 5)


def r7_swing_clean_proof(man):
    mini_door_scene(man)


def r7_static_hinge_two_zones(man):
    info = mini_door_scene(man)
    p0 = Vector(info["hinge"])
    near = mini_box(man, "near_hinge", p0 + Vector((0.01, -0.01, 0.6)), (0.04, 0.04, 0.1))
    entry = manifest_entry(man, "near_hinge"); entry["role"] = "collision"; entry["support"] = None
    entry["contacts"] = [contact("near_hinge", "door_leaf", "hinge_ok", max_depth_mm=20)]
    away = mini_box(man, "away_hinge", (info["leaf_right"] - 0.01, info["leaf_y"], 0.6), (0.04, 0.04, 0.1))
    entry = manifest_entry(man, "away_hinge"); entry["role"] = "collision"; entry["support"] = None
    entry["contacts"] = [contact("away_hinge", "door_leaf", "hinge_ok", max_depth_mm=20)]


def cut_ground(man, name, centre, size):
    mini_box(man, name, centre, size)
    apply_boolean(man, "ground", name, "DIFFERENCE")


def r7_floor_middle_slot(man):
    mini_door_scene(man)
    cut_ground(man, "slot_tool", (0, 0, 0), (0.02, 2.0, 0.4))


def r7_floor_planks(man):
    mini_door_scene(man)
    for k, x in enumerate((-0.3, 0.0, 0.3)):
        cut_ground(man, f"plank_gap_{k}", (x, 0, 0), (0.015, 2.0, 0.4))


def r7_floor_ramp(man):
    mini_door_scene(man)
    verts = [(-0.6, -1.2, -0.12), (0.6, -1.2, -0.12), (-0.6, 0, 0), (0.6, 0, 0),
             (-0.6, -1.2, -0.2), (0.6, -1.2, -0.2), (-0.6, 0, -0.2), (0.6, 0, -0.2)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mini_mesh(man, "ramp", verts, faces,
              support={"mode": "grounded", "on": ["ground"], "points": [[x, y, -0.2]
                       for x in (-0.6, 0.6) for y in (-1.2, 0)]},
              contacts=[contact("ramp", "ground", "trim_overlap_ok", max_depth_mm=200)])
    bm = bmesh.new(); bm.from_mesh(ob("ramp").data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob("ramp").data); bm.free()
    man["doors"][0]["passage_path_m"] = [[0, -1, -0.1], [0, 1, 0]]


def r7_floor_two_profiles(man):
    mini_door_scene(man)
    man["profiles"].append({"id": "tall", "height_m": 1.5, "radius_m": 0.15, "radius_provisional": True})
    man["doors"][0]["profiles"] = ["child", "tall"]
    cut_ground(man, "gap_tool", (0, 0, 0), (0.5, 0.5, 0.4))


def r7_passage_five_mm(man):
    mini_door_scene(man, width=0.41)
    man["profiles"][0]["radius_m"] = 0.2
    man["doors"][0]["angle_limits_deg"] = [0, 180]


def r7_passage_inside_solid(man):
    mini_door_scene(man)
    obj = mini_box(man, "thick_collider", (0, 0, 0.9), (1.0, 3.0, 2.0))
    entry = manifest_entry(man, "thick_collider"); entry["role"] = "collision"; entry["support"] = None
    entry["contacts"] = [contact("thick_collider", "ground", "trim_overlap_ok", max_depth_mm=1000),
                         contact("thick_collider", "door_frame", "trim_overlap_ok", max_depth_mm=1000)]


def r7_passage_latch_between(man):
    mini_door_scene(man)
    man["profiles"][0].update(height_m=1.25, radius_m=0.2)
    obj = mini_box(man, "latch_tip", (0.1999, 0.0125, 0.61), (0.0002, 0.0002, 0.0002))
    entry = manifest_entry(man, "latch_tip"); entry["role"] = "collision"; entry["support"] = None


def r7_proxy_visible_latch(man):
    info = mini_door_scene(man)
    p = arc_point(info, 45, 0.6)
    latch = mini_box(man, "latch_tool", (info["leaf_right"] + 0.02, info["leaf_y"], 0.6), (0.04, 0.01, 0.02))
    apply_boolean(man, "door_leaf", "latch_tool", "UNION")
    proxy = mini_box(man, "door_leaf_COL", (0, info["leaf_y"], 1.0),
                     (info["leaf_right"] + 0.47, 0.04, 1.99))
    entry = manifest_entry(man, "door_leaf_COL"); entry["role"] = "collision"; entry["support"] = None
    entry["contacts"] = [contact("door_leaf_COL", "door_leaf", "shell_ok", max_depth_mm=1000)]
    manifest_entry(man, "door_leaf")["collider"] = "door_leaf_COL"
    wall = mini_box(man, "latch_wall", p, (0.02, 0.10, 0.2),
                    support={"mode": "grounded", "on": ["ground"], "points": [[x, y, -0.6]
                             for x in (-0.01, 0.01) for y in (-0.05, 0.05)]},
                    contacts=[contact("latch_wall", "ground", "trim_overlap_ok", max_depth_mm=1000)])
    wall.rotation_euler.z = math.radians(45)


def r7_proxy_scrapes_jamb(man):
    info = mini_door_scene(man)
    p0 = Vector(info["hinge"])
    lug = mini_box(man, "lug_tool", p0 + Vector((0.06, -0.02, 0.6)), (0.01, 0.02, 0.02))
    apply_boolean(man, "door_leaf", "lug_tool", "UNION")
    point = arc_point(info, 47.5, 0.6)
    frame_lug = mini_box(man, "frame_lug_tool", point, (0.02, 0.04, 0.1))
    frame_lug.rotation_euler.z = math.radians(47.5)
    apply_boolean(man, "door_frame", "frame_lug_tool", "UNION")


def r7_budget_deadline(man):
    mini_door_scene(man)


def r7_budget_depth(man):
    mini_door_scene(man)
    p = Vector((0.465, 0.02, 0.6))
    obj = mini_box(man, "depth_stop", p, (0.1, 0.2, 0.2))
    entry = manifest_entry(man, "depth_stop"); entry["role"] = "collision"; entry["support"] = None


def r7_budget_reveal(man):
    recess_scene(man)


def r7_manifest_full_turn(man):
    mini_door_scene(man)
    man["doors"][0]["angle_limits_deg"] = [0, 361]


def r7_hinge_two_endpoints(man):
    mini_reset(man)
    mini_box(man, "ground", (0, 0, -0.1), (4, 4, 0.2), cls="ground")
    leaf = mini_box(man, "door_leaf", (0.5, 0, 1), (0.5, 0.04, 2),
                    support={"mode": "attached", "on": ["hinge_frame"], "points": [[-0.5, 0.02, -0.8]]})
    verts = [(0.000999997, -0.005, 0), (0.001000013, -0.005, 2),
             (0.001010013, -0.005, 2), (0.001009997, -0.005, 0),
             (0.000999997, 0.005, 0), (0.001000013, 0.005, 2),
             (0.001010013, 0.005, 2), (0.001009997, 0.005, 0)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mini_mesh(man, "hinge_frame", verts, faces)
    bm = bmesh.new(); bm.from_mesh(ob("hinge_frame").data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob("hinge_frame").data); bm.free()
    hinge_test_frame(man)
    man["profiles"] = [{"id": "child", "height_m": 1.25, "radius_m": 0.2, "radius_provisional": True}]
    hinge = bpy.data.objects.new("HINGE_door", None); hinge["aw_id"] = "HINGE_door"
    bpy.context.scene.collection.objects.link(hinge)
    man["doors"] = [{"id": "test", "leaf": "door_leaf", "hinge": "HINGE_door", "frame": ["hinge_frame"],
                     "lining": "hinge_frame", "floor": "ground",
                     "axes": {"width": [1, 0, 0], "up": [0, 0, 1], "through": [0, 1, 0]},
                     "reveal_mm": {"hinge": [0, 5], "latch": [0, 500], "head": [0, 500], "floor": [0, 500]},
                     "angle_limits_deg": [0, 0], "swing_axis": [0, 0, 1], "hinge_span_m": [0, 2],
                     "jamb_depth_m": [-1, 1], "profiles": ["child"]}]


CASES = [
    dict(name="r7_reveal_opposite_49", apply=r7_reveal_opposite_49,
         planted="constant 4.9 mm reveal with opposite rectangle diagonals",
         expect=[dict(check="door.fit", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_reveal_opposite_50", apply=r7_reveal_opposite_50,
         planted="constant 5.000 mm reveal at the exact limit with opposite diagonals",
         expect=[dict(check="door.fit", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_reveal_wide_dent", apply=r7_reveal_wide_dent,
         planted="a .3 mm dent with a 10 mm flat mouth gives a 5.2 mm reveal opposite a large leaf triangle",
         expect=[dict(check="door.fit", objects=["door_leaf"], key="latch_reveal_max_mm", value=5.2, tol=0.05, count=1)], allow=[]),
    dict(name="r7_reveal_narrow_dent", apply=r7_reveal_narrow_dent,
         planted="a 1.5 mm dent mouth is bounded by its lips below 5 mm",
         expect=[dict(check="door.fit", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_reveal_noisy_frame", apply=r7_reveal_noisy_frame,
         planted="+/-0.5 mm jamb noise around a 4 mm reveal resolves within budget",
         expect=[dict(check="door.fit", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_swing_jamb_cap", apply=r7_swing_jamb_cap,
         planted="a 120 mm cap whose vertices are outside the 50 mm hinge zone still intersects the zone",
         expect=[dict(check="door.swing", objects=["door_leaf"], with_=["jamb_cap"], count=1)], allow=[]),
    dict(name="r7_swing_cam", apply=r7_swing_cam,
         planted="a cam is legal at sampled angles and over its declaration between them",
         expect=[dict(check="door.swing", objects=["door_leaf"], with_=["cam"], count=1)], allow=[]),
    dict(name="r7_swing_shallow_corners", apply=r7_swing_shallow_corners,
         planted="a contained thin leaf has shallow vertices but a 5 mm mid-face penetration",
         expect=[dict(check="door.swing", objects=["door_leaf"], with_=["thick_stop"], value=5.0, tol=0.5, count=1)], allow=[]),
    dict(name="r7_swing_limit_zero", apply=r7_swing_limit_zero,
         planted="a swing failure under a zero-mm declaration states zero, not the default",
         expect=[dict(check="door.swing", objects=["door_leaf"], key="applied_limit_mm", value=0.0, tol=0.0, count=1)], allow=[]),
    dict(name="r7_swing_limit_five", apply=r7_swing_limit_five,
         planted="a swing failure under a five-mm declaration states five, not the default",
         expect=[dict(check="door.swing", objects=["door_leaf"], key="applied_limit_mm", value=5.0, tol=0.0, count=1)], allow=[]),
    dict(name="r7_swing_clean_proof", apply=r7_swing_clean_proof,
         planted="the clean legal hinge contact is cleared between poses by a penetration-motion proof",
         expect=[dict(check="door.swing", objects=["door_leaf"], key="contact_interval_proofs", value=1, tol=1000,
                      count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_static_hinge_two_zones", apply=r7_static_hinge_two_zones,
         planted="static hinge-zone allowance cannot hide a separate outside-zone penetration",
         expect=[dict(check="overlap.depth", objects=["door_leaf"], with_=["away_hinge"], key="away_depth_mm",
                      value=10.0, tol=0.5, count=1)], allow=[]),
    dict(name="r7_floor_middle_slot", apply=r7_floor_middle_slot,
         planted="a 20 mm slot under the capsule centre still has standing support on both sides",
         expect=[dict(check="door.passage", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_floor_planks", apply=r7_floor_planks,
         planted="15 mm gaps between planks are supported under the whole footprint",
         expect=[dict(check="door.passage", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_floor_ramp", apply=r7_floor_ramp,
         planted="the capsule stands on its ramp without colliding with the selected support surface",
         expect=[dict(check="door.passage", objects=["door_leaf"], count=1, status="pass")], allow=[], exit=0),
    dict(name="r7_floor_two_profiles", apply=r7_floor_two_profiles,
         planted="both profiles report a missing floor even after the first fails",
         expect=[dict(check="door.passage", objects=["door_leaf"], key="floor_missing", value=1, count=2),
                 dict(check="door.closed_blocks", objects=["door_leaf"], key="floor_missing", value=1, count=2)], allow=[]),
    dict(name="r7_passage_five_mm", apply=r7_passage_five_mm,
         planted="a jamb at capsule radius plus 5 mm reports a true 5 mm clearance",
         expect=[dict(check="door.passage", objects=["door_leaf"], value=5.0, tol=0.5, count=1, status="pass"),
                 dict(check="door.passage", objects=["door_leaf"], key="clearance_is_lower_bound", value=0,
                      count=1, status="pass")], allow=[], exit=0, config={"door_passage_open_deg": 180.0}),
    dict(name="r7_passage_inside_solid", apply=r7_passage_inside_solid,
         planted="a passage wholly inside a thick collider fails by intact-solid containment",
         expect=[dict(check="door.passage", objects=["door_leaf"], with_=["thick_collider"], key="inside_solid",
                      value=1, count=1)], allow=[]),
    dict(name="r7_passage_latch_between", apply=r7_passage_latch_between,
         planted="a latch tip 199.9 mm from a 200 mm capsule axis between axis and path samples",
         expect=[dict(check="door.passage", objects=["door_leaf"], with_=["latch_tip"], value=-0.1, tol=0.5, count=1)], allow=[]),
    dict(name="r7_proxy_visible_latch", apply=r7_proxy_visible_latch,
         planted="the visible leaf's 40 mm latch hits a wall although the plain proxy clears it",
         expect=[dict(check="door.swing", objects=["door_leaf"], with_=["latch_wall"], key="offending_component",
                      value="latch", count=1)], allow=[]),
    dict(name="r7_proxy_scrapes_jamb", apply=r7_proxy_scrapes_jamb,
         planted="the moving leaf scrapes its own jamb outside the hinge zone",
         expect=[dict(check="door.swing", objects=["door_leaf"], with_=["door_frame"], count=1)], allow=[]),
    dict(name="r7_budget_deadline", apply=r7_budget_deadline,
         planted="an expired door deadline fails and names the time budget",
         expect=[dict(check="door.swing", objects=["door_leaf"], key="stop_budget", value="door_swing_time_s", count=1)],
         allow=[], config={"door_swing_time_s": 0.0}),
    dict(name="r7_budget_depth", apply=r7_budget_depth,
         planted="a directional depth overrun fails and names its side and depth cap",
         expect=[dict(check="door.swing", objects=["door_leaf"], key="stop_budget",
                      value="door_max_refinement_evaluations", count=1)], allow=[], config={"door_max_refinement_evaluations": 1}),
    dict(name="r7_budget_reveal", apply=r7_budget_reveal,
         planted="an unresolved reveal is a failure naming its cutoff and both bounds",
         expect=[dict(check="door.fit", objects=["door_leaf"], key="reveal_stop_reason",
                      value="reveal_max_refinement_evaluations", count=1)], allow=[], config={"reveal_max_refinement_evaluations": 1}),
    dict(name="r7_manifest_full_turn", apply=r7_manifest_full_turn,
         planted="a door angle range over a full turn is rejected before poses are allocated",
         expect=[dict(check="manifest.valid", count=1)], allow=[]),
    dict(name="r7_hinge_two_endpoints", apply=r7_hinge_two_endpoints,
         planted="a near-parallel 2 m edge needs both endpoint radii for its true upper bound",
         expect=[dict(check="door.hinge", objects=["HINGE_door"], key="distance_upper_bound_mm",
                      value=1.000013, tol=0.00001, count=1)], allow=[]),
]
