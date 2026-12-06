# Carry animations from one skeleton onto another that shares its body bone names.
#
# Made for Rafi: his emotive animations exist only on his Tripo rig v1.0 (no finger bones), because
# Tripo's v1.0 preset library has them and v3.0's doesn't. His rig v3.0 (15 finger bones a hand) was fitted
# to the same mesh. The two rigs share 24 body bone names, but not their rest orientations, rolls or joint
# positions (measured on Rafi's raw 0.98 m files): v3.0's hip joint sits 1.5 cm higher and its spine and neck
# joints 4-7 cm higher; its ankles 5.4 cm higher (v1.0's foot joint is 2 cm off the floor, under the heel);
# its shoulder, elbow and wrist joints up to 2.4 cm off (v1.0's arms aren't even symmetric: its right forearm
# is 1.6 cm shorter than its left). v3.0's root bone is BoneRoot, at hip height, where v1.0's is Root, on the
# floor. In both rigs' presets only the Hip translates, the root bone only turns about the vertical, and no
# twist, share, face or eye bone ever moves.
#
# Method, at every key time of each source action (all in armature space, so object scale and placement
# don't matter):
#   * Each shared body bone gets the source bone's rotation away from its rest pose, applied to the
#     target bone's own rest orientation. Rolls and axis conventions drop out, and a source pose at rest
#     gives the target exactly at rest, so the shared mesh keeps its bind shape.
#   * The topmost shared bone (Hip) carries the source hip's whole rigid motion: its translation (times
#     hip_scale) and its rotation about the source's own hip joint, so the pelvis moves exactly as it did
#     on the source although the two hip joints sit 2.4 cm apart. Whatever the source root bone did (turns,
#     shifts) is folded in, and the target's root bone stays at rest.
#   * With mesh_fit (the default, when both rigs deform the same mesh), the feet and toes don't copy the
#     source bones' rotations: each takes the rigid motion that best fits what the source animation does
#     to its own patch of mesh. The rigs cut the boot in different places (v1.0: heel half and front
#     half, ankle joint 2 cm off the floor; v3.0: ankle to ball, and the toe cap), so copied rotations
#     bent v3.0's boot at the wrong place and pushed its toe into the floor.
#   * With spine_aim (the default), the lower spine and the neck are turned so the chest and head
#     joints point where the source carries them (v3.0's higher spine joints would otherwise put the
#     head up to 6 cm off in deep bends); the chest and head keep the source's orientation.
#   * With limb_ik (the default), each arm and leg is then bent with a two-bone solve so the hand and
#     foot follow the source hand and foot rigidly: feet stay where they were planted and hands meet
#     where they met (a clap, hands on hips), despite the different elbow, knee, wrist and ankle
#     positions. The hand and foot keep the source's orientation; the elbow and knee bend in the plane
#     the rotation transfer gave them (where that chain is nearly straight and gives no clear plane, in
#     the target's own rest bend, turned with the upper bone). The reach is soft (SOFT_IK): near full
#     stretch the hand or foot eases off along the limb instead of locking it straight, so an elbow keeps
#     at least 9 degrees of bend and a knee 2, and a target passing in and out of reach never snaps the
#     elbow or knee straight and bent again from one frame to the next.
#   * Arm and leg twist bones (Tripo's presets never turn them), share bones, face and eye bones, and any
#     other bone the source lacks are keyed at rest. Finger bones are left unkeyed for the hand system.
#
# Use from another Blender script (character_kit.py), after importing the character's own rig-v3.0 file(s)
# and before anything that reads or exports the actions (push, hands, NLA tracks, scale, export). Blender
# doesn't put a --python script's own folder on sys.path, so first:
#   sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # tools/art
#   import retarget
# then either, one call per source file (imports it, retargets, removes everything the import brought):
#   new = retarget.retarget_file(SOURCE_GLB, dst_arm, action_names=None, skip_existing=True)
# or, with a source armature already imported after the target's own files:
#   new = retarget.retarget(src_arm, dst_arm, action_names=None, skip_existing=True, cleanup=True)
# Both return the new actions, named like the source's. Source actions whose names the file already has
# (Rafi's native v3.0 idle, run, walk, and any action left unattached by character_kit's extra files) are
# skipped; skip_existing=False brings them in as idle_v1, run_v1, walk_v1 (the suffix argument). Without
# cleanup the source armature and its actions stay in the file, and character_kit, which exports every
# action in the file, would write the v1.0 clips onto the v3.0 skeleton. Each new action has one slot, made
# for dst_arm (so act.slots[0] is right for an NLA strip), and a muted NLA track on dst_arm. The new actions
# carry no finger keys: Blender's glTF exporter writes every bone, so unless the hand system keys the
# fingers they export straight, at rest.
#
# Test from the command line (prints, per action, how far the target's head, hands and feet stray from
# the source's; optionally writes a GLB):
#   Blender -b --factory-startup --python tools/art/retarget.py -- --into TARGET.glb --from SOURCE.glb
#       [--from MORE.glb] [--actions a,b] [--bring-existing] [--hip-scale auto|hips|N] [--no-ik] [--no-aim]
#       [--no-fit] [--out OUT.glb [--height METRES]]
import math
import os
import re
import sys

import bpy
from bpy_extras import anim_utils
from mathutils import Matrix, Quaternion, Vector, kdtree

FINGERS = ("Thumb", "Index", "Mid", "Ring", "Pinky")
LIMBS = (("L_Upperarm", "L_Forearm", "L_Hand"), ("R_Upperarm", "R_Forearm", "R_Hand"),
         ("L_Thigh", "L_Calf", "L_Foot"), ("R_Thigh", "R_Calf", "R_Foot"))
