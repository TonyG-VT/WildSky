"""Gearling crew kit: the core every Gearling is built with.

A Gearling is a small working machine made of rigid parts. Each moving part follows one joint; nothing bends. The
one soft thing is the cowl, the painted steel shell, which changes shape once: from the working cowl into the 20 cm
block (a shape key called `block`). This file holds what all ten bodies share:

* geometry helpers for turned, pressed and bent metal parts (lathe, extrude, sweep, dome, bevel, gear outline);
* `Crew`, the registry a body's script fills: joints, part templates and where their copies sit, shell parts,
  markers and the collision box;
* staging (any pose of the joints, any amount of fold) and preview renders, to judge a body while it is modelled;
* the finish: one atlas baked from the shared materials, the two skinned meshes, the armature and the game file.

Conventions (the same as the studio's prop kit): metres, Z up, the front faces Blender -Y, the Gearling's own left is
+X, the root sits on the floor under the middle of the body. In the game file that becomes +Y up, facing +Z, +X left.

Run a body's script with the studio's Blender:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
      --python BODY.py -- OUT_DIR
"""
import sys

sys.dont_write_bytecode = True

import json
import math
import os
import re
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
_SK = os.path.expanduser('~/.claude/skills/prop-modeling/scripts')
for _p in (_SK, os.path.join(_SK, 'bake'), HERE):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import propkit as K
import crew_mats as CM

NAME_RE = re.compile(r'^[a-z0-9][a-z0-9-]*(\.([a-z0-9][a-z0-9-]*|L|R))*$')
UV = 'UVMap'


# ---------------------------------------------------------------------------------------------- matrices

def T(x, y=None, z=None):
    """A move. T(x, y, z) or T(vector)."""
    return Matrix.Translation(Vector(x) if y is None else Vector((x, y, z)))


def R(axis, deg):
    """A turn of `deg` degrees about 'X', 'Y', 'Z' or any vector, by the right-hand rule."""
    return Matrix.Rotation(math.radians(deg), 4, axis)


def S(x, y=None, z=None):
    """A scale. S(k) or S(x, y, z)."""
    if y is None:
        y = z = x
    return Matrix.Diagonal((x, y, z, 1.0))


MIRROR_X = Matrix.Diagonal((-1.0, 1.0, 1.0, 1.0))


def along(p0, p1):
    """The placement that carries a part built up the Z axis from the origin onto the line from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    return Matrix.Translation(p0) @ (p1 - p0).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()


# ---------------------------------------------------------------------------------------------- attributes

def set_attr(me, name, kind, values):
    """Write a point attribute ('FLOAT_VECTOR', 'FLOAT' or 'INT'), replacing one of the same name."""
    old = me.attributes.get(name)
    if old is not None:
        me.attributes.remove(old)
    a = me.attributes.new(name, kind, 'POINT')
    if kind == 'FLOAT_VECTOR':
        a.data.foreach_set('vector', np.asarray(values, dtype=np.float32).ravel())
    elif kind == 'INT':
        a.data.foreach_set('value', np.asarray(values, dtype=np.int32).ravel())
    else:
        a.data.foreach_set('value', np.asarray(values, dtype=np.float32).ravel())
    return me.attributes[name]


def get_attr(me, name):
    a = me.attributes[name]
    n = len(me.vertices)
    if a.domain != 'POINT':
        raise ValueError('attribute %r of %r is not a point attribute' % (name, me.name))
    if a.data_type == 'FLOAT_VECTOR':
        v = np.empty(n * 3, dtype=np.float32)
        a.data.foreach_get('vector', v)
        return v.reshape(-1, 3).astype(np.float64)
    v = np.empty(n, dtype=np.int32 if a.data_type == 'INT' else np.float32)
    a.data.foreach_get('value', v)
    return v


def has_attr(me, name):
    return me.attributes.get(name) is not None


# ---------------------------------------------------------------------------------------------- geometry

def _obj(name, verts, faces, mat=None):
    return K.mesh_obj(name, verts, faces, [mat] if mat is not None else None)


def xform(ob, M):
    """Move a part's points by a matrix (a mirror turns the faces back the right way out)."""
    ob.data.transform(M)
    if M.determinant() < 0:
        ob.data.flip_normals()
    ob.data.update()
    return ob


def set_mat(ob, mat):
    """Give every face of a part one material."""
    me = ob.data
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
    return ob


