"""Gearling kit: build one Gearling's game file (.glb) from its Tripo model, its parts and its spec.

WHAT IT DOES
  1. Imports the Gearling's game-weight Tripo model (low) and its part labels. The labels come from Tripo's
     segmented model (segment), moved onto the low model by nearest surface when the two meshes differ (the
     segmented model is aligned to the low one first: Tripo may rescale or re-centre a model it imports).
     A low model that already has one node per part needs no segmented model.
  2. Turns it to face glTF forward, scales it to the design's height (every Gearling at one scale, so the ten
     keep their relative sizes), stands it on the floor, splits it into one object per part, deletes the
     parts the spec remakes and caps the holes the split leaves.
  3. Builds the remade parts: the wind-up key (one of ten bow shapes on a shank in a brass collar), simple
     shapes (cylinders, discs, tori, a helix spring, rods, arcs, spheres, boxes, lathes, panels, flat
     extrusions), and anything the Gearling's own module builds.
  4. Adds the shared face kit: the same round, glossy black eyes and brass eyelids on every Gearling, placed
     by the spec, each eyelid on its own hinge so all ten share one blink.
  5. Puts every part's pivot (object origin) at its joint with simple local axes, in one hierarchy under a
     root node at the floor centre; adds the collision shape, the carry spot and the chirp node; keeps
     Tripo's baked textures (one set, at most 1024 px) and gives remade parts plain PBR materials.
  6. Adds reference test clips (key_turn, blink, move, and perch when the spec has a perch pose) as node
     animations, writes the glTF extras, exports, runs gltf-transform validate, and prints the file's size
     and triangle count, with every limit the kit sets checked.
  7. With --renders DIR, renders the exported file: a turnaround, an exploded view with part names, every
     pivot as small axes, a motion strip per clip, and flat black silhouettes.

RUN (Blender 5.2; always --factory-startup)
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      --python tools/art/gearling_kit.py -- SPEC [options]

  SPEC             a slug (cubby: art/3d/gearlings/specs/cubby.json) or the path of a spec file
  --out GLB        output file (default art/3d/gearlings/<slug>.glb)
  --renders DIR    render the exported file into DIR
  --inspect DIR    don't build: render the low model coloured by Tripo's parts with their names
                   (DIR/inspect.png) and, when the spec has label rules, coloured by its labels
                   (DIR/inspect-labels.png); write DIR/inspect.json with every part's and label's box in kit
                   centimetres. For writing a spec: run it first with only "source" filled in.
  --blend FILE     also save the built scene as a .blend
  --no-validate    skip gltf-transform validate
  --size PX        render size (default 512)
  The exit code is 0 when the file was written with no errors, 1 when a check failed (the file is still
  written so it can be looked at), 2 when the spec or a source file can't be used.

CONVENTIONS (glTF terms, which is what engines read)
  Units are metres. +Y is up, +Z is the Gearling's forward (where its face looks), +X is the Gearling's own
  left (on the right of the picture when you face it). The root node, named after the id (gearling.01), sits
  at the floor centre with no rotation or scale; code moves and turns the root. Every part is its own node
  named for movement by code, and its origin is its joint. Each moving part turns about one of its own local
  axes, or moves along one of its parent's axes; the node's transform in the file is its rest pose, and the
  motion goes on top of it (node rotation = rest rotation x axis rotation). Angles follow the right-hand rule:
    rotation about +X by a positive angle tips the top forward (+Y toward +Z);
    rotation about +Y by a positive angle turns the front toward the Gearling's left (+Z toward +X);
    rotation about +Z by a positive angle lifts its left side, leaning it to its right (+X toward +Y).
  Part names and their axes:
    body           pivot at its joint (the axle it tilts on, the centre of its rockers, the top of its spring);
                   tilts about local X, leans or rocks side to side about local Z, turns about local Y
    head           neck joint; nods about local X, tilts about local Z
    wheel.*        wheel centre on the axle, local X along the axle; spins about local X, positive = rolling
                   forward. A steering wheel sits under a joint node that turns about local Y.
    leg.*, foot.*  hinge at the top; swings about local X, positive = the foot swings back (toward -Z)
    key-collar     where the key meets the body, local +Y along the shank pointing out of the body; static.
                   It is the key's frame, so code can treat the key alone.
    key            same origin as its collar, rest rotation zero; turns about local Y
                   (positive = counter-clockwise seen from the bow end)
    eye.L, eye.R   eye centre, local +Z out of the face, local X along the eyelid hinge; static
    eyelid.L/.R    child of its eye, same origin; rotates about local X. Its angle is the whole rotation:
                   0 = fully open, extras eyelids.closed_deg (the same for every Gearling) = fully closed,
                   extras eyelids.rest_deg = this Gearling's own lids. One blink: from the lid's current
                   angle (rest_deg at rest, or what a perch pose holds it at) to closed and back to that angle.
    spring         origin at its bottom, local +Y along its length; squashes and stretches by scaling local Y
    pendulum       its hinge; swings about local Z, folds about local X
    sail, mast     the mast foot; swings about local Y, folds about local X
    canopy*        the hub or the rib hinge; panels tip about their local X
    <slug>.collision  a simple low mesh for collision only, child of the root, never drawn (its material is
                   fully transparent, so a stock viewer that ignores extras.render doesn't draw it either)
    carry-spot     empty where Plum's bun sits, local +Y up from the surface, child of the part it rides on
    chirp          empty where the Gearling's sound comes from
  Every node holds extras: part (its name), kind, source (tripo, remade, module, face-kit or kit) and motion:
  every axis it moves about in any clip. Named entries (nod, lean, tilt...) only describe the movement; the
  axis letter is what code uses. "rotate", "move" and "scale" add the clips' other channels (one letter, or a
  list when there are several), and {} means the node never moves by itself. The root's extras hold id,
  name, slug, motion_family, personality, chirp_sound, sounds, perch_pose (with each node's ease_s),
  perch_leave, parts, key, eyelids, clips (each clip's channels, so code can rebuild it), sizes, conventions
  and where the file came from. Each animation's extras say reference_only: engines move the parts by code,
  and the clips only show the intended motion.

SPEC FILE (art/3d/gearlings/specs/<slug>.json)
  Lengths are centimetres in the design's scale, in kit axes: x = the Gearling's left, y = up, z = forward,
  origin at the floor centre (after the Tripo model is turned, scaled and stood on the floor). Paths are
  relative to the repo (aetherwild/) unless absolute. A POINT is [x, y, z]; "@NAME.WHERE", a place on a
  built part or a label's box (built parts are looked up first, then the spec's labels, then Tripo's own part
  names such as tripo_part_12; a removed label stays usable), where WHERE is center, top, bottom, front, back,
  left, right, min or max; or {"at": POINT, "offset": [dx, dy, dz], "x": .., "y": .., "z": ..} (x, y, z
  replace single coordinates).
  AXES is {"x": [..], "y": [..], "z": [..]} with any two given (kit vectors; the first given is kept exact);
  without it a part's axes are the root's.

  id, name, slug       the design's id, name and slug (gearling.01, Cubby, cubby); they must match the ten
                       designs unless "test": true
  motion_family        wheels, legs, rocking, spring or float
  height_cm            the design's height to the top of the body (keys and anything in height_excludes not
                       counted)
  height_excludes      parts and labels left out of the height and the fit, besides the key, the key-collar and
                       old-key (the usual label for Tripo's own key), which are always left out; list anything
                       else the design's height doesn't count, such as Tock's pendulum or Tripo's copy of it
  source               the Tripo model:
    low                game-weight model (.glb)                                     required
    segment            Tripo's segmented model (.glb)                               optional
    forward            the axis the face looks along in the source files: +x, -x, +z or -z (default +x,
                       Tripo's export orientation)
    turn_deg           a further turn about the vertical after forward, for a model whose face looks a little
                       off the axis (positive turns the face toward the Gearling's left; default 0)
    labels             {segment node name or low node name: label}. A label is a part name (wheel.L) or a
                       name for something removed (old-key).
    unlisted           label for faces nearest an unlisted segment node (default "body")
    regions            rules that relabel faces by place, for when Tripo's parts don't match the parts you
                       need; applied in order after "labels" (a later rule wins):
                       {"label": L, "box": [[x0, y0, z0], [x1, y1, z1]]} or
                       {"label": L, "sphere": [x, y, z], "radius_cm": r}, in kit cm (after the turn, scale and
                       floor; the fit is redone after the rules), with optional "of": [labels] (only faces that
                       carry one of these labels) and "whole": true (take whole Tripo parts whose box centre is
                       inside, instead of single faces by their centre)
    split_x            {label: [right_name, left_name]}: split one label by the sign of kit x (after the regions)
    remove             labels deleted from the model (remade instead); their boxes stay as anchors
    fit                {"labels": [...], "height_cm": N}: scale so these labels span N cm in height
                       (default: every label not in height_excludes, to height_cm)
    floor_centre       [x, z] in cm after scaling, or "fit" (default: the middle of the fit labels' box)
    cap_holes          close the holes the split leaves (default true)
    max_texture        largest texture side in px (default 1024)
  materials            {name: {"like": LIBRARY_NAME, "color": "#rrggbb", "metallic": m, "roughness": r}}.
                       The library (plain values, no textures): brass, pewter, copper, tin, verdigris, wood,
                       birch, walnut, stone, wool, canvas, paint, leather, eye-glass, smile.
  parts                {name: PART}. Every kept label is a part of the same name; give it an entry for its
                       pivot and parent. A PART has:
    pivot              POINT where its origin goes (its joint); default: the middle of its box
    axes               AXES of its local frame
    parent             a part name or "root" (default: "body", and "root" for body itself)
    kind               a word for engines (wheel, leg, spring...; default from the name)
    motion             free-form, copied to the node's extras, e.g. {"spin": "x"} or {"rotate": "z"}
    extras             free-form, copied to the node's extras
    and, for a remade part, one of:
    shapes             a list of SHAPEs joined into this part
    build              the name of a function in the Gearling's module: build(kit, ctx, name, part) returns
                       a list of mesh objects (kit world coordinates via kit.B) or {name: {"objects": [...],
                       "pivot": POINT, "axes": AXES, "parent": ..., "motion": ...}} for several parts
    empty: true        a joint node with no mesh (a steering pivot, a hinge frame)
  SHAPE                {"shape": TYPE, "material": NAME, ...} with TYPE one of
    cylinder           from, to (POINTs), radius, [radius_to], [segments], [bevel]
    disc               center, axis, radius, thickness, [bevel], [segments]
    torus              center, axis, radius, tube, [segments], [sides], [arc_deg], [start] (a direction)
    spring             from, to, radius, wire, turns, [segments_per_turn], [sides], [flat_ends]
    rod                points (a list of POINTs), radius (or radii), [sides], [closed]
    arc                center, axis, start (a direction), angle_deg, radius, tube, [segments], [sides]
    sphere             center, radius (or [rx, ry, rz]), [segments], [rings]
    box                center, size [sx, sy, sz], [bevel], [axes]
    lathe              base, axis, profile [[r, h], ...] (closed if the first and last points have r 0 or
                       "closed": true), [segments], [start] (a direction)
    panel              points (a list of POINTs, a convex outline), thickness, [bulge] (cm the middle bows out
                       along the outline's normal), [rings]
    extrude            center, outline [[u, v], ...] or bow (one of the ten), u, v (directions), thickness,
                       [bevel], [size]
    every shape takes [smooth_deg] (edges sharper than this stay sharp; default 40)
  key                  the wind-up key:
    bow                rounded_square, crescent_moon, tulip, ring, acorn, heart, fish_tail, dog_bone, clover or
                       violin_scroll
    on                 the part it sits on and moves with (default body)
    at, dir            a POINT near the surface and the shank's direction out of the body (kit vector)
    snap               true: slide "at" along -dir onto the surface of "on" (default true)
    size_cm            the bow's largest side (default 7); thickness_cm (default 0.16 x size)
    shank_cm, shank_radius_cm, collar_radius_cm, collar_cm   (defaults 2.4, 0.5, 1.3, 1.0)
    roll_deg           turns the bow about the shank; 0 = the bow faces sideways (seen flat from the side)
    material, shank_material, cap_material (acorn), collar_material (default brass)
    params             bow-shape tweaks: band (loop width as a fraction of the size), turns (scroll)
    turn               the key_turn clip: {"seconds": s, "turns": n, "steps": k, "hold": f} (steps > 0 turns in
                       k clicks with a pause of fraction f) or {"wave": "pulse"} (speed rises and falls)
  face                 the shared face kit:
    on                 the part the face is on (default body)
    eyes               {"x": half the spacing, "y": height, "z": where the ray starts (default in front of
                       the part), "look": 0..1 (0 = eyes follow the surface, 1 = straight ahead; default 0.5),
                       "tilt_deg": slant of both lids (mirrored), "snap": true}
    lids               {"rest_deg": this Gearling's own lid angle, 0 = wide open (default 30),
                       "material": the lids' material (default brass; a Gearling with its own brass names it)}
    smile              optional {"y": height, "width_cm": w, "drop_cm": d, "radius_cm": r, "material": m}
  carry_spot           {"at": POINT, "parent": part, "snap": "down" (drop onto the parent's surface) or false,
                       "seat": optional {"margin_cm", "flat_cm", "falloff_cm", "edge_cm", "refine_cm"}: a shallow
                       level seat pressed into the parent round the spot (snap false, "at" on the surface; see
                       carve_carry_seat)}. Every build checks the spot with the buns in carry_check (carry_check)
  carry_check          optional {"buns_cm": [[width, height], ...]}: the buns the carry spot is checked with
                       (default the motion critic's two, 4 x 2.5 and 5.6 x 3.5 cm in the game)
  chirp                {"at": POINT, "parent": part}
  collision            optional {"shape": "cylinder", "radius_cm": r, "height_cm": h, "center": [x, z],
                       "bottom_cm": y} or {"shape": "box", "size_cm": [sx, sy, sz], "center": POINT}; values left out
                       are fitted round the parts (keys and height_excludes not counted; "include": [parts] adds
                       height_excludes parts back into the fit, such as ears that stick out to the sides); with no
                       collision entry, the smaller of the fitted box and the fitted cylinder
  sounds               {"chirp": "chirp.gearling.01", ...} (default chirp: chirp.gearling.NN for the id)
  personality          free-form values for code, copied to the root's extras (the kit names stride, bounce,
                       hop height and idle style; use metres, e.g. stride_m, bounce_m, hop_height_m, idle_style)
  perch_pose           {part: {"rotate_deg": {"x": deg}, "move_cm": {"y": cm}, "scale": {"y": f},
                       "ease_s": [t0, t1]}}, relative to the rest pose; written to the extras in metres and shown
                       as the 1 s "perch" clip, where each node eases (smoothstep) into its pose from t0 to t1 s
                       (default 0 to 0.5) and holds; staggered times give the order. Turns about two or more
                       axes apply in the order listed (each about the local axis the one before left), and the
                       extras repeat that order as the list rotate_order
  perch_leave_note     optional: how the Gearling leaves its perch (default: the eases run backwards)
  clips                optional overrides of the reference clips: {"move": CLIP, "key_turn": CLIP}. A CLIP is
                       {"seconds": s, "channels": [CHANNEL, ...]}; a CHANNEL is {"node": part, and one of
                       "rotate": axis (about the node's own axis) with "turns": n (steady, or "steps": k with
                       "hold": f) or "deg": amplitude; "move": axis (along the parent's axis) with "cm";
                       "scale": axis with "amount" (0.2 = 20% longer), plus "wave": sin | bounce | pulse,
                       "cycles": n, "phase": 0..1}. Several channels on one node apply in list order, each
                       turn about the node's local axis after the turns before it
  module               optional path of the Gearling's module (default tools/art/gearlings/<slug>.py if it
                       exists). Hooks, all optional: after_tripo(kit, ctx), after_parts(kit, ctx),
                       before_export(kit, ctx), and the build functions parts name. kit is this tool (use its
                       helpers: kit.B(point) -> Blender coordinates, kit.mesh_object(name, pieces),
                       kit.shape(spec), kit.material(name), kit.bow_loops(...)); ctx has spec, slug, parts,
                       anchors, point(), snap(), problems. Don't import gearling_kit in a module.

  One complete example (Cubby):
  {
    "id": "gearling.01", "name": "Cubby", "slug": "cubby", "motion_family": "wheels", "height_cm": 40,
    "source": {
      "low": "art/3d/source/tripo/gearlings/cubby/low/model.glb",
      "segment": "art/3d/source/tripo/gearlings/cubby/segment/model.glb",
      "forward": "+x",
      "labels": {"tripo_part_0": "body", "tripo_part_1": "wheel.L", "tripo_part_2": "wheel.R",
                 "tripo_part_3": "old-key", "tripo_part_4": "old-eyes"},
      "unlisted": "body",
      "remove": ["old-key", "old-eyes"]
    },
    "materials": {"verdigris-copper": {"like": "verdigris", "color": "#7FAE96"}},
    "parts": {
      "body": {"pivot": {"at": "@wheel.L.center", "x": 0}, "parent": "root", "motion": {"rotate": "x"}},
      "wheel.L": {"pivot": "@wheel.L.center", "parent": "root", "kind": "wheel", "motion": {"spin": "x"}},
      "wheel.R": {"pivot": "@wheel.R.center", "parent": "root", "kind": "wheel", "motion": {"spin": "x"}}
    },
    "key": {"bow": "rounded_square", "on": "body", "at": [0, 22, -10], "dir": [0, 0, -1], "size_cm": 7,
            "material": "pewter", "turn": {"seconds": 2, "turns": 1, "steps": 4, "hold": 0.5}},
    "face": {"on": "body", "eyes": {"x": 5.5, "y": 26, "look": 0.6}, "lids": {"rest_deg": 30}},
    "carry_spot": {"at": [0, 40, 0], "parent": "body", "snap": "down"},
    "chirp": {"at": [0, 22, 12], "parent": "body"},
    "sounds": {"chirp": "chirp.gearling.01"},
    "personality": {"stride_m": 0.3, "bounce_m": 0.0, "hop_height_m": 0.0, "idle_style": "parks square, nods"},
    "perch_pose": {"body": {"rotate_deg": {"x": 0}}},
    "clips": {"move": {"seconds": 1.0, "channels": [
      {"node": "wheel.L", "rotate": "x", "turns": 1}, {"node": "wheel.R", "rotate": "x", "turns": 1},
      {"node": "body", "rotate": "x", "deg": 3, "cycles": 1},
      {"node": "key", "rotate": "y", "turns": 1, "steps": 4, "hold": 0.5}]}}
  }
  Every number and word in this example (places, sizes, personality, clips, Tripo part names) is a placeholder
  that shows the format. A real spec takes its places from --inspect and the built renders, and its personality
  values and motion from the lead and the settled design; the kit only copies them into the file.
"""
import argparse
import colorsys
import importlib.util
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

KIT_VERSION = 1
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
CM = 0.01            # one design centimetre in Blender metres
FPS = 30
GAME_SCALE = 0.8     # game metres per design metre, the same for all ten: knee-high beside the 1.25 m Skywright
                     # (the designs' 40-46 cm bodies become 32-37 cm; lead's choice, 2026-10-27)

# The ten settled designs (/Users/tony.guillaro/ai-runs/gearlings/designs.json): id -> name, slug, family, bow
DESIGNS = {
    "gearling.01": ("Cubby", "cubby", "wheels", "rounded_square"),
    "gearling.02": ("Yawn", "yawn", "legs", "crescent_moon"),
    "gearling.03": ("Champ", "champ", "rocking", "tulip"),
    "gearling.04": ("Boing", "boing", "spring", "ring"),
    "gearling.05": ("Dandy", "dandy", "float", "acorn"),
    "gearling.06": ("Nugget", "nugget", "rocking", "heart"),
    "gearling.07": ("Zoom", "zoom", "wheels", "fish_tail"),
    "gearling.08": ("Wag", "wag", "legs", "dog_bone"),
    "gearling.09": ("Hike", "hike", "legs", "clover"),
    "gearling.10": ("Tock", "tock", "wheels", "violin_scroll"),
}
FAMILIES = ("wheels", "legs", "rocking", "spring", "float")
BOWS = ("rounded_square", "crescent_moon", "tulip", "ring", "acorn", "heart", "fish_tail", "dog_bone", "clover",
        "violin_scroll")

# The kit's limits in game metres (kit/m1-roost.yaml assets.details.sizes and assets.budget; the designs'
# variety note), all at GAME_SCALE
MIN_HEIGHT_M = 0.28
MAX_HEIGHT_M = 0.40
MAX_WIDTH_M = 0.36
PERCH_FOOTPRINT_M = 0.32
TRIS_AIM = (5000, 10000)
ALWAYS_EXCLUDED = ("key", "key-collar", "old-key")   # never counted in the height or the fit
TEXTURE_PX = 1024

# The shared face kit: the same on all ten
EYE_RADIUS_CM = 2.0
EYE_PROUD = 0.38           # share of the eye's diameter that stands out of the surface: set in like a
                           # teddy-bear eye (was 0.6, which read as stuck-on beads in profile; DC-12)
LID_GAP_CM = 0.07
LID_THICK_CM = 0.26
LID_SPAN_DEG = 190.0       # the lid shell's reach, from its front edge over the top
LID_OPEN_EDGE_DEG = 72.0   # front edge's angle above the eye's forward axis at rotation 0 (wide open)
LID_CLOSED_DEG = 162.0     # rotation that closes the lid (front edge just below the eye)
LID_REST_DEFAULT = 30.0
BLINK = ((0.0, 0.0), (0.09, 1.0), (0.15, 1.0), (0.36, 0.0))  # (seconds, how closed); the shared blink

# Plain PBR materials for remade parts: sRGB colour, metallic, roughness (satin and matte, never shiny plastic)
MATERIALS = {
    "brass": ("#C49A52", 1.0, 0.34),
    "pewter": ("#A6A8A5", 1.0, 0.44),
    "copper": ("#C27B55", 1.0, 0.38),
    "tin": ("#C5C8C9", 1.0, 0.40),
    "verdigris": ("#7FAE98", 0.0, 0.72),
    "wood": ("#C49A62", 0.0, 0.58),
    "birch": ("#DFCDAA", 0.0, 0.60),
    "walnut": ("#5B3C27", 0.0, 0.52),
    "stone": ("#6E737A", 0.0, 0.86),
    "wool": ("#E6DCC8", 0.0, 0.95),
    "canvas": ("#ECE7DB", 0.0, 0.90),
    "paint": ("#B5462F", 0.0, 0.52),
    "leather": ("#6E4529", 0.0, 0.68),
    "eye-glass": ("#050505", 0.0, 0.07),
    "smile": ("#2B1E17", 0.0, 0.70),
}


def log(*a):
    print("KIT", *a, flush=True)


class Problems:
    """Everything the run found, printed together at the end."""

    def __init__(self):
        self.items = []

    def error(self, msg):
        self.items.append(("ERROR", msg))
        log("ERROR", msg)

    def warn(self, msg):
        self.items.append(("WARN", msg))
        log("WARN", msg)

    def info(self, msg):
        self.items.append(("INFO", msg))

    def count(self, level):
        return sum(1 for lv, _ in self.items if lv == level)


class SpecError(Exception):
    pass


# =========================================================================================== coordinates
# Kit coordinates are glTF axes in centimetres (x left, y up, z forward). Blender works in metres with
# +Z up and the Gearling facing -Y; the exporter turns Blender (x, y, z) into glTF (x, z, -y).

def B(p):
    """Kit point (cm, glTF axes) -> Blender point (m)."""
    return Vector((p[0] * CM, -p[2] * CM, p[1] * CM))


def K(v):
    """Blender point (m) -> kit point (cm), as a list."""
    return [v[0] / CM, v[2] / CM, -v[1] / CM]


def Bd(d):
    """Kit direction -> Blender direction (unit)."""
    v = Vector((d[0], -d[2], d[1]))
    return v.normalized() if v.length > 1e-12 else v


def Kd(v):
    return [v[0], v[2], -v[1]]


KIT_TO_BLENDER_LOCAL = Matrix(((CM, 0, 0, 0), (0, 0, -CM, 0), (0, CM, 0, 0), (0, 0, 0, 1)))


def frame_matrix(origin_cm, x_axis, y_axis, z_axis):
    """Blender world matrix of a node at a kit point whose glTF local axes are these kit vectors."""
    bx = Bd(x_axis)
    by = Bd(y_axis)
    bz = Bd(z_axis)
    m = Matrix.Identity(4)
    # Blender local X = glTF local X, Blender local Y = -(glTF local Z), Blender local Z = glTF local Y
    for r in range(3):
        m[r][0] = bx[r]
        m[r][1] = -bz[r]
        m[r][2] = by[r]
    m.translation = B(origin_cm)
    return m


def kit_axes(spec_axes, default=None):
    """AXES spec -> orthonormal kit (x, y, z) vectors."""
    if not spec_axes:
        return default or ([1, 0, 0], [0, 1, 0], [0, 0, 1])
    given = [(k, Vector(spec_axes[k]).normalized()) for k in ("x", "y", "z") if k in spec_axes]
    if len(given) < 2:
        raise SpecError(f"axes needs two of x, y, z: {spec_axes}")
    (k1, a1), (k2, a2) = given[0], given[1]
    names = {"x": 0, "y": 1, "z": 2}
    ax = [None, None, None]
    ax[names[k1]] = a1
    # remove a1's part from a2, then the third by the right-hand rule
    a2 = (a2 - a1 * a2.dot(a1)).normalized()
    ax[names[k2]] = a2
    missing = ({0, 1, 2} - {names[k1], names[k2]}).pop()
    if missing == 0:
        ax[0] = ax[1].cross(ax[2])
    elif missing == 1:
        ax[1] = ax[2].cross(ax[0])
    else:
        ax[2] = ax[0].cross(ax[1])
    return tuple(list(a) for a in ax)


def basis_from(z_axis, up=(0, 1, 0)):
    """Kit axes (x, y, z) with z along z_axis and y as close to 'up' as possible."""
    z = Vector(z_axis).normalized()
    upv = Vector(up)
    if abs(z.dot(upv)) > 0.999:
        upv = Vector((0, 0, 1)) if abs(z[2]) < 0.9 else Vector((1, 0, 0))
    x = upv.cross(z).normalized()
    y = z.cross(x).normalized()
    return list(x), list(y), list(z)


# ============================================================================================ spec
def natural_key(s):
    """Sort key that puts tripo_part_2 before tripo_part_10."""
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", str(s))]


def resolve_path(p, base=None):
    if not p:
        return None
    p = os.path.expanduser(p)
    if os.path.isabs(p):
        return p
    return os.path.normpath(os.path.join(base or REPO, p))


def load_spec(arg, problems):
    path = arg
    if not arg.endswith(".json") and os.sep not in arg:
        path = os.path.join(REPO, "art", "3d", "gearlings", "specs", arg + ".json")
    path = resolve_path(path, os.getcwd())
    if not os.path.exists(path):
        raise SpecError(f"no spec file at {path}")
    with open(path) as f:
        spec = json.load(f)
    spec["_path"] = path
    test = bool(spec.get("test"))
    for k in ("id", "name", "motion_family", "height_cm"):
        if k not in spec:
            raise SpecError(f"the spec needs '{k}'")
    spec.setdefault("slug", spec["name"].lower())
    d = DESIGNS.get(spec["id"])
    if d:
        name, slug, family, bow = d
        if (spec["name"], spec["slug"]) != (name, slug):
            problems.error(f"id {spec['id']} is {name} ({slug}), but the spec says {spec['name']} ({spec['slug']})")
        if spec["motion_family"] != family:
            problems.warn(f"{name}'s motion family in the designs is {family}, the spec says {spec['motion_family']}")
        kb = (spec.get("key") or {}).get("bow")
        if kb and kb != bow:
            problems.warn(f"{name}'s key in the designs is {bow}, the spec says {kb}")
    elif not test:
        raise SpecError(f"unknown id {spec['id']} (one of {', '.join(DESIGNS)}, or set \"test\": true)")
    if spec["motion_family"] not in FAMILIES:
        raise SpecError(f"motion_family must be one of {FAMILIES}")
    if "source" not in spec or "low" not in spec["source"]:
        raise SpecError("the spec needs source.low (the game-weight Tripo model)")
    for k in ("low", "segment"):
        if spec["source"].get(k):
            p = resolve_path(spec["source"][k])
            if not os.path.exists(p):
                raise SpecError(f"source.{k} not found: {p}")
    if "key" not in spec:
        problems.error("the spec has no key (every Gearling has a wind-up key)")
    elif spec["key"].get("bow") not in BOWS:
        raise SpecError(f"key.bow must be one of {BOWS}")
    if "face" not in spec:
        problems.error("the spec has no face (every Gearling wears the shared face kit)")
    for k in ("carry_spot", "chirp"):
        if k not in spec:
            problems.error(f"the spec has no {k}")
    pers = spec.get("personality") or {}
    named = {"stride": "stride", "bounce": "bounce", "hop": "hop height", "idle": "idle style"}
    for stem, words in named.items():
        if not any(k.startswith(stem) for k in pers):
            problems.warn(f"personality has no {words} value (the kit names stride, bounce, hop height and idle style)")
    spec["height_excludes"] = list(dict.fromkeys(list(spec.get("height_excludes") or []) + list(ALWAYS_EXCLUDED)))
    spec.setdefault("parts", {})
    spec.setdefault("materials", {})
    sounds = spec.setdefault("sounds", {})
    if "chirp" not in sounds and d:
        sounds["chirp"] = "chirp." + spec["id"]
    return spec


# ======================================================================================= blender basics
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start = 0
    sc.frame_end = 60
    return sc


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def remove_object(o):
    data = o.data
    bpy.data.objects.remove(o, do_unlink=True)
    if data is not None and getattr(data, "users", 1) == 0:
        if isinstance(data, bpy.types.Mesh):
            bpy.data.meshes.remove(data)
        elif isinstance(data, bpy.types.Curve):
            bpy.data.curves.remove(data)


def mesh_np(obj, world=True):
    """(vertex positions (n,3), polygon vertex index lists) of a mesh object."""
    me = obj.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    if world:
        mw = np.array(obj.matrix_world)
        co = co @ mw[:3, :3].T + mw[:3, 3]
    return co


def face_centres(obj):
    me = obj.data
    c = np.empty(len(me.polygons) * 3, dtype=np.float64)
    me.polygons.foreach_get("center", c)
    c = c.reshape(-1, 3)
    mw = np.array(obj.matrix_world)
    return c @ mw[:3, :3].T + mw[:3, 3]


def bvh_of(objs):
    """One BVH over several mesh objects in world space, and each polygon's owner index."""
    verts = []
    polys = []
    owner = []
    for oi, o in enumerate(objs):
        base = len(verts)
        mw = o.matrix_world
        verts.extend(mw @ v.co for v in o.data.vertices)
        for p in o.data.polygons:
            polys.append([base + i for i in p.vertices])
            owner.append(oi)
    return BVHTree.FromPolygons(verts, polys, all_triangles=False), np.array(owner, dtype=np.int64)


def world_box(objs):
    lo = np.full(3, np.inf)
    hi = np.full(3, -np.inf)
    for o in objs:
        if o.type != "MESH" or not len(o.data.vertices):
            continue
        co = mesh_np(o)
        lo = np.minimum(lo, co.min(0))
        hi = np.maximum(hi, co.max(0))
    return lo, hi


def tri_count(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def set_smooth(me, angle_deg=40.0):
    if not len(me.polygons):
        return
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    try:
        me.set_sharp_from_angle(angle=math.radians(angle_deg))
    except Exception:
        pass
    me.update()


def apply_world(o):
    """Bake an object's world matrix into its mesh and clear its parent."""
    if o.data.users > 1:
        o.data = o.data.copy()
    o.data.transform(o.matrix_world)
    o.parent = None
    o.matrix_world = Matrix.Identity(4)


def set_frame(obj, M):
    """Move an object's origin to world matrix M without moving its geometry (object must be unparented)."""
    if obj.type == "MESH":
        cur = obj.matrix_world.copy()
        obj.data.transform(M.inverted() @ cur)
    obj.matrix_world = M


def join_objects(objs, name):
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, import_shading="NORMALS")
    new = [o for o in bpy.data.objects if o not in before]
    shapes = set()
    for o in new:
        if o.type == "ARMATURE":
            for pb in o.pose.bones:
                if pb.custom_shape:
                    shapes.add(pb.custom_shape)
                    pb.custom_shape = None
    keep = []
    for o in new:
        if o.type == "MESH" and (o in shapes or (o.name.startswith("Icosphere") and (o.hide_get() or o.hide_render))):
            remove_object(o)  # the importer's hidden bone-shape sphere
            continue
        keep.append(o)
    return keep