AIMS = (("Waist", "Spine01", "Spine02"), ("NeckTwist01", "NeckTwist02", "Head"))
FIT_DEFAULT = ("L_Foot", "L_ToeBase", "R_Foot", "R_ToeBase")  # where Rafi's two rigs cut the body differently
MARKERS = ("Hip", "Spine02", "Head", "L_Hand", "R_Hand", "L_Foot", "R_Foot")
_DUP = re.compile(r"\.\d{3}$")
_LINEAR = 1  # the 'LINEAR' value of a keyframe's interpolation enum, for foreach_set


def base_name(name):
    """An animation's own name: Blender adds .001, .002 when a later file brings a name already taken."""
    return _DUP.sub("", name)


def is_finger(name):
    return name[:2] in ("L_", "R_") and name[2:].rstrip("0123456789") in FINGERS


def kept_at_rest(name):
    """Bones Tripo's presets never turn: arm and leg twist bones, and the elbow and knee share bones."""
    return ("Twist" in name and not name.startswith("Neck")) or "ShareBone" in name


def armature_actions(arm):
    """The actions attached to arm: its active action, then each NLA strip's.

    Blender's glTF importer puts every animation of a file on its own muted NLA track, so these are the
    animations that came in with that armature's file.
    """
    ad = arm.animation_data
    out = []
    if ad:
        if ad.action:
            out.append(ad.action)
        for tr in ad.nla_tracks:
            for st in tr.strips:
                if st.action and st.action not in out:
                    out.append(st.action)
    return out


def target_action_names(arm):
    """Names (without .001 endings) of the actions the target already has: those attached to it or made for
    it, and those attached to no armature at all. character_kit.py keeps the actions of the extra files whose
    objects it deletes, unattached, and exports every action in the file, so those count as the target's."""
    names = {base_name(a.name) for a in armature_actions(arm)}
    ident = "OB" + arm.name
    elsewhere = set()  # actions of other armatures still in the file (the sources)
    for o in bpy.data.objects:
        if o.type == "ARMATURE" and o is not arm:
            elsewhere.update(armature_actions(o))
    for a in bpy.data.actions:
        if any(s.identifier == ident for s in a.slots) or a not in elsewhere:
            names.add(base_name(a.name))
    return names


def _slot_for(action, arm):
    """The action's slot meant for arm (by identifier), else its first slot."""
    ident = "OB" + arm.name
    for s in action.slots:
        if s.identifier == ident:
            return s
    return action.slots[0] if len(action.slots) else None


def _assign(arm, action):
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = action
    if action is not None and hasattr(ad, "action_slot"):
        slot = _slot_for(action, arm)
        if slot is not None:
            ad.action_slot = slot


def _channels(action):
    out = []
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out += list(cb.fcurves)
    return out


def _key_times(action):
    """Every key time in the action. Sparse actions also get every whole frame, so curves between
    keys survive the (non-linear) transfer."""
    times = set()
    for fc in _channels(action):
        for k in fc.keyframe_points:
            times.add(round(k.co[0], 4))
    times = sorted(times)
    if len(times) > 1 and (times[-1] - times[0]) / (len(times) - 1) > 1.0:
        f0, f1 = times[0], times[-1]
        times = sorted(set(times) | {float(f) for f in range(math.ceil(f0), math.floor(f1) + 1)})
    return times


def _translating_bones(action):
    """Bones whose location channels are not all zero."""
    out = set()
    for fc in _channels(action):
        if fc.data_path.startswith('pose.bones["') and fc.data_path.endswith(".location"):
            if any(abs(k.co[1]) > 1e-5 for k in fc.keyframe_points):
                out.add(fc.data_path.split('"')[1])
    return out


def skinned_meshes(arm):
    return [o for o in bpy.data.objects if o.type == "MESH"
            and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers)]


def rest_height(arm):
    """Height of the meshes arm deforms, at rest, in arm's own (unscaled) space; None if it has none."""
    meshes = skinned_meshes(arm)
    if not meshes:
        return None
    to_arm = arm.matrix_world.inverted()
    lo, hi = math.inf, -math.inf
    for o in meshes:
        m = to_arm @ o.matrix_world
        r = m[2]
        n = len(o.data.vertices)
        co = [0.0] * (3 * n)
        o.data.vertices.foreach_get("co", co)
        for i in range(0, 3 * n, 3):
            z = r[0] * co[i] + r[1] * co[i + 1] + r[2] * co[i + 2] + r[3]
            lo, hi = min(lo, z), max(hi, z)
    return hi - lo


def auto_hip_scale(src_arm, dst_arm, hip="Hip", how="auto"):
    """The factor for the hip's travel. "auto": the ratio of the two rest mesh heights (exactly 1.0 for two
    rigs of the same mesh, as Rafi's are: the body is the same size, so the pelvis must travel the same
    distance), or of the hip bones' heights when either armature deforms no mesh. "hips": the ratio of the
    hip bones' heights, for rigs fitted to different bodies (on Rafi's two rigs it would be 1.0295, because
    v3.0 puts the hip joint 1.5 cm higher inside the same body, and would make every step 3% longer)."""
    hs, hd = (rest_height(src_arm), rest_height(dst_arm)) if how == "auto" else (None, None)
    if hs and hd:
        return hd / hs, f"rest mesh heights {hd:.4f} / {hs:.4f}"
    zs = src_arm.data.bones[hip].head_local.z
    zd = dst_arm.data.bones[hip].head_local.z
    return zd / zs, f"{hip} heights {zd:.4f} / {zs:.4f}"


