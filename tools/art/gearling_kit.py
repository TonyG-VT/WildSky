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
     animations, writes the glTF extras, exports, and sets each part's sides: its materials are single-sided
     when the part is closed (every edge shared by two faces wound the same way, so back-face culling never
     shows a hole), and a part with open edges gets two-sided twins of its materials (NAME-two-sided, whose
     extras double_sided_for name the parts), unless the spec's parts.NAME.double_sided says otherwise. Runs
     gltf-transform validate and prints the file's size and triangle count, with every limit the kit sets
     checked, and for each part its triangles, its sides and how sharply its smooth surface bends between
     neighbouring faces (bend p50, p95 and max in degrees, and the share of its edge length over 15 degrees:
     where its outline shows corners).
  7. With --renders DIR, renders the exported file: a turnaround, an exploded view with part names, every
     pivot as small axes, a motion strip per clip, and flat black silhouettes.
  8. With --cull-check DIR, looks for every place where back-face culling shows a hole or a see-through gap,
     at rest and through every clip (cull_check).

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
  --cull-check DIR after the build, check the file for places where back-face culling shows a hole: from 84
                   views (every 30 degrees around, at elevations -35 to 85) at rest and at 12 moments of every
                   clip. Writes DIR/cull.json (each place: its part, where it is, its size, the pose and view
                   where it shows most, what shows through it; and for each part its closure and how many of
                   its triangles any pose and view shows, "seen_triangles") and DIR/cull_N.png (a row per
                   place: the whole view, as shipped, every material single-sided, the hole in red). A place
                   on a part that is single-sided in the file is an error. Takes 2 to 4 minutes.
  --glb FILE       with --cull-check: check FILE, already built, instead of building (SPEC still names it)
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
  and where the file came from ("kit": the tool, its version, the spec's path and "version" when it has one,
  the design scale). Nothing in the file depends on the day or the time it was built: the same sources give
  the same bytes on any day. Each animation's extras say reference_only: engines move the parts by code, and
  the clips only show the intended motion.
  Materials are single-sided (glTF doubleSided false) unless their part needs two sides (step 6).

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
    double_sided       true, false or a reason (meaning true): overrides the kit's choice of sides for this part
                       (two exactly when it has open edges). false on a part with open edges is safe only where
                       --cull-check finds no hole in it in any pose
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
                       (default 0 to 0.5) and holds; staggered times give the order (clips.perch may add
                       {"channels": [...], "note": "..."}: extra channels on the way in, such as a paw lifted while
                       it swings to its perch place, each back at rest by the clip's end). Turns about two or more
                       axes apply in the order listed (each about the local axis the one before left), and the
                       extras repeat that order as the list rotate_order
  perch_leave_note     optional: how the Gearling leaves its perch (default: the eases run backwards)
  rebake               optional [{"parts": [names], and any of "px_per_cm": d, "match": part, "source": "current"
                       or "tripo", "name": n, "size": px, "angle_deg": a, "margin_px": m, "supersample": s}, ...]:
                       gives those parts a fresh, even UV layout of their own and bakes their look into it (see
                       rebake; runs after the module's before_export)
  clips                optional: the reference clips, {"move": CLIP, "key_turn": CLIP, "run": CLIP, ...}; any
                       name is added as its own clip (move and key_turn replace the kit's defaults; "perch" only
                       adds channels to the perch clip, see perch_pose). A CLIP is {"seconds": s, "channels":
                       [CHANNEL, ...], "note": text} and may carry "loop", "root_motion" (how code moves the root:
                       forward_m_per_s or forward_keys_m, up_keys_m, yaw_keys_deg, ... in metres), "contacts",
                       "sample_fps" (default 30) and the other CLIP_EXTRAS, copied to the extras. A CHANNEL is
                       {"node": part, and one of "rotate": axis (about the node's own axis) with "turns": n
                       (steady; or "steps": k with "hold": f; or "wave": "pulse" with "cycles") or "deg":
                       amplitude; "move": axis (along the parent's axis) with "cm"; "scale": axis with "amount"
                       (0.2 = 20% longer); plus "wave": sin | cos | bounce (|sin|) | ease (0 to 1 and hold) |
                       jiggle ("settle_s", "wiggles": a dying wobble), "cycles": n, "phase" (in cycles; keep it
                       when doubling cycles), "offset_deg" / "offset_cm"}; or keyed: "keys_deg" / "keys_cm" /
                       "keys_factor": [[s, value], ...] with the kind's axis (straight lines between keys, or an
                       ease in and out between each pair with "ease": true; the end values held). Several
                       channels on one node apply in list order, each turn about the node's local axis after
                       the turns before it. A CLIP with "recipe" (bound, pogo, roll, drop) is worked out by that
                       recipe function from its own fields, whose descriptions say what they take, and sampled
                       at RECIPE_FPS. personality.loop_cycles {clip: n} says how many gait cycles a looping
                       clip holds, so code that moves the root a stride per cycle moves it n strides per loop
  module               optional path of the Gearling's module (default tools/art/gearlings/<slug>.py if it
                       exists). Hooks, all optional: after_tripo(kit, ctx), after_parts(kit, ctx),
                       before_export(kit, ctx), and the build functions parts name. kit is this tool (use its
                       helpers: kit.B(point) -> Blender coordinates, kit.mesh_object(name, pieces),
                       kit.shape(spec), kit.material(name), kit.bow_loops(...); for the look and the triangles,
                       kit.rebake(ctx, parts, ...), kit.texel_density(ctx, objs), kit.paint_faces(...),
                       kit.refine(ctx, part, ...), kit.seen_faces(ctx, part, ...) and kit.decimate(ctx, part,
                       ...), whose own descriptions say how to call them); ctx has spec, slug, parts, anchors,
                       point(), snap(), problems. Don't import gearling_kit in a module.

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

KIT_VERSION = 2      # 2 (2026-11-02): no build date in the files; each material single-sided unless a part needs two
                     # sides; the rebake, refine, seen_faces and decimate helpers; --cull-check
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


# ================================================================================ fresh unwraps and bakes
REBAKE_ROLES = ("basecolor", "metallic-roughness", "normal")


def _game_cm(ctx):
    """Game centimetres per Blender unit right now: the parts are in design metres until the build scales them
    to the game (after the after_parts hook), and in game metres after."""
    return 100.0 * (1.0 if getattr(ctx, "scaled", False) else GAME_SCALE)


def _uv_and_area(obj, game_cm, layer=None):
    """A part's UV area (in UV units, over its faces' triangles) and its surface in game cm2, from one UV
    layer (default the active one)."""
    me = obj.data
    uvl = (me.uv_layers.get(layer) if layer else me.uv_layers.active)
    if uvl is None:
        return 0.0, 0.0
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    lt = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", lt)
    vt = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", vt)
    uv = np.empty(len(me.loops) * 2)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)[lt].reshape(-1, 3, 2)
    co = mesh_np(obj)[vt].reshape(-1, 3, 3) * game_cm
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    a_uv = 0.5 * np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0])     # numpy's cross of 2-D vectors is deprecated
    a_3d = 0.5 * np.linalg.norm(np.cross(co[:, 1] - co[:, 0], co[:, 2] - co[:, 0]), axis=1)
    return float(a_uv.sum()), float(a_3d.sum())


def texel_density(ctx, objs, px=None):
    """Texture pixels per game centimetre over these parts (each part's UV area against its surface, at its
    base-colour texture's size, or px), as one number for the lot."""
    uv_px2 = cm2 = 0.0
    for o in objs:
        size = px or (part_images(o).get("basecolor").size[0] if part_images(o).get("basecolor") else None)
        if not size:
            continue
        a_uv, a_3d = _uv_and_area(o, _game_cm(ctx))
        uv_px2 += a_uv * size * size
        cm2 += a_3d
    return math.sqrt(uv_px2 / cm2) if cm2 > 0 else 0.0


def _tripo_full_images(ctx):
    """Tripo's own maps at full size (the build keeps them at max_texture px), loaded from the low model's file
    without writing anything to disk: {role: image}."""
    js, binc = read_glb(resolve_path(ctx.spec["source"]["low"]))
    out = {}
    for m in js.get("materials", []):
        pbr = m.get("pbrMetallicRoughness", {})
        for role, ref in (("basecolor", pbr.get("baseColorTexture")), ("metallic-roughness",
                          pbr.get("metallicRoughnessTexture")), ("normal", m.get("normalTexture"))):
            if ref is None or role in out:
                continue
            im = js["images"][js["textures"][ref["index"]]["source"]]
            bv = js["bufferViews"][im["bufferView"]]
            data = bytes(binc[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
            img = bpy.data.images.new(f"kit-full-{role}", 8, 8)
            img.pack(data=data, data_len=len(data))
            img.source = "FILE"
            img.colorspace_settings.name = "sRGB" if role == "basecolor" else "Non-Color"
            out[role] = img
    return out


def _input_source(nt, socket):
    """What feeds a node input: (from_socket, None) when linked, else (None, its value)."""
    if socket.is_linked:
        return socket.links[0].from_socket, None
    v = socket.default_value
    return None, (tuple(v) if hasattr(v, "__len__") else v)


def _bake_copy(mat, old_uv, full):
    """A copy of a material for baking: every texture read through the old UV layer (and, with full, Tripo's
    full-size maps in place of the build's), and a spare image node to bake into."""
    m = mat.copy()
    m.name = "kit-bake-" + mat.name
    nt = m.node_tree
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = old_uv
    for n in list(nt.nodes):
        if n.type == "TEX_IMAGE":
            if full and n.image is not None:
                role = _tex_role(n.image, [mat])
                if role in full:
                    n.image = full[role]
            vec = n.inputs["Vector"]
            if not vec.is_linked:
                nt.links.new(uvn.outputs["UV"], vec)
            else:
                src = vec.links[0].from_node
                if src.type == "UVMAP" and not src.uv_map:
                    src.uv_map = old_uv
                elif src.type == "MAPPING" and not src.inputs["Vector"].is_linked:
                    nt.links.new(uvn.outputs["UV"], src.inputs["Vector"])
        elif n.type == "NORMAL_MAP":
            n.uv_map = old_uv
    target = nt.nodes.new("ShaderNodeTexImage")
    target.name = "kit-bake-target"
    nt.nodes.active = target
    return m


def _bake_surface(m, role):
    """Point a bake copy's output at what one map holds: base colour or metal-roughness as emission (EMIT
    bakes exactly what feeds the BSDF), or the BSDF itself for the normal."""
    nt = m.node_tree
    outs = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"]
    out = next((n for n in outs if n.is_active_output), outs[0])
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if m.get("kit_bsdf_link") is None and out.inputs["Surface"].is_linked:
        m["kit_bsdf_link"] = out.inputs["Surface"].links[0].from_node.name
    for lk in list(out.inputs["Surface"].links):
        nt.links.remove(lk)
    if role == "normal":
        src = nt.nodes.get(m.get("kit_bsdf_link", "")) or bsdf
        if src is not None:
            nt.links.new(src.outputs[0], out.inputs["Surface"])
        return
    em = nt.nodes.get("kit-bake-emit") or nt.nodes.new("ShaderNodeEmission")
    em.name = "kit-bake-emit"
    em.inputs["Strength"].default_value = 1.0
    for lk in list(em.inputs["Color"].links):
        nt.links.remove(lk)
    if role == "basecolor":
        s, v = _input_source(nt, bsdf.inputs["Base Color"]) if bsdf else (None, (0.8, 0.8, 0.8, 1.0))
        if s is not None:
            nt.links.new(s, em.inputs["Color"])
        else:
            em.inputs["Color"].default_value = v
    else:
        comb = nt.nodes.get("kit-bake-mr") or nt.nodes.new("ShaderNodeCombineColor")
        comb.name = "kit-bake-mr"
        comb.mode = "RGB"
        sep = None
        if bsdf is not None and bsdf.inputs["Roughness"].is_linked:
            fr = bsdf.inputs["Roughness"].links[0].from_node
            sep = fr if fr.type == "SEPARATE_COLOR" else None
        if sep is not None:      # keep the map's red channel (unused by glTF's metal-roughness) as it was
            nt.links.new(sep.outputs["Red"], comb.inputs["Red"])
        else:
            comb.inputs["Red"].default_value = 1.0
        for ch, name in (("Green", "Roughness"), ("Blue", "Metallic")):
            s, v = _input_source(nt, bsdf.inputs[name]) if bsdf else (None, 0.5 if name == "Roughness" else 0.0)
            if s is not None:
                nt.links.new(s, comb.inputs[ch])
            else:
                comb.inputs[ch].default_value = float(v)
        nt.links.new(comb.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])


def _linear_to_srgb(a):
    a = np.clip(a, 0.0, 1.0)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1.0 / 2.4) - 0.055)