# ============================================================================================ materials
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


_SPEC_MATERIALS = {}


def material(name):
    """A plain PBR material from the spec's materials or the library (made once, shared by every part)."""
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    entry = _SPEC_MATERIALS.get(name)
    if entry is not None:
        base = MATERIALS.get(entry.get("like", ""), ("#808080", 0.0, 0.6))
        color = entry.get("color", base[0])
        metallic = entry.get("metallic", base[1])
        rough = entry.get("roughness", base[2])
    elif name in MATERIALS:
        color, metallic, rough = MATERIALS[name]
    else:
        raise SpecError(f"unknown material '{name}' (add it to the spec's materials or use one of {list(MATERIALS)})")
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*hex_rgb(color), 1.0)
    bsdf.inputs["Metallic"].default_value = float(metallic)
    bsdf.inputs["Roughness"].default_value = float(rough)
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    m.use_backface_culling = True
    m["kit_material"] = True
    return m


# ========================================================================================= mesh building
def mesh_object(name, pieces, frame=None, smooth_deg=40.0, local=False):
    """A mesh object from pieces [(verts in kit cm, faces, material name)], coordinates in kit world space,
    or in a node's kit-local space when local=True (then frame is the node's Blender world matrix)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    mats = []
    for verts, faces, matname in pieces:
        if matname not in mats:
            mats.append(matname)
        mi = mats.index(matname)
        sub = bmesh.new()
        if local:
            vs = [sub.verts.new(KIT_TO_BLENDER_LOCAL @ Vector(v)) for v in verts]
        else:
            vs = [sub.verts.new(B(v)) for v in verts]
        for f in faces:
            try:
                face = sub.faces.new([vs[i] for i in f])
                face.material_index = mi
            except ValueError:
                pass
        bmesh.ops.remove_doubles(sub, verts=sub.verts, dist=1e-6)
        tmp = bpy.data.meshes.new("tmp")
        sub.to_mesh(tmp)
        sub.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for mn in mats:
        me.materials.append(material(mn))
    set_smooth(me, smooth_deg)
    o = link(bpy.data.objects.new(name, me))
    if frame is not None:
        o.matrix_world = frame
    return o


def curve_to_pieces(cu, name):
    """Evaluate a curve datablock to (verts, faces) in its own coordinates."""
    ob = link(bpy.data.objects.new(name, cu))
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    verts = [tuple(v.co) for v in bm.verts]
    bm.verts.index_update()
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.meshes.remove(me)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(cu)
    return verts, faces


def flat_solid(loops, thickness, bevel, resolution=1):
    """Closed 2D loops (cm, in u-v) extruded along w by 'thickness' with rounded edges of 'bevel'.
    The loops should already be shrunk by 'bevel' (the bevel grows them back). Returns (verts, faces) in
    (u, v, w)."""
    cu = bpy.data.curves.new("flat", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    for attr, val in (("fill_rule", "EVEN_ODD"), ("fill_solver", "CDT")):
        try:
            setattr(cu, attr, val)
        except Exception:
            pass
    cu.extrude = max(thickness / 2 - bevel, 0.0)
    cu.bevel_depth = bevel
    cu.bevel_resolution = resolution
    cu.use_fill_caps = True
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (u, v) in zip(sp.points, loop):
            p.co = (float(u), float(v), 0.0, 1.0)
        sp.use_cyclic_u = True
    return curve_to_pieces(cu, "flat")


def tube_pieces(points, radius, resolution=1, caps=True, radii=None, closed=False):
    """A round tube along kit points (cm). Returns (verts, faces) in kit coordinates."""
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_mode = "ROUND"
    cu.bevel_depth = radius
    cu.bevel_resolution = resolution
    cu.use_fill_caps = caps and not closed
    cu.twist_mode = "MINIMUM"
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for i, (p, q) in enumerate(zip(sp.points, points)):
        p.co = (float(q[0]), float(q[1]), float(q[2]), 1.0)
        if radii is not None:
            p.radius = radii[i] / radius
    sp.use_cyclic_u = closed
    return curve_to_pieces(cu, "tube")


def lathe_pieces(profile, segments=24, closed=None):
    """Revolve [(r, h), ...] about the local y axis. Returns (verts, faces) in (x, y, z) with y the axis."""
    prof = [(max(float(r), 0.0), float(h)) for r, h in profile]
    if closed is None:
        closed = False
    verts = []
    faces = []
    rings = []
    for r, h in prof:
        if r < 1e-6:
            verts.append((0.0, h, 0.0))
            rings.append([len(verts) - 1] * segments)
        else:
            ring = []
            for s in range(segments):
                a = 2 * math.pi * s / segments
                verts.append((r * math.cos(a), h, -r * math.sin(a)))
                ring.append(len(verts) - 1)
            rings.append(ring)
    n = len(rings)
    for i in range(n if closed else n - 1):
        ra, rb = rings[i], rings[(i + 1) % n]
        for s in range(segments):
            a0, a1 = ra[s], ra[(s + 1) % segments]
            b0, b1 = rb[s], rb[(s + 1) % segments]
            f = [a0, a1, b1, b0]
            uniq = []
            for v in f:
                if v not in uniq:
                    uniq.append(v)
            if len(uniq) >= 3:
                faces.append(tuple(uniq))
    return verts, faces


def place_local(verts, origin, x_axis, y_axis, z_axis):
    """Local (x, y, z) cm coordinates -> kit coordinates in the frame (origin, axes)."""
    o = Vector(origin)
    X, Y, Z = Vector(x_axis), Vector(y_axis), Vector(z_axis)
    return [tuple(o + X * v[0] + Y * v[1] + Z * v[2]) for v in verts]


def axis_frame(axis, start=None):
    """Kit axes (x, y, z) with y along 'axis' and x toward 'start' if given."""
    y = Vector(axis).normalized()
    if start is not None:
        x = Vector(start)
        x = (x - y * x.dot(y))
        if x.length < 1e-9:
            start = None
        else:
            x.normalize()
    if start is None:
        ref = Vector((0, 0, 1)) if abs(y[2]) < 0.9 else Vector((1, 0, 0))
        x = ref.cross(y).normalized()
    z = x.cross(y).normalized()
    return list(x), list(y), list(z)


def rounded_disc_profile(radius, thickness, bevel, steps=3):
    b = min(bevel, radius * 0.5, thickness * 0.5)
    h = thickness / 2
    prof = [(0.0, -h)]
    if b > 1e-6:
        prof.append((radius - b, -h))
        for i in range(1, steps + 1):
            a = -math.pi / 2 + (math.pi / 2) * i / steps
            prof.append((radius - b + b * math.cos(a), -h + b + b * math.sin(a)))
        for i in range(1, steps + 1):
            a = (math.pi / 2) * i / steps
            prof.append((radius - b + b * math.cos(a), h - b + b * math.sin(a)))
    else:
        prof += [(radius, -h), (radius, h)]
    prof.append((0.0, h))
    return prof


def shape(sp, ctx=None):
    """Build one SHAPE spec -> (verts in kit cm, faces, material)."""
    t = sp["shape"]
    mat = sp.get("material", "brass")
    P = (lambda v: ctx.point(v)) if ctx is not None else (lambda v: list(v))
    if t in ("cylinder", "disc"):
        if t == "cylinder":
            a, b = Vector(P(sp["from"])), Vector(P(sp["to"]))
            axis = b - a
            length = axis.length
            centre = (a + b) / 2
        else:
            centre = Vector(P(sp["center"]))
            axis = Vector(sp.get("axis", [1, 0, 0]))
            length = float(sp["thickness"])
        r = float(sp["radius"])
        r2 = float(sp.get("radius_to", r))
        seg = int(sp.get("segments", 24))
        bevel = float(sp.get("bevel", 0.0))
        if abs(r2 - r) < 1e-9:
            prof = rounded_disc_profile(r, length, bevel)
        else:
            h = length / 2
            prof = [(0, -h), (r, -h), (r2, h), (0, h)]
        v, f = lathe_pieces(prof, seg)
        X, Y, Z = axis_frame(axis)
        return place_local(v, centre, X, Y, Z), f, mat
    if t == "torus":
        centre = Vector(P(sp["center"]))
        R = float(sp["radius"])
        r = float(sp["tube"])
        seg = int(sp.get("segments", 32))
        sides = int(sp.get("sides", 10))
        arc = float(sp.get("arc_deg", 360))
        X, Y, Z = axis_frame(sp.get("axis", [0, 1, 0]), sp.get("start"))
        if arc >= 359.9:
            prof = [(R + r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides))
                    for i in range(sides)]
            v, f = lathe_pieces(prof, seg, closed=True)
            return place_local(v, centre, X, Y, Z), f, mat
        pts = []
        n = max(2, int(seg * arc / 360))
        for i in range(n + 1):
            a = math.radians(arc) * i / n
            pts.append(tuple(centre + (Vector(X) * math.cos(a) + Vector(Z) * -math.sin(a)) * R))
        v, f = tube_pieces(pts, r, resolution=max(1, sides // 4 - 1))
        return v, f, mat
    if t == "spring":
        a, b = Vector(P(sp["from"])), Vector(P(sp["to"]))
        R = float(sp["radius"])
        wire = float(sp["wire"])
        turns = float(sp["turns"])
        spt = int(sp.get("segments_per_turn", 16))
        X, Y, Z = axis_frame(b - a)
        L = (b - a).length
        n = max(4, int(turns * spt))
        pts = []
        flat = bool(sp.get("flat_ends", True))
        for i in range(n + 1):
            u = i / n
            ang = 2 * math.pi * turns * u
            h = u * L
            if flat:  # the first and last half turns lie flat so the spring stands on its ends
                h = L * max(0.0, min(1.0, (u * turns - 0.5) / max(turns - 1.0, 1e-6)))
                h = wire + h * (L - 2 * wire) / L
            p = a + Vector(X) * (R * math.cos(ang)) + Vector(Z) * (-R * math.sin(ang)) + Vector(Y) * h
            pts.append(tuple(p))
        v, f = tube_pieces(pts, wire, resolution=max(0, int(sp.get("sides", 8)) // 4 - 1))
        return v, f, mat
    if t in ("rod", "arc"):
        if t == "rod":
            pts = [tuple(P(p)) for p in sp["points"]]
        else:
            centre = Vector(P(sp["center"]))
            X, Y, Z = axis_frame(sp["axis"], sp["start"])
            n = int(sp.get("segments", 16))
            ang = math.radians(float(sp["angle_deg"]))
            R = float(sp["radius"])
            pts = [tuple(centre + (Vector(X) * math.cos(ang * i / n) + Vector(Z) * -math.sin(ang * i / n)) * R)
                   for i in range(n + 1)]
        radius = float(sp.get("radius" if t == "rod" else "tube", 0.5))
        radii = sp.get("radii")
        v, f = tube_pieces(pts, radius, resolution=max(0, int(sp.get("sides", 8)) // 4 - 1), radii=radii,
                           closed=bool(sp.get("closed", False)))
        return v, f, mat
    if t == "sphere":
        c = Vector(P(sp["center"]))
        r = sp["radius"]
        rs = (r, r, r) if isinstance(r, (int, float)) else tuple(r)
        seg = int(sp.get("segments", 20))
        rings = int(sp.get("rings", 12))
        prof = [(math.sin(math.pi * i / rings), -math.cos(math.pi * i / rings)) for i in range(rings + 1)]
        v, f = lathe_pieces(prof, seg)
        v = [(c[0] + x * rs[0], c[1] + y * rs[1], c[2] + z * rs[2]) for x, y, z in v]
        return v, f, mat
    if t == "box":
        c = Vector(P(sp["center"]))
        sx, sy, sz = sp["size"]
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
        bev = float(sp.get("bevel", 0.0))
        if bev > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges) + list(bm.verts), offset=bev, segments=int(sp.get("bevel_segments", 3)),
                            affect="EDGES", profile=0.5)
        X, Y, Z = kit_axes(sp.get("axes"))
        verts = place_local([tuple(v.co) for v in bm.verts], c, X, Y, Z)
        bm.verts.index_update()
        faces = [tuple(v.index for v in fc.verts) for fc in bm.faces]
        bm.free()
        return verts, faces, mat
    if t == "lathe":
        base = Vector(P(sp["base"]))
        X, Y, Z = axis_frame(sp.get("axis", [0, 1, 0]), sp.get("start"))
        v, f = lathe_pieces(sp["profile"], int(sp.get("segments", 24)), closed=bool(sp.get("closed", False)))
        return place_local(v, base, X, Y, Z), f, mat
    if t == "panel":
        pts = [Vector(P(p)) for p in sp["points"]]
        return panel_pieces(pts, float(sp.get("thickness", 0.4)), float(sp.get("bulge", 0.0)),
                            int(sp.get("rings", 4))) + (mat,)
    if t == "extrude":
        size = float(sp.get("size", 5.0))
        thick = float(sp.get("thickness", 1.0))
        bevel = float(sp.get("bevel", min(0.3 * thick, 0.4)))
        if "bow" in sp:
            loops = bow_loops(sp["bow"], size, bevel, sp.get("params"))
        else:
            loops = [offset_outline(np.array(sp["outline"], dtype=float), bevel)]
        v, f = flat_solid(loops, thick, bevel)
        c = Vector(P(sp["center"]))
        U = Vector(sp.get("u", [1, 0, 0])).normalized()
        Vv = Vector(sp.get("v", [0, 1, 0]))
        Vv = (Vv - U * Vv.dot(U)).normalized()
        W = U.cross(Vv)
        return place_local(v, c, U, Vv, W), f, mat
    raise SpecError(f"unknown shape '{t}'")


def panel_pieces(pts, thickness, bulge, rings):
    """A thin panel over a convex outline of kit points, optionally bowed out along its normal."""
    n = len(pts)
    c = sum(pts, Vector()) / n
    normal = Vector()
    for i in range(n):
        normal += (pts[i] - c).cross(pts[(i + 1) % n] - c)
    normal.normalize()
    # resample the outline evenly
    per = max(3, 48 // n)
    outline = []
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        for k in range(per):
            outline.append(a.lerp(b, k / per))
    m = len(outline)
    verts = []
    faces = []
    rings = max(1, rings)

    def surf(f, p):
        return c + (p - c) * f + normal * (bulge * (1 - f * f))

    for side in (0, 1):
        off = -normal * thickness if side else Vector()
        base = len(verts)
        verts.append(tuple(surf(0, c) + off))
        for r in range(1, rings + 1):
            f = r / rings
            for p in outline:
                verts.append(tuple(surf(f, p) + off))
        for k in range(m):
            k2 = (k + 1) % m
            tri = (base, base + 1 + k, base + 1 + k2)
            faces.append(tri if not side else tri[::-1])
        for r in range(1, rings):
            r0 = base + 1 + (r - 1) * m
            r1 = base + 1 + r * m
            for k in range(m):
                k2 = (k + 1) % m
                q = (r0 + k, r1 + k, r1 + k2, r0 + k2)
                faces.append(q if not side else q[::-1])
    top_rim = 1 + (rings - 1) * m
    bot_rim = len(verts) // 2 + 1 + (rings - 1) * m
    for k in range(m):
        k2 = (k + 1) % m
        faces.append((top_rim + k, bot_rim + k, bot_rim + k2, top_rim + k2))
    return verts, faces


# ================================================================================== 2D shapes for bows
def _seg_dist(X, Y, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = np.clip(((X - ax) * dx + (Y - ay) * dy) / max(L2, 1e-12), 0, 1)
    return np.hypot(X - ax - t * dx, Y - ay - t * dy), t


def sd_circle(X, Y, cx, cy, r):
    return np.hypot(X - cx, Y - cy) - r


def sd_rbox(X, Y, cx, cy, hx, hy, r):
    qx = np.abs(X - cx) - (hx - r)
    qy = np.abs(Y - cy) - (hy - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def sd_capsule(X, Y, a, b, r):
    d, _ = _seg_dist(X, Y, a[0], a[1], b[0], b[1])
    return d - r


def sd_lens(X, Y, cx, cy, w, h, ang_deg=0.0):
    """A pointed lens (vesica) w wide and h tall (h > w), turned by ang_deg about its centre."""
    a = math.radians(ang_deg)
    ca, sa = math.cos(a), math.sin(a)
    x = (X - cx) * ca + (Y - cy) * sa
    y = -(X - cx) * sa + (Y - cy) * ca
    d = (h * h - w * w) / (4 * w)
    R = d + w / 2
    return np.maximum(np.hypot(x - d, y) - R, np.hypot(x + d, y) - R)


def sd_heart(X, Y, cx, cy, s):
    """Inigo Quilez's heart: point at (cx, cy), about 1.1 s tall and 1.2 s wide."""
    px = np.abs(X - cx) / s
    py = (Y - cy) / s
    a = np.hypot(px - 0.25, py - 0.75) - math.sqrt(2) / 4
    m = 0.5 * np.maximum(px + py, 0)
    b = np.sqrt(np.minimum(px ** 2 + (py - 1.0) ** 2, (px - m) ** 2 + (py - m) ** 2)) * np.sign(px - py)
    return np.where(px + py > 1.0, a, b) * s


def sd_polyline(X, Y, pts, radii):
    d = np.full(X.shape, np.inf)
    for i in range(len(pts) - 1):
        dist, t = _seg_dist(X, Y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
        d = np.minimum(d, dist - (radii[i] + t * (radii[i + 1] - radii[i])))
    return d


def sd_polygon(X, Y, pts):
    """Exact signed distance to a simple polygon [(x, y), ...] (negative inside)."""
    pts = np.asarray(pts, dtype=float)
    d = np.full(X.shape, np.inf)
    inside = np.zeros(X.shape, dtype=bool)
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        dist, _ = _seg_dist(X, Y, a[0], a[1], b[0], b[1])
        d = np.minimum(d, dist)
        cond = ((a[1] > Y) != (b[1] > Y)) & (X < (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1] + 1e-12) + a[0])
        inside ^= cond
    return np.where(inside, -d, d)