class _Rest:
    """An armature's rest pose, in armature space."""

    def __init__(self, arm):
        self.arm = arm
        self.order = []  # parents before children

        def walk(b):
            self.order.append(b.name)
            for c in b.children:
                walk(c)

        for b in arm.data.bones:
            if b.parent is None:
                walk(b)
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
        self.mat = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        self.rot = {n: m.to_quaternion() for n, m in self.mat.items()}
        self.head = {n: m.translation.copy() for n, m in self.mat.items()}
        self.rel = {n: (self.mat[p].inverted() @ self.mat[n] if p else self.mat[n].copy())
                    for n, p in self.parent.items()}


class _Plan:
    """What happens to each target bone."""

    def __init__(self, rs, rd):
        shared = set(rs.mat) & set(rd.mat)
        self.follow = [n for n in rd.order if n in shared and not is_finger(n) and not kept_at_rest(n)]
        follow = set(self.follow)
        self.fingers = [n for n in rd.order if is_finger(n)]
        self.rest = [n for n in rd.order if n not in follow and not is_finger(n)]
        self.top = set()
        for n in self.follow:  # follow bones with no follow bone above them in the target
            p = rd.parent[n]
            while p and p not in follow:
                p = rd.parent[p]
            if p is None:
                self.top.add(n)
        self.limbs = [l for l in LIMBS if all(b in follow for b in l)
                      and rd.parent[l[1]] == l[0] and rd.parent[l[2]] == l[1]]
        self.limb_of = {l[0]: l for l in self.limbs}
        self.aims = [c for c in AIMS if all(b in follow for b in c)
                     and rd.parent[c[1]] == c[0] and rd.parent[c[2]] == c[1]]
        self.aim_of = {c[0]: c for c in self.aims}


def _carry(Ms, dq, rs, rd, n, k):
    """Where the target's rest head of bone n goes when moved rigidly with source bone n (translation
    scaled by k about the armature origin)."""
    return k * Ms[n].translation + dq[n] @ (rd.head[n] - k * rs.head[n])


def _max_eigvec4(N):
    """Eigenvector of the largest eigenvalue of a symmetric 4x4 matrix (cyclic Jacobi)."""
    a = [list(r) for r in N]
    v = [[float(i == j) for j in range(4)] for i in range(4)]
    for _ in range(60):
        if sum(a[i][j] * a[i][j] for i in range(4) for j in range(4) if i != j) < 1e-24:
            break
        for p in range(3):
            for q in range(p + 1, 4):
                if abs(a[p][q]) < 1e-300:
                    continue
                th = (a[q][q] - a[p][p]) / (2 * a[p][q])
                t = (1.0 if th >= 0 else -1.0) / (abs(th) + math.sqrt(th * th + 1))
                c = 1 / math.sqrt(t * t + 1)
                s = t * c
                for r in range(4):
                    arp, arq = a[r][p], a[r][q]
                    a[r][p], a[r][q] = c * arp - s * arq, s * arp + c * arq
                for r in range(4):
                    apr, aqr = a[p][r], a[q][r]
                    a[p][r], a[q][r] = c * apr - s * aqr, s * apr + c * aqr
                for r in range(4):
                    vrp, vrq = v[r][p], v[r][q]
                    v[r][p], v[r][q] = c * vrp - s * vrq, s * vrp + c * vrq
    i = max(range(4), key=lambda i: a[i][i])
    return [v[r][i] for r in range(4)]


def best_rotation(ps, qs, ws):
    """The rotation that best carries points ps onto qs (weighted, about their centroids; Horn's
    quaternion method). Returns (rotation, centroid of ps, centroid of qs)."""
    wsum = sum(ws)
    pc = sum((p * w for p, w in zip(ps, ws)), Vector()) / wsum
    qc = sum((q * w for q, w in zip(qs, ws)), Vector()) / wsum
    S = [[0.0] * 3 for _ in range(3)]
    for p, q, w in zip(ps, qs, ws):
        a, b = (p - pc) * w, q - qc
        for i in range(3):
            for j in range(3):
                S[i][j] += a[i] * b[j]
    (xx, xy, xz), (yx, yy, yz), (zx, zy, zz) = S
    N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx],
         [yz - zy, xx - yy - zz, xy + yx, zx + xz],
         [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
         [xy - yx, zx + xz, yz + zy, -xx - yy + zz]]
    q = Quaternion(_max_eigvec4(N))
    q.normalize()
    return q, pc, qc