def rebake(ctx, parts, px_per_cm=None, match=None, source="current", name=None, angle_deg=66.0, margin_px=4,
           supersample=2, size=None):
    """Give parts a fresh, even UV layout of their own and bake their look into it, so a thin or stretched spot
    gets as many texture pixels per centimetre as the rest.

    parts        part names (or objects) that share the new texture set
    px_per_cm    the density to reach, in pixels per game centimetre; or
    match        a part whose density to reach (its base colour texture's pixels per game cm), e.g. "body";
                 with neither, the parts' own present density
    source       "current": bake what the parts look like now, from the build's textures (module paint
                 included); "tripo": read Tripo's full-size maps (the build keeps them at max_texture px)
                 through the same UVs, for parts still painted as Tripo made them (paint a module put on
                 them is not in those maps)
    name         the new texture set's name (default the first part's name before any dot): material
                 <slug>-<name>, images <slug>-<name>-basecolor / -metallic-roughness / -normal
    angle_deg    Smart UV Project's angle limit: faces bending more than this from their neighbours start a
                 new island
    margin_px    the space left between islands, in pixels of the final texture; the bake also spreads each
                 island's colour this far past its edge, so filtering and the first mipmaps don't pick up the
                 empty space
    supersample  bake at this many times the size, then shrink (smooth edges, no shimmer)
    size         the texture's side in px; default the smallest power of two from 64 to max_texture that
                 reaches the density to within 2% (capped at max_texture, with a warning)

    The maps are the ones the parts' materials use (base colour; metal-roughness and normal where present),
    baked with Cycles: base colour and metal-roughness exactly as they feed the BSDF, the normal in the new
    layout's own tangent space. Each part then has one material (a copy of its old one with the new maps) and
    one UV layer. A module can call it from any hook (kit.rebake(ctx, [...])), and paint the new maps
    afterwards with paint_faces; a spec can list it under "rebake", which runs after before_export. Returns
    {"parts", "side", "px_per_cm", "target_px_per_cm", "material", "images"}."""
    objs = [ctx.parts[p] if isinstance(p, str) else p for p in parts]
    if not objs or any(o is None or o.type != "MESH" for o in objs):
        raise SpecError(f"rebake: {parts} must all be mesh parts")
    if source not in ("current", "tripo"):
        raise SpecError("rebake: source is 'current' or 'tripo'")
    limit = int(ctx.spec["source"].get("max_texture", TEXTURE_PX))
    gcm = _game_cm(ctx)
    name = name or objs[0].name.split(".")[0]
    if match is not None:
        ref = ctx.parts.get(match) if isinstance(match, str) else match
        if ref is None:
            raise SpecError(f"rebake: no part '{match}' to match")
        target = texel_density(ctx, [ref])
    elif px_per_cm is not None:
        target = float(px_per_cm)
    else:
        target = texel_density(ctx, objs)
    if not target > 0:
        raise SpecError(f"rebake {name}: no density to reach (give px_per_cm)")
    before = texel_density(ctx, objs)
    old_uv = {}
    mats = {}
    for o in objs:
        if o.data.users > 1:
            o.data = o.data.copy()
        me = o.data
        if me.uv_layers.active is None:
            me.uv_layers.new(name="UVMap")
        old_uv[o] = me.uv_layers.active.name
        mats[o] = [m for m in me.materials]
        new = me.uv_layers.new(name="kit-rebake")
        me.uv_layers.active = new
    # a fresh layout: islands where the surface bends, every island at the same scale, packed
    prev_active = bpy.context.view_layer.objects.active
    if bpy.context.object is not None and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    def unwrap(margin):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle_deg), island_margin=0.0, area_weight=0.0,
                                 correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=margin)
        bpy.ops.object.mode_set(mode="OBJECT")
        a_uv = a_3d = 0.0
        for o in objs:
            u, s = _uv_and_area(o, gcm, "kit-rebake")
            a_uv += u
            a_3d += s
        return math.sqrt(a_uv / a_3d) if a_3d > 0 else 0.0     # density per pixel of side
    # the smallest side that reaches the density (within 2%) with margin_px between islands (the margins take a
    # bigger share of a small texture, so each size is packed and measured)
    for side in ([int(size)] if size else [s for s in (64, 128, 256, 512, 1024, 2048, 4096) if s <= limit]):
        per_px = unwrap(float(margin_px) / side)
        if side * per_px >= target * 0.98:
            break
    got = side * per_px
    if got < target * 0.98:
        ctx.problems.warn(f"rebake {name}: {got:.1f} px per game cm at {side} px, short of {target:.1f} "
                          f"(max_texture {limit})")
    # bake each map through copies of the old materials
    full = _tripo_full_images(ctx) if source == "tripo" else {}
    roles = [r for r in REBAKE_ROLES if any(r in part_images(o) for o in objs)] or ["basecolor"]
    copies = {}
    for o in objs:
        copies[o] = []
        for i, m in enumerate(mats[o]):
            c = _bake_copy(m, old_uv[o], full) if m is not None else None
            copies[o].append(c)
            o.data.materials[i] = c
    sc = bpy.context.scene
    engine = sc.render.engine
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    sc.cycles.use_denoising = False
    sc.cycles.seed = 0
    sc.cycles.use_animated_seed = False
    bk = sc.render.bake
    bk.margin = int(margin_px * supersample)
    bk.margin_type = "ADJACENT_FACES"
    bk.use_clear = True
    bk.target = "IMAGE_TEXTURES"
    bk.use_selected_to_active = False
    ss = int(supersample)
    final = {}
    for role in roles:
        work = bpy.data.images.new(f"kit-bake-{role}", side * ss, side * ss, alpha=False, float_buffer=True)
        work.colorspace_settings.name = "Linear Rec.709" if role == "basecolor" else "Non-Color"
        for o in objs:
            for c in copies[o]:
                if c is None:
                    continue
                c.node_tree.nodes["kit-bake-target"].image = work
                c.node_tree.nodes.active = c.node_tree.nodes["kit-bake-target"]
                _bake_surface(c, role)
        if role == "normal":
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", normal_r="POS_X", normal_g="POS_Y",
                                normal_b="POS_Z")
        else:
            bpy.ops.object.bake(type="EMIT")
        a = image_array(work)[..., :3].astype(np.float64)
        a = a.reshape(side, ss, side, ss, 3).mean(axis=(1, 3))
        if role == "basecolor":
            a = _linear_to_srgb(a)
        img = bpy.data.images.new(f"{ctx.slug}-{name}-{role}", side, side, alpha=False)
        img.colorspace_settings.name = "sRGB" if role == "basecolor" else "Non-Color"
        px = np.ones((side, side, 4), dtype=np.float32)
        px[..., :3] = np.clip(a, 0.0, 1.0)
        img.pixels.foreach_set(px.ravel())
        img.update()
        _repack_png(img)
        final[role] = img
        bpy.data.images.remove(work)
    sc.render.engine = engine
    # the new material: the first old one's settings, the new maps, read through the only UV layer left
    base = next((m for o in objs for m in mats[o] if m is not None), None)
    nm = (base.copy() if base is not None else bpy.data.materials.new("kit-rebake"))
    nm.name = f"{ctx.slug}-{name}"
    nt = nm.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    for n in list(nt.nodes):
        if n.type in ("TEX_IMAGE", "SEPARATE_COLOR", "NORMAL_MAP", "UVMAP", "MAPPING"):
            nt.nodes.remove(n)
    if bsdf is not None:
        if "basecolor" in final:
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = final["basecolor"]
            nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
        if "metallic-roughness" in final:
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = final["metallic-roughness"]
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(t.outputs["Color"], sep.inputs["Color"])
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
            nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        if "normal" in final:
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = final["normal"]
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.space = "TANGENT"
            nt.links.new(t.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    for o in objs:
        me = o.data
        for c in copies[o]:
            if c is not None:
                bpy.data.materials.remove(c)
        me.materials.clear()
        me.materials.append(nm)
        me.polygons.foreach_set("material_index", np.zeros(len(me.polygons), dtype=np.int32))
        me.uv_layers.remove(me.uv_layers[old_uv[o]])
        me.uv_layers["kit-rebake"].name = old_uv[o]
        me.uv_layers.active = me.uv_layers[old_uv[o]]
        me.uv_layers[old_uv[o]].active_render = True
        me.update()
    for img in full.values():
        bpy.data.images.remove(img)
    for o in objs:
        o.select_set(False)
    bpy.context.view_layer.objects.active = prev_active
    info = {"parts": [o.name for o in objs], "side": side, "px_per_cm": round(got, 2),
            "before_px_per_cm": round(before, 2), "target_px_per_cm": round(target, 2), "material": nm.name,
            "images": [i.name for i in final.values()], "source": source}
    ctx.meta.setdefault("rebaked", []).append(info)
    log(f"rebake {name}: {info['parts']} from {before:.1f} to {got:.1f} px per game cm (target {target:.1f}), "
        f"{side} px {', '.join(final)} ({source}), material {nm.name}")
    return info


# ============================================================================== triangles where they show
# A smooth surface shows its triangles where neighbouring faces bend sharply: on the outline, as corners. The
# build log gives each part's triangles and its bend (the angle between neighbouring faces across its smooth
# edges: p50, p95, max and the share over 15 degrees), and --cull-check gives the share of each part's
# triangles that any pose and view shows. refine() adds triangles where the bend is high; seen_faces() finds
# the faces no camera can see; decimate() takes triangles away, from a whole part or from the faces given.
# refine() and decimate() keep UVs, hard edges and the shading (decimate's keep_seams=False lets seams go,
# for faces no camera sees).
def seen_faces(ctx, part, objs=None, views=None, points=4):
    """Which faces of a part a camera could see as the parts stand now: True where, from one of the views (the
    culling check's by default: every 30 degrees around, at elevations -35 to 85, as (azimuth, elevation) in
    degrees about the root, which the build keeps unturned), a line from the face to the camera gets past
    every mesh in objs. objs is the part alone by default: a part moves as one piece in every
    clip, so what its own shape hides (the inside of its own sockets and wells) stays hidden in every pose. Add
    other parts only if no clip moves them away from this one. points: places tried on each face (its centre,
    then points towards its corners). Use it as decimate(ctx, part, faces=~seen, keep_seams=False,
    keep_bend_deg=180), or refine(ctx, part, faces=seen)."""
    o = ctx.parts[part] if isinstance(part, str) else part
    blockers = list(objs) if objs is not None else [o]
    if o not in blockers:
        blockers.append(o)
    tree, _ = bvh_of(blockers)
    me = o.data
    mw = o.matrix_world
    nm = mw.inverted().transposed().to_3x3()
    dirs = [view_dir(az, el) for az, el in (views or [(az, el) for el in CULL_EL for az in CULL_AZ])]
    eps = 1e-5
    out = np.zeros(len(me.polygons), dtype=bool)
    for p in me.polygons:
        n = (nm @ p.normal).normalized()
        c = mw @ p.center
        corners = [mw @ me.vertices[i].co for i in p.vertices]
        tries = [c] + [c + (corners[k * len(corners) // max(points - 1, 1)] - c) * 0.6
                       for k in range(min(points - 1, len(corners)))]
        for d in dirs:
            side = 1.0 if n.dot(d) >= 0 else -1.0
            if any(tree.ray_cast(q + n * (eps * side), d)[0] is None for q in tries):
                out[p.index] = True
                break
    return out


def _corner_normals(me):
    n = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", n)
    return n.reshape(-1, 3)


def _loop_faces(me):
    start = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", start)
    total = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", total)
    lf = np.zeros(len(me.loops), dtype=np.int64)
    for i, (s, t) in enumerate(zip(start.tolist(), total.tolist())):
        lf[s:s + t] = i
    return lf


def refine(ctx, part, bend_deg=12.0, rounds=2, faces=None, min_edge_cm=0.3, shape=0.75):
    """Add triangles where a part's smooth surface bends sharply, so its outline reads round: every smooth edge
    (the same normals on both sides; hard edges stay as they are) whose faces bend more than bend_deg is split
    at a point lifted onto the curve its two ends' normals describe (Phong tessellation, shape 0..1: 0 the
    straight midpoint, 1 fully on the curve), splitting the faces beside it; repeated up to rounds times while
    edges still bend that much. faces: a bool per face (or a list of face indices) to work in; min_edge_cm: no
    new edge shorter than this (game cm). UVs follow; the new points take the mean of their ends' normals and
    every old corner keeps its own. A point whose lift would fold a triangle over (so culling would drop it)
    stays on the straight midpoint. Returns {"part", "triangles": [before, after], "split": edges split,
    "straight": points left on the midpoint}."""
    o = ctx.parts[part] if isinstance(part, str) else part
    me = o.data
    gcm = _game_cm(ctx)
    tri0 = sum(len(p.vertices) - 2 for p in me.polygons)
    allow = None
    if faces is not None:
        allow = np.zeros(len(me.polygons), dtype=bool)
        f = np.asarray(faces)
        allow[f if f.dtype != bool else np.nonzero(f)[0]] = True
    split = flat = 0
    for _ in range(int(rounds)):
        cn = _corner_normals(me)
        lf = _loop_faces(me)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        corner = {(int(f), int(v)): cn[i] for i, (f, v) in enumerate(zip(lf.tolist(), lv.tolist()))}
        # how well each face's winding already agrees with its corner normals (Tripo meshes have a few folds)
        pn = np.empty(len(me.polygons) * 3)
        me.polygons.foreach_get("normal", pn)
        sh = np.zeros((len(me.polygons), 3))
        np.add.at(sh, lf, cn)
        sh /= np.maximum(np.linalg.norm(sh, axis=1, keepdims=True), 1e-12)
        agree0 = (pn.reshape(-1, 3) * sh).sum(1)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        orig = bm.faces.layers.int.new("kit_of")
        for f in bm.faces:
            f[orig] = f.index
        mats = o.matrix_world.to_3x3()

        def smooth_edge(e):
            if len(e.link_faces) != 2:
                return False
            f0, f1 = e.link_faces
            if allow is not None and not (allow[f0.index] and allow[f1.index]):
                return False
            a, b = e.verts
            return (corner[(f0.index, a.index)] @ corner[(f1.index, a.index)] >= 0.9998 and
                    corner[(f0.index, b.index)] @ corner[(f1.index, b.index)] >= 0.9998)   # else a hard edge
        # the faces beside every smooth edge that bends too much get all their smooth edges split (each of
        # them becomes four), so the bend spreads evenly instead of moving to the new edges
        hot = set()
        for e in bm.edges:
            if smooth_edge(e) and math.degrees(e.calc_face_angle(0.0)) > bend_deg:
                hot.update(f.index for f in e.link_faces)
        cands, new_at = [], {}
        for e in bm.edges:
            if not any(f.index in hot for f in e.link_faces) or not smooth_edge(e):
                continue
            a, b = e.verts
            if (mats @ (b.co - a.co)).length * gcm < 2.0 * min_edge_cm:
                continue
            f0 = e.link_faces[0]
            na0, nb0 = corner[(f0.index, a.index)], corner[(f0.index, b.index)]
            pa, pb = np.array(a.co), np.array(b.co)
            m = (pa + pb) / 2
            qa = m - ((m - pa) @ na0) * na0
            qb = m - ((m - pb) @ nb0) * nb0
            pos = (1 - shape) * m + shape * (qa + qb) / 2
            nrm = na0 + nb0
            nrm = nrm / max(np.linalg.norm(nrm), 1e-12)
            cands.append(e)
            new_at[frozenset((a.index, b.index))] = (pos, nrm, m)
        if not cands:
            bm.free()
            break
        # a point is lifted only where both faces beside it have every edge split: a face split on some edges
        # only would kink inside (its pieces no longer in one plane), which reads as a crease
        cset = set(cands)
        whole = {f for e in cands for f in e.link_faces if all(x in cset for x in f.edges)}
        n_old = len(bm.verts)
        vnorm, mid = {}, {}
        touched = set()
        for e in cands:
            key = frozenset((e.verts[0].index, e.verts[1].index))
            lift = all(f in whole for f in e.link_faces)
            touched.update(e.link_faces)
            _, v = bmesh.utils.edge_split(e, e.verts[0], 0.5)      # UVs and the like follow in both faces
            v.co = Vector(new_at[key][0] if lift else new_at[key][2])
            v.index = n_old + len(vnorm)
            vnorm[v.index] = new_at[key][1]
            if lift:
                mid[v.index] = (v, Vector(new_at[key][2]))
        # back to triangles: never cut a lone new point off its old edge (that leaves a sliver along it);
        # prefer cuts between new points, then the shortest
        stack = [f for f in bm.faces if f in touched and len(f.verts) > 3]
        while stack:
            f = stack.pop()
            vs = [lp.vert for lp in f.loops]
            n = len(vs)
            if n <= 3:
                continue
            new = [v.index >= n_old for v in vs]
            best = None
            for i in range(n):
                for j in range(i + 2, n):
                    if i == 0 and j == n - 1:
                        continue
                    if (j - i == 2 and new[i + 1]) or (n - (j - i) == 2 and new[(j + 1) % n]):
                        continue
                    score = (new[i] + new[j], -(vs[i].co - vs[j].co).length)
                    if best is None or score > best[0]:
                        best = (score, vs[i], vs[j])
            if best is None:
                bmesh.ops.triangulate(bm, faces=[f], quad_method="FIXED", ngon_method="EAR_CLIP")
                continue
            g, _ = bmesh.utils.face_split(f, best[1], best[2])
            stack += [f, g]
        # a lifted point must not fold a triangle over (its winding against its normals, so culling would drop
        # it): such points go back to the straight midpoint, which keeps their faces in the old face's plane
        for _ in range(8):
            back = set()
            for f in bm.faces:
                if not any(v.index >= n_old for v in f.verts):
                    continue
                s = Vector((0.0, 0.0, 0.0))
                for v in f.verts:
                    n = vnorm.get(v.index) if v.index >= n_old else corner.get((f[orig], v.index))
                    if n is not None:
                        s += Vector(n)
                f.normal_update()
                d = f.normal.dot(s.normalized()) if s.length > 1e-12 else 1.0
                if d < 0.2 and d < agree0[f[orig]] - 0.05:
                    back.update(v.index for v in f.verts if v.index in mid)
            if not back:
                break
            for i in back:
                v, m = mid.pop(i)
                v.co = m
                flat += 1
        bm.to_mesh(me)
        bm.free()
        of = np.empty(len(me.polygons), dtype=np.int64)
        me.attributes["kit_of"].data.foreach_get("value", of)
        lf = _loop_faces(me)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        normals = []
        for f, v in zip(lf.tolist(), lv.tolist()):
            n = vnorm.get(v) if v >= n_old else corner.get((int(of[f]), v))
            normals.append(tuple(n) if n is not None else (0.0, 0.0, 0.0))
        me.attributes.remove(me.attributes["kit_of"])
        me.normals_split_custom_set(normals)
        me.update()
        split += len(cands)
    tri1 = sum(len(p.vertices) - 2 for p in me.polygons)
    log(f"refine {o.name}: split {split} edges bending over {bend_deg} deg ({flat} left straight so no triangle "
        f"folds), {tri0} -> {tri1} triangles")
    return {"part": o.name, "triangles": [tri0, tri1], "split": split, "straight": flat}


def decimate(ctx, part, ratio=0.5, keep_bend_deg=35.0, faces=None, keep_seams=True):
    """Take triangles away from a part, or from some of its faces, where little shows (its underside, a part
    seen small or hidden behind another; --cull-check gives each part's seen share): Blender's collapse
    decimation down to about ratio of the triangles, with UV seams, open edges, hard edges and edges bending
    more than keep_bend_deg (its outline) kept in place, and the shading copied back from the part as it was.
    faces: a bool per face (or face indices); the other faces are kept as they are, and so is the edge between
    the two. keep_seams=False lets UV seams and hard edges inside the faces given move too: for faces nothing
    sees (seen_faces), whose UVs and shading don't show; with keep_bend_deg=180 their outline can go as well.
    A vertex held in place holds every edge it is on, so a part cut into many small UV islands (most Tripo
    parts) gives up few triangles while its seams are kept. Returns {"part", "triangles": [before, after]}."""
    o = ctx.parts[part] if isinstance(part, str) else part
    me = o.data
    tri0 = sum(len(p.vertices) - 2 for p in me.polygons)
    ref = o.copy()
    ref.data = me.copy()
    link(ref)
    ref.hide_render = True
    # weight 0 holds a vertex (Blender's decimator never collapses an edge with a weight-0 end), 1 lets it go
    keep = np.zeros(len(me.vertices), dtype=bool)
    bm = bmesh.new()
    bm.from_mesh(me)
    cn = _corner_normals(me)
    lf = _loop_faces(me)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    corner = {(int(f), int(v)): cn[i] for i, (f, v) in enumerate(zip(lf.tolist(), lv.tolist()))}
    uvl = bm.loops.layers.uv.active
    allow = None
    if faces is not None:
        allow = np.zeros(len(me.polygons), dtype=bool)
        f = np.asarray(faces)
        allow[f if f.dtype != bool else np.nonzero(f)[0]] = True
    for e in bm.edges:
        lfaces = e.link_faces
        hold = len(lfaces) != 2
        if not hold:
            f0, f1 = lfaces
            a, b = e.verts
            hold = math.degrees(e.calc_face_angle(0.0)) > keep_bend_deg
            if not hold and keep_seams:
                hold = (corner[(f0.index, a.index)] @ corner[(f1.index, a.index)] < 0.9998 or
                        corner[(f0.index, b.index)] @ corner[(f1.index, b.index)] < 0.9998)
            if not hold and keep_seams and uvl is not None:      # a UV seam: the faces' UVs differ along the edge
                for v in (a, b):
                    u0 = next(l[uvl].uv for l in f0.loops if l.vert == v)
                    u1 = next(l[uvl].uv for l in f1.loops if l.vert == v)
                    if (u0 - u1).length > 1e-6:
                        hold = True
            if not hold and allow is not None and not (allow[f0.index] and allow[f1.index]):
                hold = True
        if hold:
            keep[e.verts[0].index] = keep[e.verts[1].index] = True
    bm.free()
    vg = o.vertex_groups.new(name="kit-decimate")
    vg.add([int(i) for i in np.nonzero(~keep)[0]], 1.0, "REPLACE")
    vg.add([int(i) for i in np.nonzero(keep)[0]], 0.0, "REPLACE")
    mod = o.modifiers.new("kit-decimate", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = float(ratio)
    mod.use_collapse_triangulate = True
    mod.vertex_group = vg.name
    mod.vertex_group_factor = 1000.0
    dt = o.modifiers.new("kit-normals", "DATA_TRANSFER")
    dt.object = ref
    dt.use_loop_data = True
    dt.data_types_loops = {"CUSTOM_NORMAL"}
    dt.loop_mapping = "NEAREST_POLYNOR"      # the nearest corner on the face that turns the same way: hard edges stay
    dg = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data
    name = old.name
    o.data = new
    o.vertex_groups.clear()
    bpy.data.meshes.remove(old)
    new.name = name
    remove_object(ref)
    tri1 = sum(len(p.vertices) - 2 for p in o.data.polygons)
    log(f"decimate {o.name}: {tri0} -> {tri1} triangles (ratio {ratio}, " + ("all faces" if faces is None else
        f"{int(allow.sum())} faces") + f", outline over {keep_bend_deg} deg kept, seams and hard edges "
        + ("kept)" if keep_seams else "free inside those faces)"))
    return {"part": o.name, "triangles": [tri0, tri1]}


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
        self.scaled = False        # true once the parts are in game metres (after the after_parts hook)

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
    for keys, kind in (("keys_deg", "rotate"), ("keys_cm", "move"), ("keys_factor", "scale")):
        if keys in ch:      # keyed: straight lines between [seconds, value] keys (with "ease": true, an ease in
            #                 and out between each pair, value = v0 + (v1 - v0) x s^2 (3 - 2s)), the end values held
            if kind not in ch:
                raise SpecError(f"keys go with their kind (rotate keys_deg, move keys_cm, scale keys_factor): {ch}")
            return kind, ch[kind], _keys_at(ch[keys], u * seconds, bool(ch.get("ease")))
    cyc = float(ch.get("cycles", 1))
    ph = float(ch.get("phase", 0.0))
    wave = ch.get("wave", "sin")
    if wave == "jiggle":
        return _jiggle(ch, u, seconds, cyc, ph)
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


def _keys_at(keys, t, ease=False):
    if t <= keys[0][0]:
        return float(keys[0][1])
    if t >= keys[-1][0]:
        return float(keys[-1][1])
    lo, hi = 0, len(keys) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if keys[mid][0] <= t:
            lo = mid
        else:
            hi = mid
    (t0, v0), (t1, v1) = keys[lo], keys[hi]
    if t1 <= t0:
        return float(v1)
    s = (t - t0) / (t1 - t0)
    if ease:
        s = s * s * (3 - 2 * s)
    return float(v0) + (float(v1) - float(v0)) * s


def _jiggle(ch, u, seconds, cyc, ph):
    """A flip's settling wiggle, once per cycle from the cycle's start (shifted by phase): size x (1 - s)^2 x
    sin(2 pi wiggles s), s = the time since the cycle's start / settle_s, and still from settle_s on."""
    x = u * cyc + ph
    s = (x - math.floor(x)) * (seconds / cyc) / float(ch["settle_s"])
    w = (1.0 - s) ** 2 * math.sin(2 * math.pi * float(ch.get("wiggles", 2)) * s) if s < 1.0 else 0.0
    if "rotate" in ch:
        return "rotate", ch["rotate"], w * float(ch.get("deg", 0.0)) + float(ch.get("offset_deg", 0.0))
    if "move" in ch:
        return "move", ch["move"], w * float(ch.get("cm", 0.0)) + float(ch.get("offset_cm", 0.0))
    return "scale", ch["scale"], 1.0 + w * float(ch.get("amount", 0.0))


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
        extra = user.get("perch") or {}
        ends = {}
        for ch in extra.get("channels") or []:
            # extra channels on the way into the perch (a paw lifted while it swings to its perch place): together
            # they are back at rest by the clip's end, so the clip still ends exactly in the perch pose
            kind, axis, val = channel_value(ch, 1.0, PERCH_SECONDS)
            k = (ch["node"], kind, axis)
            ends[k] = ends.get(k, 1.0 if kind == "scale" else 0.0)
            ends[k] = ends[k] * val if kind == "scale" else ends[k] + val
            chans.append(ch)
        for (node, kind, axis), val in ends.items():
            if abs(val - (1.0 if kind == "scale" else 0.0)) > 1e-6:
                raise SpecError(f"clips.perch: {node}'s extra {kind} {axis} is not back at rest at the clip's end "
                                f"({val:g}): extra perch channels must end where they started, so the clip ends in "
                                f"the perch pose")
        if extra.get("note"):
            note += "; " + extra["note"]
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
    poser = None
    for cname, c in list(clips.items()):
        if c.get("recipe"):
            poser = poser or Poser(objs)
            c = clips[cname] = run_recipe(ctx, poser, cname, c)
    for cname, c in clips.items():
        seconds = float(c.get("seconds", 1.0))
        nf = max(2, int(round(seconds * clip_fps(c))))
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
        for k in CLIP_EXTRAS:      # what a recipe (or the spec) says about the clip besides its channels
            if k in c:
                out_meta[cname][k] = c[k]
        if clip_fps(c) != FPS:
            out_meta[cname]["sample_fps"] = clip_fps(c)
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
    if "keys_cm" in m:
        m["keys_m"] = [[t, round(v * CM * GAME_SCALE, 7)] for t, v in m.pop("keys_cm")]
    return m


def clip_fps(c):
    """How often a clip is sampled into the file: the kit's FPS, or the clip's own sample_fps (recipe clips
    with quick contacts are sampled more often, so the file's straight lines between samples stay planted)."""
    return int(c.get("sample_fps", FPS))


# ============================================================================================ recipe clips
# A spec clip with "recipe" is made here, for motion the waves can't say: a part that touches the floor and has
# to stay put while the root travels (feet, rockers, a spring's pad, a round bottom), hops and falls. The recipe
# poses the built parts the way make_clips does and finds the turns and moves that keep every contact planted
# (the point that touches stays where it touched, and the part's lowest point stays on the floor) while the
# root moves as the clip's root_motion says. It writes them as keyed channels: {"node", "rotate": axis,
# "keys_deg": [[s, deg], ...]} ("move": axis with "keys_cm" in a spec and "keys_m" in the file; "scale": axis
# with "keys_factor"), straight lines between keys and the end values held outside them; the spec's own
# channels follow them unchanged. A clip never moves the root node: the root's travel, rise and fall are the
# clip's root_motion, which code applies to the root (forward = the root's +Z, up = +Y).
CLIP_EXTRAS = ("loop", "speed_m_per_s", "rate_cycles_per_s", "root_motion", "contacts", "hops", "events",
               "made_for_m", "fit")
G_ACC = 9.81                  # m/s^2, for every hop and fall
GAIT_DT = 1.0 / 960           # the recipes' working step, s
RECIPE_FPS = 120              # how often a recipe clip is sampled into the file
THIN = {"rotate": 0.01, "move": 0.0025, "scale": 0.0001, "root": 0.0001}   # a key line's largest error: degrees,
#                               design cm (0.02 mm), scale factor, root metres
MIN_SPAN = {"rotate": 6.0, "move": 0.5, "scale": 0.05}    # see _fill


class Poser:
    """The built parts' forward kinematics, posed the way make_clips poses them (each node's channels in list
    order), with points in glTF axes (x left, y up, z forward), metres."""

    def __init__(self, objs):
        self.objs = objs
        self.rest, self.mpi, self.parent = {}, {}, {}
        for n, o in objs.items():
            self.rest[n] = (o.location.copy(), o.rotation_quaternion.copy(), o.scale.copy())
            self.mpi[n] = o.matrix_parent_inverse.copy()
            p = o.parent
            self.parent[n] = p.name if p is not None and p.name in objs else None
        tops = [o for n, o in objs.items() if self.parent[n] is None and o.parent is not None]
        self.top = tops[0].parent.matrix_world.copy() if tops else Matrix.Identity(4)
        self.order = []
        seen = set()

        def visit(n):
            if n in seen:
                return
            if self.parent[n]:
                visit(self.parent[n])
            seen.add(n)
            self.order.append(n)
        for n in sorted(objs):
            visit(n)
        self.verts = {}
        for n, o in objs.items():
            if o.type == "MESH" and len(o.data.vertices) and not n.endswith(".collision"):
                co = np.empty(len(o.data.vertices) * 3, dtype=np.float64)
                o.data.vertices.foreach_get("co", co)
                self.verts[n] = co.reshape(-1, 3)

    def world(self, chans):
        W = {}
        for n in self.order:
            loc, rot, sc = (v.copy() for v in self.rest[n])
            for kind, axis, val in chans.get(n, ()):
                if kind == "rotate":
                    rot = rot @ Quaternion(ROT_AXIS[axis], math.radians(val))
                elif kind == "move":
                    loc = loc + ROT_AXIS[axis] * (val * CM * GAME_SCALE)
                else:
                    sc[SCALE_INDEX[axis]] *= val
            p = self.parent[n]
            W[n] = (W[p] if p else self.top) @ self.mpi[n] @ Matrix.LocRotScale(loc, rot, sc)
        return W

    def points(self, W, n, lift=(0.0, 0.0), v=None):
        """node n's vertices (or the local points v) in glTF axes, the root raised lift[0] and moved lift[1]
        forward."""
        M = W[n]
        v = self.verts[n] if v is None else v
        x = M[0][0] * v[:, 0] + M[0][1] * v[:, 1] + M[0][2] * v[:, 2] + M[0][3]
        y = M[1][0] * v[:, 0] + M[1][1] * v[:, 1] + M[1][2] * v[:, 2] + M[1][3]
        z = M[2][0] * v[:, 0] + M[2][1] * v[:, 1] + M[2][2] * v[:, 2] + M[2][3]
        return np.stack([x, z + lift[0], -y + lift[1]], axis=1)

    def lowest(self, W, names, lift=(0.0, 0.0)):
        return min((float(self.points(W, n, lift)[:, 1].min()), n) for n in names if n in self.verts)


def _solve_small(J, r):
    """J d = -r for up to three unknowns, by Gaussian elimination with pivoting (the same steps every run)."""
    n = len(r)
    A = [[float(J[i][j]) for j in range(n)] + [-float(r[i])] for i in range(n)]
    for c in range(n):
        p = max(range(c, n), key=lambda i: abs(A[i][c]))
        if abs(A[p][c]) < 1e-15:
            raise SpecError("a recipe's contact can't be solved: a solved channel doesn't move the contact")
        A[c], A[p] = A[p], A[c]
        for i in range(c + 1, n):
            f = A[i][c] / A[c][c]
            for j in range(c, n + 1):
                A[i][j] -= f * A[c][j]
    d = [0.0] * n
    for i in range(n - 1, -1, -1):
        d[i] = (A[i][n] - sum(A[i][j] * d[j] for j in range(i + 1, n))) / A[i][i]
    return d


def _thin(samples, tol):
    """The fewest [t, v] keys whose straight lines stay within tol of the samples (both ends kept)."""
    n = len(samples)
    if n <= 2:
        return [list(s) for s in samples]
    keep = [0]
    i = 0
    while i < n - 1:
        best = i + 1
        k = i + 2
        while k < n:
            t0, v0 = samples[i]
            t1, v1 = samples[k]
            if any(abs(v0 + (v1 - v0) * (samples[m][0] - t0) / (t1 - t0) - samples[m][1]) > tol
                   for m in range(i + 1, k)):
                break
            best = k
            k += 1
        keep.append(best)
        i = best
    return [[samples[k][0], samples[k][1]] for k in keep]


def _hermite(t, t0, p0, m0, t1, p1, m1):
    h = t1 - t0
    s = (t - t0) / h
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1


class Dof:
    """A channel a recipe solves or fills: one or more nodes (a pair of legs) moved alike. With "follow": dof and
    "factor": f it is never solved or filled itself: it is f x that dof (a ball foot turned back by its leg's
    angle stays level)."""

    def __init__(self, name, d):
        self.name = name
        self.nodes = list(d.get("nodes") or [d["node"]])
        self.kind = next(k for k in ("rotate", "move", "scale") if k in d)
        self.axis = d[self.kind]
        self.eps = {"rotate": 0.01, "move": 0.002, "scale": 0.0005}[self.kind]
        self.rest = 1.0 if self.kind == "scale" else 0.0
        self.follow = d.get("follow")
        self.factor = float(d.get("factor", 1.0))


class Track:
    """A dof's values: the stretches a contact solved or a recipe set, and smooth fills between them."""

    def __init__(self, dof):
        self.dof = dof
        self.segs = []          # [[(t, v), ...], ...]
        self.swing = False      # an advance dof: a limb that swings between its contacts (_swing); "lift": it
        #                         leaves each contact at its contact's speed but comes into the next one at rest
        self.over = SWING_OVERSHOOT
        self.match = SWING_MATCH_S

    def add(self, samples):
        if len(samples) >= 2:
            self.segs.append(list(samples))
        elif samples:
            t, v = samples[0]
            self.segs.append([(t, v), (t + 1e-6, v)])


def _slope(seg, end):
    (ta, va), (tb, vb) = (seg[-2], seg[-1]) if end else (seg[0], seg[1])
    return (vb - va) / (tb - ta) if tb > ta else 0.0


def _fill(track, t, T, cyclic, clamp=1.0):
    """A dof at time t: inside a stretch, straight lines between its samples; between stretches, a cubic that
    leaves and meets them at their own speed, each speed held to at most clamp x (the change, or MIN_SPAN if
    larger) / the gap, so a quick kick slows into the swing instead of flying past."""
    segs = sorted(track.segs, key=lambda s: s[0][0])
    if not segs:
        return track.dof.rest
    for s in segs:
        if s[0][0] - 1e-12 <= t <= s[-1][0] + 1e-12:
            return _keys_at(s, t)
    prev = nxt = None
    shift_p = shift_n = 0.0
    for s in segs:
        if s[-1][0] < t:
            prev = s
        if s[0][0] > t and nxt is None:
            nxt = s
    if cyclic:
        if prev is None:
            prev, shift_p = segs[-1], -T
        if nxt is None:
            nxt, shift_n = segs[0], T
    if prev is None:
        return nxt[0][1]
    if nxt is None:
        return prev[-1][1]
    t0, p0 = prev[-1][0] + shift_p, prev[-1][1]
    t1, p1 = nxt[0][0] + shift_n, nxt[0][1]
    if t1 - t0 < 1e-9:
        return p1
    if track.swing:
        r0 = 0.0 if track.swing == "lift" else _slope(nxt, False)
        return _swing(t, t0, p0, _slope(prev, True), t1, p1, r0, over=track.over, match=track.match)
    cap = clamp * max(abs(p1 - p0), MIN_SPAN[track.dof.kind]) / (t1 - t0)
    m0 = max(-cap, min(cap, _slope(prev, True)))
    m1 = max(-cap, min(cap, _slope(nxt, False)))
    return _hermite(t, t0, p0, m0, t1, p1, m1)


SWING_OVERSHOOT = (8.0, 8.0)     # degrees a limb carries on past its lift-off angle, and swings back from into its
#                                  touch-down angle, after and before SWING_MATCH_S
SWING_MATCH_S = 0.004            # s a limb keeps its contact's speed after lift-off and before touch-down


def _swing(t, t0, a1, r1, t1, a0, r0, over=SWING_OVERSHOOT, match=SWING_MATCH_S):
    """A limb between two contacts. It leaves the floor still turning at its contact's speed for SWING_MATCH_S
    (so the foot rises straight up before it moves forward), slows to a stop SWING_OVERSHOOT[0] further on,
    swings smoothly through, and comes back into its next touch-down: from SWING_OVERSHOOT[1] beyond its
    approach it speeds up to the contact's speed and holds it for the last SWING_MATCH_S, so the foot comes
    straight down and meets the ground standing still."""
    gap = t1 - t0
    tm = min(match, 0.1 * gap)
    td = min(2 * over[0] / abs(r1), 0.25 * gap) if abs(r1) > 1e-9 else 0.0
    ta = min(2 * over[1] / abs(r0), 0.25 * gap) if abs(r0) > 1e-9 else 0.0
    m1 = a1 + r1 * tm               # end of the matched stretch after lift-off
    b1 = m1 + r1 * td / 2           # where it stops
    m0 = a0 - r0 * tm               # start of the matched stretch before touch-down
    b0 = m0 - r0 * ta / 2           # where it starts back
    if t <= t0 + tm:
        return a1 + r1 * (t - t0)
    if t >= t1 - tm:
        return a0 - r0 * (t1 - t)
    if t <= t0 + tm + td:
        x = t - t0 - tm
        return m1 + r1 * x - r1 * x * x / (2 * td)
    if t >= t1 - tm - ta:
        x = t1 - tm - t
        return m0 - r0 * x + r0 * x * x / (2 * ta)
    s = (t - t0 - tm - td) / max(1e-9, gap - 2 * tm - td - ta)
    return b1 + (b0 - b1) * s * s * (3 - 2 * s)


def _bump(s):
    return math.sin(math.pi * s) ** 2 if 0.0 < s < 1.0 else 0.0


class Gait:
    """One recipe clip being made: its dofs, pulses (a change around each contact or event), style channels
    (the spec's own) and the root's motion; poses it and plants its contacts."""

    def __init__(self, ctx, poser, cname, c, T, cyclic):
        self.ctx, self.P, self.cname, self.c, self.T, self.cyclic = ctx, poser, cname, c, T, cyclic
        self.dofs = {k: Dof(k, d) for k, d in (c.get("dofs") or {}).items()}
        for d in self.dofs.values():
            for n in d.nodes:
                if n not in poser.objs:
                    raise SpecError(f"clip '{cname}': dof '{d.name}' moves '{n}', which is not a node")
        self.tracks = {k: Track(d) for k, d in self.dofs.items()}
        self.style = [dict(ch) for ch in c.get("channels", [])]
        self.pulses = []        # (node, kind, axis, amount, t_start, t_end)
        self.events = {}
        self.fwd = lambda t: 0.0
        self.up = lambda t: 0.0
        self.fixed = {}         # dof -> value when no track covers it

    def event_time(self, at):
        if isinstance(at, (int, float)):
            return float(at)
        if at not in self.events:
            raise SpecError(f"clip '{self.cname}': no event '{at}' (events: {', '.join(self.events)})")
        return self.events[at]

    def shift_style(self):
        """Keyed style channels given "from": an event have their key times moved to that event."""
        for ch in self.style:
            ev = ch.pop("from", None)
            if ev is None:
                continue
            t0 = self.event_time(ev)
            for k in ("keys_deg", "keys_cm", "keys_factor"):
                if k in ch:
                    ch[k] = [[round(t + t0, 6), v] for t, v in ch[k]]

    def add_pulse(self, p, t_ref):
        kind = next(k for k in ("rotate", "move", "scale") if k in p)
        amount = float(p.get({"rotate": "deg", "move": "cm", "scale": "amount"}[kind], 0.0))
        self.pulses.append((p["node"], kind, p[kind], amount, t_ref + float(p.get("from_s", 0.0)),
                            t_ref + float(p.get("to_s", 0.1))))

    def pulse_values(self, t):
        out = []
        for node, kind, axis, amount, a, b in self.pulses:
            v = 0.0
            for sh in ((-self.T, 0.0, self.T) if self.cyclic else (0.0,)):
                v += _bump((t + sh - a) / (b - a))
            out.append((node, kind, axis, (1.0 + amount * v) if kind == "scale" else amount * v))
        return out

    def value(self, name, t):
        d = self.dofs[name]
        if d.follow:
            return d.factor * self.value(d.follow, t)
        tr = self.tracks[name]
        if not tr.segs and name in self.fixed:
            return self.fixed[name]
        return _fill(tr, t, self.T, self.cyclic)

    def chans(self, t, vals=None):
        """Every node's channels at time t, in the order the clip will list them: dofs, pulses, style."""
        ch = {}
        for name, d in self.dofs.items():
            if d.follow:
                lead = vals[d.follow] if vals is not None and d.follow in vals else self.value(d.follow, t)
                v = d.factor * lead
            else:
                v = vals[name] if vals is not None and name in vals else self.value(name, t)
            for n in d.nodes:
                ch.setdefault(n, []).append((d.kind, d.axis, v))
        for node, kind, axis, v in self.pulse_values(t):
            ch.setdefault(node, []).append((kind, axis, v))
        u = (t / self.T) if self.T > 0 else 0.0
        for s in self.style:
            kind, axis, v = channel_value(s, u, self.T)
            ch.setdefault(s["node"], []).append((kind, axis, v))
        return ch

    def lift(self, t):
        return (self.up(t), self.fwd(t))

    # ---------------------------------------------------------------------------------------- contacts
    def _resid(self, t, vals, parts, track, p_loc, target, solve, floor):
        W = self.P.world(self.chans(t, vals))
        lift = self.lift(t)
        r = []
        if p_loc is not None:
            q = self.P.points(W, track, lift, p_loc.reshape(1, 3))[0]
            if solve.get("lateral"):
                r.append(q[0] - target[0])
            if solve.get("advance"):
                r.append(q[2] - target[2])
        r.append(self.P.lowest(W, parts, lift)[0] - floor)
        return r

    def _newton(self, t, vals, parts, track, p_loc, target, solve, floor):
        names = ([solve[k] for k in ("lateral", "advance") if solve.get(k)] if p_loc is not None else [])
        names.append(solve["height"])
        for _ in range(16):
            r = self._resid(t, vals, parts, track, p_loc, target, solve, floor)
            if max(abs(x) for x in r) < 2e-7:
                return
            J = [[0.0] * len(names) for _ in r]
            for j, n in enumerate(names):
                e = self.dofs[n].eps
                vals[n] += e
                r2 = self._resid(t, vals, parts, track, p_loc, target, solve, floor)
                vals[n] -= e
                for i in range(len(r)):
                    J[i][j] = (r2[i] - r[i]) / e
            d = _solve_small(J, r)
            for j, n in enumerate(names):
                vals[n] += d[j]
        r = self._resid(t, vals, parts, track, p_loc, target, solve, floor)
        if max(abs(x) for x in r) > 2e-5:
            self.ctx.problems.error(f"clip '{self.cname}': the contact at {t:.3f} s is off by "
                                    f"{max(abs(x) for x in r) * 1000:.2f} mm")

    def contact(self, t0, parts, solve, start, end, floor=0.0, track=None, max_s=1.5):
        """Plants a contact from t0: the solved dofs (solve: advance, lateral, height) keep the point of `track`
        that touches where it touched (rolling as the part turns) and the parts' lowest point on the floor,
        while every other channel plays. start: the dofs' values at t0 (the height is found); end: ("advance",
        value) to lift off when the advance dof reaches it, or ("time", t1). Records the solved stretch on
        each dof's track and returns (t0, t_end)."""
        track = track or parts[0]
        solved = [solve[k] for k in ("advance", "lateral", "height") if solve.get(k)]
        vals = {n: float(start.get(n, self.value(n, t0))) for n in self.dofs}
        self._newton(t0, vals, parts, track, None, None, solve, floor)
        out = [(t0, dict(vals))]
        adv = solve.get("advance")
        t = t0
        dt = GAIT_DT
        while True:
            W = self.P.world(self.chans(t, vals))
            pts = self.P.points(W, track, self.lift(t))
            k = int(np.argmin(pts[:, 1]))
            p_loc, target = self.P.verts[track][k].copy(), pts[k].copy()
            t_new = t + dt
            if end[0] == "time" and t_new > end[1] - 1e-9:
                t_new = end[1]
            if len(out) >= 2:
                (ta, va), (tb, vb) = out[-2], out[-1]
                for n in solved:
                    vals[n] = vb[n] + (vb[n] - va[n]) * (t_new - tb) / (tb - ta)
            for n in self.dofs:
                if n not in solved:      # held at its start value through this contact, or filled
                    vals[n] = float(start[n]) if n in start else self.value(n, t_new)
            self._newton(t_new, vals, parts, track, p_loc, target, solve, floor)
            if end[0] == "advance":
                a0, a1, goal = out[-1][1][adv], vals[adv], float(end[1])
                if a1 != a0 and (a0 - goal) * (a1 - goal) <= 0:
                    f = (goal - a0) / (a1 - a0)
                    te = out[-1][0] + f * (t_new - out[-1][0])
                    out.append((te, {n: out[-1][1][n] + f * (vals[n] - out[-1][1][n]) for n in vals}))
                    break
            out.append((t_new, dict(vals)))
            if end[0] == "time" and t_new >= end[1]:
                break
            if t_new - t0 > max_s:
                raise SpecError(f"clip '{self.cname}': the contact from {t0:.3f} s never lifts off (its advance dof "
                                f"'{adv}' went from {out[0][1].get(adv)} to {vals.get(adv)}, not toward {end[1]})")
            t = t_new
        for n in solved:
            self.tracks[n].add([(tt, vv[n]) for tt, vv in out])
        if solve.get("swing") in ("lift", "match"):
            # a body that vaults over its feet: every solved dof leaves at its contact's speed (so the foot
            # rises straight off the floor) and slows within swing_over (degrees, or design cm for a move);
            # "match": it also comes into its next contact at that contact's speed, so the foot comes straight
            # down and meets the floor standing still; "lift": it comes into it at rest
            ov = solve.get("swing_over", [1.0, 0.3])
            for n in solved:
                self.tracks[n].swing = "lift" if solve["swing"] == "lift" else True
                o = float(ov[0] if self.dofs[n].kind == "rotate" else ov[1])
                self.tracks[n].over = (o, o)
        elif adv and self.dofs[adv].kind == "rotate" and solve.get("swing", True):
            self.tracks[adv].swing = True
            if "swing_over" in solve:
                o = float(solve["swing_over"][0])
                self.tracks[adv].over = (o, o)
        for n in solved:
            if "swing_match_s" in solve:
                self.tracks[n].match = float(solve["swing_match_s"])
        return t0, out[-1][0]

    # ------------------------------------------------------------------------------------------- output
    def times(self, extra=()):
        n = max(2, int(round(self.T * 480)))
        ts = {round(i * self.T / n, 7) for i in range(n + 1)}
        for tr in self.tracks.values():
            for s in tr.segs:
                for t, _ in s:
                    ts.add(round(t, 7))
        ts.update(round(t, 7) for t in extra)
        return sorted(t for t in ts if -1e-9 <= t <= self.T + 1e-6)

    def channels_out(self):
        """The finished clip's channels: each dof keyed (thinned), each pulse keyed, then the style channels."""
        ts = self.times()
        out = []
        unit = {"rotate": "keys_deg", "move": "keys_cm", "scale": "keys_factor"}
        for name, d in self.dofs.items():
            keys = _thin([(t, round(self.value(name, t), 6)) for t in ts], THIN[d.kind])
            for n in d.nodes:
                out.append({"node": n, d.kind: d.axis, unit[d.kind]: [[round(t, 6), v] for t, v in keys]})
        for i, (node, kind, axis, amount, a, b) in enumerate(self.pulses):
            pts = sorted(set(ts) | {round(a + (b - a) * j / 48, 7) for j in range(49) if 0 <= a + (b - a) * j / 48 <= self.T})
            vals = [(t, round(self.pulse_values(t)[i][3], 6)) for t in pts]
            if all(abs(v - (1.0 if kind == "scale" else 0.0)) < 1e-9 for _, v in vals):
                continue
            keys = _thin(vals, THIN[kind])
            out.append({"node": node, kind: axis, unit[kind]: [[round(t, 6), v] for t, v in keys]})
        return out + self.style

    def root_keys(self, fn):
        ts = self.times(extra=self.events.values())
        return [[round(t, 6), round(v, 6)] for t, v in _thin([(t, fn(t)) for t in ts], THIN["root"])]

    def check_floor(self, floor_fn=lambda t, z: 0.0, contacts=()):
        """The whole Gearling's lowest point every 1/240 s: never under the floor by more than 1 mm."""
        names = list(self.P.verts)
        worst = (9.0, None, None)
        n = max(2, int(round(self.T * 240)))
        for i in range(n + 1):
            t = i * self.T / n
            W = self.P.world(self.chans(t))
            lift = self.lift(t)
            for nm in names:
                pts = self.P.points(W, nm, lift)
                k = int(np.argmin(pts[:, 1]))
                d = float(pts[k, 1]) - floor_fn(t, float(pts[k, 2]))
                if d < worst[0]:
                    worst = (d, nm, round(t, 4))
        if worst[0] < -0.001:
            self.ctx.problems.error(f"clip '{self.cname}': {worst[1]} goes {-worst[0] * 1000:.1f} mm under the floor at "
                                    f"{worst[2]} s")
        return worst


def run_recipe(ctx, poser, cname, c):
    kind = c["recipe"]
    fn = {"bound": recipe_bound, "pogo": recipe_pogo, "drop": recipe_drop, "roll": recipe_roll}.get(kind)
    if fn is None:
        raise SpecError(f"clip '{cname}': no recipe '{kind}' (bound, pogo, drop or roll)")
    out = fn(ctx, poser, cname, c)
    log(f"recipe clip {cname} ({kind}): {out['seconds']:.4f} s, {len(out['channels'])} channels")
    return out


def _ballistic(t, ta, ya, tb, yb, g):
    """Height at t on the arc that leaves ya at ta and lands on yb at tb under gravity g."""
    tf = tb - ta
    vy = (yb - ya) / tf + g * tf / 2
    tau = t - ta
    return ya + vy * tau - g * tau * tau / 2


def recipe_bound(ctx, poser, cname, c):
    """A looping gait of contacts and flights at a steady speed (a run, a bound): each contact plants (its
    advance dof is solved from its "from" angle until it reaches its "to" angle, with the lateral and height dofs
    keeping it put and on the floor), and between contacts the root flies a ballistic arc while the dofs swing
    smoothly to the next contact's start."""
    v = float(c["speed_m_per_s"])
    rate = float(c["rate_cycles_per_s"])
    cycles = int(c.get("cycles", 1))
    g = float(c.get("g_m_per_s2", G_ACC))
    Tc = 1.0 / rate
    T = cycles * Tc
    G = Gait(ctx, poser, cname, c, T, True)
    G.fwd = lambda t: v * t
    plan = []
    for k in range(cycles):
        for ct in c["contacts"]:
            plan.append(dict(ct, t0=(k + float(ct["at"])) * Tc))
    for ct in plan:
        for p in ct.get("pulses", []):
            G.add_pulse(p, ct["t0"])
    for p in c.get("pulses", []):
        for ct in plan:
            if p.get("contacts") is None or plan.index(ct) % len(c["contacts"]) in p["contacts"]:
                G.add_pulse(p, ct["t0"])
    # touch-down values: the advance dof's "from", the lateral's start; other dofs fill in
    windows = []
    for ct in plan:
        adv, a_from, a_to = ct["advance"]
        solve = {"advance": adv, "height": ct["height"]}
        start = {adv: float(a_from)}
        if ct.get("lateral"):
            solve["lateral"] = ct["lateral"][0]
            start[ct["lateral"][0]] = float(ct["lateral"][1])
        for k in ("swing", "swing_over", "swing_match_s"):     # see Gait.contact
            if k in ct:
                solve[k] = ct[k]
        windows.append((ct, solve, start, float(a_to)))
    # every contact touches down on a root that is on the floor; solve each in turn
    spans = []
    for ct, solve, start, a_to in windows:
        G.up = lambda t: 0.0
        spans.append(G.contact(ct["t0"], ct["parts"], solve, start, ("advance", a_to), track=ct.get("track")))
    flights = []
    for i, (t0, t1) in enumerate(spans):
        nt0 = spans[(i + 1) % len(spans)][0] + (T if i == len(spans) - 1 else 0.0)
        flights.append((t1, nt0))

    def up(t):
        t = t % T if t != T else T
        for a, b in flights:
            for tt in (t, t + T):
                if a <= tt <= b:
                    return _ballistic(tt, a, 0.0, b, 0.0, g)
        return 0.0
    G.up = up
    worst = G.check_floor()
    hops = []
    for i, (a, b) in enumerate(flights):
        ct = plan[i]
        hops.append({"from": ct["parts"], "contact_s": round(spans[i][1] - spans[i][0], 4),
                     "air_s": round(b - a, 4), "rise_m": round(g * (b - a) ** 2 / 8, 4),
                     "length_m": round(v * (b - spans[i][0]), 4)})
    out = {"seconds": round(T, 6), "sample_fps": RECIPE_FPS, "loop": True, "speed_m_per_s": v,
           "rate_cycles_per_s": rate, "channels": G.channels_out(),
           "root_motion": {"forward_m_per_s": v, "up_keys_m": G.root_keys(up),
                           "note": "code moves the root forward at forward_m_per_s and lifts it by up_keys_m (its "
                                   "ballistic rise between contacts, 0 while a contact is down); the clip never "
                                   "moves the root node"},
           "contacts": [{"parts": ct["parts"], "down_s": round(a, 4), "up_s": round(b, 4)}
                        for ct, (a, b) in zip(plan, spans)],
           "hops": hops[:len(c["contacts"])]}
    if c.get("note"):
        out["note"] = c["note"]
    log(f"  {cname}: lowest point {worst[0] * 1000:+.2f} mm ({worst[1]} at {worst[2]} s); "
        + "; ".join(f"{'+'.join(h['from'])}: down {h['contact_s'] * 1000:.0f} ms, air {h['air_s']:.3f} s, rise "
                    f"{h['rise_m'] * 100:.1f} cm, {h['length_m']:.2f} m" for h in out["hops"]))
    return out


def _phase_times(phases, g):
    """A recipe's phases laid end to end. A stance lasts its seconds (rolling roll_m if it has one). A flight
    leaves the height it is at at launch_m_per_s [forward, up] and flies a ballistic arc until it lands on to_m
    (the root's height, metres; 0 is the floor the clip starts on) or, with until_down_m_per_s, until it is
    falling that fast. A float sinks at down_m_per_s (drifting forward_m_per_s) to to_m. Returns
    [(phase, t0, t1, y0, y1, fwd0, fwd1)]: the root's height (y) and travel (fwd) at each end."""
    out = []
    t, y, f = 0.0, 0.0, 0.0
    for ph in phases:
        if "flight" in ph:
            vx, vy = (float(x) for x in ph["launch_m_per_s"])
            if "until_down_m_per_s" in ph:
                ta = (vy + float(ph["until_down_m_per_s"])) / g
                y1 = y + vy * ta - g * ta * ta / 2
            else:
                y1 = float(ph.get("to_m", y))
                disc = vy * vy + 2 * g * (y - y1)
                if disc < 0:
                    raise SpecError(f"flight '{ph['flight']}' can't reach {y1} m from {y} m at {vy} m/s up")
                ta = (vy + math.sqrt(disc)) / g
            out.append((ph, t, t + ta, y, y1, f, f + vx * ta))
            t, y, f = t + ta, y1, f + vx * ta
        elif "float" in ph:
            y1 = float(ph["to_m"])
            ta = (y - y1) / float(ph["down_m_per_s"])
            d = float(ph.get("forward_m_per_s", 0.0)) * ta
            out.append((ph, t, t + ta, y, y1, f, f + d))
            t, y, f = t + ta, y1, f + d
        else:
            ts = float(ph["seconds"])
            d = float(ph.get("roll_m", 0.0))
            out.append((ph, t, t + ts, y, y, f, f + d))
            t, f = t + ts, f + d
    return out


def _root_paths(laid, g):
    """The root's (height, travel) at t through laid-out phases: ballistic in flights, steady in floats; in a
    stance still, or rolling its roll_m: speeding up from a stop into the next flight's forward speed when a
    flight follows, or slowing to a stop from the last flight's when one came before."""
    def at(t):
        if t <= 0:
            return laid[0][3], laid[0][5]
        for i, (ph, t0, t1, y0, y1, f0, f1) in enumerate(laid):
            if not (t0 - 1e-12 <= t <= t1 + 1e-12):
                continue
            tau = min(max(t - t0, 0.0), t1 - t0)
            if "flight" in ph:
                vx, vy = (float(x) for x in ph["launch_m_per_s"])
                return y0 + vy * tau - g * tau * tau / 2, f0 + vx * tau
            if "float" in ph:
                s = tau / (t1 - t0)
                return y0 + (y1 - y0) * s, f0 + (f1 - f0) * s
            if f1 == f0:
                return y0, f0
            d = f1 - f0
            if i > 0 and "flight" in laid[i - 1][0]:
                v0 = float(laid[i - 1][0]["launch_m_per_s"][0])
                ts = min(t1 - t0, 2 * d / v0)
                tt = min(tau, ts)
                return y0, f0 + v0 * tt - v0 / (2 * ts) * tt * tt
            if i + 1 < len(laid) and "flight" in laid[i + 1][0]:
                v1 = float(laid[i + 1][0]["launch_m_per_s"][0])
                ts = min(t1 - t0, 2 * d / v1)
                tt = max(0.0, tau - ((t1 - t0) - ts))
                return y0, f0 + v1 / (2 * ts) * tt * tt
            s = tau / (t1 - t0)
            return y0, f0 + d * s * s * (3 - 2 * s)
        return laid[-1][4], laid[-1][6]
    return at


def recipe_roll(ctx, poser, cname, c):
    """Plain channels on a root that travels (root_motion forward_m_per_s or forward_keys_m): each channel with
    roll_radius_m is a wheel turned by the root's travel (degrees = travel / radius), so it rolls at its true rate
    as the root speeds up and slows down; the other channels play as they are."""
    T = float(c["seconds"])
    rm = c.get("root_motion") or {}
    if "forward_keys_m" in rm:
        fwd = lambda t: _keys_at(rm["forward_keys_m"], t)
    else:
        v = float(rm.get("forward_m_per_s", 0.0))
        fwd = lambda t: v * t
    n = max(2, int(round(T * 480)))
    ts = sorted({round(i * T / n, 7) for i in range(n + 1)} | {round(k[0], 7) for k in rm.get("forward_keys_m", [])})
    chans = []
    for ch in c["channels"]:
        if "roll_radius_m" not in ch:
            chans.append(ch)
            continue
        r = float(ch["roll_radius_m"])
        keys = _thin([(t, round(math.degrees(fwd(t) / r), 6)) for t in ts], THIN["rotate"])
        chans.append({"node": ch["node"], "rotate": ch.get("rotate", "x"), "roll_radius_m": r,
                      "keys_deg": [[round(t, 6), v] for t, v in keys]})
    out = {k: v for k, v in c.items() if k != "recipe"}
    out["channels"] = chans
    out.setdefault("sample_fps", RECIPE_FPS)
    return out


def _flight_stretch(s):
    """How far through its stretch a spring is, s of the way through a flight: 0 at lift-off and touch-down,
    1 at the peak, a little before the top of the arc."""
    return math.sin(math.pi * s ** 0.7) ** 2 if 0.0 < s < 1.0 else 0.0


def recipe_pogo(ctx, poser, cname, c):
    """Hops on a spring and a round pad (Boing). Through each contact the pad stays planted where it landed
    while the spring tilts under the body (the body keeps on at `follow` of the root's speed) and squashes to
    `squash` x its rest length at the deepest; the body comes down into the contact at the speed it fell and
    leaves at the speed of the next flight, held at the bottom in between. In the air the root flies a ballistic
    arc (the rise is the root's, never the pad's), the pad swings forward for the next landing and the spring
    stretches to `stretch` and comes back to its rest length to land. The key flips turns_per_landing on every
    landing and jiggles as it stops; the body gives a little nod-jiggle on landing.
    Loop form: speed_m_per_s, rate_cycles_per_s (hops a second), cycles, and stance_s or rise_m, optional
    drop_per_hop_m (each hop lands that much lower: a ladder's rungs). Sequence form (loop false): phases, a
    list of {"stance": name, "seconds", "squash", "hold_wobble"} and {"flight": name, "launch_m_per_s": [fwd, up],
    "to_m"} (the root's height to land on), each one's name an event at its start."""
    nd = c.get("nodes") or {}
    pad, spring, body, key = nd.get("pad", "pad"), nd.get("spring", "spring"), nd.get("body", "body"), nd.get("key", "key")
    for n in (pad, spring, body, key):
        if n not in poser.objs:
            raise SpecError(f"clip '{cname}': the pogo recipe needs a '{n}' node")
    g = float(c.get("g_m_per_s2", G_ACC))
    L0 = poser.objs[body].matrix_world.translation.z - poser.objs[spring].matrix_world.translation.z
    k = float(c.get("follow", 0.5))
    stretch = float(c.get("stretch", 1.25))
    lean = float(c.get("lean_deg", 0.0))
    loop = bool(c.get("loop", True))
    kc = c.get("key") or {}
    bj = c.get("body_jiggle") or {}
    # ---- the phases
    if loop:
        v = float(c.get("speed_m_per_s", 0.0))
        rate = float(c["rate_cycles_per_s"])
        n = int(c.get("cycles", 1))
        Tc = 1.0 / rate
        drop = float(c.get("drop_per_hop_m", 0.0))
        if "stance_s" in c:
            Ts = float(c["stance_s"])
        else:
            Tf = math.sqrt(8 * float(c["rise_m"]) / g)
            Ts = Tc - Tf
        Tf = Tc - Ts
        if not (0 < Ts < Tc):
            raise SpecError(f"clip '{cname}': a stance of {Ts:.3f} s doesn't fit a {Tc:.3f} s hop")
        vy = (g * Tf * Tf / 2 - drop) / Tf     # leaves at vy and lands drop lower after Tf
        phases = []
        for i in range(n):
            phases.append({"stance": f"contact{i}", "seconds": Ts, "squash": float(c.get("squash", 0.75)),
                           "hold_wobble": c.get("hold_wobble"), "speed": v})
            phases.append({"flight": f"hop{i}", "launch_m_per_s": [v, vy], "to_m": -drop * (i + 1)})
    else:
        phases = [dict(p) for p in c["phases"]]
        v = 0.0
    laid = _phase_times(phases, g)
    T = laid[-1][2]
    rootat = _root_paths(laid, g)
    # ---- each stance's numbers: pad sweep, touch-down height, squash depth and timing
    st = []
    for i, (ph, t0, t1, y0, y1, f0, f1) in enumerate(laid):
        if "flight" in ph:
            continue
        vs = float(ph.get("speed", 0.0))
        Ts = t1 - t0
        a = vs * Ts / 2
        h_td = math.sqrt(max(L0 * L0 - ((1 - k) * a) ** 2, 1e-12))
        b_td = h_td - L0
        prev = laid[(i - 1) % len(laid)] if (loop or i > 0) else None
        nxt = laid[(i + 1) % len(laid)] if (loop or i + 1 < len(laid)) else None
        v_td = 0.0
        if prev is not None and "flight" in prev[0]:
            pvx, pvy = (float(x) for x in prev[0]["launch_m_per_s"])
            v_td = abs(pvy - g * (prev[2] - prev[1]))
        v_to = float(nxt[0]["launch_m_per_s"][1]) if nxt is not None and "flight" in nxt[0] else 0.0
        sq = float(ph.get("squash", 1.0))
        A = max(0.0, L0 + b_td - sq * L0)
        ease_s = float(ph.get("ease_s", 0.25))
        tc = min(Ts / 2, math.pi * A / (2 * v_td)) if v_td > 1e-6 else min(Ts / 2, ease_s)
        te = min(Ts / 2, math.pi * A / (2 * v_to)) if v_to > 1e-6 else min(Ts / 2, ease_s)
        st.append(dict(ph=ph, t0=t0, t1=t1, a=a, vs=vs, b_td=b_td, A=A, tc=tc, te=te, v_td=v_td, v_to=v_to,
                       landed=v_td > 1e-6, wob=ph.get("hold_wobble")))

    def stance_at(t):
        for s in st:
            if s["t0"] - 1e-12 <= t <= s["t1"] + 1e-12:
                return s
        return None

    def squash_f(s, tau):
        Ts = s["t1"] - s["t0"]
        if tau <= 0 or tau >= Ts:
            return 0.0
        if tau < s["tc"]:
            x = tau / s["tc"]
            return math.sin(math.pi / 2 * x) if s["v_td"] > 1e-6 else x * x * (3 - 2 * x)
        if tau > Ts - s["te"]:
            x = (Ts - tau) / s["te"]
            return math.sin(math.pi / 2 * x) if s["v_to"] > 1e-6 else x * x * (3 - 2 * x)
        return 1.0

    def neighbours(t):
        """the flight around t: (t0, t1, stance before, stance after)"""
        for i, (ph, t0, t1, *_r) in enumerate(laid):
            if "flight" in ph and t0 - 1e-12 <= t <= t1 + 1e-12:
                sb = next((s for s in st if abs(s["t1"] - t0) < 1e-9), None)
                sa = next((s for s in st if abs(s["t0"] - t1) < 1e-9), None)
                if sa is None and loop:
                    sa = st[0]
                return t0, t1, sb, sa
        return None

    stretch_k = {}

    def pose(t, stretch_scale=None):
        """(p, q, b, theta_deg, scale) at t: pad's forward offset and lift, body's drop, spring's tilt and
        length factor (all metres but the angle)"""
        s = stance_at(t)
        if s is not None:
            tau = t - s["t0"]
            p = s["a"] - s["vs"] * tau
            q = 0.0
            b = s["b_td"] - s["A"] * squash_f(s, tau)
        else:
            t0, t1, sb, sa = neighbours(t)
            a_out = -sb["a"] if sb else 0.0
            r_out = -sb["vs"] if sb else 0.0
            a_in = sa["a"] if sa else 0.0
            r_in = -sa["vs"] if sa else 0.0
            if abs(a_out) < 1e-12 and abs(a_in) < 1e-12:
                p = 0.0
            else:
                p = _swing(t, t0, a_out, r_out, t1, a_in, r_in, over=(0.01, 0.01))
            b0 = sb["b_td"] if sb else 0.0
            b1 = sa["b_td"] if sa else 0.0
            x = (t - t0) / (t1 - t0)
            b = b0 + (b1 - b0) * x * x * (3 - 2 * x)
            sc_k = stretch_k.get(round(t0, 9), 1.0) if stretch_scale is None else stretch_scale
            Lf = L0 * (1 + (stretch - 1) * sc_k * _flight_stretch(x))
            H = math.sqrt(max(Lf * Lf - ((1 - k) * p) ** 2, 1e-12))
            q = L0 + b - H
        H = L0 + b - q
        theta = math.degrees(math.atan2(-(1 - k) * p, H))
        L = math.hypot((1 - k) * p, H)
        return p, q, b, theta, L / L0

    # ---- keep each flight's pad off the floor: scale its stretch down where the pad would dip under
    pad_bottom = 0.0     # the pad's origin is its bottom
    for ph, t0, t1, y0, y1, f0, f1 in laid:
        if "flight" not in ph:
            continue
        kk = 1.0
        for _ in range(12):
            worst = min(rootat(t0 + (t1 - t0) * j / 200)[0] - min(y0, y1) +
                        pose(t0 + (t1 - t0) * j / 200, kk)[1] for j in range(1, 200))
            if worst >= 0.004:
                break
            kk *= 0.8
        stretch_k[round(t0, 9)] = kk
    # ---- times to key
    n_s = max(2, int(round(T * 480)))
    ts = {round(i * T / n_s, 7) for i in range(n_s + 1)}
    for ph, t0, t1, *_r in laid:
        for j in range(41):
            ts.add(round(t0 + (t1 - t0) * j / 40, 7))
    for s in st:
        for x in (s["t0"] + s["tc"], s["t1"] - s["te"]):
            ts.add(round(x, 7))
    ts.add(round(T, 7))
    ts = sorted(t for t in ts if -1e-9 <= t <= T + 1e-6)
    P = [(t,) + pose(min(t, T)) for t in ts]
    cm = lambda m: round(m / (CM * GAME_SCALE), 6)

    def keyed(node, kind, axis, vals, unit):
        return {"node": node, kind: axis, unit: [[round(t, 6), v] for t, v in _thin(vals, THIN[kind])]}
    chans = [
        keyed(pad, "move", "z", [(t, cm(p)) for t, p, q, b, th, sc in P], "keys_cm"),
        keyed(pad, "move", "y", [(t, cm(q)) for t, p, q, b, th, sc in P], "keys_cm"),
        keyed(spring, "move", "z", [(t, cm(p)) for t, p, q, b, th, sc in P], "keys_cm"),
        keyed(spring, "move", "y", [(t, cm(q)) for t, p, q, b, th, sc in P], "keys_cm"),
        keyed(spring, "rotate", "x", [(t, round(th, 6)) for t, p, q, b, th, sc in P], "keys_deg"),
        keyed(spring, "scale", "y", [(t, round(sc, 6)) for t, p, q, b, th, sc in P], "keys_factor"),
        keyed(body, "move", "z", [(t, cm(k * p)) for t, p, q, b, th, sc in P], "keys_cm"),
        keyed(body, "move", "y", [(t, cm(b)) for t, p, q, b, th, sc in P], "keys_cm")]
    chans = [ch for ch in chans if any(abs(v - (1.0 if "keys_factor" in ch else 0.0)) > 1e-9
                                       for _, v in ch.get("keys_cm") or ch.get("keys_deg") or ch["keys_factor"])]
    landings = [s["t0"] for s in st if s["landed"]]
    # body: lean, a nod-jiggle on each landing, a side wobble while held
    bdeg = float(bj.get("deg", 0.0))
    bset = float(bj.get("settle_s", 0.25))
    bwig = float(bj.get("wiggles", 1.5))

    def jig(t, starts, deg, settle, wig):
        val = 0.0
        for t0 in starts:
            for sh in ((0.0, T) if loop else (0.0,)):
                x = (t + sh - t0) / settle
                if 0.0 <= x < 1.0:
                    val += deg * (1 - x) ** 2 * math.sin(2 * math.pi * wig * x)
        return val
    if lean or bdeg:
        chans.append(keyed(body, "rotate", "x", [(t, round(lean + jig(t, landings, bdeg, bset, bwig), 6))
                                                 for t in ts], "keys_deg"))
    wob = [s for s in st if s["wob"]]
    if wob:
        def wv(t):
            for s in wob:
                h0, h1 = s["t0"] + s["tc"], s["t1"] - s["te"]
                if h0 < t < h1:
                    x = (t - h0) / (h1 - h0)
                    return float(s["wob"]["deg"]) * math.sin(math.pi * x) * math.sin(2 * math.pi * float(s["wob"].get("wobbles", 2)) * x)
            return 0.0
        chans.append(keyed(body, "rotate", "z", [(t, round(wv(t), 6)) for t in ts], "keys_deg"))
    # key: a flip on each landing, then its jiggle
    if kc:
        turns = float(kc.get("turns_per_landing", 0.25))
        flip = float(kc.get("flip_s", 0.1))
        kdeg = float(kc.get("jiggle_deg", 0.0))
        kset = float(kc.get("settle_s", 0.25))
        kwig = float(kc.get("wiggles", 2))

        def kv(t):
            val = 0.0
            for t0 in landings:
                x = (t - t0) / flip
                val += turns * 360.0 * (0.0 if x <= 0 else 1.0 if x >= 1 else x * x * (3 - 2 * x))
            return val + jig(t, [x + flip for x in landings], kdeg, kset, kwig)
        if loop:
            # the loop's flips as plain channels: steps of the turn at each landing, and the jiggle wave after
            nl = len(landings)
            chans.append({"node": key, "rotate": "y", "turns": round(turns * nl, 6), "steps": nl,
                          "hold": round(1 - flip / (T / nl), 6)})
            if kdeg:
                chans.append({"node": key, "rotate": "y", "deg": kdeg, "wave": "jiggle", "settle_s": kset,
                              "wiggles": kwig, "cycles": nl, "phase": round(-flip / (T / nl), 6)})
        else:
            chans.append(keyed(key, "rotate", "y", [(t, round(kv(t), 6)) for t in sorted(set(ts) | {
                round(x + flip * j / 20, 7) for x in landings for j in range(21)} | {
                round(x + flip + kset * j / 40, 7) for x in landings for j in range(41)}) if t <= T], "keys_deg"))
    chans += [dict(ch) for ch in c.get("channels", [])]
    # ---- root motion, contacts, events, checks
    up_keys = [[round(t, 6), round(v, 6)] for t, v in _thin([(t, rootat(t)[0]) for t in ts], THIN["root"])]
    rm = {"up_keys_m": up_keys}
    if loop:
        rm["forward_m_per_s"] = v
        if c.get("drop_per_hop_m"):
            rm["down_per_cycle_m"] = round(float(c["drop_per_hop_m"]) * len(landings), 6)
    else:
        rm["forward_keys_m"] = [[round(t, 6), round(f, 6)] for t, f in
                                _thin([(t, rootat(t)[1]) for t in ts], THIN["root"])]
        rm["edge_forward_m"] = float(c.get("edge_forward_m", 0.0))
        rm["drop_m"] = float(c.get("drop_m", 0.0))
    rm["note"] = ("code moves the root forward (forward_m_per_s, or forward_keys_m along its heading) and lifts it "
                  "by up_keys_m: each hop's rise and fall are the root's, the pad stays on the root's floor while "
                  "it is down" + ("; each cycle lands down_per_cycle_m lower, on the next rung" if
                                  c.get("drop_per_hop_m") else "") + ". The clip never moves the root node")
    out = {k2: v2 for k2, v2 in c.items() if k2 not in ("recipe", "phases", "nodes", "key", "body_jiggle",
                                                       "squash", "stretch", "follow", "lean_deg", "stance_s",
                                                       "rise_m", "hold_wobble", "cycles", "g_m_per_s2",
                                                       "drop_per_hop_m", "channels")}
    out.update({"seconds": round(T, 6), "sample_fps": RECIPE_FPS, "loop": loop, "channels": chans,
                "root_motion": rm,
                "contacts": [{"parts": [pad], "down_s": round(s["t0"], 4), "up_s": round(s["t1"], 4)} for s in st],
                "events": {(ph.get("stance") or ph.get("flight")): round(t0, 4) for ph, t0, *_r in laid}})
    if loop:
        out["speed_m_per_s"] = v
        out["rate_cycles_per_s"] = float(c["rate_cycles_per_s"])
        s0 = st[0]
        fl = laid[1]
        out["hops"] = [{"from": [pad], "contact_s": round(s0["t1"] - s0["t0"], 4), "air_s": round(fl[2] - fl[1], 4),
                        "rise_m": round(max(rootat(fl[1] + (fl[2] - fl[1]) * j / 100)[0] for j in range(101)), 4),
                        "length_m": round(v / float(c["rate_cycles_per_s"]), 4),
                        "spring_tilt_deg": round(max(abs(x[4]) for x in P), 2),
                        "spring_scale": [round(min(x[5] for x in P), 3), round(max(x[5] for x in P), 3)]}]
    G = Gait(ctx, poser, cname, {"channels": chans}, T, loop)
    G.up = lambda t: rootat(t)[0]
    G.fwd = lambda t: rootat(t)[1]
    if loop:
        G.fwd = lambda t: v * t
    floor_at = lambda t, z: 0.0
    if loop and c.get("drop_per_hop_m"):
        def floor_at(t, z):      # the rung it stands on, and in the air the next one down
            s = stance_at(t)
            if s is not None:
                return rootat(s["t0"])[0]
            return rootat(neighbours(t)[1])[0]
    elif not loop:
        H = float(c.get("drop_m", 0.0))
        edge = float(c.get("edge_forward_m", 0.0))
        floor_at = (lambda t, z: 0.0 if z < edge else -H)
    worst = G.check_floor(floor_at)
    log(f"  {cname}: pogo, {T:.3f} s, lowest point {worst[0] * 1000:+.2f} mm ({worst[1]} at {worst[2]} s); stances "
        + ", ".join(f"{s['t1'] - s['t0']:.3f} s (sweep {2 * s['a'] * 100:.1f} cm, squash depth {s['A'] * 100:.1f} cm)"
                    for s in st[:3]))
    return out


def _eased_turn(total_deg, dur, ease_in=0.0, ease_out=0.0):
    """A turn of total_deg over dur seconds that speeds up evenly over ease_in, keeps a steady rate and slows
    evenly to a stop over ease_out (a float's whole turns: "turns" with "turn_ease_s" [in, out])."""
    a, b = max(0.0, float(ease_in)), max(0.0, float(ease_out))
    if a + b > dur:
        a, b = a * dur / (a + b), b * dur / (a + b)
    w = total_deg / (dur - a / 2 - b / 2)

    def at(tau):
        if tau <= 0.0:
            return 0.0
        if tau >= dur:
            return total_deg
        if a > 0 and tau < a:
            return w * tau * tau / (2 * a)
        if b > 0 and tau > dur - b:
            return total_deg - w * (dur - tau) ** 2 / (2 * b)
        return w * (tau - a / 2)
    return at


def recipe_drop(ctx, poser, cname, c):
    """A hop down a drop, or any run of stances and flights (phases, as in recipe_pogo's sequence form, plus
    floats). Each stance with a "solve" is planted by the contact solver (Gait.contact: its parts' lowest point
    on that stance's floor, the touching point of "track" kept where it touched); a stance with none stands on
    parts the root holds (wheels). Each flight is the root's ballistic arc, each float a steady sink. The dofs
    fill smoothly between stances; style channels with "from": an event have their keys timed from that event,
    pulses with "at": an event are timed from it, and channels with roll_radius_m are wheels turned by the
    root's travel. The ledge's edge is edge_forward_m ahead of the root's start; beyond it the floor is drop_m
    lower."""
    g = float(c.get("g_m_per_s2", G_ACC))
    laid = _phase_times(c["phases"], g)
    T = laid[-1][2]
    rootat = _root_paths(laid, g)
    body = {k: v for k, v in c.items() if k != "channels"}
    body["channels"] = [ch for ch in c.get("channels", []) if "roll_radius_m" not in ch]
    G = Gait(ctx, poser, cname, body, T, False)
    G.events = {(ph.get("stance") or ph.get("flight") or ph.get("float")): t0 for ph, t0, *_r in laid}
    G.events["end"] = T
    G.shift_style()
    G.up = lambda t: rootat(t)[0]
    G.fwd = lambda t: rootat(t)[1]
    for p in c.get("pulses", []):
        G.add_pulse(p, G.event_time(p.get("at", 0.0)))
    H = float(c.get("drop_m", 0.0))
    edge = float(c.get("edge_forward_m", 0.0))
    for ph, t0, t1, y0, y1, f0, f1 in laid:
        if "stance" in ph and ph.get("solve"):
            G.contact(t0, ph["parts"], ph["solve"], ph.get("start", {}), ("time", t1), floor=y0,
                      track=ph.get("track"), max_s=T + 1)
    worst = G.check_floor(lambda t, z: 0.0 if z < edge else -H)
    chans = G.channels_out()
    ts = G.times(extra=G.events.values())
    for ch in c.get("channels", []):
        if "roll_radius_m" in ch:
            r = float(ch["roll_radius_m"])
            keys = _thin([(t, round(math.degrees(rootat(t)[1] / r), 6)) for t in ts], THIN["rotate"])
            chans.append({"node": ch["node"], "rotate": ch.get("rotate", "x"), "roll_radius_m": r,
                          "keys_deg": [[round(t, 6), v] for t, v in keys]})
    rm = {"forward_keys_m": G.root_keys(lambda t: rootat(t)[1]), "up_keys_m": G.root_keys(lambda t: rootat(t)[0]),
          "edge_forward_m": edge, "drop_m": H}
    turning = [(ph, t0, t1) for ph, t0, t1, *_r in laid if ph.get("turns_per_s") or ph.get("turns")]
    if turning:
        def yaw(t):
            a = 0.0
            for ph, t0, t1 in turning:
                tau = min(max(t, t0), t1) - t0
                if ph.get("turns"):
                    a += _eased_turn(360.0 * float(ph["turns"]), t1 - t0, *ph.get("turn_ease_s", (0.0, 0.0)))(tau)
                else:
                    a += 360.0 * float(ph["turns_per_s"]) * tau
            return a
        rm["yaw_keys_deg"] = [[round(t, 6), round(v, 4)] for t, v in _thin([(t, yaw(t)) for t in ts], 0.01)]
    rm["note"] = ("code puts the root at forward_keys_m along its heading and up_keys_m above the ledge it set "
                  "off from (yaw_keys_deg, where given, turns it); the ledge's edge is edge_forward_m ahead of the "
                  "root's start and the clip is made for a drop of drop_m; fit says how code fits it to another "
                  "height. The clip never moves the root node")
    out = {k: v for k, v in c.items() if k in ("note", "made_for_m", "fit")}
    out.update({"seconds": round(T, 6), "sample_fps": RECIPE_FPS, "loop": False, "channels": chans, "root_motion": rm,
                "events": {k: round(v, 4) for k, v in G.events.items()},
                "contacts": [{"parts": ph.get("parts") or ph.get("stands_on"), "down_s": round(t0, 4),
                              "up_s": round(t1, 4)} for ph, t0, t1, *_r in laid if "stance" in ph]})
    fl = next(((ph, t0, t1, y0, y1) for ph, t0, t1, y0, y1, *_r in laid if ph.get("fit")), None)
    if fl:
        ph, t0, t1, y0, y1 = fl
        vx, vy = (float(x) for x in ph["launch_m_per_s"])
        out["hops"] = [{"from": ph.get("from"), "air_s": round(t1 - t0, 4),
                        "rise_m": round(vy * vy / (2 * g), 4), "length_m": round(vx * (t1 - t0), 4),
                        "landing_m_per_s": round(abs(vy - g * (t1 - t0)), 3)}]
    log(f"  {cname}: drop, {T:.3f} s, lowest point {worst[0] * 1000:+.2f} mm ({worst[1]} at {worst[2]} s); "
        + ", ".join(f"{k} {v:.3f}" for k, v in G.events.items()))
    return out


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
    """Put each clip's keys at their own times. The clips are keyed on whole frames of the scene's FPS, frame i
    holding clip fraction i / n with n = round(seconds x the clip's own sampling rate), so a clip whose length
    isn't a whole number of frames (Nugget's 0.55 s happy is 16.5) would end a little early, and a clip sampled
    faster than FPS (recipe clips, sample_fps) would be stretched. Each of its time accessors is scaled by
    seconds / (n / FPS), which puts every key at fraction x seconds and the last one at the clip's declared end.
    The exporter shares one time accessor between clips with the same number of keys, so a shared accessor that
    clips need scaled differently is copied first (appended to binc, a bytearray) and each clip scales its own.
    Returns the clips changed."""
    changed = []
    need = {}       # time accessor -> {factor: [sampler, ...]}
    for a in js.get("animations", []):
        meta = clips_meta.get(a.get("name"), {})
        seconds = meta.get("seconds")
        f = 1.0
        if seconds:
            n = max(2, int(round(float(seconds) * clip_fps(meta))))
            f = float(seconds) / (n / FPS)
        if abs(f - 1.0) < 1e-6:
            f = 1.0
        else:
            changed.append((a.get("name"), round(n / FPS, 4), float(seconds)))
        for smp in a.get("samplers", []):
            need.setdefault(smp["input"], {}).setdefault(round(f, 12), []).append(smp)
    scale = []
    for ai in sorted(need):
        by_f = need[ai]
        keep = 1.0 if 1.0 in by_f else min(by_f)
        for f in sorted(by_f):
            target = ai
            if f != keep:
                target = _copy_accessor(js, binc, ai)
                for smp in by_f[f]:
                    smp["input"] = target
            if f != 1.0:
                scale.append((target, f))
    for target, f in scale:
        T = _float_accessor(js, binc, target)
        T[:] = T * f
        acc = js["accessors"][target]
        acc["min"], acc["max"] = [float(T.min())], [float(T.max())]
        del T
    return changed


def _copy_accessor(js, binc, ai):
    """A copy of float accessor ai in its own new buffer view at the end of binc (a bytearray, extended in
    place; the buffer's byteLength follows). Returns the new accessor's index."""
    a = js["accessors"][ai]
    bv = js["bufferViews"][a["bufferView"]]
    k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    stride = bv.get("byteStride", 4 * k)
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    blob = b"".join(bytes(binc[off + i * stride:off + i * stride + 4 * k]) for i in range(a["count"]))
    binc.extend(b"\x00" * ((4 - len(binc) % 4) % 4))
    nb = {"buffer": bv.get("buffer", 0), "byteOffset": len(binc), "byteLength": len(blob)}
    binc.extend(blob)
    js["bufferViews"].append(nb)
    na = {key: val for key, val in a.items() if key not in ("bufferView", "byteOffset")}
    na["bufferView"] = len(js["bufferViews"]) - 1
    js["accessors"].append(na)
    js["buffers"][nb["buffer"]]["byteLength"] = len(binc)
    return len(js["accessors"]) - 1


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


# ================================================================================ sides (back-face culling)
# Every material is single-sided (glTF doubleSided false: engines cull back faces) unless a part needs two sides.
# A part is drawn the same either way when every shell of it is closed and wound outward: from outside, a line of
# sight always meets a front face first, so culling never shows a hole. Such a part is single-sided. A part with
# open edges (holes, slits, open tube ends) or faces wound against their neighbours (inside-out faces) would show
# holes with culling, so it keeps two sides until its module closes or rewinds it (the build warns), unless the
# spec says otherwise: parts.NAME.double_sided true or a reason (a part that is truly open, such as one thin
# sheet that must be seen from both sides) or false (the part's openings never show: checked with --cull-check).
SIDES_WELD_M = 1e-6      # vertices this close are one (glTF splits vertices along UV seams; their copies coincide)


def _index_accessor(js, binc, ai):
    a = js["accessors"][ai]
    bv = js["bufferViews"][a["bufferView"]]
    dt = {5125: "<u4", 5123: "<u2", 5121: "u1"}[a["componentType"]]
    return np.frombuffer(binc, dtype=dt, count=a["count"],
                         offset=bv.get("byteOffset", 0) + a.get("byteOffset", 0)).astype(np.int64)


def node_triangles(js, binc, mesh_index):
    """A mesh's triangles over all its primitives: (positions (n, 3) in the node's frame, triangles (m, 3),
    each triangle's primitive (m,))."""
    P, T, prim = [], [], []
    base = 0
    for pi, p in enumerate(js["meshes"][mesh_index]["primitives"]):
        if p.get("mode", 4) != 4:
            continue
        pos = np.array(_float_accessor(js, binc, p["attributes"]["POSITION"]), dtype=np.float64)
        idx = _index_accessor(js, binc, p["indices"]) if "indices" in p else np.arange(len(pos))
        t = idx.reshape(-1, 3) + base
        P.append(pos)
        T.append(t)
        prim.append(np.full(len(t), pi))
        base += len(pos)
    if not P:
        return np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), np.zeros(0, dtype=np.int64)
    return np.vstack(P), np.vstack(T), np.concatenate(prim)


def mesh_closure(P, T, eps=SIDES_WELD_M):
    """Whether a triangle mesh (positions P (n, 3) in metres, triangles T (m, 3)) is closed and wound outward,
    so back-face culling can never show a hole in it from outside. Vertices within eps are one; triangles that
    weld to a line are skipped. Returns {"closed", "open_edges" (edges with one face: holes and slits),
    "same_way_edges" (two faces run the edge the same way: one of them is wound inside out), "unpaired_edges"
    (other edges whose faces don't pair up), "inside_out_faces" (faces on such edges), "inside_out_cm2",
    "inside_out_shells" (closed shells wound inward), "holes": [{"edges", "around_cm", "at_m", "size_cm"}]
    (the open edges in connected runs, largest first), "flips": [{"faces", "cm2", "at_m"}]}."""
    out = {"closed": True, "open_edges": 0, "same_way_edges": 0, "unpaired_edges": 0, "inside_out_faces": 0,
           "inside_out_cm2": 0.0, "inside_out_shells": 0, "holes": [], "flips": []}
    if not len(T):
        return out
    key = np.round(P / eps).astype(np.int64)
    _, wi = np.unique(key, axis=0, return_inverse=True)
    wi = wi.reshape(-1)
    W = wi[T]
    W = W[(W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 0] != W[:, 2])]
    nv = int(wi.max()) + 1
    wpos = np.zeros((nv, 3))
    wpos[wi] = P
    a = np.concatenate([W[:, 0], W[:, 1], W[:, 2]])
    b = np.concatenate([W[:, 1], W[:, 2], W[:, 0]])
    tri_of = np.concatenate([np.arange(len(W))] * 3)
    lo, hi = np.minimum(a, b), np.maximum(a, b)
    ukey = lo * nv + hi
    fwd = (a < b).astype(np.int64)                    # this face runs the edge from its lower vertex up
    uk, inv, cnt = np.unique(ukey, return_inverse=True, return_counts=True)
    up = np.bincount(inv, weights=fwd, minlength=len(uk)).astype(np.int64)
    down = cnt - up
    bad = up != down
    open_e = cnt == 1
    same = (cnt == 2) & bad
    other = bad & ~open_e & ~same
    out["open_edges"] = int(open_e.sum())
    out["same_way_edges"] = int(same.sum())
    out["unpaired_edges"] = int(other.sum())
    flip_tri = np.unique(tri_of[(same | other)[inv]])
    if len(flip_tri):
        A, B_, C = wpos[W[flip_tri, 0]], wpos[W[flip_tri, 1]], wpos[W[flip_tri, 2]]
        ar = 0.5 * np.linalg.norm(np.cross(B_ - A, C - A), axis=1)
        out["inside_out_faces"] = int(len(flip_tri))
        out["inside_out_cm2"] = round(float(ar.sum() * 1e4), 3)
        out["flips"] = _clusters(wpos, W[flip_tri], ar * 1e4)
    # shells (faces joined through their vertices) and their signed volume: a closed shell wound inward has
    # negative volume, so culling would hide all of it from outside
    parent = np.arange(nv)

    def find(x):
        r = x
        while parent[r] != r:
            r = parent[r]
        while parent[x] != r:
            parent[x], x = r, parent[x]
        return r
    for t in W.tolist():
        ra, rb, rc = find(t[0]), find(t[1]), find(t[2])
        parent[rb] = ra
        parent[find(rc)] = ra
    roots = np.array([find(x) for x in W[:, 0].tolist()])
    vol6 = np.einsum("ij,ij->i", wpos[W[:, 0]], np.cross(wpos[W[:, 1]], wpos[W[:, 2]]))
    for r in np.unique(roots).tolist():
        sel = roots == r
        if not (bad[inv] & sel[tri_of]).any() and vol6[sel].sum() < -1e-12:
            out["inside_out_shells"] += 1
    if open_e.any():
        e_lo, e_hi = uk[open_e] // nv, uk[open_e] % nv
        out["holes"] = _edge_runs(wpos, e_lo, e_hi)
    out["closed"] = not bad.any() and out["inside_out_shells"] == 0
    return out


def _edge_runs(wpos, ea, eb):
    """Open edges grouped into connected runs: [{"edges", "around_cm" (their length), "at_m", "size_cm"}]."""
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for u, v in zip(ea.tolist(), eb.tolist()):
        parent[find(u)] = find(v)
    groups = {}
    for u, v in zip(ea.tolist(), eb.tolist()):
        groups.setdefault(find(u), []).append((u, v))
    runs = []
    for es in groups.values():
        vs = sorted({x for e in es for x in e})
        pts = wpos[vs]
        length = sum(float(np.linalg.norm(wpos[u] - wpos[v])) for u, v in es)
        runs.append({"edges": len(es), "around_cm": round(length * 100, 2),
                     "at_m": [round(float(x), 4) for x in (pts.max(0) + pts.min(0)) / 2],
                     "size_cm": [round(float(x) * 100, 2) for x in pts.max(0) - pts.min(0)]})
    runs.sort(key=lambda r: (-r["around_cm"], r["at_m"]))
    return runs


def _clusters(wpos, W, area_cm2, reach_m=0.01):
    """Faces grouped by place (within reach_m of each other): [{"faces", "cm2", "at_m"}], largest first."""
    c = wpos[W].mean(1)
    left = list(range(len(c)))
    out = []
    while left:
        seed = left[0]
        group = [seed]
        rest = []
        for i in left[1:]:
            (group if np.linalg.norm(c[i] - c[seed]) < reach_m else rest).append(i)
        left = rest
        g = np.array(group)
        out.append({"faces": len(g), "cm2": round(float(area_cm2[g].sum()), 3),
                    "at_m": [round(float(x), 4) for x in c[g].mean(0)]})
    out.sort(key=lambda r: (-r["cm2"], r["at_m"]))
    return out


def _node_world(js):
    """Each node's world matrix (4x4) from the glTF node tree, in glTF axes."""
    def local(n):
        M = np.eye(4)
        if "matrix" in n:
            return np.array(n["matrix"], dtype=np.float64).reshape(4, 4).T
        x, y, z, w = n.get("rotation", [0, 0, 0, 1])
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        M[:3, :3] = R * np.array(n.get("scale", [1, 1, 1]))
        M[:3, 3] = n.get("translation", [0, 0, 0])
        return M
    parent = {}
    for i, n in enumerate(js["nodes"]):
        for c in n.get("children", []):
            parent[c] = i
    out = {}

    def world(i):
        if i not in out:
            out[i] = (world(parent[i]) if i in parent else np.eye(4)) @ local(js["nodes"][i])
        return out[i]
    for i in range(len(js["nodes"])):
        world(i)
    return out


def part_sides(ctx, js, binc):
    """Check every drawn part's closure (mesh_closure, on the triangles the file holds) and decide its sides:
    the spec's parts.NAME.double_sided when given, else two sides exactly when the part is not closed. Returns
    {part: {"double_sided": bool, "why": text, "closure": {...}}}."""
    W = _node_world(js)
    out = {}
    for i, n in enumerate(js["nodes"]):
        name = n.get("name", "")
        if "mesh" not in n or name.endswith(".collision"):
            continue
        P, T, _ = node_triangles(js, binc, n["mesh"])
        c = mesh_closure(P, T)
        M = W[i]
        for d in c["holes"] + c["flips"]:      # places in the root's frame (game metres), as the README gives them
            d["at_m"] = [round(float(x), 4) for x in (M[:3, :3] @ np.array(d["at_m"]) + M[:3, 3])]
        given = (ctx.spec["parts"].get(name) or {}).get("double_sided")
        if given is None:
            two = not c["closed"]
            why = ("closed and wound outward: culling never shows a hole" if not two else
                   "would show holes with back-face culling: " + closure_words(c))
        else:
            two = bool(given)
            why = (given if isinstance(given, str) else
                   "the spec's double_sided" + (" (" + closure_words(c) + ")" if not c["closed"] else ""))
        out[name] = {"double_sided": two, "why": why, "closure": c}
    return out


def closure_words(c):
    """What keeps a part from being closed, in words (places in the root's frame, game metres)."""
    bits = []
    if c["open_edges"]:
        h = c["holes"]
        big = h[0]
        bits.append(f"{c['open_edges']} open edges in {len(h)} run{'s' if len(h) > 1 else ''} (the longest "
                    f"{big['around_cm']} cm, at {big['at_m']} m)")
    if c["inside_out_faces"]:
        f = c["flips"][0]
        bits.append(f"{c['inside_out_faces']} faces that don't pair up with a neighbour: wound inside out, or on "
                    f"edges shared by three or more faces ({c['inside_out_cm2']} cm2; the most at {f['at_m']} m)")
    if c["inside_out_shells"]:
        bits.append(f"{c['inside_out_shells']} closed shells wound inward")
    return "; ".join(bits) or "closed"


def facet_angles(js, binc, mesh_index, eps=SIDES_WELD_M):
    """How faceted a part's smooth surface is, which shows most on its outline: the bend between neighbouring
    faces across every edge that is meant to look smooth (the same normal on both sides at both ends: not a hard
    edge, though it may be a UV seam). Returns {"edges", "p50_deg", "p95_deg", "max_deg", "over_15_pct" (share
    of those edges' length bending more than 15 degrees), "at_m" (the middle of the worst edge, in the node's
    frame)} or None."""
    P, N, T = [], [], []
    base = 0
    for p in js["meshes"][mesh_index]["primitives"]:
        if p.get("mode", 4) != 4 or "NORMAL" not in p["attributes"]:
            continue
        pos = np.array(_float_accessor(js, binc, p["attributes"]["POSITION"]), dtype=np.float64)
        nrm = np.array(_float_accessor(js, binc, p["attributes"]["NORMAL"]), dtype=np.float64)
        idx = _index_accessor(js, binc, p["indices"]) if "indices" in p else np.arange(len(pos))
        P.append(pos)
        N.append(nrm)
        T.append(idx.reshape(-1, 3) + base)
        base += len(pos)
    if not P:
        return None
    P, N, T = np.vstack(P), np.vstack(N), np.vstack(T)
    _, wi = np.unique(np.round(P / eps).astype(np.int64), axis=0, return_inverse=True)
    wi = wi.reshape(-1)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    area = np.linalg.norm(fn, axis=1)
    good = area > 1e-14
    fn[good] /= area[good, None]
    edges = {}
    for t in np.nonzero(good)[0].tolist():
        tri = T[t]
        for k in range(3):
            a, b = int(tri[k]), int(tri[(k + 1) % 3])
            wa, wb = int(wi[a]), int(wi[b])
            if wa == wb:
                continue
            key = (wa, wb) if wa < wb else (wb, wa)
            ends = (a, b) if wa < wb else (b, a)
            edges.setdefault(key, []).append((t, ends))
    ang, length, mids = [], [], []
    for (wa, wb), uses in edges.items():
        if len(uses) != 2:
            continue
        (t1, (a1, b1)), (t2, (a2, b2)) = uses
        if N[a1] @ N[a2] < 0.9998 or N[b1] @ N[b2] < 0.9998:     # a hard edge: its sides are meant to differ
            continue
        ang.append(math.degrees(math.acos(max(-1.0, min(1.0, float(fn[t1] @ fn[t2]))))))
        length.append(float(np.linalg.norm(P[a1] - P[b1])))
        mids.append((P[a1] + P[b1]) / 2)
    if not ang:
        return None
    ang, length = np.array(ang), np.array(length)
    order = np.argsort(ang)
    cum = np.cumsum(length[order]) / length.sum()
    pct = lambda q: float(ang[order][min(np.searchsorted(cum, q), len(ang) - 1)])
    worst = int(np.argmax(ang))
    return {"edges": int(len(ang)), "p50_deg": round(pct(0.5), 1), "p95_deg": round(pct(0.95), 1),
            "max_deg": round(float(ang.max()), 1),
            "over_15_pct": round(float(length[ang > 15].sum() / length.sum() * 100), 1),
            "at_m": [round(float(x), 4) for x in mids[worst]]}


def apply_sides(js, sides):
    """Set each material's doubleSided from the parts that use it. A material used by single- and double-sided
    parts alike is split: the single-sided parts keep it, the others get a double-sided copy named
    NAME-two-sided (the same textures, so no bytes are added). Each double-sided material's extras say for
    which parts and why. Returns the names of the double-sided materials."""
    mats = js.get("materials", [])
    users = {}
    for n in js["nodes"]:
        name = n.get("name", "")
        if "mesh" not in n or name not in sides:
            continue
        for p in js["meshes"][n["mesh"]]["primitives"]:
            if "material" in p:
                users.setdefault(p["material"], {}).setdefault(sides[name]["double_sided"], []).append(name)
    twin = {}
    for mi in sorted(users):
        by = users[mi]
        m = mats[mi]
        if True in by and False in by:
            t = json.loads(json.dumps(m))
            t["name"] = m.get("name", f"material-{mi}") + "-two-sided"
            twin[mi] = len(mats)
            mats.append(t)
        m["doubleSided"] = bool(by.get(True)) and not by.get(False)
        if not m["doubleSided"]:
            m.pop("doubleSided")             # false is glTF's default
    for mi in twin.values():
        mats[mi]["doubleSided"] = True
    now = {}
    for n in js["nodes"]:
        name = n.get("name", "")
        if "mesh" not in n or name not in sides:
            continue
        for p in js["meshes"][n["mesh"]]["primitives"]:
            if "material" not in p:
                continue
            if sides[name]["double_sided"] and p["material"] in twin:
                p["material"] = twin[p["material"]]
            now.setdefault(p["material"], set()).add(name)
    two = []
    for mi, m in enumerate(mats):
        if not m.get("doubleSided"):
            continue
        parts = sorted(nm for nm in now.get(mi, ()) if sides[nm]["double_sided"])
        if parts:
            m.setdefault("extras", {})["double_sided_for"] = {nm: sides[nm]["why"] for nm in parts}
        two.append(m.get("name"))
    return two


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
    sides = part_sides(ctx, js, binc)
    two_sided = apply_sides(js, sides)
    ctx.meta["sides"] = sides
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
        # where the file came from, with no date or time in it, so a rebuild on any day writes the same bytes
        # (the lead's ruling L12): the tool's own version, and the spec's if it gives one
        "kit": dict({"tool": "tools/art/gearling_kit.py", "version": KIT_VERSION,
                     "spec": os.path.relpath(spec["_path"], REPO) if spec["_path"].startswith(REPO) else spec["_path"],
                     "design_scale": GAME_SCALE},
                    **({"spec_version": spec["version"]} if "version" in spec else {})),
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
    # each part's triangles, how faceted its smooth surface is (the bend between neighbouring faces: what shows on
    # its outline; see refine and decimate) and its sides
    mesh_of = {n.get("name"): n["mesh"] for n in js["nodes"] if "mesh" in n}
    facets = {}
    for n in sorted(visible, key=lambda k: -visible[k]):
        fa = facet_angles(js, binc, mesh_of[n]) if n in mesh_of else None
        facets[n] = fa
        bend = (f"bend p50 {fa['p50_deg']:>4.1f} p95 {fa['p95_deg']:>4.1f} max {fa['max_deg']:>5.1f} deg, "
                f"{fa['over_15_pct']:>4.1f}% over 15" if fa else "")
        side = ("two-sided" if sides[n]["double_sided"] else "one side ") if n in sides else ""
        log(f"  {n:<16} {visible[n]:>6} tris  {side}  {bend}")
    auto = sorted(n for n, s in sides.items() if s["double_sided"] and
                  (spec["parts"].get(n) or {}).get("double_sided") is None)
    for n in sorted(n for n, s in sides.items() if s["double_sided"]):
        log(f"sides: {n} is two-sided: {sides[n]['why']}")
    log(f"sides: double-sided materials {two_sided or 'none'}")
    if auto:
        p.warn(f"{len(auto)} part{'s keep' if len(auto) > 1 else ' keeps'} two sides because back-face culling could "
               f"show holes in {'them' if len(auto) > 1 else 'it'}: {', '.join(auto)} (the log's 'sides:' lines say "
               f"where; --cull-check says whether any pose and view shows one). Close or rewind them in the module "
               f"(MeshEdit), or set parts.NAME.double_sided in the spec")
    return {"bytes": size, "triangles": total, "triangles_by_node": tris, "images": images, "animations": names,
            "validator": counts, "sides": {n: s["double_sided"] for n, s in sides.items()}, "facets": facets}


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
    ctx.scaled = True        # Blender units are game metres from here on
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
    for rb in spec.get("rebake") or []:
        unknown = set(rb) - {"parts", "px_per_cm", "match", "source", "name", "angle_deg", "margin_px",
                             "supersample", "size"}
        if unknown or not rb.get("parts"):
            raise SpecError(f"rebake entry {rb}: needs parts; unknown keys {sorted(unknown)}")
        missing = [p for p in rb["parts"] if p not in ctx.parts]
        if missing:
            raise SpecError(f"rebake: no parts {missing}")
        rebake(ctx, rb["parts"], **{k: v for k, v in rb.items() if k != "parts"})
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


# The light the renders are judged in is the game's own (the lead's ruling L3, 2026-11-02): the shared day-sky
# map every team lights the game with (kit/assets/env/day-sky.hdr, made by tools/art/make_sky.py) as the world,
# the one sun that goes with it (kit/assets/env/day-sky.json: 50 degrees up, from the roost's front left) and
# Khronos PBR Neutral tone mapping at exposure 1, the curve three.js calls NeutralToneMapping. Khronos PBR Neutral
# keeps the designs' light, bright colour words (Dandy's sunflower, Wag's sky blue, Tock's lavender) close to
# their reference images, where AgX washed them out (critic finding DC-03, 2026-11-01).
VIEW_TRANSFORM = "Khronos PBR Neutral"
ENV_MAP = os.path.join(REPO, "kit", "assets", "env", "day-sky.hdr")
ENV_META = os.path.join(REPO, "kit", "assets", "env", "day-sky.json")
# The map's centre column faces glTF +Z (Blender -Y); Blender's equirectangular lookup puts a map's centre at +X,
# so the world turns its lookup 90 degrees about Z (checked by rendering the map back through the world).
ENV_TURN_DEG = 90.0


class Rig:
    """Camera, the game's light (the shared day-sky map and its sun), floor and text for the renders. A view
    turns the model's root rather than the camera, like a turntable, so every view is lit the same way: the sun
    from the camera's front left, as the roost camera sees the roost."""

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
        with open(ENV_META) as f:
            env = json.load(f)
        sun = env["sun"]
        ld = bpy.data.lights.new("kit-sun", "SUN")
        ld.energy = sun["intensity_irradiance"]          # irradiance on a surface facing it, the map's units
        ld.color = sun["colour_linear"]
        ld.angle = math.radians(env["sky_model"]["sun_size"])
        o = link(bpy.data.objects.new("kit-sun", ld))
        o.rotation_mode = "QUATERNION"
        x, y, z = sun["direction_to_sun"]                 # glTF axes; a sun lamp shines down its own -Z
        o.rotation_quaternion = Vector((x, -z, y)).to_track_quat("Z", "Y")
        me = bpy.data.meshes.new("kit-floor")
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=15.0)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(plain_material("kit-floor", hex_rgb("#E6E0D5"), 0.95))
        self.floor = link(bpy.data.objects.new("kit-floor", me))
        self.world = bpy.data.worlds.new("kit-world")
        self.world.use_nodes = True
        nt = self.world.node_tree
        tex = nt.nodes.new("ShaderNodeTexEnvironment")
        tex.image = bpy.data.images.load(ENV_MAP, check_existing=True)
        try:
            tex.image.colorspace_settings.name = "Linear Rec.709"
        except TypeError:
            pass
        turn = nt.nodes.new("ShaderNodeMapping")
        turn.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(ENV_TURN_DEG))
        nt.links.new(nt.nodes.new("ShaderNodeTexCoord").outputs["Generated"], turn.inputs["Vector"])
        nt.links.new(turn.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], nt.nodes["Background"].inputs["Color"])
        nt.nodes["Background"].inputs["Strength"].default_value = 1.0
        try:
            self.world.sun_threshold = 0.0     # EEVEE: the whole map stays environment light, as in the engines
        except AttributeError:
            pass
        self.white = bpy.data.worlds.new("kit-white")
        self.white.use_nodes = True
        self.white.node_tree.nodes["Background"].inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        self.white.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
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
        vs = self.sc.view_settings
        vs.view_transform = VIEW_TRANSFORM
        vs.look = "None"
        vs.exposure = 0.0
        vs.gamma = 1.0
        self.sc.world = self.world
        self.floor.hide_render = False
        bpy.context.view_layer.material_override = None
        self.silhouette = False

    def silhouette_mode(self):
        self.sc.view_settings.view_transform = "Standard"
        self.sc.world = self.white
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