def sd_lens_between(X, Y, base, tip, w):
    """A pointed lens w wide from point base to point tip."""
    dx, dy = tip[0] - base[0], tip[1] - base[1]
    h = math.hypot(dx, dy)
    return sd_lens(X, Y, (base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, w, h, math.degrees(math.atan2(-dx, dy)))


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def bow_field(kind, X, Y, params):
    """Signed distance (negative inside) of a flat bow in unit space: about 1 wide, attached at (0, 0),
    growing toward +y."""
    p = params or {}
    if kind == "rounded_square":
        band = p.get("band", 0.2)
        outer = sd_rbox(X, Y, 0, 0.5, 0.5, 0.5, 0.17)
        inner = sd_rbox(X, Y, 0, 0.5, 0.5 - band, 0.5 - band, 0.07)
        return np.maximum(outer, -inner)
    if kind == "crescent_moon":
        outer = sd_circle(X, Y, 0, 0.5, 0.5)
        cut = sd_circle(X, Y, p.get("cut_x", 0.26), p.get("cut_y", 0.62), p.get("cut_r", 0.43))
        moon = np.maximum(outer, -cut)
        neck = sd_capsule(X, Y, (0, 0), (0, 0.12), 0.07)
        return smin(moon, neck, 0.04)
    if kind == "tulip":
        centre = sd_lens(X, Y, 0, 0.62, 0.36, 0.78)
        left = sd_lens(X, Y, -0.21, 0.57, 0.32, 0.70, 24)
        right = sd_lens(X, Y, 0.21, 0.57, 0.32, 0.70, -24)
        cup = sd_circle(X, Y, 0, 0.40, 0.30)
        f = smin(smin(smin(cup, centre, 0.05), left, 0.05), right, 0.05)
        neck = sd_capsule(X, Y, (0, 0), (0, 0.15), 0.075)
        return smin(f, neck, 0.05)
    if kind == "heart":
        band = p.get("band", 0.17)
        h = sd_heart(X, Y, 0, 0.0, 0.83)
        return np.maximum(h, -(h + band))
    if kind == "fish_tail":
        stem = sd_capsule(X, Y, (0, 0), (0, 0.30), 0.08)
        left = sd_lens_between(X, Y, (-0.03, 0.27), (-0.47, 0.93), 0.30)
        right = sd_lens_between(X, Y, (0.03, 0.27), (0.47, 0.93), 0.30)
        web = sd_polygon(X, Y, [(-0.30, 0.64), (0.0, 0.26), (0.30, 0.64), (0.0, 0.70)])
        f = smin(smin(smin(stem, web, 0.05), left, 0.05), right, 0.05)
        notch = sd_circle(X, Y, 0, 0.95, p.get("notch", 0.25))
        return np.maximum(f, -notch)
    if kind == "dog_bone":
        cy = 0.36
        bar = sd_capsule(X, Y, (-0.30, cy), (0.30, cy), 0.105)
        knobs = sd_circle(X, Y, -0.39, cy + 0.10, 0.125)
        for kx, ky in ((-0.39, cy - 0.10), (0.39, cy + 0.10), (0.39, cy - 0.10)):
            knobs = np.minimum(knobs, sd_circle(X, Y, kx, ky, 0.125))
        f = smin(bar, knobs, 0.05)
        neck = sd_capsule(X, Y, (0, 0), (0, cy - 0.05), 0.075)
        return smin(f, neck, 0.05)
    if kind == "clover":
        c = (0.0, 0.52)
        dist = 0.265
        r_out = p.get("loop_r", 0.235)
        r_in = r_out - p.get("band", 0.13)
        f = None
        holes = None
        for a in (90, 210, 330):
            x = c[0] + dist * math.cos(math.radians(a))
            y = c[1] + dist * math.sin(math.radians(a))
            o = sd_circle(X, Y, x, y, r_out)
            hl = sd_circle(X, Y, x, y, r_in)
            f = o if f is None else smin(f, o, 0.04)
            holes = hl if holes is None else np.minimum(holes, hl)
        f = smin(f, sd_circle(X, Y, c[0], c[1], 0.14), 0.03)
        f = smin(f, sd_capsule(X, Y, (0, 0), (0, 0.30), 0.075), 0.04)
        return np.maximum(f, -holes)
    if kind == "violin_scroll":
        turns = p.get("turns", 2.1)
        cx, cy = 0.03, 0.58
        r0, r1 = 0.40, 0.075
        n = 180
        pts = []
        radii = []
        k = math.log(r0 / r1) / (turns * 2 * math.pi)
        for i in range(n + 1):
            th = turns * 2 * math.pi * i / n
            r = r0 * math.exp(-k * th)
            ang = -math.pi / 2 + th           # start at the bottom, curl counter-clockwise inward
            pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
            radii.append(0.05 + 0.065 * (r - r1) / (r0 - r1))
        f = sd_polyline(X, Y, pts, radii)
        f = smin(f, sd_circle(X, Y, pts[-1][0], pts[-1][1], 0.075), 0.03)
        neck = sd_capsule(X, Y, (0, 0), (cx, cy - r0), 0.09)
        return smin(f, neck, 0.05)
    raise SpecError(f"bow '{kind}' is not a flat shape")


def iso_loops(F, x0, y0, step, level=0.0):
    """Closed contour loops where F == level (inside: F < level), by marching squares."""
    G = F - level
    ny, nx = G.shape
    inside = G < 0
    pts = {}

    def edge_point(key):
        if key in pts:
            return pts[key]
        kind, j, i = key
        if kind == "h":
            a, b = G[j, i], G[j, i + 1]
            t = a / (a - b)
            p = (x0 + (i + t) * step, y0 + j * step)
        else:
            a, b = G[j, i], G[j + 1, i]
            t = a / (a - b)
            p = (x0 + i * step, y0 + (j + t) * step)
        pts[key] = p
        return p

    nxt = {}
    idx = (inside[:-1, :-1].astype(np.int8) | (inside[:-1, 1:].astype(np.int8) << 1) |
           (inside[1:, 1:].astype(np.int8) << 2) | (inside[1:, :-1].astype(np.int8) << 3))
    js, iis = np.nonzero((idx > 0) & (idx < 15))
    for j, i in zip(js.tolist(), iis.tolist()):
        case = int(idx[j, i])
        e = (("h", j, i), ("v", j, i + 1), ("h", j + 1, i), ("v", j, i))  # bottom, right, top, left
        ins = [(case >> k) & 1 for k in range(4)]                         # corners BL, BR, TR, TL (CCW)
        segs = []
        if case in (5, 10):
            centre_in = (G[j, i] + G[j, i + 1] + G[j + 1, i + 1] + G[j + 1, i]) / 4 < 0
            if case == 5:
                segs = [(0, 1), (2, 3)] if centre_in else [(0, 3), (2, 1)]
            else:
                segs = [(3, 0), (1, 2)] if centre_in else [(1, 0), (3, 2)]
        else:
            # one run of inside corners in CCW order: from the edge leaving the run to the edge entering it
            start = next(k for k in range(4) if ins[k] and not ins[(k - 1) % 4])
            end = start
            while ins[(end + 1) % 4]:
                end = (end + 1) % 4
            segs = [(end, (start - 1) % 4)]
        for a, b in segs:
            nxt[e[a]] = e[b]
    loops = []
    seen = set()
    for k0 in list(nxt):
        if k0 in seen:
            continue
        loop = []
        k = k0
        while k not in seen:
            seen.add(k)
            loop.append(edge_point(k))
            k = nxt.get(k)
            if k is None:
                break
        if len(loop) >= 3:
            loops.append(np.array(loop))
    return loops


def rdp(points, tol):
    """Ramer-Douglas-Peucker for a closed loop."""
    n = len(points)
    if n < 8:
        return points
    d = np.hypot(*(points - points[0]).T)
    far = int(np.argmax(d))

    def simplify(seg):
        if len(seg) < 3:
            return seg
        a, b = seg[0], seg[-1]
        ab = b - a
        L = math.hypot(*ab)
        if L < 1e-12:
            dist = np.hypot(*(seg - a).T)
        else:
            dist = np.abs(ab[0] * (seg[:, 1] - a[1]) - ab[1] * (seg[:, 0] - a[0])) / L
        i = int(np.argmax(dist))
        if dist[i] > tol:
            left = simplify(seg[:i + 1])
            right = simplify(seg[i:])
            return np.vstack([left[:-1], right])
        return np.vstack([a, b])

    first = simplify(points[:far + 1])
    second = simplify(np.vstack([points[far:], points[:1]]))
    return np.vstack([first[:-1], second[:-1]])


def field_loops(fn, xmin, xmax, ymin, ymax, level, tol, res=260):
    step = max(xmax - xmin, ymax - ymin) / res
    xs = np.arange(xmin - 3 * step, xmax + 3 * step, step)
    ys = np.arange(ymin - 3 * step, ymax + 3 * step, step)
    X, Y = np.meshgrid(xs, ys)
    F = fn(X, Y)
    F[0, :] = F[-1, :] = F[:, 0] = F[:, -1] = 1e3
    loops = iso_loops(F, xs[0], ys[0], step, level)
    out = []
    for lp in loops:
        if len(lp) < 6:
            continue
        s = rdp(lp, tol)
        if len(s) >= 4:
            out.append(s)
    return out


def offset_outline(outline, bevel):
    """Shrink a simple outline by 'bevel' (polygon SDF), so a bevel of that size grows it back."""
    pts = np.asarray(outline, dtype=float)
    lo, hi = pts.min(0), pts.max(0)

    def fn(X, Y):
        return sd_polygon(X, Y, pts)

    loops = field_loops(fn, lo[0], hi[0], lo[1], hi[1], -bevel, (hi - lo).max() / 300)
    return max(loops, key=len) if loops else pts


def bow_loops(kind, size, bevel, params=None):
    """Outline loops (cm) of a flat bow 'size' across its largest side, shrunk by the bevel."""
    probe = field_loops(lambda X, Y: bow_field(kind, X, Y, params), -0.8, 0.8, -0.2, 1.4, 0.0, 0.004, res=220)
    allp = np.vstack(probe)
    lo, hi = allp.min(0), allp.max(0)
    unit = size / max(hi - lo)
    level = -bevel / unit
    loops = field_loops(lambda X, Y: bow_field(kind, X, Y, params), lo[0] - 0.05, hi[0] + 0.05, lo[1] - 0.05,
                        hi[1] + 0.05, level, 0.035 / unit, res=300)
    return [lp * unit for lp in loops]


# ================================================================================================= keys
def bow_pieces(k):
    """The bow of a key in key-local cm (u = local x across, v = local y along the shank from the bow's base,
    w = local z through the bow). Returns pieces [(verts, faces, material)]."""
    kind = k["bow"]
    size = float(k.get("size_cm", 7.0))
    thick = float(k.get("thickness_cm", 0.16 * size))
    mat = k.get("material", "brass")
    params = k.get("params") or {}
    if kind == "ring":
        tube = params.get("tube", 0.11) * size
        R = size / 2 - tube
        prof = [(R + tube * math.cos(2 * math.pi * i / 10), tube * math.sin(2 * math.pi * i / 10)) for i in range(10)]
        v, f = lathe_pieces(prof, 28, closed=True)
        # the ring stands in the u-v plane: its axis is w; its bottom touches v = 0
        v = [(x, -z + size / 2, y) for x, y, z in v]
        return [(v, f, mat)]
    if kind == "acorn":
        cap_mat = k.get("cap_material", "brass")
        h = size
        w = size * params.get("width", 0.72)
        cap = [(0, 0), (0.08, 0.0), (0.09, 0.045), (0.18, 0.075), (0.33, 0.13), (0.45, 0.21), (0.51, 0.29),
               (0.515, 0.33), (0.49, 0.365), (0.43, 0.37), (0, 0.37)]
        nut = [(0, 0.26), (0.40, 0.28), (0.445, 0.38), (0.44, 0.52), (0.39, 0.68), (0.30, 0.82), (0.18, 0.93),
               (0.07, 0.99), (0.035, 1.0), (0.02, 1.035), (0, 1.045)]
        cv, cf = lathe_pieces([(r * w, y * h) for r, y in cap], 24)
        nv, nf = lathe_pieces([(r * w, y * h) for r, y in nut], 24)
        return [(cv, cf, cap_mat), (nv, nf, mat)]
    bevel = min(0.3 * thick, 0.03 * size)
    loops = bow_loops(kind, size, bevel, params)
    v, f = flat_solid(loops, thick, bevel)
    return [(v, f, mat)]


def key_pieces(k):
    """The collar and the key (shank and bow) in key-local cm: origin where the shank leaves the body, +y along
    the shank, +z the bow's normal. Returns (collar pieces, key pieces)."""
    shank = float(k.get("shank_cm", 2.4))
    rs = float(k.get("shank_radius_cm", 0.5))
    rc = float(k.get("collar_radius_cm", 1.3))
    lc = float(k.get("collar_cm", 1.0))
    collar_prof = rounded_disc_profile(rc, lc, min(0.3, lc * 0.4), steps=2)
    cv, cf = lathe_pieces([(r, y) for r, y in collar_prof], 16)
    cv = [(x_, y_ + lc * 0.15, z_) for x_, y_, z_ in cv]       # mostly proud of the surface
    collar = [(cv, cf, k.get("collar_material", "brass"))]
    pieces = []
    sv, sf = lathe_pieces(rounded_disc_profile(rs, shank + lc * 0.6, 0.12), 12)
    sv = [(x_, y_ + (shank + lc * 0.6) / 2 - lc * 0.3, z_) for x_, y_, z_ in sv]
    pieces.append((sv, sf, k.get("shank_material", k.get("material", "brass"))))
    base = lc * 0.35 + shank
    for bv, bf, bm_ in bow_pieces(k):
        pieces.append(([(x_, y_ + base - 0.15, z_) for x_, y_, z_ in bv], bf, bm_))
    return collar, pieces


def build_key(ctx):
    """The key-collar (static frame on the body) and the key (turns about its local y)."""
    k = ctx.spec["key"]
    on = k.get("on", "body")
    d = Vector(k.get("dir", [0, 0, -1])).normalized()
    at = Vector(ctx.point(k["at"]))
    if k.get("snap", True):
        hit = ctx.snap(at + d * 30.0, -d, on)
        if hit is None:
            ctx.problems.error(f"the key's ray from {list(at)} along {list(-d)} missed '{on}'")
        else:
            at = Vector(hit[0])
    # frame: +y along the shank; +z the bow's normal (sideways at roll 0)
    up = Vector((0, 1, 0))
    if abs(d.dot(up)) > 0.98:
        z0 = Vector((1, 0, 0))
    else:
        z0 = d.cross(up).normalized()
    roll = math.radians(float(k.get("roll_deg", 0.0)))
    z = (Quaternion(d, roll) @ z0).normalized()
    x = d.cross(z).normalized()
    M = frame_matrix(list(at), list(x), list(d), list(z))
    collar_pieces, key_parts = key_pieces(k)
    collar = mesh_object("key-collar", collar_pieces, frame=M, local=True)
    key = mesh_object("key", key_parts, frame=M, local=True)
    ctx.meta["key"] = {"node": "key", "collar": "key-collar", "axis": "y", "bow": k["bow"], "on": on,
                       "turn": k.get("turn", {})}
    return collar, key, on


# ============================================================================================ face kit
def eye_pieces():
    r = EYE_RADIUS_CM
    rings = 9
    prof = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    v, f = lathe_pieces(prof, 16)
    v = [(x, z, -y) for x, y, z in v]   # poles on the z axis: one pole looks out of the face
    return v, f


def lid_pieces():
    """The brass lid: a shell round the eye between two half-planes through the hinge (the eye's x axis),
    from the front edge (at LID_OPEN_EDGE_DEG above the forward axis) back over the top. Rotating it
    about x by a positive angle brings the front edge down over the eye."""
    r_in = EYE_RADIUS_CM + LID_GAP_CM
    r_out = r_in + LID_THICK_CM
    nb = 10    # around the hinge (pole to pole)
    na = 7     # from the front edge back
    b0, b1 = math.radians(3), math.radians(177)    # nearly to the hinge poles, so no dot of eye shows at the
                                                  # hinge ends when the lid is closed (was 9..171; MOT-22)
    a0 = math.radians(LID_OPEN_EDGE_DEG)
    a1 = a0 + math.radians(LID_SPAN_DEG)

    def P(r, a, b):
        return (r * math.cos(b), r * math.sin(b) * math.sin(a), r * math.sin(b) * math.cos(a))

    verts = []
    faces = []
    grid = {}
    for layer, r in (("o", r_out), ("i", r_in)):
        for ia in range(na + 1):
            a = a0 + (a1 - a0) * ia / na
            for ib in range(nb + 1):
                b = b0 + (b1 - b0) * ib / nb
                grid[(layer, ia, ib)] = len(verts)
                verts.append(P(r, a, b))
    # a rounded lip on the front edge
    r_mid = (r_in + r_out) / 2
    lip = math.atan2(LID_THICK_CM * 0.55, r_mid)
    for ib in range(nb + 1):
        b = b0 + (b1 - b0) * ib / nb
        grid[("lip", ib)] = len(verts)
        verts.append(P(r_mid, a0 - lip, b))
    for ia in range(na):
        for ib in range(nb):
            o = [grid[("o", ia, ib)], grid[("o", ia + 1, ib)], grid[("o", ia + 1, ib + 1)], grid[("o", ia, ib + 1)]]
            i_ = [grid[("i", ia, ib)], grid[("i", ia, ib + 1)], grid[("i", ia + 1, ib + 1)], grid[("i", ia + 1, ib)]]
            faces.append(tuple(o))
            faces.append(tuple(i_))
    for ib in range(nb):
        faces.append((grid[("lip", ib)], grid[("o", 0, ib)], grid[("o", 0, ib + 1)], grid[("lip", ib + 1)]))
        faces.append((grid[("i", 0, ib)], grid[("lip", ib)], grid[("lip", ib + 1)], grid[("i", 0, ib + 1)]))
        faces.append((grid[("o", na, ib + 1)], grid[("o", na, ib)], grid[("i", na, ib)], grid[("i", na, ib + 1)]))
    for ia in range(na):
        for ib, flip in ((0, False), (nb, True)):
            q = (grid[("o", ia, ib)], grid[("i", ia, ib)], grid[("i", ia + 1, ib)], grid[("o", ia + 1, ib)])
            faces.append(q[::-1] if flip else q)
    for ib, flip in ((0, False), (nb, True)):
        t = (grid[("lip", ib)], grid[("i", 0, ib)], grid[("o", 0, ib)])
        faces.append(t[::-1] if flip else t)
    return verts, faces


def build_face(ctx):
    f = ctx.spec["face"]
    on = f.get("on", "body")
    e = f.get("eyes", {})
    look = float(e.get("look", 0.5))
    tilt = math.radians(float(e.get("tilt_deg", 0.0)))
    rest = float((f.get("lids") or {}).get("rest_deg", LID_REST_DEFAULT))
    lid_mat = (f.get("lids") or {}).get("material", "brass")    # the Gearling's own brass, where it has one
    target = ctx.parts.get(on)
    if target is None:
        raise SpecError(f"face.on '{on}' is not a part")
    lo, hi = world_box([target])
    zfront = e.get("z", K(Vector((0, lo[1], 0)))[2] + 10.0)
    ev, ef = eye_pieces()
    lv, lf = lid_pieces()
    made = []
    for side, s in (("L", 1.0), ("R", -1.0)):
        start = Vector((s * float(e["x"]), float(e["y"]), float(zfront)))
        if e.get("snap", True):
            hit = ctx.snap(start, Vector((0, 0, -1)), on)
            if hit is None:
                raise SpecError(f"eye.{side}: the ray from {list(start)} straight back missed '{on}'")
            point, normal = Vector(hit[0]), Vector(hit[1])
        else:
            point, normal = start, Vector((0, 0, 1))
        fwd = (normal * (1 - look) + Vector((0, 0, 1)) * look).normalized()
        centre = point + normal * (EYE_RADIUS_CM * (2 * EYE_PROUD - 1))
        X, Y, Z = basis_from(fwd)
        if tilt:
            q = Quaternion(Vector(Z), -s * tilt)
            X, Y = list(q @ Vector(X)), list(q @ Vector(Y))
        M = frame_matrix(list(centre), X, Y, Z)
        eye = mesh_object(f"eye.{side}", [(ev, ef, "eye-glass")], frame=M, local=True, smooth_deg=80)
        lid = mesh_object(f"eyelid.{side}", [(lv, lf, lid_mat)], frame=M, local=True, smooth_deg=55)
        made.append((eye, lid))
    ctx.meta["eyelids"] = {"nodes": ["eyelid.L", "eyelid.R"], "eyes": ["eye.L", "eye.R"], "axis": "x",
                           "open_deg": 0.0, "rest_deg": rest, "closed_deg": LID_CLOSED_DEG,
                           "blink": [{"t": t, "closed": c} for t, c in BLINK],
                           "note": ("angle = rotation about the lid's local x; blink: from the lid's current angle a "
                                    "(rest_deg at rest, or what the perch pose holds it at) to closed_deg and back, "
                                    "angle = a + (closed_deg - a) x closed; no blink starts while a clip is turning "
                                    "the lids")}
    smile = None
    if f.get("smile"):
        sm = f["smile"]
        w = float(sm.get("width_cm", 5.0))
        dr = float(sm.get("drop_cm", 1.0))
        rad = float(sm.get("radius_cm", 0.22))
        pts = []
        for i in range(13):
            u = -1 + 2 * i / 12
            x = u * w / 2
            y = float(sm["y"]) - dr * (1 - u * u)
            hit = ctx.snap(Vector((x, y, float(zfront))), Vector((0, 0, -1)), on)
            if hit is None:
                ctx.problems.error(f"the smile's ray at x={x:.1f} missed '{on}'")
                pts = []
                break
            pts.append(tuple(Vector(hit[0]) + Vector(hit[1]) * rad * 0.35))
        if pts:
            v, fc = tube_pieces(pts, rad, resolution=1)
            smile = mesh_object("smile", [(v, fc, sm.get("material", "smile"))])
            mid = list(np.mean(np.array(pts), axis=0))
            set_frame(smile, frame_matrix(mid, [1, 0, 0], [0, 1, 0], [0, 0, 1]))
    return made, rest, on, smile


# ================================================================================ Tripo import and labels
def umeyama(src, dst):
    mu_s, mu_d = src.mean(0), dst.mean(0)
    xs, xd = src - mu_s, dst - mu_d
    cov = xd.T @ xs / len(src)
    U, D, Vt = np.linalg.svd(cov)
    S = np.eye(3)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0:
        S[2, 2] = -1
    R = U @ S @ Vt
    var = (xs ** 2).sum() / len(src)
    s = float(np.trace(np.diag(D) @ S) / var)
    t = mu_d - s * R @ mu_s
    return s, R, t


def align_segments(low, segs, problems):
    """Move the segmented model onto the low one: box fit over four quarter turns, then a few rounds of
    closest-point fitting. Returns the residual (median, 90th percentile) as a share of the low model's size."""
    low_pts = mesh_np(low)
    seg_pts = np.vstack([mesh_np(o) for o in segs])
    lo_l, hi_l = low_pts.min(0), low_pts.max(0)
    diag = float(np.linalg.norm(hi_l - lo_l))
    bvh_low, _ = bvh_of([low])
    rng = np.random.default_rng(7)
    sample = seg_pts[rng.choice(len(seg_pts), size=min(2500, len(seg_pts)), replace=False)]
    best = None
    for quarter in range(4):
        a = quarter * math.pi / 2
        R0 = np.array(((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1)))
        P = seg_pts @ R0.T
        lo_s, hi_s = P.min(0), P.max(0)
        ext_l, ext_s = hi_l - lo_l, np.maximum(hi_s - lo_s, 1e-9)
        s = float(np.median(ext_l / ext_s))
        t = (lo_l + hi_l) / 2 - s * (lo_s + hi_s) / 2
        S, Rm, T = s, R0, t
        for _ in range(14):
            Q = S * sample @ Rm.T + T
            near = np.array([bvh_low.find_nearest(Vector(q))[0] for q in Q])
            s2, R2, t2 = umeyama(Q, near)
            S, Rm, T = s2 * S, R2 @ Rm, s2 * R2 @ T + t2
        Q = S * sample @ Rm.T + T
        dist = np.array([bvh_low.find_nearest(Vector(q))[3] for q in Q])
        score = float(np.percentile(dist, 90))
        if best is None or score < best[0]:
            best = (score, S, Rm, T, quarter)
    _, S, Rm, T, quarter = best
    M = Matrix.Identity(4)
    for r in range(3):
        for c in range(3):
            M[r][c] = S * Rm[r, c]
        M[r][3] = T[r]
    for o in segs:
        o.data.transform(M)
    bvh_seg, _ = bvh_of(segs)
    d = np.array([bvh_seg.find_nearest(Vector(p))[3] for p in face_centres(low)])
    med, p90 = float(np.median(d)) / diag, float(np.percentile(d, 90)) / diag
    log(f"segment alignment: scale {S:.4f}, quarter turns {quarter}, residual median {med * 100:.2f}% "
        f"p90 {p90 * 100:.2f}% of the model's size")
    if p90 > 0.04:
        problems.error(f"the segmented model doesn't line up with the low model (90% of faces within "
                       f"{p90 * 100:.1f}% of its size); check that both come from the same Tripo model")
    elif p90 > 0.015:
        problems.warn(f"the segmented model lines up only roughly with the low model (p90 {p90 * 100:.1f}%)")
    return med, p90


def weld_ids(me, eps=1e-6):
    """One id per distinct vertex position. glTF meshes are split along UV seams, so faces that touch across a
    seam share positions but not vertices."""
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    q = np.round(co.reshape(-1, 3) / eps).astype(np.int64)
    _, ids = np.unique(q, axis=0, return_inverse=True)
    return ids.ravel()


def _face_vids(me, ids):
    loops_v = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", loops_v)
    starts = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", starts)
    totals = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", totals)
    return [ids[loops_v[s:s + t]].tolist() for s, t in zip(starts.tolist(), totals.tolist())]


def face_adjacency(me, ids=None):
    """For each face, the faces that share an edge with it (by position, across UV seams)."""
    ids = weld_ids(me) if ids is None else ids
    edge_faces = {}
    for fi, vs in enumerate(_face_vids(me, ids)):
        n = len(vs)
        for k in range(n):
            a, b = vs[k], vs[(k + 1) % n]
            edge_faces.setdefault((a, b) if a < b else (b, a), []).append(fi)
    adj = [[] for _ in me.polygons]
    for fl in edge_faces.values():
        for a in fl:
            for b in fl:
                if a != b:
                    adj[a].append(b)
    return adj


def shells(me, ids=None):
    """Connected pieces of the mesh (by position, across UV seams): a shell index per face."""
    ids = weld_ids(me) if ids is None else ids
    parent = list(range(int(ids.max()) + 1 if len(ids) else 0))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    fv = _face_vids(me, ids)
    for vs in fv:
        r0 = find(vs[0])
        for v in vs[1:]:
            r = find(v)
            if r != r0:
                parent[r] = r0
    roots = {}
    out = np.empty(len(me.polygons), dtype=np.int64)
    for fi, vs in enumerate(fv):
        out[fi] = roots.setdefault(find(vs[0]), len(roots))
    return out


def nearest_hits(low, segs):
    """For each low face, the segment nodes nearest to its centre and to three inner points, as
    [(segment index, vote)] (the centre's vote counts double)."""
    bvh, owner = bvh_of(segs)
    co = mesh_np(low)
    out = []
    for p in low.data.polygons:
        vs = co[list(p.vertices)]
        c = vs.mean(0)
        hits = []
        for j, q in enumerate([c] + [c + 0.6 * (v - c) for v in vs[:3]]):
            hit = bvh.find_nearest(Vector(q))
            if hit[2] is not None:
                hits.append((int(owner[hit[2]]), 2 if j == 0 else 1))
        out.append(hits)
    return out


def vote(hits, label_of):
    """Each face takes the label with the most votes among its hits (label_of: segment index -> label)."""
    labels = []
    for hs in hits:
        votes = {}
        for i, w in hs:
            votes[label_of[i]] = votes.get(label_of[i], 0) + w
        labels.append(max(votes, key=votes.get) if votes else None)
    return labels


def clean_labels(me, labels, problems):
    """A shell (a separate piece of the mesh) that is almost all one label takes it, except where another
    label has most of its faces in that shell (a small real part on a one-piece model stays); specks (an
    island of a label with under 2% of that label's area, set in other labels) take their neighbours' label;
    flaps (a face hanging off its label by one edge into another label) take the label around them."""
    labels = list(labels)
    ids = weld_ids(me)
    sh = shells(me, ids)
    areas = np.empty(len(me.polygons), dtype=np.float64)
    me.polygons.foreach_get("area", areas)
    total = {}
    for lab in labels:
        total[lab] = total.get(lab, 0) + 1
    for s in np.unique(sh):
        faces = np.nonzero(sh == s)[0]
        counts = {}
        for fi in faces:
            counts[labels[fi]] = counts.get(labels[fi], 0) + 1
        top = max(counts, key=counts.get)
        if counts[top] >= 0.95 * len(faces) and len(counts) > 1:
            stray = {lab for lab, c in counts.items() if lab != top and c < 0.2 * total[lab]}
            for fi in faces:
                if labels[fi] in stray:
                    labels[fi] = top
    adj = face_adjacency(me, ids)
    for _ in range(3):
        changed = 0
        seen = [False] * len(labels)
        islands = {}
        for f0 in range(len(labels)):
            if seen[f0]:
                continue
            lab = labels[f0]
            stack = [f0]
            seen[f0] = True
            isl = []
            while stack:
                f = stack.pop()
                isl.append(f)
                for g in adj[f]:
                    if not seen[g] and labels[g] == lab:
                        seen[g] = True
                        stack.append(g)
            islands.setdefault(lab, []).append(isl)
        for lab, isls in islands.items():
            isl_area = [float(areas[i].sum()) for i in isls]
            total, biggest = sum(isl_area), max(isl_area)
            for isl, a in zip(isls, isl_area):
                if a < 0.02 * total and a < biggest:
                    near = {}
                    for f in isl:
                        for g in adj[f]:
                            if labels[g] != lab:
                                near[labels[g]] = near.get(labels[g], 0) + 1
                    if near:
                        new = max(near, key=near.get)
                        for f in isl:
                            labels[f] = new
                        changed += 1
        if not changed:
            break
    # flaps: a face that meets its own label along at most one edge and one other label along two or more
    # takes that label (a strip of a part's base that the vote gave to the body would stick out of the hole
    # once the part is cut away)
    for _ in range(2):
        flips = {}
        for f, lab in enumerate(labels):
            own, other = 0, {}
            for g in adj[f]:
                if labels[g] == lab:
                    own += 1
                else:
                    other[labels[g]] = other.get(labels[g], 0) + 1
            if other and own <= 1:
                new = max(other, key=other.get)
                if other[new] >= 2:
                    flips[f] = new
        if not flips:
            break
        for f, new in flips.items():
            labels[f] = new
    return labels


FORWARD_AXES ={"+x": (1, 0, 0), "-x": (-1, 0, 0), "+z": (0, -1, 0), "-z": (0, 1, 0)}  # glTF axis -> Blender


def _vec3(v, what):
    try:
        return np.array(v, dtype=np.float64).reshape(3)
    except (TypeError, ValueError):
        raise SpecError(f"{what} must be [x, y, z] in centimetres, not {v!r}")


def region_mask(rule, n, kc, raw_labels):
    """The faces a source.regions rule takes: by face centre, or (whole) by the centre of each face's Tripo
    part. kc: face centres in kit cm."""
    what = f"source.regions[{n}]"
    if not isinstance(rule, dict) or not isinstance(rule.get("label"), str):
        raise SpecError(f"{what} needs a label")
    pts = kc
    if rule.get("whole"):
        names, inv = np.unique(raw_labels.astype(str), return_inverse=True)
        inv = inv.ravel()
        cen = np.zeros((len(names), 3))
        for g in range(len(names)):
            sel = kc[inv == g]
            cen[g] = (sel.min(0) + sel.max(0)) / 2
        pts = cen[inv]
    if "box" in rule:
        if not isinstance(rule["box"], (list, tuple)) or len(rule["box"]) != 2:
            raise SpecError(f"{what}.box must be [[x0, y0, z0], [x1, y1, z1]]")
        a, b = _vec3(rule["box"][0], what + ".box"), _vec3(rule["box"][1], what + ".box")
        lo, hi = np.minimum(a, b), np.maximum(a, b)
        return np.all((pts >= lo) & (pts <= hi), axis=1)
    if "sphere" in rule:
        c = _vec3(rule["sphere"], what + ".sphere")
        r = rule.get("radius_cm")
        if not isinstance(r, (int, float)) or r <= 0:
            raise SpecError(f"{what} needs radius_cm (cm, more than 0) with its sphere")
        return ((pts - c) ** 2).sum(1) <= float(r) ** 2
    raise SpecError(f"{what} needs a box or a sphere")


def import_tripo(ctx, raw=False):
    """Import the low model with labels, turned, scaled and stood on the floor. Returns the low object and
    each face's label. Also keeps each face's Tripo part (segment node, or low node) in ctx.tripo_raw and the
    parts' boxes in ctx.raw_boxes. raw: leave out the spec's label rules (every face is body), for --inspect
    when the rules don't work yet."""
    spec, src, problems = ctx.spec, ctx.spec["source"], ctx.problems
    low_objs = [o for o in import_glb(resolve_path(src["low"])) if o.type == "MESH"]
    if not low_objs:
        raise SpecError("the low model has no mesh")
    for o in low_objs:
        apply_world(o)
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            remove_object(o)
    names = [o.name for o in low_objs]
    downscale_textures(ctx, low_objs)   # first, so caps can sample the base colour cheaply
    for i, o in enumerate(low_objs):
        attr = o.data.attributes.new("kit_src", "INT", "FACE")
        attr.data.foreach_set("value", [i] * len(o.data.polygons))
    low = join_objects(low_objs, "tripo-low")
    labmap = {} if raw else (src.get("labels") or {})
    unlisted = "body" if raw else src.get("unlisted", "body")
    me = low.data
    ctx.meta["tripo_low_triangles"] = tri_count(low)
    if src.get("segment"):
        segs = [o for o in import_glb(resolve_path(src["segment"])) if o.type == "MESH"]
        for o in segs:
            apply_world(o)
        for o in list(bpy.data.objects):
            if o.type != "MESH":
                remove_object(o)
        seg_names = [o.name for o in segs]
        missing = [k for k in labmap if k not in seg_names and k not in names]
        if missing:
            problems.error(f"source.labels names nodes the segmented model doesn't have: {missing} "
                           f"(it has {sorted(seg_names, key=natural_key)})")
        med, p90 = align_segments(low, segs, problems)
        ctx.meta["alignment"] = {"median": med, "p90": p90}
        hits = nearest_hits(low, segs)
        labels = [lab if lab is not None else unlisted
                  for lab in vote(hits, [labmap.get(n, unlisted) for n in seg_names])]
        labels = clean_labels(me, labels, problems)
        raw_labels = [r if r is not None else "none" for r in vote(hits, seg_names)]
        raw_labels = clean_labels(me, raw_labels, problems)
        for o in segs:
            remove_object(o)
    else:
        src_idx = np.empty(len(me.polygons), dtype=np.int64)
        me.attributes["kit_src"].data.foreach_get("value", src_idx)
        raw_labels = [names[i] for i in src_idx]
        labels = [labmap.get(n, unlisted) for n in raw_labels]
    if "kit_src" in me.attributes:
        me.attributes.remove(me.attributes["kit_src"])
    # turn the face to look along -Y (glTF +Z)
    fwd = src.get("forward", "+x")
    if fwd not in FORWARD_AXES:
        raise SpecError(f"source.forward must be one of {list(FORWARD_AXES)}")
    f = Vector(FORWARD_AXES[fwd])
    ang = math.atan2(f.cross(Vector((0, -1, 0))).z, f.dot(Vector((0, -1, 0))))
    me.transform(Matrix.Rotation(ang, 4, "Z"))
    turn = src.get("turn_deg", 0.0)
    if not isinstance(turn, (int, float)):
        raise SpecError("source.turn_deg must be a number of degrees")
    if turn:
        me.transform(Matrix.Rotation(math.radians(turn), 4, "Z"))   # kit +Y is Blender +Z: +Z toward +X
    base = np.array(labels, dtype=object)
    raw_labels = np.array(raw_labels, dtype=object)
    regions = [] if raw else (src.get("regions") or [])
    split = {} if raw else (src.get("split_x") or {})
    excl = set() if raw else set(spec.get("height_excludes", []))
    fit = {} if raw else (src.get("fit") or {})
    fit_h = float(fit.get("height_cm", spec["height_cm"]))
    fc_spec = "fit" if raw else src.get("floor_centre", "fit")
    if not isinstance(regions, list):
        raise SpecError("source.regions must be a list of rules")
    co0 = mesh_np(low)                 # turned, not yet scaled
    cen0 = face_centres(low)
    loops_v = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", loops_v)
    starts = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", starts)
    totals = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", totals)
    loop_face = np.empty(len(me.loops), dtype=np.int64)
    for fi, (s0, t0) in enumerate(zip(starts.tolist(), totals.tolist())):
        loop_face[s0:s0 + t0] = fi

    def verts_of(labs, label_set):
        return np.unique(loops_v[np.isin(labs, list(label_set))[loop_face]])

    def widen(names_):     # fit and height_excludes may name split_x's results before the split exists
        s = set(names_)
        for lab, pair in split.items():
            if s & set(pair):
                s.add(lab)
        return s

    excl_w = widen(excl)

    def fit_of(labs):
        present = set(labs.tolist())
        fl = widen(fit.get("labels") or [l for l in present if l not in excl_w])
        fv = verts_of(labs, fl)
        if not len(fv):
            raise SpecError(f"no faces carry the fit labels {sorted(fl)}")
        s = fit_h * CM / (co0[fv, 2].max() - co0[fv, 2].min())
        keep = [l for l in present if l not in excl_w]
        floor_v = verts_of(labs, keep) if keep else fv
        if fc_spec == "fit":
            cx = (co0[fv, 0].max() + co0[fv, 0].min()) / 2 * s
            cy = (co0[fv, 1].max() + co0[fv, 1].min()) / 2 * s
        else:
            cx, cy = float(fc_spec[0]) * CM, -float(fc_spec[1]) * CM
        return s, np.array([cx, cy, co0[floor_v, 2].min() * s]), sorted(fl)

    def kit_cm(P, T):
        q = P * T[0] - T[1]
        return np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1) / CM

    def relabel(T):
        labs = base.copy()
        kc = kit_cm(cen0, T)
        took = []
        for n, rule in enumerate(regions):
            m = region_mask(rule, n, kc, raw_labels)
            if rule.get("of"):
                m &= np.isin(labs, list(rule["of"]))
            labs[m] = rule["label"]
            took.append(int(m.sum()))
        for lab, pair in split.items():
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                raise SpecError(f"source.split_x.{lab} must be [right_name, left_name]")
            m = labs == lab
            labs[m & (kc[:, 0] > 0)] = pair[1]
            labs[m & (kc[:, 0] <= 0)] = pair[0]
        return labs, took

    labels = base
    T = fit_of(labels)
    if regions or split:
        for it in range(8):
            new, took = relabel(T)
            settled = it > 0 and np.array_equal(new, labels)
            labels = new
            T = fit_of(labels)
            if settled:
                break
        else:
            problems.warn("source.regions: the labels didn't settle (a rule moves the fit, which moves the rule); "
                          "check the rules against the fit")
        for n, (rule, k) in enumerate(zip(regions, took)):
            if not k:
                problems.warn(f"source.regions[{n}] ({rule['label']}) takes no faces")
            else:
                log(f"source.regions[{n}]: {k} faces -> {rule['label']}")
    present = set(labels.tolist())
    missing_fit = [l for l in (fit.get("labels") or []) if l not in present]
    if missing_fit:
        problems.warn(f"source.fit.labels names labels no face carries: {missing_fit}")
    scale, off, fit_labels = T
    keyish = [lab for lab in fit_labels if "key" in str(lab).lower()]
    if keyish and not raw:
        problems.warn(f"the height fit counts {keyish}, which look like keys (the design's height leaves keys out): "
                      f"add them to height_excludes, or list the fit labels in source.fit.labels")
    me.transform(Matrix.Scale(scale, 4))
    me.transform(Matrix.Translation(Vector((-off[0], -off[1], -off[2]))))
    me.update()
    names_l, counts_l = np.unique(labels.astype(str), return_counts=True)
    log(f"tripo model: {len(me.polygons)} faces, labels "
        + ", ".join(f"{n} {c}" for n, c in zip(names_l.tolist(), counts_l.tolist()))
        + f"; scaled x{scale:.4f} to fit {fit_h} cm over {fit_labels}")
    ctx.meta["tripo"] = {"scale_to_design": scale, "fit_labels": fit_labels, "fit_height_cm": fit_h,
                         "faces": len(me.polygons)}
    co = mesh_np(low)
    kv = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / CM
    for lab in sorted(present):
        vi = verts_of(labels, [lab])
        if len(vi):
            ctx.anchors_tripo[lab] = (kv[vi].min(0), kv[vi].max(0))
    for lab in sorted(set(raw_labels.tolist())):
        vi = verts_of(raw_labels, [lab])
        if len(vi):
            ctx.raw_boxes[lab] = (kv[vi].min(0), kv[vi].max(0))
    ctx.tripo_raw = raw_labels
    return low, labels


def tripo_maps(objs):
    """The Tripo texture maps as (h, w, 4) arrays (bottom row first, as Blender keeps them), by role:
    basecolor, normal and metallic-roughness (whichever the material has)."""
    maps = {}
    for o in objs:
        for m in o.data.materials:
            if m is None or not m.use_nodes:
                continue
            for node in m.node_tree.nodes:
                if node.type != "TEX_IMAGE" or node.image is None or node.image.size[0] == 0:
                    continue
                role = None
                for lk in node.outputs["Color"].links:
                    to = lk.to_node
                    if to.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color":
                        role = "basecolor"
                    elif to.type == "NORMAL_MAP":
                        role = "normal"
                    elif to.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB"):
                        role = "metallic-roughness"
                if role and role not in maps:
                    img = node.image
                    w, h = img.size
                    a = np.empty(w * h * 4, dtype=np.float32)
                    img.pixels.foreach_get(a)
                    maps[role] = a.reshape(h, w, 4)
    return maps


def _texel_scores(uvs, maps):
    """How unlike its rim a cap would look with each of these texels (lower is better)."""
    def sample(arr):
        h, w = arr.shape[:2]
        xs = np.clip((uvs[:, 0] % 1.0) * w, 0, w - 1).astype(int)
        ys = np.clip((uvs[:, 1] % 1.0) * h, 0, h - 1).astype(int)
        return arr[ys, xs, :3].astype(np.float64)

    score = np.zeros(len(uvs))
    if "basecolor" in maps:
        c = sample(maps["basecolor"])
        score += ((c - np.median(c, axis=0)) ** 2).sum(1)
    if "metallic-roughness" in maps:
        mr = sample(maps["metallic-roughness"])[:, 1:3]
        score += ((mr - np.median(mr, axis=0)) ** 2).sum(1)
    if "normal" in maps:
        n = sample(maps["normal"])
        score += 2.0 * ((n - np.array([0.5, 0.5, 1.0])) ** 2).sum(1)
    return score


def cap_cuts(bm, maps, eps=1e-6, inset=0.004):
    """Close the holes a split leaves with flat caps. glTF meshes are split along UV seams, so a boundary edge
    is a real cut only when no other boundary edge lies at the same place. Each cap takes one texel of the
    rim, sampled `inset` metres in from each cut edge (the surface right around the hole, whatever the size
    of the rim's faces): the one nearest the rim's typical colour and roughness whose normal-map texel is
    nearly flat (a cap has no texture space of its own, so a bumpy texel would shade it oddly). Returns the
    number of caps."""
    def vk(v):
        c = v.co
        return (round(c.x / eps), round(c.y / eps), round(c.z / eps))

    bnd = [e for e in bm.edges if e.is_boundary]
    count = {}
    keys = {}
    for e in bnd:
        k = frozenset((vk(e.verts[0]), vk(e.verts[1])))
        keys[e] = k
        count[k] = count.get(k, 0) + 1
    cut = [e for e in bnd if count[keys[e]] == 1 and len(keys[e]) == 2]
    if not cut:
        return 0
    uv_layer = bm.loops.layers.uv.active
    nxt = {}
    pos = {}
    rim = {}
    for e in cut:
        f = e.link_faces[0]
        lp = next(l for l in f.loops if l.edge == e)
        a, b = lp.vert, lp.link_loop_next.vert            # the face runs a -> b along this edge
        ka, kb = vk(a), vk(b)
        nxt.setdefault(kb, []).append((ka, f))           # so the cap runs b -> a
        pos[ka], pos[kb] = a.co.copy(), b.co.copy()
        if uv_layer is not None:      # a point just inside the rim face, in from the cut's middle
            m = (a.co + b.co) * 0.5
            c = f.calc_center_median()
            span = (c - m).length
            p = m.lerp(c, min(1.0, inset / span)) if span > 0.0 else c
            w = poly_3d_calc([l.vert.co for l in f.loops], p)
            uvp = sum((l[uv_layer].uv * wi for l, wi in zip(f.loops, w)), Vector((0.0, 0.0)))
            rim.setdefault(id(f), []).append(tuple(uvp))
    loops = []
    while nxt:
        start = next(iter(nxt))
        loop = [start]
        faces = []
        k = start
        while True:
            outs = nxt.get(k)
            if not outs:
                break
            k2, f = outs.pop()
            if not outs:
                del nxt[k]
            faces.append(f)
            if k2 == start:
                break
            if k2 in loop:   # a figure eight: give up on this loop
                loop = []
                break
            loop.append(k2)
            k = k2
        if len(loop) >= 3:
            loops.append((loop, faces))
    made = 0
    for loop, faces in loops:
        uv = None
        if uv_layer is not None:
            uvs = [u for f in {id(f): f for f in faces} for u in rim.get(f, [])]
            if uvs:
                uv = uvs[0]
                if maps:
                    uv = uvs[int(np.argmin(_texel_scores(np.array(uvs), maps)))]
        try:
            verts = [bm.verts.new(pos[k]) for k in loop]
            face = bm.faces.new(verts)
        except ValueError:
            continue
        face.material_index = faces[0].material_index
        face.smooth = False
        tri = bmesh.ops.triangulate(bm, faces=[face], quad_method="BEAUTY", ngon_method="BEAUTY")
        for tf in tri["faces"]:
            tf.smooth = False
            if uv is not None:
                for l in tf.loops:
                    l[uv_layer].uv = uv
        made += 1
    return made


