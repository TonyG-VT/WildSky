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


def rail_top(sp):
    """The rails' top end (round 6: they continue rail_above past the roof's top)."""
    return sp["roof_z"] + sp.get("rail_above", 0.0)


def rail_y(sp, x):
    """The centre line's y of the rail on side x (L: +Y, R: -Y)."""
    return sp["rail_y"] if x == "L" else -sp["rail_y"]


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
        top = rail_top(sp)                    # (round 6: past the roof's top by rail_above, one straight cylinder)
        o = _cyl("rail.%s" % ("L" if s > 0 else "R"), sp["rail_r"], top,
                 (sp["rung_x"], s * sp["rail_y"], top / 2), "Z", brass, coll)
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
    objs[0]["rail_top_m"] = rail_top(sp)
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
            self.items.append((nm, "cyl", (2, 0, 1, sp["rung_x"], s * sp["rail_y"], sp["rail_r"], 0.0, rail_top(sp))))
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
        """How deep each point is inside the solid (positive), or minus its true distance to the solid (negative).
        Inside a rung, rail or bracket the depth is radial, as the lead's referee measures it; outside, the
        distance runs to the nearest point of the finite cylinder (its round side or its end) or of the box."""
        if kind == "cyl":
            a, b, c, mb, mc, r, lo, hi = p
            radial = np.hypot(P[:, b] - mb, P[:, c] - mc) - r
            axial = np.maximum(lo - P[:, a], P[:, a] - hi)
            out = np.hypot(np.maximum(radial, 0.0), np.maximum(axial, 0.0))
            return np.where(axial <= 0.0, -radial, -out)
        lo, hi = p
        q = np.maximum(lo - P, P - hi)
        out = np.linalg.norm(np.maximum(q, 0.0), axis=1)
        return np.where(q.max(1) < 0.0, -q.max(1), -out)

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
        # the pole lies on the shoulder-to-target line: bend toward whichever world axis is least along that line
        # (never a zero vector, which would put the middle joint on the line)
        ref = min((Vector((0.0, 0.0, -1.0)), Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))),
                  key=lambda v: abs(v.dot(ax)))
        pole = ref - ax * ref.dot(ax)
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


def unwrap(ang, prev):
    """ang (radians) moved by whole turns to lie within half a turn of prev (None: as it is)."""
    if prev is None:
        return ang
    while ang - prev > math.pi:
        ang -= 2.0 * math.pi
    while ang - prev < -math.pi:
        ang += 2.0 * math.pi
    return ang


def _frame(a, b):
    """The rotation whose X column is a and whose Y column is b made square to a (both unit vectors)."""
    a = a.normalized()
    b = (b - a * b.dot(a)).normalized()
    return Matrix((a, b, a.cross(b))).transposed()


def rest_world_rot(sk, n):
    return (sk.W @ sk.rest[n]).to_quaternion().normalized()


def arm_rest(sk, rig, x):
    """The arm's rest directions (world): upper arm, forearm (shoulder to elbow, elbow to wrist)."""
    Mr = {n: sk.W @ sk.rest[n] for n in (rig.b(x, "upperarm"), rig.b(x, "forearm"), rig.b(x, "hand"))}
    u0 = (Mr[rig.b(x, "forearm")].translation - Mr[rig.b(x, "upperarm")].translation).normalized()
    f0 = (Mr[rig.b(x, "hand")].translation - Mr[rig.b(x, "forearm")].translation).normalized()
    return u0, f0