def lathe(name, profile, segs=24, mat=None, close=False, phase=0.0, turned=None):
    """Turn (r, h) points round the Z axis. Trace the profile counter-clockwise in the (r, h) plane (out along the
    bottom, up the outside, back along the top, down the inside) and the faces look outward. A point with r = 0
    becomes one pole point. close=True joins the last point back to the first (a ring).

    turned=(wide, seam) also gives the part a UV map laid along its turn, in metres: across the map goes once round
    the axis (the whole turn is `wide` metres wide), up the map goes along the profile. Every ring of the part is
    then one straight row of the picture, so a painted or shaded ring (a rim line, the shade down a bore) follows the
    texels and cannot staircase, and the one cut down the part (the column `seam`, 0 to segs - 1) has the same
    rows on both sides, so a ring crossing it shows no tick. A closed profile is also cut round its first ring: start
    the profile where that is hidden. Hand the part to Crew.template with uv='keep'."""
    verts, faces, rings, uvs = [], [], [], []
    vcum = [0.0]
    for (r0, h0), (r1, h1) in zip(profile, profile[1:]):
        vcum.append(vcum[-1] + math.hypot(r1 - r0, h1 - h0))
    if close:
        vcum.append(vcum[-1] + math.hypot(profile[0][0] - profile[-1][0], profile[0][1] - profile[-1][1]))
    wide, seam = turned if turned else (0.0, 0)
    for (r, h) in profile:
        if r <= 1e-9:
            rings.append([len(verts)])
            verts.append((0.0, 0.0, h))
        else:
            start = len(verts)
            for j in range(segs):
                a = phase + 2 * math.pi * j / segs
                verts.append((r * math.cos(a), r * math.sin(a), h))
            rings.append(list(range(start, start + segs)))
    n = len(rings)
    pairs = [(i, i + 1) for i in range(n - 1)] + ([(n - 1, 0)] if close else [])
    for ia, ib in pairs:
        A, B = rings[ia], rings[ib]
        if len(A) == 1 and len(B) == 1:
            continue
        va, vb = vcum[ia], vcum[ia + 1]
        for j in range(segs):
            k = (j + 1) % segs
            c = (j - seam) % segs
            u0, um, u1 = wide * c / segs, wide * (c + 0.5) / segs, wide * (c + 1) / segs
            if len(A) == 1:
                faces.append((A[0], B[k], B[j]))
                uvs += [(um, va), (u1, vb), (u0, vb)]
            elif len(B) == 1:
                faces.append((A[j], A[k], B[0]))
                uvs += [(u0, va), (u1, va), (um, vb)]
            else:
                faces.append((A[j], A[k], B[k], B[j]))
                uvs += [(u0, va), (u1, va), (u1, vb), (u0, vb)]
    ob = _obj(name, verts, faces, mat)
    if turned:
        set_loop_uv(ob.data, uvs)
    return ob


def set_loop_uv(me, uvs):
    """Write a mesh's UV map, one (u, v) per face corner in the order its faces were given."""
    if len(uvs) != len(me.loops):
        raise ValueError('%s: %d UVs for %d face corners' % (me.name, len(uvs), len(me.loops)))
    layer = me.uv_layers.get(UV) or me.uv_layers.new(name=UV)
    layer.data.foreach_set('uv', np.asarray(uvs, dtype=np.float32).ravel())
    me.update()


def disc(name, r, h0, h1, segs=24, mat=None, edge=0.0):
    """A solid round slab about the Z axis from height h0 to h1; `edge` rounds off its two rims by that much."""
    if edge > 0:
        prof = [(0.0, h0), (r - edge, h0), (r, h0 + edge), (r, h1 - edge), (r - edge, h1), (0.0, h1)]
    else:
        prof = [(0.0, h0), (r, h0), (r, h1), (0.0, h1)]
    return lathe(name, prof, segs, mat)


def ring(name, r_in, r_out, h0, h1, segs=24, mat=None, edge=0.0):
    """A flat ring (a washer, a collar, a tyre) about the Z axis; `edge` chamfers its two outer rims."""
    if edge > 0:
        prof = [(r_in, h0), (r_out - edge, h0), (r_out, h0 + edge), (r_out, h1 - edge), (r_out - edge, h1), (r_in, h1)]
    else:
        prof = [(r_in, h0), (r_out, h0), (r_out, h1), (r_in, h1)]
    return lathe(name, prof, segs, mat, close=True)


def _area2(pts):
    n = len(pts)
    return sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))