def split_tripo(ctx, low, labels):
    """One object per kept label; removed labels are deleted (their boxes stay as anchors)."""
    src = ctx.spec["source"]
    remove = set(src.get("remove", []))
    parts = {}
    maps = tripo_maps([low]) if src.get("cap_holes", True) else {}
    for lab in sorted(set(labels)):
        if lab in remove:
            continue
        o = low.copy()
        o.data = low.data.copy()
        link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        drop = [bm.faces[i] for i in np.nonzero(labels != lab)[0]]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
        if src.get("cap_holes", True):
            n = cap_cuts(bm, maps)
            if n:
                ctx.problems.info(f"{lab}: capped {n} holes")
                log(f"{lab}: capped {n} holes left by the split")
        bm.to_mesh(o.data)
        bm.free()
        o.name = lab
        o.data.name = lab
        parts[lab] = o
        ctx.kinds[lab] = "tripo"
    for lab in remove:
        if lab not in set(labels):
            ctx.problems.warn(f"source.remove names '{lab}', but no faces carry that label")
    remove_object(low)
    return parts


# ===================================================================================== Tripo mesh repairs
# Tools a Gearling's module uses on a kept Tripo part (after_tripo), where Tripo's mesh has shards, holes,
# inside-out faces or open seams. They work on the part's real surface, keep its UVs and its normals
# everywhere they don't change it, and leave a closed, consistently wound mesh where they did.
def _outline_pockets(P, touch=0.01):
    """Where a closed 2D outline crosses or touches itself (two of its edges cross, or a vertex lies within
    touch of an edge that isn't its own, as where a bow tie was split into two vertices on one spot): for each
    such place, the shorter run of edge indices (i, j), the stretch that folds back (j may pass the end; take
    it modulo the length). Empty when the outline is simple."""
    n = len(P)

    def o(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def seg_d(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / max(dx * dx + dy * dy, 1e-12)))
        return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)

    def run(i, j):
        f = (j - i) % n
        return (i, i + f) if f <= n // 2 else (j, j + (i - j) % n)
    out = []
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            c, d = P[j], P[(j + 1) % n]
            if o(c, d, a) * o(c, d, b) < 0 and o(a, b, c) * o(a, b, d) < 0:
                out.append(run(i, j))
    for i in range(n):
        for j in range(n):
            if j == i or j == (i - 1) % n:
                continue
            if seg_d(P[i], P[j], P[(j + 1) % n]) < touch:
                out.append(run(i, j))
    return sorted(set(out))


class MeshEdit:
    """Open a kept part for repair: a bmesh in kit centimetres (x left, y up, z forward), welded by position
    (glTF splits vertices along UV seams; UVs and normals stay per corner, so welding changes nothing that
    shows), with each corner's normal kept. close() writes the mesh back: corners of faces in self.reshaded
    get the smooth normal of the new surface, the rest keep theirs."""

    def __init__(self, obj, tags=()):
        self.obj = obj
        me = obj.data
        if obj.matrix_world != Matrix.Identity(4):
            raise RuntimeError(f"MeshEdit: {obj.name} must have its transform applied")
        cn = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        cn = np.stack([cn[:, 0], cn[:, 2], -cn[:, 1]], 1)        # kit axes, like the bmesh below
        a = me.attributes.get("kit_cn")
        if a is None:
            a = me.attributes.new("kit_cn", "FLOAT_VECTOR", "CORNER")
        a.data.foreach_set("vector", cn.ravel())
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.transform(Matrix(((1 / CM, 0, 0, 0), (0, 0, 1 / CM, 0), (0, -1 / CM, 0, 0), (0, 0, 0, 1))))
        self.cn = bm.loops.layers.float_vector.get("kit_cn")
        self.uv = bm.loops.layers.uv.active
        for name in tags:          # face tags, made before any face is picked (a new layer drops earlier picks)
            bm.faces.layers.int.new(name)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)     # 1 micron in kit cm
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        self.bm = bm
        self.reshaded = set()          # faces (BMFace) whose corners get the new surface's normals
        self.own_normals = set()       # faces whose corner normals were set by the tool that made them
        self.log = []

    # -------------------------------------------------------------------------------- selection helpers
    def faces_in(self, centre, radii, normal=None, min_dot=None):
        """Faces whose centre lies in the ellipsoid (centre, radii (x, y, z) in kit cm), optionally only those
        whose normal points along `normal` (dot >= min_dot)."""
        c = Vector(centre)
        r = Vector(radii)
        out = []
        for f in self.bm.faces:
            d = f.calc_center_median() - c
            if (d.x / r.x) ** 2 + (d.y / r.y) ** 2 + (d.z / r.z) ** 2 > 1.0:
                continue
            if normal is not None and f.normal.dot(Vector(normal).normalized()) < min_dot:
                continue
            out.append(f)
        return out

    def tag(self, faces, value, name="kit_tag"):
        """Mark faces with an integer (a face attribute that survives close(); remove it when done). The layer
        must be named in MeshEdit(obj, tags=...)."""
        layer = self.bm.faces.layers.int.get(name)
        if layer is None:
            raise RuntimeError(f"MeshEdit.tag: make the '{name}' layer when opening the mesh (tags=...)")
        for f in faces:
            if f.is_valid:
                f[layer] = value

    # ------------------------------------------------------------------------------------------- fixes
    def drop_fins(self, faces):
        """Where more than two of `faces` (and their neighbours) share an edge, delete the smallest of those
        among `faces` until two are left. Returns how many went."""
        fs = set(faces)
        gone = 0
        # in the faces' own order, not a set's: a set of mesh elements iterates by memory address, which changes
        # from run to run, and the file would not rebuild byte for byte
        for e in list(dict.fromkeys(e for f in faces if f.is_valid for e in f.edges)):
            if not e.is_valid:
                continue
            lf = list(e.link_faces)
            if len(lf) <= 2:
                continue
            cand = sorted((f for f in lf if f in fs), key=lambda f: f.calc_area())
            for f in cand[:len(lf) - 2]:
                bmesh.ops.delete(self.bm, geom=[f], context="FACES_ONLY")
                fs.discard(f)
                gone += 1
        self._clean_loose()
        return gone

    def _clean_loose(self):
        loose_e = [e for e in self.bm.edges if not e.link_faces]
        if loose_e:
            bmesh.ops.delete(self.bm, geom=loose_e, context="EDGES")
        loose_v = [v for v in self.bm.verts if not v.link_faces]
        if loose_v:
            bmesh.ops.delete(self.bm, geom=loose_v, context="VERTS")

    def boundary_loops(self, undirected=False):
        """Every open loop: (ordered BMVerts, ordered BMEdges), each edge running the way its face doesn't.
        undirected: follow the open edges whichever way their faces wind (a rim whose faces disagree on
        their winding is still one loop); every vertex of a loop then has exactly two open edges."""
        if undirected:
            adj = {}
            for e in self.bm.edges:
                if e.is_boundary:
                    for v in e.verts:
                        adj.setdefault(v, []).append(e)
            loops, seen = [], set()
            for v0, es0 in adj.items():
                if v0 in seen or len(es0) != 2:
                    continue
                vs, es = [v0], []
                seen.add(v0)
                v, e = v0, es0[0]
                ok = True
                while True:
                    es.append(e)
                    v = e.other_vert(v)
                    if v is v0:
                        break
                    if v in seen or len(adj.get(v, ())) != 2:
                        ok = False
                        break
                    seen.add(v)
                    vs.append(v)
                    e = adj[v][0] if adj[v][1] is e else adj[v][1]
                if ok and len(vs) >= 3:
                    loops.append((vs, es))
            return loops
        nxt = {}
        for e in self.bm.edges:
            if not e.is_boundary:
                continue
            lp = e.link_loops[0]
            a, b = lp.vert, lp.link_loop_next.vert        # the face runs a -> b; the hole runs b -> a
            nxt.setdefault(b, []).append((a, e))
        loops = []
        while nxt:
            start = next(iter(nxt))
            vs, es = [start], []
            v = start
            ok = True
            while True:
                outs = nxt.get(v)
                if not outs:
                    ok = False
                    break
                v2, e = outs.pop()
                if not outs:
                    del nxt[v]
                es.append(e)
                if v2 is start:
                    break
                if v2 in vs:
                    ok = False
                    break
                vs.append(v2)
                v = v2
            if ok and len(vs) >= 3:
                loops.append((vs, es))
        return loops

    def fill_holes(self, centre=None, radius=None, max_perimeter_cm=6.0):
        """Close small open loops (near centre, if given) with triangles. Where the loop's corners all lie in
        one UV island of their neighbours, the new faces carry that island's UVs (the paint runs on across
        the patch); otherwise each takes one texel, the UV its neighbour has at the loop's first corner."""
        made = 0
        for vs, es in self.boundary_loops(undirected=True):
            per = sum(e.calc_length() for e in es)
            if per > max_perimeter_cm:
                continue
            if centre is not None:
                m = sum((v.co for v in vs), Vector()) / len(vs)
                if (m - Vector(centre)).length > radius:
                    continue
            made += self._fill_loop(vs, es, per)
        return made

    def _fill_loop(self, vs, es, per):
        """Close one open loop (es[i] joins vs[i] and vs[i + 1]) with triangles: see fill_holes. Returns 1 if
        it made faces, else 0."""
        twin = next((f for f in vs[0].link_faces if set(f.verts) == set(vs)), None)
        if twin is not None:          # the "hole" is a loose face's own outline: drop the loose face
            if all(e.is_boundary for e in twin.edges):
                bmesh.ops.delete(self.bm, geom=[twin], context="FACES_ONLY")
                self._clean_loose()
            return 0
        # wind the new faces against the faces round the hole (most of them, where they disagree)
        along = 0
        for i, e in enumerate(es):
            lp = e.link_loops[0]
            along += 1 if lp.vert is vs[i] else -1
        if along > 0:
            vs = [vs[0]] + vs[1:][::-1]
            es = es[::-1]
        uv = None
        vuv = {}
        if self.uv is not None:
            lp = es[0].link_loops[0]
            uv = lp[self.uv].uv.copy()
            for e in es:
                for lp in e.link_loops:
                    vuv.setdefault(lp.vert, lp[self.uv].uv.copy())
                    vuv.setdefault(lp.link_loop_next.vert, lp.link_loop_next[self.uv].uv.copy())
            if len(vuv) == len(vs):
                mu = sum(vuv.values(), Vector((0.0, 0.0))) / len(vuv)
                span = max((u - mu).length for u in vuv.values())
                if span > 0.004 * max(per, 1.0):     # corners in different islands: one texel
                    vuv = {}
            else:
                vuv = {}
        cn = sum((lp[self.cn] for e in es for lp in e.link_loops), Vector()).normalized()
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return 0
        f.material_index = es[0].link_faces[0].material_index
        f.smooth = True
        tri = bmesh.ops.triangulate(self.bm, faces=[f], quad_method="BEAUTY", ngon_method="BEAUTY")["faces"]
        for t in tri:
            t.smooth = True
            for lp in t.loops:
                if uv is not None:
                    lp[self.uv].uv = vuv.get(lp.vert, uv)
                lp[self.cn] = cn
            self.reshaded.add(t)
        return 1

    def flatten(self, faces, centre, normal, up, collar_cm=2.0):
        """Lay a crumpled patch (shards, deep cuts) back onto the smooth surface around it. The patch's
        inner vertices are spread over the plane by the mean of their neighbours (a Tutte embedding: with the
        rim held, no face folds over), then lifted onto a quadric fitted to the clean surface in a collar
        round the patch, plus a smooth correction that meets the rim's real height (so no step shows at the
        patch's edge). Every face of the patch is wound to face along `normal` (outward). Faces keep their
        UVs (stretched where the shape changed: give the patch new ones). Returns the patch's frame
        (centre, t1, t2, n: a vertex's patch coordinates are (co - centre) . t1 and . t2)."""
        bm = self.bm
        fs = [f for f in faces if f.is_valid]
        n = Vector(normal).normalized()
        t2 = (Vector(up) - n * Vector(up).dot(n)).normalized()
        t1 = t2.cross(n)
        c = Vector(centre)
        verts = list(dict.fromkeys(v for f in fs for v in f.verts))     # ordered (see drop_fins)
        fset = set(fs)
        fixed_l = [v for v in verts if any(g not in fset for g in v.link_faces) or v.is_boundary]
        fixed = set(fixed_l)
        inner = [v for v in verts if v not in fixed]
        rim_r = max(((v.co - c) - n * (v.co - c).dot(n)).length for v in fixed) if fixed else 0.0
        collar = [v for v in bm.verts if v not in verts and
                  ((v.co - c) - n * (v.co - c).dot(n)).length < rim_r + collar_cm and
                  abs((v.co - c).dot(n)) < 4.0 and v.normal.dot(n) > 0.3]
        pts = collar + fixed_l
        U = np.array([[(v.co - c).dot(t1), (v.co - c).dot(t2)] for v in pts])
        H = np.array([(v.co - c).dot(n) for v in pts])

        def quad(u, w):
            return np.stack([np.ones_like(u), u, w, u * u, u * w, w * w], -1)
        coef = np.linalg.lstsq(quad(U[:, 0], U[:, 1]), H, rcond=None)[0]
        resid = float(np.sqrt(np.mean((quad(U[:, 0], U[:, 1]) @ coef - H) ** 2)))
        idx = {v: i for i, v in enumerate(inner)}
        m = len(inner)
        if m:
            L = np.zeros((m, m))
            rhs = np.zeros((m, 3))      # patch u, patch v, and the rim's height off the quadric
            for v, i in idx.items():
                nb = [e.other_vert(v) for e in v.link_edges if any(g in fset for g in e.link_faces)]
                L[i, i] = len(nb)
                for w in nb:
                    if w in idx:
                        L[i, idx[w]] -= 1.0
                    else:
                        d = w.co - c
                        a, b = d.dot(t1), d.dot(t2)
                        rhs[i] += (a, b, d.dot(n) - float(quad(np.array(a), np.array(b)) @ coef))
            sol = np.linalg.solve(L, rhs)
            for v, i in idx.items():
                u, w_, r = sol[i]
                h = float(quad(np.array(u), np.array(w_)) @ coef) + float(r)
                v.co = c + t1 * float(u) + t2 * float(w_) + n * h

        # every face wound to face along n: counter-clockwise in (t1, t2)
        def signed(f):
            P = [((l.vert.co - c).dot(t1), (l.vert.co - c).dot(t2)) for l in f.loops]
            return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
        # slivers that stand up out of the patch (two sides of a folded shard landed on one spot): merge the
        # two corners nearest each other in the patch's plane, at the rim's corner if one is on the rim
        merged = 0
        for _ in range(4 * len(fs)):
            bm.normal_update()
            bad = next((f for f in fs if f.is_valid and f.normal.dot(n) < 0.3 and
                        abs(signed(f)) < 0.5 * f.calc_area() + 1e-9), None)
            if bad is None:
                break
            ring = list(bad.verts)
            pairs = [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]

            def gap(p):
                d = p[0].co - p[1].co
                return (d - n * d.dot(n)).length
            a, b = min(pairs, key=gap)
            if a in fixed and b in fixed:
                pairs = [p for p in pairs if not (p[0] in fixed and p[1] in fixed)]
                if not pairs:
                    fs = [f for f in fs if f is not bad]
                    continue
                a, b = min(pairs, key=gap)
            keep = a if a in fixed else b if b in fixed else None
            co = keep.co.copy() if keep is not None else (a.co + b.co) / 2
            bmesh.ops.pointmerge(bm, verts=[a, b], merge_co=co)
            merged += 1
            fs = [f for f in fs if f.is_valid]
            fixed = {v for v in fixed if v.is_valid}
        fs = [f for f in fs if f.is_valid and len(f.verts) >= 3]
        flip = [f for f in fs if signed(f) < 0]
        if flip:
            bmesh.ops.reverse_faces(bm, faces=flip)
        for f in fs:
            f.smooth = True
            self.reshaded.add(f)
        bm.normal_update()
        folded = sum(1 for f in fs if f.normal.dot(n) < 0.2)
        self.log.append(f"flattened {len(fs)} faces ({m} vertices moved) onto a surface fitted to {len(pts)} "
                        f"collar vertices (fit {resid:.2f} cm rms, met at the rim); {merged} standing slivers "
                        f"merged; {len(flip)} faces turned outward; {folded} faces more than 78 degrees off the "
                        f"patch normal")
        return {"centre": c, "t1": t1, "t2": t2, "n": n, "faces": fs, "fit_rms_cm": resid, "folded": folded}

    def match_winding(self, faces):
        """Turn faces whose winding disagrees with their own corner normals (they show their back). Faces
        this edit made or reshaped (flatten, fills, sleeves) are wound already and are left alone."""
        flip = []
        for f in faces:
            if not f.is_valid or f in self.reshaded or f in self.own_normals:
                continue
            cn = sum((lp[self.cn] for lp in f.loops), Vector())
            if cn.length > 1e-9 and f.normal.dot(cn) < 0:
                flip.append(f)
        if flip:
            bmesh.ops.reverse_faces(self.bm, faces=flip)
        return len(flip)

    def drop_inside(self, centre, axis, radius_cm, below_cm, above_cm, outer_cm=None, facing=0.6):
        """Delete faces whose centre lies inside a cylinder round a joint's axis: the flat caps, plugs and
        inner walls Tripo and the split leave in a joint's opening, so the opening's outer rim is left clean.
        Out to outer_cm from the axis, faces that face along the axis (|normal . axis| > facing: caps, not the
        joint's outer wall) go too."""
        c = Vector(centre)
        ax = Vector(axis).normalized()
        drop = []
        for f in self.bm.faces:
            d = f.calc_center_median() - c
            h = d.dot(ax)
            if not (-below_cm <= h <= above_cm):
                continue
            r = (d - ax * h).length
            if r < radius_cm or (outer_cm is not None and r < outer_cm and abs(f.normal.dot(ax)) > facing):
                drop.append(f)
        if drop:
            bmesh.ops.delete(self.bm, geom=drop, context="FACES_ONLY")
            self._clean_loose()
        return len(drop)

    def drop_hidden(self, centre, radius_cm, reach_cm=15.0, cone_deg=35.0):
        """Delete faces near centre that look into the part's own hollow: inner walls, plugs and inward caps
        in a joint's opening, which leave its rim ragged. A face goes when rays from it along its normal and
        four tilted cone_deg from it all meet the part again within reach_cm. The outer skin looks out, so
        it stays."""
        bm = self.bm
        bm.normal_update()
        bm.faces.index_update()
        tree = BVHTree.FromBMesh(bm)
        c = Vector(centre)
        ct, st = math.cos(math.radians(cone_deg)), math.sin(math.radians(cone_deg))
        drop = []
        for f in bm.faces:
            p = f.calc_center_median()
            if (p - c).length > radius_cm or f.normal.length < 0.5:
                continue
            nrm = f.normal
            a = nrm.orthogonal().normalized()
            b = nrm.cross(a)
            dirs = [nrm] + [(nrm * ct + (a * math.cos(k * math.pi / 2) + b * math.sin(k * math.pi / 2)) * st)
                            for k in range(4)]
            hidden = True
            for d in dirs:
                loc, _, idx, _ = tree.ray_cast(p + d * 1e-3, d, reach_cm)
                if loc is None or idx == f.index:
                    hidden = False
                    break
            if hidden:
                drop.append(f)
        if drop:
            bmesh.ops.delete(bm, geom=drop, context="FACES_ONLY")
            self._clean_loose()
        return len(drop)

    def drop_specks(self, centre, radius_cm, max_faces=150):
        """Delete small loose pieces (edge-connected, at most max_faces faces) whose middle is near centre:
        flaps and slivers left in an opening once its insides are gone."""
        seen = set()
        c = Vector(centre)
        gone = 0
        for f in list(self.bm.faces):
            if f in seen or not f.is_valid:
                continue
            comp, stack = [], [f]
            seen.add(f)
            while stack:
                g = stack.pop()
                comp.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h not in seen:
                            seen.add(h)
                            stack.append(h)
            if len(comp) > max_faces:
                continue
            mid = sum((g.calc_center_median() for g in comp), Vector()) / len(comp)
            if (mid - c).length < radius_cm:
                bmesh.ops.delete(self.bm, geom=comp, context="FACES_ONLY")
                gone += len(comp)
        if gone:
            self._clean_loose()
        return gone

    def split_bowties(self):
        """Where two fans of faces meet at one vertex of an open rim (a bow tie), give each fan its own
        vertex, so every open rim is one simple loop."""
        n = 0
        for v in list(self.bm.verts):
            if not v.is_valid:
                continue
            be = [e for e in v.link_edges if e.is_boundary]
            if len(be) > 2:
                bmesh.utils.vert_separate(v, be)
                n += 1
        return n

    def drop_flat_caps(self, centre, radius):
        """Delete the kit's flat split caps (flat-shaded faces with a single texel) near centre."""
        c = Vector(centre)
        caps = []
        for f in self.bm.faces:
            if f.smooth or (f.calc_center_median() - c).length > radius:
                continue
            if self.uv is not None:
                uvs = {tuple(round(x, 6) for x in lp[self.uv].uv) for lp in f.loops}
                if len(uvs) > 1:
                    continue
            caps.append(f)
        if caps:
            bmesh.ops.delete(self.bm, geom=caps, context="FACES_ONLY")
            self._clean_loose()
        return len(caps)

    def clear_to_seam(self, centre, radius, reach_cm=30.0, axis=None, facing=0.5):
        """Clear a joint's opening back to the split's own seam: the kit's flat split caps near centre go, and
        so does every face near centre that the outer skin can't reach, edge to edge, without crossing the
        caps' outline (the seam) or an edge shared by more than two faces (where a ledge, a flap, an inner wall
        or a doubled layer meets the skin): the inner walls, plugs, flaps and doubled strips Tripo left in the
        opening. The outer skin is found from the faces beyond radius that look out (a ray along the face's
        normal meets nothing within reach_cm). With axis (out of the opening), the undersides left bare where
        a doubled strip went are turned over: faces near centre that face back into the part (normal against
        axis by more than `facing`) with nothing over them (a ray along axis meets nothing within reach_cm)
        would show their backs through the seam as an inside-out ledge (and an engine that culls back faces
        would show a gap there). Deleting them instead would leave a rim that folds back over itself. The rim
        left is a simple loop, the seam or just below it where a doubled strip went, and plug() closes it.
        Returns (caps, other faces dropped, undersides turned)."""
        bm = self.bm
        bm.normal_update()
        c = Vector(centre)
        caps = set()
        for f in bm.faces:
            if f.smooth or (f.calc_center_median() - c).length > radius:
                continue
            if self.uv is not None:
                uvs = {tuple(round(x, 6) for x in lp[self.uv].uv) for lp in f.loops}
                if len(uvs) > 1:
                    continue
            caps.add(f)
        if not caps:
            return 0, 0, 0
        seam = {e for f in caps for e in f.edges if any(g not in caps for g in e.link_faces)}
        bm.faces.index_update()
        tree = BVHTree.FromBMesh(bm)
        seen, stack = set(), []
        for f in bm.faces:
            if f in caps or (f.calc_center_median() - c).length <= radius or f.normal.length < 0.5:
                continue
            p = f.calc_center_median()
            loc, _, _, _ = tree.ray_cast(p + f.normal * 1e-3, f.normal, reach_cm)
            if loc is None:
                seen.add(f)
                stack.append(f)
        while stack:
            f = stack.pop()
            for e in f.edges:
                if e in seam or len(e.link_faces) > 2:
                    continue
                for g in e.link_faces:
                    if g not in caps and g not in seen:
                        seen.add(g)
                        stack.append(g)
        inner = [f for f in bm.faces if f not in caps and f not in seen
                 and (f.calc_center_median() - c).length <= radius]
        bmesh.ops.delete(bm, geom=list(caps) + inner, context="FACES_ONLY")
        self._clean_loose()
        under = 0
        if axis is not None:
            ax = Vector(axis).normalized()
            bm.normal_update()
            bm.faces.index_update()
            tree = BVHTree.FromBMesh(bm)
            bare = []
            for f in bm.faces:
                p = f.calc_center_median()
                if (p - c).length > radius or f.normal.length < 0.5 or f.normal.dot(ax) > -facing:
                    continue
                loc, _, _, _ = tree.ray_cast(p + ax * 1e-3, ax, reach_cm)
                if loc is None:
                    bare.append(f)
            if bare:
                bmesh.ops.reverse_faces(bm, faces=bare)
                bm.normal_update()
                for f in bare:                    # shaded as they now face (narrow ledges: flat is fine)
                    for lp in f.loops:
                        lp[self.cn] = f.normal.copy()
                self.own_normals.update(bare)
                under = len(bare)
        return len(caps), len(inner), under

    def cap(self, centre, axis, dome_cm=1.0, rings=3, max_dist_cm=4.0):
        """Close the largest open loop near centre (a joint's opening) with a cap: rings of the loop drawn in
        toward its middle and domed dome_cm along axis (out of this part, into the part it joins), round a
        middle vertex. Its faces face along axis and are smooth among themselves; their UVs are the rim's
        (set them after, see the return). The part is then closed there, so a turn of the joint shows the
        cap's painted face in the seam, never the hollow inside. Returns {faces, rim_uvs, rim_cm, radius_cm,
        dome_cm} or None when no loop is near."""
        bm = self.bm
        c0 = Vector(centre)
        ax = Vector(axis).normalized()
        best = None
        for vs, es in self.boundary_loops(undirected=True):
            m = sum((v.co for v in vs), Vector()) / len(vs)
            per = sum(e.calc_length() for e in es)
            if (m - c0).length < max_dist_cm and (best is None or per > best[2]):
                best = (vs, es, per)
        if best is None:
            for vs, es in self.boundary_loops(undirected=True):
                m = sum((v.co for v in vs), Vector()) / len(vs)
                self.log.append(f"cap: no rim near {[round(x, 2) for x in c0]}; open loop of {len(vs)} vertices "
                                f"at {[round(x, 2) for x in m]}")
            return None
        vs, es, per = best
        mid = sum((v.co for v in vs), Vector()) / len(vs)
        e1 = ax.orthogonal().normalized()
        e2 = ax.cross(e1)
        P = [((v.co - mid).dot(e1), (v.co - mid).dot(e2)) for v in vs]
        area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
        if area < 0:                      # counter-clockwise seen from +axis: the new faces face along axis
            vs = vs[::-1]
        rim_uvs = []
        if self.uv is not None:
            for e in es:
                for lp in e.link_loops:
                    rim_uvs.append(lp[self.uv].uv.copy())
        mat = es[0].link_faces[0].material_index
        rows = [vs]
        for k in range(rings - 1, 0, -1):
            s_ = k / rings
            rows.append([bm.verts.new(mid + (v.co - mid) * s_ + ax * (dome_cm * (1 - s_ * s_))) for v in vs])
        tip = bm.verts.new(mid + ax * dome_cm)
        new_faces = []
        n = len(vs)
        for a, b in zip(rows[:-1], rows[1:]):
            for i in range(n):
                j = (i + 1) % n
                try:
                    new_faces.append(bm.faces.new([a[i], a[j], b[j], b[i]]))
                except ValueError:
                    pass
        for i in range(n):
            try:
                new_faces.append(bm.faces.new([rows[-1][i], rows[-1][(i + 1) % n], tip]))
            except ValueError:
                pass
        tri = bmesh.ops.triangulate(bm, faces=new_faces, quad_method="BEAUTY", ngon_method="BEAUTY")["faces"]
        bm.normal_update()
        fs = set(tri)
        for f in tri:
            f.material_index = mat
            f.smooth = True
        for f in tri:                     # smooth across the cap, a crease where it meets the part's skin
            for lp in f.loops:
                nn = sum((g.normal for g in lp.vert.link_faces if g in fs), Vector())
                lp[self.cn] = nn.normalized() if nn.length > 1e-9 else f.normal.copy()
        self.own_normals.update(tri)
        rad = sum(((v.co - mid) - ax * (v.co - mid).dot(ax)).length for v in vs) / n
        along = sum(1 for f in tri if f.normal.dot(ax) > 0)
        self.log.append(f"cap: rim of {n} vertices ({per:.1f} cm round, radius {rad:.1f} cm) closed by a cap of "
                        f"{len(tri)} faces domed {dome_cm} cm along its axis ({along} of them face along it)")
        return {"faces": tri, "rim_uvs": rim_uvs, "rim_cm": per, "radius_cm": rad, "dome_cm": dome_cm}

    def sleeve(self, centre, axis, length_cm, shrink_cm, dome_cm=None, segments=32, max_dist_cm=3.0):
        """Close the open loop nearest centre with a sleeve: a tube that leaves the loop's rim, steps
        shrink_cm inward and runs length_cm along axis (out of this part, into the part it joins), then
        closes in a dome. It fills the joint, so when the parts turn the gap shows painted surface, not the
        hollow inside. Each face of the tube takes the UVs of the rim edge it rises from (the rim's own
        paint, drawn up the sleeve)."""
        bm = self.bm
        c0 = Vector(centre)
        ax = Vector(axis).normalized()
        best = None
        for vs, es in self.boundary_loops():
            m = sum((v.co for v in vs), Vector()) / len(vs)
            d = (m - c0).length
            per = sum(e.calc_length() for e in es)
            if d < max_dist_cm and (best is None or per > best[2]):
                best = (vs, es, per)
        if best is None:
            for vs, es in self.boundary_loops():
                m = sum((v.co for v in vs), Vector()) / len(vs)
                self.log.append(f"sleeve: no rim near {list(c0)}; open loop of {len(vs)} vertices at "
                                f"{[round(x, 2) for x in m]}")
            return None
        vs, es, total = best
        nv = len(vs)
        P = [v.co.copy() for v in vs]
        seg_len = [(P[(i + 1) % nv] - P[i]).length for i in range(nv)]
        cum = [0.0]
        for s_ in seg_len:
            cum.append(cum[-1] + s_)
        total = cum[-1]
        mid = sum(P, Vector()) / nv
        lift0 = sum((p - mid).dot(ax) for p in P) / nv

        def on_rim(t):
            t = min(max(t, 0.0), total)
            for i in range(nv):
                if t <= cum[i + 1] + 1e-9:
                    f = (t - cum[i]) / max(seg_len[i], 1e-12)
                    return P[i].lerp(P[(i + 1) % nv], min(max(f, 0.0), 1.0)), i, f
            return P[0].copy(), nv - 1, 1.0

        edge_uv = []
        for i in range(nv):
            e = es[i]
            if self.uv is None:
                edge_uv.append(None)
                continue
            lp = e.link_loops[0]                     # the old face runs vs[i+1] -> vs[i] along this edge
            if lp.vert is vs[(i + 1) % nv]:
                edge_uv.append((lp.link_loop_next[self.uv].uv.copy(), lp[self.uv].uv.copy()))
            else:
                edge_uv.append((lp[self.uv].uv.copy(), lp.link_loop_next[self.uv].uv.copy()))

        def uv_for(i, f):
            if edge_uv[i] is None:
                return None
            a, b = edge_uv[i]
            return a.lerp(b, min(max(f, 0.0), 1.0))

        mat = es[0].link_faces[0].material_index
        rad = sum(((p - mid) - ax * (p - mid).dot(ax)).length for p in P) / nv
        dome = rad * 0.55 if dome_cm is None else dome_cm
        prof = [(0.45 * shrink_cm, 0.12 * length_cm), (shrink_cm, 0.35 * length_cm), (shrink_cm, length_cm)]
        for k in (1, 2, 3):
            a = math.radians(90 * k / 4)
            prof.append((shrink_cm + (rad - shrink_cm) * (1 - math.cos(a)), length_cm + dome * math.sin(a)))
        params = [total * j / segments for j in range(segments)]
        where = [on_rim(t) for t in params]
        R = []
        for s_, hgt in prof:
            row = []
            for p, i, f in where:
                d = p - mid
                radial = d - ax * d.dot(ax)
                rl = radial.length
                q = mid + ax * d.dot(ax) + (radial * ((rl - s_) / rl) if rl > s_ + 1e-6 else radial * 0.05) + ax * hgt
                row.append(bm.verts.new(q))
            R.append(row)
        tip = bm.verts.new(mid + ax * (lift0 + length_cm + dome))
        new_faces = []

        def face(verts, uvs):
            try:
                fc = bm.faces.new(verts)
            except ValueError:
                return
            fc.material_index = mat
            fc.smooth = True
            if self.uv is not None:
                for lp, u in zip(fc.loops, uvs):
                    lp[self.uv].uv = u
            new_faces.append(fc)

        A = cum[:nv] + [total]
        Bp = params + [total]
        a = b = 0
        while a < nv or b < segments:
            if b >= segments or (a < nv and A[a + 1] <= Bp[b + 1]):
                fb = (Bp[b] - cum[a]) / max(seg_len[a], 1e-12)
                face([vs[a], vs[(a + 1) % nv], R[0][b % segments]], [uv_for(a, 0.0), uv_for(a, 1.0), uv_for(a, fb)])
                a += 1
            else:
                e = a if a < nv else nv - 1
                fr = 0.0 if a < nv else 1.0
                f1 = (Bp[b] - cum[e]) / max(seg_len[e], 1e-12)
                f2 = (Bp[b + 1] - cum[e]) / max(seg_len[e], 1e-12)
                face([vs[a % nv], R[0][(b + 1) % segments], R[0][b % segments]],
                     [uv_for(e, fr), uv_for(e, f2), uv_for(e, f1)])
                b += 1
        for k in range(len(R) - 1):
            for j in range(segments):
                j2 = (j + 1) % segments
                _, e1, f1 = where[j]
                _, e2, f2 = where[j2]
                fb2 = f2 if e2 == e1 else 1.0
                face([R[k][j], R[k][j2], R[k + 1][j2], R[k + 1][j]],
                     [uv_for(e1, f1), uv_for(e1, fb2), uv_for(e1, fb2), uv_for(e1, f1)])
        for j in range(segments):
            j2 = (j + 1) % segments
            _, e1, f1 = where[j]
            face([R[-1][j], R[-1][j2], tip], [uv_for(e1, f1)] * 3)
        bm.normal_update()
        inward = 0
        for fc in new_faces:
            cc = fc.calc_center_median()
            d = cc - (mid + ax * (cc - mid).dot(ax))
            if fc.normal.dot(d) < 0:
                inward += 1
        for fc in new_faces:
            self.reshaded.add(fc)
        self.log.append(f"sleeve: rim of {nv} vertices ({total:.1f} cm round, radius {rad:.1f} cm) closed by a "
                        f"{length_cm} cm tube {shrink_cm} cm inside it and a {dome:.1f} cm dome: {len(new_faces)} "
                        f"faces, {inward} facing inward")
        return {"faces": new_faces, "rim_cm": total, "radius_cm": rad, "inward": inward}

    def plug(self, centre, axis, rise_cm=0.4, dome_cm=None, inset_cm=0.4, segments=32, max_dist_cm=4.0,
             uv=None, rows=2, dome_rows=4, ring_at=0.5):
        """Close the largest open loop near centre (a joint's opening, however ragged its rim) with a plug,
        without touching the part's own faces. The rim is filled out to a clean circle just inside it, and from
        the circle a smooth collar rises rise_cm along axis (out of this part, into the part it joins) and
        closes in a dome of dome_cm (default a third of the circle's radius). The fill is laid out by each rim
        vertex's angle round the axis and its height up it, so a rim that zigzags up and down the axis (its
        outline across the axis folding back over itself, or passing one spot twice where a bow tie was split)
        still makes one simple outline round the circle. Every new face faces out of the part and the new faces
        are smooth among themselves, so when the joint turns the seam shows a closed painted surface, never the
        hollow inside or a face's back. The circle is centred on the projected rim's area centroid, inset_cm
        inside the rim's nearest edge, at the height up the axis below which ring_at of the rim lies (0.5: the
        median; 1: the rim's top, so where the rim dips the fill rises from it like a wall). uv: (u, v, span) puts every new corner in a span-wide square round
        (u, v), by its place across the axis (one patch of plain paint, with real UV area), or uv(rim_uvs) gives
        that triple; without it, the corners take the rim's first UV. A fill that leaves any rim or circle edge
        open is undone. Returns {faces, rim_cm, radius_cm, rise_cm, dome_cm, fill, along, folded, ...} or None
        when no loop is near or the fill fails."""
        bm = self.bm
        c0 = Vector(centre)
        ax = Vector(axis).normalized()
        e1 = ax.orthogonal().normalized()
        e2 = ax.cross(e1)
        best = None
        for vs, es in self.boundary_loops(undirected=True):
            m = sum((v.co for v in vs), Vector()) / len(vs)
            per = sum(e.calc_length() for e in es)
            if (m - c0).length < max_dist_cm and (best is None or per > best[2]):
                best = (vs, es, per)
        if best is None:
            self.log.append(f"plug: no open loop near {[round(x, 2) for x in c0]}")
            return None
        vs, es, per = best
        mid = sum((v.co for v in vs), Vector()) / len(vs)
        P = [((v.co - mid).dot(e1), (v.co - mid).dot(e2)) for v in vs]
        n = len(P)
        rim_uvs = [lp[self.uv].uv.copy() for e in es for lp in e.link_loops] if self.uv is not None else []
        if callable(uv):
            uv = uv(rim_uvs)
        a2 = sum(P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1] for i in range(n))
        if abs(a2) < 1e-9:
            self.log.append("plug: the rim has no area across the axis")
            return None
        cx = sum((P[i][0] + P[(i + 1) % n][0]) * (P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1])
                 for i in range(n)) / (3 * a2)
        cy = sum((P[i][1] + P[(i + 1) % n][1]) * (P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1])
                 for i in range(n)) / (3 * a2)

        def seg_d(px, py, ax_, ay_, bx_, by_):
            dx, dy = bx_ - ax_, by_ - ay_
            t = max(0.0, min(1.0, ((px - ax_) * dx + (py - ay_) * dy) / max(dx * dx + dy * dy, 1e-12)))
            return math.hypot(px - ax_ - t * dx, py - ay_ - t * dy)
        dmin = min(seg_d(cx, cy, *P[i], *P[(i + 1) % n]) for i in range(n))
        r_ring = dmin - inset_cm
        if r_ring < 0.3:
            self.log.append(f"plug: the rim leaves no room for a circle (nearest edge {dmin:.2f} cm)")
            return None
        hs = [(v.co - mid).dot(ax) for v in vs]
        h_ring = sorted(hs)[min(n - 1, int(round(ring_at * (n - 1))))]
        cc = mid + e1 * cx + e2 * cy + ax * h_ring
        # the fill's layout: the rim as seen along the axis; where that outline folds back over itself, each
        # rim vertex is drawn nearer the circle's middle the higher up the axis it is (by a factor that grows
        # until the outline comes apart), so points that line up along the axis at different heights separate
        R0 = max(per / (2 * math.pi), 1.0)
        Q = None
        for lam in (None, 4.0, 2.0, 1.0, 0.5, 0.25, 0.125):
            q_ = []
            for (px, py), h in zip(P, hs):
                k = 1.0 if lam is None else math.exp(-(h - h_ring) / (lam * R0))
                q_.append([(px - cx) * k, (py - cy) * k])
            for i in range(n):          # one spot passed twice: each pass steps a little toward its own neighbours
                for j in range(i + 1, n):
                    if math.dist(q_[i], q_[j]) < 1e-3:
                        for k2 in (i, j):
                            qa, qb = q_[(k2 - 1) % n], q_[(k2 + 1) % n]
                            q_[k2] = [q_[k2][0] + 0.2 * ((qa[0] + qb[0]) / 2 - q_[k2][0]),
                                      q_[k2][1] + 0.2 * ((qa[1] + qb[1]) / 2 - q_[k2][1])]
            if not _outline_pockets(q_):
                Q = q_
                break
        if Q is None:
            self.log.append("plug: the rim's outline crosses itself however it is laid out")
            return None
        layout = "as seen along the axis" if lam is None else f"drawn in by height (scale {lam} x the rim's radius)"
        rq = 0.5 * min(seg_d(0.0, 0.0, *Q[i], *Q[(i + 1) % n]) for i in range(n))
        keep = [v.co.copy() for v in vs]
        for v, q in zip(vs, Q):
            v.co = cc + e1 * q[0] + e2 * q[1]
        dirs = [e1 * math.cos(2 * math.pi * j / segments) + e2 * math.sin(2 * math.pi * j / segments)
                for j in range(segments)]
        ring = [bm.verts.new(cc + d * rq) for d in dirs]
        ring_e = [bm.edges.new((ring[j], ring[(j + 1) % segments])) for j in range(segments)]
        mat = es[0].link_faces[0].material_index
        res = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=list(es) + ring_e, normal=ax)
        fill = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]
        bm.normal_update()
        inside = [f for f in fill if ((f.calc_center_median() - cc) - ax * (f.calc_center_median() - cc).dot(ax)
                                      ).length < rq - 1e-6]
        fset = set(fill)
        unfilled = [e for e in list(es) + ring_e if not any(f in fset for f in e.link_faces)]
        rev = [f for f in fill if f.normal.dot(ax) < 0]
        for v, co in zip(vs, keep):
            v.co = co
        for v, d in zip(ring, dirs):
            v.co = cc + d * r_ring
        if inside or not fill or unfilled:
            self.log.append(f"plug: the fill failed ({len(fill)} faces, {len(inside)} inside the circle, "
                            f"{len(unfilled)} edges left open)")
            if fill:
                bmesh.ops.delete(bm, geom=fill, context="FACES_ONLY")
            bmesh.ops.delete(bm, geom=ring, context="VERTS")
            bm.normal_update()
            return None
        if rev:
            bmesh.ops.reverse_faces(bm, faces=rev)
        bm.normal_update()
        folded = sum(1 for f in fill if f.normal.dot(ax) < 0)
        dome = r_ring / 3.0 if dome_cm is None else float(dome_cm)
        R = [ring]
        if rise_cm > 1e-6:
            for k in range(1, rows + 1):
                R.append([bm.verts.new(v.co + ax * (rise_cm * k / rows)) for v in ring])
        rise_cm = max(rise_cm, 0.0)
        top = cc + ax * rise_cm
        for k in range(1, dome_rows):
            a = math.radians(90.0 * k / dome_rows)
            R.append([bm.verts.new(top + (v.co - cc) * math.cos(a) + ax * (dome * math.sin(a))) for v in ring])
        tip = bm.verts.new(top + ax * dome)
        side = []
        for A, Bv in zip(R[:-1], R[1:]):
            for j in range(segments):
                k2 = (j + 1) % segments
                side.append(bm.faces.new([A[j], A[k2], Bv[k2], Bv[j]]))
        for j in range(segments):
            side.append(bm.faces.new([R[-1][j], R[-1][(j + 1) % segments], tip]))
        bm.normal_update()
        out_rev = []
        for f in side:
            c = f.calc_center_median()
            radial = (c - cc) - ax * (c - cc).dot(ax)
            out = radial.normalized() * 0.5 + ax * max((c - top).dot(ax), 0.0) if radial.length > 1e-6 else ax
            if f.normal.dot(out) < 0:
                out_rev.append(f)
        if out_rev:
            bmesh.ops.reverse_faces(bm, faces=out_rev)
        new = fill + side
        bm.normal_update()
        fs = set(new)
        for f in new:
            f.material_index = mat
            f.smooth = True
            for lp in f.loops:
                nn = sum((g.normal for g in lp.vert.link_faces if g in fs), Vector())
                lp[self.cn] = nn.normalized() if nn.length > 1e-9 else f.normal.copy()
        if self.uv is not None:
            if uv is not None:
                u0, v0, span = uv[:3]
                half = max(max(math.hypot(px - cx, py - cy) for px, py in P), r_ring + dome)
                for f in new:
                    for lp in f.loops:
                        d = lp.vert.co - cc
                        lp[self.uv].uv = (u0 + span * 0.5 * d.dot(e1) / half, v0 + span * 0.5 * d.dot(e2) / half)
            else:
                u0 = es[0].link_loops[0][self.uv].uv.copy()
                for f in new:
                    for lp in f.loops:
                        lp[self.uv].uv = u0
        self.own_normals.update(new)
        along = sum(1 for f in fill if f.normal.dot(ax) > 0)
        self.log.append(f"plug: rim of {n} vertices ({per:.1f} cm round) filled with {len(fill)} faces out to a "
                        f"circle of radius {r_ring:.2f} cm (laid out {layout}; {along} facing along the axis, "
                        f"{folded} folded back where the rim zigzags), then a {rise_cm} cm collar and a {dome:.2f} "
                        f"cm dome: {len(side)} faces")
        return {"faces": new, "rim_cm": per, "radius_cm": r_ring, "rise_cm": rise_cm, "dome_cm": dome, "folded": folded,
                "fill": len(fill), "along": along, "centre": list(cc), "rim_uvs": rim_uvs}

    # ------------------------------------------------------------------------------------------- finish
    def close(self, wind=False):
        """Write the mesh back. Corners of reshaded faces take the surrounding skin's normals. wind: a
        reshaded face whose winding then disagrees with those normals (it would show its back where the skin
        faces out) is turned to agree."""
        bm = self.bm
        # two faces on the same corners (a fill over a loose face's outline, or Tripo's own doubles): keep one,
        # Tripo's where there is one
        seen = {}
        dup = []
        for f in bm.faces:
            k = frozenset(f.verts)
            g = seen.get(k)
            if g is None:
                seen[k] = f
            elif g in self.reshaded or g in self.own_normals:
                dup.append(g)
                seen[k] = f
            else:
                dup.append(f)
        if dup:
            bmesh.ops.delete(bm, geom=dup, context="FACES_ONLY")
            self._clean_loose()
            self.log.append(f"{len(dup)} doubled faces dropped")
        bm.normal_update()
        for f in self.reshaded:
            if not f.is_valid or f in self.own_normals:
                continue
            for lp in f.loops:
                v = lp.vert
                keep = [l2[self.cn] for g in v.link_faces if g not in self.reshaded and g not in self.own_normals
                        for l2 in g.loops if l2.vert is v]
                if keep:
                    lp[self.cn] = sum(keep, Vector()).normalized()
                else:
                    lp[self.cn] = v.normal.copy()
        if wind:
            turn = [f for f in self.reshaded if f.is_valid and f not in self.own_normals
                    and f.normal.dot(sum((lp[self.cn] for lp in f.loops), Vector())) < 0]
            if turn:
                bmesh.ops.reverse_faces(bm, faces=turn)
                self.log.append(f"{len(turn)} reshaped faces turned to face the way the skin round them faces")
        bm.transform(Matrix(((CM, 0, 0, 0), (0, 0, -CM, 0), (0, CM, 0, 0), (0, 0, 0, 1))))
        me = self.obj.data
        bm.to_mesh(me)
        bm.free()
        me.update()
        a = me.attributes.get("kit_cn")
        cn = np.empty(len(me.loops) * 3)
        a.data.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        cn = np.stack([cn[:, 0], -cn[:, 2], cn[:, 1]], 1)        # back to Blender axes
        nrm = np.linalg.norm(cn, axis=1, keepdims=True)
        cn = np.where(nrm > 1e-9, cn / np.maximum(nrm, 1e-12), 0.0)
        me.attributes.remove(a)
        me.normals_split_custom_set([tuple(v) for v in cn])
        me.update()
        return self.log