def wrist_angles(sk, M, rig, x, hinge0, prev_turn=None, info=None):
    """The wrist's three angles in degrees, and the forearm's turn unwrapped against prev_turn (degrees):
    turn: the forearm's pronation (+) or supination (-) from anatomical neutral, measured against the elbow's hinge
      as the upper arm carries it (hinge0: the hinge axis at rest, world; the rest pose, arms out with the palms down
      and the thumbs forward, is the neutral mid-position), so a forearm bone rolled about its own axis still counts;
    extension (+) / flexion (-): the hand bent toward its back / its palm, from the rest pose;
    side bend: + toward the thumb (radial), - toward the little finger (ulnar), from the rest pose.
    The neutral (round 5) is the rest forearm bent about the elbow's hinge (hinge0, carried by the upper arm) by the
    elbow's own bend, and any small rest of the forearm's direction out of the hinge's plane taken by the shortest
    turn; info (a dict), when given, gets off_hinge_deg: how far the forearm lies out of the hinge's plane (beyond
    its rest offset). The hand's turn away from that neutral is split into a twist about the forearm (the turn)
    and a swing (the wrist's bend), and the swing is read in the twisted hand's own axes (PalmSocket: +Z out of the
    palm, +Y toward the fingers, +X toward the thumb on the right hand and the little finger on the left)."""
    ua, fa, h, ps = rig.b(x, "upperarm"), rig.b(x, "forearm"), rig.b(x, "hand"), rig.b(x, "palm_socket")
    Ru0, Rh0, Rs0 = rest_world_rot(sk, ua), rest_world_rot(sk, h), rest_world_rot(sk, ps)
    u0, f0 = arm_rest(sk, rig, x)
    A = rot_of(M[ua]) @ Ru0.inverted()                   # the upper arm's turn from rest
    f = (M[h].translation - M[fa].translation).normalized()
    fr = A.inverted() @ f                                # the forearm's direction in the carried rest frame
    h0 = Vector(hinge0).normalized()
    f0p, frp = f0 - h0 * f0.dot(h0), fr - h0 * fr.dot(h0)
    if f0p.length > 1e-6 and frp.length > 1e-6:
        f0p.normalize()
        frp.normalize()
        th = math.atan2(f0p.cross(frp).dot(h0), max(-1.0, min(1.0, f0p.dot(frp))))
        bend = Quaternion(h0, th)                        # the elbow's bend about its hinge
    else:
        bend = Quaternion()
    f1 = bend @ f0
    N = A @ f1.rotation_difference(fr) @ bend            # neutral: the rest forearm bent about the hinge, unrolled
    if info is not None:
        info["off_hinge_deg"] = round(math.degrees(abs(math.asin(max(-1.0, min(1.0, fr.dot(h0)))) -
                                                       math.asin(max(-1.0, min(1.0, f0.dot(h0)))))), 2)
    D = N.inverted() @ rot_of(M[h]) @ Rh0.inverted()     # the hand's turn from that neutral (rest world axes)
    tw = 2.0 * math.atan2(Vector((D.x, D.y, D.z)).dot(f0), D.w)
    tw = (tw + math.pi) % (2 * math.pi) - math.pi
    sgn = 1.0 if x == "L" else -1.0                      # (+ about the forearm's own direction is pronation on the
    if prev_turn is not None:                            #  left arm and supination on the right)
        tw = unwrap(tw, math.radians(prev_turn) * sgn)
    Tw = Quaternion(f0, tw)
    swing = D @ Tw.inverted()
    n_t = Tw @ (Rs0 @ Vector((0, 0, 1)))
    th_t = Tw @ (Rs0 @ Vector((1, 0, 0))) * (1 if x == "R" else -1)
    fw_t = Tw @ (Rs0 @ Vector((0, 1, 0)))
    v = swing @ fw_t
    ext = math.degrees(math.atan2(-v.dot(n_t), v.dot(fw_t)))
    side = math.degrees(math.atan2(v.dot(th_t), v.dot(fw_t)))
    return math.degrees(tw) * sgn, ext, side


def rig_forward(rig):
    """The rig map's forward at rest as a world vector (+X for the studio's characters)."""
    return {"+X": Vector((1.0, 0.0, 0.0)), "-X": Vector((-1.0, 0.0, 0.0)), "+Y": Vector((0.0, 1.0, 0.0)),
            "-Y": Vector((0.0, -1.0, 0.0))}[rig.spec.get("forward", "+X")]