def extrude(name, outline, a0, a1, mat=None, cap=True, axis='Z'):
    """Push a flat outline into a solid plate.
    axis 'Z': outline points are (x, y), the plate runs from z = a0 to a1.
    axis 'X': outline points are (y, z) (a side view), the plate runs from x = a0 to a1.
    axis 'Y': outline points are (x, z) (a front view), the plate runs from y = a0 to a1.
    The outline may run either way round and may be hollow-cornered; cut holes afterwards with K.cut."""
    pts = [(float(p[0]), float(p[1])) for p in outline]
    lo, hi = min(a0, a1), max(a0, a1)
    if axis == 'Z':
        conv = lambda u, v, w: (u, v, w)
    elif axis == 'X':
        conv = lambda u, v, w: (w, u, v)
    elif axis == 'Y':
        conv = lambda u, v, w: (u, -w, v)
        lo, hi = -hi, -lo
        pts = [(u, v) for (u, v) in pts]
    else:
        raise ValueError(axis)
    # counter-clockwise seen from +w in the kit's own (u, v, w) frame
    if axis == 'Y':
        if _area2(pts) > 0:      # seen from the front (-Y), which is -w: the turn sense flips
            pts.reverse()
        pts = [(u, v) for (u, v) in pts]
        if _area2([(u, v) for (u, v) in pts]) > 0:
            pts.reverse()
        # after the checks above the outline is clockwise in (x, z) seen from +w... make it explicit:
        if _area2(pts) < 0:
            pts.reverse()
    elif _area2(pts) < 0:
        pts.reverse()
    n = len(pts)
    verts = [conv(u, v, lo) for (u, v) in pts] + [conv(u, v, hi) for (u, v) in pts]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if cap:
        faces.append(tuple(range(n, 2 * n)))
        faces.append(tuple(range(n - 1, -1, -1)))
    ob = _obj(name, verts, faces, mat)
    return ob


def bevel(ob, width, segments=1, angle=30.0, profile=0.5):
    """Round or chamfer every edge sharper than `angle` degrees by `width` metres."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    lim = math.radians(angle)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim]
    if edges and width > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type='OFFSET', segments=segments, profile=profile,
                        affect='EDGES', clamp_overlap=True)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return ob


def rbox(name, mn, mx, r=0.0, segs=2, mat=None):
    """A box from corner mn to corner mx with its edges rounded by r."""
    ob = _obj(name, K.box_verts(mn, mx), K.BOX_F, mat)
    if r > 0:
        bevel(ob, r, segs)
    return ob


def gear_outline(teeth, r_root, r_tip, root_frac=0.5, tip_frac=0.3, phase=0.0):
    """The outline of a toothed wheel as (x, y) points, four a tooth, counter-clockwise. root_frac is the share of
    each tooth's pitch left as gap at the root, tip_frac the share its flat tip takes."""
    pts = []
    da = 2 * math.pi / teeth
    hb = (1 - root_frac) * da / 2
    ht = tip_frac * da / 2
    for i in range(teeth):
        c = phase + i * da
        for a, r in ((c - hb, r_root), (c - ht, r_tip), (c + ht, r_tip), (c + hb, r_root)):
            pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def arc_pts(cx, cy, r, a0, a1, n):
    """n + 1 points along a circle arc from angle a0 to a1 (degrees), for building outlines."""
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def sweep(name, pts, radius, segs=8, mat=None, caps=True, closed=False):
    """A round rod or pipe along a line of points (a pushrod, a hose, a spring, a handrail). `radius` may be one
    number or one for each point."""
    P = [Vector(p) for p in pts]
    n = len(P)
    tang = []
    for i in range(n):
        if closed:
            t = (P[(i + 1) % n] - P[i]).normalized() + (P[i] - P[(i - 1) % n]).normalized()
        elif i == 0:
            t = P[1] - P[0]
        elif i == n - 1:
            t = P[-1] - P[-2]
        else:
            t = (P[i + 1] - P[i]).normalized() + (P[i] - P[i - 1]).normalized()
        tang.append(t.normalized())
    u = tang[0].orthogonal().normalized()
    frames = []
    for i in range(n):
        if i > 0:
            u = tang[i - 1].rotation_difference(tang[i]) @ u
            u = (u - tang[i] * u.dot(tang[i])).normalized()
        frames.append((u.copy(), tang[i].cross(u)))
    radii = list(radius) if isinstance(radius, (list, tuple)) else [radius] * n
    verts, faces = [], []
    for i in range(n):
        uu, vv = frames[i]
        for j in range(segs):
            a = 2 * math.pi * j / segs
            verts.append(tuple(P[i] + (uu * math.cos(a) + vv * math.sin(a)) * radii[i]))
    for i in range(n if closed else n - 1):
        a0, b0 = i * segs, ((i + 1) % n) * segs
        for j in range(segs):
            k = (j + 1) % segs
            faces.append((a0 + j, a0 + k, b0 + k, b0 + j))
    if caps and not closed:
        faces.append(tuple(range(segs - 1, -1, -1)))
        faces.append(tuple(range((n - 1) * segs, n * segs)))
    return _obj(name, verts, faces, mat)