def paint_faces(obj, faces_mask, images, colour_fn, margin_px=2.0, protect=None):
    """Repaint the texels under some faces of a part. faces_mask: bool per face of obj's mesh. images:
    {name: (h, w, 4) float array, written in place}. colour_fn gets the texels' points (n, 3) in kit cm
    and returns {name: (n, 4) values or None}. Texels a margin_px beyond each face's UV triangle are painted
    too (so filtering at island edges picks up the new paint), unless `protect` (h, w bool) marks them as
    another face's. colour_fn(P, rows, cols) also gets the texels' rows and columns. Returns how many texels
    were painted."""
    me = obj.data
    uvl = me.uv_layers.active.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    kco = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / CM
    h, w = next(iter(images.values())).shape[:2]
    done = np.zeros((h, w), dtype=bool)
    total = 0
    for p in me.polygons:
        if not faces_mask[p.index]:
            continue
        li = list(range(p.loop_start, p.loop_start + p.loop_total))
        uvs = np.array([uvl[i].uv[:] for i in li]) * [w, h]
        vids = [me.loops[i].vertex_index for i in li]
        for k in range(1, len(li) - 1):
            tri = [0, k, k + 1]
            T = uvs[tri]
            X3 = kco[[vids[t] for t in tri]]
            x0, y0 = np.floor(T.min(0) - margin_px).astype(int)
            x1, y1 = np.ceil(T.max(0) + margin_px).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
            if x1 < x0 or y1 < y0:
                continue
            a, b, c = T
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
            l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
            l3 = 1 - l1 - l2
            # distance outside the triangle in px, roughly: the most negative barycentric x its height
            edge = np.array([np.linalg.norm(b - c), np.linalg.norm(c - a), np.linalg.norm(a - b)])
            area2 = abs(den)
            hts = area2 / np.maximum(edge, 1e-9)
            outside = np.maximum.reduce([-l1 * hts[0], -l2 * hts[1], -l3 * hts[2], np.zeros_like(l1)])
            inside = outside <= 0
            m = outside <= margin_px
            if protect is not None:
                m &= inside | ~protect[y0:y1 + 1, x0:x1 + 1]
            ys, xs = np.nonzero(m)
            if not len(ys):
                continue
            L = np.stack([l1[ys, xs], l2[ys, xs], l3[ys, xs]], 1)
            L = np.clip(L, -0.5, 1.5)
            L /= L.sum(1, keepdims=True)
            P = L @ X3
            vals = colour_fn(P, ys + y0, xs + x0)
            for name, arr in images.items():
                v = vals.get(name)
                if v is not None:
                    arr[ys + y0, xs + x0] = v
            done[ys + y0, xs + x0] = True
            total += len(ys)
    return int(done.sum())


def uv_owner_mask(objs, shape, skip=None):
    """(h, w) bool: texels inside some face's UV triangle, over every mesh in objs (skip: {obj: face mask}
    of faces to leave out)."""
    h, w = shape
    occ = np.zeros((h, w), dtype=bool)
    for o in objs:
        me = o.data
        if me.uv_layers.active is None:
            continue
        uvl = me.uv_layers.active.data
        sk = (skip or {}).get(o)
        for p in me.polygons:
            if sk is not None and sk[p.index]:
                continue
            uvs = np.array([uvl[i].uv[:] for i in range(p.loop_start, p.loop_start + p.loop_total)]) * [w, h]
            for k in range(1, len(uvs) - 1):
                T = uvs[[0, k, k + 1]]
                x0, y0 = np.floor(T.min(0)).astype(int)
                x1, y1 = np.ceil(T.max(0)).astype(int)
                x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
                if x1 < x0 or y1 < y0:
                    continue
                a, b, c = T
                den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
                if abs(den) < 1e-12:
                    continue
                X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
                l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
                l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
                occ[y0:y1 + 1, x0:x1 + 1] |= (l1 >= 0) & (l2 >= 0) & (1 - l1 - l2 >= 0)
    return occ


def plain_patch(obj, ref_uvs, window_px=9, flat_normal=0.06):
    """A patch of plain paint in a kept part's own base-colour atlas, for new faces that should look like the
    paint round them (a joint's plug, a filled hole): the window_px square, inside the part's own islands,
    whose colour is closest to the brown half of the texels under ref_uvs (their median between the 15th and
    55th luminance percentiles) and that varies least, and where the normal map is near flat. Returns (u, v,
    span, rgb): the window's centre and its size in UV units, for MeshEdit.plug(uv=...)."""
    imgs = part_images(obj)
    base = image_array(imgs["basecolor"])
    h, w = base.shape[:2]
    lum_w = np.array([0.2126, 0.7152, 0.0722])
    C = np.array([base[min(int(u[1] * h), h - 1), min(int(u[0] * w), w - 1), :3] for u in ref_uvs])
    L = C @ lum_w
    band = C[(L >= np.percentile(L, 15)) & (L <= np.percentile(L, 55))]
    ref = np.median(band if len(band) else C, 0)
    own = uv_owner_mask([obj], (h, w)).astype(np.float64)
    k = int(window_px)

    def box(a):
        c = np.cumsum(np.cumsum(np.pad(a, ((1, 0), (1, 0))), 0), 1)
        return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)
    rgb = base[..., :3].astype(np.float64)
    mean = np.stack([box(rgb[..., i]) for i in range(3)], -1)
    var = sum(box(rgb[..., i] ** 2) - mean[..., i] ** 2 for i in range(3))
    score = np.linalg.norm(mean - ref, axis=-1) + 2.0 * np.sqrt(np.maximum(var, 0.0))
    score[box(own) < 0.999] = np.inf
    if "normal" in imgs:
        nrm = image_array(imgs["normal"])[..., :3].astype(np.float64)
        nm = np.stack([box(nrm[..., i]) for i in range(3)], -1)
        score[np.linalg.norm(nm - np.array([0.5, 0.5, 1.0]), axis=-1) > flat_normal] = np.inf
    y, x = np.unravel_index(int(np.argmin(score)), score.shape)
    if not np.isfinite(score[y, x]):
        return None
    cy, cx = y + k / 2.0, x + k / 2.0
    return (cx / w, cy / h, (k - 2) / w, [round(float(c), 3) for c in mean[y, x]])


def image_array(img):
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def store_image(img, arr):
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.update()
    _repack_png(img)


def part_images(obj):
    """{role: image} for the Tripo texture set on a part: basecolor, normal, metallic-roughness."""
    out = {}
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.node_tree:
            continue
        for node in m.node_tree.nodes:
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            role = _tex_role(node.image, [m])
            out.setdefault(role, node.image)
    return out


# ============================================================================================ context
class Ctx:
    def __init__(self, spec, problems):
        self.spec = spec
        self.slug = spec["slug"]
        self.problems = problems
        self.parts = {}            # name -> object
        self.kinds = {}            # name -> source (tripo, remade, module, face-kit, kit)
        self.anchors_tripo = {}    # label -> (min, max) in kit cm
        self.raw_boxes = {}        # Tripo part (segment node or low node) -> (min, max) in kit cm
        self.tripo_raw = None      # each low face's Tripo part
        self.meta = {}
        self.module = None
        self._bvh = {}

    def box(self, name):
        if name in self.parts and self.parts[name].type == "MESH":
            lo, hi = world_box([self.parts[name]])
            a, b = np.array(K(Vector(lo))), np.array(K(Vector(hi)))
            return np.minimum(a, b), np.maximum(a, b)
        if name in self.anchors_tripo:
            return self.anchors_tripo[name]
        if name in self.raw_boxes:
            return self.raw_boxes[name]
        raise SpecError(f"no part or label '{name}' to take a place from")

    @property
    def anchors(self):
        """Label boxes in kit cm, {name: (min, max)}: Tripo's own parts, then the spec's labels over them."""
        out = dict(self.raw_boxes)
        out.update(self.anchors_tripo)
        return out

    def anchor(self, s):
        body = s[1:]
        name, _, where = body.rpartition(".")
        if not name or where not in ("center", "top", "bottom", "front", "back", "left", "right", "min", "max"):
            name, where = body, "center"
        lo, hi = self.box(name)
        c = (lo + hi) / 2
        return {"center": c, "top": [c[0], hi[1], c[2]], "bottom": [c[0], lo[1], c[2]],
                "front": [c[0], c[1], hi[2]], "back": [c[0], c[1], lo[2]], "left": [hi[0], c[1], c[2]],
                "right": [lo[0], c[1], c[2]], "min": lo, "max": hi}[where]

    def point(self, v):
        """POINT spec -> kit point [x, y, z] (cm)."""
        if isinstance(v, str):
            if not v.startswith("@"):
                raise SpecError(f"a place must be [x, y, z] or start with @: {v}")
            return [float(x) for x in self.anchor(v)]
        if isinstance(v, dict):
            p = list(self.point(v["at"])) if "at" in v else [0.0, 0.0, 0.0]
            off = v.get("offset", [0, 0, 0])
            p = [p[i] + off[i] for i in range(3)]
            for i, k in enumerate("xyz"):
                if k in v:
                    p[i] = float(v[k])
            return p
        return [float(x) for x in v]

    def bvh(self, name):
        o = self.parts.get(name)
        if o is None or o.type != "MESH":
            raise SpecError(f"no mesh part '{name}' to snap to")
        key = (name, tuple(round(x, 6) for row in o.matrix_world for x in row), len(o.data.vertices))
        if key not in self._bvh:
            self._bvh[key] = bvh_of([o])[0]
        return self._bvh[key]

    def snap(self, start_cm, dir_kit, name, max_cm=80.0):
        """Cast a ray from a kit point along a kit direction onto a part. Returns (point, normal) in kit cm."""
        hit = self.bvh(name).ray_cast(B(start_cm), Bd(dir_kit), max_cm * CM)
        if hit[0] is None:
            return None
        n = Vector(Kd(hit[1])).normalized()
        if n.dot(Vector(dir_kit)) > 0:
            n = -n
        return K(hit[0]), list(n)


# =============================================================================================== parts
def default_kind(name):
    base = name.split(".")[0].split("-")[0]
    return {"wheels": "wheel"}.get(base, base)


def build_remade(ctx):
    """Parts the spec builds from shapes, the Gearling's module, or as empty joints. A module's build may make
    several parts at once; the spec can still give those parts entries (a pivot, a parent) of their own."""
    waiting = []
    for name, ps in list(ctx.spec["parts"].items()):
        if name in ctx.parts:
            if ctx.kinds.get(name) == "tripo" and any(k in ps for k in ("shapes", "build", "empty")):
                ctx.problems.error(f"part '{name}' is both a Tripo label and remade; remove the label "
                                   f"(source.remove) or rename one")
            continue
        if ps.get("empty"):
            o = link(bpy.data.objects.new(name, None))
            o.empty_display_size = 0.02
            ctx.parts[name] = o
            ctx.kinds[name] = "kit"
            continue
        if "shapes" in ps:
            pieces = [shape(sp, ctx) for sp in ps["shapes"]]
            ang = min(float(sp.get("smooth_deg", 40)) for sp in ps["shapes"])
            ctx.parts[name] = mesh_object(name, pieces, smooth_deg=ang)
            ctx.kinds[name] = "remade"
            continue
        if "build" in ps:
            fn = getattr(ctx.module, ps["build"], None) if ctx.module else None
            if fn is None:
                raise SpecError(f"part '{name}' asks for {ps['build']}() but the Gearling's module doesn't have it")
            out = fn(sys.modules[__name__], ctx, name, ps)
            if isinstance(out, dict):
                for pname, pdef in out.items():
                    if ctx.kinds.get(pname) == "tripo":
                        ctx.problems.error(f"{ps['build']}() makes '{pname}', which is also a Tripo label; remove the "
                                           f"label (source.remove) or rename one")
                    o = join_objects(list(pdef["objects"]), pname)
                    ctx.parts[pname] = o
                    ctx.kinds[pname] = "module"
                    merged = dict(ctx.spec["parts"].get(pname, {}))
                    for k in ("pivot", "axes", "parent", "motion", "kind", "extras"):
                        if k in pdef and k not in merged:
                            merged[k] = pdef[k]
                    ctx.spec["parts"][pname] = merged
                if name not in out:
                    log(f"{ps['build']}() made {sorted(out)}; '{name}' itself is no node")
            else:
                ctx.parts[name] = join_objects(list(out), name)
                ctx.kinds[name] = "module"
            continue
        waiting.append(name)
    for name in waiting:      # maybe a part some module's build made
        if name not in ctx.parts:
            ctx.problems.error(f"part '{name}' is neither a Tripo label nor remade (shapes, build or empty)")


def set_pivots(ctx):
    """Origins at the joints, with the spec's axes (parts the key and face kit made have theirs already)."""
    for name, o in ctx.parts.items():
        if ctx.kinds.get(name) == "face-kit" or name in ("key", "key-collar"):
            continue
        ps = ctx.spec["parts"].get(name, {})
        if "pivot" in ps:
            p = ctx.point(ps["pivot"])
        else:
            if ctx.kinds.get(name) == "tripo" and name != "body":
                ctx.problems.warn(f"part '{name}' has no pivot in the spec; its origin is the middle of its box")
            if o.type == "MESH":
                lo, hi = ctx.box(name)
                p = list((lo + hi) / 2)
                if name == "body":
                    p[1] = float(lo[1])
            else:
                p = [0.0, 0.0, 0.0]
        X, Y, Z = kit_axes(ps.get("axes"))
        set_frame(o, frame_matrix(p, X, Y, Z))


def parent_of(ctx, name):
    if name == "body":
        return ctx.spec["parts"].get("body", {}).get("parent", "root")
    if name in ("key-collar",):
        return ctx.meta["key"]["on"]
    if name == "key":
        return "key-collar"
    if name.startswith("eyelid."):
        return "eye." + name.split(".")[1]
    if name.startswith("eye.") or name == "smile":
        return ctx.meta.get("face_on", "body")
    return ctx.spec["parts"].get(name, {}).get("parent", "body")


# ========================================================================================== carry spot
CARRY_BUNS_CM = [[5.0, 3.125], [7.0, 4.375]]


def carry_buns(spec):
    """The buns a carry spot is checked with, [(width, height)] in design cm: the spec's carry_check.buns_cm, else
    the motion critic's two, 4 x 2.5 and 5.6 x 3.5 cm in the game (MOT-16: the bun's own size isn't set yet)."""
    cc = spec.get("carry_check") or {}
    return [(float(w), float(h)) for w, h in cc.get("buns_cm", CARRY_BUNS_CM)]


def carry_spot_frame(ctx):
    """The carry spot as build_engine_nodes places it: (point, surface normal) in kit cm, or None."""
    cs = ctx.spec.get("carry_spot")
    if not cs:
        return None
    p = Vector(ctx.point(cs["at"]))
    normal = Vector((0, 1, 0))
    if cs.get("snap", "down") == "down":
        onto = cs.get("onto", cs.get("parent", "body"))
        hit = ctx.snap(p + Vector((0, 30, 0)), Vector((0, -1, 0)), onto)
        if hit is None:
            return None
        p, normal = Vector(hit[0]), Vector(hit[1])
    return p, normal