class _MeshFit:
    """Rigid fits of the target bones' patches of mesh to what the source animation does to them.

    Only when both armatures deform the same mesh (vertices matched by rest position). Each fitted bone's
    patch is the mesh it moves in the target, counting the twist, share, face and finger bones below it
    that stay at rest. Per frame, the source's own skinning (linear blend, as Blender's armature
    modifier does) gives where those vertices go, and the best rigid motion of the patch becomes the
    target bone's rotation and where its joint is carried. This matters where the two rigs cut the body
    in different places: Rafi's v1.0 foot bone is the heel half of the boot with its joint 2 cm off the
    floor and its toe bone the front half, while v3.0's foot bone runs ankle to ball and its toe bone is
    the toe cap; copying bone rotations bent v3.0's boot at the wrong place and pushed its toe into the
    floor. The spine and neck are cut differently too, but fitting them measured no better than the
    spine aim, so by default only the feet and toes are fitted.
    """

    def __init__(self, src_arm, dst_arm, rs, rd, plan, bones, max_pts=160, tol=5e-4):
        self.ok = False
        self.regions = {}
        ms, md = skinned_meshes(src_arm), skinned_meshes(dst_arm)
        if len(ms) != 1 or len(md) != 1:
            self.why = f"{len(ms)} source and {len(md)} target meshes"
            return
        ms, md = ms[0], md[0]
        to_s = src_arm.matrix_world.inverted() @ ms.matrix_world
        to_d = dst_arm.matrix_world.inverted() @ md.matrix_world
        ps = [to_s @ v.co for v in ms.data.vertices]
        pd = [to_d @ v.co for v in md.data.vertices]
        tree = kdtree.KDTree(len(ps))
        for i, p in enumerate(ps):
            tree.insert(p, i)
        tree.balance()
        match, far = [], 0
        for p in pd:
            _, j, d = tree.find(p)
            match.append(j)
            far += d > tol
        if far > 0.01 * len(pd):
            self.why = (f"meshes differ ({far} of {len(pd)} target vertices have no source vertex "
                        f"within {tol * 1000:g} mm)")
            return
        gs = {g.index: g.name for g in ms.vertex_groups}
        gd = {g.index: g.name for g in md.vertex_groups}
        children = {}
        for n, par in rd.parent.items():
            children.setdefault(par, []).append(n)
        follow = set(plan.follow)
        dverts = md.data.vertices
        sverts = ms.data.vertices
        self.src_bones = set()
        for n in bones:
            owners, stack = {n}, list(children.get(n, ()))
            while stack:  # bones below n that don't move on their own in the target
                c = stack.pop()
                if c not in follow:
                    owners.add(c)
                    stack += children.get(c, ())
            wts = []
            for i, v in enumerate(dverts):
                w = sum(g.weight for g in v.groups if gd.get(g.group) in owners)
                if w > 0.05:
                    wts.append((i, w))
            core = [iw for iw in wts if iw[1] >= 0.3]
            pick = core if len(core) >= 12 else wts
            if len(pick) < 6:
                continue
            if len(pick) > max_pts:
                pick = pick[::math.ceil(len(pick) / max_pts)]
            pts = []
            for i, w in pick:
                j = match[i]
                infl = [(gs[g.group], g.weight) for g in sverts[j].groups
                        if gs.get(g.group) in rs.mat and g.weight > 1e-4]
                tot = sum(x for _, x in infl)
                if tot <= 0:
                    continue
                infl = [(b, x / tot) for b, x in infl]
                self.src_bones |= {b for b, _ in infl}
                pts.append((pd[i], ps[j], w, infl))
            if len(pts) >= 6:
                self.regions[n] = pts
        self.inv_rest = {b: rs.mat[b].inverted() for b in self.src_bones}
        self.ok = bool(self.regions)
        self.why = "" if self.ok else "no bone has enough mesh"

    def solve(self, Ms):
        """{bone: (rotation from rest, where the bone's rest joint is carried)} for one source pose."""
        skin = {b: Ms[b] @ self.inv_rest[b] for b in self.src_bones}
        out = {}
        for n, pts in self.regions.items():
            P, Q, W = [], [], []
            for p_d, p_s, w, infl in pts:
                q = Vector()
                for b, x in infl:
                    q += (skin[b] @ p_s) * x
                P.append(p_d)
                Q.append(q)
                W.append(w)
            out[n] = best_rotation(P, Q, W)
        return out


# Soft reach per limb: the middle joint's bend (degrees) where the reach starts to ease off, and the least
# bend it keeps however far the target is (arms: elbows never lock straight; legs: a planted foot falls
# short by at most a few millimetres, only when the target is out of reach anyway).
SOFT_IK = dict(arm=(35.0, 9.0), leg=(15.0, 2.0))
POLE_CLEAR_DEG = 10.0   # a chain bent less than this gives no reliable bend plane: lean on the rest bend


def _soft_reach(dist, L1, L2, soft):
    """How far from the root the end gets toward a target `dist` away: exact up to the bend soft[0], then
    easing off so the bend never drops below soft[1]."""
    lo = abs(L1 - L2) * (1 + 1e-6)

    def reach_at(bend):
        return math.sqrt(L1 * L1 + L2 * L2 + 2.0 * L1 * L2 * math.cos(math.radians(bend)))

    r_s, r_m = reach_at(soft[0]), reach_at(soft[1])
    if dist <= r_s:
        return max(dist, lo)
    k = r_m - r_s
    return r_s + k * (1.0 - math.exp(-(dist - r_s) / k))


def _two_bone(S, E0, W0, T, L1, L2, hint, soft=None):
    """Bend a two-bone chain (root at S, middle joint at E0, end at W0) so its end reaches T, keeping the
    bend in the plane of S, T and E0 (blending toward the hint's plane as the chain E0 gives comes close to
    straight). soft: (bend where the reach eases off, least bend) in degrees, see _soft_reach; None for an
    exact reach clamped just short of straight. Returns the rotations for the upper and lower bone (about
    their heads, armature space) and how far T stays out of reach."""
    d = T - S
    dist = d.length
    if dist < 1e-9:
        return None
    axis = d / dist
    if soft:
        reach = _soft_reach(dist, L1, L2, soft)
    else:
        reach = max(min(dist, (L1 + L2) * (1 - 1e-6)), abs(L1 - L2) * (1 + 1e-6))
    pole = E0 - S
    pole = pole - axis * pole.dot(axis)
    hp = hint - axis * hint.dot(axis)
    w = min(1.0, pole.length / (L1 * math.sin(math.radians(POLE_CLEAR_DEG))))
    if hp.length > 1e-9 and w < 1.0:
        pole = (pole.normalized() * w if pole.length > 1e-12 else Vector()) + hp.normalized() * (1.0 - w)
    if pole.length < 1e-9:
        return None
    pole.normalize()
    a = (L1 * L1 - L2 * L2 + reach * reach) / (2 * reach)
    h = math.sqrt(max(L1 * L1 - a * a, 0.0))
    E = S + axis * a + pole * h
    Wc = S + axis * reach
    r1 = (E0 - S).rotation_difference(E - S)
    W1 = S + r1 @ (W0 - S)
    r2 = (W1 - E).rotation_difference(Wc - E)
    return r1, r2, (T - Wc).length