# ========================================================================================= culling check
# --cull-check DIR: where back-face culling would show a hole or a see-through gap, in every pose: at rest and
# through every clip (the perch clip ends in the perch pose), seen from all round, from above and from below.
# For each pose and view, Workbench draws every face in its own colour with culling off, so each pixel names the
# face a line of sight meets first. Where that face looks away from the camera, culling drops it and shows what
# is behind: a few rays per patch of such pixels find how far behind the next face that looks toward the camera
# is, or that nothing is (see-through). Patches under CULL_SPECK_PX pixels, or that uncover something nearer than
# CULL_GAP_M, change nothing a player could see (two faces meeting edge-on on an outline) and are only counted.
# The rest become places on their parts, each with its worst pose and view. cull.json lists them; cull_N.png
# shows each one: the whole view (a box round the place), as shipped, with every material single-sided, and
# where (red). It checks the exported file, so a module's fix can be checked straight after a build; --glb
# checks a file without building. Every clip is sampled on its own: check again after clips change.
CULL_AZ = tuple(range(0, 360, 30))
CULL_EL = (-35, -15, 0, 15, 35, 60, 85)
CULL_SAMPLES = 12          # poses per clip, its first frame to its last
CULL_PX = 384              # the face-id renders: about a millimetre a pixel on a Gearling
CULL_SPECK_PX = 4          # patches smaller than this are specks
CULL_GAP_M = 0.0015        # culling must uncover something at least this far behind (game metres) to show
CULL_PLACE_M = 0.015       # hole faces closer than this (game metres) are one place
CULL_RAYS = 24             # rays per patch to find what culling uncovers
CULL_ROWS = 6              # places per sheet
CULL_SHEETS = 3            # sheets at most; cull.json lists every place


