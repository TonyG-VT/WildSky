"""M1: what the walkable bakery adds to build C, and its export. build_c.py (the M1 copy) calls finish() at its end,
inside Blender, after build_a.py and build C's Tripo parts have run.

Two frames:
  - build A's (where build_a.py and build_c.py work, Blender axes): the room's middle at the origin, the door gable
    facing +X, the ground at z = 0;
  - the M1 frame (the .glb's): the yard faces glTF +Z (Blender -Y); the pivot is the middle of the yard gate's
    1.5 m gap, on the ground, on the yard wall's outer face line, so the whole bakery lies inside the ground's pad,
    glTF x -7..7 and z -16..0 (Blender y 0..16).
TURN and MOVE take build A's frame to the M1 frame: a quarter turn (build A's +X, the door's outward side, to
Blender -Y), then the room's middle to (0.7, 10.8), which puts the middle of the door on x = 0 (in line with the
gate) and the far end of the roof 5 cm inside the pad.

What it adds (all numbers in metres, Blender axes, M1 frame):
  - the yard: cobble paving (build A's paving material) 0.03 m above the ground, from the gate line to the door
    gable and between the bakery's long walls' planes, enclosed by a low stone wall (0.30 thick, 0.80 high with a
    grey stone coping) on its front and two sides, with one gap 1.5 m wide between two gate pillars (1.0 m);
  - the trellis wing: a solid stone block in front of the door gable's north part (right of the door, seen from
    the yard), built to the motion proof's trellis spec around trellis.mount: its face wall_x (0.16) behind the
    rung axis, wall_t (2.3) deep, so its back meets the gable; on it the roof slab, roof_t (0.08) thick, its top
    level with the top rung's top (17 x 0.21064 = 3.58088 above the trellis's foot, which stands on the paving),
    its coping's front face roof_edge_x (0.045) behind the rung axis and its back roof_depth (2.4) behind the
    wall's face; the slab's top is the roof's walkable part, flat grey stone (a grey copy of build A's stone);
  - markers: trellis.mount, spot.trellis_bottom, spot.trellis_top, spot.yard_gate, spot.gearling.04,
    spot.gearling.05, roof.corner.1 to roof.corner.4; the door node (bakery.door, its origin on the hinge line);
  - collision: build A's and build_a.py's (M1) '-col' pieces renamed bakery.<name>.collision, and the new parts'
    own (the yard, the yard walls and pillars, the trellis wing, the roof part), each a closed convex node.
"""
import json
import math
import os
import re
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.dirname(HERE))          # tools/art/m1/props, for propkit
import common as C  # noqa: E402
import propkit as K  # noqa: E402

with open(K.TRELLIS_SPEC) as _f:
    SP = json.load(_f)

# build A's numbers (build_a.py; the same values)
T_WALL, IL, IW, FL, EAVE = 0.35, 8.4, 5.6, 0.15, 0.15 + 3.2
X1, Y1 = IL / 2 + T_WALL, IW / 2 + T_WALL
DOOR_Y, DOOR_W, DOOR_H = -0.7, 1.40, 2.40

TURN = Matrix.Rotation(-math.pi / 2, 4, "Z")
MOVE = Vector((0.7, 10.8, 0.0))
XFORM = Matrix.Translation(MOVE) @ TURN