def carve_carry_seat(ctx):
    """carry_spot.seat: a shallow seat for Plum's bun, pressed into the part it rides on round a level carry spot
    (snap false, "at" on the surface). The surface is shaped to the round undersides of the buns (carry_buns),
    each standing upright with the lowest point of its underside on the spot, lowered by margin_cm: upward-facing
    vertices above that are pressed down to it, and within flat_cm of the spot's axis the surface below it is
    raised to it too. Each moved vertex carries the surface round it with a smooth fall-off over falloff_cm, and
    nothing ends above the buns' undersides; within flat_cm the surface ends exactly on them, so the seat is one
    soft dip with a level bottom and no crease. First, faces under the buns and refine_cm round them are split
    until no edge is longer than edge_cm (the halves stay on the old faces), so the dip keeps its shape between
    vertices. The moved faces take the new surface's normals; their texture stays."""
    cs = ctx.spec.get("carry_spot") or {}
    cfg = cs.get("seat")
    if not cfg:
        return
    if cs.get("snap", "down") == "down":
        ctx.problems.error("carry_spot.seat needs snap false, with 'at' on the surface: the seat makes it level")
        return
    parent = cs.get("parent", "body")
    o = ctx.parts.get(parent)
    if o is None or o.type != "MESH":
        ctx.problems.error(f"carry_spot.seat: no mesh part '{parent}'")
        return
    spot = Vector(ctx.point(cs["at"]))
    m = float(cfg.get("margin_cm", 0.12))
    fall = float(cfg.get("falloff_cm", 2.0))
    flat = float(cfg.get("flat_cm", 0.0))
    buns = carry_buns(ctx.spec)
    big = max(w for w, _ in buns) / 2.0 + m
    reach = big + fall

    def floor_at(r):
        # the lowest any bun's underside comes at distance r from the spot's upright axis, less the margin
        lows = [spot.y + h / 2.0 - (h / 2.0 + m) * math.sqrt(max(0.0, 1.0 - (r / (w / 2.0 + m)) ** 2))
                for w, h in buns if r < w / 2.0 + m]
        return min(lows) if lows else None

    def r_of(co):
        return math.hypot(co.x - spot.x, co.z - spot.z)
    ed = MeshEdit(o)
    bm = ed.bm
    bm.normal_update()
    edge_cm = float(cfg.get("edge_cm", 1.2))
    sub_r = big + float(cfg.get("refine_cm", 0.5))

    def in_seat(f):
        c = f.calc_center_median()
        return f.normal.y > 0.3 and abs(c.y - spot.y) < 4.0 and r_of(c) < sub_r
    split = 0
    for _ in range(6):
        reg = [f for f in bm.faces if in_seat(f)]
        # in the faces' own order, not a set's (see MeshEdit.drop_fins): the order the edges go in decides the
        # order the new vertices and faces come out in
        long_e = [e for e in dict.fromkeys(e for f in reg for e in f.edges) if e.calc_length() > edge_cm]
        if not long_e:
            break
        res = bmesh.ops.subdivide_edges(bm, edges=long_e, cuts=1, use_grid_fill=False)
        split += len(long_e)
        new_v = [g for g in res["geom_inner"] if isinstance(g, bmesh.types.BMVert)]
        ng = list(dict.fromkeys(f for v in new_v for f in v.link_faces if len(f.verts) > 3))
        if ng:
            bmesh.ops.triangulate(bm, faces=ng, quad_method="BEAUTY", ngon_method="BEAUTY")
        bm.normal_update()
    near = [v for v in bm.verts if v.normal.y > 0.3 and abs(v.co.y - spot.y) < 4.0 and r_of(v.co) < reach]
    need, lift = [], []          # (x, z, how far): surface above the buns' undersides, and under the flat bottom
    for v in near:
        r = r_of(v.co)
        fl = floor_at(r)
        if fl is None:
            continue
        if v.co.y > fl:
            need.append((v.co.x, v.co.z, v.co.y - fl))
        elif r < flat:
            lift.append((v.co.x, v.co.z, fl - v.co.y))

    def spread(v, pts):
        d = 0.0
        for x, z, amount in pts:
            t = min(1.0, math.hypot(v.co.x - x, v.co.z - z) / fall)
            d = max(d, amount * (1.0 - t * t * (3.0 - 2.0 * t)))
        return d
    moved = {}
    for v in near:
        y = v.co.y - spread(v, need) + spread(v, lift)
        r = r_of(v.co)
        fl = floor_at(r)
        if fl is not None:
            y = fl if r < flat else min(y, fl)
        if abs(y - v.co.y) > 1e-5:
            moved[v] = y
    deepest = max([v.co.y - y for v, y in moved.items()] + [0.0])
    highest = max([y - v.co.y for v, y in moved.items()] + [0.0])
    for v, y in moved.items():
        v.co.y = y
    shade = {f for v in moved for f in v.link_faces}
    ed.reshaded.update(shade)
    ed.close()
    for k in [k for k in ctx._bvh if k and k[0] == parent]:
        del ctx._bvh[k]
    ctx.meta["carry_seat"] = {"spot_cm": [round(x, 2) for x in spot], "edges_split": split,
                              "vertices_moved": len(moved), "above_a_bun": len(need), "under_the_bottom": len(lift),
                              "deepest_press_cm": round(deepest, 3), "highest_lift_cm": round(highest, 3),
                              "faces_reshaded": len(shade)}
    log(f"carry seat on {parent}: {split} edges split to {edge_cm} cm; {len(need)} vertices above a bun's underside "
        f"and {len(lift)} under the level bottom; {len(moved)} moved, pressed down up to {deepest:.2f} cm and raised "
        f"up to {highest:.2f} cm, round the carry spot {[round(x, 2) for x in spot]}")


def carry_check(ctx):
    """Plum's bun on the carry spot, measured the way the motion critic measures it: each bun (carry_buns) stands
    upright with the lowest point of its underside on the spot. For every part, and for the key at every 10
    degrees of its turn, it finds the least value of (r / half-width)^2 + (dy / half-height)^2 over the part's
    vertices (under 1: a vertex inside the bun), and the same over points spread across the faces of the part the
    spot rides on (a face can cross the bun between its vertices). It also measures the surface under the spot
    (how far below it, and its tilt) and the room straight up to the nearest part above it. A bun that cuts into
    anything is an error when the spot has a seat (the seat is there to clear it), else a warning."""
    cs = ctx.spec.get("carry_spot") or {}
    fr = carry_spot_frame(ctx)
    if not cs or fr is None:
        return None
    spot = np.array(fr[0])
    parent = cs.get("parent", "body")

    def world_cm(o):
        me = o.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world)
        w = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        return np.stack([w[:, 0], w[:, 2], -w[:, 1]], 1) / CM
    pts = {}
    for name, o in ctx.parts.items():
        if o.type != "MESH" or name == "key" or name.endswith(".collision"):
            continue
        pts[name] = world_cm(o)
    key = ctx.parts.get("key")
    if key is not None and key.type == "MESH":
        kw = world_cm(key)
        piv = np.array(K(key.matrix_world.translation))
        ax = np.array(Kd(key.matrix_world.to_3x3() @ ROT_AXIS["y"]))
        ax = ax / max(np.linalg.norm(ax), 1e-12)
        d = kw - piv
        along = np.outer(d @ ax, ax)
        perp = d - along
        cross = np.cross(ax, perp)
        sweep = [piv + along + perp * math.cos(math.radians(a)) + cross * math.sin(math.radians(a))
                 for a in range(0, 360, 10)]
        pts["key (turning)"] = np.concatenate(sweep)
    face_pts = None
    po = ctx.parts.get(parent)
    if po is not None and po.type == "MESH" and parent in pts:
        me = po.data
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", tri)
        V = pts[parent][tri.reshape(-1, 3)]
        c = V.mean(1)
        V = V[np.hypot(c[:, 0] - spot[0], c[:, 2] - spot[2]) < 8.0]
        ws = np.array([(i / 6.0, j / 6.0, 1.0 - (i + j) / 6.0) for i in range(7) for j in range(7 - i)])
        face_pts = np.einsum("bk,tkd->tbd", ws, V).reshape(-1, 3) if len(V) else None
    buns = []
    for wid, hgt in carry_buns(ctx.spec):
        R, h2 = wid / 2.0, hgt / 2.0

        def val(P, R=R, h2=h2):
            return ((P[:, 0] - spot[0]) ** 2 + (P[:, 2] - spot[2]) ** 2) / R ** 2 + (P[:, 1] - spot[1] - h2) ** 2 / h2 ** 2
        per = {n: val(P) for n, P in pts.items() if len(P)}
        inside = {n: int((v < 1.0).sum()) for n, v in per.items() if (v < 1.0).any()}
        closest = sorted((float(v.min()), n) for n, v in per.items())[:3]
        fv = float(val(face_pts).min()) if face_pts is not None else None
        buns.append({"bun_cm": [wid, hgt], "vertices_inside": inside,
                     "closest": [[n, round(x, 3)] for x, n in closest],
                     "faces_closest": None if fv is None else round(fv, 3)})
    seat = None
    down = ctx.snap(list(fr[0] + Vector((0, 5.0, 0))), [0, -1, 0], parent) if po is not None else None
    if down is not None:
        n = Vector(down[1]).normalized()
        seat = {"below_spot_cm": round(float(spot[1] - down[0][1]), 3),
                "tilt_deg": round(math.degrees(math.acos(max(-1.0, min(1.0, n.y)))), 1)}
    room = None
    for name, o in ctx.parts.items():
        if o.type != "MESH" or name.endswith(".collision"):
            continue
        up = ctx.snap(list(fr[0] + Vector((0, 0.05, 0))), [0, 1, 0], name, max_cm=40.0)
        if up is not None and (room is None or up[0][1] - spot[1] < room[1]):
            room = (name, float(up[0][1] - spot[1]))
    rep = {"spot_cm": [round(float(x), 2) for x in spot], "surface": seat, "buns": buns,
           "room_above_cm": None if room is None else [room[0], round(room[1], 2)]}
    ctx.meta["carry_check"] = rep
    log(f"carry check: spot {rep['spot_cm']} on {parent}, the surface {None if seat is None else seat['below_spot_cm']} "
        f"cm below it, tilted {None if seat is None else seat['tilt_deg']} deg; nearest part straight above "
        f"{rep['room_above_cm']} cm (design cm)")
    strict = bool(cs.get("seat"))
    for b in buns:
        w, h = b["bun_cm"]
        log(f"carry check: a {w} x {h} cm bun on the spot: "
            + (f"vertices inside it: {b['vertices_inside']}" if b["vertices_inside"] else "no vertex inside it")
            + f"; closest {b['closest']} (1 = touching), the faces of {parent} {b['faces_closest']}")
        cut = sorted(b["vertices_inside"])
        if not cut and b["faces_closest"] is not None and b["faces_closest"] < 1.0:
            cut = [f"{parent} between its vertices"]
        if cut:
            (ctx.problems.error if strict else ctx.problems.warn)(
                f"carry spot: a {w} x {h} cm bun ({w * GAME_SCALE:.1f} x {h * GAME_SCALE:.1f} cm in the game) "
                f"cuts into {cut}")
    return rep


# ======================================================================================== engine nodes
def build_engine_nodes(ctx):
    nodes = {}
    spec = ctx.spec
    cs = spec.get("carry_spot")
    if cs:
        parent = cs.get("parent", "body")
        fr = carry_spot_frame(ctx)
        if fr is None:
            ctx.problems.error(f"carry_spot: nothing of '{cs.get('onto', parent)}' below {list(ctx.point(cs['at']))}")
            fr = (Vector(ctx.point(cs["at"])), Vector((0, 1, 0)))
        p, normal = fr
        X, Y, Z = axis_frame(normal, [1, 0, 0])
        o = link(bpy.data.objects.new("carry-spot", None))
        o.empty_display_size = 0.03
        o.matrix_world = frame_matrix(list(p), X, Y, Z)
        o["_parent"] = parent
        nodes["carry-spot"] = o
    ch = spec.get("chirp")
    if ch:
        p = ctx.point(ch["at"])
        o = link(bpy.data.objects.new("chirp", None))
        o.empty_display_size = 0.03
        o.matrix_world = frame_matrix(p, [1, 0, 0], [0, 1, 0], [0, 0, 1])
        o["_parent"] = ch.get("parent", "body")
        nodes["chirp"] = o
    return nodes


def body_parts_for_size(ctx):
    excl = set(ctx.spec.get("height_excludes", [])) | set(ALWAYS_EXCLUDED)
    return [o for n, o in ctx.parts.items() if o.type == "MESH" and n not in excl]


def build_collision(ctx):
    """A simple collision mesh: the spec's box or cylinder, or else the smaller of a box and an upright
    cylinder fitted round the parts (keys not counted)."""
    cs = ctx.spec.get("collision") or {}
    objs = body_parts_for_size(ctx)
    for n in cs.get("include", []):
        o = ctx.parts.get(n)
        if o is None or o.type != "MESH":
            raise SpecError(f"collision.include names '{n}', which is not a mesh part")
        if o not in objs:
            objs.append(o)
    pts = np.vstack([mesh_np(o) for o in objs])
    kp = np.stack([pts[:, 0] / CM, pts[:, 2] / CM, -pts[:, 1] / CM], axis=1)    # kit cm
    kmin, kmax = kp.min(0), kp.max(0)
    box_size = list(kmax - kmin)
    box_centre = list((kmin + kmax) / 2)
    cx, cz = box_centre[0], box_centre[2]
    r_fit = float(np.max(np.hypot(kp[:, 0] - cx, kp[:, 2] - cz)))
    h_fit = float(kmax[1] - kmin[1])
    kind = cs.get("shape")
    if kind is None:
        kind = "box" if np.prod(box_size) <= math.pi * r_fit ** 2 * h_fit else "cylinder"
    name = f"{ctx.slug}.collision"
    if kind == "box":
        sx, sy, sz = cs.get("size_cm", box_size)
        c = ctx.point(cs["center"]) if "center" in cs else box_centre
        v, f, _ = shape({"shape": "box", "center": c, "size": [sx, sy, sz]})
        info = {"shape": "box", "size_m": [sx * CM * GAME_SCALE, sy * CM * GAME_SCALE, sz * CM * GAME_SCALE],
                "center_m": [x * CM * GAME_SCALE for x in c]}
    elif kind == "cylinder":
        r = float(cs.get("radius_cm", r_fit))
        h = float(cs.get("height_cm", h_fit))
        cx, cz = cs.get("center", [cx, cz])
        y0 = float(cs.get("bottom_cm", kmin[1]))
        v, f = lathe_pieces([(0, 0), (r, 0), (r, h), (0, h)], 16)
        v = [(x + cx, y + y0, z + cz) for x, y, z in v]
        info = {"shape": "cylinder", "radius_m": r * CM * GAME_SCALE, "height_m": h * CM * GAME_SCALE,
                "center_m": [cx * CM * GAME_SCALE, (y0 + h / 2) * CM * GAME_SCALE, cz * CM * GAME_SCALE]}
    else:
        raise SpecError(f"collision.shape must be box or cylinder, not {kind}")
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [bm.verts.new(B(p)) for p in v]
    for fc in f:
        try:
            bm.faces.new([vs[i] for i in fc])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me))
    o["_parent"] = "root"
    o.hide_render = False
    ctx.meta["collision"] = dict(info, node=name)
    return {name: o}


# ================================================================================================ clips
def channel_value(ch, u, seconds):
    """A channel's offset at clip fraction u (0..1): (kind, axis, value)."""
    cyc = float(ch.get("cycles", 1))
    ph = float(ch.get("phase", 0.0))
    wave = ch.get("wave", "sin")
    if "rotate" in ch:
        if "turns" in ch:
            turns = float(ch["turns"])
            steps = int(ch.get("steps", 0))
            if steps > 0:
                hold = float(ch.get("hold", 0.5))
                x = u * steps
                k = math.floor(x)
                fr = x - k
                move = min(1.0, fr / max(1e-6, 1 - hold))
                move = move * move * (3 - 2 * move)
                val = (k + move) / steps * turns * 360.0
            elif wave == "pulse":
                x = u * cyc
                k = math.floor(x)
                fr = x - k
                val = (k + fr - math.sin(2 * math.pi * fr) / (2 * math.pi)) / cyc * turns * 360.0
            else:
                val = u * turns * 360.0
            return "rotate", ch["rotate"], val + float(ch.get("offset_deg", 0.0))
        amp = float(ch.get("deg", 0.0))
        return "rotate", ch["rotate"], _wave(wave, u * cyc + ph) * amp + float(ch.get("offset_deg", 0.0))
    if "move" in ch:
        return "move", ch["move"], _wave(wave, u * cyc + ph) * float(ch.get("cm", 0.0)) + float(ch.get("offset_cm", 0.0))
    if "scale" in ch:
        return "scale", ch["scale"], 1.0 + _wave(wave, u * cyc + ph) * float(ch.get("amount", 0.0))
    raise SpecError(f"a clip channel needs rotate, move or scale: {ch}")


def _wave(wave, x):
    if wave == "bounce":
        return abs(math.sin(math.pi * x))
    if wave == "cos":
        return math.cos(2 * math.pi * x)
    if wave == "ease":   # 0 -> 1 and hold
        x = max(0.0, min(1.0, x))
        return x * x * (3 - 2 * x)
    return math.sin(2 * math.pi * x)


# glTF axis name -> Blender local axis (rotation and scale) and Blender parent axis (moves)
ROT_AXIS = {"x": Vector((1, 0, 0)), "y": Vector((0, 0, 1)), "z": Vector((0, -1, 0))}
SCALE_INDEX = {"x": 0, "y": 2, "z": 1}


def family_move(ctx):
    """A plain reference move cycle per motion family, used when the spec gives none."""
    fam = ctx.spec["motion_family"]
    names = list(ctx.parts)
    ch = []
    keyturn = {"node": "key", "rotate": "y", "turns": 1}
    if fam == "wheels":
        ch += [{"node": n, "rotate": "x", "turns": 1} for n in names if n.startswith("wheel")]
        ch += [{"node": "body", "rotate": "x", "deg": 3}]
    elif fam == "legs":
        legs = sorted(n for n in names if n.startswith("leg"))
        for i, n in enumerate(legs):
            ch.append({"node": n, "rotate": "x", "deg": 22, "phase": 0.5 * (i % 2)})
        ch += [{"node": "body", "move": "y", "cm": 0.8, "wave": "bounce", "cycles": 2},
               {"node": "body", "rotate": "z", "deg": 3}]
    elif fam == "rocking":
        ch += [{"node": "body", "rotate": "x", "deg": 8}]
    elif fam == "spring":
        ch += [{"node": "body", "move": "y", "cm": 6, "wave": "bounce"}]
        if "spring" in names:
            ch += [{"node": "spring", "scale": "y", "amount": 0.2, "wave": "bounce"}]
    elif fam == "float":
        ch += [{"node": "body", "move": "y", "cm": 0.6, "wave": "bounce", "cycles": 2}]
        ch += [{"node": n, "rotate": "x", "deg": 14, "phase": 0.5 * i} for i, n in
               enumerate(sorted(n for n in names if n.startswith(("foot", "leg"))))]
    ch.append(keyturn)
    return {"seconds": 1.0, "channels": ch}


PERCH_SECONDS = 1.0
PERCH_EASE_S = (0.0, 0.5)    # when a perch_pose node eases into its pose, unless the spec gives its own ease_s


def perch_ease(d):
    t0, t1 = (float(x) for x in d.get("ease_s", PERCH_EASE_S))
    if not (0.0 <= t0 < t1 <= PERCH_SECONDS):
        raise SpecError(f"perch_pose ease_s {[t0, t1]} must run forward inside the {PERCH_SECONDS} s perch clip")
    return t0, t1


def clip_defs(ctx):
    spec = ctx.spec
    user = spec.get("clips") or {}
    clips = {}
    turn = dict((spec.get("key") or {}).get("turn") or {})
    kt = {"node": "key", "rotate": "y", "turns": turn.get("turns", 1)}
    for k in ("steps", "hold", "wave", "cycles"):
        if k in turn:
            kt[k] = turn[k]
    clips["key_turn"] = user.get("key_turn") or {"seconds": float(turn.get("seconds", 2.0)), "channels": [kt]}
    clips["blink"] = {"seconds": 0.6, "blink": True}
    clips["move"] = user.get("move") or family_move(ctx)
    if not user.get("move"):
        ctx.problems.warn(f"no clips.move in the spec: the move clip is a plain {spec['motion_family']} cycle, "
                          f"not this Gearling's own style")
    pp = spec.get("perch_pose")
    if pp:
        chans = []
        staged = False
        for node, d in pp.items():
            t0, t1 = perch_ease(d)
            staged = staged or (t0, t1) != PERCH_EASE_S
            ease = {"wave": "ease", "cycles": round(PERCH_SECONDS / (t1 - t0), 6), "phase": round(-t0 / (t1 - t0), 6)}
            for ax, deg in (d.get("rotate_deg") or {}).items():
                chans.append(dict({"node": node, "rotate": ax, "deg": float(deg)}, **ease))
            for ax, cm in (d.get("move_cm") or {}).items():
                chans.append(dict({"node": node, "move": ax, "cm": float(cm)}, **ease))
            for ax, f in (d.get("scale") or {}).items():
                chans.append(dict({"node": node, "scale": ax, "amount": float(f) - 1.0}, **ease))
        note = ("eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose "
                "ease_s" + (", in the order those times give" if staged else f" ({PERCH_EASE_S[0]}-{PERCH_EASE_S[1]} s)"))
        clips["perch"] = {"seconds": PERCH_SECONDS, "channels": chans, "note": note}
    for name, c in user.items():
        if name not in clips:
            clips[name] = c
    return clips


def make_clips(ctx, objs):
    """Key every clip into its own action (one slot per node) and put each on a muted NLA track of the
    clip's name, so the exporter writes one glTF animation per clip."""
    rest = {}
    for n, o in objs.items():
        o.rotation_mode = "QUATERNION"
        rest[n] = (o.location.copy(), o.rotation_quaternion.copy(), o.scale.copy())
    clips = clip_defs(ctx)
    tracks = {}
    out_meta = {}
    for cname, c in clips.items():
        seconds = float(c.get("seconds", 1.0))
        nf = max(2, int(round(seconds * FPS)))
        act = bpy.data.actions.new(cname)
        if c.get("blink"):
            chans = []
            rest_deg = ctx.meta["eyelids"]["rest_deg"]
            nodes = ["eyelid.L", "eyelid.R"]
        else:
            chans = c.get("channels", [])
            nodes = []
            for ch in chans:
                if ch["node"] not in objs:
                    ctx.problems.error(f"clip '{cname}' moves '{ch['node']}', which is not a node")
                    continue
                if ch["node"] not in nodes:
                    nodes.append(ch["node"])
        for n in nodes:
            o = objs[n]
            ad = o.animation_data or o.animation_data_create()
            ad.action = act
            loc0, rot0, sc0 = rest[n]
            lid_worst = None
            for fi in range(nf + 1):
                u = fi / nf
                t = u * seconds
                loc, rot, sc = loc0.copy(), rot0.copy(), sc0.copy()
                lid_x = 0.0
                if c.get("blink"):
                    closed = _blink_amount(t)
                    ang = rest_deg + (LID_CLOSED_DEG - rest_deg) * closed
                    rot = Quaternion(ROT_AXIS["x"], math.radians(ang))   # absolute: the lid's whole angle
                else:
                    for ch in chans:
                        if ch["node"] != n:
                            continue
                        kind, axis, val = channel_value(ch, u, seconds)
                        if kind == "rotate" and axis == "x":
                            lid_x += val
                        if kind == "rotate":
                            rot = rot @ Quaternion(ROT_AXIS[axis], math.radians(val))
                        elif kind == "move":
                            loc = loc + ROT_AXIS[axis] * (val * CM * GAME_SCALE)
                        else:
                            sc[SCALE_INDEX[axis]] *= val
                    if n in ("eyelid.L", "eyelid.R"):
                        # a lid's whole angle stays between wide open (0) and closed: past closed its back edge
                        # uncovers the top of the eye (a dark crescent), so clips give lids absolute targets
                        ang = ctx.meta["eyelids"]["rest_deg"] + lid_x
                        if not (-0.01 <= ang <= LID_CLOSED_DEG + 0.01) and (lid_worst is None or
                                                                           abs(ang - 81) > abs(lid_worst[1] - 81)):
                            lid_worst = (t, ang)
                o.location, o.rotation_quaternion, o.scale = loc, rot, sc
                o.keyframe_insert("location", frame=fi)
                o.keyframe_insert("rotation_quaternion", frame=fi)
                o.keyframe_insert("scale", frame=fi)
            if lid_worst is not None:
                ctx.problems.error(f"clip '{cname}' turns {n} to {lid_worst[1]:.1f} degrees at {lid_worst[0]:.2f} s: "
                                   f"a lid stays between 0 (wide open) and {LID_CLOSED_DEG:g} (closed)")
            tracks.setdefault(n, []).append((cname, act, ad.action_slot))
            ad.action = None
        out_meta[cname] = {"reference_only": True, "seconds": seconds, "nodes": nodes,
                           "channels": [_chan_meta(ch) for ch in chans] if not c.get("blink") else "eyelids.blink"}
        if c.get("note"):
            out_meta[cname]["note"] = c["note"]
    for n, lst in tracks.items():
        o = objs[n]
        ad = o.animation_data
        for cname, act, slot in lst:
            tr = ad.nla_tracks.new()
            tr.name = cname
            st = tr.strips.new(cname, 0, act)
            if slot is not None:
                st.action_slot = slot
            tr.mute = True
        o.location, o.rotation_quaternion, o.scale = rest[n]
    for fc_obj in objs.values():
        if fc_obj.animation_data:
            fc_obj.animation_data.action = None
    ctx.meta["clips"] = out_meta
    return out_meta


def _blink_amount(t):
    pts = BLINK
    if t <= pts[0][0]:
        return pts[0][1]
    for (t0, a0), (t1, a1) in zip(pts, pts[1:]):
        if t <= t1:
            x = (t - t0) / max(t1 - t0, 1e-9)
            x = x * x * (3 - 2 * x)
            return a0 + (a1 - a0) * x
    return pts[-1][1]


def _chan_meta(ch):
    m = dict(ch)
    if "cm" in m:
        m["m"] = m.pop("cm") * CM * GAME_SCALE
    if "offset_cm" in m:
        m["offset_m"] = m.pop("offset_cm") * CM * GAME_SCALE
    return m


# ========================================================================================== textures
def downscale_textures(ctx, objs):
    """Tripo's baked textures: one set, at most max_texture px, saved as PNG."""
    limit = int(ctx.spec["source"].get("max_texture", TEXTURE_PX))
    images = []
    mats = set()
    for o in objs:
        if o.type == "MESH":
            for m in o.data.materials:
                if m is not None and not m.get("kit_material"):
                    mats.add(m)
    for m in mats:
        m.name = f"{ctx.slug}-tripo" if len(mats) == 1 else f"{ctx.slug}-tripo-{m.name}"
        if not m.node_tree:
            continue
        for node in m.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image and node.image not in images:
                images.append(node.image)
            if node.type == "BSDF_PRINCIPLED" and "Emission Strength" in node.inputs:
                es = node.inputs["Emission Strength"]
                if es.default_value > 0 or es.is_linked:
                    col = node.inputs.get("Emission Color") or node.inputs.get("Emission")
                    if es.is_linked or (col is not None and max(col.default_value[:3]) > 0):
                        ctx.problems.warn(f"Tripo material {m.name} glows; emission turned off")
                    for lk in list(es.links):
                        m.node_tree.links.remove(lk)
                    es.default_value = 0.0
    if len(mats) > 1:
        ctx.problems.warn(f"the Tripo parts use {len(mats)} materials; the kit wants one texture set per Gearling")
    report = []
    for img in images:
        w, h = img.size
        if w == 0:
            continue
        before = (w, h)
        was = _image_bytes_format(img)
        while max(w, h) > limit:
            w, h = max(1, w // 2), max(1, h // 2)
            img.scale(w, h)
        if max(w, h) > limit:  # odd sizes
            f = limit / max(w, h)
            img.scale(max(1, int(w * f)), max(1, int(h * f)))
        _repack_png(img)
        img.name = f"{ctx.slug}-{_tex_role(img, mats)}"
        report.append((img.name, before, tuple(img.size), was))
    for name, before, after, was in report:
        log(f"texture {name}: {was} {before[0]}x{before[1]} -> PNG {after[0]}x{after[1]}")
    ctx.meta["textures"] = [{"name": n, "px": list(a)} for n, _, a, _ in report]
    return report


def _image_bytes_format(img):
    """What an image's stored bytes are (its packed data, or its file's extension): PNG, JPEG or the like."""
    pf = img.packed_file
    if pf is not None:
        head = bytes(pf.data[:12])
        if head.startswith(b"\x89PNG"):
            return "PNG"
        if head.startswith(b"\xff\xd8\xff"):
            return "JPEG"
        if head[8:12] == b"WEBP":
            return "WEBP"
        return "other"
    ext = os.path.splitext(img.filepath_raw or "")[1].lower()
    return {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}.get(ext, "other")


def _repack_png(img):
    """Store an image's pixels as packed PNG data, so the glTF exporter writes it as PNG (it keeps a JPEG
    as JPEG, and decides by the packed bytes, or by the file name when there is one). Blender packs a
    changed 8-bit image as PNG; an unchanged one is marked changed first. The pixels stay exactly as they
    were."""
    if img.packed_file is not None and _image_bytes_format(img) == "PNG" and not img.is_dirty:
        return
    if not img.is_dirty:
        px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        img.pixels.foreach_set(px)
    img.file_format = "PNG"
    img.pack()
    if img.filepath_raw and not img.filepath_raw.lower().endswith(".png"):
        img.filepath_raw = os.path.splitext(img.filepath_raw)[0] + ".png"


def _tex_role(img, mats):
    for m in mats:
        for node in m.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image == img:
                for lk in node.outputs["Color"].links:
                    to = lk.to_node
                    if to.type == "BSDF_PRINCIPLED":
                        return "basecolor" if lk.to_socket.name == "Base Color" else lk.to_socket.name.lower()
                    if to.type == "NORMAL_MAP":
                        return "normal"
                    if to.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB"):
                        return "metallic-roughness"
    return "texture"


# ============================================================================================ checks
def check_sizes(ctx, objs):
    """Sizes in game metres, rest pose: body height, overall height, width; perch footprint."""
    bpy.context.view_layer.update()
    visible = [o for n, o in objs.items() if o.type == "MESH" and not n.endswith(".collision")]
    lo, hi = world_box(visible)
    body = [o for n, o in objs.items() if o.type == "MESH" and not n.endswith(".collision") and
            n not in set(ctx.spec.get("height_excludes", [])) | set(ALWAYS_EXCLUDED)]
    blo, bhi = world_box(body)
    sizes = {
        "height_m": float(hi[2] - min(lo[2], 0.0)),
        "body_height_m": float(bhi[2] - min(blo[2], 0.0)),
        "width_m": float(hi[0] - lo[0]),
        "depth_m": float(hi[1] - lo[1]),
        "lowest_m": float(lo[2]),
    }
    want = ctx.spec["height_cm"] * CM * GAME_SCALE
    sizes["design_height_m"] = want
    p = ctx.problems
    if abs(sizes["body_height_m"] - want) > 0.05 * want:
        p.warn(f"body height {sizes['body_height_m']:.3f} m differs from the design's {want:.3f} m by more than 5%")
    if not (MIN_HEIGHT_M <= sizes["body_height_m"] <= MAX_HEIGHT_M):
        p.error(f"body height {sizes['body_height_m']:.3f} m is outside the kit's {MIN_HEIGHT_M}-{MAX_HEIGHT_M} m")
    if sizes["height_m"] > MAX_HEIGHT_M:
        p.warn(f"overall height with the key {sizes['height_m']:.3f} m is over the kit's {MAX_HEIGHT_M} m")
    if sizes["width_m"] > MAX_WIDTH_M:
        p.error(f"width {sizes['width_m']:.3f} m is over the kit's {MAX_WIDTH_M} m")
    if abs(lo[2]) > 0.003:
        p.warn(f"the lowest point is {lo[2] * 100:.1f} cm from the floor (the root should be on the floor)")
    return sizes


def perch_offsets(ctx, objs):
    """Each perch_pose node's perched (location, rotation, scale): its rest transform with the pose's turns,
    moves and scales applied the way the perch clip and code apply them (turns about the node's own axes in
    the listed order, moves along its parent's axes)."""
    out = {}
    for node, d in (ctx.spec.get("perch_pose") or {}).items():
        o = objs.get(node)
        if o is None:
            ctx.problems.error(f"perch_pose names '{node}', which is not a node")
            continue
        loc, rot, sc = o.location.copy(), o.rotation_quaternion.copy(), o.scale.copy()
        for ax, deg in (d.get("rotate_deg") or {}).items():
            rot = rot @ Quaternion(ROT_AXIS[ax], math.radians(deg))
        for ax, cm in (d.get("move_cm") or {}).items():
            loc = loc + ROT_AXIS[ax] * (cm * CM * GAME_SCALE)
        for ax, f in (d.get("scale") or {}).items():
            sc[SCALE_INDEX[ax]] *= f
        out[node] = (loc, rot, sc)
    return out


def _footprint_parts(objs):
    return [(n, o) for n, o in objs.items()
            if o.type == "MESH" and not n.endswith(".collision") and n not in ("key", "key-collar")]


def perch_footprint(ctx, objs):
    """Footprint (x and z extents, key and collision left out) with the perch pose applied on top of every
    parent transform, exactly as the root extras give it. Measured twice: once through Blender's own
    evaluation and once by chaining each node's matrices by hand; the two must agree within 2 mm."""
    for o in objs.values():
        if o.rotation_mode != "QUATERNION":
            o.rotation_mode = "QUATERNION"   # keeps the current rotation; an Euler node ignores rotation_quaternion
    posed = perch_offsets(ctx, objs)
    saved = {n: (objs[n].location.copy(), objs[n].rotation_quaternion.copy(), objs[n].scale.copy()) for n in posed}
    for n, (l, r, sc) in posed.items():
        objs[n].location, objs[n].rotation_quaternion, objs[n].scale = l, r, sc
    bpy.context.view_layer.update()
    allp = np.vstack([mesh_np(o) for _, o in _footprint_parts(objs)])
    fp = (float(allp[:, 0].max() - allp[:, 0].min()), float(allp[:, 1].max() - allp[:, 1].min()))
    for n, (l, r, sc) in saved.items():
        objs[n].location, objs[n].rotation_quaternion, objs[n].scale = l, r, sc
    bpy.context.view_layer.update()

    # the same pose by hand: world = parent's world x parent inverse x (location, rotation, scale)
    by_obj = {objs[n].name: posed[n] for n in posed}

    def basis(o):
        if o.name in by_obj:
            l, r, sc = by_obj[o.name]
        else:
            l = o.location
            r = o.rotation_quaternion if o.rotation_mode == "QUATERNION" else o.rotation_euler.to_quaternion()
            sc = o.scale
        return Matrix.LocRotScale(l, r, sc)

    def world(o):
        M = basis(o)
        while o.parent is not None:
            M = basis(o.parent) @ o.matrix_parent_inverse @ M
            o = o.parent
        return M

    pts = []
    for _, o in _footprint_parts(objs):
        mw = np.array(world(o))
        co = mesh_np(o, world=False)
        pts.append(co @ mw[:3, :3].T + mw[:3, 3])
    allq = np.vstack(pts)
    fq = (float(allq[:, 0].max() - allq[:, 0].min()), float(allq[:, 1].max() - allq[:, 1].min()))
    if max(abs(fp[0] - fq[0]), abs(fp[1] - fq[1])) > 0.002:
        ctx.problems.error(f"the perched footprint measured two ways disagrees: {fp[0]:.3f} x {fp[1]:.3f} m through "
                           f"Blender, {fq[0]:.3f} x {fq[1]:.3f} m by hand")
    log(f"perched footprint without the key: {fp[0]:.3f} m wide x {fp[1]:.3f} m deep "
        f"(by hand {fq[0]:.3f} x {fq[1]:.3f})")
    if max(fp) > PERCH_FOOTPRINT_M + 0.005:
        ctx.problems.warn(f"perched footprint {fp[0]:.3f} x {fp[1]:.3f} m (key not counted) is bigger than the "
                          f"designs' {PERCH_FOOTPRINT_M} m")
    return {"width_m": fp[0], "depth_m": fp[1]}


# ============================================================================================ export
def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, _, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise RuntimeError(f"{path} is not a GLB")
    off = 12
    js, binc = None, b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(chunk)
        elif ctype == b"BIN\x00":
            binc = chunk
        off += 8 + clen
    return js, binc


def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    bb = binc + b"\x00" * ((4 - len(binc) % 4) % 4)
    total = 12 + 8 + len(jb) + (8 + len(bb) if bb else 0)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(jb), b"JSON"))
        f.write(jb)
        if bb:
            f.write(struct.pack("<I4s", len(bb), b"BIN\x00"))
            f.write(bb)