def _cull_table(objs):
    """Each mesh's faces with an id colour each (a face-corner colour attribute: ids from 1, 0 is the
    background), and the faces' normals, centres and areas, the vertices and the triangles, in the mesh's
    own frame."""
    def get(coll, attr, n, dt=np.float64):
        a = np.empty(n, dtype=dt)
        coll.foreach_get(attr, a)
        return a
    table = []
    base = 1
    for o in objs:
        me = o.data
        nf = len(me.polygons)
        if not nf:
            continue
        start = get(me.polygons, "loop_start", nf, np.int64)
        total = get(me.polygons, "loop_total", nf, np.int64)
        face_of_loop = np.zeros(len(me.loops), dtype=np.int64)
        for i, (s, t) in enumerate(zip(start.tolist(), total.tolist())):
            face_of_loop[s:s + t] = i
        g = face_of_loop + base
        col = np.ones((len(g), 4), dtype=np.float32)
        for k in range(3):
            col[:, k] = ((g >> (8 * k)) & 255) / 255.0
        a = me.color_attributes.get("kit-face-id") or me.color_attributes.new("kit-face-id", "BYTE_COLOR", "CORNER")
        a.data.foreach_set("color_srgb", col.ravel())
        me.color_attributes.active_color = a
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        table.append({"obj": o, "name": o.name, "base": base, "n": nf,
                      "nrm": get(me.polygons, "normal", nf * 3).reshape(-1, 3),
                      "ctr": get(me.polygons, "center", nf * 3).reshape(-1, 3),
                      "area": get(me.polygons, "area", nf),
                      "co": get(me.vertices, "co", len(me.vertices) * 3).reshape(-1, 3),
                      "tris": get(me.loop_triangles, "vertices", nt * 3, np.int64).reshape(-1, 3),
                      "tri_face": get(me.loop_triangles, "polygon_index", nt, np.int64)})
        base += nf
    return table, base