YARD_TOP = 0.03                       # the paving's top above the ground (the pivot): it lies over the ground's pad
GATE_W = 1.5
WALL_T, WALL_H, COPE_T = 0.30, 0.80, 0.06
PILLAR, PILLAR_H = 0.40, 1.00
XL, XR = MOVE.x - Y1, MOVE.x + Y1     # the bakery's long walls' outer planes: the yard's sides (-2.45, 3.85)
GABLE_Y = MOVE.y - X1                 # the door gable's outer face (6.25)
WING_X0 = MOVE.x + 0.65               # the wing's left face (1.35): 0.23 m right of the door surround's edge
WING_X1 = XR                          # its right face, in the plane of the bakery's north wall (3.85)
TRELLIS_X = (WING_X0 + WING_X1) / 2   # 2.6: the trellis in the middle of the wing's face
MOUNT = Vector((TRELLIS_X, GABLE_Y - SP["wall_t"] - SP["wall_x"], YARD_TOP))    # (2.6, 3.79, 0.03)
ROOF_TOP = YARD_TOP + SP["rungs"] * SP["spacing"]                               # 3.61088
SLAB_Y0 = MOUNT.y + SP["roof_edge_x"]                                           # the coping's front face (3.835)
SLAB_Y1 = MOUNT.y + SP["wall_x"] + SP["roof_depth"]                             # its back (6.35), in the gable
SLAB_X0 = WING_X0 - (SP["wall_x"] - SP["roof_edge_x"])                          # the same 0.115 overhang on the left
WALK = dict(x0=SLAB_X0, x1=WING_X1, y0=SLAB_Y0, y1=GABLE_Y, z=ROOF_TOP)         # the walkable part's rectangle
PAD = dict(x=(-7.0, 7.0), y=(0.0, 16.0))                                        # Blender; glTF z = -y


def grey_stone():
    return C.pbr_mat("stone_top_grey", "rustic_stone_wall_02", 2.5, diff="rustic_stone_wall_02_diff_grey_1k.jpg")


