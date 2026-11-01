"""Tassel's game file: rebuilds art/3d/tassel/tassel.glb from the Tripo sources, every time.

RUN (Blender 5.2, headless, always --factory-startup; the repo is found from this file's place)
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      --python tools/art/tassel_kit.py -- [--out GLB] [--work DIR] [--renders DIR] [--renders-only] \
      [--quick] [--stop-after STAGE] [--no-validate]

  --out GLB        where the file goes (default art/3d/tassel/tassel.glb)
  --work DIR       keeps the in-between files: the four texture PNGs, the built scene as a .blend and
                   stats.json (default /tmp/tassel-kit)
  --renders DIR    after the export, imports the exported file into a fresh scene and renders the checks: a
                   turnaround, face close-ups at the size a child sees Tassel from 2 m, a motion strip of every
                   clip (the whole of Tassel with its tail, and the face), the tail pointing four ways, every
                   pivot as small axes drawn over the model, the parts exploded with names, each part in its
                   own colour, a flat black silhouette, and the concept side by side (whole, and the bead close)
  --renders-only   renders the file at --out without building it
  --quick          skips the Cycles bake (flat colour where Tripo's maps go), for layout checks only
  --stop-after     parts | atlas | bake | rig: saves the .blend at that point and stops
  --no-validate    skips gltf-transform validate
  Exit code 0 when the file was written and every check passed, 1 when a check failed (the file is still
  written, so it can be looked at).

SOURCES (art/3d/source/tripo/tassel/)
  low/tripo-out/tassel-low-decimate-9c04881e/model.glb   Tripo's 19k-triangle model: bead, thread knot, eyes,
                                                         mouth and top cap in one mesh; 8K colour, 4K metal/
                                                         roughness and 4K normal maps
  segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb
                                                         Tripo mesh segment v2 ("detailed") of the same mesh:
                                                         138 parts (each rope of the knot, the cap, the eye
                                                         rings and whites, the rivets, the back port, the side
                                                         stub and its tuft)
  Tripo's smartsegment failed on this model seven times ("Segmentation pipeline failed (code 1001)", refunded),
  so the split uses segment v2's parts plus this script's own split by colour, metal and place.

WHAT IT DOES
  1. Reads the low model, gives every face its Tripo segment part (the segment file is the same mesh, rescaled)
     and a colour class from Tripo's baked colour and metal maps.
  2. Measures the frame from the model: up from the bottom knob to the top cap, the face plate (a sphere fit),
     the two eye rings (the face looks square to the line between them, and the root sits on the face's
     middle plane). Moves the bead's centre to the origin, turns the face to glTF +Z with +Y up, and scales
     the brass bead to 0.1 m across.
  3. Presses Tripo's eyes (rings, whites, irises, pupils) flat onto the face plate's sphere, drops the loose
     rivets round them, and cuts a clean round hole for each new eye; cuts Tripo's mouth out and builds a new
     one in code (a clean smile over a closed pocket, dark red with a tongue). Drops the side stub's pipe and
     tuft (the new stem and tail replace them), the stub's nut, the knot's frayed loose end and a stair of
     brass ledges under the face. Splits the rest into bead (brass body with its face), top cap and knot of
     thread, and decimates them as one mesh so their shared edges stay closed (the face keeps all of Tripo's
     faces); bead slivers that stand on top of the knot are tucked under it.
  4. Builds the new parts in code: per eye a brass rim with its socket, a glass lens, an eyeball (white, iris,
     pupil) that turns about its centre, and a brass lid hidden inside the rim until it blinks; brass patches
     over the holes the dropped parts left; rope wraps over the knot's bare patches on Tassel's right and
     left-back (joined into the knot); the brass tail stem on the back port; the tail, one skinned mesh of
     soft clumps of yarn.
  5. One 2048 px texture set (colour + alpha, metal/roughness, normal, and the thread's glow). Tripo's parts are
     unwrapped into the top-left 1536 px (faces the unwrap folds over each other are unwrapped again on their own,
     so no texel lies under two faces) and Tripo's own maps are baked onto them with Cycles; the face round
     the smile is cleaned; the eyeball, the lens's paint, a brass swatch, the mouth's inside, the wraps' rope
     (from the knot's own colours) and the tail's cream and pale-blue yarn are painted into the rest.
  6. Knot points that rise over an eye's rim are pushed out round it (after the bake, so the texture stays put).
     Materials (satin brass, satin eyeballs behind clear glass, softly glowing thread), the tail's joints and
     weights, the reference clips, the checks on the tail's poses, the extras, the export (PNG textures),
     gltf-transform validate, and the renders.

CONVENTIONS (glTF terms, which is what engines read; the same as the Gearlings' kit)
  Metres. +Y up, +Z forward (where Tassel's face looks), +X Tassel's own left (on the right of the picture when
  you face it). The root node "tassel" sits at the bead's centre with no rotation or scale: code moves and
  turns it. Every part is its own node; its origin is its pivot. A node's transform in the file is its rest
  pose and motion goes on top of it (node rotation = rest rotation x motion). Angles follow the right-hand rule:
    about +X, positive tips the top forward (+Y toward +Z): an eye looks down, a lid closes;
    about +Y, positive turns the front toward Tassel's left (+Z toward +X);
    about +Z, positive lifts the left side (+X toward +Y).

NODES
  tassel                root, the bead's centre; code moves and turns it
    body                empty at the bead's centre; the reference clips bob and wiggle it (code may too)
      bead              brass bead with its face and mouth (static under body)
      cap               brass top cap; pivot at its foot on the bead, local +Y up (static; free to spin)
      mouth             the mouth's inside: a closed pocket, dark red with the tongue (static)
      knot              the knot of glowing thread round the bead, with the rope wraps made in code (static)
      stem              brass tail stem on the back port; pivot where it meets the port, local +Y along the stem
      plug              brass patches over the holes the dropped parts left (static)
      eye.L, eye.R      empty at the eyeball's centre: local +Z out of the socket, +Y up, +X toward Tassel's
                        left (static)
        eye.L.rim       brass rim with its socket cup (static)
        eye.L.glass     the glass lens over the eye, alpha-blended, with a soft catchlight (static)
        eye.L.ball      the eyeball (white, iris and pupil): the part that turns to look. Its rest rotation
                        turns it 15 deg inward (the sockets face 26 deg out, so each gaze is 11 deg out from
                        straight ahead). Look: rotation = rest x yaw about local +Y (positive: toward Tassel's
                        left) x pitch about local +X (positive: down), within extras eyes.look.look_limit_deg
        eyelid.L        brass lid, same origin as the eye; at rest it sits open, turned up and back inside the
                        rim; a blink turns it about local +X by extras eyes.blink.closed_deg and back
      tail.rig          the tail's skeleton: joints tail.root (fixed in the stem) and tail.01 .. tail.20
  tail                  the tail: one mesh skinned to those joints. It is the scene's second top-level node
                        (glTF ignores the transforms above a skinned mesh); its joints are under tassel, so it
                        goes wherever tassel goes. Add the whole scene, not only the tassel node.

Run with --renders to see all of this drawn.
"""
import argparse
import json
import math
import os
import random
import struct
import subprocess
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / "art/3d/source/tripo/tassel"
LOW = SRC / "low/tripo-out/tassel-low-decimate-9c04881e/model.glb"
SEG = SRC / "segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb"
OUT = REPO / "art/3d/tassel/tassel.glb"
CONCEPT = REPO / "docs/concepts/2026-10-26/tassel.jpg"
GLTF_TRANSFORM_PATH = str(Path.home() / ".local/share/fnm/aliases/default/bin")

# --- sizes (metres, game scale) -------------------------------------------------------------------------
BEAD_DIAMETER = 0.10        # the brass bead (the kit: "Tassel's bead about 0.1 m (apple-sized)")
TAIL_LENGTH = 0.50          # rest length of the joint chain, stem mouth to the tip (the kit: "about 0.5 m")
TAIL_JOINTS = 20            # moving joints tail.01 .. tail.20, 2.5 cm each, plus the fixed tail.root
TAIL_ROOT_LEN = 0.02        # tail.root: from inside the stem to its mouth
TEX = 2048                  # the one texture set, px
FPS = 30
THREAD_GLOW = 0.85          # the thread's emissive strength: its own glow map x this (peak luminance 0.56)
GLOW_SRGB = (1.0, 0.80, 0.47)  # the glow map's warm cream-gold, full deep in the crevices between plies and turns ...
GLOW_FLOOR = 0.20           # ... and this share of it on the outer highlights, so the thread looks lit from within
GLOW_BLUE_SRGB = (0.58, 0.79, 1.0)  # the pale-blue yarn glows its own pale blue, the same way (a warm glow on it
                            # turned it grey in shade)
TRI_RANGE = (8000, 15000)   # the brief's budget for the whole file

# --- Tripo segment parts (ids in the segment file above; each is checked against where it should be) ---
SEG_CAP = (10, 11, 68, 76, 79)            # dome, collar and ring of the top cap
SEG_EYE_L = (45, 51, 71, 75, 127)         # Tripo's eye on Tassel's left: ring, whites, iris, pupil
SEG_EYE_R = (32, 50, 53, 96, 99)          # and on its right
SEG_RIM_L, SEG_RIM_R = 45, 53             # the brass ring of each Tripo eye (sets each eye's place)
SEG_FACE = 22                             # the face plate
SEG_MOUTH = 128                           # the mouth
SEG_PORT_CENTRE = 82                      # the back port's centre disc (the stem stands on it)
SEG_STUB_BASE, SEG_STUB_PIPE = 26, 20     # the little brass stub on the right-back ...
SEG_TUFT = (9, 15, 43, 63, 80, 102, 131)  # ... and its white tuft: Tripo's small take on the stem and tail
SEG_LOOSE_END = (0, 3, 47, 67)            # the knot's frayed loose end on the left-back, by the stem, and its flakes
SEG_NUT = (16, 83, 126, 103, 104, 105)    # a hex nut with a square peg on the right-back, and three small rivets by it
SEG_KNOB = 17                             # the bottom knob's dome (the ring round it, part 37, stays)

# --- colour classes per Tripo face -----------------------------------------------------------------------
TC_THREAD, TC_BRASS, TC_WHITE, TC_IRIS, TC_PUPIL, TC_MOUTH = range(6)
# --- face groups ------------------------------------------------------------------------------------------
G_BEAD, G_CAP, G_KNOT, G_DROP, G_EYE, G_MOUTH = range(6)
G_NAMES = ("bead", "cap", "knot", "drop", "eye", "mouth")

# --- atlas regions in UV space (u0, v0, u1, v1; v up) ---------------------------------------------------
REG_BAKED = (0.0, 0.25, 0.75, 1.0)        # Tripo's parts, baked from Tripo's own maps
REG_IRIS = (0.0, 0.0, 0.25, 0.25)         # eyeball: white, iris, pupil (azimuthal map about its gaze)
REG_GLASS = {"L": (0.25, 0.0, 0.375, 0.125),  # glass lens: alpha and the painted catchlight (planar map), one
             "R": (0.375, 0.0, 0.5, 0.125)}   # square per eye, so each catchlight can land where the other's does
REG_BRASS = (0.5, 0.0, 0.75, 0.25)        # brass swatch for rims, lids, stem, cap, knob and plug; darker at u > 0.7
REG_VFILL = (0.6406, 0.0117, 0.6699, 0.0410)  # inside the swatch (a part no other brass uses): the filler in the V
                                          # under the face, painted from the bead's own brass round it
REG_CREAM = (0.75, 0.125, 0.875, 1.0)     # tail yarn, cream (u round the clump, v along it)
REG_BLUE = (0.875, 0.125, 1.0, 1.0)       # tail yarn, pale blue
REG_MOUTH = (0.75, 0.0, 0.875, 0.125)     # the mouth's inside: dark red, the tongue (planar map, seen from the front)
REG_ROPE = (0.875, 0.0, 1.0, 0.125)       # the wraps' rope: seven strands twisting (u round it, v along, repeating)

# --- the eyes (metres). rho is the distance from the eye's axis; z the height along it from the socket
#     point S, where the axis meets the face plate's sphere --------------------------------------------------
EYE = {
    "flat_in": 0.0222,      # Tripo's eye is pressed fully onto the face sphere within this distance ...
    "flat_out": 0.0250,     # ... and not at all beyond this one
    "rivet_reach": 0.0275,  # loose rivets nearer the eye's axis than this are dropped (they ringed Tripo's eyes)
    "hole": 0.0176,         # the round hole cut in the face for the eye
    "rim_outer": 0.0195,    # the rim's outer edge on the face (covers the hole's edge by 2 mm)
    "crown_rho": 0.0182,    # the rim's rounded crown ...
    "crown_up": 0.0021,     # ... this far above the face sphere
    "lip_rho": 0.0166,      # the rim's inner edge, where the glass sits
    "lip_up": 0.0013,       # the lip above the face sphere
    "ball_depth": 0.0125,   # the eyeball's centre below the lip's plane
    "lid_gap": 0.0005,      # the lid's shell this far outside the eyeball
    "lip_clear": 0.0004,    # the lid passes this far under the lip
    "glass_up": 0.0012,     # the glass's apex this far above the closed lid's apex
    "iris_deg": 33.0,       # iris radius as the angle from the eyeball's centre (65% of the lens's width, as drawn)
    "pupil_deg": 18.0,      # pupil radius, likewise (a big, friendly pupil, about half the iris)
    "rest_turn_deg": 15.0,  # each eyeball turned inward at rest: the sockets face 26 deg out, the gaze 11 deg
    "look_deg": 13.0,       # look limit, any direction, about the rest gaze
    "iris_tuck_deg": 6.0,   # at the look limit toward the nose the iris may slip this far under the rim, no further
    "lid_half_deg": 60.0,   # the lid: a brass shell of this half-angle (the opening is 53 deg) ...
    "lid_open_deg": 125.0,  # ... turned this far up and back inside the rim at rest; a blink turns it back to 0
}
BALL_THETA_MAX = 100.0      # the eyeball mesh reaches this far from its front pole

# --- the mouth (remade): an open smile cut where Tripo's was, with its own closed pocket -----------------------
MOUTH_MARGIN = 0.00045      # the smile's outline clears every part of Tripo's old mouth hollow by this
MOUTH_UPTURN = 0.0007       # the corners sit this much higher than the top edge's middle
MOUTH_DEPTH = 0.0033        # the pocket's deepest point under the face ...
MOUTH_EYE_CLEAR = 0.0010    # ... but never nearer than this to the outside of either eye's socket cup or eyeball
MOUTH_UV_HALF = 0.0085      # the mouth's planar map covers this far each way from its middle (REG_MOUTH)
MOUTH_MERGE = 0.00025       # points of the mouth's cut edge nearer each other than this are merged (no slivers)
MOUTH_PRESS = (0.0020, 0.0040)  # the face round the smile is pressed onto the face sphere up to this far outside
                                # the outline, fading out by the second
MOUTH = {}                  # the outline, measured in build: frame and half_width, top, corner, bottom (metres)
MOUTH_CLEAN = (0.0022, 0.0034)  # the face round the smile is clean brass out to the first from its outline, fading
                                # back into Tripo's texture by the second
FACE_NORMAL_KEEP = 0.25     # the face plate keeps this share of the normal map's tilt (the rest of the bead keeps all)
STAIR = (-17.0, -37.0, 5.5, 0.0515)  # under the face, in the V between two of the knot's ropes on Tassel's left,
                            # Tripo's bead ends in a little stair of brass ledges that catch the sky like loose
                            # flakes: its faces within 5.5 deg of (lon, lat) and 51.5 mm of the centre are dropped,
                            # and patch_holes closes the hole with a filler that joins the bead, painted (REG_VFILL)
                            # from the bead's own baked brass round its edge
VFILL_SHADE = 0.08          # the filler darkens softly toward its middle, by at most this share (it lies in a V)

# --- the top cap and the bottom knob, remade as lathes about the knob-cap axis: Tripo's were faceted, and the bake
#     drew hard panels on them. Profiles (rho, z) in mm, rho from the axis, z up from the bead's centre, measured
#     from Tripo's own mesh, each traced along its outside from one end to the other and closed inside -------------
CAP_PROFILE = (
    (0.0, 72.95), (4.0, 72.6), (7.6, 71.4), (10.6, 69.3), (12.9, 66.4), (14.3, 63.8),   # the dome ...
    (14.9, 62.3), (14.3, 60.0), (12.8, 58.4),                                          # ... its rounded brim
    (7.4, 57.6), (6.8, 56.3), (7.4, 55.2),                                             # underside and neck
    (13.4, 54.4), (15.0, 53.5),                                                        # the collar's shoulder
    (20.4, 47.6), (21.0, 45.9),                                                        # the collar's cone
    (19.6, 43.2), (0.0, 41.4))                    # tucked under the knot, closed (Tripo's cap met only the knot)
CAP_SEGS = 32
KNOB_PROFILE = (
    (0.0, -62.75), (4.0, -62.4), (7.4, -60.9), (9.7, -58.9), (11.1, -56.6), (11.8, -54.9),  # the knob's dome ...
    (11.75, -53.9), (11.05, -53.15), (10.4, -52.5), (0.0, -52.3))   # ... its top tucked under the ring round it
KNOB_SEGS = 24

# --- the wraps: rope laid over the knot's bare patches, painted from the knot's own colours -------------------
ROPE_REPEAT_M = 0.063       # the rope's texture repeats this often along it ...
ROPE_STRANDS = 7            # ... with this many strands round it, each climbing once round the rope per repeat (about
                            # 32 deg to its length, as twisted rope is), so the map stays seamless
WRAP_W = 0.0150             # a wrap's width where it meets the surface it lies on ...
WRAP_T = 0.0052             # ... its height above that surface ...
WRAP_SINK = 0.0012          # ... and how far its two edges sink into it; a flat underside joins the two edges, so
                            # where the surface dips away under a wrap it shows a rope's underside, not its inside
WRAP_SIDES = 6              # faces across a wrap's arched top
WRAP_STEP = 0.0063          # rings along a wrap about this far apart
WRAP_TUCK = 0.0075          # over its last this-many metres at each end a wrap dives under the surface (beneath a rope)
WRAPS = (                   # each wrap's path: (lon, lat) degrees on the bead (lon 0 ahead, +90 Tassel's right, lat up)
    # Tassel's right and back-right, where Tripo's side stub and its nut sat: three ropes side by side across the gap,
    # and a short fourth by the stem, over the nut's patch
    ((136, 44), (111, 3), (86, -40)),
    ((147, 38), (123, -5), (99, -49)),
    ((157, 30), (133, -13), (110, -56)),
    ((161, 15), (147, -14), (134, -42)),
    # the left-back, where the knot's frayed loose end came out of its socket: three ropes sweeping down and back
    ((-82, 34), (-94, 8), (-108, -20), (-132, -40), (-152, -52)),
    ((-92, 42), (-104, 16), (-118, -12), (-142, -32), (-162, -44)),
    ((-102, 50), (-114, 24), (-128, -4), (-152, -24), (-172, -36)),
)

LOG = []
PROBLEMS = []


def log(*a):
    s = " ".join(str(x) for x in a)
    LOG.append(s)
    print("TASSEL", s, flush=True)


def problem(msg):
    PROBLEMS.append(msg)
    log("PROBLEM:", msg)


# =========================================================================================================
# helpers
# =========================================================================================================

def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def V(v):
    return Vector(tuple(float(x) for x in v))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:  # bake parent transforms into the meshes so every object sits at the identity
        if o.type == "MESH":
            o.data.transform(o.matrix_world)
            o.parent = None
            o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    return [o for o in new if o.name in bpy.data.objects]


def face_arrays(ob):
    me = ob.data
    n = len(me.polygons)
    cent = np.zeros(n * 3)
    me.polygons.foreach_get("center", cent)
    area = np.zeros(n)
    me.polygons.foreach_get("area", area)
    nrm = np.zeros(n * 3)
    me.polygons.foreach_get("normal", nrm)
    return cent.reshape(n, 3), area, nrm.reshape(n, 3)


def vert_array(ob):
    co = np.zeros(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def image_array(img, size):
    """The image scaled to size x size, as a float array (rows from the top)."""
    cp = img.copy()
    cp.scale(size, size)
    px = np.zeros(size * size * 4, np.float32)
    cp.pixels.foreach_get(px)
    bpy.data.images.remove(cp)
    return px.reshape(size, size, 4)[::-1]


def tripo_images(ob):
    out = {}
    for n in ob.data.materials[0].node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image:
            nm = n.image.name
            if "BaseColor" in nm:
                out["color"] = n.image
            elif "Roughness" in nm or "Metallic" in nm:
                out["mr"] = n.image
            elif "Normal" in nm:
                out["normal"] = n.image
    assert set(out) == {"color", "mr", "normal"}, out.keys()
    return out


def weighted_centroid(P, w):
    return (P * w[:, None]).sum(0) / w.sum()


def fit_sphere(P, w=None):
    A = np.c_[2 * P, np.ones(len(P))]
    b = (P ** 2).sum(1)
    if w is not None:
        A, b = A * w[:, None], b * w
    c, *_ = np.linalg.lstsq(A, b, rcond=None)
    return c[:3], math.sqrt(c[3] + (c[:3] ** 2).sum())


def copy_object(ob, name):
    cp = ob.copy()
    cp.data = ob.data.copy()
    cp.name = cp.data.name = name
    bpy.context.scene.collection.objects.link(cp)
    return cp


def make_mesh(name, verts, faces, corner_uvs=None, smooth=True, sharp_deg=None):
    """A mesh object from vertices, faces and (optionally) one UV pair per face corner."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(f) for f in faces])
    if corner_uvs is not None:
        uvl = me.uv_layers.new(name="atlas")
        flat = [uv for f_uvs in corner_uvs for uv in f_uvs]
        assert len(flat) == len(me.loops), (len(flat), len(me.loops))
        uvl.data.foreach_set("uv", np.asarray(flat, float).ravel())
    if smooth:
        me.shade_smooth()
    if sharp_deg is not None:
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def reg_uv(reg, u, v, margin_px=6):
    """(u, v) in 0..1 placed inside an atlas region, kept margin_px away from its edges."""
    u0, v0, u1, v1 = reg
    m = margin_px / TEX
    return (u0 + m + u * (u1 - u0 - 2 * m), v0 + m + v * (v1 - v0 - 2 * m))


def lathe(profile, segs, to_world, uv_fn, flip=False):
    """Revolve profile [(rho, z)] about the local z axis. to_world(p, k, j) maps local (x, y, z) of profile point k,
    step j to the mesh's space; uv_fn(x, y, z, k) gives each corner's UV. A point with rho 0 is a pole. The faces
    face +z where the profile runs outward (rho rising); flip turns them round. Returns verts, faces, corner_uvs."""
    verts, rings, local = [], [], []
    for k, (rho, z) in enumerate(profile):
        if rho < 1e-9:
            rings.append([len(verts)])
            local.append((0.0, 0.0, z))
            verts.append(to_world((0.0, 0.0, z), k, 0))
            continue
        ring = []
        for j in range(segs):
            t = 2 * math.pi * j / segs
            p = (rho * math.cos(t), rho * math.sin(t), z)
            ring.append(len(verts))
            local.append(p)
            verts.append(to_world(p, k, j))
        rings.append(ring)
    faces, uvs = [], []
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        for j in range(segs):
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                f = (a[0], b[j], b[(j + 1) % segs])
            elif len(b) == 1:
                f = (a[j], b[0], a[(j + 1) % segs])
            else:
                f = (a[j], b[j], b[(j + 1) % segs], a[(j + 1) % segs])
            if flip:
                f = tuple(reversed(f))
            faces.append(f)
            uvs.append([uv_fn(*local[i], k) for i in f])
    return verts, faces, uvs


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# =========================================================================================================
# 1. Sources, labels, colour classes
# =========================================================================================================

def texture_classes(ob):
    """Per face: thread, brass, white, iris, pupil or mouth, from Tripo's baked colour and metal at the face."""
    me = ob.data
    imgs = tripo_images(ob)
    base = image_array(imgs["color"], 1024)
    mr = image_array(imgs["mr"], 1024)
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    starts = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("loop_start", starts)
    totals = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("loop_total", totals)
    fuv = np.array([uv[s:s + t].mean(0) for s, t in zip(starts, totals)])
    x = np.clip((fuv[:, 0] * 1024).astype(int), 0, 1023)
    y = np.clip(((1 - fuv[:, 1]) * 1024).astype(int), 0, 1023)
    col = base[y, x, :3]  # 8-bit images come back as stored (display values), which the hue rules want
    metal = mr[y, x, 2]
    mx, mn = col.max(1), col.min(1)
    v = mx
    s = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = col[:, 0], col[:, 1], col[:, 2]
    h = np.zeros(len(col))
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, ((g - b) / d) % 6, h)
    h = np.where(mx == g, (b - r) / d + 2, h)
    h = np.where(mx == b, (r - g) / d + 4, h)
    h = h / 6.0
    cls = np.full(len(col), TC_THREAD)
    cls[(metal > 0.5)] = TC_BRASS
    cls[(h >= 0.03) & (h <= 0.11) & (s > 0.5) & (v < 0.75) & (metal <= 0.5)] = TC_IRIS
    cls[(s < 0.18) & (v > 0.55)] = TC_WHITE
    cls[((h < 0.03) | (h > 0.95)) & (s > 0.45)] = TC_MOUTH
    cls[v < 0.12] = TC_PUPIL
    log("colour classes (thread, brass, white, iris, pupil, mouth):", np.bincount(cls, minlength=6).tolist())
    return cls


def segment_labels(low, seg_objs):
    """The Tripo segment part of every low face (the segment file is the low mesh, centred and rescaled)."""
    from mathutils import kdtree

    def bbox(objs):
        pts = np.concatenate([vert_array(o) for o in objs])
        return pts.min(0), pts.max(0)

    slo, shi = bbox([low])
    plo, phi = bbox(seg_objs)
    scale = (phi - plo) / (shi - slo)
    assert scale.max() - scale.min() < 1e-4, scale
    sc = float(scale.mean())
    c_src, c_seg = (slo + shi) / 2, (plo + phi) / 2
    kd = kdtree.KDTree(len(low.data.polygons))
    for p in low.data.polygons:
        kd.insert(p.center, p.index)
    kd.balance()
    label = np.full(len(low.data.polygons), -1)
    worst = 0.0
    for o in seg_objs:
        pid = int(o.name.split("_")[-1].split(".")[0])
        for p in o.data.polygons:
            q = (np.array(p.center[:]) - c_seg) / sc + c_src
            co, idx, dist = kd.find(Vector(q))
            label[idx] = pid
            worst = max(worst, dist)
    assert (label >= 0).all(), "unmatched faces"
    assert worst < 1e-5, worst
    log("segment parts matched to every low face; worst centroid distance", f"{worst:.1e}")
    return label