def _solve(Ms, rs, rd, plan, moving, k, limb_ik, spine_aim, stats, fit=None):
    """The target's armature-space bone matrices for one source pose."""
    dq = {n: Ms[n].to_quaternion() @ rs.rot[n].inverted() for n in plan.follow}
    carried = {}
    if fit is not None:
        for n, (q, pc, qc) in fit.solve(Ms).items():
            dq[n] = q
            carried[n] = q @ (rd.head[n] - pc) + qc

    def carry(n):
        return carried[n] if n in carried else _carry(Ms, dq, rs, rd, n, k)

    rot = {n: dq[n] @ rd.rot[n] for n in plan.follow}
    Md = {}
    for n in rd.order:
        p = rd.parent[n]
        if n not in rot:
            Md[n] = Md[p] @ rd.rel[n] if p else rd.mat[n].copy()
            continue
        if n in moving:
            head = carry(n)
        else:
            head = (Md[p] @ rd.rel[n]).translation if p else rd.head[n].copy()
        aim = plan.aim_of.get(n) if spine_aim else None
        if aim:
            # Turn this bone and the next together about this joint so the third bone's joint points
            # where the source carries it (chest over the waist, head over the neck). The third bone
            # keeps the source's orientation. Short, nearly straight chains like these can't take a
            # two-bone solve (tiny reach changes would fold them), so only the direction is matched.
            a, b, c = aim
            P = head + rot[a] @ rd.rel[b].translation + rot[b] @ rd.rel[c].translation
            T = carry(c)
            if (P - head).length > 1e-9 and (T - head).length > 1e-9:
                turn = (P - head).rotation_difference(T - head)
                rot[a] = turn @ rot[a]
                rot[b] = turn @ rot[b]
                miss = abs((T - head).length - (P - head).length)
                stats[c] = max(stats.get(c, 0.0), miss)
        limb = plan.limb_of.get(n) if limb_ik else None
        if limb:
            up, lo, end = limb
            E0 = head + rot[up] @ rd.rel[lo].translation
            W0 = E0 + rot[lo] @ rd.rel[end].translation
            T = carry(end)
            # bend direction for a straight chain: the target's rest bend, turned with the upper bone
            rest_bend = (rd.head[lo] - rd.head[up])
            rest_axis = (rd.head[end] - rd.head[up]).normalized()
            rest_bend = rest_bend - rest_axis * rest_bend.dot(rest_axis)
            hint = dq[up] @ rest_bend if rest_bend.length > 1e-6 else rot[up] @ Vector((0, 0, 1))
            res = _two_bone(head, E0, W0, T, rd.rel[lo].translation.length,
                            rd.rel[end].translation.length, hint,
                            SOFT_IK["arm" if "arm" in up.lower() else "leg"])
            if res:
                r1, r2, miss = res
                rot[up] = r1 @ rot[up]
                rot[lo] = r2 @ r1 @ rot[lo]
                stats[end] = max(stats.get(end, 0.0), miss)
        Md[n] = Matrix.LocRotScale(head, rot[n], None)
    return Md


def _write_action(name, dst_arm, times, rd, plan, frames):
    """A new action on dst_arm from per-frame target bone matrices; finger bones get no channels."""
    act = bpy.data.actions.new(name)
    slot = act.slots.new(id_type="OBJECT", name=dst_arm.name)
    cb = anim_utils.action_ensure_channelbag_for_slot(act, slot)
    follow = set(plan.follow)

    def curve(bone, prop, index, values):
        fc = cb.fcurves.new(f'pose.bones["{bone}"].{prop}', index=index, group_name=bone)
        if max(values) - min(values) < 1e-7:  # constant: first and last key are enough
            ts, vs = [times[0], times[-1]], [values[0], values[0]]
        else:
            ts, vs = times, values
        fc.keyframe_points.add(len(ts))
        fc.keyframe_points.foreach_set("co", [c for tv in zip(ts, vs) for c in tv])
        fc.keyframe_points.foreach_set("interpolation", [_LINEAR] * len(ts))
        fc.update()

    for n in plan.follow + plan.rest:
        p = rd.parent[n]
        locs, quats = [], []
        prev = None
        for Md in frames:
            if n in follow:
                basis = rd.rel[n].inverted() @ (Md[p].inverted() @ Md[n] if p else Md[n])
                loc, q, _ = basis.decompose()
            else:
                loc, q = Vector(), Quaternion()
            if prev is not None and prev.dot(q) < 0:
                q.negate()  # keep neighbouring keys on the same side, so interpolation takes the short way
            prev = q
            locs.append(loc)
            quats.append(q)
        moved = any(v.length > 1e-6 for v in locs)
        for i in range(3):
            curve(n, "location", i, [v[i] if moved else 0.0 for v in locs])
        for i in range(4):
            curve(n, "rotation_quaternion", i, [q[i] for q in quats])
        for i in range(3):
            curve(n, "scale", i, [1.0] * len(frames))
    return act, slot


def _hide_deform(arms):
    """Turn off the armature modifiers of meshes these armatures deform (sampling is much faster without
    re-deforming the meshes every frame). Returns what to turn back on."""
    off = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        for m in o.modifiers:
            if m.type == "ARMATURE" and m.object in arms and m.show_viewport:
                m.show_viewport = False
                off.append(m)
    return off


def _sample(arm, action, times, names):
    """Armature-space matrices of the named pose bones at each time, as Blender evaluates the action."""
    scene = bpy.context.scene
    _assign(arm, action)
    out = []
    for t in times:
        f = math.floor(t)
        scene.frame_set(int(f), subframe=t - f)
        pbs = arm.pose.bones
        out.append({n: pbs[n].matrix.copy() for n in names})
    return out


