"""Shared parts of the climb tools: the trellis (its spec file and its model), the skeleton maths (forward
kinematics from local keys, two-bone IK, twist sharing, the wrist's angles), a numpy skinning model of the
character's mesh (so the fit can test its poses against the trellis while it solves), reading and writing actions.

Frames and axes (Blender, metres): the character faces +X, its left is +Y, up is +Z. The trellis's rungs run along Y
with their axes in the plane x = rung_x; the wall's face is the plane x = wall_x, in front of the climber; the
roof's flat top is at roof_z = rungs * spacing, level with the top rung's top, and its front edge at x = roof_edge_x.
In glTF (+Y up) the same scene has the wall at +X and the rungs along Z.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import common as C

TRELLIS_SPEC = os.path.join(C.SPECS, "trellis.json")


# ------------------------------------------------------------------------------------------------ the trellis
def load_trellis_spec(path=None):
    sp = json.load(open(path or TRELLIS_SPEC))
    sp = {k: v for k, v in sp.items() if not k.endswith("_why") and k != "about"}
    sp["roof_z"] = sp["rungs"] * sp["spacing"]
    sp["ground_z"] = 0.0
    return sp


def rung_z(sp, k):
    """Centre height of rung k (its top is k * spacing)."""
    return k * sp["spacing"] - sp["rung_r"]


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


def bracket_heights(sp):
    return [z if z >= 0 else sp["roof_z"] + z for z in sp["bracket_z"]]


def build_trellis(sp, name="TestTrellis"):
    """Brass round rungs and rails on a stone wall up to a flat stone roof edge, and a ground slab. Every object is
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
        o = _cyl("rail.%s" % ("L" if s > 0 else "R"), sp["rail_r"], sp["roof_z"],
                 (sp["rung_x"], s * sp["rail_y"], sp["roof_z"] / 2), "Z", brass, coll)
        objs.append(o)
        for z in bracket_heights(sp):
            arm_len = sp["wall_x"] - sp["rung_x"]
            o = _cyl("bracket.%s.%.2f" % ("L" if s > 0 else "R", z), sp["bracket_r"], arm_len,
                     (sp["rung_x"] + arm_len / 2, s * (sp["rail_y"] + sp["bracket_out"]), z), "X", bracket, coll, 12)
            objs.append(o)
    hw = sp["half_width"]
    objs.append(_box("wall", (sp["wall_x"], -hw, 0.0), (sp["wall_x"] + sp["wall_t"], hw, sp["roof_z"] - sp["roof_t"]),
                     stone, coll))
    objs.append(_box("roof", (sp["roof_edge_x"], -hw, sp["roof_z"] - sp["roof_t"]),
                     (sp["wall_x"] + sp["roof_depth"], hw, sp["roof_z"]), roof, coll))
    g = sp["ground_half"]
    objs.append(_box("ground", (-g, -hw - 1.0, -sp["ground_t"]), (g, hw + 1.0, 0.0), ground, coll))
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