def components(ob):
    """Connected pieces of the mesh (vertices welded by place first): a piece id per face."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bm.faces.ensure_lookup_table()
    comp = np.full(len(bm.faces), -1)
    cid = 0
    for f in bm.faces:
        if comp[f.index] >= 0:
            continue
        stack = [f]
        comp[f.index] = cid
        while stack:
            g = stack.pop()
            for e in g.edges:
                for h in e.link_faces:
                    if comp[h.index] < 0:
                        comp[h.index] = cid
                        stack.append(h)
        cid += 1
    bm.free()
    return comp


# =========================================================================================================
# 2. The frame: bead centre, up, face direction, scale; the eye sockets, the back port, the stub
# =========================================================================================================

def measure(low, label, cls):
    """Tripo space -> game space (Blender axes: +X Tassel's left, -Y forward, +Z up; metres)."""
    cent, area, _ = face_arrays(low)

    def part_c(ids):
        s = np.isin(label, ids)
        return weighted_centroid(cent[s], area[s])

    cap_c, knob_c = part_c([10]), part_c([17])
    assert cap_c[2] > 0.35 and knob_c[2] < -0.35, (cap_c, knob_c)
    up = unit(cap_c - knob_c)
    rims = {}
    for side, rid in (("L", SEG_RIM_L), ("R", SEG_RIM_R)):
        sel = label == rid
        assert (cls[sel] == TC_BRASS).mean() > 0.85, side
        rims[side] = weighted_centroid(cent[sel], area[sel])
    assert rims["L"][1] > rims["R"][1], "eye sides swapped"
    mid = (rims["L"] + rims["R"]) / 2
    sel = (label == SEG_FACE) & (cls == TC_BRASS)
    assert np.linalg.norm(weighted_centroid(cent[sel], area[sel]) - mid) < 0.2, "face plate part moved"
    fc, fr = fit_sphere(cent[sel], np.sqrt(area[sel]))
    res = np.linalg.norm(cent[sel] - fc, axis=1) - fr
    log(f"face plate: sphere r {fr:.4f} (Tripo units), rms {np.sqrt((res ** 2).mean()):.4f}")
    C = knob_c + up * ((fc - knob_c) @ up)            # on the knob-cap axis, level with the face sphere's centre
    fwd = unit(np.cross(rims["L"] - rims["R"], up))  # square to the eye line and to up
    if fwd @ (mid - C) < 0:
        fwd = -fwd
    left = np.cross(up, fwd)
    shift = (mid - C) @ left
    C = C + left * shift                              # the face's middle plane through the root
    R_bead = (fc - C) @ fwd + fr
    scale = BEAD_DIAMETER / (2 * R_bead)
    log(f"bead centre (Tripo) {np.round(C, 4).tolist()} ({shift * scale * 1000:.1f} mm off the knob-cap axis, so the "
        f"face is symmetric), knob-cap axis {math.degrees(math.acos(min(1.0, up[2]))):.1f} deg off Tripo's up, face "
        f"{math.degrees(math.atan2(fwd[1], fwd[0])):.1f} deg from +X; bead radius {R_bead:.4f} -> scale {scale:.5f}")
    R = Matrix((tuple(left) + (0,), tuple(-fwd) + (0,), tuple(up) + (0,), (0, 0, 0, 1)))
    M = Matrix.Scale(scale, 4) @ R @ Matrix.Translation(V(-C))
    g = lambda p: np.array((M @ V(p))[:])
    return {"M": M, "scale": scale, "face_c": g(fc), "face_r": fr * scale,
            "rims": {s: g(p) for s, p in rims.items()}}


def eye_sockets(m):
    """Each eye's frame in game space. The socket point S sits on the face plate's sphere where Tripo's eye ring
    was, the two mirrored and level; the eye's axis is the sphere's normal there (so the rim sits evenly)."""
    fc, fr = m["face_c"], m["face_r"]
    L, R = m["rims"]["L"], m["rims"]["R"]
    assert L[0] > 0 > R[0], (L, R)
    log(f"Tripo eye rings (game): left {np.round(L, 4).tolist()}, right {np.round(R, 4).tolist()}")
    half = np.array(((L[0] - R[0]) / 2, (L[1] + R[1]) / 2, (L[2] + R[2]) / 2))
    fcs = np.array((0.0, fc[1], fc[2]))  # the face sphere's centre moved onto the middle plane
    socks = {}
    for side, sx in (("L", 1), ("R", -1)):
        p = np.array((sx * half[0], half[1], half[2]))
        a = unit(p - fcs)
        S = fcs + a * fr
        y = unit(np.array((0, 0, 1.0)) - a * a[2])   # up, square to the axis
        x = np.cross(y, a)                           # toward Tassel's left
        socks[side] = {"S": S, "a": a, "x": x, "y": y, "sphere_c": fcs, "sphere_r": fr}
        log(f"eye {side}: socket {np.round(S, 4).tolist()}, axis {np.round(a, 3).tolist()} "
            f"({math.degrees(math.atan2(abs(a[0]), -a[1])):.1f} deg out from forward)")
    return socks


def part_plane(low, label, pid):
    """Centre (area-weighted) and outward normal of a nearly flat Tripo part (game space)."""
    cent, area, _ = face_arrays(low)
    s = label == pid
    c = weighted_centroid(cent[s], area[s])
    _, _, vt = np.linalg.svd(cent[s] - c)
    n = vt[2] if vt[2] @ c > 0 else -vt[2]
    r = np.linalg.norm((cent[s] - c) - np.outer((cent[s] - c) @ n, n), axis=1)
    return c, n, float(r.max())


# =========================================================================================================
# 3. Tripo's mesh: press the eyes flat, cut the eye holes, drop the stub; groups bead / cap / knot
# =========================================================================================================

def face_groups(label, cls, area, cent, comp, socks):
    group = np.full(len(label), G_BEAD)
    for pid in np.unique(label):
        sel = label == pid
        if area[sel][cls[sel] == TC_THREAD].sum() / area[sel].sum() >= 0.5:
            group[sel] = G_KNOT
    group[np.isin(label, SEG_CAP)] = G_CAP
    group[np.isin(label, SEG_EYE_L + SEG_EYE_R)] = G_EYE
    group[np.isin(label, (SEG_STUB_PIPE, SEG_STUB_BASE) + SEG_TUFT + SEG_LOOSE_END + SEG_NUT)] = G_DROP
    # loose rivets that ringed Tripo's eyes (separate little pieces): the new rims replace them
    sizes = np.bincount(comp)
    n_riv = 0
    for c in np.nonzero(sizes < 100)[0]:
        sel = comp == c
        p = cent[sel].mean(0)
        for sk in socks.values():
            d = p - sk["S"]
            z = d @ sk["a"]
            if z > -0.012 and np.linalg.norm(d - z * sk["a"]) < EYE["rivet_reach"]:
                group[sel] = G_DROP
                n_riv += 1
                break
    log(f"dropped {n_riv} loose rivets round the eyes, and the side stub (collar, pipe and tuft)")
    for g in range(5):
        log(f"  group {G_NAMES[g]}: {int((group == g).sum())} faces")
    return group


def flatten_eyes(low, group, cls, label, socks):
    """Press Tripo's eyes onto the face plate's sphere. Vertices that touch the knot, the cap or the mouth stay put, and
    so do vertices well below the sphere (the mouth's opening is a hollow just under the eyes)."""
    from mathutils import kdtree
    me = low.data
    co = vert_array(low)
    key = np.round(co / 1e-7).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    pinned = np.zeros(inv.max() + 1, bool)
    mouth = np.zeros(inv.max() + 1, bool)
    for p in me.polygons:
        if group[p.index] in (G_KNOT, G_CAP):
            pinned[inv[list(p.vertices)]] = True
        if label[p.index] == SEG_MOUTH or cls[p.index] == TC_MOUTH:
            mouth[inv[list(p.vertices)]] = True
    w = np.zeros(len(co))
    for sk in socks.values():
        d = co - sk["S"]
        z = d @ sk["a"]
        rho = np.linalg.norm(d - np.outer(z, sk["a"]), axis=1)
        wi = 1 - smoothstep(EYE["flat_in"], EYE["flat_out"], rho)
        wi[z < -0.012] = 0
        w = np.maximum(w, wi)
    fcs, fr = socks["L"]["sphere_c"], socks["L"]["sphere_r"]
    r = np.linalg.norm(co - fcs, axis=1)
    w *= smoothstep(fr - 0.0025, fr - 0.0008, r)        # hollows more than ~2 mm under the sphere stay as they are
    # fade the weight out near the mouth so the face plate meets it without a step
    mv = np.nonzero(mouth[inv])[0]
    if len(mv):
        kd = kdtree.KDTree(len(mv))
        for i, vi in enumerate(mv):
            kd.insert(V(co[vi]), i)
        kd.balance()
        dm = np.array([kd.find(V(c))[2] for c in co])
        w *= smoothstep(0.0004, 0.0025, dm)
    w[pinned[inv] | mouth[inv]] = 0
    target = fcs + (co - fcs) * (fr / r)[:, None]
    move = (target - co) * w[:, None]
    me.vertices.foreach_set("co", (co + move).ravel())
    # how far each vertex was pressed (0..1): the bake fades Tripo's normal map there, since it drew the old shape
    at = me.attributes.new("flat", "FLOAT", "POINT")
    flat = np.clip(w * smoothstep(0.0, 0.0008, np.linalg.norm(move, axis=1)), 0, 1)  # full once moved 0.8 mm
    at.data.foreach_set("value", flat.astype(np.float32))
    # the imported normals described the old shape too: drop them, so normals follow the pressed face
    if me.has_custom_normals:
        bpy.context.view_layer.objects.active = low
        with bpy.context.temp_override(object=low, active_object=low, selected_objects=[low]):
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
    me.update()
    dist = np.linalg.norm(move, axis=1)
    mouth_move = float(dist[mouth[inv]].max()) if mouth[inv].any() else 0.0
    log(f"eyes pressed flat: {int((w > 0).sum())} vertices moved (most {dist.max() * 1000:.2f} mm); "
        f"the mouth moved {mouth_move * 1000:.2f} mm")
    if mouth_move > 1e-6:
        problem(f"flattening the eyes moved the mouth ({mouth_move * 1000:.2f} mm)")


def cut_disc(ob, sk, r, codes, depth=0.012):
    """Cut the mesh along the cylinder of radius r about the eye's axis and drop the faces inside, for faces whose
    group is in codes (others are never touched). Groups live in the face layer 'grp'."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    grp = bm.faces.layers.int["grp"]
    S, a = V(sk["S"]), V(sk["a"])

    def rz(co):
        d = co - S
        z = d.dot(a)
        return (d - a * z).length, z

    def near(f):
        if f[grp] not in codes:
            return False
        rr = [rz(v.co) for v in f.verts]
        return all(z > -depth for _, z in rr) and min(x for x, _ in rr) < r + 0.004

    region = [f for f in bm.faces if near(f)]
    vs = {v for f in region for v in f.verts}
    for v in vs:  # snap vertices that sit almost on the circle onto it (no slivers)
        rr, z = rz(v.co)
        if abs(rr - r) < 3e-5 and rr > 1e-9:
            d = v.co - S
            v.co = S + a * z + (d - a * z).normalized() * r
    es = sorted({e for f in region for e in f.edges}, key=lambda e: e.index)  # a fixed order: the same file every build
    on = set()
    n_split = 0
    for e in es:
        v1, v2 = e.verts
        f1, f2 = rz(v1.co)[0] - r, rz(v2.co)[0] - r
        if f1 * f2 >= 0:
            continue
        p1, p2 = v1.co.copy(), v2.co.copy()
        q1 = (p1 - S) - a * (p1 - S).dot(a)
        q2 = (p2 - S) - a * (p2 - S).dot(a)
        dq = q2 - q1
        A, B, Cc = dq.dot(dq), 2 * q1.dot(dq), q1.dot(q1) - r * r
        disc = max(B * B - 4 * A * Cc, 0.0)
        ts = [(-B + math.sqrt(disc)) / (2 * A), (-B - math.sqrt(disc)) / (2 * A)]
        ts = [t for t in ts if -1e-9 <= t <= 1 + 1e-9]
        t = min(max(ts[0] if ts else f1 / (f1 - f2), 1e-4), 1 - 1e-4)
        ne, nv = bmesh.utils.edge_split(e, v1, t)
        on.add(nv)
        n_split += 1
    for v in vs:
        if abs(rz(v.co)[0] - r) < 1e-7:
            on.add(v)
    faces = sorted({f for v in on for f in v.link_faces if f[grp] in codes}, key=lambda f: f.index)
    n_face, n_odd = 0, 0
    for f in faces:
        ons = [l.vert for l in f.loops if l.vert in on]
        if len(ons) < 2:
            continue
        if len(ons) > 2:
            n_odd += 1
            continue
        v1, v2 = ons
        if any(v1 in e.verts and v2 in e.verts for e in f.edges):
            continue
        bmesh.utils.face_split(f, v1, v2)
        n_face += 1
    n_drop = 0
    for f in bm.faces:
        if f[grp] in codes:
            c = f.calc_center_median()
            rr, z = rz(c)
            if z > -depth and rr < r:
                f[grp] = G_DROP
                n_drop += 1
    bm.to_mesh(ob.data)
    bm.free()
    log(f"hole r {r * 1000:.1f} mm: {n_split} edges split, {n_face} faces split, {n_drop} faces inside dropped"
        + (f", {n_odd} faces crossed more than once (left whole)" if n_odd else ""))


def group_layer(ob, group=None):
    me = ob.data
    if group is not None:
        if "grp" in me.attributes:
            me.attributes.remove(me.attributes["grp"])
        at = me.attributes.new("grp", "INT", "FACE")
        at.data.foreach_set("value", np.asarray(group, np.int32))
        return group
    g = np.zeros(len(me.polygons), np.int32)
    me.attributes["grp"].data.foreach_get("value", g)
    return g


def delete_faces(ob, keep_mask):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep_mask[f.index]], context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


# --- the mouth -------------------------------------------------------------------------------------------------

def mouth_outline_v(u):
    """The smile's top and bottom edges at u (metres in the mouth frame), or None outside it. An oval wider than
    tall, its top arched a little and its bottom deep, sheared so the rounded corners turn up."""
    W = MOUTH["half_width"]
    x = abs(u) / W
    if x >= 1:
        return None
    sq = math.sqrt(1 - x * x)
    mid = MOUTH["v0"] + MOUTH_UPTURN * x * x
    return mid + MOUTH["h_top"] * sq, mid - MOUTH["h_bot"] * sq


def mouth_sd(u, v):
    """Negative inside the smile, zero on its edge, positive outside (not a true distance)."""
    e = mouth_outline_v(u)
    if e is None:
        return (abs(u) - MOUTH["half_width"]) + abs(v - MOUTH["v0"] - MOUTH_UPTURN)
    return max(v - e[0], e[1] - v)


def mouth_measure(low, label, cls, socks):
    """Fill MOUTH: the frame (centre on the face sphere, out, up, Tassel's left) through Tripo's old mouth hollow, and
    the smallest smile of the family above that clears every hollow vertex (more than 0.6 mm under the face sphere)
    by MOUTH_MARGIN, so cutting along it removes the old mouth whole."""
    fc, fr = socks["L"]["sphere_c"], socks["L"]["sphere_r"]
    co = vert_array(low)
    mouth = (label == SEG_MOUTH) | (cls == TC_MOUTH)
    vs = sorted({v for p in low.data.polygons if mouth[p.index] for v in p.vertices})
    P = co[vs]
    deep = P[np.linalg.norm(P - fc, axis=1) - fr < -0.0006]

    def frame(c_dir):
        out = unit(c_dir)
        up = unit(np.array((0, 0, 1.0)) - out * out[2])
        return fc + out * fr, out, up, np.cross(up, out)

    c, out, up, lf = frame(deep.mean(0) - fc)
    u = (deep - c) @ lf
    c, out, up, lf = frame(c + lf * (u.min() + u.max()) / 2 - fc)
    uv = np.c_[(deep - c) @ lf, (deep - c) @ up]
    m = MOUTH_MARGIN
    best = None
    umax = float(np.abs(uv[:, 0]).max())
    for W in np.linspace(umax + m, umax + 6 * m, 26):
        x = np.abs(uv[:, 0]) / W
        sq = np.sqrt(1 - x * x)
        for v0 in np.linspace(uv[:, 1].min(), uv[:, 1].max(), 41):
            mid = v0 + MOUTH_UPTURN * x * x
            # h_top = h_bot / 4: a shallow arch over a deep bowl
            need = np.maximum(4 * (uv[:, 1] + m - mid) / sq, (mid - uv[:, 1] + m) / sq)
            H = float(max(need.max(), 0.002))
            if best is None or W * H < best[0]:
                best = (W * H, W, v0, H)
    _, W, v0, H = best
    MOUTH.update({"c": c, "out": out, "up": up, "lf": lf, "fc": fc, "fr": fr, "half_width": float(W),
                  "v0": float(v0), "h_top": H / 4, "h_bot": H, "pocket_c": float(v0 - 0.35 * H)})
    log(f"mouth: centre {np.round(c, 4).tolist()} ({(c[0]) * 1000:+.1f} mm across, as Tripo placed it), "
        f"{2 * W * 1000:.1f} mm wide, {(H * 1.25) * 1000:.1f} mm tall at its middle, corners {MOUTH_UPTURN * 1000:.1f} mm "
        f"up; clears Tripo's old hollow ({len(deep)} vertices) by {m * 1000:.2f} mm")


def press_mouth_surround(low, group):
    """Press the face plate round the new smile onto the face sphere, along the mouth's outward axis (so nothing moves
    across the face as seen from the front). Tripo's mouth hollow reaches past the smile's outline: its upper wall
    slopes down into it, most on the viewer's left. Left as it is, that slope would be a dent round the new mouth and
    would put its cut edge up to 4 mm under the face. Vertices outside the outline that sit under the sphere are
    pressed fully up to MOUTH_PRESS[0] from the outline, fading out by MOUTH_PRESS[1]; vertices that touch the knot or
    the cap never move, and those inside the outline are left (their faces are cut away). Adds to the 'flat' weights,
    so the bake fades Tripo's normal map there too."""
    me = low.data
    co = vert_array(low)
    fc, fr, out = MOUTH["fc"], MOUTH["fr"], MOUTH["out"]
    key = np.round(co / 1e-7).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    pinned = np.zeros(inv.max() + 1, bool)
    for p in me.polygons:
        if group[p.index] in (G_KNOT, G_CAP):
            pinned[inv[list(p.vertices)]] = True
    W = MOUTH["half_width"]
    xs = np.linspace(-W, W, 403)[1:-1]
    tb = np.array([mouth_outline_v(x) for x in xs])
    corner_v = MOUTH["v0"] + MOUTH_UPTURN
    O = np.concatenate([np.c_[xs, tb[:, 0]], np.c_[xs, tb[:, 1]], np.array(((-W, corner_v), (W, corner_v)))])
    d = co - MOUTH["c"]
    u, v = d @ MOUTH["lf"], d @ MOUTH["up"]
    q = co - fc
    rq = np.linalg.norm(q, axis=1)
    b = q @ out
    reach = MOUTH_PRESS[1]
    cand = np.nonzero((b > 0.75 * rq) & (rq < fr) & (np.abs(u) < W + reach) & (v < O[:, 1].max() + reach) &
                      (v > O[:, 1].min() - reach) & ~pinned[inv])[0]
    w = np.zeros(len(co))
    for i in cand:
        if mouth_sd(u[i], v[i]) > 0:
            dist = float(np.min(np.hypot(O[:, 0] - u[i], O[:, 1] - v[i])))
            w[i] = 1 - smoothstep(MOUTH_PRESS[0], MOUTH_PRESS[1], dist)
    t = np.zeros(len(co))
    t[cand] = -b[cand] + np.sqrt(np.maximum(b[cand] ** 2 - (rq[cand] ** 2 - fr * fr), 0))
    move = out[None, :] * (t * w)[:, None]
    me.vertices.foreach_set("co", (co + move).ravel())
    dist = np.linalg.norm(move, axis=1)
    at = me.attributes["flat"]
    flat = np.zeros(len(co), np.float32)
    at.data.foreach_get("value", flat)
    flat = np.maximum(flat, np.clip(w * smoothstep(0.0, 0.0008, dist), 0, 1))
    at.data.foreach_set("value", flat.astype(np.float32))
    me.update()
    # nothing pressed may end up facing into the bead (it would if Tripo's wall had overhung)
    moved = dist > 1e-7
    n_in = 0
    for poly in me.polygons:
        if group[poly.index] == G_BEAD and moved[list(poly.vertices)].any() and np.asarray(poly.normal) @ out < 0:
            n_in += 1
    log(f"face round the mouth pressed onto the face sphere: {int(moved.sum())} vertices moved "
        f"(most {dist.max() * 1000:.2f} mm), {n_in} faces left facing in")
    if n_in:
        problem(f"pressing the face round the mouth left {n_in} faces facing into the bead")


def mouth_uv(p):
    d = np.asarray(p, float) - MOUTH["c"]
    return float(d @ MOUTH["lf"]), float(d @ MOUTH["up"])


def mouth_point(u, v, depth):
    """The point at (u, v) in the mouth frame on the face sphere, pushed depth under it."""
    fc, fr = MOUTH["fc"], MOUTH["fr"]
    n = unit(MOUTH["c"] + MOUTH["lf"] * u + MOUTH["up"] * v - fc)
    return fc + n * (fr - depth)


def mouth_allowed(u, v, eyes_e, r_keep):
    """How deep under the face at (u, v) the pocket may go and stay r_keep from every eye centre in eyes_e."""
    fc, fr = MOUTH["fc"], MOUTH["fr"]
    n = unit(MOUTH["c"] + MOUTH["lf"] * u + MOUTH["up"] * v - fc)
    ps = fc + n * fr
    best = 1.0
    for E in eyes_e:
        q = ps - E
        b = float(n @ q)
        disc = b * b - (q @ q - r_keep * r_keep)
        if disc > 0:
            t = b - math.sqrt(disc)
            best = min(best, max(t, 0.0))
    return best


def cut_mouth(ob, eyes_e, r_keep):
    """Cut the face along the smile's outline, drop Tripo's old mouth inside it, and close the opening with the
    mouth's own pocket: a shallow bowl whose rim is the cut edge itself (welded), rounding over into it, never
    nearer than r_keep to either eye's centre. Pocket faces get group G_MOUTH."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    grp = bm.faces.layers.int["grp"]
    fc, fr, out = MOUTH["fc"], MOUTH["fr"], MOUTH["out"]
    W = MOUTH["half_width"]

    def info(co):
        p = np.array(co[:])
        u, v = mouth_uv(p)
        front = (p - fc) @ out > 0.75 * np.linalg.norm(p - fc)
        return u, v, front and np.linalg.norm(p - fc) - fr > -0.013 and abs(u) < W + 0.004

    def sd(co):
        u, v = mouth_uv(np.array(co[:]))
        return mouth_sd(u, v)

    def region_faces():
        return [f for f in bm.faces if f[grp] == G_BEAD and all(info(v.co)[2] for v in f.verts)]

    # weld Tripo's UV seams round the mouth (UVs stay per corner) so the cut edge is one connected loop
    bmesh.ops.remove_doubles(bm, verts=sorted({v for f in region_faces() for v in f.verts}, key=lambda v: v.index),
                             dist=1e-7)
    bm.faces.ensure_lookup_table()
    region = region_faces()
    edges = sorted({e for f in region for e in f.edges}, key=lambda e: e.index)
    on = []
    for e in edges:
        v1, v2 = e.verts
        f1, f2 = sd(v1.co), sd(v2.co)
        if f1 * f2 >= 0:
            continue
        a, b = 0.0, 1.0
        p1, p2 = v1.co.copy(), v2.co.copy()
        for _ in range(30):
            mdl = (a + b) / 2
            if (sd(p1.lerp(p2, mdl)) < 0) == (f1 < 0):
                a = mdl
            else:
                b = mdl
        t = min(max((a + b) / 2, 1e-4), 1 - 1e-4)
        ne, nv = bmesh.utils.edge_split(e, v1, t)
        on.append(nv)
    onset = set(on)
    n_face, n_odd = 0, 0
    for f in sorted({f for v in on for f in v.link_faces if f[grp] == G_BEAD}, key=lambda f: f.index):
        ons = [l.vert for l in f.loops if l.vert in onset]
        if len(ons) != 2:
            n_odd += len(ons) > 2
            continue
        v1, v2 = ons
        if any(v1 in e.verts and v2 in e.verts for e in f.edges):
            continue
        bmesh.utils.face_split(f, v1, v2)
        n_face += 1
    # the cut edge sits on the face sphere, or above it where the face bulges: points under it move out onto it,
    # along the mouth's outward axis, so they stay on the outline
    for nv in on:
        q = np.array(nv.co[:]) - fc
        if q @ q < fr * fr:
            b = float(q @ out)
            nv.co = V(fc + q + out * (-b + math.sqrt(b * b - (q @ q - fr * fr))))
    G_CUT = 99                     # faces dropped here, while the pocket is made (earlier drops stay G_DROP)
    n_drop = 0
    for f in bm.faces:
        if f[grp] == G_BEAD:
            c = f.calc_center_median()
            u, v, ok = info(c)
            if ok and mouth_sd(u, v) < 0:
                f[grp] = G_CUT
                n_drop += 1

    def cut_edge():
        """The opening's edge: edges between a face dropped here and a kept bead face, walked into one loop."""
        bnd = sorted((e for e in {e for f in bm.faces if f[grp] == G_CUT for e in f.edges}
                      if len(e.link_faces) == 2 and sorted(f[grp] for f in e.link_faces) == sorted((G_BEAD, G_CUT))),
                     key=lambda e: e.index)
        nxt = {}
        for e in bnd:
            a, b = e.verts
            nxt.setdefault(a, []).append(b)
            nxt.setdefault(b, []).append(a)
        if not bnd or any(len(x) != 2 for x in nxt.values()):
            problem(f"the mouth's cut edge is not one clean loop ({len(bnd)} edges)")
            return None
        start = min(nxt, key=lambda v: v.index)
        lp, prev = [start], None
        while True:
            cands = [w for w in nxt[lp[-1]] if w is not prev]
            nv = cands[0] if prev is not None else min(cands, key=lambda w: w.index)
            if nv is start:
                break
            prev = lp[-1]
            lp.append(nv)
        if len(lp) != len(nxt):
            problem(f"the mouth's cut edge has {len(nxt)} points but its loop {len(lp)}")
        return lp

    loop = cut_edge()
    # where the outline passed close by a vertex the edge takes a step far shorter than the rest, which can run
    # backwards round the mouth: merge such pairs at their middle, so the edge runs one way round with no slivers
    n_merged = 0
    if loop is not None:
        tmap, used = {}, set()
        for k in range(len(loop)):
            a, b = loop[k], loop[(k + 1) % len(loop)]
            if a in used or b in used:
                continue
            if (a.co - b.co).length < MOUTH_MERGE:
                a.co = (a.co + b.co) / 2
                tmap[b] = a
                used.update((a, b))
        if tmap:
            bmesh.ops.weld_verts(bm, targetmap=tmap)
            n_merged = len(tmap)
            loop = cut_edge()
    if loop is None:
        for f in bm.faces:
            if f[grp] == G_CUT:
                f[grp] = G_DROP
        bm.to_mesh(ob.data)
        bm.free()
        return None
    uvl = np.array([mouth_uv(np.array(v.co[:])) for v in loop])
    vc = MOUTH["pocket_c"]
    ang = np.arctan2(uvl[:, 1] - vc, uvl[:, 0])
    area = 0.5 * np.sum(uvl[:, 0] * np.roll(uvl[:, 1], -1) - np.roll(uvl[:, 0], -1) * uvl[:, 1])
    if area < 0:
        loop, uvl, ang = loop[::-1], uvl[::-1], ang[::-1]
    k0 = int(np.argmin(np.mod(ang, 2 * math.pi)))
    loop, uvl = loop[k0:] + loop[:k0], np.roll(uvl, -k0, axis=0)
    ang = np.unwrap(np.arctan2(uvl[:, 1] - vc, uvl[:, 0]))
    ang = ang - ang[0] + np.mod(np.arctan2(uvl[0, 1] - vc, uvl[0, 0]), 2 * math.pi)
    n_back = int((np.diff(np.r_[ang, ang[0] + 2 * math.pi]) <= 0).sum())
    if n_back:
        problem(f"the mouth's cut edge runs backwards round the mouth in {n_back} places")
    # inner rings: N2 points each, on rays from the pocket's middle, scaled in from the cut edge itself (so the first
    # ring runs parallel to it and the faces between can't fold); depth eased in, clamped off the eyes
    N2 = 40
    scales = (0.92, 0.84, 0.70, 0.50, 0.28)
    depths = (0.06, 0.24, 0.55, 0.82, 0.96)          # shares of MOUTH_DEPTH: a rim that rounds over into a bowl
    a2 = np.linspace(0, 2 * math.pi, N2, endpoint=False) + 1e-4
    n1 = len(loop)

    def to_cut_edge(a):
        """How far from the pocket's middle the ray at angle a meets the cut edge (a closed polygon round it)."""
        dx, dy = math.cos(a), math.sin(a)
        best = None
        for k in range(n1):
            x1, y1 = uvl[k, 0], uvl[k, 1] - vc
            x2, y2 = uvl[(k + 1) % n1, 0], uvl[(k + 1) % n1, 1] - vc
            ex, ey = x2 - x1, y2 - y1
            den = dx * ey - dy * ex
            if abs(den) < 1e-15:
                continue
            t, sg = (x1 * ey - y1 * ex) / den, (x1 * dy - y1 * dx) / den
            if t > 0 and -1e-9 <= sg <= 1 + 1e-9:
                best = t if best is None else min(best, t)
        return best

    rim = []
    for a in a2:
        r = to_cut_edge(a)
        rim.append((r * math.cos(a), vc + r * math.sin(a)))
    rings, min_clear = [], 1.0
    for sc_, dp in zip(scales, depths):
        ring = []
        for (u0, v0) in rim:
            u, v = u0 * sc_, vc + (v0 - vc) * sc_
            dpt = min(MOUTH_DEPTH * dp, mouth_allowed(u, v, eyes_e, r_keep) - 0.0002)
            ring.append(bm.verts.new(V(mouth_point(u, v, max(dpt, 0.0)))))
        rings.append(ring)
    dpt = min(MOUTH_DEPTH, mouth_allowed(0.0, vc, eyes_e, r_keep) - 0.0002)
    centre = bm.verts.new(V(mouth_point(0.0, vc, dpt)))
    new_faces = []
    # zip the cut edge (any number of points) to the first ring by angle round the pocket's middle
    i = j = 0
    a_in = list(a2) + [a2[0] + 2 * math.pi]
    a_out = list(ang) + [ang[0] + 2 * math.pi]
    while i < n1 or j < N2:
        if j >= N2 or (i < n1 and a_out[i + 1] < a_in[j + 1]):
            new_faces.append(bm.faces.new((loop[i], loop[(i + 1) % n1], rings[0][j % N2])))
            i += 1
        else:
            new_faces.append(bm.faces.new((loop[i % n1], rings[0][(j + 1) % N2], rings[0][j % N2])))
            j += 1
    for ra, rb in zip(rings[:-1], rings[1:]):
        for j in range(N2):
            new_faces.append(bm.faces.new((ra[j], ra[(j + 1) % N2], rb[(j + 1) % N2], rb[j])))
    for j in range(N2):
        new_faces.append(bm.faces.new((rings[-1][j], rings[-1][(j + 1) % N2], centre)))
    for f in new_faces:
        f[grp] = G_MOUTH
    for f in bm.faces:
        if f[grp] == G_CUT:
            f[grp] = G_DROP
    allv = {v for f in new_faces for v in f.verts}
    for v in allv:
        p = np.array(v.co[:])
        for E in eyes_e:
            min_clear = min(min_clear, float(np.linalg.norm(p - E)) - r_keep)
    bm.normal_update()
    flipped = sum(1 for f in new_faces if (np.array(f.normal[:]) @ out) < 0)
    bm.to_mesh(ob.data)
    bm.free()
    log(f"mouth cut: {len(on)} edges split, {n_face} faces split, {n_drop} faces of the old mouth dropped"
        + (f" ({n_odd} faces crossed more than twice, left whole)" if n_odd else "")
        + (f", {n_merged} close pairs on the cut edge merged" if n_merged else "")
        + f"; pocket {len(new_faces)} faces on a {n1}-point rim, {MOUTH_DEPTH * 1000:.1f} mm deep at most, "
          f"{min_clear * 1000:.2f} mm clear of the keep-out round each eye")
    if min_clear < -1e-6:
        problem(f"the mouth's pocket comes {-min_clear * 1000:.2f} mm inside an eye's keep-out")
    if flipped:
        problem(f"{flipped} of the mouth pocket's faces face into the bead")
    return True


DEC_TARGET = {"knot": 2750, "cap": 760, "bead": 1400}  # faces of each Tripo part after decimation (the back)
FRONT_CONE_DEG = 58.0       # bead faces within this angle of forward are the face: they keep all of Tripo's faces


def front_faces(me):
    c = np.zeros(len(me.polygons) * 3)
    me.polygons.foreach_get("center", c)
    c = c.reshape(-1, 3)
    mat = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("material_index", mat)
    u = c / np.linalg.norm(c, axis=1)[:, None]
    return (mat == 0) & (-u[:, 1] > math.cos(math.radians(FRONT_CONE_DEG))), mat


def decimate_pass(ob, part, target_part_faces, keep_front=False):
    """Collapse part's faces (material index) down to target_part_faces; everything else stays as it is."""
    me = ob.data
    front, mat = front_faces(me)
    sel = mat == part
    if keep_front:
        sel = sel & ~front
    nv = len(me.vertices)
    w = np.ones(nv)
    for p in me.polygons:
        if not sel[p.index]:
            w[list(p.vertices)] = 0.0
    bm = bmesh.new()
    bm.from_mesh(me)
    for e in bm.edges:
        if len(e.link_faces) != 2:
            w[e.verts[0].index] = 0.0
            w[e.verts[1].index] = 0.0
    bm.free()
    n_tot = len(me.polygons)
    n_part = int((mat == part).sum())
    goal = n_tot - (n_part - target_part_faces)
    if goal >= n_tot:
        return
    vg = ob.vertex_groups.new(name="dec")
    for v in np.nonzero(w > 0)[0]:
        vg.add([int(v)], 1.0, "REPLACE")
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = goal / n_tot
    mod.use_collapse_triangulate = True
    mod.vertex_group = "dec"
    mod.vertex_group_factor = 1.0
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.vertex_groups.remove(ob.vertex_groups["dec"])
    mat2 = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("material_index", mat2)
    log(f"decimate {['bead', 'cap', 'knot'][part]}{' (back)' if keep_front else ''}: {n_part} -> "
        f"{int((mat2 == part).sum())} faces (aim {target_part_faces})")


def tripo_parts(low, group):
    """Two objects: 'bake_src' (the kept faces with Tripo's UVs and maps: the bake's source) and 'tripo' (the
    same faces welded and decimated, with material slots bead / cap / knot)."""
    keep = group != G_DROP
    src = copy_object(low, "bake_src")
    delete_faces(src, keep & (group != G_MOUTH))
    parts = copy_object(low, "tripo")
    me = parts.data
    me.materials.clear()
    for g in ("bead", "cap", "knot", "mouth"):
        me.materials.append(bpy.data.materials.new("part_" + g))
    idx = np.array([{G_BEAD: 0, G_CAP: 1, G_KNOT: 2, G_MOUTH: 3}.get(int(g), 0) for g in group])
    me.polygons.foreach_set("material_index", idx)
    delete_faces(parts, keep)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)  # weld Tripo's UV seams so decimation can't tear
    bm.to_mesh(me)
    bm.free()
    if "grp" in me.attributes:
        me.attributes.remove(me.attributes["grp"])
    n0 = len(me.polygons)
    # decimate part by part. Blender's collapse never moves a vertex whose weight is 0, so each pass gives 0 to
    # vertices shared with another part, on an open edge (round the eye holes and the stub) or, for the bead, on
    # the face: the parts' shared edges stay closed, the holes keep their size under the rims, the face keeps
    # every detail
    decimate_pass(parts, 2, DEC_TARGET["knot"])
    decimate_pass(parts, 1, DEC_TARGET["cap"])
    decimate_pass(parts, 0, DEC_TARGET["bead"], keep_front=True)
    tidy_parts(me)
    counts = np.bincount([p.material_index for p in me.polygons], minlength=4)
    log(f"decimated Tripo parts: {n0} -> {len(me.polygons)} faces (bead {counts[0]}, cap {counts[1]}, knot {counts[2]}, "
        f"the remade mouth {counts[3]})")
    # smooth normals with creases kept, frozen as custom normals so the parts' shared edges shade as one
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(48))
    cn = np.zeros(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    me.normals_split_custom_set(cn.reshape(-1, 3).tolist())
    while me.uv_layers:  # the atlas map is made later
        me.uv_layers.remove(me.uv_layers[0])
    return src, parts


LOOSE_MAX = 6               # after decimation, loose bits of this many faces or fewer are dropped (two little lumps
                            # in the bead by the bottom knob, of 4 and 6 faces, stood out as specks)


def tidy_parts(me):
    """After decimation: drop faces that repeat another's corners, and loose bits of LOOSE_MAX faces or fewer; then
    wind each Tripo part's faces the same way as their neighbours, facing out (the remade mouth is left as built)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    seen, dup = {}, []
    for f in bm.faces:
        key = frozenset(v.index for v in f.verts)
        if key in seen:
            dup.append(f)
        else:
            seen[key] = f
    bmesh.ops.delete(bm, geom=dup, context="FACES_ONLY")
    bm.faces.ensure_lookup_table()
    comp, loose, bits = {}, [], []
    for f in bm.faces:
        if f in comp:
            continue
        stack, members = [f], []
        comp[f] = True
        while stack:
            g = stack.pop()
            members.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in comp:
                        comp[h] = True
                        stack.append(h)
        if len(members) <= LOOSE_MAX:
            loose += members
            c = sum((g.calc_center_median() for g in members), Vector()) / len(members)
            bits.append(f"{len(members)} {['bead', 'cap', 'knot', 'mouth'][members[0].material_index]} faces at "
                        f"{np.round(np.array(c[:]) * 1000, 1).tolist()} mm")
    log("loose bits dropped: " + ("; ".join(bits) if bits else "none"))
    bmesh.ops.delete(bm, geom=loose, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    flips = 0
    for part in (0, 1, 2):
        faces = [f for f in bm.faces if f.material_index == part]
        before = {f: f.normal.copy() for f in faces}
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        bm.normal_update()
        flips += sum(1 for f in faces if f.normal.dot(before[f]) < 0)
    bm.to_mesh(me)
    bm.free()
    log(f"tidied the Tripo parts: {len(dup)} repeated faces and {len(loose)} faces in loose bits dropped, "
        f"{flips} faces turned to face out like their neighbours")


def boundary_loops(ob, near, radius):
    """The holes in the mesh near a point: a list of loops of vertex positions, each in order round its hole. Walks the
    open edges face by face round each vertex, so a hole that touches another at one corner is followed correctly;
    a loop that passes a corner twice is split there into its two holes."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    nearv = V(near)
    todo = {e for e in bm.edges if e.is_boundary and ((e.verts[0].co + e.verts[1].co) / 2 - nearv).length < radius}
    loops = []
    while todo:
        e0 = min(todo, key=lambda e: e.index)   # always start from the same edge: the same file every build
        todo.discard(e0)
        l0 = e0.link_loops[0]
        chain, l, guard = [l0.vert], l0, 0
        while True:
            guard += 1
            nxt = l.link_loop_next
            while not nxt.edge.is_boundary:  # turn round the vertex, face by face, to the next open edge
                nxt = nxt.link_loop_radial_next.link_loop_next
                guard += 1
                if guard > 100000:
                    break
            if nxt is l0 or guard > 100000:
                break
            todo.discard(nxt.edge)
            chain.append(nxt.vert)
            l = nxt
        # split a loop that passes the same corner twice into its two holes
        stack = [chain]
        while stack:
            c = stack.pop()
            seen = {}
            for i, v in enumerate(c):
                if v in seen:
                    j = seen[v]
                    stack.append(c[j:i])
                    stack.append(c[:j] + c[i:])
                    break
                seen[v] = i
            else:
                loops.append(np.array([v.co[:] for v in c]))
    bm.free()
    return loops


# =========================================================================================================
# 4. New parts in code: the eyes, the plug, the stem, the tail
# =========================================================================================================

class EyeBuild:
    """One eye's geometry. Heights z are along the eye's axis from S; E is the eyeball's centre."""

    def __init__(self, sk):
        e = EYE
        self.sk = sk
        R = sk["sphere_r"]
        self.sag = lambda rho: math.sqrt(R * R - rho * rho) - R
        self.z_lip = self.sag(e["lip_rho"]) + e["lip_up"]
        self.z_E = self.z_lip - e["ball_depth"]
        self.E = sk["S"] + sk["a"] * self.z_E
        self.r_lipE = math.hypot(e["lip_rho"], e["ball_depth"])        # the lip's edge, seen from E
        self.rb = self.r_lipE - e["lid_gap"] - e["lip_clear"]          # eyeball radius
        self.rl = self.rb + e["lid_gap"]                               # lid shell radius
        self.rc = self.r_lipE                                          # socket cup radius: through the lip's edge
        self.th_open = math.degrees(math.atan2(e["lip_rho"], e["ball_depth"]))  # the opening's half-angle at E
        self.x, self.y, self.z = sk["x"], sk["y"], sk["a"]

    def world(self, p):
        """Eye-local (x, y, z from E) to game space."""
        x, y, z = p
        return self.E + self.x * x + self.y * y + self.z * z

    @staticmethod
    def obj_local(p):
        """Eye-local (x, y, z from E) to the eye object's own coordinates (Blender: -Y looks out, +Z up)."""
        x, y, z = p
        return (x, -z, y)

    def basis(self):
        m = Matrix((V(self.x), V(-self.z), V(self.y))).transposed().to_4x4()
        m.translation = V(self.E)
        return m


def build_eye_parts(side, sk):
    eb = EyeBuild(sk)
    e = EYE
    sag = eb.sag
    zE = eb.z_E
    segs = 32
    # --- the rim: skirt tucked into the face, bevel, crown, inner slope, lip, then the socket cup round E ------
    zc = sag(e["crown_rho"]) + e["crown_up"]
    ro = e["rim_outer"]
    prof = [
        (ro + 0.0006, sag(ro + 0.0006) - 0.0006),
        (ro, sag(ro) + 0.00005),
        (ro - 0.0004, sag(ro - 0.0004) + 0.0010),
        (e["crown_rho"] + 0.0005, zc - 0.00025),
        (e["crown_rho"], zc),
        (e["crown_rho"] - 0.0006, zc - 0.0003),
        (e["lip_rho"] + 0.00045, eb.z_lip + 0.00035),
    ]
    th_lip = math.radians(eb.th_open)
    for th in np.linspace(th_lip, math.radians(100), 3):  # the cup, from the lip's edge round past the equator
        prof.append((eb.rc * math.sin(th), zE + eb.rc * math.cos(th)))
    cup_from = 7

    def rim_uv(x, y, z, k):
        u = 0.30 + 0.24 * (x / 0.021) if k < cup_from else 0.86 + 0.05 * (x / 0.021)
        return reg_uv(REG_BRASS, u, 0.5 + 0.44 * (y / 0.021))

    v, f, uv = lathe([(r, z - zE) for r, z in prof], segs, lambda p, k, j: eb.obj_local(p), rim_uv, flip=True)
    rim = make_mesh(f"eye.{side}.rim", v, f, uv, sharp_deg=42)

    # --- the glass: a dome from just inside the lip up over the eyeball ----------------------------------------
    c = e["lip_rho"] - 0.0001
    z_edge = eb.z_lip - 0.0001
    z_apex = zE + eb.rl + e["glass_up"]
    h = z_apex - z_edge
    Rg = (h * h + c * c) / (2 * h)
    psi_edge = math.asin(c / Rg)
    gprof = [(Rg * math.sin(p), z_apex - Rg + Rg * math.cos(p)) for p in np.linspace(0, psi_edge, 6)]
    gprof[-1] = (c, z_edge)
    eb.glass = (c, z_apex, Rg)          # where the painted catchlights land is worked out from these (catchlights)
    gl_min = min(math.hypot(r, z - zE) for r, z in
                 [(Rg * math.sin(p), z_apex - Rg + Rg * math.cos(p)) for p in np.linspace(0, psi_edge, 200)])
    if gl_min < eb.rl + 0.0001:
        problem(f"eye {side}: the glass comes within {(gl_min - eb.rl) * 1000:.2f} mm of the lid's path")

    def glass_uv(x, y, z, k):
        return reg_uv(REG_GLASS[side], 0.5 + 0.5 * x / c, 0.5 + 0.5 * y / c, 3)

    v, f, uv = lathe([(r, z - zE) for r, z in gprof], segs, lambda p, k, j: eb.obj_local(p), glass_uv)
    glass = make_mesh(f"eye.{side}.glass", v, f, uv)

    # --- the eyeball: white, iris and pupil, painted by angle from the front pole (its own gaze axis) ---------
    rb = eb.rb
    thetas = (0, 7, 14, 20, 26, 32, 40, 50, 62, 78, BALL_THETA_MAX)
    bprof = [(rb * math.sin(math.radians(t)), rb * math.cos(math.radians(t))) for t in thetas]

    def ball_uv(x, y, z, k):
        th = math.atan2(math.hypot(x, y), z)
        r = math.degrees(th) / BALL_THETA_MAX * 0.5
        ph = math.atan2(y, x)
        return reg_uv(REG_IRIS, 0.5 + r * math.cos(ph), 0.5 + r * math.sin(ph))

    v, f, uv = lathe(bprof, 28, lambda p, k, j: eb.obj_local(p), ball_uv)
    ball = make_mesh(f"eye.{side}.ball", v, f, uv)

    # --- the lid: a brass shell about E with a rolled edge, built open (turned up and back inside the rim) ------
    rl = eb.rl
    half = math.radians(e["lid_half_deg"])
    lprof = [(rl * math.sin(t), rl * math.cos(t)) for t in np.linspace(0, half, 5)]
    edge_in = rl - 0.0005
    lprof.append(((rl - 0.00025) * math.sin(half + 0.012), (rl - 0.00025) * math.cos(half + 0.012)))
    lprof.append((edge_in * math.sin(half), edge_in * math.cos(half)))
    lprof.append((edge_in * math.sin(half - 0.12), edge_in * math.cos(half - 0.12)))
    open_rot = Matrix.Rotation(-math.radians(e["lid_open_deg"]), 3, "X")  # eye-local x; closing turns it back

    def lid_pt(p, k, j):
        return eb.obj_local(tuple(open_rot @ Vector(p)))

    def lid_uv(x, y, z, k):
        u = 0.30 + 0.22 * x / rl if k < 5 else 0.88
        return reg_uv(REG_BRASS, u, 0.5 + 0.40 * y / rl)

    v, f, uv = lathe(lprof, 20, lid_pt, lid_uv)
    lid = make_mesh(f"eyelid.{side}", v, f, uv, sharp_deg=60)

    # checks: the open lid hides behind the rim; the closed lid covers the opening; the iris stays in the lens
    lowest = e["lid_open_deg"] - e["lid_half_deg"]
    if lowest < eb.th_open + 4:
        problem(f"eye {side}: the open lid's edge ({lowest:.0f} deg) shows in the opening ({eb.th_open:.0f} deg)")
    if e["lid_half_deg"] < eb.th_open + 3:
        problem(f"eye {side}: the closed lid ({e['lid_half_deg']} deg) doesn't cover the opening")
    th_white = math.degrees(math.asin(min(1.0, e["lip_rho"] / rb)))  # the white seen from the front
    reach_rest = e["rest_turn_deg"] + e["iris_deg"]                   # the iris's inner edge at rest
    reach = reach_rest + e["look_deg"]                                # ... and at the look limit toward the nose
    if reach_rest > th_white - 2:
        problem(f"eye {side}: at rest the iris touches the rim ({reach_rest:.0f} deg against {th_white:.0f})")
    if reach > th_white + e["iris_tuck_deg"]:
        problem(f"eye {side}: at the look limit the iris goes {reach - th_white:.1f} deg under the rim "
                f"(allowed {e['iris_tuck_deg']})")
    if BALL_THETA_MAX < eb.th_open + e["rest_turn_deg"] + e["look_deg"] + 8:
        problem(f"eye {side}: the eyeball mesh's edge can show")
    log(f"eye {side}: centre {np.round(eb.E, 4).tolist()}, eyeball r {rb * 1000:.2f} mm, opening {eb.th_open:.1f} deg, "
        f"white seen to {th_white:.1f} deg, iris edge toward the nose at {reach_rest:.0f} deg at rest and "
        f"{reach:.0f} deg at the look limit, glass apex {(z_apex - eb.z_lip) * 1000:.1f} mm over the lip, "
        f"glass {(gl_min - eb.rl) * 1000:.2f} mm clear of the lid's path")

    emp = bpy.data.objects.new(f"eye.{side}", None)
    emp.empty_display_type = "ARROWS"
    emp.empty_display_size = 0.01
    bpy.context.scene.collection.objects.link(emp)
    emp.matrix_world = eb.basis()
    for ob in (rim, glass, ball, lid):
        ob.parent = emp
        ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.matrix_basis = Matrix.Identity(4)
    # the eyeball's rest turn: inward about the eye's up axis (Blender local Z); left eye inward = toward -X
    turn = math.radians(e["rest_turn_deg"]) * (-1 if side == "L" else 1)
    ball.rotation_mode = "QUATERNION"
    ball.rotation_quaternion = Quaternion((0, 0, 1), turn)
    return {"empty": emp, "rim": rim, "glass": glass, "ball": ball, "lid": lid, "build": eb, "rest_turn": turn}


CATCH_REF = {"main": (0.10, 0.30), "glint": (0.20, -0.22)}  # where eye.R's catchlight and glint sit on its lens
                            # (lens-plane units, -1..1, +x Tassel's left); seen from the front they land up and to
                            # the picture's left of its pupil, and low beside it. eye.L's are placed so they land the
                            # same way round its own pupil, as one light in both eyes does (the concept's catchlights
                            # both sit up and to the left of the pupils)


def catchlights(eyes):
    """Each lens's catchlight and glint (lens-plane units), so that seen from straight ahead they sit at the same place
    beside each pupil (eye.R's, from CATCH_REF). Each lens faces 25.8 deg out and is domed, so the same spot on both
    lenses lands on opposite sides of the two pupils; eye.L's spots are found by Newton's method on the dome."""
    def screen(p):                  # the front view: x to the picture's right (Tassel's left), y up
        return np.array((p[0], p[2]))

    def on_lens(eb, g):
        c, z_apex, Rg = eb.glass
        rho = c * math.hypot(g[0], g[1])
        z = z_apex - Rg + math.sqrt(max(Rg * Rg - rho * rho, 0.0))
        return screen(eb.world((g[0] * c, g[1] * c, z - eb.z_E)))

    def pupil(side):
        eb, t = eyes[side]["build"], eyes[side]["rest_turn"]
        return screen(eb.world((math.sin(t) * eb.rb, 0.0, math.cos(t) * eb.rb)))

    out = {"R": dict(CATCH_REF), "L": {}}
    for key, g0 in CATCH_REF.items():
        want = on_lens(eyes["R"]["build"], g0) - pupil("R")
        g = np.array((-g0[0], g0[1]), float)
        eb = eyes["L"]["build"]
        for _ in range(30):
            f = on_lens(eb, g) - pupil("L") - want
            J = np.zeros((2, 2))
            for k in range(2):
                dg = np.zeros(2)
                dg[k] = 1e-4
                J[:, k] = (on_lens(eb, g + dg) - pupil("L") - want - f) / 1e-4
            g = g - np.linalg.solve(J, f)
        err = np.linalg.norm(on_lens(eb, g) - pupil("L") - want)
        out["L"][key] = (float(g[0]), float(g[1]))
        log(f"catchlight {key}: eye.R at {g0} on its lens, eye.L at {tuple(np.round(g, 3))}, each "
            f"{np.round(want * 1000, 1).tolist()} mm from its pupil seen from the front (off by {err * 1e6:.1f} um)")
        if err > 1e-5 or np.hypot(*g) > 0.75:
            problem(f"eye.L's {key} can't land where eye.R's does ({tuple(np.round(g, 3))})")
    return out


FLAKE_TUCK = 0.0012         # bead points standing on top of the knot go this far under its outer surface


def tuck_flakes(parts):
    """Tripo's bead ends in jagged slivers along the knot's edge, and a few stand on top of the knot's ropes (the pale
    flakes on the rope under the face). Every point used by bead faces alone that lies above the knot's outer surface,
    along its own direction from the bead's centre, is pushed in along that direction to FLAKE_TUCK under it."""
    me = parts.data
    knot_bvh = bvh_from([(parts, (2,))])
    n = len(me.vertices)
    co = np.zeros(n * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    only_bead, used = np.ones(n, bool), np.zeros(n, bool)
    for p in me.polygons:
        vs = list(p.vertices)
        used[vs] = True
        if p.material_index != 0:
            only_bead[vs] = False
    moved, lift = [], []
    for vi in np.nonzero(only_bead & used)[0]:
        r = float(np.linalg.norm(co[vi]))
        d = co[vi] / r
        hit = knot_bvh.ray_cast(V(d * 0.2), V(-d), 0.2)
        if hit[0] is None:
            continue
        rk = 0.2 - hit[3]
        if r > rk + 0.0002:
            co[vi] = d * (rk - FLAKE_TUCK)
            moved.append(d)
            lift.append(r - rk)
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    if moved:
        D = np.array(moved)
        lon = np.degrees(np.arctan2(-D[:, 0], -D[:, 1]))
        lat = np.degrees(np.arcsin(np.clip(D[:, 2], -1, 1)))
        log(f"bead slivers standing on the knot tucked under it: {len(moved)} points (up to {max(lift) * 1000:.1f} mm "
            f"above it; lon {lon.min():.0f} to {lon.max():.0f} deg, lat {lat.min():.0f} to {lat.max():.0f} deg)")
    else:
        log("bead slivers standing on the knot tucked under it: none")
    return len(moved)


RIM_CLEAR = 0.0004          # knot points over an eye's rim go out from the eye's axis to this beyond the rim's edge


def clear_rims(knot, eyes):
    """One of Tripo's ropes crosses eye.R's brass rim at its upper outer edge and shows as a cream sliver at the
    glass's edge. Every knot point that lies inside an eye's rim and above the rim's surface (or in front of the
    socket, inside the lip) is pushed out from the eye's axis, at its own height, to RIM_CLEAR beyond the rim's outer
    edge, so the rope passes round the rim instead of through it. Points under the rim's surface are hidden and stay.
    The knot's open edge (where it meets the bead, or ends) moves only inside the rim's outer edge, where the rim
    covers any gap it leaves. Runs after the bake: the texture stays on the rope."""
    me = knot.data
    bm = bmesh.new()
    bm.from_mesh(me)
    edge_v = np.zeros(len(me.vertices), bool)
    for e in bm.edges:
        if e.is_boundary:
            edge_v[[v.index for v in e.verts]] = True
    bm.free()
    co = vert_array(knot)
    ro, lip, crown = EYE["rim_outer"], EYE["lip_rho"], EYE["crown_rho"]
    info = []
    for s in ("L", "R"):
        eb = eyes[s]["build"]
        sag = eb.sag
        zc = sag(crown) + EYE["crown_up"]
        # the rim's top surface, (rho, height from S), from the lip out to the outer edge, as build_eye_parts lays it
        top_rho = np.array((lip + 0.00045, crown - 0.0006, crown, crown + 0.0005, ro - 0.0004, ro))
        top_h = np.array((eb.z_lip + 0.00035, zc - 0.0003, zc, zc - 0.00025, sag(ro - 0.0004) + 0.0010,
                          sag(ro) + 0.00005))
        rel = co - eb.E
        along = rel @ eb.z
        h = along + eb.z_E
        radial = rel - np.outer(along, eb.z)
        rho = np.linalg.norm(radial, axis=1)
        floor = np.where(rho < lip + 0.00045, eb.z_E, np.interp(rho, top_rho, top_h))
        sel = ((rho < ro + RIM_CLEAR) & (rho > 1e-6) & (h > floor - 0.0001) & (h < zc + 0.03)
               & (~edge_v | (rho < ro)))
        if sel.any():
            out = radial[sel] / rho[sel][:, None] * (ro + RIM_CLEAR)
            co[sel] = eb.E + np.outer(along[sel], eb.z) + out
            info.append(f"eye {s}: {int(sel.sum())} points (from {rho[sel].min() * 1000:.1f} mm off the axis)")
        else:
            info.append(f"eye {s}: none")
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    log("knot points pushed off the eye rims: " + "; ".join(info))


def build_plug(loop_pts, name="plug", u_mid=0.30, uv_rect=None, hidden=False):
    """Close a hole in Tripo's mesh with a brass patch that follows the bead's round surface (a sphere about the bead's
    centre at the hole's own radius). The patch's edge is the hole's own edge, so the two meet exactly. Where the
    edge, seen from some direction, is a simple loop (it doesn't cross itself), the patch is triangulated flat as
    seen from there (a constrained Delaunay triangulation, with points inside about a quarter of its half-width
    apart) and its inside points are carried onto the sphere along the same lines of sight, so every face faces out
    and none folds over; the bead's centre is tried first, then straight down the hole's mean direction, then
    directions tipped round both. An edge that crosses itself from every side (it runs under a rope) gets the older
    patch: the edge's own polygon, cut finer, its inside relaxed onto the sphere, with folded faces evened out.
    u_mid picks the brass of the swatch: 0.30 the bead's, 0.88 the darker brass of a cavity; with uv_rect, the patch
    is mapped across that rectangle of the atlas instead (painted on its own later). hidden: the patch lies under a
    wrap, so faces against their neighbours are only logged (the visibility ray test judges what shows). Returns the
    object, its middle and each edge point's (u, v) in 0..1 across uv_rect (or None)."""
    from mathutils.geometry import delaunay_2d_cdt
    c = loop_pts.mean(0)
    _, _, vt = np.linalg.svd(loop_pts - c)
    n = vt[2] if vt[2] @ c > 0 else -vt[2]
    R_s = float(np.percentile(np.linalg.norm(loop_pts, axis=1), 10))  # the bead's radius round the hole (an edge
                                                                     # that climbs a rope doesn't lift the patch)
    m = len(loop_pts)
    rel = loop_pts - c
    r_max = float(np.linalg.norm(rel - np.outer(rel @ n, n), axis=1).max())

    def frame(n0):
        xx = np.cross((0, 0, 1.0), n0)
        xx = unit(xx if np.linalg.norm(xx) > 0.1 else np.cross((1.0, 0, 0), n0))
        return xx, np.cross(n0, xx)

    def try_cdt(n0, central):
        xx, yy = frame(n0)
        if central:
            wq = loop_pts / (loop_pts @ n0)[:, None]   # projected from the bead's centre onto the plane at 1
        else:
            wq = loop_pts - c
        q = np.c_[wq @ xx, wq @ yy]
        qm = float(np.linalg.norm(q - q.mean(0), axis=1).max())
        step = qm / 4.0
        g0 = q.mean(0)
        gx = np.arange(g0[0] - qm, g0[0] + qm + 1e-12, step)
        gy = np.arange(g0[1] - qm, g0[1] + qm + 1e-12, step)
        G = np.array([(x, y) for x in gx for y in gy])
        a, b = q, np.roll(q, -1, axis=0)
        inside = np.zeros(len(G), bool)
        for (x0, y0), (x1, y1) in zip(a, b):
            cross = ((y0 > G[:, 1]) != (y1 > G[:, 1]))
            xi = x0 + (G[:, 1] - y0) * (x1 - x0) / np.where(abs(y1 - y0) < 1e-15, 1e-15, y1 - y0)
            inside ^= cross & (G[:, 0] < xi)
        ab = b - a
        t = np.clip((((G[:, None, :] - a[None]) * ab[None]).sum(-1)) / np.maximum((ab * ab).sum(-1), 1e-18)[None],
                    0, 1)
        d_edge = np.linalg.norm(G[:, None, :] - (a[None] + t[..., None] * ab[None]), axis=-1).min(1)
        G = G[inside & (d_edge > 0.5 * step)]
        pts2 = [Vector((float(x), float(y))) for x, y in np.r_[q, G]]
        vco, _, fcs, orig, _, _ = delaunay_2d_cdt(pts2, [(i, (i + 1) % m) for i in range(m)], [list(range(m))], 1,
                                                  1e-12, True)
        if len(vco) != m + len(G) or not fcs:
            return None
        P3 = []
        for k, co in enumerate(vco):
            src = [i for i in orig[k] if i < m]
            if src:
                P3.append(loop_pts[src[0]])
            elif central:
                P3.append(unit(n0 + xx * co[0] + yy * co[1]) * R_s)
            else:
                p0 = c + xx * co[0] + yy * co[1]
                bq = float(p0 @ n0)
                disc = bq * bq - float(p0 @ p0) + R_s * R_s
                P3.append(p0 + n0 * (-bq + math.sqrt(disc)) if disc > 0 else unit(p0) * R_s)
        faces = []
        for f in fcs:
            f = list(f)
            x = [vco[i] for i in f]
            area2 = sum(x[i][0] * x[(i + 1) % len(x)][1] - x[(i + 1) % len(x)][0] * x[i][1] for i in range(len(x)))
            faces.append(f if area2 > 0 else f[::-1])  # counter-clockwise seen from outside: facing out
        return P3, faces, len(G)

    tries = [(unit(c), True), (n, False)]
    for base in (unit(c), n):
        u_, w_ = frame(base)
        for tilt in (15, 30):
            for k in range(8):
                ph = 2 * math.pi * k / 8
                tries.append((unit(base * math.cos(math.radians(tilt))
                                   + (u_ * math.cos(ph) + w_ * math.sin(ph)) * math.sin(math.radians(tilt))),
                              base is not n))
    made, how = None, "relaxed"
    for i, (n0, central) in enumerate(tries):
        made = try_cdt(n0, central)
        if made is not None:
            how = (f"seen from the bead's centre" if central else "seen down its mean direction") + (
                "" if i < 2 else f", tipped {ang_deg(n0, unit(c) if central else n):.0f} deg")
            break
    xx_, yy_ = frame(n)

    def uv_of(p):
        dd = np.asarray(p) - c
        if uv_rect is None:
            return reg_uv(REG_BRASS, u_mid + 0.08 * (dd @ xx_) / r_max, 0.5 + 0.4 * (dd @ yy_) / r_max)
        return reg_uv(uv_rect, 0.5 + 0.5 * (dd @ xx_) / r_max, 0.5 + 0.5 * (dd @ yy_) / r_max, 3)

    if made is not None:
        P3, faces, n_in = made
        ob = make_mesh(name, P3, faces, [[uv_of(P3[i]) for i in f] for f in faces])
    else:
        n_in = None
        bm = bmesh.new()
        vs = [bm.verts.new(V(p)) for p in loop_pts]
        f = bm.faces.new(vs)
        bm.normal_update()
        if V(f.normal).dot(V(c)) < 0:
            f.normal_flip()
        bmesh.ops.triangulate(bm, faces=[f], quad_method="BEAUTY", ngon_method="BEAUTY")
        edges = [e for e in bm.edges if not e.is_boundary]
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
        inner = [v for v in bm.verts if not v.is_boundary]
        for _ in range(12):  # relax the inside onto the bead's sphere, the edge stays where it is
            new = {}
            for v in inner:
                nb = [e.other_vert(v).co for e in v.link_edges]
                new[v] = (sum(nb, Vector()) / len(nb)).normalized() * R_s
            for v, qv in new.items():
                v.co = qv
        for _ in range(20):  # faces the relaxing folded over get their inside corners moved to their neighbours'
            bm.normal_update()
            bad = [fc for fc in bm.faces if fc.normal.dot(fc.calc_center_median().normalized()) < 0.05]
            if not bad:
                break
            for fc in bad:
                for vt_ in fc.verts:
                    if not vt_.is_boundary:
                        nb = [e.other_vert(vt_).co for e in vt_.link_edges]
                        vt_.co = (sum(nb, Vector()) / len(nb)).normalized() * vt_.co.length
        uvl = bm.loops.layers.uv.new("atlas")
        for fc in bm.faces:
            for lp in fc.loops:
                lp[uvl].uv = uv_of(lp.vert.co[:])
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
    me = ob.data
    fn = np.array([np.array(p.normal[:]) for p in me.polygons])
    fc_ = np.array([np.array(p.center[:]) for p in me.polygons])
    facing_in = int(((fn * unit_rows(fc_)).sum(1) < 0.0).sum())
    vn = np.array([np.array(v.normal[:]) for v in me.vertices])
    against = sum(1 for p in me.polygons if np.array(p.normal[:]) @ vn[list(p.vertices)].mean(0) < 0)
    dev = np.abs(np.linalg.norm(loop_pts, axis=1) - R_s)
    log(f"patch '{name}': {m} edge points" + (f" and {n_in} inside, triangulated {how}" if n_in is not None else
                                              ", its edge crossing itself from every side: relaxed")
        + f"; up to {r_max * 1000:.1f} mm across from its middle, on a sphere r {R_s * 1000:.1f} mm about the bead's "
        f"centre (the edge is within {dev.max() * 1000:.1f} mm of it), {tri_count(ob)} triangles; {facing_in} facing "
        f"in toward the bead's centre, {against} against their smooth normals" + (" (it lies under a wrap)" if hidden
                                                                                  else ""))
    if (facing_in or against) and not hidden:
        problem(f"patch '{name}': {facing_in} faces facing in, {against} against their normals")
    if uv_rect is None:
        return ob, c, None
    u0, v0, u1, v1 = uv_rect
    mg = 3 / TEX
    puv = [((uu - u0 - mg) / (u1 - u0 - 2 * mg), (vv - v0 - mg) / (v1 - v0 - 2 * mg)) for uu, vv in map(uv_of, loop_pts)]
    return ob, c, np.array(puv)


def unit_rows(A):
    return A / np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-12)


def patch_holes(parts, places):
    """Brass patches over the holes the dropped parts left in Tripo's mesh: every open loop of 12 or more points
    near each place (name, point, search radius), each closed with build_plug. The stair's V under the face, which
    shows, becomes the filler (mapped to REG_VFILL, painted later from the bead round it, and joined to the bead);
    the others, which lie under the wraps (the loose end's deep socket in the darker cavity brass), are joined into
    one object named 'plug'. Returns that object (or None), its base point (the first patch's middle), the holes'
    names and the filler ({"ob", "pts", "uv"}, or None)."""
    holes = {}
    for nm, c_, r_ in places:
        for lp in boundary_loops(parts, c_, r_):
            if len(lp) >= 12:
                near = min(places, key=lambda pl: np.linalg.norm(lp.mean(0) - np.asarray(pl[1])))[0]
                holes.setdefault(tuple(np.round(lp.mean(0), 5)), (near, lp))   # named after the nearest place
    obs, base, names, vfill = [], None, [], None
    for i, (nm, lp) in enumerate(holes.values()):
        names.append(nm)
        if nm == "stair":
            ob, c, puv = build_plug(lp, "vfill", uv_rect=REG_VFILL)
            vfill = {"ob": ob, "pts": lp, "uv": puv}
            continue
        ob, c, _ = build_plug(lp, f"plug.{len(obs)}", 0.88 if nm == "loose end" else 0.30, hidden=True)
        obs.append(ob)
        base = c if base is None else base
    if not obs:
        return None, None, names, vfill
    for o in bpy.context.scene.objects:
        o.select_set(o in obs)
    bpy.context.view_layer.objects.active = obs[0]
    with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs,
                                   selected_editable_objects=obs):
        bpy.ops.object.join()
    plug = obs[0]
    plug.name = plug.data.name = "plug"
    return plug, base, names, vfill