def _cull_ids(rig, on):
    """on: Workbench drawing each face's id colour exactly (flat, no anti-aliasing or dither, both sides, no
    floor or text); off: back to the Rig's EEVEE in the game's light."""
    sc = rig.sc
    if on:
        sc.render.engine = "BLENDER_WORKBENCH"
        sh = sc.display.shading
        sh.light = "FLAT"
        sh.color_type = "VERTEX"
        for k in ("show_backface_culling", "show_cavity", "show_object_outline", "show_specular_highlight",
                  "show_xray", "show_shadows", "use_dof"):
            if hasattr(sh, k):
                setattr(sh, k, False)
        sc.display.render_aa = "OFF"
        sc.render.dither_intensity = 0.0
        sc.render.film_transparent = True
        sc.render.image_settings.color_mode = "RGBA"
        vs = sc.view_settings
        vs.view_transform, vs.look, vs.exposure, vs.gamma = "Standard", "None", 0.0, 1.0
        rig.floor.hide_render = True
        rig.stamp(None)
        return
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.render.dither_intensity = 1.0
    sc.render.film_transparent = False
    sc.render.image_settings.color_mode = "RGB"
    rig.normal_mode()


def _cull_id_render(rig, path):
    """The face ids the camera sees, an (h, w) array, top row first (0 where nothing is)."""
    rig.sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    b = np.round(load_png(path) * 255.0).astype(np.int64)
    gid = b[..., 0] | (b[..., 1] << 8) | (b[..., 2] << 16)
    gid[b[..., 3] < 128] = 0
    return gid