class Solids:
    """The trellis as numpy shapes: signed depth of points inside each solid (positive inside), in the same terms
    as the lead's clearance check (rungs, rails and brackets as finite cylinders; wall, roof slab and ground as
    boxes)."""

    def __init__(self, sp):
        self.sp = sp
        self.items = []          # (name, kind, params)
        for k in range(1, sp["rungs"] + 1):
            self.items.append(("rung.%02d" % k, "cyl",
                               (1, 0, 2, sp["rung_x"], rung_z(sp, k), sp["rung_r"], -sp["rail_y"], sp["rail_y"])))
        for s in (-1, 1):
            nm = "rail.%s" % ("L" if s > 0 else "R")
            self.items.append((nm, "cyl", (2, 0, 1, sp["rung_x"], s * sp["rail_y"], sp["rail_r"], 0.0, sp["roof_z"])))
            for z in bracket_heights(sp):
                self.items.append(("bracket.%s.%.2f" % (nm[-1], z), "cyl",
                                   (0, 1, 2, s * (sp["rail_y"] + sp["bracket_out"]), z, sp["bracket_r"],
                                    sp["rung_x"], sp["wall_x"])))
        hw = sp["half_width"]
        self.items.append(("wall", "box", (np.array([sp["wall_x"], -hw, 0.0]),
                                           np.array([sp["wall_x"] + sp["wall_t"], hw, sp["roof_z"] - sp["roof_t"]]))))
        self.items.append(("roof", "box", (np.array([sp["roof_edge_x"], -hw, sp["roof_z"] - sp["roof_t"]]),
                                           np.array([sp["wall_x"] + sp["roof_depth"], hw, sp["roof_z"]]))))
        g = sp["ground_half"]
        self.items.append(("ground", "box", (np.array([-g, -hw - 1.0, -sp["ground_t"]]), np.array([g, hw + 1.0, 0.0]))))

    @staticmethod
    def depth(P, kind, p):
        if kind == "cyl":
            a, b, c, mb, mc, r, lo, hi = p
            d = r - np.hypot(P[:, b] - mb, P[:, c] - mc)
            return np.where((P[:, a] >= lo) & (P[:, a] <= hi), d, np.minimum(d, -1e-3))
        lo, hi = p
        ins = np.all((P > lo) & (P < hi), axis=1)
        dd = np.minimum((P - lo).min(1), (hi - P).min(1))
        return np.where(ins, dd, -np.abs(dd) - 1e-3)

    def worst(self, P, dz=0.0, names=None):
        """(depth, solid name, vertex index) of the deepest point inside any solid (depth < 0: all outside), with the
        body moved up by dz (a loop at one of its higher places)."""
        Q = P + np.array([0.0, 0.0, dz]) if dz else P
        best = (-1.0, None, -1)
        for nm, kind, prm in self.items:
            if names is not None and not nm.startswith(names):
                continue
            d = self.depth(Q, kind, prm)
            i = int(np.argmax(d))
            if d[i] > best[0]:
                best = (float(d[i]), nm, i)
        return best

    def nearest(self, P):
        """Per point: the signed distance to the nearest solid's surface (negative inside) and that solid's
        index. Used to colour the skin in the close-ups."""
        best = np.full(len(P), 1e9)
        who = np.full(len(P), -1)
        for i, (nm, kind, prm) in enumerate(self.items):
            d = -self.depth_signed(P, kind, prm)
            m = d < best
            best[m], who[m] = d[m], i
        return best, who

    @staticmethod
    def depth_signed(P, kind, p):
        """Signed depth inside (positive) or minus the distance outside (negative), exact for both kinds."""
        if kind == "cyl":
            a, b, c, mb, mc, r, lo, hi = p
            radial = np.hypot(P[:, b] - mb, P[:, c] - mc) - r
            axial = np.maximum(lo - P[:, a], P[:, a] - hi)
            out = np.hypot(np.maximum(radial, 0), np.maximum(axial, 0))
            ins = np.minimum(np.maximum(radial, axial), 0)
            return -(out + ins)
        lo, hi = p
        q = np.maximum(lo - P, P - hi)
        out = np.linalg.norm(np.maximum(q, 0), axis=1)
        ins = np.minimum(q.max(1), 0)
        return -(out + ins)


# ------------------------------------------------------------------------------------------------ the skeleton
class Skel:
    """Forward kinematics of an armature from local (basis) matrices, in world space (the armature object's
    matrix, with its scale, included)."""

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

    def length(self, a, b):
        return (self.rest[b].translation - self.rest[a].translation).length * self.sigma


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
    """Two-bone IK: the end bone's head to pos, then its world rotation to rot. The bend stays in the plane of the
    current (FK) middle joint, or of pole_hint (a world point) when given. Returns (reach ratio, miss)."""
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
    if rot is not None:
        sk.set_world(M, basis, end, sk.compose(M[end].translation.copy(), rot))
    return ratio, (M[end].translation - pos).length


def wrist_angles(sk, M, rig, x):
    """The wrist's three angles from its rest pose, in degrees: twist (the hand's turn about the forearm's long
    axis, which the forearm twist bones share), extension (+) / flexion (-) toward the back / front of the hand,
    and side bend (+ toward the thumb). Swing-twist split of the hand's turn relative to the forearm, in the
    forearm's rest axes: bone Y runs along the forearm; the palm's normal and the thumb side come from the hand's
    PalmSocket axes (+Z out of the palm; +X toward the thumb on the right hand, toward the little finger on the
    left)."""
    fa, h = rig.b(x, "forearm"), rig.b(x, "hand")
    q = rot_of(M[fa]).inverted() @ rot_of(M[h])
    q0 = (sk.rest[fa].inverted() @ sk.rest[h]).to_quaternion()
    d = q @ q0.inverted()                   # the hand's turn away from rest, in the forearm's axes
    tw = 2.0 * math.atan2(d.y, d.w)
    tw = (tw + math.pi) % (2 * math.pi) - math.pi
    swing = d @ Quaternion((0, 1, 0), tw).inverted()
    # the palm normal and the thumb side at rest, in the forearm's axes
    ps = rig.b(x, "palm_socket")
    Rs = (sk.rest[fa].inverted() @ sk.rest[ps]).to_quaternion()
    n = (Rs @ Vector((0, 0, 1))).normalized()          # out of the palm
    th = (Rs @ Vector((1, 0, 0))).normalized() * (1 if x == "R" else -1)   # toward the thumb
    fwd = (Rs @ Vector((0, 1, 0))).normalized()        # toward the fingers
    v = swing @ fwd
    ext = math.degrees(math.atan2(-v.dot(n), v.dot(fwd)))     # back of the hand up = extension
    side = math.degrees(math.atan2(v.dot(th), v.dot(fwd)))
    return math.degrees(tw), ext, side


