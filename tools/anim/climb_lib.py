"""Shared parts of the trellis-climb proof: the trellis's numbers and model, the Skywright's skeleton maths
(forward kinematics from local keys, two-bone IK, twist sharing), the hand and foot contact geometry, and
reading and writing actions. Imported by fit_climb.py, build_trellis.py, climb_check.py and render_climb.py.

Frames and axes (Blender, metres): the Skywright faces +X, its left is +Y, up is +Z. The trellis's rungs run
along Y with their axes in the plane x = RUNG_X (0); the wall face is the plane x = WALL_X, in front of the
climber; the roof's flat top is at ROOF_Z = RUNGS * SPACING, level with the top of the top rung (as the
capture's landing was), and its front edge is at x = ROOF_EDGE_X. In glTF (+Y up) the same scene has the wall
at +X and the trellis's rungs along Z.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import common as C

SPEC_PATH = C.out("trellis.json")
SOURCE_SPACING = 0.3048        # m: MoCap Online's OSHA 12-inch ladder (measured from SM_Ladder_OSHA_12_01)
SOURCE_RUNG_R = 0.019          # m: its 38 mm rungs


def leg_ratio():
    mm = json.load(open(C.out("source", "motusman.json")))
    sk = json.load(open(C.out("source", "skywright.json")))
    return sk["leg_length"] / mm["leg_length"]


def default_spec():
    k = leg_ratio()
    s = SOURCE_SPACING * k
    n = 17
    return dict(
        scale_from_source=k,                 # the capture is scaled by the leg-length ratio
        spacing=s,                           # rung spacing: the source's 12 in scaled by the leg ratio
        rung_r=0.015,                        # 30 mm rungs: the bar the Skywright's verified hand_grip closes on
        rungs=n,                             # rung k (1..n) has its top at k * spacing
        rung_x=0.0,
        rail_y=0.18,                         # side rails' centre lines (rungs span between them)
        rail_r=0.0125,
        wall_x=0.125,                        # rung axis to wall face (the capture's 7 in standoff x leg ratio)
        wall_t=0.30, half_width=1.6,
        roof_z=n * s,                        # the roof's flat top, level with the top rung's top
        roof_edge_x=0.075,                   # the roof's stone coping overhangs the wall face by 5 cm
        roof_t=0.08, roof_depth=2.4,
        ground_z=0.0,
    )


def load_spec():
    if os.path.exists(SPEC_PATH):
        return json.load(open(SPEC_PATH))
    return default_spec()


def save_spec(sp):
    C.write_json(SPEC_PATH, sp)


def rung_z(sp, k):
    """Centre height of rung k (its top is k * spacing)."""
    return k * sp["spacing"] - sp["rung_r"]


# ------------------------------------------------------------------------------------------------ the model
def _mat(name, rgba, metal, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = rgba
    m.metallic = metal
    m.roughness = rough
    return m


def _cyl(name, r, length, loc, axis, mat, coll, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=length, location=loc)
    o = bpy.context.active_object
    o.name = name
    if axis == "Y":
        o.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == "X":
        o.rotation_euler = (0, math.pi / 2, 0)
    o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    _move(o, coll)
    return o


def _box(name, lo, hi, mat, coll):
    lo, hi = Vector(lo), Vector(hi)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(lo + hi) / 2)
    o = bpy.context.active_object
    o.name = name
    o.scale = hi - lo
    o.data.materials.append(mat)
    _move(o, coll)
    return o


def _move(o, coll):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    coll.objects.link(o)


def build_trellis(sp, name="TestTrellis"):
    """Brass round rungs and rails on a stone wall up to a flat stone roof edge, a ground plane. Every object is
    a child of one empty (the trellis foot: the ground point under the middle of the rung axes)."""
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    brass = _mat("brass", (0.80, 0.58, 0.24, 1.0), 1.0, 0.32)
    stone = _mat("wall_stone", (0.62, 0.58, 0.53, 1.0), 0.0, 0.85)
    roof = _mat("roof_stone", (0.47, 0.48, 0.50, 1.0), 0.0, 0.8)
    ground = _mat("yard_ground", (0.36, 0.33, 0.27, 1.0), 0.0, 0.95)
    bracket = _mat("bracket_brass", (0.70, 0.50, 0.20, 1.0), 1.0, 0.4)
    root = bpy.data.objects.new("trellis_foot", None)
    coll.objects.link(root)
    objs = [root]
    span = 2 * sp["rail_y"]
    for k in range(1, sp["rungs"] + 1):
        o = _cyl("rung.%02d" % k, sp["rung_r"], span, (sp["rung_x"], 0, rung_z(sp, k)), "Y", brass, coll)
        o["rung"] = k
        objs.append(o)
    for s in (-1, 1):
        o = _cyl("rail.%s" % ("L" if s > 0 else "R"), sp["rail_r"], sp["roof_z"], (sp["rung_x"], s * sp["rail_y"],
                                                                                  sp["roof_z"] / 2), "Z", brass, coll)
        objs.append(o)
        for z in (0.35, 1.4, 2.45, sp["roof_z"] - 0.12):          # wall brackets, outside the feet's reach
            arm_len = sp["wall_x"] - sp["rung_x"]
            o = _cyl("bracket.%s.%.2f" % ("L" if s > 0 else "R", z), 0.007, arm_len,
                     (sp["rung_x"] + arm_len / 2, s * (sp["rail_y"] + 0.016), z), "X", bracket, coll, 12)
            objs.append(o)
    hw = sp["half_width"]
    objs.append(_box("wall", (sp["wall_x"], -hw, 0.0), (sp["wall_x"] + sp["wall_t"], hw, sp["roof_z"] - sp["roof_t"]),
                     stone, coll))
    objs.append(_box("roof", (sp["roof_edge_x"], -hw, sp["roof_z"] - sp["roof_t"]),
                     (sp["wall_x"] + sp["roof_depth"], hw, sp["roof_z"]), roof, coll))
    objs.append(_box("ground", (-3.0, -hw - 1.0, -0.05), (3.0, hw + 1.0, 0.0), ground, coll))
    for o in objs[1:]:
        o.parent = root
    root["trellis_spec"] = json.dumps(sp)
    return coll, objs


def export_trellis(path, objs, sp):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    objs[0]["rung_spacing_m"] = sp["spacing"]
    objs[0]["rung_diameter_m"] = 2 * sp["rung_r"]
    objs[0]["rungs"] = sp["rungs"]
    objs[0]["roof_top_m"] = sp["roof_z"]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_extras=True,
                              export_yup=True, export_apply=True, export_animations=False)


# ------------------------------------------------------------------------------------------------ the skeleton
class Skel:
    """Forward kinematics of an armature from local (basis) matrices, in world space (the armature object's
    matrix, with the Skywright's 1.27847 scale, included)."""

    def __init__(self, arm):
        self.arm = arm
        self.W = arm.matrix_world.copy()
        self.sigma = self.W.to_scale()[0]
        self.names = []
        self.children = {}
        bones = arm.data.bones

        def walk(b):
            self.names.append(b.name)
            self.children[b.name] = [c.name for c in b.children]
            for c in b.children:
                walk(c)
        for b in bones:
            if b.parent is None:
                walk(b)
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rel = {}
        for n in self.names:
            p = self.parent[n]
            self.rel[n] = (self.rest[p].inverted() @ self.rest[n]) if p else self.rest[n].copy()

    def world(self, basis):
        M = {}
        for n in self.names:
            p = self.parent[n]
            M[n] = (M[p] if p else self.W) @ self.rel[n] @ basis[n]
        return M

    def subtree(self, M, basis, n):
        stack = list(self.children[n])
        while stack:
            c = stack.pop()
            M[c] = M[self.parent[c]] @ self.rel[c] @ basis[c]
            stack.extend(self.children[c])

    def set_world(self, M, basis, n, Mw):
        """Give bone n the world matrix Mw (its descendants follow, keeping their local keys)."""
        p = self.parent[n]
        basis[n] = ((M[p] if p else self.W) @ self.rel[n]).inverted() @ Mw
        M[n] = Mw
        self.subtree(M, basis, n)

    def compose(self, pos, rot):
        return Matrix.Translation(pos) @ rot.to_matrix().to_4x4() @ Matrix.Scale(self.sigma, 4)

    def rest_world(self):
        return self.world({n: Matrix() for n in self.names})


def rot_of(M):
    return M.to_quaternion().normalized()


def two_bone(S, E0, T, L1, L2, soft=0.9985):
    d = T - S
    dist = max(d.length, 1e-9)
    ax = d / dist
    reach = min(max(dist, abs(L1 - L2) * 1.001), (L1 + L2) * soft)
    pole = E0 - S
    pole = pole - ax * pole.dot(ax)
    if pole.length < 1e-7:
        pole = Vector((0.0, 0.0, -1.0)) - ax * (-ax.z)
    pole.normalize()
    a = (L1 * L1 - L2 * L2 + reach * reach) / (2.0 * reach)
    h = math.sqrt(max(L1 * L1 - a * a, 0.0))
    return S + ax * a + pole * h, S + ax * reach, dist / (L1 + L2)


def solve_limb(sk, M, basis, upper, lower, end, pos, rot, pole_hint=None):
    """Two-bone IK: the end bone's head to pos, then its world rotation to rot. The bend stays in the plane of
    the current (FK) middle joint, or of pole_hint (a world point) when given. Returns (reach ratio, miss)."""
    S = M[upper].translation.copy()
    E0 = M[lower].translation.copy()
    W0 = M[end].translation.copy()
    L1, L2 = (E0 - S).length, (W0 - E0).length
    E, Wp, ratio = two_bone(S, pole_hint if pole_hint is not None else E0, pos, L1, L2)
    r1 = (E0 - S).rotation_difference(E - S).to_matrix().to_4x4()
    sk.set_world(M, basis, upper, Matrix.Translation(S) @ r1 @ Matrix.Translation(-S) @ M[upper])
    E1 = M[lower].translation.copy()
    W1 = M[end].translation.copy()
    r2 = (W1 - E1).rotation_difference(Wp - E1).to_matrix().to_4x4()
    sk.set_world(M, basis, lower, Matrix.Translation(E1) @ r2 @ Matrix.Translation(-E1) @ M[lower])
    sk.set_world(M, basis, end, sk.compose(M[end].translation.copy(), rot))
    return ratio, (M[end].translation - pos).length


def share_twist(sk, M, basis, side, share=(0.5, 0.5)):
    """The hand's turn about the forearm shared with the two forearm twist bones (half each, the second on top of
    the first), as the kit's clips do (README, hand IK step 4). The hand itself does not move."""
    fa, h = side + "_Forearm", side + "_Hand"
    q = rot_of(M[fa]).inverted() @ rot_of(M[h])
    q0 = (sk.rest[fa].inverted() @ sk.rest[h]).to_quaternion()
    d = q @ q0.inverted()                                   # the hand's turn away from rest, in the forearm's axes
    ang = 2.0 * math.atan2(d.y, d.w)                         # its twist about the forearm's long axis (bone Y)
    ang = (ang + math.pi) % (2 * math.pi) - math.pi
    total = 0.0
    for t, f in zip((side + "_ForearmTwist01", side + "_ForearmTwist02"), share):
        axis_arm = sk.rest[fa].to_3x3() @ Vector((0, 1, 0))
        axis_local = (sk.rest[t].to_3x3().inverted() @ axis_arm).normalized()
        b = basis[t]
        basis[t] = Matrix.Translation(b.translation) @ Quaternion(axis_local, ang * f).to_matrix().to_4x4()
        total += ang * f
    sk.subtree(M, basis, fa)
    return math.degrees(ang)


# ------------------------------------------------------------------------------------------------ actions
def channelbag(act):
    for layer in act.layers:
        for strip in layer.strips:
            for slot in act.slots:
                cb = strip.channelbag(slot)
                if cb is not None:
                    return cb
    return None


def read_action(act, names):
    """Per frame (0..n-1) a dict of local matrices, from an action keyed on every frame (loc, quat, scale)."""
    cb = channelbag(act)
    f0, f1 = act.frame_range
    n = int(round(f1 - f0)) + 1
    out = [dict() for _ in range(n)]
    for nm in names:
        vals = {}
        for path, k in (("location", 3), ("rotation_quaternion", 4), ("scale", 3)):
            arrs = []
            for j in range(k):
                fc = cb.fcurves.find('pose.bones["%s"].%s' % (nm, path), index=j)
                if fc is None:
                    arrs.append(None)
                    continue
                arrs.append([fc.evaluate(f0 + i) for i in range(n)])
            vals[path] = arrs
        for i in range(n):
            loc = Vector([a[i] if a else 0.0 for a in vals["location"]])
            q = Quaternion([a[i] if a else (1.0 if j == 0 else 0.0) for j, a in enumerate(vals["rotation_quaternion"])])
            s = Vector([a[i] if a else 1.0 for a in vals["scale"]])
            out[i][nm] = Matrix.LocRotScale(loc, q.normalized(), s)
    return out


def write_action(arm, name, frames, names, extras=None):
    act = bpy.data.actions.get(name)
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    slot = act.slots.new("OBJECT", arm.name)
    strip = act.layers.new("Layer").strips.new(type="KEYFRAME")
    cb = strip.channelbag(slot, ensure=True)
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    ts = [float(i) for i in range(len(frames))]
    for nm in names:
        grp = cb.groups.new(nm)
        locs, quats, scls = [], [], []
        prev = None
        for fr in frames:
            l, q, s = fr[nm].decompose()
            if prev is not None and q.dot(prev) < 0:
                q.negate()
            prev = q
            locs.append(l)
            quats.append(q)
            scls.append(s)
        for path, vals, k in (("location", locs, 3), ("rotation_quaternion", quats, 4), ("scale", scls, 3)):
            for j in range(k):
                fc = cb.fcurves.new('pose.bones["%s"].%s' % (nm, path), index=j)
                fc.group = grp
                fc.keyframe_points.add(len(ts))
                co = []
                for t, v in zip(ts, vals):
                    co += [t, v[j]]
                fc.keyframe_points.foreach_set("co", co)
                fc.keyframe_points.foreach_set("interpolation", [lin] * len(ts))
                fc.update()
    for k, v in (extras or {}).items():
        act[k] = v
    return act


def assign(arm, act):
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = act
    if act is not None and len(act.slots):
        ad.action_slot = act.slots[0]


# ------------------------------------------------------------------------------------------------ geometry
def mesh_points(obj, deps=None):
    deps = deps or bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    M = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    return co @ M[:3, :3].T + M[:3, 3]


def vertex_bones(obj):
    """For each vertex, the name of the bone with its largest weight, and the weights per group name."""
    gname = {g.index: g.name for g in obj.vertex_groups}
    main = []
    for v in obj.data.vertices:
        best = max(((g.weight, gname.get(g.group, "")) for g in v.groups), default=(0.0, ""))
        main.append(best[1])
    return np.array(main)


def group_mask(obj, names, min_w=0.5):
    gi = {g.index: g.name for g in obj.vertex_groups}
    want = set(names)
    m = np.zeros(len(obj.data.vertices), dtype=bool)
    for v in obj.data.vertices:
        if sum(g.weight for g in v.groups if gi.get(g.group) in want) >= min_w:
            m[v.index] = True
    return m


FINGER_BONES = {s: ["%s_%s%d" % (s, f, k) for f in ("Thumb", "Index", "Mid", "Ring", "Pinky") for k in (1, 2, 3)]
                for s in "LR"}
# hand_grip's bar against PalmSocket and hand_flat_press's surface (characters README, Sockets; metres in the
# socket's axes)
GRIP_BAR = {"L": (Vector((0.0, 0.013, 0.014)), Vector((-0.99, 0.17, 0.0)).normalized()),
            "R": (Vector((0.0, 0.015, 0.016)), Vector((0.99, 0.16, 0.0)).normalized())}
PRESS = {"L": (Vector((0.0, 0.28, 0.96)).normalized(), 0.0007), "R": (Vector((0.0, 0.24, 0.97)).normalized(), 0.0006)}


def pose_clip_bases(arm_like_path=None):
    """The finger bones' local matrices of the Skywright's hand pose clips (hand_grip, hand_open,
    hand_flat_press, hand_relaxed), read from the input file."""
    before = set(bpy.data.objects)
    acts_before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=arm_like_path or C.SKYWRIGHT_GLB)
    new = [o for o in bpy.data.objects if o not in before]
    a2 = next(o for o in new if o.type == "ARMATURE")
    out = {}
    for nm in ("hand_grip", "hand_open", "hand_flat_press", "hand_relaxed"):
        act = next((a for a in bpy.data.actions if a not in acts_before and a.name.split(".")[0] == nm), None)
        if act is None:
            continue
        assign(a2, act)
        bpy.context.scene.frame_set(int(act.frame_range[0]))
        bpy.context.view_layer.update()
        out[nm] = {b: a2.pose.bones[b].matrix_basis.copy() for s in "LR" for b in FINGER_BONES[s]}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a not in acts_before:
            bpy.data.actions.remove(a)
    return out


def smoothstep(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)