def lonlat_dir(lon, lat):
    """The unit direction at (lon, lat) degrees: lon 0 straight ahead (-Y), +90 Tassel's right (-X); lat up (+Z)."""
    lo, la = math.radians(lon), math.radians(lat)
    return np.array((-math.sin(lo) * math.cos(la), -math.cos(lo) * math.cos(la), math.sin(la)))


def sphere_path(dirs, n_per=48):
    """A smooth path through unit directions: a Catmull-Rom curve through them, put back on the sphere, densely
    sampled."""
    P = [np.asarray(d, float) for d in dirs]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n_per):
            t = k / n_per
            q = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                       + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
            out.append(unit(q))
    out.append(unit(P[-2]))
    return np.array(out)


def build_wraps(under, specs=None):
    """Rope wraps over the knot's bare patches (WRAPS), joined to the knot later. Each follows its path on whatever lies
    under it there (the bead, a patch: never the knot), an arched rope WRAP_W wide and WRAP_T high whose two edges sink
    into that surface (so it needs no underside), and over its last WRAP_TUCK at each end it dives under the surface,
    beneath a rope of the knot. UVs in REG_ROPE: u round the rope, v along it, repeating every ROPE_REPEAT_M, with a
    ring at each repeat so the map never spills out of its region. Returns the mesh object (or None)."""
    specs = WRAPS if specs is None else specs
    if not specs:
        return None
    th_m = math.radians(100.0)                           # the arch runs this far round from its top on each side
    b = (WRAP_T + WRAP_SINK) / (1 - math.cos(th_m))      # the section: an oval, top WRAP_T up, edges WRAP_SINK down
    zc = WRAP_T - b
    th0 = math.acos(max(-1.0, min(1.0, -zc / b)))
    a = (WRAP_W / 2) / math.sin(th0)
    thetas = [-th_m + 2 * th_m * k / WRAP_SIDES for k in range(WRAP_SIDES + 1)]

    def surf_r(dv):
        hit = under.ray_cast(V(dv * 0.2), V(-dv), 0.17)
        return None if hit[0] is None else 0.2 - hit[3]

    verts, faces, uvs, info = [], [], [], []
    for pts in specs:
        dense = sphere_path([lonlat_dir(*q) for q in pts])
        ang = np.r_[0.0, np.cumsum(np.arccos(np.clip((dense[1:] * dense[:-1]).sum(1), -1, 1)))]
        known = [r for r in (surf_r(dv) for dv in dense[::4]) if r is not None]
        R_ref = float(np.median(known)) if known else 0.048
        L = float(ang[-1]) * (R_ref + WRAP_T / 2)
        n = max(2, int(math.ceil(L / WRAP_STEP)))
        cuts = [ROPE_REPEAT_M * m for m in range(1, int(L / ROPE_REPEAT_M) + 1) if ROPE_REPEAT_M * m < L - 0.001]
        s_list = sorted([L * k / n for k in range(n + 1) if all(abs(L * k / n - c_) > 0.25 * L / n for c_ in cuts)]
                        + cuts)

        def dir_at(sv):
            t = sv / L * ang[-1]
            j = min(max(int(np.searchsorted(ang, t, side="right")) - 1, 0), len(ang) - 2)
            f = (t - ang[j]) / max(ang[j + 1] - ang[j], 1e-12)
            return unit(dense[j] * (1 - f) + dense[j + 1] * f)

        D = np.array([dir_at(sv) for sv in s_list])
        rb = np.array([np.nan if r is None else r for r in (surf_r(dv) for dv in D)])
        ok = ~np.isnan(rb)
        idx = np.arange(len(rb))
        raw = np.interp(idx, idx[ok], rb[ok]) if ok.any() else np.full(len(rb), R_ref)
        # a rope lies taut over what is under it: it rests on the high points and bridges the dips between them
        sv_arr = np.asarray(s_list)
        env = np.array([raw[np.abs(sv_arr - sv) <= 0.010].max() for sv in s_list])
        wts = np.exp(-0.5 * ((sv_arr[:, None] - sv_arr[None, :]) / 0.005) ** 2)
        env = np.maximum((wts @ env) / wts.sum(1), raw)
        rng = random.Random(len(verts) + 7)
        ph_w, ph_t = rng.uniform(0, 6.283), rng.uniform(0, 6.283)
        rings = []
        for i, (sv, dv) in enumerate(zip(s_list, D)):
            tg = D[min(i + 1, len(D) - 1)] - D[max(i - 1, 0)]
            tg = unit(tg - dv * (tg @ dv))
            side = unit(np.cross(dv, tg))
            e = float(smoothstep(0.0, WRAP_TUCK, sv) * smoothstep(0.0, WRAP_TUCK, L - sv))
            base = env[i] * e + raw[i] * (1 - e)            # the ends dive to the surface itself
            drop = (1 - e) * (WRAP_T + WRAP_SINK + 0.0010)
            wide = (0.6 + 0.4 * e) * (1 + 0.07 * math.sin(2 * math.pi * sv / 0.047 + ph_w))   # a little uneven, as
            tall = 1 + 0.09 * math.sin(2 * math.pi * sv / 0.039 + ph_t)                      # rope is
            ring = []
            for k, th in enumerate(thetas):
                p = (dv * (base + zc + b * math.cos(th) * (tall if math.cos(th) > 0 else 1.0) - drop)
                     + side * (a * math.sin(th) * wide))
                r = float(np.linalg.norm(p))
                pd = p / r
                rs = surf_r(pd)
                if rs is not None:
                    if k in (0, WRAP_SIDES):
                        r = min(r, rs - 0.5 * WRAP_SINK)    # the edges stay sunk in whatever is under them
                    elif e > 0.9:
                        r = max(r, rs + 0.0004)             # the arch rides over a bump
                ring.append(len(verts))
                verts.append(pd * r)
            rings.append(ring)
        for i in range(len(rings) - 1):
            tile = math.floor((s_list[i] + s_list[i + 1]) / 2 / ROPE_REPEAT_M)
            va, vb = s_list[i] / ROPE_REPEAT_M - tile, s_list[i + 1] / ROPE_REPEAT_M - tile
            for k in range(WRAP_SIDES):
                ua, ub = (thetas[k] + math.pi) / (2 * math.pi), (thetas[k + 1] + math.pi) / (2 * math.pi)
                faces.append((rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]))
                uvs.append([reg_uv(REG_ROPE, ua, va, 3), reg_uv(REG_ROPE, ua, vb, 3), reg_uv(REG_ROPE, ub, vb, 3),
                            reg_uv(REG_ROPE, ub, va, 3)])
            # the flat underside, from one sunk edge to the other (the rope's shaded edge colour)
            faces.append((rings[i][WRAP_SIDES], rings[i + 1][WRAP_SIDES], rings[i + 1][0], rings[i][0]))
            uvs.append([reg_uv(REG_ROPE, 0.86, va, 3), reg_uv(REG_ROPE, 0.86, vb, 3), reg_uv(REG_ROPE, 0.94, vb, 3),
                        reg_uv(REG_ROPE, 0.94, va, 3)])
        info.append(f"{L * 1000:.0f} mm")
    ob = make_mesh("wraps", verts, faces, uvs, sharp_deg=60)
    log(f"wraps over the knot's bare patches: {len(specs)} ({', '.join(info)} long), {tri_count(ob)} triangles")
    return ob


def bvh_from(items):
    """One BVH tree over several meshes in world space: items are objects, or (object, material indices to keep)."""
    verts, polys = [], []
    for it in items:
        ob, mats = it if isinstance(it, tuple) else (it, None)
        if ob is None:
            continue
        M = ob.matrix_world
        base = len(verts)
        verts += [M @ v.co for v in ob.data.vertices]
        polys += [[base + i for i in p.vertices] for p in ob.data.polygons if mats is None or p.material_index in mats]
    return BVHTree.FromPolygons(verts, polys)


def join_into(target, extra):
    """Join extra's mesh into target's, keeping both meshes' own shading normals (target's are custom normals)."""
    cn_t = np.zeros(len(target.data.loops) * 3)
    target.data.corner_normals.foreach_get("vector", cn_t)
    cn_e = np.zeros(len(extra.data.loops) * 3)
    extra.data.corner_normals.foreach_get("vector", cn_e)
    for o in bpy.context.scene.objects:
        o.select_set(o in (target, extra))
    bpy.context.view_layer.objects.active = target
    with bpy.context.temp_override(active_object=target, object=target, selected_objects=[target, extra],
                                   selected_editable_objects=[target, extra]):
        bpy.ops.object.join()
    me = target.data
    cn = np.concatenate([cn_t, cn_e]).reshape(-1, 3)
    assert len(cn) == len(me.loops), (len(cn), len(me.loops))
    me.normals_split_custom_set(cn.tolist())
    return target


def match_edge_normals(patch, target, others=(), tol=1e-5):
    """Give the patch's corners on its open edge the target's own shading normal there (the mean of the target's
    corner normals at the vertex in the same place: the patch's edge is the target's hole edge), so the two shade as
    one surface across the seam; the patch's other corners keep theirs, and so do its corners where the edge runs
    along one of the others (another material: a crease belongs there). Every edge corner must meet one of them."""
    from mathutils.kdtree import KDTree
    tm, pm = target.data, patch.data
    tco = [target.matrix_world @ v.co for v in tm.vertices]
    tcn = np.zeros(len(tm.loops) * 3)
    tm.corner_normals.foreach_get("vector", tcn)
    tcn = tcn.reshape(-1, 3)
    tlv = np.zeros(len(tm.loops), int)
    tm.loops.foreach_get("vertex_index", tlv)
    vn = np.zeros((len(tm.vertices), 3))
    np.add.at(vn, tlv, tcn)
    kd = KDTree(len(tco))
    for i, co in enumerate(tco):
        kd.insert(co, i)
    kd.balance()
    bm = bmesh.new()
    bm.from_mesh(pm)
    edge = {v.index for v in bm.verts if v.is_boundary}
    bm.free()
    pcn = np.zeros(len(pm.loops) * 3)
    pm.corner_normals.foreach_get("vector", pcn)
    pcn = pcn.reshape(-1, 3)
    plv = np.zeros(len(pm.loops), int)
    pm.loops.foreach_get("vertex_index", plv)
    kd_o = []
    for o in others:
        k_ = KDTree(len(o.data.vertices))
        for i, v in enumerate(o.data.vertices):
            k_.insert(o.matrix_world @ v.co, i)
        k_.balance()
        kd_o.append(k_)
    hit, along, miss = 0, 0, 0
    for li, vi in enumerate(plv):
        if vi not in edge:
            continue
        p = patch.matrix_world @ pm.vertices[vi].co
        co, ti, dist = kd.find(p)
        if ti is not None and dist < tol and np.linalg.norm(vn[ti]) > 1e-9:
            pcn[li] = vn[ti] / np.linalg.norm(vn[ti])
            hit += 1
        elif any(k_.find(p)[2] is not None and k_.find(p)[2] < tol for k_ in kd_o):
            along += 1
        else:
            miss += 1
    pm.normals_split_custom_set(pcn.tolist())
    log(f"{patch.name}: {hit} corners on its edge shaded as {target.name} is there, {along} along "
        f"{', '.join(o.name for o in others) or '-'} keep their own, {miss} meet nothing")
    if miss:
        problem(f"{patch.name}: {miss} corners on its edge meet neither {target.name} nor "
                f"{', '.join(o.name for o in others) or 'anything else'}")


STEM_PROFILE = [  # (rho, height along the stem's axis from its foot B, offset); "s" = on the port's surface + offset
    (0.0096, "s", -0.0009),   # flange skirt, tucked into the port
    (0.0093, "s", 0.0003),
    (0.0082, 0.0022, None),   # flange shoulder
    (0.0068, 0.0040, None),   # neck
    (0.0094, 0.0056, None),   # a first ring
    (0.0098, 0.0068, None),
    (0.0084, 0.0080, None),   # waist
    (0.0102, 0.0118, None),   # the collar flares ...
    (0.0136, 0.0180, None),
    (0.0153, 0.0216, None),   # ... to a broad ring, 3 cm across (a quarter of the knot's height, as in the concept)
    (0.0153, 0.0238, None),
    (0.0141, 0.0250, None),   # a groove
    (0.0152, 0.0266, None),   # the rolled lip
    (0.0150, 0.0288, None),
    (0.0136, 0.0296, None),
    (0.0128, 0.0276, None),   # the inside, where the threads are bound
    (0.0124, 0.0236, None),
    (0.0, 0.0236, None),
]
STEM_MOUTH = 0.0294
STEM_CAVITY_FROM = 15   # profile index where the inside of the ferrule starts (darker brass)
STEM_SEGS = 24


def build_stem(port_c, port_n, bead_bvh):
    """The brass tail stem standing on the back port's centre, along the port's axis."""
    zz = unit(port_n)
    xx = unit(np.cross((0, 0, 1.0), zz))
    yy = np.cross(zz, xx)
    B0 = np.asarray(port_c, float)
    segs = STEM_SEGS
    surf = {}
    for j in range(segs):
        t = 2 * math.pi * j / segs
        for rho in (STEM_PROFILE[0][0], STEM_PROFILE[1][0]):
            p = B0 + xx * rho * math.cos(t) + yy * rho * math.sin(t) + zz * 0.02
            hit = bead_bvh.ray_cast(V(p), V(-zz), 0.05)
            surf[(j, rho)] = float((np.array(hit[0][:]) - B0) @ zz) if hit[0] is not None else 0.0
    h_top = max(surf.values())
    B = B0 + zz * 0.0  # the foot stays on the port's centre disc; the flange's skirt follows the port's relief

    def stem_pt(p, k, j):
        rho, z, off = STEM_PROFILE[k]
        if z == "s":
            z = surf[(j, rho)] + off
        return B + xx * p[0] + yy * p[1] + zz * z

    rmax = max(r for r, _, _ in STEM_PROFILE)

    def stem_uv(x, y, z, k):
        u = 0.30 + 0.2 * x / rmax if k < STEM_CAVITY_FROM else 0.88
        return reg_uv(REG_BRASS, u, 0.5 + 0.4 * y / rmax)

    prof = [(r, 0.0 if z == "s" else z) for r, z, _ in STEM_PROFILE]
    v, f, uv = lathe(prof, segs, stem_pt, stem_uv, flip=True)
    stem = make_mesh("stem", v, f, uv, sharp_deg=45)
    mouth = B + zz * STEM_MOUTH
    lip_in = STEM_PROFILE[STEM_CAVITY_FROM - 1][0]
    log(f"stem on the back port: foot {np.round(B, 4).tolist()}, axis {np.round(zz, 3).tolist()} "
        f"({math.degrees(math.atan2(zz[0], zz[1])):.0f} deg toward Tassel's left of straight back, "
        f"{math.degrees(math.asin(-zz[2])):.0f} deg down), port relief under the flange up to {h_top * 1000:.1f} mm; "
        f"mouth {np.linalg.norm(mouth):.4f} m from the bead's centre, {2 * rmax * 1000:.1f} mm across at its broad "
        f"ring, {2 * lip_in * 1000:.1f} mm inside its lip; {tri_count(stem)} triangles")
    return {"stem": stem, "B": B, "axis": zz, "mouth": mouth, "x": xx, "y": yy, "mouth_r": lip_in}


def build_axis_lathe(name, profile_mm, axis_xy, segs, up_first):
    """A brass lathe about the vertical line through axis_xy (game space), from a (rho, z) profile in mm traced along
    the part's outside (up_first: from its top down, else from its bottom up), smooth with its creases kept. UVs in
    the brass swatch (seen from above), like the stem's. Returns the object."""
    ax, ay = float(axis_xy[0]), float(axis_xy[1])
    prof = [(r / 1000.0, z / 1000.0) for r, z in profile_mm]
    rmax = max(r for r, _ in prof)

    def to_world(p, k, j):
        return (ax + p[0], ay + p[1], p[2])

    def uv_fn(x, y, z, k):
        return reg_uv(REG_BRASS, 0.30 + 0.2 * x / rmax, 0.5 + 0.4 * y / rmax)

    v, f, uv = lathe(prof, segs, to_world, uv_fn, flip=not up_first)
    ob = make_mesh(name, v, f, uv, sharp_deg=40)
    # the profile is closed at both ends, so the faces face out exactly when the enclosed volume comes out positive
    P = np.asarray(v, float) - np.array((ax, ay, 0.0))
    vol = 0.0
    for fc in f:
        for k in range(1, len(fc) - 1):
            vol += float(np.dot(P[fc[0]], np.cross(P[fc[k]], P[fc[k + 1]]))) / 6.0
    log(f"{name}: a lathe of {len(prof)} profile points x {segs}, {tri_count(ob)} triangles, {rmax * 2000:.1f} mm "
        f"across at its widest, {vol * 1e6:.2f} cm3 inside")
    if vol <= 0:
        problem(f"{name}: its faces face inward")
    return ob


# --- the tail ------------------------------------------------------------------------------------------------
# It leaves the stem's collar a gathered bundle of yarn (the core), widening along its neck, then flares into a
# soft fan of locks, fullest about 0.37 m along, as tall as the knot; the locks thin toward their ends and end at
# different lengths, a little apart. How full it may be at each distance s along it is set by the room its poses
# leave, measured in every direction across it over every pose the rules make: turning the long way round to point
# ahead (the side zone) with the overshoot, the stretch from 0.24 to 0.28 m passes about 26 mm over the cap, so
# there the section's middle drops a little below the joints (its top stays low, its underside full), and the
# flare starts after it.

TAIL_S0 = -0.0045           # the core starts this far inside the stem's mouth (closed, hidden in the ferrule)
TAIL_R = ((0.0, 0.0115), (0.03, 0.0145), (0.06, 0.0175), (0.10, 0.0210), (0.15, 0.0240), (0.20, 0.0265),
          (0.25, 0.0280), (0.27, 0.0300), (0.29, 0.0340), (0.31, 0.0390), (0.33, 0.0480), (0.35, 0.0540),
          (0.365, 0.0555), (0.38, 0.0555), (0.40, 0.0540), (0.44, 0.0495), (0.47, 0.0450), (0.50, 0.0400))  # (s,
                            # the tail's half-height there), metres: fullest at 0.37, narrowing to the tips
TAIL_DROP = ((0.0, 0.0), (0.19, 0.0), (0.25, 0.0070), (0.265, 0.0090), (0.285, 0.0050), (0.32, 0.0),
             (0.50, 0.0))   # (s, how far the section's middle lies below the joints): over the cap's pass
TAIL_ASPECT = (0.92, 0.84)  # its section is a soft oval, this much narrower than tall: along the neck, and the fan
TAIL_CORE_SIDES = 14        # the core: a gathered bundle with 7 soft grooves between its yarns, twisting slowly,
TAIL_CORE_TWIST = 4.0       # radians per metre, from the ferrule ...
TAIL_CORE_CAP = 0.33        # ... to here, where its rounded end begins (hidden among the locks)
TAIL_OUTER = 12             # locks round the outside of the fan (6 sides each) ...
TAIL_INNER = 4              # ... and in its middle (5 sides)
TAIL_LOCK_R = ((0.0115, 0.0145), (0.0100, 0.0120))  # fullest radius of an outer lock and of an inner one (ranges)
TAIL_TIP_R = 0.32           # where its rounded tip begins a lock has thinned to this share of its fullest radius
TAIL_SPLAY = 0.14           # toward their tips the locks move this share further out from the middle ...
TAIL_CURL = (0.004, 0.009)  # ... and over their last 0.11 m each curls this far aside, each its own way
TAIL_TWIST = 0.8            # the fan turns slowly about its middle, radians per metre
TAIL_RINGS = (0.24, 0.26, 0.28, 0.30, 0.32, 0.34, 0.36, 0.38, 0.40, 0.425, 0.45, 0.475)  # the locks' sections; the
                            # core's are at the quarter points of each bending joint (tail.01 .. tail.08), then at
                            # each joint's middle


def tail_profile_r(s):
    """The tail's half-height at s (TAIL_R, straight lines between its points)."""
    return float(np.interp(s, [k[0] for k in TAIL_R], [k[1] for k in TAIL_R]))


def tail_drop(s):
    """How far the tail's section lies below its joints at s (TAIL_DROP)."""
    return float(np.interp(s, [k[0] for k in TAIL_DROP], [k[1] for k in TAIL_DROP]))