def head_tilt(sk, M, rig):
    """The head's tilt back against the chest, in degrees from the rest pose (round 6): the head's turn relative to
    the top spine bone, applied to the face's rest direction (the rig map's forward), read as its pitch up (+: tilted
    back, chin up) in the chest's own rest frame. Round 8 (Grok round 7): the face's horizontal part keeps its sign
    (negative once the face points behind the chest), so a head thrown back past vertical reads past 90 degrees, not
    as a smaller tilt, and a cap on it keeps pushing."""
    ch, hd = rig.spine[-1], rig.head
    Rc = rot_of(M[ch]) @ rest_world_rot(sk, ch).inverted()
    Rh = rot_of(M[hd]) @ rest_world_rot(sk, hd).inverted()
    f = rig_forward(rig)
    v = (Rc.inverted() @ Rh) @ f
    hz = math.hypot(v.x, v.y)
    if v.x * f.x + v.y * f.y < 0.0:
        hz = -hz
    return math.degrees(math.atan2(v.z, hz if abs(hz) > 1e-9 else 1e-9))


def trunk_lean(M, rig):
    """The trunk's lean (round 8, the brief's section 1.7): the angle in degrees of the line from the hips' joint to the
    neck from the vertical, in any direction, and the direction it leans toward (deg about +Z, 0 toward +X)."""
    v = M[rig.neck[0]].translation - M[rig.hips].translation
    return math.degrees(math.atan2(math.hypot(v.x, v.y), v.z)), math.degrees(math.atan2(v.y, v.x))


def chest_side(sk, M, rig):
    """The chest's own side axis (round 7, Grok round 6 finding 4): the rest left-right axis carried by the top spine
    bone's turn from rest, for tilting the head about the chest rather than world Y."""
    ch = rig.spine[-1]
    Rc = rot_of(M[ch]) @ rest_world_rot(sk, ch).inverted()
    f = rig_forward(rig)
    side = Vector((0.0, 0.0, 1.0)).cross(f).normalized()          # (+Y for a +X-facing rig: its left)
    return (Rc @ side).normalized()


SHOULDER_EXT_MAX = 45.0   # deg (round 7, Gemini round 6 F6): the upper arm at most this far behind the trunk's line (the
#                           shoulder's extension); round 8: at any elbow height


def shoulder_extension(sk, M, rig, x, elbow=None):
    """(deg, applies): the shoulder's extension, how far the upper arm (shoulder to elbow) has swung back behind the
    trunk's frontal plane, at any elbow height (round 8, Grok round 7: round 7 took asin of the part behind that plane,
    which stops at 90, and only with the elbow below the shoulder, so an arm thrown back with the elbow up passed).
    In the trunk's own frame (its line, neck to hips, pointing down; the chest's forward; their side axis): the arm's
    elevation from hanging along the trunk (0 down, 90 level, 180 up), times the sine of how far its swing plane turns
    from the side toward the back. An arm swung straight back reads its elevation (45 down and back, 90 level, 135 back
    and up), an arm out to the side reads near 0 however high, and the two blend smoothly between. applies: the elbow
    behind the trunk's frontal plane (an arm forward of it is flexed, not extended). elbow: an elbow position to test
    instead of the pose's own (a planner's estimate)."""
    S = M[rig.b(x, "upperarm")].translation
    E = M[rig.b(x, "forearm")].translation if elbow is None else elbow
    u = E - S
    if u.length < 1e-9:
        return 0.0, False
    u.normalize()
    down = M[rig.hips].translation - M[rig.neck[0]].translation
    down = down.normalized() if down.length > 1e-9 else Vector((0.0, 0.0, -1.0))
    ch = rig.spine[-1]
    fwd = (rot_of(M[ch]) @ rest_world_rot(sk, ch).inverted()) @ rig_forward(rig)
    fwd = fwd - down * fwd.dot(down)
    if fwd.length < 1e-9:
        return 0.0, False
    fwd.normalize()
    back, a = -u.dot(fwd), u.dot(down)
    side = (u - down * a + fwd * back).length
    elev = math.degrees(math.acos(max(-1.0, min(1.0, a))))
    turn = back / math.hypot(back, side) if math.hypot(back, side) > 1e-9 else 0.0
    return elev * turn, back > 0.0


def capture_head_tilts(sk, rig, act, times, fps_in):
    """The capture's own head tilt (head_tilt) at each time (seconds) of a raw retargeted action (round 7): what the
    head did before the fit changed anything."""
    if not times:
        return []
    out = []
    for b in read_action(act, sk.names, times, fps_in):
        out.append(round(head_tilt(sk, sk.world(b), rig), 2))
    return out