def share_twist(sk, M, basis, rig, x, share=(0.5, 0.5)):
    """The hand's turn about the forearm shared with the forearm twist bones (half each, the second on top of the
    first), as the kit's clips do (characters README, hand IK step 4). The hand itself does not move."""
    fa, h = rig.b(x, "forearm"), rig.b(x, "hand")
    q = rot_of(M[fa]).inverted() @ rot_of(M[h])
    q0 = (sk.rest[fa].inverted() @ sk.rest[h]).to_quaternion()
    d = q @ q0.inverted()
    ang = 2.0 * math.atan2(d.y, d.w)
    ang = (ang + math.pi) % (2 * math.pi) - math.pi
    tw = rig.b(x, "forearm_twist")
    for t, f in zip(tw, share):
        axis_arm = sk.rest[fa].to_3x3() @ Vector((0, 1, 0))
        axis_local = (sk.rest[t].to_3x3().inverted() @ axis_arm).normalized()
        b = basis[t]
        basis[t] = Matrix.Translation(b.translation) @ Quaternion(axis_local, ang * f).to_matrix().to_4x4()
    sk.subtree(M, basis, fa)
    return math.degrees(ang)


# ------------------------------------------------------------------------------------------------ skinning
class Skin:
    """Linear blend skinning of the character's mesh in numpy (what Blender's armature modifier and glTF do), so
    a pose can be tested against the trellis without the depsgraph. Checked against Blender's own evaluated mesh
    by measure_character.py."""

    def __init__(self, mesh, arm, sk):
        me = mesh.data
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        Mm = np.array(mesh.matrix_world)
        self.rest = co.reshape(-1, 3) @ Mm[:3, :3].T + Mm[:3, 3]          # world, rest
        gname = {g.index: g.name for g in mesh.vertex_groups}
        bones = [b for b in sk.names]
        bidx = {b: i for i, b in enumerate(bones)}
        K = 4
        idx = np.zeros((n, K), dtype=np.int32)
        w = np.zeros((n, K))
        for v in me.vertices:
            gs = sorted(((g.weight, gname.get(g.group)) for g in v.groups if gname.get(g.group) in bidx and g.weight > 0),
                        reverse=True)[:K]
            tot = sum(a for a, _ in gs)
            for k, (a, nm) in enumerate(gs):
                idx[v.index, k] = bidx[nm]
                w[v.index, k] = a / tot if tot > 0 else 0.0
        self.idx, self.w, self.bones, self.bidx = idx, w, bones, bidx
        self.main = np.array([bones[i] for i in idx[:, 0]])
        Wi = np.array(sk.W.inverted())
        self.rest_inv = np.array([np.array(sk.rest[b].inverted()) @ Wi for b in bones])     # (J,4,4)
        self.sk = sk

    def mats(self, M):
        return np.array([np.array(M[b]) for b in self.bones]) @ self.rest_inv

    def points(self, M, mask=None):
        S = self.mats(M)
        P = self.rest if mask is None else self.rest[mask]
        idx = self.idx if mask is None else self.idx[mask]
        w = self.w if mask is None else self.w[mask]
        out = np.zeros_like(P)
        for k in range(idx.shape[1]):
            Sk = S[idx[:, k]]
            out += w[:, k, None] * (np.einsum("nij,nj->ni", Sk[:, :3, :3], P) + Sk[:, :3, 3])
        return out

    def mask_of(self, bone_names, min_w=0.5):
        """Vertices whose summed weight on these bones is at least min_w (the sets the fit and the check share)."""
        want = np.zeros(len(self.bones), dtype=bool)
        for b in bone_names:
            if b in self.bidx:
                want[self.bidx[b]] = True
        s = (self.w * want[self.idx]).sum(1)
        return s >= min_w