def build_tail(st, seed=7):
    """The tail: a gathered core bundled in the stem's mouth, widening along its neck, then a fan of soft locks of
    yarn round it (TAIL_OUTER round the outside, TAIL_INNER in the middle) that start inside the core, flare with
    the profile TAIL_R to their fullest about 0.37 m along, thin toward their ends and end at different lengths in
    small rounded tips, a little apart. Two outer locks and one inner are pale blue, with a pale-blue strand along
    the top of the core, as in the concept (over the top, toward Tassel's right). Built straight along the stem's
    axis, which is the joint chain's rest pose. Returns the mesh object, every vertex's distance along the axis from
    the stem's mouth (for the weights) and the frame."""
    rng = random.Random(seed)
    d = st["axis"]
    e1 = unit(np.array((0, 0, 1.0)) - d * d[2])  # up, square to the tail
    e2 = np.cross(d, e1)                          # square to the tail and to up: Tassel's left
    M0 = st["mouth"]
    seg = TAIL_LENGTH / TAIL_JOINTS
    span = TAIL_LENGTH - TAIL_S0
    verts, faces, uvs, s_of = [], [], [], []

    def aspect(s):
        return TAIL_ASPECT[0] + (TAIL_ASPECT[1] - TAIL_ASPECT[0]) * float(smoothstep(0.24, 0.36, s))

    def mid(s):
        return M0 + d * s - e1 * tail_drop(s)

    def vv(sv):
        return min(max((sv - TAIL_S0) / span, 0.0), 1.0)

    def add_tube(rings, start, pole, reg_for, u_of):
        """rings: [(s, [n points])] along the tube; start and pole: (s, point) closing its two ends. reg_for(j): the
        atlas region of column j (between points j and j + 1); u_of(j): its u at both sides."""
        n = len(rings[0][1])
        idx = []
        for sv, pts in rings:
            row = []
            for p in pts:
                row.append(len(verts))
                verts.append(p)
                s_of.append(sv)
            idx.append(row)
        for k in range(len(rings) - 1):
            sa, sb = rings[k][0], rings[k + 1][0]
            for j in range(n):
                reg, (ua, ub) = reg_for(j), u_of(j)
                faces.append((idx[k][j], idx[k][(j + 1) % n], idx[k + 1][(j + 1) % n], idx[k + 1][j]))
                uvs.append([reg_uv(reg, ua, vv(sa), 3), reg_uv(reg, ub, vv(sa), 3),
                            reg_uv(reg, ub, vv(sb), 3), reg_uv(reg, ua, vv(sb), 3)])
        for (sp, pp), k, out in ((pole, len(rings) - 1, True), (start, 0, False)):
            pi = len(verts)
            verts.append(pp)
            s_of.append(sp)
            sk = rings[k][0]
            for j in range(n):
                reg, (ua, ub) = reg_for(j), u_of(j)
                if out:
                    faces.append((idx[k][j], idx[k][(j + 1) % n], pi))
                    uvs.append([reg_uv(reg, ua, vv(sk), 3), reg_uv(reg, ub, vv(sk), 3),
                                reg_uv(reg, (ua + ub) / 2, vv(sp), 3)])
                else:
                    faces.append((idx[k][(j + 1) % n], idx[k][j], pi))
                    uvs.append([reg_uv(reg, ub, vv(sk), 3), reg_uv(reg, ua, vv(sk), 3),
                                reg_uv(reg, (ua + ub) / 2, vv(sp), 3)])

    # --- the core: round where the ferrule binds it, a soft oval along the neck, its yarns twisting slowly; past the
    #     neck the locks take over its outside and it stays a little inside them ----------------------------------
    nc = TAIL_CORE_SIDES
    w0 = unit(e2 - d * (e2 @ d))
    t0 = np.cross(d, w0)                                  # = -e1: going round from Tassel's left, under, ...
    r_neck = tail_profile_r(0.27) - 0.002

    def r_core(s):
        r = tail_profile_r(s) - 0.002 * float(smoothstep(0.21, 0.26, s))   # the locks lie 2 mm proud of it
        return min(r, r_neck + 0.10 * max(0.0, s - 0.27))

    def core_twist(s):
        return TAIL_CORE_TWIST * max(s, 0.0)

    def core_ring(s, scale=1.0, along=0.0):
        R = r_core(s) * scale
        A = aspect(s)
        amp = 0.03 + 0.09 * float(smoothstep(0.0, 0.06, s))
        c = mid(s) + d * along
        pts = []
        for j in range(nc):
            a = 2 * math.pi * j / nc + core_twist(s)
            f = 1 - amp * (1 + math.cos(math.pi * j)) / 2   # every other point a little in: grooves between 7 yarns
            pts.append(c + w0 * (A * R * f * math.cos(a)) + t0 * (R * f * math.sin(a)))
        return pts

    core_s = [TAIL_S0, 0.0] + [(k + q) * seg for k in range(POINT_BEND_JOINTS) for q in (0.25, 0.75)]
    k = POINT_BEND_JOINTS
    while (k + 0.5) * seg < TAIL_CORE_CAP - 0.006:
        core_s.append((k + 0.5) * seg)
        k += 1
    core_s.append(TAIL_CORE_CAP)
    rings = [(s, core_ring(s)) for s in core_s]
    r_end = r_core(TAIL_CORE_CAP)
    depth = 0.8 * r_end
    for beta in (55, 25):
        b = math.radians(beta)
        rings.append((TAIL_CORE_CAP + depth * math.cos(b), core_ring(TAIL_CORE_CAP, math.sin(b), depth * math.cos(b))))
    core_end = TAIL_CORE_CAP + depth

    # the pale-blue strand: the two columns over the top (a little toward Tassel's right) at the neck's middle
    def col_theta(j):     # where column j sits round the tail at s 0.15: radians from Tassel's left toward up
        return (-(2 * math.pi * (j + 0.5) / nc + core_twist(0.15))) % (2 * math.pi)

    def angd(a, b):
        return abs((a - b + math.pi) % (2 * math.pi) - math.pi)

    blue_cols = set(sorted(range(nc), key=lambda j: angd(col_theta(j), math.radians(100)))[:2])
    add_tube(rings, (TAIL_S0, mid(TAIL_S0) - d * 0.0008), (core_end, mid(TAIL_CORE_CAP) + d * depth),
             lambda j: REG_BLUE if j in blue_cols else REG_CREAM,
             lambda j: ((2 * j / nc) % 1.0, (2 * j / nc) % 1.0 + 2 / nc))

    # --- the locks ---------------------------------------------------------------------------------------------------
    locks = []
    for i in range(TAIL_OUTER):
        th = math.pi / 2 + 2 * math.pi * i / TAIL_OUTER + rng.uniform(-0.12, 0.12)
        locks.append({"th": th, "f": 1.0, "rmax": rng.uniform(*TAIL_LOCK_R[0]), "s0": rng.uniform(0.200, 0.235),
                      "sides": 6,
                      # lengths well spread (no two neighbours alike), the lower locks a little longer
                      "L": 0.38 + 0.11 * ((0.17 + 0.618 * i) % 1.0) + 0.010 * (1 - math.sin(th)) / 2})
    for j in range(TAIL_INNER):
        th = math.pi / 4 + math.pi / 2 * j + rng.uniform(-0.2, 0.2)
        locks.append({"th": th, "f": 0.40, "rmax": rng.uniform(*TAIL_LOCK_R[1]), "s0": rng.uniform(0.270, 0.290),
                      "sides": 5, "L": rng.uniform(0.42, 0.47)})
    for lk in locks:
        lk.update({"wa": rng.uniform(0.0040, 0.0070), "wl": rng.uniform(0.12, 0.19), "wp": rng.uniform(0, 6.283),
                   "wb": rng.uniform(0.0015, 0.0030), "wl2": rng.uniform(0.09, 0.14), "wp2": rng.uniform(0, 6.283),
                   "roll": rng.uniform(0, 6.283), "wc": rng.uniform(*TAIL_CURL), "cdir": rng.uniform(0, 6.283)})
    max(locks, key=lambda c: c["L"])["L"] = TAIL_LENGTH   # the longest lock reaches exactly the rest length
    outer, inner = locks[:TAIL_OUTER], locks[TAIL_OUTER:]
    min(outer, key=lambda c: angd(c["th"], math.radians(100)))["blue"] = True
    min(outer, key=lambda c: angd(c["th"], math.radians(160)))["blue"] = True
    min(inner, key=lambda c: angd(c["th"], math.radians(135)))["blue"] = True

    def lock_r(lk, s):
        r0 = 0.45 * lk["rmax"]
        r = r0 + (lk["rmax"] - r0) * float(smoothstep(lk["s0"], 0.36, s))
        return r * (1 - (1 - TAIL_TIP_R) * float(smoothstep(max(0.33, lk["L"] - 0.12), lk["s_cap"], s)))

    def lock_centre(lk, s):
        R, A, r = tail_profile_r(s), aspect(s), lock_r(lk, s)
        th = lk["th"] + TAIL_TWIST * max(0.0, s - 0.24)
        k_in = 0.62 + 0.38 * float(smoothstep(lk["s0"], lk["s0"] + 0.05, s))   # it starts deep inside the core
        k_sp = 1.0 + TAIL_SPLAY * float(smoothstep(0.37, lk["L"], s))
        off = lk["f"] * k_in * k_sp * (max(A * R - r, 0.0) * math.cos(th) * e2 + max(R - r, 0.0) * math.sin(th) * e1)
        tdir = -math.sin(th) * e2 + math.cos(th) * e1
        ndir = math.cos(th) * e2 + math.sin(th) * e1
        wav = float(smoothstep(0.33, 0.42, s)) * (
            lk["wa"] * math.sin(2 * math.pi * s / lk["wl"] + lk["wp"]) * tdir
            + lk["wb"] * math.sin(2 * math.pi * s / lk["wl2"] + lk["wp2"]) * ndir)
        curl = lk["wc"] * float(smoothstep(lk["L"] - 0.11, lk["L"], s)) ** 2 * (
            math.cos(lk["cdir"]) * ndir + math.sin(lk["cdir"]) * tdir)
        return mid(s) + off + wav + curl

    for lk in locks:
        nl = lk["sides"]
        r_tip = TAIL_TIP_R * lk["rmax"]
        lk["s_cap"] = lk["L"] - r_tip
        ring_s = [lk["s0"]] + [x for x in TAIL_RINGS if lk["s0"] + 0.004 < x < lk["s_cap"] - 0.006] + [lk["s_cap"]]
        rings = []
        frame = None
        for sv in ring_s:
            c = lock_centre(lk, sv)
            tng = unit(lock_centre(lk, sv + 0.003) - lock_centre(lk, sv - 0.003))
            rad = c - mid(sv)
            w = rad - tng * (rad @ tng)
            w = unit(w) if np.linalg.norm(w) > 1e-6 else unit(e2 - tng * (e2 @ tng))
            t = np.cross(tng, w)
            r = lock_r(lk, sv)
            angs = [2 * math.pi * j / nl + lk["roll"] for j in range(nl)]
            rings.append((sv, [c + w * (r * math.cos(a)) + t * (0.92 * r * math.sin(a)) for a in angs]))
            frame = (c, tng, w, t, angs)
        c, tng, w, t, angs = frame
        for beta in (55, 25):
            b = math.radians(beta)
            rings.append((lk["s_cap"] + r_tip * math.cos(b),
                          [c + tng * (r_tip * math.cos(b)) + w * (r_tip * math.sin(b) * math.cos(a))
                           + t * (0.92 * r_tip * math.sin(b) * math.sin(a)) for a in angs]))
        c0 = lock_centre(lk, lk["s0"])
        t0_ = unit(lock_centre(lk, lk["s0"] + 0.003) - c0)
        reg = REG_BLUE if lk.get("blue") else REG_CREAM
        add_tube(rings, (lk["s0"], c0 - t0_ * 0.0008), (lk["L"], c + tng * r_tip),
                 lambda j, reg=reg: reg, lambda j, nl=nl: (j / nl, (j + 1) / nl))

    ob = make_mesh("tail", verts, faces, uvs)
    # the rest silhouette, as the critics measure it: the height (along e1) and width (along e2) of a cut straight
    # across the tail every centimetre
    Pv = np.asarray(verts) - M0
    sa, hh, ww = Pv @ d, Pv @ e1, Pv @ e2
    E = np.array(sorted({(min(f[i], f[(i + 1) % len(f)]), max(f[i], f[(i + 1) % len(f)]))
                         for f in faces for i in range(len(f))}))
    prof = []
    for s0 in np.arange(0.001, TAIL_LENGTH, 0.01):
        sA, sB = sa[E[:, 0]], sa[E[:, 1]]
        cr = (sA - s0) * (sB - s0) < 0
        if not cr.any():
            continue
        tt = (s0 - sA[cr]) / (sB[cr] - sA[cr])
        h_ = hh[E[cr, 0]] + tt * (hh[E[cr, 1]] - hh[E[cr, 0]])
        w_ = ww[E[cr, 0]] + tt * (ww[E[cr, 1]] - ww[E[cr, 0]])
        prof.append((round(float(s0), 2), round(float(h_.max() - h_.min()), 4), round(float(w_.max() - w_.min()), 4)))
    full = max(prof, key=lambda x: x[1])
    at = {x[0]: x for x in prof}
    log(f"tail: a core and {len(locks)} locks ({TAIL_OUTER} round the outside, {TAIL_INNER} in the middle; "
        f"{sum(1 for c in locks if c.get('blue'))} pale blue, with a pale-blue strand along the core), lengths "
        f"{min(c['L'] for c in locks):.3f} to {max(c['L'] for c in locks):.3f} m; {len(verts)} verts, "
        f"{tri_count(ob)} triangles. At rest, tall x wide: "
        + ", ".join(f"{k:.2f} m {at[k][1] * 1000:.0f} x {at[k][2] * 1000:.0f} mm" for k in
                    (0.0, 0.1, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45) if k in at)
        + f"; fullest {full[1] * 1000:.0f} mm tall ({full[2] * 1000:.0f} mm wide) at {full[0]:.2f} m, "
        f"{full[0] / TAIL_LENGTH:.0%} of its length; the core ends at {core_end:.3f} m")
    return ob, np.array(s_of), {"d": d, "e1": e1, "e2": e2, "M0": M0, "locks": locks, "profile": prof,
                                "fullest": full}


# =========================================================================================================
# 5. The atlas: Tripo parts unwrapped into the baked region
# =========================================================================================================