def helix_pts(radius, z0, z1, turns, per_turn=14, phase=0.0):
    """Points of a coil about the Z axis (give them to sweep for a spring)."""
    n = max(2, int(round(turns * per_turn)))
    return [(radius * math.cos(phase + 2 * math.pi * turns * i / n), radius * math.sin(phase + 2 * math.pi * turns * i / n),
             z0 + (z1 - z0) * i / n) for i in range(n + 1)]


def dome(name, r, h, segs=8, rings=2, mat=None, mapped=False):
    """A low round cap (a rivet head) sitting on z = 0: radius r at its foot, h high, open underneath.
    mapped=True gives it a UV map in metres (a flat round patch, as far from its middle as along the cap), for a
    part that keeps its own map (uv='keep')."""
    rs = (r * r + h * h) / (2 * h)
    a0 = math.asin(min(1.0, r / rs))
    prof = []
    for i in range(rings):
        a = a0 * (1 - i / rings)
        prof.append((rs * math.sin(a), h - rs + rs * math.cos(a)))
    prof.append((0.0, h))
    ob = lathe(name, prof, segs, mat)
    if mapped:
        me = ob.data
        uvs = []
        for l in me.loops:
            x, y, z = me.vertices[l.vertex_index].co
            reach = rs * math.acos(max(-1.0, min(1.0, (z - (h - rs)) / rs)))
            d = math.hypot(x, y)
            uvs.append((reach * x / d, reach * y / d) if d > 1e-12 else (0.0, 0.0))
        set_loop_uv(me, uvs)
    return ob


def finalize(ob, smooth_angle=35.0):
    """Make a part ready to be a template: triangles only, smooth shading, edges sharper than the angle kept hard."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    me.update()
    return ob


def join(objs, name):
    """Join parts into one (they are used up). Parts keep their own materials."""
    return K.join(list(objs), name)


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def bounds(objs):
    """The world-space box round some objects: (min corner, max corner)."""
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in objs:
        if ob.type != 'MESH' or not len(ob.data.vertices):
            continue
        co = K.coords(ob)
        m = np.array(ob.matrix_world)
        w = co @ m[:3, :3].T + m[:3, 3]
        lo = Vector(np.minimum(np.array(lo), w.min(axis=0)))
        hi = Vector(np.maximum(np.array(hi), w.max(axis=0)))
    return lo, hi


# ---------------------------------------------------------------------------------------------- poses

def pose_to_blender(p):
    """One joint's pose from a clip (the game file's axes: +Y up, facing +Z) as Blender (location, quaternion,
    scale); a missing value comes back as None. Every joint's rest rotation is the identity, so these are in the
    parent joint's own axes, which at rest are the world's."""
    loc = rot = scl = None
    if 'translation' in p:
        x, y, z = p['translation']
        loc = Vector((x, -z, y))
    if 'rotation' in p:
        x, y, z, w = p['rotation']
        rot = Quaternion((w, x, -z, y))
    if 'scale' in p:
        x, y, z = p['scale']
        scl = Vector((x, z, y))
    return loc, rot, scl


def gltf_vec(v):
    """A Blender point or direction in the game file's axes."""
    return [round(float(v[0]), 6), round(float(v[2]), 6), round(-float(v[1]), 6)]


# ---------------------------------------------------------------------------------------------- the crew

VIEWS = {
    'hero': (-0.80, -0.75, 0.42),     # its right front, the working end to the right of the picture, as Look C draws
    'left': (0.80, -0.75, 0.42),
    'front': (0.0, -1.0, 0.12),
    'side': (-1.0, 0.0, 0.10),
    'back': (0.55, 0.80, 0.35),
    'top': (0.0, -0.25, 1.0),
    'low': (-0.60, -0.80, 0.08),
    'under': (-0.50, -0.60, -0.62),
}