def mesh_points(obj, deps=None):
    """World positions of an object's evaluated (deformed) vertices, from Blender's own depsgraph."""
    deps = deps or bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    M = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    return co @ M[:3, :3].T + M[:3, 3]


def weight_mask(obj, names, min_w=0.5):
    """The same vertex sets as Skin.mask_of, from Blender's vertex groups (weights normalised to the 4 largest, as
    glTF stores them): vertices whose summed weight on these bones is at least min_w."""
    gi = {g.index: g.name for g in obj.vertex_groups}
    want = set(names)
    m = np.zeros(len(obj.data.vertices), dtype=bool)
    for v in obj.data.vertices:
        gs = sorted(((g.weight, gi.get(g.group)) for g in v.groups if g.weight > 0), reverse=True)[:4]
        tot = sum(a for a, _ in gs)
        if tot > 0 and sum(a for a, nm in gs if nm in want) / tot >= min_w:
            m[v.index] = True
    return m


def main_bones(obj):
    """Each vertex's heaviest bone (for naming the part a vertex belongs to)."""
    gname = {g.index: g.name for g in obj.vertex_groups}
    return np.array([gname.get(max(v.groups, key=lambda g: g.weight).group, "") if len(v.groups) else ""
                     for v in obj.data.vertices])


# ------------------------------------------------------------------------------------------------ actions
def channelbag(act):
    for layer in act.layers:
        for strip in layer.strips:
            for slot in act.slots:
                cb = strip.channelbag(slot)
                if cb is not None:
                    return cb
    return None


def read_action(act, names, times=None, fps_in=None):
    """Local matrices per sample of an action keyed on every frame (loc, quat, scale). times: the sample times in
    seconds (None: every key frame); fps_in: the action's own frame rate (its keys are frames at that rate)."""
    cb = channelbag(act)
    f0, f1 = act.frame_range
    if times is None:
        n = int(round(f1 - f0)) + 1
        fr = [f0 + i for i in range(n)]
    else:
        fr = [f0 + t * fps_in for t in times]
    out = [dict() for _ in fr]
    for nm in names:
        vals = {}
        for path, k in (("location", 3), ("rotation_quaternion", 4), ("scale", 3)):
            arrs = []
            for j in range(k):
                fc = cb.fcurves.find('pose.bones["%s"].%s' % (nm, path), index=j)
                arrs.append(None if fc is None else [fc.evaluate(f) for f in fr])
            vals[path] = arrs
        for i in range(len(fr)):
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


def pose_clip_bases(char_glb, rig):
    """The finger bones' local matrices in the character's hand pose clips (rig.hand_poses: grip, press, open,
    relaxed), read from the character's file."""
    before = set(bpy.data.objects)
    acts_before = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=char_glb)
    new = [o for o in bpy.data.objects if o not in before]
    a2 = next(o for o in new if o.type == "ARMATURE")
    out = {}
    fingers = rig.fingers("L") + rig.fingers("R")
    for role, nm in rig.hand_poses.items():
        act = next((a for a in bpy.data.actions if a not in acts_before and a.name.split(".")[0] == nm), None)
        if act is None:
            continue
        assign(a2, act)
        bpy.context.scene.frame_set(int(act.frame_range[0]))
        bpy.context.view_layer.update()
        out[role] = {b: a2.pose.bones[b].matrix_basis.copy() for b in fingers}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a not in acts_before:
            bpy.data.actions.remove(a)
    return out


# ------------------------------------------------------------------------------------------------ curves
def smoothstep(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def smoother(x):
    x = min(1.0, max(0.0, x))
    return x * x * x * (x * (6 * x - 15) + 10)


def smooth_list(vals, radius, loop=False):
    """A centred moving average (triangle weights) over radius samples either side."""
    n = len(vals)
    if radius <= 0 or n < 3:
        return list(vals)
    out = []
    for i in range(n):
        acc, wt = 0.0, 0.0
        for j in range(-radius, radius + 1):
            k = i + j
            if loop:
                k %= (n - 1)
            elif k < 0 or k >= n:
                continue
            w = radius + 1 - abs(j)
            acc += vals[k] * w
            wt += w
        out.append(acc / wt)
    return out


def blend_basis(a, b, w):
    la, qa, sa = a.decompose()
    lb, qb, sb = b.decompose()
    if qa.dot(qb) < 0:
        qb.negate()
    return Matrix.LocRotScale(la.lerp(lb, w), qa.slerp(qb, w), sa.lerp(sb, w))