def uv_shared_faces(me, mask, res=TEX, layer="atlas"):
    """The faces (of those in mask) with UV triangles that share a texel with another triangle, and how many texels
    are shared, on a res x res grid over the unit square (a texel is a triangle's when its centre is inside it)."""
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.zeros(nt * 3, int)
    me.loop_triangles.foreach_get("loops", tl)
    tl = tl.reshape(-1, 3)
    tp = np.zeros(nt, int)
    me.loop_triangles.foreach_get("polygon_index", tp)
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[layer].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * res
    count = np.zeros((res, res), np.int16)
    cover = {}
    for t in np.nonzero(mask[tp])[0]:
        p = uv[tl[t]]
        x0, y0 = np.maximum(np.floor(p.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(p.max(0)).astype(int), res - 1)
        a, b, c = p
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if x1 < x0 or y1 < y0 or abs(den) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        w1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        ins = (w1 > 1e-9) & (w2 > 1e-9) & (1 - w1 - w2 > 1e-9)
        sl = (slice(y0, y1 + 1), slice(x0, x1 + 1))
        count[sl] += ins
        cover[t] = (sl, ins)
    bad = {int(tp[t]) for t, (sl, ins) in cover.items() if (count[sl][ins] > 1).any()}
    return bad, int((count > 1).sum())


def unwrap_tripo(parts):
    """Smart-project the Tripo parts, give the face (bead) extra texels, pack into REG_BAKED. Smart project folds a
    few islands over themselves (curved ropes seen from one side), so two faces would share texels and one would show
    the other's colour and normals: those faces are projected again on their own, until no texel is shared."""
    me = parts.data
    me.uv_layers.new(name="atlas")
    bpy.context.view_layer.objects.active = parts
    for o in bpy.context.scene.objects:
        o.select_set(o == parts)
    mat_i = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("material_index", mat_i)
    baked = mat_i < 3                     # the remade mouth (material 3) gets its own painted map, below

    def select_faces():
        # every face, the mouth's too: with only some selected, packing still packs the others' default UVs (a
        # full square per face), which shrank the baked islands to almost nothing. The mouth's UVs are replaced below
        bpy.context.tool_settings.mesh_select_mode = (False, False, True)
        bme = bmesh.from_edit_mesh(me)
        for f in bme.faces:
            f.select_set(True)
        bme.select_flush_mode()
        bmesh.update_edit_mesh(me)

    with bpy.context.temp_override(object=parts, active_object=parts, selected_objects=[parts]):
        bpy.ops.object.mode_set(mode="EDIT")
        select_faces()
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.0,
                                 correct_aspect=True, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    # faces folded over each other: project them again on their own (finer), then even out every island's scale,
    # since smart project scales the new islands to fill the square by themselves
    folded = []
    for _ in range(4):
        bad, _shared = uv_shared_faces(me, baked)
        if not bad:
            break
        folded.append(len(bad))
        with bpy.context.temp_override(object=parts, active_object=parts, selected_objects=[parts]):
            bpy.ops.object.mode_set(mode="EDIT")
            bme = bmesh.from_edit_mesh(me)
            for f in bme.faces:
                f.select_set(f.index in bad)
            bme.select_flush_mode()
            bmesh.update_edit_mesh(me)
            bpy.ops.uv.smart_project(angle_limit=math.radians(30), island_margin=0.003, area_weight=0.0,
                                     correct_aspect=True, scale_to_bounds=False)
            select_faces()
            bpy.ops.uv.select_all(action="SELECT")
            bpy.ops.uv.average_islands_scale()
            bpy.ops.uv.pack_islands(rotate=True, margin=0.004, shape_method="CONCAVE", scale=True)  # off each other,
            bpy.ops.object.mode_set(mode="OBJECT")                                                 # so only folds count
    # bigger islands for the bead (the face) before packing: islands keep their relative size when packed
    bm = bmesh.new()
    bm.from_mesh(me)
    lay = bm.loops.layers.uv["atlas"]
    bm.faces.ensure_lookup_table()
    seen = set()
    for f in bm.faces:
        if f.index in seen or f.material_index != 0:
            continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            isl.append(g)
            for lp in g.loops:
                e = lp.edge
                for h in e.link_faces:
                    if h.index in seen or h.material_index != 0:
                        continue
                    la = [l for l in g.loops if l.edge == e][0]
                    lb = [l for l in h.loops if l.edge == e][0]
                    ua = {tuple(np.round(la[lay].uv, 6)), tuple(np.round(la.link_loop_next[lay].uv, 6))}
                    ub = {tuple(np.round(lb[lay].uv, 6)), tuple(np.round(lb.link_loop_next[lay].uv, 6))}
                    if ua == ub:
                        seen.add(h.index)
                        stack.append(h)
        pts = [Vector(l[lay].uv) for g in isl for l in g.loops]
        c = sum(pts, Vector((0, 0))) / len(pts)
        for g in isl:
            for l in g.loops:
                l[lay].uv = c + (Vector(l[lay].uv) - c) * 1.45
    bm.to_mesh(me)
    bm.free()
    with bpy.context.temp_override(object=parts, active_object=parts, selected_objects=[parts]):
        bpy.ops.object.mode_set(mode="EDIT")
        select_faces()
        bpy.ops.uv.select_all(action="SELECT")
        # margin 0.003 (about 4-5 px in the 1536 px region; the bake's margin fills the gaps): the refolded faces'
        # small islands would otherwise cost about 15% of the texels
        bpy.ops.uv.pack_islands(rotate=True, margin=0.003, shape_method="CONCAVE", scale=True)
        bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.zeros(len(me.loops) * 2)
    uvl = me.uv_layers["atlas"].data
    uvl.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    loop_face = np.zeros(len(me.loops), int)
    for p in me.polygons:
        loop_face[p.loop_start:p.loop_start + p.loop_total] = p.index
    lb = baked[loop_face]
    lo, hi = uv[lb].min(0), uv[lb].max(0)
    u0, v0, u1, v1 = REG_BAKED
    m = 4 / TEX
    span = max(hi - lo)
    ub = (uv[lb] - lo) / span
    ub[:, 0] = u0 + m + ub[:, 0] * (u1 - u0 - 2 * m)
    ub[:, 1] = v0 + m + ub[:, 1] * (v1 - v0 - 2 * m)
    uv[lb] = ub
    # the mouth: a planar map seen from the front, MOUTH_UV_HALF each way from its middle
    co = vert_array(parts)
    lv = np.zeros(len(me.loops), int)
    me.loops.foreach_get("vertex_index", lv)
    for li in np.nonzero(~lb)[0]:
        u, v = mouth_uv(co[lv[li]])
        uv[li] = reg_uv(REG_MOUTH, 0.5 + u / (2 * MOUTH_UV_HALF), 0.5 + v / (2 * MOUTH_UV_HALF), 3)
    uvl.foreach_set("uv", uv.ravel())
    log(f"Tripo parts unwrapped into the baked region ({int(baked.sum())} faces); the mouth's "
        f"{int((~baked).sum())} faces mapped from the front")
    bad, shared = uv_shared_faces(me, baked)
    log(f"UV folds: faces projected again on their own, pass by pass: {folded or 'none'}; after packing, "
        f"{shared} texels lie under more than one face ({len(bad)} faces)")
    if shared > 50:
        problem(f"{shared} texels of the baked region lie under more than one face")


# =========================================================================================================
# 6. Bake and paint the texture set
# =========================================================================================================

def use_gpu():
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for dv in prefs.devices:
            dv.use = dv.type == "METAL"
        bpy.context.scene.cycles.device = "GPU"
        log("Cycles on", [dv.name for dv in prefs.devices if dv.use])
    except Exception as ex:  # CPU is fine, only slower
        log("Cycles on the CPU:", ex)


def float_image(name):
    img = bpy.data.images.new(name, TEX, TEX, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    return img


def img_to_np(img):
    px = np.zeros(TEX * TEX * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(TEX, TEX, 4)  # rows from the bottom (v up), like UV space


def bake(parts, src, quick):
    """Bake Tripo's maps from the kept faces onto the decimated parts. Returns float arrays (rows from v=0):
    colour (linear), metal/roughness (raw), normal (0..1 encoded), part mask (0 bead, 1 cap, 2 knot, -1 none)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    use_gpu()
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    imgs = tripo_images(src)
    targets = {k: float_image("bake_" + k) for k in ("color", "mr", "normal", "mask")}
    tnodes = []
    for mat in parts.data.materials:
        mat.use_nodes = True
        nt = mat.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        nt.nodes.active = n
        tnodes.append(n)
    smat = src.data.materials[0]
    snt = smat.node_tree
    out_node = next(n for n in snt.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in snt.nodes if n.type == "BSDF_PRINCIPLED")
    emit = snt.nodes.new("ShaderNodeEmission")
    tex_nodes = {k: next(n for n in snt.nodes if n.type == "TEX_IMAGE" and n.image == imgs[k]) for k in imgs}
    bk = sc.render.bake
    bk.target = "IMAGE_TEXTURES"
    bk.margin = 10
    bk.margin_type = "EXTEND"

    def run(kind, target_img, selected_to_active=True):
        for n in tnodes:
            n.image = target_img
        bpy.ops.object.select_all(action="DESELECT")
        parts.select_set(True)
        bk.use_selected_to_active = selected_to_active
        if selected_to_active:
            src.select_set(True)
            bk.cage_extrusion = 0.0025
            bk.max_ray_distance = 0.006
        bpy.context.view_layer.objects.active = parts
        t0 = time.time()
        if kind == "NORMAL":
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", uv_layer="atlas")
        else:
            bpy.ops.object.bake(type="EMIT", uv_layer="atlas")
        log(f"bake {target_img.name}: {time.time() - t0:.1f} s")

    if quick:
        for k in ("color", "mr", "normal"):
            a = np.zeros((TEX, TEX, 4), np.float32)
            a[...] = {"color": (0.6, 0.45, 0.2, 1), "mr": (1, 0.45, 1, 1), "normal": (0.5, 0.5, 1, 1)}[k]
            targets[k].pixels.foreach_set(a.ravel())
    else:
        snt.links.new(tex_nodes["color"].outputs["Color"], emit.inputs["Color"])
        snt.links.new(emit.outputs["Emission"], out_node.inputs["Surface"])
        run("EMIT", targets["color"])
        snt.links.new(tex_nodes["mr"].outputs["Color"], emit.inputs["Color"])
        run("EMIT", targets["mr"])
        snt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])
        # where the eyes were pressed flat, Tripo's normal map still draws the old shape: fade it out there
        nmap = next((n for n in snt.nodes if n.type == "NORMAL_MAP"), None)
        if nmap is not None and "flat" in src.data.attributes:
            att = snt.nodes.new("ShaderNodeAttribute")
            att.attribute_name = "flat"
            inv = snt.nodes.new("ShaderNodeMath")
            inv.operation = "SUBTRACT"
            inv.inputs[0].default_value = 1.0
            snt.links.new(att.outputs["Fac"], inv.inputs[1])
            snt.links.new(inv.outputs["Value"], nmap.inputs["Strength"])
        else:
            problem("couldn't fade Tripo's normal map where the face was pressed flat")
        run("NORMAL", targets["normal"])
    for i, mat in enumerate(parts.data.materials):
        nt = mat.node_tree
        e = nt.nodes.new("ShaderNodeEmission")
        e.inputs["Color"].default_value = (0.25 * (i + 1), 0, 0, 1)
        o = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        nt.links.new(e.outputs["Emission"], o.inputs["Surface"])
    bk.margin = 0
    run("EMIT", targets["mask"], selected_to_active=False)
    # where each texel lies on the model (metres from the bead's centre; +-0.1 m stored as 0..1): paint() cleans and
    # smooths parts of the texture by place
    for mat in parts.data.materials:
        nt = mat.node_tree
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        vm = nt.nodes.new("ShaderNodeVectorMath")
        vm.operation = "MULTIPLY_ADD"
        vm.inputs[1].default_value = (5.0, 5.0, 5.0)
        vm.inputs[2].default_value = (0.5, 0.5, 0.5)
        e = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(geo.outputs["Position"], vm.inputs[0])
        nt.links.new(vm.outputs["Vector"], e.inputs["Color"])
        o = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        nt.links.new(e.outputs["Emission"], o.inputs["Surface"])
    targets["pos"] = float_image("bake_pos")
    run("EMIT", targets["pos"], selected_to_active=False)
    out = {k: img_to_np(v) for k, v in targets.items()}
    mk = out["mask"][..., 0]
    mask = np.full(mk.shape, -1, np.int8)
    for i in range(3):
        mask[np.abs(mk - 0.25 * (i + 1)) < 0.06] = i
    out["mask"] = mask
    out["pos"] = out["pos"][..., :3] * 0.2 - 0.1
    log("part mask texels (bead, cap, knot):", [int((mask == i).sum()) for i in range(3)])
    return out


def lin2srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def srgb2lin(x):
    x = np.clip(np.asarray(x, float), 0, 1)
    return np.where(x <= 0.04045, x / 12.92, np.power((x + 0.055) / 1.055, 2.4))


def region_px(reg):
    """Pixel slice (rows from v=0, cols) of an atlas region."""
    u0, v0, u1, v1 = reg
    return slice(int(round(v0 * TEX)), int(round(v1 * TEX))), slice(int(round(u0 * TEX)), int(round(u1 * TEX)))


def periodic_noise(rng, w, h, n_terms, fu_max, fv_max, amp_falloff=1.0):
    """Smooth noise periodic across u (width w) and v (height h): a sum of sinusoids with integer frequencies."""
    uu = np.linspace(0, 1, w, endpoint=False)[None, :]
    vv = np.linspace(0, 1, h, endpoint=False)[:, None]
    out = np.zeros((h, w))
    for _ in range(n_terms):
        fu = rng.randint(1, fu_max)
        fv = rng.randint(0, fv_max)
        ph = rng.uniform(0, 2 * math.pi)
        out += math.cos(ph) * np.sin(2 * math.pi * (fu * uu + fv * vv) + ph) / (fu ** amp_falloff)
    out -= out.mean()
    return out / (np.abs(out).max() + 1e-9)


def region_uv_grid(reg, margin_px=6):
    """(u, v) in 0..1 of reg_uv's inner square for every texel of the region (margins as in reg_uv)."""
    rs, cs = region_px(reg)
    h, w = rs.stop - rs.start, cs.stop - cs.start
    u0, v0, u1, v1 = reg
    m = margin_px / TEX
    yy, xx = np.mgrid[0:h, 0:w]
    u = ((xx + 0.5) / w - m / (u1 - u0)) / (1 - 2 * m / (u1 - u0))
    v = ((yy + 0.5) / h - m / (v1 - v0)) / (1 - 2 * m / (v1 - v0))
    return rs, cs, u, v


def paint(maps, catch, vfill=None):
    """The final colour (sRGB + alpha), metal/roughness and normal arrays, rows from v=0. catch: each lens's catchlight
    and glint (catchlights); vfill: the V filler's edge points and their UVs (patch_holes), painted from the bead's
    baked brass round them."""
    rng = random.Random(11)
    col_lin = maps["color"][..., :3].copy()
    mr = maps["mr"][..., :3].copy()
    nrm = maps["normal"][..., :3].copy()
    mask = maps["mask"]
    alpha = np.ones((TEX, TEX), np.float32)
    # Tripo's brass: metal stays, roughness kept satin (no mirror, no plastic)
    brass = ((mask == 0) | (mask == 1)) & (mr[..., 2] > 0.5)
    mr[..., 1] = np.where(brass, np.clip(mr[..., 1], 0.30, 0.50), mr[..., 1])
    # the bead's few non-metal texels (the mouth, the panel lines) stay as Tripo made them, never shiny
    nonmetal_bead = (mask == 0) & (mr[..., 2] <= 0.5)
    mr[..., 1] = np.where(nonmetal_bead, np.maximum(mr[..., 1], 0.45), mr[..., 1])
    # the knot's thread: matte, never metal
    knot = mask == 2
    mr[..., 1] = np.where(knot, np.maximum(mr[..., 1], 0.82), mr[..., 1])
    mr[..., 2] = np.where(knot, 0.0, mr[..., 2])
    mr[..., 0] = 1.0
    if brass.any():
        bcol = np.median(col_lin[brass], axis=0)
        brough = float(np.median(mr[..., 1][brass]))
    else:
        bcol, brough = srgb2lin((0.80, 0.62, 0.33)), 0.40
    log(f"Tripo brass: median colour (sRGB) {np.round(lin2srgb(bcol) * 255).astype(int).tolist()}, roughness {brough:.2f}")

    # Tripo's old mouth was red; where that red reached the face plate round the new mouth's outline it becomes
    # the face's own brass (nothing else on Tassel is red)
    srgb = lin2srgb(col_lin)
    mx, mn = srgb.max(-1), srgb.min(-1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0)
    dd = np.maximum(mx - mn, 1e-6)
    hue = np.where(srgb[..., 0] >= mx - 1e-9, ((srgb[..., 1] - srgb[..., 2]) / dd) % 6, 3.0) / 6.0
    red = (mask == 0) & ((hue < 0.03) | (hue > 0.95)) & (sat > 0.45)     # texture_classes' rule for the mouth
    if red.any():
        col_lin[red] = bcol
        mr[..., 1] = np.where(red, brough, mr[..., 1])
        mr[..., 2] = np.where(red, 1.0, mr[..., 2])
    log(f"face plate: {int(red.sum())} texels of the old mouth's red turned to brass")

    # --- the face, cleaned by place (the position bake) --------------------------------------------------------
    pos = maps["pos"]
    rpos = np.linalg.norm(pos, axis=-1)
    fwd_cos = np.where(rpos > 1e-6, -pos[..., 1] / np.maximum(rpos, 1e-6), -1.0)
    bead_t = mask == 0
    flat_n = np.array((0.5, 0.5, 1.0))
    # Tripo's normal map drew creases on the face plate, and the bake added its own where rays reached other surfaces
    # (the patch between the eyes): the plate is smooth brass, so the map keeps only FACE_NORMAL_KEEP of its tilt there
    w_face = smoothstep(math.cos(math.radians(74)), math.cos(math.radians(62)), fwd_cos) * bead_t
    tilt = (nrm - 0.5) * 2
    kept = tilt * np.array((FACE_NORMAL_KEEP, FACE_NORMAL_KEEP, 1.0))
    tilt = tilt + (kept - tilt) * w_face[..., None]
    tilt /= np.linalg.norm(tilt, axis=-1, keepdims=True) + 1e-9
    nrm = np.where(bead_t[..., None], tilt * 0.5 + 0.5, nrm)
    # Tripo's old mouth had a dark outline that runs past the new smile's top edge (a dark stepped band): the face
    # round the smile, out to MOUTH_CLEAN from its outline, becomes the brass just outside that ring
    if MOUTH:
        dpos = pos - MOUTH["c"]
        mu, mv, mo = dpos @ MOUTH["lf"], dpos @ MOUTH["up"], dpos @ MOUTH["out"]
        sd = mouth_sd_np(mu, mv)
        near = bead_t & (np.abs(mo) < 0.005) & (np.hypot(mu, mv) < 0.022)
        ring = near & (sd > MOUTH_CLEAN[1] + 0.0005) & (sd < MOUTH_CLEAN[1] + 0.0035)
        clean_c = np.median(col_lin[ring], axis=0) if ring.sum() > 50 else bcol
        w_m = (1 - smoothstep(MOUTH_CLEAN[0], MOUTH_CLEAN[1], sd)) * near
        col_lin = col_lin + (clean_c - col_lin) * w_m[..., None]
        mr[..., 1] = mr[..., 1] + (brough - mr[..., 1]) * w_m
        mr[..., 2] = mr[..., 2] + (1.0 - mr[..., 2]) * w_m
        nrm = nrm + (flat_n - nrm) * w_m[..., None]
        log(f"face round the smile: {int((w_m > 0.5).sum())} texels made clean brass (out to {MOUTH_CLEAN[1] * 1000:.1f} mm "
            f"from its outline); the face plate's normal map kept at {FACE_NORMAL_KEEP:.0%} ({int((w_face > 0.5).sum())} texels)")

    # --- brass swatch: Tripo's brass colour, a faint brushed grain; darker toward u = 1 (cavities) -------------
    rs, cs = region_px(REG_BRASS)
    h, w = rs.stop - rs.start, cs.stop - cs.start
    uu = np.linspace(0, 1, w)[None, :]
    grain = periodic_noise(rng, w, h, 24, 40, 2, 0.6) * 0.025
    dark = 1 - 0.62 * smoothstep(0.70, 0.84, uu)
    col_lin[rs, cs] = bcol[None, None, :] * (1 + grain[..., None]) * dark[..., None]
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = np.clip(brough + 0.02 + grain * 0.6, 0.30, 0.50) + 0.12 * smoothstep(0.70, 0.84, uu)
    mr[rs, cs, 2] = 1.0
    nrm[rs, cs] = (0.5, 0.5, 1.0)

    # --- the eyeball: seen down its gaze; the angle from the front pole is linear in radius ---------------------
    rs, cs, u, v = region_uv_grid(REG_IRIS)
    dx, dy = u - 0.5, v - 0.5
    th = np.hypot(dx, dy) / 0.5 * BALL_THETA_MAX            # degrees from the front pole
    ph = np.arctan2(dy, dx)
    I, P = EYE["iris_deg"], EYE["pupil_deg"]
    white = srgb2lin((0.95, 0.94, 0.91))
    shade = 1 - 0.20 * smoothstep(48, 95, th)                 # a little darker toward the back (inside the socket)
    t = np.clip((th - P) / (I - P), 0, 1)
    fib = sum(math.cos(k * 1.7) * np.sin(k * ph + rng.uniform(0, 6.28)) for k in (23, 37, 53, 71)) / 4
    fib2 = sum(np.sin(k * ph + rng.uniform(0, 6.28)) for k in (9, 14)) / 2
    inner = np.array(srgb2lin((0.88, 0.58, 0.19)))            # warm amber round the pupil
    midc = np.array(srgb2lin((0.58, 0.32, 0.09)))             # brown
    outer = np.array(srgb2lin((0.35, 0.18, 0.06)))
    ring = np.array(srgb2lin((0.13, 0.07, 0.03)))             # a soft dark ring at the iris's edge
    tt = t[..., None]
    iris = np.where(tt < 0.40, inner + (midc - inner) * (tt / 0.40), midc + (outer - midc) * ((tt - 0.40) / 0.60))
    iris = iris * (1 + 0.14 * fib[..., None] * smoothstep(0.08, 0.3, t)[..., None] + 0.05 * fib2[..., None])
    iris = iris + (ring - iris) * smoothstep(0.74, 0.96, t)[..., None]
    pupil = np.array(srgb2lin((0.030, 0.026, 0.026)))
    a_p = smoothstep(P - 0.25, P + 0.25, th)[..., None]       # crisp edges: ~0.5 deg pupil, ~1.2 deg iris
    eye = pupil + (iris - pupil) * a_p
    a_i = smoothstep(I - 0.4, I + 0.8, th)[..., None]
    eye = eye + (white * shade[..., None] - eye) * a_i
    col_lin[rs, cs] = eye
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = np.where(th < I + 1, 0.40, 0.45)            # satin: the painted catchlights are the eye's
                                                                # shine, so the eyeball adds no sharp glint of its own
    mr[rs, cs, 2] = 0.0
    nrm[rs, cs] = (0.5, 0.5, 1.0)

    # --- the glass: nearly clear; a soft catchlight, a small glint, a faint band of sky and a brighter rim. One
    #     square per lens: each lens faces 25.8 deg out and is domed, so its catchlight and glint sit where, seen
    #     from the front, they land at the same place beside each pupil (up and to the picture's left), as one light
    #     does in both eyes ----------------------------------------------------------------------------------------
    for side in ("L", "R"):
        rs, cs, u, v = region_uv_grid(REG_GLASS[side], 3)
        gx, gy = (u - 0.5) * 2, (v - 0.5) * 2                 # -1..1 over the lens; +x is Tassel's left
        rr = np.hypot(gx, gy)
        ga = np.full(rr.shape, 0.04) + 0.26 * smoothstep(0.80, 1.0, rr)   # the rim catches more light (fresnel)
        (cx, cy), (kx, ky) = catch[side]["main"], catch[side]["glint"]
        ang = math.radians(35)
        qx = (gx - cx) * math.cos(ang) + (gy - cy) * math.sin(ang)
        qy = -(gx - cx) * math.sin(ang) + (gy - cy) * math.cos(ang)
        hl = 1 - smoothstep(0.70, 1.0, np.hypot(qx / 0.24, qy / 0.16))
        hl2 = (1 - smoothstep(0.6, 1.0, np.hypot((gx - kx) / 0.075, (gy - ky) / 0.06))) * 0.70
        glass_col = np.ones(rr.shape + (3,)) * srgb2lin((0.92, 0.95, 1.0))
        edge_tint = smoothstep(0.82, 1.0, rr)[..., None]
        glass_col = glass_col + (np.array(srgb2lin((0.60, 0.52, 0.40))) - glass_col) * edge_tint * 0.5
        hi_all = np.maximum(hl, hl2)
        glass_col = glass_col + (np.ones(3) - glass_col) * hi_all[..., None]
        ga = np.clip(ga + hi_all * 0.90, 0, 1)
        # a faint curved band of sky across the dome's upper part, above the catchlight, so the glass itself shows
        band = ((1 - smoothstep(0.03, 0.065, np.abs(np.hypot(gx - 0.15, gy + 0.60) - 1.18)))
                * smoothstep(-0.05, 0.30, gy) * (1 - smoothstep(0.86, 0.96, rr)))
        glass_col = glass_col + (np.array(srgb2lin((0.97, 0.99, 1.0))) - glass_col) * band[..., None]
        ga = np.clip(ga + 0.20 * band, 0, 1)
        ga = np.where(rr > 1.05, 1.0, ga)                     # outside the lens (never sampled)
        col_lin[rs, cs] = glass_col
        alpha[rs, cs] = ga
        mr[rs, cs, 0] = 1
        mr[rs, cs, 1] = 0.04
        mr[rs, cs, 2] = 0.0
        nrm[rs, cs] = (0.5, 0.5, 1.0)

    # --- the thread's glow: its own emissive map, warm cream-gold, strongest deep in the crevices between the
    #     plies and turns, faint on the outer highlights, so the thread reads as lit from within -------------------
    emis = np.zeros((TEX, TEX, 3), np.float32)
    glow_col = np.array(srgb2lin(GLOW_SRGB))
    if knot.any():
        lum = col_lin @ np.array((0.2126, 0.7152, 0.0722))
        km = knot.astype(np.float32)
        mean = box_blur(lum * km, 9) / np.maximum(box_blur(km, 9), 1e-6)
        emis[knot] = glow_col[None, :] * glow_share(lum, mean)[knot][:, None]

    # --- tail yarn: each clump is a bundle of soft round yarns winding slowly round it, each yarn two plies twisting
    #     along it; short fibres. The cream is the knot's own colour, so the tail reads as the same thread ----------
    if knot.any():
        kmed = np.median(col_lin[knot], axis=0)
    else:
        kmed = np.array(srgb2lin((0.90, 0.82, 0.66)))
    cream = np.clip(kmed * 1.06, 0, 1)
    cream_hi = kmed + (1 - kmed) * 0.45
    log(f"knot thread: median colour (sRGB) {np.round(lin2srgb(kmed) * 255).astype(int).tolist()}; the tail's cream "
        f"{np.round(lin2srgb(cream) * 255).astype(int).tolist()}")
    nrng = np.random.default_rng(23)
    span_m = TAIL_LENGTH - TAIL_S0
    glow_blue = np.array(srgb2lin(GLOW_BLUE_SRGB))
    for reg, base_srgb, hi_srgb, lseed, gcol in (
            (REG_CREAM, tuple(lin2srgb(cream)), tuple(lin2srgb(cream_hi)), 5, glow_col),
            (REG_BLUE, (0.50, 0.69, 0.83), (0.74, 0.86, 0.94), 6, glow_blue)):
        rs, cs, u, v = region_uv_grid(reg, 3)
        lrng = random.Random(lseed)
        n_yarn = 5
        q = (u + 2.0 * v) * n_yarn                            # the yarns wind twice round the clump along the tail
        yi = np.floor(q) % n_yarn
        fq = q - np.floor(q)                                  # 0..1 across one yarn
        across = np.sin(math.pi * fq) ** 0.5                  # soft round yarns: shallow grooves between them
        ply = 0.5 + 0.5 * np.cos(2 * math.pi * (2 * fq - v * span_m / 0.0065 + yi * 0.37))  # a ply turn per 6.5 mm
        fib = fibre_noise(nrng, *u.shape, along=9, across=1)
        tone = np.zeros_like(q)
        for k in range(n_yarn):
            tone += (yi == k) * lrng.uniform(-0.05, 0.05)
        base = np.array(srgb2lin(base_srgb))
        hic = np.array(srgb2lin(hi_srgb))
        lum = np.clip(0.42 + 0.26 * across + 0.24 * ply + 0.08 * fib + tone, 0, 1)
        col_lin[rs, cs] = base * (0.70 + 0.30 * lum[..., None]) + (hic - base) * (lum[..., None] ** 2) * 0.45
        mr[rs, cs, 0] = 1
        mr[rs, cs, 1] = 0.86
        mr[rs, cs, 2] = 0.0
        groove = np.clip(0.55 * (1 - across) + 0.45 * (1 - ply), 0, 1)
        emis[rs, cs] = gcol * np.clip(GLOW_FLOOR + (1 - GLOW_FLOOR) * groove ** 1.2, 0, 1)[..., None]
        hgt = 0.55 * across + 0.40 * ply + 0.05 * fib
        du = (np.roll(hgt, -1, axis=1) - np.roll(hgt, 1, axis=1)) * 0.5
        dv = (np.roll(hgt, -1, axis=0) - np.roll(hgt, 1, axis=0)) * 0.5
        nx, ny = -du * 1.4, -dv * 0.9
        ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
        nrm[rs, cs, 0] = 0.5 + 0.5 * nx / ln
        nrm[rs, cs, 1] = 0.5 + 0.5 * ny / ln
        nrm[rs, cs, 2] = 0.5 + 0.5 / ln
    paint_mouth(col_lin, mr, nrm, bcol, brough)
    # the knot's own colours from dark to light (the mean of each 64th of its texels by brightness): the wraps' rope
    # is painted from these, so it reads as the same thread
    if knot.any():
        kc = col_lin[knot]
        kc = kc[np.argsort(kc @ np.array((0.2126, 0.7152, 0.0722)))]
        ramp = np.array([part.mean(0) for part in np.array_split(kc, 64)])
    else:
        ramp = np.linspace(cream * 0.5, cream_hi, 64)
    paint_rope(col_lin, mr, nrm, emis, ramp, glow_col)
    vinfo = paint_vfill(col_lin, mr, nrm, maps, vfill, bcol, brough) if vfill is not None else None

    # --- every texel of the baked square that no face covers takes the colour, metal/roughness, normal and glow of
    #     the nearest texel a face does cover, so filtering and mipmaps at an island's edge never pull in what lies
    #     outside it (dark dashes from the old mouth's outline above the smile, an unpadded glow map) ---------------
    rs, cs = region_px(REG_BAKED)
    cov = mask[rs, cs] >= 0
    ny, nx = nearest_texel(cov)
    for arr in (col_lin, mr, nrm, emis):
        blk = arr[rs, cs]
        blk[~cov] = blk[ny[~cov], nx[~cov]]
        arr[rs, cs] = blk
    log(f"baked square: {int(cov.sum())} texels covered ({cov.mean():.1%}), the other {int((~cov).sum())} filled from "
        f"the nearest covered texel (colour, metal/roughness, normal and glow)")

    # --- normals that tip past the surface (a bake ray that reached another surface) are kept in front of it -------
    t = (nrm - 0.5) * 2
    inv = t[..., 2] < 0.0
    n_inv = int((inv[rs, cs] & cov).sum())
    log(f"normal map: {n_inv} covered texels of the baked square tipped behind their surface "
        f"({n_inv / max(int(cov.sum()), 1):.2%}); every texel's normal kept at least 0.1 in front of its surface")
    if n_inv > 0.02 * cov.sum():
        problem(f"{n_inv} texels of the normal map tip behind their surface (over 2%)")
    t[..., 2] = np.maximum(t[..., 2], 0.1)
    t /= np.linalg.norm(t, axis=-1, keepdims=True) + 1e-9
    nrm = t * 0.5 + 0.5

    col = np.concatenate([lin2srgb(col_lin), alpha[..., None]], axis=2)
    return (col, np.concatenate([mr, np.ones((TEX, TEX, 1))], axis=2),
            np.concatenate([nrm, np.ones((TEX, TEX, 1))], axis=2),
            np.concatenate([lin2srgb(emis), np.ones((TEX, TEX, 1))], axis=2),
            {"brass_srgb": np.round(lin2srgb(bcol) * 255).astype(int).tolist(), "brass_rough": round(brough, 3),
             "knot_srgb": np.round(lin2srgb(kmed) * 255).astype(int).tolist(),
             "tail_cream_srgb": np.round(lin2srgb(cream) * 255).astype(int).tolist(),
             "glow_srgb": list(GLOW_SRGB), "glow_blue_srgb": list(GLOW_BLUE_SRGB), "glow_strength": THREAD_GLOW,
             "vfill": vinfo, "normal_texels_tipped_behind": n_inv})


def nearest_texel(valid):
    """For every texel of the 2D mask, the row and column of the nearest True texel (jump flooding: exact for nearly
    every texel, never more than a texel or two off)."""
    H, W = valid.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.int32)
    sy = np.where(valid, yy, -1).astype(np.int32)
    sx = np.where(valid, xx, -1).astype(np.int32)
    big = np.int64(1) << 40
    best = np.where(valid, 0, big).astype(np.int64)
    k = 1 << int(math.floor(math.log2(max(H, W))))
    while k >= 1:
        for dy in (-k, 0, k):
            for dx in (-k, 0, k):
                if dy == 0 and dx == 0:
                    continue
                r0, r1, c0, c1 = max(0, -dy), H - max(0, dy), max(0, -dx), W - max(0, dx)
                if r1 <= r0 or c1 <= c0:
                    continue
                csy, csx = sy[r0 + dy:r1 + dy, c0 + dx:c1 + dx], sx[r0 + dy:r1 + dy, c0 + dx:c1 + dx]
                d = np.where(csy >= 0, (csy - yy[r0:r1, c0:c1]).astype(np.int64) ** 2
                             + (csx - xx[r0:r1, c0:c1]).astype(np.int64) ** 2, big)
                b = d < best[r0:r1, c0:c1]
                sy[r0:r1, c0:c1] = np.where(b, csy, sy[r0:r1, c0:c1])
                sx[r0:r1, c0:c1] = np.where(b, csx, sx[r0:r1, c0:c1])
                best[r0:r1, c0:c1] = np.where(b, d, best[r0:r1, c0:c1])
        k //= 2
    return sy, sx


def paint_vfill(col_lin, mr, nrm, maps, vfill, bcol, brough):
    """The filler in the V under the face (REG_VFILL): the bead's own baked brass, taken at each point of the hole's
    edge (the median of the bead texels within 2.5 mm of it), spread over the filler by inverse distance, so it meets
    the bead round it in its own colour, darkening softly toward its middle (VFILL_SHADE) as a V does. Satin brass
    roughness from the same texels; a flat normal."""
    pos, mask = maps["pos"], maps["mask"]
    pts, puv = np.asarray(vfill["pts"]), np.asarray(vfill["uv"])
    near = (mask == 0) & (np.linalg.norm(pos - pts.mean(0), axis=-1) < 0.025)
    P, C, Rg = pos[near], col_lin[near], mr[..., 1][near]
    cols, roughs, counts = [], [], []
    for b in pts:
        d = np.linalg.norm(P - b, axis=1)
        sel = d < 0.0025
        if sel.sum() < 12:
            sel = d < 0.004
        counts.append(int(sel.sum()))
        cols.append(np.median(C[sel], axis=0) if sel.sum() >= 4 else None)
        roughs.append(float(np.median(Rg[sel])) if sel.sum() >= 4 else None)
    good = [i for i, c in enumerate(cols) if c is not None]
    # edge points along the knot's ropes have no bead brass near them: they take the median of the points that do
    c_loc = np.median([cols[i] for i in good], axis=0) if good else np.asarray(bcol)
    r_loc = float(np.median([roughs[i] for i in good])) if good else brough
    cols = np.array([c if c is not None else c_loc for c in cols])
    roughs = np.clip(np.array([r if r is not None else r_loc for r in roughs]), 0.30, 0.50)
    rs, cs, u, v = region_uv_grid(REG_VFILL, 3)
    UV = np.stack([u, v], -1)
    w = 1.0 / (((UV[..., None, :] - puv[None, None]) ** 2).sum(-1) + 1e-4)
    cf = (w[..., None] * cols[None, None]).sum(2) / w.sum(2)[..., None]
    rf = (w * roughs[None, None]).sum(2) / w.sum(2)
    a, b = puv, np.roll(puv, -1, axis=0)                       # the edge, segment by segment, in UV
    ab = b - a
    t = np.clip((((UV[..., None, :] - a) * ab).sum(-1)) / np.maximum((ab * ab).sum(-1), 1e-12), 0, 1)
    d_edge = np.linalg.norm(UV[..., None, :] - (a + t[..., None] * ab), axis=-1).min(-1)
    shade = 1 - VFILL_SHADE * smoothstep(0.04, 0.30, d_edge)
    col_lin[rs, cs] = cf * shade[..., None]
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = rf
    mr[rs, cs, 2] = 1.0
    nrm[rs, cs] = (0.5, 0.5, 1.0)
    med = np.round(lin2srgb(np.median(cols, axis=0)) * 255).astype(int).tolist()
    log(f"V filler painted from the bead's brass round its {len(pts)} edge points (median colour {med} sRGB, "
        f"{min(counts)} to {max(counts)} texels each; {len(pts) - len(good)} points along the knot take the others' "
        f"median), darkening by up to {VFILL_SHADE:.0%} toward its middle")
    return {"edge_points": len(pts), "median_srgb": med, "texels_per_point": [min(counts), max(counts)]}


def box_blur(a, r):
    """Box blur of a 2D array, radius r px (edges clamp)."""
    out = a.astype(np.float64)
    for axis in (0, 1):
        c = np.cumsum(np.pad(out, [(r + 1, r) if ax == axis else (0, 0) for ax in (0, 1)], mode="edge"), axis=axis)
        n = out.shape[axis]
        hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
        lo = np.take(c, np.arange(0, n), axis=axis)
        out = (hi - lo) / (2 * r + 1)
    return out


def fibre_noise(nrng, h, w, along=9, across=1):
    """Short fibres: white noise smeared along v (rows) and a little across u, wrapping round u."""
    a = nrng.standard_normal((h, w))
    for axis, r in ((0, along), (1, across)):
        acc = np.zeros_like(a)
        for k in range(-r, r + 1):
            acc += np.roll(a, k, axis=axis)
        a = acc / (2 * r + 1)
    return a / (np.abs(a).max() + 1e-9)


def mouth_sd_np(u, v):
    """mouth_sd for arrays."""
    W = MOUTH["half_width"]
    x = np.abs(u) / W
    sq = np.sqrt(np.clip(1 - x * x, 0, 1))
    mid = MOUTH["v0"] + MOUTH_UPTURN * np.minimum(x, 1) ** 2
    inside = np.maximum(v - (mid + MOUTH["h_top"] * sq), (mid - MOUTH["h_bot"] * sq) - v)
    outside = (np.abs(u) - W) + np.abs(v - MOUTH["v0"] - MOUTH_UPTURN)
    return np.where(x < 1, inside, outside)


def paint_mouth(col_lin, mr, nrm, bcol, brough):
    """The mouth's inside, seen from the front (planar map of the mouth frame, MOUTH_UV_HALF each way). Painted by
    how far in from the outline a point is, measured as the pocket's rings are made (scaled toward its middle): the
    rounded lip keeps the face's brass, then dark red, darker toward the back, and a soft pink tongue low down."""
    rs, cs, u, v = region_uv_grid(REG_MOUTH, 3)
    x, y = (u - 0.5) * 2 * MOUTH_UV_HALF, (v - 0.5) * 2 * MOUTH_UV_HALF     # metres in the mouth frame
    vc = MOUTH["pocket_c"]
    dx, dy = x, y - vc
    r = np.hypot(dx, dy)
    cu, sv = dx / np.maximum(r, 1e-9), dy / np.maximum(r, 1e-9)
    lo, hi = np.zeros_like(r), np.full_like(r, 0.03)
    for _ in range(36):
        md = (lo + hi) / 2
        ins = mouth_sd_np(md * cu, vc + md * sv) < 0
        lo, hi = np.where(ins, md, lo), np.where(ins, hi, md)
    edge = r / np.maximum(lo, 1e-6)                        # 0 at the pocket's middle .. 1 on the outline
    deep = np.array(srgb2lin((0.19, 0.03, 0.035)))
    wall = np.array(srgb2lin((0.45, 0.075, 0.085)))
    tongue = np.array(srgb2lin((0.88, 0.42, 0.46)))
    c = deep + (wall - deep) * smoothstep(0.35, 0.85, edge)[..., None]
    H, W = MOUTH["h_bot"], MOUTH["half_width"]
    tx, ty = x / (0.50 * W), (y - (MOUTH["v0"] - 0.60 * H)) / (0.32 * H)
    td = np.hypot(tx, ty)
    t_in = 1 - smoothstep(0.78, 1.0, td)
    c = c + (tongue * (0.84 + 0.16 * np.clip(1 - td, 0, 1))[..., None] - c) * t_in[..., None]
    lip = smoothstep(0.885, 0.93, edge)                    # the lip that rounds over into the mouth stays brass
    c = c + (np.asarray(bcol) - c) * lip[..., None]
    col_lin[rs, cs] = c
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = (0.46 - 0.08 * t_in) * (1 - lip) + brough * lip
    mr[rs, cs, 2] = lip
    nrm[rs, cs] = (0.5, 0.5, 1.0)


def glow_share(lum, mean):
    """How much of the glow colour a thread texel gets: all of it deep in a crevice (darker than the thread round
    it), GLOW_FLOOR on plain thread, a little less on a highlight."""
    crev = np.clip((mean - lum) / np.maximum(mean, 1e-4) * 3.2, 0, 1)
    hi = np.clip((lum - mean) / np.maximum(mean, 1e-4) * 2.5, 0, 1)
    return np.clip(GLOW_FLOOR + (1 - GLOW_FLOOR) * crev ** 0.8 - 0.5 * GLOW_FLOOR * hi, 0, 1)


def paint_rope(col_lin, mr, nrm, emis, ramp, glow_col):
    """The wraps' rope (u round it, v along it, repeating every ROPE_REPEAT_M): ROPE_STRANDS flat strands twisting
    round it at a rope's usual slant, each a slightly different tone, with long fibres along each strand and darker
    where the rope meets what it lies on. Every term is periodic in u and v, so the map has no seam. Its colours come
    from ramp (the knot's own colours, dark to light), and it glows as the knot does."""
    rs, cs, u, v = region_uv_grid(REG_ROPE, 3)
    prng = random.Random(31)
    s = u + v                                                  # across the strands: constant along each strand
    q = ROPE_STRANDS * s
    k = np.floor(q)
    fq = q - k
    body = np.sin(math.pi * fq) ** 0.35                        # flat strands, a narrow groove between them
    tone = np.array([prng.uniform(-0.08, 0.08) for _ in range(ROPE_STRANDS)])[(k % ROPE_STRANDS).astype(int)]
    fib = np.zeros_like(s)
    for _ in range(48):                                        # long fibres: fine across the strands, slow along
        m, kk, ph = prng.randint(24, 96), prng.randint(-6, 6), prng.uniform(0, 2 * math.pi)
        fib += np.sin(2 * math.pi * (m * s + kk * v) + ph) / math.sqrt(m)
    fib /= np.abs(fib).max() + 1e-9
    blot = np.zeros_like(s)
    for _ in range(6):                                         # broad patches of lighter and darker thread
        m, kk, ph = prng.randint(1, 3), prng.randint(1, 3), prng.uniform(0, 2 * math.pi)
        blot += np.sin(2 * math.pi * (m * u + kk * v) + ph)
    blot /= np.abs(blot).max() + 1e-9
    edge = smoothstep(0.17, 0.275, np.abs(u - 0.5))           # the arch's edges, where the rope meets the surface
    val = np.clip(0.30 + 0.48 * body + 0.22 * fib + tone + 0.08 * blot - 0.30 * edge, 0.02, 0.98)
    pos = val * (len(ramp) - 1)
    i0 = np.floor(pos).astype(int)
    i1 = np.minimum(i0 + 1, len(ramp) - 1)
    f = (pos - i0)[..., None]
    col = ramp[i0] * (1 - f) + ramp[i1] * f
    col_lin[rs, cs] = col
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = 0.84
    mr[rs, cs, 2] = 0.0
    lum = col @ np.array((0.2126, 0.7152, 0.0722))
    # the grooves glow as the knot's crevices do, softened: a groove is only a few texels wide, and at full glow it
    # would draw a bright thread between the strands
    emis[rs, cs] = glow_col * glow_share(box_blur(lum, 3), box_blur(lum, 12))[..., None]
    hgt = 0.80 * body + 0.10 * fib
    du = (np.roll(hgt, -1, axis=1) - np.roll(hgt, 1, axis=1)) * 0.5
    dv = (np.roll(hgt, -1, axis=0) - np.roll(hgt, 1, axis=0)) * 0.5
    nx, ny = -du * 1.1, -dv * 1.1
    ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
    nrm[rs, cs, 0] = 0.5 + 0.5 * nx / ln
    nrm[rs, cs, 1] = 0.5 + 0.5 * ny / ln
    nrm[rs, cs, 2] = 0.5 + 0.5 / ln


def save_png(name, arr, path, colorspace, alpha):
    img = bpy.data.images.new(name, TEX, TEX, alpha=alpha, float_buffer=False)
    img.colorspace_settings.name = colorspace
    a = np.clip(arr, 0, 1).astype(np.float32)
    if not alpha:
        a = a.copy()
        a[..., 3] = 1.0
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    img.filepath = str(path)
    img.reload()
    img.colorspace_settings.name = colorspace
    return img


# =========================================================================================================
# 7. Materials
# =========================================================================================================

def make_material(name, img_col, img_mr, img_n, kind, img_e=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tc = nt.nodes.new("ShaderNodeTexImage")
    tc.image = img_col
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    tm = nt.nodes.new("ShaderNodeTexImage")
    tm.image = img_mr
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img_n
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.uv_map = "atlas"
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    mat.use_backface_culling = True
    if kind == "thread":
        te = nt.nodes.new("ShaderNodeTexImage")
        te.image = img_e
        nt.links.new(te.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = THREAD_GLOW
    if kind == "glass":
        nt.links.new(tc.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.surface_render_method = "BLENDED"
    return mat


# =========================================================================================================
# 8. Hierarchy, the tail's joints and weights
# =========================================================================================================

def empty(name, parent=None, matrix=None, kind="PLAIN_AXES"):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.empty_display_size = 0.02
    bpy.context.scene.collection.objects.link(e)
    if parent is not None:
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
    if matrix is not None:
        e.matrix_basis = matrix
    return e


def set_parent(ob, parent):
    mw = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = mw


def set_origin(ob, p, axes=None):
    """Move the object's origin to p (game space) and, with axes (3 columns: local X, Y, Z in game space), turn its
    local frame, without moving its mesh."""
    R = Matrix.Identity(4) if axes is None else Matrix(tuple(tuple(c) for c in axes)).transposed().to_4x4()
    Mn = Matrix.Translation(V(p)) @ R
    ob.data.transform(Mn.inverted() @ ob.matrix_world)
    ob.matrix_world = Mn


JOINT_NAMES = ["tail.root"] + [f"tail.{i:02d}" for i in range(1, TAIL_JOINTS + 1)]


def build_rig(tail, s_of, tl, body):
    """Armature 'tail.rig': tail.root (fixed, inside the stem) then tail.01 .. tail.20 along the stem's axis, 2.5 cm
    each. The tail is skinned to it: each vertex follows the two joints round it by its distance along the tail."""
    d, e1, M0 = tl["d"], tl["e1"], tl["M0"]
    seg = TAIL_LENGTH / TAIL_JOINTS
    arm = bpy.data.armatures.new("tail.rig")
    rig = bpy.data.objects.new("tail.rig", arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    for o in bpy.context.scene.objects:
        o.select_set(o == rig)
    with bpy.context.temp_override(object=rig, active_object=rig, selected_objects=[rig]):
        bpy.ops.object.mode_set(mode="EDIT")
        prev = None
        for i, nm in enumerate(JOINT_NAMES):
            b = arm.edit_bones.new(nm)
            if i == 0:
                b.head, b.tail = V(M0 - d * TAIL_ROOT_LEN), V(M0)
            else:
                b.head, b.tail = V(M0 + d * seg * (i - 1)), V(M0 + d * seg * i)
            b.align_roll(V(e1))
            if prev is not None:
                b.parent = prev
                b.use_connect = True
            prev = b
        bpy.ops.object.mode_set(mode="OBJECT")
    for nm in JOINT_NAMES:
        tail.vertex_groups.new(name=nm)
    # joint k (k >= 1) covers s in [(k-1) seg, k seg]; weights blend linearly between neighbouring joints' middles;
    # inside the stem (s < 0) the threads follow tail.root alone, and they leave it over the first half joint
    mids = np.array([-TAIL_ROOT_LEN / 2 * 0 - 0.0] + [(k - 0.5) * seg for k in range(1, TAIL_JOINTS + 1)])
    mids[0] = 0.0
    for vi, s in enumerate(s_of):
        if s <= mids[0]:
            tail.vertex_groups[0].add([vi], 1.0, "REPLACE")
            continue
        if s >= mids[-1]:
            tail.vertex_groups[TAIL_JOINTS].add([vi], 1.0, "REPLACE")
            continue
        k = int(np.searchsorted(mids, s) - 1)
        t = (s - mids[k]) / (mids[k + 1] - mids[k])   # linear: a bend spreads over the whole joint, so it can't pinch
        if 1 - t > 1e-4:
            tail.vertex_groups[k].add([vi], float(1 - t), "REPLACE")
        if t > 1e-4:
            tail.vertex_groups[k + 1].add([vi], float(t), "REPLACE")
    mod = tail.modifiers.new("rig", "ARMATURE")
    mod.object = rig
    tail.parent = rig
    tail.matrix_parent_inverse = Matrix.Identity(4)
    set_parent(rig, body)
    return rig


# =========================================================================================================
# 9. Reference clips
# =========================================================================================================

def rot_between(a, b):
    return V(unit(a)).rotation_difference(V(unit(b)))


def chain_rotations(rig, dirs):
    """The local rotations (tail.01 .. tail.20) that point moving joint i along dirs[i] (armature space) with least
    twist: walking from tail.01 to the tip, each joint takes the shortest turn from where its parent carried it to
    its own direction. Every joint shares tail.01's rest frame (the chain is straight at rest, one roll)."""
    ml = rig.data.bones["tail.01"].matrix_local
    R = ml.to_quaternion()
    # the joint's +Y in armature space (Bone.y_axis would be in the parent's space: wrong for tail.01)
    rest_dir = (ml.to_3x3() @ Vector((0, 1, 0))).normalized()
    W_prev = Quaternion()
    out = []
    for i in range(TAIL_JOINTS):
        cur = W_prev @ rest_dir
        W = rot_between(cur, dirs[i]) @ W_prev
        out.append(R.inverted() @ W_prev.inverted() @ W @ R)
        W_prev = W
    return out


def pose_chain(rig, dirs=None, rots=None):
    """Pose the chain from joint directions (least twist) or from local rotations."""
    if rots is None:
        rots = chain_rotations(rig, dirs)
    for i, q in enumerate(rots):
        pb = rig.pose.bones[JOINT_NAMES[i + 1]]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = q


def slerp_dir(a, b, t):
    """The unit direction a fraction t of the way from a to b along the great circle between them."""
    a, b = unit(a), unit(b)
    c = float(np.clip(a @ b, -1, 1))
    if c > 1 - 1e-9:
        return a
    th = math.acos(c)
    return unit((math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th))


def slerp_rots(a, b, t):
    """Joint by joint, slerp local rotation a toward b (the shorter way)."""
    out = []
    for qa, qb in zip(a, b):
        qb = qb.copy()
        if qa.dot(qb) < 0:
            qb.negate()
        out.append(qa.slerp(qb, t))
    return out


# --- the tail's path rule: shared by streaming and pointing --------------------------------------------------
POINT_BEND_JOINTS = 8   # tail.01 .. tail.08 share the turn evenly; the rest of the chain runs straight on
SIDE_ZONE_DEG = 5.0     # within this angle of straight against rest_direction the turn's side is ambiguous, so ...
DEFAULT_SIDE = (1.0, 0.0, 0.0)  # ... it keeps last frame's side, or starts round this one (Tassel's left)


def path_turn(d0, goal, side=None):
    """The turn that carries rest direction d0 onto goal: (axis, angle, side). The shortest arc, except within
    SIDE_ZONE_DEG of -d0, where it goes round `side` (last frame's side; Tassel's left if there is none): the axis is
    d0 x side, moved into the plane of axes that carry d0 onto the goal, and the angle is the one about that axis.
    The side returned is the one to remember for the next frame."""
    d0, g = unit(d0), unit(goal)
    c = float(np.clip(d0 @ g, -1, 1))
    perp = g - d0 * c
    n = float(np.linalg.norm(perp))
    if math.degrees(math.acos(c)) < 180.0 - SIDE_ZONE_DEG and n > 1e-9:
        return unit(np.cross(d0, perp)), math.acos(c), perp / n
    sd = np.asarray(DEFAULT_SIDE if side is None else side, float)
    sd = sd - d0 * (d0 @ sd)
    if np.linalg.norm(sd) < 1e-6:
        sd = np.asarray(DEFAULT_SIDE, float) - d0 * d0[0]
    sd = unit(sd)
    ax = np.cross(d0, sd)
    m = g - d0
    ax = unit(ax - m * (ax @ m) / (m @ m))
    p, q = d0 - ax * (ax @ d0), g - ax * (ax @ g)
    ang = math.atan2(float(ax @ np.cross(p, q)), float(p @ q)) % (2 * math.pi)
    return ax, ang, sd


def tail_dirs_path(tl, goal, side=None, over=0.0):
    """Joint directions (armature space) along the path rule: tail.0k turned by min(k / POINT_BEND_JOINTS, 1) of the
    turn (times 1 + over), so tail.%02d onward point at the goal."""
    d0 = unit(tl["d"])
    ax, ang, _ = path_turn(d0, goal, side)
    return [np.array((Quaternion(V(ax), ang * min((i + 1) / POINT_BEND_JOINTS, 1.0) * (1.0 + over)) @ V(d0))[:])
            for i in range(TAIL_JOINTS)]


# The stream's numbers. The idle clip uses them as they are, and the extras hand them to code (tail.stream_wave).
STREAM_AIR = (0.0, 1.0, -0.22)   # where the air goes (armature space): straight back and a little down
STREAM_HZ = 0.5                  # waves per second: the wave repeats every 2 s and its up-and-down swing (at half
                                 # the frequency) every 4 s, so the 4 s idle loop holds whole periods
STREAM_WAVES = 0.95              # waves along the tail at once
STREAM_SIDE = (0.06, 0.30)       # sideways swing a + b k (k = 0 at tail.01 .. 1 at tail.20)
STREAM_UP = (0.03, 0.12)         # up-and-down swing a + b k, at half the wave's frequency ...
STREAM_UP_PHASE = 1.1            # ... and this far behind it (radians)


def wave_axes(w, side_prev=None):
    """The wave's side and up axes for air going along w: side = w x up, except within SIDE_ZONE_DEG of straight up
    or down, where it is last frame's side (Tassel's left if there is none) made square to w."""
    s = np.cross(w, (0, 0, 1.0))
    if np.linalg.norm(s) < math.sin(math.radians(SIDE_ZONE_DEG)):
        ref = np.asarray(DEFAULT_SIDE if side_prev is None else side_prev, float)
        s = ref - w * (w @ ref)
    s = unit(s)
    return s, np.cross(s, w)


def tail_dirs_stream(tl, t, amp=1.0, freq=STREAM_HZ, wind=STREAM_AIR, lateral=1.0, side=None, wave_side=None):
    """Streaming downwind with a travelling wave (armature space). t in seconds; wind is where the air goes. The
    base is the path rule's turn from rest_direction to the air's direction (the bend spread over tail.01 ..
    tail.08, so it never pinches or swings through the bead), the wave rides on it. side: the path rule's kept side
    (path_turn); wave_side: the wave's kept side near straight up or down (wave_axes)."""
    w = unit(wind)
    base = tail_dirs_path(tl, w, side)
    sv, upv = wave_axes(w, wave_side)
    dirs = []
    for i in range(TAIL_JOINTS):
        k = i / (TAIL_JOINTS - 1)
        ph = 2 * math.pi * (freq * t - k * STREAM_WAVES)
        a_side = amp * (STREAM_SIDE[0] + STREAM_SIDE[1] * k) * math.sin(ph) * lateral
        a_up = amp * (STREAM_UP[0] + STREAM_UP[1] * k) * math.sin(ph * 0.5 + STREAM_UP_PHASE)
        dirs.append(unit(base[i] + sv * a_side + upv * a_up))
    return dirs


def chain_points(tl, dirs):
    seg = TAIL_LENGTH / TAIL_JOINTS
    pts = [tl["M0"]]
    for dd in dirs:
        pts.append(pts[-1] + unit(dd) * seg)
    return np.array(pts)


POINT_GOAL = (0.0, -1.0, 0.0)    # the point clip's goal: straight ahead (armature space; glTF +Z)
POINT_SWING_S = 0.6              # the swing from streaming to pointing (and back) takes this long ...
POINT_OVERSHOOT = (0.08, 5.0, 13.0)  # ... then overshoots by a e^(-b t) sin(c t) of the turn and settles


CLIPS = {
    "idle": {"seconds": 4.0, "loop": True,
             "what": "a gentle float: body bobs 6 mm each way every 2 s, sways 2.5 deg each way about +Z every 4 s "
                     "and 1.5 deg about +X every 2 s; the tail streams back with the stream formula's slow "
                     "travelling wave (two whole waves a loop, so the loop has no seam)"},
    "point": {"seconds": 2.5, "loop": False,
              "what": "the tail swings round Tassel's left side to point straight ahead (+Z) in 0.6 s, overshoots a "
                      "little, settles and holds; meanwhile both eyeballs turn 7.8 deg toward Tassel's left (the "
                      "side the tail swings round) and 3 deg down from their rest turns, so eye.L ends looking 18.6 "
                      "deg left of straight ahead and eye.R 3.0 deg right"},
    "blink": {"seconds": 0.4, "loop": False,
              "what": "both lids close (0.10 s from 0.02 s), hold a frame and open (0.17 s), each move eased by "
                      "smoothstep (3u^2 - 2u^3)"},
    "look_left_right": {"seconds": 4.0, "loop": True,
                        "what": "both eyes look to Tassel's left (to the limit), back through the middle to its right, "
                                "and home, the body turning a quarter as far and bobbing 4 mm every 4 s; the tail "
                                "streams as in idle (two whole waves a loop)"},
    "happy_wiggle": {"seconds": 1.6, "loop": False,
                     "what": "two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end"},
}
BLINK = {"close_s": 0.10, "hold_s": 1 / 30, "open_s": 0.17}


def keyframe_clips(rig, body, eyes, tl, check=None):
    """Each clip keys the body, every tail joint, both eyeballs and both lids, and goes on its own NLA track.
    check(clip, t), if given, is called at every keyed frame (30 fps) with the pose in place."""
    sc = bpy.context.scene
    sc.render.fps = FPS
    movers = [body] + [eyes[s][k] for s in ("L", "R") for k in ("ball", "lid")]
    for ob in movers + [rig]:
        ob.animation_data_create()
        ob.animation_data.use_nla = False   # while keying, the clips already on tracks must not pose the parts
    for ob in movers:
        ob.rotation_mode = "QUATERNION"
    rest = {ob.name: (ob.location.copy(), ob.rotation_quaternion.copy()) for ob in movers}
    closed = math.radians(EYE["lid_open_deg"])
    fwd = np.array((0, -1.0, 0))
    look = math.radians(EYE["look_deg"])

    def key_all(frame):
        for ob in movers:
            ob.keyframe_insert("location", frame=frame)
            ob.keyframe_insert("rotation_quaternion", frame=frame)
        for nm in JOINT_NAMES:
            rig.pose.bones[nm].keyframe_insert("rotation_quaternion", frame=frame)

    def set_rest():
        for ob in movers:
            ob.location, ob.rotation_quaternion = rest[ob.name][0].copy(), rest[ob.name][1].copy()
        for nm in JOINT_NAMES:
            pb = rig.pose.bones[nm]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Quaternion()

    def lids(angle):
        for s in ("L", "R"):
            eyes[s]["lid"].rotation_quaternion = Quaternion((1, 0, 0), angle)

    def balls(yaw, pitch=0.0):
        for s in ("L", "R"):
            ob = eyes[s]["ball"]
            ob.rotation_quaternion = rest[ob.name][1] @ Quaternion((0, 0, 1), yaw) @ Quaternion((1, 0, 0), pitch)

    def body_pose(z=0.0, roll=0.0, yaw=0.0, pitch=0.0):
        body.location = Vector((0, 0, z))
        body.rotation_quaternion = (Quaternion((0, 0, 1), yaw) @ Quaternion((0, 1, 0), roll) @
                                    Quaternion((1, 0, 0), pitch))

    def blink_angle(t, t0):
        u = t - t0
        c, hd, o = BLINK["close_s"], BLINK["hold_s"], BLINK["open_s"]
        if u < 0 or u > c + hd + o:
            return 0.0
        if u < c:
            return closed * ease(u / c)
        if u < c + hd:
            return closed
        return closed * (1 - ease((u - c - hd) / o))

    stream0 = lambda t: tail_dirs_stream(tl, t)

    def pose_at(clip, t):
        set_rest()
        if clip == "idle":
            body_pose(z=0.006 * math.sin(2 * math.pi * t / 2.0), roll=math.radians(2.5) * math.sin(2 * math.pi * t / 4.0),
                      pitch=math.radians(1.5) * math.sin(2 * math.pi * t / 2.0 + 0.8))
            pose_chain(rig, stream0(t))
        elif clip == "point":
            body_pose(z=0.003 * math.sin(2 * math.pi * t / 2.0))
            u = t / POINT_SWING_S
            if u < 1:
                # the swing: each joint's local rotation slerps from streaming to pointing (as an engine blends)
                pose_chain(rig, rots=slerp_rots(chain_rotations(rig, stream0(t)),
                                                chain_rotations(rig, tail_dirs_path(tl, POINT_GOAL)), ease(u)))
            else:
                a, b, c = POINT_OVERSHOOT
                tt = t - POINT_SWING_S
                pose_chain(rig, tail_dirs_path(tl, POINT_GOAL, over=a * math.exp(-tt * b) * math.sin(tt * c)))
            balls(look * 0.6 * ease(min(u, 1.0)), math.radians(3) * ease(min(u, 1.0)))
        elif clip == "blink":
            pose_chain(rig, stream0(t))
            lids(blink_angle(t, 0.02))
        elif clip == "look_left_right":
            pose_chain(rig, stream0(t))
            if t < 0.47:
                yaw = look * ease(t / 0.47)
            elif t < 1.47:
                yaw = look
            elif t < 2.07:
                yaw = look * (1 - 2 * ease((t - 1.47) / 0.60))
            elif t < 3.20:
                yaw = -look
            else:
                yaw = -look * (1 - ease((t - 3.20) / 0.53))
            balls(yaw, 0.0)
            body_pose(z=0.004 * math.sin(2 * math.pi * t / 4.0), yaw=yaw * 0.25)
        elif clip == "happy_wiggle":
            hop = abs(math.sin(math.pi * t / 0.5)) if t < 1.0 else 0.0
            wig = math.sin(2 * math.pi * t / 0.4) * ((1 - ease((t - 1.0) / 0.6)) if t > 1.0 else 1.0)
            body_pose(z=0.012 * hop, roll=math.radians(11) * wig, yaw=math.radians(6) * wig)
            pose_chain(rig, tail_dirs_stream(tl, t, amp=2.0, freq=2.5))
            lids(blink_angle(t, 1.18))
        bpy.context.view_layer.update()

    for clip, spec in CLIPS.items():
        n = int(round(spec["seconds"] * FPS))
        for ob in movers + [rig]:
            ob.animation_data.action = None
        for f in range(n + 1):
            pose_at(clip, f / FPS)
            if check is not None:
                check(clip, f / FPS)
            key_all(f + 1)
        for ob in movers + [rig]:
            ad = ob.animation_data
            act = ad.action
            act.name = f"{clip}.{ob.name}"
            slot = ad.action_slot
            tr = ad.nla_tracks.new()
            tr.name = clip
            strip = tr.strips.new(clip, 1, act)
            if slot is not None and getattr(strip, "action_slot", None) is None:
                strip.action_slot = slot
            strip.extrapolation = "NOTHING"
            ad.action = None
        log(f"clip {clip}: {n + 1} frames")
    for ob in movers + [rig]:
        ob.animation_data.use_nla = True
    set_rest()
    sc.frame_set(0)


# --- the tail's motion checks ----------------------------------------------------------------------------------
TAIL_TRI_MIN = 0.15     # no tail triangle may shrink below this share of its rest area in any pose the kit makes
ZONE_RINGS = (0.0, 1.0, 2.0, 3.0, 4.0, 4.9)   # goals and air this far (deg) from straight against rest_direction,
OUT_RINGS = (5.1, 6.0)                         # inside the side zone and just outside it ...
RING_AZ = 24                                   # ... at this many directions round it


class TailCheck:
    """Measures the posed tail against the body, skinning it as an engine does (each vertex follows its joints'
    matrices, from the joints' local rotations as set), so nothing depends on Blender's own evaluation. Two tests,
    on the part of the tail within reach of the body (nearer the bead's centre than the body's farthest point, plus
    5 mm): a vertex is inside when a ray from it straight out from the bead's centre meets a body surface (bead,
    knot, cap, plug, mouth, eye parts), so it is under that surface; and every tail triangle there is tested for
    crossing a body triangle (BVH overlap), which catches a face passing through a part with no vertex inside it.
    Also the smallest tail triangle against its rest area. All in the rig's space, which is the body's: the clips'
    bob and wiggle don't matter."""

    def __init__(self, tail, rig, solids):
        self.tail, self.rig = tail, rig
        inv = rig.matrix_world.inverted()
        verts, polys, self.owner = [], [], []
        for ob in solids:
            m = inv @ ob.matrix_world
            base = len(verts)
            verts += [m @ v.co for v in ob.data.vertices]
            for p in ob.data.polygons:
                polys.append([base + i for i in p.vertices])
                self.owner.append(ob.name)
        self.bvh = BVHTree.FromPolygons(verts, polys)
        self.r_near = float(max(v.length for v in verts)) + 0.005
        me = tail.data
        self.P0 = np.array([v.co[:] for v in me.vertices])          # the tail's space is the rig's (no offset)
        self.W = np.zeros((len(me.vertices), len(JOINT_NAMES)))
        gi = {g.index: JOINT_NAMES.index(g.name) for g in tail.vertex_groups if g.name in JOINT_NAMES}
        for v in me.vertices:
            for g in v.groups:
                if g.group in gi:
                    self.W[v.index, gi[g.group]] = g.weight
        self.W /= np.maximum(self.W.sum(1, keepdims=True), 1e-9)
        self.B = [np.array(rig.data.bones[nm].matrix_local) for nm in JOINT_NAMES]
        self.Binv = [np.linalg.inv(b) for b in self.B]
        self.length = [rig.data.bones[nm].length for nm in JOINT_NAMES]
        tris = []
        for p in me.polygons:
            vs = list(p.vertices)
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
        self.tris = np.array(tris)
        self.a0 = self.areas(self.P0)

    def pose_mats(self):
        """Each joint's posed matrix in the rig's space, from its local rotation."""
        out = []
        for k, nm in enumerate(JOINT_NAMES):
            q = self.rig.pose.bones[nm].rotation_quaternion
            R = np.array(q.normalized().to_matrix().to_4x4())
            if k == 0:
                out.append(self.B[0] @ R)
            else:
                out.append(out[k - 1] @ self.Binv[k - 1] @ self.B[k] @ R)
        return out

    def positions(self, mats=None):
        mats = self.pose_mats() if mats is None else mats
        P = np.zeros_like(self.P0)
        Ph = np.c_[self.P0, np.ones(len(self.P0))]
        for k in range(len(JOINT_NAMES)):
            w = self.W[:, k]
            if w.any():
                S = mats[k] @ self.Binv[k]
                P += w[:, None] * (Ph @ S.T)[:, :3]
        return P

    def areas(self, P):
        a, b, c = P[self.tris[:, 0]], P[self.tris[:, 1]], P[self.tris[:, 2]]
        return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)

    def joint_dirs(self, mats=None):
        mats = self.pose_mats() if mats is None else mats
        return [unit(m[:3, 1]) for m in mats[1:]]

    def tip_dir(self, mats=None):
        """The straight part of the tail: from tail.09's head to tail.20's tip, normalised."""
        mats = self.pose_mats() if mats is None else mats
        a = mats[POINT_BEND_JOINTS + 1][:3, 3]
        b = mats[-1][:3, 3] + mats[-1][:3, 1] * self.length[-1]
        return unit(b - a)

    def measure(self, P=None):
        """{"inside": vertices inside, "deepest": the smallest radius among them (m) or None, "pairs": tail and body
        triangles that cross, "parts": the body parts they cross, "tri": the smallest triangle area ratio}."""
        P = self.positions() if P is None else P
        r = np.linalg.norm(P, axis=1)
        near = r < self.r_near
        inside, deepest = 0, None
        for i in np.nonzero(near)[0]:
            if r[i] > 1e-6 and self.bvh.ray_cast(V(P[i]), V(P[i] / r[i]), 0.3)[0] is not None:
                inside += 1
                deepest = float(r[i]) if deepest is None else min(deepest, float(r[i]))
        pairs, parts = 0, set()
        tn = near[self.tris].any(1)
        if tn.any():
            tb = BVHTree.FromPolygons(P.tolist(), self.tris[tn].tolist())
            ov = tb.overlap(self.bvh)
            pairs = len(ov)
            parts = {self.owner[j] for _, j in ov}
        ok = self.a0 > 1e-10
        return {"inside": inside, "deepest": deepest, "pairs": pairs, "parts": parts,
                "tri": float((self.areas(P)[ok] / self.a0[ok]).min())}


def ang_deg(a, b):
    return math.degrees(math.acos(float(np.clip(unit(a) @ unit(b), -1, 1))))


def clip_checker(rig, tl, tc, stats, movers):
    """check(clip, t) for keyframe_clips: the tail against the body at every keyed frame (vertices inside and
    crossing faces), the clips against the rules the extras give (the idle clip is the stream formula; the point
    clip ends on its goal), and for a looping clip every frame's pose, for the seam check."""

    def check(clip, t):
        m = tc.measure()
        s = stats.setdefault(clip, {"frames": 0, "inside_max": 0, "deepest_m": None, "pairs_max": 0, "parts": set(),
                                    "tri_min": 1.0, "formula_err_deg": 0.0, "poses": []})
        s["frames"] += 1
        if m["inside"] > s["inside_max"]:
            s["inside_max"], s["inside_at_s"] = m["inside"], round(t, 3)
        if m["deepest"] is not None:
            s["deepest_m"] = m["deepest"] if s["deepest_m"] is None else min(s["deepest_m"], m["deepest"])
        if m["pairs"] > s["pairs_max"]:
            s["pairs_max"], s["pairs_at_s"] = m["pairs"], round(t, 3)
        s["parts"] |= m["parts"]
        if m["tri"] < s["tri_min"]:
            s["tri_min"], s["tri_min_at_s"] = m["tri"], round(t, 3)
        if clip == "idle":
            err = max(ang_deg(a, b) for a, b in zip(tc.joint_dirs(), tail_dirs_stream(tl, t)))
            s["formula_err_deg"] = max(s["formula_err_deg"], err)
        if clip == "point" and abs(t - CLIPS["point"]["seconds"]) < 1e-6:
            s["tip_err_deg"] = ang_deg(tc.tip_dir(), POINT_GOAL)
        if CLIPS[clip]["loop"]:
            s["poses"].append({"tail": tc.positions(),
                               "movers": [(np.array(ob.location[:]), ob.rotation_quaternion.copy()) for ob in movers],
                               "joints": [rig.pose.bones[nm].rotation_quaternion.copy() for nm in JOINT_NAMES]})

    return check


def seam_report(poses):
    """For a looping clip's frames (first to last, the last at the clip's length): the jump from the last frame back
    to the first, against the largest step between neighbouring frames inside the clip: the tail's vertices (m), the
    movers' places (m) and turns (deg), the joints' turns (deg)."""
    def qang(qa, qb):
        return math.degrees(2 * math.acos(min(1.0, abs(qa.normalized().dot(qb.normalized())))))

    def diff(a, b):
        tail = float(np.linalg.norm(a["tail"] - b["tail"], axis=1).max())
        loc = max(float(np.linalg.norm(la - lb)) for (la, _), (lb, _) in zip(a["movers"], b["movers"]))
        rot = max(qang(qa, qb) for (_, qa), (_, qb) in zip(a["movers"], b["movers"]))
        jr = max(qang(qa, qb) for qa, qb in zip(a["joints"], b["joints"]))
        return np.array((tail, loc, rot, jr))
    steps = np.array([diff(poses[i], poses[i + 1]) for i in range(len(poses) - 1)])
    return diff(poses[-1], poses[0]), steps.max(0)


def report_clip_checks(stats):
    out = {}
    for clip, s in stats.items():
        line = (f"check clip {clip}: {s['frames']} frames, tail vertices inside the body at most {s['inside_max']}, "
                f"tail and body triangles crossing at most {s['pairs_max']}, smallest triangle "
                f"{s['tri_min'] * 100:.1f}% of its rest area"
                + (f", idle against the stream formula {s['formula_err_deg']:.3f} deg" if clip == "idle" else "")
                + (f", tip {s['tip_err_deg']:.3f} deg off the goal at the end" if "tip_err_deg" in s else ""))
        o = {k: v for k, v in s.items() if k not in ("poses", "parts")}
        o["parts_crossed"] = sorted(s["parts"])
        if s["poses"]:
            seam, step = seam_report(s["poses"])
            names = ("tail vertices (mm)", "body, eyeballs and lids moved (mm)", "body, eyeballs and lids turned (deg)",
                     "tail joints turned (deg)")
            scale = (1000, 1000, 1, 1)
            line += "; loop seam (last frame back to the first) against the largest step inside: " + ", ".join(
                f"{n} {a * k:.3f} / {b * k:.3f}" for n, a, b, k in zip(names, seam, step, scale))
            o["seam"] = {n: [round(float(a * k), 4), round(float(b * k), 4)] for n, a, b, k in zip(names, seam, step, scale)}
            if np.any(seam > step + 1e-9):
                problem(f"clip {clip}: its loop seam jumps more than its largest step ({seam.round(5).tolist()} against "
                        f"{step.round(5).tolist()})")
        log(line)
        if s["inside_max"] or s["pairs_max"]:
            problem(f"clip {clip}: the tail goes into the body ({s['inside_max']} vertices inside at "
                    f"{s.get('inside_at_s', '-')} s, {s['pairs_max']} crossing triangle pairs at {s.get('pairs_at_s', '-')} "
                    f"s; parts {sorted(s['parts'])})")
        if s["tri_min"] < TAIL_TRI_MIN:
            problem(f"clip {clip}: a tail triangle shrinks to {s['tri_min'] * 100:.1f}% of its rest area at "
                    f"{s['tri_min_at_s']} s")
        if s["formula_err_deg"] > 0.5:
            problem(f"clip idle differs from the stream formula by {s['formula_err_deg']:.2f} deg")
        if s.get("tip_err_deg", 0.0) > 0.5:
            problem(f"clip point ends {s['tip_err_deg']:.2f} deg off its goal")
        out[clip] = o
    return out


def sphere_dirs(n):
    """n directions spread evenly over the sphere (a Fibonacci lattice)."""
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    r = np.sqrt(1 - z * z)
    a = i * math.pi * (3 - math.sqrt(5))
    return np.c_[r * np.cos(a), r * np.sin(a), z]


def overshoot_peak():
    a, b, c = POINT_OVERSHOOT
    ts = np.linspace(0, 1.5, 30001)
    return float((a * np.exp(-b * ts) * np.sin(c * ts)).max())


def zone_frame(tl):
    """Straight against rest_direction (the side zone's middle) and two directions square to it."""
    anti = -unit(tl["d"])
    u1 = unit(np.cross(anti, (0, 0, 1.0)))
    return anti, u1, np.cross(anti, u1)


def sweep_goals(tl, n_dirs, ring_az):
    """The goals (and air directions) the sweep tries, each with the side the rules keep: (goal, side, set). 'sweep':
    n_dirs over the sphere, no side; 'zone': rings ZONE_RINGS round straight against rest_direction, each goal with
    no side (the default, +X), the side it lies toward and the far side (and at the middle every side); 'out': rings
    OUT_RINGS just outside the zone."""
    anti, u1, u2 = zone_frame(tl)
    out = [(g, None, "sweep") for g in sphere_dirs(n_dirs)]
    for th in ZONE_RINGS + OUT_RINGS:
        for k in range(ring_az):
            ph = 2 * math.pi * k / ring_az
            u = math.cos(ph) * u1 + math.sin(ph) * u2
            g = math.cos(math.radians(th)) * anti + math.sin(math.radians(th)) * u
            if th >= SIDE_ZONE_DEG:
                out.append((g, None, "out"))
            elif th == 0.0:
                out += [(g, u, "zone")] + ([(g, None, "zone")] if k == 0 else [])
            else:
                out += [(g, None, "zone"), (g, u, "zone"), (g, -u, "zone")]
    return out


def sweep_checks(rig, tl, tc, quick=False):
    """Every goal and every air direction the sweep tries (sweep_goals), through the point rule (plain, and at the
    overshoot's peak) and the stream rule over whole periods (the idle stream over 2 / wave_hz s, the happy wiggle's
    swish over its 0.8 s, 16 moments each): tail vertices inside the body, tail and body triangles crossing, the
    smallest triangle, and for plain pointing how far the tail's straight part is off the goal. Any crossing fails
    the build, except the swish's inside the side zone, which is reported for the lead (what the tail does there
    is a behaviour choice)."""
    n_dirs, ring_az, n_t = (120, 8, 8) if quick else (240, RING_AZ, 16)
    peak = overshoot_peak()
    goals = sweep_goals(tl, n_dirs, ring_az)
    t_stream = [2.0 / STREAM_HZ * i / n_t for i in range(n_t)]
    t_swish = [0.8 * i / n_t for i in range(n_t)]
    anti = zone_frame(tl)[0]
    res = {}

    def pose(dirs):
        for nm in JOINT_NAMES:
            rig.pose.bones[nm].rotation_mode = "QUATERNION"
            rig.pose.bones[nm].rotation_quaternion = Quaternion()
        pose_chain(rig, dirs)

    t0 = time.time()
    for g, side, gset in goals:
        zone = ang_deg(g, anti) < SIDE_ZONE_DEG
        where = "in the side zone" if zone else "outside the side zone"
        cases = [("point", 0.0, tail_dirs_path(tl, g, side)), ("point", peak, tail_dirs_path(tl, g, side, over=peak))]
        cases += [("stream", t, tail_dirs_stream(tl, t, wind=g, side=side)) for t in t_stream]
        cases += [("swish", t, tail_dirs_stream(tl, t, amp=2.0, freq=2.5, wind=g, side=side)) for t in t_swish]
        for rule, tv, dirs in cases:
            pose(dirs)
            m = tc.measure()
            key = f"{rule} {where}"
            r = res.setdefault(key, {"poses": 0, "poses_hit": 0, "inside_max": 0, "pairs_max": 0, "parts": set(),
                                     "tri_min": 1.0, "worst": None, "tip_err_max_deg": 0.0})
            r["poses"] += 1
            hit = m["inside"] or m["pairs"]
            if hit:
                r["poses_hit"] += 1
                r["parts"] |= m["parts"]
                if (m["pairs"], m["inside"]) > (r["pairs_max"], r["inside_max"]):
                    r["worst"] = {"goal": np.round(to_gltf(g), 4).tolist(), "off_deg": round(ang_deg(g, anti), 2),
                                  "side": None if side is None else np.round(to_gltf(side), 3).tolist(),
                                  ("overshoot" if rule == "point" else "t_s"): round(float(tv), 3),
                                  "inside": m["inside"], "pairs": m["pairs"]}
                r["inside_max"] = max(r["inside_max"], m["inside"])
                r["pairs_max"] = max(r["pairs_max"], m["pairs"])
            r["tri_min"] = min(r["tri_min"], m["tri"])
            if rule == "point" and tv == 0.0:
                r["tip_err_max_deg"] = max(r["tip_err_max_deg"], ang_deg(tc.tip_dir(), g))
    for nm in JOINT_NAMES:
        rig.pose.bones[nm].rotation_quaternion = Quaternion()
    n_zone = sum(1 for g, _, _ in goals if ang_deg(g, anti) < SIDE_ZONE_DEG)
    log(f"sweep: {len(goals)} goals and air directions ({n_dirs} over the sphere; {n_zone} in the side zone at "
        f"{', '.join(str(x) for x in ZONE_RINGS)} deg from straight against rest_direction with the default side, "
        f"the side toward the goal and the far side, and {len(goals) - n_dirs - n_zone} just outside it at "
        f"{', '.join(str(x) for x in OUT_RINGS)} deg; {ring_az} round each ring), each through the point rule "
        f"(plain and at the overshoot's peak, {peak:.4f}) and the stream and the swish over a whole period "
        f"({n_t} moments of {2.0 / STREAM_HZ:.1f} s and of 0.8 s): {time.time() - t0:.0f} s")
    for key, r in sorted(res.items()):
        r["parts"] = sorted(r["parts"])
        r["tri_min"] = round(r["tri_min"], 4)
        r["tip_err_max_deg"] = round(r["tip_err_max_deg"], 4)
        log(f"sweep {key}: {r['poses']} poses, the tail goes into the body in {r['poses_hit']} (at most "
            f"{r['inside_max']} vertices inside, {r['pairs_max']} crossing triangle pairs; parts {r['parts']}; worst "
            f"{r['worst']}), smallest triangle {r['tri_min'] * 100:.1f}%"
            + (f", tip at most {r['tip_err_max_deg']:.3f} deg off the goal" if key.startswith("point") else ""))
        if r["poses_hit"] and not key == "swish in the side zone":
            problem(f"sweep {key}: the tail goes into the body in {r['poses_hit']} of {r['poses']} poses")
        if r["tri_min"] < TAIL_TRI_MIN:
            problem(f"sweep {key}: a tail triangle shrinks to {r['tri_min'] * 100:.1f}% of its rest area")
        if key.startswith("point") and r["tip_err_max_deg"] > 0.5:
            problem(f"sweep {key}: the tail points up to {r['tip_err_max_deg']:.2f} deg off its goal")
    sw = res.get("swish in the side zone")
    if sw and sw["poses_hit"]:
        log(f"warning (for the lead): in the side zone the swish puts the tail into the body in {sw['poses_hit']} of "
            f"{sw['poses']} poses (parts {sw['parts']}): what the tail does there is a behaviour choice")
    res["settings"] = {"directions": n_dirs, "zone_rings_deg": list(ZONE_RINGS), "out_rings_deg": list(OUT_RINGS),
                       "round_each_ring": ring_az, "moments_per_period": n_t, "stream_period_s": 2.0 / STREAM_HZ,
                       "swish_period_s": 0.8, "overshoot_peak": round(peak, 4), "quick": quick}
    return res


def zone_snaps(tl, ring_az=RING_AZ):
    """How far the tail jumps in one frame when the side the rules keep changes on leaving a zone: the path rule's
    side zone (goal just inside on the far side, turning the long way, against just outside, the shortest arc) and
    the wave's zone round straight up and down (air just inside, keeping the side it came in with, against just
    outside on the far side). The largest move of any joint's end, and of tail.08's (m)."""
    anti, u1, u2 = zone_frame(tl)
    eps = 0.01
    worst_p, worst_p8 = 0.0, 0.0
    for k in range(ring_az):
        ph = 2 * math.pi * k / ring_az
        u = math.cos(ph) * u1 + math.sin(ph) * u2
        g_in = math.cos(math.radians(SIDE_ZONE_DEG - eps)) * anti + math.sin(math.radians(SIDE_ZONE_DEG - eps)) * u
        g_out = math.cos(math.radians(SIDE_ZONE_DEG + eps)) * anti + math.sin(math.radians(SIDE_ZONE_DEG + eps)) * u
        a = chain_points(tl, tail_dirs_path(tl, g_in, -u))
        b = chain_points(tl, tail_dirs_path(tl, g_out))
        dd = np.linalg.norm(a - b, axis=1)
        worst_p, worst_p8 = max(worst_p, float(dd.max())), max(worst_p8, float(dd[POINT_BEND_JOINTS]))
    worst_w = 0.0
    for up in (np.array((0, 0, 1.0)), np.array((0, 0, -1.0))):
        for k in range(ring_az):
            ph = 2 * math.pi * k / ring_az
            h = np.array((math.cos(ph), math.sin(ph), 0.0))
            w_in = math.cos(math.radians(SIDE_ZONE_DEG - eps)) * up + math.sin(math.radians(SIDE_ZONE_DEG - eps)) * h
            w_out = math.cos(math.radians(SIDE_ZONE_DEG + eps)) * up + math.sin(math.radians(SIDE_ZONE_DEG + eps)) * h
            w_came = math.cos(math.radians(SIDE_ZONE_DEG + eps)) * up - math.sin(math.radians(SIDE_ZONE_DEG + eps)) * h
            kept = unit(np.cross(w_came, (0, 0, 1.0)))
            for t in np.linspace(0, 2.0 / STREAM_HZ, 16, endpoint=False):
                a = chain_points(tl, tail_dirs_stream(tl, float(t), wind=w_in, wave_side=kept))
                b = chain_points(tl, tail_dirs_stream(tl, float(t), wind=w_out))
                worst_w = max(worst_w, float(np.linalg.norm(a - b, axis=1).max()))
    log(f"zone snaps: leaving the side zone on the far side, the tail jumps up to {worst_p * 100:.1f} cm in one frame "
        f"(tail.08's end {worst_p8 * 100:.1f} cm); air leaving the zone round straight up or down on the far side, up "
        f"to {worst_w * 100:.1f} cm. The rules switch side in one frame: blending is the lead's call")
    return {"side_zone_jump_m": round(worst_p, 4), "side_zone_jump_tail08_m": round(worst_p8, 4),
            "wave_zone_jump_m": round(worst_w, 4)}


VIS_DIRS = (96, 40)          # the visibility test looks from this many directions (full build, quick) ...
VIS_STEP = (0.0008, 0.0016)  # ... with parallel rays this far apart (m)
VIS_TWIN_OFFSET = 0.00005    # a face met first from behind gets a twin facing the other way, this far off it
VIS_MAX = (0.0002, 0.00002)  # after the fix, the share of rays that may still meet a face from behind, and pass through


def visibility_check(objs, quick=False, variant=0):
    """The head as an engine draws it, back faces culled: parallel rays from VIS_DIRS directions spread over the
    sphere (above, below and every side), VIS_STEP apart, over the whole head (the tail, which swings away, and the
    see-through glass are left out). For each part: how many rays meet it first, how many of those meet one of its
    faces from behind (an engine culls that face, so the ray sees whatever lies behind it), on how many faces, and how
    many rays then pass right through the head with nothing facing them (see-through). variant 1 and 2: other
    directions (7 and 13 more, so none repeats) and the rays shifted half and a quarter of a step, to check a fix on
    rays it was not made from. Returns
    {"parts": {name: {...}}, "faces": {(name, face): [from behind, from the front]} for the faces met from behind,
    "rays": rays that met the head, "see_through": n, "settings": {...}}."""
    t0 = time.time()
    bpy.context.view_layer.update()
    verts, polys, owner, fidx = [], [], [], []
    for ob in objs:
        mw = ob.matrix_world
        base = len(verts)
        verts += [mw @ v.co for v in ob.data.vertices]
        for p in ob.data.polygons:
            polys.append([base + i for i in p.vertices])
            owner.append(ob.name)
            fidx.append(p.index)
    bvh = BVHTree.FromPolygons(verts, polys)
    P = np.array([v[:] for v in verts])
    ctr = (P.max(0) + P.min(0)) / 2
    R = float(np.linalg.norm(P - ctr, axis=1).max()) + 0.002
    n_dirs, step = (VIS_DIRS[1], VIS_STEP[1]) if quick else (VIS_DIRS[0], VIS_STEP[0])
    n_dirs += (0, 7, 13)[variant]
    g = np.arange(-R, R + 1e-9, step) + (0.0, step / 2, step / 4)[variant]
    GX, GY = np.meshgrid(g, g)
    inside = GX ** 2 + GY ** 2 <= R * R
    GX, GY = GX[inside], GY[inside]
    st = {ob.name: {"rays_first": 0, "back_first": 0, "faces": set(), "see_through": 0, "at": []} for ob in objs}
    front, back = {}, {}
    rays = see = 0
    for dvec in sphere_dirs(n_dirs):
        dv = Vector(dvec)                                   # the way the rays travel
        u = unit(np.cross(dvec, (0, 0, 1.0)) if abs(dvec[2]) < 0.9 else np.cross(dvec, (1.0, 0, 0)))
        w = np.cross(dvec, u)
        O = ctr - dvec * (R + 0.01) + np.outer(GX, u) + np.outer(GY, w)
        for o in O:
            loc, nrm, idx, _ = bvh.ray_cast(Vector(o), dv, 2 * R + 0.02)
            if loc is None:
                continue
            rays += 1
            key = (owner[idx], fidx[idx])
            s = st[key[0]]
            s["rays_first"] += 1
            if nrm.dot(dv) <= 0.0:                          # a face turned toward the ray: drawn
                front[key] = front.get(key, 0) + 1
                continue
            back[key] = back.get(key, 0) + 1
            s["back_first"] += 1
            s["faces"].add(key[1])
            if len(s["at"]) < 400:
                s["at"].append(loc[:])
            p, through = loc, True
            for _ in range(16):                             # culled: on past faces turned away, to the next one
                hit = bvh.ray_cast(p + dv * 1e-6, dv, 2 * R + 0.02)
                if hit[0] is None:
                    break
                if hit[1].dot(dv) <= 0.0:
                    through = False
                    break
                p = hit[0]
            if through:
                see += 1
                s["see_through"] += 1
    out = {}
    for nm, s in st.items():
        at = np.array(s["at"]) if s["at"] else None
        out[nm] = {"rays_first": s["rays_first"], "back_first": s["back_first"],
                   "share_pct": round(100.0 * s["back_first"] / max(s["rays_first"], 1), 3),
                   "faces": len(s["faces"]), "see_through": s["see_through"],
                   "where_mm": None if at is None else np.round(np.median(at, 0) * 1000, 1).tolist()}
    n_back = sum(o["back_first"] for o in out.values())
    log(f"visibility ({n_dirs} directions, rays {step * 1000:.1f} mm apart"
        f"{('', ', shifted half a step', ', shifted a quarter step')[variant]}; back faces culled as an engine draws; "
        f"the tail and glass left out): {rays} rays meet the head, {n_back} meet a face from behind first, {see} pass "
        f"right through it"
        + "".join(f"; {nm} {o['back_first']} of {o['rays_first']} on {o['faces']} faces near {o['where_mm']} mm"
                  + (f" ({o['see_through']} through)" if o["see_through"] else "")
                  for nm, o in out.items() if o["back_first"])
        + f": {time.time() - t0:.0f} s")
    return {"parts": out, "rays": rays, "back_first": n_back, "see_through": see,
            "faces": {k: [nb, front.get(k, 0)] for k, nb in back.items()},
            "settings": {"directions": n_dirs, "ray_step_m": step, "shift_steps": (0, 0.5, 0.25)[variant],
                         "quick": quick}}


def cull_fix(objs, vis):
    """Mend the faces visibility_check found met first from behind (an engine culls them, so the ray sees through or
    sees what lies behind): each gets a twin facing the other way, VIS_TWIN_OFFSET off it toward the side it faces,
    shaded flat, so it is drawn from both sides (the face itself stays, for the rays that meet it from the front).
    Every other corner keeps its shading normal. Returns {name: faces twinned}."""
    by = {}
    for (nm, fi) in vis["faces"]:
        by.setdefault(nm, set()).add(fi)
    out = {}
    for ob in objs:
        todo = by.get(ob.name)
        if not todo:
            continue
        me = ob.data
        cn = np.zeros(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        n_loop = len(me.loops)
        lv0 = np.zeros(n_loop, int)
        me.loops.foreach_get("vertex_index", lv0)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        res = bmesh.ops.duplicate(bm, geom=[bm.faces[i] for i in sorted(todo)])
        twins = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]
        bmesh.ops.reverse_faces(bm, faces=twins)
        bm.normal_update()
        for v in [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]:
            nrm = sum((f.normal for f in v.link_faces), Vector())
            if nrm.length > 1e-12:
                v.co += nrm.normalized() * VIS_TWIN_OFFSET
        bm.to_mesh(me)
        bm.free()
        # the twins come after every face the mesh had, and the faces it had keep their corners in order
        lv1 = np.zeros(len(me.loops), int)
        me.loops.foreach_get("vertex_index", lv1)
        assert np.array_equal(lv0, lv1[:n_loop]), "the mesh's corners moved"
        new_cn = [tuple(c) for c in cn]
        for p in me.polygons:
            if p.loop_start >= n_loop:
                new_cn += [p.normal[:]] * p.loop_total
        assert len(new_cn) == len(me.loops), (len(new_cn), len(me.loops))
        me.normals_split_custom_set(new_cn)
        out[ob.name] = len(twins)
    log("faces met first from behind, mended with a twin facing the other way: "
        + (", ".join(f"{nm} {k}" for nm, k in out.items()) or "none"))
    return out


# =========================================================================================================
# 10. Export, extras, validation
# =========================================================================================================

def read_glb(path):
    data = Path(path).read_bytes()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and ver == 2
    off = 12
    chunks = []
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunks.append((ctype, data[off + 8: off + 8 + clen]))
        off += 8 + clen
    js = json.loads(chunks[0][1].decode("utf-8"))
    binc = chunks[1][1] if len(chunks) > 1 else b""
    return js, binc


def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    bb = binc + b"\0" * ((4 - len(binc) % 4) % 4)
    total = 12 + 8 + len(jb) + (8 + len(bb) if bb else 0)
    out = struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(jb), 0x4E4F534A) + jb
    if bb:
        out += struct.pack("<II", len(bb), 0x004E4942) + bb
    Path(path).write_bytes(out)


def to_gltf(v):
    """Blender game-space vector to glTF axes (x, z, -y)."""
    return [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]


COMPONENT_DTYPE = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
TYPE_SIZE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor_view(js, binc, ai):
    """(array, byte offset, row stride in bytes) of a float accessor in the GLB's binary chunk."""
    acc = js["accessors"][ai]
    bv = js["bufferViews"][acc["bufferView"]]
    n, k = acc["count"], TYPE_SIZE[acc["type"]]
    dt = np.dtype(COMPONENT_DTYPE[acc["componentType"]])
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", k * dt.itemsize)
    arr = np.array([np.frombuffer(binc, dt, k, off + i * stride) for i in range(n)])
    return arr, off, stride


def fix_tangents(js, binc):
    """Where Blender wrote a zero-length tangent (a corner whose UVs have no area), write a unit tangent square to the
    normal instead, so the file validates; the normal map has nothing to say at such a corner anyway."""
    out = bytearray(binc)
    fixed = 0
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            at = prim["attributes"]
            if "TANGENT" not in at or "NORMAL" not in at:
                continue
            tan, off, stride = accessor_view(js, binc, at["TANGENT"])
            nrm, _, _ = accessor_view(js, binc, at["NORMAL"])
            bad = np.nonzero(np.linalg.norm(tan[:, :3], axis=1) < 0.5)[0]
            for i in bad:
                nv = nrm[i] / max(np.linalg.norm(nrm[i]), 1e-9)
                t = np.cross(nv, (0.0, 1.0, 0.0) if abs(nv[1]) < 0.9 else (1.0, 0.0, 0.0))
                t = t / np.linalg.norm(t)
                out[off + i * stride: off + i * stride + 16] = np.array((*t, 1.0), np.float32).tobytes()
                fixed += 1
    if fixed:
        log(f"wrote a unit tangent at {fixed} corners where Blender left a zero one")
    return bytes(out), fixed


def skinned_to_root(js):
    """glTF ignores the transforms above a skinned mesh (its joints place it), and the validator warns when one sits
    under other nodes, so the tail's mesh node moves to the scene's top level. It still goes wherever 'tassel' goes,
    because its joints are under 'tassel'."""
    moved = []
    for i, n in enumerate(js["nodes"]):
        if "skin" in n and "mesh" in n:
            for par in js["nodes"]:
                if i in par.get("children", []):
                    par["children"].remove(i)
                    if not par["children"]:
                        par.pop("children")
            for sc in js["scenes"]:
                if i not in sc["nodes"]:
                    sc["nodes"].append(i)
            for k in ("translation", "rotation", "scale", "matrix"):
                n.pop(k, None)
            moved.append(n.get("name"))
    return moved


def export(path, extras_fn):
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or o.name in ("bake_src", "tripo"):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.scene.frame_set(0)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=False, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=True, export_materials="EXPORT",
        export_image_format="AUTO", export_cameras=False, export_lights=False, export_extras=False,
        export_skins=True, export_influence_nb=4, export_all_influences=False, export_def_bones=False,
        export_leaf_bone=False, export_rest_position_armature=True, export_animations=True,
        export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
        export_anim_slide_to_zero=True, export_optimize_animation_size=False, export_reset_pose_bones=True,
        export_current_frame=False, export_morph=False, export_draco_mesh_compression_enable=False,
        export_meshopt_compression_enable=False, export_unused_images=False, export_vertex_color="NONE")
    js, binc = read_glb(path)
    binc, _ = fix_tangents(js, binc)
    moved = skinned_to_root(js)
    log(f"skinned mesh nodes moved to the scene's top level: {moved}")
    extras_fn(js)
    write_glb(path, js, binc)
    return js


def gltf_validate(path):
    """gltf-transform validate (the Khronos validator). Clean = no errors and no warnings."""
    import csv
    import io
    env = dict(os.environ)
    env["PATH"] = GLTF_TRANSFORM_PATH + ":" + env.get("PATH", "")
    try:
        r = subprocess.run(["gltf-transform", "validate", str(path), "--format", "csv"], capture_output=True,
                           text=True, env=env, timeout=300)
    except Exception as ex:
        problem(f"gltf-transform validate could not run: {ex}")
        return None
    rows = [row for row in csv.DictReader(io.StringIO(r.stdout)) if row.get("code")]
    counts = {name: sum(1 for row in rows if row.get("severity") == str(i))
              for i, name in enumerate(("errors", "warnings", "infos", "hints"))}
    log(f"gltf-transform validate: {counts}" + "".join(
        f"\n   {row['severity']} {row['code']} {row['message']} {row['pointer']}" for row in rows))
    return {"counts": counts, "rows": rows, "clean": counts["errors"] == 0 and counts["warnings"] == 0}


# =========================================================================================================
# main build
# =========================================================================================================

TAIL_BOUNDS_NOTE = ("the tail is skinned and its joints swing it up to 0.5 m from where it was exported, so a bounding "
                    "volume computed once goes stale: in three.js set frustumCulled = false on the tail mesh (one "
                    "mesh) or recompute its bounding sphere after posing each frame; in Unity use the root bone and "
                    "Update When Offscreen; in Babylon call refreshBoundingInfo after posing")
ENGINE_NAMES_NOTE = ("the parts and joints are named with dots (eye.L.ball, eyelid.L, tail.rig, tail.01). three.js "
                     "(GLTFLoader, checked in r186) strips the dots from node and bone names (eyeLball, eyelidL, "
                     "tailrig, tail01) and keeps each original in object.userData.name, so find them by "
                     "userData.name, not getObjectByName or getBoneByName. Godot 4.7 turns the dots in node names "
                     "into underscores (eye_L_ball, eyelid_L, tail_rig), while the Skeleton3D's bones keep theirs "
                     "(find_bone(\"tail.01\")), so the same file needs both spellings there. Unity, Babylon and "
                     "PlayCanvas were not checked. Switching to names without dots everywhere at once is the lead's "
                     "call")


def build(args, out, work):
    t_start = time.time()

    def stop(stage):
        if args.stop_after == stage:
            bpy.ops.wm.save_as_mainfile(filepath=str(work / f"stage_{stage}.blend"))
            log(f"stopped after {stage}; saved {work / f'stage_{stage}.blend'}")
            sys.exit(0)

    reset()
    low = import_glb(LOW)[0]
    cls = texture_classes(low)
    seg = import_glb(SEG)
    label = segment_labels(low, seg)
    for o in seg:
        bpy.data.objects.remove(o, do_unlink=True)
    m = measure(low, label, cls)
    low.data.transform(m["M"])
    socks = eye_sockets(m)
    port_c, port_n, port_r = part_plane(low, label, SEG_PORT_CENTRE)
    log(f"back port centre {np.round(port_c, 4).tolist()} (r {port_r * 1000:.1f} mm), axis {np.round(port_n, 3).tolist()}")
    if not (port_c[1] > 0.035 and abs(port_c[0]) < 0.02):
        problem("the back port is not where it should be")
    stub_c = weighted_centroid(*[a[label == SEG_STUB_BASE] for a in face_arrays(low)[:2]])
    if not (stub_c[0] < -0.03 and stub_c[1] > 0.005):
        problem("the side stub is not where it should be")
    nut_c = weighted_centroid(*[a[label == SEG_NUT[0]] for a in face_arrays(low)[:2]])
    loose_c = weighted_centroid(*[a[label == SEG_LOOSE_END[0]] for a in face_arrays(low)[:2]])
    if not (nut_c[0] < -0.02 and nut_c[1] > 0.03 and loose_c[0] > 0.02 and loose_c[1] > 0.02):
        problem("the side nut or the knot's loose end is not where it should be")
    cent, area, _ = face_arrays(low)
    comp = components(low)
    group = face_groups(label, cls, area, cent, comp, socks)
    # the knob-cap axis (vertical: measure() set up along it), through the middle of Tripo's cap dome; Tripo's bottom
    # knob is dropped here and its top cap below, both remade as lathes about this axis
    cap_axis = weighted_centroid(cent[label == 10], area[label == 10])[:2]
    knob_xy = weighted_centroid(cent[label == SEG_KNOB], area[label == SEG_KNOB])[:2]
    log(f"knob-cap axis through {np.round(cap_axis * 1000, 2).tolist()} mm (the cap dome's middle; the knob's is "
        f"{np.linalg.norm(knob_xy - cap_axis) * 1000:.2f} mm from it)")
    if np.linalg.norm(knob_xy - cap_axis) > 0.002:
        problem("the bottom knob is not under the top cap")
    group[label == SEG_KNOB] = G_DROP
    flatten_eyes(low, group, cls, label, socks)
    mouth_measure(low, label, cls, socks)     # Tripo's faces still line up with label and cls here
    press_mouth_surround(low, group)
    group_layer(low, group)
    for side in ("L", "R"):
        cut_disc(low, socks[side], EYE["hole"], (G_BEAD, G_EYE))
    group = group_layer(low)
    group[group == G_EYE] = G_BEAD     # what is left of Tripo's eye rings is face plate now
    group_layer(low, group)
    eye_e = [EyeBuild(socks[s_]).E for s_ in ("L", "R")]
    eye_keep = max(EyeBuild(socks["L"]).rc, EyeBuild(socks["L"]).rb) + MOUTH_EYE_CLEAR
    cut_mouth(low, eye_e, eye_keep)
    group = group_layer(low)
    fc_now = face_arrays(low)[0]
    r_now = np.linalg.norm(fc_now, axis=1)
    stair_d = lonlat_dir(STAIR[0], STAIR[1])
    stair = ((group == G_BEAD) & (r_now < STAIR[3]) &
             ((fc_now / np.maximum(r_now, 1e-9)[:, None]) @ stair_d > math.cos(math.radians(STAIR[2]))))
    group[stair] = G_DROP
    log(f"the stair of brass ledges under the face: {int(stair.sum())} faces dropped")
    if not 10 <= stair.sum() <= 60:
        problem(f"the stair under the face should be 10 to 60 of Tripo's faces, found {int(stair.sum())}")
    log(f"Tripo's top cap ({int((group == G_CAP).sum())} faces) dropped: remade as a lathe")
    group[group == G_CAP] = G_DROP
    src, parts = tripo_parts(low, group)
    bpy.data.objects.remove(low, do_unlink=True)
    tuck_flakes(parts)

    # bead faces for rays (from the decimated parts, bead material only)
    bm = bmesh.new()
    bm.from_mesh(parts.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != 0], context="FACES")
    bead_bvh = BVHTree.FromBMesh(bm)
    bm.free()

    eyes = {s: build_eye_parts(s, socks[s]) for s in ("L", "R")}
    # the point clip's text (CLIPS) gives where the eyes end up looking: check it against the eyes as built
    out_deg = math.degrees(math.atan2(abs(eyes["L"]["build"].z[0]), -eyes["L"]["build"].z[1]))
    yaw_pt = 0.6 * EYE["look_deg"]
    g_l, g_r = out_deg - EYE["rest_turn_deg"] + yaw_pt, out_deg - EYE["rest_turn_deg"] - yaw_pt
    log(f"point clip: the eyeballs turn {yaw_pt:.1f} deg toward Tassel's left, so eye.L ends {g_l:.1f} deg left of "
        f"straight ahead and eye.R {g_r:.1f} deg right (the sockets face {out_deg:.1f} deg out)")
    if abs(yaw_pt - 7.8) > 0.05 or abs(g_l - 18.6) > 0.2 or abs(g_r - 3.0) > 0.2:
        problem("the point clip's text (CLIPS) gives the eyes' glance wrongly")
    catch = catchlights(eyes)
    plug, plug_base, holes, vfill = patch_holes(parts, (("stub", stub_c, 0.03), ("nut", nut_c, 0.02),
                                                        ("loose end", loose_c, 0.03), ("stair", stair_d * 0.049, 0.008)))
    log(f"holes the dropped parts left, patched: {len(holes)} (Tripo's own pinholes, 2 to 7 points, stay)")
    if sorted(holes) != sorted(("stub", "nut", "loose end", "stair")) or vfill is None:
        problem(f"expected four holes (the stub, its nut, the loose end and the stair), found {holes}")
    wraps = build_wraps(bvh_from([(parts, (0, 1, 3)), plug]))
    st = build_stem(port_c, port_n, bead_bvh)
    tail, s_of, tl = build_tail(st)
    stop("parts")

    unwrap_tripo(parts)
    stop("atlas")

    maps = bake(parts, src, args.quick)
    col, mr, nrm, emis, paint_info = paint(maps, catch, vfill)
    img_col = save_png("tassel_color", col, work / "tassel_color.png", "sRGB", True)
    img_mr = save_png("tassel_mr", mr, work / "tassel_mr.png", "Non-Color", False)
    img_n = save_png("tassel_normal", nrm, work / "tassel_normal.png", "Non-Color", False)
    img_e = save_png("tassel_glow", emis, work / "tassel_glow.png", "sRGB", False)
    bpy.data.objects.remove(src, do_unlink=True)
    stop("bake")

    mat_body = make_material("tassel_body", img_col, img_mr, img_n, "body")
    mat_thread = make_material("tassel_thread", img_col, img_mr, img_n, "thread", img_e)
    mat_glass = make_material("tassel_glass", img_col, img_mr, img_n, "glass")

    # separate the Tripo parts by material: bead, cap, knot
    bpy.context.view_layer.objects.active = parts
    for o in bpy.context.scene.objects:
        o.select_set(o == parts)
    with bpy.context.temp_override(object=parts, active_object=parts, selected_objects=[parts]):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="MATERIAL")
        bpy.ops.object.mode_set(mode="OBJECT")
    named = {}
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith("part_"):
            g = o.data.materials[0].name[5:].split(".")[0]
            o.name = o.data.name = g
            named[g] = o
    assert set(named) == {"bead", "knot", "mouth"}, named.keys()
    bead, knot, mouth = named["bead"], named["knot"], named["mouth"]
    for o, mt in ((bead, mat_body), (knot, mat_thread), (mouth, mat_body)):
        o.data.materials.clear()
        o.data.materials.append(mt)
    # the turned brass: the top cap (its own node) and the bottom knob (part of the bead), lathes about the knob-cap
    # axis with Tripo's profiles; and the filler in the V under the face, joined to the bead with the bead's own
    # shading along its edge
    cap = build_axis_lathe("cap", CAP_PROFILE, cap_axis, CAP_SEGS, up_first=True)
    knob = build_axis_lathe("knob", KNOB_PROFILE, cap_axis, KNOB_SEGS, up_first=False)
    for o in (cap, knob, vfill["ob"]):
        o.data.materials.append(mat_body)
    join_into(bead, knob)
    match_edge_normals(vfill["ob"], bead, (knot,))
    join_into(bead, vfill["ob"])
    for s in ("L", "R"):
        for k, mt in (("rim", mat_body), ("glass", mat_glass), ("ball", mat_body), ("lid", mat_body)):
            eyes[s][k].data.materials.append(mt)
    st["stem"].data.materials.append(mat_body)
    if plug is not None:
        plug.data.materials.append(mat_body)
    tail.data.materials.append(mat_thread)
    if wraps is not None:      # the wraps are thread: they become part of the knot
        wraps.data.materials.append(mat_thread)
        join_into(knot, wraps)
    clear_rims(knot, eyes)

    # hierarchy: tassel (root, the bead's centre) > body (moved by the clips) > parts
    root = empty("tassel")
    body = empty("body", root)
    # the cap's pivot: on its axis, level with the collar's lower rim where it meets the knot (CAP_PROFILE[-3])
    cap_foot = np.array((float(cap_axis[0]), float(cap_axis[1]), CAP_PROFILE[-3][1] / 1000.0))
    set_origin(cap, cap_foot)
    # stem: its glTF local +Y (Blender local +Z) runs along the stem, local +X square to it and level
    zz = st["axis"]
    xx = st["x"]
    yy = np.cross(zz, xx)
    set_origin(st["stem"], st["B"], axes=(xx, yy, zz))
    if plug is not None:
        set_origin(plug, plug_base)
    for o in (bead, cap, knot, mouth, st["stem"], eyes["L"]["empty"], eyes["R"]["empty"]) + ((plug,) if plug else ()):
        set_parent(o, body)
    rig = build_rig(tail, s_of, tl, body)
    stop("rig")
    # the head as an engine draws it (back faces culled): mend the faces rays meet first from behind (twice, the
    # second time from other directions), then check from directions neither used
    head = [o for o in (bead, cap, knot, mouth, plug, st["stem"]) if o is not None] + [
        eyes[s][k] for s in ("L", "R") for k in ("rim", "ball", "lid")]
    vis0 = visibility_check(head, quick=args.quick)
    mended = [cull_fix(head, vis0)]
    vis1 = visibility_check(head, quick=args.quick, variant=1)
    mended.append(cull_fix(head, vis1))
    vis = visibility_check(head, quick=args.quick, variant=2)
    if vis["back_first"] > VIS_MAX[0] * vis["rays"] or vis["see_through"] > VIS_MAX[1] * vis["rays"]:
        problem(f"after mending, {vis['back_first']} of {vis['rays']} rays still meet a face from behind first and "
                f"{vis['see_through']} pass through the head")
    vis = {"before": {k: v for k, v in vis0.items() if k != "faces"}, "mended": mended,
           "again": {k: v for k, v in vis1.items() if k != "faces"},
           "after": {k: v for k, v in vis.items() if k != "faces"}}
    solids = [o for o in (bead, cap, knot, mouth, plug) if o is not None] + [
        eyes[s][k] for s in ("L", "R") for k in ("rim", "glass", "ball", "lid")]
    tc = TailCheck(tail, rig, solids)
    m_rest = tc.measure()
    log(f"tail at rest against the body: {m_rest['inside']} vertices inside, {m_rest['pairs']} crossing triangle pairs")
    if m_rest["inside"] or m_rest["pairs"]:
        problem(f"the tail at rest goes into the body ({m_rest})")
    sweep = sweep_checks(rig, tl, tc, quick=args.quick)
    snaps = zone_snaps(tl)
    clip_stats = {}
    movers = [body] + [eyes[s][k] for s in ("L", "R") for k in ("ball", "lid")]
    keyframe_clips(rig, body, eyes, tl, check=clip_checker(rig, tl, tc, clip_stats, movers))
    clip_report = report_clip_checks(clip_stats)

    tri = {}
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            tri[o.name] = tri_count(o)
    total_tri = sum(tri.values())
    log("triangles:", total_tri, tri)
    if not (TRI_RANGE[0] <= total_tri <= TRI_RANGE[1]):
        problem(f"{total_tri} triangles, outside {TRI_RANGE}")

    eb = {s: eyes[s]["build"] for s in ("L", "R")}

    def node_extras(js):
        """Per-node extras: what each node is and how it moves."""
        look = EYE["look_deg"]
        info = {
            "tassel": {"part": "root", "kind": "root: the bead's centre", "source": "remade",
                       "moves": "code moves and turns it; the bead's centre"},
            "body": {"part": "body", "kind": "holds every part; the clips move it", "source": "remade",
                     "moves": "the reference clips bob and wiggle it under the root; code may too"},
            "bead": {"part": "bead", "kind": "brass body with its face and mouth; with the bottom knob (turned, a "
                             "lathe with the profile of Tripo's) and the brass filler in the V under the face",
                     "source": "tripo", "moves": "static"},
            "cap": {"part": "cap", "kind": "brass top cap: dome, brim, neck and collar, turned (a lathe about the "
                            "knob-cap axis with the profile of Tripo's cap)", "source": "remade",
                    "moves": "static; pivot on its axis at the collar's lower rim, local +Y up along the axis, so code "
                             "may spin it about +Y"},
            "knot": {"part": "knot", "kind": "the knot of glowing thread: Tripo's knot, plus rope wraps made in code "
                             "over the bare patches on Tassel's right and left-back", "source": "tripo",
                     "moves": "static"},
            "mouth": {"part": "mouth", "kind": "the mouth's inside: a closed pocket, dark red with the tongue",
                      "source": "remade", "moves": "static"},
            "stem": {"part": "stem", "kind": "brass tail stem", "source": "remade",
                     "moves": "static; pivot at its foot on the back port, local +Y along the stem"},
            "plug": {"part": "plug", "kind": "three brass patches, each on its own, over the holes left where Tripo's "
                             "side stub, its nut and the knot's loose end were dropped; all three lie under the wraps "
                             "(the filler in the V under the face is part of the bead)",
                     "source": "remade", "moves": "static; its pivot is the middle of the patch over the side stub's hole"},
            "tail.rig": {"part": "tail.rig", "kind": "the tail's skeleton (skins[0].skeleton)", "source": "remade",
                         "moves": "turn its joints"},
            "tail": {"part": "tail", "kind": "the tail, one mesh skinned to tail.root and tail.01 .. tail.20",
                     "source": "remade", "moves": "by its joints"},
        }
        for s in ("L", "R"):
            info[f"eye.{s}"] = {"part": f"eye.{s}", "kind": "eye frame at the eyeball's centre", "source": "remade",
                                "moves": "static",
                                "axes": "local +Z out of the socket, +Y up, +X toward Tassel's left"}
            info[f"eye.{s}.rim"] = {"part": f"eye.{s}.rim", "kind": "brass rim with its socket cup", "source": "remade",
                                    "moves": "static"}
            info[f"eye.{s}.glass"] = {"part": f"eye.{s}.glass", "kind": "glass lens (alpha blend)", "source": "remade",
                                      "moves": "static"}
            info[f"eye.{s}.ball"] = {
                "part": f"eye.{s}.ball", "kind": "eyeball: white, iris and pupil", "source": "remade",
                "moves": f"turns about its origin (the eyeball's centre): rotation = rest x yaw(local +Y, positive "
                         f"toward Tassel's left) x pitch(local +X, positive down), within {look} deg of rest",
                "rest_turn_deg": round(math.degrees(eyes[s]["rest_turn"]), 2)}
            info[f"eyelid.{s}"] = {
                "part": f"eyelid.{s}", "kind": "brass eyelid", "source": "remade",
                "moves": f"turns about local +X: 0 = open (hidden inside the rim), {EYE['lid_open_deg']} deg = closed"}
        for i, nm in enumerate(JOINT_NAMES):
            info[nm] = {"part": nm, "kind": "tail joint", "source": "remade",
                        "moves": "fixed: holds the threads inside the stem" if i == 0 else
                        "turns; its local +Y runs along the tail toward the tip"}
        for n in js["nodes"]:
            nm = n.get("name")
            if nm in info:
                n["extras"] = info[nm]

    file_tri = {}

    def extras(js):
        nodes = {n.get("name"): i for i, n in enumerate(js["nodes"])}
        # the triangles as written (the exporter drops the few with no area that Blender still counts)
        for m in js["meshes"]:
            file_tri[m.get("name")] = sum(js["accessors"][p["indices"]]["count"] // 3 for p in m["primitives"])
        n_file = sum(file_tri.values())
        log(f"triangles in the file: {n_file} (Blender counted {total_tri}); per mesh {file_tri}")
        if not (TRI_RANGE[0] <= n_file <= TRI_RANGE[1]):
            problem(f"{n_file} triangles in the file, outside {TRI_RANGE}")
        for need in ["tassel", "body", "bead", "cap", "knot", "mouth", "stem", "tail"] + JOINT_NAMES + [
                f"eye.{s}{k}" for s in ("L", "R") for k in ("", ".rim", ".glass", ".ball")] + ["eyelid.L", "eyelid.R"]:
            if need not in nodes:
                problem(f"node {need} missing from the file")
        node_extras(js)
        for sk in js.get("skins", []):      # the skeleton's root, which some importers read
            sk["skeleton"] = nodes["tail.rig"]
        seg = TAIL_LENGTH / TAIL_JOINTS
        th_white = math.degrees(math.asin(min(1.0, EYE["lip_rho"] / eb["L"].rb)))
        anti = -unit(tl["d"])
        zone_right = math.degrees(math.atan2(-anti[0], -anti[1]))
        zone_up = math.degrees(math.asin(anti[2]))
        turn_max = (180 + SIDE_ZONE_DEG) * (1 + overshoot_peak())
        st_ = sweep["settings"]
        sw = sweep.get("swish in the side zone", {"poses": 0, "poses_hit": 0, "parts": []})
        swish_zone_text = (
            "the swish (the happy wiggle's doubled wave, 2.5 waves a second) puts the tail into the head in %d of the "
            "%d swish poses the kit tries in the zone (parts %s), so don't swish with the air or the goal in the zone"
            % (sw["poses_hit"], sw["poses"], ", ".join(sw["parts"])) if sw["poses_hit"] else
            "the kit found no crossing there, the swish included")
        checked_text = (
            "every build: the tail posed by this rule toward %d directions spread over the sphere, and toward goals in "
            "the side zone (straight against rest_direction and rings %s deg from it, %d round each, each with the "
            "default side, the side toward the goal and the far side; at the middle every side) and just outside it "
            "(%s deg), each plain and at the overshoot's peak; the stream rule with each of those as the air, at %d "
            "moments of its whole %.1f s period, and the happy wiggle's swish at %d moments of its whole %.1f s "
            "period; and every clip at every frame. Tested against the bead, knot, cap, plug, mouth and eye parts: "
            "tail vertices inside a part (a ray straight out from the bead's centre meets it) and tail triangles "
            "crossing the parts' triangles (BVH overlap); every tail triangle keeps at least %d%% of its rest area; "
            "plain pointing ends within 0.5 deg of the goal. Any crossing fails the build, except the swish's in the "
            "side zone, which is reported: %s" % (
                st_["directions"], ", ".join(f"{x:g}" for x in st_["zone_rings_deg"][1:]), st_["round_each_ring"],
                " and ".join(f"{x:g}" for x in st_["out_rings_deg"]), st_["moments_per_period"],
                st_["stream_period_s"], st_["moments_per_period"], st_["swish_period_s"], round(100 * TAIL_TRI_MIN),
                swish_zone_text))
        ex = {
            "id": "tassel",
            "name": "Tassel",
            "units": "metres",
            "axes": "glTF: +Y up, +Z forward (where the face looks), +X Tassel's own left",
            "root": "tassel: the bead's centre, no rotation or scale; code moves and turns it. The clips move 'body'.",
            "scene_roots": ["tassel", "tail"],
            "scene_roots_note": "the tail's skinned mesh is the scene's second top-level node (glTF ignores the "
                                "transforms above a skinned mesh, so it is kept outside them); its joints are under "
                                "tassel, so it follows tassel wherever code moves it. Add the whole scene, not only "
                                "the tassel node",
            "rotation_rule": "node rotation = rest rotation x motion; right-hand rule: about +X positive tips the top "
                             "forward (an eye looks down, a lid closes), about +Y positive turns the front toward "
                             "Tassel's left",
            "sizes_m": {"bead_diameter": BEAD_DIAMETER, "tail_rest_length": TAIL_LENGTH,
                        "eye_rim_diameter": round(2 * EYE["rim_outer"], 4),
                        "eye_lens_diameter": round(2 * EYE["lip_rho"], 4),
                        "eyeball_radius": round(eb["L"].rb, 5)},
            "parts": {"body": "body", "bead": "bead", "cap": "cap", "knot": "knot", "mouth": "mouth", "stem": "stem",
                      "plug": "plug",
                      "eyes": {s: {"frame": f"eye.{s}", "rim": f"eye.{s}.rim", "glass": f"eye.{s}.glass",
                                   "ball": f"eye.{s}.ball", "lid": f"eyelid.{s}"} for s in ("L", "R")},
                      "tail_mesh": "tail", "tail_skeleton": "tail.rig"},
            "tail": {
                "joints": JOINT_NAMES,
                "root_joint": "tail.root",
                "root_joint_note": "tail.root sits inside the stem and never moves; tail.01 starts at the stem's mouth",
                "moving_joints": JOINT_NAMES[1:],
                "mouth_position": to_gltf(tl["M0"]),
                "rest_direction": to_gltf(tl["d"]),
                "rest_length_m": TAIL_LENGTH,
                "segment_length_m": seg,
                "joint_axis": "each joint's local +Y runs along the tail toward the tip; at rest the chain is straight "
                              "along rest_direction, out of the stem",
                "weights": "each vertex follows at most two neighbouring joints, blended smoothly by its distance "
                           "along the tail; inside the stem it follows tail.root alone",
                "space": "rest_direction, mouth_position, the goal, the air and +Y in these rules are all in body "
                         "space (the tail.rig's, which is body's): turn the world goal and wind into it every frame, "
                         "after any bob, sway or turn of body and tassel",
                "shape": "a gathered core leaves the stem's collar %.0f mm across, narrow along its neck (%.0f mm at "
                         "0.25 m), then flares into a fan of %d soft locks of yarn (%d round the outside, %d in the "
                         "middle), fullest %.0f mm tall and %.0f mm wide at %.2f m (%.0f%% of its length); the locks "
                         "end at %.2f to %.2f m in rounded tips, a little apart. Two outer locks and one inner are "
                         "pale blue, with a pale-blue strand along the top of the core" % (
                             tl["profile"][0][1] * 1000, [x for x in tl["profile"] if x[0] == 0.25][0][1] * 1000,
                             TAIL_OUTER + TAIL_INNER, TAIL_OUTER, TAIL_INNER, tl["fullest"][1] * 1000,
                             tl["fullest"][2] * 1000, tl["fullest"][0], 100 * tl["fullest"][0] / TAIL_LENGTH,
                             min(c["L"] for c in tl["locks"]), max(c["L"] for c in tl["locks"])),
                "stream": "between asks, turn the joints so the chain trails downwind with the shared wind (sky.wind) "
                          "and a travelling wave running root to tip, stronger toward the tip, as in the idle clip",
                "stream_wave": {
                    "how": "the idle clip's numbers. k = 0 at tail.01 .. 1 at tail.20, t in seconds, w = "
                           "air_direction (where the air goes), in body space. base: the path rule of tail.point, "
                           "turning rest_direction onto w (tail.01 .. tail.08 each take 1/8 of the turn, tail.08 .. "
                           "tail.20 lie along w). phase = 2 pi (wave_hz t - waves_along_tail k); joint k points along "
                           "normalise(base_k + side (a + b k) sin(phase) + up (a + b k) sin(phase / 2 + "
                           "up_phase_rad)), with (a, b) from side_swing_ab and up_swing_ab; side = normalise(w x +Y) "
                           "and up = side x w, except within side_zone_deg of straight up or down, where side is "
                           "last frame's side (+X to start) made square to w. Joint rotations come from the "
                           "directions with least twist: walking from tail.01 to the tip, each joint takes the "
                           "shortest turn from where its parent carried it to its own direction (all joints share "
                           "tail.01's rest frame). The wave repeats every 1 / wave_hz s and its up swing every 2 / "
                           "wave_hz s. The happy wiggle's swish doubles both swings at 2.5 waves a second (its whole "
                           "period 0.8 s)",
                    "air_direction": to_gltf(unit(STREAM_AIR)),
                    "air_direction_note": "where the air goes past Tassel in the idle clip (straight back and a "
                                          "little down); in the game it comes from the shared wind",
                    "wave_hz": STREAM_HZ,
                    "waves_along_tail": STREAM_WAVES,
                    "side_swing_ab": list(STREAM_SIDE),
                    "up_swing_ab": list(STREAM_UP),
                    "up_phase_rad": STREAM_UP_PHASE,
                    "side_zone_deg": SIDE_ZONE_DEG,
                    "zone_snap_note": "air leaving the zone round straight up or down on the far side flips the "
                                      "wave's side in one frame: the tail jumps up to %.1f cm (measured by the kit). "
                                      "Whether to blend that change over time is the lead's call" % (
                                          snaps["wave_zone_jump_m"] * 100),
                    "not_decided": "how wind strength maps to the swings (and what a calm tail does), whether the "
                                   "air is the world wind or the wind minus Tassel's own velocity, and how fast the "
                                   "tail follows a change of air: behaviour choices for the lead (and the user), so "
                                   "the kit's clips assume none of them"},
                "point": {
                    "how": "the path rule, in body space: the turn that carries rest_direction onto the goal. Outside "
                           "side_zone_deg of straight against rest_direction it is the shortest arc (axis = "
                           "normalise(rest_direction x goal), angle = the angle between them). Within side_zone_deg "
                           "of straight against rest_direction (ahead, %.1f deg to Tassel's right and %.1f deg up), "
                           "where the shortest arc's side flips, it goes round the side kept from last frame (+X, "
                           "Tassel's left, if there is none), made square to rest_direction: a = rest_direction x "
                           "side; m = goal - rest_direction; axis = normalise(a - m (a.m) / (m.m)); p and q = "
                           "rest_direction and the goal, each with its part along the axis removed; angle = "
                           "atan2(axis.(p x q), p.q), taken in 0 .. 360 deg. That lands exactly on the goal, going "
                           "the long way round when the goal lies on the far side (up to about %.0f deg). The side to "
                           "keep for the next frame: outside the zone, the goal's own side (goal minus its part along "
                           "rest_direction, normalised); inside it, the side kept. tail.01 .. tail.%02d each take "
                           "1/%d of the angle, so tail.%02d .. tail.20 point straight at the goal; with the overshoot "
                           "the largest turn is about %.0f deg, about %.0f deg per joint. Streaming to pointing and "
                           "back: blend each joint's local rotation (slerp, the shorter way) from one pose to the "
                           "other over swing_s, eased by smoothstep (3u^2 - 2u^3); after arriving at a point, "
                           "overshoot: turn angle x (1 + a e^(-b t) sin(c t)), t in seconds from the arrival, (a, b, "
                           "c) = overshoot_abc. The point clip does exactly this" % (
                               zone_right, zone_up, 180 + SIDE_ZONE_DEG, POINT_BEND_JOINTS, POINT_BEND_JOINTS,
                               POINT_BEND_JOINTS, turn_max, turn_max / POINT_BEND_JOINTS),
                    "bend_joints": POINT_BEND_JOINTS,
                    "side_zone_deg": SIDE_ZONE_DEG,
                    "default_side": to_gltf(unit(DEFAULT_SIDE)),
                    "swing_s": POINT_SWING_S,
                    "overshoot_abc": list(POINT_OVERSHOOT),
                    "zone_snap_note": "a goal leaving the side zone on the far side switches from the long way round "
                                      "to the shortest arc in one frame: the tail jumps up to %.1f cm (tail.08's end "
                                      "%.1f cm), measured by the kit. Blending that change over time (as streaming "
                                      "to pointing does, over swing_s) is the lead's call, with what the tail does "
                                      "in the zone" % (snaps["side_zone_jump_m"] * 100,
                                                       snaps["side_zone_jump_tail08_m"] * 100),
                    "zone_not_decided": "what the tail does in the side zone is a behaviour choice for the lead (shrink "
                                        "the wave as the turn nears 180 deg, limit how far it turns, or always go "
                                        "round the side away from the face). Until then: %s" % swish_zone_text,
                    "checked": checked_text},
                "reads_as": "to read where the tail points (as a child sees it), take the direction from tail.%02d "
                            "to tail.20 in world space, not the goal the code aimed at" % POINT_BEND_JOINTS,
                "engine_notes": TAIL_BOUNDS_NOTE,
            },
            "eyes": {
                **{s: {"centre": to_gltf(eb[s].E), "socket_axis": to_gltf(eb[s].z)} for s in ("L", "R")},
                "look": {"node": "eye.L.ball / eye.R.ball, turning about their own origin (the eyeball's centre)",
                         "rule": "rotation = rest x yaw x pitch",
                         "yaw_axis": "local +Y (positive turns the gaze toward Tassel's left)",
                         "pitch_axis": "local +X (positive turns the gaze down)",
                         "rest_turn_deg": {"L": round(math.degrees(eyes["L"]["rest_turn"]), 2),
                                           "R": round(math.degrees(eyes["R"]["rest_turn"]), 2)},
                         "rest_turn_note": "the sockets face %.1f deg out from forward; at rest each eyeball is turned "
                                           "%.0f deg inward about the eye frame's +Y, so each gaze points %.0f deg "
                                           "out from straight ahead" % (
                                               math.degrees(math.atan2(abs(eb['L'].z[0]), -eb['L'].z[1])),
                                               EYE["rest_turn_deg"],
                                               math.degrees(math.atan2(abs(eb['L'].z[0]), -eb['L'].z[1]))
                                               - EYE["rest_turn_deg"]),
                         "look_limit_deg": EYE["look_deg"],
                         "look_limit_note": "keep sqrt(yaw^2 + pitch^2) within this. Looking toward the nose at "
                                            "the limit, the iris slips up to %.0f deg under the rim, as an eye does "
                                            "at its corner; every other way it stays in the lens (the white shows "
                                            "to %.0f deg from the socket's axis)" % (
                                                max(0.0, EYE["rest_turn_deg"] + EYE["iris_deg"] + EYE["look_deg"]
                                                    - th_white), th_white),
                         "iris_radius_deg": EYE["iris_deg"], "pupil_radius_deg": EYE["pupil_deg"],
                         "clips_aim": "the clips give both eyeballs the same yaw and pitch from their rest turns; "
                                      "how code aims them at a point in the world (and when the body turns "
                                      "instead) is not decided: the lead picks it"},
                "blink": {"node": "eyelid.L / eyelid.R, turning about local +X",
                          "open_deg": 0.0, "closed_deg": EYE["lid_open_deg"],
                          "close_s": BLINK["close_s"], "hold_s": round(BLINK["hold_s"], 4), "open_s": BLINK["open_s"],
                          "ease": "the close and the open each eased by smoothstep (3u^2 - 2u^3)",
                          "note": "at rest the lid sits open, hidden inside the rim; turning it closed_deg about +X "
                                  "brings it down over the eyeball, under the glass, and back"},
            },
            "engine_notes": {"names": ENGINE_NAMES_NOTE, "tail_bounds": TAIL_BOUNDS_NOTE},
            "glow": {"material": "tassel_thread", "emissive_texture": "tassel_glow", "emissive_factor": THREAD_GLOW,
                     "note": "the knot, its wraps and the tail glow softly from within: emissive = their own glow "
                             "map (warm cream-gold on the cream thread, pale blue on the pale-blue yarn; full in the "
                             "crevices between plies and turns, %d%% on plain thread, a little less on highlights) x "
                             "%.2f, peak luminance about %.2f; no light is needed" % (round(100 * GLOW_FLOOR), THREAD_GLOW,
                                         THREAD_GLOW * float(np.array(srgb2lin(GLOW_SRGB)) @
                                                             np.array((0.2126, 0.7152, 0.0722))))},
            "materials": {"tassel_body": "brass bead, cap, rims, lids, stem, plug and the eyeballs (opaque)",
                          "tassel_thread": "knot with its wraps, and the tail (opaque, soft emissive)",
                          "tassel_glass": "the two lenses (alpha blend: draw after opaque things)"},
            "clips": {"reference_only": True,
                      "note": "reference clips: engines move the parts by code; these only show the intended motion",
                      "fps": FPS, **{k: {"seconds": v["seconds"], "loop": v["loop"], "what": v["what"]}
                                     for k, v in CLIPS.items()}},
            "triangles": n_file,
            "built_by": "tools/art/tassel_kit.py",
            "sources": ["art/3d/source/tripo/tassel/low/tripo-out/tassel-low-decimate-9c04881e/model.glb",
                        "art/3d/source/tripo/tassel/segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb"],
        }
        js["nodes"][nodes["tassel"]]["extras"] = {**js["nodes"][nodes["tassel"]].get("extras", {}), **ex}
        # each eyeball's rest turn. Blender's NLA puts animated properties back to their defaults outside every
        # strip, so the exporter read the eyeballs at no turn; the turn is about the eye frame's +Y in glTF terms
        for side in ("L", "R"):
            t = eyes[side]["rest_turn"]
            js["nodes"][nodes[f"eye.{side}.ball"]]["rotation"] = [0.0, math.sin(t / 2), 0.0, math.cos(t / 2)]
        for nm in ["body", "eyelid.L", "eyelid.R"] + JOINT_NAMES[1:]:
            rot = js["nodes"][nodes[nm]].get("rotation")
            if rot is not None and abs(abs(rot[3]) - 1) > 1e-6:
                problem(f"node {nm} has a rest rotation {rot}; it should have none")
        # tidy: where Blender wrote 0.99999994 or -0.0 for a straight joint or a part with no turn, write none
        for n in js["nodes"]:
            rot, scl = n.get("rotation"), n.get("scale")
            if rot is not None and max(abs(c) for c in rot[:3]) < 1e-6:
                n.pop("rotation")
            if scl is not None and max(abs(c - 1) for c in scl) < 1e-5:
                n.pop("scale")
            if "translation" in n:
                tr = [0.0 if abs(c) < 1e-7 else c for c in n["translation"]]
                if n.get("name") in JOINT_NAMES[1:]:
                    tr = [round(c, 6) + 0.0 for c in tr]
                n["translation"] = tr
                if max(abs(c) for c in tr) == 0.0:
                    n.pop("translation")
        for a in js.get("animations", []):
            a["extras"] = {"reference_only": True, "clip": a.get("name"),
                           "note": "reference only: engines move the parts by code"}
        for mt in js.get("materials", []):
            if mt.get("name") == "tassel_glass":
                mt["alphaMode"] = "BLEND"
            else:
                mt.pop("alphaMode", None)
            mt.pop("doubleSided", None)
        js.setdefault("asset", {})["extras"] = {"built_by": "tools/art/tassel_kit.py"}

    js = export(out, extras)
    nbytes = out.stat().st_size
    n_file = sum(file_tri.values())
    log(f"wrote {out} ({nbytes} bytes, {n_file} triangles) in {time.time() - t_start:.0f} s")
    val = None if args.no_validate else gltf_validate(out)
    if val is not None and not val["clean"]:
        problem("gltf-transform validate is not clean")
    stats = {"triangles": n_file, "per_mesh": file_tri, "triangles_blender": total_tri, "bytes": nbytes,
             "paint": paint_info,
             "animations": [a["name"] for a in js.get("animations", [])], "seconds": round(time.time() - t_start, 1),
             "validate": val, "tail": {"profile": tl["profile"], "fullest": tl["fullest"]},
             "tail_checks": {"clips": clip_report, "sweep": sweep, "zone_snaps": snaps}, "visibility": vis,
             "problems": PROBLEMS, "log": LOG}
    (work / "stats.json").write_text(json.dumps(stats, indent=1, default=str))
    bpy.ops.wm.save_as_mainfile(filepath=str(work / "tassel_built.blend"))
    return stats


# =========================================================================================================
# 11. Renders: the exported file, imported into a fresh scene
# =========================================================================================================

HDRI_DIR = Path(bpy.utils.resource_path("LOCAL")) / "datafiles" / "studiolights" / "world"
C_G2B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # glTF (x, y, z) -> Blender (x, -z, y)
CHILD_FOV_V = 60.0       # a game camera's vertical field of view (three.js style), degrees
CHILD_RES = (1920, 1080)


def g2b(v):
    return C_G2B @ Vector(v)


def r_import(glb):
    reset()
    sc = bpy.context.scene
    sc.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(glb))
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere"):  # the importer's bone shape
            bpy.data.objects.remove(o, do_unlink=True)
    js, _ = read_glb(glb)
    return {o.name: o for o in bpy.data.objects}, js


def r_world(hdri="forest.exr", strength=1.0, bg=(0.60, 0.64, 0.69), rot_deg=0.0):
    """Lit by an HDRI; the camera sees a plain background colour (None: the HDRI itself)."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new("render_world")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, math.radians(rot_deg))
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(HDRI_DIR / hdri), check_existing=True)
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    b_env = nt.nodes.new("ShaderNodeBackground")
    b_env.inputs["Strength"].default_value = strength
    nt.links.new(env.outputs["Color"], b_env.inputs["Color"])
    if bg is None:
        nt.links.new(b_env.outputs["Background"], out.inputs["Surface"])
        return
    b_flat = nt.nodes.new("ShaderNodeBackground")
    b_flat.inputs["Color"].default_value = (*srgb2lin(bg), 1)
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(b_env.outputs["Background"], mix.inputs[1])
    nt.links.new(b_flat.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def r_sun(energy=2.5, elev=45, azim=-35, colour=(1.0, 0.97, 0.92)):
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    bpy.context.scene.collection.objects.link(sun)
    sun.data.energy = energy
    sun.data.color = colour
    sun.data.angle = math.radians(4)
    d = Vector((math.cos(math.radians(elev)) * math.sin(math.radians(azim)),
                -math.cos(math.radians(elev)) * math.cos(math.radians(azim)), math.sin(math.radians(elev))))
    sun.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    return sun


def r_engine(kind="EEVEE", samples=64, standard=False):
    sc = bpy.context.scene
    if kind == "EEVEE":
        sc.render.engine = "BLENDER_EEVEE"
        sc.eevee.taa_render_samples = samples
        try:
            sc.eevee.use_raytracing = True
        except Exception:
            pass
    else:
        sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard" if standard else "AgX"
    sc.render.image_settings.file_format = "PNG"
    sc.render.resolution_percentage = 100


def r_camera():
    sc = bpy.context.scene
    cam = sc.camera
    if cam is None:
        cam = bpy.data.objects.new("render_cam", bpy.data.cameras.new("render_cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
    cam.data.clip_start = 0.002
    cam.data.clip_end = 100
    return cam


def r_aim(target, direction, dist, lens=None, fov_v=None, ortho=None, shift=(0.0, 0.0)):
    cam = r_camera()
    d = Vector(direction).normalized()
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_x, cam.data.shift_y = shift
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
    else:
        cam.data.type = "PERSP"
        if fov_v:
            cam.data.sensor_fit = "VERTICAL"
            cam.data.angle_y = math.radians(fov_v)
        else:
            cam.data.sensor_fit = "AUTO"
            cam.data.lens = lens or 50
    return cam


def r_shot(path, res=(1200, 1200)):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return Path(path)


def load_px(path):
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size
    px = np.zeros(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)  # rows from the bottom


def save_px(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new("sheet", w, h, alpha=False)
    a = np.ones((h, w, 4), np.float32)
    a[..., :3] = arr[..., :3]
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw = str(path)
    img.file_format = "JPEG" if str(path).endswith(".jpg") else "PNG"
    img.save()
    bpy.data.images.remove(img)
    return Path(path)


def resize_px(arr, w, h, nearest=False):
    H, W = arr.shape[:2]
    if nearest:
        ys = (np.arange(h) * H / h).astype(int)
        xs = (np.arange(w) * W / w).astype(int)
        return arr[ys][:, xs]
    ys = np.clip((np.arange(h) + 0.5) * H / h - 0.5, 0, H - 1)
    xs = np.clip((np.arange(w) + 0.5) * W / w - 0.5, 0, W - 1)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    y1, x1 = np.minimum(y0 + 1, H - 1), np.minimum(x0 + 1, W - 1)
    fy, fx = (ys - y0)[:, None, None], (xs - x0)[None, :, None]
    a = arr[y0][:, x0] * (1 - fx) + arr[y0][:, x1] * fx
    b = arr[y1][:, x0] * (1 - fx) + arr[y1][:, x1] * fx
    return a * (1 - fy) + b * fy


def sheet(paths, cols, out, tile_w, tile_h, gap=6):
    rows = math.ceil(len(paths) / cols)
    S = np.full((rows * tile_h + (rows + 1) * gap, cols * tile_w + (cols + 1) * gap, 4), 0.12, np.float32)
    for i, p in enumerate(paths):
        r, c = divmod(i, cols)
        t = resize_px(load_px(p), tile_w, tile_h)
        y0 = S.shape[0] - (r + 1) * (tile_h + gap)  # rows from the bottom: the first row goes on top
        x0 = gap + c * (tile_w + gap)
        S[y0:y0 + tile_h, x0:x0 + tile_w] = t
    return save_px(S, out)


def r_clip(clip):
    """Every object plays one clip; objects the clip doesn't move stay at rest."""
    act = bpy.data.actions.get(clip) if clip else None
    for o in bpy.data.objects:
        ad = o.animation_data
        if ad is None:
            continue
        for t in ad.nla_tracks:
            t.mute = True
        slot = next((sl for sl in act.slots if sl.identifier == "OB" + o.name), None) if act else None
        if slot is None:
            ad.action = None
        else:
            ad.action = act
            ad.action_slot = slot
    return act


def r_rest(objs, js):
    """The file's rest pose: clips off, animated nodes back to the transforms the file gives them, joints unposed."""
    r_clip(None)
    node = {n.get("name"): n for n in js["nodes"]}
    for name in ("body", "eye.L.ball", "eye.R.ball", "eyelid.L", "eyelid.R"):
        o, n = objs[name], node[name]
        t, q, s = n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1])
        o.rotation_mode = "QUATERNION"
        o.location = (t[0], -t[2], t[1])
        o.rotation_quaternion = (q[3], q[0], -q[2], q[1])
        o.scale = (s[0], s[2], s[1])
    for pb in objs["tail.rig"].pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()