def _float_accessor(js, binc, ai):
    """A float accessor as an (n, k) numpy view into binc (a bytearray, so writes go into the file's data), or
    None for other component types."""
    a = js["accessors"][ai]
    if a.get("componentType") != 5126 or "bufferView" not in a:
        return None
    bv = js["bufferViews"][a["bufferView"]]
    k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    stride = bv.get("byteStride", 4 * k)
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.ndarray((a["count"], k), dtype="<f4", buffer=binc, offset=off, strides=(stride, 4))


def fix_tangents(js, binc):
    """Give every vertex a unit tangent. Blender's tangents come out zero at the odd vertex where the averaged
    tangent runs along the vertex's normal (Tripo's normals can lean far from their faces), which the glTF
    validator rejects. Such a vertex takes its triangles' other tangents, made square to its own normal (or
    any direction square to the normal if they have none). Returns how many were fixed."""
    fixed = 0
    for m in js.get("meshes", []):
        for p in m["primitives"]:
            at = p["attributes"]
            if "TANGENT" not in at or "NORMAL" not in at:
                continue
            T = _float_accessor(js, binc, at["TANGENT"])
            N = _float_accessor(js, binc, at["NORMAL"])
            if T is None or N is None or T.shape[1] != 4:
                continue
            bad = np.nonzero(np.abs(np.linalg.norm(T[:, :3], axis=1) - 1.0) > 1e-3)[0]
            if not len(bad):
                continue
            tris = None
            if "indices" in p:
                ia = js["accessors"][p["indices"]]
                ibv = js["bufferViews"][ia["bufferView"]]
                dt = {5125: "<u4", 5123: "<u2", 5121: "u1"}[ia["componentType"]]
                idx = np.frombuffer(binc, dtype=dt, count=ia["count"],
                                    offset=ibv.get("byteOffset", 0) + ia.get("byteOffset", 0))
                tris = idx.reshape(-1, 3).astype(np.int64)
            badset = set(bad.tolist())
            for i in bad.tolist():
                n = N[i].astype(np.float64)
                n /= max(np.linalg.norm(n), 1e-12)
                t = np.zeros(3)
                sign = 1.0
                if tris is not None:
                    near = np.unique(tris[np.any(tris == i, axis=1)].ravel())
                    good = [j for j in near.tolist() if j not in badset]
                    if good:
                        t = T[good, :3].astype(np.float64).sum(0)
                        sign = 1.0 if T[good, 3].sum() >= 0 else -1.0
                t = t - n * t.dot(n)
                if np.linalg.norm(t) < 1e-6:
                    ref = np.array([0.0, 1.0, 0.0]) if abs(n[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
                    t = np.cross(ref, n)
                T[i, :3] = t / np.linalg.norm(t)
                T[i, 3] = sign
                fixed += 1
    return fixed


def fix_clip_times(js, binc, clips_meta):
    """Put each clip's keys at their own times. The clips are keyed on whole frames, frame i holding clip
    fraction i / n with n = round(seconds x FPS), so a clip whose length isn't a whole number of frames (Nugget's
    0.55 s happy is 16.5) would end a little early. Each of its time accessors is scaled by seconds / (n / FPS),
    which puts every key at fraction x seconds and the last one at the clip's declared end. Returns the clips
    changed."""
    changed = []
    owner = {}
    for a in js.get("animations", []):
        meta = clips_meta.get(a.get("name"), {})
        seconds = meta.get("seconds")
        if not seconds:
            continue
        n = max(2, int(round(float(seconds) * FPS)))
        f = float(seconds) / (n / FPS)
        if abs(f - 1.0) < 1e-6:
            continue
        for smp in a.get("samplers", []):
            ai = smp["input"]
            if ai in owner:
                if abs(owner[ai] - f) > 1e-9:
                    raise RuntimeError(f"clip {a.get('name')} shares a time accessor with a clip of another length")
                continue
            owner[ai] = f
            T = _float_accessor(js, binc, ai)
            T[:] = T * f
            acc = js["accessors"][ai]
            acc["min"], acc["max"] = [float(T.min())], [float(T.max())]
        changed.append((a.get("name"), round(n / FPS, 4), float(seconds)))
    return changed


def _material_has_texture(mat):
    pbr = mat.get("pbrMetallicRoughness", {})
    if any(k in pbr for k in ("baseColorTexture", "metallicRoughnessTexture")):
        return True
    if any(k in mat for k in ("normalTexture", "occlusionTexture", "emissiveTexture")):
        return True
    return any("Texture" in k for ext in (mat.get("extensions") or {}).values() if isinstance(ext, dict) for k in ext)


def strip_untextured(js):
    """Drop texture coordinates from primitives whose material has no texture, and tangents from primitives
    whose material has no normal texture: nothing reads them (the validator's 'unused' notes, such as Champ's
    leaf decal, which has a colour texture but no normal map). Returns how many attributes went."""
    mats = js.get("materials", [])
    gone = 0
    for m in js.get("meshes", []):
        for p in m["primitives"]:
            mi = p.get("material")
            mat = mats[mi] if mi is not None else {}
            textured = mi is not None and _material_has_texture(mat)
            for k in list(p["attributes"]):
                if (k.startswith("TEXCOORD_") and not textured) or (k == "TANGENT" and "normalTexture" not in mat):
                    del p["attributes"][k]
                    gone += 1
    return gone


def compact_glb(js, binc):
    """Remove accessors and buffer views nothing uses any more, and rebuild the binary chunk from the views
    that are left (each 4-byte aligned). Returns the new binary chunk."""
    used_acc = set()
    for m in js.get("meshes", []):
        for p in m["primitives"]:
            used_acc.update(p["attributes"].values())
            if "indices" in p:
                used_acc.add(p["indices"])
            for t in p.get("targets", []):
                used_acc.update(t.values())
    for a in js.get("animations", []):
        for smp in a.get("samplers", []):
            used_acc.update((smp["input"], smp["output"]))
    for sk in js.get("skins", []):
        if "inverseBindMatrices" in sk:
            used_acc.add(sk["inverseBindMatrices"])
    acc_map = {}
    accs = []
    for i, a in enumerate(js.get("accessors", [])):
        if i in used_acc:
            acc_map[i] = len(accs)
            accs.append(a)
    used_bv = set()
    for a in accs:
        if "bufferView" in a:
            used_bv.add(a["bufferView"])
        sp = a.get("sparse")
        if sp:
            used_bv.update((sp["indices"]["bufferView"], sp["values"]["bufferView"]))
    for im in js.get("images", []):
        if "bufferView" in im:
            used_bv.add(im["bufferView"])
    bv_map = {}
    views = []
    out = bytearray()
    for i, bv in enumerate(js.get("bufferViews", [])):
        if i not in used_bv:
            continue
        o = bv.get("byteOffset", 0)
        blob = binc[o:o + bv["byteLength"]]
        out += b"\x00" * ((4 - len(out) % 4) % 4)
        nb = dict(bv)
        nb["byteOffset"] = len(out)
        out += blob
        bv_map[i] = len(views)
        views.append(nb)
    for a in accs:
        if "bufferView" in a:
            a["bufferView"] = bv_map[a["bufferView"]]
        sp = a.get("sparse")
        if sp:
            sp["indices"]["bufferView"] = bv_map[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = bv_map[sp["values"]["bufferView"]]
    for im in js.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = bv_map[im["bufferView"]]
    for m in js.get("meshes", []):
        for p in m["primitives"]:
            p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = acc_map[p["indices"]]
            if "targets" in p:
                p["targets"] = [{k: acc_map[v] for k, v in t.items()} for t in p["targets"]]
    for a in js.get("animations", []):
        for smp in a.get("samplers", []):
            smp["input"], smp["output"] = acc_map[smp["input"]], acc_map[smp["output"]]
    for sk in js.get("skins", []):
        if "inverseBindMatrices" in sk:
            sk["inverseBindMatrices"] = acc_map[sk["inverseBindMatrices"]]
    js["accessors"] = accs
    js["bufferViews"] = views
    out += b"\x00" * ((4 - len(out) % 4) % 4)
    js["buffers"][0]["byteLength"] = len(out)
    return out


def hide_collision(js):
    """Give the collision shape's mesh a fully transparent material, so a stock glTF viewer or importer that
    doesn't read extras.render doesn't draw a white box over the Gearling. Engines take the shape from the
    node (or from extras.collision) and never draw it."""
    mats = js.setdefault("materials", [])
    idx = None
    for n in js.get("nodes", []):
        if not str(n.get("name", "")).endswith(".collision") or "mesh" not in n:
            continue
        if idx is None:
            idx = len(mats)
            mats.append({"name": "collision-hidden", "alphaMode": "BLEND",
                         "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 0.0], "metallicFactor": 0.0,
                                                  "roughnessFactor": 1.0},
                         "extras": {"note": "collision shape only: never drawn"}})
        for p in js["meshes"][n["mesh"]]["primitives"]:
            p["material"] = idx
    return idx is not None


def glb_stats(js, binc):
    """Triangles per node (each mesh counted once per node that uses it) and the images' sizes."""
    tris = {}
    for n in js.get("nodes", []):
        if "mesh" not in n:
            continue
        t = 0
        for p in js["meshes"][n["mesh"]]["primitives"]:
            mode = p.get("mode", 4)
            if "indices" in p:
                cnt = js["accessors"][p["indices"]]["count"]
            else:
                cnt = js["accessors"][p["attributes"]["POSITION"]]["count"]
            t += cnt // 3 if mode == 4 else max(cnt - 2, 0)
        tris[n.get("name", "?")] = t
    images = []
    for im in js.get("images", []):
        bv = js["bufferViews"][im["bufferView"]]
        blob = binc[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        wh = None
        if blob[:8] == b"\x89PNG\r\n\x1a\n":
            wh = struct.unpack(">II", blob[16:24])
        images.append({"name": im.get("name"), "mime": im.get("mimeType"), "px": list(wh) if wh else None,
                       "bytes": len(blob)})
    return tris, images


def find_gltf_transform():
    paths = [os.path.join(REPO, "node_modules", ".bin", "gltf-transform"),
             shutil.which("gltf-transform") or "",
             os.path.expanduser("~/.local/share/fnm/aliases/default/bin/gltf-transform")]
    for p in paths:
        if p and os.path.exists(p):
            return p
    return None


def validate(path, problems):
    exe = find_gltf_transform()
    if not exe:
        problems.error("gltf-transform not found (npm ci in the repo, or the fnm Node on PATH)")
        return None
    env = dict(os.environ)
    env["PATH"] = os.pathsep.join([os.path.expanduser("~/.local/share/fnm/aliases/default/bin"),
                                   os.path.dirname(exe), env.get("PATH", "")])
    r = subprocess.run([exe, "validate", path, "--format", "csv"], capture_output=True, text=True, env=env,
                       timeout=300)
    rows = [ln for ln in r.stdout.splitlines()[1:] if ln.strip()]
    counts = {0: 0, 1: 0, 2: 0, 3: 0}
    import csv
    issues = []
    for row in csv.reader(rows):
        if len(row) < 3:
            continue
        try:
            sev = int(row[2])
        except ValueError:
            continue
        counts[sev] = counts.get(sev, 0) + 1
        issues.append((sev, row[0], row[1], row[3] if len(row) > 3 else ""))
    for sev, code, msg, ptr in issues:
        if sev == 0:
            problems.error(f"glTF validator: {code} {msg} {ptr}")
        elif sev == 1:
            problems.warn(f"glTF validator: {code} {msg} {ptr}")
    if r.returncode not in (0,) and not issues:
        problems.error(f"gltf-transform validate failed: {r.stderr.strip()[:300]}")
    log(f"gltf-transform validate: {counts[0]} errors, {counts[1]} warnings, {counts[2]} infos, {counts[3]} hints")
    return counts


AXES = ("x", "y", "z")


def clip_axes(ctx):
    """{node: {"rotate"|"move"|"scale": set of axes}} over every reference clip's channels (the blink's lids and
    the key's turn have their own entries)."""
    used = {}
    for c in (ctx.meta.get("clips") or {}).values():
        chans = c.get("channels")
        if not isinstance(chans, list):
            continue
        for ch in chans:
            for kind in ("rotate", "move", "scale"):
                if kind in ch:
                    used.setdefault(ch["node"], {}).setdefault(kind, set()).add(ch[kind])
    return used


def with_clip_motion(motion, used):
    """A node's motion extras with every channel its clips use: a turn about an axis that no named entry
    already gives becomes "rotate", and moves and scales become "move" and "scale" (one axis letter, or a list
    when there are several). The names (tilt, lean, nod...) only describe; the axis letters are what code uses."""
    m = dict(motion)
    turned = {v for k, v in m.items() if isinstance(v, str) and v in AXES and k not in ("move", "scale")}

    def add(key, ax):
        cur = m.get(key)
        if cur is None:
            m[key] = ax
        elif isinstance(cur, str) and cur in AXES:
            if cur != ax:
                m[key] = sorted({cur, ax})
        elif isinstance(cur, list):
            if ax not in cur:
                m[key] = sorted(set(cur) | {ax})
        else:
            m[key + "_axes"] = sorted(set(m.get(key + "_axes", [])) | {ax})

    for ax in sorted(used.get("rotate", ())):
        if ax not in turned:
            add("rotate", ax)
    for kind in ("move", "scale"):
        for ax in sorted(used.get(kind, ())):
            add(kind, ax)
    return m


def export_glb(ctx, root, objs, out, sizes, perch_fp, validate_it=True):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    keep = set(objs.values()) | {root}
    for o in list(bpy.data.objects):
        if o not in keep:
            remove_object(o)
    for o in objs.values():
        for k in list(o.keys()):
            if k.startswith("_"):
                del o[k]
    named = [o for o in objs.values() if o.type == "MESH" and o.data.users == 1]
    for o in named:      # each mesh named after its node, with no .001 left from a clash
        o.data.name = "kit-tmp-" + o.name
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)
    for o in named:
        o.data.name = o.name
    bpy.ops.export_scene.gltf(
        filepath=out, export_format="GLB", export_yup=True, export_extras=False, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=True, export_materials="EXPORT",
        export_vertex_color="NONE", export_image_format="AUTO", export_cameras=False, export_lights=False,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_merge_animation="NLA_TRACK",
        export_force_sampling=True, export_optimize_animation_size=True, export_anim_slide_to_zero=False,
        export_optimize_animation_keep_anim_object=True,   # a clip that holds a node still (all-rest perch) stays
        use_selection=False)
    js, binc = read_glb(out)
    binc = bytearray(binc)
    nfix = fix_tangents(js, binc)
    if nfix:
        log(f"gave {nfix} vertices a unit tangent (Blender left them at zero)")
    for name, was, now in fix_clip_times(js, binc, ctx.meta.get("clips") or {}):
        log(f"clip {name}: keys stretched from {was} s to its declared {now} s")
    gone = strip_untextured(js)
    if hide_collision(js) or gone:
        binc = compact_glb(js, binc)
    if gone:
        log(f"dropped {gone} texture-coordinate and tangent attributes from untextured primitives")
    spec = ctx.spec
    by_name = {n.get("name"): i for i, n in enumerate(js["nodes"])}
    parts_meta = {}
    used = clip_axes(ctx)
    for n, o in objs.items():
        ps = spec["parts"].get(n, {})
        kind = ps.get("kind") or {"key": "key", "key-collar": "key-collar", "carry-spot": "carry-spot",
                                  "chirp": "chirp", "smile": "smile"}.get(n) or (
            "collision" if n.endswith(".collision") else "eyelid" if n.startswith("eyelid.") else
            "eye" if n.startswith("eye.") else default_kind(n))
        motion = dict(ps.get("motion", {}))
        if n == "key":
            motion = {"turn": "y"}
        elif n.startswith("eyelid."):
            motion = {"rotate": "x", "rest_deg": ctx.meta["eyelids"]["rest_deg"], "closed_deg": LID_CLOSED_DEG}
        motion = with_clip_motion(motion, used.get(n, {}))
        ex = {"part": n, "kind": kind, "source": ctx.kinds.get(n, "kit")}
        ex["motion"] = motion        # {} on a node that never moves by itself
        if ps.get("extras"):
            ex.update(ps["extras"])
        if n.endswith(".collision"):
            ex["collision"] = ctx.meta.get("collision")
            ex["render"] = False
        if n == "chirp":
            ex["sound"] = spec["sounds"].get("chirp")
        if n in by_name:
            js["nodes"][by_name[n]]["extras"] = ex
        if n not in ("carry-spot", "chirp") and not n.endswith(".collision"):
            parts_meta[n] = {"kind": kind, "parent": ctx.meta["parents"].get(n), "source": ex["source"],
                             "motion": motion}
    perch = {}
    for node, d in (spec.get("perch_pose") or {}).items():
        e = {}
        if d.get("rotate_deg"):
            e["rotate_deg"] = d["rotate_deg"]
            if len(d["rotate_deg"]) > 1:
                # JSON objects carry no order, and the turns don't commute: say it as a list
                e["rotate_order"] = list(d["rotate_deg"])
        if d.get("move_cm"):
            e["move_m"] = {k: v * CM * GAME_SCALE for k, v in d["move_cm"].items()}
        if d.get("scale"):
            e["scale"] = d["scale"]
        e["ease_s"] = list(perch_ease(d))
        perch[node] = e
    root_extras = {
        "id": spec["id"], "name": spec["name"], "slug": spec["slug"],
        "motion_family": spec["motion_family"],
        "personality": spec.get("personality", {}),
        "chirp_sound": spec["sounds"].get("chirp"),
        "sounds": spec["sounds"],
        "perch_pose": perch,
        "perch_leave": spec.get("perch_leave_note") or (
            "to leave the perch, ease each node back to rest over the same times run backwards: the last to "
            "settle moves first"),
        "parts": parts_meta,
        "key": ctx.meta.get("key"),
        "eyelids": ctx.meta.get("eyelids"),
        "clips": ctx.meta.get("clips"),
        "carry_spot_node": "carry-spot", "chirp_node": "chirp",
        "collision_node": ctx.meta.get("collision", {}).get("node"),
        "sizes": dict(sizes, perch_footprint_m=perch_fp),
        "conventions": {"units": "metres", "up": "+Y", "forward": "+Z", "left": "+X",
                        "rotation": "node rotation = rest rotation x rotation about the named local axis",
                        "moves": "translations are along the parent's axes",
                        "doc": "tools/art/gearling_kit.py"},
        "kit": {"tool": "tools/art/gearling_kit.py", "version": KIT_VERSION,
                "spec": os.path.relpath(spec["_path"], REPO) if spec["_path"].startswith(REPO) else spec["_path"],
                "design_scale": GAME_SCALE, "built": time.strftime("%Y-%m-%d")},
    }
    ri = by_name.get(root.name)
    js["nodes"][ri]["extras"] = root_extras
    for a in js.get("animations", []):
        meta = (ctx.meta.get("clips") or {}).get(a.get("name"), {})
        a["extras"] = {"reference_only": True,
                       "note": "engines move the parts by code; this clip only shows the intended motion",
                       "seconds": meta.get("seconds")}
    src = spec["source"]
    js.setdefault("asset", {})["extras"] = {
        "gearling": spec["id"],
        "sources": {k: (os.path.relpath(resolve_path(src[k]), REPO) if resolve_path(src[k]).startswith(REPO)
                        else resolve_path(src[k])) for k in ("low", "segment") if src.get(k)},
        "made_by": "tools/art/gearling_kit.py"}
    write_glb(out, js, binc)
    tris, images = glb_stats(js, binc)
    visible = {n: t for n, t in tris.items() if not n.endswith(".collision")}
    total = sum(visible.values())
    size = os.path.getsize(out)
    counts = validate(out, ctx.problems) if validate_it else None
    p = ctx.problems
    if total > TRIS_AIM[1]:
        p.warn(f"{total} triangles is over the aim of {TRIS_AIM[0]}-{TRIS_AIM[1]}")
    for im in images:
        if im["mime"] != "image/png":
            p.error(f"texture {im['name']} is {im['mime']}, not PNG")
        if im["px"] and max(im["px"]) > TEXTURE_PX:
            p.error(f"texture {im['name']} is {im['px']} px, over {TEXTURE_PX}")
    names = [a.get("name") for a in js.get("animations", [])]
    for need in ("key_turn", "blink", "move"):
        if need not in names:
            p.error(f"the file has no '{need}' animation")
    log(f"WROTE {out}: {size / 1024:.0f} KB, {total} triangles (+{sum(tris.values()) - total} collision), "
        f"{len(images)} textures, animations {names}")
    for n in sorted(visible, key=lambda k: -visible[k]):
        log(f"  {n:<16} {visible[n]:>6} tris")
    return {"bytes": size, "triangles": total, "triangles_by_node": tris, "images": images, "animations": names,
            "validator": counts}


# ============================================================================================== main build
def load_module(ctx):
    spec = ctx.spec
    path = resolve_path(spec["module"]) if spec.get("module") else os.path.join(HERE, "gearlings", ctx.slug + ".py")
    if not os.path.exists(path):
        if spec.get("module"):
            raise SpecError(f"module not found: {path}")
        return None
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    sys.dont_write_bytecode = True      # no __pycache__ beside the module in the repo
    ms = importlib.util.spec_from_file_location(f"gearlings.{ctx.slug}", path)
    mod = importlib.util.module_from_spec(ms)
    ms.loader.exec_module(mod)
    log(f"module {path}")
    return mod


def hook(ctx, name):
    fn = getattr(ctx.module, name, None) if ctx.module else None
    if fn:
        fn(sys.modules[__name__], ctx)


def build(spec, problems, out, validate_it=True, blend=None):
    _SPEC_MATERIALS.clear()
    _SPEC_MATERIALS.update(spec.get("materials", {}))
    reset_scene()
    ctx = Ctx(spec, problems)
    ctx.module = load_module(ctx)
    low, labels = import_tripo(ctx)
    ctx.parts.update(split_tripo(ctx, low, labels))
    hook(ctx, "after_tripo")
    build_remade(ctx)
    carve_carry_seat(ctx)
    collar, key, on = build_key(ctx)
    ctx.parts["key-collar"] = collar
    ctx.parts["key"] = key
    ctx.kinds["key-collar"] = ctx.kinds["key"] = "remade"
    made, rest, face_on, smile = build_face(ctx)
    ctx.meta["face_on"] = face_on
    for eye, lid in made:
        ctx.parts[eye.name] = eye
        ctx.parts[lid.name] = lid
        ctx.kinds[eye.name] = ctx.kinds[lid.name] = "face-kit"
    if smile is not None:
        ctx.parts["smile"] = smile
        ctx.kinds["smile"] = "face-kit"
    set_pivots(ctx)
    hook(ctx, "after_parts")
    carry_check(ctx)
    extra = build_engine_nodes(ctx)
    extra.update(build_collision(ctx))
    if abs(GAME_SCALE - 1.0) > 1e-9:
        for o in list(ctx.parts.values()) + list(extra.values()):
            if o.type == "MESH":
                o.data.transform(Matrix.Scale(GAME_SCALE, 4))
            M = o.matrix_world.copy()
            M.translation = M.translation * GAME_SCALE
            o.matrix_world = M
    root = link(bpy.data.objects.new(spec["id"], None))
    root.empty_display_size = 0.1
    _hierarchy(ctx, root, extra)
    for eye, lid in made:   # the lid's rest angle, in its eye's frame
        lid.rotation_mode = "QUATERNION"
        lid.rotation_quaternion = Quaternion(ROT_AXIS["x"], math.radians(rest))
    bpy.context.view_layer.update()
    objs = dict(ctx.parts)
    objs.update(extra)
    sizes = check_sizes(ctx, objs)
    fp = perch_footprint(ctx, objs)
    make_clips(ctx, objs)
    hook(ctx, "before_export")
    stats = export_glb(ctx, root, objs, out, sizes, fp, validate_it)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True)
        log(f"saved {blend}")
    return ctx, stats, sizes


def _hierarchy(ctx, root, extra):
    """Parents: parts from the spec and the kit's rules; extra nodes from their _parent."""
    nodes = dict(ctx.parts)
    nodes.update(extra)
    parents = {}
    for n in nodes:
        parents[n] = extra[n]["_parent"] if n in extra else parent_of(ctx, n)
    order = []
    state = {}

    def visit(n, stack):
        if state.get(n) == 2:
            return
        if state.get(n) == 1:
            raise SpecError(f"the parts' parents loop: {' -> '.join(stack + [n])}")
        state[n] = 1
        p = parents[n]
        if p != "root" and p not in nodes:
            ctx.problems.error(f"'{n}' has parent '{p}', which is not a node; using root")
            parents[n] = p = "root"
        if p != "root":
            visit(p, stack + [n])
        state[n] = 2
        order.append(n)

    for n in nodes:
        visit(n, [])
    bpy.context.view_layer.update()
    worlds = {n: nodes[n].matrix_world.copy() for n in nodes}
    for n in order:
        o = nodes[n]
        o.parent = root if parents[n] == "root" else nodes[parents[n]]
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_world = worlds[n]
        bpy.context.view_layer.update()
    for n in nodes:
        if (nodes[n].matrix_world.translation - worlds[n].translation).length > 1e-6:
            ctx.problems.error(f"'{n}' moved while building the hierarchy")
    ctx.meta["parents"] = parents
    return order


# ============================================================================================== renders
VIEW_NAMES = {0: "front", 45: "front-left", 90: "left side", 135: "back-left", 180: "back", 225: "back-right",
              270: "right side", 315: "front-right"}
AXIS_COLOURS = ("#D9412E", "#3E9E4A", "#2F6BD6")   # local x red, y (up) green, z (forward) blue


def view_name(az):
    """front, left side... for an azimuth; the nearest name for angles between (35 -> front-left)."""
    a = int(round(az)) % 360
    return VIEW_NAMES.get(a) or VIEW_NAMES[int(round(a / 45.0)) * 45 % 360]


def view_dir(az, el):
    """Direction from the model to the camera: az 0 = in front, 90 = on the Gearling's left; el = height."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def emit_material(name, hexcol, strength=1.0):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*hex_rgb(hexcol), 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def plain_material(name, rgb_linear, rough=0.9):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb_linear, 1.0)
    b.inputs["Roughness"].default_value = rough
    return m


def load_png(path):
    """A PNG as an (h, w, 4) float array, top row first."""
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()


def save_png(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new("kit-sheet", w, h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = arr[:, :, :3]
    img.pixels.foreach_set(rgba[::-1].ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return path


def sheet(cells, cols, gap=6, bg=0.97):
    h = max(c.shape[0] for c in cells)
    w = max(c.shape[1] for c in cells)
    rows = (len(cells) + cols - 1) // cols
    out = np.full((rows * h + (rows - 1) * gap, cols * w + (cols - 1) * gap, 4), bg, dtype=np.float32)
    for i, c in enumerate(cells):
        r, k = divmod(i, cols)
        y, x = r * (h + gap), k * (w + gap)
        out[y:y + c.shape[0], x:x + c.shape[1]] = c
    return out


def box_down(arr, f):
    """Shrink an image by a whole factor, averaging (what a small, far-off view sees)."""
    if f <= 1:
        return arr
    h, w = arr.shape[0] // f * f, arr.shape[1] // f * f
    a = arr[:h, :w]
    return a.reshape(h // f, f, w // f, f, a.shape[2]).mean(axis=(1, 3))


def axes_mesh(length):
    """Three arrows on a node's own axes: x red, glTF y (Blender local z) green, glTF z (Blender local -y) blue,
    with a dark dot at the origin."""
    name = f"kit-axes-{length * 1000:.0f}mm"
    me = bpy.data.meshes.get(name)
    if me is not None:
        return me
    radius = length * 0.05
    bm = bmesh.new()
    for i, direction in enumerate((Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)))):
        shaft = length * 0.74
        a = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=radius, radius2=radius, depth=shaft)
        bmesh.ops.translate(bm, vec=(0, 0, shaft / 2), verts=a["verts"])
        b = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=radius * 2.6, radius2=0.0,
                                  depth=length - shaft)
        bmesh.ops.translate(bm, vec=(0, 0, shaft + (length - shaft) / 2), verts=b["verts"])
        vs = a["verts"] + b["verts"]
        rot = Vector((0, 0, 1)).rotation_difference(direction).to_matrix()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=vs)
        for f in {f for v in vs for f in v.link_faces}:
            f.material_index = i
    s = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=radius * 2.2)
    for f in {f for v in s["verts"] for f in v.link_faces}:
        f.material_index = 3
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for i, c in enumerate(AXIS_COLOURS):
        me.materials.append(emit_material(f"kit-axis-{'xyz'[i]}", c, 1.0))
    me.materials.append(emit_material("kit-ink", "#2B2724"))
    return me


# The tone mapping the renders are judged under. Khronos PBR Neutral keeps the designs' light, bright colour
# words (Dandy's sunflower, Wag's sky blue, Tock's lavender) close to their reference images, where AgX washed
# them out (critic finding DC-03, 2026-11-01). The engine builds should show the Gearlings under the same
# curve (three.js calls it NeutralToneMapping); kit/m1-roost.yaml doesn't name one yet (the lead's file).
VIEW_TRANSFORM = "Khronos PBR Neutral"


class Rig:
    """Camera, lights, floor and text for the renders. A view turns the model's root rather than the camera,
    like a turntable, so every view is lit the same way."""

    def __init__(self, root, size):
        sc = bpy.context.scene
        self.sc, self.root, self.size = sc, root, size
        for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
            try:
                sc.render.engine = eng
                break
            except TypeError:
                continue
        self.resolution(size)
        sc.render.film_transparent = False
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGB"
        try:
            sc.eevee.taa_render_samples = 48
        except AttributeError:
            pass
        cd = bpy.data.cameras.new("kit-cam")
        cd.type = "ORTHO"
        cd.clip_start = 0.002
        cd.clip_end = 100.0
        self.cam = link(bpy.data.objects.new("kit-cam", cd))
        self.cam.rotation_mode = "QUATERNION"
        sc.camera = self.cam
        for name, rot, energy, col in (("kit-key", (55, 0, -32), 3.4, (1.0, 0.95, 0.87)),
                                        ("kit-fill", (66, 0, 44), 1.0, (0.85, 0.9, 1.0)),
                                        ("kit-rim", (-55, 0, 18), 2.4, (1.0, 0.97, 0.93))):
            ld = bpy.data.lights.new(name, "SUN")
            ld.energy = energy
            ld.color = col
            ld.angle = math.radians(5)
            o = link(bpy.data.objects.new(name, ld))
            o.rotation_euler = [math.radians(a) for a in rot]
        me = bpy.data.meshes.new("kit-floor")
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=15.0)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(plain_material("kit-floor", hex_rgb("#E6E0D5"), 0.95))
        self.floor = link(bpy.data.objects.new("kit-floor", me))
        w = bpy.data.worlds.new("kit-world")
        sc.world = w
        w.use_nodes = True
        self.bg = w.node_tree.nodes.get("Background")
        self.ink = emit_material("kit-ink", "#2B2724")
        self.halo = emit_material("kit-halo", "#F6F3EC")
        self.labels = []
        self.stamps = []
        self.ghosts = []
        self.axes = []
        self.silhouette = False
        self.S = 1.0
        self.normal_mode()

    def resolution(self, px):
        self.sc.render.resolution_x = self.sc.render.resolution_y = int(px)
        self.sc.render.resolution_percentage = 100

    def normal_mode(self):
        self.sc.view_settings.view_transform = VIEW_TRANSFORM
        self.bg.inputs["Color"].default_value = (*hex_rgb("#DCD6CB"), 1.0)
        self.bg.inputs["Strength"].default_value = 0.6
        self.floor.hide_render = False
        bpy.context.view_layer.material_override = None
        self.silhouette = False

    def silhouette_mode(self):
        self.sc.view_settings.view_transform = "Standard"
        self.bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        self.bg.inputs["Strength"].default_value = 1.0
        self.floor.hide_render = True
        bpy.context.view_layer.material_override = emit_material("kit-black", "#000000", 1.0)
        self.silhouette = True

    def points(self, objs):
        objs = [o for o in objs if o is not None and o.type == "MESH" and len(o.data.vertices)]

        def fn():
            bpy.context.view_layer.update()
            return np.vstack([mesh_np(o) for o in objs])
        return fn

    def view(self, az, el, pts_fn, margin=1.12, scale=None):
        """Turn the model to azimuth az, put the camera at elevation el and frame the points. Returns the
        ortho scale that fits them."""
        if self.root is not None:
            self.root.rotation_mode = "XYZ"
            self.root.rotation_euler = (0.0, 0.0, -math.radians(az))
        bpy.context.view_layer.update()
        d = view_dir(0, el)
        q = (-d).to_track_quat("-Z", "Y")
        R = q.to_matrix()
        right, up = Vector(R.col[0]), Vector(R.col[1])
        P = pts_fn()
        px, py, pd = P @ np.array(right), P @ np.array(up), P @ np.array(d)
        fit = max(float(px.max() - px.min()), float(py.max() - py.min())) * margin
        S = scale or fit
        cx, cy = (px.max() + px.min()) / 2, (py.max() + py.min()) / 2
        self.cam.location = right * float(cx) + up * float(cy) + d * (float(pd.max()) + 3.0)
        self.cam.rotation_quaternion = q
        self.cam.data.ortho_scale = S
        self.S, self.d, self.right, self.up = S, d, right, up
        bpy.context.view_layer.update()
        return fit

    def _text(self, body, size, mat, offset=0.0, align="LEFT"):
        cu = bpy.data.curves.new("kit-text", "FONT")
        cu.body = body
        cu.size = size
        cu.align_x = align
        cu.align_y = "CENTER"
        cu.offset = offset
        o = link(bpy.data.objects.new("kit-text", cu))
        o.data.materials.append(mat)
        return o

    def stamp(self, text):
        for o in self.stamps:
            remove_object(o)
        self.stamps = []
        if not text:
            return
        S = self.S
        size = S * 0.042
        for mat, off, z in ((self.halo, size * 0.09, -0.021), (self.ink, 0.0, -0.02)):
            o = self._text(text, size, mat, off)
            o.parent = self.cam
            o.location = (-S / 2 + S * 0.025, -S / 2 + S * 0.035, z)
            self.stamps.append(o)

    def label(self, text, p, size=0.022, dx=0.0, dy=0.0, align="CENTER"):
        """Text facing the camera over world point p, drawn in front of everything."""
        P = Vector(p)
        dist = (self.cam.location - P).dot(self.d)
        self._label_at(text, P + self.d * (dist - 0.4) + self.right * dx + self.up * dy, self.S * size, align)

    def _label_at(self, text, base, sz, align="CENTER"):
        for mat, off, back in ((self.halo, sz * 0.09, 0.01), (self.ink, 0.0, 0.0)):
            o = self._text(text, sz, mat, off, align)
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = self.cam.rotation_quaternion
            o.location = base - self.d * back
            self.labels.append(o)

    def layout_labels(self, items, size=0.021, beside=False, on=False):
        """Labels for [(text, world point)], kept apart on screen, each moved label joined to its point by a
        thin line. beside: start right of the point instead of above it; on: start on the point."""
        sz = self.S * size
        cam = self.cam.location
        half = self.S / 2
        boxes = []
        for text, p in items:
            P = Vector(p)
            ax, ay = (P - cam).dot(self.right), (P - cam).dot(self.up)
            w, h = len(text) * sz * 0.55 + sz * 0.5, sz * 1.3
            if on:
                x, y = ax, ay
            else:
                x = ax + (w / 2 + sz * 0.6 if beside else 0.0)
                y = ay + (sz * 0.6 if beside else sz * 1.1)
            boxes.append([x, y, w, h, ax, ay, text])
        for _ in range(300):
            moved = False
            for i in range(len(boxes)):
                for j in range(i + 1, len(boxes)):
                    a, b = boxes[i], boxes[j]
                    ox = (a[2] + b[2]) / 2 - abs(a[0] - b[0])
                    oy = (a[3] + b[3]) / 2 - abs(a[1] - b[1])
                    if ox > 0 and oy > 0:
                        push = oy / 2 + sz * 0.02
                        if a[1] >= b[1]:
                            a[1] += push
                            b[1] -= push
                        else:
                            a[1] -= push
                            b[1] += push
                        moved = True
            for bx in boxes:   # stay in the picture
                bx[0] = min(max(bx[0], -half + bx[2] / 2), half - bx[2] / 2)
                bx[1] = min(max(bx[1], -half + bx[3] * 1.6), half - bx[3] / 2)
            if not moved:
                break
        for x, y, w, h, ax, ay, text in boxes:
            self._label_at(text, cam + self.right * x + self.up * y - self.d * 0.4, sz)
            ex = min(max(ax, x - w / 2), x + w / 2)
            ey = y - h / 2 if ay < y else y + h / 2
            if math.hypot(ex - ax, ey - ay) > sz * 1.0:
                self._leader((ax, ay), (ex, ey), sz)

    def _leader(self, a, b, sz):
        cam = self.cam.location
        A = cam + self.right * a[0] + self.up * a[1] - self.d * 0.405
        Bp = cam + self.right * b[0] + self.up * b[1] - self.d * 0.405
        along = (Bp - A)
        if along.length < 1e-9:
            return
        side = along.normalized().cross(self.d).normalized() * (sz * 0.045)
        me = bpy.data.meshes.new("kit-leader")
        me.from_pydata([A - side, A + side, Bp + side, Bp - side], [], [(0, 1, 2, 3)])
        me.materials.append(self.ink)
        o = link(bpy.data.objects.new("kit-leader", me))
        self.labels.append(o)

    def clear_labels(self):
        for o in self.labels:
            remove_object(o)
        self.labels = []

    def add_axes(self, obj, length=0.04):
        o = link(bpy.data.objects.new("kit-axes", axes_mesh(length)))
        o.parent = obj
        o.matrix_parent_inverse = Matrix.Identity(4)
        self.axes.append(o)
        return o

    def clear_axes(self):
        for o in self.axes:
            bpy.data.objects.remove(o, do_unlink=True)
        self.axes = []

    def prepare_ghost(self, objs):
        """Put a see-through mix in every material on these objects (off until ghost() turns it up)."""
        mats = {m for o in objs if o.type == "MESH" for m in o.data.materials if m is not None}
        for m in mats:
            if not m.use_nodes:
                continue
            nt = m.node_tree
            out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
            if out is None or not out.inputs["Surface"].is_linked:
                continue
            src = out.inputs["Surface"].links[0].from_socket
            mix = nt.nodes.new("ShaderNodeMixShader")
            tr = nt.nodes.new("ShaderNodeBsdfTransparent")
            nt.links.new(src, mix.inputs[1])
            nt.links.new(tr.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], out.inputs["Surface"])
            mix.inputs[0].default_value = 0.0
            try:
                m.surface_render_method = "DITHERED"
            except (AttributeError, TypeError):
                pass
            self.ghosts.append(mix)

    def ghost(self, amount):
        for mix in self.ghosts:
            mix.inputs[0].default_value = amount

    def shoot(self, path):
        for o in self.stamps + self.labels:
            o.hide_render = self.silhouette
        for o in self.axes:
            o.hide_render = self.silhouette or o.get("kit_hidden", False)
        self.sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        return load_png(path)


def gltf_rest(js):
    """Each node's rest transform from the file, in Blender terms."""
    rest = {}
    for n in js.get("nodes", []):
        t = n.get("translation", [0.0, 0.0, 0.0])
        r = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
        s = n.get("scale", [1.0, 1.0, 1.0])
        rest[n.get("name")] = (Vector((t[0], -t[2], t[1])), Quaternion((r[3], r[0], -r[2], r[1])),
                               Vector((s[0], s[2], s[1])))
    return rest


class Stage:
    """The exported file imported back into an empty scene, with its clips ready to play."""

    def __init__(self, glb, size):
        reset_scene()
        bpy.context.scene.render.fps = FPS
        objs = import_glb(glb)
        self.js, _ = read_glb(glb)
        self.rest = gltf_rest(self.js)
        self.objs = {o.name: o for o in objs}
        scene = self.js["scenes"][self.js.get("scene", 0)]
        root_node = self.js["nodes"][scene["nodes"][0]]
        self.root_name = root_node.get("name")
        self.root = self.objs.get(self.root_name)
        self.extras = root_node.get("extras", {})
        self.parent = {}
        for n in self.js["nodes"]:
            for c in n.get("children", []):
                self.parent[self.js["nodes"][c]["name"]] = n.get("name")
        self.meshes = [o for o in objs if o.type == "MESH" and not o.name.endswith(".collision")]
        for o in objs:
            if o.name.endswith(".collision"):
                o.hide_render = True
        self.rig = Rig(self.root, size)
        self.to_rest()

    def to_rest(self):
        for name, o in self.objs.items():
            if o is self.root:
                continue
            if o.animation_data is not None:
                o.animation_data.action = None
            if name in self.rest:
                o.rotation_mode = "QUATERNION"
                o.location, o.rotation_quaternion, o.scale = self.rest[name]
        bpy.context.view_layer.update()

    def animated(self, clip):
        return [o for o in self.objs.values() if o.animation_data and o.animation_data.nla_tracks.get(clip)]

    def pose(self, clip, t):
        """Every node at rest, then clip at t seconds."""
        self.to_rest()
        for o in self.animated(clip):
            st = o.animation_data.nla_tracks[clip].strips[0]
            o.animation_data.action = st.action
            try:
                o.animation_data.action_slot = st.action_slot
            except (AttributeError, TypeError):
                pass
        f = t * FPS
        bpy.context.scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))

    def centre(self, o):
        if o.type == "MESH" and len(o.data.vertices):
            lo, hi = world_box([o])
            return Vector((lo + hi) / 2)
        return o.matrix_world.translation.copy()