def _cull_back(table, nid, d):
    """Which faces look away from the camera (d points from the model to it), as the meshes stand now: the
    glTF front face, from the winding (a mirroring transform flips it, as glTF says)."""
    back = np.zeros(nid, dtype=bool)
    dd = np.array(d, dtype=np.float64)
    for e in table:
        M = np.array(e["obj"].matrix_world, dtype=np.float64)[:3, :3]
        back[e["base"]:e["base"] + e["n"]] = e["nrm"] @ np.linalg.solve(M, dd) < 0.0
    return back


def _cull_bvh(table):
    """The meshes as they stand now: a BVH tree of their triangles, each triangle's face id and front normal."""
    V, T, F, N = [], [], [], []
    off = 0
    for e in table:
        M = np.array(e["obj"].matrix_world, dtype=np.float64)
        V.append(e["co"] @ M[:3, :3].T + M[:3, 3])
        T.append(e["tris"] + off)
        F.append(e["tri_face"] + e["base"])
        N.append(e["nrm"][e["tri_face"]] @ np.linalg.inv(M[:3, :3]))
        off += len(e["co"])
    bvh = BVHTree.FromPolygons(np.vstack(V).tolist(), np.vstack(T).tolist(), all_triangles=True)
    return bvh, np.concatenate(F), np.vstack(N)