def remove_source(src_arm, actions=None, log=print):
    """Delete a source armature with everything its file brought: its meshes (and their now unused
    materials and images), its bone-shape objects, and its actions (by default all attached to it)."""
    acts = list(actions) if actions is not None else armature_actions(src_arm)
    shapes = {pb.custom_shape for pb in src_arm.pose.bones if pb.custom_shape}
    children = [o for o in bpy.data.objects if o.parent == src_arm] + skinned_meshes(src_arm)
    mats = set()
    for o in set(children):
        if o.type == "MESH":
            mats |= {s.material for s in o.material_slots if s.material}
    data = []
    for o in set(children) | shapes:
        if o.name in bpy.data.objects:
            data.append(o.data)
            bpy.data.objects.remove(o, do_unlink=True)
    arm_data = src_arm.data
    bpy.data.objects.remove(src_arm, do_unlink=True)
    for d in data + [arm_data]:
        if d is None:
            continue
        coll = bpy.data.meshes if isinstance(d, bpy.types.Mesh) else (
            bpy.data.armatures if isinstance(d, bpy.types.Armature) else None)
        if coll is not None and d.name in coll and d.users == 0:
            coll.remove(d)
    images = set()
    for m in mats:
        if m.users == 0:
            if m.node_tree:
                images |= {nd.image for nd in m.node_tree.nodes if getattr(nd, "image", None)}
            bpy.data.materials.remove(m)
    for im in images:
        if im.users == 0:
            bpy.data.images.remove(im)
    n = 0
    for a in acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a)
            n += 1
    log(f"RETARGET removed the source armature, {len(set(children))} mesh(es), {len(shapes)} bone shape(s), "
        f"{len(mats)} material(s), {len(images)} image(s), {n} source action(s)")


def retarget(src_arm, dst_arm, action_names=None, skip_existing=True, suffix="_v1", hip_scale="auto",
             limb_ik=True, spine_aim=True, mesh_fit="auto", cleanup=False, log=print):
    """Carry src_arm's actions onto dst_arm. Returns the new actions, named like the source actions.

    action_names: source animation names to carry (None: all of the source's actions). Names may be
        given with or without Blender's .001 endings.
    skip_existing: skip source actions whose names the target already has; False brings them in with
        `suffix` added (idle -> idle_v1).
    hip_scale: factor for the hip's travel. "auto" uses the ratio of the two rest mesh heights (1.0 for
        two rigs of the same mesh), or of the hip heights if either armature has no mesh; "hips" always
        uses the hip heights (for rigs of different bodies); or a number.
    limb_ik: bend arms and legs so hands and feet follow the source's hands and feet (see the top of
        this file).
    spine_aim: turn the lower spine and the neck so the chest and head follow the source's.
    mesh_fit: when both armatures deform the same mesh, fit these target bones to what the source
        animation does to each bone's patch of mesh instead of copying the bone's rotation (see
        _MeshFit). "auto": the feet and toes (FIT_DEFAULT); "all": every moving bone; or a list of bone
        names; None: off. On Rafi, fitting the feet keeps the boots on the floor; fitting every bone
        was no better elsewhere (the pelvis and hands came out slightly worse).
    cleanup: afterwards delete the source armature, its meshes, bone shapes and all its actions.
    The target's own root, twist, share, face and eye bones are keyed at rest; fingers stay unkeyed.
    Each new action also gets a muted NLA track on dst_arm, as the glTF importer does for native ones.
    """
    scene = bpy.context.scene
    rs, rd = _Rest(src_arm), _Rest(dst_arm)
    plan = _Plan(rs, rd)
    if not plan.follow:
        raise ValueError("the two armatures share no body bones")
    src_actions = armature_actions(src_arm)
    by_name = {}
    for a in src_actions:
        by_name.setdefault(a.name, a)
        by_name.setdefault(base_name(a.name), a)
    if action_names is None:
        todo = list(src_actions)
    else:
        missing = [n for n in action_names if n not in by_name]
        if missing:
            raise ValueError(f"source has no action {missing}; it has {[base_name(a.name) for a in src_actions]}")
        todo = []
        for n in action_names:
            if by_name[n] not in todo:
                todo.append(by_name[n])

    if hip_scale in ("auto", "hips"):
        k, how = auto_hip_scale(src_arm, dst_arm, next(iter(sorted(plan.top))), hip_scale)
    else:
        k, how = float(hip_scale), "given"
    log(f"RETARGET {src_arm.name} -> {dst_arm.name}: {len(plan.follow)} bones follow, {len(plan.rest)} kept at rest, "
        f"{len(plan.fingers)} finger bones left unkeyed; hip scale {k:.4f} ({how}); "
        f"limb IK {'on' if limb_ik else 'off'} for {[l[2] for l in plan.limbs]}; "
        f"spine aim {'on' if spine_aim else 'off'} for {[c[2] for c in plan.aims]}")

    fit = None
    if mesh_fit:
        bones = mesh_fit
        if isinstance(mesh_fit, str):
            bones = {"auto": FIT_DEFAULT, "all": plan.follow}.get(mesh_fit, [mesh_fit])
        fit = _MeshFit(src_arm, dst_arm, rs, rd, plan, [b for b in bones if b in plan.follow])
        if fit.ok:
            log(f"RETARGET mesh fit for {sorted(fit.regions)} (same mesh on both rigs)")
        else:
            log(f"RETARGET no mesh fit: {fit.why}")
            fit = None

    existing = target_action_names(dst_arm)
    ad_s = src_arm.animation_data
    saved = (ad_s.action, getattr(ad_s, "action_slot", None), [tr.mute for tr in ad_s.nla_tracks],
             scene.frame_current, scene.frame_subframe)
    for tr in ad_s.nla_tracks:
        tr.mute = True
    hidden = _hide_deform({src_arm, dst_arm})
    dst_ad = dst_arm.animation_data or dst_arm.animation_data_create()
    new = []
    try:
        for act in todo:
            name = src_name = base_name(act.name)
            if name in existing:
                if skip_existing:
                    log(f"RETARGET skip {name}: the target already has it")
                    continue
                name += suffix
                if name in existing:
                    log(f"RETARGET skip {name}: the target already has it")
                    continue
            clash = bpy.data.actions.get(name)
            if clash is not None:  # a source's own action (this one or another source's): free the name.
                clash.name = name + ".001"  # Blender bumps it to a free .NNN; base_name() still finds it
            times = _key_times(act)
            moving = plan.top | (_translating_bones(act) & set(plan.follow))
            names = sorted(set(plan.follow) | (fit.src_bones if fit else set()))
            poses = _sample(src_arm, act, times, names)
            stats = {}
            frames = [_solve(Ms, rs, rd, plan, moving, k, limb_ik, spine_aim, stats, fit) for Ms in poses]
            new_act, slot = _write_action(name, dst_arm, times, rd, plan, frames)
            tr = dst_ad.nla_tracks.new()
            tr.name = name
            st = tr.strips.new(name, int(times[0]), new_act)
            if hasattr(st, "action_slot"):
                st.action_slot = slot
            tr.mute = True
            existing.add(name)
            new.append(new_act)
            fps = scene.render.fps / scene.render.fps_base
            miss = ", ".join(f"{b} {v * 100:.1f}" for b, v in sorted(stats.items()) if v > 0.0005)
            log(f"RETARGET {src_name} -> {name}: {len(times)} keys, frames {times[0]:g}-{times[-1]:g} "
                f"({(times[-1] - times[0]) / fps:.2f} s)" + (f"; out of reach (cm): {miss}" if miss else ""))
    finally:
        for m in hidden:
            m.show_viewport = True
        if src_arm.name in bpy.data.objects:
            ad_s.action = saved[0]
            if saved[0] is not None and saved[1] is not None and hasattr(ad_s, "action_slot"):
                ad_s.action_slot = saved[1]
            for tr, mute in zip(ad_s.nla_tracks, saved[2]):
                tr.mute = mute
        scene.frame_set(saved[3], subframe=saved[4])
    if cleanup:
        remove_source(src_arm, src_actions, log=log)
    return new


