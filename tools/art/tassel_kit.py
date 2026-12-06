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
                   own colour, a flat black silhouette, the concept side by side (whole, and the bead close),
                   the tail's side silhouette at rest, the tail from the child's camera at 2 and 4 m beside the
                   concept's tail, close-ups of the V filler, the cap and the bottom knob, and the pale-blue
                   yarn's colour measured in sun and in shade with the glow on (a check: it must stay blue)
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
  tripo-out/tassel-hi-5c91f107/model.glb                Tripo's full-detail model of the same Tassel (1.88M
                                                         triangles, 8K maps): the knot's colour, normals and
                                                         occlusion are baked from it
  Tripo's smartsegment failed on this model seven times ("Segmentation pipeline failed (code 1001)", refunded),
  so the split uses segment v2's parts plus this script's own split by colour, metal and place.
  Run from a copy outside the repo with TASSEL_REPO=/path/to/aetherwild set, so the sources and the default --out
  are found there.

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
     faces, the knot keeps about DEC_TARGET["knot"] and is shaded smooth but for folds over KNOT_SHARP_DEG); bead
     slivers that stand on top of the knot are tucked under it, and loose bits of LOOSE_MAX faces or fewer, or
     off the face less than LOOSE_SIZE across (two little lumps by the bottom knob and a 9-face speck at the
     back-low among them), are dropped, as are pieces of bead caught among the ropes (BEAD_ISLAND: a 17-face one high
     at the back). Tripo's top cap and bottom knob are
     dropped and remade as smooth turned brass (lathes from their measured profiles, CAP_SEGS and KNOB_SEGS
     round), so their reflections stay smooth.
  4. Builds the new parts in code: per eye a brass rim with its socket, a glass lens, an eyeball (white, iris,
     pupil) that turns about its centre, and a brass lid hidden inside the rim until it blinks; patches over
     the holes the dropped parts left, painted as the deep shade between ropes (two under rope wraps, the nut's
     between the wraps at the right-back), and a brass filler in the V under the face, joined into the bead and
     painted with the face plate's own brass; rope wraps over the knot's bare patches on Tassel's right and
     left-back (joined into the knot); the brass stem on the back port, turned STEM_TURN from straight back (3 deg
     toward Tassel's right, 7.5 deg up from the port's own tilt: 2 deg above level), standing on a turned flange
     36 mm across that replaces Tripo's torn port boss (the bead's faces under it are dropped), a ringed collar 31 mm
     across (0.3 of the knot's height); the tail, one skinned mesh 0.3 m long: 212 fine strands of cream and
     pale-blue yarn, 3 to 6 mm thick, in overlapping bundles, grown as Blender hair curves, shaped by Blender's hair
     node groups (Clump, Noise, Frizz, Smooth) and swept into one closed mesh (soft oval strands with their own
     twist, the start capped and the end thinning to a fine wisp closed in a rounded tip; rings closer where a strand
     bends), fullest about 0.21 m along, streaming in a lazy S, its bundles swaying as locks that cross and part, a
     few locks arcing clear on the upper flanks, its end a rounded dome: the outer shells end staggered on its flank,
     and the ends of short middle strands, each turned a little its own way, make its face; a band of pale-blue
     strands through its upper middle, round a hidden core painted as deep shade.
  5. One 2048 px texture set (colour + alpha, metal/roughness, normal) and the thread's glow at GLOW_TEX px.
     Tripo's parts are unwrapped into the top-left 1536 px (the knot rope by rope: Tripo's segment parts are its
     islands, unwrapped angle-based and packed larger; faces the unwrap folds over each other, or squeezes to
     almost nothing (UV_SQUEEZE), are unwrapped again on their own, so no texel lies under two faces and no face is
     painted from a single texel) and Tripo's own maps are baked onto them with Cycles; the
     knot's colour, normals and occlusion come from Tripo's full-detail model, so its ropes read as round,
     twisted rope up close (the occlusion darkens its crevices by KNOT_AO and lights its glow there); a texel whose bake
     ray started inside Tripo's surface (between overlapping ropes, or under a rope's overhang at the knot's
     edge) and met a face from behind takes a thin-cage bake instead, or its part's nearest good texel; baked
     normals that would still point into the surface are tipped back out; the face round the smile is cleaned,
     and the bead round the bottom knob is painted plain turned brass like the knob (KNOB_RING); the eyeball,
     the lens's paint, a brass swatch, the mouth's inside, the wraps' rope (from the knot's own colours), the deep
     shade between ropes and the tail's cream and pale-blue yarn are painted into the rest (the pale blue glows
     pale blue; a strand's turn spans one 64-texel column of its yarn's region, TAIL_UV_COLS, so from afar it
     samples only its own yarn); Tripo's brass is
     graded to polished warm golden brass (BRASS_SRGB, BRASS_ROUGH) and the knot's thread to warm pale gold
     (YARN_SRGB), which the wraps and the tail follow; every empty texel of the baked region, and of the glow
     map, takes its nearest island's value, so smaller mip levels don't darken the edges; the cells beside the
     wraps' rope (above it, and below it through the REPEAT sampler) are cream yarn, checked, so the rope's repeats
     never read the pale blue. Each PNG is re-encoded losslessly at its smallest (checked to read back the same).
  6. Knot points that rise over an eye's rim are pushed out round it (after the bake, so the texture stays put),
     and the knot's open holes (open loops the decimation left, and the one the dropped bead piece left) are
     closed with small caps painted as the deep shade between ropes (close_knot_holes).
     Materials (satin brass, satin eyeballs behind clear glass, softly glowing thread), the tail's joints and
     weights, a ray test of the head with back faces culled as engines draw them (four passes on different rays:
     any face seen from behind first gets a twin facing the other way; then a check on rays none of them was made
     from, which fails the build if an eye's part shows through a hole), the reference clips, the checks on the
     tail's poses (every clip at every frame, and sweeps of the pointing and streaming rules over the whole sphere,
     through the side zone and along the seam, with changes of side, and moments through a swing and a swish;
     testing vertices and crossing triangles, the stem past its lip, joints over the cap and vertices in front of
     the face; the arrival from every air onto every goal; flying backward, sudden changes of air and the seam
     crossed; the held point read from the play cameras), the tail at rest (its profile, its end seen end-on, the
     sky through it from the play cameras, the turn between its rings), the extras, the export (PNG textures),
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
      bead              brass bead with its face, mouth, bottom knob and the filler in the V under the face
                        (static under body)
      cap               brass top cap; pivot on its axis at the collar's lower rim, local +Y up along the axis
                        (static; free to spin)
      mouth             the mouth's inside: a closed pocket, dark red with the tongue (static)
      knot              the knot of glowing thread round the bead, with the rope wraps made in code (static)
      stem              brass tail stem on its turned flange on the back port; pivot where it meets the port,
                        local +Y along the stem
      plug              three patches over the holes the dropped parts left, painted as the deep shade between
                        ropes (static): the side stub's and the knot's loose end's lie under rope wraps, the nut's
                        shows between the wraps at the right-back; pivot at the middle of the side stub's patch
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

# the repo: the one this file sits in (tools/art), or TASSEL_REPO when it is set (for a copy run from elsewhere)
REPO = Path(os.environ["TASSEL_REPO"]) if os.environ.get("TASSEL_REPO") else Path(__file__).resolve().parents[2]
SRC = REPO / "art/3d/source/tripo/tassel"
LOW = SRC / "low/tripo-out/tassel-low-decimate-9c04881e/model.glb"
SEG = SRC / "segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb"
HI = SRC / "tripo-out/tassel-hi-5c91f107/model.glb"    # Tripo's full-detail model: the knot's bake source
OUT = REPO / "art/3d/tassel/tassel.glb"
CONCEPT = REPO / "docs/concepts/2026-10-26/tassel.jpg"
GLTF_TRANSFORM_PATH = str(Path.home() / ".local/share/fnm/aliases/default/bin")

# --- sizes (metres, game scale) -------------------------------------------------------------------------
BEAD_DIAMETER = 0.10        # the brass bead (the kit: "Tassel's bead about 0.1 m (apple-sized)")
TAIL_LENGTH = 0.30          # rest length of the joint chain, stem mouth to the tip (the lead's ruling: about 0.3 m;
                            # the kit file kit/m1-roost.yaml still says about 0.5 m, which the lead updates)
TAIL_JOINTS = 20            # moving joints tail.01 .. tail.20, 1.5 cm each, plus the fixed tail.root: a turn round
                            # the side spread evenly over 15 of them is about 15 deg a joint (16 with the overshoot),
                            # and the strands' points lie about a joint apart, so the bend and the wave read as smooth
                            # curves
TAIL_ROOT_LEN = 0.02        # tail.root: from inside the stem to its mouth
TEX = 2048                  # the one texture set, px
FPS = 30
THREAD_GLOW = 0.85          # the thread's emissive strength: its own glow map x this (peak luminance 0.56)
GLOW_TEX = 1024             # the glow map's side in texels: a soft glow needs half the atlas's detail (and a quarter
                            # of its bytes); it shares the atlas's UVs
GLOW_SRGB = (1.0, 0.80, 0.47)  # the glow map's warm cream-gold, full deep in the grooves between plies and turns ...
GLOW_FLOOR = 0.26           # ... and this share of it on the tail's yarn outside its grooves, so the tail looks lit
                            # from within and stays warm cream from behind under a blue sky
KNOT_GLOW_FLOOR = 0.20      # the knot's (and the wraps') glow on its crowns, outside its grooves: with none, under a
                            # blue sky the knot's shaded side read a dull olive-khaki beside the glowing tail (its
                            # median value 0.84 of the tail's from behind, hue 44 deg); this much keeps it the same
                            # warm thread as the tail while the grooves still glow brighter than the crowns
KNOT_GLOW_SCALE = 0.55      # the knot's glow at most this share of the glow colour, deep in a groove
KNOT_GLOW_GROOVE = (0.16, 0.58)  # the knot's groove: its occlusion (1 - AO, from Tripo's full-detail model, softened)
                            # from the first (no glow beyond the floor) to the second (the full share)
KNOT_GLOW_BLUR = 4          # the occlusion is averaged over this radius (texels, about 0.6 mm of thread) first, so the
                            # glow follows the rope's form at low frequency, never the colour bake's patches
GLOW_BLUE_SRGB = (0.48, 0.70, 1.0)  # the pale-blue yarn glows its own pale blue, the same way (a warm glow on it
                            # turned it grey in shade)
BLUE_YARN_SRGB = ((0.38, 0.55, 0.70), (0.58, 0.74, 0.88))   # the pale-blue yarn's colour and its highlights: the
                            # concept's soft sky blue, deep enough that under a day sky it renders about 0.25 to 0.30
                            # saturated (the concept's blue is 0.30), so the band reads as blue, never grey
BRASS_GLOW_SRGB = (1.0, 0.62, 0.30)  # the brass's own faint warm glow (the body material's emissive map), the knot's
BRASS_GLOW = (0.055, 0.08, 0.008)    # warm light on it: this share (linear) of BRASS_GLOW_SRGB on all the brass, up to
                            # the second more where the brass meets the knot's ropes, fading out over the third (m);
                            # so under a blue sky over grass the brass still reads warm golden brass, never olive
TRI_RANGE = (8000, 60000)   # the whole file (the lead's ruling: no fixed budget, about 60,000 at most)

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
REG_BRASS = (0.5, 0.0, 0.75, 0.25)        # brass swatch for rims, lids, stem, cap and knob; darker at u > 0.7
REG_VFILL = (0.6406, 0.0117, 0.6699, 0.0410)  # inside the swatch (a part no other brass uses): the filler in the V
                                          # under the face, painted from the bead's own brass round it
REG_CREAM = (0.875, 0.125, 1.0, 1.0)      # tail yarn, cream (u round the clump, v along it): over the wraps' rope
                                          # (REG_ROPE), so where the GPU reads a small mip at the wraps' seams it
                                          # mixes the rope with cream, never with the pale blue (blue-grey dashes)
REG_BLUE = (0.75, 0.125, 0.875, 1.0)      # tail yarn, pale blue
REG_CORE = (0.3125, 0.125, 0.5, 0.25)     # the tail's hidden core: the cream yarn in deep shade (TAIL_CORE_SHADE),
                                          # so where it shows between the strands it reads as a shadowed gap, and its
                                          # rounded tip (a disc of UVs, never a pinched fan) as shade between the ends
TAIL_UV_COLS = (4, (1, 2))   # each yarn region holds this many columns (64 texels wide); once round a strand spans
                             # one column (the outer shell's strands take column 1, the strands inside it column 2;
                             # the core's faces take both by turns), so the yarn's texture is about as fine round a
                             # strand as along it, and seen from afar (a coarse mip) a strand samples only its own
                             # yarn. With one turn across the whole region the GPU blended the cream with the pale
                             # blue and the baked parts beside it from a few metres away, and the tail read grey. The
                             # outer columns hold the same yarn as their neighbours, as a margin
TAIL_COL_SHADE = (1.0, 1.0, 0.80, 0.80)   # each column's brightness: the outer shell lit, the strands inside it in
                             # the mass's own shade, so the gaps between the outer locks read as soft shadowed gaps
TAIL_CORE_SHADE = (0.50, 0.92, (0.003, 0.010))   # the hidden core (the critics' A12 and LOOK-CORE): an even soft
                             # shade of the cream, no texture and so no streaks however its UVs stretch, darker only
                             # where it lies deep: the first share of the cream's brightness (and of its glow) where it
                             # lies the third's second (m) or more under the strands' outline, the second share where it
                             # lies within the third's first, smoothly between
REG_MOUTH = (0.75, 0.0, 0.875, 0.125)     # the mouth's inside: dark red, the tongue (planar map, seen from the front)
REG_ROPE = (0.875, 0.0, 1.0, 0.125)       # the wraps' rope: three plies twisting (u round it, v along, repeating)
REG_GROOVE = (0.25, 0.125, 0.3125, 0.1875)  # the deep shade between ropes: plain dark thread, no relief, glowing as a
                                          # groove does (the caps on the knot's holes and the patches under the wraps)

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
    (20.3, 42.0), (0.0, 39.5))                    # tucked under the knot, closed (Tripo's cap met only the knot):
                            # deep enough that no slit of the knot's inside shows between the rim and the ropes
CAP_SEGS = 32
KNOB_PROFILE = (
    (0.0, -62.75), (4.0, -62.4), (7.4, -60.9), (9.7, -58.9), (11.1, -56.6), (11.8, -54.9),  # the knob's dome ...
    (11.75, -53.9), (11.05, -53.15), (10.4, -52.5), (0.0, -52.3))   # ... its top tucked under the ring round it
KNOB_SEGS = 24
KNOB_RING = (0.020, 0.026, -0.042, -0.036)  # the bead round the bottom knob, painted as smooth turned brass like the
                            # knob: full out to the first distance from the axis (m), none past the second, and
                            # full below the first height, none above the second

# --- the wraps: rope laid over the knot's bare patches, painted from the knot's own colours -------------------
ROPE_REPEAT_M = 0.037       # the rope's texture repeats this often along it (a little more than its arch is across,
                            # so the map is near enough the same scale both ways) ...
ROPE_BLEED_PX = 32          # the texel rows above and below the rope's swatch that a coarse mip at its repeats reads:
                            # all cream (a kit check), never the pale blue
ROPE_PLIES = 3              # ... a three-ply rope, like Tripo's ropes: the arch shows 200 deg of it ...
ROPE_TURNS = 2              # ... and the plies climb this many plies round it per repeat: about 40 deg to its length,
                            # as twisted rope is, and seamless where the repeats meet
ROPE_GROOVE_MM = 1.8        # the grooves between the plies this deep (the normal map's relief): soft and broad, each
                            # ply a round back, so the wrap reads as round rope, never a flat plate with seams
ROPE_GROOVE_OCC = (0.70, 0.30)  # how deep the shade in a groove between the plies is: for the colour (darkened by
                            # KNOT_AO of it) and for the glow (by the knot's rule), so the grooves read as soft dark
                            # shade with a little warm light in them, as the plies' grooves on the knot's own ropes do,
                            # never lines of gold; where a wrap meets what it lies on it glows as a gap between ropes
WRAP_W = 0.0150             # a wrap's width where it meets the surface it lies on ...
WRAP_T = 0.0072             # ... its height above that surface (about half its width: a round rope half sunk) ...
WRAP_SINK = 0.0012          # ... and how far its two edges sink into it; a flat underside joins the two edges, so
                            # where the surface dips away under a wrap it shows a rope's underside, not its inside
WRAP_SIDES = 8              # faces across a wrap's arched top
WRAP_STEP = 0.0063          # rings along a wrap about this far apart
WRAP_TUCK = 0.0075          # over its last this-many metres at each end a wrap dives under the surface (beneath a rope)
WRAPS = (                   # each wrap's path: (lon, lat) degrees on the bead (lon 0 ahead, +90 Tassel's right, lat up)
    # Tassel's right and back-right, where Tripo's side stub and its nut sat: three ropes side by side across the gap,
    # and a short fourth by the stem (the nut's patch shows as plain brass between the wraps there)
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


def yarn_uv(reg, col, u, v):
    """A tail yarn UV: u (0..1, once round a strand) across column col of the region (TAIL_UV_COLS), v along it inside
    the region's 3-texel margins at top and bottom (as reg_uv)."""
    u0, v0, u1, v1 = reg
    m = 3 / TEX
    return (u0 + (col + u) * (u1 - u0) / TAIL_UV_COLS[0], v0 + m + v * (v1 - v0 - 2 * m))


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


DEC_TARGET = {"knot": 8000, "cap": 760, "bead": 1400}  # faces of each Tripo part after decimation (the back);
                            # the knot keeps about three quarters of the low model's 10,802, so its ropes stay round
KNOT_SHARP_DEG = 90.0       # inside the knot only folds sharper than this are shaded as creases (48 deg elsewhere)
KNOT_LIFT = 1.13            # the knot's rope is painted this much lighter (linear, before the highlights' roll-off,
                            # so its hue holds) than the thread's colour the tail's cream comes from: its deep relief
                            # (grooves, plies, occlusion) shades it, and under a day sky it read about 6% darker than
                            # the tail (its median value from behind about 0.94 of the tail's); so the two read as
                            # the same thread
KNOT_AO = 0.45              # how far the knot's baked occlusion darkens its colour (0 not at all, 1 to black): enough
                            # for soft dark grooves, not so much that the knot's shaded side reads duller than the tail
KNOT_HOLLOW = (0.8, 0.5)    # the deep shade between ropes (REG_GROOVE): the knot's dark thread darkened as at this
                            # occlusion, and glowing at this share of a groove's deepest glow (a hollow, not a line of
                            # light)
BRASS_SRGB = (0.92, 0.66, 0.29)    # the brass's median colour: polished warm golden brass, as the concept draws it
                            # (hue 34 deg, as Tripo's own; the old grade's 41 deg read olive under a blue sky)
BRASS_ROUGH = (0.26, (0.20, 0.34)) # its median roughness, and the range every brass texel is kept in
LID_ROUGH = 0.44            # the eyelids' brass: satin, so a closed lid reads as a soft lid, never a mirror dome ...
LID_BAND = (0.56, 0.66, 0.20, 0.80)   # ... from its own band of the brass swatch (u from, to; v from, to), clear of
                            # the V filler's square (u 0.56 to 0.68, v under 0.17) and of the brass the other parts use
BRASS_NEAR_ROPE = 0.0012    # bead texels this close to the knot's ropes (m) take the plain brass round them, a little
                            # darker at the rope (the bake left pale specks and dashes there)
FACE_LOW_CLEAN = (0.0025, 0.0015, 10)   # the face plate under the smile, from this far below its lowest point (m),
                            # fading in over the second: its colour softened (a blur of this many texels over the
                            # bead's own texels) and its normal flat, so Tripo's pale squiggles there go and the brass
                            # stays smooth down to the ropes
YARN_SRGB = (0.93, 0.72, 0.43)  # the knot's median colour, the concept's warm pale gold (hue 35 deg, so under a blue sky
                                # over grass it stays warm, never olive); the tail's cream and the wraps' rope come from
                                # the knot's colours, so the whole thread follows it
YARN_KNEE = 0.80            # graded colours brighter than this (linear, their largest channel) roll off smoothly toward
                            # 1, all three channels alike, so highlights keep detail and their hue
TAIL_CREAM = (1.0, 1.0, 0.20)    # the tail's cream from the knot's median colour: its chroma (distance from its own
                            # grey) x the first, its brightness x the second, and its highlights this share of the way
                            # to white, so seen from above under a blue sky it stays the same warm cream yarn as the
                            # knot, never grey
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
    # smooth normals with creases kept, frozen as custom normals so the parts' shared edges shade as one. Inside the
    # knot only folds sharper than KNOT_SHARP_DEG stay sharp: its ropes shade round, and the normal map baked from
    # Tripo's full-detail knot draws the grooves between them (sharp edges there drew creased paper)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(48))
    sharp = np.zeros(len(me.edges), bool)
    me.attributes["sharp_edge"].data.foreach_get("value", sharp)
    bm = bmesh.new()
    bm.from_mesh(me)
    n_soft = 0
    for e in bm.edges:
        lf = e.link_faces
        if (sharp[e.index] and len(lf) == 2 and lf[0].material_index == 2 and lf[1].material_index == 2
                and e.calc_face_angle(math.pi) < math.radians(KNOT_SHARP_DEG)):
            sharp[e.index] = False
            n_soft += 1
    bm.free()
    me.attributes["sharp_edge"].data.foreach_set("value", sharp)
    log(f"knot shading: {n_soft} creases inside the knot made smooth (only folds over {KNOT_SHARP_DEG:.0f} deg stay "
        f"sharp: {int(sharp.sum())} sharp edges in all)")
    cn = np.zeros(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    me.normals_split_custom_set(cn.reshape(-1, 3).tolist())
    while me.uv_layers:  # the atlas map is made later
        me.uv_layers.remove(me.uv_layers[0])
    return src, parts


LOOSE_SIZE = 0.003          # ... and, off the face, loose bits less than this across (a 9-face speck at the back-low)
LOOSE_MAX = 6               # after decimation, loose bits of this many faces or fewer are dropped (two little lumps
                            # in the bead by the bottom knob, of 4 and 6 faces, stood out as specks)
BEAD_ISLAND = (0.010, 0.003, 0.0025)   # and, off the face, pieces of bead (joined to the rest only through other parts'
                            # faces) less than this across, this far or more off the bead's shell (in or out) and within
                            # this of the knot's ropes: scraps of brass among the ropes (a 17-face one at the upper
                            # back read as crumpled foil between them)


def tidy_parts(me):
    """After decimation: drop faces that repeat another's corners, and loose bits of LOOSE_MAX faces or fewer (or, off
    the face, less than LOOSE_SIZE across); then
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
        pts = np.array([v.co[:] for g in members for v in g.verts])
        size = float((pts.max(0) - pts.min(0)).max())
        c = sum((g.calc_center_median() for g in members), Vector()) / len(members)
        on_face = -c.normalized().y > math.cos(math.radians(FRONT_CONE_DEG))
        if len(members) <= LOOSE_MAX or (size < LOOSE_SIZE and not on_face and members[0].material_index != 3):
            loose += members
            bits.append(f"{len(members)} {['bead', 'cap', 'knot', 'mouth'][members[0].material_index]} faces "
                        f"{size * 1000:.1f} mm across at {np.round(np.array(c[:]) * 1000, 1).tolist()} mm")
    log("loose bits dropped: " + ("; ".join(bits) if bits else "none"))
    # pieces of bead among the ropes: bead faces joined to each other (through bead faces only), small, off the
    # bead's shell and close to the knot
    dropped = set(loose)
    knot_pts = [v.co.copy() for f in bm.faces if f.material_index == 2 and f not in dropped for v in f.verts]
    from mathutils.kdtree import KDTree
    kd = KDTree(max(len(knot_pts), 1))
    for i, co in enumerate(knot_pts):
        kd.insert(co, i)
    kd.balance()
    seen_b, isl, isl_bits = set(), [], []
    for f in bm.faces:
        if f.material_index != 0 or f in seen_b or f in dropped:
            continue
        stack, members = [f], []
        seen_b.add(f)
        while stack:
            g = stack.pop()
            members.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.material_index == 0 and h not in seen_b and h not in dropped:
                        seen_b.add(h)
                        stack.append(h)
        vs = {v for g in members for v in g.verts}
        pts = np.array([v.co[:] for v in vs])
        size = float((pts.max(0) - pts.min(0)).max())
        c = Vector(pts.mean(0))
        on_face = -c.normalized().y > math.cos(math.radians(FRONT_CONE_DEG))
        off_shell = float(np.abs(np.linalg.norm(pts, axis=1) - BEAD_DIAMETER / 2).min())
        near_knot = min(kd.find(v.co)[2] for v in vs) if knot_pts else 1.0
        if (size < BEAD_ISLAND[0] and not on_face and off_shell >= BEAD_ISLAND[1]
                and near_knot <= BEAD_ISLAND[2]):
            isl += members
            isl_bits.append(f"{len(members)} faces {size * 1000:.1f} mm across at "
                            f"{np.round(np.array(c[:]) * 1000, 1).tolist()} mm, {off_shell * 1000:.1f} mm or more off "
                            f"the shell, {near_knot * 1000:.1f} mm from a rope")
    log(f"pieces of bead among the ropes dropped (under {BEAD_ISLAND[0] * 1000:.0f} mm across, at least "
        f"{BEAD_ISLAND[1] * 1000:.0f} mm off the bead's shell, within {BEAD_ISLAND[2] * 1000:.1f} mm of a rope): "
        + ("; ".join(isl_bits) if isl_bits else "none"))
    loose += isl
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
    log(f"tidied the Tripo parts: {len(dup)} repeated faces and {len(loose)} faces in loose bits and pieces dropped, "
        f"{flips} faces turned to face out like their neighbours")


def boundary_loops(ob, near, radius, indices=False):
    """The holes in the mesh near a point: a list of loops of vertex positions (with indices, of vertex indices), each
    in order round its hole, the way the faces along it are wound. Walks the open edges face by face round each
    vertex, so a hole that touches another at one corner is followed correctly; a loop that passes a corner twice is
    split there into its two holes."""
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
                loops.append([v.index for v in c] if indices else np.array([v.co[:] for v in c]))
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
        # the shell in the lid's own satin band of the swatch (LID_BAND), the rolled edge inside it in the darker
        # brass; both planar, so every face keeps some area in the map
        cu, hu = (LID_BAND[0] + LID_BAND[1]) / 2, (LID_BAND[1] - LID_BAND[0]) / 2 - 0.006
        cv, hv = (LID_BAND[2] + LID_BAND[3]) / 2, (LID_BAND[3] - LID_BAND[2]) / 2 - 0.006
        if k < 5:
            return reg_uv(REG_BRASS, cu + hu * x / rl, cv + hv * y / rl)
        return reg_uv(REG_BRASS, 0.88 + 0.04 * x / rl, cv + hv * y / rl)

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


PRESS_UNDER = 0.0006        # a knot point that stands out through a wrap's top or the stem's flange goes this far
PRESS_REACH = 0.003         # under it; through a wrap, a point counts when the wrap's top lies within this far under
                            # it (a thorn of Tripo's mesh poking through), so the ropes beside a wrap keep their shape


def press_under_wraps(knot, wraps):
    """Tripo's knot points that stand out through the top of a wrap where the wrap is at its full height (a thorn of
    the knot's mesh poking through it) are pressed under it: along the line to the bead's centre, to PRESS_UNDER
    beneath the wrap's top. A point counts when that line enters the wrap's arch (where it is at its full height, not
    where it dives under the knot's ropes) from outside within PRESS_REACH; points inside a wrap or under it stay.
    Where two wraps overlap, a point pressed under one's top that still enters the other's goes under that one's too.
    Runs after the bake (the texture stays put) and before the wraps join the knot; then checks that none is left
    (the kit fails the build otherwise). Returns the numbers."""
    full = set(int(i) for i in wraps.get("full_faces", []))
    if "full_faces" in wraps:
        del wraps["full_faces"]
    bm = bmesh.new()
    bm.from_mesh(wraps.data)
    bvh = BVHTree.FromBMesh(bm)                 # a hit's index is the wrap's face index
    bm.free()
    # the arch's faces' outward side (by their winding; the arch's top faces away from the bead's centre)
    nrm = np.array([pl.normal[:] for pl in wraps.data.polygons])
    cen = np.array([pl.center[:] for pl in wraps.data.polygons])
    fl = np.array(sorted(full), int)
    out_sign = 1.0 if len(fl) == 0 or np.median((nrm[fl] * cen[fl]).sum(1)) > 0 else -1.0

    def over(co):
        found = []
        for i, p in enumerate(co):
            r = float(np.linalg.norm(p))
            if r < 1e-6:
                continue
            dn = -p / r
            hit = bvh.ray_cast(V(p), V(dn), PRESS_REACH)
            # a hit on the arch at its full height, entering it from outside (not leaving it from inside)
            if hit[0] is not None and hit[2] in full and out_sign * float(nrm[hit[2]] @ dn) < 0:
                found.append((i, np.array(hit[0][:]), float(hit[3]), dn))
        return found

    co = vert_array(knot)
    first, again = {}, set()
    for _ in range(4):      # where two wraps overlap, a point pressed under one's top can still stand out through the
        found = over(co)    # other's (inside the first): it goes under that one's too
        if not found:
            break
        for i, h, d, dn in found:
            co[i] = h + dn * PRESS_UNDER
            if i in first:
                again.add(i)
            else:
                first[i] = d
    knot.data.vertices.foreach_set("co", co.ravel())
    knot.data.update()
    left = over(vert_array(knot))
    res = {"pressed": len(first), "highest_mm": round(max(first.values(), default=0.0) * 1000, 2),
           "under_two": len(again), "left": len(left)}
    log(f"knot points standing out through a wrap's top, pressed under it: {res['pressed']} (the highest "
        f"{res['highest_mm']:.2f} mm out; {res['under_two']} of them under a second wrap's top too, where two wraps "
        f"overlap); left after: {res['left']}")
    if left:
        problem(f"{len(left)} of the knot's points still stand out through a wrap's top")
    return res


def press_under_flange(knot, st, what="knot"):
    """The knot's points (or the bead's, what="bead") inside the stem's flange (within PORT_FLANGE of the stem's axis)
    that stand out of its top are pressed under it, along the stem's axis, to PRESS_UNDER beneath it, so the ropes
    tuck under its rim and none shows through it, nor a sliver of the bead along its rim. Runs after the bake (the
    texture stays put); then checks that none is left (the kit fails the build otherwise). Returns the numbers."""
    ax, B, xx, yy = st["axis"], st["B"], st["x"], st["y"]
    t_rho, t_h = st["flange_top"]               # rows outermost first; heights per segment along the axis from B
    segs = t_h.shape[1]

    def top_at(rho, phi):
        # the flange's top over (rho, phi): between its rows by rho (the rolled edge's height out to the skirt) and
        # between its segments by angle, as its faces lie
        f = (phi % (2 * math.pi)) / (2 * math.pi) * segs
        j0 = int(math.floor(f)) % segs
        j1, w = (j0 + 1) % segs, f - math.floor(f)
        col = t_h[:, j0] * (1 - w) + t_h[:, j1] * w
        return float(np.interp(rho, t_rho[::-1], col[::-1]))

    def over(co, margin):
        rel = co - B
        h = rel @ ax
        rad = rel - np.outer(h, ax)
        rho = np.linalg.norm(rad, axis=1)
        phi = np.arctan2(rad @ yy, rad @ xx)
        found = []
        for i in np.nonzero((rho < PORT_FLANGE) & (rho > 0.0100) & (h > -0.03) & (h < 0.012))[0]:
            d = float(h[i]) - top_at(float(rho[i]), float(phi[i]))   # how far it stands out of the flange's top
            if d > -margin:
                found.append((int(i), d))
        return found

    co = vert_array(knot)
    found = over(co, PRESS_UNDER - 1e-5)        # out of it, or closer under it than PRESS_UNDER
    for i, d in found:
        co[i] = co[i] - ax * (d + PRESS_UNDER)
    knot.data.vertices.foreach_set("co", co.ravel())
    knot.data.update()
    left = over(vert_array(knot), 0.0)
    res = {"pressed": len(found), "highest_mm": round(max((d for _, d in found), default=0.0) * 1000, 2),
           "left": len(left)}
    log(f"{what} points standing out of the stem's flange (or within {PRESS_UNDER * 1000:.1f} mm under its top), "
        f"pressed under it: {res['pressed']} (the highest {res['highest_mm']:.2f} mm out); left after: {res['left']}")
    if left:
        problem(f"{len(left)} of the {what}'s points still stand out of the stem's flange")
    return res


KNOT_HOLE_MAX = (16, 0.009)  # close_knot_holes closes the knot's open loops of at most this many points and this far
                             # across from their middle (m); larger loops are the knot's edges where it meets the bead
KNOT_CAP_SINK = 0.0015       # a cap's middle sits up to this far in, toward the bead's centre (a small hollow)


def close_knot_holes(knot, others):
    """Close the knot's holes: every open loop of the knot that no other part meets (none of its points lies on one of
    theirs), of KNOT_HOLE_MAX points and size or less. They are Tripo's pinholes and torn gaps between its ropes, the
    gap the bead's piece among the ropes left (tidy_parts drops it), and each wrap's two ends where it dives under
    the surface; through some of them the inside of the head (an eyelid at rest) showed from behind. Each gets a cap:
    a fan from a middle point, each face wound against the face beside it, so the cap faces the way they do. Where
    the loop lies across the surface its middle sits in, toward the bead's centre, by up to KNOT_CAP_SINK (a small
    hollow); across a rope's end (a loop standing square to the surface) the cap stays flat. Caps are shaded flat
    and mapped on REG_GROOVE, the deep shade between ropes, so a hole reads as a deep gap or a rope's end. Runs after
    the bake and the wraps' join. Returns {"caps", "triangles", "hollowed", "along_other_parts", "larger",
    "facing_in"}."""
    from mathutils.kdtree import KDTree
    pts_o = [o.matrix_world @ v.co for o in others if o is not None for v in o.data.vertices]
    kd = KDTree(max(len(pts_o), 1))
    for i, q in enumerate(pts_o):
        kd.insert(q, i)
    kd.balance()
    mw = knot.matrix_world
    me = knot.data
    co = vert_array(knot)
    picked, n_seam, n_big = [], 0, 0
    for lp in boundary_loops(knot, (0.0, 0.0, 0.0), 10.0, indices=True):
        if len(lp) < 3:
            continue
        P = co[lp]
        c = P.mean(0)
        if pts_o and any(kd.find(mw @ Vector(q))[2] < 1e-5 for q in P):
            n_seam += 1
            continue
        if len(lp) > KNOT_HOLE_MAX[0] or float(np.linalg.norm(P - c, axis=1).max()) > KNOT_HOLE_MAX[1]:
            n_big += 1
            continue
        picked.append(lp)
    n_loop, n_poly = len(me.loops), len(me.polygons)
    cn = np.zeros(n_loop * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    lv0 = np.zeros(n_loop, int)
    me.loops.foreach_get("vertex_index", lv0)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    uvl = bm.loops.layers.uv["atlas"]
    hollowed, facing_in, sizes = 0, 0, []
    rims = [[bm.verts[i] for i in lp] for lp in picked]     # before any new point outdates the lookup table
    for vs in rims:
        P = np.array([v.co[:] for v in vs])
        c = P.mean(0)
        m_ = len(vs)
        newell = sum(np.cross(P[i], P[(i + 1) % m_]) for i in range(m_))
        n_in = unit(newell)        # the loop runs the way the faces beside it are wound: its normal points in
        r_mean = float(np.linalg.norm(P - c, axis=1).mean())
        sink = min(KNOT_CAP_SINK, 0.4 * r_mean) * max(0.0, float(n_in @ -unit(c)))
        hollowed += sink > 0.0002
        sizes.append(r_mean)
        cv = bm.verts.new(V(c + n_in * sink))
        for i in range(m_):
            a, b = vs[i], vs[(i + 1) % m_]
            try:
                f = bm.faces.new((b, a, cv))
            except ValueError:      # a face on these corners already there
                continue
            f.smooth = True
            f.normal_update()
            facing_in += float(np.dot(f.normal[:], n_in)) > 0.0
            for lo in f.loops:
                if lo.vert is cv:
                    lo[uvl].uv = reg_uv(REG_GROOVE, 0.5, 0.5)
                else:
                    t = 2 * math.pi * ((i + 1) % m_ if lo.vert is b else i) / m_
                    lo[uvl].uv = reg_uv(REG_GROOVE, 0.5 + 0.35 * math.cos(t), 0.5 + 0.35 * math.sin(t))
    bm.to_mesh(me)
    bm.free()
    lv1 = np.zeros(len(me.loops), int)
    me.loops.foreach_get("vertex_index", lv1)
    assert np.array_equal(lv0, lv1[:n_loop]), "the knot's corners moved"
    new_cn = [tuple(x) for x in cn]
    for poly in me.polygons:
        if poly.loop_start >= n_loop:
            new_cn += [poly.normal[:]] * poly.loop_total
    assert len(new_cn) == len(me.loops), (len(new_cn), len(me.loops))
    me.normals_split_custom_set(new_cn)
    n_tri = len(me.polygons) - n_poly
    log(f"the knot's holes closed: {len(picked)} caps"
        + (f" ({min(sizes) * 1000:.1f} to {max(sizes) * 1000:.1f} mm across from their middles)" if sizes else "")
        + f", {n_tri} triangles, {hollowed} of them hollowed (up to {KNOT_CAP_SINK * 1000:.1f} mm), {facing_in} cap "
        f"faces facing in; {n_seam} open loops along other parts' edges and {n_big} larger ones (its edges where it "
        f"meets the bead) left open")
    return {"caps": len(picked), "triangles": n_tri, "hollowed": hollowed, "along_other_parts": n_seam,
            "larger": n_big, "facing_in": facing_in}


def build_plug(loop_pts, name="plug", u_mid=0.30, uv_rect=None, hidden=False, rope=False):
    """Close a hole in Tripo's mesh with a brass patch that follows the bead's round surface (a sphere about the bead's
    centre at the hole's own radius). The patch's edge is the hole's own edge, so the two meet exactly. Where the
    edge, seen from some direction, is a simple loop (it doesn't cross itself), the patch is triangulated flat as
    seen from there (a constrained Delaunay triangulation, with points inside about a quarter of its half-width
    apart) and its inside points are carried onto the sphere along the same lines of sight, so every face faces out
    and none folds over; the bead's centre is tried first, then straight down the hole's mean direction, then
    directions tipped round both. An edge that crosses itself from every side (it runs under a rope) gets the older
    patch: the edge's own polygon, cut finer, its inside relaxed onto the sphere, with folded faces evened out.
    u_mid picks the brass of the swatch: 0.30 the bead's, 0.88 the darker brass of a cavity; with uv_rect, the patch
    is mapped across that rectangle of the atlas instead (painted on its own later); with rope, on REG_GROOVE, the
    deep shade between ropes. hidden: the patch lies under a wrap, so faces against their neighbours are only logged
    (the visibility ray test judges what shows). Returns the object, its middle and each edge point's (u, v) in 0..1
    across uv_rect (or None)."""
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
        if rope:
            return reg_uv(REG_GROOVE, 0.5 + 0.35 * (dd @ xx_) / r_max, 0.5 + 0.35 * (dd @ yy_) / r_max)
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
        f"in toward the bead's centre, {against} against their smooth normals"
        + (" (under or between the wraps: the head's visibility test checks it)" if hidden else ""))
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
    """Patches over the holes the dropped parts left in Tripo's mesh: every open loop of 12 or more points near each
    place (name, point, search radius), each closed with build_plug. The stair's V under the face, which shows,
    becomes a brass filler (mapped to REG_VFILL, painted later from the bead round it, and joined to the bead); the
    others lie under the knot's ropes and wraps (the side stub's and the loose end's under the wraps, the nut's
    between them at the right-back, the loose end's deep socket by the stem) and are painted as the deep shade
    between ropes (REG_GROOVE), so what shows of them between the ropes reads as a deep gap, never as brass or a
    hole; they are joined into one object named 'plug'. Returns that object (or None), its base point (the middle of
    the side stub's patch, or of the first patch when there is none), the holes' names and the filler ({"ob", "pts",
    "uv"}, or None)."""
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
        ob, c, _ = build_plug(lp, f"plug.{len(obs)}", hidden=True, rope=True)
        obs.append(ob)
        if base is None or nm == "stub":
            base = c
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


def wrap_section():
    """A wrap's section: an oval arch from -th_m to +th_m round from its top, its top WRAP_T above the surface and its
    two edges WRAP_SINK below it, WRAP_W across where it meets the surface. Returns (th_m, b, zc, a, the arch's length
    across in mm)."""
    th_m = math.radians(100.0)                           # the arch runs this far round from its top on each side
    b = (WRAP_T + WRAP_SINK) / (1 - math.cos(th_m))      # the section: an oval, top WRAP_T up, edges WRAP_SINK down
    zc = WRAP_T - b
    th0 = math.acos(max(-1.0, min(1.0, -zc / b)))
    a = (WRAP_W / 2) / math.sin(th0)
    th = np.linspace(-th_m, th_m, 400)
    xy = np.stack([a * np.sin(th), b * np.cos(th)], 1)
    arch_mm = float(np.linalg.norm(np.diff(xy, axis=0), axis=1).sum() * 1000)
    return th_m, b, zc, a, arch_mm


def build_wraps(under, specs=None):
    """Rope wraps over the knot's bare patches (WRAPS), joined to the knot later. Each follows its path on whatever lies
    under it there (the bead, a patch: never the knot), an arched rope WRAP_W wide and WRAP_T high whose two edges sink
    into that surface, closed underneath by a flat strip between them (where the surface dips away under a wrap, it
    shows a rope's underside, never its inside), and over its last WRAP_TUCK at each end it dives under the surface,
    beneath a rope of the knot. UVs in REG_ROPE: u across the arch from one sunk edge to the other, by arc length
    along each ring (so the plies keep their width where a wrap narrows), v along it, repeating every ROPE_REPEAT_M,
    with a ring at each repeat so the map never spills out of its region; the underside on the dark sunk edge's strip.
    Returns the mesh object (or None)."""
    specs = WRAPS if specs is None else specs
    if not specs:
        return None
    th_m, b, zc, a, _ = wrap_section()
    thetas = [-th_m + 2 * th_m * k / WRAP_SIDES for k in range(WRAP_SIDES + 1)]

    def surf_r(dv):
        hit = under.ray_cast(V(dv * 0.2), V(-dv), 0.17)
        return None if hit[0] is None else 0.2 - hit[3]

    verts, faces, uvs, info, full = [], [], [], [], []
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
        rings, es = [], []
        for i, (sv, dv) in enumerate(zip(s_list, D)):
            tg = D[min(i + 1, len(D) - 1)] - D[max(i - 1, 0)]
            tg = unit(tg - dv * (tg @ dv))
            side = unit(np.cross(dv, tg))
            e = float(smoothstep(0.0, WRAP_TUCK, sv) * smoothstep(0.0, WRAP_TUCK, L - sv))
            es.append(e)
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
        # u across each ring by arc length, 0 at one sunk edge and 1 at the other
        ring_u = []
        for ring in rings:
            q_ = np.array([verts[j] for j in ring])
            cl = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(q_, axis=0), axis=1))]
            ring_u.append(cl / max(cl[-1], 1e-9))
        for i in range(len(rings) - 1):
            tile = math.floor((s_list[i] + s_list[i + 1]) / 2 / ROPE_REPEAT_M)
            va, vb = s_list[i] / ROPE_REPEAT_M - tile, s_list[i + 1] / ROPE_REPEAT_M - tile
            ua_, ub_ = ring_u[i], ring_u[i + 1]
            for k in range(WRAP_SIDES):
                if min(es[i], es[i + 1]) >= 0.98:            # the arch at its full height (not where it dives)
                    full.append(len(faces))
                faces.append((rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]))
                uvs.append([reg_uv(REG_ROPE, ua_[k], va, 3), reg_uv(REG_ROPE, ub_[k], vb, 3),
                            reg_uv(REG_ROPE, ub_[k + 1], vb, 3), reg_uv(REG_ROPE, ua_[k + 1], va, 3)])
            # the flat underside, from one sunk edge to the other: the strip of the sunk edge's dark rope colour
            faces.append((rings[i][WRAP_SIDES], rings[i + 1][WRAP_SIDES], rings[i + 1][0], rings[i][0]))
            uvs.append([reg_uv(REG_ROPE, 0.035, va, 3), reg_uv(REG_ROPE, 0.035, vb, 3), reg_uv(REG_ROPE, 0.005, vb, 3),
                        reg_uv(REG_ROPE, 0.005, va, 3)])
        info.append(f"{L * 1000:.0f} mm")
    ob = make_mesh("wraps", verts, faces, uvs, sharp_deg=60)
    ob["full_faces"] = full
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


STEM_PROFILE = [  # (rho, height along the stem's axis from its foot B, offset); "s" = on the bead's surface there +
                  # offset; "t" = over the highest surface (bead or knot) from there out to the flange's edge + offset
    (0.0180, "s", -0.0010),   # the port's turned flange (Tripo's boss, remade): its skirt, tucked into the bead ...
    (0.0176, "t", 0.0004),    # ... its rolled edge ...
    (0.0168, "t", 0.0009),
    (0.0158, "t", 0.0008),    # ... a fine groove ...
    (0.0150, "t", 0.0011),
    (0.0126, "t", 0.0012),    # ... and a low dome over where Tripo's boss ring was, up to the stem's foot
    (0.0100, "t", 0.0012),
    (0.0082, 0.0022, None),   # flange shoulder
    (0.0068, 0.0040, None),   # neck
    (0.0094, 0.0056, None),   # a first ring
    (0.0098, 0.0068, None),
    (0.0084, 0.0080, None),   # waist
    (0.0102, 0.0118, None),   # the collar flares ...
    (0.0136, 0.0180, None),
    (0.0153, 0.0216, None),   # ... to a broad ring, 3 cm across (0.3 of the knot's height)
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
STEM_CAVITY_FROM = 20   # profile index where the inside of the ferrule starts (darker brass)
PORT_FLANGE = 0.0180    # the flange's radius: the bead's faces under it (Tripo's old boss ring) are dropped
FLANGE_SUB = 4          # the surface under the flange is sampled this many times a segment round it ...
FLANGE_SMOOTH = (4, 3)  # ... and each top row made smooth round it: the highest within this many samples either side,
                        # then a blur of this many (sigma); the skirt only blurred
STEM_SEGS = 24
STEM_TURN = (3.0, -7.5) # the stem's axis from straight back (from the port's own tilt down, 5.4 deg): this far toward
                        # Tassel's right and this much further down (deg; negative is up), so it rises 2 deg from
                        # level. Its foot sits 7 mm to Tassel's left of the middle, so turned this way the plume's
                        # fullest part lies behind the head's middle; and raised so, with the idle's air (STREAM_AIR),
                        # the plume lies about level behind the head: seen from the front at eye level it doesn't hang
                        # below the chin as a beard; seen from above the front it shows over the cap instead, more
                        # the higher the eye (the README has the numbers)


def build_stem(port_c, port_n, bead_bvh, cover_bvh):
    """The brass tail stem standing on the back port's centre, along the port's axis, on a turned flange that covers
    what is left of Tripo's port boss (its ring tore into arcs when decimated): the flange's skirt follows the bead
    (bead_bvh), its top rides over the highest surface under it (cover_bvh: the bead and the knot)."""
    # the axis: the port's own (it points 12 deg toward Tassel's left) turned to STEM_TURN from straight back, so the
    # tail at rest lies behind the head and never shows beside it from the front
    zz0 = unit(np.array((0.0, float(port_n[1]), float(port_n[2]))))
    pitch = math.asin(-zz0[2]) + math.radians(STEM_TURN[1])
    yaw = -math.radians(STEM_TURN[0])          # toward Tassel's right: -x
    zz = np.array((math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), -math.sin(pitch)))
    xx = unit(np.cross((0, 0, 1.0), zz))
    yy = np.cross(zz, xx)
    B0 = np.asarray(port_c, float)
    segs = STEM_SEGS

    def height(bvh, t, rho):
        p = B0 + xx * rho * math.cos(t) + yy * rho * math.sin(t) + zz * 0.02
        hit = bvh.ray_cast(V(p), V(-zz), 0.05)
        return float((np.array(hit[0][:]) - B0) @ zz) if hit[0] is not None else np.nan

    # the surface under the flange, sampled FLANGE_SUB times a segment round it: the skirt follows the bead, the top
    # rows ride over the highest surface (the bead or the knot) from their radius out to the edge. Where a ray finds
    # nothing (the hole Tripo's torn boss left) the height comes from the samples either side round the circle; then
    # each row is made smooth round it (FLANGE_SMOOTH: the highest within a few degrees, then blurred, never under the
    # surface), so the flange is a clean turned shape on the bead, never lumpy or torn where the knot's ropes reach
    # under its edge (press_under_flange tucks any rope point still above it under it)
    n_a = segs * FLANGE_SUB
    angs = 2 * math.pi * np.arange(n_a) / n_a
    radii = np.arange(0.0100, PORT_FLANGE + 1e-6, 0.0004)
    cov = np.array([[height(cover_bvh, t, r) for r in radii] for t in angs])
    misses = int(np.isnan(cov).sum())

    def fill_round(h):
        ok = ~np.isnan(h)
        if ok.all() or not ok.any():
            return np.where(ok, h, -0.002)
        i = np.arange(n_a)
        return np.interp(i, np.r_[i[ok] - n_a, i[ok], i[ok] + n_a], np.r_[h[ok], h[ok], h[ok]])

    def smooth_round(h, w, sig):
        hm = np.max([np.roll(h, k) for k in range(-w, w + 1)], axis=0) if w else h
        k_ = np.arange(-3 * sig, 3 * sig + 1)
        g = np.exp(-0.5 * (k_ / max(sig, 1e-9)) ** 2)
        g /= g.sum()
        hs = np.sum([gk * np.roll(hm, int(k)) for k, gk in zip(k_, g)], axis=0)
        return np.maximum(hs, h)

    rows = {}
    for rho, z, off in STEM_PROFILE:
        if z == "s":
            raw = fill_round(np.array([height(bead_bvh, t, rho) for t in angs]))
            rows[rho] = smooth_round(raw, 0, FLANGE_SMOOTH[1])
        elif z == "t":
            out_ = cov[:, radii >= rho - 1e-6]
            raw = np.array([np.nanmax(r_) if (~np.isnan(r_)).any() else np.nan for r_ in out_])
            rows[rho] = smooth_round(fill_round(raw), FLANGE_SMOOTH[0], FLANGE_SMOOTH[1])
    rim = max(r for r, z, _ in STEM_PROFILE if z == "t")
    surf = {}
    for j in range(segs):
        for rho, z, off in STEM_PROFILE:
            if z in ("s", "t"):
                surf[(j, rho)] = float(rows[rho][j * FLANGE_SUB])
        for rho, z, off in STEM_PROFILE:          # the skirt stays under the rolled edge
            if z == "s":
                surf[(j, rho)] = min(surf[(j, rho)], surf[(j, rim)] - 0.0006)
    h_top = max(surf.values())
    log(f"flange round the stem: {misses} of {cov.size} rays under it met nothing (filled from either side round "
        f"it); its top rows smooth round it (the highest within {360 * FLANGE_SMOOTH[0] / n_a:.0f} deg, blurred over "
        f"{360 * FLANGE_SMOOTH[1] / n_a:.0f} deg)")
    B = B0 + zz * 0.0  # the foot stays on the port's centre disc; the flange follows the bead's relief round it

    def stem_pt(p, k, j):
        rho, z, off = STEM_PROFILE[k]
        if z in ("s", "t"):
            z = surf[(j, rho)] + off
        return B + xx * p[0] + yy * p[1] + zz * z

    rmax = max(r for r, _, _ in STEM_PROFILE)
    r_ring = max(r for r, z, _ in STEM_PROFILE if z not in ("s", "t"))   # the collar's broad ring

    def stem_uv(x, y, z, k):
        # planar from the stem's axis, each ring of the profile a hundredth smaller in the map than the one before, so
        # the broad ring's straight band (two rings of one radius) keeps some area in the map and its tangents are
        # defined; the inside of the ferrule in the darker brass, also planar (every face keeps some area in the map).
        # lathe() hands every corner of a face the face's first ring (k), which picks the face's region; each corner's
        # own ring (kk, found from its radius and height) sets its scale, or the band's two rings would land on one
        # circle in the map
        kk = ring_of.get((round(math.hypot(x, y), 6), round(z, 6)), k)
        s = 1.0 - 0.01 * kk
        u = 0.30 + 0.2 * s * x / rmax if k < STEM_CAVITY_FROM else 0.88 + 0.05 * s * x / rmax
        return reg_uv(REG_BRASS, u, 0.5 + 0.4 * s * y / rmax)

    prof = [(r, 0.0 if z in ("s", "t") else z) for r, z, _ in STEM_PROFILE]
    ring_of = {(round(r, 6), round(z, 6)): i for i, (r, z) in enumerate(prof)}
    v, f, uv = lathe(prof, segs, stem_pt, stem_uv, flip=True)
    stem = make_mesh("stem", v, f, uv, sharp_deg=45)
    mouth = B + zz * STEM_MOUTH
    lip_in = STEM_PROFILE[STEM_CAVITY_FROM - 1][0]
    head_deg = math.degrees(math.atan2(zz[0], zz[1]))
    log(f"stem on the back port: foot {np.round(B, 4).tolist()}, axis {np.round(zz, 3).tolist()} "
        f"({abs(head_deg):.1f} deg toward Tassel's {'left' if head_deg > 0 else 'right'} of straight back, "
        f"{math.degrees(math.asin(-zz[2])):.1f} deg down), on a turned flange {2 * PORT_FLANGE * 1000:.0f} mm across "
        f"(the highest surface under it {h_top * 1000:.1f} mm above the foot); "
        f"mouth {np.linalg.norm(mouth):.4f} m from the bead's centre, {2 * r_ring * 1000:.1f} mm across at its broad "
        f"ring, {2 * lip_in * 1000:.1f} mm inside its lip; {tri_count(stem)} triangles")
    # the flange's top as built (the "t" rows with their offsets, outermost first), for press_under_flange
    t_rows = [(rho, off) for rho, z, off in STEM_PROFILE if z == "t"]
    flange_top = (np.array([r for r, _ in t_rows]),
                  np.array([[surf[(j, r)] + o for j in range(segs)] for r, o in t_rows]))
    return {"stem": stem, "B": B, "axis": zz, "mouth": mouth, "x": xx, "y": yy, "mouth_r": lip_in,
            "flange_top": flange_top}


def drop_under_flange(parts, st):
    """The bead's faces under the port's flange (Tripo's boss ring, torn into arcs by the decimation) go: the flange
    covers them, so they would only take texels."""
    me = parts.data
    d = vert_array(parts) - st["B"]
    h = d @ st["axis"]
    rho = np.linalg.norm(d - np.outer(h, st["axis"]), axis=1)
    inside = (rho < PORT_FLANGE - 0.0008) & (h > -0.015) & (h < 0.006)
    keep = np.ones(len(me.polygons), bool)
    for p in me.polygons:
        if p.material_index == 0 and inside[list(p.vertices)].all():
            keep[p.index] = False
    delete_faces(parts, keep)
    log(f"bead faces under the port's flange dropped: {int((~keep).sum())} (Tripo's boss ring and the port's centre)")
    if not 10 <= (~keep).sum() <= 400:
        problem(f"expected 10 to 400 bead faces under the port's flange, found {int((~keep).sum())}")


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
# A soft, full tassel of yarn about 0.3 m long (the lead's ruling): many fine strands in overlapping bundles leave
# the stem's mouth as wide as it lets them and widen steadily, never in a burst, to about the knot's height at 70%
# of the length, streaming in a lazy S, its outer bundles parting a little over the back half; its end is a rounded
# dome (the lead's ruling 14), where the strands end staggered over the last 4 to 6 cm, the outer shell first, so
# their tips spread over it, none proud and none meeting at one centre. Made with Blender's own hair curves: a guide
# curve for each bundle and the strands round them, shaped by Blender's hair node groups (Clump, Noise, Frizz,
# Smooth) in geometry nodes, then swept into one closed mesh (a soft two-ply oval along every strand, its start
# capped and its end closed in a rounded tip) here, so the build repeats exactly. A band of
# thin pale-blue strands runs through the upper middle of the mass from the collar to the tip; a hidden core inside
# the strands keeps the sky from showing between them.

HAIR_ASSETS = Path(bpy.utils.resource_path("LOCAL")) / "datafiles" / "assets" / "nodes" / "procedural_hair_node_assets.blend"

TAIL_S0 = -0.0045           # the strands start this far inside the stem's mouth (hidden in the ferrule)
TAIL_KNOT_H = 0.1019        # the knot's height as built (m), the unit of the ruling's profile (the kit checks it)
# where the strands' middles lie: (s, half-height of the outermost ring of strand middles), metres, before the end's
# draw (tail_pull). Tuned on the orthographic side silhouette (tail_side_profile) against the knot's height K
# (0.102 m), to the lead's ruling 2 and the judges' collar ramp: the yarn leaves the collar's lip (inner radius about
# 11 mm) and widens steadily, never in a burst (about 0.41 K tall 1.5 cm out, 0.46 K at 3 cm, 0.5 K at 4.5 cm), to
# 0.55 K at 20% of the length, 0.70 K at 30%, 0.85 K at half and 1.0 K at 70%, and is still about 0.95 K at 80%. Past
# that the mass stays full and the strands' staggered ends make its rounded end (TAIL_DOME). No 5 cm stretch grows by
# more than 0.25 K.
TAIL_ENV = ((-0.0045, 0.0088), (0.0, 0.0115), (0.003, 0.0145), (0.008, 0.0168), (0.015, 0.0200), (0.022, 0.0208),
            (0.030, 0.0216), (0.045, 0.0234), (0.060, 0.0265), (0.075, 0.0315), (0.090, 0.0368), (0.120, 0.0396),
            (0.150, 0.0458), (0.180, 0.0496), (0.210, 0.0533), (0.225, 0.0537), (0.240, 0.0528), (0.255, 0.0505),
            (0.270, 0.0472), (0.285, 0.0440), (0.300, 0.0420))
TAIL_ASPECT = ((-0.0045, 1.0), (0.008, 1.0), (0.05, 0.90), (0.24, 0.88), (0.27, 0.95), (0.30, 1.0))   # width /
                            # height of the mass: round again over the end, so its dome is as wide seen from above as
                            # it is tall from the side (the lead's ruling 14 from every side)
TAIL_END_PULL = (0.35, 0.075, 1.0)   # the lead's ruling 14: over its last 7.5 cm the whole mass draws in toward its
                            # middle, up to this share at the tip (eased by smoothstep, to this power), every strand
                            # alike (tail_pull), so no strand crosses another and none is pulled to one point
TAIL_DOME = ((0.205, 0.62), (0.225, 0.565), (0.240, 0.52), (0.255, 0.44), (0.270, 0.335), (0.2775, 0.288),
             (0.285, 0.25), (0.2925, 0.20), (0.2963, 0.148), (0.2985, 0.095), (0.3000, 0.0))
                            # the end's rounded dome (the lead's ruling 14): (s, its half-height as a share of the
                            # knot's height) as the side silhouette may show it at most, joined by a monotone cubic
                            # (tail_dome_out): clear of the mass to about 80% of the length, then rounding over, 0.67
                            # of the knot's height tall at 90%, 0.50 at 95% and 0.40 at 97.5% (the strands' ends lie a
                            # little inside it), its outline bulging outward to the tip. Every strand that would stand
                            # outside it is laid onto it (tail_dome_fit), so the strands run on along the dome's
                            # surface, turning in with it, never toward the axis through the mass. Its shoulder (85 to
                            # 95%) is held in this far so that curled round the side at the overshoot's peak (the
                            # swing from the stream round one side to pointing round the other, ruling 5's sweeps)
                            # the end's inner flank clears the knot by about 2 mm: 0.465, 0.36, 0.31 and 0.262 at
                            # 0.255 to 0.285 m put a second-shell tip 0.2 mm into it
TAIL_DOME_SOFT = 0.0015     # ... by a smooth minimum this soft (m): a strand well inside the dome keeps its place
TAIL_DOME_ON = 0.003        # a strand is on the dome's surface from where its own place round the mass comes within
                            # this (m) of it ...
TAIL_STAGGER = ((0.90, (0.000, 0.010)), (0.70, (-0.002, 0.006)))   # ... and a shell's strand ends this far past
                            # where its path (the flow drawn in by tail_pull) comes onto the dome (from, to, m: uniformly,
                            # its own way; below 0 short of it, just inside the outline), by how far out it sits (from):
                            # the outer shell's tips spread over the dome's shoulder as fine wisps lying along the flow,
                            # the second shell's on over its flank, so the tips spread over the dome, none standing
                            # proud and none meeting at one centre
TAIL_DOME_TIP = 0.2985      # no strand runs on past this (m along), where the dome is still about 0.18 of the knot's
                            # height across
TAIL_FLANK_END = ((0.90, 0.252), (0.70, 0.288))   # the shells' strands end on the dome's shoulder and flank (the lead's
                            # ruling 14 and the critics' A10): by how far out each sits (from), none past this (m along),
                            # so seen end-on no shell strand runs in over the dome's face toward its middle ...
TAIL_TIP_LAY = (14.0, 0.030, 1.6)   # ... and over its last stretch (the second, m) a shell strand runs out to its tip on
                            # the outline along a line turning in toward the mass's middle by the first (deg), drawn in
                            # onto it wherever it would stand out (following the dome's shoulder it turns in faster),
                            # blending in over the third share of the stretch before it (tail_tip_lay, after every other
                            # end step, so the tips as built keep it). So its end lies along the flank as a fine wisp,
                            # the strands ending after it lying over it, never hooking over the rim
TAIL_MIDDLE_LAY = (6.0, 0.015, 0.3)   # a middle strand's last stretch likewise (deg, m, share): its end runs on
                            # along the axis (turned only by its fan, TAIL_FAN), so end-on the face's ends read as yarn
                            # ends seen end-on, never spokes drawn in toward the middle
TAIL_TIP_SUNK = {}           # what tail_tip_settle sank (strand: m)
TAIL_TIP_LAY_SOFT = 0.003    # ... the strand's path joining that line in a curve this soft (m), never a crease
TAIL_TIP_SINK = (0.0035, 0.008, 6)   # ... and a shell strand whose tip, once every strand is laid, lies more than
                             # the first (m) from every other strand's surface (as their centre lines and radii give
                             # it) is laid again with its line that much further inside the dome at its tip (at most
                             # the second, m; this many rounds): its tip lies down on the yarn under it, never a lone
                             # tip standing proud, while the tips with yarn close by stay on the dome's surface
TAIL_TURN_IN_MAX = 15.0     # the kit checks each shell tip as built (its last ring's direction, tail_tip_measures):
TAIL_END_ON_MAX = 30.0      # turned in by at most the first (deg), and seen end-on (its part in toward the middle against
                            # its part along the axis) by at most the second
TAIL_FAN = (8.0, 0.020, 24.0, 0.007)   # the dome's face: the middle strands end where they meet the dome, their last
                            # (second, m) turned a little off the flow, each its own way (out or in by up to the first,
                            # deg, and round the mass by up to the third: mostly round, never spokes), so end-on the face
                            # is fine rounded yarn ends seen nearly end-on, spread over it (a soft tuft from the play
                            # cameras; within about half a metre the ends read one by one), never a starburst and never
                            # meeting at one centre; each ends up to the fourth (m) inside the dome, its own way, so the
                            # ends lie at staggered depths, a pom-pom's
TAIL_TAPER = ((0.90, (0.040, 0.060)), (0.70, (0.040, 0.055)), (0.0, (0.018, 0.028)))   # each strand thins gently
                            # (smoothstep) over its last (from, to) m, its own way, by how far out it sits (from) ...
TAIL_THIN = ((0.90, 0.22), (0.70, 0.28), (0.0, 0.50))   # ... to this share of its radius: the outer shell's ends fine
                            # wisps of yarn lying along the flow (longer, thinner tapers), the second shell's finer, and
                            # the middle's, whose ends make the dome's face, fine yarn ends half their thickness ...
TAIL_TIP_ROUND = 0.004      # ... which closes over its last 4 mm on an ellipse's end: radius x sqrt(1 - u^2), u 0 to
TAIL_TIP_RINGS = (0.0, 0.5, 0.75)   # 1 over those 4 mm, with rings at these u (the radius x 1, 0.87 and 0.66) and the
                            # ellipse's own pole at u = 1, at the strand's end (the A11 finding: the ring at u = 1 cut
                            # the ellipse off at 0.475 of the radius and a 7-faceted cone point closed it). Never a cone,
                            # a claw or a needle. The pole's fan takes its UVs from the cap unrolled flat (a sector about
                            # the pole in the strand's own column, at the strand's own texel scale), so the yarn's
                            # texture is never pinched to a star at the pole (TAIL_TIP_UV_MAX checks it)
TAIL_TIP_UV_MAX = 2.0       # the tips' fans: the median of their triangles' UV stretch (the larger over the smaller
                            # singular value of the map from the mesh to the texture) at most this
TAIL_PLY_THIN = 0.80        # a ply (where a strand parts) thins to this share of its radius before its rounded tip
TAIL_TIP_R = 0.00030        # where a strand parts, its own body closes to this radius between its plies (hidden)
TAIL_END_SETTLE = (0.10, 0.5)    # over its last 10 cm each strand stops wandering round the mass (tail_end_settle),
                            # fully by half way, so end-on the strands close over the tip side by side, with no loops ...
TAIL_SWIRL = (0.40, 0.05, 0.3)   # ... but a middle strand turns round the mass by up to the first (radians, its own way, either
                            # way) over its last second (m), so seen end-on the face's strands cross each other at their
                            # own slants, as a pom-pom's yarn does, never spokes running in to the middle
TAIL_SPLAY = (0.30, 0.035)   # ... and a shell strand's end turns round the mass by up to the first (radians, its own way)
                            # over its last second (m): the fine ends part a little as yarn's do, never a cut brush
TAIL_SHELLS =((48, 0.92, 0.99), (44, 0.77, 0.87))   # strands round the outside: (how many, from, to share out)
TAIL_N_STRANDS = 212        # all strands; those not in the shells fill the middle ...
TAIL_MIDDLE = (0.68, 0.085) # ... out to this share of the way out (so each starts inside the hidden core,
                            # TAIL_MIDDLE_START), at least the second apart at first (unit disc)
TAIL_MIDDLE_CLUMP = 0.15    # ... gathering toward their bundles' guides by only this share of the others' clumping, so
                            # their ends spread evenly over the dome's face instead of meeting in knots
TAIL_MIDDLE_START = (0.14, 0.255, 0.0022, 0.012)   # ... and start inside the hidden core, as late as they can
                            # between the first two (m along) while still this far (m) inside it, less up to the
                            # fourth (m, their own way): only their ends show, where they make the end's face, so no
                            # triangles go where nothing shows
TAIL_R_CREAM = (0.0015, 0.0030, 1.6)   # strand radius (m): cream, from the first to the second, most of them fine
                            # (u ^ the third, u uniform), a few thick: the lead's ruling 15, more variety ...
TAIL_R_BLUE = (0.0017, 0.0024)    # ... and the thinner pale-blue ones (at least 3 mm thick) ...
TAIL_R_SECOND = (0.0022, 0.0030)  # ... the second shell's cream ones, which fill the partings: fuller
TAIL_R_MIDDLE = (0.0016, 0.0024)  # ... and the middle's cream ones, whose ends make the dome's face: finer
TAIL_STEP = 0.016           # a strand's points lie this far apart along its middle (about a joint's length, so it
                            # bends in a smooth curve) ...
TAIL_RING_TURN = 8.5        # ... and after shaping each strand's middle is resampled (tail_resample) so that between
TAIL_RING_GAP = (0.004, 0.032)   # its rings it turns no more than about this (deg), its rings these far apart at the
TAIL_RING_KEEP = (0.030, 0.014)  # least and the most (m): close where it bends, wide where it runs straight; its
                            # points as built are kept up to the first of these (the collar) and over the last second of
                            # it (its end, m). So a bend shows as a smooth curve at 0.3 m (A2: at 16 mm apart the lazy S
                            # bent the strands up to 23 deg from ring to ring), and the triangles go where they show
TAIL_SIDES = ((0.90, 6), (0.70, 5), (0.0, 6))   # ... with this many sides round it, by how far out it sits (from):
                            # the second shell's, under the outer one (it shows only in the partings), five ...
TAIL_PLY_SIDES = 5          # ... and this many round each of its fine plies
TAIL_OVAL = (0.20, (0.05, 0.09))  # a strand's section is a soft oval (its two plies), this much out of round, turning
                            # once round every 5 to 9 cm along it, each strand its own way, so its width seen from
                            # the side swells and narrows along it and the strands never read as even bristles
TAIL_TWIST = 0.35           # the whole mass turns slowly about its middle, radians over its length
TAIL_FLOW = ((0.021, 0.006), 0.007)   # the rest stream's lazy S (the lead's ruling 15): one soft S along it, its
                            # middle rising this far (m) above the stem's axis about 0.13 m along and dipping this far
                            # under it past the fullest part (about 0.25 m), then a smaller one across (m). The dip is
                            # kept small: with 20 mm the fullest part sank under the chin, seen from the front at eye
                            # level as the idle swings (up to 15.4% of the head's area, 154 px below its lowest point,
                            # where the file before showed 8.4%); with 6 mm it shows 7.3% (26 px), no more than before
TAIL_FLOW_WAVE = (0.045, 0.30, 0.15)   # ... one sine wave starting this far along (m), this long (m), eased in by
                            # smoothstep from the mouth to the third (m): the S's crest then bends the yarn no tighter
                            # than about 60 mm (the S eased in by 10 cm, as it was, bent it to 30 mm where the ease ended
                            # on the crest, and the strands' rings showed corners there at 0.3 m)
TAIL_BAND = (80.0, (35.0, 75.0, 0.9), (75.0, 0.90, 0.70, 10.0), (60.0, 0.60, 0.30, 15.0))   # the pale-blue band (the
                            # lead's ruling 16), centred this far round from Tassel's left at the collar (deg; 90 is
                            # the top, 180 Tassel's right), 10 deg short of the top so the mass's slow twist
                            # (TAIL_TWIST, 20 deg) carries it over the top to 100 deg at the tip. (from, to, chance):
                            # the outermost shell's strands that far either side of that middle are blue by that
                            # chance: the band on each upper flank, so it reads from either side as a band of blue
                            # strands through the upper middle, with cream along the top edge; (to, chance at the
                            # middle, chance at the edge, from): the second shell's, cream within the last of the
                            # middle; (to, chance, out from, from): the middle strands' that far out or more. So the
                            # band is several strands deep, in 8 bundles, 4 or 5 seen from either side and all of them
                            # between the outer cream strands from above and behind
TAIL_LOCK_WAVE = ((0.0075, 0.0115), (0.13, 0.18))   # the lead's ruling 15, at the scale of locks: each bundle sways
                            # round the mass at its own place (m, its own way), wavelength (m), out of phase from
                            # bundle to bundle, so neighbouring locks cross and part with soft shadowed gaps. Round the
                            # mass, not out of it: a bundle on the flank sways up and down (seen from the side as wavy
                            # locks), one on the top or the bottom sways sideways, so the side profile holds
TAIL_LOCK_IN = (0.02, 0.12)  # ... eased in between these (m along), so the yarn leaves the collar straight
TAIL_LOCK_TANG = 0.25       # ... (a bundle nearer the middle than this, unit disc, sways its own way across the mass)
TAIL_WAVY = ((0.0004, 0.0024, 1.2), (0.07, 0.14))   # each strand's own small ripple round the mass: (from, to, most of
                            # them gentle: u ^ this), wavelength (m) (the lead's ruling 15: more variety in waviness;
                            # no shorter than 7 cm, so a strand's rings follow it as a smooth curve)
TAIL_ARC = (5, (0.009, 0.014), (0.07, 0.21), 3, ((28.0, 50.0), (130.0, 152.0)))   # the lead's ruling 15: this many
                            # small locks of outer cream strands arc clear of the mass along their middles, by these
                            # (m, at the middle of the arc), between these (m along: their ends on the mass, so no tip
                            # stands proud), each this many neighbours, on the upper flanks (deg round from Tassel's
                            # left: either side of the top, as in the concept), low enough that a lifted lock never
                            # stands higher over the joint chain than the topmost strands, so pointing up does not
                            # squeeze it more than they are squeezed (the sweeps' smallest triangle)
TAIL_PART = (0.42, 0.08, 0.22, 0.0030)   # the lead's ruling 15: the outer shells' strands gather toward their bundle's
                            # middle by up to this share of the angle between, eased in from the first to the second
                            # (m along), so the bundles part a little at the outline, most over the back half, with
                            # soft shadowed gaps (the second shell and the hidden core behind them); each outer bundle
                            # also stands out or sinks by up to this much (m), its own way
TAIL_PART_FILL = (0.55, 0.15, (0.15, 0.23))   # ... and the second shell's strands fill those partings: each moves by up to the first
                            # share of the way to the parting nearest it (half way between two outer bundles' middles)
                            # and gathers toward its bundle's guide by only the second share of the others' clumping
                            # (all along it), so a parting shows the second shell's shaded yarn, not the core; the move
                            # eases out between the third (m along), where the locks thin toward their ends
TAIL_LOCK_N = 10            # the outer ring of bundles: this many, so each outer lock holds 4 to 6 of the outer shell's
                            # strands (tail.shape gives the build's own count)
TAIL_LOCK_TWIST = (0.18, 0.60, (0.08, 0.16))   # the critics' LOOK-SIDES: each outer bundle's outer-shell strands
                            # twist slowly round each other as one lock, a loose rope: going once round its middle
                            # every first (m), on an ellipse as deep (out and in) as the second share of its width,
                            # eased in between the third (m along), so the yarn leaves the collar as laid
TAIL_LIFT = (6, 0.0045, 0.14, 2)   # the lead's ruling 15: this many outer cream strands lift off the mass toward their
                            # end, by up to this much (m) at their tip, eased in from here (m along), drifting a little
                            # round it too: never a lone tip more than about 5 mm proud
TAIL_CURL = (0.0008, 0.002)  # over its last 4 cm each strand's fine end curls this far round the mass (its own way)
                            # and a little in, never out of it (TAIL_END_SETTLE then holds each end to its own place
                            # round the mass, so only the little in is left)
TAIL_FRAY = 0.026           # a strand inside the mass parts into its two plies over its last 2.6 cm ...
TAIL_FRAY_RHO = None        # ... (those this far out (from, to); None: none, since the ends of the strands inside
                            # lie hidden under the outer shells, where plies would only cost triangles) ...
TAIL_FRAY_SPREAD = (0.0002, 0.0007)   # ... which drift this far apart, turning about each other (TAIL_FRAY_TWIST
TAIL_FRAY_TWIST = 2.4       # radians along the parting, so they read as a twisted yarn's end, never a fork), thin
                            # a little (TAIL_PLY_THIN) and close in rounded tips as the strands do
TAIL_CORE = 0.74            # a hidden core inside the strands, this share of the strands' envelope (drawn in at the
                            # end with them) ...
TAIL_CORE_GAP = 0.008       # ... kept at least this far (m) under the dome (TAIL_DOME) ...
TAIL_CORE_EGG = (0.160, 0.240)   # ... and its end tapers like an egg's (its size x sqrt(1 - u^2), u 0 to 1) from the
                            # first to a rounded tip at the second (m along; sooner where the dome comes within
                            # TAIL_CORE_GAP of the middle; None: a dome of its own TAIL_CORE_GAP under the strands'),
                            # well inside the end, so the sky never shows between the strands' ends (seen straight
                            # end-on, its rounded tip shows a little between the middle strands' ends: about a tenth
                            # of the rays over the face's middle, tail.look_checks.end_on.core_share)
TAIL_CORE_SIDES = 18        # ... round its section this many sides (it shows only in the partings, shaded)


def tail_env(s):
    return np.interp(s, [k[0] for k in TAIL_ENV], [k[1] for k in TAIL_ENV])


def tail_aspect(s):
    return np.interp(s, [k[0] for k in TAIL_ASPECT], [k[1] for k in TAIL_ASPECT])


def tail_twist(s):
    return TAIL_TWIST * np.clip(np.asarray(s, float) / TAIL_LENGTH, 0, 1)


def tail_pull(s):
    """The whole mass's draw toward its middle over its end (TAIL_END_PULL): the share of the envelope kept at s, 1
    until TAIL_END_PULL[1] from the tip, easing down to 1 - TAIL_END_PULL[0] at it. Every strand alike, so none crosses
    another and none is drawn to one point."""
    P, E, q = TAIL_END_PULL
    return 1.0 - P * smoothstep(TAIL_LENGTH - E, TAIL_LENGTH, s) ** q


def tail_flow(s):
    """The rest stream's lazy S (TAIL_FLOW): how far the mass's middle lies above the stem's axis (first) and toward
    Tassel's left of it (second) at s (m). Up and down it is a v + b v^2 of one sine wave v, so it rises to the first
    of TAIL_FLOW[0] where v = 1 and dips to the second where v = -1, smoothly (no kink where it crosses the axis)."""
    s = np.asarray(s, float)
    ph, lam, ease_to = TAIL_FLOW_WAVE
    k = smoothstep(0.0, ease_to, s)
    up, dip = TAIL_FLOW[0]
    v = np.sin(2 * math.pi * (s - ph) / lam)
    return ((0.5 * (up + dip) * v + 0.5 * (up - dip) * v * v) * k,
            TAIL_FLOW[1] * np.sin(2 * math.pi * (s - 0.02) / 0.30) * k)


def tail_mid(M0, d, e1, e2, s):
    """The mass's middle line at the distances s along it (points)."""
    s = np.atleast_1d(np.asarray(s, float))
    up, ac = tail_flow(s)
    return M0[None, :] + np.outer(s, d) + np.outer(up, e1) + np.outer(ac, e2)


def pchip(xs, ys, x):
    """Monotone cubic interpolation (Fritsch and Carlson) of the points (xs, ys) at x, clamped to their ends: no
    overshoot between the points, so a falling profile never rises again."""
    xs, ys, x = np.asarray(xs, float), np.asarray(ys, float), np.asarray(x, float)
    h = np.diff(xs)
    dl = np.diff(ys) / h
    n = len(xs)
    m = np.zeros(n)
    for k in range(1, n - 1):
        if dl[k - 1] * dl[k] > 0:
            w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / dl[k - 1] + w2 / dl[k])

    def end(h0, h1, d0, d1):
        mm = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
        if mm * d0 <= 0:
            return 0.0
        if d0 * d1 <= 0 and abs(mm) > abs(3 * d0):
            return 3 * d0
        return mm
    m[0], m[-1] = end(h[0], h[1], dl[0], dl[1]), end(h[-1], h[-2], dl[-1], dl[-2])
    xc = np.clip(x, xs[0], xs[-1])
    k = np.clip(np.searchsorted(xs, xc) - 1, 0, n - 2)
    t = (xc - xs[k]) / h[k]
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * ys[k] + (t ** 3 - 2 * t ** 2 + t) * h[k] * m[k]
            + (-2 * t ** 3 + 3 * t ** 2) * ys[k + 1] + (t ** 3 - t ** 2) * h[k] * m[k + 1])


def tail_dome_out(s):
    """The end's dome (TAIL_DOME): its half-height at s (m) as the side silhouette should show it; before the dome's
    first point, 1 m (no limit)."""
    s = np.asarray(s, float)
    xs, ys = [k[0] for k in TAIL_DOME], [k[1] * TAIL_KNOT_H for k in TAIL_DOME]
    return np.where(s < xs[0], 1.0, pchip(xs, ys, s))


def softplus(z):
    z = np.asarray(z, float)
    return np.maximum(z, 0.0) + np.log1p(np.exp(-np.abs(z)))


def tail_part_share(s):
    """How far the outer shells' strands have gathered toward their bundles' middles at s (TAIL_PART)."""
    return TAIL_PART[0] * smoothstep(TAIL_PART[1], TAIL_PART[2], s)


def tail_part_turn(c, s):
    """A shell strand's turn round the mass toward its bundle's middle (TAIL_PART; the outer shell's) or toward the
    parting nearest it (TAIL_PART_FILL; the second shell's, spreading evenly again toward the end) at s (radians)."""
    t = c["dth"] * tail_part_share(s)
    if 0.70 <= c["rho"] < 0.90 and TAIL_PART_FILL[2]:
        t = t * (1.0 - smoothstep(TAIL_PART_FILL[2][0], TAIL_PART_FILL[2][1], s))
    return t


def tail_fan_out(c, L, s):
    """A middle strand's fan (TAIL_FAN): how far its centre is moved out from the mass's middle (first) and round it
    (second) at s, for its end at L: growing as the square over its last TAIL_FAN[1], so its end leaves the flow
    turned out by its own c["fan"] angles (0 for a strand of the shells)."""
    if not c.get("fan"):
        return 0.0, 0.0
    f_ = TAIL_FAN[1]
    u_ = np.clip((np.asarray(s, float) - (L - f_)) / f_, 0, None)
    g = 0.5 * f_ * u_ ** 2
    return g * math.tan(math.radians(c["fan"][0])), g * math.tan(math.radians(c["fan"][1]))


def tail_dome_len(c):
    """Where a strand ends (the lead's ruling 14). It comes onto the dome's surface (TAIL_DOME) where its own place
    round the mass (drawn in by tail_pull, plus its end's radius) comes within TAIL_DOME_ON of it. A shell's strand
    (TAIL_FLANK_END) ends its own share of TAIL_STAGGER past where its path comes onto the dome, never past its
    shell's TAIL_FLANK_END (its last stretch is then laid flatter, tail_tip_lay); a middle strand ends where its end, turned out by its fan (TAIL_FAN, tail_fan_out),
    meets the dome, up to TAIL_FAN[3] inside it (its own way): so the middle strands' ends make the dome's face. None
    past TAIL_DOME_TIP and none more than TAIL_ENDS_WITHIN short of the tip."""
    ss = np.linspace(TAIL_DOME[0][0], TAIL_DOME_TIP, 1201)
    flow = c["rho"] * tail_env(ss) * tail_pull(ss) + c["r"] * c["thin"]
    lim = next((v for r0, v in TAIL_FLANK_END if c["rho"] >= r0), None)
    if lim is None:
        dome = tail_dome_out(ss) - TAIL_FAN[3] * c["stag"]
        L = TAIL_DOME_TIP
        for s_ in ss:
            out_, _ = tail_fan_out(c, s_, s_)
            if float(c["rho"] * tail_env(s_) * tail_pull(s_) + c["r"] * c["thin"]) + float(out_) >= \
                    float(np.interp(s_, ss, dome)):
                L = float(s_)
                break
    else:
        on = np.nonzero(flow >= tail_dome_out(ss) - TAIL_DOME_ON)[0]
        s_on = float(ss[on[0]]) if len(on) else TAIL_DOME_TIP
        lo, hi = next(v for r0, v in TAIL_STAGGER if c["rho"] >= r0)
        floor = TAIL_LENGTH - TAIL_ENDS_WITHIN + 0.002
        b0 = max(min(s_on + lo, lim - (hi - lo)), floor)     # spread evenly from where it comes onto the dome (or
        L = b0 + (max(lim, b0) - b0) * c["stag"]             # the earliest end) to its shell's last: never a row
    return float(min(max(L, TAIL_LENGTH - TAIL_ENDS_WITHIN + 0.002), TAIL_DOME_TIP))


def tail_dome_fit(shaped, strands, M0, d, e1, e2):
    """The end's dome (the lead's ruling 14): every point of a strand that would stand outside the dome (TAIL_DOME:
    its centre farther from the mass's middle, across the mass's oval section, than the dome less the strand's own
    radius there) is laid onto it by a smooth minimum (TAIL_DOME_SOFT), keeping its place round the mass; so the
    strands run on along the dome's surface and turn in with it, their tips lying along it, and those well inside keep
    their places. A lifted strand (TAIL_LIFT) may stand off the surface by its own lift."""
    out = {}
    k = TAIL_DOME_SOFT
    for i, c in enumerate(strands):
        P, r, s = shaped[i]
        cen = tail_mid(M0, d, e1, e2, s)
        q = P - cen
        ax = (q @ d)[:, None] * d[None, :]
        q = q - ax
        x, y = q @ e2, q @ e1
        A = tail_aspect(s)
        rn = np.hypot(x / A, y)
        lift = c["lift"] * smoothstep(TAIL_LIFT[2], c["L"], s) ** 1.5 if c["lift"] else 0.0
        Dc = np.maximum(tail_dome_out(s) - r + lift, 0.0003)
        rn2 = np.maximum(Dc - k * softplus((Dc - rn) / k), 0.0)
        f = np.where(rn > 1e-9, rn2 / np.maximum(rn, 1e-9), 1.0)
        out[i] = (cen + ax + np.outer(x * f, e2) + np.outer(y * f, e1), r, s)
    return out


def tail_layout(seed=11):
    """Where each strand sits across the mass (x toward Tassel's left, y up, in a unit disc), its bundle, colour,
    radius, length, taper and texture offsets: shells of strands round the outside (staggered), the middle filled
    evenly (dart throwing); then bundles: each strand joins the nearest of the bundle centres. The end is a rounded
    dome (TAIL_DOME, tail_dome_len): the outer shell's strands end first, staggered over the last 4 to 6 cm, the
    middle's last, on to the tip. The pale-blue band (TAIL_BAND) runs through the upper middle, several strands deep:
    the outermost shell's on both upper flanks, the second shell's and the middle's under the top. The middle's
    strands start inside the hidden core (TAIL_MIDDLE_START), so only their ends show. The outer shells' bundles part
    a little (TAIL_PART) and a few small locks of outer strands lift off the mass toward their ends (TAIL_LIFT)."""
    rng = np.random.default_rng(seed)
    pts = []
    for n, r0, r1 in TAIL_SHELLS:
        ph = rng.uniform(0, 1)
        for k in range(n):
            a = 2 * math.pi * (k + ph + rng.uniform(-0.2, 0.2)) / n
            r = rng.uniform(r0, r1)
            pts.append((r * math.cos(a), r * math.sin(a)))
    dmin = TAIL_MIDDLE[1]
    tries = 0
    rng_d = np.random.default_rng(seed + 17)    # the middle's own draws, so the shells keep theirs
    while len(pts) < TAIL_N_STRANDS and tries < 400000:
        tries += 1
        r, a = math.sqrt(rng_d.uniform(0, TAIL_MIDDLE[0] ** 2)), rng_d.uniform(0, 2 * math.pi)
        p = (r * math.cos(a), r * math.sin(a))
        if all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > dmin * dmin for q in pts):
            pts.append(p)
        if tries % 20000 == 0:
            dmin *= 0.95
    n_shell = sum(n for n, _, _ in TAIL_SHELLS)
    pts = np.array(pts)
    centres = [(0.0, 0.0)]
    for k in range(6):
        a = 2 * math.pi * (k + 0.5) / 6
        centres.append((0.45 * math.cos(a), 0.45 * math.sin(a)))
    for k in range(TAIL_LOCK_N):
        a = 2 * math.pi * k / TAIL_LOCK_N
        centres.append((0.86 * math.cos(a), 0.86 * math.sin(a)))
    centres = np.array(centres)
    bund = np.argmin(((pts[:, None, :] - centres[None, :, :]) ** 2).sum(-1), axis=1)
    c0 = math.radians(TAIL_BAND[0])
    o_lo, o_hi, o_p = math.radians(TAIL_BAND[1][0]), math.radians(TAIL_BAND[1][1]), TAIL_BAND[1][2]
    s_half, s_mid, s_edge = math.radians(TAIL_BAND[2][0]), TAIL_BAND[2][1], TAIL_BAND[2][2]
    s_top = math.radians(TAIL_BAND[2][3])
    i_half, i_p, i_rho, i_top = math.radians(TAIL_BAND[3][0]), TAIL_BAND[3][1], TAIL_BAND[3][2], \
        math.radians(TAIL_BAND[3][3])
    strands = []
    for i, (x, y) in enumerate(pts):
        rho = math.hypot(x, y)
        th = math.atan2(y, x)
        dd = abs((th - c0 + math.pi) % (2 * math.pi) - math.pi)
        if rho >= 0.90:          # the outermost shell: blue on both upper flanks, cream along the top edge
            p_blue = o_p if o_lo <= dd <= o_hi else 0.0
        elif rho >= 0.70:        # the second shell, under the top (cream within s_top of its middle)
            p_blue = s_mid + (s_edge - s_mid) * dd / s_half if s_top <= dd <= s_half else 0.0
        else:
            p_blue = i_p if (i_top <= dd <= i_half and rho >= i_rho) else 0.0
        blue = bool(rng.uniform() < p_blue)
        u_r = rng.uniform()
        r = (TAIL_R_BLUE[0] + (TAIL_R_BLUE[1] - TAIL_R_BLUE[0]) * u_r if blue else
             TAIL_R_MIDDLE[0] + (TAIL_R_MIDDLE[1] - TAIL_R_MIDDLE[0]) * u_r if rho < 0.70 else
             TAIL_R_SECOND[0] + (TAIL_R_SECOND[1] - TAIL_R_SECOND[0]) * u_r if rho < 0.90 else
             TAIL_R_CREAM[0] + (TAIL_R_CREAM[1] - TAIL_R_CREAM[0]) * u_r ** TAIL_R_CREAM[2])
        tp_lo, tp_hi = next(v for r0, v in TAIL_TAPER if rho >= r0)
        strands.append({"x": float(x), "y": float(y), "rho": rho, "th": th, "b": int(bund[i]), "blue": blue,
                        "r": float(r), "stag": float(rng.uniform(0.0, 1.0)),
                        "taper": float(tp_lo + (tp_hi - tp_lo) * rng.uniform()),
                        "voff": float(rng.uniform(0.0, 0.10)), "vk": float(rng.uniform(0.85, 1.12)),
                        "wa": float(TAIL_WAVY[0][0] + (TAIL_WAVY[0][1] - TAIL_WAVY[0][0])
                                    * rng.uniform() ** TAIL_WAVY[0][2]),
                        "wl": float(rng.uniform(*TAIL_WAVY[1])),
                        "wp": float(rng.uniform(0, 2 * math.pi)),
                        "oph": float(rng.uniform(0, 2 * math.pi)),
                        "ol": float(rng.uniform(*TAIL_OVAL[1]) * rng.choice((-1, 1)))})
    rng_m = np.random.default_rng(seed + 31)
    rng_f = np.random.default_rng(seed + 43)    # the fans' own draws, so the rest keep theirs
    rng_w = np.random.default_rng(seed + 71)    # the swirls' own draws
    for i, c in enumerate(strands):
        c["thin"] = next(v for r0, v in TAIL_THIN if c["rho"] >= r0)
        c["fan"] = None
        if TAIL_FAN and i >= n_shell:    # a middle strand: its end turned out over the dome's face (TAIL_FAN)
            a_ = TAIL_FAN[0] * float(rng_f.uniform(-1.0, 1.0))
            c["fan"] = (a_, float(TAIL_FAN[2] * rng_f.uniform(-1.0, 1.0)))
        c["swirl"] = float(TAIL_SWIRL[0] * rng_w.uniform(-1.0, 1.0)) if (TAIL_SWIRL and i >= n_shell) else 0.0
        if TAIL_SPLAY and i < n_shell:    # a shell strand's fine end turns a little round the mass, its own way
            c["swirl"] = float(TAIL_SPLAY[0] * rng_w.uniform(-1.0, 1.0))
        if c["blue"] and c["swirl"]:     # a pale-blue middle strand turns less (TAIL_SWIRL[2]): end-on its colour
            c["swirl"] *= TAIL_SWIRL[2]  # would draw its arc over the face, a hook
            c["fan"] = (c["fan"][0], c["fan"][1] * TAIL_SWIRL[2]) if c["fan"] else None
        c["L"] = tail_dome_len(c)
        c["s0"] = None
        if TAIL_MIDDLE_START and i >= n_shell:   # starts inside the hidden core: where, tail_trim finds on the shaped strand
            c["u_s0"] = float(rng_m.uniform(0.0, 1.0))
            c["s0"] = TAIL_MIDDLE_START[1]
    used = sorted({c["b"] for c in strands})
    remap = {b: i for i, b in enumerate(used)}
    for c in strands:
        c["b"] = remap[c["b"]]
        c["ca"] = float(rng.uniform(*TAIL_CURL) * rng.choice((-1, 1)))
        c["flip"] = False
        c["fray"] = TAIL_FRAY_RHO is not None and TAIL_FRAY_RHO[0] <= c["rho"] <= TAIL_FRAY_RHO[1]
        if c["fray"]:       # a strand that parts stays full to its parting; its plies then thin as a strand's end does
            c["taper"] = TAIL_FRAY + 0.006
        c["fs"] = [float(rng.uniform(*TAIL_FRAY_SPREAD)) for _ in range(2)]
        c["fl"] = [float(rng.uniform(-0.006, -0.002)) for _ in range(2)]   # the plies end inside the strand's end
        c["fa"] = float(rng.uniform(0, 2 * math.pi))
    waves = [{"a": float(rng.uniform(*TAIL_LOCK_WAVE[0])), "l": float(rng.uniform(*TAIL_LOCK_WAVE[1])),
              "p": float(rng.uniform(0, 2 * math.pi)), "dir": float(rng.uniform(0, 2 * math.pi))} for _ in used]
    for c in strands:
        c["wave"] = waves[c["b"]]
    # each bundle's place round the mass (the circular mean of its strands' angles) and how far out it sits: its lock
    # wave sways round the mass there (tail_lock_wave)
    for b, wv in enumerate(waves):
        mem = [c for c in strands if c["b"] == b]
        wv["th"] = float(math.atan2(sum(math.sin(c["th"]) for c in mem), sum(math.cos(c["th"]) for c in mem)))
        wv["rho"] = float(math.hypot(np.mean([c["x"] for c in mem]), np.mean([c["y"] for c in mem])))
    # the outer shells' bundles part a little: each strand turns toward its bundle's middle (the circular mean of its
    # outer members' angles), and each bundle stands out or sinks a little, its own way
    n_b = len(used)
    puff = [float(rng.uniform(-1.0, 1.0)) * TAIL_PART[3] for _ in range(n_b)]
    rng_k = np.random.default_rng(seed + 83)    # the locks' own draws
    mids = []
    for b in range(n_b):
        mem = [c for c in strands if c["b"] == b and c["rho"] >= 0.90]
        if not mem:
            continue
        tb = math.atan2(sum(math.sin(c["th"]) for c in mem), sum(math.cos(c["th"]) for c in mem))
        mids.append(tb)
        d0 = [float((c["th"] - tb + math.pi) % (2 * math.pi) - math.pi) for c in mem]
        a0 = max(max(abs(x) for x in d0), 1e-6)
        way = float(rng_k.choice((-1.0, 1.0)))
        for k_, (c, x) in enumerate(sorted(zip(mem, d0), key=lambda t: t[1])):
            c["dth"] = -x
            c["puff"] = puff[b]
            # its place round the lock's middle (TAIL_LOCK_TWIST): across it as laid, in front or behind by turns
            ph = math.acos(max(-1.0, min(1.0, x / a0)))
            c["lock"] = (a0, ph if k_ % 2 == 0 else -ph, way)
    mids = sorted(m % (2 * math.pi) for m in mids)
    for c in strands:
        if 0.70 <= c["rho"] < 0.90 and len(mids) > 1:    # the second shell: toward the parting nearest it
            th = c["th"] % (2 * math.pi)
            nxt = next((m for m in mids if m > th), mids[0] + 2 * math.pi)
            prv = max((m for m in mids if m <= th), default=mids[-1] - 2 * math.pi)
            gap = 0.5 * (prv + nxt)
            c["dth"] = float((gap - th + math.pi) % (2 * math.pi) - math.pi) * TAIL_PART_FILL[0] / TAIL_PART[0]
    for c in strands:
        c.setdefault("dth", 0.0)
        c.setdefault("puff", 0.0)
        c.setdefault("lock", None)
        c["lift"], c["lift_side"] = 0.0, 0.0
    # a few small locks of outer cream strands lift off the mass toward their ends, spread round it: each lock's
    # strands neighbours, lifting together and ending together, so no tip stands alone
    cand = sorted((c for c in strands if c["rho"] >= 0.90 and not c["blue"]), key=lambda c: c["th"])
    if TAIL_LIFT[0] and cand:
        step = len(cand) / TAIL_LIFT[0]
        k0 = rng.uniform(0, step)
        for j in range(TAIL_LIFT[0]):
            k = int(k0 + j * step)
            lift, side = float(TAIL_LIFT[1] * rng.uniform(0.75, 1.0)), float(rng.uniform(-1.0, 1.0))
            lead = cand[k % len(cand)]
            for m in range(TAIL_LIFT[3]):
                c = cand[(k + m) % len(cand)]
                c["lift"], c["lift_side"] = lift * (1.0 - 0.12 * m), side
                c["L"] = max(min(lead["L"] - 0.003 * m, TAIL_DOME_TIP), TAIL_LENGTH - TAIL_ENDS_WITHIN + 0.002)
    # a few small locks of outer cream strands arc clear of the mass along their middles (TAIL_ARC), on the upper
    # flanks either side of the top; their ends stay on the mass, so no tip stands proud
    for c in strands:
        c["arc"] = None
    if TAIL_ARC and TAIL_ARC[0]:
        rng_a = np.random.default_rng(seed + 59)
        n_lock, (a_lo, a_hi), (s_a, s_b), n_per, zones = TAIL_ARC
        cand = sorted((c for c in strands if c["rho"] >= 0.90 and not c["blue"] and not c["lift"]),
                      key=lambda c: c["th"] % (2 * math.pi))
        for j in range(n_lock):
            z0, z1 = zones[j % len(zones)]
            inz = [c for c in cand if z0 <= math.degrees(c["th"]) % 360.0 <= z1 and c["arc"] is None]
            if len(inz) < n_per:
                continue
            k = int(rng_a.integers(0, len(inz) - n_per + 1))
            A_ = float(rng_a.uniform(a_lo, a_hi))
            sa_, sb_ = s_a + float(rng_a.uniform(0.0, 0.02)), s_b - float(rng_a.uniform(0.0, 0.03))
            for m in range(n_per):
                inz[k + m]["arc"] = (A_ * (1.0 - 0.15 * m), sa_ + 0.004 * m, sb_ - 0.004 * m)
    return strands, n_b


def tail_strand_s(L):
    """The strand's points along it: close where it leaves the collar and toward its fine end."""
    a = [TAIL_S0, 0.0, 0.004, 0.010, 0.018, 0.029, 0.044, 0.062]
    x = 0.062
    while x + TAIL_STEP < L - 0.052:
        x += TAIL_STEP
        a.append(x)
    end = [L - 0.046, L - 0.034, L - 0.023, L - 0.013] + [L - TAIL_TIP_ROUND * (1.0 - u_) for u_ in TAIL_TIP_RINGS]
    return np.array([v for v in a if v < end[0] - 0.008] + end)      # the pole, at L, is added by tail_finish


def tail_end_shape(s, L, taper, thin):
    """The share of its radius a strand (or a ply) keeps along its end, which is at L: thinning gently (smoothstep)
    over its last taper to thin of it, then closing over its last TAIL_TIP_ROUND on an ellipse's end (its pole at L)."""
    s = np.asarray(s, float)
    k = 1.0 - (1.0 - thin) * smoothstep(L - taper, L - TAIL_TIP_ROUND, s)
    u = np.clip((s - (L - TAIL_TIP_ROUND)) / TAIL_TIP_ROUND, 0, 1)
    return k * np.sqrt(np.maximum(1.0 - u * u, 0.0))


def tail_radius(c, s):
    """A strand's radius along it: bound a little tighter in the ferrule, then even, then thinning gently over its
    last c["taper"] to c["thin"] of it (TAIL_THIN) and closing in a rounded tip (tail_end_shape)."""
    s = np.asarray(s, float)
    body = c["r"] * (0.72 + 0.28 * smoothstep(-0.001, 0.010, s))
    return body * tail_end_shape(s, c["L"], c["taper"], c["thin"])


def tail_sides(c):
    """How many sides round a strand's tube (TAIL_SIDES, by how far out it sits)."""
    return next(v for r0, v in TAIL_SIDES if c["rho"] >= r0)


def tail_place(M0, d, e1, e2, s, x, y, dth=None):
    """Points of a strand at (x, y) across the mass (unit disc) at distances s along it: the envelope (tail_env and
    tail_aspect) drawn in over the end (tail_pull), turned by the mass's slow twist and by dth (the strand's own turn
    toward its bundle: TAIL_PART), about the middle line (tail_mid, the rest stream's lazy S)."""
    s = np.atleast_1d(np.asarray(s, float))
    H, A, tw = tail_env(s) * tail_pull(s), tail_aspect(s), tail_twist(s)
    if dth is not None:
        tw = tw + dth
    xr, yr = x * np.cos(tw) - y * np.sin(tw), x * np.sin(tw) + y * np.cos(tw)
    return tail_mid(M0, d, e1, e2, s) + np.outer(H * A * xr, e2) + np.outer(H * yr, e1)


def tail_lock_wave(e1, e2, wv, s):
    """A bundle's sway at s (all its strands sway together, TAIL_LOCK_WAVE): round the mass at the bundle's own place
    (turning with the mass's twist), or for a bundle nearer the middle than TAIL_LOCK_TANG its own way across it."""
    s = np.atleast_1d(np.asarray(s, float))
    a = wv["a"] * np.sin(2 * math.pi * s / wv["l"] + wv["p"]) * smoothstep(TAIL_LOCK_IN[0], TAIL_LOCK_IN[1], s)
    if wv.get("rho", 0.0) >= TAIL_LOCK_TANG:
        th = wv["th"] + tail_twist(s)
        return a[:, None] * (np.outer(-np.sin(th), e2) + np.outer(np.cos(th), e1))
    return np.outer(a, math.cos(wv["dir"]) * e2 + math.sin(wv["dir"]) * e1)


def tail_curve_s(L):
    """A strand's points as the hair node groups get them: its own (tail_strand_s), then on past its end to
    TAIL_LENGTH (cut off again after, tail_cut_ends). The groups sample a strand's bundle guide at the same share of
    its length (Clump's Sample Curve, by factor), so every curve and every guide spans the same stretch: a strand that
    ends early is drawn toward its guide where it is, never toward the guide's own drawn-in end."""
    s = tail_strand_s(L)
    if L < TAIL_LENGTH - 0.001:
        s = np.concatenate([s, np.arange(L + 0.008, TAIL_LENGTH - 0.002, 0.008), [TAIL_LENGTH]])
    return s


def tail_curves(M0, d, e1, e2, strands, n_b):
    """The strands as hair curves, the bundles' guide curves first (one per bundle, through its strands' middle);
    every curve spans the same stretch (tail_curve_s)."""
    curves = []
    for b in range(n_b):
        mem = [c for c in strands if c["b"] == b]
        cx, cy = np.mean([c["x"] for c in mem]), np.mean([c["y"] for c in mem])
        s = tail_strand_s(TAIL_LENGTH)
        P = tail_place(M0, d, e1, e2, s, cx, cy) + tail_lock_wave(e1, e2, mem[0]["wave"], s)
        curves.append({"P": P, "r": np.full(len(s), 0.001), "tv": s, "guide": True, "gi": b, "sid": -1})
    for i, c in enumerate(strands):
        s = tail_curve_s(c["L"])
        mid_ = c["rho"] < TAIL_MIDDLE[0]
        # a middle strand (hidden in the core but for its end) keeps its own place: its bundle's parting, sway and
        # puff would gather the ends on the dome's face into knots with bare patches between them
        part = 0.0 * s if mid_ else tail_part_turn(c, s)
        rope = None
        if c.get("lock") and TAIL_LOCK_TWIST:   # an outer lock's strand: round the lock's middle, a loose rope
            a0, ph, way = c["lock"]
            sh = tail_part_share(s)
            k_in = smoothstep(TAIL_LOCK_TWIST[2][0], TAIL_LOCK_TWIST[2][1], s)
            psi = way * 2 * math.pi * np.maximum(s - TAIL_LOCK_TWIST[2][0], 0.0) / TAIL_LOCK_TWIST[0]
            half = a0 * (1.0 - sh)                        # the lock's half-width (radians round the mass)
            part = c["dth"] + half * np.cos(ph + psi)    # its middle, then across it
            k_out = 1.0 - smoothstep(c["L"] - TAIL_END_SETTLE[0], c["L"] - TAIL_END_SETTLE[0] * (1 - TAIL_END_SETTLE[1]),
                                     s)     # settled over the end (tail_end_settle holds its place round the mass)
            rope = TAIL_LOCK_TWIST[1] * half * np.sin(ph + psi) * k_in * k_out * c["rho"] * tail_env(s) * tail_pull(s)
        P = tail_place(M0, d, e1, e2, s, c["x"], c["y"], part)
        if not mid_:
            P = P + tail_lock_wave(e1, e2, c["wave"], s)
        # round the mass and across it at this strand's place (turning with the mass and toward its bundle)
        th = c["th"] + tail_twist(s) + part
        tang = np.outer(-np.sin(th), e2) + np.outer(np.cos(th), e1)
        radl = np.outer(np.cos(th), e2) + np.outer(np.sin(th), e1)
        if rope is not None:      # in front of the lock's middle or behind it
            P += rope[:, None] * radl
        # its bundle stands out or sinks a little where the bundles part
        if c["puff"] and not mid_:
            P += (c["puff"] * smoothstep(TAIL_PART[1], TAIL_PART[2], s))[:, None] * radl
        # its fine end curls round the mass, its own way, and a little in (never out of it)
        tt = smoothstep(c["L"] - 0.04, c["L"], s)[:, None] ** 2
        P += tt * (c["ca"] * tang - 0.35 * abs(c["ca"]) * radl)
        # a lifted strand drifts off the mass toward its end, and a little round it
        if c["lift"]:
            lt = c["lift"] * smoothstep(TAIL_LIFT[2], c["L"], s)[:, None] ** 1.5
            P += lt * (radl + 0.5 * c["lift_side"] * tang)
        # an arcing lock leaves the mass along its middle and comes back onto it (TAIL_ARC)
        if c.get("arc"):
            A_, sa_, sb_ = c["arc"]
            P += (A_ * np.sin(math.pi * np.clip((s - sa_) / (sb_ - sa_), 0, 1)) ** 2)[:, None] * radl
        # a middle strand's end turns out over the dome's face (TAIL_FAN)
        if c.get("fan"):
            fo, fr = tail_fan_out(c, c["L"], s)
            P += np.asarray(fo)[:, None] * radl + np.asarray(fr)[:, None] * tang
        # its own small ripple round the mass
        side = tang if c["rho"] > 0.05 else np.tile(e2, (len(s), 1))
        P += (c["wa"] * np.sin(2 * math.pi * s / c["wl"] + c["wp"]) * smoothstep(0.01, 0.06, s))[:, None] * side
        curves.append({"P": P, "r": tail_radius(c, s), "tv": s, "guide": False, "gi": c["b"], "sid": i,
                       "cw": TAIL_MIDDLE_CLUMP if c["rho"] < TAIL_MIDDLE[0] else
                       TAIL_PART_FILL[1] if c["rho"] < 0.90 else 1.0})
    cv = bpy.data.hair_curves.new("tail_strands")
    cv.add_curves([len(c["P"]) for c in curves])
    cv.position_data.foreach_set("vector", np.concatenate([c["P"] for c in curves]).astype(np.float32).ravel())
    for name, key in (("radius", "r"), ("tv", "tv")):
        a = cv.attributes.get(name) or cv.attributes.new(name, "FLOAT", "POINT")
        a.data.foreach_set("value", np.concatenate([c[key] for c in curves]).astype(np.float32))
    cv.attributes.new("guide_curve_index", "INT", "CURVE").data.foreach_set(
        "value", np.array([c["gi"] for c in curves], np.int32))
    cv.attributes.new("is_guide", "BOOLEAN", "CURVE").data.foreach_set(
        "value", np.array([c["guide"] for c in curves], bool))
    cv.attributes.new("sid", "INT", "CURVE").data.foreach_set("value", np.array([c["sid"] for c in curves], np.int32))
    cv.attributes.new("clump_w", "FLOAT", "CURVE").data.foreach_set(
        "value", np.array([c.get("cw", 1.0) for c in curves], np.float32))
    cv.set_types(type="POLY")
    ob = bpy.data.objects.new("tail_strands", cv)
    bpy.context.scene.collection.objects.link(ob)
    return ob


TAIL_GROUPS = {
    # bundles gather a little toward their guides, more along the length, spreading a little again at the very ends
    "Clump Hair Curves": {"Factor": 0.40, "Shape": 0.0, "Tip Spread": 0.0015, "Clump Offset": 0.0, "Seed": 3,
                          "Existing Guide Map": True, "Preserve Length": True},
    # a slow wander per strand (noise by its root, cumulative along it), most along its body and least at its end, so
    # the ends stay in one soft mass instead of fanning out into fingers
    "Hair Curves Noise": {"Factor": 1.0, "Distance": 0.0010, "Shape": -0.6, "Scale": 40.0, "Scale along Curve": 2.0,
                          "Offset per Curve": 0.35, "Seed": 5, "Cumulative Offset": True, "Preserve Length": False},
    # fine wisps: a little frizz, only toward the ends
    "Frizz Hair Curves": {"Factor": 1.0, "Distance": 0.0003, "Shape": 0.92, "Seed": 7, "Cumulative Offset": True,
                          "Preserve Length": False},
    "Smooth Hair Curves": {"Amount": 0.5, "Shape": 0.0, "Iterations": 3, "Weight": 0.5, "Lock Tips": False,
                           "Preserve Length": False},
}


def tail_hair_groups():
    names = [n for n, v in TAIL_GROUPS.items() if v is not None]
    have = {g.name for g in bpy.data.node_groups}
    with bpy.data.libraries.load(str(HAIR_ASSETS), link=False) as (src, dst):
        dst.node_groups = [n for n in names if n not in have]
    return {n: bpy.data.node_groups[n] for n in names}


def tail_gn_tree(name):
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    return ng, ng.nodes.new("NodeGroupInput"), ng.nodes.new("NodeGroupOutput")


def tail_eval(ob, ng):
    md = ob.modifiers.new("gn", "NODES")
    md.node_group = ng
    dg = bpy.context.evaluated_depsgraph_get()
    gs = ob.evaluated_get(dg).evaluated_geometry()
    return md, gs


def tail_shape_strands(ob, groups=None):
    """Stage one: the hair node groups (in TAIL_GROUPS' order) shape the strands round their bundles' guides; the
    guides are dropped. Returns each strand's shaped points, radii and s (lists, in strand order)."""
    groups = TAIL_GROUPS if groups is None else groups
    g = tail_hair_groups()
    ng, gin, gout = tail_gn_tree("tail_shape")
    N = ng.nodes
    cur = gin.outputs[0]
    for name, vals in groups.items():
        if vals is None:
            continue
        n = N.new("GeometryNodeGroup")
        n.node_tree = g[name]
        ng.links.new(cur, n.inputs["Geometry"])
        for k, v in vals.items():
            n.inputs[k].default_value = v
        if name == "Clump Hair Curves":            # each curve gathers by its own share of the factor (clump_w)
            cw = N.new("GeometryNodeInputNamedAttribute")
            cw.data_type = "FLOAT"
            cw.inputs["Name"].default_value = "clump_w"
            mul = N.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = vals["Factor"]
            ng.links.new(cw.outputs["Attribute"], mul.inputs[0])
            ng.links.new(mul.outputs[0], n.inputs["Factor"])
        cur = n.outputs["Geometry"]
    isg = N.new("GeometryNodeInputNamedAttribute")
    isg.data_type = "BOOLEAN"
    isg.inputs["Name"].default_value = "is_guide"
    dl = N.new("GeometryNodeDeleteGeometry")
    dl.domain = "CURVE"
    ng.links.new(cur, dl.inputs["Geometry"])
    ng.links.new(isg.outputs["Attribute"], dl.inputs["Selection"])
    sty = N.new("GeometryNodeCurveSplineType")     # the groups hand back Catmull-Rom curves: keep our own points
    sty.spline_type = "POLY"
    ng.links.new(dl.outputs["Geometry"], sty.inputs["Curve"])
    ng.links.new(sty.outputs["Curve"], gout.inputs[0])
    md, gs = tail_eval(ob, ng)
    cv = gs.curves
    n = len(cv.points)
    P = np.zeros(n * 3, np.float32)
    cv.position_data.foreach_get("vector", P)
    P = P.reshape(-1, 3).astype(float)
    r = np.zeros(n, np.float32)
    cv.attributes["radius"].data.foreach_get("value", r)
    tv = np.zeros(n, np.float32)
    cv.attributes["tv"].data.foreach_get("value", tv)
    off = np.zeros(len(cv.curves) + 1, np.int32)
    cv.curve_offset_data.foreach_get("value", off)
    sid = np.zeros(len(cv.curves), np.int32)
    cv.attributes["sid"].data.foreach_get("value", sid)
    out = {int(sid[k]): (P[off[k]:off[k + 1]], r[off[k]:off[k + 1]].astype(float), tv[off[k]:off[k + 1]].astype(float))
           for k in range(len(cv.curves))}
    ob.modifiers.remove(md)
    bpy.data.node_groups.remove(ng)
    return out


def tail_fray(shaped, strands, d, e1, e2):
    """Stage two: a strand inside the mass (c["fray"]) parts into its two plies over its last TAIL_FRAY. Its own body
    thins to a point within 1 cm of the parting, between its plies (so no cut end shows), and the plies start inside
    it and run on along the strand's own shaped path, drifting a little apart, untwisting, thinning a little and
    closing in rounded tips (tail_end_shape). Returns tubes [(points, radii, s, strand index, is_ply)]."""
    tubes = []
    for i, c in enumerate(strands):
        P, r, s = shaped[i]
        if not c["fray"]:
            tubes.append((P, r, s, i, False))
            continue
        L = s[-1]
        cut = L - TAIL_FRAY
        r_c = float(np.interp(cut, s, r))
        keep = s < cut - 0.002
        add = np.array([cut, cut + 0.005, cut + 0.010])
        Pk = np.vstack([P[keep], np.array([[np.interp(x, s, P[:, k]) for k in range(3)] for x in add])])
        rk = np.append(r[keep], TAIL_TIP_R + (r_c - TAIL_TIP_R) * np.array([1.0, 0.5, 0.0]))
        sk = np.append(s[keep], add)
        tubes.append((Pk, rk, sk, i, False))
        t_end = unit(P[-1] - P[-2])
        for k in range(2):
            Lp = L + c["fl"][k]
            s0 = cut - 0.004
            sp = np.append(s0 + (Lp - TAIL_TIP_ROUND - s0) * np.array([0.0, 0.35, 0.7, 1.0]),
                           [Lp - TAIL_TIP_ROUND * (1.0 - u_) for u_ in TAIL_TIP_RINGS[1:]])
            cen = np.array([[np.interp(x, s, P[:, j]) for j in range(3)] if x <= L else P[-1] + t_end * (x - L)
                            for x in sp])
            tng = np.gradient(cen, axis=0)
            tng /= np.linalg.norm(tng, axis=1, keepdims=True) + 1e-12
            a = c["fa"] + math.pi * k + TAIL_FRAY_TWIST * smoothstep(cut, Lp, sp)   # the plies turn about each other
            ref = np.cos(a)[:, None] * e2[None, :] + np.sin(a)[:, None] * e1[None, :]
            ref -= tng * (ref * tng).sum(1, keepdims=True)
            ref /= np.linalg.norm(ref, axis=1, keepdims=True) + 1e-12
            gap = 0.36 * r_c + c["fs"][k] * smoothstep(cut, Lp, sp) ** 1.3
            Pp = cen + ref * gap[:, None]
            rp = 0.58 * r_c * tail_end_shape(sp, Lp, Lp - cut, TAIL_PLY_THIN)
            tubes.append((Pp, rp, sp, i, True))
    return tubes


def tail_tubes_mesh(tubes, strands, M0, d):
    """Sweep a round profile along every tube with both ends capped (Curve to Mesh, Fill Caps), with its strand's
    number of sides (tail_sides; a ply TAIL_PLY_SIDES); the plies get a little of the Frizz group first. Returns
    vertices, s along the strand (for the texture), tube index, faces and each vertex's ring's place along the rest
    axis from the mouth (for the weights: a ring's vertices share it)."""
    cv = bpy.data.hair_curves.new("tail_tubes")
    cv.add_curves([len(t[0]) for t in tubes])
    pts = np.concatenate([t[0] for t in tubes])
    cv.position_data.foreach_set("vector", pts.astype(np.float32).ravel())
    for name, vals in (("radius", np.concatenate([t[1] for t in tubes])), ("tv", np.concatenate([t[2] for t in tubes])),
                       ("ws", (pts - M0) @ d)):
        a = cv.attributes.get(name) or cv.attributes.new(name, "FLOAT", "POINT")
        a.data.foreach_set("value", vals.astype(np.float32))
    cv.attributes.new("tube", "INT", "CURVE").data.foreach_set("value", np.arange(len(tubes), dtype=np.int32))
    cv.attributes.new("is_ply", "BOOLEAN", "CURVE").data.foreach_set("value", np.array([t[4] for t in tubes], bool))
    nsd = np.array([TAIL_PLY_SIDES if t[4] else tail_sides(strands[t[3]]) for t in tubes], np.int32)
    cv.attributes.new("nsides", "INT", "CURVE").data.foreach_set("value", nsd)
    cv.set_types(type="POLY")
    ob = bpy.data.objects.new("tail_tubes", cv)
    bpy.context.scene.collection.objects.link(ob)
    g = tail_hair_groups()
    ng, gin, gout = tail_gn_tree("tail_tubes")
    N = ng.nodes
    isp = N.new("GeometryNodeInputNamedAttribute")
    isp.data_type = "BOOLEAN"
    isp.inputs["Name"].default_value = "is_ply"
    sep = N.new("GeometryNodeSeparateGeometry")
    sep.domain = "CURVE"
    ng.links.new(gin.outputs[0], sep.inputs["Geometry"])
    ng.links.new(isp.outputs["Attribute"], sep.inputs["Selection"])
    fz = N.new("GeometryNodeGroup")
    fz.node_tree = g["Frizz Hair Curves"]
    for k, v in TAIL_PLY_FRIZZ.items():
        fz.inputs[k].default_value = v
    ng.links.new(sep.outputs["Selection"], fz.inputs["Geometry"])
    jn = N.new("GeometryNodeJoinGeometry")
    nsa = N.new("GeometryNodeInputNamedAttribute")
    nsa.data_type = "INT"
    nsa.inputs["Name"].default_value = "nsides"
    groups = [(sep.outputs["Inverted"], int(k)) for k in sorted(set(nsd[~np.array([t[4] for t in tubes], bool)]))]
    if any(t[4] for t in tubes):
        groups.append((fz.outputs["Geometry"], TAIL_PLY_SIDES))
    for src_sock, n_sides in groups:
        cmp_ = N.new("FunctionNodeCompare")
        cmp_.data_type = "INT"
        cmp_.operation = "EQUAL"
        ng.links.new(nsa.outputs["Attribute"], cmp_.inputs["A"])
        cmp_.inputs["B"].default_value = n_sides
        sel = N.new("GeometryNodeSeparateGeometry")
        sel.domain = "CURVE"
        ng.links.new(src_sock, sel.inputs["Geometry"])
        ng.links.new(cmp_.outputs["Result"], sel.inputs["Selection"])
        sty = N.new("GeometryNodeCurveSplineType")
        sty.spline_type = "POLY"
        ng.links.new(sel.outputs["Selection"], sty.inputs["Curve"])
        cc = N.new("GeometryNodeCurvePrimitiveCircle")
        cc.inputs["Resolution"].default_value = n_sides
        cc.inputs["Radius"].default_value = 1.0
        ctm = N.new("GeometryNodeCurveToMesh")
        ctm.inputs["Fill Caps"].default_value = True
        rad = N.new("GeometryNodeInputRadius")
        ng.links.new(sty.outputs["Curve"], ctm.inputs["Curve"])
        ng.links.new(cc.outputs["Curve"], ctm.inputs["Profile Curve"])
        ng.links.new(rad.outputs[0], ctm.inputs["Scale"])
        ng.links.new(ctm.outputs["Mesh"], jn.inputs["Geometry"])
    ng.links.new(jn.outputs["Geometry"], gout.inputs[0])
    md, gs = tail_eval(ob, ng)
    me = gs.mesh
    n = len(me.vertices)
    P = np.zeros(n * 3, np.float32)
    me.vertices.foreach_get("co", P)
    tv = np.zeros(n, np.float32)
    me.attributes["tv"].data.foreach_get("value", tv)
    tube = np.zeros(n, np.int32)
    me.attributes["tube"].data.foreach_get("value", tube)
    ws = np.zeros(n, np.float32)
    me.attributes["ws"].data.foreach_get("value", ws)
    faces = [tuple(p.vertices) for p in me.polygons]
    ob.modifiers.remove(md)
    bpy.data.node_groups.remove(ng)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.hair_curves.remove(cv)
    return P.reshape(-1, 3).astype(float), tv.astype(float), tube, faces, ws.astype(float)


TAIL_PLY_FRIZZ = {"Factor": 1.0, "Distance": 0.0004, "Shape": 0.7, "Seed": 9, "Cumulative Offset": True,
                  "Preserve Length": False}


def tail_finish(P, tv, tube, faces, ws, tubes, strands, M0, d, e1, e2):
    """The swept tubes' last touches. Each strand's section becomes a soft oval (its two plies) turning along it
    (TAIL_OVAL); each tube's end cap (the flat face Fill Caps made) becomes the pole of its rounded tip (TAIL_TIP_ROUND),
    so every strand and ply ends in a soft rounded tip; the start caps (hidden in the ferrule, in the hidden core or inside their strand) are split
    into a fan of
    triangles from their first corner, so the exporter can work out tangents for the normal map. Then one UV pair per
    face corner: u round the tube (one turn across one column of the region, TAIL_UV_COLS; the seam column runs to 1),
    v along it from the
    strand's own offset at its own pace (so no two show the same twist), the same along its plies, so the texture runs
    on unbroken where they part. Returns vertices, the weights' s, faces, corner UVs, each vertex's tube and the tips
    (tube, point, direction)."""
    P, tv, ws, tube = P.copy(), tv.copy(), ws.copy(), np.asarray(tube).copy()
    n_t = len(tubes)
    nside = np.array([TAIL_PLY_SIDES if t[4] else tail_sides(strands[t[3]]) for t in tubes])
    ids, idx, cnt = np.unique(tube, return_index=True, return_counts=True)
    first = np.zeros(n_t, int)
    count = np.zeros(n_t, int)
    first[ids], count[ids] = idx, cnt
    nring = count // nside
    span = TAIL_LENGTH - TAIL_S0

    def vv(c, s):
        return min(max(c["voff"] + (s - TAIL_S0) / span * c["vk"] * 0.80, 0.0), 1.0)

    # the strands' oval sections
    for t, tb in enumerate(tubes):
        if tb[4]:
            continue
        c = strands[tb[3]]
        ns, a0 = nside[t], first[t]
        R = P[a0:a0 + count[t]].reshape(nring[t], ns, 3)
        cen = R.mean(1, keepdims=True)
        sv = tv[a0:a0 + count[t]].reshape(nring[t], ns)[:, :1]
        ph = 2 * math.pi * np.arange(ns)[None, :] / ns
        k = 1 + TAIL_OVAL[0] * np.cos(2 * (ph - c["oph"] - 2 * math.pi * sv / c["ol"]))
        R = cen + (R - cen) * k[..., None]
        P[a0:a0 + count[t]] = R.reshape(-1, 3)
    vi_all = np.arange(len(P))
    jring = (vi_all - first[tube]) % nside[tube]
    ngon = {min(f): fi for fi, f in enumerate(faces) if len(f) > 4}
    end_cap = {}
    for t in range(n_t):
        ns, a0 = nside[t], first[t]
        last = a0 + (nring[t] - 1) * ns
        end_cap[ngon[last]] = t
    newP, newtv, newws, newtube, newdir = [], [], [], [], []
    F, U, fans = [], [], []
    for fi, f in enumerate(faces):
        t = int(tube[f[0]])
        tb = tubes[t]
        c = strands[tb[3]]
        reg = REG_BLUE if c["blue"] else REG_CREAM
        col = TAIL_UV_COLS[1][0 if c["rho"] >= 0.9 else 1]     # the strand's column (its plies share it): lit or shaded
        ns = int(nside[t])
        if len(f) == 4:
            js = [int(jring[vi]) for vi in f]
            us = [j / ns for j in js]
            if max(js) == ns - 1 and min(js) == 0:
                us = [1.0 if j == 0 else j / ns for j in js]
            if c["flip"]:
                us = [1.0 - u for u in us]
            F.append(tuple(f))
            U.append([yarn_uv(reg, col, u, vv(c, tv[vi])) for u, vi in zip(us, f)])
        elif fi in end_cap:
            # the tip: the ellipse's pole, the rest of the ellipse's length (TAIL_TIP_ROUND x (1 - the last ring's u))
            # on along the tube; its fan's UVs the cap unrolled flat about the pole (each triangle the same size and
            # shape in the texture as on the mesh, at the strand's own texel scale along it), the pole in the middle of
            # the strand's column at the last ring's v and the unrolled sector opening back along the yarn (toward
            # smaller v, so it never leaves the region), so the yarn's texture runs onto the tip unpinched
            ring = np.array(f)
            cen = P[ring].mean(0)
            prev = P[ring - ns].mean(0)
            pv = len(P) + len(newP)
            tip = cen + unit(cen - prev) * TAIL_TIP_ROUND * (1.0 - TAIL_TIP_RINGS[-1])
            newP.append(tip)
            newtv.append(float(tv[ring[0]]) + TAIL_TIP_ROUND * (1.0 - TAIL_TIP_RINGS[-1]))
            newws.append(float((tip - M0) @ d))
            newtube.append(t)
            newdir.append(unit(cen - prev))
            v_ = vv(c, tv[ring[0]])
            u0_, v0_, u1_, v1_ = reg
            per_m = c["vk"] * 0.80 / span * (v1_ - v0_ - 6 / TEX)      # UV units per metre along the strand
            cu_, cv_ = yarn_uv(reg, col, 0.5, v_)
            arm = [P[a] - tip for a in f]
            ang_, phi = [0.0], 0.0
            for k in range(len(f) - 1):
                phi += math.acos(float(np.clip(unit(arm[k]) @ unit(arm[k + 1]), -1.0, 1.0)))
                ang_.append(phi)
            phi += math.acos(float(np.clip(unit(arm[-1]) @ unit(arm[0]), -1.0, 1.0)))
            a0_ = -math.pi / 2 - 0.5 * phi                  # the unrolled cap's sector, centred on the column's down
            uvk = [(cu_ + per_m * float(np.linalg.norm(arm[k])) * math.cos(a0_ + ang_[k]),
                    cv_ + per_m * float(np.linalg.norm(arm[k])) * math.sin(a0_ + ang_[k])) for k in range(len(f))]
            for k in range(len(f)):
                k2 = (k + 1) % len(f)
                F.append((f[k], f[k2], pv))
                end_uv = uvk[k2] if k2 else (cu_ + per_m * float(np.linalg.norm(arm[0])) * math.cos(a0_ + phi),
                                             cv_ + per_m * float(np.linalg.norm(arm[0])) * math.sin(a0_ + phi))
                U.append([uvk[k], end_uv, (cu_, cv_)])
                fans.append(len(F) - 1)
        else:
            k = len(f)
            v_ = vv(c, tv[f[0]])
            disc = [yarn_uv(reg, col, 0.5 + 0.35 * math.cos(2 * math.pi * i / k),
                            v_ + 0.002 * (1 + math.sin(2 * math.pi * i / k))) for i in range(k)]
            for i in range(1, k - 1):
                F.append((f[0], f[i], f[i + 1]))
                U.append([disc[0], disc[i], disc[i + 1]])
    if newP:
        P = np.vstack([P, np.array(newP)])
        ws = np.concatenate([ws, np.array(newws)])
        tube = np.concatenate([tube, np.array(newtube, int)])
    return P, ws, F, U, tube, list(zip(newtube, newP, newdir)), fans


def tail_core_tip():
    """Where the hidden core's rounded tip lies (m along): TAIL_CORE_EGG[1], or sooner where the dome comes within
    TAIL_CORE_GAP of the middle."""
    sx = np.linspace(TAIL_DOME[0][0], TAIL_LENGTH, 3001)
    s_t = float(sx[np.nonzero(tail_dome_out(sx) - TAIL_CORE_GAP <= 0.0)[0][0]])
    return min(s_t, TAIL_CORE_EGG[1]) if TAIL_CORE_EGG is not None else s_t


def tail_core_egg(x_):
    """The share of its size the hidden core keeps at x_ along its egg-shaped end (TAIL_CORE_EGG)."""
    if TAIL_CORE_EGG is None or x_ <= TAIL_CORE_EGG[0]:
        return 1.0
    u_ = min((x_ - TAIL_CORE_EGG[0]) / (TAIL_CORE_EGG[1] - TAIL_CORE_EGG[0]), 1.0)
    return math.sqrt(max(1.0 - u_ * u_, 0.0))


def tail_core_r(s):
    """The hidden core's half-height at s (m): TAIL_CORE of the strands' envelope drawn in at the end, at least
    TAIL_CORE_GAP under the dome, its end tapering like an egg's."""
    s = float(s)
    if s > tail_core_tip():
        return 0.0
    return float(min(TAIL_CORE * tail_env(s) * tail_pull(s), tail_dome_out(s) - TAIL_CORE_GAP)) * tail_core_egg(s)


def tail_core(M0, d, e1, e2):
    """The hidden core: a soft oval tube TAIL_CORE the size of the strands' envelope (drawn in at the end with them),
    from inside the ferrule toward the end, kept at least TAIL_CORE_GAP under the dome (TAIL_DOME); past
    TAIL_CORE_EGG[0] it narrows like an egg's end to a rounded tip at TAIL_CORE_EGG[1] (sooner where the dome comes
    within TAIL_CORE_GAP of the middle), well inside the strands' ends. Its columns read as more strands where it shows
    between them. Returns vertices, s, faces and corner UVs."""
    n = TAIL_CORE_SIDES
    s_t = tail_core_tip()
    egg = tail_core_egg
    ss = [TAIL_S0, 0.0, 0.004, 0.009, 0.016, 0.026, 0.040, 0.060, 0.085, 0.110, 0.135, 0.160, 0.185, 0.205, 0.225,
          0.240, 0.252, 0.262, 0.270, 0.277, 0.283, 0.288, 0.292]
    ss = [x for x in ss if x < s_t - 0.006] + [s_t - 0.0043, s_t - 0.0017]
    if TAIL_CORE_EGG is not None:
        ss = sorted(set([x for x in ss if x < TAIL_CORE_EGG[0]] + [TAIL_CORE_EGG[0] + (s_t - TAIL_CORE_EGG[0]) * x_
                                                                  for x_ in (0.0, 0.40, 0.65, 0.82, 0.94)]))
    rings = [(x, egg(x)) for x in ss]
    verts, s_of, faces, uvs = [], [], [], []
    span = TAIL_LENGTH - TAIL_S0
    for s, k in rings:
        H = float(min(TAIL_CORE * tail_env(s) * tail_pull(s), tail_dome_out(s) - TAIL_CORE_GAP)) * k
        A = tail_aspect(s)
        tw = tail_twist(s)
        c = tail_mid(M0, d, e1, e2, s)[0]
        for j in range(n):
            a = 2 * math.pi * j / n + tw
            verts.append(c + e2 * (A * H * math.cos(a)) + e1 * (H * math.sin(a)))
            s_of.append(s)
    nr = len(rings)
    pole = len(verts)
    verts.append(tail_mid(M0, d, e1, e2, s_t)[0])
    s_of.append(s_t)
    start = len(verts)
    verts.append(M0 + d * (TAIL_S0 - 0.0008))
    s_of.append(TAIL_S0)
    # cream all round: where it shows between the strands it reads as more cream yarn behind them (each column of
    # faces one strand's turn of the yarn's texture, in a column of the region as a strand's), so the band stays thin
    # blue strands, never a flat blue stripe
    reg = REG_CORE

    def vv(s):
        return min(max((s - TAIL_S0) / span * 0.88 + 0.05, 0.0), 1.0)

    vr = [vv(s_) for s_, _ in rings]                      # each ring's v by its place along the axis

    for k in range(nr - 1):
        for j in range(n):
            j2 = (j + 1) % n
            col = TAIL_UV_COLS[1][j % len(TAIL_UV_COLS[1])]
            faces.append((k * n + j, k * n + j2, (k + 1) * n + j2, (k + 1) * n + j))
            uvs.append([yarn_uv(reg, col, 0.0, vr[k]), yarn_uv(reg, col, 1.0, vr[k]),
                        yarn_uv(reg, col, 1.0, vr[k + 1]), yarn_uv(reg, col, 0.0, vr[k + 1])])
    # the two poles (the rounded tip, and the start hidden in the stem): a disc of UVs in the middle of the core's
    # region, each corner where its own point lies round the pole, so the texture is never pinched to a point
    u0_, v0_, u1_, v1_ = reg
    cu, cv_, rd = (u0_ + u1_) / 2, (v0_ + v1_) / 2, 0.30 * (v1_ - v0_)

    def disc(j_, k_=1.0):
        a_ = 2 * math.pi * j_ / n
        return (cu + rd * k_ * math.cos(a_), cv_ + rd * k_ * math.sin(a_))
    for j in range(n):
        j2 = (j + 1) % n
        faces.append(((nr - 1) * n + j, (nr - 1) * n + j2, pole))
        uvs.append([disc(j), disc(j2), (cu, cv_)])
        faces.append((j2, j, start))
        uvs.append([disc(j2), disc(j), (cu, cv_)])
    # wound outward: the frame (e2, e1, d) may be left-handed, so the faces are turned to make the core's signed
    # volume positive (the kit also checks every closed piece of the tail)
    V_ = np.array(verts)
    vol = sum(float(V_[f[0]] @ np.cross(V_[f[k]], V_[f[k + 1]])) for f in faces for k in range(1, len(f) - 1)) / 6.0
    if vol < 0:
        faces = [tuple(reversed(f)) for f in faces]
        uvs = [list(reversed(u_)) for u_ in uvs]
    return V_, np.array(s_of), faces, uvs


def tail_cut_ends(shaped, strands):
    """Each strand's points past its own end (tail_curve_s) are dropped once the hair node groups have shaped it."""
    out = {}
    for i, c in enumerate(strands):
        P, r, s = shaped[i]
        keep = s <= c["L"] + 1e-6
        out[i] = (P[keep], r[keep], s[keep])
    return out


def tail_core_depth(M0, d, e1, e2, P, rad):
    """How far (m) inside the hidden core's oval section (tail_core_r, tail_aspect; less its facets' sag) rings of
    radius rad about the points P lie, each at its own place along the rest axis; below 0 outside it."""
    P = np.atleast_2d(np.asarray(P, float))
    x = (P - M0) @ d
    q = P - tail_mid(M0, d, e1, e2, x)
    H = np.array([tail_core_r(x_) for x_ in x])
    A = tail_aspect(x)
    rn = np.hypot((q @ e2) / np.maximum(A * H, 1e-9), (q @ e1) / np.maximum(H, 1e-9))
    sag = 1.0 - math.cos(math.pi / TAIL_CORE_SIDES)
    return np.where(H > 0, (1.0 - rn) * np.minimum(A, 1.0) * H - H * sag, -1.0) - np.asarray(rad, float)


def tail_trim(shaped, strands, M0, d, e1, e2):
    """A middle strand (c["s0"], TAIL_MIDDLE_START) starts inside the hidden core: tested on its shaped points (after
    the hair node groups, the sway and the S have moved it), it starts at the latest place between TAIL_MIDDLE_START's
    first two (m along) where its ring lies at least TAIL_MIDDLE_START[2] inside the core (tail_core_depth), less up to
    TAIL_MIDDLE_START[3] (its own way, where it is still that far inside), or, failing that, the latest such place
    before; one that is nowhere that far inside starts with the shells, in the stem's mouth. Its shaped points before
    the start are dropped and it starts there (the point between interpolated), its flat start cap hidden in the core.
    The hair node groups shape it whole first, so it lies as it would have."""
    out = {}
    lo_, hi_, need, back = TAIL_MIDDLE_START
    for i, c in enumerate(strands):
        P, r, s = shaped[i]
        if c.get("s0") is None:
            out[i] = shaped[i]
            continue
        xs = np.arange(hi_, float(s[0]) + 0.004, -0.0005)
        Pc = np.stack([np.interp(xs, s, P[:, k]) for k in range(3)], 1)
        dep = tail_core_depth(M0, d, e1, e2, Pc, np.interp(xs, s, r))
        ok = np.nonzero(dep >= need)[0]
        if not len(ok):
            c["s0"] = None
            out[i] = shaped[i]
            continue
        j = int(ok[0])
        k = int(np.searchsorted(-xs, -(xs[j] - back * c["u_s0"])))   # its own way earlier, where still inside
        while k > j and dep[min(k, len(xs) - 1)] < need:
            k -= 1
        s0 = float(xs[min(k, len(xs) - 1)])
        c["s0"] = s0
        if s0 <= s[0]:
            out[i] = shaped[i]
            continue
        keep = s > s0 + 0.004
        P0 = np.array([np.interp(s0, s, P[:, k]) for k in range(3)])
        out[i] = (np.vstack([P0[None, :], P[keep]]), np.append(float(np.interp(s0, s, r)), r[keep]),
                  np.append(s0, s[keep]))
    return out


def tail_end_settle(shaped, strands, M0, d, e1, e2):
    """Over its last TAIL_END_SETTLE[0] each strand stops wandering round the mass: its place round the mass's middle
    (the angle about the axis) eases onto where it was at the start of that stretch, turned on only by the mass's own
    slow twist, while its distance from the middle and its place along stay as shaped. So the strands' ends close over
    the tip side by side, each in its own place, and seen end-on none crosses its neighbours in a loop."""
    E, full = TAIL_END_SETTLE
    if E <= 0:
        return shaped
    out = {}
    for i, c in enumerate(strands):
        P, r, s = shaped[i]
        L = float(s[-1])
        cen = tail_mid(M0, d, e1, e2, s)
        q = P - cen
        ax = (q @ d)[:, None] * d[None, :]
        q = q - ax
        x, y = q @ e2, q @ e1
        rad, th = np.hypot(x, y), np.arctan2(y, x)
        s_a = L - E
        th_a = float(np.interp(s_a, s, np.unwrap(th)))
        turn = tail_twist(s) + tail_part_turn(c, s)
        ref = th_a + turn - float(tail_twist(s_a) + tail_part_turn(c, s_a))
        if c.get("swirl"):
            ref = ref + c["swirl"] * smoothstep(L - (TAIL_SWIRL[1] if c["rho"] < 0.70 else TAIL_SPLAY[1]), L, s)
        w = smoothstep(s_a, s_a + E * full, s)
        dth = (ref - th + math.pi) % (2 * math.pi) - math.pi
        th2 = th + w * dth
        P2 = cen + ax + np.outer(rad * np.cos(th2), e2) + np.outer(rad * np.sin(th2), e1)
        out[i] = (P2, r, s)
    return out


def hermite_curve(P, s, x):
    """The C1 cubic through the points P at the parameters s (Catmull-Rom tangents by s), at the parameters x."""
    P, s, x = np.asarray(P, float), np.asarray(s, float), np.asarray(x, float)
    n = len(s)
    m = np.zeros_like(P)
    m[1:-1] = (P[2:] - P[:-2]) / (s[2:] - s[:-2])[:, None]
    m[0] = (P[1] - P[0]) / (s[1] - s[0])
    m[-1] = (P[-1] - P[-2]) / (s[-1] - s[-2])
    k = np.clip(np.searchsorted(s, x, side="right") - 1, 0, n - 2)
    h = (s[k + 1] - s[k])
    t = ((x - s[k]) / h)[:, None]
    h = h[:, None]
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * P[k] + (t ** 3 - 2 * t ** 2 + t) * h * m[k]
            + (-2 * t ** 3 + 3 * t ** 2) * P[k + 1] + (t ** 3 - t ** 2) * h * m[k + 1])


TAIL_TIP_TUCK = (0.0035, 0.035)   # a strand whose tip lies more than the first (m) from every other strand's
                            # surface (as their centre lines and radii give it) has its last stretch (the second, m)
                            # bent gently toward the nearest one by the difference, so no lone tip stands proud
                            # (TAIL_TIP_PROUD measures it on the mesh)


def tail_tip_tuck(shaped):
    """No lone tip proud: each strand's tip that lies more than TAIL_TIP_TUCK[0] from every other strand's surface
    (point to their centre lines' segments, less their radii) has its last TAIL_TIP_TUCK[1] bent toward the nearest
    point of the nearest strand by the excess (smoothstep along it, so the bend is gentle). Returns the strands' new
    (points, radii, s)."""
    keys = sorted(shaped)
    A, B, rA, rB, own = [], [], [], [], []
    for i in keys:
        P, r, s = shaped[i]
        A.append(P[:-1]), B.append(P[1:]), rA.append(r[:-1]), rB.append(r[1:]), own.append(np.full(len(P) - 1, i))
    A, B, rA, rB, own = (np.concatenate(x) for x in (A, B, rA, rB, own))
    AB = B - A
    ab2 = np.maximum((AB * AB).sum(1), 1e-12)
    out = dict(shaped)
    for i in keys:
        P, r, s = shaped[i]
        T = P[-1]
        m = own != i
        u = np.clip(((T - A[m]) * AB[m]).sum(1) / ab2[m], 0, 1)
        Q = A[m] + AB[m] * u[:, None]
        dist = np.linalg.norm(Q - T, axis=1) - (rA[m] + (rB[m] - rA[m]) * u)
        k = int(np.argmin(dist))
        ex = float(dist[k]) - TAIL_TIP_TUCK[0]
        if ex <= 0:
            continue
        v = unit(Q[k] - T)
        w = smoothstep(float(s[-1]) - TAIL_TIP_TUCK[1], float(s[-1]), s)
        out[i] = (P + np.outer(w * ex, v), r, s)
    return out


def tail_tip_gaps(shaped, which):
    """How far each listed strand's tip lies from every other strand's surface (point to their centre lines'
    segments, less their radii), as tail_tip_tuck measures it. Returns {strand: gap (m)}."""
    keys = sorted(shaped)
    A, B, rA, rB, own = [], [], [], [], []
    for i in keys:
        P, r, s = shaped[i]
        A.append(P[:-1]), B.append(P[1:]), rA.append(r[:-1]), rB.append(r[1:]), own.append(np.full(len(P) - 1, i))
    A, B, rA, rB, own = (np.concatenate(x) for x in (A, B, rA, rB, own))
    AB = B - A
    ab2 = np.maximum((AB * AB).sum(1), 1e-12)
    out = {}
    for i in which:
        T = shaped[i][0][-1]
        m = own != i
        u = np.clip(((T - A[m]) * AB[m]).sum(1) / ab2[m], 0, 1)
        Q = A[m] + AB[m] * u[:, None]
        out[i] = float((np.linalg.norm(Q - T, axis=1) - (rA[m] + (rB[m] - rA[m]) * u)).min())
    return out


def tail_tip_settle(pre, laid, strands, M0, d, e1, e2):
    """TAIL_TIP_SINK: once every strand is laid (tail_tip_lay), each shell strand whose tip still lies more than
    TAIL_TIP_SINK[0] from every other strand's surface is laid again from its shape before the lay (pre), its line
    run inside the dome at its tip by the excess (summed over the rounds, at most TAIL_TIP_SINK[1]). Returns the
    strands' new (points, radii, s) and the sinks."""
    sink = {}
    shells = [i for i, c in enumerate(strands) if c["rho"] >= 0.70]
    for _ in range(TAIL_TIP_SINK[2]):
        more = {i: g - TAIL_TIP_SINK[0] for i, g in tail_tip_gaps(laid, shells).items() if g > TAIL_TIP_SINK[0]
                and sink.get(i, 0.0) < TAIL_TIP_SINK[1] - 1e-6}
        if not more:
            break
        for i, ex in more.items():
            sink[i] = min(sink.get(i, 0.0) + ex, TAIL_TIP_SINK[1])
        re = tail_tip_lay(pre, strands, M0, d, e1, e2, sink=sink, only=set(more))
        laid = dict(laid)
        laid.update({i: re[i] for i in more})
    return laid, sink


def tail_radial(M0, d, e1, e2, P):
    """The way out from the mass's middle (tail_mid at each point's place along the rest axis), square to the axis, at
    the points P (unit vectors), and their distances out."""
    P = np.atleast_2d(np.asarray(P, float))
    q = P - tail_mid(M0, d, e1, e2, (P - M0) @ d)
    q = q - np.outer(q @ d, d)
    n_ = np.linalg.norm(q, axis=1)
    return q / np.maximum(n_, 1e-12)[:, None], n_


def tail_tip_lay(shaped, strands, M0, d, e1, e2, sink=None, only=None):
    """The lead's ruling 14 as built (TAIL_TIP_LAY; a middle strand's TAIL_MIDDLE_LAY). Over its last TAIL_TIP_LAY[1]
    each shell strand is laid along a line turning in toward the mass's middle at TAIL_TIP_LAY[0] (against its place
    along the rest axis) through its tip, where the tip lies on the dome: wherever its path stands out from that line
    (following the dome's shoulder, it turns in faster) it is drawn in onto it, blending in (smoothstep) over the
    TAIL_TIP_LAY[1] x TAIL_TIP_LAY[2] before the stretch, so its end runs out along the flank to its tip on the
    outline, the tips of the strands ending after it lying over it there. Then, for every strand (a middle strand's
    limit TAIL_MIDDLE_LAY), each step of its centre line over that last stretch that still turns in faster than the
    limit (its true angle in space against the way out from the middle, tail_radial) is raised out to it, the rest of
    the strand with it. Run after every other end step (the dome, the settle, the resampling and the tuck), so the
    tips as built keep it. sink: how far (m) each listed strand's line runs inside the dome at its tip
    (TAIL_TIP_SINK); only: lay just these. Returns the strands' new (points, radii, s)."""
    out = dict(shaped)
    for i, c in enumerate(strands):
        if only is not None and i not in only:
            continue
        shell = c["rho"] >= 0.70
        lay = TAIL_TIP_LAY if shell else TAIL_MIDDLE_LAY
        if not lay:
            continue
        deg, E, ease = lay
        tn = math.tan(math.radians(deg))
        P, r, s = shaped[i]
        P, s, r = np.array(P, float), np.asarray(s, float), np.asarray(r, float)
        L = float(s[-1])
        a_, b_ = L - E * (1.0 + ease) - 0.010, L - TAIL_RING_KEEP[1]
        if shell and b_ - a_ > 0.004 and int(np.sum((s > a_) & (s < b_))) < int((b_ - a_) / 0.002):
            # the stretch it is drawn in over, sampled finely first, so the lay bends it smoothly (the rings are
            # placed again after, tail_resample, by how it turns)
            sn = np.r_[s[s <= a_], np.arange(a_ + 0.002, b_, 0.002), s[s >= b_]]
            P, r, s = hermite_curve(P, s, sn), np.interp(sn, s, r), sn
        if shell and lay[2] > 0:       # drawn in onto the laid line through its tip
            qh, rho_ = tail_radial(M0, d, e1, e2, P)
            x = (P - M0) @ d
            line = rho_[-1] - (sink or {}).get(i, 0.0) + tn * (x[-1] - x)
            w = smoothstep(x[-1] - E * (1.0 + ease), x[-1] - E, x)
            # where its path crosses the line, a smooth minimum (TAIL_TIP_LAY_SOFT, none near the tip, which stays
            # on the line), so the strand bends onto the line in a curve, never a crease
            k_ = TAIL_TIP_LAY_SOFT * (1.0 - smoothstep(x[-1] - 0.015, x[-1] - 0.005, x))
            a_ = line - rho_
            soft = -np.maximum(k_, 1e-9) * np.log1p(np.exp(np.minimum(-a_ / np.maximum(k_, 1e-9), 50.0)))
            drop = w * np.where(k_ > 1e-6, np.minimum(soft, 0.0), np.minimum(a_, 0.0))
            P = P + drop[:, None] * qh
        for j in range(len(s) - 1):
            sm = 0.5 * (s[j] + s[j + 1])
            if sm < L - E:
                continue
            lim = math.radians(deg) if shell else \
                math.radians(90.0 - (90.0 - deg) * float(smoothstep(L - E, L - E + ease * E, sm)))
            qh = tail_radial(M0, d, e1, e2, P[j])[0][0]
            t = P[j + 1] - P[j]
            a = -float(t @ qh)
            n_ = t + a * qh
            nn = float(np.linalg.norm(n_))
            if a > math.tan(lim) * nn:
                P[j + 1:] += (n_ - math.tan(lim) * nn * qh) - t
        out[i] = (P, r, s)
    return out


def tail_resample(shaped):
    """Each strand's middle, between its first TAIL_RING_KEEP[0] (the collar) and its last TAIL_RING_KEEP[1] (its
    end), resampled along the smooth curve through its shaped points (hermite_curve): a new point where the curve has
    turned TAIL_RING_TURN since the last one, or run TAIL_RING_GAP[1], whichever comes first (and never closer than
    TAIL_RING_GAP[0]). The radius follows by s. Returns the strands' new (points, radii, s)."""
    out = {}
    th_max = math.radians(TAIL_RING_TURN)
    for i, (P, r, s) in shaped.items():
        L = float(s[-1])
        lo = s[s <= TAIL_RING_KEEP[0] + 1e-9]
        a = float(lo[-1]) if len(lo) else float(s[0])
        b = float(s[s >= L - TAIL_RING_KEEP[1] - 1e-9][0])
        if b - a < 2 * TAIL_RING_GAP[0]:
            out[i] = (P, r, s)
            continue
        xs = np.linspace(a, b, max(int((b - a) / 0.0005) + 1, 3))
        C = hermite_curve(P, s, xs)
        T = np.diff(C, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
        turn = np.r_[0.0, np.cumsum(np.arccos(np.clip((T[1:] * T[:-1]).sum(1), -1, 1)))]
        turn = np.r_[turn, turn[-1]]
        new, j = [], 0
        while True:
            lim = np.nonzero((turn > turn[j] + th_max) | (xs > xs[j] + TAIL_RING_GAP[1]))[0]
            jj = int(lim[0]) - 1 if len(lim) else len(xs) - 1
            jj = max(jj, j + 1)
            while jj < len(xs) - 1 and xs[jj] - xs[j] < TAIL_RING_GAP[0]:
                jj += 1
            if jj >= len(xs) - 1 or xs[-1] - xs[jj] < TAIL_RING_GAP[0]:
                break
            new.append(float(xs[jj]))
            j = jj
        keep_a, keep_b = s <= a + 1e-9, s >= b - 1e-9
        sn = np.r_[s[keep_a], np.array(new), s[keep_b]]
        Pn = np.vstack([P[keep_a], hermite_curve(P, s, np.array(new)) if new else np.zeros((0, 3)), P[keep_b]])
        out[i] = (Pn, np.interp(sn, s, r), sn)
    return out


def build_tail_strands(M0, d, e1, e2, seed=11):
    """The whole tail mesh data: strands (through the hair node groups) and the core. Returns vertices, each
    vertex's s for the weights (its ring's place along the rest axis from the mouth, the same for every vertex of a
    ring, so each ring moves as one and vertices near each other in space follow their joints alike, even where a
    wisp curls), faces, corner UVs, the strands' layout, each vertex's strand (-1: the core) and the strands' tips
    (strand, point, direction)."""
    strands, n_b = tail_layout(seed)
    ob = tail_curves(M0, d, e1, e2, strands, n_b)
    shaped = tail_cut_ends(tail_shape_strands(ob), strands)
    shaped = tail_trim(tail_dome_fit(tail_end_settle(shaped, strands, M0, d, e1, e2), strands, M0, d, e1, e2), strands,
                       M0, d, e1, e2)
    if TAIL_RING_TURN:
        shaped = tail_resample(shaped)
    if TAIL_TIP_TUCK:
        shaped = tail_tip_tuck(shaped)
    if TAIL_TIP_LAY:
        pre = shaped
        shaped = tail_tip_lay(pre, strands, M0, d, e1, e2)
        TAIL_TIP_SUNK.clear()
        if TAIL_TIP_SINK:       # a shell tip still standing proud once every strand is laid lies down on the yarn
            shaped, sunk = tail_tip_settle(pre, shaped, strands, M0, d, e1, e2)
            TAIL_TIP_SUNK.update(sunk)
        if TAIL_RING_TURN:      # the lay bends each strand's last stretch: its rings placed again by how it turns
            shaped = tail_resample(shaped)
    cv = ob.data
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.hair_curves.remove(cv)
    tubes = tail_fray(shaped, strands, d, e1, e2)
    turns = []
    for Pt, r_t, s_t, i_t, ply_t in tubes:
        if ply_t or len(Pt) < 3:
            continue
        tg = np.diff(np.asarray(Pt, float), axis=0)
        tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-12
        ang = np.degrees(np.arccos(np.clip((tg[1:] * tg[:-1]).sum(1), -1.0, 1.0)))
        sm = np.asarray(s_t, float)[1:-1]
        body = (sm > TAIL_RING_BODY[0]) & (sm < float(s_t[-1]) - TAIL_RING_BODY[1])
        turns += [float(a) for a in ang[body]]
    turns = np.array(turns) if turns else np.zeros(1)
    TAIL_RING_SEEN.clear()
    TAIL_RING_SEEN.update({"rings": int(len(turns)), "median_deg": round(float(np.median(turns)), 1),
                           "p90_deg": round(float(np.percentile(turns, 90)), 1),
                           "max_deg": round(float(turns.max()), 1), "over_10_deg": int((turns > 10).sum())})
    P, tv, tube, faces, ws = tail_tubes_mesh(tubes, strands, M0, d)
    P, ws, faces, uvs, tube, tips, fans = tail_finish(P, tv, tube, faces, ws, tubes, strands, M0, d, e1, e2)
    vstrand = np.array([tubes[t][3] for t in tube], int)
    tips = [(tubes[t][3], np.asarray(p, float), np.asarray(u, float)) for t, p, u in tips if not tubes[t][4]]
    tube_ = np.asarray(tube)
    starts = {}     # each middle strand that starts inside the core: its first ring's vertices
    for t, tb in enumerate(tubes):
        if not tb[4] and strands[tb[3]].get("s0") is not None:
            starts[tb[3]] = np.nonzero(tube_ == t)[0][:tail_sides(strands[tb[3]])]
    start_in = {}
    if TAIL_CORE:
        Pc, sc, fc, uc = tail_core(M0, d, e1, e2)
        bvh_c = BVHTree.FromPolygons([tuple(map(float, v)) for v in Pc], [list(f) for f in fc])
        for i_, vi in starts.items():      # how far inside the core's surface (m; below 0 outside it)
            dep = []
            for v in P[vi]:
                loc, nrm, _, dist = bvh_c.find_nearest(Vector(v))
                dep.append(dist if float((Vector(v) - loc) @ nrm) < 0 else -dist)
            start_in[i_] = float(min(dep))
        base = len(P)
        P = np.concatenate([P, Pc])
        ws = np.concatenate([ws, (Pc - M0) @ d])   # the core's rings lie square to the axis
        faces = faces + [tuple(i + base for i in f) for f in fc]
        uvs = uvs + uc
        vstrand = np.concatenate([vstrand, np.full(len(Pc), -1, int)])
    return P, ws, faces, uvs, strands, n_b, vstrand, tips, {"fans": fans, "start_in": start_in}


def tri_uv_stretch(P3, UV):
    """Each triangle's UV stretch: the larger over the smaller singular value of its map from the surface (in its own
    plane) to the UVs, 1 for a triangle drawn in the texture at its own shape; P3 (n, 3, 3) corners, UV (n, 3, 2)."""
    a1, a2 = P3[:, 1] - P3[:, 0], P3[:, 2] - P3[:, 0]
    n_ = np.cross(a1, a2)
    x_ = a1 / (np.linalg.norm(a1, axis=1, keepdims=True) + 1e-15)
    y_ = np.cross(n_ / (np.linalg.norm(n_, axis=1, keepdims=True) + 1e-15), x_)
    M3 = np.stack([np.stack([(a1 * x_).sum(1), (a2 * x_).sum(1)], 1), np.stack([(a1 * y_).sum(1), (a2 * y_).sum(1)], 1)], 1)
    MU = np.stack([UV[:, 1] - UV[:, 0], UV[:, 2] - UV[:, 0]], 2)
    J = MU @ np.linalg.inv(M3)
    sv = np.linalg.svd(J, compute_uv=False)
    return sv[:, 0] / np.maximum(sv[:, 1], 1e-12)


TAIL_RUN_GAP = 0.0005       # a gap in the side silhouette counts when wider than this (a pixel at 2000 px per metre)
TAIL_RING_TURN_MAX = 12.0   # no strand's centre line turns by more than this (deg) from one ring to the next along its
TAIL_RING_BODY = (0.005, 0.013)   # body (its first and its last this-many metres, where the root sits in the stem and
                            # the tip rounds off, left out): rings closer where it bends (TAIL_RING_TURN), so a bend shows
                            # as a smooth curve, never facets
TAIL_RING_SEEN = {}         # what build_tail_strands measured


def tail_side_profile(P, faces, M0, d, knot_h, fracs):
    """The tail's side silhouette at rest as the critics measure it: seen straight from the side (along the world's
    left-right axis), in the column over the rest axis's point s = f x TAIL_LENGTH: its full height (top to bottom),
    how much of that is filled and in how many separate runs (gaps wider than TAIL_RUN_GAP), as shares of the knot's
    height; its width seen from above there; and the column's top and bottom (heights in the kit's space, m). Exact
    for the mesh: every triangle crossing the column's plane adds the segment where it cuts it.
    [(f, s, height, filled, runs, width, top, bottom)]."""
    T = []
    for f in faces:
        for k in range(1, len(f) - 1):
            T.append((f[0], f[k], f[k + 1]))
    T = np.array(T)
    Y, Z, X = P[:, 1], P[:, 2], P[:, 0]
    out = []
    for f in fracs:
        s = TAIL_LENGTH * min(f, 0.999)
        y0 = M0[1] + d[1] * s
        a = Y[T] - y0
        cr = (a.min(1) < 0) & (a.max(1) > 0)
        if not cr.any():
            out.append((round(float(f), 4), round(s, 4), 0.0, 0.0, 0, 0.0, None, None))
            continue
        Tc, A = T[cr], a[cr]
        lo, hi = np.full(len(Tc), np.inf), np.full(len(Tc), -np.inf)
        xlo, xhi = np.full(len(Tc), np.inf), np.full(len(Tc), -np.inf)
        for i, j in ((0, 1), (1, 2), (2, 0)):
            ai, aj = A[:, i], A[:, j]
            m = ai * aj < 0
            t = ai[m] / (ai[m] - aj[m])
            z = Z[Tc[m, i]] + t * (Z[Tc[m, j]] - Z[Tc[m, i]])
            x = X[Tc[m, i]] + t * (X[Tc[m, j]] - X[Tc[m, i]])
            lo[m], hi[m] = np.minimum(lo[m], z), np.maximum(hi[m], z)
            xlo[m], xhi[m] = np.minimum(xlo[m], x), np.maximum(xhi[m], x)
        ok = np.isfinite(lo) & np.isfinite(hi)
        lo, hi = lo[ok], hi[ok]
        o = np.argsort(lo)
        runs, filled, cur_lo, cur_hi = 0, 0.0, None, None
        for l_, h_ in zip(lo[o], hi[o]):
            if cur_hi is None or l_ > cur_hi + TAIL_RUN_GAP:
                if cur_hi is not None:
                    filled += cur_hi - cur_lo
                runs += 1
                cur_lo, cur_hi = l_, h_
            else:
                cur_hi = max(cur_hi, h_)
        filled += cur_hi - cur_lo
        out.append((round(float(f), 4), round(s, 4), round(float(hi.max() - lo.min()) / knot_h, 4),
                    round(filled / knot_h, 4), runs, round(float(xhi[ok].max() - xlo[ok].min()) / knot_h, 4),
                    round(float(hi.max()), 5), round(float(lo.min()), 5)))
    return out


# the lead's ruling 14, as the kit checks the end at rest: a rounded dome, never a cone
TAIL_END_FINE = 0.001       # the end's side outline is cut every mm ...
TAIL_END_ZONE = 0.060       # ... over its last 6 cm (m)
TAIL_END_WIDTH = ((0.95, 0.45), (0.975, 0.30))   # at least these shares of the knot's height tall (the side
                            # silhouette) and wide (seen from above) at these shares of the length
TAIL_END_BULGE = 0.02       # each edge of the side outline (its top and its bottom, from the mass's middle) at least
                            # this share of the knot's height outside the straight line from where it is at 90% of the
                            # length to the tip, at 92.5, 95 and 97.5%: the outline bulges outward over the last 10%
TAIL_TIP_BUMP = (0.0015, 0.006)   # no bump in the end's side outline over its last 6 cm: a high more than the first
                            # (m) above the lows on both sides of it within the second (m), a tip standing up out of it
TAIL_TIP_PROUD = 0.005      # no strand's tip more than this (m) from every other strand: no lone tip standing proud
TAIL_START_IN = 0.001       # every middle strand's first ring at least this (m) inside the hidden core's surface
TAIL_TIP_CROWD = (0.003, 6) # no tip with more than the second's number of other tips within the first (m) of it: the
                            # tips spread over the dome's face, never meeting at one centre


def tail_end_measures(P, faces, tips, M0, d, e1, e2, knot_h):
    """The end at rest against the lead's ruling 14. Its side outline (as tail_side_profile cuts it) every
    TAIL_END_FINE over its last TAIL_END_ZONE: the top's and the bottom's distances from the mass's middle line
    (tail_mid); how each bulges outside the straight line from 90% of the length to the tip; the bumps in each (a high
    above the lows either side, TAIL_TIP_BUMP); and each strand's tip: how far from every other strand (a BVH of the
    other strands' and the core's faces), how many other tips lie near it, how far from the middle seen end-on and how
    far it turns in toward the middle (its last stretch's direction against the way out from the middle there)."""
    tip_s = np.array([float((p - M0) @ d) for _, p, _ in tips])
    s_end = float(tip_s.max())
    ss = np.round(np.arange(TAIL_LENGTH - TAIL_END_ZONE, min(s_end, TAIL_LENGTH * 0.999) - 1e-6, TAIL_END_FINE), 4)
    cut = tail_side_profile(P, faces, M0, d, knot_h, [x / TAIL_LENGTH for x in ss])
    mid = tail_mid(M0, d, e1, e2, ss)
    rows = []
    for x, c_, m_ in zip(ss, cut, mid):
        if c_[6] is None:
            continue
        rows.append((float(x), float(c_[6] - m_[2]), float(m_[2] - c_[7])))
    sa = np.array([r[0] for r in rows])
    out = {"outline_mm": [[round(r[0], 4), round(r[1] * 1000, 2), round(r[2] * 1000, 2)] for r in rows]}
    w = int(round(TAIL_TIP_BUMP[1] / TAIL_END_FINE))
    bumps, bulge = [], {}
    for k, name in ((1, "top"), (2, "bottom")):
        a = np.array([r[k] for r in rows])
        for i in range(1, len(a) - 1):
            if a[i] >= a[i - 1] and a[i] > a[i + 1]:
                lo_ = max(a[max(0, i - w):i].min(), a[i + 1:i + 1 + w].min())
                if a[i] - lo_ > 0.0002:
                    bumps.append({"edge": name, "s": round(float(sa[i]), 4), "m": round(float(a[i] - lo_), 5)})
        a90 = float(np.interp(0.90 * TAIL_LENGTH, sa, a))
        bulge[name] = []
        for f in (0.925, 0.95, 0.975):
            got = float(np.interp(f * TAIL_LENGTH, sa, a))
            chord = a90 * (1.0 - f) / 0.10
            bulge[name].append({"share_along": f, "edge_K": round(got / knot_h, 3), "chord_K": round(chord / knot_h, 3),
                                "bulge_K": round((got - chord) / knot_h, 3)})
    out["bulge"] = bulge
    out["bumps"] = sorted(bumps, key=lambda b: -b["m"])
    # each strand's tip
    Pl = [tuple(map(float, v)) for v in P]
    bvh = BVHTree.FromPolygons(Pl, [list(f) for f in faces])
    return out, bvh, tip_s


def tail_tip_measures(out, bvh, fstrand, tips, tip_s, M0, d, e1, e2, strands=None):
    """The second half of tail_end_measures: each tip's distance from every other strand, its crowd, its place
    end-on and its turn in toward the middle: its last ring's direction against the way out from the middle there, as
    a true angle in space, and seen end-on (its part in toward the middle against its part along the axis); the
    shells' tips apart (TAIL_TURN_IN_MAX, TAIL_END_ON_MAX)."""
    gaps, inward, rad, shell = [], [], [], []
    shell_s = [0.0, 0.0]    # the outer shell's and the second's farthest tip along the rest axis (m)
    for (i, p, u), s_ in zip(tips, tip_s):
        hits = bvh.find_nearest_range(Vector(p), 0.02)
        g_ = min((h[3] for h in hits if fstrand[h[2]] != i), default=0.02)
        gaps.append(g_)
        q = p - tail_mid(M0, d, e1, e2, s_)[0]
        q = q - d * float(q @ d)
        r_ = float(np.linalg.norm(q))
        rad.append(r_)
        if r_ > 0.004:
            a_in = -float(u @ (q / r_))
            inward.append(math.degrees(math.asin(max(-1.0, min(1.0, a_in)))))
            if strands is not None and strands[i]["rho"] >= 0.70:
                shell.append((inward[-1], math.degrees(math.atan2(a_in, float(u @ d))), int(i)))
        if strands is not None and strands[i]["rho"] >= 0.70:   # how far along each shell's tips reach as built
            k_ = 0 if strands[i]["rho"] >= 0.90 else 1
            shell_s[k_] = max(shell_s[k_], float(s_))
    pts = np.array([p for _, p, _ in tips])
    D = np.linalg.norm(pts[:, None, :] - pts[None, :, :], axis=2)
    crowd = (D < TAIL_TIP_CROWD[0]).sum(1) - 1
    gi = int(np.argmax(gaps))
    out.update({"tips": len(tips), "tip_s_m": [round(float(tip_s.min()), 4), round(float(tip_s.max()), 4)],
                "tip_s_quartiles_m": [round(float(np.percentile(tip_s, q_)), 4) for q_ in (25, 50, 75)],
                "proud_max_m": round(float(max(gaps)), 4), "proud_max_strand": int(tips[gi][0]),
                "proud_over_3mm": int(sum(1 for g_ in gaps if g_ > 0.003)),
                "crowd_max": int(crowd.max()), "tips_within_4mm_of_middle": int(sum(1 for r_ in rad if r_ < 0.004)),
                "tip_radius_quartiles_mm": [round(float(np.percentile(rad, q_)) * 1000, 1) for q_ in (25, 50, 75)],
                "tip_turn_in_deg": [round(float(np.mean(inward)), 1), round(float(max(inward)), 1)] if inward else None})
    if shell:
        w_ = max(shell)
        we_ = max(shell, key=lambda x: x[1])
        out.update({"shell_tips": len(shell),
                    "shell_turn_in_deg": [round(float(np.mean([x[0] for x in shell])), 1), round(w_[0], 1)],
                    "shell_turn_in_worst_strand": w_[2],
                    "shell_turn_in_p90_deg": round(float(np.percentile([x[0] for x in shell], 90)), 1),
                    "shell_end_on_deg": round(we_[1], 1), "shell_end_on_worst_strand": we_[2],
                    "shell_over_turn_in": int(sum(1 for x in shell if x[0] > TAIL_TURN_IN_MAX)),
                    "shell_tip_s_max_m": [round(shell_s[0], 4), round(shell_s[1], 4)]})
    return out


# the lead's ruling 16, as the kit checks the pale-blue band at rest: seen from either side and from the third-person
# camera's place behind (orthographic rays every TAIL_BLUE_GRID, from these places round Tassel, (az, up) in degrees
# as the critics give them: az 0 in front, 90 Tassel's left, 180 behind)
TAIL_BLUE_VIEWS = (("left", 90.0, 0.0), ("right", -90.0, 0.0), ("behind 150", 150.0, 25.0),
                   ("behind 160", 160.0, 25.0), ("behind 180", 180.0, 25.0), ("behind 200", -160.0, 25.0))
TAIL_BLUE_GRID = 0.0008
TAIL_BLUE_SEEN = (0.10, 6, 4)   # from each: at least this share of the tail's visible yarn pale blue, from at least
                            # this many blue strands (each showing at least 10 mm2) in at least this many bundles
TAIL_BLUE_HEIGHT = (0.45, 0.90)  # from either side, the blue's mean height in the plume (0 its bottom edge, 1 its top,
                            # column by column) within these: its upper middle ...
TAIL_BLUE_TOP = 0.35        # ... and at most this share of the plume's top edge blue: the topmost locks cream


def tail_blue_views(bvh, fstrand, P, strands):
    """How the pale-blue band shows at rest from each of TAIL_BLUE_VIEWS: orthographic rays every TAIL_BLUE_GRID over
    the tail, the first face each hits (a strand's, or the core's, which is cream): the share of the hits that are
    blue, the blue strands showing (at least 10 mm2 each) and their bundles; from the sides also the blue's mean height
    in the plume, column by column (0 its bottom edge, 1 its top) and the share of columns whose top is blue."""
    res = {}
    g = TAIL_BLUE_GRID
    for name, az, el in TAIL_BLUE_VIEWS:
        a, e = math.radians(az), math.radians(el)
        cam = np.array((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
        r = -cam
        u = unit(np.cross(r, np.array((0.0, 0.0, 1.0))))
        v = np.cross(u, r)
        pu, pv, pr = P @ u, P @ v, P @ r
        t0 = float(pr.min()) - 0.05
        us = np.arange(pu.min() - g, pu.max() + g, g)
        vs = np.arange(pv.min() - g, pv.max() + g, g)
        hit_s, hit_v, hit_c = [], [], []
        rv = Vector(r)
        for ci, x in enumerate(us):
            for y in vs:
                o = u * x + v * y + r * t0
                loc, nrm, idx, dist = bvh.ray_cast(Vector(o), rv, 1.0)
                if idx is not None:
                    hit_s.append(int(fstrand[idx]))
                    hit_v.append(float(y))
                    hit_c.append(ci)
        hs_ = np.array(hit_s)
        blue = np.array([sid >= 0 and strands[sid]["blue"] for sid in hit_s])
        need = int(round(10e-6 / (g * g)))
        ids, cnt = np.unique(hs_[blue], return_counts=True) if blue.any() else (np.array([], int), np.array([], int))
        seen = [int(i) for i, c in zip(ids, cnt) if c >= need]
        row = {"hits": int(len(hs_)), "blue_share": round(float(blue.mean()), 3) if len(hs_) else 0.0,
               "blue_strands_seen": len(seen), "blue_bundles_seen": len({strands[i]["b"] for i in seen})}
        if el == 0.0:
            hv, hc = np.array(hit_v), np.array(hit_c)
            rel, tops, cols = [], 0, 0
            for ci in np.unique(hc):
                m = hc == ci
                if m.sum() < 10:
                    continue
                lo_, hi_ = hv[m].min(), hv[m].max()
                cols += 1
                top_i = np.nonzero(m)[0][np.argmax(hv[m])]
                tops += int(blue[top_i])
                if hi_ - lo_ > 0.005:
                    rel += list((hv[m & blue] - lo_) / (hi_ - lo_))
            row["blue_mean_height"] = round(float(np.mean(rel)), 3) if rel else None
            row["top_edge_blue_share"] = round(tops / max(cols, 1), 3)
        res[name] = row
    return res


TAIL_END_RADIAL = (0.60, 20.0, 0.0005, 0.35)   # the end seen straight end-on (orthographic rays along the rest
                            # axis, every third (m)) over the middle first share of the end's disc (its radius half the
                            # side silhouette's mean height and width at 90%): of the strand direction showing there
                            # (each ray's hit weighted by how much of its strand's direction lies across the view, so an
                            # end seen end-on counts little and a strand lying flat across it fully), at most the fourth
                            # within the second (deg) of radial, toward or away from the middle, both for all the
                            # strands and for the outer two shells' alone (the strands that lie along the dome, which
                            # made the spokes): the face's yarn ends spread over it, never spokes running in to one
                            # centre nor a starburst of ends pointing out. Directions at random give about 0.22, spokes
                            # all toward the middle 1; the file before gave 0.27 for all and 0.42 for the outer two
                            # shells, whose strands ran in to the middle


def tail_end_radial(P, s_of, faces, fstrand, bvh, M0, d, e1, e2, r_end, strands):
    """The end's face seen straight end-on (TAIL_END_RADIAL): orthographic rays along the rest axis toward the root,
    over the middle of the end's disc; for each ray that meets a strand first, that strand's direction there (from the
    face's ring nearer the root to its ring nearer the tip: each vertex's s is its ring's), the share of it lying across
    the view (the weight) and its angle to the way out from the middle (0 radial, 90 round it). Returns the weighted
    share within TAIL_END_RADIAL[1] deg of radial (all the strands; the outer two shells'), the mean weight, the rays
    and the share meeting the core."""
    P = np.asarray(P, float)
    s_of = np.asarray(s_of, float)
    sa = (P - M0) @ d
    end = P[sa >= 0.90 * TAIL_LENGTH]
    c1 = 0.5 * float((end @ e1).max() + (end @ e1).min())
    c2 = 0.5 * float((end @ e2).max() + (end @ e2).min())
    R = TAIL_END_RADIAL[0] * r_end
    g = TAIL_END_RADIAL[2]
    o0 = M0 + d * (float(sa.max()) + 0.05) + e1 * c1 + e2 * c2
    fdir = {}
    num = den = num_s = den_s = 0.0
    rays = core = 0
    for x in np.arange(-R, R + 1e-9, g):
        for y in np.arange(-R, R + 1e-9, g):
            rr = math.hypot(x, y)
            if rr > R or rr < 0.001:
                continue
            loc, nrm, idx, dist = bvh.ray_cast(Vector(o0 + e1 * x + e2 * y), Vector(-d), 1.0)
            if idx is None:
                continue
            rays += 1
            if fstrand[idx] < 0:
                core += 1
                continue
            if idx not in fdir:
                f = list(faces[idx])
                sv = s_of[f]
                mid_ = 0.5 * (sv.min() + sv.max())
                if sv.max() - sv.min() < 1e-7:
                    fdir[idx] = None
                else:
                    lo_ = [i for i in f if s_of[i] < mid_]
                    hi_ = [i for i in f if s_of[i] >= mid_]
                    fdir[idx] = P[hi_].mean(0) - P[lo_].mean(0)
            t_ = fdir[idx]
            if t_ is None:
                continue
            n_ = float(np.linalg.norm(t_))
            if n_ < 1e-9:
                continue
            a_, b_ = float(t_ @ e1) / n_, float(t_ @ e2) / n_
            w = math.hypot(a_, b_)
            if w < 1e-6:
                continue
            ang = math.degrees(math.acos(min(1.0, abs(a_ * x + b_ * y) / (w * rr))))
            den += w
            num += w * (ang <= TAIL_END_RADIAL[1])
            if strands[int(fstrand[idx])]["rho"] >= 0.7:
                den_s += w
                num_s += w * (ang <= TAIL_END_RADIAL[1])
    return {"radial_share": round(num / max(den, 1e-9), 3),
            "radial_share_outer_shells": round(num_s / max(den_s, 1e-9), 3),
            "outer_shells_weight": round(den_s / max(den, 1e-9), 3),
            "across_mean": round(den / max(rays - core, 1), 3),
            "rays": rays, "core_share": round(core / max(rays, 1), 3), "disc_radius_m": round(r_end, 4),
            "within_m": round(R, 4)}


TAIL_SKY_VIEWS = (("the third-person camera from 150 deg", 150.0, 25.0),
                  ("the third-person camera from 160 deg", 160.0, 25.0),
                  ("the third-person camera from 180 deg", 180.0, 25.0),
                  ("behind on the right", -150.0, 10.0), ("behind on the left", 150.0, 10.0),
                  ("the front-left three-quarter", 45.0, 10.0),
                  ("the third-person camera from 160 deg, 40 deg up", 160.0, 40.0),
                  ("the concept's camera on the right", -60.0, 10.0), ("the concept's camera on the left", 60.0, 10.0),
                  ("the left", 90.0, 0.0), ("straight behind", 180.0, 0.0), ("behind and below", 180.0, -25.0),
                  ("above", 180.0, 89.9))   # name, round from the front (deg; 90 is Tassel's left), up (deg): the play
                            # cameras' directions (the third-person camera 4 m behind and above, behind on either
                            # side, the front-left three-quarter), the concept's camera on either side and the axis
                            # views (orthographic rays from the right see what those from the left do, and from below
                            # what those from above do, so each is looked through once)
TAIL_SKY_GRID = 0.0006      # ... orthographic rays this far apart (m) through the tail alone at rest
TAIL_SKY_MAX = 150.0        # ... and the sky seen through it, inside its outline, at most this (mm2) from each
TAIL_CORE_SEEN_MAX = 0.06   # ... and the hidden core at most this share of the tail's yarn seen from each (the critics'
                            # LOOK-CORE: a parting shows the second shell's yarn, the core only a little shade)


def tail_sky_views(bvh, P, fcore=None):
    """Sky seen through the tail at rest from each of TAIL_SKY_VIEWS: orthographic rays every TAIL_SKY_GRID over the
    tail alone; the rays that meet nothing and are shut in by rays that meet it (not joined to the edge of the view
    through other rays that meet nothing) are sky seen through it. Returns, per view, that area (mm2), the largest
    window's (mm2) and the share of the rays meeting the tail whose first face is the hidden core's (fcore: each
    face's, True for the core)."""
    res = {}
    g = TAIL_SKY_GRID
    for name, az, el in TAIL_SKY_VIEWS:
        a, e = math.radians(az), math.radians(el)
        cam = np.array((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
        r = -cam
        u = unit(np.cross(r, np.array((0.0, 0.0, 1.0))) if abs(r[2]) < 0.99 else np.array((1.0, 0.0, 0.0)))
        v = np.cross(u, r)
        pu, pv, pr = P @ u, P @ v, P @ r
        t0 = float(pr.min()) - 0.05
        us = np.arange(pu.min() - g, pu.max() + g, g)
        vs = np.arange(pv.min() - g, pv.max() + g, g)
        rv = Vector(r)
        hit = np.zeros((len(us), len(vs)), bool)
        n_core = 0
        for i, x in enumerate(us):
            for j, y in enumerate(vs):
                fi = bvh.ray_cast(Vector(u * x + v * y + r * t0), rv, 1.0)[2]
                hit[i, j] = fi is not None
                if fi is not None and fcore is not None and fcore[fi]:
                    n_core += 1
        miss = ~hit
        out = np.zeros_like(miss)
        stack = [(i, j) for i in range(miss.shape[0]) for j in (0, miss.shape[1] - 1) if miss[i, j]] + \
                [(i, j) for j in range(miss.shape[1]) for i in (0, miss.shape[0] - 1) if miss[i, j]]
        while stack:
            i, j = stack.pop()
            if out[i, j]:
                continue
            out[i, j] = True
            for a_, b_ in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= a_ < miss.shape[0] and 0 <= b_ < miss.shape[1] and miss[a_, b_] and not out[a_, b_]:
                    stack.append((a_, b_))
        win = miss & ~out
        # the largest window: its connected rays
        lab = np.zeros(win.shape, int)
        big, n_lab = 0, 0
        for i, j in zip(*np.nonzero(win)):
            if lab[i, j]:
                continue
            n_lab += 1
            stack, size = [(i, j)], 0
            while stack:
                a_, b_ = stack.pop()
                if lab[a_, b_] or not win[a_, b_]:
                    continue
                lab[a_, b_] = n_lab
                size += 1
                for c_, d_ in ((a_ + 1, b_), (a_ - 1, b_), (a_, b_ + 1), (a_, b_ - 1)):
                    if 0 <= c_ < win.shape[0] and 0 <= d_ < win.shape[1] and win[c_, d_] and not lab[c_, d_]:
                        stack.append((c_, d_))
            big = max(big, size)
        res[name] = {"sky_mm2": round(float(win.sum()) * g * g * 1e6, 1), "largest_mm2": round(big * g * g * 1e6, 1),
                     "windows": n_lab, "core_share": round(n_core / max(int(hit.sum()), 1), 4)}
    return res


# the lead's ruling 2, as the kit checks it on the side profile (shares of the knot's height): about these heights at
# these shares of the length (TAIL_TARGETS, each within TAIL_TARGET_TOL; 80% is the judges' "hold about 0.95"); the
# yarn past the collar's ring (TAIL_COLLAR_D across) TAIL_COLLAR_BY along; no 5 cm stretch growing by more than
# TAIL_GROWTH_MAX of the knot's height; at 90% one soft mass (at most TAIL_END_RUNS runs, no fingers of yarn); the
# strands' number, thickness and ends; the pale-blue band one group of several strands, none alone
TAIL_TARGETS = ((0.2, 0.55), (0.3, 0.70), (0.5, 0.85), (0.7, 1.00), (0.8, 0.95), (0.9, 0.60))
TAIL_TARGET_TOL = 0.06
TAIL_COLLAR_D = 0.031
TAIL_COLLAR_BY = 0.02           # share of the length (6 mm)
TAIL_GROWTH_MAX = 0.27          # "no 5 cm stretch grows more than about 25%" of the knot's height
TAIL_END_RUNS = 2
TAIL_STRANDS = (60, 260)
TAIL_STRAND_D = (0.003, 0.006)
TAIL_ENDS_WITHIN = 0.06         # every strand ends within this of the tip (m)
TAIL_BLUE_NEAR = 0.35           # every blue strand has another within this (unit disc): no lone blue lock


def tail_look_checks(tl, knot_h):
    """The tail's shape against the lead's ruling 2: the side profile at the targets (shares of the knot's height as
    built), the yarn past the collar's ring, the largest growth over 5 cm, the end one mass, the strands' number,
    thickness and ends, and the pale-blue band (how many, one group, none alone). Returns the numbers."""
    prof = tl["side"]
    fs = np.array([p[0] for p in prof])
    hs = np.array([p[2] for p in prof])
    res = {"knot_height_m": round(knot_h, 4)}
    got = []
    for f, want in TAIL_TARGETS:
        h = float(np.interp(f, fs, hs))
        got.append({"share_along": f, "want": want, "got": round(h, 3)})
        if abs(h - want) > TAIL_TARGET_TOL:
            problem(f"tail: its side profile is {h:.2f} of the knot's height at {100 * f:.0f}% of its length "
                    f"(about {want} wanted)")
    res["targets"] = got
    collar = float(np.interp(TAIL_COLLAR_BY, fs, hs)) * knot_h
    res["height_at_lip_m"] = round(float(hs[0]) * knot_h, 4)
    res["height_past_collar_m"] = round(collar, 4)
    if collar < TAIL_COLLAR_D:
        problem(f"tail: {collar * 1000:.1f} mm tall {TAIL_COLLAR_BY * TAIL_LENGTH * 1000:.0f} mm past the collar, "
                f"less than the collar's {TAIL_COLLAR_D * 1000:.0f} mm ring")
    full_i = int(np.argmax(hs))
    if np.any(np.diff(hs[:full_i + 1]) < -0.01):
        problem("tail: its side profile narrows somewhere between the collar and its fullest (a neck)")
    win = 0.05 / TAIL_LENGTH
    xs = np.arange(0.0, 1.0 - win + 1e-9, 0.005)
    h0, h1 = np.interp(xs, fs, hs), np.interp(xs + win, fs, hs)
    grow = h1 - h0
    rel = np.where(h0 > 0, h1 / np.maximum(h0, 1e-9) - 1, 0)
    res["growth_5cm_max"] = round(float(grow.max()), 3)
    res["growth_5cm_max_from"] = round(float(xs[int(np.argmax(grow))]), 3)
    res["growth_5cm_max_relative"] = round(float(rel.max()), 3)
    res["growth_5cm_max_relative_from"] = round(float(xs[int(np.argmax(rel))]), 3)
    if grow.max() > TAIL_GROWTH_MAX:
        problem(f"tail: it grows by {grow.max():.2f} of the knot's height over 5 cm from {xs[int(np.argmax(grow))]:.0%}"
                f" of its length (at most {TAIL_GROWTH_MAX})")
    runs90 = min(prof, key=lambda p: abs(p[0] - 0.9))[4]
    res["runs_at_90"] = runs90
    if runs90 > TAIL_END_RUNS:
        problem(f"tail: its side silhouette at 90% of its length is {runs90} separate runs (at most {TAIL_END_RUNS}: "
                f"one soft mass, no fingers of yarn)")
    strands = tl["strands"]
    dia = [2 * c["r"] for c in strands]
    ends = [c["L"] for c in strands]
    res.update({"strands": len(strands), "strand_diameter_m": [round(min(dia), 4), round(max(dia), 4)],
                "strand_ends_m": [round(min(ends), 4), round(max(ends), 4)], "end_radius_share": [list(x) for x in TAIL_THIN],
                "tip_round_m": TAIL_TIP_ROUND,
                "frayed": sum(1 for c in strands if c["fray"])})
    mid_ = [c for c in strands if c["rho"] < TAIL_MIDDLE[0]]     # the middle strands: where each starts as built
    s0_ = [c["s0"] for c in mid_ if c.get("s0") is not None]     # (tail_trim; None: in the stem's mouth)
    res.update({"middle_strands": len(mid_), "middle_start_s_m": [round(min(s0_), 3), round(max(s0_), 3)] if s0_ else None,
                "middle_from_mouth": len(mid_) - len(s0_)})
    if not TAIL_STRANDS[0] <= len(strands) <= TAIL_STRANDS[1]:
        problem(f"tail: {len(strands)} strands, outside {TAIL_STRANDS}")
    if min(dia) < TAIL_STRAND_D[0] - 1e-9 or max(dia) > TAIL_STRAND_D[1] + 1e-9:
        problem(f"tail: strands {min(dia) * 1000:.1f} to {max(dia) * 1000:.1f} mm thick, outside "
                f"{TAIL_STRAND_D[0] * 1000:.0f} to {TAIL_STRAND_D[1] * 1000:.0f} mm")
    if TAIL_LENGTH - min(ends) > TAIL_ENDS_WITHIN + 1e-9:
        problem(f"tail: a strand ends {TAIL_LENGTH - min(ends):.3f} m before the tip (all within {TAIL_ENDS_WITHIN} m)")
    rs_ = dict(TAIL_RING_SEEN)
    res["ring_turn"] = rs_
    if rs_ and rs_["max_deg"] > TAIL_RING_TURN_MAX:
        problem(f"tail: a strand's centre line turns {rs_['max_deg']:.1f} deg from one ring to the next (at most "
                f"{TAIL_RING_TURN_MAX:.0f}: facets)")
    if rs_:
        log(f"tail rings: {rs_['rings']} along the strands' bodies, each turning from the one before by "
            f"{rs_['median_deg']:.1f} deg (median), {rs_['p90_deg']:.1f} (90th percentile) and {rs_['max_deg']:.1f} at "
            f"most (at most {TAIL_RING_TURN_MAX:.0f}); {rs_['over_10_deg']} over 10 deg")
    blue = [c for c in strands if c["blue"]]
    alone = sum(1 for c in blue if min((math.hypot(c["x"] - o["x"], c["y"] - o["y"]) for o in blue if o is not c),
                                       default=9.0) > TAIL_BLUE_NEAR)
    per_b = {}
    for c in blue:
        per_b[c["b"]] = per_b.get(c["b"], 0) + 1
    bv = tl["blue_view"]
    res.update({"blue": len(blue),
                "blue_by_shell": {"outermost": sum(1 for c in blue if c["rho"] >= 0.9),
                                  "second": sum(1 for c in blue if 0.7 <= c["rho"] < 0.9),
                                  "inside": sum(1 for c in blue if c["rho"] < 0.7)},
                "blue_bundles": len(per_b), "blue_bundles_2_or_more": sum(1 for v in per_b.values() if v >= 2),
                "blue_alone": alone,
                "blue_diameter_m": [round(2 * min(c["r"] for c in blue), 4), round(2 * max(c["r"] for c in blue), 4)]
                if blue else None, "blue_seen": bv})
    if len(blue) < 8 or alone:
        problem(f"tail: the pale-blue band is {len(blue)} strands, {alone} of them alone (at least 8, none alone)")
    # the lead's ruling 16: a band of blue strands through the upper middle, read from either side and from behind
    for name, row in bv.items():
        if (row["blue_share"] < TAIL_BLUE_SEEN[0] or row["blue_strands_seen"] < TAIL_BLUE_SEEN[1]
                or row["blue_bundles_seen"] < TAIL_BLUE_SEEN[2]):
            problem(f"tail: seen from {name} the pale-blue band is {100 * row['blue_share']:.0f}% of the yarn showing, "
                    f"{row['blue_strands_seen']} blue strands in {row['blue_bundles_seen']} bundles (at least "
                    f"{100 * TAIL_BLUE_SEEN[0]:.0f}%, {TAIL_BLUE_SEEN[1]} strands in {TAIL_BLUE_SEEN[2]} bundles)")
        if "blue_mean_height" in row:
            h_ = row["blue_mean_height"]
            if h_ is None or not TAIL_BLUE_HEIGHT[0] <= h_ <= TAIL_BLUE_HEIGHT[1] \
                    or row["top_edge_blue_share"] > TAIL_BLUE_TOP:
                problem(f"tail: seen from {name} the pale-blue band sits at {h_} of the plume's height (within "
                        f"{TAIL_BLUE_HEIGHT}: its upper middle), {100 * row['top_edge_blue_share']:.0f}% of the top "
                        f"edge blue (at most {100 * TAIL_BLUE_TOP:.0f}%: the topmost locks cream)")
    # the lead's ruling 14: the end a rounded dome, never a cone
    end = tl["end"]
    ew = []
    wd = np.array([p[5] for p in prof])
    for f, want in TAIL_END_WIDTH:
        h = float(np.interp(f, fs, hs))
        w_ = float(np.interp(f, fs, wd))
        ew.append({"share_along": f, "at_least": want, "got": round(h, 3), "wide": round(w_, 3)})
        if min(h, w_) < want:
            problem(f"tail: its end is {h:.2f} of the knot's height tall (from the side) and {w_:.2f} wide (from "
                    f"above) at {100 * f:.1f}% of its length (at least {want} both ways: a rounded dome, never a "
                    f"cone)")
    res["end_heights"] = ew
    res["end"] = {k: v for k, v in end.items() if k != "outline_mm"}
    for edge, rows in end["bulge"].items():
        for r_ in rows:
            if r_["bulge_K"] < TAIL_END_BULGE:
                problem(f"tail: the {edge} of its end's side outline is {r_['bulge_K']:+.3f} of the knot's height from "
                        f"the straight line from 90% to the tip at {100 * r_['share_along']:.1f}% (at least "
                        f"{TAIL_END_BULGE} outside it: bulging outward, a dome)")
    big = [b for b in end["bumps"] if b["m"] > TAIL_TIP_BUMP[0]]
    if big:
        problem(f"tail: {len(big)} bump(s) in its end's side outline (the largest {big[0]['m'] * 1000:.1f} mm on its "
                f"{big[0]['edge']} at {big[0]['s']:.3f} m; none over {TAIL_TIP_BUMP[0] * 1000:.1f} mm)")
    if end["proud_max_m"] > TAIL_TIP_PROUD:
        problem(f"tail: strand {end['proud_max_strand']}'s tip stands {end['proud_max_m'] * 1000:.1f} mm from every "
                f"other strand (at most {TAIL_TIP_PROUD * 1000:.0f} mm: no lone tip proud)")
    if end.get("shell_turn_in_deg") and end["shell_turn_in_deg"][1] > TAIL_TURN_IN_MAX:
        problem(f"tail: {end['shell_over_turn_in']} shell strands' tips turn in toward the middle by more than "
                f"{TAIL_TURN_IN_MAX:.0f} deg as built (the most {end['shell_turn_in_deg'][1]:.1f}, strand "
                f"{end['shell_turn_in_worst_strand']}): they hook over the rim")
    if end.get("shell_end_on_deg") is not None and end["shell_end_on_deg"] > TAIL_END_ON_MAX:
        problem(f"tail: seen end-on strand {end['shell_end_on_worst_strand']}'s tip points {end['shell_end_on_deg']:.1f} "
                f"deg in toward the middle (at most {TAIL_END_ON_MAX:.0f})")
    si_ = tl.get("start_in") or {}
    res["middle_starts_inside_mm"] = round(min(si_.values()) * 1000, 2) if si_ else None
    out_ = sorted((v, k) for k, v in si_.items() if v < TAIL_START_IN)
    if out_:
        problem(f"tail: {len(out_)} middle strands start less than {TAIL_START_IN * 1000:.0f} mm inside the hidden core "
                f"(strand {out_[0][1]} at {out_[0][0] * 1000:.2f} mm): a cut start shows")
    if end["crowd_max"] > TAIL_TIP_CROWD[1]:
        problem(f"tail: {end['crowd_max']} strands' tips within {TAIL_TIP_CROWD[0] * 1000:.0f} mm of one tip (at most "
                f"{TAIL_TIP_CROWD[1]}: the tips spread over the dome, never meeting at one centre)")
    er = tl["end_radial"]
    res["end_on"] = er
    if max(er["radial_share"], er["radial_share_outer_shells"]) > TAIL_END_RADIAL[3]:
        problem(f"tail: seen straight end-on, {100 * er['radial_share']:.0f}% of the strand direction showing in the "
                f"middle {100 * TAIL_END_RADIAL[0]:.0f}% of the end's disc ({100 * er['radial_share_outer_shells']:.0f}% "
                f"of the outer two shells') lies within {TAIL_END_RADIAL[1]:.0f} deg of radial (at most "
                f"{100 * TAIL_END_RADIAL[3]:.0f}%: yarn ends spread over the face, never spokes)")
    tf = tl["tip_fans"]
    res["tip_fans"] = tf
    if tf["stretch_median"] > TAIL_TIP_UV_MAX:
        problem(f"tail: its strands' tip fans stretch the yarn's texture {tf['stretch_median']:.2f}x (the median of each "
                f"strand's median; at most {TAIL_TIP_UV_MAX:.1f})")
    log(f"tail tips: {tf['triangles']} triangles round {tf['strands']} strands' poles, UV stretch {tf['stretch_median']:.2f}x "
        f"(the median of each strand's median; 90th percentile {tf['stretch_p90']:.2f}, most {tf['stretch_max']:.2f}; "
        f"at most {TAIL_TIP_UV_MAX:.1f})")
    sk = tl["sky_view"]
    res["sky_seen"] = sk
    for name, row in sk.items():
        if row["sky_mm2"] > TAIL_SKY_MAX:
            problem(f"tail: from {name} {row['sky_mm2']:.0f} mm2 of sky shows through it at rest (at most "
                    f"{TAIL_SKY_MAX:.0f} mm2)")
        if row.get("core_share", 0.0) > TAIL_CORE_SEEN_MAX:
            problem(f"tail: from {name} the hidden core is {100 * row['core_share']:.1f}% of the tail seen at rest (at "
                    f"most {100 * TAIL_CORE_SEEN_MAX:.0f}%: the partings show yarn)")
    log("tail core seen at rest (its share of the tail, at most %.0f%%): " % (100 * TAIL_CORE_SEEN_MAX)
        + "; ".join(f"{n_} {100 * r_.get('core_share', 0.0):.1f}%" for n_, r_ in sk.items()))
    log(f"tail end-on (the middle {100 * TAIL_END_RADIAL[0]:.0f}% of the end's disc, {er['within_m'] * 1000:.0f} mm "
        f"round its middle): {100 * er['radial_share']:.0f}% of the strand direction showing within "
        f"{TAIL_END_RADIAL[1]:.0f} deg of radial, {100 * er['radial_share_outer_shells']:.0f}% of the outer two "
        f"shells' (at most {100 * TAIL_END_RADIAL[3]:.0f}% each), the strands there "
        f"{er['across_mean']:.2f} across the view on average, {100 * er['core_share']:.0f}% of the rays meeting the "
        f"core; sky through it at rest (mm2, the largest window): "
        + "; ".join(f"{n_} {r_['sky_mm2']:.0f} ({r_['largest_mm2']:.0f})" for n_, r_ in sk.items()))
    log(f"tail look: side profile " + ", ".join(f"{g['got']:.2f} at {100 * g['share_along']:.0f}% (about {g['want']})"
                                                for g in got)
        + f" of the knot's height ({knot_h * 1000:.1f} mm); {res['height_at_lip_m'] * 1000:.1f} mm tall at the lip, "
        f"{collar * 1000:.1f} mm {TAIL_COLLAR_BY * TAIL_LENGTH * 1000:.0f} mm past it (the collar's ring "
        f"{TAIL_COLLAR_D * 1000:.0f} mm); largest growth over 5 cm {res['growth_5cm_max']:.2f} of the knot's height "
        f"(from {100 * res['growth_5cm_max_from']:.1f}% of the length; as a share of the height there, at most "
        f"{100 * res['growth_5cm_max_relative']:.0f}% from {100 * res['growth_5cm_max_relative_from']:.1f}%); "
        f"{runs90} run(s) at 90%; {len(strands)} strands {min(dia) * 1000:.1f} to {max(dia) * 1000:.1f} mm thick"
        + (f" ({res['frayed']} parting into two plies)" if res['frayed'] else "")
        + f", ending {min(ends):.3f} to {max(ends):.3f} m (the outer shell first, the middle last, on the end's dome), "
        f"thinned to {'/'.join(f'{v:.0%}' for _, v in TAIL_THIN)} of their thickness (the outer shell, the second, "
        f"the middle) and closed in rounded tips over their last "
        f"{TAIL_TIP_ROUND * 1000:.0f} mm. The end: "
        + ", ".join(f"{e_['got']:.2f} at {100 * e_['share_along']:.1f}% (at least {e_['at_least']})" for e_ in ew)
        + "; its outline outside the line from 90% to the tip by "
        + ", ".join(f"{edge} " + "/".join(f"{r_['bulge_K']:+.3f}" for r_ in rows) for edge, rows in end["bulge"].items())
        + f" of the knot's height at 92.5/95/97.5%; largest bump in its last 6 cm "
        f"{(end['bumps'][0]['m'] * 1000 if end['bumps'] else 0.0):.2f} mm; tips {end['tip_s_m'][0]:.3f} to "
        f"{end['tip_s_m'][1]:.3f} m along (quartiles {end['tip_s_quartiles_m']}), the loneliest "
        f"{end['proud_max_m'] * 1000:.1f} mm from every other strand, at most {end['crowd_max']} others within "
        f"{TAIL_TIP_CROWD[0] * 1000:.0f} mm of one, {end['tips_within_4mm_of_middle']} within 4 mm of the middle "
        f"end-on, turned in {end['tip_turn_in_deg']} deg (mean, most)"
        + (f"; the outer shell's tips reach {end['shell_tip_s_max_m'][0]:.3f} m along at most and the second's "
           f"{end['shell_tip_s_max_m'][1]:.3f}" if end.get("shell_tip_s_max_m") else "")
        + (f"; {res['middle_strands'] - res['middle_from_mouth']} of the {res['middle_strands']} middle strands start "
           f"inside the hidden core, {res['middle_start_s_m'][0]:.3f} to {res['middle_start_s_m'][1]:.3f} m along, "
           f"the other {res['middle_from_mouth']} in the stem's mouth" if res.get("middle_start_s_m") else "")
        + f". {len(blue)} pale blue "
        f"({res['blue_by_shell']}, in {res['blue_bundles']} bundles, {res['blue_bundles_2_or_more']} with two or "
        f"more; {res['blue_diameter_m'][0] * 1000:.1f} to {res['blue_diameter_m'][1] * 1000:.1f} mm thick), "
        f"{alone} alone; seen: "
        + "; ".join(f"{n_} {100 * r_['blue_share']:.0f}% of the yarn, {r_['blue_strands_seen']} strands in "
                    f"{r_['blue_bundles_seen']} bundles"
                    + (f", at {r_['blue_mean_height']} of the height, top edge {100 * r_['top_edge_blue_share']:.0f}% "
                       f"blue" if "blue_mean_height" in r_ else "") for n_, r_ in bv.items()))
    return res


def build_tail(st, seed=11, knot_h=None):
    """The tail (build_tail_strands), built straight along the stem's axis, which is the joint chain's rest pose.
    Returns the mesh object, every vertex's s for the weights (its ring's place along the stem's axis from the
    mouth: a strand's ring of vertices shares one s, so each ring moves as one) and the frame, the strands and the
    rest profiles (cut square to the axis every centimetre; and the side silhouette as the critics measure it)."""
    d = st["axis"]
    e1 = unit(np.array((0, 0, 1.0)) - d * d[2])  # up, square to the tail
    e2 = np.cross(d, e1)                          # square to the tail and to up: Tassel's left
    M0 = st["mouth"]
    t0 = time.time()
    verts, s_of, faces, uvs, strands, n_b, vstrand, tips, info = build_tail_strands(M0, d, e1, e2, seed)
    fans = info["fans"]
    ob = make_mesh("tail", verts, faces, uvs)
    # the rest silhouette cut straight across the tail every centimetre: height (along e1) and width (along e2)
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
    fr = sorted({round(0.05 * k, 3) for k in range(21)} | {0.925, 0.975, 0.99}
                | {round(x / TAIL_LENGTH, 4) for x in (0.005, 0.010, 0.015, 0.025, 0.035, 0.045)})
    side = tail_side_profile(np.asarray(verts), faces, M0, d, knot_h or TAIL_KNOT_H, fr)
    end, bvh, tip_s = tail_end_measures(np.asarray(verts), faces, tips, M0, d, e1, e2, knot_h or TAIL_KNOT_H)
    fstrand = vstrand[np.array([f[0] for f in faces])]
    end = tail_tip_measures(end, bvh, fstrand, tips, tip_s, M0, d, e1, e2, strands)
    blue_view = tail_blue_views(bvh, fstrand, np.asarray(verts), strands)
    fs_ = np.array([p[0] for p in side])
    r_end = 0.25 * (float(np.interp(0.90, fs_, [p[2] for p in side])) + float(np.interp(0.90, fs_, [p[5] for p in side]))) \
        * (knot_h or TAIL_KNOT_H)
    end_radial = tail_end_radial(verts, s_of, faces, fstrand, bvh, M0, d, e1, e2, r_end, strands)
    sky_view = tail_sky_views(bvh, np.asarray(verts), fstrand < 0)
    # the strands' tip fans (the triangles round each tip's pole): their UV stretch, each strand's median
    Vv_ = np.asarray(verts)
    fa_ = np.array(fans, int)
    st_ = tri_uv_stretch(Vv_[np.array([faces[i] for i in fa_])], np.array([uvs[i] for i in fa_], float))
    fs_tip = vstrand[np.array([faces[i][0] for i in fa_])]
    per_ = np.array([float(np.median(st_[fs_tip == k])) for k in np.unique(fs_tip)])
    tip_fans = {"strands": int(len(per_)), "triangles": int(len(fa_)), "stretch_median": round(float(np.median(per_)), 2),
                "stretch_p90": round(float(np.percentile(per_, 90)), 2), "stretch_max": round(float(st_.max()), 2)}
    # solid, closed geometry: every edge shared by exactly two faces, and no sliver (no edge under 0.05 mm)
    uses = {}
    for f in faces:
        for i in range(len(f)):
            e = (min(f[i], f[(i + 1) % len(f)]), max(f[i], f[(i + 1) % len(f)]))
            uses[e] = uses.get(e, 0) + 1
    n_open = sum(1 for v in uses.values() if v == 1)
    n_many = sum(1 for v in uses.values() if v > 2)
    el = np.linalg.norm(np.asarray(verts)[E[:, 0]] - np.asarray(verts)[E[:, 1]], axis=1)
    n_short = int((el < 5e-5).sum())
    # every closed piece (each strand, each ply, the core) wound outward: its signed volume positive
    par = np.arange(len(verts))

    def root(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i
    for f in faces:
        r0 = root(f[0])
        for vi in f[1:]:
            r1 = root(vi)
            if r1 != r0:
                par[r1] = r0
    Vv = np.asarray(verts)
    vols = {}
    for f in faces:
        r0 = root(f[0])
        vols[r0] = vols.get(r0, 0.0) + sum(float(Vv[f[0]] @ np.cross(Vv[f[k]], Vv[f[k + 1]]))
                                           for k in range(1, len(f) - 1)) / 6.0
    vol_arr = np.array(list(vols.values()))
    n_neg = int((vol_arr <= 0).sum())
    log(f"tail mesh: {len(uses)} edges, {n_open} open, {n_many} shared by more than two faces; shortest edge "
        f"{el.min() * 1000:.3f} mm ({n_short} under 0.05 mm); {len(vol_arr)} closed pieces, {n_neg} wound inward "
        f"(signed volumes {vol_arr.min() * 1e9:.1f} to {vol_arr.max() * 1e9:.0f} mm3)")
    if n_open or n_many:
        problem(f"tail mesh: not closed ({n_open} open edges, {n_many} shared by more than two faces)")
    if n_short:
        problem(f"tail mesh: {n_short} edges under 0.05 mm (sliver faces)")
    if n_neg:
        problem(f"tail mesh: {n_neg} of its {len(vol_arr)} closed pieces are wound inward (inside out)")
    n_blue = sum(1 for c in strands if c["blue"])
    n_fray = sum(1 for c in strands if c['fray'])
    log(f"tail: {len(strands)} strands in {n_b} bundles ({n_blue} pale blue), "
        + (f"{n_fray} of them parting into two plies over their last {TAIL_FRAY * 1000:.0f} mm; " if n_fray else "")
        + f"lengths {min(c['L'] for c in strands):.3f} to {max(c['L'] for c in strands):.3f} m; "
        f"{len(verts)} verts, {tri_count(ob)} triangles, built in {time.time() - t0:.1f} s. At rest, tall x wide: "
        + ", ".join(f"{k:.2f} m {at[k][1] * 1000:.0f} x {at[k][2] * 1000:.0f} mm" for k in
                    (0.0, 0.03, 0.06, 0.09, 0.15, 0.21, 0.24, 0.27) if k in at)
        + f"; fullest {full[1] * 1000:.0f} mm tall ({full[2] * 1000:.0f} mm wide) at {full[0]:.2f} m, "
        f"{full[0] / TAIL_LENGTH:.0%} of its length. Side silhouette (shares of the knot's height, runs): "
        + ", ".join(f"{100 * p[0]:.0f}% {p[2]:.2f} ({p[4]})" for p in side if abs(p[0] * 20 - round(p[0] * 20)) < 1e-6
                    and round(p[0] * 20) % 2 == 0))
    return ob, np.asarray(s_of, float), {"d": d, "e1": e1, "e2": e2, "M0": M0, "strands": strands, "bundles": n_b,
                                         "profile": prof, "fullest": full, "side": side, "end": end,
                                         "blue_view": blue_view, "vstrand": vstrand, "tips": tips,
                                         "end_radial": end_radial, "sky_view": sky_view, "tip_fans": tip_fans,
                                         "start_in": info["start_in"], "r_end": r_end,
                                         "pieces": {"closed": int(len(vol_arr)), "inward": n_neg,
                                                    "smallest_volume_mm3": round(float(vol_arr.min()) * 1e9, 2)}}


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


UV_SQUEEZE = 0.25           # a face whose UVs give it less than this share of the texels per mm that the unwrapped
                            # faces have at their median is unwrapped again on its own (uv_squeezed_faces)


def uv_squeezed_faces(me, mask, layer="atlas"):
    """The faces (of those in mask) whose UVs keep less than UV_SQUEEZE of the texels per mm that the masked faces have
    at their median. An angle-based unwrap of a rope that is not a disc folds part of it down to a point: the bake then
    paints every such face from one texel, and it shows as a flat patch of one colour and one glow (207 of the knot's
    faces on Tassel's upper left did, 2.4% of its area). The fold check (uv_shared_faces) never sees them, since they
    hold no texel centre of their own."""
    n = len(me.polygons)
    area = np.zeros(n)
    me.polygons.foreach_get("area", area)
    starts = np.zeros(n, int)
    me.polygons.foreach_get("loop_start", starts)
    totals = np.zeros(n, int)
    me.polygons.foreach_get("loop_total", totals)
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[layer].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    nxt = np.arange(len(uv)) + 1
    nxt[starts + totals - 1] = starts
    cross = uv[:, 0] * uv[nxt, 1] - uv[nxt, 0] * uv[:, 1]
    uv_area = 0.5 * np.abs(np.add.reduceat(cross, starts))
    dens = np.sqrt(uv_area / np.maximum(area, 1e-18))
    ok = mask & (area > 1e-12)
    if not ok.any():
        return []
    med = float(np.median(dens[ok]))
    return [int(i) for i in np.nonzero(ok & (dens < UV_SQUEEZE * med))[0]]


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
        # the knot again, one island per rope (Tripo's segment parts, cut apart where they meet) unwrapped by angle:
        # about 70 islands where smart project made about 800, half of them single faces. The rope's texture runs on
        # unbroken along each rope, and the islands pack about twice as tight (more texels on every rope)
        bme = bmesh.from_edit_mesh(me)
        sl = bme.faces.layers.int["seg"]
        n_seam = 0
        for e in bme.edges:
            fs = e.link_faces
            e.seam = (len(fs) == 2 and fs[0].material_index == 2 and fs[1].material_index == 2
                      and fs[0][sl] != fs[1][sl])
            n_seam += int(e.seam)
        for f in bme.faces:
            f.select_set(f.material_index == 2)
        bme.select_flush_mode()
        bmesh.update_edit_mesh(me)
        bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=True, correct_aspect=True, margin=0.003)
        bme = bmesh.from_edit_mesh(me)
        for e in bme.edges:
            e.seam = False
        bmesh.update_edit_mesh(me)
        select_faces()
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()      # one texel size for every island, the bead's and the knot's
        bpy.ops.uv.pack_islands(rotate=True, margin=0.004, shape_method="CONCAVE", scale=True)  # off each other,
        bpy.ops.object.mode_set(mode="OBJECT")                                                 # so only folds count
    seg = np.zeros(len(me.polygons), np.int32)
    me.attributes["seg"].data.foreach_get("value", seg)
    log(f"knot unwrapped rope by rope: {len(np.unique(seg[mat_i == 2]))} of Tripo's segment parts, {n_seam} seam "
        f"edges between them")
    # faces folded over each other, and faces squeezed to almost nothing: project them again on their own (finer),
    # then even out every island's scale, since smart project scales the new islands to fill the square by themselves
    folded = []
    for _ in range(4):
        bad, _shared = uv_shared_faces(me, baked)
        squeezed = uv_squeezed_faces(me, baked)
        if not bad and not squeezed:
            break
        folded.append(f"{len(bad)} folded, {len(squeezed)} squeezed")
        bad = set(bad) | set(squeezed)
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
    # squeezed faces are counted part by part (the bead's islands were just made 1.45 times larger)
    squeezed = {nm: len(uv_squeezed_faces(me, baked & (mat_i == mi))) for mi, nm in ((0, "bead"), (1, "cap"),
                                                                                    (2, "knot"))}
    log(f"UV folds and squeezes: faces projected again on their own, pass by pass: {folded or 'none'}; after "
        f"packing, {shared} texels lie under more than one face ({len(bad)} faces), and faces with under "
        f"{UV_SQUEEZE:g} of their part's median texels per mm: {squeezed}")
    if shared > 50:
        problem(f"{shared} texels of the baked region lie under more than one face")
    if sum(squeezed.values()) > 12:
        problem(f"{sum(squeezed.values())} faces of the baked region still squeezed in their UVs: {squeezed}")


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


BAKE_RAYS = ((0.0025, 0.006), (0.0005, 0.002))  # the bake's cage and ray length (m): the main bakes, and thin ones
HI_NEAR = 0.003             # a face of Tripo's full-detail model is a bake source when it lies this close to a kept face
HI_AO = (0.004, 32, 4)      # the knot's ambient occlusion, from the full-detail model: ray length (m), rays per sample,
                            # samples


def hi_sources(M, src):
    """Tripo's full-detail model (1.9 million triangles, 8K colour, 4K normal map), moved into the kit's frame (the low
    model is Tripo's decimation of it, in the same place) and cut into two bake sources: 'bake_hi', its faces over
    the low model's kept knot (the knot's colour and normals), and 'bake_hi_ao', those and its faces over the kept
    bead (the knot's ambient occlusion: the ropes darken where they lie on the bead too)."""
    t0 = time.time()
    hi = import_glb(HI)[0]
    hi.name = hi.data.name = "bake_hi"
    hi.data.transform(M)
    sm = src.data
    grp = np.zeros(len(sm.polygons), np.int32)
    sm.attributes["grp"].data.foreach_get("value", grp)
    bvh = BVHTree.FromPolygons(vert_array(src).tolist(), [tuple(p.vertices) for p in sm.polygons])
    co = vert_array(hi)
    near = np.full(len(co), -1, np.int8)      # the group of the nearest kept low face, or -1 when none is that close
    fn = bvh.find_nearest
    for i in range(len(co)):
        fi = fn(Vector(co[i]), HI_NEAR)[2]
        if fi is not None:
            near[i] = grp[fi]
    nt = len(hi.data.polygons)
    lt = np.zeros(nt, np.int32)
    hi.data.polygons.foreach_get("loop_total", lt)
    if not (lt == 3).all():
        problem("Tripo's full-detail model should be all triangles")
        return None
    tri = np.zeros(nt * 3, np.int32)
    hi.data.polygons.foreach_get("vertices", tri)
    g = near[tri.reshape(-1, 3)]
    on_knot = (g == G_KNOT).sum(1) >= 2
    on_kept = ((g == G_KNOT) | (g == G_BEAD)).all(1)
    ao = copy_object(hi, "bake_hi_ao")
    delete_faces(ao, on_kept)
    delete_faces(hi, on_knot)
    log(f"Tripo's full-detail model ({nt} triangles): {int(on_knot.sum())} over the kept knot are its bake source, "
        f"{int(on_kept.sum())} over the kept knot and bead its occlusion's ({time.time() - t0:.1f} s)")
    if on_knot.sum() < 200000:
        problem("too few of the full-detail model's faces lie over the knot: is it still in the low model's place?")
    return hi, ao


def back_hits(bvh, pos, nrm, cov, cage, dist):
    """Cast the bake's rays as Blender does (from the surface pushed out by the cage along the low mesh's own normal,
    inward, up to dist) against the source, for every covered texel. Returns two masks: the texels whose ray meets
    a face from behind first (it started inside the source, between overlapping ropes or under a rope's overhang,
    so it bakes that face's inside: a normal tipped behind the surface and the colour of the wrong part), and the
    texels whose ray meets nothing."""
    bad = np.zeros(cov.shape, bool)
    miss = np.zeros(cov.shape, bool)
    ys, xs = np.nonzero(cov)
    for y, x in zip(ys.tolist(), xs.tolist()):
        n = Vector(nrm[y, x])
        ln = n.length
        if ln < 1e-6:
            miss[y, x] = True
            continue
        n /= ln
        loc, nor, _, _ = bvh.ray_cast(Vector(pos[y, x]) + n * cage, -n, dist)
        if loc is None:
            miss[y, x] = True
        elif nor.dot(n) < 0:
            bad[y, x] = True
    return bad, miss


def bake(parts, src, quick, hi=None):
    """Bake Tripo's maps from the kept faces onto the decimated parts. Returns float arrays (rows from v=0):
    colour (linear), metal/roughness (raw), normal (0..1 encoded), part mask (0 bead, 1 cap, 2 knot, -1 none), and
    the knot's ambient occlusion (1 elsewhere). Where a texel's bake ray meets a source face from behind (back_hits),
    its colour, metal/roughness and normal come from thin bakes (a 0.5 mm cage) if those rays meet a face from the
    front, or else from the nearest good texel of the same part. hi (hi_sources): the knot's colour and normals are
    baked again from Tripo's full-detail model, with the same check on every ray, and its occlusion from it."""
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

    def run(kind, target_img, selected_to_active=True, rays=BAKE_RAYS[0], space="TANGENT", sources=None):
        for n in tnodes:
            n.image = target_img
        bpy.ops.object.select_all(action="DESELECT")
        parts.select_set(True)
        bk.use_selected_to_active = selected_to_active
        if selected_to_active:
            for s_ in (sources or [src]):
                s_.select_set(True)
            bk.cage_extrusion, bk.max_ray_distance = rays
        bpy.context.view_layer.objects.active = parts
        t0 = time.time()
        if kind == "NORMAL":
            bpy.ops.object.bake(type="NORMAL", normal_space=space, uv_layer="atlas")
        else:
            bpy.ops.object.bake(type="EMIT", uv_layer="atlas")
        log(f"bake {target_img.name}: {time.time() - t0:.1f} s")

    def bake_three(images, rays):
        snt.links.new(tex_nodes["color"].outputs["Color"], emit.inputs["Color"])
        snt.links.new(emit.outputs["Emission"], out_node.inputs["Surface"])
        run("EMIT", images["color"], rays=rays)
        snt.links.new(tex_nodes["mr"].outputs["Color"], emit.inputs["Color"])
        run("EMIT", images["mr"], rays=rays)
        snt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])
        run("NORMAL", images["normal"], rays=rays)

    if quick:
        for k in ("color", "mr", "normal"):
            a = np.zeros((TEX, TEX, 4), np.float32)
            a[...] = {"color": (0.6, 0.45, 0.2, 1), "mr": (1, 0.45, 1, 1), "normal": (0.5, 0.5, 1, 1)}[k]
            targets[k].pixels.foreach_set(a.ravel())
    else:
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
        bake_three(targets, BAKE_RAYS[0])
        thin = {k: float_image("bake_thin_" + k) for k in ("color", "mr", "normal")}
        bake_three(thin, BAKE_RAYS[1])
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
    if not quick:
        # rays that met a source face from behind: take the thin bakes there, or the nearest good texel of the part
        if any((np.abs(np.array(o.matrix_world) - np.eye(4)) > 1e-9).any() for o in (parts, src)):
            problem("the bake's ray check needs the parts and the source untransformed")
        own = float_image("bake_own_normal")
        run("NORMAL", own, selected_to_active=False, space="OBJECT")
        own_n = (img_to_np(own)[..., :3] - 0.5) * 2
        bvh = BVHTree.FromObject(src, bpy.context.evaluated_depsgraph_get())
        cov = mask >= 0
        t0 = time.time()
        bad_m, miss_m = back_hits(bvh, out["pos"], own_n, cov, *BAKE_RAYS[0])
        bad_t, miss_t = back_hits(bvh, out["pos"], own_n, cov, *BAKE_RAYS[1])
        thin_np = {k: img_to_np(v) for k, v in thin.items()}
        rs, cs = region_px(REG_BAKED)
        report = []
        for i, nm in enumerate(("bead", "cap", "knot")):
            m = mask == i
            if not m.any():
                continue
            use_thin = m & (bad_m | miss_m) & ~bad_t & ~miss_t
            hole = m & (bad_m | miss_m) & ~use_thin
            for k in ("color", "mr", "normal"):
                out[k][use_thin] = thin_np[k][use_thin]
            good = (m & ~hole)[rs, cs]
            if hole.any() and good.any():
                sy, sx = nearest_texel(good)
                hb = hole[rs, cs]
                for k in ("color", "mr", "normal"):
                    blk = out[k][rs, cs]
                    blk[hb] = blk[sy[hb], sx[hb]]
                    out[k][rs, cs] = blk
            report.append(f"{nm} {int((m & bad_m).sum())} of {int(m.sum())} met a face from behind and "
                          f"{int((m & miss_m).sum())} met nothing: {int(use_thin.sum())} taken from the thin bakes, "
                          f"{int(hole.sum())} from the nearest good texel")
        log(f"bake rays (cage {BAKE_RAYS[0][0] * 1000:.1f} mm, {BAKE_RAYS[0][1] * 1000:.0f} mm long; thin "
            f"{BAKE_RAYS[1][0] * 1000:.1f} mm, {BAKE_RAYS[1][1] * 1000:.0f} mm), cast again to check what they met "
            f"({time.time() - t0:.1f} s): " + "; ".join(report))
    out["ao"] = np.ones(mask.shape, np.float32)
    if hi is not None and not quick:
        bake_knot_hi(out, hi, run, own_n, sc)
    return out


def bake_knot_hi(out, hi, run, own_n, sc):
    """The knot's colour and normals baked again from Tripo's full-detail model (its 8K colour; its own geometry with
    its 4K normal map), and its ambient occlusion from that model's geometry (the AO shader, only the model itself,
    HI_AO). Every ray is cast again (back_hits): a texel takes the main bake where its ray met the model from the
    front, else the thin one where that ray did, else keeps the low model's bake; the occlusion of a texel whose main
    ray failed is its nearest good texel's."""
    hk, hao = hi
    mask = out["mask"]
    kn = mask == 2
    hmat = hk.data.materials[0]
    hnt = hmat.node_tree
    h_out = next(n for n in hnt.nodes if n.type == "OUTPUT_MATERIAL")
    h_bsdf = next(n for n in hnt.nodes if n.type == "BSDF_PRINCIPLED")
    h_col = next(n for n in hnt.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("Color"))
    h_emit = hnt.nodes.new("ShaderNodeEmission")
    h_ao = hnt.nodes.new("ShaderNodeAmbientOcclusion")
    h_ao.only_local = True
    h_ao.samples = HI_AO[1]
    h_ao.inputs["Distance"].default_value = HI_AO[0]
    imgs = {k: float_image("bake_hi_" + k) for k in ("color", "normal", "color_t", "normal_t", "ao")}
    hnt.links.new(h_col.outputs["Color"], h_emit.inputs["Color"])
    hnt.links.new(h_emit.outputs["Emission"], h_out.inputs["Surface"])
    run("EMIT", imgs["color"], sources=[hk])
    run("EMIT", imgs["color_t"], sources=[hk], rays=BAKE_RAYS[1])
    hnt.links.new(h_bsdf.outputs["BSDF"], h_out.inputs["Surface"])
    run("NORMAL", imgs["normal"], sources=[hk])
    run("NORMAL", imgs["normal_t"], sources=[hk], rays=BAKE_RAYS[1])
    hnt.links.new(h_ao.outputs["AO"], h_emit.inputs["Color"])
    hnt.links.new(h_emit.outputs["Emission"], h_out.inputs["Surface"])
    samples0 = sc.cycles.samples
    sc.cycles.samples = HI_AO[2]
    run("EMIT", imgs["ao"], sources=[hao])
    sc.cycles.samples = samples0
    t0 = time.time()
    bvh = BVHTree.FromObject(hk, bpy.context.evaluated_depsgraph_get())
    bad_m, miss_m = back_hits(bvh, out["pos"], own_n, kn, *BAKE_RAYS[0])
    bad_t, miss_t = back_hits(bvh, out["pos"], own_n, kn, *BAKE_RAYS[1])
    hn = {k: img_to_np(v) for k, v in imgs.items()}
    use_m = kn & ~bad_m & ~miss_m
    use_t = kn & ~use_m & ~bad_t & ~miss_t
    for k in ("color", "normal"):
        out[k][use_m] = hn[k][use_m]
        out[k][use_t] = hn[k + "_t"][use_t]
    rs, cs = region_px(REG_BAKED)
    ao = np.clip(hn["ao"][..., 0], 0, 1)
    good = use_m[rs, cs]
    if good.any():
        sy, sx = nearest_texel(good)
        blk = ao[rs, cs]
        fix = kn[rs, cs] & ~good
        blk[fix] = blk[sy[fix], sx[fix]]
        ao[rs, cs] = blk
    out["ao"] = np.where(kn, ao, 1.0).astype(np.float32)
    n_k = int(kn.sum())
    log(f"knot baked from Tripo's full-detail model: of {n_k} knot texels {int(use_m.sum())} took the main bake, "
        f"{int(use_t.sum())} the thin one, {n_k - int(use_m.sum()) - int(use_t.sum())} kept the low model's "
        f"({time.time() - t0:.1f} s to check the rays); occlusion over the knot: median "
        f"{float(np.median(out['ao'][kn])):.2f}, darkest tenth {float(np.percentile(out['ao'][kn], 10)):.2f}")
    if use_m.sum() < 0.9 * n_k:
        problem("under 90% of the knot's texels took the full-detail bake")
    for im in imgs.values():
        bpy.data.images.remove(im)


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


def paint(maps, catch, vfill=None, knob_xy=None):
    """The final colour (sRGB + alpha), metal/roughness and normal arrays, rows from v=0. catch: each lens's catchlight
    and glint (catchlights); vfill: the V filler's edge points and their UVs (patch_holes), painted from the bead's
    baked brass round them; knob_xy: where the knob-cap axis crosses the ground plane (the bead round the knob is
    painted plain brass)."""
    rng = random.Random(11)
    col_lin = maps["color"][..., :3].copy()
    mr = maps["mr"][..., :3].copy()
    nrm = maps["normal"][..., :3].copy()
    mask = maps["mask"]
    alpha = np.ones((TEX, TEX), np.float32)
    # Tripo's brass is a dull orange-copper (median sRGB about 195, 146, 77, roughness 0.46); the concept's is polished
    # warm golden brass. Every texel of the bead is graded, each channel scaled, so the brass's median becomes
    # BRASS_SRGB and the bead keeps its engraving and shading; the brass's roughness is centred on BRASS_ROUGH[0] and
    # kept in BRASS_ROUGH[1] (polished, never a mirror, no plastic)
    brass = ((mask == 0) | (mask == 1)) & (mr[..., 2] > 0.5)
    if brass.any():
        bcol0 = np.median(col_lin[brass], axis=0)
        brough0 = float(np.median(mr[..., 1][brass]))
        gain = np.asarray(srgb2lin(BRASS_SRGB)) / np.maximum(bcol0, 1e-4)
        beadish = (mask == 0) | (mask == 1)
        col_lin[beadish] = np.clip(col_lin[beadish] * gain, 0, 1)
        mr[..., 1] = np.where(brass, np.clip(BRASS_ROUGH[0] + (mr[..., 1] - brough0) * 0.5, *BRASS_ROUGH[1]),
                              mr[..., 1])
        log(f"Tripo's brass (median sRGB {np.round(lin2srgb(bcol0) * 255).astype(int).tolist()}, roughness "
            f"{brough0:.2f}) graded to {np.round(np.asarray(BRASS_SRGB) * 255).astype(int).tolist()}, roughness "
            f"{BRASS_ROUGH[0]:.2f} (channel gains {np.round(gain, 2).tolist()})")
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
    # the bead round the bottom knob: Tripo's collar there (fine rings, crumpled once decimated and baked) becomes the
    # smooth turned brass of the remade knob: the brass colour and roughness, and a flat normal
    if knob_xy is not None:
        rho_k = np.hypot(pos[..., 0] - knob_xy[0], pos[..., 1] - knob_xy[1])
        w_k = bead_t * (1 - smoothstep(KNOB_RING[0], KNOB_RING[1], rho_k)) * (
            1 - smoothstep(KNOB_RING[2], KNOB_RING[3], pos[..., 2]))
        col_lin = col_lin + (bcol - col_lin) * w_k[..., None]
        mr[..., 1] = mr[..., 1] + (brough - mr[..., 1]) * w_k
        mr[..., 2] = mr[..., 2] + (1.0 - mr[..., 2]) * w_k
        nrm = nrm + (flat_n - nrm) * w_k[..., None]
        log(f"the bead round the bottom knob: {int((w_k > 0.5).sum())} texels made plain turned brass (within "
            f"{KNOB_RING[0] * 1000:.0f} mm of the axis, below {-KNOB_RING[2] * 1000:.0f} mm)")

    # --- brass swatch: Tripo's brass colour, a faint brushed grain; darker toward u = 1 (cavities) -------------
    rs, cs = region_px(REG_BRASS)
    h, w = rs.stop - rs.start, cs.stop - cs.start
    uu = np.linspace(0, 1, w)[None, :]
    grain = periodic_noise(rng, w, h, 24, 40, 2, 0.6) * 0.025
    dark = 1 - 0.62 * smoothstep(0.70, 0.84, uu)
    col_lin[rs, cs] = bcol[None, None, :] * (1 + grain[..., None]) * dark[..., None]
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = np.clip(brough + 0.02 + grain * 0.6, *BRASS_ROUGH[1]) + 0.12 * smoothstep(0.70, 0.84, uu)
    # the lids' band: satin brass (LID_ROUGH), so a closed lid reads as a lid, never a mirror dome
    vv_ = np.linspace(0, 1, h)[:, None]
    lid_band = (smoothstep(LID_BAND[0] - 0.012, LID_BAND[0], uu) * (1 - smoothstep(LID_BAND[1], LID_BAND[1] + 0.012, uu))
                * smoothstep(LID_BAND[2] - 0.012, LID_BAND[2], vv_) * (1 - smoothstep(LID_BAND[3], LID_BAND[3] + 0.012, vv_)))
    mr[rs, cs, 1] += (LID_ROUGH + grain * 0.6 - mr[rs, cs, 1]) * lid_band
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
        # only from the rope's form: the full-detail model's occlusion (deep between the ropes and between their
        # plies), averaged over KNOT_GLOW_BLUR texels of the knot (never across into other islands), so the glow sits
        # in the grooves and gaps and fades softly onto the crowns, which keep a soft floor of it (KNOT_GLOW_FLOOR), so
        # under a blue sky the knot reads as the same warm, glowing thread as the tail while the grooves still glow
        # brighter than the crowns and the ropes keep their round, twisted shading. Nothing here comes from the colour
        # bake's patches
        km = knot.astype(np.float32)
        occ = np.clip(1.0 - maps["ao"], 0.0, 1.0)
        occ_s = box_blur(occ * km, KNOT_GLOW_BLUR) / np.maximum(box_blur(km, KNOT_GLOW_BLUR), 1e-6)
        groove = smoothstep(KNOT_GLOW_GROOVE[0], KNOT_GLOW_GROOVE[1], occ_s)
        share = KNOT_GLOW_FLOOR + (KNOT_GLOW_SCALE - KNOT_GLOW_FLOOR) * groove
        emis[knot] = glow_col[None, :] * share[knot][:, None]
        log(f"knot glow from its occlusion: median share {float(np.median(share[knot])):.3f}, 90th percentile "
            f"{float(np.percentile(share[knot], 90)):.3f}, deepest {float(share[knot].max()):.3f} of the glow colour "
            f"(floor {KNOT_GLOW_FLOOR}, at most {KNOT_GLOW_SCALE}); {float((groove[knot] > 0.5).mean()):.1%} of the "
            f"knot's texels more than half way into a groove")

    # --- the thread's colour: YARN_SRGB's own hue on every texel, with Tripo's light and shade (each texel the target
    #     colour x its luminance over the median's), highlights rolled off above YARN_KNEE by their largest channel with
    #     all three scaled alike, so the thread reads as the concept's warm pale gold. (A gain per channel, as before,
    #     turned Tripo's pale highlights yellow-green: the knee flattened red and green alike while blue went on, and
    #     under a blue sky the crowns showed mint-green streaks) -----------------------------------------------------
    if knot.any():
        k0 = np.median(col_lin[knot], axis=0)
        tgt = np.asarray(srgb2lin(YARN_SRGB))
        lum_w = np.array((0.2126, 0.7152, 0.0722))
        ratio = (col_lin[knot] @ lum_w) / max(float(k0 @ lum_w), 1e-4)

        def grade(lift):
            c = tgt[None, :] * ratio[:, None] * lift
            mx_ = c.max(1)
            mx2 = np.where(mx_ > YARN_KNEE, YARN_KNEE + (1 - YARN_KNEE) * np.tanh((mx_ - YARN_KNEE) / (1 - YARN_KNEE)),
                           mx_)
            return np.clip(c * (mx2 / np.maximum(mx_, 1e-6))[:, None], 0, 1)

        thread = grade(1.0)                 # the thread's own colour: the tail's cream comes from it
        col_lin[knot] = grade(KNOT_LIFT)    # the knot's rope a little lighter, before the knee, so its hue holds
        s_ = lin2srgb(col_lin[knot])
        hi_ = s_.max(1) >= np.percentile(s_.max(1), 90)
        d_ = np.maximum(s_.max(1) - s_.min(1), 1e-6)
        hue_ = ((s_[:, 1] - s_[:, 2]) / d_) * 60.0
        log(f"knot thread: Tripo's median colour (sRGB) {np.round(lin2srgb(k0) * 255).astype(int).tolist()} graded "
            f"to {np.round(np.asarray(YARN_SRGB) * 255).astype(int).tolist()}'s hue with its own light and shade "
            f"(highlights rolled off above {YARN_KNEE}, hue kept), the knot's rope x {KNOT_LIFT} lighter before the "
            f"roll-off; its brightest tenth's hue median "
            f"{float(np.median(hue_[hi_])):.1f} deg, 90th percentile {float(np.percentile(hue_[hi_], 90)):.1f} deg")

    # --- tail yarn: every strand a soft yarn of three plies twisting loosely along it, fibres lying along it, a
    #     little fuzz; its glow in the gaps between the fibres. The cream is the knot's own colour, so the tail reads
    #     as the same thread ----------------------------------------------------------------------------------------
    if knot.any():
        kmed = np.median(thread, axis=0)
    else:
        kmed = np.array(srgb2lin((0.90, 0.82, 0.66)))
    lum_k = float(kmed @ np.array((0.2126, 0.7152, 0.0722)))
    cream = np.clip((lum_k + (kmed - lum_k) * TAIL_CREAM[0]) * TAIL_CREAM[1], 0, 1)
    cream_hi = cream + (1 - cream) * TAIL_CREAM[2]
    log(f"knot thread: median colour (sRGB) {np.round(lin2srgb(kmed) * 255).astype(int).tolist()}; the knot's rope "
        + (f"{np.round(lin2srgb(np.median(col_lin[knot], axis=0)) * 255).astype(int).tolist()}" if knot.any() else "-")
        + f"; the tail's cream {np.round(lin2srgb(cream) * 255).astype(int).tolist()}")
    paint_tail_yarn(col_lin, mr, nrm, emis, cream, cream_hi, glow_col, np.array(srgb2lin(GLOW_BLUE_SRGB)))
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
    # the deep shade between ropes (REG_GROOVE): the knot's dark thread (a fifth of the way up its colours) darkened
    # as at KNOT_HOLLOW[0] occlusion, with no relief, glowing at KNOT_HOLLOW[1] of a groove's deepest glow; the caps on
    # the knot's holes and the patches under the wraps use it, so a gap between ropes reads as a deep one
    rs, cs = region_px(REG_GROOVE)
    col_lin[rs, cs] = ramp[len(ramp) // 5] * (1 - KNOT_AO * KNOT_HOLLOW[0])
    mr[rs, cs] = (1.0, 0.84, 0.0)
    nrm[rs, cs] = (0.5, 0.5, 1.0)
    emis[rs, cs] = glow_col * (KNOT_GLOW_SCALE * KNOT_HOLLOW[1])
    log(f"the deep shade between ropes: sRGB {np.round(lin2srgb(col_lin[rs, cs][0, 0]) * 255).astype(int).tolist()}, "
        f"glow {KNOT_GLOW_SCALE * KNOT_HOLLOW[1]:.3f} of the glow colour")
    vinfo = paint_vfill(col_lin, mr, nrm, maps, vfill, bcol, brough) if vfill is not None else None
    binfo = paint_brass_finish(col_lin, mr, nrm, emis, maps, bcol, brough)
    # the knot's occlusion (baked from Tripo's full-detail model) darkens it deep between its ropes and plies, so they
    # read round and twisted; done last, so the tail's cream and the wraps' colours come from the bare thread
    if knot.any():
        col_lin = np.where(knot[..., None], col_lin * (1 - KNOT_AO * (1 - maps["ao"]))[..., None], col_lin)
        log(f"knot occlusion: colour x {1 - KNOT_AO:.2f} where fully occluded (median factor "
            f"{float(np.median((1 - KNOT_AO * (1 - maps['ao']))[knot])):.2f})")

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

    # --- the wraps' rope's neighbours: where the rope's texture repeats along a wrap (every ROPE_REPEAT_M) its v
    #     jumps from the swatch's top to its bottom, and a coarse mip there reads the cells above and below the swatch
    #     (below it, through the REPEAT sampler, the atlas's top rows): those must be cream yarn, never pale blue, or
    #     the seams draw blue-grey dashes across the knot from a few metres away --------------------------------------
    rows_, cols_ = region_px(REG_ROPE)
    bands = {"above": np.arange(rows_.stop, rows_.stop + ROPE_BLEED_PX) % TEX,
             "below": np.arange(rows_.start - ROPE_BLEED_PX, rows_.start) % TEX}
    bleed = {}
    for nm_, rr_ in bands.items():
        for what, arr in (("colour", col_lin), ("glow", emis)):
            blk = arr[rr_][:, cols_].reshape(-1, 3)
            bleed[f"{nm_} {what}"] = {"srgb_mean": np.round(lin2srgb(blk.mean(0)) * 255).astype(int).tolist(),
                                      "bluest_b_minus_r": round(float((blk[:, 2] - blk[:, 0]).max()), 4)}
    worst = max(v["bluest_b_minus_r"] for v in bleed.values())
    log("the wraps' rope's neighbours (the " + str(ROPE_BLEED_PX) + " texel rows above and below its swatch, the rows "
        "below through the REPEAT sampler): " + "; ".join(f"{k} sRGB {v['srgb_mean']}" for k, v in bleed.items())
        + f"; the bluest texel's blue minus red {worst:+.3f} (at most 0: no pale blue beside the rope)")
    if worst > 0.0:
        problem(f"the cells beside the wraps' rope swatch hold blue (a texel's blue over its red by {worst:.3f}): the "
                f"rope's repeats would draw blue-grey dashes across the knot")
    col = np.concatenate([lin2srgb(col_lin), alpha[..., None]], axis=2)
    return (col, np.concatenate([mr, np.ones((TEX, TEX, 1))], axis=2),
            np.concatenate([nrm, np.ones((TEX, TEX, 1))], axis=2),
            np.concatenate([lin2srgb(emis), np.ones((TEX, TEX, 1))], axis=2),
            {"brass_srgb": np.round(lin2srgb(bcol) * 255).astype(int).tolist(), "brass_rough": round(brough, 3),
             "knot_srgb": np.round(lin2srgb(kmed) * 255).astype(int).tolist(),
             "tail_cream_srgb": np.round(lin2srgb(cream) * 255).astype(int).tolist(),
             "glow_srgb": list(GLOW_SRGB), "glow_blue_srgb": list(GLOW_BLUE_SRGB), "glow_strength": THREAD_GLOW,
             "vfill": vinfo, "brass": binfo, "normal_texels_tipped_behind": n_inv, "rope_neighbours": bleed})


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
    roughs = np.clip(np.array([r if r is not None else r_loc for r in roughs]), *BRASS_ROUGH[1])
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


def paint_brass_finish(col_lin, mr, nrm, emis, maps, bcol, brough):
    """The brass's last touches. (1) Bead texels within BRASS_NEAR_ROPE of the knot's ropes become the plain brass
    round them, a little darker right at the rope (the bake left pale specks, dashes and stair-steps along the ropes'
    edges). (2) The face plate under the smile (FACE_LOW_CLEAN) is softened to smooth brass with a flat normal. (3) The
    brass's own faint warm glow, its emissive map (the body material's): BRASS_GLOW[0] of BRASS_GLOW_SRGB on every brass
    texel (the bead, the swatch the turned parts, rims, lids and stem use, the V filler, the mouth's brass lip), plus
    up to BRASS_GLOW[1] more on the bead where it meets the knot's ropes, fading out over BRASS_GLOW[2]: the knot's
    warm light on it, which three.js can't reflect, so under a blue sky over grass the brass still reads warm golden
    brass, never olive. Returns numbers for the log and stats."""
    from mathutils.kdtree import KDTree
    pos, mask = maps["pos"], maps["mask"]
    bead_t = mask == 0
    knot_t = mask == 2
    flat_n = np.array((0.5, 0.5, 1.0))
    kp = pos[knot_t][::3]
    kd = KDTree(len(kp))
    for i, q in enumerate(kp):
        kd.insert(q, i)
    kd.balance()
    bi = np.nonzero(bead_t)
    bp = pos[bi]
    dist = np.array([kd.find(q)[2] for q in bp])
    dmap = np.full(mask.shape, np.inf)
    dmap[bi] = dist
    # (1) plain brass along the ropes' edges
    w_r = np.where(bead_t, 1.0 - smoothstep(0.5 * BRASS_NEAR_ROPE, BRASS_NEAR_ROPE, dmap), 0.0)
    shade = 1.0 - 0.18 * (1.0 - smoothstep(0.0, BRASS_NEAR_ROPE, np.where(np.isfinite(dmap), dmap, 1.0)))
    col_lin += (bcol[None, None, :] * shade[..., None] - col_lin) * w_r[..., None]
    mr[..., 1] += (brough - mr[..., 1]) * w_r
    mr[..., 2] += (1.0 - mr[..., 2]) * w_r
    nrm += (flat_n - nrm) * w_r[..., None]
    # (2) the face plate under the smile
    n_low = 0
    if MOUTH:
        dpos = pos - MOUTH["c"]
        mu, mv = dpos @ MOUTH["lf"], dpos @ MOUTH["up"]
        rr = np.linalg.norm(pos, axis=-1)
        fwd = np.where(rr > 1e-6, -pos[..., 1] / np.maximum(rr, 1e-6), -1.0)
        low = MOUTH["v0"] - MOUTH["h_bot"] - FACE_LOW_CLEAN[0]
        w_l = (bead_t * smoothstep(math.cos(math.radians(72)), math.cos(math.radians(62)), fwd)
               * (1.0 - smoothstep(low - FACE_LOW_CLEAN[1], low, mv)) * (np.abs(mu) < 0.035))
        bm = bead_t.astype(np.float64)
        soft = np.stack([box_blur(col_lin[..., c] * bm, FACE_LOW_CLEAN[2]) for c in range(3)], -1) / np.maximum(
            box_blur(bm, FACE_LOW_CLEAN[2]), 1e-6)[..., None]
        col_lin += (soft - col_lin) * w_l[..., None]
        mr[..., 1] += (brough - mr[..., 1]) * w_l
        nrm += (flat_n - nrm) * w_l[..., None]
        n_low = int((w_l > 0.5).sum())
    # (3) the brass's faint warm glow
    bg = np.array(srgb2lin(BRASS_GLOW_SRGB))
    brass_t = ((mask == 0) | (mask == 1)) & (mr[..., 2] > 0.5)
    near = 1.0 - smoothstep(0.0, BRASS_GLOW[2], np.where(np.isfinite(dmap), dmap, 1.0))
    share = np.where(brass_t, BRASS_GLOW[0] + BRASS_GLOW[1] * near, 0.0)
    emis[brass_t] = bg[None, :] * share[brass_t][:, None]
    rs, cs = region_px(REG_BRASS)
    uu = np.linspace(0, 1, cs.stop - cs.start)[None, :]
    dark = 1 - 0.62 * smoothstep(0.70, 0.84, uu)
    emis[rs, cs] = bg[None, None, :] * (BRASS_GLOW[0] * dark)[..., None] * np.ones((rs.stop - rs.start, 1, 1))
    rs, cs = region_px(REG_VFILL)
    emis[rs, cs] = bg * (BRASS_GLOW[0] + BRASS_GLOW[1])      # it lies in the V between two ropes
    rs, cs = region_px(REG_MOUTH)
    emis[rs, cs] = bg[None, None, :] * (BRASS_GLOW[0] * mr[rs, cs, 2])[..., None]   # only its brass lip
    info = {"near_rope_texels": int((w_r > 0.5).sum()), "face_under_smile_texels": n_low,
            "glow_median_share": round(float(np.median(share[brass_t])), 4) if brass_t.any() else None,
            "glow_max_share": round(float(share[brass_t].max()), 4) if brass_t.any() else None}
    log(f"brass: {info['near_rope_texels']} bead texels along the knot's ropes (within {BRASS_NEAR_ROPE * 1000:.1f} mm) "
        f"made plain brass; {n_low} texels of the face plate under the smile softened; its faint warm glow "
        f"{BRASS_GLOW[0]} of {list(BRASS_GLOW_SRGB)} (linear share) on all the brass, up to "
        f"{BRASS_GLOW[0] + BRASS_GLOW[1]:.3f} where it meets the ropes (median {info['glow_median_share']})")
    return info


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


TAIL_PLIES = 3              # each strand a soft yarn of three plies ...
TAIL_PLY_PITCH = 0.036      # ... each going once round it every 36 mm (a soft, loose twist)


def smear_along(a, du_per_dv, r):
    """Average a over 2r + 1 texels along a slanted line (du_per_dv texels across per texel along), wrapping in u."""
    acc = np.zeros_like(a)
    for k in range(-r, r + 1):
        acc += np.roll(np.roll(a, k, axis=0), int(round(du_per_dv * k)), axis=1)
    return acc / (2 * r + 1)


def paint_tail_yarn(col_lin, mr, nrm, emis, cream, cream_hi, glow_col, glow_blue, seed=31):
    """Each strand: three plies twisting along it with shallow grooves between them, short fibres lying along the
    plies, a little fuzz; each ply its own shade. The glow sits deep in the grooves, faint on the plies' crowns."""
    nrng = np.random.default_rng(seed)
    span_m = (TAIL_LENGTH - TAIL_S0) / 0.80          # strand length per unit v (tail_uvs)
    for reg, base_lin, hi_lin, gcol, shade in (
            (REG_CREAM, cream, cream_hi, glow_col, TAIL_COL_SHADE),
            (REG_BLUE, np.array(srgb2lin(BLUE_YARN_SRGB[0])), np.array(srgb2lin(BLUE_YARN_SRGB[1])), glow_blue,
             TAIL_COL_SHADE)):
        rs, cs, _, v = region_uv_grid(reg, 3)     # v along the strand (as yarn_uv); u from the texel's column
        h, w = v.shape
        cw = w // TAIL_UV_COLS[0]                  # one column: once round a strand
        k_col = np.repeat(np.asarray(shade, float), cw)[None, :, None]   # each column's brightness
        u = np.broadcast_to(((np.arange(w) % cw) + 0.5) / cw, (h, w))
        s_m = v * span_m
        q = TAIL_PLIES * (u - s_m / TAIL_PLY_PITCH)
        yi = np.floor(q) % TAIL_PLIES
        fq = q - np.floor(q)
        across = np.sin(math.pi * fq) ** 0.45                # round plies, soft narrow grooves between them
        slope = (cw / TAIL_PLY_PITCH) / (h / span_m)         # texels across per texel along a ply

        def tiled(a):                                        # one column's pattern (wrapping round it) in every column
            return np.tile(a, (1, TAIL_UV_COLS[0]))
        # fibres lie mostly along the strand, only partly following the plies' twist
        fib = tiled(smear_along(nrng.standard_normal((h, cw)), slope * 0.45, 9))
        fib /= np.abs(fib).max() + 1e-9
        fine = tiled(smear_along(nrng.standard_normal((h, cw)), slope * 0.35, 4))
        fine /= np.abs(fine).max() + 1e-9
        fuzz = (nrng.random((h, cw)) > 0.9960).astype(np.float32)
        fuzz = tiled(smear_along(fuzz, -slope * 0.5, 4) * 6.0)   # stray fibres across the plies, catching light
        fuzz = np.clip(fuzz, 0, 1)
        tone = np.choose(yi.astype(int), [np.full_like(u, t) for t in (0.035, -0.03, 0.0)])
        # a slow drift in brightness along the yarn: each strand reads it from its own offset at its own pace, so
        # neighbouring strands differ by a few percent and the plume never reads as even bristles
        drift = 0.10 * np.sin(2 * math.pi * (v * 2.3 + 0.2)) + 0.07 * np.sin(2 * math.pi * (v * 5.1 + 0.7))
        lum = np.clip(0.62 + 0.06 * across + 0.20 * fib + 0.09 * fine + 0.6 * tone + 0.16 * fuzz + drift, 0, 1)
        col_lin[rs, cs] = (base_lin * (0.68 + 0.32 * lum[..., None])
                           + (hi_lin - base_lin) * (lum[..., None] ** 2) * 0.5) * k_col
        mr[rs, cs, 0] = 1
        mr[rs, cs, 1] = np.clip(0.80 + 0.08 * (1 - across), 0, 1)
        mr[rs, cs, 2] = 0.0
        # the glow sits in the dark gaps between the fibres (and a little in the soft grooves between the plies),
        # so the yarn looks lit from within along its fibres, not striped by its twist
        fz = fib / (fib.std() + 1e-9)
        gap = smoothstep(0.2, 1.8, -fz)
        groove = np.clip(0.25 * (1 - across) ** 0.7 + 0.75 * gap, 0, 1)
        emis[rs, cs] = gcol * np.clip(GLOW_FLOOR + (1 - GLOW_FLOOR) * groove, 0, 1)[..., None] * k_col
        hgt = 0.20 * across + 0.42 * fib + 0.20 * fine + 0.16 * fuzz
        du = (np.roll(hgt, -1, axis=1) - np.roll(hgt, 1, axis=1)) * 0.5
        dv = (np.roll(hgt, -1, axis=0) - np.roll(hgt, 1, axis=0)) * 0.5
        nx, ny = -du * 1.2 * cw / (w - 6), -dv * 0.9   # the relief as when a turn spanned the region (w - 6 texels)
        ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
        nrm[rs, cs, 0] = 0.5 + 0.5 * nx / ln
        nrm[rs, cs, 1] = 0.5 + 0.5 * ny / ln
        nrm[rs, cs, 2] = 0.5 + 0.5 / ln


    # the hidden core: an even soft shade, by how deep it lies (TAIL_CORE_SHADE), along v as tail_core maps it
    rs, cs, _, v = region_uv_grid(REG_CORE, 3)
    k_ = tail_core_shade(TAIL_S0 + (np.clip(v, 0.0, 1.0) - 0.05) / 0.88 * (TAIL_LENGTH - TAIL_S0))[..., None]
    lum = 0.62
    col_lin[rs, cs] = (cream * (0.68 + 0.32 * lum) + (cream_hi - cream) * lum ** 2 * 0.5) * k_
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = 0.84
    mr[rs, cs, 2] = 0.0
    emis[rs, cs] = glow_col * (GLOW_FLOOR + (1 - GLOW_FLOOR) * 0.2) * k_
    nrm[rs, cs, 0] = 0.5
    nrm[rs, cs, 1] = 0.5
    nrm[rs, cs, 2] = 1.0


def tail_core_shade(s):
    """The hidden core's brightness at s (TAIL_CORE_SHADE): by how deep it lies under the strands' outline there (the
    envelope drawn in at the end, against the core's own size), and at its rounded tip by how far it lies inside the
    end's dome."""
    s = np.asarray(s, float)
    lo, hi, (d0, d1) = TAIL_CORE_SHADE
    rc = np.array([tail_core_r(x) for x in np.ravel(s)]).reshape(s.shape)
    env = tail_env(s) * tail_pull(s)
    dep = np.where(rc > 0, env - rc, TAIL_LENGTH - s)
    dep = np.maximum(dep, np.where(s > TAIL_CORE_EGG[0], tail_core_tip() + 0.03 - s, 0.0)) if TAIL_CORE_EGG else dep
    return hi + (lo - hi) * smoothstep(d0, d1, dep)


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


def paint_rope(col_lin, mr, nrm, emis, ramp, glow_col):
    """The wraps' rope (u across its arch, by arc length, from one sunk edge to the other; v along it, repeating every
    ROPE_REPEAT_M), painted as Tripo's ropes read: ROPE_PLIES round plies twisting along it at about 40 deg
    (ROPE_TURNS plies a repeat), each rounded across (the normal map's relief, grooves ROPE_GROOVE_MM deep), fine fibres
    lying along each ply, a few broad patches lighter and darker; colours from ramp (the knot's own, dark to light).
    Its occlusion (in the soft grooves between the plies, ROPE_GROOVE_OCC, and along the sunk edges where it meets
    what it lies on) darkens it by KNOT_AO, as the knot's own does, and sets its glow by the knot's rule
    (KNOT_GLOW_FLOOR to KNOT_GLOW_SCALE over KNOT_GLOW_GROOVE): the plies' grooves a soft dark shade with a little warm
    light, as on the knot's own ropes, and the edges glowing as a gap between ropes, so a wrap reads as round rope,
    never a plate striped with gold. Every term is periodic in v, so the map has no seam where the repeats meet."""
    rs, cs, u, v = region_uv_grid(REG_ROPE, 3)
    prng = random.Random(31)
    h, w = u.shape
    arch_mm = wrap_section()[4]                                # the arch's length across (for the relief)
    rep_mm = ROPE_REPEAT_M * 1000
    p_u = ROPE_PLIES * 200.0 / 360.0                           # plies across the arch (it shows 200 deg of the rope)
    q = p_u * u + ROPE_TURNS * v                               # across the plies: constant along each ply
    fq = q - np.floor(q)
    body = np.sin(math.pi * fq) ** 0.9                         # round plies, a soft broad groove between them
    fib = np.zeros_like(q)
    for _ in range(40):                                        # fibres: fine across each ply, lying along it
        m, kk, ph = prng.randint(9, 34), prng.randint(-2, 2), prng.uniform(0, 2 * math.pi)
        fib += np.sin(2 * math.pi * (m * q + kk * v) + ph) / math.sqrt(m)
    fib /= np.abs(fib).max() + 1e-9
    blot = np.zeros_like(q)
    for _ in range(5):                                         # broad patches of lighter and darker thread
        m, kk, ph = prng.uniform(0.6, 1.6), prng.randint(1, 2), prng.uniform(0, 2 * math.pi)
        blot += np.sin(2 * math.pi * (m * u + kk * v) + ph)
    blot /= np.abs(blot).max() + 1e-9
    edge = 1.0 - smoothstep(0.0, 0.16, np.minimum(u, 1.0 - u))   # the sunk edges, where it meets the surface
    occ = np.maximum(ROPE_GROOVE_OCC[0] * (1.0 - body) ** 1.3, 0.62 * edge)
    occ_glow = np.maximum(ROPE_GROOVE_OCC[1] * (1.0 - body) ** 1.3, 0.62 * edge)
    val = np.clip(0.34 + 0.44 * body + 0.16 * fib + 0.06 * blot, 0.02, 0.98)
    pos = val * (len(ramp) - 1)
    i0 = np.floor(pos).astype(int)
    i1 = np.minimum(i0 + 1, len(ramp) - 1)
    f = (pos - i0)[..., None]
    col = ramp[i0] * (1 - f) + ramp[i1] * f
    col_lin[rs, cs] = col * (1.0 - KNOT_AO * occ)[..., None]
    mr[rs, cs, 0] = 1
    mr[rs, cs, 1] = 0.84
    mr[rs, cs, 2] = 0.0
    occ_s = box_blur(occ_glow, 3)
    share = KNOT_GLOW_FLOOR + (KNOT_GLOW_SCALE - KNOT_GLOW_FLOOR) * smoothstep(KNOT_GLOW_GROOVE[0], KNOT_GLOW_GROOVE[1],
                                                                              occ_s)
    emis[rs, cs] = glow_col * share[..., None]
    # the relief in millimetres: the plies' round backs and the fibres; the normal from its slope (u across, v along)
    hgt = ROPE_GROOVE_MM * np.sin(math.pi * fq) ** 0.7 + 0.06 * fib
    mm_u, mm_v = arch_mm / w, rep_mm / h
    du = (np.roll(hgt, -1, axis=1) - np.roll(hgt, 1, axis=1)) / (2 * mm_u)
    dv = (np.roll(hgt, -1, axis=0) - np.roll(hgt, 1, axis=0)) / (2 * mm_v)
    du[:, 0], du[:, -1] = du[:, 1], du[:, -2]                 # u doesn't wrap: the arch's two edges are not neighbours
    nx, ny = -du, -dv
    ln = np.sqrt(nx ** 2 + ny ** 2 + 1)
    nrm[rs, cs, 0] = 0.5 + 0.5 * nx / ln
    nrm[rs, cs, 1] = 0.5 + 0.5 * ny / ln
    nrm[rs, cs, 2] = 0.5 + 0.5 / ln
    log(f"wraps' rope: {ROPE_PLIES} plies at {math.degrees(math.atan2(arch_mm * ROPE_TURNS / p_u, rep_mm)):.0f} deg to "
        f"its length, repeating every {rep_mm:.0f} mm; its glow median share {float(np.median(share)):.3f}, 90th "
        f"percentile {float(np.percentile(share, 90)):.3f}")


def png_filters(px, bpp):
    """The five PNG row filters of an 8-bit image (rows top first, bytes per row), each as uint8 rows."""
    h, w = px.shape
    x = px.astype(np.int16)
    up = np.vstack([np.zeros((1, w), np.int16), x[:-1]])
    left = np.hstack([np.zeros((h, bpp), np.int16), x[:, :-bpp]])
    ul = np.hstack([np.zeros((h, bpp), np.int16), up[:, :-bpp]])
    pa, pb, pc = np.abs(up - ul), np.abs(left - ul), np.abs(left + up - 2 * ul)
    paeth = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, ul))
    return [((x - p) & 255).astype(np.uint8) for p in (0, left, up, (left + up) >> 1, paeth)]


def write_png_small(path, px):
    """Writes px (h x w x 3 or 4 uint8, top row first) as the smallest of a few lossless PNG encodings: each fixed
    row filter, and the filter picked per row (least sum of |signed byte|), each deflated at level 9 with the default
    and the filtered strategy. Only IHDR, IDAT and IEND: no colour chunks, so viewers show the bytes as they are.
    Deterministic: the same pixels always give the same file."""
    import struct
    import zlib
    h, w, ch = px.shape
    rows = np.ascontiguousarray(px).reshape(h, w * ch)
    fs = png_filters(rows, ch)
    cost = np.stack([np.abs(f.astype(np.int8).astype(np.int32)).sum(1) for f in fs])
    pick = cost.argmin(0)
    cands = [np.full(h, k, np.uint8) for k in range(5)] + [pick.astype(np.uint8)]
    best = None
    for sel in cands:
        raw = np.hstack([sel[:, None], np.stack([fs[k][y] for y, k in enumerate(sel)])]).tobytes()
        for strategy in (zlib.Z_DEFAULT_STRATEGY, zlib.Z_FILTERED):
            co = zlib.compressobj(9, zlib.DEFLATED, 15, 9, strategy)
            data = co.compress(raw) + co.flush()
            if best is None or len(data) < len(best):
                best = data

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    ihdr = struct.pack(">IIBBBBB", w, h, 8, {3: 2, 4: 6}[ch], 0, 0, 0)
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", best) + chunk(b"IEND", b""))


def save_png(name, arr, path, colorspace, alpha, size=None):
    """Saves an atlas map as an 8-bit PNG: Blender writes it, the kit re-encodes it smaller (write_png_small) and
    checks that Blender reads back exactly the same bytes. size: the map's side in texels when smaller than TEX
    (each size x size texel the mean of the TEX / size squared texels it covers, in linear light for sRGB maps)."""
    size = size or TEX
    if size != TEX:
        f = TEX // size
        a = np.asarray(arr, np.float64)
        rgb = srgb2lin(a[..., :3]) if colorspace == "sRGB" else a[..., :3]
        rgb = rgb.reshape(size, f, size, f, 3).mean(axis=(1, 3))
        rgb = lin2srgb(rgb) if colorspace == "sRGB" else rgb
        arr = np.concatenate([rgb, a[..., 3:].reshape(size, f, size, f, 1).mean(axis=(1, 3))], axis=2)
    img = bpy.data.images.new(name, size, size, alpha=alpha, float_buffer=False)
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
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    b8 = np.round(px.reshape(size, size, 4) * 255).astype(np.uint8)[::-1]   # Blender's rows run bottom up
    before = Path(path).stat().st_size
    write_png_small(path, b8 if alpha else b8[..., :3])
    img.reload()
    img.colorspace_settings.name = colorspace
    px2 = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px2)
    if not np.array_equal(np.round(px2 * 255).astype(np.uint8), np.round(px * 255).astype(np.uint8)):
        problem(f"{name}: the re-encoded PNG does not read back as the same pixels")
    log(f"{name}: {before} bytes as Blender wrote it, {Path(path).stat().st_size} re-encoded (lossless, checked)")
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
    if kind in ("thread", "body") and img_e is not None:
        # the glow map: the thread's glow (x THREAD_GLOW) and the brass's faint warm glow (x 1); the eyes, glass and
        # the mouth's inside have none in it
        te = nt.nodes.new("ShaderNodeTexImage")
        te.image = img_e
        nt.links.new(te.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = THREAD_GLOW if kind == "thread" else 1.0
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
    """Armature 'tail.rig': tail.root (fixed, inside the stem) then tail.01 .. tail.20 along the stem's axis, 1.5 cm
    each. The tail is skinned to it: each vertex follows the two joints round it by its ring's place along the
    stem's axis (every vertex of a strand's ring alike)."""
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
    """Joint by joint, slerp local rotation a toward b (the shorter way): a (a^-1 b)^t, which for t past 1 carries on
    turning the same way beyond b (the point's overshoot)."""
    out = []
    for qa, qb in zip(a, b):
        qb = qb.copy()
        if qa.dot(qb) < 0:
            qb.negate()
        dq = qa.inverted() @ qb
        dq.normalize()
        ang = dq.angle
        if ang < 1e-9:
            out.append(qb)
            continue
        out.append(qa @ Quaternion(dq.axis, ang * t))
    return out


# --- the tail's path rule: shared by streaming and pointing --------------------------------------------------
# Big turns go round the side, away from the face: the rule turns the tail about the body's up axis (yaw, round
# Tassel's left or right side) and tips it up or down (pitch) together, never over the top. Headings are measured in
# the frame of the rest direction: B, rest_direction made level; L = B x up, Tassel's left side of it; up = +Z.
POINT_BEND_JOINTS = 15  # tail.01 .. tail.15 share the turn evenly; tail.16 .. tail.20 run straight on (a turn round
                        # the side then curves wide enough, 0.225 m, that the plume clears the head, the overshoot
                        # included, wherever it has to come forward along it: sharing more of it to the slim root, so
                        # the plume's full part bends less, put the tail into the knot and the eye rim in the sweeps)
SIDE_ZONE_DEG = 5.0     # within this of the heading straight against rest_direction's (the seam, where going round
                        # the left or the right is about as far), the side is kept from last frame ...
DEFAULT_SIDE = (1.0, 0.0, 0.0)  # ... or, with none, Tassel's left
YAW_SEQ_DEG = (45.0, 90.0)      # for a goal higher or lower than the first, the pitch moves toward the start of the
YAW_SEQ_SPLIT = 0.5             # bend and the yaw toward its end; straight up or down the bend pitches over its first
                                # half and yaws over the second (where the yaw no longer moves the tail), so the path
                                # never jumps there
SWING_FADE_DEG = (60.0, 180.0)  # the stream's swings (and the swish's): full while the base pose's whole bend is
                                # under the first, shrinking smoothly to nothing as it nears the second
POLE_DEG = (60.0, 80.0)         # goals steeper than the first (up or down) start to lift straight from rest_direction
                                # (behind the head, in the plane of rest_direction and the goal) instead of going round
                                # the side; steeper than the second they only lift, the bend spread over the same joints,
                                # so a goal straight up or down bends in one even arc, not a sharp corner and a column
UP = np.array((0.0, 0.0, 1.0))


def side_frame(d0):
    """B (rest_direction made level), L (Tassel's left of it: B x up) and up, in body space."""
    d0 = unit(d0)
    B = unit(d0 - UP * (d0 @ UP))
    return B, np.cross(B, UP), UP


def heading(v, B, L):
    """(yaw, pitch) of direction v in radians: yaw from B toward L, pitch up from level."""
    v = unit(v)
    return math.atan2(float(v @ L), float(v @ B)), math.asin(float(np.clip(v @ UP, -1, 1)))


def side_sign(side, L):
    s = float(np.asarray(DEFAULT_SIDE if side is None else side, float) @ L)
    if abs(s) < 1e-9:
        s = float(np.asarray(DEFAULT_SIDE, float) @ L)
    return 1.0 if s >= 0 else -1.0


def path_turn(d0, goal, side=None, zone=None):
    """The turn that carries rest_direction d0 onto goal: (yaw, pitch0, pitch_goal, side). The yaw is the goal's
    heading from straight back, the shorter way round, except within SIDE_ZONE_DEG of straight against it (the seam),
    where it goes round the side kept from last frame (side: a vector, its sign along L picks left or right; Tassel's
    left if None), up to 180 + SIDE_ZONE_DEG deg (zone: a zone of its own, deg; the air rule's, AIR_SIDE_HOLD). The
    side returned (L or -L) is the one to keep for the next frame."""
    B, L, _ = side_frame(d0)
    psi, phig = heading(goal, B, L)
    _, phi0 = heading(d0, B, L)
    if abs(psi) <= math.pi - math.radians(SIDE_ZONE_DEG if zone is None else zone):
        sg = (1.0 if psi > 0 else -1.0) if abs(psi) > 1e-12 else side_sign(side, L)
        return psi, phi0, phig, L * sg
    sg = side_sign(side, L)
    yaw = psi if psi * sg > 0 else psi + 2 * math.pi * sg
    return yaw, phi0, phig, L * sg


def bend_share(i):
    """The share of the turn joint i (0 = tail.01) has made: min((i + 1) / POINT_BEND_JOINTS, 1), even over the
    bend."""
    return min((i + 1) / POINT_BEND_JOINTS, 1.0)


def bend_order(phig):
    """(f1, f2): the pitch is made over shares 0 .. f1 of the bend and the yaw over f2 .. 1; both over all of it
    (0, 1) for goals within YAW_SEQ_DEG[0] of level, one after the other (YAW_SEQ_SPLIT) straight up or down."""
    w = float(smoothstep(math.radians(YAW_SEQ_DEG[0]), math.radians(YAW_SEQ_DEG[1]), abs(phig)))
    return 1.0 - w * (1.0 - YAW_SEQ_SPLIT), w * YAW_SEQ_SPLIT


def pole_weight(phig):
    """How much of the turn goes round the side (1) rather than lifting straight from rest_direction (0), for a goal
    pitched phig (radians) up or down: 1 - smoothstep(POLE_DEG[0], POLE_DEG[1], |pitch| in deg)."""
    return 1.0 - float(smoothstep(POLE_DEG[0], POLE_DEG[1], abs(math.degrees(phig))))


def tail_dirs_path(tl, goal, side=None, zone=None):
    """Joint directions (armature space) along the path rule. Joint i (0 = tail.01) with share f = bend_share(i) and
    (f1, f2) = bend_order(pitch_goal): round the side, pitch = pitch0 + (pitch_goal - pitch0) min(f / f1, 1),
    yaw = yaw_goal clamp((f - f2) / (1 - f2), 0, 1), direction = cos(pitch) (cos(yaw) B + sin(yaw) L) +
    sin(pitch) up; the straight lift turns rest_direction toward the goal about rest_direction x goal by f of the
    angle between them; the joint's direction is the lift slerped toward the round-the-side direction by
    pole_weight(pitch_goal). The joints after the bend point at the goal."""
    fr = path_frame(unit(tl["d"]), unit(goal), side, zone)
    return [path_dir(fr, bend_share(i)) for i in range(TAIL_JOINTS)]


def path_frame(d0, g, side=None, zone=None):
    """The path rule's turn from rest_direction d0 onto the unit goal g, for path_dir: the frame (B, L, up), the
    turn's yaw and pitches, the bend order (f1, f2), the pole weight, the straight lift's axis and angle, and the side
    to keep for the next frame (path_turn's)."""
    B, L, U = side_frame(d0)
    yaw, phi0, phig, side_k = path_turn(d0, g, side, zone)
    f1, f2 = bend_order(phig)
    w = pole_weight(phig)
    ax, theta = L, 0.0
    if w < 1.0:
        ax = np.cross(d0, g)
        ax = unit(ax) if np.linalg.norm(ax) > 1e-9 else L
        theta = math.acos(float(np.clip(d0 @ g, -1, 1)))
    return {"d0": d0, "B": B, "L": L, "U": U, "yaw": yaw, "phi0": phi0, "phig": phig, "f1": f1, "f2": f2, "w": w,
            "ax": ax, "theta": theta, "side": side_k}


def path_dir(fr, f):
    """Where a joint that has made share f of the path rule's turn (fr: path_frame) points: f = 0 is
    rest_direction, f = 1 the goal."""
    ph = fr["phi0"] + (fr["phig"] - fr["phi0"]) * min(f / fr["f1"], 1.0)
    ps = fr["yaw"] * min(max((f - fr["f2"]) / (1.0 - fr["f2"]), 0.0), 1.0)
    a = math.cos(ph) * (math.cos(ps) * fr["B"] + math.sin(ps) * fr["L"]) + math.sin(ph) * fr["U"]
    if fr["w"] < 1.0:
        lift = np.array((Quaternion(V(fr["ax"]), f * fr["theta"]) @ V(fr["d0"]))[:])
        a = slerp_dir(lift, a, fr["w"])
    return a


# The stream's numbers. The idle clip uses them as they are, and the extras hand them to code (tail.stream_wave).
STREAM_AIR = (0.0, 1.0, -0.06)   # where the air goes (armature space): straight back and 3.4 deg down, so the idle's
                                 # plume lies about level behind the head (12.4 deg down, as it was, hung it below the
                                 # chin as a beard seen from the front at eye level)
STREAM_HZ = 0.5                  # waves per second: the wave repeats every 2 s and its up-and-down swing (at half
                                 # the frequency) every 4 s, so the 4 s idle loop holds whole periods
STREAM_WAVES = 0.95              # waves along the tail at once
STREAM_SIDE = (0.06, 0.30)       # sideways swing a + b k (k = 0 at tail.01 .. 1 at tail.20)
STREAM_UP = (0.02, 0.06)         # up-and-down swing a + b k, at half the wave's frequency (small, so the plume never
                                 # dips below the chin) ...
STREAM_UP_PHASE = 1.1            # ... and this far behind it (radians)
# The air (the lead's ruling): the world wind minus Tassel's own velocity, so the tail trails as Tassel flies; the
# swings scale with its speed, keeping a small wave in calm air; the tail follows a change of air over about 0.5 s.
AIR_CALM_SHARE = 0.25            # the swings' share in still air ...
AIR_FULL_MPS = 4.0               # ... rising (smoothstep) to all of them at this air speed (m/s)
AIR_TURN_MPS = 1.0               # the stream's direction: the path rule's direction at share smoothstep(0, this,
                                 # |air|) of the turn from rest_direction onto the air (round the side kept in the
                                 # side zone), so in still air the tail lies along rest_direction, from this speed on
                                 # along the air, and in between it swings round the side, never jumping across
                                 # (a sudden change of air can still swing it round in a frame or two: the
                                 # pose follow, below, smooths the tail's base pose)
AIR_SIDE_HOLD = (15.0, 1.0, 20.0)   # the air rule's own side zone (the critics' M9-BACKWARD-WEAVE): within the first
                                 # (deg) of the seam the smoothed air keeps the side it has (pointing keeps
                                 # SIDE_ZONE_DEG), so a weave or a wobbling path about straight backward never wags the
                                 # tail from side to side; and for the second (s) after a change of side it keeps it
                                 # out to the third (deg): at most 180 + the third round the long way (the sweeps fly
                                 # the stream there, SEAM_AIR_OFF_DEG)
AIR_FOLLOW_S = 0.5               # the air the tail follows catches up with a change of air over this long (95%:
                                 # each frame it moves 1 - exp(-3 dt / AIR_FOLLOW_S) of the way)
AIR_POSE_FOLLOW_S = 0.5          # the base pose on screen follows the rule's over this long (95%): each frame every
                                 # joint's local rotation slerps 1 - exp(-3 dt / this) of the way to the rule's, and
                                 # the wave goes on top, so a sudden change of air (a gust, a reversal), which swings
                                 # the stream's direction round in a frame or two, swings the tail round over about
                                 # this long instead of whipping it
AIR_FLIGHT = (3.0, 1.0, 1.0, 3.0)  # the kit's flight check, flying backward (the air straight against
                                 # rest_direction): seconds to speed up from still, the top speed (m/s), seconds held
                                 # at it, and the flight's heading off rest_direction either side (deg) also tried
AIR_SUDDEN = (0.2, 0.3, 2.0)     # the sudden flights: the change at this moment (s; stopping in a tailwind at the
                                 # second), each flown this long (s)
AIR_SEAM_DRIFT = 0.2             # the seam flight: flying backward at 2 m/s while drifting this fast (m/s) to Tassel's
                                 # left, then as fast to its right at once, so the air crosses the seam
AIR_WEAVE = (2.0, ((6.0, 2.0), (8.0, 1.0), (12.0, 1.0), (12.0, 4.0)), (0.4, 0.8), 8.0)   # the weave flights (the
                                 # critics' M9-BACKWARD-WEAVE): flying backward at the first (m/s) with the heading
                                 # weaving (deg either side, every s), and drifting sideways by up to the third's first
                                 # (m/s) every its second (s), each for the fourth (s): the kept side may change at most
                                 # once each time the smoothed air crosses from beyond the air rule's zone on one side to
                                 # beyond it on the other (AIR_SIDE_HOLD), else the build fails
AIR_GUST_RECORD = 6.0            # a gust from behind this strong (m/s) is flown for the record only ...
AIR_STEP_HOLD_MPS = 3.0          # ... the step limit (a blended change of side, ruling 22) holds for changes of air up
                                 # to this speed (m/s) and for every crossing of the seam; faster ones are recorded
SWISH = (2.0, 2.5)               # the happy wiggle's swish: its swings' scale (A = this x fade, never the air's scale,
                                 # so calm air does not shrink it: the lead's ruling 19) and waves per second (its whole
                                 # period, the up swing's, 2 / this = 0.8 s)
SWISH_PHASES = (0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7)   # the swish on a following base is checked from these
                                 # moments into it (s), eight across its whole 0.8 s period, at the start of a flight
                                 # and at each sudden change in the sweeps (the quick build's sweeps: the first)
SWISH_FOLLOW = ((32, 12), 24, (2.0, 4.0), (SIDE_ZONE_DEG + 1.0, 21.0, 45.0))   # the sweeps' swish on a following base
                                 # (the lead's ruling 18): sudden changes of air between this many directions over the
                                 # sphere (full build, quick) and across the seam, the tail tested in frames 1 to this
                                 # after each change, at these air speeds (m/s), swinging across the seam from this far
                                 # (deg) off it on one side to as far on the other


def turn_shortest(a, b, x):
    """x turned by the shortest rotation that takes unit a onto unit b (x unchanged for b straight against a)."""
    c = float(a @ b)
    ax = np.cross(a, b)
    if c < -1 + 1e-9:
        return np.asarray(x, float)
    return x * c + np.cross(ax, x) + ax * float(ax @ x) / (1 + c)


def carried_axes(d0, base):
    """The wave's side and up axes at each joint of a base pose (joint directions): rest's side (rest_direction x up,
    Tassel's left) carried along the base joint by joint, each joint turning the side it gets from the one before by
    the shortest turn from that joint's direction to its own (from rest_direction for tail.01): the frame
    chain_rotations carries each joint in. up_k = side_k x base_k. So the swings bend the plume across its own width
    whichever way the base bends, never over its top or bottom (one side for all joints from the air's direction, w x
    up, lay in the bend's plane for air steeply down off the seam's heading, and the swish creased the plume's
    underside where the bend ends to 6.5% of its rest area)."""
    d0 = unit(d0)
    s, prev, out = unit(np.cross(d0, UP)), d0, []
    for v in base:
        v = unit(v)
        s = turn_shortest(prev, v, s)
        s = unit(s - v * float(v @ s))
        out.append((s, np.cross(s, v)))
        prev = v
    return out


def base_bend_deg(base, d0):
    """The base pose's whole bend (deg): the angle from rest_direction to tail.01's direction plus the angles between
    each joint's direction and the next's."""
    prev, tot = unit(d0), 0.0
    for v in base:
        v = unit(v)
        tot += math.degrees(math.acos(float(np.clip(prev @ v, -1, 1))))
        prev = v
    return tot


def swing_fade(base, d0, rule_base=None):
    """The swings' share on a base pose: 1 while its whole bend (base_bend_deg) is under SWING_FADE_DEG[0], smoothly
    down to 0 at SWING_FADE_DEG[1] and beyond. With rule_base (the path rule's base for the stream's direction, while
    the base on screen follows it), the larger of the two whole bends (the lead's ruling 18), so the swings stay faded
    while the base on screen catches up with a big turn and passes nearer rest on the way."""
    bend = base_bend_deg(base, d0)
    if rule_base is not None:
        bend = max(bend, base_bend_deg(rule_base, d0))
    return 1.0 - float(smoothstep(SWING_FADE_DEG[0], SWING_FADE_DEG[1], bend))


def air_swing_scale(speed):
    """The swings' scale for an air speed (m/s), for code: AIR_CALM_SHARE in still air, all of them by AIR_FULL_MPS."""
    return AIR_CALM_SHARE + (1 - AIR_CALM_SHARE) * float(smoothstep(0.0, AIR_FULL_MPS, speed))


def air_stream_dir(tl, air, side=None, zone=None):
    """The stream's direction w for the smoothed air (body space, m/s), for code: the path rule's direction at share
    smoothstep(0, AIR_TURN_MPS, |air|) of the turn from rest_direction onto the air's direction, round the side kept
    from last frame (side) in the side zone; rest_direction in still air. A rising air swings it round the side, so no
    air (straight against rest_direction included) jumps it across; a sudden change of air can swing it round in a
    frame or two, which air_follow_pose's pose follow smooths. Returns (w, the side to keep for the next frame)."""
    d0 = unit(tl["d"])
    sp = float(np.linalg.norm(air))
    if sp < 1e-9:
        return d0, side
    fr = path_frame(d0, np.asarray(air, float) / sp, side, zone)
    return unit(path_dir(fr, float(smoothstep(0.0, AIR_TURN_MPS, sp)))), fr["side"]


def stream_wave_on(tl, base, t, amp=1.0, freq=STREAM_HZ, lateral=1.0, rule_base=None):
    """The stream's travelling wave on a base pose (joint directions, armature space): joint k along normalise(base_k
    + side_k A (a + b k) sin(phase) + up_k A (a + b k) sin(phase / 2 + up phase)), A = amp x swing_fade(base,
    rule_base), side_k and up_k from carried_axes(rest_direction, base)."""
    axes = carried_axes(tl["d"], base)
    a0 = amp * swing_fade(base, tl["d"], rule_base)
    dirs = []
    for i in range(TAIL_JOINTS):
        k = i / (TAIL_JOINTS - 1)
        ph = 2 * math.pi * (freq * t - k * STREAM_WAVES)
        a_side = a0 * (STREAM_SIDE[0] + STREAM_SIDE[1] * k) * math.sin(ph) * lateral
        a_up = a0 * (STREAM_UP[0] + STREAM_UP[1] * k) * math.sin(ph * 0.5 + STREAM_UP_PHASE)
        sv, upv = axes[i]
        dirs.append(unit(base[i] + sv * a_side + upv * a_up))
    return dirs


def tail_dirs_stream(tl, t, amp=1.0, freq=STREAM_HZ, wind=STREAM_AIR, lateral=1.0, side=None, zone=None):
    """Streaming downwind with a travelling wave (armature space). t in seconds; wind is where the air goes. The
    base is the path rule's turn from rest_direction to the air's direction (round the side for a big turn), the wave
    rides on it (stream_wave_on), its swings faded by swing_fade as the base pose's whole bend nears 180 deg. side:
    the path rule's kept side (path_turn; zone, its side zone)."""
    return stream_wave_on(tl, tail_dirs_path(tl, unit(wind), side, zone), t, amp, freq, lateral)


def chain_points(tl, dirs):
    seg = TAIL_LENGTH / TAIL_JOINTS
    pts = [tl["M0"]]
    for dd in dirs:
        pts.append(pts[-1] + unit(dd) * seg)
    return np.array(pts)


POINT_GOAL = (0.0, -1.0, 0.0)    # the point clip's goal: straight ahead (armature space; glTF +Z)
POINT_SWING_S = 0.6              # the swing from streaming to pointing (and back), and a change of side, takes this
                                 # long ...
POINT_OVERSHOOT = (0.08, 5.0, 13.0)  # ... then overshoots by a e^(-b t) sin(c t) of the turn and settles
POINT_ARRIVAL_RATIO = 1.2        # the kit's check on the arrival: the tip's step just after it at most this many times
                                 # the step just before it (no hitch)


def arrive(u):
    """The swing's easing (the lead's ruling 10): f(u) = 3u^2 - 2u^3 + k (u^3 - u^2) with k = POINT_SWING_S a c
    (POINT_OVERSHOOT's a and c: 0.6 x 0.08 x 13 = 0.624). f(0) = 0, f(1) = 1, f'(0) = 0 and f'(1) = k, so the swing
    reaches the goal moving at a c of the turn per second, the speed the overshoot a e^(-b t) sin(c t) starts at:
    the tail carries straight on into the overshoot with no stop (monotonic for k < 3)."""
    k = POINT_SWING_S * POINT_OVERSHOOT[0] * POINT_OVERSHOOT[2]
    u = min(max(u, 0.0), 1.0)
    return 3 * u * u - 2 * u ** 3 + k * (u ** 3 - u * u)


CLIPS = {
    "idle": {"seconds": 4.0, "loop": True, "keys": ("body.translation", "body.rotation", "tail"),
             "what": "a gentle float: body bobs 6 mm each way every 2 s, sways 2.5 deg each way about +Z every 4 s "
                     "and 1.5 deg about +X every 2 s; the tail streams back with the stream formula's slow "
                     "travelling wave (two whole waves a loop, so the loop has no seam)"},
    "point": {"seconds": 2.5, "loop": False, "keys": ("body.translation", "eyeballs", "tail"),
              "what": "the tail swings round Tassel's left side to point straight ahead (+Z) in 0.6 s, arriving at the "
                      "speed the overshoot starts at (no stop at the goal), overshoots a little on along the swing it "
                      "came by, settles and holds; meanwhile both eyeballs turn 7.8 deg toward Tassel's left (the "
                      "side the tail swings round) and 3 deg down from their rest turns, so eye.L ends looking 18.6 "
                      "deg left of straight ahead and eye.R 3.0 deg right"},
    "blink": {"seconds": 0.4, "loop": False, "keys": ("eyelids",),
              "what": "both lids close (0.10 s from 0.02 s), hold a frame and open (0.17 s), each move eased by "
                      "smoothstep (3u^2 - 2u^3); it keys only the two lids, so it layers over any other clip"},
    "look_left_right": {"seconds": 4.0, "loop": True, "keys": ("body.translation", "body.rotation", "eyeballs", "tail"),
                        "what": "both eyes look to Tassel's left (to the limit), back through the middle to its right, "
                                "and home, the body turning a quarter as far and bobbing 4 mm every 4 s; the tail "
                                "streams as in idle (two whole waves a loop)"},
    "happy_wiggle": {"seconds": 1.6, "loop": False, "keys": ("body.translation", "body.rotation", "eyelids", "tail"),
                     "what": "two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end"},
}
BLINK = {"close_s": 0.10, "hold_s": 1 / 30, "open_s": 0.17}


def keyframe_clips(rig, body, eyes, tl, check=None):
    """Each clip keys only what it moves (CLIPS[clip]["keys"]: body's location and rotation, both eyeballs, both
    lids, the tail's joints), and goes on its own NLA track on each object it keys. check(clip, t), if given, is
    called at every keyed frame (30 fps) with the pose in place."""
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

    def key_all(frame, keys):
        if "body.translation" in keys:
            body.keyframe_insert("location", frame=frame)
        if "body.rotation" in keys:
            body.keyframe_insert("rotation_quaternion", frame=frame)
        for s in ("L", "R"):
            if "eyeballs" in keys:
                eyes[s]["ball"].keyframe_insert("rotation_quaternion", frame=frame)
            if "eyelids" in keys:
                eyes[s]["lid"].keyframe_insert("rotation_quaternion", frame=frame)
        if "tail" in keys:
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
                                                chain_rotations(rig, tail_dirs_path(tl, POINT_GOAL)), arrive(u)))
            else:
                # the overshoot: each joint's local rotation goes on past the point's, along the swing it arrived by
                # (from the stream's pose at the arrival), by a e^(-b t) sin(c t) of that swing, and settles
                a, b, c = POINT_OVERSHOOT
                tt = t - POINT_SWING_S
                pose_chain(rig, rots=slerp_rots(chain_rotations(rig, stream0(POINT_SWING_S)),
                                                chain_rotations(rig, tail_dirs_path(tl, POINT_GOAL)),
                                                1.0 + a * math.exp(-tt * b) * math.sin(tt * c)))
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
            pose_chain(rig, tail_dirs_stream(tl, t, amp=SWISH[0], freq=SWISH[1]))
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
            key_all(f + 1, spec["keys"])
        for ob in movers + [rig]:
            ad = ob.animation_data
            act = ad.action
            if act is None:     # this clip doesn't key this object
                continue
            act.name = f"{clip}.{ob.name}"
            slot = ad.action_slot
            tr = ad.nla_tracks.new()
            tr.name = clip
            strip = tr.strips.new(clip, 1, act)
            if slot is not None and getattr(strip, "action_slot", None) is None:
                strip.action_slot = slot
            strip.extrapolation = "NOTHING"
            ad.action = None
        log(f"clip {clip}: {n + 1} frames, keys {', '.join(spec['keys'])}")
    for ob in movers + [rig]:
        ob.animation_data.use_nla = True
    set_rest()
    sc.frame_set(0)


# --- the tail's motion checks ----------------------------------------------------------------------------------
TAIL_TRI_MIN = 0.15     # no tail triangle may shrink below this share of its rest area in any pose the kit makes
ZONE_RINGS = (0.0, 1.0, 2.0, 3.0, 4.0, 4.9)   # goals and air this far (deg) from straight against rest_direction,
OUT_RINGS = (5.1, 6.0)                         # inside the side zone and just outside it ...
RING_AZ = 24                                   # ... at this many directions round it
SEAM_PITCH_DEG = (-80, -60, -40, -20, 0, 20, 40, 60, 80)   # and along the whole seam: goals at these pitches, on it and
SEAM_OFF_DEG = (0.0, SIDE_ZONE_DEG - 0.05)                  # this far either side of it (inside the zone), both sides
SEAM_AIR_OFF_DEG = (10.0, AIR_SIDE_HOLD[0], AIR_SIDE_HOLD[2] - 0.05)   # and for the air rule's own zone (AIR_SIDE_HOLD):
                                                            # the stream and the swish this far either side of the seam,
                                                            # both sides kept (round the long way up to 180 + these)
SWEEP_AIRS = (STREAM_AIR, (1.0, 0.0, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 0.0, -1.0),
              (0.0, -1.0, 0.0))  # airs (armature space: where the air goes) the swing to pointing sets off from in
                                 # the sweep: the clips' air, toward Tassel's left and right, up, down and forward. The
                                 # overshoot's peak carries on past the point's pose along the swing from each
SWING_U = (0.25, 0.5, 0.75)        # and the swing itself (from the clips' air) is checked at these shares of it
SIDE_BLEND_U = (0.25, 0.5, 0.75)   # a change of side (slerp of every joint's local rotation) is checked at these
CAP_ZONE = (0.045, 0.050)          # over the cap: a tail joint within this distance (m) of the cap's axis and higher
                                   # than this above the bead's centre
FACE_ZONE = (0.045, -0.042, -0.045, 0.040)   # in front of the face: a tail vertex within this distance (m) across of
                                   # the face's middle line, in front of this (y), between these heights (z)
FAR_GRID = (360, 720)              # the body's outline seen from the bead's centre: farthest surface per 0.5 deg cell
STEM_LIP_ALLOW = 0.006             # the yarn may cross the stem only within this far past its mouth (along the tail at
                                   # rest), where the strands leave the ferrule over its lip; any tail triangle farther
                                   # along that crosses the stem fails


class TailCheck:
    """Measures the posed tail against the body, skinning it as an engine does (each vertex follows its joints'
    matrices, from the joints' local rotations as set), so nothing depends on Blender's own evaluation. Two tests,
    on the part of the tail within reach of the body (nearer the bead's centre than the body's farthest point, plus
    5 mm): a vertex is inside when a ray from it straight out from the bead's centre meets a body surface (bead,
    knot, cap, plug, mouth, eye parts), so it is under that surface (only vertices nearer the centre than the body's
    farthest surface in their direction, from a 0.5 deg map widened to each cell's neighbours, can be: those are
    ray-tested); and every tail triangle there is tested for crossing a body triangle (BVH overlap), which catches a
    face passing through a part with no vertex inside it, and for crossing the stem farther than STEM_LIP_ALLOW past
    its mouth. Also the smallest tail triangle against its rest area, tail joints over the cap (CAP_ZONE) and tail
    vertices in front of the face (FACE_ZONE). All in the rig's space, which is the body's: the clips' bob and wiggle
    don't matter."""

    def __init__(self, tail, rig, solids, cap_xy=(0.0, 0.0), stem=None, mouth=None):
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
        self.stem_bvh = None
        if stem is not None:
            m = inv @ stem.matrix_world
            sv = [m @ v.co for v in stem.data.vertices]
            self.stem_bvh = BVHTree.FromPolygons(sv, [list(p.vertices) for p in stem.data.polygons])
            self.r_near = max(self.r_near, float(max(v.length for v in sv)) + 0.005)
        me = tail.data
        n = len(me.vertices)
        P0 = np.zeros(n * 3)
        me.vertices.foreach_get("co", P0)
        self.P0 = P0.reshape(-1, 3)                                   # the tail's space is the rig's (no offset)
        self.c0 = (self.P0.max(0) + self.P0.min(0)) / 2                # the rest bounding sphere, as three.js makes it
        self.R0 = float(np.linalg.norm(self.P0 - self.c0, axis=1).max())
        self.Ph = np.c_[self.P0, np.ones(n)]
        self.W = np.zeros((n, len(JOINT_NAMES)))
        gi = {g.index: JOINT_NAMES.index(g.name) for g in tail.vertex_groups if g.name in JOINT_NAMES}
        for v in me.vertices:
            for g in v.groups:
                if g.group in gi:
                    self.W[v.index, gi[g.group]] = g.weight
        self.W /= np.maximum(self.W.sum(1, keepdims=True), 1e-9)
        self.J = [np.nonzero(self.W[:, k] > 0)[0] for k in range(len(JOINT_NAMES))]
        self.WJ = [self.W[idx, k][:, None] for k, idx in enumerate(self.J)]
        self.B = [np.array(rig.data.bones[nm].matrix_local) for nm in JOINT_NAMES]
        self.Binv = [np.linalg.inv(b) for b in self.B]
        self.length = [rig.data.bones[nm].length for nm in JOINT_NAMES]
        tris = []
        for p in me.polygons:
            vs = list(p.vertices)
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
        self.tris = np.array(tris)
        self.a0 = self.areas(self.P0)
        self.ok = self.a0 > 1e-10
        self.cap_xy = np.asarray(cap_xy, float)
        # each tail triangle's place along the tail at rest, from the stem's mouth (for the stem's lip allowance)
        if mouth is not None:
            M0r = np.array((inv @ V(mouth[0]))[:])
            self.tri_s = (self.P0[self.tris].mean(1) - M0r) @ np.asarray(mouth[1], float)
        else:
            self.tri_s = np.full(len(self.tris), np.inf)
        self.far = self.far_map()

    def mats_from_rots(self, rots):
        """Each joint's posed matrix in the rig's space from the moving joints' local rotations (tail.root unturned),
        without posing the rig."""
        out = [self.B[0]]
        for k in range(1, len(JOINT_NAMES)):
            R = np.array(rots[k - 1].normalized().to_matrix().to_4x4())
            out.append(out[k - 1] @ self.Binv[k - 1] @ self.B[k] @ R)
        return out

    def far_map(self):
        """The farthest body surface along each direction from the bead's centre, on a FAR_GRID of cells, each the
        largest of itself and its eight neighbours, plus 1 mm."""
        n_lat, n_lon = FAR_GRID
        R = np.zeros((n_lat, n_lon))
        for i in range(n_lat):
            la = ((i + 0.5) / n_lat - 0.5) * math.pi
            cl, sl = math.cos(la), math.sin(la)
            for j in range(n_lon):
                lo = ((j + 0.5) / n_lon - 0.5) * 2 * math.pi
                dv = Vector((cl * math.cos(lo), cl * math.sin(lo), sl))
                hit = self.bvh.ray_cast(dv * 0.3, -dv, 0.3)
                if hit[0] is not None:
                    R[i, j] = hit[0].length
        Rp = np.pad(R, ((1, 1), (0, 0)), mode="edge")
        M = np.zeros_like(R)
        for di in (0, 1, 2):
            for dj in (-1, 0, 1):
                M = np.maximum(M, np.roll(Rp[di:di + n_lat], dj, axis=1))
        return M + 0.001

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
        for k, idx in enumerate(self.J):
            if len(idx):
                S = mats[k] @ self.Binv[k]
                P[idx] += self.WJ[k] * (self.Ph[idx] @ S.T)[:, :3]
        return P

    def areas(self, P):
        a, b, c = P[self.tris[:, 0]], P[self.tris[:, 1]], P[self.tris[:, 2]]
        return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)

    def joint_dirs(self, mats=None):
        mats = self.pose_mats() if mats is None else mats
        return [unit(m[:3, 1]) for m in mats[1:]]

    def joint_points(self, mats=None):
        """tail.01's head, every joint's end."""
        mats = self.pose_mats() if mats is None else mats
        return np.array([m[:3, 3] for m in mats[1:]] + [mats[-1][:3, 3] + mats[-1][:3, 1] * self.length[-1]])

    def tip_dir(self, mats=None):
        """The straight part of the tail after the bend: from the end of tail.POINT_BEND_JOINTS to tail.20's tip,
        normalised."""
        mats = self.pose_mats() if mats is None else mats
        a = mats[POINT_BEND_JOINTS + 1][:3, 3]
        b = mats[-1][:3, 3] + mats[-1][:3, 1] * self.length[-1]
        return unit(b - a)

    def measure(self, P=None):
        """{"inside": vertices inside, "deepest": the smallest radius among them (m) or None, "pairs": tail and body
        triangles that cross, "parts": the body parts they cross, "stem_pairs": tail and stem triangles that cross
        farther than STEM_LIP_ALLOW past the mouth (and "stem_lip_pairs" within it), "tri": the smallest triangle area
        ratio, "over_cap": tail joints over the cap, "in_front": tail vertices in front of the face}."""
        mats = self.pose_mats()
        P = self.positions(mats) if P is None else P
        r = np.linalg.norm(P, axis=1)
        near = r < self.r_near
        idx = np.nonzero(near)[0]
        inside, deepest = 0, None
        if len(idx):
            n_lat, n_lon = FAR_GRID
            u = P[idx] / r[idx, None]
            la = np.clip(((np.arcsin(np.clip(u[:, 2], -1, 1)) / math.pi + 0.5) * n_lat).astype(int), 0, n_lat - 1)
            lo = (((np.arctan2(u[:, 1], u[:, 0]) / (2 * math.pi) + 0.5) * n_lon).astype(int)) % n_lon
            for i in idx[r[idx] < self.far[la, lo]]:
                if self.bvh.ray_cast(V(P[i]), V(P[i] / r[i]), 0.3)[0] is not None:
                    inside += 1
                    deepest = float(r[i]) if deepest is None else min(deepest, float(r[i]))
        pairs, parts, stem_pairs, stem_lip = 0, set(), 0, 0
        tn = near[self.tris].any(1)
        if tn.any():
            T = self.tris[tn]
            used, inv = np.unique(T, return_inverse=True)
            tb = BVHTree.FromPolygons(P[used].tolist(), inv.reshape(-1, 3).tolist())
            ov = tb.overlap(self.bvh)
            pairs = len(ov)
            parts = {self.owner[j] for _, j in ov}
            if self.stem_bvh is not None:
                ts = self.tri_s[np.nonzero(tn)[0]]
                for i, _ in tb.overlap(self.stem_bvh):
                    if ts[i] > STEM_LIP_ALLOW:
                        stem_pairs += 1
                    else:
                        stem_lip += 1
                if stem_pairs:
                    parts.add("stem")
        jp = self.joint_points(mats)
        over_cap = int((((jp[:, 0] - self.cap_xy[0]) ** 2 + (jp[:, 1] - self.cap_xy[1]) ** 2 < CAP_ZONE[0] ** 2)
                        & (jp[:, 2] > CAP_ZONE[1])).sum())
        in_front = int(((np.abs(P[:, 0]) < FACE_ZONE[0]) & (P[:, 1] < FACE_ZONE[1]) & (P[:, 2] > FACE_ZONE[2])
                        & (P[:, 2] < FACE_ZONE[3])).sum())
        ratio = np.where(self.ok, self.areas(P) / np.maximum(self.a0, 1e-12), np.inf)
        ti = int(np.argmin(ratio))
        return {"inside": inside, "deepest": deepest, "pairs": pairs, "parts": parts, "stem_pairs": stem_pairs,
                "stem_lip_pairs": stem_lip, "tri": float(ratio[ti]), "tri_at": ti,
                "over_cap": over_cap, "in_front": in_front,
                "moved": float(np.linalg.norm(P - self.P0, axis=1).max()),
                "outside": float(np.linalg.norm(P - self.c0, axis=1).max()) - self.R0}


def ang_deg(a, b):
    return math.degrees(math.acos(float(np.clip(unit(a) @ unit(b), -1, 1))))


def clip_checker(rig, tl, tc, stats, movers):
    """check(clip, t) for keyframe_clips: the tail against the body at every keyed frame (vertices inside and
    crossing faces), the clips against the rules the extras give (the idle clip is the stream formula; the point
    clip ends on its goal), and for a looping clip every frame's pose, for the seam check."""

    def check(clip, t):
        m = tc.measure()
        s = stats.setdefault(clip, {"frames": 0, "inside_max": 0, "deepest_m": None, "pairs_max": 0, "parts": set(),
                                    "tri_min": 1.0, "formula_err_deg": 0.0, "over_cap_max": 0, "in_front_max": 0,
                                    "stem_pairs_max": 0, "stem_lip_pairs_max": 0, "poses": []})
        s["over_cap_max"] = max(s["over_cap_max"], m["over_cap"])
        s["stem_pairs_max"] = max(s["stem_pairs_max"], m["stem_pairs"])
        s["stem_lip_pairs_max"] = max(s["stem_lip_pairs_max"], m["stem_lip_pairs"])
        s["in_front_max"] = max(s["in_front_max"], m["in_front"])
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
        if clip == "point":
            s.setdefault("tips", []).append(tc.joint_points()[-1])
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
                f"tail and body triangles crossing at most {s['pairs_max']}, tail joints over the cap at most "
                f"{s['over_cap_max']}, tail vertices in front of the face at most {s['in_front_max']}, crossing the stem "
                f"past its lip at most {s['stem_pairs_max']} (within {STEM_LIP_ALLOW * 1000:.0f} mm of its mouth "
                f"{s['stem_lip_pairs_max']}), smallest triangle "
                f"{s['tri_min'] * 100:.1f}% of its rest area"
                + (f", idle against the stream formula {s['formula_err_deg']:.3f} deg" if clip == "idle" else "")
                + (f", tip {s['tip_err_deg']:.3f} deg off the goal at the end" if "tip_err_deg" in s else ""))
        o = {k: v for k, v in s.items() if k not in ("poses", "parts", "tips")}
        o["parts_crossed"] = sorted(s["parts"])
        if s.get("tips"):
            # the arrival (the lead's ruling 10): the tail's tip moves on smoothly into the overshoot, no hitch
            tips = np.array(s["tips"])
            steps = np.linalg.norm(np.diff(tips, axis=0), axis=1)
            ia = int(round(POINT_SWING_S * FPS))
            before, after = float(steps[ia - 1]), float(steps[ia])
            ratio = after / max(before, 1e-12)
            o["arrival"] = {"frame": ia, "tip_steps_mm": [round(float(x) * 1000, 2) for x in steps[ia - 4:ia + 5]],
                            "step_before_mm": round(before * 1000, 2), "step_after_mm": round(after * 1000, 2),
                            "ratio": round(ratio, 3)}
            line += (f"; arrival at frame {ia} ({POINT_SWING_S} s): the tip's steps "
                     + ", ".join(f"{x * 1000:.2f}" for x in steps[ia - 4:ia + 5])
                     + f" mm, just after / just before {ratio:.2f} (at most {POINT_ARRIVAL_RATIO})")
            if ratio > POINT_ARRIVAL_RATIO:
                problem(f"clip point: the tip's step just after arriving ({after * 1000:.2f} mm) is {ratio:.2f} times "
                        f"the step just before ({before * 1000:.2f} mm): a hitch")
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
        if s["over_cap_max"] or s["in_front_max"]:
            problem(f"clip {clip}: the tail goes over the cap ({s['over_cap_max']} joints) or in front of the face "
                    f"({s['in_front_max']} vertices)")
        if s["stem_pairs_max"]:
            problem(f"clip {clip}: the tail crosses the stem more than {STEM_LIP_ALLOW * 1000:.0f} mm past its mouth "
                    f"({s['stem_pairs_max']} triangle pairs)")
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


def in_seam(tl, g):
    """Whether goal g lies in the side zone: within SIDE_ZONE_DEG of the seam's heading."""
    B, L, _ = side_frame(tl["d"])
    return abs(heading(g, B, L)[0]) > math.pi - math.radians(SIDE_ZONE_DEG)


def seam_goal(tl, pitch_deg, off_deg):
    """The goal at this pitch, off_deg round from the seam's heading toward Tassel's left (negative: right)."""
    B, L, U = side_frame(tl["d"])
    ps, ph = math.pi - math.radians(off_deg), math.radians(pitch_deg)
    return math.cos(ph) * (math.cos(ps) * B + math.sin(ps) * L) + math.sin(ph) * U


def sweep_goals(tl, n_dirs, ring_az):
    """The goals (and air directions) the sweep tries, each with the side the rules keep: (goal, side, set). 'sweep':
    n_dirs over the sphere, no side; 'zone': rings ZONE_RINGS round straight against rest_direction, each goal with
    no side (the default, +X), the side it lies toward and the far side (and at the middle every side); 'out': rings
    OUT_RINGS just outside it; 'seam': along the whole seam at SEAM_PITCH_DEG, on it and SEAM_OFF_DEG either side,
    each with both sides."""
    anti, u1, u2 = zone_frame(tl)
    _, L, _ = side_frame(tl["d"])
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
    for pd in SEAM_PITCH_DEG:
        for od in sorted({0.0} | {s * x for x in SEAM_OFF_DEG for s in (1, -1)}):
            g = seam_goal(tl, pd, od)
            out += [(g, L, "seam"), (g, -L, "seam")]
        for od in sorted({s * x for x in SEAM_AIR_OFF_DEG for s in (1, -1)}):
            g = seam_goal(tl, pd, od)
            out += [(g, L, "seam_air"), (g, -L, "seam_air")]
    return out


def sudden_changes(tl, n):
    """The sweeps' sudden changes of air for the swish on a following base (the lead's ruling 18), at each of
    SWISH_FOLLOW's speeds, as (kind, air before, air after) in body space: from the clips' air to each of n directions
    over the sphere and back, each of them to its opposite, and across the seam at each of SEAM_PITCH_DEG (from each
    of SWISH_FOLLOW's offsets off it on one side to as far on the other, both ways, and from on the seam, the side kept
    Tassel's left, to just outside the side zone on the right)."""
    out = []
    for sp in SWISH_FOLLOW[2]:
        clip = unit(STREAM_AIR) * sp
        for g in sphere_dirs(n):
            out += [("from the clips' air", clip, g * sp), ("back to the clips' air", g * sp, clip),
                    ("reversed", g * sp, -g * sp)]
        for off in SWISH_FOLLOW[3]:
            for pd in SEAM_PITCH_DEG:
                out += [("across the seam", seam_goal(tl, pd, off) * sp, seam_goal(tl, pd, -off) * sp),
                        ("across the seam", seam_goal(tl, pd, -off) * sp, seam_goal(tl, pd, off) * sp)]
        for pd in SEAM_PITCH_DEG:
            out.append(("across the seam", seam_goal(tl, pd, 0.0) * sp,
                        seam_goal(tl, pd, -SWISH_FOLLOW[3][0]) * sp))
    return out


def sweep_checks(rig, tl, tc, quick=False):
    """Every goal and every air direction the sweep tries (sweep_goals), through the point rule (plain; and at the
    overshoot's peak, carried on past the point's pose along the swing from the stream's pose at the arrival for each
    of SWEEP_AIRS), the swing to pointing (from the clips' air, at SWING_U), the stream rule over whole periods (the
    idle stream over 2 / wave_hz s, the happy wiggle's swish over its 0.8 s, 16 moments each), and in the side zone a
    change of side (every joint's local rotation slerped from the pose round one side to the pose round the other, at
    SIDE_BLEND_U, for pointing and for the stream at its first moment): tail vertices inside the body, tail and body
    triangles crossing, tail and stem triangles crossing past the stem's lip, tail joints over the cap, tail vertices
    in front of the face, the smallest triangle, and for plain pointing how far the tail's straight part is off the
    goal. Any crossing, any joint over the cap and any vertex in front of the face fails the build, the side zone and
    the swish included. And the swish on a following base (the lead's ruling 18): sudden changes of air
    (sudden_changes), flown as code runs the air rule (air_follow_pose) with the swish on top from each of
    SWISH_PHASES into it, the tail tested the same way in frames 1 to SWISH_FOLLOW[1] after each change."""
    n_dirs, ring_az, n_t = (120, 8, 8) if quick else (240, RING_AZ, 16)
    peak = overshoot_peak()
    goals = sweep_goals(tl, n_dirs, ring_az)
    t_stream = [2.0 / STREAM_HZ * i / n_t for i in range(n_t)]
    t_swish = [2.0 / SWISH[1] * i / n_t for i in range(n_t)]
    res = {}

    def pose(dirs=None, rots=None):
        for nm in JOINT_NAMES:
            rig.pose.bones[nm].rotation_mode = "QUATERNION"
            rig.pose.bones[nm].rotation_quaternion = Quaternion()
        pose_chain(rig, dirs, rots)

    # the stream's pose at the moment a swing to pointing arrives (it set off from the stream at 0 s), for each of
    # SWEEP_AIRS: the overshoot carries on past the point's pose along the swing from it
    airs_s = [chain_rotations(rig, tail_dirs_stream(tl, POINT_SWING_S, wind=a_)) for a_ in SWEEP_AIRS]
    t0 = time.time()
    n_seam = 0
    d0 = unit(tl["d"])
    turns = {"turn_deg": 0.0, "joint_deg": 0.0, "turn_plain_deg": 0.0, "joint_plain_deg": 0.0}
    reach = {"moved_m": 0.0, "outside_m": 0.0}
    for g, side, gset in goals:
        if gset == "seam_air":      # the air rule's own zone: the stream and the swish round the side it keeps
            zw = AIR_SIDE_HOLD[2]
            cases = [("stream", t, tail_dirs_stream(tl, t, wind=g, side=side, zone=zw), None, None) for t in t_stream]
            cases += [("swish", t, tail_dirs_stream(tl, t, amp=SWISH[0], freq=SWISH[1], wind=g, side=side, zone=zw),
                       None, None) for t in t_swish]
            ra, rb = (chain_rotations(rig, tail_dirs_stream(tl, 0.0, wind=g, side=s_, zone=zw))
                      for s_ in (side, -np.asarray(side)))
            cases += [("side change, streaming", u, None, slerp_rots(ra, rb, ease(u)), None) for u in SIDE_BLEND_U]
            where = "in the air rule's side zone"
        else:
            zone = in_seam(tl, g)
            n_seam += zone
            where = "in the side zone" if zone else "outside the side zone"
            pdirs = tail_dirs_path(tl, g, side)
            prots = chain_rotations(rig, pdirs)
            cases = [("point", 0.0, pdirs, None, None)]
            cases += [("point", peak, None, slerp_rots(sa, prots, 1.0 + peak), ai) for ai, sa in enumerate(airs_s)]
            cases += [("swing", u, None, slerp_rots(airs_s[0], prots, arrive(u)), 0) for u in SWING_U]
            cases += [("stream", t, tail_dirs_stream(tl, t, wind=g, side=side), None, None) for t in t_stream]
            cases += [("swish", t, tail_dirs_stream(tl, t, amp=SWISH[0], freq=SWISH[1], wind=g, side=side), None,
                       None) for t in t_swish]
        if gset != "seam_air" and zone and side is not None:
            for rule, fn in (("side change, pointing", lambda s_: tail_dirs_path(tl, g, s_)),
                             ("side change, streaming", lambda s_: tail_dirs_stream(tl, 0.0, wind=g, side=s_))):
                ra, rb = chain_rotations(rig, fn(side)), chain_rotations(rig, fn(-np.asarray(side)))
                cases += [(rule, u, None, slerp_rots(ra, rb, ease(u)), None) for u in SIDE_BLEND_U]
        for rule, tv, dirs, rots, air_i in cases:
            pose(dirs, rots)
            m = tc.measure()
            if m["moved"] > reach["moved_m"]:
                B_, L_, _ = side_frame(tl["d"])
                hd = heading(g, B_, L_)
                reach.update({"moved_m": round(m["moved"], 4), "rule": rule, "tv": round(float(tv), 3),
                              "goal": (np.round(to_gltf(g), 3) + 0.0).tolist(),
                              "air": None if air_i is None else
                              (np.round(to_gltf(unit(SWEEP_AIRS[air_i])), 3) + 0.0).tolist()})
            reach["outside_m"] = round(max(reach["outside_m"], m["outside"]), 4)
            key = f"{rule} {where}" if not rule.startswith("side change") else rule
            r = res.setdefault(key, {"poses": 0, "poses_hit": 0, "inside_max": 0, "pairs_max": 0, "parts": set(),
                                     "tri_min": 1.0, "worst": None, "tip_err_max_deg": 0.0, "over_cap": 0,
                                     "in_front": 0, "stem_pairs_max": 0, "stem_lip_pairs_max": 0})
            r["poses"] += 1
            r["stem_lip_pairs_max"] = max(r["stem_lip_pairs_max"], m["stem_lip_pairs"])
            hit = m["inside"] or m["pairs"] or m["stem_pairs"]
            if hit:
                r["poses_hit"] += 1
                r["parts"] |= m["parts"]
                if (m["pairs"] + m["stem_pairs"], m["inside"]) > (r["pairs_max"] + r["stem_pairs_max"],
                                                                   r["inside_max"]):
                    B_, L_, _ = side_frame(tl["d"])
                    hd = heading(g, B_, L_)
                    r["worst"] = {"goal": np.round(to_gltf(g), 4).tolist(),
                                  "heading_deg": [round(math.degrees(hd[0]), 1), round(math.degrees(hd[1]), 1)],
                                  "side": None if side is None else np.round(to_gltf(side), 3).tolist(),
                                  ("overshoot" if rule == "point" else "u" if rule.startswith(("side", "swing"))
                                   else "t_s"): round(float(tv), 3),
                                  "air": None if air_i is None else np.round(to_gltf(unit(SWEEP_AIRS[air_i])),
                                                                             3).tolist(),
                                  "inside": m["inside"], "pairs": m["pairs"], "stem_pairs": m["stem_pairs"]}
                r["inside_max"] = max(r["inside_max"], m["inside"])
                r["pairs_max"] = max(r["pairs_max"], m["pairs"])
                r["stem_pairs_max"] = max(r["stem_pairs_max"], m["stem_pairs"])
            r["over_cap"] += m["over_cap"] > 0
            r["in_front"] += m["in_front"] > 0
            if m["tri"] < r["tri_min"]:
                ti_ = m["tri_at"]
                B_, L_, _ = side_frame(tl["d"])
                hd = heading(g, B_, L_)
                r["tri_worst"] = {"rule": rule, "heading_deg": [round(math.degrees(hd[0]), 1),
                                                                round(math.degrees(hd[1]), 1)],
                                  "side": None if side is None else np.round(to_gltf(side), 3).tolist(),
                                  "tv": round(float(tv), 3), "air": air_i,
                                  "tri_s_m": round(float(tc.tri_s[ti_]), 4),
                                  "tri_at_rest_mm": np.round(tc.P0[tc.tris[ti_]].mean(0) * 1000, 1).tolist(),
                                  "tri": round(float(m["tri"]), 4)}
            r["tri_min"] = min(r["tri_min"], m["tri"])
            if rule == "point":     # how far pointing turns the tail: its whole bend (base_bend_deg: from
                jd = tc.joint_dirs()  # rest_direction joint by joint to the tip, past 180 deg), and its largest joint
                tn = base_bend_deg(jd, d0)
                jn = max(ang_deg(a_, b_) for a_, b_ in zip([d0] + jd[:-1], jd))
                turns["turn_deg"] = max(turns["turn_deg"], tn)
                turns["joint_deg"] = max(turns["joint_deg"], jn)
                if tv == 0.0:
                    turns["turn_plain_deg"] = max(turns["turn_plain_deg"], tn)
                    turns["joint_plain_deg"] = max(turns["joint_plain_deg"], jn)
            if rule == "point" and tv == 0.0:
                r["tip_err_max_deg"] = max(r["tip_err_max_deg"], ang_deg(tc.tip_dir(), g))
    # the swish on a following base: each sudden change flown from the steady stream in the air before it, the tail
    # tested in frames 1 to SWISH_FOLLOW[1] after it
    dt = 1.0 / FPS
    changes = sudden_changes(tl, SWISH_FOLLOW[0][1 if quick else 0])
    key = "swish on a following base, sudden changes"
    r = res.setdefault(key, {"poses": 0, "poses_hit": 0, "inside_max": 0, "pairs_max": 0, "parts": set(),
                             "tri_min": 1.0, "worst": None, "tip_err_max_deg": 0.0, "over_cap": 0, "in_front": 0,
                             "stem_pairs_max": 0, "stem_lip_pairs_max": 0, "joint_deg_max": 0.0, "tri_worst": None})
    sw_rec = r
    kinds = {}
    phases = SWISH_PHASES[:1] if quick else SWISH_PHASES
    for kind, air0, air1 in changes:
        kinds[kind] = kinds.get(kind, 0) + 1
        for ph0 in phases:
            st_ = {}
            air_follow_pose(rig, tl, tc, st_, air0, ph0, dt, swish=True)
            for f in range(1, SWISH_FOLLOW[1] + 1):
                pose(rots=air_follow_pose(rig, tl, tc, st_, air1, ph0 + f * dt, dt, swish=True))
                m = tc.measure()
                if m["moved"] > reach["moved_m"]:
                    reach.update({"moved_m": round(m["moved"], 4), "rule": "swish on a following base, " + kind,
                                  "tv": round(ph0 + f * dt, 3), "goal": None,
                                  "air": (np.round(to_gltf(air1), 3) + 0.0).tolist()})
                reach["outside_m"] = round(max(reach["outside_m"], m["outside"]), 4)
                jd = tc.joint_dirs()
                r["joint_deg_max"] = max(r["joint_deg_max"],
                                         max(ang_deg(a_, b_) for a_, b_ in zip([d0] + jd[:-1], jd)))
                r["poses"] += 1
                r["stem_lip_pairs_max"] = max(r["stem_lip_pairs_max"], m["stem_lip_pairs"])
                if m["inside"] or m["pairs"] or m["stem_pairs"]:
                    r["poses_hit"] += 1
                    r["parts"] |= m["parts"]
                    if (m["pairs"] + m["stem_pairs"], m["inside"]) > (r["pairs_max"] + r["stem_pairs_max"],
                                                                       r["inside_max"]):
                        r["worst"] = {"change": kind, "air_before": np.round(to_gltf(air0), 3).tolist(),
                                      "air_after": np.round(to_gltf(air1), 3).tolist(), "swish_from_s": ph0,
                                      "frame": f, "inside": m["inside"], "pairs": m["pairs"],
                                      "stem_pairs": m["stem_pairs"]}
                    r["inside_max"] = max(r["inside_max"], m["inside"])
                    r["pairs_max"] = max(r["pairs_max"], m["pairs"])
                    r["stem_pairs_max"] = max(r["stem_pairs_max"], m["stem_pairs"])
                r["over_cap"] += m["over_cap"] > 0
                r["in_front"] += m["in_front"] > 0
                if m["tri"] < r["tri_min"]:
                    r["tri_min"] = m["tri"]
                    r["tri_worst"] = {"change": kind, "air_before": np.round(to_gltf(air0), 3).tolist(),
                                      "air_after": np.round(to_gltf(air1), 3).tolist(), "swish_from_s": ph0,
                                      "frame": f, "tri": round(float(m["tri"]), 4)}
    for nm in JOINT_NAMES:
        rig.pose.bones[nm].rotation_quaternion = Quaternion()
    log(f"sweep: {len(goals)} goals and air directions ({n_dirs} over the sphere; rings {', '.join(str(x) for x in ZONE_RINGS)} "
        f"deg from straight against rest_direction with the default side, the side toward the goal and the far side, "
        f"and {', '.join(str(x) for x in OUT_RINGS)} deg, {ring_az} round each ring; along the seam at pitches "
        f"{', '.join(str(x) for x in SEAM_PITCH_DEG)} deg, on it and {SEAM_OFF_DEG[1]} deg either side, both sides; "
        f"{n_seam} of them in the side zone; and {sum(1 for _g, _s, gs in goals if gs == 'seam_air')} airs for the "
        f"air rule's own zone, {', '.join(f'{x:g}' for x in SEAM_AIR_OFF_DEG)} deg off the seam either side at "
        f"those pitches, both sides), each but those airs through the point rule (plain, and at the overshoot's peak, "
        f"{peak:.4f}, past the swing from the stream in each of {len(SWEEP_AIRS)} airs), the swing to pointing at "
        f"{', '.join(str(x) for x in SWING_U)}, and the stream and the swish over a whole period ({n_t} moments of "
        f"{2.0 / STREAM_HZ:.1f} s and of {2.0 / SWISH[1]:.1f} s), and in the zone a change of side at "
        f"{', '.join(str(x) for x in SIDE_BLEND_U)} of the blend; those airs through the stream and the swish round "
        f"the side the air rule keeps, over the same periods, and its change of side at "
        f"{', '.join(str(x) for x in SIDE_BLEND_U)} of the blend; and the swish on a following base through "
        f"{len(changes)} sudden changes of air at {' and '.join(f'{x:g}' for x in SWISH_FOLLOW[2])} m/s ("
        + ", ".join(f"{v} {k}" for k, v in kinds.items())
        + f"), from {', '.join(f'{x:g}' for x in phases)} s into it, frames 1 to {SWISH_FOLLOW[1]} after each (at most "
        f"{sw_rec['joint_deg_max']:.1f} deg a joint; its smallest triangle {sw_rec['tri_worst']}): "
        f"{time.time() - t0:.0f} s")
    for key, r in sorted(res.items()):
        r["parts"] = sorted(r["parts"])
        r["tri_min"] = round(r["tri_min"], 4)
        r["tip_err_max_deg"] = round(r["tip_err_max_deg"], 4)
        log(f"sweep {key}: {r['poses']} poses, the tail goes into the body in {r['poses_hit']} (at most "
            f"{r['inside_max']} vertices inside, {r['pairs_max']} crossing triangle pairs, {r['stem_pairs_max']} "
            f"crossing the stem past its lip; parts {r['parts']}; worst {r['worst']}), over the cap in "
            f"{r['over_cap']}, in front of the face in {r['in_front']}, smallest triangle {r['tri_min'] * 100:.1f}%"
            + (f" ({r['tri_worst']})" if r.get("tri_worst") else "")
            + (f", tip at most {r['tip_err_max_deg']:.3f} deg off the goal" if key.startswith("point") else ""))
        if r["poses_hit"]:
            problem(f"sweep {key}: the tail goes into the body in {r['poses_hit']} of {r['poses']} poses")
        if r["over_cap"] or r["in_front"]:
            problem(f"sweep {key}: the tail goes over the cap in {r['over_cap']} and in front of the face in "
                    f"{r['in_front']} of {r['poses']} poses")
        if r["tri_min"] < TAIL_TRI_MIN:
            problem(f"sweep {key}: a tail triangle shrinks to {r['tri_min'] * 100:.1f}% of its rest area")
        if key.startswith("point") and r["tip_err_max_deg"] > 0.5:
            problem(f"sweep {key}: the tail points up to {r['tip_err_max_deg']:.2f} deg off its goal")
    res["turns"] = {k: round(v, 1) for k, v in turns.items()}
    reach["rest_sphere_m"] = round(tc.R0, 4)
    res["reach"] = reach
    log(f"sweep: the yarn moves up to {reach['moved_m']:.3f} m from where it was exported ({reach['rule']}, "
        f"{reach['tv']}, goal {reach['goal']}, air {reach['air']}) and reaches up to {reach['outside_m']:.3f} m outside "
        f"its rest bounding sphere ({reach['rest_sphere_m']:.3f} m across from its middle)")
    log(f"sweep: pointing bends the tail up to {turns['turn_plain_deg']:.1f} deg in all (from rest_direction joint by "
        f"joint to the tip), at most {turns['joint_plain_deg']:.1f} deg a joint; with the overshoot up to "
        f"{turns['turn_deg']:.1f} deg, at most {turns['joint_deg']:.1f} deg a joint")
    res["settings"] = {"directions": n_dirs, "zone_rings_deg": list(ZONE_RINGS), "out_rings_deg": list(OUT_RINGS),
                       "round_each_ring": ring_az, "seam_pitch_deg": list(SEAM_PITCH_DEG),
                       "seam_off_deg": list(SEAM_OFF_DEG), "side_blend_u": list(SIDE_BLEND_U),
                       "moments_per_period": n_t, "stream_period_s": 2.0 / STREAM_HZ, "swish_period_s": 2.0 / SWISH[1],
                       "swish_follow": {"changes": len(changes), "kinds": kinds, "air_mps": list(SWISH_FOLLOW[2]),
                                        "frames": SWISH_FOLLOW[1], "swish_from_s": list(phases),
                                        "directions": SWISH_FOLLOW[0][1 if quick else 0],
                                        "seam_off_deg": list(SWISH_FOLLOW[3]),
                                        "joint_deg_max": round(sw_rec["joint_deg_max"], 1),
                                        "tri_worst": sw_rec["tri_worst"]},
                       "overshoot_airs": [to_gltf(unit(a_)) for a_ in SWEEP_AIRS], "swing_u": list(SWING_U),
                       "overshoot_peak": round(peak, 4), "quick": quick, "goals": len(goals), "in_zone": n_seam}
    return res


# The lead's ruling 17, as the kit checks the held point from the play cameras: the end shows beyond the head's
# outline and points the goal's way on screen. Cameras (name: (aim point, az, up (deg), distance (m), vertical field
# of view (deg) or None for orthographic)), az 0 in front, 90 Tassel's left, 180 behind, aimed at the head's middle
# or 8 cm behind it as the critics aim them. The first ten are the critics' play cameras; the four after them are the
# third-person ones mirrored onto Tassel's right (the critics' M9), so a goal on either side is seen from its own side
HELD_CAMS = {"third-person 150": ((0.0, 0.08, 0.0), 150.0, 25.0, 4.0, 60.0),
             "third-person 160": ((0.0, 0.08, 0.0), 160.0, 25.0, 4.0, 60.0),
             "third-person 180": ((0.0, 0.08, 0.0), 180.0, 25.0, 4.0, 60.0),
             "third-person 150 high": ((0.0, 0.08, 0.0), 150.0, 40.0, 4.0, 60.0),
             "third-person 160 high": ((0.0, 0.08, 0.0), 160.0, 40.0, 4.0, 60.0),
             "third-person 180 high": ((0.0, 0.08, 0.0), 180.0, 40.0, 4.0, 60.0),
             "behind-right 2.5 m": ((0.0, 0.08, 0.0), -150.0, 10.0, 2.5, 60.0),
             "front 2 m": ((0.0, 0.0, 0.0), 0.0, 10.0, 2.0, 60.0),
             "above 2 m": ((0.0, 0.08, 0.0), 170.0, 50.0, 2.0, 60.0),
             "straight above": ((0.0, 0.0, 0.0), 180.0, 89.0, 3.0, None),
             "third-person -150": ((0.0, 0.08, 0.0), -150.0, 25.0, 4.0, 60.0),
             "third-person -160": ((0.0, 0.08, 0.0), -160.0, 25.0, 4.0, 60.0),
             "third-person -150 high": ((0.0, 0.08, 0.0), -150.0, 40.0, 4.0, 60.0),
             "third-person -160 high": ((0.0, 0.08, 0.0), -160.0, 40.0, 4.0, 60.0)}
HELD_PLAY_CAMS = tuple(HELD_CAMS)[:10]     # the critics' ten, for the options below
HELD_LEVEL_NAMES = {0: "ahead", 45: "ahead-left", 90: "Tassel's left", 135: "behind-left", 180: "behind",
                    225: "behind-right", 270: "Tassel's right", 315: "ahead-right"}
HELD_SPHERE = (45, (30, 60))   # the goals (the critics' M9): every this (deg) round, level and this far up and down
                            # (deg), and straight up and down


def held_goals():
    """The held point's goals over the sphere (HELD_SPHERE): {name: direction in body space (x Tassel's left,
    -y ahead, z up)}, the level ones first under the names the critics use."""
    g = {}
    for el in (0,) + tuple(e for x in HELD_SPHERE[1] for e in (x, -x)):
        for az in range(0, 360, HELD_SPHERE[0]):
            a, e = math.radians(az), math.radians(el)
            v = (round(math.cos(e) * math.sin(a), 4), round(-math.cos(e) * math.cos(a), 4), round(math.sin(e), 4))
            nm = HELD_LEVEL_NAMES.get(az, f"{az} deg round")
            g[nm if el == 0 else f"{nm}, {abs(el)} deg {'up' if el > 0 else 'down'}"] = v
    g["straight up"] = (0.0, 0.0, 1.0)
    g["straight down"] = (0.0, 0.0, -1.0)
    return g


HELD_GOALS = held_goals()
HELD_END = 0.27             # the end tuft: the tail's vertices from this far along (m, at rest)
HELD_DIR_DEG = 20.0         # the lead's ruling 17: in every judged view the end's on-screen direction within this of
                            # the goal's way on screen (from the head's middle toward the goal). The end's direction
                            # is the way the end section shows on screen: from the middle of its first 2 cm (the
                            # tail's vertices from the end of tail.POINT_BEND_JOINTS) to the middle of the tail's
                            # last 2 cm, each projected as the camera sees it
HELD_ERR_DEG = 50.0         # judged views: and the way from the head's middle to the end tuft's middle on screen
                            # within this of the goal's way, so the end lies on the goal's side of the head. This is
                            # where the end lies, not the way it points (HELD_DIR_DEG): a goal to one side reads 22 to
                            # 48 deg off by it from the play cameras, since the tail leaves the head 6 cm behind its
                            # middle and bends over tail.01 to tail.15, so its end lies behind and to the side; the
                            # critic found 7 to 43 deg for a goal to the left by it and called that reading. The goal
                            # ahead reads 54 to 163 deg off. At 20 deg by this measure every goal to the side fails
                            # from most play cameras, so it stays at 50 as a guard
HELD_AXIS_DEG = 30.0        # ... from every camera the goal is not within this of the view's axis from (toward or
                            # away from the camera); there the tail comes at the camera or runs straight away from it,
                            # so its far end is judged only by HELD_FAR's second and third
HELD_READ = (0.85, 45.0)    # ... and the end section reads: its length on screen (the end of tail.POINT_BEND_JOINTS
                            # to the tip) at least the first times the plume's thickness across it, or the tail's
                            # farthest point on screen from the stem's mouth within the second (deg) of the goal's way
HELD_FAR_SHARE = 0.01       # the farthest point: the middle of the farthest this share of the tail's points on screen
                            # (its vertices and the middles of its triangles and edges), so one lifted strand or arcing
                            # lock (ruling 15's) can't set where the plume reaches; one point alone gave 45.2 deg for
                            # behind-left from the third-person camera at 160 deg, the 1% gives 41.2
HELD_FAR = (45.0, 60.0, 90.0)   # (mfar, the angle that farthest point makes: judged views at most the first as above;
                            # views near the axis read within the second; beyond the third the plume points away from
                            # the goal's side of the head and fails the build; between them the view is unreadable
                            # (the tail comes at the camera, its girth setting the farthest point to a side: the
                            # rounder, fuller end of ruling 14 makes that so) and is logged with the pending views,
                            # since how the camera frames a point along its axis is the lead's decision too (the
                            # options' c))
HELD_CURL = 90.0            # ... and the end section never curls back: on screen it points more than this (deg)
                            # away from the head's middle
HELD_IOU = 0.5              # neighbouring goals (HELD_PAIRS) give different silhouettes from every camera: the tail's
                            # masks overlap (intersection over union) less than this
HELD_MASK = 160             # the masks' grid (cells across the tail's extent over the paired goals, per camera)
HELD_PENDING = 50.0         # goals within this of straight ahead (deg) are measured and logged as pending, not failed:
                            # no share of the bend within ruling 5 makes a goal in front of Tassel read from behind it
                            # (a 0.3 m tail turning 180 deg round a 0.11 m head ends beside the bead), so how Tassel
                            # points at a goal in front of it is pending the lead's decision (the README's "Left for
                            # the lead", with the options held_options measures) ...
HELD_PENDING_OFF = 1.0      # ... and so are the goals more than this (deg) off the horizon, above or below it (the
                            # critics' M9: seen from the cameras behind and above, a tail rising toward a raised goal
                            # comes toward them and lies low on screen, and one reaching down toward a goal below and
                            # ahead hangs under the head seen from above), pending the same decision; the level goals
                            # more than HELD_PENDING off ahead fail the build on any miss
HELD_PAIRS = (("ahead", "ahead-left"), ("ahead", "ahead-right"), ("ahead-left", "Tassel's left"),
              ("ahead-right", "Tassel's right"), ("ahead", "Tassel's left"), ("ahead", "Tassel's right"),
              ("Tassel's left", "behind"), ("Tassel's right", "behind"))
HELD_PENDING_SEEN = []      # what held_point_views logged as pending (main prints it beside the problems)


def held_frame(cam, off=None):
    """A held camera's frame (centre, forward, right, up, vertical field of view or None) in body space; off: where
    Tassel has moved to (body space, m) with the camera left where it was, so the frame is taken relative to Tassel."""
    tg, az, el, dist, fov = cam
    a, e = math.radians(az), math.radians(el)
    back = np.array((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
    C, f = np.asarray(tg, float) + back * dist, -back
    if off is not None:
        C = C - np.asarray(off, float)
    r = np.cross(f, UP)
    r = unit(r) if np.linalg.norm(r) > 1e-6 else np.array((1.0, 0.0, 0.0))
    return C, f, r, np.cross(r, f), fov


def held_proj(fr, p):
    """Points as the frame's camera projects them (screen x, y; and their depth)."""
    C, f, r, u, fov = fr
    q = np.atleast_2d(p) - C
    z = q @ f
    w = z if fov is not None else np.ones_like(z)
    return np.c_[(q @ r) / w, (q @ u) / w], z


def held_ang(a_, b_):
    """The angle (deg) between two screen directions."""
    a_, b_ = unit(a_), unit(b_)
    return abs(math.degrees(math.atan2(a_[0] * b_[1] - a_[1] * b_[0], float(a_ @ b_))))


def held_ctx(tl, s_of, head_pts):
    """What every held measure needs: the end tuft's, the end section's and its two ends' vertices, the head's points
    and middle, the stem's mouth and the way ahead."""
    s_of = np.asarray(s_of, float)
    s_sec = float(np.interp(POINT_BEND_JOINTS, range(TAIL_JOINTS + 1), np.linspace(0.0, TAIL_LENGTH, TAIL_JOINTS + 1)))
    head_pts = np.asarray(head_pts, float)
    return {"end": s_of >= HELD_END, "sec": s_of >= s_sec, "sec_a": (s_of >= s_sec) & (s_of < s_sec + 0.02),
            "sec_b": s_of >= TAIL_LENGTH - 0.02, "head": head_pts, "hc": 0.5 * (head_pts.min(0) + head_pts.max(0)),
            "M0": np.asarray(tl["M0"], float), "fwd": unit(-(unit(tl["d"]) - UP * float(unit(tl["d"]) @ UP)))}


def held_pose(rig, tl, tc, g, dirs=None):
    """The tail posed (the point rule's held pose toward g, or the given joint directions): its vertices, its joints'
    points and points over every triangle (for the far point and the masks)."""
    pose_chain(rig, tail_dirs_path(tl, g) if dirs is None else dirs)
    mats = tc.pose_mats()
    P = tc.positions(mats)
    jp = tc.joint_points(mats)
    T = tc.tris
    S = np.vstack([P, P[T].mean(1), 0.5 * (P[T[:, 0]] + P[T[:, 1]]), 0.5 * (P[T[:, 1]] + P[T[:, 2]]),
                   0.5 * (P[T[:, 2]] + P[T[:, 0]])])
    return P, jp, S


def held_row(fr, g, P, jp, S, cx):
    """One held view, the way a child reads it (held_point_views' measures): returns the row and whether it reads."""
    end, sec, sec_a, sec_b, hc, M0 = cx["end"], cx["sec"], cx["sec_a"], cx["sec_b"], cx["hc"], cx["M0"]
    along = P @ g
    tip = P[along >= np.percentile(along, 98)].mean(0)
    axis = math.degrees(math.acos(float(np.clip(g @ fr[1], -1, 1))))
    near_axis = axis < HELD_AXIS_DEG or axis > 180.0 - HELD_AXIS_DEG
    (pe, ph, pg, pm, j15, jt, pa, pb), _ = held_proj(fr, np.array([P[end].mean(0), hc, hc + 0.3 * g, M0,
                                                                   jp[POINT_BEND_JOINTS], jp[-1], P[sec_a].mean(0),
                                                                   P[sec_b].mean(0)]))
    dg = pg - ph
    dir_err = held_ang(pb - pa, dg)                                 # the end's own direction, on screen
    err = held_ang(pe - ph, dg)                                     # head's middle to the end tuft, on screen
    q = held_proj(fr, S)[0]
    dq = np.linalg.norm(q - pm, axis=1)
    far = q[dq >= np.quantile(dq, 1.0 - HELD_FAR_SHARE)].mean(0)
    mfar = held_ang(far - pm, dg)
    dsec = jt - j15
    L_ = float(np.linalg.norm(dsec))
    qs = held_proj(fr, P[sec])[0]
    nrm_ = np.array((-dsec[1], dsec[0])) / max(L_, 1e-12)
    th_ = float((qs @ nrm_).max() - (qs @ nrm_).min()) if len(qs) else 1e-9
    et = L_ / max(th_, 1e-12)
    curl = held_ang(dsec, ph - j15) if L_ > 1e-12 else 180.0
    hp, hz = held_proj(fr, cx["head"])
    hcp, _ = held_proj(fr, hc)
    R = float(np.linalg.norm(hp - hcp, axis=1).max())
    tp, tz = held_proj(fr, tip)
    out = float(np.linalg.norm(tp[0] - hcp[0])) / R
    front = bool(tz[0] < float(hz.min()))
    reads = et >= HELD_READ[0] or mfar <= HELD_READ[1]
    ok = (dir_err <= HELD_DIR_DEG and err <= HELD_ERR_DEG and reads and curl > HELD_CURL
          and (out > 1.0 or front)) if not near_axis else mfar <= HELD_FAR[1]
    wrong = near_axis and mfar > HELD_FAR[2]
    return {"end_dir_err_deg": round(dir_err, 1), "tuft_err_deg": round(err, 1), "e_over_t": round(et, 2),
            "mfar_deg": round(mfar, 1), "curl_deg": round(curl, 1), "goal_off_axis_deg": round(axis, 1),
            "judged": not near_axis, "tip_out_of_head": round(out, 2), "tip_in_front": front, "reads": bool(ok),
            "wrong_way": bool(wrong)}


def held_point_views(rig, tl, tc, s_of, head_pts):
    """The held point (the point rule's pose, tail_dirs_path) toward each of HELD_GOALS (a sphere of goals), seen from
    each of HELD_CAMS (as a perspective or orthographic camera projects it), measured the way a child reads it, so the
    check can fail: the end's own direction on screen against the goal's way (HELD_DIR_DEG, the lead's ruling 17), the
    way from the head's middle to the end tuft's middle (HELD_END) on screen against the goal's way (HELD_ERR_DEG),
    the end section's length on screen over the plume's thickness across it (e/t) and mfar, the angle between the
    goal's way and the line from the stem's mouth to the tail's farthest reach on screen (HELD_READ, HELD_FAR_SHARE),
    whether the end section curls back toward the head (HELD_CURL), whether the tip shows beyond the head's outline,
    and for views where the goal lies within HELD_AXIS_DEG of the view's axis, the farthest reach alone (HELD_FAR:
    reads, unreadable, or pointing away from the goal's side, which fails). And the tail's silhouettes for
    neighbouring goals (HELD_PAIRS, masks on a HELD_MASK grid) overlap less than HELD_IOU from every camera. Goals
    within HELD_PENDING of straight ahead and goals off the horizon (HELD_PENDING_OFF) are measured and logged as
    pending the lead's decision, not failed, and so are the unreadable views near a camera's axis; every other miss
    fails the build. Returns the numbers."""
    cx = held_ctx(tl, s_of, head_pts)
    fwd = cx["fwd"]
    paired = {a for p in HELD_PAIRS for a in p}
    res, fails, pend, unread = {}, [], [], []
    shown = {}
    for gname, g in HELD_GOALS.items():
        g = unit(np.asarray(g, float))
        P, jp, S = held_pose(rig, tl, tc, g)
        if gname in paired:
            shown[gname] = S
        ahead = math.degrees(math.acos(float(np.clip(g @ fwd, -1, 1))))
        up_ = math.degrees(math.asin(float(np.clip(g @ UP, -1, 1))))
        why = ("within %.0f deg of ahead" % HELD_PENDING if ahead < HELD_PENDING else
               "off the horizon" if abs(up_) > HELD_PENDING_OFF else None)
        row = {}
        for cname, cam in HELD_CAMS.items():
            r_ = held_row(held_frame(cam), g, P, jp, S, cx)
            row[cname] = r_
            if not r_["reads"]:
                msg = (f"{gname} from {cname}: the end pointing {r_['end_dir_err_deg']:.1f} deg off the goal's way "
                       f"on screen and lying {r_['tuft_err_deg']:.1f} deg off it, e/t {r_['e_over_t']:.2f}, mfar "
                       f"{r_['mfar_deg']:.1f} deg, curl {r_['curl_deg']:.1f} deg, tip at {r_['tip_out_of_head']:.2f} "
                       f"of the head's outline" + (" (in front)" if r_["tip_in_front"] else "")
                       + ("" if r_["judged"] else " (near the view's axis: pointing away from the goal's side)"
                          if r_["wrong_way"] else " (near the view's axis: unreadable)"))
                if why:
                    pend.append(msg)
                elif r_["judged"] or r_["wrong_way"]:
                    fails.append(msg)
                else:
                    unread.append(msg)
        res[gname] = {"pending": why is not None, "pending_why": why, "ahead_deg": round(ahead, 1),
                      "up_deg": round(up_, 1), "views": row,
                      "reads_in": sum(1 for v in row.values() if v["reads"])}
    pose_chain(rig, [tl["d"]] * TAIL_JOINTS)
    masks = {}
    for cname, cam in HELD_CAMS.items():
        fr = held_frame(cam)
        pts = {gn: held_proj(fr, v)[0] for gn, v in shown.items()}
        allp = np.vstack(list(pts.values()))
        lo, hi = allp.min(0), allp.max(0)
        span = float(max(hi - lo)) * 1.02 + 1e-9
        for gn, q in pts.items():
            ij = np.clip(((q - lo) / span * HELD_MASK).astype(int), 0, HELD_MASK - 1)
            m = np.zeros((HELD_MASK, HELD_MASK), bool)
            m[ij[:, 1], ij[:, 0]] = True
            m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
            masks[(cname, gn)] = m
    ious, iou_held = {}, []
    for a_, b_ in HELD_PAIRS:
        for cname in HELD_CAMS:
            ma, mb = masks[(cname, a_)], masks[(cname, b_)]
            iou = float((ma & mb).sum()) / max(float((ma | mb).sum()), 1.0)
            ious[f"{a_} ~ {b_} from {cname}"] = round(iou, 2)
            held_pair = not (res[a_]["pending"] or res[b_]["pending"])
            if held_pair:
                iou_held.append(round(iou, 2))
            if iou >= HELD_IOU:
                msg = f"{a_} and {b_} from {cname}: the silhouettes overlap {iou:.2f}"
                (fails if held_pair else pend).append(msg)
    judged = [v for gv in res.values() if not gv["pending"] for v in gv["views"].values() if v["judged"]]
    judged_p = [v for gv in res.values() if gv["pending"] for v in gv["views"].values() if v["judged"]]
    worst = max(v["tuft_err_deg"] for v in judged)
    worst_dir = max(v["end_dir_err_deg"] for v in judged)
    worst_dir_p = max(v["end_dir_err_deg"] for v in judged_p) if judged_p else 0.0
    n_pg = sum(1 for gv in res.values() if gv["pending"])
    reads_all = [gn for gn, gv in res.items() if not gv["pending"]]
    log(f"held point from the play cameras ({len(HELD_GOALS)} goals over the sphere x {len(HELD_CAMS)} cameras): for "
        f"the {len(reads_all)} goals judged (level, more than {HELD_PENDING:.0f} deg off straight ahead), "
        f"{len(judged)} views judged, the end pointing at most "
        f"{worst_dir:.1f} deg off the goal's way on screen (at most {HELD_DIR_DEG:.0f}; {worst_dir_p:.1f} for the "
        f"pending goals), the end tuft lying at most {worst:.1f} "
        f"deg off the goal's way on screen (at most {HELD_ERR_DEG:.0f}), e/t at least "
        f"{min(v['e_over_t'] for v in judged):.2f} or mfar at most {max(v['mfar_deg'] for v in judged):.1f} deg, "
        f"neighbouring goals' silhouettes overlapping at most {max(iou_held) if iou_held else 0.0:.2f}; "
        f"{len(unread)} view(s) of them near the axis unreadable (pending the lead's decision): "
        + ("; ".join(unread) if unread else "none") + f"; the {n_pg} goals within {HELD_PENDING:.0f} deg of straight "
        f"ahead or off the horizon (pending the lead's decision) miss in {len(pend)} view(s) or pair(s): "
        + "; ".join(pend[:40]) + (f"; and {len(pend) - 40} more" if len(pend) > 40 else ""))
    log("held point, goal by goal (the views it reads in, of %d; pending marked): " % len(HELD_CAMS)
        + "; ".join(f"{gn} {gv['reads_in']}" + (" (pending)" if gv["pending"] else "") for gn, gv in res.items()))
    HELD_PENDING_SEEN.clear()
    HELD_PENDING_SEEN.extend(unread + pend)
    for f_ in fails:
        problem(f"held point: {f_}")
    return {"goals": res, "iou": ious, "worst_tuft_err_deg": worst, "judged": len(judged), "pending": pend,
            "worst_end_dir_err_deg": worst_dir, "worst_end_dir_err_pending_deg": worst_dir_p,
            "unreadable": unread, "iou_max_held": max(iou_held) if iou_held else 0.0,
            "goals_judged": reads_all, "goals_pending": [gn for gn, gv in res.items() if gv["pending"]],
            "rule": {"end_from_m": HELD_END, "end_dir_max_deg": HELD_DIR_DEG, "err_max_deg": HELD_ERR_DEG,
                     "axis_deg": HELD_AXIS_DEG,
                     "read": list(HELD_READ), "far": list(HELD_FAR), "curl_deg": HELD_CURL, "iou_max": HELD_IOU,
                     "pending_within_deg": HELD_PENDING, "pending_off_horizon_deg": HELD_PENDING_OFF}}


# The critics' M8 and LOOK-HELD-AHEAD: how Tassel points at a goal in front of it is the lead's decision. Each option
# they set out is measured here by the held measures from the critics' ten play cameras (HELD_PLAY_CAMS), so the lead
# can judge them by numbers; none is adopted.
HELD_OPT_GOAL = 2.5         # the goal straight ahead, this far (m) in front of the head's middle
HELD_OPT_MOVES = (("0.8 m to its left", (0.8, 0.0, 0.0)), ("0.8 m to its right", (-0.8, 0.0, 0.0)),
                  ("rising 0.8 m", (0.0, 0.0, 0.8)), ("0.6 m left and 0.6 m up", (0.6, 0.0, 0.6)),
                  ("1.5 m to its left", (1.5, 0.0, 0.0)))   # (a) where Tassel moves to before pointing (body space,
                            # m), the cameras left where they were
HELD_OPT_CAMS = (90.0, 105.0, 120.0, 135.0, -90.0, -105.0, -120.0, -135.0)   # (c) the camera reframed for the point:
                            # the third-person camera (4 m, 25 deg up, aimed as before) swung round to these (az, deg)
HELD_OPT_DART = (0.25, 70.0)   # (b) the dart toward the goal (m) and the eyes seen from a camera within the second
                            # (deg) of the way they look


def held_options(rig, tl, tc, s_of, head_pts):
    """The options for the goal ahead (the critics' M8), each measured from the critics' ten play cameras:
    (a) Tassel moves aside or rises before pointing (HELD_OPT_MOVES) with the cameras left in place: the held point
    toward the goal from there, by held_row; (b) the gaze carries the point: the eyes turn to the goal and Tassel darts
    toward it (HELD_OPT_DART) while the tail streams behind: from each camera, whether the eyes show, how far the dart
    moves the head on screen (in head radii) and how much it grows or shrinks, and whether the tail's end lies
    opposite the goal's way on screen (it trails); (c) the camera reframes for the point (HELD_OPT_CAMS): the held point
    toward the goal ahead from the swung cameras, by held_row. Returns the numbers; logs each option's count."""
    cx = held_ctx(tl, s_of, head_pts)
    fwd, hc = cx["fwd"], cx["hc"]
    G = hc + HELD_OPT_GOAL * fwd
    out = {"a": {}, "b": {}, "c": {}}
    for name, off in HELD_OPT_MOVES:
        off = np.asarray(off, float)
        g = unit(G - (hc + off))
        P, jp, S = held_pose(rig, tl, tc, g)
        rows = {cn: held_row(held_frame(HELD_CAMS[cn], off), g, P, jp, S, cx) for cn in HELD_PLAY_CAMS}
        out["a"][name] = {"goal_dir": [round(float(x), 3) for x in g], "views": rows,
                          "reads_in": sum(1 for v in rows.values() if v["reads"]),
                          "judged": sum(1 for v in rows.values() if v["judged"]),
                          "reads_judged": sum(1 for v in rows.values() if v["judged"] and v["reads"])}
    g = fwd
    P, jp, S = held_pose(rig, tl, tc, g, dirs=tail_dirs_path(tl, -g))      # (b) streaming behind the dart
    R0 = {}
    for cn in HELD_PLAY_CAMS:
        fr = held_frame(HELD_CAMS[cn])
        C = fr[0]
        eyes = math.degrees(math.acos(float(np.clip(g @ unit(C - hc), -1, 1)))) <= HELD_OPT_DART[1]
        hp, _ = held_proj(fr, cx["head"])
        hcp, _ = held_proj(fr, hc)
        R = float(np.linalg.norm(hp - hcp, axis=1).max())
        moved = cx["head"] + HELD_OPT_DART[0] * g
        hp2, _ = held_proj(fr, moved)
        hcp2, _ = held_proj(fr, hc + HELD_OPT_DART[0] * g)
        R2 = float(np.linalg.norm(hp2 - hcp2, axis=1).max())
        shift = float(np.linalg.norm(hcp2[0] - hcp[0])) / max(R, 1e-12)
        r_ = held_row(fr, -g, P, jp, S, cx)          # the tail's end against the way opposite the goal: it trails
        R0[cn] = {"eyes_show": bool(eyes), "dart_shift_head_radii": round(shift, 2),
                  "dart_size_change": round(R2 / max(R, 1e-12) - 1.0, 3),
                  "trail_end_dir_err_deg": r_["end_dir_err_deg"], "trail_tuft_err_deg": r_["tuft_err_deg"],
                  "trail_judged": r_["judged"], "trail_reads": r_["reads"]}
    out["b"] = {"views": R0, "eyes_show_in": sum(1 for v in R0.values() if v["eyes_show"]),
                "dart_over_half_radius_in": sum(1 for v in R0.values() if v["dart_shift_head_radii"] >= 0.5),
                "trail_reads_in": sum(1 for v in R0.values() if v["trail_reads"])}
    P, jp, S = held_pose(rig, tl, tc, g)
    for az in HELD_OPT_CAMS:
        cam = ((0.0, 0.08, 0.0), az, 25.0, 4.0, 60.0)
        out["c"][f"{az:.0f}"] = held_row(held_frame(cam), g, P, jp, S, cx)
    pose_chain(rig, [tl["d"]] * TAIL_JOINTS)
    log("held point, the options for the goal ahead (pending the lead's decision; none adopted), from the critics' "
        "ten play cameras: (a) moving first, with the cameras left in place: "
        + "; ".join(f"{k} reads in {v['reads_in']} of 10 ({v['reads_judged']} of {v['judged']} judged)"
                    for k, v in out["a"].items())
        + f"; (b) the gaze and a {HELD_OPT_DART[0]:.2f} m dart, the tail streaming behind: the eyes show from "
        f"{out['b']['eyes_show_in']} of 10, the dart moves the head at least half its radius on screen in "
        f"{out['b']['dart_over_half_radius_in']} of 10 (shift " + ", ".join(
            f"{v['dart_shift_head_radii']:.2f}" for v in R0.values()) + " head radii; size change "
        + ", ".join(f"{100 * v['dart_size_change']:+.0f}%" for v in R0.values())
        + f"), the tail trailing the goal's way reads in {out['b']['trail_reads_in']} of 10; (c) the camera "
        "reframed (4 m, 25 deg up): " + "; ".join(
            f"from {k} deg {'reads' if v['reads'] else 'misses'} (end {v['end_dir_err_deg']:.0f} deg off, tuft "
            f"{v['tuft_err_deg']:.0f})" for k, v in out["c"].items()))
    return out


# The critics' LOOK-END-STARBURST: the end's radial and tip checks (TAIL_END_RADIAL, TAIL_TIP_PROUD, TAIL_TIP_CROWD)
# also in motion, so a pass at rest can't hide a spray: the point clip's held pose seen from the front at 2 m, and the
# happy wiggle at its widest swing seen from behind at 3 m and from behind on the right at 2.5 m (name, the pose, the
# clip's times (s), the camera as HELD_CAMS gives them). The tail alone is posed (skinned as an engine does it); the
# clip's small roll and hop of the body don't change the end's own shape
TAIL_END_POSED = (("the point clip's held pose from the front at 2 m", "held", (None,),
                   ((0.0, 0.0, 0.0), 0.0, 10.0, 2.0, 60.0)),
                  ("the happy wiggle from behind at 3 m", "wiggle", (1.1, 1.2, 1.3, 1.4),
                   ((0.0, 0.08, 0.0), 180.0, 12.0, 3.0, 60.0)),
                  ("the happy wiggle from behind on the right at 2.5 m", "wiggle", (1.1, 1.2, 1.3, 1.4),
                   ((0.0, 0.08, 0.0), -150.0, 10.0, 2.5, 60.0)))
TAIL_END_POSED_MIN_W = 0.05  # the outer two shells' own share is held to the limit where they carry at least this share
                            # of the strand direction showing over the disc's middle (end-on at rest about 10%); in
                            # these poses they carry 0.2 to 3.5% (the face's middle strands fill the disc), and a share
                            # of so few hits is noise, so there it is logged, not judged; every strand's share is
                            # held to the limit in every pose


def tail_end_posed(rig, tl, tc, s_of):
    """TAIL_END_POSED: for each pose, the tail skinned (TailCheck) and seen from its camera: rays from the camera
    through the middle TAIL_END_RADIAL[0] of the end's disc (the rest disc's radius, square to the view, round the end's
    middle as posed), each hit's strand direction (from the face's ring nearer the root to its ring nearer the tip)
    against the way out from that middle on screen, weighted by how much of it lies across the view (as
    tail_end_radial does at rest); and each tip's distance from every other strand and its crowd, on the posed mesh.
    Fails the build as the rest checks do. Returns the numbers."""
    from mathutils.kdtree import KDTree
    s_of = np.asarray(s_of, float)
    T = tc.tris
    vs = np.asarray(tl["vstrand"])
    fstrand = vs[T[:, 0]]
    strands = tl["strands"]
    kd = KDTree(len(tc.P0))
    for i_, p_ in enumerate(tc.P0):
        kd.insert(Vector(p_), i_)
    kd.balance()
    tip_v = [kd.find(Vector(p))[1] for _, p, _ in tl["tips"]]
    tip_i = [int(i) for i, _, _ in tl["tips"]]
    endv = s_of >= 0.90 * TAIL_LENGTH
    R = TAIL_END_RADIAL[0] * tl["r_end"]
    g = TAIL_END_RADIAL[2]
    fwd = unit(-(unit(tl["d"]) - UP * float(unit(tl["d"]) @ UP)))
    out = {}
    for name, kind, times, cam in TAIL_END_POSED:
        rows = []
        for t in times:
            dirs = tail_dirs_path(tl, fwd) if kind == "held" else tail_dirs_stream(tl, t, amp=SWISH[0], freq=SWISH[1])
            pose_chain(rig, dirs)
            P = tc.positions(tc.pose_mats())
            bvh = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(int(k) for k in f) for f in T])
            C, f, r, u, fov = held_frame(cam)
            c_end = P[endv].mean(0)
            fdir = {}
            num = den = num_s = den_s = 0.0
            rays = 0
            for x in np.arange(-R, R + 1e-9, g):
                for y in np.arange(-R, R + 1e-9, g):
                    rr = math.hypot(x, y)
                    if rr > R or rr < 0.001:
                        continue
                    Q = c_end + r * x + u * y
                    dv = Q - C
                    loc, nrm, idx, dist = bvh.ray_cast(Vector(C), Vector(unit(dv)), float(np.linalg.norm(dv)) + 0.5)
                    if idx is None:
                        continue
                    rays += 1
                    if fstrand[idx] < 0:
                        continue
                    if idx not in fdir:
                        tri = T[idx]
                        sv = s_of[tri]
                        if sv.max() - sv.min() < 1e-7:
                            fdir[idx] = None
                        else:
                            mid_ = 0.5 * (sv.min() + sv.max())
                            lo_, hi_ = tri[sv < mid_], tri[sv >= mid_]
                            fdir[idx] = P[hi_].mean(0) - P[lo_].mean(0)
                    t_ = fdir[idx]
                    if t_ is None or float(np.linalg.norm(t_)) < 1e-9:
                        continue
                    t_ = unit(t_)
                    a_, b_ = float(t_ @ r), float(t_ @ u)
                    w = math.hypot(a_, b_)
                    if w < 1e-6:
                        continue
                    ang = math.degrees(math.acos(min(1.0, abs(a_ * x + b_ * y) / (w * rr))))
                    den += w
                    num += w * (ang <= TAIL_END_RADIAL[1])
                    if strands[int(fstrand[idx])]["rho"] >= 0.7:
                        den_s += w
                        num_s += w * (ang <= TAIL_END_RADIAL[1])
            gaps = []
            for i, v in zip(tip_i, tip_v):
                hits = bvh.find_nearest_range(Vector(P[v]), 0.02)
                gaps.append(min((h[3] for h in hits if fstrand[h[2]] != i), default=0.02))
            pts = P[tip_v]
            D = np.linalg.norm(pts[:, None, :] - pts[None, :, :], axis=2)
            crowd = (D < TAIL_TIP_CROWD[0]).sum(1) - 1
            k_ = int(np.argmax(gaps))
            ax_ = unit(P[s_of >= TAIL_LENGTH - 0.01].mean(0) - P[(s_of >= TAIL_LENGTH - 0.04)
                                                                  & (s_of < TAIL_LENGTH - 0.03)].mean(0))
            rows.append({"t_s": t, "rays": rays, "radial_share": round(num / max(den, 1e-9), 3),
                         "radial_share_outer_shells": round(num_s / max(den_s, 1e-9), 3),
                         "outer_shells_weight": round(den_s / max(den, 1e-9), 3),
                         "end_to_view_deg": round(math.degrees(math.acos(float(np.clip(-(ax_ @ unit(c_end - C)), -1,
                                                                                         1)))), 1),
                         "proud_max_m": round(float(max(gaps)), 4), "proud_max_strand": tip_i[k_],
                         "crowd_max": int(crowd.max())})
        out[name] = rows
        for row in rows:
            when = "" if row["t_s"] is None else f" at {row['t_s']:.1f} s"
            outer_judged = row["outer_shells_weight"] >= TAIL_END_POSED_MIN_W
            row["outer_shells_judged"] = outer_judged
            if row["radial_share"] > TAIL_END_RADIAL[3] or (outer_judged and
                                                            row["radial_share_outer_shells"] > TAIL_END_RADIAL[3]):
                problem(f"tail: {name}{when}, {100 * row['radial_share']:.0f}% of the strand direction showing in the "
                        f"middle of the end's disc ({100 * row['radial_share_outer_shells']:.0f}% of the outer two "
                        f"shells') lies within {TAIL_END_RADIAL[1]:.0f} deg of radial (at most "
                        f"{100 * TAIL_END_RADIAL[3]:.0f}%: a spray of ends)")
            if row["proud_max_m"] > TAIL_TIP_PROUD:
                problem(f"tail: {name}{when}, strand {row['proud_max_strand']}'s tip stands "
                        f"{row['proud_max_m'] * 1000:.1f} mm from every other strand (at most "
                        f"{TAIL_TIP_PROUD * 1000:.0f} mm)")
            if row["crowd_max"] > TAIL_TIP_CROWD[1]:
                problem(f"tail: {name}{when}, a tip with {row['crowd_max']} others within "
                        f"{TAIL_TIP_CROWD[0] * 1000:.0f} mm (at most {TAIL_TIP_CROWD[1]})")
    pose_chain(rig, [tl["d"]] * TAIL_JOINTS)
    log("tail end in motion (the critics' LOOK-END-STARBURST; radial share of all and of the outer two shells, at "
        f"most {100 * TAIL_END_RADIAL[3]:.0f}% each, the outer two shells' judged where they carry at least "
        f"{100 * TAIL_END_POSED_MIN_W:.0f}% of the strand direction showing (their share of it in brackets); the end's "
        f"axis off the view; the proudest tip, at most {TAIL_TIP_PROUD * 1000:.0f} mm; the most crowded, at most "
        f"{TAIL_TIP_CROWD[1]}): "
        + "; ".join(f"{n_}" + "".join(
            ("" if r_["t_s"] is None else f" {r_['t_s']:.1f} s") + f" {100 * r_['radial_share']:.0f}%/"
            f"{100 * r_['radial_share_outer_shells']:.0f}% ({100 * r_['outer_shells_weight']:.1f}%"
            + ("" if r_["outer_shells_judged"] else ", not judged") + f"), {r_['end_to_view_deg']:.0f} deg, "
            f"{r_['proud_max_m'] * 1000:.1f} mm, {r_['crowd_max']}"
            for r_ in rows) for n_, rows in out.items()))
    return out


def zone_snaps(rig, tl, tc, ring_az=RING_AZ):
    """A change of side, blended over POINT_SWING_S (each joint's local rotation slerped, eased by smoothstep), as the
    rules ask: the goal leaving the side zone on the far side, along the whole seam. The largest move of any joint's
    end in one frame (30 fps) during the blend, against the one-frame jump without it (m). And the stream with the
    air 1 deg either side of straight up or down (nothing is kept there: the wave's sides are carried along the base,
    carried_axes): the largest move of any joint's end between the two (m)."""
    eps = 0.01
    n_f = int(round(POINT_SWING_S * FPS))
    _, L, _ = side_frame(tl["d"])

    def blend(a, b):
        ra, rb = chain_rotations(rig, a), chain_rotations(rig, b)
        pose_chain(rig, rots=ra)
        p0 = prev = tc.joint_points()
        step = 0.0
        for f in range(1, n_f + 1):
            pose_chain(rig, rots=slerp_rots(ra, rb, ease(f / n_f)))
            cur = tc.joint_points()
            step = max(step, float(np.linalg.norm(cur - prev, axis=1).max()))
            prev = cur
        return float(np.linalg.norm(prev - p0, axis=1).max()), step

    worst_p, worst_p_blend = 0.0, 0.0
    for pd in SEAM_PITCH_DEG:
        for sg in (1.0, -1.0):
            a = tail_dirs_path(tl, seam_goal(tl, pd, sg * (SIDE_ZONE_DEG - eps)), -sg * L)
            b = tail_dirs_path(tl, seam_goal(tl, pd, sg * (SIDE_ZONE_DEG + eps)))
            jump, step = blend(a, b)
            worst_p, worst_p_blend = max(worst_p, jump), max(worst_p_blend, step)
    worst_w = 0.0
    for up in (np.array((0, 0, 1.0)), np.array((0, 0, -1.0))):
        for k in range(ring_az):
            ph = 2 * math.pi * k / ring_az
            h = np.array((math.cos(ph), math.sin(ph), 0.0))
            w_a = math.cos(math.radians(0.5)) * up + math.sin(math.radians(0.5)) * h
            w_b = math.cos(math.radians(0.5)) * up - math.sin(math.radians(0.5)) * h
            for t in np.linspace(0, 2.0 / STREAM_HZ, 4, endpoint=False):
                for amp, hz in ((1.0, STREAM_HZ), SWISH):
                    pose_chain(rig, tail_dirs_stream(tl, float(t), amp=amp, freq=hz, wind=w_a))
                    pa = tc.joint_points()
                    pose_chain(rig, tail_dirs_stream(tl, float(t), amp=amp, freq=hz, wind=w_b))
                    worst_w = max(worst_w, float(np.linalg.norm(tc.joint_points() - pa, axis=1).max()))
    for nm in JOINT_NAMES:
        rig.pose.bones[nm].rotation_quaternion = Quaternion()
    log(f"side changes: the goal leaving the side zone on the far side would jump the tail up to {worst_p * 100:.1f} cm "
        f"in one frame; blended over {POINT_SWING_S} s it moves at most {worst_p_blend * 100:.1f} cm a frame. The "
        f"stream and the swish with the air 1 deg either side of straight up or down: the joints' ends {worst_w * 100:.2f} "
        f"cm apart")
    return {"side_zone_jump_m": round(worst_p, 4), "side_zone_blend_step_m": round(worst_p_blend, 4),
            "pole_cross_m": round(worst_w, 5)}


ARRIVAL_GRID = (40, 80)            # the arrival is checked for this many airs x goals (spread over the sphere) ...
POINT_ARRIVAL_RANGE = (0.5, 1.2)   # ... the tip's step just after it against the step just before kept in this range
ARRIVAL_MIN_STEP = 0.004           # ... where the tip moves at least this far (m) in one of those frames


def arrival_check(rig, tl, tc, quick=False):
    """The lead's ruling 10 for every air, not only the clips': for ARRIVAL_GRID airs x goals, the swing to pointing
    (from the stream in that air, set off at 0 s, eased by arrive) and the overshoot after it (on past the point's
    pose along the swing from the stream's pose at the arrival), at 30 fps: the tip's step in the frame after the
    arrival against the frame before it. Cases where the tip moves under ARRIVAL_MIN_STEP in both frames show no
    arrival and are left out. Any ratio outside POINT_ARRIVAL_RANGE fails the build."""
    na, ng = (12, 24) if quick else ARRIVAL_GRID
    a_, b_, c_ = POINT_OVERSHOOT
    n_sw = int(round(POINT_SWING_S * FPS))
    dt = 1.0 / FPS
    t0 = time.time()

    def tip(rots):
        return tc.joint_points(tc.mats_from_rots(rots))[-1]

    goals = []
    for g in sphere_dirs(ng):
        pr = chain_rotations(rig, tail_dirs_path(tl, g))
        goals.append((g, pr, tip(pr)))
    k_prev = arrive((n_sw - 1) / n_sw)
    k_next = 1.0 + a_ * math.exp(-b_ * dt) * math.sin(c_ * dt)

    def streams(w):
        """The stream's poses in air w in the frame before the arrival and at it."""
        return (chain_rotations(rig, tail_dirs_stream(tl, (n_sw - 1) * dt, wind=w)),
                chain_rotations(rig, tail_dirs_stream(tl, n_sw * dt, wind=w)))

    def steps(ss, pr, p_arr):
        """The tip's step into the arrival frame and out of it, swinging from the stream's poses ss to pose pr."""
        return (float(np.linalg.norm(p_arr - tip(slerp_rots(ss[0], pr, k_prev)))),
                float(np.linalg.norm(tip(slerp_rots(ss[1], pr, k_next)) - p_arr)))

    pr_clip = chain_rotations(rig, tail_dirs_path(tl, POINT_GOAL))
    cb, ca = steps(streams(np.asarray(STREAM_AIR, float)), pr_clip, tip(pr_clip))
    clip_case = (cb, ca, ca / max(cb, 1e-12))
    ratios, worst_hi, worst_lo, skipped = [], None, None, 0
    for w in sphere_dirs(na):
        ss = streams(w)
        for g, pr, p_arr in goals:
            before, after = steps(ss, pr, p_arr)
            if max(before, after) < ARRIVAL_MIN_STEP:
                skipped += 1
                continue
            ratio = after / max(before, 1e-12)
            ratios.append(ratio)
            rec = (round(ratio, 3), np.round(to_gltf(unit(w)), 3).tolist(), np.round(to_gltf(g), 3).tolist(),
                   round(before * 1000, 2), round(after * 1000, 2))
            if worst_hi is None or ratio > worst_hi[0]:
                worst_hi = rec
            if worst_lo is None or ratio < worst_lo[0]:
                worst_lo = rec
    ratios = np.array(ratios)
    bad = int(((ratios < POINT_ARRIVAL_RANGE[0]) | (ratios > POINT_ARRIVAL_RANGE[1])).sum())
    pct = np.percentile(ratios, [0, 5, 50, 95, 100]).round(3).tolist()
    log(f"arrival for every air: {na} airs x {ng} goals at {FPS} fps, {len(ratios)} with an arrival to see "
        f"({skipped} where the tip moves under {ARRIVAL_MIN_STEP * 1000:.0f} mm a frame left out): the tip's step "
        f"just after over just before, min / 5% / median / 95% / max {pct}; {bad} outside {POINT_ARRIVAL_RANGE} "
        f"(highest {worst_hi}, lowest {worst_lo}: ratio, air, goal, mm before, mm after); the point clip's own "
        f"{clip_case[0] * 1000:.2f} then {clip_case[1] * 1000:.2f} mm ({clip_case[2]:.3f}): {time.time() - t0:.0f} s")
    if bad:
        problem(f"arrival: in {bad} of {len(ratios)} airs and goals the tip's step just after arriving is outside "
                f"{POINT_ARRIVAL_RANGE} times the step just before (a hitch)")
    return {"airs": na, "goals": ng, "cases": int(len(ratios)), "left_out": skipped, "outside_range": bad,
            "range": list(POINT_ARRIVAL_RANGE), "ratio_min_5_50_95_max": pct, "highest": worst_hi, "lowest": worst_lo,
            "clip": {"before_mm": round(clip_case[0] * 1000, 2), "after_mm": round(clip_case[1] * 1000, 2),
                     "ratio": round(clip_case[2], 3)}}


def air_follow_pose(rig, tl, tc, st, air, t, dt, follow=True, swish=False):
    """One frame of the air rule as code runs it (the lead's ruling 6), in body space. st holds what carries from
    frame to frame (empty to start): the smoothed air a, the kept side and the base pose on screen (each joint's
    local rotation). a moves 1 - exp(-3 dt / AIR_FOLLOW_S) of the way to air (starting on it); the stream's direction
    w = air_stream_dir(a), the side kept; the rule's base pose is the path rule onto w, and the base pose on screen
    slerps 1 - exp(-3 dt / AIR_POSE_FOLLOW_S) of the way to it, joint by joint, the shorter way (starting on it; with
    follow False it is put straight on it); the wave goes on top (stream_wave_on), faded by the larger of the shown
    base's whole bend and the rule's (the lead's ruling 18) and scaled by air_swing_scale(|a|); with swish, the
    happy wiggle's swish instead, at SWISH's scale in any air (the lead's ruling 19) and its rate. When the kept side
    flips (the smoothed air crossing the seam, straight against rest_direction), the rule's pose is blended from the
    pose on screen at that moment to the new side's over POINT_SWING_S by smoothstep (tail.stream_wave.side_change,
    the lead's ruling 22), and the pose follow goes on on top of that blend, so the tail eases round instead of
    whipping across in a few frames. Returns the joints' local rotations."""
    air = np.asarray(air, float)
    a = st.get("a")
    a = air.copy() if a is None else a + (air - a) * (1 - math.exp(-3 * dt / AIR_FOLLOW_S))
    old_side = st.get("side")
    st["clock"] = st.get("clock", -dt) + dt
    zone = AIR_SIDE_HOLD[0]          # the air rule's own side zone, wider for a while after a change of side
    if st.get("flip_at") is not None and st["clock"] - st["flip_at"] < AIR_SIDE_HOLD[1]:
        zone = AIR_SIDE_HOLD[2]
    w, st["side"] = air_stream_dir(tl, a, old_side, zone)
    w = unit(w)
    rule = tail_dirs_path(tl, w, st["side"], zone)
    L0_ = side_frame(tl["d"])[1]
    if old_side is not None and side_sign(old_side, L0_) != side_sign(st["side"], L0_):
        st["flip_at"] = st["clock"]
        st["flips"] = st.get("flips", 0) + 1
    target = chain_rotations(rig, rule)
    q = st.get("q")
    L_ = side_frame(tl["d"])[1]
    if (old_side is not None and q is not None and follow
            and side_sign(old_side, L_) != side_sign(st["side"], L_)):
        st["blend_from"], st["blend_t"] = list(q), 0.0          # from the pose on screen at that moment
    if st.get("blend_t") is not None:
        st["blend_t"] += dt
        u_ = float(smoothstep(0.0, 1.0, st["blend_t"] / POINT_SWING_S))
        target = slerp_rots(st["blend_from"], target, u_) if u_ < 1.0 else target
        if st["blend_t"] >= POINT_SWING_S:
            st["blend_t"] = None
    q = target if q is None or not follow else slerp_rots(q, target, 1 - math.exp(-3 * dt / AIR_POSE_FOLLOW_S))
    base = tc.joint_dirs(tc.mats_from_rots(q))
    amp, hz = SWISH if swish else (air_swing_scale(float(np.linalg.norm(a))), STREAM_HZ)
    dirs = stream_wave_on(tl, base, t, amp=amp, freq=hz, rule_base=rule)
    st["a"], st["q"] = a, q
    return chain_rotations(rig, dirs)


def air_flights(tl):
    """The kit's flights (name, Tassel's velocity, the wind, seconds; body space, m/s, as functions of time): flying
    backward (AIR_FLIGHT: speeding up from still along rest_direction, and AIR_FLIGHT[3] deg off it either side), and
    the sudden changes (AIR_SUDDEN)."""
    d0 = unit(tl["d"])
    ramp, top, hold, off = AIR_FLIGHT
    t_at, t_stop, t_s = AIR_SUDDEN
    fwd = unit(-(d0 - UP * (d0 @ UP)))                   # straight ahead, level
    left = np.array((1.0, 0.0, 0.0))                     # Tassel's left
    zero = np.zeros(3)

    def still(t):
        return zero
    out = []
    for nm, yaw_off in (("flying backward, 0 to %g m/s over %g s, along rest_direction" % (top, ramp), 0.0),
                        ("the same, %g deg toward Tassel's left" % off, off),
                        ("the same, %g deg toward its right" % off, -off)):
        hv = np.array((Quaternion((0, 0, 1), math.radians(yaw_off)) @ V(d0))[:])
        out.append((nm, lambda t, hv=hv: hv * top * min(t / ramp, 1.0), still, ramp + hold))
    out += [
        ("still, then flying backward at 2 m/s at once", lambda t: d0 * (2.0 if t >= t_at else 0.0), still, t_s),
        ("flying forward at 2 m/s, then backward at 2 m/s at once", lambda t: d0 * (2.0 if t >= t_at else -2.0),
         still, t_s),
        ("hovering, a 3 m/s gust from behind at once", still, lambda t: fwd * (3.0 if t >= t_at else 0.0), t_s),
        ("flying forward at 1 m/s in a 1.2 m/s tailwind, stopping at once", lambda t: fwd * (0.0 if t >= t_stop else 1.0),
         lambda t: fwd * 1.2, t_s),
        ("flying toward Tassel's left at 1.5 m/s, then its right at once", lambda t: left * (-1.5 if t >= t_at else 1.5),
         still, t_s),
        ("flying backward at 2 m/s drifting %g m/s to Tassel's left, then to its right at once (across the seam)"
         % AIR_SEAM_DRIFT, lambda t: d0 * 2.0 + left * (AIR_SEAM_DRIFT if t < t_at else -AIR_SEAM_DRIFT), still, t_s),
        ("the same, drifting right, then left", lambda t: d0 * 2.0 + left * (-AIR_SEAM_DRIFT if t < t_at
                                                                              else AIR_SEAM_DRIFT), still, t_s),
        ("hovering, a %g m/s gust from behind at once (for the record)" % AIR_GUST_RECORD, still,
         lambda t: fwd * (AIR_GUST_RECORD if t >= t_at else 0.0), t_s),
    ]
    sp_w, weaves, (drift, per), T_w = AIR_WEAVE
    for amp_, per_ in weaves:
        out.append(("weaving: flying backward at %g m/s, the heading %g deg either side every %g s" % (sp_w, amp_, per_),
                    lambda t, a_=amp_, p_=per_: np.array((Quaternion((0, 0, 1), math.radians(a_) * math.sin(
                        2 * math.pi * t / p_)) @ V(d0))[:]) * sp_w, still, T_w))
    out.append(("weaving: flying backward at %g m/s, drifting %g m/s either side every %g s" % (sp_w, drift, per),
                lambda t: d0 * sp_w + left * drift * math.sin(2 * math.pi * t / per), still, T_w))
    return out


SUDDEN_STEP_FRAMES = 45          # the sweeps' sudden changes are flown this many frames on for the step check


def sudden_step_check(rig, tl, tc, step_max, quick=False):
    """The sweeps' sudden changes of air (sudden_changes, at SWISH_FOLLOW's speeds), flown as code runs the air rule
    (air_follow_pose, the base pose following, no swish) from the steady stream in the air before each change for
    SUDDEN_STEP_FRAMES frames after it: the largest move of any joint's end in one frame, against step_max (a blended
    change of side, the lead's ruling 22). Across the seam the kept side flips and the rule's pose is blended over
    POINT_SWING_S (air_follow_pose), so no change whips the tail across. Any frame over step_max fails the build."""
    dt = 1.0 / FPS
    t0 = time.time()
    changes = sudden_changes(tl, SWISH_FOLLOW[0][0])
    worst = {}
    for kind, air0, air1 in changes:
        st_ = {}
        rots = air_follow_pose(rig, tl, tc, st_, air0, 0.0, dt)
        prev = tc.joint_points(tc.mats_from_rots(rots))
        top, at = 0.0, 0
        for f in range(1, SUDDEN_STEP_FRAMES + 1):
            rots = air_follow_pose(rig, tl, tc, st_, air1, f * dt, dt)
            cur = tc.joint_points(tc.mats_from_rots(rots))
            stp = float(np.linalg.norm(cur - prev, axis=1).max())
            if stp > top:
                top, at = stp, f
            prev = cur
        sp = float(np.linalg.norm(air0)) if np.linalg.norm(air0) > 1e-9 else float(np.linalg.norm(air1))
        k_ = f"{kind}, {sp:g} m/s"
        held_ = sp <= AIR_STEP_HOLD_MPS + 1e-6 or kind.startswith("across")
        w_ = worst.setdefault(k_, {"changes": 0, "step_max_m": 0.0, "frame": 0, "over": 0, "held": held_})
        w_["changes"] += 1
        w_["over"] += held_ and top > step_max
        if top > w_["step_max_m"]:
            w_["step_max_m"], w_["frame"] = round(top, 4), at
    over = sum(v["over"] for v in worst.values())
    top_all = max(v["step_max_m"] for v in worst.values() if v["held"])
    top_rec = max([v["step_max_m"] for v in worst.values() if not v["held"]] or [0.0])
    top_seam = max([v["step_max_m"] for k, v in worst.items() if k.startswith("across")] or [0.0])
    log(f"sudden changes of air, the base pose following (no swish; {len(changes)} changes, {SUDDEN_STEP_FRAMES} "
        f"frames after each): the joints' ends move at most " + "; ".join(
            f"{v['step_max_m'] * 100:.1f} cm a frame (frame {v['frame']}; {k}{'' if v['held'] else ', recorded'})"
            for k, v in worst.items())
        + f"; {over} change(s) held to the limit (air up to {AIR_STEP_HOLD_MPS:g} m/s and every seam crossing) over "
        f"{step_max * 100:.1f} cm: {time.time() - t0:.0f} s")
    if over:
        problem(f"sudden changes of air: {over} of {len(changes)} move the tail's joints more than {step_max * 100:.1f} "
                f"cm in one frame (at most {top_all * 100:.1f} cm)")
    return {"changes": len(changes), "frames": SUDDEN_STEP_FRAMES, "by_kind": worst, "step_max_m": top_all,
            "record_step_max_m": top_rec, "seam_step_max_m": top_seam, "over": over}


def air_flight_check(rig, tl, tc, step_max):
    """The lead's ruling 6 as code runs it (air_follow_pose), flown at 30 fps with the body unturned (air_flights):
    flying backward from still, and sudden changes of air (still to 2 m/s backward at once, a 2 m/s reversal, a 3 m/s
    gust from behind, stopping at once in a 1.2 m/s tailwind, a 1.5 m/s sideways reversal). Each frame: the largest
    move of any joint's end, against step_max (a change of side blended over POINT_SWING_S), and the tail against the
    head as the sweeps test it (vertices inside, crossing triangles, the stem past its lip, joints over the cap,
    vertices in front of the face). Any frame over step_max, or any hit, fails the build. The same flights with the
    base pose put straight on the rule's (no pose follow) are flown alongside for the record; and with the happy
    wiggle's swish on top of the following base (the lead's ruling 18), from each of SWISH_PHASES into it at the
    start, every frame tested against the head (any hit fails the build; the swish moves the tail fast by design, so
    its steps are only recorded)."""
    dt = 1.0 / FPS
    t0 = time.time()

    def reset():
        for nm_ in JOINT_NAMES:
            rig.pose.bones[nm_].rotation_mode = "QUATERNION"
            rig.pose.bones[nm_].rotation_quaternion = Quaternion()

    B_w, L_w, _ = side_frame(tl["d"])

    def fly(vel, wind, T, follow, swish=None):
        st, prev, worst, worst_t, hits = {}, None, 0.0, 0.0, []
        z_last, crossings = 0, 0
        for f in range(int(round(T * FPS)) + 1):
            t = f * dt
            rots = air_follow_pose(rig, tl, tc, st, wind(t) - vel(t), t + (swish or 0.0), dt, follow=follow,
                                   swish=swish is not None)
            if np.linalg.norm(st["a"]) > 1e-9:     # the smoothed air beyond the air rule's zone, on which side
                psi_ = heading(unit(st["a"]), B_w, L_w)[0]
                z_ = (1 if psi_ > 0 else -1) if math.pi - abs(psi_) > math.radians(AIR_SIDE_HOLD[0]) else 0
                if z_ and z_last and z_ != z_last:
                    crossings += 1
                z_last = z_ or z_last
            cur = tc.joint_points(tc.mats_from_rots(rots))
            if prev is not None:
                stp = float(np.linalg.norm(cur - prev, axis=1).max())
                if stp > worst:
                    worst, worst_t = stp, t
            prev = cur
            if follow:
                pose_chain(rig, rots=rots)
                m = tc.measure()
                if m["inside"] or m["pairs"] or m["stem_pairs"] or m["over_cap"] or m["in_front"]:
                    hits.append(round(t, 3))
        out = {"step_max_m": round(worst, 4), "at_s": round(worst_t, 3), "flips": st.get("flips", 0),
               "crossings": crossings}
        if follow:
            out.update({"frames": int(round(T * FPS)) + 1, "frames_hit": len(hits),
                        "first_hit_s": hits[0] if hits else None})
        return out

    reset()
    res = {}
    for nm, vel, wind, T in air_flights(tl):
        res[nm] = {"followed": fly(vel, wind, T, True), "unfollowed": fly(vel, wind, T, False)}
        res[nm].update({f"swish from {ph:g} s": fly(vel, wind, T, True, swish=ph) for ph in SWISH_PHASES})
    reset()
    n_ramp = 3
    names = list(res)
    held = [k for k in names if "for the record" not in k]     # the flights the step limit holds for
    worst = max(res[k]["followed"]["step_max_m"] for k in held)
    worst_ramp = max(res[k]["followed"]["step_max_m"] for k in names[:n_ramp])
    worst_sudden = max(res[k]["followed"]["step_max_m"] for k in held[n_ramp:])
    worst_un = max(res[k]["unfollowed"]["step_max_m"] for k in held[n_ramp:])
    hits = sum(v["followed"]["frames_hit"] for v in res.values())
    frames = sum(v["followed"]["frames"] for v in res.values())
    sw_keys = [f"swish from {ph:g} s" for ph in SWISH_PHASES]
    sw_hits = sum(v[k]["frames_hit"] for v in res.values() for k in sw_keys)
    sw_frames = sum(v[k]["frames"] for v in res.values() for k in sw_keys)
    sw_step = max(v[k]["step_max_m"] for v in res.values() for k in sw_keys)
    sw_step_held = max(res[n_][k]["step_max_m"] for n_ in held for k in sw_keys)   # in air up to AIR_STEP_HOLD_MPS
    log(f"flights ({frames} frames at {FPS} fps), the base pose following the rule's over {AIR_POSE_FOLLOW_S} s: the "
        f"joints' ends move at most " + "; ".join(
            f"{v['followed']['step_max_m'] * 100:.1f} cm a frame at {v['followed']['at_s']:.2f} s ({k})"
            for k, v in res.items())
        + f"; a change of side blended moves them up to {step_max * 100:.1f} cm a frame. The tail meets the head in "
        f"{hits} frames. Without the pose follow: " + "; ".join(
            f"{v['unfollowed']['step_max_m'] * 100:.1f} cm ({k})" for k, v in res.items())
        + f". With the swish on top (from {', '.join(f'{x:g}' for x in SWISH_PHASES)} s into it at the start), the "
        f"tail meets the head in {sw_hits} of {sw_frames} frames (its joints' ends move up to {sw_step_held * 100:.1f} "
        f"cm a frame in air up to {AIR_STEP_HOLD_MPS:g} m/s and {sw_step * 100:.1f} cm in all, the swish's own speed): "
        f"{time.time() - t0:.0f} s")
    if worst > step_max:
        problem(f"flying, the tail's joints move up to {worst * 100:.1f} cm in one frame, more than a blended change "
                f"of side ({step_max * 100:.1f} cm)")
    if hits:
        problem(f"flying, the tail meets the head (inside, crossing, the stem, over the cap or in front of the face) in "
                f"{hits} of {frames} frames")
    if sw_hits:
        problem(f"flying with the swish on a following base, the tail meets the head in {sw_hits} of {sw_frames} "
                f"frames")
    wv = {k: (v["followed"]["flips"], v["followed"]["crossings"]) for k, v in res.items() if k.startswith("weaving")}
    log("weave flights (the air rule's side zone %g deg, held out to %g deg for %g s after a change of side): the kept "
        "side changes " % (AIR_SIDE_HOLD[0], AIR_SIDE_HOLD[2], AIR_SIDE_HOLD[1])
        + "; ".join(f"{f_} time(s) for {c_} crossing(s) of the zone ({k})" for k, (f_, c_) in wv.items()))
    for k, (f_, c_) in wv.items():
        if f_ > c_:
            problem(f"{k}: the kept side changes {f_} time(s) for {c_} crossing(s) of the air rule's zone (at most one "
                    f"each)")
    ramp, top, hold, off = AIR_FLIGHT
    return {"flight": {"ramp_s": ramp, "top_mps": top, "hold_s": hold, "off_deg": off},
            "sudden": {"at_s": AIR_SUDDEN[0], "stop_at_s": AIR_SUDDEN[1], "seconds": AIR_SUDDEN[2]},
            "runs": res, "frames": frames, "frames_hit": hits, "step_max_m": worst, "ramp_step_max_m": worst_ramp,
            "sudden_step_max_m": worst_sudden, "sudden_unfollowed_step_max_m": worst_un,
            "side_change_step_m": step_max,
            "record": {k: {"step_max_m": res[k]["followed"]["step_max_m"],
                           "swish_step_max_m": round(max(res[k][s]["step_max_m"] for s in sw_keys), 4),
                           "frames_hit": res[k]["followed"]["frames_hit"]}
                       for k in names if "for the record" in k},
            "seam_step_max_m": max(res[k]["followed"]["step_max_m"] for k in names
                                   if "across the seam" in k or k.startswith("the same, drifting")),
            "swish": {"from_s": list(SWISH_PHASES), "frames": sw_frames, "frames_hit": sw_hits,
                      "step_max_m": round(sw_step, 4), "step_max_held_m": round(sw_step_held, 4)},
            "weave_step_max_m": max(res[k]["followed"]["step_max_m"] for k in names if k.startswith("weaving")),
            "weave": {"side_zone_deg": AIR_SIDE_HOLD[0], "hold_s": AIR_SIDE_HOLD[1], "hold_zone_deg": AIR_SIDE_HOLD[2],
                      "flights": {k: {"flips": f_, "crossings": c_} for k, (f_, c_) in wv.items()}}}


VIS_DIRS = (96, 40)          # the visibility test looks from this many directions (full build, quick) ...
VIS_STEP = (0.0008, 0.0016)  # ... with parallel rays this far apart (m)
VIS_TWIN_OFFSET = 0.00005    # a face met first from behind gets a twin facing the other way, this far off it
VIS_MAX = (0.0002, 0.00002)  # after the fix, the share of rays that may still meet a face from behind, and pass through
VIS_VARIANTS = ((0, 7, 13, 19, 23), (0.0, 0.5, 0.25, 0.75, 0.125))   # each pass's extra directions and the rays' shift
                             # (share of a step), so no two passes cast the same rays: passes 0, 1, 3 and 4 mend, pass
                             # 2 checks on rays none of them was made from
VIS_MEND_PASSES = (0, 1, 3, 4)
VIS_INSIDE_R = 0.038         # an eye's part (eyeball, rim, lid) met first less than this from the bead's centre (its
                             # shell is about 48 mm out) is seen through a hole in the head: none may be


def visibility_check(objs, quick=False, variant=0, what="the head (the tail and glass left out)"):
    """The head as an engine draws it, back faces culled: parallel rays from VIS_DIRS directions spread over the
    sphere (above, below and every side), VIS_STEP apart, over the whole head (the tail, which swings away, and the
    see-through glass are left out). For each part: how many rays meet it first, how many of those meet one of its
    faces from behind (an engine culls that face, so the ray sees whatever lies behind it), on how many faces, and how
    many rays then pass right through the head with nothing facing them (see-through). The rays meet the triangles
    an engine draws (Blender's own triangulation, which the exporter writes), each culled by its own winding: a
    ray cast against a four-sided face would read the face's averaged normal, which on a bent face points a little
    off its triangles' and miscounts rays that graze it. variant 1 to 4: other directions (VIS_VARIANTS: 7, 13, 19
    and 23 more, so none repeats) and the rays shifted by a share of a step, to mend on several sets of rays and check
    the mending on rays it was not made from. Returns
    {"parts": {name: {...}}, "faces": {(name, face): [from behind, from the front]} for the faces met from behind,
    "rays": rays that met the head, "see_through": n, "settings": {...}}."""
    t0 = time.time()
    bpy.context.view_layer.update()
    verts, polys, owner, fidx = [], [], [], []
    for ob in objs:
        mw = ob.matrix_world
        me = ob.data
        me.calc_loop_triangles()
        base = len(verts)
        verts += [mw @ v.co for v in me.vertices]
        for lt in me.loop_triangles:                      # the triangles an engine draws, wound as their faces
            polys.append([base + i for i in lt.vertices])
            owner.append(ob.name)
            fidx.append(lt.polygon_index)
    bvh = BVHTree.FromPolygons(verts, polys)
    P = np.array([v[:] for v in verts])
    ctr = (P.max(0) + P.min(0)) / 2
    R = float(np.linalg.norm(P - ctr, axis=1).max()) + 0.002
    n_dirs, step = (VIS_DIRS[1], VIS_STEP[1]) if quick else (VIS_DIRS[0], VIS_STEP[0])
    n_dirs += VIS_VARIANTS[0][variant]
    g = np.arange(-R, R + 1e-9, step) + step * VIS_VARIANTS[1][variant]
    GX, GY = np.meshgrid(g, g)
    inside = GX ** 2 + GY ** 2 <= R * R
    GX, GY = GX[inside], GY[inside]
    st = {ob.name: {"rays_first": 0, "back_first": 0, "faces": set(), "see_through": 0, "at": []} for ob in objs}
    front, back = {}, {}
    rays = see = inside = 0
    inside_at = []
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
            if key[0].startswith("eye") and loc.length < VIS_INSIDE_R:   # an eye's part deep in the head: seen
                inside += 1                                                # through a hole
                if len(inside_at) < 400:
                    inside_at.append(loc[:])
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
    log(f"visibility of {what} ({n_dirs} directions, rays {step * 1000:.1f} mm apart"
        f"{(f', shifted {VIS_VARIANTS[1][variant]:g} of a step' if variant else '')}; back faces culled as an engine "
        f"draws): "
        f"{rays} rays meet it, {n_back} meet a face from behind first, {see} pass right through it, {inside} meet "
        f"an eye's part deep in the head (through a hole)"
        + (f" near {np.round(np.median(np.array(inside_at), 0) * 1000, 1).tolist()} mm" if inside_at else "")
        + "".join(f"; {nm} {o['back_first']} of {o['rays_first']} on {o['faces']} faces near {o['where_mm']} mm"
                  + (f" ({o['see_through']} through)" if o["see_through"] else "")
                  for nm, o in out.items() if o["back_first"])
        + f": {time.time() - t0:.0f} s")
    return {"parts": out, "rays": rays, "back_first": n_back, "see_through": see, "inside_seen": inside,
            "faces": {k: [nb, front.get(k, 0)] for k, nb in back.items()},
            "settings": {"directions": n_dirs, "ray_step_m": step, "shift_steps": VIS_VARIANTS[1][variant],
                         "quick": quick}}


def cull_fix(objs, vis, done=None):
    """Mend the faces visibility_check found met first from behind (an engine culls them, so the ray sees through or
    sees what lies behind): each gets a twin facing the other way, VIS_TWIN_OFFSET off it toward the side it faces,
    shaded flat, so it is drawn from both sides (the face itself stays, for the rays that meet it from the front).
    Every other corner keeps its shading normal. done ({name: face indices}, updated): the faces an earlier pass
    twinned and their twins, which are never twinned again (a second twin would lie exactly on the first). Returns
    {name: faces twinned}."""
    done = {} if done is None else done
    by = {}
    for (nm, fi) in vis["faces"]:
        by.setdefault(nm, set()).add(fi)
    out = {}
    for ob in objs:
        todo = by.get(ob.name, set()) - done.get(ob.name, set())
        if not todo:
            continue
        me = ob.data
        n_poly = len(me.polygons)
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
        done.setdefault(ob.name, set()).update(todo | set(range(n_poly, len(me.polygons))))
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

TAIL_BOUNDS_NOTE = ("the tail is skinned and its joints swing its yarn up to about %.2f m from where it was exported "
                    "(%.3f m measured on the kit's sweep: %s) and up to about %.2f m outside its rest bounding sphere "
                    "(%.3f m measured; the sphere %.3f m in radius), so a bounding volume computed once goes stale: in "
                    "three.js set frustumCulled = false on the tail mesh (one mesh) or recompute its bounding sphere "
                    "after posing each frame (or pad a fixed one by at least that much); in Unity use the root bone "
                    "and Update When Offscreen; in Babylon call refreshBoundingInfo after posing")


def tail_bounds_note(reach):
    """TAIL_BOUNDS_NOTE with the sweep's numbers, rounded up to the next 0.05 m and 0.01 m for the about-values."""
    if reach.get("goal") and reach["rule"] == "point" and reach.get("tv"):
        how = f"pointing toward goal {reach['goal']} at the overshoot's peak"
    elif reach.get("goal"):
        how = f"{reach['rule']} toward goal {reach['goal']}"
    else:
        how = reach["rule"]
    if reach.get("air"):
        how += f", after a swing from air {reach['air']}"
    return TAIL_BOUNDS_NOTE % (math.ceil(reach["moved_m"] / 0.05) * 0.05, reach["moved_m"], how,
                               math.ceil(reach["outside_m"] / 0.01) * 0.01, reach["outside_m"],
                               reach["rest_sphere_m"])
ENGINE_NAMES_NOTE = ("the parts and joints are named with dots (eye.L.ball, eyelid.L, tail.rig, tail.01). three.js "
                     "(GLTFLoader, checked in r186) strips the dots from node and bone names (eyeLball, eyelidL, "
                     "tailrig, tail01) and keeps each original in object.userData.name, so find them by "
                     "userData.name, not getObjectByName or getBoneByName. Godot 4.7 turns the dots in node names "
                     "into underscores (eye_L_ball, eyelid_L, tail_rig), while the Skeleton3D's bones keep theirs "
                     "(find_bone(\"tail.01\")), so the same file needs both spellings there. Unity, Babylon and "
                     "PlayCanvas were not checked. The lead's ruling: the dotted names stay this round. The root, "
                     "tassel, has no dot: getObjectByName('tassel') finds it, and its userData.name is 'tassel' too "
                     "(its display name is extras.display_name, so the extras don't overwrite userData.name)")
ENGINE_CLIPS_NOTE = ("glTF keeps no loop setting for a clip, and three.js plays every clip on repeat (LoopRepeat) "
                     "unless told otherwise: play point, blink and happy_wiggle once and hold their last frame "
                     "(three.js: action.setLoop(THREE.LoopOnce) and action.clampWhenFinished = true), or point jumps "
                     "back to its first frame at 2.5 s; idle and look_left_right loop. Each clip's own extras carry "
                     "its loop (true or false). Crossfade into happy_wiggle from the pose on screen, and out of it, "
                     "over about 0.6 s (tail.point.swing_s; three.js: action.crossFadeFrom), rather than cutting: "
                     "its tail starts at its own swish, which a cut would jump to (point's tail likewise starts on "
                     "the stream at its own first moment)")
ENGINE_SLERP_NOTE = ("the tail's blends slerp each joint's local rotation, and the point's overshoot carries that slerp "
                     "past 1 (slerp(S, P, x) = S (S^-1 P)^x, x up to about 1.05): three.js's Quaternion.slerp goes "
                     "past 1 so; Unity's Quaternion.Slerp stops at 1, so use Quaternion.SlerpUnclamped there; in "
                     "other engines check, or compute S (S^-1 P)^x")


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
    # each face keeps its segment part through the cuts and the decimation: the knot is unwrapped rope by rope
    low.data.attributes.new("seg", "INT", "FACE").data.foreach_set("value", label.astype(np.int32))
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
    bm = bmesh.new()
    bm.from_mesh(parts.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in (0, 2)], context="FACES")
    cover_bvh = BVHTree.FromBMesh(bm)
    bm.free()
    st = build_stem(port_c, port_n, bead_bvh, cover_bvh)
    drop_under_flange(parts, st)
    tail, s_of, tl = build_tail(st)
    # the tail's profile is measured in shares of the knot's height: check that unit against the knot as built
    kz = np.concatenate([vert_array(wraps)[:, 2]] + [np.array([parts.data.vertices[v].co.z for v in p.vertices])
                                                     for p in parts.data.polygons if p.material_index == 2])
    knot_h = float(kz.max() - kz.min())
    log(f"the knot's height as built: {knot_h * 1000:.1f} mm (the tail's profile is in shares of TAIL_KNOT_H, "
        f"{TAIL_KNOT_H * 1000:.1f} mm)")
    if abs(knot_h - TAIL_KNOT_H) > 0.001:
        problem(f"the knot is {knot_h * 1000:.1f} mm tall, not TAIL_KNOT_H ({TAIL_KNOT_H * 1000:.1f} mm): the tail's "
                f"profile targets would be off")
    tail_look = tail_look_checks(tl, TAIL_KNOT_H)
    tail_look["knot_height_built_m"] = round(knot_h, 4)
    stop("parts")

    unwrap_tripo(parts)
    stop("atlas")

    hi = None if args.quick else hi_sources(m["M"], src)
    maps = bake(parts, src, args.quick, hi)
    for o in (hi or ()):        # the full-detail model's copies, its material and its maps go before anything else
        me_, mats_ = o.data, [mt for mt in o.data.materials if mt]
        bpy.data.objects.remove(o, do_unlink=True)
        if me_.users == 0:
            bpy.data.meshes.remove(me_)
        for mt in mats_:
            if mt.users == 0:
                imgs_ = [n.image for n in mt.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
                bpy.data.materials.remove(mt)
                for im in imgs_:
                    if im.users == 0:
                        bpy.data.images.remove(im)
    col, mr, nrm, emis, paint_info = paint(maps, catch, vfill, cap_axis)
    img_col = save_png("tassel_color", col, work / "tassel_color.png", "sRGB", True)
    img_mr = save_png("tassel_mr", mr, work / "tassel_mr.png", "Non-Color", False)
    img_n = save_png("tassel_normal", nrm, work / "tassel_normal.png", "Non-Color", False)
    img_e = save_png("tassel_glow", emis, work / "tassel_glow.png", "sRGB", False, size=GLOW_TEX)
    bpy.data.objects.remove(src, do_unlink=True)
    stop("bake")

    mat_body = make_material("tassel_body", img_col, img_mr, img_n, "body", img_e)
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
    if plug is not None:        # the patches under the ropes: the deep shade between them, on the thread
        plug.data.materials.append(mat_thread)
    tail.data.materials.append(mat_thread)
    pressed = {}
    if wraps is not None:      # the wraps are thread: they become part of the knot
        wraps.data.materials.append(mat_thread)
        pressed["wraps"] = press_under_wraps(knot, wraps)
        join_into(knot, wraps)
    clear_rims(knot, eyes)
    pressed["flange"] = press_under_flange(knot, st)
    pressed["flange_bead"] = press_under_flange(bead, st, "bead")
    holes_closed = close_knot_holes(knot, [bead, mouth, plug, cap, st["stem"]])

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
    # the head as an engine draws it (back faces culled): mend the faces rays meet first from behind (four times, on
    # four sets of rays, each from other directions and shifted), then check on a set none of them used
    head = [o for o in (bead, cap, knot, mouth, plug, st["stem"]) if o is not None] + [
        eyes[s][k] for s in ("L", "R") for k in ("rim", "ball", "lid")]
    twinned, mended, passes = {}, [], []
    for var in VIS_MEND_PASSES:
        vis_p = visibility_check(head, quick=args.quick, variant=var)
        mended.append(cull_fix(head, vis_p, twinned))
        passes.append({k: v for k, v in vis_p.items() if k != "faces"})
    vis0 = passes[0]
    vis = visibility_check(head, quick=args.quick, variant=2)
    if vis["back_first"] > VIS_MAX[0] * vis["rays"] or vis["see_through"] > VIS_MAX[1] * vis["rays"]:
        problem(f"after mending, {vis['back_first']} of {vis['rays']} rays still meet a face from behind first and "
                f"{vis['see_through']} pass through the head")
    if vis["inside_seen"] > VIS_MAX[1] * vis["rays"]:
        problem(f"{vis['inside_seen']} of {vis['rays']} rays meet an eye's part deep in the head: a hole into it")
    # the tail at rest on its own, as an engine draws it (back faces culled): no piece inside out, nothing see-through
    vis_t = visibility_check([tail], quick=True, what="the tail at rest, on its own")
    if vis_t["back_first"] > VIS_MAX[0] * vis_t["rays"] or vis_t["see_through"] > VIS_MAX[1] * vis_t["rays"]:
        problem(f"the tail at rest: {vis_t['back_first']} of {vis_t['rays']} rays meet a face from behind first and "
                f"{vis_t['see_through']} pass through it")
    vis = {"before": vis0, "mended": mended, "again": passes[1:],
           "after": {k: v for k, v in vis.items() if k != "faces"},
           "tail_at_rest": {k: v for k, v in vis_t.items() if k != "faces"}}
    solids = [o for o in (bead, cap, knot, mouth, plug) if o is not None] + [
        eyes[s][k] for s in ("L", "R") for k in ("rim", "glass", "ball", "lid")]
    tc = TailCheck(tail, rig, solids, cap_xy=cap_axis, stem=st["stem"], mouth=(tl["M0"], tl["d"]))
    m_rest = tc.measure()
    log(f"tail at rest against the body: {m_rest['inside']} vertices inside, {m_rest['pairs']} crossing triangle pairs, "
        f"{m_rest['stem_pairs']} crossing the stem past its lip ({m_rest['stem_lip_pairs']} within "
        f"{STEM_LIP_ALLOW * 1000:.0f} mm of its mouth), {m_rest['over_cap']} joints over the cap, {m_rest['in_front']} "
        f"vertices in front of the face")
    if m_rest["inside"] or m_rest["pairs"] or m_rest["stem_pairs"] or m_rest["over_cap"] or m_rest["in_front"]:
        problem(f"the tail at rest goes into the body or the stem, over the cap or in front of the face ({m_rest})")
    sweep = sweep_checks(rig, tl, tc, quick=args.quick)
    head_pts = []
    for o in (bead, knot, cap):
        if o is not None:
            m_ = rig.matrix_world.inverted() @ o.matrix_world
            head_pts += [tuple(m_ @ v.co) for v in o.data.vertices]
    held = held_point_views(rig, tl, tc, s_of, head_pts)
    held_opts = held_options(rig, tl, tc, s_of, head_pts)
    end_posed = tail_end_posed(rig, tl, tc, s_of)
    snaps = zone_snaps(rig, tl, tc)
    arrival = arrival_check(rig, tl, tc, quick=args.quick)
    flight = air_flight_check(rig, tl, tc, snaps["side_zone_blend_step_m"])
    sudden_steps = sudden_step_check(rig, tl, tc, snaps["side_zone_blend_step_m"], quick=args.quick)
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
            "knot": {"part": "knot", "kind": "the knot of glowing thread: Tripo's knot (its colour, normals and "
                             "occlusion baked from Tripo's full-detail model), plus rope wraps made in code over the "
                             "bare patches on Tassel's right and left-back", "source": "tripo",
                     "moves": "static"},
            "mouth": {"part": "mouth", "kind": "the mouth's inside: a closed pocket, dark red with the tongue",
                      "source": "remade", "moves": "static"},
            "stem": {"part": "stem", "kind": "brass tail stem on a turned flange (Tripo's port boss, remade as a "
                             "lathe about the port's axis)", "source": "remade",
                     "moves": "static; pivot at its foot on the back port, local +Y along the stem"},
            "plug": {"part": "plug", "kind": "three patches, each on its own, over the holes left where Tripo's "
                             "side stub, its nut and the knot's loose end were dropped, painted as the deep shade "
                             "between ropes (tassel_thread); the stub's and the loose end's lie under the wraps, the "
                             "nut's shows between the wraps at the right-back (the brass filler in the V under the face "
                             "is part of the bead)",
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
                        "moves": "fixed: holds the strands' roots inside the stem" if i == 0 else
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
        B_, L_, _ = side_frame(tl["d"])
        seam_right = math.degrees(math.atan2(B_[0], B_[1]))   # the rest heading, toward Tassel's left of straight back
        seam_text = ("straight ahead" if abs(seam_right) < 0.05 else
                     "straight ahead turned %.1f deg toward Tassel's %s" % (abs(seam_right),
                                                                             "right" if seam_right > 0 else "left"))
        turns = sweep["turns"]      # measured on the sweep's poses: the tip's turn from rest_direction, and per joint
        st_ = sweep["settings"]
        sw_f, sw_r = st_["swish_follow"], sweep["swish on a following base, sudden changes"]
        rec_ = list(flight["record"].values())[0]
        checked_text = (
            "every build: the tail posed by these rules toward %d directions spread over the sphere; toward goals in "
            "the side zone (straight against rest_direction and rings %s deg from it, %d round each, each with the "
            "default side, the side toward the goal and the far side; at the middle every side) and just outside it "
            "(%s deg); along the whole seam (pitches %s deg, on it and %.2f deg either side, each round both sides); "
            "each plain, and at the overshoot's peak (%.4f) carried on past the point's pose along the swing from the "
            "stream in each of %d airs (the clips', toward Tassel's left and right, up, down and forward), and the "
            "swing itself from the clips' air at %s of it; the stream rule with each of those as the air, at %d "
            "moments of its whole %.1f s period, and the happy wiggle's swish at %d moments of its whole %.1f s "
            "period; in the zone a change of side at %s of the blend, pointing and streaming; in the air rule's own "
            "zone (stream_wave.air: the air %s deg off the seam either side at those pitches, each round both sides) "
            "the stream and the swish round the side it keeps, at those moments, and its change of side at %s of the "
            "blend; the swish on a "
            "following base (the air rule as code runs it, stream_wave.air) through %d sudden changes of air at %s "
            "m/s, across the seam included, frames 1 to %d after each, from %s s into the swish; and every clip at "
            "every frame (%d goals, %d of them in the side zone). Tested against the bead, knot, cap, plug, mouth and eye "
            "parts: tail vertices inside a part (a ray straight out from the bead's centre meets it) and tail "
            "triangles crossing the parts' triangles (BVH overlap); tail triangles crossing the stem's triangles farther than "
            "%.0f mm past its mouth (along the tail at rest; nearer, the strands leave the ferrule over its lip); no "
            "tail joint within %.0f mm of the cap's axis higher than %.0f mm "
            "above the bead's centre (over the cap); no tail vertex within %.0f mm across of the face's middle line, "
            "in front of the face (glTF z above %.3f m) between heights (glTF y) %.3f and %.3f m; every tail "
            "triangle keeps at least %d%% of its rest area; plain pointing ends within 0.5 deg of the goal. Any of "
            "these fails the build, the side zone and the swish included. Also every build: the arrival (below, "
            "point.how) for %d airs x %d goals spread over the sphere, the tip's step in the frame after arriving "
            "kept between %g and %g times the step in the frame before (%d cases, %d left out where the tip hardly "
            "moves; the ratios run %g to %g, median %g); and the air rule flown (stream_wave.air, with the pose "
            "follow), every frame tested against the head as above and its joints' ends allowed to move no more in "
            "a frame than a blended change of side (%.1f cm): Tassel flying backward from still to %g m/s over %g s "
            "(the air straight against rest_direction, and %g deg off it either side), at most %.1f cm a frame; and "
            "sudden changes of air (still to 2 m/s backward at once, 2 m/s forward to 2 m/s backward at once, a 3 m/s "
            "gust from behind while hovering, stopping at once from 1 m/s in a 1.2 m/s tailwind, 1.5 m/s toward "
            "Tassel's left to its right at once, and flying backward at 2 m/s while a drift of %g m/s to one side "
            "flips to the other, so the air crosses the seam, both ways), at most %.1f cm a frame (across the seam "
            "%.1f cm; a %g m/s gust from behind, flown for the record, %.1f cm and %.1f cm with the swish on top: the "
            "limit holds for air up to %g m/s and for every crossing of the seam); and %d weaves flying backward at "
            "%g m/s about the seam (stream_wave.air), at most %.1f cm a frame; no frame meets the head (%d "
            "frames), with the swish on top of the following base too (%d frames, from %s s into it; its joints' "
            "ends at most %.1f cm a frame in air up to %g m/s); and the "
            "sweeps' %d sudden changes of air (at %s m/s, the seam crossings among them) flown as the air rule runs "
            "them with no swish, %d frames after each, the joints' ends at most %.1f cm a frame at up to %g m/s and "
            "across the seam (across it %.1f cm), no more than a blended change of side, and up to %.1f cm at the "
            "faster speeds (recorded)" % (
                st_["directions"], ", ".join(f"{x:g}" for x in st_["zone_rings_deg"][1:]), st_["round_each_ring"],
                " and ".join(f"{x:g}" for x in st_["out_rings_deg"]),
                ", ".join(f"{x:g}" for x in st_["seam_pitch_deg"]), st_["seam_off_deg"][1],
                st_["overshoot_peak"], len(st_["overshoot_airs"]), ", ".join(f"{x:g}" for x in st_["swing_u"]),
                st_["moments_per_period"], st_["stream_period_s"], st_["moments_per_period"], st_["swish_period_s"],
                ", ".join(f"{x:g}" for x in st_["side_blend_u"]), ", ".join(f"{x:g}" for x in SEAM_AIR_OFF_DEG),
                ", ".join(f"{x:g}" for x in st_["side_blend_u"]), sw_f["changes"],
                " and ".join(f"{x:g}" for x in sw_f["air_mps"]), sw_f["frames"],
                " and ".join(f"{x:g}" for x in sw_f["swish_from_s"]), st_["goals"], st_["in_zone"],
                STEM_LIP_ALLOW * 1000, CAP_ZONE[0] * 1000, CAP_ZONE[1] * 1000, FACE_ZONE[0] * 1000, -FACE_ZONE[1],
                FACE_ZONE[2], FACE_ZONE[3], round(100 * TAIL_TRI_MIN),
                arrival["airs"], arrival["goals"], arrival["range"][0], arrival["range"][1], arrival["cases"],
                arrival["left_out"], arrival["ratio_min_5_50_95_max"][0], arrival["ratio_min_5_50_95_max"][4],
                arrival["ratio_min_5_50_95_max"][2], 100 * flight["side_change_step_m"],
                flight["flight"]["top_mps"], flight["flight"]["ramp_s"], flight["flight"]["off_deg"],
                100 * flight["ramp_step_max_m"], AIR_SEAM_DRIFT, 100 * flight["sudden_step_max_m"],
                100 * flight["seam_step_max_m"], AIR_GUST_RECORD, 100 * rec_["step_max_m"],
                100 * rec_["swish_step_max_m"], AIR_STEP_HOLD_MPS, len(flight["weave"]["flights"]), AIR_WEAVE[0],
                100 * flight["weave_step_max_m"], flight["frames"],
                flight["swish"]["frames"], " and ".join(f"{x:g}" for x in flight["swish"]["from_s"]),
                100 * flight["swish"]["step_max_held_m"], AIR_STEP_HOLD_MPS, sudden_steps["changes"], " and ".join(f"{x:g}" for x in SWISH_FOLLOW[2]), sudden_steps["frames"],
                100 * sudden_steps["step_max_m"], AIR_STEP_HOLD_MPS, 100 * sudden_steps["seam_step_max_m"],
                100 * sudden_steps["record_step_max_m"]))
        side_change_text = (
            "when the side to keep changes (a goal leaving the side zone on the far side, or the smoothed air leaving "
            "the air rule's own zone, below), blend from the pose round the old side to the pose round the new one "
            "over swing_s, slerping each joint's local rotation the shorter way, eased by smoothstep (3u^2 - 2u^3), "
            "as streaming to pointing does: the tail swings back behind Tassel and round the other side, never "
            "across the face. Measured by the kit on the joints' ends: without the blend they would jump up to %.1f "
            "cm in one frame; blended over %.1f s at 30 fps they move at most %.1f cm a frame (near straight up or "
            "down nothing is kept: with the air 1 deg either side of it the joints' ends lie %.2f cm apart); the "
            "yarn's own vertices move a little more "
            "than the joints' ends. Start any new blend (a change of side, a new goal, pointing back to streaming) "
            "from the pose on screen at that moment, even when another blend is still running: never from a pose the "
            "tail has already left. The air rule (stream_wave.air) does the same when the side it keeps flips (the "
            "smoothed air leaving its own zone, air_side_zone_deg, on the far side): the rule's pose, its target, "
            "blends from the pose on screen at that moment to the new side's over swing_s by smoothstep, and the "
            "pose follow goes on top of the blended target" % (
                snaps["side_zone_jump_m"] * 100, POINT_SWING_S, snaps["side_zone_blend_step_m"] * 100,
                snaps["pole_cross_m"] * 100))
        strands_ = tl["strands"]
        lock_n_ = [n_ for n_ in np.bincount([c["b"] for c in strands_ if c["rho"] >= 0.90]) if n_]   # outer locks
        pr = {x[0]: x for x in tl["profile"]}
        ex = {
            "id": "tassel",
            "display_name": "Tassel",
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
                "weights": "each vertex follows at most two neighbouring joints, blended linearly between the "
                           "joints' middles by its ring's place along the stem's axis (every vertex of a strand's ring "
                           "alike, so each ring moves as one); inside the stem it follows tail.root alone",
                "space": "rest_direction, mouth_position, the goal, the air and +Y in these rules are all in body "
                         "space (the tail.rig's, which is body's): turn the world goal and wind into it every frame, "
                         "after any bob, sway or turn of body and tassel",
                "joints_note": "%d moving joints of %.1f cm: a turn round the side (a whole bend of up to about "
                               "%.0f deg with the overshoot, as the kit's sweep measures it) spread evenly over the "
                               "first %d is at most about %.0f deg a joint, and the strands' points "
                               "lie about a joint apart along the tail, so the bend and the wave stay smooth curves" % (
                                   TAIL_JOINTS, seg * 100, turns["turn_deg"], POINT_BEND_JOINTS,
                                   turns["joint_deg"]),
                "shape": "%d fine strands of yarn, %.1f to %.1f mm thick (most fine, a few thick, each its own "
                         "twist, sway and ripple), in %d overlapping bundles, leave the stem's mouth as wide as it "
                         "lets them and widen at once, with no neck: %.0f mm tall at the mouth, %.0f mm at 0.03 m, "
                         "%.0f mm at 0.09 m, %.0f mm at 0.15 m, fullest %.0f mm tall and %.0f mm wide at %.2f m (%.0f%% "
                         "of the length), streaming at rest in a lazy S (its middle up to %.0f mm above the stem's axis "
                         "about 0.12 m along, %.0f mm under it past the fullest part, and %.0f mm across). Each bundle "
                         "sways round the mass at its own place (%g to %g mm over %.0f to %.0f cm, out of phase "
                         "from bundle to bundle), so neighbouring locks cross and part. Round the outside the outer "
                         "shell's strands gather into %d locks of %d to %d neighbours that twist slowly round each other "
                         "(one turn in about %.2f m, each lock its own way) and part from each other at the outline, "
                         "most over the back half; the second shell's strands, a little fuller, lie under the "
                         "partings and fill them, so a parting shows a soft shadowed gap of more yarn, with the hidden "
                         "core (an even soft shade, darker only where it lies deep) behind only a little of it%s; and "
                         "%d small locks of outer cream strands on the upper flanks arc clear of the mass along their "
                         "middles (%.0f to %.0f mm). The end is a rounded dome, "
                         "never a cone: over its last %.1f cm the whole mass draws in toward its middle, by up to "
                         "%.0f%% at the tip (every strand alike, none to one point), and each strand ends where it "
                         "meets the dome, the outer shell first, staggered over the last %.1f cm, the middle last "
                         "(%.3f to %.3f m), so the tips spread over the dome, none meeting at one centre. The outer "
                         "two shells end on the dome's shoulder and flank (none past %.3f and %.3f m along), their "
                         "last %.0f cm laid along the flank turning in by %.0f deg (at most %.0f), so seen end-on none "
                         "runs in over the face; one whose tip would stand clear of the yarn under it lies a little "
                         "inside the dome instead (%d of them, by up to %.1f mm), so no lone tip stands proud. The "
                         "face is the ends of %d middle strands, %d of them short, rising from inside the hidden core "
                         "(from %.3f to %.3f m along), and the other %d, nowhere that far inside it, running from the "
                         "stem's mouth; they end on the dome at staggered depths, each turned a little off the "
                         "flow its own way (up to %.0f deg out or in and %.0f deg round): seen end-on, many fine yarn "
                         "ends spread over the face, never spokes and never meeting at one centre (a soft tuft from "
                         "the play cameras); the core's egg-shaped tip lies %.3f m along, under them, and meets %.0f%% "
                         "of the rays seen straight end-on over the face's middle. Over its last %.0f cm each strand "
                         "stops wandering round the mass, so none crosses its neighbours in a loop; each thins gently, "
                         "lying along the flow, to %.0f%% of its thickness in the outer shell (over its last %.0f to "
                         "%.0f cm: a fine wisp), %.0f%% in the second (%.1f to %.1f cm) and %.0f%% in the middle (%.1f "
                         "to %.1f cm), closed in a rounded tip over its last %.0f mm "
                         "(never a cone or a needle; the yarn's texture runs on to the tip). A band of %d thin "
                         "pale-blue strands, in %d bundles, runs through the upper middle of the mass from the collar "
                         "to the tip, several strands deep: the outer strands on both upper flanks (cream along the "
                         "top edge and among them) and more under the top inside, so it reads from either side and "
                         "from behind as a band of blue strands. One closed mesh: every strand a soft two-ply oval "
                         "tube of %d sides (%d in the second shell, which shows only in the partings), "
                         "its start capped and its end closed in a rounded tip, grown as Blender hair curves and shaped "
                         "with Blender's hair node groups (Clump, Noise, Frizz, Smooth), round a hidden core whose end "
                         "tapers like an egg's to a rounded tip under the strands' ends. Its side silhouette at rest, "
                         "in shares of the knot's height, and the end's and the band's measures are in look_checks" % (
                             len(strands_), 2000 * min(c["r"] for c in strands_), 2000 * max(c["r"] for c in strands_),
                             tl["bundles"], pr[0.0][1] * 1000, pr[0.03][1] * 1000, pr[0.09][1] * 1000,
                             pr[0.15][1] * 1000, tl["fullest"][1] * 1000, tl["fullest"][2] * 1000, tl["fullest"][0],
                             100 * tl["fullest"][0] / TAIL_LENGTH, TAIL_FLOW[0][0] * 1000, TAIL_FLOW[0][1] * 1000,
                             TAIL_FLOW[1] * 1000, round(TAIL_LOCK_WAVE[0][0] * 1000, 1),
                             round(TAIL_LOCK_WAVE[0][1] * 1000, 1),
                             TAIL_LOCK_WAVE[1][0] * 100, TAIL_LOCK_WAVE[1][1] * 100,
                             TAIL_LOCK_N, min(lock_n_), max(lock_n_), TAIL_LOCK_TWIST[0],
                             (", and %d outer strands, in %d small locks of neighbours that end together, lift a little "
                              "off the mass toward their ends (up to %.1f mm)"
                              % (sum(1 for c in strands_ if c["lift"]), TAIL_LIFT[0],
                                 1000 * max(c["lift"] for c in strands_))
                              if any(c["lift"] for c in strands_) else ""),
                             TAIL_ARC[0], TAIL_ARC[1][0] * 1000, TAIL_ARC[1][1] * 1000,
                             TAIL_END_PULL[1] * 100, TAIL_END_PULL[0] * 100,
                             100 * (TAIL_LENGTH - min(c["L"] for c in strands_)),
                             min(c["L"] for c in strands_), max(c["L"] for c in strands_),
                             *(tail_look["end"].get("shell_tip_s_max_m")
                               or (TAIL_FLANK_END[0][1], TAIL_FLANK_END[1][1])),
                             TAIL_TIP_LAY[1] * 100, TAIL_TIP_LAY[0],
                             TAIL_TURN_IN_MAX, len(TAIL_TIP_SUNK),
                             1000 * max(TAIL_TIP_SUNK.values()) if TAIL_TIP_SUNK else 0.0,
                             tail_look["middle_strands"], tail_look["middle_strands"] - tail_look["middle_from_mouth"],
                             *(tail_look["middle_start_s_m"] or (0.0, 0.0)), tail_look["middle_from_mouth"],
                             TAIL_FAN[0], TAIL_FAN[2], tail_core_tip(),
                             100 * tail_look["end_on"]["core_share"], TAIL_END_SETTLE[0] * 100,
                             TAIL_THIN[0][1] * 100, TAIL_TAPER[0][1][0] * 100, TAIL_TAPER[0][1][1] * 100,
                             TAIL_THIN[1][1] * 100, TAIL_TAPER[1][1][0] * 100, TAIL_TAPER[1][1][1] * 100,
                             TAIL_THIN[2][1] * 100, TAIL_TAPER[2][1][0] * 100, TAIL_TAPER[2][1][1] * 100,
                             TAIL_TIP_ROUND * 1000,
                             sum(1 for c in strands_ if c["blue"]), len({c["b"] for c in strands_ if c["blue"]}),
                             TAIL_SIDES[0][1], TAIL_SIDES[1][1]),
                "look_checks": tail_look,
                "end_in_motion": {"note": "the end's radial and tip checks in motion (as at rest: radial share at "
                                          "most %.2f, the proudest tip at most %.3f m, the most crowded at most %d), "
                                          "the tail skinned in the pose and seen from the camera named"
                                          % (TAIL_END_RADIAL[3], TAIL_TIP_PROUD, TAIL_TIP_CROWD[1]),
                                  "views": end_posed},
                "flick": "none for now (the lead's ruling)",
                "stream": "between asks, turn the joints so the chain trails downwind in the air (stream_wave.air: the "
                          "world wind minus Tassel's own velocity) with a travelling wave running root to tip, "
                          "stronger toward the tip, as in the idle clip",
                "stream_wave": {
                    "how": "the idle clip's numbers. k = 0 at tail.01 .. 1 at tail.20, t in seconds, w = the stream's "
                           "direction (air, below), in body space. base: the path rule of tail.point turning "
                           "rest_direction onto w (round the side for a big turn); in the game, the base on screen follows that "
                           "over pose_follow_s (air, below). phase = 2 pi (wave_hz t - "
                           "waves_along_tail k); joint k points along normalise(base_k + side_k A (a + b k) "
                           "sin(phase) + up_k A (a + b k) sin(phase / 2 + up_phase_rad)), with (a, b) from "
                           "side_swing_ab and "
                           "up_swing_ab and A = scale x fade: scale from the air's speed (air, below; 1 in the clips) "
                           "and fade = 1 - smoothstep(swing_fade_deg[0], swing_fade_deg[1], the larger of two whole "
                           "bends in deg: the base's on screen and the path rule's turn onto w (a whole bend is the "
                           "angle from rest_direction to its first joint plus the angles from each joint to the "
                           "next; in the clips the two are the same), so the swings shrink to nothing as the turn "
                           "nears 180 deg and stay faded while the base on screen catches up with a big turn (the "
                           "lead's ruling 18); side_k and up_k: tail.01's rest side, normalise(rest_direction x "
                           "+Y) (Tassel's left), carried along the base joint by joint, each joint turning the side "
                           "it gets from the joint before by the shortest turn from that joint's direction to its "
                           "own (from rest_direction for tail.01), then up_k = side_k x base_k: each joint's own "
                           "frame in the base pose, so the swings bend the plume across its own width whichever way "
                           "the base bends, never over its top or bottom, and nothing jumps near straight up or "
                           "down. Joint rotations come from "
                           "the directions with least twist: walking from tail.01 to the tip, each joint takes the "
                           "shortest turn from where its parent carried it to its own direction (all joints share "
                           "tail.01's rest frame). The wave repeats every 1 / wave_hz s and its up swing every 2 / "
                           "wave_hz s. The happy wiggle's swish is the same wave with A = swish_scale x fade (2 x "
                           "fade, in any air: the air's scale never shrinks the swish, the lead's ruling 19, while "
                           "the stream's wave keeps its small calm share) at swish_hz waves a second (2.5; its whole "
                           "period 0.8 s). Going into the swish and out of it, blend from the "
                           "pose on screen to the swish's (and back to the stream's) over swing_s, slerping each "
                           "joint's local rotation eased by smoothstep (3u^2 - 2u^3), as a change of side does; or "
                           "run the wave from one phase that accumulates its rate (phase += 2 pi hz dt), the rate "
                           "easing from wave_hz to 2.5 and the swings' size easing with it by smoothstep over swing_s "
                           "from the stream's A (scale x fade) to the swish's (2 x fade), and back out the same way, "
                           "so the tail never jumps (in calm air, where scale is air_calm_share, the swings grow 8 "
                           "times). An engine playing the happy_wiggle clip "
                           "crossfades into it and out of it the same way, over about swing_s, rather than cutting "
                           "to its first frame",
                    "air": "the lead's ruling: air = the world wind minus Tassel's own velocity (world space, m/s), "
                           "turned into body space every frame, so the tail trails behind as Tassel flies. The tail "
                           "follows a smoothed air a: each frame a moves 1 - exp(-3 dt / air_follow_s) of the way to "
                           "the air, so it catches up with a change of air over air_follow_s (95%%). The stream's "
                           "direction w: where tail.point's path rule points a joint that has made share "
                           "smoothstep(0, air_turn_mps, |a|) of the turn from rest_direction onto a's direction "
                           "(the path rule's f set to that share; round the side kept from last frame within the air "
                           "rule's own zone of the seam, air_side_zone_deg, widened to air_side_hold_zone_deg for "
                           "air_side_hold_s after each change of side, where pointing keeps side_zone_deg): "
                           "rest_direction in still air, a's direction from air_turn_mps on, and in between part of "
                           "the way round the side; keep the side from frame to frame as pointing does, outside "
                           "that zone the smoothed air's own side. So a weave or a wobbling path about straight "
                           "backward never wags the tail from side to side, and w goes round the side as the air "
                           "rises and never jumps across, even with the air straight against rest_direction (flying "
                           "backward); but a sudden change of air (a gust, a reversal) can still swing w most of "
                           "the way round in a frame or two, so the base is not put straight on the path rule's "
                           "turn onto w: the base on screen follows it. Each frame, each joint's local rotation is "
                           "slerped (the shorter way) 1 - exp(-3 dt / pose_follow_s) of the way from the base on "
                           "screen to the path rule's (starting on it), "
                           "the base's joint directions come from those rotations, and the wave (how, above) goes on "
                           "top, so the wave and the swish are not slowed. The two follows stack: the smoothed air "
                           "closes 95%% of a change over air_follow_s and the base 95%% of its gap to the rule's over "
                           "pose_follow_s, so the tail's base follows a change of air over about 0.8 s to 95%% (two "
                           "such lags in a row, 1 - e^(-x) (1 + x) with x = 3 t / 0.5 s, reach 95%% at x = 4.74, "
                           "0.79 s, and 63%% at x = 2.15, 0.36 s); with both at about 0.32 s the tail itself would "
                           "follow over about 0.5 s (the lead's call). When the side kept flips (the smoothed air "
                           "leaving the air rule's zone on the far side), the rule's pose blends from the pose on "
                           "screen at that moment to the new side's over swing_s by smoothstep (side_change), and "
                           "the pose follow goes on top of the blended target, so a crossing swings the tail round "
                           "behind Tassel over about swing_s, never across its face. Their fade (how, above) "
                           "takes the larger of two whole bends, the base's on screen and the path rule's turn "
                           "onto w, so the swings stay faded while the base catches up with a big change of air "
                           "(the lead's ruling 18). "
                           "The wave's scale = air_calm_share + "
                           "(1 - air_calm_share) smoothstep(0, air_full_mps, |a|): a small wave in calm air, all of "
                           "it by air_full_mps; the swish keeps its own scale (swish_scale) in any air (the lead's "
                           "ruling 19). The clips keep their fixed air (air_direction, scale 1), held in "
                           "body space. Flown by the kit at 30 fps, every frame tested against the head: Tassel "
                           "flying backward from still to %g m/s over %g s, the joints' ends move at most %.1f cm a "
                           "frame; sudden changes (still to 2 m/s backward at once, 2 m/s forward to 2 m/s backward "
                           "at once, a 3 m/s gust from behind, stopping at once from 1 m/s in a 1.2 m/s tailwind, "
                           "1.5 m/s toward Tassel's left to its right at once, flying backward at 2 m/s while a "
                           "drift to one side flips to the other, across the seam) at most %.1f cm a frame (with the "
                           "base put straight on the rule's, up to %.1f cm), no more than a blended change of side "
                           "(%.1f cm), which holds for changes of air up to %g m/s and for every crossing of the "
                           "seam (a %g m/s gust from behind, flown for the record, %.1f cm, and %.1f cm with the "
                           "swish on top); the sweeps' %d sudden changes of air flown with no swish, at most %.1f cm "
                           "a frame up to %g m/s and across the seam (across it %.1f cm), and up to %.1f cm at 4 m/s "
                           "(recorded); the tail meets the head in %d frames. With the swish on top of the following "
                           "base (from %s s into it at the start), the same flights meet the head in %d of %d "
                           "frames, its joints' ends moving at most %.1f cm a frame (in air up to %g m/s); and the "
                           "air rule keeps its side within %g deg of the seam, held out to %g deg for %g s after a "
                           "change of side, so a weaving flight backward changes side at most once a crossing "
                           "(flown: %s); and the kit's sweeps fly %d sudden changes of air at %s m/s (from the clips' air "
                           "to %d directions over the sphere and back, each of those to its opposite, and across the "
                           "seam at %d pitches, from %s deg off it on one side to as far on the other, both ways, "
                           "and from on it to the far side) with the swish on top from %s s into it, testing frames "
                           "1 to %d after each change: the tail meets the head in %d of those %d poses, its "
                           "smallest triangle keeps %.0f%% of its rest area and it bends at most %.1f deg a joint" % (
                               flight["flight"]["top_mps"], flight["flight"]["ramp_s"],
                               100 * flight["ramp_step_max_m"], 100 * flight["sudden_step_max_m"],
                               100 * flight["sudden_unfollowed_step_max_m"], 100 * flight["side_change_step_m"],
                               AIR_STEP_HOLD_MPS, AIR_GUST_RECORD, 100 * rec_["step_max_m"],
                               100 * rec_["swish_step_max_m"], sudden_steps["changes"],
                               100 * sudden_steps["step_max_m"], AIR_STEP_HOLD_MPS,
                               100 * sudden_steps["seam_step_max_m"], 100 * sudden_steps["record_step_max_m"],
                               flight["frames_hit"],
                               " and ".join(f"{x:g}" for x in flight["swish"]["from_s"]),
                               flight["swish"]["frames_hit"], flight["swish"]["frames"],
                               100 * flight["swish"]["step_max_held_m"], AIR_STEP_HOLD_MPS, AIR_SIDE_HOLD[0],
                               AIR_SIDE_HOLD[2], AIR_SIDE_HOLD[1],
                               "; ".join(f"{k.replace('weaving: ', '')} ({v['flips']} change(s) for "
                                         f"{v['crossings']} crossing(s))"
                                         for k, v in flight["weave"]["flights"].items()),
                               sw_f["changes"], " and ".join(f"{x:g}" for x in sw_f["air_mps"]), sw_f["directions"],
                               len(SEAM_PITCH_DEG), ", ".join(f"{x:g}" for x in sw_f["seam_off_deg"]),
                               " and ".join(f"{x:g}" for x in sw_f["swish_from_s"]), sw_f["frames"],
                               sw_r["poses_hit"], sw_r["poses"], 100 * sw_r["tri_min"], sw_f["joint_deg_max"]),
                    "air_follow_s": AIR_FOLLOW_S,
                    "pose_follow_s": AIR_POSE_FOLLOW_S,
                    "air_calm_share": AIR_CALM_SHARE,
                    "air_full_mps": AIR_FULL_MPS,
                    "air_turn_mps": AIR_TURN_MPS,
                    "air_direction": to_gltf(unit(STREAM_AIR)),
                    "air_direction_note": "where the air goes past Tassel in the clips (straight back and a little "
                                          "down); in the game it is the air above",
                    "wave_hz": STREAM_HZ,
                    "waves_along_tail": STREAM_WAVES,
                    "side_swing_ab": list(STREAM_SIDE),
                    "up_swing_ab": list(STREAM_UP),
                    "up_phase_rad": STREAM_UP_PHASE,
                    "swing_fade_deg": list(SWING_FADE_DEG),
                    "swish_scale": SWISH[0],
                    "swish_hz": SWISH[1],
                    "side_zone_deg": SIDE_ZONE_DEG,
                    "air_side_zone_deg": AIR_SIDE_HOLD[0],
                    "air_side_hold_s": AIR_SIDE_HOLD[1],
                    "air_side_hold_zone_deg": AIR_SIDE_HOLD[2],
                    "side_change": side_change_text},
                "point": {
                    "how": "the path rule, in body space. B = rest_direction with its +Y part removed, normalised "
                           "(straight back, level); L = B x +Y (Tassel's left of it); up = +Y. A direction v's "
                           "heading: yaw = atan2(v.L, v.B) (positive round Tassel's left), pitch = asin(v.up); the "
                           "goal's are yaw_g and pitch_g, rest_direction's pitch is pitch0. Big turns go round "
                           "Tassel's side, never over the cap or in front of the face: the turn is yaw_g itself, round "
                           "the side the goal lies on, except within side_zone_deg of the seam (|yaw_g| > 180 - "
                           "side_zone_deg: %s, at every pitch), "
                           "where it goes round the side kept from last frame (Tassel's left to start): yaw = yaw_g, "
                           "or yaw_g + 360 deg x side when yaw_g lies on the other side, up to %.0f deg. The side to "
                           "keep for the next frame: outside the zone, the goal's own (the sign of yaw_g); inside it, "
                           "the side kept. The bend: joint i (tail.01 = 1) has made share f = min(i / bend_joints, 1) "
                           "of the turn. With w = smoothstep(pitch_yaw_order_deg[0], pitch_yaw_order_deg[1], "
                           "|pitch_g|), f1 = 1 - w (1 - pitch_first_share) and f2 = w pitch_first_share, its pitch = "
                           "pitch0 + (pitch_g - pitch0) min(f / f1, 1) and its yaw = yaw clamp((f - f2) / (1 - f2), "
                           "0, 1), and it points along cos(pitch) (cos(yaw) B + sin(yaw) L) + sin(pitch) up: toward "
                           "a goal near level it turns and tips together; toward one high above or far below it tips "
                           "first and turns at the end, where turning hardly moves it (so nothing jumps at straight "
                           "up or down). Steep goals lift instead: with q = 1 - smoothstep(pole_deg[0], pole_deg[1], "
                           "|pitch_g|), when q < 1 joint i's lift is rest_direction turned toward the goal about "
                           "normalise(rest_direction x goal) (L when they are parallel) by f of the angle "
                           "between them, and its direction is the lift slerped toward the direction above by q: a "
                           "goal steeper than pole_deg[1] only lifts, in one even arc behind the head, and between the "
                           "two the rules blend. tail.%02d .. tail.20 point straight at the goal. The largest turn "
                           "(the whole bend: the angle from rest_direction to tail.01 plus the angles from each joint "
                           "to the next, as the kit's sweep measures it) is about %.0f deg, at most about %.0f deg a "
                           "joint; with the overshoot about %.0f deg, at most about %.0f deg a joint. "
                           "Joint rotations come from the "
                           "directions with least twist, as in stream_wave. Streaming to pointing: blend each joint's "
                           "local rotation (slerp, the shorter way) from the stream's pose (still running under the "
                           "blend) to the point's over swing_s by f(u) = 3u^2 - 2u^3 + k (u^3 - u^2), u = time / "
                           "swing_s, k = swing_s a c (arrival_k, %.3f): f(0) = 0, f(1) = 1, f'(0) = 0 and f'(1) = k, "
                           "so the tail reaches the goal moving at the speed the overshoot starts at and carries "
                           "straight on into it, with no stop and no hitch. After arriving, the overshoot carries the "
                           "same slerp on past the point's pose: each joint's local rotation = slerp(S, P, 1 + a "
                           "e^(-b t) sin(c t)), S the pose the swing came from, held from the arrival on: the "
                           "stream's pose at the moment of arriving when it came from streaming (the stream ran on "
                           "under the blend), and the pose on screen when the blend began when it came from a pose "
                           "held still (a new goal while pointing: the old point's pose, or wherever the tail was "
                           "when the new blend started), so the overshoot carries on along the line the tail swung "
                           "in; P "
                           "the point's pose, t in seconds from the arrival, (a, b, c) = overshoot_abc; slerp(S, P, x) "
                           "= S (S^-1 P)^x, the shorter way, so past x = 1 it turns on beyond P the way it came, then "
                           "settles on P (the slerp must go past 1: three.js's Quaternion.slerp does; Unity's "
                           "Quaternion.Slerp stops at 1, so use Quaternion.SlerpUnclamped there; elsewhere compute "
                           "S (S^-1 P)^x). Pointing back to streaming, and a change of side, blend the same way eased "
                           "by smoothstep (3u^2 - 2u^3). The point clip does exactly this, and the kit checks the "
                           "arrival for it and for %d airs x %d goals over the sphere: the tip's step in the frame "
                           "after arriving is %g to %g times the step in the frame before it (the clip's: %.2f). "
                           "Held, the end must read from the play cameras (the lead's ruling 17): a soft rounded "
                           "tuft beyond the head's outline, pointing on screen the goal's way, never curled back "
                           "toward the knot. So the bend is shared evenly over the first bend_joints joints and the "
                           "end section runs straight at the goal, never turning back past it. The kit checks the "
                           "held pose toward a sphere of goals (every 45 deg round, level and 30 and 60 deg up and "
                           "down, and straight up and down), seen from "
                           "the third-person camera 4 m behind (from 150, 160 and 180 deg round on Tassel's left and "
                           "150 and 160 on its right, 25 and 40 deg up), "
                           "behind-right at 2.5 m, the front at 2 m, above at 2 m and straight above, the way a child "
                           "reads it: wherever the goal is not within %.0f deg of the view's axis, the end's "
                           "direction on screen (from the middle of the end section's first 2 cm to the middle of the "
                           "tail's last 2 cm, as the camera projects them) within %.0f deg of the goal's way on screen "
                           "(from the head's middle toward the goal), the way from the "
                           "head's middle to the end tuft's middle (the tail past %.2f m along it at rest) on screen "
                           "within %.0f deg of the goal's way (so the end lies on the goal's side of the head), the "
                           "end section (tail.%02d's end to the tip) at least "
                           "%.2f times as long on screen as the plume is thick across it or the tail's farthest point "
                           "from the stem's mouth within %.0f deg of the goal's way (the farthest point: the middle of "
                           "the tail's farthest %.0f%% of points on screen), the end section pointing more "
                           "than %.0f deg away from the head's middle (never curled back), and the tip beyond the "
                           "head's outline or in front of it; near the axis, the farthest point within %.0f deg reads, "
                           "beyond %.0f deg (pointing away from the goal's side of the head) fails, and between them "
                           "the view is logged as unreadable with the pending ones (the tail comes at the camera); and "
                           "neighbouring goals' silhouettes overlapping less than %.1f from every camera (at most "
                           "%.2f; the end pointing at most %.1f deg off and lying at most %.1f deg off in %d judged "
                           "views). A goal within %.0f deg of "
                           "straight ahead does not read from behind (a 0.3 m tail turning 180 deg round a 0.11 m "
                           "head ends beside the bead, and no share of the bend within the path rule changes that), "
                           "and goals off the horizon do not read from every camera (one rising toward a goal above "
                           "comes toward the cameras behind and lies low on screen): their numbers are logged as "
                           "pending the lead's decision, not failed, and how Tassel points at a goal in front of it "
                           "or off the horizon is that decision (the kit measures the critics' three options for the "
                           "goal ahead from the same cameras: held_views.options). The level goals more than that off "
                           "ahead read in every judged view, from all %d cameras but in %d view(s) near a camera's "
                           "axis, unreadable there (%s)" % (
                               seam_text, 180 + SIDE_ZONE_DEG, POINT_BEND_JOINTS, turns["turn_plain_deg"],
                               turns["joint_plain_deg"], turns["turn_deg"], turns["joint_deg"],
                               POINT_SWING_S * POINT_OVERSHOOT[0] * POINT_OVERSHOOT[2],
                               arrival["airs"], arrival["goals"], arrival["range"][0], arrival["range"][1],
                               arrival["clip"]["ratio"], HELD_AXIS_DEG, HELD_DIR_DEG, HELD_END, HELD_ERR_DEG,
                               POINT_BEND_JOINTS,
                               HELD_READ[0], HELD_READ[1], 100 * HELD_FAR_SHARE, HELD_CURL, HELD_FAR[1], HELD_FAR[2],
                               HELD_IOU, held["iou_max_held"],
                               held["worst_end_dir_err_deg"], held["worst_tuft_err_deg"], held["judged"],
                               HELD_PENDING, len(HELD_CAMS), len(held["unreadable"]),
                               "; ".join(u.split(":")[0] for u in held["unreadable"]) or "none"),
                    "bend_joints": POINT_BEND_JOINTS,
                    "side_zone_deg": SIDE_ZONE_DEG,
                    "default_side": to_gltf(unit(DEFAULT_SIDE)),
                    "pitch_yaw_order_deg": list(YAW_SEQ_DEG),
                    "pitch_first_share": YAW_SEQ_SPLIT,
                    "pole_deg": list(POLE_DEG),
                    "swing_s": POINT_SWING_S,
                    "arrival_k": round(POINT_SWING_S * POINT_OVERSHOOT[0] * POINT_OVERSHOOT[2], 4),
                    "overshoot_abc": list(POINT_OVERSHOOT),
                    "held_views": {"goals": list(HELD_GOALS), "cameras": list(HELD_CAMS),
                                   "end_dir_err_max_deg": HELD_DIR_DEG,
                                   "tuft_err_max_deg": HELD_ERR_DEG, "goal_off_view_axis_min_deg": HELD_AXIS_DEG,
                                   "end_over_thickness_min": HELD_READ[0], "far_point_err_max_deg": HELD_READ[1],
                                   "near_axis_far_point_err_max_deg": HELD_FAR[1],
                                   "near_axis_wrong_way_deg": HELD_FAR[2], "far_point_share": HELD_FAR_SHARE,
                                   "unreadable_near_axis": held["unreadable"], "curl_min_deg": HELD_CURL,
                                   "neighbour_overlap_max": HELD_IOU,
                                   "worst_end_dir_err_deg": held["worst_end_dir_err_deg"],
                                   "worst_end_dir_err_pending_deg": held["worst_end_dir_err_pending_deg"],
                                   "worst_tuft_err_deg": held["worst_tuft_err_deg"], "views_judged": held["judged"],
                                   "neighbour_overlap_worst": held["iou_max_held"],
                                   "pending_goals_within_deg_of_ahead": HELD_PENDING,
                                   "pending_goals_off_horizon_deg": HELD_PENDING_OFF,
                                   "goals_judged": held["goals_judged"], "goals_pending": held["goals_pending"],
                                   "views_reading_by_goal": {gn: gv["reads_in"] for gn, gv in held["goals"].items()},
                                   "pending_misses": len(held["pending"]),
                                   "options": {
                                       "note": "for the goal ahead (pending the lead's decision; none adopted), each "
                                               "measured by the held measures from the critics' ten play cameras "
                                               "(the first ten above): a, Tassel moves first (the cameras left in "
                                               "place); b, the gaze carries the point with a short dart while the "
                                               "tail streams behind; c, the camera swung round for the point (4 m, "
                                               "25 deg up, these az)",
                                       "a_move_first": {k: {"reads_in_views": v["reads_in"], "judged": v["judged"],
                                                            "reads_judged": v["reads_judged"]}
                                                        for k, v in held_opts["a"].items()},
                                       "b_gaze_dart": {"dart_m": HELD_OPT_DART[0],
                                                       "eyes_show_in_views": held_opts["b"]["eyes_show_in"],
                                                       "dart_moves_head_half_radius_in_views":
                                                           held_opts["b"]["dart_over_half_radius_in"],
                                                       "tail_trails_in_views": held_opts["b"]["trail_reads_in"]},
                                       "c_camera_reframed": {k: v["reads"] for k, v in held_opts["c"].items()}}},
                    "side_change": side_change_text,
                    "checked": checked_text},
                "reads_as": "to read where the tail points (as a child sees it), take the direction from the end of "
                            "tail.%02d to the tip of tail.20 in world space (the straight stretch after the bend), not "
                            "the goal the code aimed at" % POINT_BEND_JOINTS,
                "engine_notes": tail_bounds_note(sweep["reach"]),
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
                         "aim": "the lead's ruling: one shared gaze, as the clips do. Take the target's direction d "
                                "from the midpoint of the two eyeballs' centres, in body's space (the eyes ride on "
                                "body: +Z straight ahead, +X Tassel's left, +Y up), every frame after any bob, sway or "
                                "turn of body and tassel: yaw = atan2(d.x, d.z) (positive toward Tassel's "
                                "left), pitch = atan2(-d.y, hypot(d.x, d.z)) (positive down). Within look_limit_deg "
                                "(sqrt(yaw^2 + pitch^2)), both eyeballs turn by that "
                                "same yaw and pitch from their rest turns (rotation = rest x yaw x pitch). Past it, "
                                "the eyes hold the limit in the target's direction (yaw and pitch scaled down to "
                                "look_limit_deg) and code turns tassel by the remaining yaw and pitch past the "
                                "limit. The rest gaze "
                                "stays as built (each eye %.0f deg out from straight ahead): it is not re-centred" % (
                                    math.degrees(math.atan2(abs(eb['L'].z[0]), -eb['L'].z[1])) - EYE["rest_turn_deg"]),
                         "clips_aim": "the clips give both eyeballs the same yaw and pitch from their rest turns, as "
                                      "aim does"},
                "blink": {"node": "eyelid.L / eyelid.R, turning about local +X",
                          "open_deg": 0.0, "closed_deg": EYE["lid_open_deg"],
                          "close_s": BLINK["close_s"], "hold_s": round(BLINK["hold_s"], 4), "open_s": BLINK["open_s"],
                          "ease": "the close and the open each eased by smoothstep (3u^2 - 2u^3)",
                          "note": "at rest the lid sits open, hidden inside the rim; turning it closed_deg about +X "
                                  "brings it down over the eyeball, under the glass, and back"},
            },
            "engine_notes": {"names": ENGINE_NAMES_NOTE, "tail_bounds": tail_bounds_note(sweep["reach"]),
                             "clips": ENGINE_CLIPS_NOTE,
                             "slerp": ENGINE_SLERP_NOTE},
            "glow": {"material": "tassel_thread", "emissive_texture": "tassel_glow", "emissive_factor": THREAD_GLOW,
                     "note": "the knot, its wraps and the tail glow softly from within: emissive = their own glow "
                             "map x %.2f, no light needed. On the knot and its wraps the glow lies in the grooves "
                             "between plies and turns (from the occlusion baked off Tripo's full-detail model, "
                             "softened over about 0.6 mm), up to %d%% of the warm cream-gold deep in a groove and "
                             "%d%% on the crowns, so in sun the ropes keep their light and shade and in shade the "
                             "grooves glow warm (peak luminance about %.2f); on the tail's yarn %d%% outside its "
                             "grooves, all of it in them, pale blue on the pale-blue strands, the strands inside the "
                             "outer shell at %d%% of that and the hidden core at %d%% where it lies deep, more near the "
                             "strands' outline (its colour shaded alike, so the gaps between the outer locks read as "
                             "soft shade). The brass (tassel_body) "
                             "has a faint warm glow of its own, a little more where the bead meets the ropes, as if lit "
                             "by them (emissive_texture tassel_glow, factor 1: at most %.3f of a warm orange)" % (
                                 THREAD_GLOW, round(100 * KNOT_GLOW_SCALE), round(100 * KNOT_GLOW_FLOOR),
                                 THREAD_GLOW * KNOT_GLOW_SCALE * float(np.array(srgb2lin(GLOW_SRGB)) @
                                                                       np.array((0.2126, 0.7152, 0.0722))),
                                 round(100 * GLOW_FLOOR), round(100 * TAIL_COL_SHADE[TAIL_UV_COLS[1][1]]),
                                 round(100 * TAIL_CORE_SHADE[0]), BRASS_GLOW[0] + BRASS_GLOW[1])},
            "materials": {"tassel_body": "brass bead, cap, rims, lids, stem with its flange, the mouth's inside "
                                         "and the eyeballs (opaque; a faint warm emissive map)",
                          "tassel_thread": "knot with its wraps and the caps on its holes, the plug (the deep shade "
                                           "between ropes), and the tail (opaque, soft emissive)",
                          "tassel_glass": "the two lenses (alpha blend: draw after opaque things)"},
            "clips": {"reference_only": True,
                      "note": "reference clips: engines move the parts by code; these only show the intended motion. "
                              "The tail in them follows tail.stream_wave and tail.point with a fixed air "
                              "(stream_wave.air_direction, scale 1) held in body space, as if the wind turned with "
                              "body; code turns the world air into body space every frame instead, so its tail differs "
                              "from a clip's while body sways. What each keys: idle body (bob and sway) and the tail's "
                              "joints; point body's bob, both eyeballs and the tail's joints; blink only the two lids; "
                              "look_left_right body, both eyeballs and the tail's joints; happy_wiggle body, both lids "
                              "and the tail's joints. A clip that keys the tail also carries tail.root and every joint's "
                              "translation and scale, constant at their rest values (Blender's exporter writes every "
                              "channel of a keyed skeleton): layered over another clip, it holds those. Play point, "
                              "blink and happy_wiggle once and hold their last frame (three.js: setLoop(LoopOnce) "
                              "with clampWhenFinished = true); idle and look_left_right loop. Crossfade into "
                              "happy_wiggle (and out of it) over about tail.point.swing_s rather than cutting "
                              "(engine_notes.clips)",
                      "fps": FPS, **{k: {"seconds": v["seconds"], "loop": v["loop"], "what": v["what"],
                                         "keys": list(v["keys"])} for k, v in CLIPS.items()}},
            "triangles": n_file,
            "built_by": "tools/art/tassel_kit.py",
            "sources": ["art/3d/source/tripo/tassel/low/tripo-out/tassel-low-decimate-9c04881e/model.glb",
                        "art/3d/source/tripo/tassel/segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb",
                        "art/3d/source/tripo/tassel/tripo-out/tassel-hi-5c91f107/model.glb"],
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
                           "loop": bool(CLIPS[a.get("name")]["loop"]) if a.get("name") in CLIPS else None,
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
             "validate": val, "tail": {"profile": tl["profile"], "fullest": tl["fullest"], "side": tl["side"],
                                       "look_checks": tail_look},
             "tail_checks": {"clips": clip_report, "sweep": sweep, "zone_snaps": snaps, "arrival": arrival,
                             "held": {"pending": held["pending"], "options": held_opts}, "end_in_motion": end_posed,
                             "flight": flight, "rest": {k: (sorted(v) if isinstance(v, set) else v)
                                                        for k, v in m_rest.items()}},
             "tail_pieces": tl["pieces"], "visibility": vis, "knot_holes_closed": holes_closed,
             "knot_pressed": pressed, "problems": PROBLEMS, "log": LOG}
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
        r_rest(objs, js)    # what the clip doesn't key stays at rest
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
    lu = nt.nodes.new("ShaderNodeMath")              # the blue strip is the region u0 < u < u1 (v above v0)
    lu.operation = "LESS_THAN"
    lu.inputs[1].default_value = REG_BLUE[2]
    mu = nt.nodes.new("ShaderNodeMath")
    mu.operation = "MULTIPLY"
    mu2 = nt.nodes.new("ShaderNodeMath")
    mu2.operation = "MULTIPLY"
    nt.links.new(tco.outputs["UV"], sep.inputs[0])
    nt.links.new(sep.outputs[0], gu.inputs[0])
    nt.links.new(sep.outputs[0], lu.inputs[0])
    nt.links.new(sep.outputs[1], gv.inputs[0])
    nt.links.new(gu.outputs[0], mu.inputs[0])
    nt.links.new(gv.outputs[0], mu.inputs[1])
    nt.links.new(mu.outputs[0], mu2.inputs[0])
    nt.links.new(lu.outputs[0], mu2.inputs[1])
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    nt.links.new(mu2.outputs[0], em.inputs["Strength"])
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
    log("problems:", PROBLEMS if PROBLEMS else "none", "| pending the lead's decision: %d held-point view(s) or "
        "pair(s) miss (goals within %.0f deg of straight ahead or off the horizon, and views near a camera's axis "
        "that can't be read; listed below, not failed)" % (len(HELD_PENDING_SEEN), HELD_PENDING))
    for p_ in HELD_PENDING_SEEN:
        log("pending:", p_)
    sys.exit(1 if PROBLEMS else 0)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except BaseException:      # Blender itself exits 0 after a script's error: a crash must fail the build too
        import traceback
        traceback.print_exc()
        log("problems: the kit stopped with an error (above)")
        sys.exit(1)