def _cull_behind(bvh, F, N, o, u):
    """Along a line of sight (origin o, unit direction u): when the first face it meets looks away, (how far
    behind it the next face that looks toward the camera is, inf when there is none; that face's id or 0),
    else None."""
    hit = bvh.ray_cast(o, u)
    U = np.array(u)
    if hit[0] is None or N[hit[2]] @ U <= 0.0:
        return None
    first = loc = hit[0]
    for _ in range(32):
        hit = bvh.ray_cast(loc + u * 1e-5, u)
        if hit[0] is None:
            return math.inf, 0
        loc = hit[0]
        if N[hit[2]] @ U < 0.0:
            return (loc - first).length, int(F[hit[2]])
    return math.inf, 0


def _patches(mask):
    """8-connected patches of a boolean image: [(rows, cols)], largest first."""
    rr, cc = np.nonzero(mask)
    n = len(rr)
    if not n:
        return []
    h, w = mask.shape
    at = np.full(mask.shape, -1, dtype=np.int64)
    at[rr, cc] = np.arange(n)
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for dr, dc in ((0, 1), (1, -1), (1, 0), (1, 1)):
        r2, c2 = rr + dr, cc + dc
        ok = (r2 < h) & (c2 >= 0) & (c2 < w)
        i = np.nonzero(ok)[0]
        j = at[r2[ok], c2[ok]]
        for a, b in zip(i[j >= 0].tolist(), j[j >= 0].tolist()):
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[rb] = ra
    roots = np.array([find(x) for x in range(n)])
    _, inv = np.unique(roots, return_inverse=True)
    order = np.argsort(inv, kind="stable")
    groups = np.split(order, np.cumsum(np.bincount(inv))[:-1])
    out = [(rr[g], cc[g]) for g in groups]
    out.sort(key=lambda p: -len(p[0]))
    return out