def solve_arm(sk, M, basis, rig, x, pos, rot, pole, hinge0, soft=0.9985):
    """Two-bone IK for an arm with an anatomical elbow: the hand's head to pos (then its world rotation to rot), the
    elbow bent toward the world point pole, the forearm turned from the upper arm about the elbow's hinge only (no
    roll at the elbow: the forearm's turn goes to the twist bones, share_twist). The upper arm's roll about its own
    line follows from where the elbow points (the humerus turns at the shoulder). Returns (reach ratio, miss)."""
    ua, fa, h = rig.b(x, "upperarm"), rig.b(x, "forearm"), rig.b(x, "hand")
    S = M[ua].translation.copy()
    L1 = (M[fa].translation - S).length
    L2 = (M[h].translation - M[fa].translation).length
    E, Wp, ratio = two_bone(S, pole, pos, L1, L2, soft)
    u, f = (E - S).normalized(), (Wp - E).normalized()
    n = u.cross(f)
    if n.length < 1e-4:                                  # (nearly straight: the hinge from the bend's plane)
        pd = pole - S
        n = u.cross(pd - u * pd.dot(u))
    n.normalize()
    u0, f0 = arm_rest(sk, rig, x)
    A = _frame(u, n) @ _frame(u0, hinge0).inverted()
    Bf = _frame(f, n) @ _frame(f0, hinge0).inverted()
    sk.set_world(M, basis, ua, sk.compose(S, (A.to_quaternion() @ rest_world_rot(sk, ua)).normalized()))
    sk.set_world(M, basis, fa, sk.compose(M[fa].translation.copy(),
                                          (Bf.to_quaternion() @ rest_world_rot(sk, fa)).normalized()))
    if rot is not None:
        sk.set_world(M, basis, h, sk.compose(M[h].translation.copy(), rot))
    return ratio, (M[h].translation - pos).length


def share_twist(sk, M, basis, rig, x, share=(0.5, 0.5), prev=None):
    """The hand's turn about the forearm shared with the forearm twist bones (half each, the second on top of the
    first), as the kit's clips do (characters README, hand IK step 4). The hand itself does not move. prev: the
    angle this side had on the previous frame (radians), so the turn stays continuous instead of flipping by a
    whole turn where it passes half a turn (as the studio's own bake does, tools-art/hands.py). Returns the angle
    (radians)."""
    fa, h = rig.b(x, "forearm"), rig.b(x, "hand")
    q = rot_of(M[fa]).inverted() @ rot_of(M[h])
    q0 = (sk.rest[fa].inverted() @ sk.rest[h]).to_quaternion()
    d = q @ q0.inverted()
    ang = 2.0 * math.atan2(d.y, d.w)
    ang = unwrap((ang + math.pi) % (2 * math.pi) - math.pi, prev)
    tw = rig.b(x, "forearm_twist")
    for t, f in zip(tw, share):
        axis_arm = sk.rest[fa].to_3x3() @ Vector((0, 1, 0))
        axis_local = (sk.rest[t].to_3x3().inverted() @ axis_arm).normalized()
        b = basis[t]
        basis[t] = Matrix.Translation(b.translation) @ Quaternion(axis_local, ang * f).to_matrix().to_4x4()
    sk.subtree(M, basis, fa)
    return ang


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