def r_pose_tail(objs, dirs):
    """Pose tail.01 .. tail.20 so joint i runs along dirs[i] (Blender world axes), whatever the bones' own axes."""
    rig = objs["tail.rig"]
    names = JOINT_NAMES[1:]
    bones = [rig.data.bones[n] for n in names]
    heads = [b.head_local.copy() for b in bones] + [bones[-1].tail_local.copy()]
    pos = heads[0].copy()
    R_prev = Matrix.Identity(3)
    inv = rig.matrix_world.to_3x3().inverted()
    for i, b in enumerate(bones):
        seg = heads[i + 1] - heads[i]
        want = inv @ Vector(dirs[i])
        R = rot_between(np.array((R_prev @ seg)[:]), np.array(want[:])).to_matrix() @ R_prev
        M = (R @ b.matrix_local.to_3x3()).to_4x4()
        M.translation = pos
        rig.pose.bones[b.name].matrix = M
        bpy.context.view_layer.update()
        pos = pos + R @ seg
        R_prev = R


def node_worlds(js):
    """Every glTF node's world matrix, in Blender axes (its columns are the node's own glTF X, Y, Z)."""
    nodes = js["nodes"]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    memo = {}

    def world(i):
        if i not in memo:
            n = nodes[i]
            t, q, s = n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1])
            m = (Matrix.Translation(t) @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4()
                 @ Matrix.Diagonal((s[0], s[1], s[2], 1)))
            memo[i] = (world(parent[i]) @ m) if i in parent else m
        return memo[i]

    C4 = C_G2B.to_4x4()
    return {nodes[i].get("name"): C4 @ world(i) for i in range(len(nodes))}