_DATA = ("objects", "actions", "meshes", "armatures", "materials", "images", "textures", "node_groups",
         "cameras", "lights", "collections")


def _snapshot():
    return {k: set(getattr(bpy.data, k)) for k in _DATA}


def _added_since(snap):
    return {k: [d for d in getattr(bpy.data, k) if d not in snap[k]] for k in _DATA}


def _alive(d, k):
    """Is datablock d still in bpy.data.<k>? (False once removed.)"""
    try:
        coll = getattr(bpy.data, k)
        return d.name in coll and coll[d.name] == d
    except ReferenceError:
        return False


def _remove_added(added, keep=(), log=print):
    """Remove the datablocks an import added (its objects and actions always, the rest once nothing uses
    them), except those in keep. Returns what had to stay because something else still uses it."""
    keep = set(keep)
    gone = {}

    def drop(k, d):
        getattr(bpy.data, k).remove(d)
        gone[k] = gone.get(k, 0) + 1

    for k in ("objects", "actions"):
        for d in added[k]:
            if d not in keep and _alive(d, k):
                drop(k, d)
    for _ in range(4):  # meshes free materials, materials free images: repeat until nothing changes
        changed = False
        for k in _DATA[2:]:
            for d in added[k]:
                if d not in keep and _alive(d, k) and d.users == 0:
                    drop(k, d)
                    changed = True
        if not changed:
            break
    left = {k: [d.name for d in v if d not in keep and _alive(d, k)] for k, v in added.items()}
    left = {k: v for k, v in left.items() if v}
    log("RETARGET removed what the source file brought: "
        + ", ".join(f"{n} {k}" for k, n in sorted(gone.items())) + (f"; still in use, kept: {left}" if left else ""))
    return left


def retarget_file(path, dst_arm, action_names=None, skip_existing=True, cleanup=True, log=print, **options):
    """Import a source GLB (its armature must share dst_arm's body bone names), carry its animations onto
    dst_arm with retarget(), and with cleanup (the default) remove everything the import brought: its
    armature, meshes, bone-shape object, materials, images and its own actions. Returns the new actions.

    action_names: names to carry from this file (None: all of its actions). Names this file doesn't have
        are logged and skipped, so one list can serve several files; check the returned names.
    options: passed to retarget() (suffix, hip_scale, limb_ik, spine_aim, mesh_fit).
    """
    short = os.path.join(os.path.basename(os.path.dirname(path)), os.path.basename(path))  # Tripo: .../NAME/model.glb
    snap = _snapshot()
    bpy.ops.import_scene.gltf(filepath=path)
    added = _added_since(snap)
    new = []
    try:
        arms = [o for o in added["objects"] if o.type == "ARMATURE"]
        if len(arms) != 1:
            raise ValueError(f"{path}: expected one armature, found {len(arms)}")
        src = arms[0]
        names = action_names
        if action_names is not None:
            have = {base_name(a.name) for a in armature_actions(src)}
            names = [n for n in action_names if base_name(n) in have]
            missing = [n for n in action_names if base_name(n) not in have]
            if missing:
                log(f"RETARGET {short} has no {missing}: skipped")
        if names is None or names:
            new = retarget(src, dst_arm, names, skip_existing=skip_existing, log=log, **options)
    finally:
        if cleanup:
            _remove_added(added, keep=new, log=log)
    log(f"RETARGET {short}: new actions {[a.name for a in new]}")
    return new