class Mass:
    """The body's centre of mass from its skin, at uniform density: the skin is one closed surface, so the volume
    it encloses and that volume's centroid come from the signed tetrahedra its triangles make with one point (the
    divergence theorem). closure_mm says how closed the skin really is: the centre found from two points a metre
    apart (identical for a closed surface)."""

    def __init__(self, mesh):
        me = mesh.data
        me.calc_loop_triangles()
        self.tris = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
        # glTF splits vertices where the texture or the shading changes, so the edges are counted on the vertices
        # welded by position (to 0.01 mm): what matters for the volume is whether the surface is closed in space
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        _, weld = np.unique(np.round(co.reshape(-1, 3) * 1e5).astype(np.int64), axis=0, return_inverse=True)
        weld = weld.ravel()
        T = weld[self.tris]
        directed = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        directed = directed[directed[:, 0] != directed[:, 1]]
        e = np.sort(directed, axis=1)
        u, inv, cnt = np.unique(e, axis=0, return_inverse=True, return_counts=True)
        self.edges = len(cnt)
        self.open_edges = int((cnt == 1).sum())
        self.nonmanifold_edges = int((cnt > 2).sum())
        # the few holes are capped: each loop of open edges closed by a fan to the loop's own centre (frame by
        # frame), so the surface is closed and the volume and its centre don't depend on the reference point
        rep = np.zeros(weld.max() + 1, dtype=np.int64)
        rep[weld] = np.arange(len(weld))                 # one original vertex per welded point
        open_d = directed[(cnt == 1)[inv.ravel()]]       # open edges, in their triangle's winding
        par = {}

        def find(a):
            while par.setdefault(a, a) != a:
                par[a] = par[par[a]]
                a = par[a]
            return a
        for a, b in open_d:
            ra, rb = find(int(a)), find(int(b))
            if ra != rb:
                par[ra] = rb
        loops = {}
        for a, b in open_d:
            loops.setdefault(find(int(a)), []).append((rep[b], rep[a]))     # reversed: the cap faces outward
        self.caps = [(np.array(sorted({v for ed in eds for v in ed})), np.array(eds)) for eds in loops.values()]

    def volume_centre(self, P, origin=None):
        o = P.mean(0) if origin is None else np.asarray(origin, dtype=float)
        a, b, c = P[self.tris[:, 0]] - o, P[self.tris[:, 1]] - o, P[self.tris[:, 2]] - o
        v = np.einsum("ij,ij->i", a, np.cross(b, c)) / 6.0
        cen = (a + b + c) / 4.0
        for verts, eds in self.caps:
            m = P[verts].mean(0) - o
            ca, cb = P[eds[:, 0]] - o, P[eds[:, 1]] - o
            cm = np.broadcast_to(m, ca.shape)
            vc = np.einsum("ij,ij->i", ca, np.cross(cb, cm)) / 6.0
            v = np.concatenate([v, vc])
            cen = np.concatenate([cen, (ca + cb + cm) / 4.0])
        V = float(v.sum())
        return V, (v[:, None] * cen).sum(0) / V + o

    def com(self, P):
        return self.volume_centre(P)[1]

    def closure_mm(self, P, reach=0.25):
        """How far the centre moves when the reference point moves `reach` along each axis from the body's own
        centre (zero for a closed, consistently wound surface; the error the centre carries at the body's scale)."""
        _, c1 = self.volume_centre(P)
        worst = 0.0
        for k in range(3):
            for s in (-1.0, 1.0):
                d = np.zeros(3)
                d[k] = s * reach
                _, c2 = self.volume_centre(P, P.mean(0) + d)
                worst = max(worst, float(np.linalg.norm(c1 - c2)))
        return 1000.0 * worst

    def part_volumes(self, P, part_of_vertex):
        """Each body part's share of the volume: its triangles (by their first vertex's part) closed by a fan to
        the centre of the part's own open edge (an estimate: a part cut from the skin is not closed by itself)."""
        out = {}
        labels = part_of_vertex[self.tris[:, 0]]
        for part in np.unique(labels):
            T = self.tris[labels == part]
            e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1)
            u, cnt = np.unique(e, axis=0, return_counts=True)
            rim = np.unique(u[cnt == 1].ravel())
            o = P[rim].mean(0) if len(rim) else P[np.unique(T)].mean(0)
            a, b, c = P[T[:, 0]] - o, P[T[:, 1]] - o, P[T[:, 2]] - o
            out[str(part)] = abs(float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0))
        return out


def hand_triangles(mesh, mask):
    """The skin's triangles whose three corners are all in mask (the hand and its fingers)."""
    me = mesh.data
    me.calc_loop_triangles()
    T = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
    return T[mask[T].all(1)]