def flat_mat(name, rgb, emit=True):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    if emit:
        e = nt.nodes.new("ShaderNodeEmission")
        e.inputs["Color"].default_value = (*rgb, 1)
        e.inputs["Strength"].default_value = 1.0
        nt.links.new(e.outputs["Emission"], out.inputs["Surface"])
    else:
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = 0.6
        nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    return m


def axes_object(frames, length, name="axes"):
    """Small arrows for each (origin, x, y, z) frame: red along the node's glTF X, green along Y, blue along Z."""
    verts, faces, mats = [], [], []
    k = 8
    for org, axes in frames:
        for ai, ax in enumerate(axes):
            d = Vector(ax).normalized()
            u = d.orthogonal().normalized()
            v = d.cross(u)
            r = length * 0.045
            base = len(verts)
            for j in range(k):
                t = 2 * math.pi * j / k
                off = (u * math.cos(t) + v * math.sin(t)) * r
                verts += [org + off, org + d * length * 0.74 + off, org + d * length * 0.74 + off * 2.6]
            tip = len(verts)
            verts.append(org + d * length)
            for j in range(k):
                a0, a1 = base + 3 * j, base + 3 * ((j + 1) % k)
                faces += [(a0, a1, a1 + 1, a0 + 1), (a0 + 1, a1 + 1, a1 + 2, a0 + 2), (a0 + 2, a1 + 2, tip)]
                mats += [ai, ai, ai]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in verts], [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for rgb in ((0.95, 0.12, 0.10), (0.15, 0.85, 0.15), (0.12, 0.35, 1.0)):
        me.materials.append(flat_mat(f"axis_{rgb}", rgb))
    me.polygons.foreach_set("material_index", np.array(mats, np.int32))
    return ob


def bead_on_screen(cam, res):
    """Pixel box (x0, y0, x1, y1; y from the top) of the bead's 0.1 m sphere as the camera sees it (the scene's
    resolution must be res)."""
    from bpy_extras.object_utils import world_to_camera_view
    sc = bpy.context.scene
    pts = []
    for i in range(400):  # points spread evenly over the sphere
        z = 1 - 2 * (i + 0.5) / 400
        r = math.sqrt(1 - z * z)
        a = i * math.pi * (3 - math.sqrt(5))
        pts.append(Vector((r * math.cos(a), r * math.sin(a), z)) * (BEAD_DIAMETER / 2))
    uv = [world_to_camera_view(sc, cam, p) for p in pts]
    xs = [u.x * res[0] for u in uv]
    ys = [(1 - u.y) * res[1] for u in uv]
    return min(xs), min(ys), max(xs), max(ys)


def cam_axes(direction):
    """(direction, forward, right, up) of a camera looking along -direction with world +Z kept up."""
    d = Vector(direction).normalized()
    fwd = -d
    right = fwd.cross(Vector((0, 0, 1)))
    if right.length < 1e-6:
        right = Vector((1, 0, 0))
    right.normalize()
    up = right.cross(fwd).normalized()
    return d, fwd, right, up


def place_camera(target, direction, dist, res, lens=None, ortho=None):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res
    d, fwd, right, up = cam_axes(direction)
    cam = r_camera()
    m = Matrix((right, up, -fwd)).transposed().to_4x4()
    m.translation = Vector(target) + d * dist
    cam.matrix_world = m
    cam.data.shift_x = cam.data.shift_y = 0.0
    cam.data.sensor_fit = "AUTO"
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
    else:
        cam.data.type = "PERSP"
        cam.data.lens = lens or 50
    bpy.context.view_layer.update()
    return cam


def posed_points(names=None, near=None):
    """World positions (Blender axes) of the render-visible meshes' vertices as posed now (the tail as its joints
    bend it). names: only these objects; near: only points this close to the bead's centre."""
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in bpy.context.scene.objects:
        if o.type != "MESH" or o.hide_render or o.name.startswith("axes"):
            continue
        if names is not None and o.name not in names:
            continue
        oe = o.evaluated_get(dg)
        me = oe.to_mesh()
        co = np.zeros(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        M = np.array(oe.matrix_world)
        oe.to_mesh_clear()
        out.append(co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3])
    P = np.concatenate(out) if out else np.zeros((1, 3))
    if near is not None:
        P = P[np.linalg.norm(P, axis=1) < near]
    return P


def fit_camera(P, direction, res, lens=60.0, ortho=False, margin=1.12):
    """Look along -direction at the points and frame them all, with this margin round them."""
    d, fwd, right, up = cam_axes(direction)
    R, U, F = (np.array(v[:]) for v in (right, up, fwd))
    pr, pu, pf = P @ R, P @ U, P @ F
    cr, cu, cf = (pr.min() + pr.max()) / 2, (pu.min() + pu.max()) / 2, (pf.min() + pf.max()) / 2
    aspect = res[0] / res[1]
    target = Vector((R * cr + U * cu + F * cf).tolist())
    if ortho:
        w, h = pr.max() - pr.min(), pu.max() - pu.min()
        scale = (max(w, h * aspect) if aspect >= 1 else max(h, w / aspect)) * margin
        return place_camera(target, direction, float(pf.max() - pf.min()) + 1.0, res, ortho=scale)
    tx = 18.0 / lens if aspect >= 1 else 18.0 / lens * aspect
    ty = tx / aspect
    dl = pf - cf
    dist = max(float(np.max(margin * np.abs(pr - cr) / tx - dl)), float(np.max(margin * np.abs(pu - cu) / ty - dl)),
               float(-dl.min()) + 0.02)
    return place_camera(target, direction, dist, res, lens=lens)


def to_frame(cam, p):
    """A world point's place in the frame, x and y each -1..1 (y up)."""
    from bpy_extras.object_utils import world_to_camera_view
    v = world_to_camera_view(bpy.context.scene, cam, Vector(p))
    return 2 * v.x - 1, 2 * v.y - 1


def frame_half(cam, res, dist):
    """Half the frame's width and height (m) at this distance in front of the camera."""
    aspect = res[0] / res[1]
    if cam.data.type == "ORTHO":
        hw = cam.data.ortho_scale / 2 if aspect >= 1 else cam.data.ortho_scale / 2 * aspect
    else:
        t = 18.0 / cam.data.lens
        hw = (t if aspect >= 1 else t * aspect) * dist
    return hw, hw / aspect


def screen_label(text, cam, res, sx, sy, height=0.03, rgb=(0.08, 0.08, 0.08), align="CENTER"):
    """Text just in front of the camera at frame position (sx, sy), each -1..1 (y up), its capitals about height x
    the frame's height tall, so nothing in the scene covers it."""
    dist = 0.05
    hw, hh = frame_half(cam, res, dist)
    M = cam.matrix_world
    R, U, B = (M.col[i].xyz.normalized() for i in range(3))
    cu = bpy.data.curves.new("label", "FONT")
    cu.body = text
    cu.size = height * 2 * hh / 0.70
    cu.align_x = align
    cu.align_y = "CENTER"
    ob = bpy.data.objects.new("label", cu)
    bpy.context.scene.collection.objects.link(ob)
    m = M.to_3x3().normalized().to_4x4()
    m.translation = M.translation - B * dist + R * (sx * hw) + U * (sy * hh)
    ob.matrix_world = m
    cu.materials.append(flat_mat(f"label_{rgb}", rgb))
    return ob


def screen_mesh(name, cam, res, pts2d, faces, rgb):
    """A flat mesh just in front of the camera from frame points (each -1..1, y up)."""
    dist = 0.05
    hw, hh = frame_half(cam, res, dist)
    M = cam.matrix_world
    R, U, B = (M.col[i].xyz.normalized() for i in range(3))
    o = M.translation - B * dist
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(o + R * (x * hw) + U * (y * hh)) for x, y in pts2d], [], faces)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(flat_mat(f"label_{rgb}", rgb))
    return ob


