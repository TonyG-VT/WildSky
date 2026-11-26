"""Small rig maths for writing clips as code in background Blender (bpy + mathutils only).

  frame(d, a)            a rotation whose first column is d and second is a, made square to d
  curve(keys)            a smooth function through (time, value) keys: flat at both ends, Catmull-Rom
                         between, with zero slope at a key that is a peak or a flat run, so it never overshoots
  smooth(t)              smoothstep on 0..1
  two_bone(root, end, l1, l2, pole, stretch=0.9995)
                         two-bone reach: where the middle joint goes with root and end fixed and the joint
                         pushed toward pole; returns (joint, hinge axis). The reach is capped at
                         stretch * (l1 + l2), so the chain never locks straight
  Rig(arm, root_bone=None)
      .read()            the pose now: {bone: (quaternion, location)}
      .fk(pose)          world (armature-space) matrices of every bone for a pose, in plain matrices
      .aim(bone, child, d_t, a_t)   the rotation that points bone at its child's head along d_t, hinge along a_t
      .solve(base, targets, root_at=None)
                         a pose (local turns) from armature-space rotations for some bones; the others keep
                         their turn in `base`; root_at moves root_bone's head
      .apply(pose), .key(pose, frame)   pose the bones, and key rotations (and root_bone's location)
  blend(a, b, w)         between two poses (slerp and lerp)
  unbroken(poses)        keeps each bone's quaternions on one side from frame to frame, so the keys between
                         them take the short way (no spin through the long way round)
  posed_co(obj)          the evaluated (deformed) mesh points, in the object's own space

Import it from a script run as  ~/Code/nerdy-games/.blender-studio/blender.sh -b FILE.blend --python S.py -- ...
with  sys.path.insert(0, '<this folder>'); import rigmath as rm
Proven by selftest_rigmath.py in this folder (see the skill's SKILL.md).

From: ~/ai-runs/riverheart/wed/characters-work/giant/scripts/vg_lib.py (2026-11-25, the shipped kneel's
library), made general for the character-motion skill (2026-11-26): the root bone is an argument (it was
Tripo's 'Hip'), the stretch cap is an argument, and the model-facing constant was removed.
"""
import math
import bpy
from mathutils import Matrix, Vector

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def rx(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'X')