def turn_build_c():
    """Turn and move everything build_a.py and build_c.py made into the M1 frame (transforms baked into the meshes,
    so every visual and collision node sits at the origin with no rotation; the door keeps its hinge as origin)."""
    rootc = bpy.data.collections["bakery_c"]
    objs = list(rootc.all_objects)
    stray = [o.name for o in bpy.data.objects if o not in set(objs)]
    assert not stray, stray
    leaf = bpy.data.objects["door_leaf"]
    R = TURN
    for o in objs:
        if o == leaf:
            continue
        if o.type == "MESH":
            if o.parent == leaf:                      # the door's collider, in the leaf's own frame
                o.data.transform(R)
                continue
            assert o.parent is None, o.name
            o.data.transform(XFORM @ o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
        elif o.type == "EMPTY":
            o.matrix_world = XFORM @ o.matrix_world
    hinge = leaf.matrix_world.translation.copy()
    assert leaf.matrix_world.to_3x3().is_identity
    leaf.data.transform(R)
    leaf.matrix_world = Matrix.Translation(XFORM @ hinge)
    scn = bpy.context.scene
    for k in ("door_point", "door_in", "oven_focus", "interior_bounds", "warm_light", "door_object", "door_open_sign",
              "door_closed_rz", "build_label"):          # build A's walk-in metadata, in its own frame
        if k in scn.keys():
            del scn[k]
    return objs


def add_yard(stone, grey, paving):
    """The paved yard, its low wall and the gate pillars. Returns the visual objects and the collision boxes
    (name, min, max)."""
    vis, cols = [], []
    pav = C.box("bakery.yard_paving", (XL, 0.0, -0.05), (XR, GABLE_Y, YARD_TOP), paving)
    vis.append(pav)
    cols.append(("bakery.yard.collision", (XL, 0.0, -0.05), (XR, GABLE_Y, YARD_TOP)))
    g0, g1 = -GATE_W / 2, GATE_W / 2
    pieces = {   # body boxes; the coping lies on each, the same footprint
        "front_left": ((XL, 0.0), (g0 - PILLAR, WALL_T)),
        "front_right": ((g1 + PILLAR, 0.0), (XR, WALL_T)),
        "left": ((XL, WALL_T), (XL + WALL_T, GABLE_Y)),
        "right": ((XR - WALL_T, WALL_T), (XR, MOUNT.y + SP["wall_x"])),
    }
    bodies, copings = [], []
    for nm, ((x0, y0), (x1, y1)) in pieces.items():
        bodies.append(C.box(f"yard_wall_{nm}", (x0, y0, 0.0), (x1, y1, WALL_H - COPE_T), stone))
        copings.append(C.box(f"yard_wall_{nm}_coping", (x0, y0, WALL_H - COPE_T), (x1, y1, WALL_H), grey))
        cols.append((f"bakery.yard_wall.{nm.replace('_', '-')}.collision", (x0, y0, 0.0), (x1, y1, WALL_H)))
    for nm, (x0, x1) in (("left", (g0 - PILLAR, g0)), ("right", (g1, g1 + PILLAR))):
        bodies.append(C.box(f"gate_pillar_{nm}", (x0, 0.0, 0.0), (x1, PILLAR, PILLAR_H - COPE_T), stone))
        copings.append(C.box(f"gate_pillar_{nm}_cap", (x0, 0.0, PILLAR_H - COPE_T), (x1, PILLAR, PILLAR_H), grey))
        cols.append((f"bakery.gate_pillar.{nm}.collision", (x0, 0.0, 0.0), (x1, PILLAR, PILLAR_H)))
    vis.append(C.join(bodies, "bakery.yard_wall"))
    vis.append(C.join(copings, "bakery.yard_wall_coping"))
    return vis, cols


def add_wing(stone, grey):
    """The trellis wing and its walkable stone top."""
    wing = C.box("bakery.trellis_wing", (WING_X0, MOUNT.y + SP["wall_x"], 0.0),
                 (WING_X1, GABLE_Y, ROOF_TOP - SP["roof_t"]), stone)
    top = C.box("bakery.roof_part", (SLAB_X0, SLAB_Y0, ROOF_TOP - SP["roof_t"]), (WING_X1, SLAB_Y1, ROOF_TOP), grey)
    cols = [("bakery.trellis_wing.collision", (WING_X0, MOUNT.y + SP["wall_x"], 0.0), (WING_X1, GABLE_Y, ROOF_TOP - SP["roof_t"])),
            ("bakery.roof_part.collision", (SLAB_X0, SLAB_Y0, ROOF_TOP - SP["roof_t"]), (WING_X1, SLAB_Y1, ROOF_TOP))]
    return [wing, top], cols


SIDE = {"-1": "left", "1": "right"}          # build A's south (-Y) is the M1 frame's -X: left, seen from the yard


def col_name(base):
    """build A's collider names, said in the M1 frame (front = the yard gable, left and right as seen from the yard)."""
    fixed = {"door_leaf": "door", "door_paving": "door_step", "door_threshold": "door_threshold", "floor": "floor",
             "wall_south": "wall.left", "wall_north": "wall.right", "wall_west": "wall.back",
             "wall_east_left": "wall.front-left", "wall_east_right": "wall.front-right",
             "wall_east_over_door": "wall.front-over-door", "gable_east": "wall.front-gable",
             "doorframe_left": "door_frame.left", "doorframe_right": "door_frame.right",
             "plinth_s": "plinth.left", "plinth_n": "plinth.right", "plinth_w": "plinth.back",
             "plinth_e1": "plinth.front-left", "plinth_e2": "plinth.front-right",
             "win_s_small_sill": "window_sill.left-small", "win_shop_sill": "window_sill.shop",
             "win_n_sill": "window_sill.right", "win_s_small_fbox": "flower_box.left",
             "display_in": "shop_display.inside", "display_out": "shop_display.outside",
             "planter_door": "planter.door", "planter_corner": "planter.corner", "pot_door": "pot.door",
             "barrel_in": "barrel", "sacks": "sacks", "peel": "peel", "counter": "counter", "oven": "oven",
             "shelves": "shelves", "table": "table", "chimney": "chimney",
             "shop_post_-1.1": "shop_post.1", "shop_post_2.4": "shop_post.2"}
    if base in fixed:
        return fixed[base]
    m = re.fullmatch(r"roof_tiles_(-?1)_(\d+)", base)
    if m:
        return "roof_tiles.%s.%02d" % (SIDE[m.group(1)], int(m.group(2)) + 1)
    m = re.fullmatch(r"roof_slab_(-?1)", base)
    if m:
        return "roof_slab." + SIDE[m.group(1)]
    m = re.fullmatch(r"ridge_(\d+)", base)
    if m:
        return "ridge.%02d" % (int(m.group(1)) + 1)
    m = re.fullmatch(r"post_(-?1)_(-?1)", base)
    if m:
        return "post.%s-%s" % ("front" if m.group(1) == "1" else "back", SIDE[m.group(2)])
    m = re.fullmatch(r"jamb_(-?1)_(\d)", base)
    if m:
        return "door_jamb.%s.%d" % (SIDE[m.group(1)], int(m.group(2)) + 1)
    raise KeyError(base)


def oven_jpeg():
    """The oven's baked colour map (build C bakes it into a generated image) saved as a JPEG file in WORK and used
    from there, so the export keeps it a JPEG like the other colour maps."""
    im = bpy.data.images.get("tripo_oven_baked_color")
    if im is None:
        return
    w, h = im.size
    px = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    tmp = bpy.data.images.new("tripo_oven_baked_tmp", w, h, float_buffer=False)
    tmp.pixels.foreach_set(px)
    tmp.update()
    os.makedirs(C.WORK, exist_ok=True)
    path = os.path.join(C.WORK, "tripo_oven_baked_color.jpg")
    tmp.filepath_raw = path
    tmp.file_format = "JPEG"
    tmp.save(filepath=path, quality=90)
    jp = bpy.data.images.load(path)
    for m in bpy.data.materials:
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image == im:
                    n.image = jp
    bpy.data.images.remove(tmp)
    bpy.data.images.remove(im)
    jp.name = "tripo_oven_baked_color"


def gl_r(v):
    return [round(x, 5) for x in K.gl(v)]


def finish(REP, TT):
    t0 = time.time()
    objs = turn_build_c()
    M = bpy.data.materials
    stone, paving = M["stone_wall"], M["paving"]
    grey = grey_stone()
    C.set_coll(C.coll("m1_additions"))
    root = K.root("bakery")
    yard_vis, yard_cols = add_yard(stone, grey, paving)
    wing_vis, wing_cols = add_wing(stone, grey)
    # ---------------------------------------------------------------- collision nodes
    leaf = bpy.data.objects["door_leaf"]
    names = []
    for o in [o for o in objs if o.type == "MESH" and o.name.endswith("-col")]:
        base = o.name[:-4]
        new = "bakery." + col_name(base) + ".collision"
        if o.parent == leaf:
            o.name = o.data.name = new
            o.data.materials.clear()
            o.hide_render = True
            rep = K.closed_report(o)
            assert rep["closed"], (new, rep)
        else:
            K.collision(o, new, root)
        o.pop("collision", None)
        names.append(new)
    for nm, mn, mx in yard_cols + wing_cols:
        K.collision_box(nm, mn, mx, root)
        names.append(nm)
    # ---------------------------------------------------------------- visual nodes
    vis = [o for o in objs if o.type == "MESH" and not o.name.endswith(".collision")] + yard_vis + wing_vis
    for o in vis:
        if o.parent is None:
            K.parent_keep(o, root)
        if not o.name.startswith("bakery."):
            o.name = "bakery." + o.name
    leaf.name = "bakery.door"
    leaf.data.name = "bakery.door"
    hinge = leaf.matrix_world.translation
    for k in ("pivot", "hinge_axis", "open_deg", "opens"):
        leaf.pop(k, None)
    leaf["pivot"] = "the hinge line's foot: the node's origin is on the door's hinge, its +Y (glTF) the hinge axis"
    leaf["open"] = "exported closed; turn the node +88 degrees about its own +Y (glTF up) to open it, inward"
    leaf["open_deg"] = 88
    leaf["opens"] = "inward"
    leaf["collision_node"] = "bakery.door.collision (the node's child, so it turns with the door)"
    portal = bpy.data.objects["door_portal"]
    portal.name = "bakery.door_portal"
    K.parent_keep(portal, root)
    # build A's portal marker came through the quarter turn; with no turn, its +Z (glTF) points out of the door
    portal.matrix_world = Matrix.Translation(portal.matrix_world.translation)
    portal["faces"] = "+Z (glTF): out of the door, to the yard; size_m is the opening across its local X and up its Y"
    # ---------------------------------------------------------------- markers
    up = None
    marks = {}

    def mark(name, loc, extras):
        marks[name] = K.marker(name, loc, root, up, extras=extras)

    mark("trellis.mount", MOUNT, {
        "what": "where the trellis's pivot goes: place art/3d/m1/props/trellis/trellis.glb here with this node's "
                "position and rotation (its climber side faces the yard, glTF +Z); the trellis's foot then stands on "
                "the yard's paving, the wing's face is wall_x behind its rung axis and the roof slab and coping sit "
                "where the motion proof's trellis spec puts them",
        "wall_face_behind_rung_axis_m": SP["wall_x"], "wall_depth_m": SP["wall_t"],
        "coping_front_behind_rung_axis_m": SP["roof_edge_x"], "roof_slab_thickness_m": SP["roof_t"],
        "roof_depth_behind_wall_face_m": SP["roof_depth"], "roof_top_above_mount_m": round(ROOF_TOP - YARD_TOP, 5)})
    mark("spot.trellis_bottom", MOUNT, {"what": "the foot of the trellis in the yard: the paving under the middle of the rung axes (the same point as trellis.mount)"})
    mark("spot.trellis_top", (TRELLIS_X, SLAB_Y0, ROOF_TOP), {
        "what": "the top of the trellis at the roof's edge: on the stone top, at the coping's front edge, between the rails"})
    mark("spot.yard_gate", (0.0, PILLAR / 2, YARD_TOP), {
        "what": "the middle of the gate gap: midway between the gate pillars and through their depth, on the paving "
                "(the pivot is the same gap's middle on the wall's outer face line, on the ground)"})
    mark("spot.gearling.04", (WING_X0 + 0.40, SLAB_Y0 + 0.70, ROOF_TOP), {
        "what": "where gearling.04 (Boing, red) waits on the stone top: left of the trellis, 0.7 m back from the edge, "
                "seen against the grey stone from above and against the sky from the yard below"})
    mark("spot.gearling.05", (WING_X1 - 0.45, SLAB_Y0 + 0.50, ROOF_TOP), {
        "what": "where gearling.05 (Dandy) waits on the stone top: right of the trellis, near the edge it steps off"})
    corners = [(WALK["x0"], WALK["y0"]), (WALK["x1"], WALK["y0"]), (WALK["x1"], WALK["y1"]), (WALK["x0"], WALK["y1"])]
    for i, (x, y) in enumerate(corners, 1):
        mark(f"roof.corner.{i}", (x, y, ROOF_TOP), {
            "what": ["front left", "front right", "back right", "back left"][i - 1] + " corner of the roof's walkable "
                    "part (as seen from the yard), on its stone top"})
    # ---------------------------------------------------------------- checks of the frame
    allv = np.concatenate([K.coords(o) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
                           for o in root.children_recursive if o.type == "MESH"])
    mn, mx = allv.min(0), allv.max(0)
    inside = bool(mn[0] >= PAD["x"][0] and mx[0] <= PAD["x"][1] and mn[1] >= PAD["y"][0] and mx[1] <= PAD["y"][1])
    assert inside, (mn, mx)
    # ---------------------------------------------------------------- root extras
    walkable = ["bakery.yard.collision", "bakery.roof_part.collision", "bakery.floor.collision",
                "bakery.door_step.collision", "bakery.door_threshold.collision"]
    for n in walkable:
        assert n in names, n
    roof = sorted(n for n in names if re.match(r"bakery\.(roof_tiles|roof_slab|ridge)\.", n))
    root_x = {
        "pivot": "the middle of the yard gate's 1.5 m gap, on the ground, on the yard wall's outer face line (the "
                 "wall runs 0.3 m back from it, the gate pillars 0.4 m); the yard faces glTF +Z",
        "pad_m": {"x": [-7.0, 7.0], "z": [-16.0, 0.0],
                  "what": "everything lies inside this rectangle of the ground (glTF, from the pivot)"},
        "bbox_m": {"min": gl_r((mn[0], mx[1], mn[2])), "max": gl_r((mx[0], mn[1], mx[2]))},
        "yard": {"paving_top_m": YARD_TOP, "inner_m": [round(XR - XL - 2 * WALL_T, 3), round(GABLE_Y - WALL_T, 3)],
                 "gate_gap_m": GATE_W, "wall_height_m": WALL_H, "wall_thickness_m": WALL_T, "gate_pillar_height_m": PILLAR_H,
                 "what": "cobble paving 0.03 m over the ground, closed by the door gable, the trellis wing and a low "
                         "stone wall on its front and sides; the one way in is the gate gap"},
        "trellis": {"mount_node": "trellis.mount", "mount_m": gl_r(MOUNT), "roof_top_m": round(ROOF_TOP, 5),
                    "spec": "tools/anim/specs/trellis.json",
                    "wing": "a solid stone block in front of the door gable, right of the door: its face 0.16 m behind "
                            "the rung axis and 2.3 m deep; the 0.08 m grey stone roof slab on it, its top at the top "
                            "rung's top, its coping 0.045 m behind the rung axis, 2.4 m deep from the wall's face"},
        "roof_part": {"corners": ["roof.corner.%d" % i for i in range(1, 5)], "top_m": round(ROOF_TOP, 5),
                      "size_m": [round(WALK["x1"] - WALK["x0"], 3), round(WALK["y1"] - WALK["y0"], 3)],
                      "what": "the roof's walkable part: the trellis wing's flat grey stone top; the rest of the roof "
                              "keeps build C's tiles"},
        "door": {"node": "bakery.door", "hinge_m": gl_r(hinge), "opens": "inward, +88 degrees about the node's +Y",
                 "exported": "closed", "clear_opening_m": [DOOR_W, DOOR_H],
                 "shape": "a round-headed arch %.2f m wide and %.2f m from the floor (y %.2f) to its crown, springing at "
                          "y %.2f" % (DOOR_W, DOOR_H, FL, FL + DOOR_H - DOOR_W / 2),
                 "collision_opening": "a box gap %.2f m wide from the floor to y %.2f (the frames and the wall over the "
                                      "door are boxes)" % (DOOR_W, FL + DOOR_H - 0.25)},
        "inside": {"rooms": 1, "floor_top_m": FL, "room_m": [IW, IL], "clear_height_to_eaves_m": 3.2,
                   "what": "one room: the oven at the far end, the counter, shelves, a table, sacks and a barrel"},
        "collision_nodes": sorted(names),
        "collision_groups": {
            "walkable": walkable,
            "main_roof": roof,
            "solids": sorted(n for n in names if n not in walkable and n not in roof)},
        "source": "build C (~/Code/nerdy-games/.helpers/bld-proto/proto: build A's code-built shell and room with "
                  "Tripo's oven, sign, awning and chimney top), copied to tools/art/m1/props/bakery and changed there; "
                  "the yard, its wall, the trellis wing and the markers by m1.py"}
    for k, v in root_x.items():
        root[k] = v
    # ---------------------------------------------------------------- export, save, report
    out = C.EXPORT
    oven_jpeg()
    K.export_glb(os.path.join(out, "bakery.glb"), root)
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)   # the Tripo sources' leftovers
    K.save_blend(os.path.join(out, "bakery.blend"))
    tris = sum(K.tris(o) for o in root.children_recursive if o.type == "MESH" and not o.name.endswith(".collision"))
    ctris = sum(K.tris(o) for o in root.children_recursive if o.type == "MESH" and o.name.endswith(".collision"))
    TT["m1"] = round(time.time() - t0, 1)
    REP.update({"triangles_visual": tris, "triangles_collision": ctris, "collision_nodes": len(names),
                "bbox_m": root_x["bbox_m"], "walkable_part_m": root_x["roof_part"]["size_m"], "timing_s": TT,
                "markers": {n: gl_r(o.matrix_world.translation) for n, o in marks.items()}})
    os.makedirs(C.WORK, exist_ok=True)
    C.dump(REP, os.path.join(C.WORK, "bakery_report.json"))
    print("BAKERY_DONE", json.dumps({k: REP[k] for k in ("triangles_visual", "triangles_collision", "collision_nodes", "bbox_m", "walkable_part_m", "timing_s")}))