def screen_line(cam, res, a, b, px=3.0, rgb=(0.97, 0.97, 0.97)):
    """A thin line between two frame points, px pixels wide."""
    aspect = res[0] / res[1]
    ax, ay, bx, by = a[0] * aspect, a[1], b[0] * aspect, b[1]   # square units: frame height = 2
    dx, dy = bx - ax, by - ay
    ln = math.hypot(dx, dy)
    if ln < 1e-6:
        return None
    w = px / res[1]                                            # half the width, in the same units
    nx, ny = -dy / ln * w, dx / ln * w
    pts = [((ax + nx) / aspect, ay + ny), ((ax - nx) / aspect, ay - ny), ((bx - nx) / aspect, by - ny),
           ((bx + nx) / aspect, by + ny)]
    return screen_mesh("line", cam, res, pts, [(0, 1, 2, 3)], rgb)


def screen_dot(cam, res, c, px=6.0, rgb=(0.97, 0.97, 0.97)):
    aspect = res[0] / res[1]
    r = px / res[1] * 2 / 2
    pts = [(c[0] + r * math.cos(t) / aspect, c[1] + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 16, False)]
    return screen_mesh("dot", cam, res, pts, [tuple(range(16))], rgb)


def callouts(cam, res, items, height=0.018, col_x=0.62, rgb=(0.97, 0.97, 0.97)):
    """Labels in two columns beside the model, each joined to its point by a thin line ending in a dot. items:
    [(text, world point)]. Points left of the middle get the left column."""
    obs = []
    line_h = height * 2 * 1.35                                 # one line of text, in frame units (height = 2)
    for side in (-1, 1):
        group = []
        for text, p in items:
            fx, fy = to_frame(cam, p)
            if (fx < 0) == (side < 0):
                group.append((text, fx, fy, text.count("\n") + 1))
        group.sort(key=lambda e: -e[2])
        ys, prev = [], None
        for text, fx, fy, n in group:
            y = fy if prev is None else min(fy, prev[0] - (prev[1] + n) / 2 * line_h - 0.03)
            y = min(y, 0.95 - n / 2 * line_h)
            ys.append(y)
            prev = (y, n)
        if ys and ys[-1] - group[-1][3] / 2 * line_h < -0.95:  # ran off the bottom: lift the column
            lift = -0.95 - (ys[-1] - group[-1][3] / 2 * line_h)
            ys = [y + lift for y in ys]
        for (text, fx, fy, n), y in zip(group, ys):
            ax = side * col_x
            obs.append(screen_label(text, cam, res, ax, y, height, rgb, align="LEFT" if side > 0 else "RIGHT"))
            obs.append(screen_line(cam, res, (ax - side * 0.012, y), (fx, fy), 2.0, rgb))
            obs.append(screen_dot(cam, res, (fx, fy), 6.0, rgb))
    return [o for o in obs if o is not None]


def overlay_shot(path, keep, res):
    """Only the objects in keep (axes, labels): flat colours on a clear film, drawn by Workbench."""
    sc = bpy.context.scene
    saved = {o: o.hide_render for o in sc.objects}
    for o in sc.objects:
        o.hide_render = o not in keep
    eng, vt, ft = sc.render.engine, sc.view_settings.view_transform, sc.render.film_transparent
    sc.render.engine = "BLENDER_WORKBENCH"
    sh = sc.display.shading
    sh.light, sh.color_type = "FLAT", "MATERIAL"
    sh.show_object_outline = False
    sh.show_backface_culling = False
    sh.show_shadows = False
    sh.show_cavity = False
    sc.display.render_aa = "8"
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.color_mode = "RGBA"
    out = r_shot(path, res)
    sc.render.image_settings.color_mode = "RGB"
    sc.render.engine, sc.view_settings.view_transform, sc.render.film_transparent = eng, vt, ft
    for o, h in saved.items():
        o.hide_render = h
    return out


def composite(base, over, out, outline=2):
    """The overlay (axes, labels) on top of the model's render, each mark ringed in near-black so it reads on any
    colour."""
    A, B = load_px(base), load_px(over)
    a = B[..., 3]
    dil = a.copy()
    for dy in range(-outline, outline + 1):
        for dx in range(-outline, outline + 1):
            if 0 < dx * dx + dy * dy <= outline * outline + 1:
                dil = np.maximum(dil, np.roll(np.roll(a, dy, 0), dx, 1))
    rgb = A[..., :3] * (1 - dil[..., None]) + 0.04 * dil[..., None]
    rgb = rgb * (1 - a[..., None]) + B[..., :3] * a[..., None]
    return save_px(rgb, out)


def pivot_groups(W):
    """Nodes that share a pivot (origin and axes) grouped, then grouped again by origin alone (one label each)."""
    groups = []
    for nm, m in W.items():
        org = m.translation.copy()
        ax = [m.col[i].xyz.normalized() for i in range(3)]
        for g in groups:
            if (g["org"] - org).length < 1e-4 and all((g["ax"][i] - ax[i]).length < 1e-3 for i in range(3)):
                g["names"].append(nm)
                break
        else:
            groups.append({"org": org, "ax": ax, "names": [nm]})
    first = {"tassel": 0, "body": 1}
    for g in groups:
        g["names"].sort(key=lambda n: (first.get(n, 2), n.count("."), n))
    clusters = []
    for g in groups:
        for c in clusters:
            if (c["org"] - g["org"]).length < 1e-4:
                c["groups"].append(g)
                break
        else:
            clusters.append({"org": g["org"], "groups": [g]})
    return groups, clusters


def wrap_names(names, per_line=3):
    return "\n".join(", ".join(names[i:i + per_line]) for i in range(0, len(names), per_line))


def render_all(glb, outdir):
    """Every check render, from the exported file. Writes PNG renders and JPEG sheets into outdir."""
    outdir.mkdir(parents=True, exist_ok=True)
    raw = outdir / "raw"
    raw.mkdir(exist_ok=True)
    t0 = time.time()
    made = []

    def setup(hdri="forest.exr", strength=1.0, bg=(0.60, 0.64, 0.69), rot=0.0, sun=True, kind="EEVEE"):
        objs, js = r_import(glb)
        r_engine(kind)
        r_world(hdri, strength, bg, rot)
        if sun:
            r_sun()
        r_rest(objs, js)
        return objs, js

    def drop(obs):
        for ob in obs:
            bpy.data.objects.remove(ob, do_unlink=True)

    # --- turnaround: eight views round Tassel in the first frame of the idle clip, each framed to fit ------------------
    objs, js = setup()
    r_clip("idle")
    bpy.context.scene.frame_set(1)
    P = posed_points()
    paths = []
    res = (900, 900)
    for k, nm in enumerate(("front", "front left", "left", "back left", "back", "back right", "right", "front right")):
        a = math.radians(45 * k)
        cam = fit_camera(P, (math.sin(a), -math.cos(a), 0.22), res, lens=85, margin=1.08)
        lb = screen_label(nm, cam, res, -0.92, 0.91, 0.032, align="LEFT")
        paths.append(r_shot(raw / f"turn_{45 * k:03d}.png", res))
        drop([lb])
    made.append(sheet(paths, 4, outdir / "turnaround.jpg", 600, 600))

    # --- the face at the size a child sees it from 2 m, and big --------------------------------------------------
    r_clip(None)
    r_rest(objs, js)
    paths = []
    for nm, d in (("front", (0, -1, 0.03)), ("q34", (-0.62, -0.78, 0.06))):
        cam = r_aim((0, 0, 0), d, 2.0, fov_v=CHILD_FOV_V)
        full = r_shot(raw / f"face2m_{nm}_full.png", CHILD_RES)
        x0, y0, x1, y1 = bead_on_screen(cam, CHILD_RES)
        px = load_px(full)
        H = px.shape[0]
        cx, cy = int((x0 + x1) / 2), int((y0 + y1) / 2)
        half = 48
        crop = px[H - (cy + half):H - (cy - half), cx - half:cx + half]
        made.append(save_px(resize_px(crop, 768, 768, nearest=True), outdir / f"face_2m_{nm}_x8.png"))
        log(f"render: from 2 m ({CHILD_FOV_V:.0f} deg tall view, {CHILD_RES[0]}x{CHILD_RES[1]}) the bead is "
            f"{x1 - x0:.0f} px across ({nm})")
        r_aim((0, 0, 0), d, 0.42, lens=85)
        paths.append(r_shot(raw / f"face_{nm}_big.png", (1200, 1200)))
    made.append(sheet(paths, 2, outdir / "face_big.jpg", 900, 900))

    # --- each clip as a motion strip: the whole of Tassel with its tail (top row) and the face (bottom row) ---------
    res = (700, 700)
    for clip in CLIPS:
        act = r_clip(clip)
        f0, f1 = act.frame_range
        frames = [int(round(f0 + (f1 - f0) * i / 5)) for i in range(6)]
        if clip == "point":  # the swing itself (0 to 0.6 s), then the overshoot and the hold
            frames = [int(round(f0 + FPS * t)) for t in (0.0, 0.2, 0.35, 0.5, 0.8, CLIPS["point"]["seconds"])]
        union, near = [], []
        for f in frames:
            bpy.context.scene.frame_set(f)
            union.append(posed_points())
            near.append(posed_points(near=0.085))
        P, Pn = np.concatenate(union), np.concatenate(near)
        d_full = (-0.55, -0.80, 0.95) if clip == "point" else (-1.0, -0.55, 0.45)
        paths = []
        for row in ("full", "face"):
            for i, f in enumerate(frames):
                bpy.context.scene.frame_set(f)
                if row == "full":
                    cam = fit_camera(P, d_full, res, lens=60, margin=1.06)
                else:
                    cam = fit_camera(Pn, (-0.25, -1, 0.08), res, lens=85, margin=1.05)
                lb = screen_label(f"{(f - f0) / FPS:.2f} s", cam, res, -0.92, 0.90, 0.045, align="LEFT")
                paths.append(r_shot(raw / f"clip_{clip}_{row}_{i}.png", res))
                drop([lb])
        made.append(sheet(paths, 6, outdir / f"clip_{clip}.jpg", 400, 400))
    r_clip(None)

    # --- the tail pointing four ways --------------------------------------------------------------------------------
    r_rest(objs, js)
    root = next(n for n in js["nodes"] if n.get("name") == "tassel")
    tl = {"d": np.array(g2b(root["extras"]["tail"]["rest_direction"])[:])}
    poses = (("forward (+Z)", (0, -1, 0)), ("Tassel's left (+X)", (1, 0, 0)), ("Tassel's right (-X)", (-1, 0, 0)),
             ("up (+Y)", (0, 0, 1)))
    union = []
    for nm, goal in poses:
        r_pose_tail(objs, tail_dirs_path(tl, np.array(goal, float)))
        union.append(posed_points())
    P = np.concatenate(union)
    res = (900, 900)
    cam = fit_camera(P, (0.75, -0.95, 1.1), res, lens=50, margin=1.06)
    paths = []
    for i, (nm, goal) in enumerate(poses):
        r_pose_tail(objs, tail_dirs_path(tl, np.array(goal, float)))
        lb = screen_label(f"points {nm}", cam, res, 0.0, 0.91, 0.040)
        paths.append(r_shot(raw / f"point_{i}.png", res))
        drop([lb])
    made.append(sheet(paths, 4, outdir / "tail_points.jpg", 600, 600))

    # --- every pivot as small axes (red = the node's +X, green = +Y, blue = +Z, in glTF terms), drawn over the model --
    objs, js = setup()
    W = node_worlds(js)
    groups, clusters = pivot_groups(W)
    white = (0.97, 0.97, 0.97)
    joint_set = set(JOINT_NAMES)
    tail_d = Vector(g2b(root["extras"]["tail"]["rest_direction"])).normalized()
    side_dir = tail_d.cross(Vector((0, 0, 1))).normalized()
    side_dir = -side_dir if side_dir.x > 0 else side_dir
    def group_text(g):
        names = ["tail (skinned mesh)" if n == "tail" else n for n in g["names"]]
        txt = wrap_names(names, 2)
        if any(n.endswith(".ball") for n in names):
            txt += " (turned 15 deg in)"
        return txt

    views = (
        ("parts", (-0.55, -1.0, 0.45), (2400, 1400), posed_points(near=0.09), 60, 1.10),
        ("eye", (0.30, -1.0, 0.45), (2400, 1200),
         posed_points(names={"eye.L.rim", "eye.L.glass", "eye.L.ball", "eyelid.L"}), 85, 1.9),
        ("tail", tuple(side_dir + Vector((0, 0, 0.30))), (2000, 900), posed_points(), 60, 1.06),
    )
    for vname, d, res, P, lens, margin in views:
        cam = fit_camera(P, d, res, lens=lens, margin=margin)
        base = r_shot(raw / f"pivots_{vname}_model.png", res)
        keep = []
        if vname == "parts":
            show = [g for g in groups if not (set(g["names"]) & joint_set) or "tail.root" in g["names"]]
            for g in show:
                ln = 0.010 if any(n.endswith(".ball") for n in g["names"]) else 0.016
                keep.append(axes_object([(g["org"], g["ax"])], ln, "axes_" + g["names"][0]))
            items = []
            for c in clusters:
                names_all = [n for g in c["groups"] for n in g["names"]]
                if set(names_all) & joint_set and "tail.root" not in names_all:
                    continue
                items.append(("\n".join(group_text(g) for g in c["groups"]), c["org"]))
            keep += callouts(cam, res, items, 0.020, 0.60, white)
        elif vname == "eye":
            show = [g for g in groups if g["names"][0].startswith(("eye.L", "eyelid.L"))]
            items = []
            for g in show:
                ball = any(n.endswith(".ball") for n in g["names"])
                keep.append(axes_object([(g["org"], g["ax"])], 0.007 if ball else 0.013, "axes_" + g["names"][0]))
                items.append(("eye.L.ball: the short axes,\nturned 15 deg toward the nose" if ball else
                              wrap_names(g["names"], 2) + ":\nthe long axes", g["org"]))
            keep += callouts(cam, res, items, 0.026, 0.42, white)
        else:
            show = [g for g in groups if set(g["names"]) & joint_set]
            keep.append(axes_object([(g["org"], g["ax"]) for g in show], 0.014, "axes_joints"))
            for k, nm in enumerate(("tail.root", "tail.01", "tail.05", "tail.10", "tail.15", "tail.20")):
                fx, fy = to_frame(cam, W[nm].translation)
                ly = fy + (0.30 if k % 2 == 0 else -0.30)
                keep.append(screen_label(nm, cam, res, fx, ly, 0.042, white))
                keep.append(screen_line(cam, res, (fx, ly - 0.06 if k % 2 == 0 else ly + 0.06), (fx, fy), 2.0, white))
                keep.append(screen_dot(cam, res, (fx, fy), 7.0, white))
        over = overlay_shot(raw / f"pivots_{vname}_overlay.png", keep, res)
        made.append(composite(base, over, outdir / f"pivots_{vname}.png"))
        drop(keep)

    # --- the parts exploded, with their names --------------------------------------------------------------------------
    objs, js = setup()
    off = {"cap": (0, 0.0, 0.21), "knot": (0, 0.03, 0.11), "plug": (-0.08, 0.0, -0.07), "stem": (0.0, 0.08, -0.01),
           "tail": (-0.17, 0.20, 0.07), "bead": (0, 0, 0)}
    for s, sx in (("L", 1), ("R", -1)):
        for k, nm in enumerate((f"eye.{s}.ball", f"eyelid.{s}", f"eye.{s}.rim", f"eye.{s}.glass")):
            off[nm] = (sx * (0.075 + 0.048 * k), -0.03, 0.0)
    for nm, dv in off.items():
        o = objs[nm]
        T = Matrix.Translation(Vector(dv))
        if nm == "tail":
            objs["tail.rig"].matrix_world = T @ objs["tail.rig"].matrix_world
        else:
            o.matrix_world = T @ o.matrix_world
        bpy.context.view_layer.update()
    res = (1800, 1350)
    cam = fit_camera(posed_points(), (-0.35, -1.0, 0.32), res, lens=60, margin=1.10)
    base = r_shot(raw / "parts_exploded_model.png", res)
    keep = []
    for nm in off:
        Pp = posed_points(names={nm})
        fr = np.array([to_frame(cam, p) for p in Pp[::max(1, len(Pp) // 400)]])
        cx = float((fr[:, 0].min() + fr[:, 0].max()) / 2)
        below = nm.endswith((".ball", ".rim")) or nm == "plug"
        y = float(fr[:, 1].min()) - 0.05 if below else float(fr[:, 1].max()) + 0.05
        keep.append(screen_label(nm, cam, res, cx, max(-0.94, min(0.94, y)), 0.024, white))
    over = overlay_shot(raw / "parts_exploded_overlay.png", keep, res)
    made.append(composite(base, over, outdir / "parts_exploded.png"))
    drop(keep)

    # --- each part in its own colour (Workbench) -----------------------------------------------------------------------
    objs, js = setup(sun=False, kind="WORKBENCH")
    sc = bpy.context.scene
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = "MATERIAL"
    sh.show_backface_culling = True
    sh.show_object_outline = True
    palette = {"bead": (0.85, 0.62, 0.25), "cap": (0.25, 0.55, 0.95), "knot": (0.95, 0.92, 0.80),
               "stem": (0.20, 0.75, 0.30), "plug": (0.90, 0.20, 0.60), "tail": (0.55, 0.75, 0.95),
               "mouth": (0.55, 0.06, 0.10)}
    for s in ("L", "R"):
        palette.update({f"eye.{s}.rim": (0.85, 0.30, 0.20), f"eye.{s}.glass": (0.30, 0.90, 0.90),
                        f"eye.{s}.ball": (0.97, 0.97, 0.97), f"eyelid.{s}": (0.60, 0.20, 0.80)})
    for nm, o in objs.items():
        if o.type == "MESH":
            m = bpy.data.materials.new("part_" + nm)
            m.diffuse_color = (*palette.get(nm, (1, 0, 1)), 1)
            o.data.materials.clear()
            o.data.materials.append(m)
    r_rest(objs, js)
    paths = []
    res = (900, 900)
    for nm, d, near in (("front", (-0.35, -1, 0.2), 0.09), ("right", (-1, 0.15, 0.15), 0.09),
                        ("back", (0.6, 0.9, 0.35), 0.13), ("whole", (-0.7, -0.45, 0.5), None)):
        cam = fit_camera(posed_points(near=near), d, res, lens=60, margin=1.08)
        labs = []
        if nm == "whole":
            labs.append(screen_label("bead orange, cap blue, knot cream, stem green,\nplug pink, rims red, glass cyan, "
                                     "eyeballs white,\nlids purple, mouth dark red, tail pale blue", cam, res, 0.0,
                                     -0.80, 0.030,
                                     (0.92, 0.92, 0.92)))
        paths.append(r_shot(raw / f"colours_{nm}.png", res))
        drop(labs)
    made.append(sheet(paths, 4, outdir / "parts_colours.jpg", 600, 600))

    # --- flat black silhouette --------------------------------------------------------------------------------------------
    objs, js = setup(sun=False)
    r_engine("EEVEE", 16, standard=True)
    r_world("studio.exr", 0.0, (1.0, 1.0, 1.0))
    black = flat_mat("black", (0, 0, 0))
    for o in objs.values():
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(black)
    r_clip("idle")
    bpy.context.scene.frame_set(1)
    P = posed_points()
    paths = []
    res = (800, 800)
    for nm, d in (("front", (0, -1, 0)), ("side", (-1, 0, 0)), ("other side", (1, 0, 0)), ("back", (0.02, 1, 0.02)),
                  ("q34", (-0.62, -0.78, 0.1)), ("top", (0, 0, 1))):
        fit_camera(P, d, res, lens=60, margin=1.06)
        paths.append(r_shot(raw / f"silhouette_{nm.replace(' ', '_')}.png", res))
    made.append(sheet(paths, 3, outdir / "silhouette.jpg", 500, 500))
    # the tail's profile at rest, straight from the side (orthographic), as the critics measure it
    r_rest(objs, js)
    P = posed_points()
    fit_camera(P, (-1, 0, 0), (1400, 700), ortho=True, margin=1.04)
    made.append(r_shot(outdir / "tail_profile_rest.png", (1400, 700)))

    # --- the tail as a child sees it while Tassel leads: from the side, the back-side and behind, at 2 m and 4 m (a
    #     60 deg tall game camera, 1920 x 1080), cropped round Tassel and enlarged with its pixels kept; the
    #     concept's tail first ------------------------------------------------------------------------------------------
    objs, js = setup()
    r_clip("idle")
    bpy.context.scene.frame_set(1)
    P = posed_points()
    mid = Vector(((P.min(0) + P.max(0)) / 2).tolist())
    tiles = []
    if CONCEPT.exists():
        con = load_px(CONCEPT)
        H, Wd = con.shape[:2]
        crop = con[H - int(H * 0.75):H - int(H * 0.35), int(Wd * 0.03):int(Wd * 0.43)]
        tiles.append(save_px(resize_px(crop, 600, 400), raw / "child_concept_tail.png"))
    from bpy_extras.object_utils import world_to_camera_view
    for dist in (2.0, 4.0):
        for nm, dvec in (("side", (-1, 0.05, 0.12)), ("back-side", (-0.70, 0.70, 0.15)), ("back", (0.0, 1.0, 0.12))):
            cam = r_aim(mid, dvec, dist, fov_v=CHILD_FOV_V)
            full = r_shot(raw / f"child_{nm}_{dist:.0f}m.png", CHILD_RES)
            bpy.context.view_layer.update()
            uv = np.array([world_to_camera_view(bpy.context.scene, cam, Vector(p))[:2] for p in P[::7]])
            x0, x1 = uv[:, 0].min() * CHILD_RES[0], uv[:, 0].max() * CHILD_RES[0]
            y0, y1 = uv[:, 1].min() * CHILD_RES[1], uv[:, 1].max() * CHILD_RES[1]
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            hw = max((x1 - x0) / 2, 1.5 * (y1 - y0) / 2) * 1.15
            hh = hw / 1.5
            px = load_px(full)
            r0, r1 = int(max(0, cy - hh)), int(min(CHILD_RES[1], cy + hh))
            c0, c1 = int(max(0, cx - hw)), int(min(CHILD_RES[0], cx + hw))
            tiles.append(save_px(resize_px(px[r0:r1, c0:c1], 600, 400, nearest=True), raw / f"child_{nm}_{dist:.0f}m_crop.png"))
            log(f"render: from {dist:.0f} m ({nm}) Tassel with its tail is {x1 - x0:.0f} x {y1 - y0:.0f} px on a "
                f"{CHILD_RES[0]} x {CHILD_RES[1]} screen")
    made.append(sheet(tiles, 4 if len(tiles) == 7 else 3, outdir / "tail_child_views.jpg", 600, 400))

    # --- close-ups: the filler in the V under the face, the turned cap and the bottom knob ----------------------------
    r_clip(None)
    r_rest(objs, js)
    paths = []
    vdir = Vector(lonlat_dir(STAIR[0], STAIR[1]).tolist())
    root = next(n for n in js["nodes"] if n.get("name") == "tassel")
    for nm, target, dvec, dist in (
            ("V under the face", vdir * 0.049, vdir + Vector((0.0, -0.35, 0.25)), 0.16),
            ("face, low", Vector((0, -0.02, -0.01)), Vector((0.15, -1.0, -0.35)), 0.30),
            ("cap", Vector((0.0, 0.0, 0.058)), Vector((-0.45, -0.80, 0.40)), 0.20),
            ("cap from the side", Vector((0.0, 0.0, 0.058)), Vector((-1.0, 0.10, 0.12)), 0.20),
            ("knob", Vector((0.0, 0.0, -0.056)), Vector((-0.35, -0.80, -0.50)), 0.16),
            ("knob from the side", Vector((0.0, 0.0, -0.056)), Vector((1.0, -0.30, -0.10)), 0.16)):
        r_aim(target, dvec, dist, lens=85)
        paths.append(r_shot(raw / f"close_{nm.replace(' ', '_').replace(',', '')}.png", (900, 900)))
    made.append(sheet(paths, 3, outdir / "close_ups.jpg", 600, 600))

    # --- the pale-blue yarn, glow on, in sun and in shade: its saturation and hue where the atlas puts pale blue ----
    view = (-0.85, 0.30, 0.45)
    r_clip("idle")
    bpy.context.scene.frame_set(1)
    P = posed_points(names={"tail"})
    lit = {}
    for light, az in (("sun", -106), ("shade", 74)):
        objs, js = setup(sun=False)
        r_clip("idle")
        bpy.context.scene.frame_set(1)
        r_sun(2.5, 40, az)
        fit_camera(P, view, (1200, 800), lens=60, margin=1.05)
        lit[light] = r_shot(raw / f"blue_{light}.png", (1200, 800))
    objs, js = setup(sun=False)
    r_clip("idle")
    bpy.context.scene.frame_set(1)
    r_engine("EEVEE", 16, standard=True)
    r_world("studio.exr", 0.0, (0.0, 0.0, 0.0))
    black = flat_mat("black", (0, 0, 0))
    mm = bpy.data.materials.new("blue_mask")
    mm.use_nodes = True
    nt = mm.node_tree
    nt.nodes.clear()
    o_ = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tco = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    gu = nt.nodes.new("ShaderNodeMath")
    gu.operation = "GREATER_THAN"
    gu.inputs[1].default_value = REG_BLUE[0]
    gv = nt.nodes.new("ShaderNodeMath")
    gv.operation = "GREATER_THAN"
    gv.inputs[1].default_value = REG_BLUE[1]
    mu = nt.nodes.new("ShaderNodeMath")
    mu.operation = "MULTIPLY"
    nt.links.new(tco.outputs["UV"], sep.inputs[0])
    nt.links.new(sep.outputs[0], gu.inputs[0])
    nt.links.new(sep.outputs[1], gv.inputs[0])
    nt.links.new(gu.outputs[0], mu.inputs[0])
    nt.links.new(gv.outputs[0], mu.inputs[1])
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    nt.links.new(mu.outputs[0], em.inputs["Strength"])
    nt.links.new(em.outputs["Emission"], o_.inputs["Surface"])
    for o in objs.values():
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mm if o.name == "tail" else black)
    fit_camera(P, view, (1200, 800), lens=60, margin=1.05)
    mask_path = r_shot(raw / "blue_mask.png", (1200, 800))
    mask = load_px(mask_path)[..., 0] > 0.9
    blue_info = {"mask_px": int(mask.sum())}
    for light, pth in lit.items():
        rgb = load_px(pth)[..., :3][mask]
        mx, mn = rgb.max(1), rgb.min(1)
        sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
        dd = np.maximum(mx - mn, 1e-6)
        r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
        hue = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
        blue_info[light] = {"saturation_median": round(float(np.median(sat)), 3),
                            "hue_median_deg": round(float(np.median(hue)), 1),
                            "value_median": round(float(np.median(mx)), 3)}
        log(f"render: the pale-blue yarn in {light}, glow on: saturation {np.median(sat):.3f} (median of "
            f"{int(mask.sum())} px), hue {np.median(hue):.0f} deg, brightness {np.median(mx):.2f}")
        if np.median(sat) < 0.15 or not 180 <= np.median(hue) <= 235:
            problem(f"the pale-blue yarn reads {np.median(sat):.2f} saturated at hue {np.median(hue):.0f} deg in {light} "
                    f"(it should stay pale blue: 0.15 or more, about 180 to 235 deg)")
    made.append(sheet([lit["sun"], lit["shade"], mask_path], 3, outdir / "blue_check.jpg", 600, 400))
    (outdir / "blue_check.json").write_text(json.dumps(blue_info, indent=1))

    # --- side by side with the concept: a like view, warm light from behind, the tail in a lazy S --------------------------
    objs, js = setup("sunset.exr", 1.0, (0.93, 0.80, 0.66), rot=140, sun=False)
    r_sun(2.2, 20, 140, (1.0, 0.80, 0.58))
    r_rest(objs, js)
    # in the concept's view the tail leaves the stem to the left, dips and sweeps on with its end lifting; the same
    # S here, made from directions on the screen (sr: screen right, Z: up)
    view = Vector((-0.55, -0.83, 0.02))
    sr = np.array(cam_axes(view)[2][:])
    up = np.array((0, 0, 1.0))
    keys = ((0.0, unit(tl["d"])), (0.22, unit(-0.85 * sr - 0.40 * up)), (0.50, unit(-0.85 * sr - 0.42 * up)),
            (0.75, unit(-0.95 * sr + 0.15 * up)), (1.0, unit(-0.60 * sr + 0.80 * up)))
    dirs = []
    for i in range(TAIL_JOINTS):
        k = i / (TAIL_JOINTS - 1)
        j = max(n for n in range(len(keys) - 1) if keys[n][0] <= k)
        (ka, va), (kb, vb) = keys[j], keys[j + 1]
        dirs.append(slerp_dir(va, vb, float(smoothstep(0, 1, (k - ka) / (kb - ka)))))
    r_pose_tail(objs, dirs)
    res = (1536, 1024)
    fit_camera(posed_points(), view, res, lens=50, margin=1.12)
    ours = r_shot(raw / "concept_match.png", res)
    fit_camera(posed_points(near=0.075), view, (1024, 1024), lens=85, margin=1.10)
    ours_face = r_shot(raw / "concept_match_face.png", (1024, 1024))
    if CONCEPT.exists():
        con = load_px(CONCEPT)
        a = resize_px(con, 1536, 1024)
        b = load_px(ours)
        S = np.full((1024, 1536 * 2 + 12, 4), 0.1, np.float32)
        S[:, :1536] = a
        S[:, 1536 + 12:] = b
        made.append(save_px(S, outdir / "concept_side_by_side.jpg"))
        # the bead close: the concept's bead and knot (cropped) beside ours from the same side
        H, Wd = con.shape[:2]
        x0, x1 = int(Wd * 0.335), int(Wd * 0.645)
        y1, y0 = H - int(H * 0.115), H - int(H * 0.115) - (x1 - x0)   # rows from the bottom
        crop = resize_px(con[max(0, y0):y1, x0:x1], 1024, 1024)
        S = np.full((1024, 1024 * 2 + 12, 4), 0.1, np.float32)
        S[:, :1024] = crop
        S[:, 1024 + 12:] = load_px(ours_face)
        made.append(save_px(S, outdir / "concept_face_side_by_side.jpg"))

    log(f"renders: {len(made)} files in {outdir} ({time.time() - t0:.0f} s)")
    return made


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--work", default="/tmp/tassel-kit")
    ap.add_argument("--renders", default="")
    ap.add_argument("--renders-only", action="store_true")
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--stop-after", default="")
    ap.add_argument("--no-validate", action="store_true")
    args = ap.parse_args(argv)
    out = Path(args.out).resolve()
    work = Path(args.work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    if not args.renders_only:
        build(args, out, work)
    if args.renders:
        render_all(out, Path(args.renders).resolve())
    log("problems:", PROBLEMS if PROBLEMS else "none")
    sys.exit(1 if PROBLEMS else 0)


if __name__ == "__main__":
    main()