class Crew:
    """One Gearling being built. Make it first: it clears the scene.

    slug      the body's short name, e.g. 'digger': meshes are <slug>-body and <slug>-shell
    gid       its id and root node name, e.g. 'gearling.02'
    paint_rgb the body's own colour, sRGB 0..1
    eye_rgb   its iris colour, sRGB 0..1
    lite      True builds the lighter copy: the same joints, markers and names, fewer points, a smaller atlas
    """

    def __init__(self, slug, gid, skill=None, colour=None, paint_rgb=(0.74, 0.38, 0.20), eye_rgb=(0.36, 0.20, 0.08),
                 lite=False, seed=1, tex=None, lid='paint'):
        if not NAME_RE.match(slug) or not NAME_RE.match(gid):
            raise ValueError('names are small letters, digits, dots and dashes: %r %r' % (slug, gid))
        K.reset()
        self.slug, self.gid, self.skill, self.colour = slug, gid, skill, colour
        self.paint_rgb, self.eye_rgb = tuple(paint_rgb), tuple(eye_rgb)
        self.lite = bool(lite)
        self.tex = int(tex or (512 if lite else 2048))
        self.seed = seed
        self.mats = CM.Materials(paint_rgb, eye_rgb, seed=seed, lid=lid)
        self.joints = {}            # name -> (name, parent, pos, extras); parents always come first
        self.templates = {}         # name -> (name, obj, importance, uv, ao_group, shell)
        self.instances = []         # (template, joint, matrix, name)
        self.glass = []             # the same for see-through parts: kept apart, so no map or bake ever meets them
        self.glass_objs = []        # their objects in the last stage()
        self.markers = {}           # name -> (name, joint, pos, out, what)
        self.coll = None            # (min corner, max corner) in root space
        self.shell_joints = ['cowl', 'lid']
        self.data = {}              # free rig data a body's script wants in rig.json (sizes, paths, anchors)
        self.extras = {}            # root node extras
        self._staged = []
        self._studio_made = False
        self._tcol = bpy.data.collections.new('templates')
        self._scol = bpy.data.collections.new('stage')
        for c in (self._tcol, self._scol):
            bpy.context.scene.collection.children.link(c)

    # ------------------------------------------------------------------ registry
    def seg(self, n, lite=None):
        """How many segments a round part gets: n on the full copy, fewer on the lighter one."""
        if not self.lite:
            return n
        return lite if lite is not None else max(6, int(round(n * 0.5)))

    def mat(self, key):
        """A shared material: 'paint', 'brass', 'steel', 'gunmetal', 'rubber', 'dark', 'eye' or 'lid'."""
        return self.mats.get(key)

    def joint(self, name, parent, pos, extras=None):
        """A joint: a part of the rig that clips move. `pos` is where its pivot sits at rest, in Blender world
        coordinates (the working body, standing on the floor at the origin). parent None hangs it on the root.
        At rest every joint has no rotation and scale 1."""
        if not NAME_RE.match(name):
            raise ValueError('joint names are small letters, digits, dots and dashes: %r' % name)
        if name in self.joints or name == self.gid:
            raise ValueError('joint %r already exists' % name)
        if parent is not None and parent not in self.joints:
            raise ValueError('joint %r: its parent %r must be made first' % (name, parent))
        self.joints[name] = SimpleNamespace(name=name, parent=parent, pos=Vector(pos), extras=dict(extras or {}))
        return name

    def template(self, name, obj, importance=1.0, uv='smart', smooth_angle=35.0, ao_group='body', shell=False,
                 final=True, glass=False):
        """Register a piece of geometry that one or more copies are placed from. The object is used up.

        importance  texture detail it gets, 1 = the same as everything else, 4 = twice as fine
        uv          'smart' (unwrapped for you), 'keep' (it brings its own map) or 'swatch' (one flat colour a
                    material: for tiny or hidden things)
        ao_group    how its baked shade and edge wear are traced:
                    'body'   at rest, shaded by every body part and by the cowl in its working shape;
                    'shell'  in the working shape, shaded only by other shell parts (so nothing that moves away
                             leaves a shadow on the paint); its edge wear is the stronger of the working shape
                             and the block;
                    'cap'    a shell part seen only on the block (the corner caps): traced as the block, shaded
                             by the shell and the other caps
                    'trim'   a shell part seen only on the working body (the skirt band, the hinges): traced in
                             the working shape, shaded by the shell and the other trims, and never shading the
                             shell (in the block it hides just under the skin)
                    'lid'    a part that swings out of hiding (an eyelid tucked into its housing at rest): traced
                             at rest, shaded only by the other lids
                    'eye'    a part of a built eye, which turns under its lids: shaded only by the eye's own parts
        glass       a see-through part (a cornea): it takes no room on the texture and is never baked; the game
                    file carries it as a see-through mesh of its own
        """
        if not NAME_RE.match(name):
            raise ValueError('template names are small letters, digits, dots and dashes: %r' % name)
        if name in self.templates:
            raise ValueError('template %r already exists' % name)
        if uv not in ('smart', 'keep', 'swatch'):
            raise ValueError(uv)
        if glass and shell:
            raise ValueError('template %r: a see-through part cannot be a shell part' % name)
        if obj.parent is not None or obj.modifiers:
            raise ValueError('template %r: apply modifiers and clear the parent first' % name)
        me = obj.data
        basis = obj.matrix_basis.copy()
        if basis != Matrix.Identity(4):
            xform(obj, basis)
            obj.matrix_basis = Matrix.Identity(4)
        if final:
            finalize(obj, smooth_angle)
        if not len(me.polygons):
            raise ValueError('template %r has no faces' % name)
        if not len(me.materials) or any(m is None or m.get('crew_key') is None for m in me.materials):
            raise ValueError('template %r: every face needs a crew material (crew.mat(key))' % name)
        if not has_attr(me, 'tpos'):
            set_attr(me, 'tpos', 'FLOAT_VECTOR', K.coords(obj))
        if uv == 'keep':
            if not me.uv_layers:
                raise ValueError("template %r: uv='keep' needs a UV map" % name)
            me.uv_layers[0].name = UV
        obj.name = me.name = 'tpl-' + name
        obj.hide_render = True
        K.link(obj, self._tcol)
        t = SimpleNamespace(name=name, obj=obj, importance=float(importance), uv=uv, ao_group=ao_group, shell=shell,
                            glass=bool(glass))
        self.templates[name] = t
        return t

    def place(self, template, joint, matrix=None, name=None):
        """Put a copy of a template on the body. `matrix` says where the copy sits at rest in Blender world
        coordinates (not relative to the joint); `joint` is the joint it then follows. A mirrored matrix is fine."""
        t = self.templates[template]
        if t.shell:
            raise ValueError('shell parts are placed by shell_part')
        if joint not in self.joints:
            raise ValueError('no joint %r' % joint)
        inst = SimpleNamespace(template=t, joint=joint, name=name or template,
                               matrix=matrix.copy() if matrix is not None else Matrix.Identity(4))
        (self.glass if t.glass else self.instances).append(inst)
        return inst

    def part(self, name, obj, joint, **kw):
        """A one-off piece: a template with a single copy where it was built."""
        self.template(name, obj, **kw)
        return self.place(name, joint)

    def shell_part(self, name, obj, uv='keep', importance=1.0, smooth_angle=35.0, ao_group='shell'):
        """A piece of the cowl, the one thing that changes shape. Its points are the working cowl, in Blender world
        rest coordinates. It carries two point attributes: `block` (each point's place in the 20 cm block, with the
        cowl joint where it rests) and `grp` (which of crew.shell_joints the point follows, as its index).
        ao_group 'cap' is for a piece that shows only on the block, 'trim' for one that shows only on the working
        body (see template)."""
        me = obj.data
        for a in ('block', 'grp'):
            if not has_attr(me, a):
                raise ValueError('shell part %r needs the point attribute %r' % (name, a))
        if ao_group not in ('shell', 'cap', 'trim'):
            raise ValueError("shell part %r: ao_group is 'shell', 'cap' or 'trim'" % name)
        t = self.template(name, obj, importance=importance, uv=uv, smooth_angle=smooth_angle, ao_group=ao_group,
                          shell=True)
        inst = SimpleNamespace(template=t, joint=None, name=name, matrix=Matrix.Identity(4))
        self.instances.append(inst)
        return inst

    def marker(self, name, joint, pos, what, out=(0.0, -1.0, 0.0)):
        """A named spot the game needs (where a load sits, where a peg goes). `pos` in Blender world rest
        coordinates, `out` the direction that points out of the surface it marks, `what` one line on its use."""
        if not NAME_RE.match(name) or name in self.markers or name in self.joints:
            raise ValueError('marker name %r is taken or not allowed' % name)
        if joint not in self.joints:
            raise ValueError('no joint %r' % joint)
        self.markers[name] = SimpleNamespace(name=name, joint=joint, pos=Vector(pos), out=Vector(out).normalized(),
                                             what=what)
        return name

    def collision(self, mn, mx):
        """The one box the game uses for bumping into things, in root space (Blender axes)."""
        self.coll = (Vector(mn), Vector(mx))

    # ------------------------------------------------------------------ poses and staging
    def joint_mats(self, pose=None):
        """World matrices of every joint for a pose, and each joint's change from rest (what moves its parts).
        A pose is what a clip function returns: {joint: {translation, rotation, scale}} in the game file's axes,
        missing values meaning rest."""
        pose = pose or {}
        for k in pose:
            if k not in self.joints and k not in self.shell_mesh_names():
                raise KeyError('pose names %r, which is not a joint' % k)
        world, delta = {}, {}
        for name, j in self.joints.items():
            ppos = self.joints[j.parent].pos if j.parent else Vector((0.0, 0.0, 0.0))
            loc, rot, scl = pose_to_blender(pose.get(name, {}))
            L = Matrix.LocRotScale(loc if loc is not None else j.pos - ppos, rot if rot is not None else Quaternion(),
                                   scl if scl is not None else Vector((1.0, 1.0, 1.0)))
            W = world[j.parent] @ L if j.parent else L
            world[name] = W
            delta[name] = W @ Matrix.Translation(-j.pos)
        return world, delta

    def shell_mesh_names(self):
        return (self.slug + '-shell',)

    def rest_local(self, name):
        """A joint's rest translation from its parent, in the game file's axes (what a clip's translation is)."""
        j = self.joints[name]
        ppos = self.joints[j.parent].pos if j.parent else Vector((0.0, 0.0, 0.0))
        return gltf_vec(j.pos - ppos)

    def _shell_co(self, t, delta, block):
        me = t.obj.data
        co = K.coords(t.obj)
        blk = get_attr(me, 'block')
        grp = get_attr(me, 'grp')
        p = co + (blk - co) * float(block)
        out = p.copy()
        for gi, jn in enumerate(self.shell_joints):
            if jn not in delta:
                continue
            sel = grp == gi
            if sel.any():
                m = np.array(delta[jn])
                out[sel] = p[sel] @ m[:3, :3].T + m[:3, 3]
        return out

    def unstage(self):
        for ob in self._staged:
            K.remove(ob)
        self._staged = []
        self.glass_objs = []

    def stage(self, pose=None, block=0.0, root=None, tag='stage', clear=True, glass=True):
        """Stand the body up as real objects in a pose, to look at or render. `block` is how far the cowl has
        changed into the block (0 to 1). `root` moves the whole Gearling; clear=False adds a second one.
        Returns one object per crew.instances entry, in that order. The see-through parts stand too (in
        crew.glass_objs, not in the list returned) unless glass=False, which is what a bake wants."""
        if clear:
            self.unstage()
        if isinstance(pose, dict):
            for nm in self.shell_mesh_names():
                if nm in pose and 'weights' in pose[nm]:
                    block = pose[nm]['weights'][0]
        _, delta = self.joint_mats(pose)
        R0 = root.copy() if root is not None else Matrix.Identity(4)
        objs = []
        for i, inst in enumerate(self.instances):
            t = inst.template
            if t.shell:
                me = t.obj.data.copy()
                me.vertices.foreach_set('co', self._shell_co(t, delta, block).ravel())
                me.update()
                ob = bpy.data.objects.new('%s-%s' % (tag, inst.name), me)
                ob.matrix_world = R0
            else:
                ob = bpy.data.objects.new('%s-%03d-%s' % (tag, i, inst.name), t.obj.data)
                ob.matrix_world = R0 @ delta[inst.joint] @ inst.matrix
            self._scol.objects.link(ob)
            ob.hide_render = False
            objs.append(ob)
        self._staged += objs
        if glass:
            for i, inst in enumerate(self.glass):
                ob = bpy.data.objects.new('%s-g%02d-%s' % (tag, i, inst.name), inst.template.obj.data)
                ob.matrix_world = R0 @ delta[inst.joint] @ inst.matrix
                self._scol.objects.link(ob)
                ob.hide_render = False
                self.glass_objs.append(ob)
                self._staged.append(ob)
        bpy.context.view_layer.update()
        return objs

    def triangles(self):
        return sum(tri_count(i.template.obj.data) for i in self.instances + self.glass)

    def report(self):
        return {'slug': self.slug, 'id': self.gid, 'lite': self.lite, 'joints': len(self.joints),
                'templates': len(self.templates), 'instances': len(self.instances), 'glass': len(self.glass),
                'triangles': self.triangles(),
                'markers': sorted(self.markers)}

    # ------------------------------------------------------------------ preview renders
    def _studio(self, samples, size):
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = samples
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.use_denoising = True
        try:
            sc.cycles.denoiser = 'OPENIMAGEDENOISE'
        except TypeError:
            pass
        sc.render.threads_mode = 'FIXED'
        sc.render.threads = int(os.environ.get('CREW_THREADS', '8'))
        sc.render.resolution_x, sc.render.resolution_y = int(size[0]), int(size[1])
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGB'
        sc.render.film_transparent = False
        try:
            sc.view_settings.view_transform = 'Khronos PBR Neutral'
        except TypeError:
            sc.view_settings.view_transform = 'Standard'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0.0
        sc.view_settings.gamma = 1.0
        if self._studio_made:
            return sc
        # the world: the studio's neutral sky lights the body; the camera itself sees a plain backdrop
        w = bpy.data.worlds.new('crew-world')
        sc.world = w
        try:
            w.use_nodes = True
        except Exception:
            pass
        nt = w.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputWorld')
        sky = nt.nodes.new('ShaderNodeBackground')
        hdr = os.environ.get('CREW_HDR') or os.path.normpath(
            os.path.join(HERE, '..', '..', '..', 'engine-tests', 'gearlings', 'library', 'aw-env-sky', 'day-sky.hdr'))
        if os.path.isfile(hdr):
            env = nt.nodes.new('ShaderNodeTexEnvironment')
            env.image = bpy.data.images.load(hdr, check_existing=True)
            nt.links.new(env.outputs['Color'], sky.inputs['Color'])
            sky.inputs['Strength'].default_value = 1.0
            self.preview_light = 'aw-env-sky day-sky.hdr and a sun'
        else:
            sky.inputs['Color'].default_value = (0.55, 0.62, 0.75, 1.0)
            sky.inputs['Strength'].default_value = 0.9
            self.preview_light = 'a plain sky colour and a sun (the sky picture was not found: %s)' % hdr
        back = nt.nodes.new('ShaderNodeBackground')
        back.inputs['Color'].default_value = (0.42, 0.42, 0.42, 1.0)
        lp = nt.nodes.new('ShaderNodeLightPath')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs[0])
        nt.links.new(sky.outputs[0], mix.inputs[1])
        nt.links.new(back.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
        # the sun: the engine's neutral sun (1.7036 there is pi times less than Cycles counts it)
        sun = bpy.data.lights.new('crew-sun', 'SUN')
        sun.energy = 1.7036 * math.pi
        sun.color = (1.0, 0.967299, 0.906463)
        sun.angle = math.radians(2.0)
        self._sun = bpy.data.objects.new('crew-sun', sun)
        sc.collection.objects.link(self._sun)
        # the floor: it only catches the shadow
        g = _obj('crew-floor', [(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)], [(0, 1, 2, 3)])
        gm = bpy.data.materials.new('crew-floor')
        try:
            gm.use_nodes = True
        except Exception:
            pass
        bs = gm.node_tree.nodes.get('Principled BSDF')
        if bs is not None:
            bs.inputs['Base Color'].default_value = (0.30, 0.30, 0.30, 1.0)
            bs.inputs['Roughness'].default_value = 0.9
        g.data.materials.append(gm)
        g.is_shadow_catcher = True
        self._floor = g
        cam = bpy.data.cameras.new('crew-cam')
        cam.lens = 85.0
        cam.sensor_width = 36.0
        cam.clip_start = 0.01
        cam.clip_end = 100.0
        self._cam = bpy.data.objects.new('crew-cam', cam)
        sc.collection.objects.link(self._cam)
        sc.camera = self._cam
        self._studio_made = True
        return sc

    def _aim(self, d, target, radius, size):
        """Put the camera `d` away from the target, far enough to hold a ball of the radius, and the sun 50 degrees
        up over the camera's left shoulder."""
        d = Vector(d).normalized()
        cam = self._cam.data
        short = min(size[0], size[1]) / max(size[0], size[1]) * cam.sensor_width
        half = math.atan(short / 2 / cam.lens)
        dist = radius / math.sin(half) * 1.06
        self._cam.matrix_world = Matrix.LocRotScale(Vector(target) + d * dist, (-d).to_track_quat('-Z', 'Y'), None)
        h = Vector((d.x, d.y, 0.0))
        h = h.normalized() if h.length > 1e-6 else Vector((0.0, -1.0, 0.0))
        h = Matrix.Rotation(math.radians(-40.0), 3, 'Z') @ h
        s = h * math.cos(math.radians(50.0)) + Vector((0.0, 0.0, math.sin(math.radians(50.0))))
        self._sun.matrix_world = Matrix.LocRotScale(Vector((0, 0, 3)), s.to_track_quat('Z', 'Y'), None)

    def preview(self, path, views=('hero',), size=(1280, 960), samples=48, pose=None, block=0.0, restage=True,
                zoom=1.0, floor=True):
        """Render the body as it stands (or in a pose) from named views: 'hero', 'left', 'front', 'side', 'back',
        'top', 'low', 'under', 'face' (close on the eyes), or a (x, y, z) direction from the body to the camera.
        `path` may hold {view}; without it the view's name goes before the extension. Returns the files written."""
        if restage or not self._staged:
            self.stage(pose, block)
        sc = self._studio(samples, size)
        self._floor.hide_render = not floor
        lo, hi = bounds(self._staged)
        centre, radius = (lo + hi) / 2, (hi - lo).length / 2
        world, _ = self.joint_mats(pose)
        done = []
        for v in views:
            target, r = centre, radius
            if v == 'face' and 'eye.L' in world and 'eye.R' in world:
                target = (world['eye.L'].translation + world['eye.R'].translation) / 2
                d, r, label = (-0.22, -1.0, 0.10), 0.12, 'face'
            elif isinstance(v, str):
                d, label = VIEWS[v], v
            else:
                d, label = v, 'view'
            self._floor.hide_render = (not floor) or d[2] < 0
            self._aim(d, target, r / zoom, size)
            if '{view}' in path:
                p = path.replace('{view}', label)
            else:
                stem, ext = os.path.splitext(path)
                p = '%s-%s%s' % (stem, label, ext or '.png')
            os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            done.append(p)
        return done