def compare(src_arm, dst_arm, src_action, dst_action, bones=MARKERS, hip_scale=1.0, times=None):
    """How far the target strays from the source while each plays its action, per bone (metres).

    For each bone, the point compared on the source is the target's rest joint position carried rigidly
    by the source bone, so the rigs' different joint placement at rest doesn't count. Returns
    {bone: (worst distance, time of the worst)}.
    """
    scene = bpy.context.scene
    rs, rd = _Rest(src_arm), _Rest(dst_arm)
    bones = [b for b in bones if b in rs.mat and b in rd.mat]
    times = times or _key_times(src_action)
    saved = [(a, a.animation_data.action if a.animation_data else None,
              getattr(a.animation_data, "action_slot", None) if a.animation_data else None)
             for a in (src_arm, dst_arm)]
    hidden = _hide_deform({src_arm, dst_arm})
    worst = {b: (0.0, None) for b in bones}
    try:
        _assign(src_arm, src_action)
        _assign(dst_arm, dst_action)
        for t in times:
            f = math.floor(t)
            scene.frame_set(int(f), subframe=t - f)
            for b in bones:
                Ms = src_arm.pose.bones[b].matrix
                dq = Ms.to_quaternion() @ rs.rot[b].inverted()
                want = hip_scale * Ms.translation + dq @ (rd.head[b] - hip_scale * rs.head[b])
                d = (dst_arm.pose.bones[b].matrix.translation - want).length
                if d > worst[b][0]:
                    worst[b] = (d, t)
    finally:
        for m in hidden:
            m.show_viewport = True
        for arm, act, slot in saved:
            arm.animation_data.action = act
            if act is not None and slot is not None:
                arm.animation_data.action_slot = slot
    return worst


def _cli():
    import argparse

    p = argparse.ArgumentParser(prog="retarget.py")
    p.add_argument("--into", required=True, help="GLB whose armature receives the animations (imported first)")
    p.add_argument("--from", dest="sources", action="append", required=True, help="GLB to take animations from")
    p.add_argument("--actions", default="", help="comma-separated animation names (default: all)")
    p.add_argument("--bring-existing", action="store_true", help="bring names the target has, with _v1 added")
    p.add_argument("--hip-scale", default="auto")
    p.add_argument("--no-ik", action="store_true", help="don't bend arms and legs to follow hands and feet")
    p.add_argument("--no-aim", action="store_true", help="don't turn spine and neck to follow chest and head")
    p.add_argument("--no-fit", action="store_true", help="copy bone rotations instead of fitting mesh patches")
    p.add_argument("--out", help="write the target with all its actions to this GLB")
    p.add_argument("--height", type=float, help="with --out: scale the armature to this rest height (metres)")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    bpy.ops.wm.read_factory_settings(use_empty=True)

    def import_glb(path):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        return [o for o in bpy.data.objects if o not in before]

    dst = next(o for o in import_glb(args.into) if o.type == "ARMATURE")
    wanted = [n for n in args.actions.split(",") if n] or None
    hs = args.hip_scale if args.hip_scale in ("auto", "hips") else float(args.hip_scale)
    for path in args.sources:
        src = next(o for o in import_glb(path) if o.type == "ARMATURE")
        names = None
        if wanted:
            have = {base_name(a.name) for a in armature_actions(src)}
            names = [n for n in wanted if n in have]
            if not names:
                remove_source(src)
                continue
        src_by_base = {base_name(a.name): a for a in armature_actions(src)}
        k = auto_hip_scale(src, dst, how=hs)[0] if hs in ("auto", "hips") else hs
        new = retarget(src, dst, names, skip_existing=not args.bring_existing, hip_scale=hs,
                       limb_ik=not args.no_ik, spine_aim=not args.no_aim,
                       mesh_fit=None if args.no_fit else "auto")
        for a in new:
            stem = a.name[:-len("_v1")] if a.name.endswith("_v1") and a.name not in src_by_base else a.name
            w = compare(src, dst, src_by_base[stem], a, hip_scale=k)
            print("COMPARE", a.name, " ".join(f"{b} {d * 100:.2f}cm@{t:g}" for b, (d, t) in w.items()))
        remove_source(src)

    if args.out:
        for pb in dst.pose.bones:
            pb.custom_shape = None
            pb.matrix_basis = Matrix()
        for o in list(bpy.data.objects):
            if o.type == "MESH" and o.parent is None and o.name.startswith("Icosphere"):
                bpy.data.objects.remove(o, do_unlink=True)
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        ad = dst.animation_data
        ad.action = None
        for tr in list(ad.nla_tracks):
            ad.nla_tracks.remove(tr)
        for act in bpy.data.actions:
            tr = ad.nla_tracks.new()
            tr.name = act.name
            st = tr.strips.new(act.name, int(act.frame_range[0]), act)
            st.action_slot = _slot_for(act, dst)
            tr.mute = True
        if args.height:
            s = args.height / rest_height(dst)
            dst.scale = (s, s, s)
        bpy.ops.object.select_all(action="DESELECT")
        dst.select_set(True)
        for o in meshes:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=args.out, export_format="GLB", use_selection=True,
                                  export_animations=True, export_animation_mode="ACTIONS",
                                  export_force_sampling=True, export_yup=True)
        print("WROTE", args.out, [a.name for a in bpy.data.actions])


if __name__ == "__main__":
    _cli()