def key_view(st):
    """Azimuth and elevation that see the key's bow nearly flat at rest (the key turns about its shank), from a
    little toward the shank's end so the body doesn't hide it."""
    k = st.objs.get("key")
    if k is None:
        return 180, 15
    if st.root is not None:
        st.root.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    M = k.matrix_world
    n = -Vector(M.col[1][:3]).normalized()      # glTF local +z of the key: the bow's normal at rest
    shank = Vector(M.col[2][:3]).normalized()   # glTF local +y: along the shank, out of the body
    if n.x < -1e-3 or (abs(n.x) <= 1e-3 and n.y > 0):
        n = -n                                  # prefer the Gearling's left, then its front
    v = (n + shank * 0.75).normalized()
    az = math.degrees(math.atan2(v.x, -v.y))
    el = max(-5.0, min(45.0, math.degrees(math.asin(max(-1.0, min(1.0, v.z)))) + 12.0))
    return az, el


def motion_axes_length(st, o):
    """Arrows long enough to show a moving node's turn: about half its size, 4 to 15 cm."""
    if o.type == "MESH" and len(o.data.vertices):
        lo, hi = world_box([o])
        r = float(np.linalg.norm(hi - lo)) / 2
        return min(0.15, max(0.04, 0.55 * r))
    return 0.04


def render_all(glb, outdir, spec, problems, size=512):
    """Turnaround, silhouettes, a strip per clip, pivots and an exploded view of an exported Gearling."""
    os.makedirs(outdir, exist_ok=True)
    frames = os.path.join(outdir, ".frames")
    os.makedirs(frames, exist_ok=True)
    t0 = time.time()
    st = Stage(glb, size)
    rig = st.rig
    name = spec["name"]
    allpts = rig.points(st.meshes)
    made = []
    counter = [0]

    def fpath():
        counter[0] += 1
        return os.path.join(frames, f"f{counter[0]:04d}.png")

    # hero and turnaround
    rig.resolution(size * 2)
    rig.view(30, 14, allpts, 1.08)
    rig.stamp(f"{name}  {spec['id']}")
    made.append(save_png(rig.shoot(fpath()), os.path.join(outdir, "hero.png")))
    rig.resolution(size)
    azs = [0, 45, 90, 135, 180, 225, 270, 315]
    S = max(rig.view(az, 10, allpts, 1.1) for az in azs)
    cells = []
    for az in azs:
        rig.view(az, 10, allpts, scale=S)
        rig.stamp(f"{name}  {VIEW_NAMES[az]}")
        cells.append(rig.shoot(fpath()))
    made.append(save_png(sheet(cells, 4), os.path.join(outdir, "turnaround.png")))

    # silhouettes, large and as a small far-off view
    rig.silhouette_mode()
    sviews = [(0, 6), (90, 6), (35, 14), (215, 14)]
    S2 = max(rig.view(az, el, allpts, 1.1) for az, el in sviews)
    sil = []
    for az, el in sviews:
        rig.view(az, el, allpts, scale=S2)
        sil.append(rig.shoot(fpath()))
    made.append(save_png(sheet(sil, 4, bg=1.0), os.path.join(outdir, "silhouette.png")))
    small = [box_down(c, max(1, size // 48)) for c in sil]
    made.append(save_png(sheet(small, 4, gap=3, bg=1.0), os.path.join(outdir, "silhouette_small.png")))
    rig.normal_mode()

    # a strip per clip: the clip as shipped, and see-through with each moving node's axes
    rig.prepare_ghost(st.meshes)
    clips_meta = st.extras.get("clips") or {}
    for anim in st.js.get("animations", []):
        clip = anim.get("name")
        seconds = float((clips_meta.get(clip) or {}).get("seconds") or (anim.get("extras") or {}).get("seconds") or 1.0)
        n = 8
        times = [seconds * i / (n - 1) for i in range(n)]
        moving = st.animated(clip)
        if clip == "blink":
            focus = [st.objs.get(k) for k in ("eye.L", "eye.R", "eyelid.L", "eyelid.R")]
            az, el, margin = 0, 4, 2.2
        elif clip == "key_turn":
            focus = [st.objs.get(k) for k in ("key", "key-collar")]
            az, el = key_view(st)
            margin = 2.6
        else:
            focus = st.meshes
            az, el, margin = 55, 12, 1.1
        st.to_rest()
        rig.view(az, el, rig.points(focus), margin)
        pts = []
        for t in times:
            st.pose(clip, t)
            pts.append(rig.points(focus)())
        P = np.vstack(pts)
        rig.view(az, el, lambda: P, margin)
        for o in moving:
            if clip != "blink":
                rig.add_axes(o, motion_axes_length(st, o))
        row1, row2 = [], []
        for t in times:
            st.pose(clip, t)
            rig.stamp(f"{clip}  {t:.2f} s")
            for a in rig.axes:
                a["kit_hidden"] = True
            rig.ghost(0.0)
            row1.append(rig.shoot(fpath()))
            if rig.axes:
                for a in rig.axes:
                    a["kit_hidden"] = False
                rig.ghost(0.6)
                row2.append(rig.shoot(fpath()))
        rig.ghost(0.0)
        rig.clear_axes()
        made.append(save_png(sheet(row1 + row2, n), os.path.join(outdir, f"strip_{clip}.png")))
    st.to_rest()

    # every pivot as small axes over the see-through model
    rig.ghost(0.62)
    for nm, o in st.objs.items():
        if nm.endswith(".collision"):
            continue
        rig.add_axes(o, 0.08 if o is st.root else 0.045)
    rig.resolution(int(size * 1.5))
    pviews = [(35, 15), (90, 5), (215, 15)]
    S3 = max(rig.view(az, el, allpts, 1.18) for az, el in pviews)
    cells = []
    for az, el in pviews:
        rig.view(az, el, allpts, scale=S3)
        rig.clear_labels()
        groups = {}
        for nm, o in st.objs.items():
            if nm.endswith(".collision"):
                continue
            p = o.matrix_world.translation
            key = tuple(round(c * 200) for c in p)     # 5 mm
            groups.setdefault(key, (p.copy(), []))[1].append(nm)
        rig.layout_labels([(" / ".join(sorted(names)), p) for p, names in groups.values()], size=0.019,
                          beside=True)
        rig.stamp(f"pivots  {view_name(az)}   x red  y green (up)  z blue (forward)")
        cells.append(rig.shoot(fpath()))
    rig.clear_labels()
    rig.clear_axes()
    rig.ghost(0.0)
    made.append(save_png(sheet(cells, 3), os.path.join(outdir, "pivots.png")))

    # exploded view with part names
    st.to_rest()
    if st.root is not None:
        st.root.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    body = st.objs.get("body")
    cb = st.centre(body) if body is not None else Vector((0.0, 0.0, 0.2))
    k = 0.75
    offsets = {}

    def off(nm):
        if nm in offsets:
            return offsets[nm]
        o = st.objs[nm]
        p = st.parent.get(nm)
        if nm == "body" or p is None or o is st.root:
            v = Vector()
        elif p == st.root_name:
            v = (st.centre(o) - cb) * k
        else:
            d = st.centre(o) - st.centre(st.objs[p])
            if d.length < 0.02:
                d = (d.normalized() if d.length > 1e-5 else Vector((0.0, 0.0, 1.0))) * 0.04
            v = off(p) + d * k
        offsets[nm] = v
        return v

    worlds = {nm: o.matrix_world.copy() for nm, o in st.objs.items()}
    for nm, o in st.objs.items():
        if o is st.root:
            continue
        M = worlds[nm].copy()
        M.translation = M.translation + off(nm)
        o.parent = st.root
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_world = M
    bpy.context.view_layer.update()
    lowest = float(world_box(st.meshes)[0][2])
    if st.root is not None and lowest < 0.0:     # parts pushed below the floor would be hidden by it
        st.root.location = (0.0, 0.0, 0.01 - lowest)
        bpy.context.view_layer.update()
    rig.resolution(size * 2)
    eviews = [(30, 18), (210, 18)]
    S4 = max(rig.view(az, el, allpts, 1.22) for az, el in eviews)
    cells = []
    unseen = {o.name for o in st.meshes}
    for az, el in eviews:
        rig.view(az, el, allpts, scale=S4)
        rig.clear_labels()
        seen = visible_parts(rig, st.meshes)
        unseen -= seen
        items = []
        for o in st.meshes:
            if o.name not in seen:     # named in the other view, where it shows
                continue
            lo, hi = world_box([o])
            items.append((o.name, Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, hi[2]))))
        rig.layout_labels(items, size=0.021)
        rig.stamp(f"{name}  exploded  {view_name(az)}")
        cells.append(rig.shoot(fpath()))
    rig.clear_labels()
    if unseen:
        problems.warn(f"exploded view: {sorted(unseen)} can't be seen from either side")
    made.append(save_png(sheet(cells, 2), os.path.join(outdir, "exploded.png")))
    shutil.rmtree(frames, ignore_errors=True)
    log(f"renders in {outdir} ({time.time() - t0:.0f} s): " + ", ".join(os.path.basename(m) for m in made))
    return made


def visible_parts(rig, objs, samples=80):
    """Names of the mesh objects the camera sees at least a little of in the current view: some of their
    vertices have nothing in front of them."""
    bpy.context.view_layer.update()
    objs = [o for o in objs if o.type == "MESH" and len(o.data.vertices)]
    if not objs:
        return set()
    bvh, _ = bvh_of(objs)
    D = Vector(rig.d)
    seen = set()
    for o in objs:
        co = mesh_np(o)
        for i in np.linspace(0, len(co) - 1, min(samples, len(co))).astype(int).tolist():
            if bvh.ray_cast(Vector(co[i]) + D * 2e-4, D, 10.0)[0] is None:
                seen.add(o.name)
                break
    return seen


# =============================================================================================== inspect
def visible_label_points(rig, obj, groups, n_groups, min_share=0.002, most=40):
    """For the current view: [(group, seen area, point)] for each group of faces the camera sees, biggest
    first, each point on a seen face near the middle of what is seen of that group."""
    bpy.context.view_layer.update()
    me = obj.data
    fc = face_centres(obj)
    nrm = np.empty(len(me.polygons) * 3, dtype=np.float64)
    me.polygons.foreach_get("normal", nrm)
    nrm = nrm.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
    area = np.empty(len(me.polygons), dtype=np.float64)
    me.polygons.foreach_get("area", area)
    facing = nrm @ np.array(rig.d)
    bvh, _ = bvh_of([obj])
    D = Vector(rig.d)
    seen = np.zeros(len(fc), dtype=bool)
    for i in np.nonzero(facing > 0.05)[0].tolist():
        c = Vector(fc[i])
        hit = bvh.ray_cast(c + D * 2.0, -D, 4.0)
        if hit[2] == i or (hit[0] is not None and (hit[0] - c).length < 1e-5):
            seen[i] = True
    proj = np.where(seen, area * np.clip(facing, 0.0, None), 0.0)
    total = float(proj.sum())
    out = []
    for g in range(n_groups):
        sel = np.nonzero(seen & (groups == g))[0]
        if not len(sel):
            continue
        a = float(proj[sel].sum())
        if a <= min_share * total:
            continue
        mid = (fc[sel] * proj[sel, None]).sum(0) / a
        out.append((g, a, fc[sel[int(np.argmin(((fc[sel] - mid) ** 2).sum(1)))]]))
    out.sort(key=lambda t: -t[1])
    return out[:most]


def _short_names(names):
    """Tripo part names as numbers when there are many and they share one prefix (tripo_part_12 -> 12)."""
    ms = [re.match(r"^(.*?)(\d+)$", n) for n in names]
    if len(names) > 8 and all(ms) and len({m.group(1) for m in ms}) == 1:
        return [m.group(2) for m in ms], ms[0].group(1) + "N"
    return list(names), None


def inspect(spec, problems, outdir, size=512):
    """Render the low model coloured by Tripo's parts with their names (inspect.png) and, when the spec has
    label rules, coloured by the spec's labels (inspect-labels.png); write inspect.json with every part's and
    label's box in kit centimetres, to help write a spec. Names go on the parts each view sees."""
    os.makedirs(outdir, exist_ok=True)
    _SPEC_MATERIALS.clear()
    reset_scene()
    ctx = Ctx(spec, problems)
    src = spec["source"]
    has_rules = any(src.get(k) for k in ("labels", "regions", "split_x", "remove", "fit"))
    try:
        low, labels = import_tripo(ctx)
    except SpecError as e:
        problems.warn(f"the spec's label rules don't work yet ({e}); showing Tripo's parts without them")
        reset_scene()
        ctx = Ctx(spec, problems)
        low, labels = import_tripo(ctx, raw=True)
        has_rules = False
    raw = ctx.tripo_raw
    removed = set(src.get("remove", [])) if has_rules else set()
    me = low.data
    root = link(bpy.data.objects.new("inspect-root", None))
    low.parent = root
    rig = Rig(root, int(size * 1.5))
    pts = rig.points([low])
    frames = os.path.join(outdir, ".frames")
    os.makedirs(frames, exist_ok=True)
    views = [(35, 15), (215, 15), (90, 4), (0, 4)]
    S = max(rig.view(az, el, pts, 1.3) for az, el in views)

    def colour(i):
        return colorsys.hsv_to_rgb((i * 0.61803398875) % 1.0, 0.6, 0.85)

    def hexcol(i):
        return "#%02x%02x%02x" % tuple(int(round(c * 255)) for c in colour(i))

    def render_sheet(per_face, title, path, kind):
        names_ = sorted(set(per_face.tolist()), key=natural_key)
        pos = {n: i for i, n in enumerate(names_)}
        me.materials.clear()
        for i in range(len(names_)):
            me.materials.append(plain_material(f"inspect-{kind}-{i}", tuple(srgb_to_linear(c) for c in colour(i)),
                                               0.7))
        idx = np.array([pos[l] for l in per_face.tolist()], dtype=np.int32)
        me.polygons.foreach_set("material_index", idx)
        me.update()
        if kind == "raw":
            texts, pattern = _short_names(names_)
        else:
            texts, pattern = [n + (" (removed)" if n in removed else "") for n in names_], None
        cells = []
        for i, (az, el) in enumerate(views):
            rig.view(az, el, pts, scale=S)
            rig.clear_labels()
            items = [(texts[g], p) for g, a, p in visible_label_points(rig, low, idx, len(names_))]
            rig.layout_labels(items, size=0.024 if len(names_) > 24 else 0.028, on=True)
            what = f"{title} ({pattern})" if pattern else title
            rig.stamp(f"{spec['name']}  {what}  {view_name(az)}")
            cells.append(rig.shoot(os.path.join(frames, f"{kind}{i}.png")))
        save_png(sheet(cells, 2), path)
        return names_, idx

    made = [os.path.join(outdir, "inspect.png")]
    raw_names, raw_idx = render_sheet(raw, "Tripo parts", made[0], "raw")
    if has_rules:
        made.append(os.path.join(outdir, "inspect-labels.png"))
        lab_names, lab_idx = render_sheet(labels, "spec labels", made[1], "lab")
    elif os.path.exists(os.path.join(outdir, "inspect-labels.png")):
        os.remove(os.path.join(outdir, "inspect-labels.png"))
    shutil.rmtree(frames, ignore_errors=True)

    def box_info(b):
        lo, hi = b
        return {"min": [round(float(v), 2) for v in lo], "max": [round(float(v), 2) for v in hi],
                "center": [round(float(v), 2) for v in (lo + hi) / 2]}

    tripo = ctx.meta.get("tripo", {})
    info = {
        "spec": spec["_path"], "low": resolve_path(src["low"]),
        "segment": resolve_path(src.get("segment")) if src.get("segment") else None,
        "units": "kit centimetres: x = the Gearling's left, y = up, z = forward, origin at the floor centre, "
                 f"turned by source.forward = {src.get('forward', '+x')} and scaled so the fit labels "
                 f"{tripo.get('fit_labels')} span {tripo.get('fit_height_cm')} cm"
                 + ("" if has_rules else " (the spec's label rules were not used)"),
        "low_triangles": ctx.meta.get("tripo_low_triangles"),
        "textures": ctx.meta.get("textures"),
        "alignment": ctx.meta.get("alignment"),
        "scale_to_design": tripo.get("scale_to_design"),
        "label_rules_used": has_rules,
        "tripo_parts": {},
        "labels": {},
    }
    lab_arr = labels.astype(str)
    for j, n in enumerate(raw_names):
        sel = raw_idx == j
        got, cnt = np.unique(lab_arr[sel], return_counts=True)
        info["tripo_parts"][n] = {"faces": int(sel.sum()), **box_info(ctx.raw_boxes[n]), "colour": hexcol(j),
                                  "label": str(got[int(np.argmax(cnt))]) if len(got) else None}
    if has_rules:
        for j, n in enumerate(lab_names):
            info["labels"][n] = {"faces": int((lab_idx == j).sum()), **box_info(ctx.anchors_tripo[n]),
                                 "colour": hexcol(j), "removed": n in removed}
    with open(os.path.join(outdir, "inspect.json"), "w") as f:
        json.dump(info, f, indent=2)
    if len(raw_names) <= 40:
        for n, d in info["tripo_parts"].items():
            log(f"part {n:<16} {d['faces']:>6} faces  min {d['min']}  max {d['max']}  label {d['label']}")
    else:
        log(f"{len(raw_names)} Tripo parts (see inspect.json for each one's box)")
    for n, d in info["labels"].items():
        log(f"label {n:<15} {d['faces']:>6} faces  min {d['min']}  max {d['max']}"
            + ("  removed" if d["removed"] else ""))
    log("wrote " + ", ".join(made + [os.path.join(outdir, "inspect.json")]))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(prog="gearling_kit.py")
    ap.add_argument("spec")
    ap.add_argument("--out")
    ap.add_argument("--renders")
    ap.add_argument("--inspect")
    ap.add_argument("--blend")
    ap.add_argument("--no-validate", action="store_true")
    ap.add_argument("--size", type=int, default=512)
    args = ap.parse_args(argv)
    problems = Problems()
    try:
        spec = load_spec(args.spec, problems)
        if args.inspect:
            inspect(spec, problems, args.inspect, args.size)
            sys.exit(0)
        out = args.out or os.path.join(REPO, "art", "3d", "gearlings", spec["slug"] + ".glb")
        out = resolve_path(out, os.getcwd())
        ctx, stats, sizes = build(spec, problems, out, not args.no_validate, args.blend)
        if args.renders:
            render_all(out, resolve_path(args.renders, os.getcwd()), spec, problems, args.size)
    except SpecError as e:
        log("SPEC ERROR", e)
        sys.exit(2)
    errors, warns = problems.count("ERROR"), problems.count("WARN")
    log(f"DONE {spec['name']}: {errors} errors, {warns} warnings")
    for lv, msg in problems.items:
        if lv != "INFO":
            log(f"  {lv}: {msg}")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