def _near_groups(P, reach):
    """Points joined when within reach of each other (in chains): a group number per point."""
    n = len(P)
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    cells = {}
    for i, c in enumerate(map(tuple, np.floor(P / reach).astype(np.int64).tolist())):
        cells.setdefault(c, []).append(i)
    for (x, y, z), members in cells.items():
        near = np.array([j for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
                         for j in cells.get((x + dx, y + dy, z + dz), ())])
        for i in members:
            for j in near[np.linalg.norm(P[near] - P[i], axis=1) < reach].tolist():
                ri, rj = find(i), find(j)
                if ri != rj:
                    parent[rj] = ri
    _, lab = np.unique([find(i) for i in range(n)], return_inverse=True)
    return lab.reshape(-1)


def _resample(img, r0, r1, c0, c1, n):
    """The window rows r0..r1, cols c0..c1 of an image, as n x n pixels (nearest)."""
    rows = np.clip((r0 + (np.arange(n) + 0.5) * (r1 - r0) / n).astype(int), 0, img.shape[0] - 1)
    cols = np.clip((c0 + (np.arange(n) + 0.5) * (c1 - c0) / n).astype(int), 0, img.shape[1] - 1)
    return img[rows][:, cols].copy()


def _box(img, r0, r1, c0, c1, rgb=(0.9, 0.1, 0.1), t=2):
    out = img.copy()
    r0, r1, c0, c1 = (max(0, min(v, lim - 1)) for v, lim in ((r0, img.shape[0]), (r1, img.shape[0]),
                                                                 (c0, img.shape[1]), (c1, img.shape[1])))
    for rs, cs in ((slice(r0, r0 + t), slice(c0, c1 + 1)), (slice(r1 - t + 1, r1 + 1), slice(c0, c1 + 1)),
                   (slice(r0, r1 + 1), slice(c0, c0 + t)), (slice(r0, r1 + 1), slice(c1 - t + 1, c1 + 1))):
        out[rs, cs, :3] = rgb
    return out


def cull_check(glb, outdir, spec, problems, size=CULL_PX):
    """Find where back-face culling would show holes in an exported Gearling (see the section's note). Writes
    cull.json and cull_N.png in outdir; an error for each place on a part that is single-sided in the file
    (the file shows that hole), a note for each on a two-sided part (what to close before it can be
    single-sided). Returns the places."""
    os.makedirs(outdir, exist_ok=True)
    frames = os.path.join(outdir, ".frames")
    os.makedirs(frames, exist_ok=True)
    for f in os.listdir(outdir):
        if re.match(r"^cull_\d+\.png$", f):
            os.remove(os.path.join(outdir, f))
    t0 = time.time()
    st = Stage(glb, size)
    rig = st.rig
    js, binc = read_glb(glb)
    objs = [o for o in st.meshes if len(o.data.polygons)]
    table, nid = _cull_table(objs)
    part_of = np.zeros(nid, dtype=np.int64)
    for k, e in enumerate(table):
        part_of[e["base"]:e["base"] + e["n"]] = k
    mats = js.get("materials", [])
    two_sided, closure = {}, {}
    Wn = _node_world(js)
    for i, n in enumerate(js["nodes"]):
        if "mesh" not in n:
            continue
        prims = js["meshes"][n["mesh"]]["primitives"]
        two_sided[n.get("name")] = any(mats[p["material"]].get("doubleSided", False) for p in prims if "material" in p)
        c = mesh_closure(*node_triangles(js, binc, n["mesh"])[:2])
        for d in c["holes"]:
            d["at_m"] = [round(float(x), 4) for x in (Wn[i][:3, :3] @ np.array(d["at_m"]) + Wn[i][:3, 3])]
        closure[n.get("name")] = c
    clips_meta = st.extras.get("clips") or {}
    poses = [("rest", 0.0)]
    for anim in js.get("animations", []):
        clip = anim.get("name")
        sec = float((clips_meta.get(clip) or {}).get("seconds") or (anim.get("extras") or {}).get("seconds") or 1.0)
        poses += [(clip, round(sec * i / (CULL_SAMPLES - 1), 4)) for i in range(CULL_SAMPLES)]
    views = [(az, el) for el in CULL_EL for az in CULL_AZ]

    def set_pose(pi):
        clip, t = poses[pi]
        if clip == "rest":
            st.to_rest()
        else:
            st.pose(clip, t)
    pts = rig.points(objs)
    path = os.path.join(frames, "ids.png")
    _cull_ids(rig, True)
    rig.resolution(size)
    kept, specks, near = [], {}, {}
    seen_any = np.zeros(nid, dtype=bool)        # faces some view of some pose shows (their front side)
    for pi in range(len(poses)):
        set_pose(pi)
        rig.view(0, 0, pts)                 # the root unturned: the frame the rays are traced in
        W0 = st.root.matrix_world.copy() if st.root is not None else Matrix.Identity(4)
        bvh, F, N = _cull_bvh(table)
        for az, el in views:
            rig.view(az, el, pts, 1.05)
            gid = _cull_id_render(rig, path)
            back = _cull_back(table, nid, rig.d)
            seen_any[gid[(gid > 0) & ~back[gid]]] = True
            H = back[gid] & (gid > 0)
            if not H.any():
                continue
            Wv = st.root.matrix_world if st.root is not None else Matrix.Identity(4)
            Tinv = W0 @ Wv.inverted()
            u0 = (Tinv.to_3x3() @ -rig.d).normalized()
            px_m = rig.S / size
            for rr, cc in _patches(H):
                ids = gid[rr, cc]
                ks, kc = np.unique(part_of[ids], return_counts=True)
                k = int(ks[np.argmax(kc)])
                name = table[k]["name"]
                if len(rr) < CULL_SPECK_PX:
                    specks[name] = specks.get(name, 0) + 1
                    continue
                gaps, behind = [], []
                for j in np.linspace(0, len(rr) - 1, min(CULL_RAYS, len(rr))).astype(int).tolist():
                    x = ((cc[j] + 0.5) / size - 0.5) * rig.S
                    y = (0.5 - (rr[j] + 0.5) / size) * rig.S
                    o = Tinv @ (rig.cam.location + rig.right * float(x) + rig.up * float(y))
                    got = _cull_behind(bvh, F, N, o, u0)
                    if got is not None:
                        gaps.append(got[0])
                        behind.append(got[1])
                if not gaps or float(np.median(gaps)) < CULL_GAP_M:
                    near[name] = near.get(name, 0) + 1
                    continue
                far = [b for g, b in zip(gaps, behind) if g >= CULL_GAP_M]
                shows = max(set(far), key=far.count)
                fid, fcount = np.unique(ids, return_counts=True)
                kept.append({"pose": pi, "az": az, "el": el, "px": int(len(rr)), "px_m": px_m, "part": k,
                             "ids": fid, "counts": fcount,
                             "gap_mm": round(float(np.median(gaps)) * 1000, 1) if np.isfinite(np.median(gaps))
                             else None,
                             "shows": "see-through" if shows == 0 else table[int(part_of[shows])]["name"]})
    log(f"cull check: {len(poses)} poses x {len(views)} views in {time.time() - t0:.0f} s, {len(kept)} patches")
    # places: the hole faces of each part, grouped by where they are (at rest, in the root's frame)
    st.to_rest()
    rig.view(0, 0, pts)
    Wr = (st.root.matrix_world if st.root is not None else Matrix.Identity(4)).inverted()
    places = []
    for k, e in enumerate(table):
        mine = [p for p in kept if p["part"] == k]
        if not mine:
            continue
        faces = np.unique(np.concatenate([p["ids"] for p in mine]))
        faces = faces[part_of[faces] == k]
        if not len(faces):
            continue
        M = np.array(Wr @ e["obj"].matrix_world, dtype=np.float64)
        Pw = e["ctr"][faces - e["base"]] @ M[:3, :3].T + M[:3, 3]
        Pg = np.stack([Pw[:, 0], Pw[:, 2], -Pw[:, 1]], 1)      # glTF axes: y up, z forward
        lab = _near_groups(Pg, CULL_PLACE_M)
        place_of = dict(zip(faces.tolist(), lab.tolist()))
        per = [dict() for _ in range(int(lab.max()) + 1)]
        shows = [dict() for _ in per]
        for p in mine:
            for f, c in zip(p["ids"].tolist(), p["counts"].tolist()):
                q = place_of.get(f)
                if q is None:
                    continue
                key = (p["pose"], p["az"], p["el"])
                per[q][key] = per[q].get(key, (0, p["px_m"]))
                per[q][key] = (per[q][key][0] + c, p["px_m"])
                shows[q][p["shows"]] = shows[q].get(p["shows"], 0) + c
        for q in range(len(per)):
            seen = {v: (px, pm) for v, (px, pm) in per[q].items() if px >= CULL_SPECK_PX}
            if not seen:
                continue
            sel = lab == q
            wa = e["area"][faces[sel] - e["base"]]
            centre = (Pg[sel] * wa[:, None]).sum(0) / max(float(wa.sum()), 1e-12)
            (wp, waz, wel), (wpx, wpm) = max(seen.items(), key=lambda kv: (kv[1][0] * kv[1][1] ** 2, kv[0]))
            clip, t = poses[wp]
            runs = [h for h in closure.get(e["name"], {}).get("holes", [])
                    if np.linalg.norm(np.array(h["at_m"]) - centre) < 0.06]
            runs.sort(key=lambda h: float(np.linalg.norm(np.array(h["at_m"]) - centre)))
            places.append({
                "part": e["name"], "single_sided_in_file": not two_sided.get(e["name"], False),
                "at_m": [round(float(v), 4) for v in centre],
                "size_cm": [round(float(v) * 100, 1) for v in Pg[sel].max(0) - Pg[sel].min(0)],
                "faces": int(sel.sum()),
                "shows": max(shows[q], key=shows[q].get),
                "worst": {"pose": clip, "t": t, "az": waz, "el": wel, "view": view_name(waz), "px": int(wpx),
                          "cm2": round(wpx * wpm * wpm * 1e4, 2)},
                "views_showing": len(seen), "of": len(poses) * len(views),
                "at_rest": any(poses[v[0]][0] == "rest" for v in seen),
                "clips": sorted({poses[v[0]][0] for v in seen} - {"rest"}),
                "elevations": sorted({v[2] for v in seen}),
                "open_edges_near": runs[0] if runs else None,
                "_ids": faces[sel], "_k": k})
    places.sort(key=lambda q: (not q["single_sided_in_file"], -q["worst"]["cm2"], q["part"], q["at_m"]))
    # pictures: each place in its worst pose and view
    rows = []
    big = size * 2
    cell = 300
    for n, q in enumerate(places[:CULL_ROWS * CULL_SHEETS], 1):
        w = q["worst"]
        set_pose(poses.index((w["pose"], w["t"])))
        _cull_ids(rig, True)
        rig.resolution(big)
        rig.view(w["az"], w["el"], pts, 1.05)
        gid = _cull_id_render(rig, path)
        mask = _cull_back(table, nid, rig.d)[gid] & np.isin(gid, q["_ids"])
        _cull_ids(rig, False)
        rig.resolution(big)
        rig.floor.hide_render = w["el"] < 0
        rig.view(w["az"], w["el"], pts, 1.05)
        rig.stamp(f"{n}. {q['part']}  {w['pose']} {w['t']:.2f} s  {w['view']}, el {w['el']}")
        A = rig.shoot(os.path.join(frames, "a.png"))
        rig.stamp(None)
        used = {m for o in objs for m in o.data.materials if m is not None}
        was = {m: m.use_backface_culling for m in used}
        for m in used:
            m.use_backface_culling = True
        B = rig.shoot(os.path.join(frames, "b.png"))
        for m, v in was.items():
            m.use_backface_culling = v
        where = B.copy()
        if mask.any():
            r, c = np.nonzero(mask)
            rc, ccen = (r.min() + r.max()) / 2, (c.min() + c.max()) / 2
            half = max(64.0, 0.8 * max(r.max() - r.min(), c.max() - c.min()))
            where[mask, :3] = where[mask, :3] * 0.35 + np.array([0.95, 0.05, 0.05]) * 0.65
        else:       # too thin to cover a pixel at this size: ring the place's middle instead
            e = table[q["_k"]]
            M = np.array(e["obj"].matrix_world, dtype=np.float64)
            P = Vector((e["ctr"][q["_ids"] - e["base"]] @ M[:3, :3].T + M[:3, 3]).mean(0))
            rel = P - rig.cam.location
            ccen = (rel.dot(rig.right) / rig.S + 0.5) * big - 0.5
            rc = (0.5 - rel.dot(rig.up) / rig.S) * big - 0.5
            half = 64.0
            yy, xx = np.mgrid[0:big, 0:big]
            ring = np.abs(np.hypot(yy - rc, xx - ccen) - 9.0) < 1.6
            where[ring, :3] = (0.95, 0.05, 0.05)
        half = min(half, big / 2)
        r0, c0 = int(min(max(rc - half, 0), big - 2 * half)), int(min(max(ccen - half, 0), big - 2 * half))
        r1, c1 = int(r0 + 2 * half), int(c0 + 2 * half)
        ctx_img = _resample(_box(A, r0, r1, c0, c1, t=4), 0, big, 0, big, cell)
        rows += [ctx_img, _resample(A, r0, r1, c0, c1, cell), _resample(B, r0, r1, c0, c1, cell),
                 _resample(where, r0, r1, c0, c1, cell)]
        q["picture"] = n
    made = []
    for s in range(0, len(rows), 4 * CULL_ROWS):
        made.append(save_png(sheet(rows[s:s + 4 * CULL_ROWS], 4),
                             os.path.join(outdir, f"cull_{s // (4 * CULL_ROWS) + 1}.png")))
    _cull_ids(rig, False)
    shutil.rmtree(frames, ignore_errors=True)
    for o in objs:
        a = o.data.color_attributes.get("kit-face-id")
        if a is not None:
            o.data.color_attributes.remove(a)
    # report
    parts = {}
    for e in table:
        nm = e["name"]
        mine = [q for q in places if q["part"] == nm]
        c = closure.get(nm, {})
        s = seen_any[e["base"]:e["base"] + e["n"]]
        parts[nm] = {"two_sided_in_file": two_sided.get(nm, False), "closed": c.get("closed"),
                     "closure": closure_words(c) if c else None, "places": len(mine),
                     "specks": specks.get(nm, 0), "uncovering_nothing": near.get(nm, 0),
                     "triangles": int(e["n"]), "seen_triangles": int(s.sum()),
                     "seen_area_share": round(float(e["area"][s].sum() / max(float(e["area"].sum()), 1e-12)), 3)}
    for q in places:
        q.pop("_ids")
        q.pop("_k")
    out = {"glb": glb, "poses": [f"{c} {t:.2f} s" if c != "rest" else "rest" for c, t in poses],
           "views": {"azimuths": list(CULL_AZ), "elevations": list(CULL_EL)},
           "settings": {"px": size, "speck_px": CULL_SPECK_PX, "gap_m": CULL_GAP_M, "place_m": CULL_PLACE_M},
           "sheets": [os.path.basename(m) for m in made],
           "sheet_columns": ["the whole view (box: the crop)", "as shipped", "every material single-sided",
                             "where culling shows a hole (red)"],
           "parts": parts, "places": places}
    with open(os.path.join(outdir, "cull.json"), "w") as f:
        json.dump(out, f, indent=1)
    for q in places:
        w = q["worst"]
        line = (f"{q['part']} at {q['at_m']} m ({q['size_cm']} cm, {q['faces']} faces) shows "
                f"{'the world behind' if q['shows'] == 'see-through' else q['shows']}: up to {w['cm2']} cm2 in "
                f"{w['pose']} {w['t']:.2f} s from {w['view']}, el {w['el']}; {q['views_showing']} of {q['of']} "
                f"pose-views" + (" (from below only)" if max(q["elevations"]) < 0 else "")
                + (f", picture {q['picture']}" if q.get("picture") else ""))
        if q["single_sided_in_file"]:
            problems.error("culling shows a hole: " + line)
        else:
            log("cull: (two-sided now) " + line)
    for nm, d in parts.items():
        if d["two_sided_in_file"] and not d["places"]:
            log(f"cull: {nm} is two-sided, but culling shows no hole in it in any pose or view checked: "
                f"parts.{nm}.double_sided false would be safe for these clips")
    log("cull: seen (share of each part's triangles any pose and view shows, and of its area): " + ", ".join(
        f"{nm} {d['seen_triangles']}/{d['triangles']} ({d['seen_area_share']:.0%} of area)"
        for nm, d in sorted(parts.items(), key=lambda kv: -kv[1]["triangles"])))
    log(f"cull check done in {time.time() - t0:.0f} s: {len(places)} places, "
        f"{sum(q['single_sided_in_file'] for q in places)} on single-sided parts; {os.path.join(outdir, 'cull.json')}"
        + (", " + ", ".join(made) if made else ""))
    return places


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
    ap.add_argument("--cull-check", metavar="DIR")
    ap.add_argument("--glb", metavar="FILE")
    args = ap.parse_args(argv)
    problems = Problems()
    try:
        spec = load_spec(args.spec, problems)
        if args.inspect:
            inspect(spec, problems, args.inspect, args.size)
            sys.exit(0)
        if args.glb:      # check a file that is already built
            if not args.cull_check:
                raise SpecError("--glb goes with --cull-check")
            cull_check(resolve_path(args.glb, os.getcwd()), resolve_path(args.cull_check, os.getcwd()), spec,
                       problems)
        else:
            out = args.out or os.path.join(REPO, "art", "3d", "gearlings", spec["slug"] + ".glb")
            out = resolve_path(out, os.getcwd())
            ctx, stats, sizes = build(spec, problems, out, not args.no_validate, args.blend)
            if args.renders:
                render_all(out, resolve_path(args.renders, os.getcwd()), spec, problems, args.size)
            if args.cull_check:
                cull_check(out, resolve_path(args.cull_check, os.getcwd()), spec, problems)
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