def enclosure(P, tris, a0, ax, r, s_lo, s_hi, slices=9, dirs=72, band_in=0.002, band_out=0.005, tree=None):
    """How much of a rung (axis through a0 along ax, radius r) a hand's skin wraps: in `slices` cross-sections of
    the rung between s_lo and s_hi (distances along ax from a0, the hand's index and little-finger knuckles), the
    share of `dirs` directions round the axis in which a ray from the axis first meets the hand's skin between
    band_in inside the rung's surface and band_out outside it (round 5: a first hit deeper inside the rung, or no
    hit within the band, does not count). Returns (mean share over the slices, the smallest slice's share, the share
    of directions covered in any slice, per-slice shares). tree: a BVH tree of the same skin already built (P and
    tris are then not read)."""
    if tree is None:
        from mathutils.bvhtree import BVHTree
        used = np.unique(tris)
        remap = -np.ones(len(P), dtype=np.int64)
        remap[used] = np.arange(len(used))
        tree = BVHTree.FromPolygons(P[used].tolist(), remap[tris].tolist(), all_triangles=True)
    ax = Vector(ax).normalized()
    e1 = ax.orthogonal().normalized()
    e2 = ax.cross(e1).normalized()
    a0 = Vector(a0)
    shares, hit_any = [], np.zeros(dirs, dtype=bool)
    for i in range(slices):
        s = s_lo + (s_hi - s_lo) * (i + 0.5) / slices
        o = a0 + ax * s
        hits = np.zeros(dirs, dtype=bool)
        for j in range(dirs):
            th = 2.0 * math.pi * j / dirs
            d = e1 * math.cos(th) + e2 * math.sin(th)
            loc, _, _, dist = tree.ray_cast(o, d, r + band_out)
            hits[j] = loc is not None and dist >= r - band_in
        shares.append(float(hits.mean()))
        hit_any |= hits
    return float(np.mean(shares)), float(min(shares)), float(hit_any.mean()), shares


def readme_grip_bars(readme, char_name):
    """The grip bar of hand_grip for each hand of a character, from the character kit's README (the table under
    "Sockets": the bar's centre line point and direction in each PalmSocket's axes), or None when the README has no
    column for this character. {"L": (centre, direction), "R": ...}."""
    if not os.path.exists(readme):
        return None
    head, pts, dirs = None, None, None
    for line in open(readme):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 3:
            continue
        low = [c.lower() for c in cells]
        if head is None and any(c.endswith(" left") for c in low[1:]) and any(c.endswith(" right") for c in low[1:]):
            head = low
        elif head is not None and "hand_grip" in low[0] and "bar" in low[0] and "centre line" in low[0]:
            pts = cells
        elif head is not None and pts is not None and dirs is None and low[0].startswith("the bar's direction"):
            dirs = cells
    if head is None or pts is None or dirs is None:
        return None

    def vec(s):
        return [float(v) for v in s.strip("() ").split(",")]
    out = {}
    for i, h in enumerate(head):
        for side, word in (("L", " left"), ("R", " right")):
            if h == char_name.lower() + word:
                out[side] = (vec(pts[i]), vec(dirs[i]))
    return out if len(out) == 2 else None


def readme_press(readme, char_name):
    """hand_flat_press's surface for each hand of a character, from the same README table: the direction straight
    into the surface (PalmSocket axes) and how far the socket is short of the surface (metres; negative: into it).
    {"L": (direction, short_m), "R": ...} or None."""
    if not os.path.exists(readme):
        return None
    head, dirs, dist = None, None, None
    for line in open(readme):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 3:
            continue
        low = [c.lower() for c in cells]
        if head is None and any(c.endswith(" left") for c in low[1:]) and any(c.endswith(" right") for c in low[1:]):
            head = low
        elif head is not None and "hand_flat_press" in low[0] and "into the surface" in low[0]:
            dirs = cells
        elif head is not None and dirs is not None and dist is None and "distance from that surface" in low[0]:
            dist = cells
    if head is None or dirs is None or dist is None:
        return None

    def vec(s):
        return [float(v) for v in s.strip("() ").split(",")]

    def short(s):
        v = float(s.split()[0]) / 1000.0
        return -v if "into" in s else v
    out = {}
    for i, h in enumerate(head):
        for side, word in (("L", " left"), ("R", " right")):
            if h == char_name.lower() + word:
                out[side] = (vec(dirs[i]), short(dist[i]))
    return out if len(out) == 2 else None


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