def ry(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Y')


def rz(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def frame(d, a):
    """A rotation whose first column is d, second is a made square to d, third is d x a."""
    d = Vector(d).normalized()
    a = Vector(a)
    a = (a - a.dot(d) * d).normalized()
    c = d.cross(a)
    return Matrix((d, a, c)).transposed()


def curve(keys):
    """A smooth function through (time, value) keys: flat at both ends, Catmull-Rom between."""
    ts = [k[0] for k in keys]
    vs = [float(k[1]) for k in keys]
    n = len(keys)
    m = [0.0] * n
    for i in range(1, n - 1):
        m[i] = (vs[i + 1] - vs[i - 1]) / (ts[i + 1] - ts[i - 1])
        # no overshoot past a key that is a peak or a flat run
        if (vs[i + 1] - vs[i]) * (vs[i] - vs[i - 1]) <= 0:
            m[i] = 0.0

    def f(t):
        if t <= ts[0]:
            return vs[0]
        if t >= ts[-1]:
            return vs[-1]
        i = max(j for j in range(n - 1) if ts[j] <= t)
        h = ts[i + 1] - ts[i]
        u = (t - ts[i]) / h
        h00 = 2 * u ** 3 - 3 * u ** 2 + 1
        h10 = u ** 3 - 2 * u ** 2 + u
        h01 = -2 * u ** 3 + 3 * u ** 2
        h11 = u ** 3 - u ** 2
        return h00 * vs[i] + h10 * h * m[i] + h01 * vs[i + 1] + h11 * h * m[i + 1]
    return f


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def two_bone(root, end, l1, l2, pole, stretch=0.9995):
    """Where the middle joint goes: root and end fixed, the joint pushed toward pole. Returns (joint, hinge axis),
    the hinge axis being the one a turn about which swings the first bone toward the pole."""
    n = end - root
    dist = n.length
    reach = max(1e-6, min(dist, (l1 + l2) * stretch))
    nh = n / dist if dist > 1e-9 else Vector((0, 0, -1))
    u = pole - pole.dot(nh) * nh
    u = u.normalized() if u.length > 1e-9 else nh.orthogonal().normalized()
    c = (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach)
    c = max(-1.0, min(1.0, c))
    s = math.sqrt(max(0.0, 1 - c * c))
    joint = root + l1 * (c * nh + s * u)
    return joint, u.cross(nh).normalized()


class Rig:
    def __init__(self, arm, root_bone=None):
        self.arm = arm
        bones = arm.data.bones
        self.root_bone = root_bone
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rel = {}
        depth = {}
        for b in bones:
            p = self.parent[b.name]
            self.rel[b.name] = (self.rest[p].inverted() @ self.rest[b.name]) if p else self.rest[b.name].copy()
            d, q = 0, b
            while q.parent:
                d, q = d + 1, q.parent
            depth[b.name] = d
        self.order = sorted([b.name for b in bones], key=lambda n: depth[n])
        self.head = {n: self.rest[n].translation.copy() for n in self.order}

    def read(self):
        out = {}
        for pb in self.arm.pose.bones:
            q = pb.rotation_quaternion.copy() if pb.rotation_mode == 'QUATERNION' else pb.matrix_basis.to_quaternion()
            out[pb.name] = (q, pb.location.copy())
        return out

    def fk(self, pose):
        w = {}
        for n in self.order:
            q, loc = pose[n]
            basis = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
            p = self.parent[n]
            w[n] = (w[p] @ self.rel[n] @ basis) if p else (self.rel[n] @ basis)
        return w

    def solve(self, base, targets, root_at=None):
        """A pose (local turns) from armature-space rotations for some bones; the others keep their turn in `base`.
        root_at: where root_bone's head goes, in armature space."""
        pose, rot, w = {}, {}, {}
        for n in self.order:
            p = self.parent[n]
            rel = self.rel[n]
            rp = rot[p] if p else Matrix.Identity(3)
            loc = base[n][1].copy()
            if n == self.root_bone and root_at is not None:
                loc = ((w[p] @ rel).inverted() @ Vector(root_at)) if p else (rel.inverted() @ Vector(root_at))
            if n in targets:
                rn = targets[n]
                q = ((rp @ rel.to_3x3()).inverted() @ rn).to_quaternion()
            else:
                q = base[n][0].copy()
                rn = rp @ rel.to_3x3() @ q.to_matrix()
            rot[n] = rn
            pose[n] = (q, loc)
            basis = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
            w[n] = (w[p] @ rel @ basis) if p else (rel @ basis)
        return pose, w

    def aim(self, bone, child, d_t, a_t, a_rest=X):
        """The armature-space rotation that turns `bone` so the head of `child` lies along direction d_t and the
        bone's hinge (a_rest, in the bone's rest axes) lies along a_t. Feed it to solve() as a target."""
        r = self.rest[bone]
        d_loc = (r.inverted() @ self.head[child]).normalized()
        a_loc = r.to_3x3().inverted() @ Vector(a_rest)
        return frame(d_t, a_t) @ frame(d_loc, a_loc).inverted()

    def apply(self, pose):
        for pb in self.arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = pose[pb.name][0]
            pb.location = pose[pb.name][1]

    def key(self, pose, frame):
        self.apply(pose)
        for pb in self.arm.pose.bones:
            pb.keyframe_insert('rotation_quaternion', frame=frame)
            if pb.name == self.root_bone:
                pb.keyframe_insert('location', frame=frame)


def blend(a, b, w):
    """Between two poses."""
    out = {}
    for n in a:
        qa, la = a[n]
        qb, lb = b[n]
        out[n] = (qa.slerp(qb, w), la.lerp(lb, w))
    return out


def unbroken(poses):
    """Keep each bone's quaternions on one side from frame to frame, so the keys between them take the short way."""
    for i in range(1, len(poses)):
        for n in poses[i]:
            q, loc = poses[i][n]
            if q.dot(poses[i - 1][n][0]) < 0:
                poses[i][n] = (-q, loc)
    return poses


def posed_co(obj):
    """The evaluated (deformed) mesh points of obj, in its own space, as a list of Vectors."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    co = [v.co.copy() for v in me.vertices]
    ev.to_mesh_clear()
    return co
