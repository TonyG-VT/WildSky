"""Natural, living hands for Aetherwild's characters on Tripo rig v3.0 (15 finger bones per hand).

The user's words (docs/decisions.md), which this module serves:
  "When working on the rigging, movements and skeleton of the characters make sure to do their hands/finger as
  well / its important to look real and interact with the environment around them. / Also, the hands and
  fingers should have a natural bend or curve in them, like a natural human. Nobody's hands are perfectly
  straight all the time. That's forced. Where a natural curve is, where a natural resting point of the hand sits"

What it gives (Blender 5.2, run headless with --factory-startup; tools/art/character_kit.py imports it):

  rig = analyze(arm, final_height)   Measures both hands from the skeleton and the skinned mesh: each finger's
                                     joint centres, segment lengths and thickness, the palm, and each joint's
                                     flexion and spread axes (checked by turning each bone a little and seeing
                                     that the fingertip moves toward the palm). Works for any rig-v3.0 hand size.
  fix_pivots(arm, final_height)      Moves the finger joints to where the knuckles are (into the palm when a
                                     rig puts them out in the fingers) and mirrors them between the hands.
  fix_weights(arm, rig)              Cleans the hand's skin weights: coincident vertices (glTF's split copies)
                                     get one set of weights, stray weight from other fingers is moved to the
                                     finger's own bones, and the four fingers' joint creases are re-blended
                                     for the least stretch (_relax_hand_weights). Returns a report.
  check_twin_weights(arm, meshes)    Stops a build whose coincident skin vertices would tear apart.
  apply(arm, action, behavior=None, rig=rig)
                                     Bakes finger rotation keys (and, for contacts, the wrist) into an action, on
                                     the action's own key times: a natural base hand shape, overlapping secondary
                                     motion driven by the hand's real motion in that action (the fingers follow a
                                     fraction of a second behind), a slow living drift, kept-and-cleaned mocap
                                     finger motion where the clip has it, and contact shapes (flat press, clap,
                                     bar grip, chalk pinch, ground). Cyclic clips stay seamless (first frame ==
                                     last frame). The behaviour comes from BEHAVIORS by action name, or is worked
                                     out automatically for unknown actions. Besides the fingers it changes:
                                     the upper arms, by the keep-out turn (clear_body, below) and by the clap
                                     meet (a few degrees where clapping palms would miss); the hand bones, for
                                     palm_forward behaviours (the push); the forearm twist bones, which take a
                                     share of the wrist's twist (keeping the hand where it was).
  clear_body(arm, action, rig=rig)   Keeps each hand out of the character's own body, clothes and props (the
                                     Skywright's satchel, Rafi's pocketed oil can and brush, the hair, a raised
                                     knee) and above the ground by turning the upper arm at the shoulder by the
                                     least that clears the hand, eased in and out: the arm rests against the
                                     bag instead of passing into it. apply() runs it (behaviour clear=False
                                     turns it off; the chalk actions have it off). Returns what it changed.
  body_sinking(arm, action, rig=rig) How deep each hand sinks into the rest of the character (cm), for checks.
  add_pose_actions(arm, rig)         Short finger-only clips for engines to layer on any body clip with a finger
                                     mask: hand_relaxed, hand_open, hand_soft_fist, hand_grip, hand_flat_press,
                                     hand_pinch, hand_point, hand_cup. Returns the new actions.
  add_sockets(arm, rig)              Adds L/R_PalmSocket and L/R_PinchSocket bones (see Sockets below).

Anatomy the poses follow (degrees; MCP = knuckle, PIPJ = middle joint, DIP = end joint):
  relaxed  index 20/30/12, middle 25/35/15, ring 30/40/17, pinky 35/45/20 (the finger cascade); thumb slightly
           flexed and turned toward the palm, its pad beside the index finger's middle segment; small spread,
           a little more at the pinky; fingers converge slightly as they curl. Never a straight finger.
  limits   MCP flexion <= 90, PIPJ <= 100, DIP <= 80; hyperextension only at the MCP and only under pressure
           (<= 15); spread only at the MCP; no sideways bend at PIPJ/DIP and no twist along a finger (the mocap's
           twists and side bends are removed).
  Left and right hands differ by a few degrees, and no two fingers move in lockstep.

Sockets: non-deforming bones with no skin weights, parented to the hand bones, for props and hand IK.
  L_PalmSocket, R_PalmSocket   head at the centre of the palm's skin surface (in the bind pose).
  L_PinchSocket, R_PinchSocket head where the thumb, index and middle fingertips meet in hand_pinch
                               (the middle of a held chalk stick or bead).
  Axes in Blender (bone space):  +Y (head to tail): PalmSocket along the hand toward the middle fingertip;
                                 PinchSocket along the held stick, pointing out of the fingertips.
                                 +Z: out of the palm (the side a held object is on).
                                 +X = Y x Z: toward the thumb side on the right hand, the little-finger side
                                 on the left hand (the hands are mirror images).
  Axes in the exported glTF:    the same: Blender's glTF exporter keeps each bone's local axes as its
                                 node's local axes (checked 2026-10-26 by exporting and comparing), so the
                                 socket node's +Y points toward the fingertips (PalmSocket) or out along the
                                 held stick (PinchSocket), its +Z out of the palm, its +X = Y x Z. A prop
                                 made with its length along +Y and its top along +Z sits right when parented
                                 to the socket with no offset. The exporter lists the sockets among the
                                 skin's joints (with no weights, so they move nothing); they are only kept
                                 while the export writes all bones (export_def_bones off, the default).

Usage from tools/art/character_kit.py, after `actions = list(bpy.data.actions)` and make_push, before the NLA
tracks (the chalk lines only for a character with tools/art/gestures.py's chalk actions, in the order
gestures.py documents):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import hands
    hands.fix_pivots(arm, final_height=args.height)
    rig = hands.analyze(arm, final_height=args.height)
    hands.fix_weights(arm, rig)
    for act in actions:                            # Tripo's clips and the push
        hands.apply(arm, act, rig=rig)
    # import gestures
    # gestures.CHALK.update(hands.chalk_spec(rig))
    # chalk = gestures.make_chalk_actions(arm, height=args.height)
    # for act in chalk:
    #     hands.apply(arm, act, behavior=dict(hands.behavior_for(act.name), clear=False), rig=rig)
    # actions += chalk
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)
    hands.check_twin_weights(arm, meshes)          # before export
Tripo's keys are 30 frames a second apart; set the scene to 30 fps (scene.render.fps = 30, fps_base = 1)
before importing, or the exporter's whole-frame samples miss each loop's last key and loops pop at the seam.
"""
import collections
import math
import zlib

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

DIGITS = ("Thumb", "Index", "Mid", "Ring", "Pinky")
FINGERS = DIGITS[1:]
SIDES = ("L", "R")
POSE_NAMES = ("relaxed", "open", "soft_fist", "grip", "flat_press", "pinch", "point", "cup")
SOCKETS = ("PalmSocket", "PinchSocket")

# Joint limits (degrees). Spread is measured from the hand's long axis in the palm plane, + toward the thumb.
LIM = dict(mcp=(-15.0, 90.0), pip=(0.0, 100.0), dip=(0.0, 80.0), spread=(-25.0, 25.0),
           t_mcp=(-5.0, 60.0), t_ip=(0.0, 80.0), t_cf=(-30.0, 55.0), t_ca=(-25.0, 60.0), t_cr=(-35.0, 50.0))
THUMB_MARGIN = 5.0   # degrees the thumb's base stays inside its limits (a thumb pinned on a limit looks locked)
PRESS_THUMB_MARGIN = 1.0   # pressed flat on a surface, the thumb's base goes nearer its limits, and its
PRESS_THUMB_LIM = dict(t_cf=(-40.0, 55.0), t_ca=(-40.0, 60.0))   # metacarpal back into the palm's plane
# "No finger is ever perfectly straight": outside a press every joint keeps at least the open hand's softest
# bend (MCP 5, PIPJ 10, DIP 5), and the end joint at least DIP_TIE of the middle joint, so an opening hand never
# goes flat at the fingertips while its middle joints are still bent.
MIN_FLEX = dict(mcp=5.0, pip=10.0, dip=5.0, t_mcp=5.0, t_ip=8.0)
DIP_TIE = 0.45
PRESS_MIN = dict(mcp=-12.0, pip=2.0, dip=1.0, t_mcp=-5.0, t_ip=2.0)  # under pressure (a palm on a surface): the
                                                                     # MCP may hyperextend, the middle and end
                                                                     # joints lie almost flat on the surface

# Convergence of curling fingers toward the thumb's base (degrees the flexion axis is tilted)
CONVERGE = dict(Index=0.0, Mid=2.0, Ring=4.0, Pinky=7.0)
# Secondary motion: natural frequency (Hz) and gain per finger, and how it spreads over MCP, PIPJ, DIP
SEC_FREQ = dict(Thumb=3.6, Index=3.4, Mid=3.15, Ring=2.95, Pinky=2.75)
SEC_GAIN = dict(Thumb=0.35, Index=0.75, Mid=0.9, Ring=1.0, Pinky=1.15)
SEC_JOINT = (0.45, 0.8, 1.0)
SEC_ZETA = 0.62
SEC_A0 = 3.0       # body heights / s^2 at which the drive starts to saturate
SEC_DEG = 3.0      # degrees of finger lag per (body height / s^2), before saturation
# Per-digit delay (seconds) of the overlapping action and of every change of hand shape, so no two fingers
# move in lockstep: the index leads and each finger further out follows about a frame later (0.035 s at
# 30 fps), a ripple across the hand; within each finger the middle and end joints trail the knuckle
# (JOINT_LAG, seconds), so a curl rolls from the knuckle to the tip. Each finger's spring also has its own
# frequency, within SEC_FREQ_SPREAD of its SEC_FREQ.
RIPPLE = dict(Thumb=0.03, Index=0.0, Mid=0.035, Ring=0.07, Pinky=0.105)
JOINT_LAG = (0.0, 0.035, 0.06)
SEC_FREQ_SPREAD = 0.12
STAGGER_SCALE = dict(mocap=0.0, clap=0.35)   # share of RIPPLE applied to a mode's changes of shape (default 1)

# What each action's hands do. Modes per hand: relaxed, open, soft_fist, flat_press, pinch, grip, auto (open
# when the hand is raised and moving fast, relaxed otherwise), raise_open (open whenever raised), clap (palms
# flatten as they meet; with both hands in clap mode the upper arms are also turned a degree or two at each
# clap so the skin of the two hands really touches, see _clap_meet; meet=False switches that off), ground
# (brace while falling, press flat on the ground once down), mocap (keep and clean
# the clip's own finger motion around the relaxed shape), mocap_grip (the clip's own grip timing, mapped onto a
# clean open hand and a clean bar grip). sec = secondary motion strength, alive = slow drift strength,
# cyclic = the clip loops (first frame must equal last), wrist = "palm_forward" turns the palms to face a
# surface in front, keep = how much of the clip's own finger motion to keep on top of the base, clear = turn
# the arms so the hands stay out of the character's own body, clothes and props (clear_body; default
# CLEAR_BODY), meet = close the gap between clapping palms (default: on when both hands are in clap mode).
BEHAVIORS = {
    # Skywright (Tripo presets) and Rafi's v3.0 clips
    "walk": dict(L="relaxed", R="relaxed", sec=1.0, alive=0.6, cyclic=True),
    "run": dict(L="soft_fist", R="soft_fist", sec=0.6, alive=0.3, cyclic=True),
    "idle": dict(L="mocap", R="mocap", sec=0.6, alive=0.0, cyclic=True, keep=1.0),
    "turn": dict(L="relaxed", R="relaxed", sec=1.0, alive=0.5, cyclic=False),
    "jump": dict(L="auto", R="auto", sec=0.9, alive=0.3, cyclic=False),
    "fall": dict(L="ground", R="ground", sec=0.8, alive=0.4, cyclic=False, contact="ground"),
    "climb": dict(L="mocap_grip", R="mocap_grip", sec=0.8, alive=0.0, cyclic=True, keep=0.5, contact="ledge",
                  ledge=1.335),
    "push": dict(L="flat_press", R="flat_press", sec=0.2, alive=0.35, cyclic=True, contact="wall", pulse=(2.0, 3.0)),
    # Rafi's clips retargeted from rig v1.0 (no finger keys of their own)
    "cheer": dict(L="auto", R="auto", sec=1.0, alive=0.5, cyclic=True),
    "clap": dict(L="clap", R="clap", sec=0.8, alive=0.4, cyclic=True),
    # greet_01 raises the right hand and wave_goodbye_01 (seated) the left one in Rafi's file; raise_open on
    # both hands opens whichever hand rises and leaves the other relaxed
    "greet_01": dict(L="raise_open", R="raise_open", sec=1.0, alive=0.5, cyclic=False),
    "look_around": dict(L="relaxed", R="relaxed", sec=0.8, alive=1.0, cyclic=True),
    "standing_relax": dict(L="relaxed", R="relaxed", sec=0.8, alive=1.0, cyclic=True),
    "victory_celebration": dict(L="auto", R="auto", sec=1.0, alive=0.5, cyclic=True),
    "wave_goodbye_01": dict(L="raise_open", R="raise_open", sec=1.0, alive=0.8, cyclic=True),
    # Rafi chalking tally marks on the board with his right hand (gestures.py). No keep-out turn: IK already
    # keeps those arms off his body, and a turn could pull the chalk off its strokes. ends="idle": both hands
    # start and end on the idle's first frame, the right one closing into the pinch during the reach and
    # opening on the way back (the action's chalk_pinch_s, see _ease_ends).
    "chalk_mark": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear=False, ends="idle"),
    "chalk_cross": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear=False, ends="idle"),
    "chalk_write": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear=False, ends="idle"),
}
DEFAULT_BEHAVIOR = dict(L="auto", R="auto", sec=1.0, alive=0.6, cyclic=None)
# Digits that close on a held object in a mode: their overlapping motion and drift are scaled by HOLD_DAMP so
# the fingertips stay on the object (the ring and little fingers of a chalk hold still move freely).
HOLDING = {"pinch": ("Thumb", "Index", "Mid"), "grip": DIGITS}
HOLD_DAMP = 0.15
# Clap contact (_clap_meet): a closest approach of the two hands under CLAP_NEAR hand lengths is a clap; at
# that moment their closest skin vertices are brought to CLAP_GAP_M metres apart (touching, not sinking in),
# easing in and out over CLAP_WINDOW_S seconds (less when claps follow each other faster).
CLAP_NEAR = 0.45
CLAP_GAP_M = 0.0008
CLAP_WINDOW_S = 0.12
CLAP_TURN = 30.0     # degrees the plane two clapping palms meet in may turn from square to the line between them
CLAP_SWIVEL = 60.0   # degrees a clapping arm's elbow may swing about the shoulder-to-wrist line


# ============================================================================================ small math
def _rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


def _basis(cols):
    m = Matrix((cols[0], cols[1], cols[2])).transposed()  # columns
    return m


def _smoothstep(a, b, x):
    if b == a:
        return 1.0 if x >= b else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _clamp(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def _hash01(*parts):
    """Deterministic number in [0, 1) from names, for per-finger phases and per-side offsets."""
    return (zlib.crc32("|".join(str(p) for p in parts).encode()) & 0xFFFFFF) / float(0x1000000)


def _signed_angle(u, v, axis):
    """Angle (deg) turning u into v about axis, after projecting both onto the plane normal to axis."""
    a = axis.normalized()
    pu = u - a * u.dot(a)
    pv = v - a * v.dot(a)
    if pu.length < 1e-9 or pv.length < 1e-9:
        return 0.0
    return math.degrees(math.atan2(a.dot(pu.cross(pv)), pu.dot(pv)))


def _seg_seg(p1, q1, p2, q2):
    """Closest distance between segments p1q1 and p2q2."""
    d1, d2, r = q1 - p1, q2 - p2, p1 - p2
    a, e, f = d1.dot(d1), d2.dot(d2), d2.dot(r)
    if a <= 1e-12 and e <= 1e-12:
        return r.length
    if a <= 1e-12:
        s, t = 0.0, _clamp(f / e, 0.0, 1.0)
    else:
        c = d1.dot(r)
        if e <= 1e-12:
            t, s = 0.0, _clamp(-c / a, 0.0, 1.0)
        else:
            b = d1.dot(d2)
            den = a * e - b * b
            s = _clamp((b * f - c * e) / den, 0.0, 1.0) if den > 1e-12 else 0.0
            t = (b * s + f) / e
            if t < 0.0:
                t, s = 0.0, _clamp(-c / a, 0.0, 1.0)
            elif t > 1.0:
                t, s = 1.0, _clamp((b - c) / a, 0.0, 1.0)
    return ((p1 + d1 * s) - (p2 + d2 * t)).length


def _seg_line(p, q, c, u):
    """Closest distance between segment pq and the infinite line through c along unit u (exact: seen
    along u the line is a point, and the distance is the 2D distance from that point to the segment)."""
    a = p - c
    b = q - c
    a = a - u * a.dot(u)
    b = b - u * b.dot(u)
    d = b - a
    l2 = d.length_squared
    t = 0.0 if l2 < 1e-18 else _clamp(-a.dot(d) / l2, 0.0, 1.0)
    return (a + d * t).length


def _nelder_mead(f, x0, step, iters=400, tol=1e-7):
    n = len(x0)
    pts = [list(x0)]
    for i in range(n):
        x = list(x0)
        x[i] += step[i]
        pts.append(x)
    vals = [f(p) for p in pts]
    for _ in range(iters):
        order = sorted(range(n + 1), key=lambda k: vals[k])
        pts = [pts[k] for k in order]
        vals = [vals[k] for k in order]
        if abs(vals[-1] - vals[0]) < tol:
            break
        cen = [sum(p[i] for p in pts[:-1]) / n for i in range(n)]
        xr = [cen[i] + (cen[i] - pts[-1][i]) for i in range(n)]
        fr = f(xr)
        if fr < vals[0]:
            xe = [cen[i] + 2 * (cen[i] - pts[-1][i]) for i in range(n)]
            fe = f(xe)
            pts[-1], vals[-1] = (xe, fe) if fe < fr else (xr, fr)
        elif fr < vals[-2]:
            pts[-1], vals[-1] = xr, fr
        else:
            xc = [cen[i] + 0.5 * (pts[-1][i] - cen[i]) for i in range(n)]
            fc = f(xc)
            if fc < vals[-1]:
                pts[-1], vals[-1] = xc, fc
            else:
                for k in range(1, n + 1):
                    pts[k] = [pts[0][i] + 0.5 * (pts[k][i] - pts[0][i]) for i in range(n)]
                    vals[k] = f(pts[k])
    k = min(range(n + 1), key=lambda j: vals[j])
    return pts[k], vals[k]


# ============================================================================================ rig analysis
class Digit:
    """One finger or thumb of one hand, measured in the armature's rest space."""


class Hand:
    """One hand: frame, palm and digits, in the armature's rest space."""


class Rig:
    """Both hands of one armature, plus scale facts."""


def _skinned_meshes(arm):
    out = []
    for o in bpy.data.objects:
        if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers):
            out.append(o)
    return out


def _rest_vertices(arm, meshes, names):
    """Rest positions (armature space, Nx3) and per-name weight arrays for all skinned vertices."""
    inv = arm.matrix_world.inverted()
    pos, weights = [], {n: [] for n in names}
    for o in meshes:
        me = o.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        m = np.array(inv @ o.matrix_world)
        pos.append(co @ m[:3, :3].T + m[:3, 3])
        gidx = {g.index: g.name for g in o.vertex_groups if g.name in weights}
        arrs = {n: np.zeros(len(me.vertices)) for n in names}
        for v in me.vertices:
            for g in v.groups:
                nm = gidx.get(g.group)
                if nm:
                    arrs[nm][v.index] = g.weight
        for n in names:
            weights[n].append(arrs[n])
    P = np.concatenate(pos) if pos else np.zeros((0, 3))
    W = {n: (np.concatenate(v) if v else np.zeros(0)) for n, v in weights.items()}
    return P, W


def _ring_centre(P, wa, wb, fallback):
    sel = (wa >= 0.15) & (wb >= 0.15) & (wa + wb >= 0.75)
    if int(sel.sum()) >= 6:
        return Vector(P[sel].mean(axis=0))
    return fallback.copy()


def _radius(P, sel, a, b):
    if int(sel.sum()) < 4:
        return (b - a).length * 0.35
    A, B = np.array(a), np.array(b)
    ab = B - A
    t = np.clip(((P[sel] - A) @ ab) / max(1e-12, ab @ ab), 0, 1)
    d = np.linalg.norm(P[sel] - (A + t[:, None] * ab), axis=1)
    return float(np.median(d))


PIVOT_RATIO = 1.4        # a finger's first segment (knuckle to middle joint) at least this many times its middle one
PIVOT_MAX_M = 0.006      # metres: the most a knuckle pivot is moved toward the wrist
MIRROR_TOL_M = 0.001     # metres: hand skins that are mirror images within this (median) get mirrored finger joints


def fix_pivots(arm, final_height=None, meshes=None, verbose=True):
    """Finger joints where a hand's skin bends, before anything is measured or baked. Tripo's auto-rig can
    place the two hands' finger joints differently on a mirror-symmetric skin (Rafi: up to 0.75 cm, the left
    middle knuckle out in the finger), and leave a knuckle's pivot out past where the finger really starts,
    so the first segment is hardly longer than the middle one (a real one is about one and a half times as
    long). Where the hand skins are mirror images (within MIRROR_TOL_M), each finger joint goes to the mean
    of its own place and its mirrored twin's, so both hands bend in the same places; then each knuckle
    (Index1..Pinky1 head) whose first segment is under PIVOT_RATIO times the middle one moves along its
    bone toward the wrist, into the palm, until it is (at most PIVOT_MAX_M). The hand bones stay as they
    are. Returns a report."""
    meshes = meshes or _skinned_meshes(arm)
    bones = arm.data.bones
    names = [f"{s}_{d}{i}" for s in SIDES for d in DIGITS for i in (1, 2, 3)]
    if any(n not in bones for n in names):
        return "fix_pivots: not a rig with 15 finger bones a hand"
    P, Wt = _rest_vertices(arm, meshes, [f"{s}_Hand" for s in SIDES] + names)
    if not len(P):
        return "fix_pivots: no skin"
    zmin, zmax = float(P[:, 2].min()), float(P[:, 2].max())
    mpu = (final_height / (zmax - zmin)) if final_height else arm.matrix_world.to_scale().z
    ymid = 0.5 * (float(P[:, 1].max()) + float(P[:, 1].min()))

    def mir(v):
        return Vector((v.x, 2.0 * ymid - v.y, v.z))

    hand_w = {s: sum(Wt[n] for n in [f"{s}_Hand"] + [f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)]) for s in SIDES}
    A, Bv = P[hand_w["L"] >= 0.5], P[hand_w["R"] >= 0.5]
    sym = False
    if len(A) > 50 and len(Bv) > 50:
        kd = KDTree(len(Bv))
        for i, x in enumerate(Bv):
            kd.insert(Vector(x), i)
        kd.balance()
        dist = sorted(kd.find(mir(Vector(x)))[2] for x in A)
        sym = dist[len(dist) // 2] * mpu <= MIRROR_TOL_M
    heads = {n: bones[n].head_local.copy() for n in names}
    tails = {n: bones[n].tail_local.copy() for n in names}
    notes = []
    if sym:
        moved = 0.0
        for d in DIGITS:
            for i in (1, 2, 3):
                l, r = f"L_{d}{i}", f"R_{d}{i}"
                for store in (heads, tails):
                    m = (store[l] + mir(store[r])) * 0.5
                    moved = max(moved, (m - store[l]).length, (mir(m) - store[r]).length)
                    store[l], store[r] = m, mir(m)
        notes.append(f"finger joints mirrored between the hands (moved up to {moved * mpu * 100:.2f} cm)")
    else:
        notes.append("hand skins are not mirror images: finger joints left where they are")
    for d in FINGERS:
        for s in SIDES:
            n1, n2, n3 = (f"{s}_{d}{i}" for i in (1, 2, 3))
            seg1, seg2 = (heads[n2] - heads[n1]).length, (heads[n3] - heads[n2]).length
            need = min(PIVOT_RATIO * seg2 - seg1, PIVOT_MAX_M / mpu)
            if need * mpu < 0.0005:
                continue
            heads[n1] = heads[n1] - (tails[n1] - heads[n1]).normalized() * need
            notes.append(f"{n1} {need * mpu * 100:.2f} cm into the palm")
    view = bpy.context.view_layer
    keep_active = view.objects.active
    for o in view.objects:
        o.select_set(False)
    arm.select_set(True)
    view.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    for n in names:
        b = eb[n]
        if (b.head - heads[n]).length < 1e-9 and (b.tail - tails[n]).length < 1e-9:
            continue
        roll = b.roll
        b.use_connect = False
        b.head = heads[n]
        b.tail = tails[n]
        b.roll = roll
    bpy.ops.object.mode_set(mode="OBJECT")
    view.objects.active = keep_active
    msg = "fix_pivots: " + "; ".join(notes)
    if verbose:
        print("HANDS", msg)
    return msg


def analyze(arm, final_height=None, meshes=None, verbose=True):
    """Measure both hands of a rig-v3.0 armature. final_height: the character's standing height in metres
    (character_kit's --height); if None, the armature object's current scale is taken as final."""
    meshes = meshes or _skinned_meshes(arm)
    bones = arm.data.bones
    rig = Rig()
    rig.arm_name = arm.name
    names = []
    for s in SIDES:
        names.append(f"{s}_Hand")
        names += [f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)]
    P, Wt = _rest_vertices(arm, meshes, names)
    if len(P):
        zmin, zmax = float(P[:, 2].min()), float(P[:, 2].max())
    else:
        zmin, zmax = 0.0, max(b.head_local.z for b in bones)
    rig.height_units = zmax - zmin
    if final_height:
        rig.m_per_unit = final_height / rig.height_units
    else:
        rig.m_per_unit = arm.matrix_world.to_scale().z
    rig.final_height = rig.height_units * rig.m_per_unit
    rig.ground_z = zmin
    rig.hands = {}
    report = []
    for s in SIDES:
        h = Hand()
        h.side = s
        hb = bones[f"{s}_Hand"]
        h.bone = hb.name
        h.origin = hb.head_local.copy()
        mid1, idx1, pin1 = (bones[f"{s}_{d}1"].head_local for d in ("Mid", "Index", "Pinky"))
        h.along = (mid1 - h.origin).normalized()
        across = idx1 - pin1
        h.radial = (across - h.along * across.dot(h.along)).normalized()
        h.normal = h.along.cross(h.radial) if s == "L" else h.radial.cross(h.along)
        tip = bones[f"{s}_Thumb3"].tail_local
        if (tip - h.origin).dot(h.normal) < 0:  # the thumb sits on the palm side of the knuckle plane
            h.normal = -h.normal
            report.append(f"{s}: palm normal flipped by the thumb check")
        h.hand_len = (mid1 - h.origin).length
        h.B = hb.matrix_local.copy()
        # palm surface: the palm-side extent of the hand's own vertices between wrist and knuckles
        wh = Wt[f"{s}_Hand"]
        sel = wh >= 0.6
        if int(sel.sum()) > 20:
            rel = P[sel] - np.array(h.origin)
            u = rel @ np.array(h.along)
            nn = rel @ np.array(h.normal)
            rr = rel @ np.array(h.radial)
            core = (u > 0.25 * h.hand_len) & (u < 0.95 * h.hand_len)
            h.palm_level = float(np.percentile(nn[core], 95)) if core.any() else 0.25 * h.hand_len
            h.back_level = float(np.percentile(nn[core], 5)) if core.any() else -0.25 * h.hand_len
            h.palm_radial = (float(np.percentile(rr[core], 5)), float(np.percentile(rr[core], 95))) if core.any() else (-0.4 * h.hand_len, 0.4 * h.hand_len)
        else:
            h.palm_level, h.back_level = 0.25 * h.hand_len, -0.25 * h.hand_len
            h.palm_radial = (-0.4 * h.hand_len, 0.4 * h.hand_len)
        h.digits = {}
        for d in DIGITS:
            g = Digit()
            g.name = d
            g.bones = [f"{s}_{d}{i}" for i in (1, 2, 3)]
            bs = [bones[n] for n in g.bones]
            g.heads = [b.head_local.copy() for b in bs]
            g.B = [b.matrix_local.to_3x3() for b in bs]
            w1, w2, w3 = (Wt[n] for n in g.bones)
            # Joint centres: the bone heads. Tripo's auto-rig puts the finger bones on each finger's centre
            # line (checked against the mesh: within about 1 mm on the Skywright), while the finger segments
            # are too short and low-poly for a reliable centre line of their own.
            j0, j1, j2 = (x.copy() for x in g.heads)
            s3 = w3 >= 0.5
            dd = (bs[2].tail_local - bs[2].head_local).normalized()
            if int(s3.sum()) >= 4:
                proj = (P[s3] - np.array(j2)) @ np.array(dd)
                tipc = j2 + dd * float(proj.max())
            else:
                tipc = bs[2].tail_local.copy()
            g.joints = [j0, j1, j2]
            g.tip = tipc
            g.radius = [_radius(P, w1 >= 0.5, j0, j1), _radius(P, w2 >= 0.5, j1, j2), _radius(P, s3, j2, tipc)]
            g.lengths = [(j1 - j0).length, (j2 - j1).length, (tipc - j2).length]
            g.dirs = [(j1 - j0).normalized(), (j2 - j1).normalized(), (tipc - j2).normalized()]
            if d == "Thumb":
                _setup_thumb(h, g)
            else:
                _setup_finger(h, g)
            h.digits[d] = g
        _palm_map(h, P, wh)
        # neighbouring fingers' segment gaps in the bind pose (fingers that touch there may touch posed)
        h.rest_gap = {}
        for a, b in zip(FINGERS[:-1], FINGERS[1:]):
            pa = h.digits[a].joints + [h.digits[a].tip]
            pb = h.digits[b].joints + [h.digits[b].tip]
            h.rest_gap[(a, b)] = [_seg_seg(pa[i], pa[i + 1], pb[i], pb[i + 1]) for i in range(3)]
        # palm centre on the skin surface
        mcps = [h.digits[d].joints[0] for d in FINGERS]
        knuckle_mid = sum(mcps, Vector()) / 4
        base = h.origin + (knuckle_mid - h.origin) * 0.55
        h.palm_centre = base + h.normal * (palm_height(h, base) - (base - h.origin).dot(h.normal))
        rig.hands[s] = h
        report.append(
            f"{s}: hand {h.hand_len * rig.m_per_unit * 100:.1f} cm, palm level {h.palm_level * rig.m_per_unit * 100:.1f} cm, "
            + ", ".join(f"{d} {sum(h.digits[d].lengths) * rig.m_per_unit * 100:.1f} cm r{h.digits[d].radius[1] * rig.m_per_unit * 100:.2f}" for d in DIGITS)
            + " | rest " + ", ".join(f"{d} {h.digits[d].rest[0]:.0f}/{h.digits[d].rest[2]:.0f}/{h.digits[d].rest[3]:.0f} s{h.digits[d].rest[1]:.0f}" for d in FINGERS)
        )
        moved = [f"{d} {h.digits[d].rest_bones[2]:.0f}/{h.digits[d].rest_bones[3]:.0f}" for d in FINGERS
                 if h.digits[d].rest_bones[2] < -2.0 or h.digits[d].rest_bones[3] < -2.0]
        if moved:
            report.append(f"{s}: bind-pose bones bend backwards at the middle/end joints ({', '.join(moved)} deg); "
                          "counted at the knuckles, where the skin shows it")
    _verify_axes(arm, rig, report)
    rig.report = report
    rig.cache = {}
    if verbose:
        print(f"HANDS analyze {arm.name}: height {rig.final_height:.3f} m ({rig.height_units:.3f} units)")
        for line in report:
            print("HANDS  ", line)
    return rig


def _palm_map(h, P, wh, nu=7, nr=5):
    """The palm's skin height (toward the palm side, from the wrist axis) on a grid over the palm, so
    fingertips can rest in the hollow of the palm without going through the thenar or hypothenar pads."""
    L = h.hand_len
    h.map_u = (0.0, 1.0 * L)
    h.map_r = (h.palm_radial[0], h.palm_radial[1])
    grid = [[None] * nr for _ in range(nu)]
    sel = wh >= 0.35
    if int(sel.sum()) > 20:
        rel = P[sel] - np.array(h.origin)
        u = rel @ np.array(h.along)
        r = rel @ np.array(h.radial)
        n = rel @ np.array(h.normal)
        du = (h.map_u[1] - h.map_u[0]) / nu
        dr = (h.map_r[1] - h.map_r[0]) / nr
        for i in range(nu):
            for j in range(nr):
                ua, ra = h.map_u[0] + du * i, h.map_r[0] + dr * j
                m = (u >= ua) & (u < ua + du) & (r >= ra) & (r < ra + dr) & (n > 0)
                if int(m.sum()) >= 2:
                    grid[i][j] = float(np.percentile(n[m], 90))
    filled = [(i, j) for i in range(nu) for j in range(nr) if grid[i][j] is not None]
    for i in range(nu):
        for j in range(nr):
            if grid[i][j] is None:
                if filled:
                    k = min(filled, key=lambda c: (c[0] - i) ** 2 + (c[1] - j) ** 2)
                    grid[i][j] = grid[k[0]][k[1]]
                else:
                    grid[i][j] = h.palm_level
    h.palm_grid = grid


def palm_height(h, x):
    """Palm skin height (units, toward the palm side of the wrist axis) under a rest-space point."""
    rel = x - h.origin
    nu, nr = len(h.palm_grid), len(h.palm_grid[0])
    fu = (rel.dot(h.along) - h.map_u[0]) / (h.map_u[1] - h.map_u[0]) * nu - 0.5
    fr = (rel.dot(h.radial) - h.map_r[0]) / (h.map_r[1] - h.map_r[0]) * nr - 0.5
    fu, fr = _clamp(fu, 0.0, nu - 1.0), _clamp(fr, 0.0, nr - 1.0)
    i0, j0 = int(fu), int(fr)
    i1, j1 = min(i0 + 1, nu - 1), min(j0 + 1, nr - 1)
    tu, tr = fu - i0, fr - j0
    g = h.palm_grid
    return ((g[i0][j0] * (1 - tr) + g[i0][j1] * tr) * (1 - tu) + (g[i1][j0] * (1 - tr) + g[i1][j1] * tr) * tu)


def _setup_finger(h, g):
    d0 = g.dirs[0]
    a = d0.cross(h.normal).normalized()             # flexion axis: turning about +a moves the tip toward the palm
    m = a.cross(d0).normalized()                    # the finger's own palm-side direction
    c = CONVERGE[g.name]
    # tilt the flexion axis so curling fingers converge toward the thumb's base (sign found by trying it)
    E0 = _basis((a, d0, m))
    test = _rot(m, 10.0) @ a
    curl = _rot(test, 60.0) @ d0
    sgn = 1.0 if (curl - d0).dot(h.radial) > ((_rot(a, 60.0) @ d0) - d0).dot(h.radial) else -1.0
    g.E = _rot(m, sgn * c) @ E0
    g.Et = g.E.transposed()
    # spread: + toward the thumb side. In the basis (x=a, y=d, z=m) a turn about +z moves the finger toward -a.
    g.spread_sign = 1.0 if (-a).dot(h.radial) > 0 else -1.0
    meta = (g.joints[0] - h.origin).normalized()
    g.rest = [
        _signed_angle(meta, g.dirs[0], a),                       # MCP flexion
        0.0,                                                     # spread from the hand axis (below)
        _signed_angle(g.dirs[0], g.dirs[1], a),                  # PIPJ
        _signed_angle(g.dirs[1], g.dirs[2], a),                  # DIP
    ]
    # spread measured as + toward radial: angle from along to d about the palm normal, sign fixed to radial
    sp = _signed_angle(h.along, g.dirs[0], h.normal)
    probe = _rot(h.normal, 5.0) @ h.along
    g.rest[1] = sp if (probe - h.along).dot(h.radial) > 0 else -sp
    # A bind pose whose bones bend a finger backwards at its middle or end joint has a joint centre placed
    # off the finger's axis while the skin there is straight (Rafi's index and middle fingers: bones at
    # -12 to -14 deg, the mesh straight in an X-ray render): count that bend at the knuckle instead, so the
    # joint angles describe the finger as it looks.
    g.rest_bones = list(g.rest)
    back = min(0.0, g.rest[2]) + min(0.0, g.rest[3])
    if back < 0.0:
        g.rest = [g.rest[0] + back, g.rest[1], max(0.0, g.rest[2]), max(0.0, g.rest[3])]


def _setup_thumb(h, g):
    t1 = (g.joints[1] - g.joints[0]).normalized()       # metacarpal
    t2 = g.dirs[1]                                       # proximal phalanx
    beta = math.radians(22.0)
    p0 = (-h.radial * math.cos(beta) + h.normal * math.sin(beta))
    p = (p0 - t2 * p0.dot(t2)).normalized()              # pad direction (where the thumb curls to)
    a = t2.cross(p).normalized()                         # hinge axis for the thumb's MCP and IP
    g.pad = p
    g.Eh = _basis((a, t2, a.cross(t2).normalized()))
    g.Eht = g.Eh.transposed()
    # CMC basis: x1, t1 (metacarpal), z1 (palm side)
    z1 = (h.normal - t1 * h.normal.dot(t1)).normalized()
    x1 = t1.cross(z1).normalized()
    g.Ec = _basis((x1, t1, z1))
    g.Ect = g.Ec.transposed()

    # signs found by trying small turns
    def moved(axis_local, deg, vec):
        M = g.Ec @ _rot(Vector(axis_local), deg) @ g.Ect
        return M @ vec - vec

    g.sign_cf = 1.0 if moved((0, 0, 1), 5, t1).dot(-h.radial) > 0 else -1.0   # flexion: across the palm
    g.sign_ca = 1.0 if moved((1, 0, 0), 5, t1).dot(h.normal) > 0 else -1.0    # abduction: away from palm plane
    g.sign_cr = 1.0 if moved((0, 1, 0), 5, p).dot(-h.radial) > 0 else -1.0    # rotation: pad turns to the fingers
    g.rest = [0.0, 0.0, 0.0,
              _signed_angle(t1, g.dirs[1], a),     # MCP
              _signed_angle(g.dirs[1], g.dirs[2], a)]  # IP


def _verify_axes(arm, rig, report):
    """Empirical check: a small positive flexion of each finger bone must move its fingertip toward the palm."""
    for s, h in rig.hands.items():
        bad = []
        for d in DIGITS:
            g = h.digits[d]
            for i in range(3):
                M = _joint_matrix(g, i, 8.0)
                piv = g.heads[i]
                tip_after = piv + M @ (g.tip - piv)
                if d == "Thumb":
                    toward = (tip_after - g.tip).dot(g.pad) > 0 if i > 0 else True
                else:
                    toward = (tip_after - g.tip).dot(h.normal) > 0
                if not toward:
                    bad.append(f"{d}{i + 1}")
        report.append(f"{s}: flexion axes checked on 15 bones" + (f", WRONG on {bad}" if bad else ", all move the tip toward the palm"))


def _joint_matrix(g, i, flex_deg):
    """Rest-space rotation for a pure flexion of joint i (0 = MCP/CMC) of a digit."""
    if g.name == "Thumb":
        if i == 0:
            return g.Ec @ _rot(Vector((0, 0, 1)), g.sign_cf * flex_deg) @ g.Ect
        return g.Eh @ _rot(Vector((1, 0, 0)), flex_deg) @ g.Eht
    return g.E @ _rot(Vector((1, 0, 0)), flex_deg) @ g.Et


# ============================================================================================ poses <-> bones
# A hand pose: {digit: params}. Fingers: [mcp, spread, pip, dip] (absolute anatomical degrees). Thumb:
# [cmc_flex, cmc_abd, cmc_rot] (relative to the bind pose) + [mcp, ip] (absolute).
def _finger_mats(g, prm):
    mcp, spread, pip, dip = prm
    E, Et = g.E, g.Et
    # knuckle: the sideways turn first, then the bend about the palm's own knuckle axis ("ZXY"), so a bent
    # finger turned sideways moves sideways instead of rolling about its own length
    e1 = Euler((math.radians(mcp - g.rest[0]), 0.0, math.radians(g.spread_sign * (spread - g.rest[1]))), "ZXY")
    M1 = E @ e1.to_matrix() @ Et
    M2 = E @ _rot(Vector((1, 0, 0)), pip - g.rest[2]) @ Et
    M3 = E @ _rot(Vector((1, 0, 0)), dip - g.rest[3]) @ Et
    return [M1, M2, M3]


def _thumb_mats(g, prm):
    cf, ca, cr, mcp, ip = prm
    e = Euler((math.radians(g.sign_ca * ca), math.radians(g.sign_cr * cr), math.radians(g.sign_cf * cf)), "YXZ")
    M1 = g.Ec @ e.to_matrix() @ g.Ect
    M2 = g.Eh @ _rot(Vector((1, 0, 0)), mcp - g.rest[3]) @ g.Eht
    M3 = g.Eh @ _rot(Vector((1, 0, 0)), ip - g.rest[4]) @ g.Eht
    return [M1, M2, M3]


def _digit_mats(g, prm):
    return _thumb_mats(g, prm) if g.name == "Thumb" else _finger_mats(g, prm)


def _fk(g, prm):
    """Posed digit in the hand's rest space: world rotations W[i] and a mapper for rest points of segment i."""
    M = _digit_mats(g, prm)
    W1 = M[0]
    W2 = W1 @ M[1]
    W3 = W2 @ M[2]
    H1 = g.heads[0]
    H2 = H1 + W1 @ (g.heads[1] - g.heads[0])
    H3 = H2 + W2 @ (g.heads[2] - g.heads[1])
    Ws, Hs = (W1, W2, W3), (H1, H2, H3)

    def mapper(i, x):
        return Hs[i] + Ws[i] @ (x - g.heads[i])

    return Ws, mapper


def _digit_points(g, prm):
    """Posed joint centres [j0, j1, j2, tip] and segment world rotations."""
    Ws, mp = _fk(g, prm)
    j = [mp(0, g.joints[0]), mp(0, g.joints[1]), mp(1, g.joints[2]), mp(2, g.tip)]
    return j, Ws


def _pad_point(g, prm):
    """Centre of the fingertip pad (posed), and the pad's outward direction."""
    j, Ws = _digit_points(g, prm)
    r = g.radius[2]
    dist = (j[3] - j[2]).normalized()
    if g.name == "Thumb":
        padn = (Ws[2] @ g.pad).normalized()
    else:
        padn = (Ws[2] @ g.E.col[2].to_3d()).normalized()  # the finger's palm-side direction, carried along
    centre = j[3] - dist * (r * 1.1)
    return centre + padn * (r * 0.8), padn


def pose_to_quats(rig, side, pose):
    """Local rotation quaternions for the 15 finger bones of one hand."""
    h = rig.hands[side]
    out = {}
    for d, prm in pose.items():
        g = h.digits[d]
        mats = _digit_mats(g, prm)
        for i in range(3):
            B = g.B[i]
            out[g.bones[i]] = (B.transposed() @ mats[i] @ B).to_quaternion()
    return out


def _quats_to_pose(rig, side, quats):
    """Inverse of pose_to_quats: the anatomical parameters of a hand from bone rotations (twist and side bend
    at PIPJ/DIP are dropped)."""
    h = rig.hands[side]
    pose = {}
    for d in DIGITS:
        g = h.digits[d]
        Ms = []
        for i in range(3):
            q = quats.get(g.bones[i], Quaternion())
            B = g.B[i]
            Ms.append(B @ q.to_matrix() @ B.transposed())
        if d == "Thumb":
            e = (g.Ect @ Ms[0] @ g.Ec).to_euler("YXZ")
            ca = math.degrees(e.x) * g.sign_ca
            cr = math.degrees(e.y) * g.sign_cr
            cf = math.degrees(e.z) * g.sign_cf
            mcp = math.degrees((g.Eht @ Ms[1] @ g.Eh).to_euler("YXZ").x) + g.rest[3]
            ip = math.degrees((g.Eht @ Ms[2] @ g.Eh).to_euler("YXZ").x) + g.rest[4]
            pose[d] = [cf, ca, cr, mcp, ip]
        else:
            e1 = (g.Et @ Ms[0] @ g.E).to_euler("ZXY")
            mcp = math.degrees(e1.x) + g.rest[0]
            spread = math.degrees(e1.z) * g.spread_sign + g.rest[1]
            pip = math.degrees((g.Et @ Ms[1] @ g.E).to_euler("YXZ").x) + g.rest[2]
            dip = math.degrees((g.Et @ Ms[2] @ g.E).to_euler("YXZ").x) + g.rest[3]
            pose[d] = [mcp, spread, pip, dip]
    return pose


def _limit(pose, pressure=False):
    """Joint limits and the natural-bend floor (MIN_FLEX, or PRESS_MIN for a hand pressing on a surface). The
    thumb's base keeps THUMB_MARGIN degrees inside its range (PRESS_THUMB_MARGIN pressed on a surface), so it
    never sits pinned on a limit."""
    out = {}
    mn = PRESS_MIN if pressure else MIN_FLEX
    m = PRESS_THUMB_MARGIN if pressure else THUMB_MARGIN
    tl = dict(LIM, **PRESS_THUMB_LIM) if pressure else LIM
    for d, p in pose.items():
        if d == "Thumb":
            cf, ca, cr, mcp, ip = p
            out[d] = [_clamp(cf, tl["t_cf"][0] + m, tl["t_cf"][1] - m),
                      _clamp(ca, tl["t_ca"][0] + m, tl["t_ca"][1] - m),
                      _clamp(cr, tl["t_cr"][0] + m, tl["t_cr"][1] - m),
                      _clamp(mcp, max(LIM["t_mcp"][0], mn["t_mcp"]), LIM["t_mcp"][1]),
                      _clamp(ip, max(LIM["t_ip"][0], mn["t_ip"]), LIM["t_ip"][1])]
        else:
            mcp, sp, pip, dip = p
            pip = _clamp(pip, max(LIM["pip"][0], mn["pip"]), LIM["pip"][1])
            dip_lo = max(LIM["dip"][0], mn["dip"], 0.0 if pressure else DIP_TIE * pip)
            out[d] = [_clamp(mcp, max(LIM["mcp"][0], mn["mcp"]), LIM["mcp"][1]), _clamp(sp, *LIM["spread"]),
                      pip, _clamp(dip, dip_lo, LIM["dip"][1])]
    return out


def _blend(a, b, t):
    return {d: [x + (y - x) * t for x, y in zip(a[d], b[d])] for d in a}


def _add(a, delta):
    return {d: [x + y for x, y in zip(a[d], delta.get(d, [0.0] * len(a[d])))] for d in a}


# ============================================================================================ named poses
def _spreads(h, gaps):
    """Absolute spreads: middle keeps its bind direction; the others fan out by the given gaps (deg)."""
    m = h.digits["Mid"].rest[1]
    gi, gr, gp = gaps
    return dict(Index=m + gi, Mid=m, Ring=m - gr, Pinky=m - gr - gp)


def _asym(side, d, k, amount=2.0):
    """A few degrees of difference between the hands (deterministic per side, digit and joint)."""
    return (2.0 * _hash01("asym", side, d, k) - 1.0) * amount


def _fingers(h, side, table, gaps, asym=True):
    sp = _spreads(h, gaps)
    pose = {}
    for d in FINGERS:
        mcp, pip, dip = table[d]
        a = (lambda k: _asym(side, d, k)) if asym else (lambda k: 0.0)
        pose[d] = [mcp + a(0), sp[d] + 0.5 * a(1), pip + a(2), dip + 0.6 * a(3)]
    return pose


RELAXED = dict(Index=(20, 30, 12), Mid=(25, 35, 15), Ring=(30, 40, 17), Pinky=(35, 45, 20))
OPEN = dict(Index=(8, 13, 6), Mid=(9, 14, 7), Ring=(11, 16, 8), Pinky=(13, 18, 9))
SOFT_FIST = dict(Index=(44, 55, 24), Mid=(50, 60, 27), Ring=(55, 64, 29), Pinky=(58, 68, 30))
CUP = dict(Index=(24, 22, 10), Mid=(25, 24, 11), Ring=(27, 26, 12), Pinky=(30, 28, 13))
POINT_CURL = dict(Mid=(70, 85, 45), Ring=(74, 80, 48), Pinky=(76, 78, 46))   # no joint folds past about 85
FIST = dict(Index=(86, 98, 62), Mid=(88, 98, 64), Ring=(88, 98, 64), Pinky=(88, 96, 62))


def _thumb_default(kind):
    return dict(relaxed=[18.0, 20.0, 18.0, 14.0, 16.0], open=[-5.0, 10.0, 5.0, 6.0, 8.0],
                fist=[30.0, 25.0, 30.0, 30.0, 25.0], flat=[-12.0, -8.0, -5.0, 4.0, 6.0]).get(kind, [10.0, 15.0, 10.0, 10.0, 10.0])


def _palm_penetration(h, j_pts, r, u_max=None):
    """How far (units) a sphere of radius r at a posed point sits inside the palm's skin, 0 if clear.
    u_max: only points nearer the wrist than this count (a finger's own knuckle: beyond it is not palm)."""
    worst = 0.0
    u_max = 0.98 * h.hand_len if u_max is None else min(u_max, 0.98 * h.hand_len)
    for x in j_pts:
        rel = x - h.origin
        u = rel.dot(h.along)
        rr = rel.dot(h.radial)
        if 0.05 * h.hand_len < u < u_max and h.palm_radial[0] - r < rr < h.palm_radial[1] + r:
            nn = rel.dot(h.normal)
            if nn > h.back_level:  # only from the palm side
                worst = max(worst, (palm_height(h, x) + r * 0.9) - nn)
    return worst


def _finger_palm_pen(h, g, prm):
    j, _ = _digit_points(g, prm)
    pts = [j[1].lerp(j[2], t) for t in (0.5, 1.0)] + [j[2].lerp(j[3], t) for t in (0.4, 0.7, 1.0)]
    u_max = (g.joints[0] - h.origin).dot(h.along) - 0.5 * g.radius[1]
    return _palm_penetration(h, pts, g.radius[2], u_max)


def _clear_palm(h, pose):
    """Where a curled finger would go into the palm, open it the least that clears it: each step opens
    whichever joint (MCP, PIPJ or DIP) clears the most per degree, so a curled finger stays curled and
    rests on the palm instead of sticking out."""
    cost = {0: 1.0, 2: 1.4, 3: 0.8}
    for d in FINGERS:
        g = h.digits[d]
        pen = _finger_palm_pen(h, g, pose[d])
        for _ in range(60):
            if pen <= 0.0:
                break
            best = None
            for k in (0, 2, 3):
                if pose[d][k] <= 8.0:
                    continue
                trial = list(pose[d])
                trial[k] -= 2.0
                pk = _finger_palm_pen(h, g, trial)
                gain = (pen - pk) / cost[k]
                if best is None or gain > best[0]:
                    best = (gain, trial, pk)
            if best is None:
                break
            pose[d], pen = best[1], best[2]
    return pose


def _separate(h, pose, slack=0.98, together=False, max_extra=8.0):
    """Turn neighbouring fingers apart at the MCP (up to max_extra degrees) where their segments would
    overlap. Fingers that already touch in the bind pose may touch as much when posed."""
    order = FINGERS
    start = {d: pose[d][1] for d in order}
    for _ in range(40):
        moved = False
        for a, b in zip(order[:-1], order[1:]):
            ga, gb = h.digits[a], h.digits[b]
            ja, _ = _digit_points(ga, pose[a])
            jb, _ = _digit_points(gb, pose[b])
            worst = 0.0
            for i in range(3):
                need = (ga.radius[i] + gb.radius[i]) * (0.9 if together else slack)
                need = min(need, h.rest_gap[(a, b)][i] * 0.97)
                dist = _seg_seg(ja[i], ja[i + 1], jb[i], jb[i + 1])
                worst = max(worst, need - dist)
            if worst > 0:
                # move the outer finger away from the middle finger (index toward the thumb, ring/pinky away)
                if a == "Index" and pose[a][1] - start[a] < max_extra:
                    pose[a][1] += 0.5
                    moved = True
                elif a != "Index" and start[b] - pose[b][1] < max_extra:
                    pose[b][1] -= 0.5
                    moved = True
        if not moved:
            break
    return pose


def _thumb_ik(h, pose, target, pad_dir=None, prior=None, w_pad=0.25, avoid=(), bar=None, iters=500, goal=None,
              flex_min=(8.0, 10.0), meta_out=None):
    """Solve the thumb's 5 parameters so its pad reaches `target` (rest-space point), or, with goal, so
    goal(pad_point, pad_normal) (a cost in thumb lengths squared) is smallest. flex_min: the least MCP and
    IP flexion (degrees) the solution may use, so the thumb keeps a natural bend instead of reaching
    straight. meta_out (lo, hi): the range of degrees the metacarpal stands out of the palm's plane toward
    the palm side (a resting thumb is turned partway toward the palm, about 30-40, not flat beside it)."""
    g = h.digits["Thumb"]
    prior = prior or _thumb_default("relaxed")
    sig = [25.0, 25.0, 25.0, 25.0, 25.0]
    L = sum(g.lengths)
    others = []
    for d in avoid:
        jd, _ = _digit_points(h.digits[d], pose[d])
        others.append((jd, h.digits[d].radius))
    lim = (LIM["t_cf"], LIM["t_ca"], LIM["t_cr"], (max(LIM["t_mcp"][0], flex_min[0]), LIM["t_mcp"][1]),
           (max(2.0, flex_min[1]), LIM["t_ip"][1]))

    def cost(x):
        pad, padn = _pad_point(g, x)
        c = goal(pad, padn) * 40.0 if goal is not None else ((pad - target).length / L) ** 2 * 40.0
        if pad_dir is not None:
            c += w_pad * (1.0 - padn.dot(pad_dir))
        c += sum(((x[i] - prior[i]) / sig[i]) ** 2 for i in range(5)) * 0.02
        for i, (lo, hi) in enumerate(lim):
            if x[i] < lo:
                c += ((lo - x[i]) / 2.0) ** 2
            elif x[i] > hi:
                c += ((x[i] - hi) / 2.0) ** 2
        jt, _ = _digit_points(g, x)
        if meta_out is not None:
            out = math.degrees(math.asin(_clamp((jt[1] - jt[0]).normalized().dot(h.normal), -1.0, 1.0)))
            if out < meta_out[0]:
                c += ((meta_out[0] - out) / 4.0) ** 2
            elif out > meta_out[1]:
                c += ((out - meta_out[1]) / 4.0) ** 2
        for jd, rd in others:
            for i in (1, 2):
                for k in range(3):
                    need = (g.radius[i] + rd[k]) * 0.95
                    dd = _seg_seg(jt[i], jt[i + 1], jd[k], jd[k + 1])
                    if dd < need:
                        c += ((need - dd) / (0.3 * need)) ** 2
        pen = _palm_penetration(h, [jt[2], jt[3], jt[2].lerp(jt[3], 0.5)], g.radius[2])
        if pen > 0:
            c += (pen / (0.3 * g.radius[2])) ** 2
        if bar is not None:
            bc, bu, br = bar
            for i in (0, 1, 2):
                need = br + g.radius[i]
                dd = _seg_line(jt[i], jt[i + 1], bc, bu)
                if dd < need:
                    c += ((need - dd) / (0.3 * g.radius[i])) ** 2
        return c

    best, bestv = None, 1e18
    prior = [prior[0], prior[1], prior[2], max(prior[3], lim[3][0] + 2.0), max(prior[4], lim[4][0] + 2.0)]
    for start in (prior, [prior[0] + 15, prior[1] + 10, prior[2] + 10, prior[3], prior[4]],
                  [prior[0] - 10, prior[1] + 15, prior[2], prior[3] + 10, prior[4] + 10]):
        x, v = _nelder_mead(cost, start, [8.0, 8.0, 8.0, 8.0, 8.0], iters=iters)
        x, v = _nelder_mead(cost, x, [3.0, 3.0, 3.0, 3.0, 3.0], iters=iters // 2)
        if v < bestv:
            best, bestv = x, v
    return best


def _finger_reach(h, d, prm, target, iters=300, spread_range=None):
    """Small IK for a finger: adjust MCP, PIPJ (DIP follows) so the pad touches `target`; with spread_range
    (lo, hi degrees) the finger may also turn sideways at the knuckle within it, as the index and middle
    fingers converge on a held stick."""
    g = h.digits[d]
    L = sum(g.lengths)
    sp0 = prm[1]
    spread_free = spread_range is not None
    if spread_free:
        sp_lo, sp_hi = spread_range
        sp_mid, sp_half = (sp_lo + sp_hi) / 2, max(1e-3, (sp_hi - sp_lo) / 2)
    ratio = prm[3] / max(prm[2], 1.0)

    def cost(x):
        mcp, pip = x[0], x[1]
        sp = x[2] if spread_free else sp0
        dip = _clamp(pip * ratio, 3.0, 80.0)
        pad, _ = _pad_point(g, [mcp, sp, pip, dip])
        c = ((pad - target).length / L) ** 2 * 40.0
        c += ((mcp - prm[0]) / 40.0) ** 2 * 0.02 + ((pip - prm[2]) / 40.0) ** 2 * 0.02
        if mcp > 90 or mcp < 0:
            c += ((abs(mcp - 45) - 45) / 5) ** 2
        if pip > 100 or pip < 3:
            c += ((abs(pip - 51.5) - 48.5) / 5) ** 2
        if spread_free:
            c += ((sp - sp_mid) / sp_half) ** 2 * 0.02
            if abs(sp - sp_mid) > sp_half:
                c += ((abs(sp - sp_mid) - sp_half) / 2.0) ** 2
        return c

    start = [prm[0], prm[2]] + ([sp0] if spread_free else [])
    x, _ = _nelder_mead(cost, start, [8.0] * len(start), iters=iters)
    mcp, pip = x[0], x[1]
    return [mcp, x[2] if spread_free else sp0, pip, _clamp(pip * ratio, 3.0, 80.0)]


def _index_side_point(h, pose, seg, off, t=0.5):
    """A point beside the index finger's segment `seg` (1 = middle), on the thumb side, `off` units out,
    a fraction t along the segment."""
    g = h.digits["Index"]
    j, Ws = _digit_points(g, pose["Index"])
    mid = j[seg].lerp(j[seg + 1], t)
    return mid + h.radial * (g.radius[seg] + off)


GRIP_GAP_M = 0.0005     # metres between a closed finger's skin and the bar it holds (touching, not inside)
PINCH_GAP_M = 0.00025   # metres between a pinching pad's skin and the stick
THUMB_REST_GAP_M = 0.0005   # metres between a resting thumb's pad and the finger it lies against


def _hand_points(rig, side):
    """The hand's own skin, for contacts measured on the real surface: rest positions (armature space, the
    hand's rest frame) of every vertex the hand or its fingers move, and each one's share of weight on each
    finger bone (the rest of its weight stays put with the hand), with per digit the vertices it owns
    (half or more of their weight). Cached on the rig; fix_weights clears it."""
    key = f"handpts_{side}"
    if key in rig.cache:
        return rig.cache[key]
    arm = bpy.data.objects[rig.arm_name]
    meshes = _skinned_meshes(arm)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    h = rig.hands[side]
    fb = {d: [f"{side}_{d}{i}" for i in (1, 2, 3)] for d in DIGITS}
    names = [h.bone] + [n for d in DIGITS for n in fb[d]]
    inv = arm.matrix_world.inverted()
    P, W, tot = [], {n: [] for n in names}, []
    for o in meshes:
        me = o.data
        gname = {g.index: g.name for g in o.vertex_groups}
        m = inv @ o.matrix_world
        for v in me.vertices:
            ws = {gname.get(g.group): g.weight for g in v.groups if gname.get(g.group) in deform and g.weight > 0}
            mine = sum(ws.get(n, 0.0) for n in names)
            if mine < 0.05:
                continue
            t = sum(ws.values())
            P.append(tuple(m @ v.co))
            tot.append(t)
            for n in names:
                W[n].append(ws.get(n, 0.0))
    hp = type("HandPoints", (), {})()
    hp.P = np.array(P) if P else np.zeros((0, 3))
    t = np.maximum(np.array(tot), 1e-9)
    hp.W = {d: [np.array(W[n]) / t for n in fb[d]] for d in DIGITS}
    hp.own = {d: sum(hp.W[d]) >= 0.5 for d in DIGITS}
    hp.seg = {d: [w >= 0.5 for w in hp.W[d]] for d in DIGITS}
    hp.hand = (np.array(W[h.bone]) / t) >= 0.5
    rig.cache[key] = hp
    return hp


def _posed_hand(rig, side, pose, digits=DIGITS):
    """Posed positions (the hand's rest frame) of _hand_points for a hand pose, by linear blend skinning;
    digits not listed stay at rest."""
    hp = _hand_points(rig, side)
    h = rig.hands[side]
    X = hp.P.copy()
    for d in digits:
        g = h.digits[d]
        Ws, mp = _fk(g, pose[d])
        for i in range(3):
            w = hp.W[d][i]
            if not w.any():
                continue
            A = np.array(Ws[i])
            t = np.array(mp(i, g.heads[i])) - A @ np.array(g.heads[i])
            X += w[:, None] * (hp.P @ A.T + t - hp.P)
    return X


def _vary(d, prm, s):
    """A digit's parameters closed by s degrees (opened for s < 0): fingers at the knuckle and middle joint
    (the end joint keeps its share), the thumb across the palm and at its two outer joints."""
    p = list(prm)
    if d == "Thumb":
        p[0] += s
        p[3] += 0.5 * s
        p[4] += 0.5 * s
    else:
        r = p[3] / max(p[2], 1.0)
        p[0] += s
        p[2] += s
        p[3] = p[2] * r
    return p


def _solve_s(f, target, lo=-30.0, hi=30.0, step=2.0):
    """The s nearest 0 in lo..hi where f(s) crosses target (f measured on a grid, then bisected), or the grid
    point with f nearest target."""
    grid = [lo + step * i for i in range(int(round((hi - lo) / step)) + 1)]
    vals = [f(x) for x in grid]
    best, cross = None, None
    for i in range(len(grid) - 1):
        a, b = vals[i] - target, vals[i + 1] - target
        if a == 0.0 or a * b < 0.0:
            mid = 0.5 * (grid[i] + grid[i + 1])
            if cross is None or abs(mid) < abs(cross[0]):
                cross = (mid, grid[i], grid[i + 1], a)
    if cross is None:
        k = min(range(len(grid)), key=lambda i: abs(vals[i] - target))
        return grid[k]
    _, x0, x1, a0 = cross
    for _ in range(14):
        m = 0.5 * (x0 + x1)
        am = f(m) - target
        if (am < 0.0) == (a0 < 0.0):
            x0, a0 = m, am
        else:
            x1 = m
    return 0.5 * (x0 + x1)


def _wrap_on(rig, side, pose, c, u, r, half, gap, digits, out_dir):
    """Close the listed digits onto a held cylinder (axis through c along u, radius r, half-length half),
    measured on the skin: each digit opens or closes until its nearest skin is `gap` off the surface, none
    inside. If the palm's own skin is inside the cylinder and out_dir is given, the cylinder moves out along
    it first. Returns (pose, cylinder centre)."""
    hp = _hand_points(rig, side)
    cn, un = np.array(c), np.array(u).astype(float)
    un /= np.linalg.norm(un)

    def gaps(X, mask):
        rel = X[mask] - cn
        t = rel @ un
        keep = np.abs(t) <= half
        if not keep.any():
            return 1e9
        rad = np.linalg.norm(rel[keep] - np.outer(t[keep], un), axis=1)
        return float((rad - r).min())

    if out_dir is not None:
        X = _posed_hand(rig, side, pose, ())
        g0 = gaps(X, hp.hand)
        if g0 < gap:
            c = c + out_dir.normalized() * (gap - g0)
            cn = np.array(c)
    pose = {d: list(v) for d, v in pose.items()}
    for d in digits:
        mask = hp.own[d]

        def f(sv, d=d, mask=mask):
            trial = dict(pose)
            trial[d] = _vary(d, pose[d], sv)
            return gaps(_posed_hand(rig, side, trial, (d,)), mask)

        sv = _solve_s(f, gap, -30.0, 25.0, 2.5)
        pose[d] = _vary(d, pose[d], sv)
    return pose, c


PRESS_COMPRESS_M = 0.005    # metres the soft middle of the palm (the pad, domed in the mesh) may flatten
                            # against a surface it presses on, so the heel and the knuckle pads reach it too
PRESS_THENAR_M = 0.003      # and the ball of the thumb
PRESS_TILTS = tuple(range(-4, 23, 2))   # degrees the press plane may lean from square to the palm normal


def _segment_tops(rig, side, pose, d, m, o, level):
    """Per segment of finger d (geometric: each skin point goes to the nearest bone segment), how far its
    outermost skin along m is from the plane at `level` (positive beyond it), in hand units."""
    hp = _hand_points(rig, side)
    g = rig.hands[side].digits[d]
    X = _posed_hand(rig, side, pose, (d,))[hp.own[d]]
    J = [np.array(v) for v in _digit_points(g, pose[d])[0]]
    best = np.full(len(X), np.inf)
    seg = np.zeros(len(X), int)
    tt = np.zeros(len(X))
    for i in range(3):
        a, b = J[i], J[i + 1]
        ab = b - a
        t = np.clip(((X - a) @ ab) / max(float(ab @ ab), 1e-18), 0.0, 1.0)
        dd = np.linalg.norm(X - (a + t[:, None] * ab), axis=1)
        c = dd < best
        best = np.where(c, dd, best)
        seg = np.where(c, i, seg)
        tt = np.where(c, t, tt)
    hgt = (X - o) @ m - level
    keep = (seg > 0) | (tt > 0.3)        # the base segment without the web it shares with its neighbours
    return [float(hgt[keep & (seg == i)].max()) if (keep & (seg == i)).any() else 0.0 for i in range(3)]


def _press_flat(rig, side, fp):
    """flat_press laid on a flat surface, measured on the skin. The palm's skin is domed in the mesh (thickest
    in its middle, thinner at the heel and the knuckle pads), so the surface is a plane leaning from square to
    the palm normal by an angle about the thumb-side axis (PRESS_TILTS), set as near the palm as nothing but
    the middle of the palm (by up to PRESS_COMPRESS_M: that soft pad flattens) and the ball of the thumb (by
    up to PRESS_THENAR_M) goes beyond it; of the angles, the one that brings the palm heel, the knuckle pads
    and the fingers nearest it, with the knuckles as near straight as that allows. Each finger's knuckle
    turns until its pad reaches the plane (the middle and end joints keep their small bend), and the thumb's
    pad comes down onto it (_thumb_contact). The plane (unit normal and level in the hand's rest frame) goes
    to rig.cache[f"press_plane_{side}"], where the plantings read it (_press_pose)."""
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    n, o, al = np.array(h.normal), np.array(h.origin), np.array(h.along)
    rel = hp.P - o
    u = (rel @ al) / h.hand_len
    nn = rel @ n
    palm_side = hp.hand & (nn > 0.5 * h.palm_level)
    if not palm_side.any():
        return fp
    # the palm from its heel to the knuckles, measured back from the knuckles (the wrist pivot sits further
    # up the cuff on some rigs): the palm is about 1.1 middle fingers long
    back = (1.0 - u) * h.hand_len
    palm_len = 1.1 * sum(h.digits["Mid"].lengths)
    heel = palm_side & (back > 0.72 * palm_len) & (back < palm_len)
    knuckles = palm_side & (back < 0.2 * palm_len) & (u < 1.05)
    core = palm_side & (back >= 0.2 * palm_len) & (back <= 0.72 * palm_len)
    thumb = sum(hp.W["Thumb"]) >= 0.5
    mm_u = 0.001 / rig.m_per_unit
    comp = PRESS_COMPRESS_M / rig.m_per_unit
    give_t = PRESS_THENAR_M / rig.m_per_unit
    base = {d: list(v) for d, v in fp.items()}
    # where the thumb's search starts on each plane: pressed back into the palm's plane, pad out along it
    thumb_start = [PRESS_THUMB_LIM["t_cf"][0] + 6.0, PRESS_THUMB_LIM["t_ca"][0] + 6.0, fp["Thumb"][2], 5.0, 5.0]

    def top(mask, m):
        return float((rel[mask] @ m).max()) if mask.any() else -1e9

    def fingers_to(m, level):
        out = {d: list(v) for d, v in base.items()}
        for d in FINGERS:
            mask = hp.own[d]

            def f(sv, d=d, mask=mask):
                trial = dict(out)
                trial[d] = [base[d][0] + sv] + base[d][1:]
                X = _posed_hand(rig, side, trial, (d,))
                return float(((X[mask] - o) @ m).max())

            out[d][0] = _clamp(base[d][0] + _solve_s(f, level, -45.0, 35.0, 2.5), LIM["mcp"][0], LIM["mcp"][1])
        return out

    def thumb_on(pose, m_v, level, tag=None, quick=False):
        x = _thumb_contact(rig, side, pose, _plane_surface(h.origin, m_v, level), 0.0005,
                           mcp=(PRESS_MIN["t_mcp"], 15.0), ip=(PRESS_MIN["t_ip"], 15.0), avoid=("Index",),
                           tag=tag, margin=PRESS_THUMB_MARGIN, quick=quick)
        X = _posed_hand(rig, side, dict(pose, Thumb=x), ("Thumb",))
        return x, float(((X[thumb] - o) @ np.array(m_v)).max())

    best = None
    for tilt in PRESS_TILTS:
        t = math.radians(tilt)
        m = math.cos(t) * n + math.sin(t) * al
        level = max(top(core, m) - comp, top(heel, m), top(knuckles, m))
        trial = fingers_to(m, level)
        # the ball of the thumb, as flat as it goes on this plane, may hold the plane further out
        _, t_top = thumb_on(dict(trial, Thumb=thumb_start), Vector(m.tolist()), level, quick=True)
        if t_top - level > give_t:
            level = t_top - give_t
            trial = fingers_to(m, level)
        gaps = [(top(heel, m) - level) / mm_u, (top(knuckles, m) - level) / mm_u]
        cost = 2.0 * gaps[0] ** 2 + gaps[1] ** 2
        for d in FINGERS:
            tops = [x / mm_u for x in _segment_tops(rig, side, trial, d, m, o, level)]
            cost += 0.1 * tops[0] ** 2 + 0.15 * tops[1] ** 2
            cost += 5.0 * sum(max(0.0, x - 0.5) ** 2 for x in tops)     # no finger skin through the surface
            cost += 0.03 * max(0.0, trial[d][0] - 5.0) ** 2      # knuckles near straight, as a pressed hand's
        if best is None or cost < best[0]:
            best = (cost, tilt, m, level, trial)
    _, tilt, m, level, fp = best
    m_v = Vector(m.tolist())
    # the thumb lies on the plane too (pressed flat, its base may go near its limits); where the ball of the
    # thumb still stands beyond the plane by more than its give, the plane moves out to it, the fingers follow
    for _ in range(4):
        x, t_top = thumb_on(fp, m_v, level, tag="flat_press")
        fp["Thumb"] = x
        excess = t_top - level - give_t
        if excess <= 0.2 * mm_u:
            break
        level += excess
        fp = dict(fingers_to(m, level), Thumb=x)
    # the plane the hand's skin only just touches, nothing pressed in (for a hand against another hand)
    X = _posed_hand(rig, side, fp)
    fingers = np.zeros(len(X), bool)
    for d in FINGERS:
        fingers |= hp.own[d]
    hard = max(level, float(((X[palm_side | fingers] - o) @ m).max()))
    rig.cache[f"press_plane_{side}"] = (m_v, level, tilt, hard)
    return fp


def _skin_lbs(g, P0, Wt, prm):
    """Rest points P0 (N x 3) moved by one digit's pose, each by its weights Wt[i] on the digit's three
    segments (linear blend skinning in the hand's rest frame; the rest of each point's weight stays put)."""
    Ws, mp = _fk(g, prm)
    X = P0.copy()
    for i in range(3):
        w = Wt[i]
        if not w.any():
            continue
        A = np.array(Ws[i])
        t = np.array(mp(i, g.heads[i])) - A @ np.array(g.heads[i])
        X += w[:, None] * (P0 @ A.T + t - P0)
    return X


def _finger_surface(rig, side, pose, finger, segs=(0, 1, 2), outer=False):
    """Distances from points to a posed finger's skin, for contacts measured on the real surface. Returns
    sd(X) -> (distance to the skin of the listed segments, negative where a point is inside the finger;
    depth inside the finger, 0 outside). A point is inside where it is nearer the finger's centre line than
    the finger's own skin is there (its nearest skin vertex); points behind the knuckle (in the palm, where
    the finger has no skin of its own) never are. outer: only the middle and end segments' skin (the base
    segment's blends into the web and palm, which neighbouring fingers share)."""
    hp = _hand_points(rig, side)
    g = rig.hands[side].digits[finger]
    own = _outer_skin(hp, finger) if outer else hp.own[finger]
    Xa = _posed_hand(rig, side, pose, (finger,))[own]
    tgt = np.zeros(len(hp.P), bool)
    for k in segs:
        tgt |= hp.seg[finger][k]
    tgt = tgt[own]
    J = [np.array(v) for v in _digit_points(g, pose[finger])[0]]

    def axis_d(Y, which=(0, 1, 2)):
        best = np.full(len(Y), np.inf)
        behind = np.zeros(len(Y), bool)
        for i in which:
            a, b = J[i], J[i + 1]
            ab = b - a
            t = ((Y - a) @ ab) / max(float(ab @ ab), 1e-18)
            dd = np.linalg.norm(Y - (a + np.clip(t, 0.0, 1.0)[:, None] * ab), axis=1)
            closer = dd < best
            best = np.where(closer, dd, best)
            behind = np.where(closer, (t < 0.0) if i == 0 else False, behind)
        return best, behind

    ra = axis_d(Xa)[0]
    if not tgt.any():
        tgt = np.ones(len(Xa), bool)
        segs = (0, 1, 2)
    near_r = 2.0 * float(ra.max())
    r_tgt = float(np.median(ra[tgt]))

    def sd(Y):
        # far from the finger, the distance is taken to the listed segments' centre line less their skin's
        # usual radius; near it, to the skin itself
        ad, behind = axis_d(Y)
        dist = axis_d(Y, segs)[0] - r_tgt
        depth = np.zeros(len(Y))
        near = ad < near_r
        if near.any():
            D = np.linalg.norm(Y[near][:, None, :] - Xa[None, :, :], axis=2)
            k = D.argmin(axis=1)
            dn = D[np.arange(len(k)), k]
            inside = (ad[near] < ra[k]) & ~behind[near]
            dist[near] = np.where(inside, -dn, D[:, tgt].min(axis=1))
            depth[near] = np.where(inside, dn, 0.0)
        return dist, depth

    return sd


def _cyl_surface(c, u, r, half):
    """sd(X) for a held cylinder (axis through c along u, radius r, half-length half): distance to its
    surface (negative inside) and depth inside it."""
    cn, un = np.array(c), np.array(u, float)
    un /= np.linalg.norm(un)

    def sd(Y):
        rel = Y - cn
        t = rel @ un
        rad = np.linalg.norm(rel - np.outer(t, un), axis=1) - r
        within = np.abs(t) <= half
        d = np.where(within, rad, np.hypot(np.maximum(rad, 0.0), np.abs(t) - half))
        return d, np.where(within & (rad < 0.0), -rad, 0.0)

    return sd


def _plane_surface(o, n, level):
    """sd(X) for a flat surface square to n at height `level` along n from o (the hand presses toward +n):
    distance to it (negative beyond it) and depth beyond it."""
    on, nn = np.array(o), np.array(n)

    def sd(Y):
        hgt = (Y - on) @ nn - level
        return -hgt, np.maximum(hgt, 0.0)

    return sd


def _palm_heights(h, Y):
    """palm_height for many points (N x 3) at once, with a mask of the points over the palm (between the
    wrist and the knuckles, across the palm's width, on its palm side)."""
    rel = Y - np.array(h.origin)
    u, r, n = rel @ np.array(h.along), rel @ np.array(h.radial), rel @ np.array(h.normal)
    grid = np.array(h.palm_grid)
    nu, nr = grid.shape
    fu = np.clip((u - h.map_u[0]) / (h.map_u[1] - h.map_u[0]) * nu - 0.5, 0.0, nu - 1.0)
    fr = np.clip((r - h.map_r[0]) / (h.map_r[1] - h.map_r[0]) * nr - 0.5, 0.0, nr - 1.0)
    i0, j0 = fu.astype(int), fr.astype(int)
    i1, j1 = np.minimum(i0 + 1, nu - 1), np.minimum(j0 + 1, nr - 1)
    tu, tr = fu - i0, fr - j0
    hgt = ((grid[i0, j0] * (1 - tr) + grid[i0, j1] * tr) * (1 - tu) + (grid[i1, j0] * (1 - tr) + grid[i1, j1] * tr) * tu)
    over = ((u > 0.1 * h.hand_len) & (u < 0.95 * h.hand_len) & (r > h.palm_radial[0]) & (r < h.palm_radial[1])
            & (n > h.back_level))
    return hgt, n, over


def _thumb_contact(rig, side, pose, surface, gap_m, meta_out=None, mcp=None, ip=None, avoid=(), palm_m=0.002,
                   starts=(), rest_ok=False, info=None, tag=None, margin=None, quick=False):
    """Solve the thumb's five parameters on the skin. Its pad (the end segment's skin) comes to gap_m metres
    from `surface` (sd(X) as from _finger_surface, _cyl_surface or _plane_surface); no thumb skin goes inside
    the surface (with rest_ok: no deeper than in the bind pose) or into the fingers listed in `avoid`; the two
    outer segments keep palm_m metres off the palm's skin (where already inside it in the bind pose, no
    deeper); the metacarpal stands meta_out (lo, hi) degrees out of the palm's plane toward the palm side;
    and MCP and IP flexion stay within mcp and ip (lo, hi). The solve keeps to those ranges closely (within a
    degree or so); when the pad can't reach, its distance gives way first. The base keeps THUMB_MARGIN
    inside its limits (margin: other degrees). info (a dict), if given, gets the pad's distance reached, in
    metres ("gap_m"). quick: one start and a short search (for trying many surfaces).
    tag names the pose: the other hand's answer for it (if already solved) is tried as a start too, and kept
    when it does about as well, so the two hands of a mirror-built character match."""
    h = rig.hands[side]
    g = h.digits["Thumb"]
    hp = _hand_points(rig, side)
    mm_u = 0.001 / rig.m_per_unit
    m = sum(hp.W["Thumb"]) >= 0.1          # the thumb's skin and the web it shares with the index and palm
    P0 = hp.P[m]
    Wt = [w[m] for w in hp.W["Thumb"]]
    pad = hp.seg["Thumb"][2][m]
    if not pad.any() or len(P0) == 0:
        return list(pose["Thumb"])
    # what these points' weight on the fingers does with the fingers as `pose` has them (fixed in the search)
    moved = np.zeros_like(P0)
    for d in FINGERS:
        Wd = [w[m] for w in hp.W[d]]
        if any(w.any() for w in Wd):
            moved += _skin_lbs(h.digits[d], P0, Wd, pose[d]) - P0
    gap = gap_m / rig.m_per_unit
    others = [_finger_surface(rig, side, pose, d) for d in avoid]
    # the palm: the outer segments may lie on it (palm_m off it), skin inside it in the bind pose no deeper
    outer = (Wt[1] + Wt[2]) > 0.3
    # rest_ok: the ball of the thumb (skin that moves mostly with the metacarpal), where it is already inside
    # the surface in the bind pose (on a flat surface the palm presses), may stay as deep as it is there
    rest_in = 0.0
    if rest_ok:
        rest_in = np.where(outer, 0.0, surface(_skin_lbs(g, P0, Wt, [0.0, 0.0, 0.0, g.rest[3], g.rest[4]]) + moved)[1])
    ph0, n0, over0 = _palm_heights(h, P0)
    rest_depth = np.where(over0 & outer, np.maximum(ph0 - n0, 0.0), 0.0)
    palm_keep = palm_m / rig.m_per_unit
    mg = THUMB_MARGIN if margin is None else margin
    lims = dict(LIM, **(PRESS_THUMB_LIM if margin is not None and margin <= PRESS_THUMB_MARGIN else {}))
    lim = [(lims[k][0] + mg, lims[k][1] - mg) for k in ("t_cf", "t_ca", "t_cr")]
    lim += [tuple(mcp) if mcp else LIM["t_mcp"], tuple(ip) if ip else LIM["t_ip"]]
    x0 = list(pose["Thumb"])

    def cost(x):
        X = _skin_lbs(g, P0, Wt, x) + moved
        d, depth = surface(X)
        e = abs(float(d[pad].min()) - gap) / mm_u
        c = e * e if e <= 3.0 else 6.0 * e - 9.0        # far off, the ranges below win over the distance
        c += _huber(np.maximum(depth - rest_in, 0.0) / (0.25 * mm_u))
        for sf in others:
            c += _huber(sf(X)[1] / (0.25 * mm_u))
        ph, nn, over = _palm_heights(h, X)
        need = np.where(over & outer, ph + np.where(rest_depth > 0, -rest_depth, palm_keep) - nn, 0.0)
        c += _huber(np.maximum(need, 0.0) / (0.5 * mm_u))
        for i, (lo, hi) in enumerate(lim):
            if x[i] < lo:
                c += ((lo - x[i]) / 0.5) ** 2
            elif x[i] > hi:
                c += ((x[i] - hi) / 0.5) ** 2
        if meta_out is not None:
            jt, _ = _digit_points(g, x)
            out = math.degrees(math.asin(_clamp((jt[1] - jt[0]).normalized().dot(h.normal), -1.0, 1.0)))
            if out < meta_out[0]:
                c += ((meta_out[0] - out) / 0.5) ** 2
            elif out > meta_out[1]:
                c += ((out - meta_out[1]) / 0.5) ** 2
        c += sum(((x[i] - x0[i]) / 30.0) ** 2 for i in range(5)) * 0.05
        return c

    best = None
    if quick:
        x, v = _nelder_mead(cost, [_clamp(x0[i], lim[i][0], lim[i][1]) for i in range(5)], [5.0] * 5, iters=120)
        x, v = _nelder_mead(cost, x, [1.5] * 5, iters=80)
        return list(x)
    cands = [x0] + [list(s_) for s_ in starts]
    mid = [0.5 * (lo + hi) for lo, hi in lim]
    cands.append([x0[0], x0[1], x0[2], mid[3], mid[4]])
    # starts away from the first guess too (a guess with the thumb inside a finger can trap the search)
    for kind in ("relaxed", "open", "fist"):
        d0 = _thumb_default(kind)
        cands.append([_clamp(d0[i], lim[i][0], lim[i][1]) for i in range(5)])
    rough = sorted((_nelder_mead(cost, st, [6.0] * 5, iters=160) for st in cands), key=lambda r: r[1])
    for x, v in rough[:2]:
        x, v = _nelder_mead(cost, x, [4.0] * 5, iters=300)
        x, v = _nelder_mead(cost, x, [1.5] * 5, iters=200)
        if best is None or v < best[1]:
            best = (x, v)
    other = rig.cache.get(f"thumbsol_{'R' if side == 'L' else 'L'}_{tag}") if tag else None
    if other is not None:
        x, v = _nelder_mead(cost, list(other), [1.5] * 5, iters=250)
        if v <= best[1] + 1.0:
            best = (x, v)
    if tag:
        rig.cache[f"thumbsol_{side}_{tag}"] = list(best[0])
    if info is not None:
        info["gap_m"] = float(surface(_skin_lbs(g, P0, Wt, best[0]) + moved)[0][pad].min()) * rig.m_per_unit
    return list(best[0])


def _huber(q, k=4.0):
    """Sum over q (>= 0) of q^2, growing only linearly past k (a search far inside still finds its way out)."""
    q = np.asarray(q, float)
    return float(np.sum(np.where(q <= k, q * q, 2.0 * k * q - k * k)))


PAIRS = (("Index", "Mid"), ("Mid", "Ring"), ("Ring", "Pinky"))
FINGER_GAP_M = 0.0005   # metres of skin kept between neighbouring fingers (or their bind-pose overlap, if more)


def _rest_pose(h):
    return {d: list(h.digits[d].rest) if d != "Thumb" else [0.0, 0.0, 0.0, h.digits[d].rest[3], h.digits[d].rest[4]]
            for d in DIGITS}


def _outer_skin(hp, d):
    """A finger's skin beyond its knuckle band: the middle and end segments' (the base segment's skin
    blends into the web and the palm, where neighbours share it)."""
    return hp.seg[d][1] | hp.seg[d][2]


def _pair_gap(rig, side, pose, a, b):
    """The skin gap (units) between two posed fingers: the least distance from either one's outer skin to
    the other's skin, negative where it is inside the other."""
    hp = _hand_points(rig, side)
    ga = float(_finger_surface(rig, side, pose, b, outer=True)(_posed_hand(rig, side, pose, (a,))[_outer_skin(hp, a)])[0].min())
    gb = float(_finger_surface(rig, side, pose, a, outer=True)(_posed_hand(rig, side, pose, (b,))[_outer_skin(hp, b)])[0].min())
    return min(ga, gb)


def _spread_skin(rig, side, pose, gap_m=FINGER_GAP_M, close_m=None, pairs=PAIRS, movers=None, max_turn=8.0,
                 step=0.5):
    """Neighbouring fingers measured on the skin: where two would sink into each other (deeper than they
    already touch in the bind pose), the outer one turns away at the knuckle (the index toward the thumb,
    the ring and little fingers toward the little-finger side; movers = {pair: (finger, +1 or -1)}
    overrides) until their skins are gap_m apart. With close_m, fingers further apart than that turn toward
    each other instead (a cup that holds water). At most max_turn degrees per finger."""
    h = rig.hands[side]
    pose = {d: list(v) for d, v in pose.items()}
    rest = _rest_pose(h)
    mpu = rig.m_per_unit
    for a, b in pairs:
        mover, sign = (movers or {}).get((a, b), (a, 1.0) if a == "Index" else (b, -1.0))
        lo = min(gap_m / mpu, _pair_gap(rig, side, rest, a, b) - 0.0002 / mpu)
        turned = 0.0
        g = _pair_gap(rig, side, pose, a, b)
        while g < lo and turned < max_turn:
            pose[mover][1] += sign * step
            turned += step
            g = _pair_gap(rig, side, pose, a, b)
        if close_m is not None:
            while g > close_m / mpu and turned > -max_turn:
                pose[mover][1] -= sign * step
                turned -= step
                g2 = _pair_gap(rig, side, pose, a, b)
                if g2 < lo:
                    pose[mover][1] += sign * step
                    break
                g = g2
    return pose


def _clear_palm_skin(rig, side, pose, keep_m=0.0005, digits=FINGERS):
    """Curled fingers measured on the skin: a finger whose outer skin (middle and end segments) would sink
    into the palm's (deeper than in the bind pose) opens, at the knuckle and middle joint together, the least
    that keeps it keep_m off it. Only the palm short of the knuckle band counts (the skin over the knuckles
    folds with the fingers)."""
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    pose = {d: list(v) for d, v in pose.items()}
    keep = keep_m / rig.m_per_unit
    u_all = (hp.P - np.array(h.origin)) @ np.array(h.along)
    for d in digits:
        m = _outer_skin(hp, d)
        ph0, n0, ov0 = _palm_heights(h, hp.P[m])
        allow = np.where(ov0, np.maximum(ph0 - n0, 0.0), 0.0)

        def depth(prm, d=d, m=m, allow=allow):
            trial = dict(pose)
            trial[d] = prm
            X = _posed_hand(rig, side, trial, (d,))[m]
            ph, nn, ov = _palm_heights(h, X)
            ov &= ((X - np.array(h.origin)) @ np.array(h.along)) < 0.8 * h.hand_len
            need = np.where(ov, ph + np.where(allow > 0, -allow, keep) - nn, -1.0)
            return float(need.max())

        if depth(pose[d]) <= 0.0:
            continue
        for k in range(1, 41):
            trial = _vary(d, pose[d], -1.0 * k)
            if depth(trial) <= 0.0 or k == 40:
                pose[d] = trial
                break
    return pose


def _thumb_meta_out(h, prm):
    """Degrees the thumb's metacarpal stands out of the palm's plane toward the palm side."""
    j, _ = _digit_points(h.digits["Thumb"], prm)
    return math.degrees(math.asin(_clamp((j[1] - j[0]).normalized().dot(h.normal), -1.0, 1.0)))


def _build_poses(rig, side):
    h = rig.hands[side]
    P = {}
    th = h.digits["Thumb"]
    rt = th.radius[2]

    # relaxed: cascade, small spread; thumb pad near the side of the index's middle segment
    rel = _fingers(h, side, RELAXED, (3.5, 3.0, 4.5))
    rel = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, rel))))
    tgt = _index_side_point(h, rel, 1, rt * 0.45, 0.35) + h.normal * (h.digits["Index"].radius[1] * 0.4)
    jj, _ = _digit_points(h.digits["Index"], rel["Index"])
    padd = (jj[1].lerp(jj[2], 0.35) - tgt).normalized()
    rel["Thumb"] = _thumb_ik(h, rel, tgt, padd, _thumb_default("relaxed"), avoid=("Index",), flex_min=(10.0, 14.0),
                             meta_out=(30.0, 40.0))
    # The resting thumb is turned partway toward the palm (its metacarpal 30-40 degrees out of the palm's
    # plane), softly bent (MCP 10-15, IP 10-20), with its pad by the side of the index. A thumb too short
    # for its pad to come within 5 mm of the index that way (Rafi's reaches only to his index knuckle) turns
    # in less, 5 degrees at a time down to 20-30, so it still lies by the index instead of standing off it.
    surf = _finger_surface(rig, side, rel, "Index", (0, 1))
    for lo in (30.0, 25.0, 20.0):
        info = {}
        x = _thumb_contact(rig, side, rel, surf, 0.0015, meta_out=(lo, lo + 10.0), mcp=(10.0, 15.0), ip=(10.0, 20.0),
                           info=info, tag=f"relaxed{lo:.0f}")
        if info["gap_m"] <= 0.005:
            break
    rel["Thumb"] = x
    P["relaxed"] = _limit(rel)

    # open (wave, cheer, greet): open but alive
    op = _fingers(h, side, OPEN, (6.0, 5.5, 7.0))
    op = _separate(h, op)
    g = th
    # thumb out about 35 degrees from the index, a little in front of the palm, softly bent
    dir_open = (_rot(h.normal, 0.0) @ h.along)
    probe = _rot(h.normal, 35.0) @ h.along
    if (probe - h.along).dot(h.radial) < 0:
        probe = _rot(h.normal, -35.0) @ h.along
    dir_open = (probe + h.normal * 0.35).normalized()
    tgt = g.joints[1] + dir_open * (g.lengths[1] + g.lengths[2]) * 0.98
    op["Thumb"] = _thumb_ik(h, op, tgt, None, _thumb_default("open"), avoid=("Index",), flex_min=(4.0, 8.0))
    P["open"] = _limit(op)

    # soft fist (running): loose, thumb resting along the index finger
    sf = _fingers(h, side, SOFT_FIST, (1.0, 1.0, 1.5))
    sf = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, sf), together=True)))
    tgt = _index_side_point(h, sf, 1, rt * 0.05)
    jj, _ = _digit_points(h.digits["Index"], sf["Index"])
    padd = (jj[1].lerp(jj[2], 0.5) - tgt).normalized()
    sf["Thumb"] = _thumb_ik(h, sf, tgt, padd, _thumb_default("fist"), avoid=("Index",), flex_min=(18.0, 22.0),
                            meta_out=(25.0, 45.0))
    sf["Thumb"] = _thumb_contact(rig, side, sf, _finger_surface(rig, side, sf, "Index", (1,)), THUMB_REST_GAP_M,
                                 meta_out=(20.0, 45.0), mcp=(15.0, 45.0), ip=(10.0, 45.0), avoid=("Index",),
                                 tag="soft_fist")
    P["soft_fist"] = _limit(sf)

    # grip: wrap a bar about 3 cm thick (final size)
    P["grip"], rig.cache[f"bar_{side}"] = _grip_pose(rig, h, side)

    # flat press: palm flat, fingers spread a little and nearly straight, thumb out along the surface
    fp = {}
    sp = _spreads(h, (6.0, 5.0, 6.5))
    for d, (pip, dip) in dict(Index=(6, 5), Mid=(6, 5), Ring=(7, 5), Pinky=(8, 6)).items():
        g = h.digits[d]
        best = None
        for mcp in [x * 0.5 for x in range(-24, 17)]:      # pick the MCP that lays the fingertip on the surface
            pad, _ = _pad_point(g, [mcp, sp[d], pip, dip])
            lvl = (pad - h.origin).dot(h.normal)
            err = abs(lvl - h.palm_level)
            if best is None or err < best[0]:
                best = (err, mcp)
        fp[d] = [best[1], sp[d], pip, dip]
    fp = _separate(h, fp)
    probe = _rot(h.normal, 42.0) @ h.along
    if (probe - h.along).dot(h.radial) < 0:
        probe = _rot(h.normal, -42.0) @ h.along
    tgt = th.joints[1] + probe * (th.lengths[1] + th.lengths[2]) * 0.97
    tgt = tgt + h.normal * ((h.palm_level - th.radius[2]) - (tgt - h.origin).dot(h.normal))
    fp["Thumb"] = _thumb_ik(h, fp, tgt, h.normal.copy(), _thumb_default("flat"), w_pad=0.4, avoid=("Index",),
                            flex_min=(0.0, 4.0))
    fp = _press_flat(rig, side, _limit(fp, pressure=True))
    P["flat_press"] = _limit(fp, pressure=True)

    # pinch (chalk, bead): thumb, index and middle tips meet around a 1 cm stick; ring and pinky curl more
    P["pinch"], rig.cache[f"pinch_{side}"] = _pinch_pose(rig, h, side)

    # point: index out but gently curved, the others curled, thumb over the middle finger
    pt = _fingers(h, side, dict(Index=(6, 8, 5), **POINT_CURL), (2.0, 1.0, 1.5))
    pt = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, pt), together=True)))
    gm = h.digits["Mid"]
    jm, Wm = _digit_points(gm, pt["Mid"])
    seg_mid = jm[1].lerp(jm[2], 0.55)
    out_dir = (h.radial * 0.6 - h.along * 0.2 + h.normal * 0.8).normalized()
    tgt = seg_mid + out_dir * (gm.radius[1] + rt * 0.1)
    pt["Thumb"] = _thumb_ik(h, pt, tgt, (seg_mid - tgt).normalized(), _thumb_default("fist"), avoid=("Index", "Mid"),
                            flex_min=(10.0, 14.0))
    pt["Thumb"] = _thumb_contact(rig, side, pt, _finger_surface(rig, side, pt, "Mid", (1,)), 0.001,
                                 mcp=(5.0, 50.0), ip=(5.0, 50.0), avoid=("Index",), tag="point")
    P["point"] = _limit(pt)

    # cup (palm up, carrying something small): fingers together and softly curled, thumb along the index
    cu = _fingers(h, side, CUP, (0.5, 0.5, 1.0))
    cu = _spread_skin(rig, side, _separate(h, cu, together=True), close_m=0.001)
    tgt = _index_side_point(h, cu, 0, rt * 0.3) + h.normal * (rt * 0.5)
    cu["Thumb"] = _thumb_ik(h, cu, tgt, -h.radial, _thumb_default("relaxed"), avoid=("Index",), flex_min=(6.0, 10.0))
    cu["Thumb"] = _thumb_contact(rig, side, cu, _finger_surface(rig, side, cu, "Index", (0, 1)), THUMB_REST_GAP_M,
                                 mcp=(6.0, 25.0), ip=(8.0, 25.0), tag="cup")
    P["cup"] = _limit(cu)
    return P


def _close_on(g, prm, collide, rates=(1.0, 1.3, 0.9), limits=(88.0, 98.0, 75.0), step=0.5):
    """Close a finger the way a hand closes on an object: MCP, PIPJ and DIP flex together; when a segment
    touches, that joint and the ones before it stop and the rest keep closing."""
    prm = list(prm)
    idx = (0, 2, 3)
    active = [True, True, True]
    for _ in range(800):
        if not any(active):
            break
        trial = list(prm)
        for k in range(3):
            if active[k]:
                trial[idx[k]] = min(limits[k], trial[idx[k]] + rates[k] * step)
        if trial == prm:
            break
        j, _ = _digit_points(g, trial)
        hit = next((si for si in range(3) if collide(j[si], j[si + 1], g.radius[si])), None)
        if hit is None:
            prm = trial
            for k in range(3):
                if prm[idx[k]] >= limits[k]:
                    active[k] = False
        else:
            for k in range(hit + 1):
                active[k] = False
    return prm


def _wrap_angle(c, e1, e2, pts):
    """Degrees a finger wraps round a bar (axis through c, seen in the plane e1, e2), summed joint to
    joint from the knuckle to the tip, so wraps past 180 degrees count fully."""
    tot = 0.0
    for p, q in zip(pts[:-1], pts[1:]):
        a, b = p - c, q - c
        a1, a2, b1, b2 = a.dot(e1), a.dot(e2), b.dot(e1), b.dot(e2)
        tot += math.degrees(math.atan2(a1 * b2 - a2 * b1, a1 * b1 + a2 * b2))
    return tot


GRIP = dict(Index=(55, 72, 45), Mid=(60, 78, 48), Ring=(63, 80, 50), Pinky=(66, 78, 48))


def _grip_pose(rig, h, side):
    """A power grip on a bar about 3 cm thick (final size) lying across the hand along the knuckle line.

    The fingers keep a natural power-grip shape (GRIP, the usual cascade) and are opened together just
    enough for the bar to fit inside them: in front of the palm, with the middle and ring fingers wrapped
    at least half way round it. Fingers that don't yet touch it then close on it, and the thumb closes on
    the bar from the other side."""
    R = 0.015 / rig.m_per_unit
    L = h.hand_len
    mcps = {d: h.digits[d].joints[0] for d in FINGERS}
    u = (mcps["Index"] - mcps["Pinky"]).normalized()
    k0 = sum(mcps.values(), Vector()) / 4
    e2 = (h.normal - u * h.normal.dot(u)).normalized()
    e1 = e2.cross(u).normalized()
    if e1.dot(h.along) < 0:
        e1 = -e1
    sp = _spreads(h, (1.0, 1.0, 1.5))
    half = 0.5 * (mcps["Index"] - mcps["Pinky"]).length
    n_e2 = e2.dot(h.normal)
    xs = np.linspace(-0.8 * L, 0.7 * L, 121)
    ys = np.linspace(-0.2 * L, 1.4 * L, 121)
    Hx = []
    for x in xs:
        worst = -1e9
        for t in (-1.0, -0.5, 0.0, 0.5, 1.0):
            P = k0 + e1 * float(x) + u * (t * half)
            if 0.0 < (P - h.origin).dot(h.along) < 0.98 * L:
                worst = max(worst, palm_height(h, P) - (P - h.origin).dot(h.normal))
        Hx.append(worst / n_e2 if worst > -1e8 else -1e3)
    Hx = np.array(Hx)
    X, Y = np.meshgrid(xs, ys, indexing="ij")

    def pose_at(f):
        return {d: [GRIP[d][0] * f, sp[d], GRIP[d][1] * f, GRIP[d][2] * f] for d in FINGERS}

    def fit(pose):
        clear = Y - Hx[:, None]
        wind = {}
        for d in FINGERS:
            g = h.digits[d]
            j, _ = _digit_points(g, pose[d])
            pts = [((q - k0).dot(e1), (q - k0).dot(e2)) for q in j]
            for i in range(3):
                a, b = pts[i], pts[i + 1]
                dx, dy = b[0] - a[0], b[1] - a[1]
                l2 = dx * dx + dy * dy
                t = np.clip(((X - a[0]) * dx + (Y - a[1]) * dy) / max(l2, 1e-18), 0.0, 1.0)
                clear = np.minimum(clear, np.hypot(X - (a[0] + t * dx), Y - (a[1] + t * dy)) - g.radius[i])
            if d in ("Mid", "Ring"):
                w = np.zeros_like(X)
                for i in range(3):
                    ax, ay = pts[i][0] - X, pts[i][1] - Y
                    bx, by = pts[i + 1][0] - X, pts[i + 1][1] - Y
                    w += np.degrees(np.arctan2(ax * by - ay * bx, ax * bx + ay * by))
                wind[d] = w
        ok = (wind["Mid"] >= 150.0) & (wind["Ring"] >= 150.0)
        if not ok.any():
            return -1e9, None
        cl = np.where(ok, clear, -1e9)
        k = int(np.argmax(cl))
        i, jj = divmod(k, cl.shape[1])
        return float(cl[i, jj]), k0 + e1 * float(xs[i]) + e2 * float(ys[jj])

    f, c = None, None
    prev = None
    for step in range(21):
        ff = 1.3 - 0.05 * step
        r, cc = fit(pose_at(ff))
        if r >= R:
            f, c = ff, cc
            if prev is not None:  # refine between this and the more closed shape that didn't fit
                lo, hi = ff, prev
                for _ in range(6):
                    mid = 0.5 * (lo + hi)
                    r2, c2 = fit(pose_at(mid))
                    if r2 >= R:
                        lo, f, c = mid, mid, c2
                    else:
                        hi = mid
            break
        prev = ff
    if c is None:  # no shape encloses the bar: hold it loosely in front of the palm
        f = 0.8
        x = -0.25 * L
        c = k0 + e1 * x + e2 * (float(np.interp(x, xs, Hx)) + R)
    pose = pose_at(f)

    def touches(a, b, r):
        return _seg_line(a, b, c, u) < R + r * 0.95

    for d in FINGERS:
        pose[d] = _close_on(h.digits[d], pose[d], touches, step=0.5)
    pose = _spread_skin(rig, side, _separate(h, pose, together=True))
    th = h.digits["Thumb"]
    gi = h.digits["Index"]
    ji, _ = _digit_points(gi, pose["Index"])
    u_idx = (ji[1] - c).dot(u)

    def goal(pad, padn):
        # pad on the bar's surface, near the index finger along the bar, facing the bar
        w = pad - c
        along_bar = w.dot(u)
        radial_d = (w - u * along_bar).length
        cst = ((radial_d - (R + 0.0005 / rig.m_per_unit)) / sum(th.lengths)) ** 2
        lo_, hi_ = u_idx - 1.5 * gi.radius[1], u_idx + 2.5 * gi.radius[1]
        if along_bar < lo_:
            cst += ((lo_ - along_bar) / sum(th.lengths)) ** 2
        elif along_bar > hi_:
            cst += ((along_bar - hi_) / sum(th.lengths)) ** 2
        toward = -(w - u * along_bar).normalized()
        cst += 0.004 * (1.0 - padn.dot(toward))
        # as far round the front of the bar (away from the palm) as the thumb reaches: it closes over it
        cst += 0.03 * max(0.0, 0.9 + toward.dot(e2)) ** 2
        return cst

    pose["Thumb"] = _thumb_ik(h, pose, None, None, _thumb_default("fist"), avoid=("Index", "Mid"),
                              bar=(c, u, R), goal=goal)
    rig.cache[f"grip_close_{side}"] = f
    # The fingers close on the bar's skin, then the thumb (on its skin, not into the index); where the palm,
    # the web or the ball of the thumb would still be inside the bar, the bar moves out of the palm and the
    # hand closes on it again.
    half = 0.06 / rig.m_per_unit
    hp = _hand_points(rig, side)
    fixed = ~(hp.own["Index"] | hp.own["Mid"] | hp.own["Ring"] | hp.own["Pinky"])
    un = np.array(u)
    pose = _limit(pose)
    for it in range(4):
        pose, c = _wrap_on(rig, side, pose, c, u, R, half, GRIP_GAP_M / rig.m_per_unit, FINGERS, e2)
        pose["Thumb"] = _thumb_contact(rig, side, pose, _cyl_surface(c, u, R, half), GRIP_GAP_M, mcp=(5.0, 55.0),
                                       ip=(5.0, 70.0), avoid=("Index",))
        rel = _posed_hand(rig, side, pose)[fixed] - np.array(c)
        t = rel @ un
        rad = np.linalg.norm(rel - np.outer(t, un), axis=1)
        deep = (np.abs(t) <= half) & (rad < R)
        if not deep.any() or it == 3:
            break
        c = c + e2 * float(R + GRIP_GAP_M / rig.m_per_unit - rad[deep].min())
    return _limit(pose), (c, u, R)


PINCH_DIR = (0.62, -0.35, 0.70)  # held stick, back end to tip: along the hand, to the thumb side, out of the palm
STICK_TIP_OUT = 0.03   # metres (final size) the held stick's tip stands out past the tripod centre (held at its middle)
STICK_LENGTH = 0.06    # metres, the chalk gestures.py draws with


def _pinch_pose(rig, h, side):
    """Tripod (precision) hold of a stick about 1 cm thick (final size), such as chalk: the index pad on
    top of it, the thumb pad on its thumb side, the middle finger under it from the little-finger side;
    the ring and little fingers curl more. The stick runs from the web of the thumb out between the
    fingertips (PINCH_DIR, in the hand's along / thumb-side / palm-side axes)."""
    rc = 0.005 / rig.m_per_unit
    pose = _fingers(h, side, dict(Index=(45, 42, 14), Mid=(50, 52, 20), Ring=(58, 66, 30), Pinky=(62, 68, 30)),
                    (1.0, 1.5, 2.0), asym=False)
    pose = _separate(h, _clear_palm(h, pose), together=True)
    a_s = (h.along * PINCH_DIR[0] + h.radial * PINCH_DIR[1] + h.normal * PINCH_DIR[2]).normalized()
    n_p = (h.normal - a_s * h.normal.dot(a_s)).normalized()
    r_p = (h.radial - a_s * h.radial.dot(a_s))
    r_p = (r_p - n_p * r_p.dot(n_p)).normalized()
    dirs = dict(Index=-n_p, Mid=(-r_p * 0.75 + n_p * 0.65).normalized(), Thumb=r_p)  # stick axis -> pad
    gi, gm, th = h.digits["Index"], h.digits["Mid"], h.digits["Thumb"]
    pi, _ = _pad_point(gi, pose["Index"])
    pm, _ = _pad_point(gm, pose["Mid"])
    S = ((pi - dirs["Index"] * rc) + (pm - dirs["Mid"] * rc)) / 2
    spr = {d: (pose[d][1] - 12.0, pose[d][1] + 12.0) for d in ("Index", "Mid")}
    for _ in range(6):
        pose["Index"] = _finger_reach(h, "Index", pose["Index"], S + dirs["Index"] * rc, spread_range=spr["Index"])
        pose["Mid"] = _finger_reach(h, "Mid", pose["Mid"], S + dirs["Mid"] * rc, spread_range=spr["Mid"])
        pose["Thumb"] = _thumb_ik(h, pose, S + dirs["Thumb"] * rc, -dirs["Thumb"], _thumb_default("fist"),
                                  w_pad=0.4, avoid=("Ring",), iters=400, flex_min=(6.0, 10.0))
        pi, _ = _pad_point(gi, pose["Index"])
        pm, _ = _pad_point(gm, pose["Mid"])
        pt, _ = _pad_point(th, pose["Thumb"])
        S = ((pi - dirs["Index"] * rc) + (pm - dirs["Mid"] * rc) + (pt - dirs["Thumb"] * rc)) / 3
    miss = [(pi - (S + dirs["Index"] * rc)).length, (pm - (S + dirs["Mid"] * rc)).length,
            (pt - (S + dirs["Thumb"] * rc)).length]
    # the pads on the stick's real surface: no skin inside it, the thumb, index and middle each just on it.
    # The stick's back end lies against the web of the thumb; where the rest of the hand's skin (web, palm,
    # ring and little fingers) would be inside it, the stick moves out, square to its axis, away from that
    # skin, and the pads close on it again.
    half = 0.5 * STICK_LENGTH / rig.m_per_unit
    hp = _hand_points(rig, side)
    rest = ~(hp.own["Index"] | hp.own["Mid"] | hp.own["Thumb"])
    un = np.array(a_s)
    pose = _spread_skin(rig, side, _limit(pose), movers={("Index", "Mid"): ("Mid", -1.0)})
    for it in range(4):
        c_st = S + a_s * ((STICK_TIP_OUT - 0.5 * STICK_LENGTH) / rig.m_per_unit)
        pose, _ = _wrap_on(rig, side, pose, c_st, a_s, rc, half, PINCH_GAP_M / rig.m_per_unit, ("Index", "Mid"), None)
        pose["Thumb"] = _thumb_contact(rig, side, pose, _cyl_surface(c_st, a_s, rc, half), PINCH_GAP_M,
                                       mcp=(5.0, 55.0), ip=(5.0, 60.0), avoid=("Index", "Mid"))
        X = _posed_hand(rig, side, pose)[rest]
        rel = X - np.array(c_st)
        t = rel @ un
        radv = rel - np.outer(t, un)
        rad = np.linalg.norm(radv, axis=1)
        deep = (np.abs(t) <= half) & (rad < rc + PINCH_GAP_M / rig.m_per_unit)
        if not deep.any() or it == 3:
            break
        dirs_in = radv[deep] / np.maximum(rad[deep], 1e-12)[:, None]
        away = -dirs_in.mean(axis=0)
        if np.linalg.norm(away) < 1e-6:
            break
        away /= np.linalg.norm(away)
        S = S + Vector(away) * float(rc + PINCH_GAP_M / rig.m_per_unit - rad[deep].min())
    return _limit(pose), (S, a_s, miss)


def poses(rig, side):
    key = f"poses_{side}"
    if key not in rig.cache:
        rig.cache[key] = _build_poses(rig, side)
    return rig.cache[key]


def hold_geometry(rig, side, kind):
    """Where the held object sits in hand_grip ("grip": the 3 cm bar) or hand_pinch ("pinch": a 1 cm
    stick such as chalk), in the armature's rest space: (start point, end point, radius). Attached to
    the hand bone; for test renders and for lining up props."""
    poses(rig, side)
    h = rig.hands[side]
    if kind == "grip":
        c, u, R = rig.cache[f"bar_{side}"]
        half = 0.06 / rig.m_per_unit
        return c - u * half, c + u * half, R
    centre, stick, _ = rig.cache[f"pinch_{side}"]
    tip = centre + stick * (STICK_TIP_OUT / rig.m_per_unit)
    return tip - stick * (STICK_LENGTH / rig.m_per_unit), tip, 0.005 / rig.m_per_unit


def chalk_spec(rig, side="R"):
    """The chalk that hand_pinch (and the chalk_* actions' pinch) holds, in gestures.CHALK's format: metres
    at the final height, in the frame gestures.py builds from the right hand's joints (origin at the wrist,
    "along" to the middle finger's knuckle, "thumb side" from the little finger's knuckle toward the index
    finger's knuckle, "palm side" = thumb side x along). character_kit.py passes it on before making the
    chalk gestures, so the arm brings this chalk's tip to the slate:
        gestures.CHALK.update(hands.chalk_spec(rig))"""
    poses(rig, side)
    h = rig.hands[side]
    centre, stick, _ = rig.cache[f"pinch_{side}"]
    wrist, along, thumb = h.origin, h.along, h.radial   # built from the same joints as gestures.py's frame
    palm = thumb.cross(along) if side == "R" else along.cross(thumb)
    tip = centre + stick * (STICK_TIP_OUT / rig.m_per_unit)
    r = (tip - wrist) * rig.m_per_unit
    return {"tip": (r.dot(along), r.dot(thumb), r.dot(palm)),
            "axis": (stick.dot(along), stick.dot(thumb), stick.dot(palm)),
            "length": STICK_LENGTH}


def stress_poses(rig):
    """Extreme poses for the skinning stress test: full fist, full spread, flat hand."""
    out = {}
    for name in ("fist", "spread", "flat"):
        both = {}
        for s in SIDES:
            h = rig.hands[s]
            if name == "fist":
                p = _fingers(h, s, FIST, (0.0, 0.0, 0.0), asym=False)
                gi, gt = h.digits["Index"], h.digits["Thumb"]
                ji, _ = _digit_points(gi, p["Index"])
                mid = ji[1].lerp(ji[2], 0.5)
                gap = gi.radius[1] + gt.radius[2]
                # the thumb pad lies over the folded index's middle segment; a short thumb (Rafi's: its base
                # is 7.0 cm from there and the thumb is 6.6 cm long) settles on that segment's thumb side
                over = mid + (h.radial * 0.3 + h.normal * 0.6 + h.along * 0.6).normalized() * gap
                side = mid + h.radial * gap
                Lt = sum(gt.lengths)

                def goal(pad, padn, over=over, side=side, Lt=Lt):
                    seg = over - side
                    t = _clamp((pad - side).dot(seg) / max(seg.length_squared, 1e-12), 0.0, 1.0)
                    return ((pad - (side + seg * t)).length / Lt) ** 2 + 0.05 * ((pad - over).length / Lt) ** 2

                # a full fist bends the thumb's own joints hard too (that is what the skin test needs)
                start = [35.0, 25.0, 35.0, 45.0, 50.0]
                p["Thumb"] = _thumb_ik(h, p, over, None, start, avoid=("Index", "Mid"), flex_min=(35.0, 40.0))
                if (_pad_point(gt, p["Thumb"])[0] - over).length > 0.5 * gap:
                    p["Thumb"] = _thumb_ik(h, p, over, None, start, avoid=("Index", "Mid"), goal=goal,
                                           flex_min=(35.0, 40.0))
            elif name == "spread":
                m = h.digits["Mid"].rest[1]
                p = {d: [3.0, m + dsp, 4.0, 3.0] for d, dsp in dict(Index=16.0, Mid=0.0, Ring=-14.0, Pinky=-28.0).items()}
                p["Thumb"] = [-30.0, -15.0, -10.0, 0.0, 2.0]
            else:
                p = {d: [-8.0, h.digits[d].rest[1], 0.0, 0.0] for d in FINGERS}
                p["Thumb"] = [-10.0, -12.0, 0.0, 0.0, 2.0]
            both[s] = p
        out[name] = both
    return out


# ============================================================================================ actions
def _channelbag(act):
    slot = act.slots[0] if len(act.slots) else None
    if slot is None:
        return None
    for layer in act.layers:
        for strip in layer.strips:
            cb = strip.channelbag(slot)
            if cb is not None:
                return cb
    return None


def _ensure_channelbag(arm, act):
    cb = _channelbag(act)
    if cb is not None:
        return cb
    ad = arm.animation_data or arm.animation_data_create()
    keep, keep_slot = ad.action, getattr(ad, "action_slot", None)
    ad.action = act
    act.fcurve_ensure_for_datablock(arm, 'pose.bones["Root"].rotation_quaternion' if "Root" in arm.pose.bones else
                                    f'pose.bones["{arm.pose.bones[0].name}"].rotation_quaternion', index=0)
    cb = _channelbag(act)
    for fc in list(cb.fcurves):
        if len(fc.keyframe_points) == 0:
            cb.fcurves.remove(fc)
    ad.action = keep
    if keep is not None and keep_slot is not None:
        ad.action_slot = keep_slot
    return cb


def _key_times(act):
    cb = _channelbag(act)
    ts = set()
    if cb is not None:
        for fc in cb.fcurves:
            for k in fc.keyframe_points:
                ts.add(round(k.co.x, 4))
    if len(ts) < 2:
        f0, f1 = act.frame_range
        ts = {round(f0 + i, 4) for i in range(int(math.floor(f1 - f0)) + 1)} | {round(f1, 4)}
    return sorted(ts)


def _write_quat_keys(cb, bone, times, quats):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    prev = None
    fixed = []
    for q in quats:
        q = q.normalized()
        if prev is not None and q.dot(prev) < 0:
            q = -q
        fixed.append(q)
        prev = q
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    for i in range(4):
        fc = cb.fcurves.find(path, index=i)
        if fc is None:
            fc = cb.fcurves.new(path, index=i)
            try:
                grp = cb.groups.get(bone) or cb.groups.new(bone)
                fc.group = grp
            except Exception:
                pass
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(times))
        co = []
        for t, q in zip(times, fixed):
            co += [t, q[i]]
        fc.keyframe_points.foreach_set("co", co)
        fc.keyframe_points.foreach_set("interpolation", [lin] * len(times))
        fc.update()


def _read_quats(cb, bone, times):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    fcs = [cb.fcurves.find(path, index=i) for i in range(4)] if cb is not None else [None] * 4
    if any(fc is None for fc in fcs):
        return None
    return [Quaternion([fcs[i].evaluate(t) for i in range(4)]).normalized() for t in times]


class _Sampler:
    """Evaluates an action at its key times (with mesh deformation switched off for speed)."""

    def __init__(self, arm, act):
        self.arm, self.act = arm, act
        self.scene = bpy.context.scene

    def __enter__(self):
        arm = self.arm
        self.ad = arm.animation_data or arm.animation_data_create()
        self.keep = (self.ad.action, getattr(self.ad, "action_slot", None), self.scene.frame_current,
                     self.scene.frame_subframe)
        self.mods = []
        for o in _skinned_meshes(arm):
            for m in o.modifiers:
                if m.show_viewport:
                    self.mods.append(m)
                    m.show_viewport = False
        self.mute = [(tr, tr.mute) for tr in self.ad.nla_tracks]
        for tr, _ in self.mute:
            tr.mute = True
        self.ad.action = self.act
        if len(self.act.slots):
            self.ad.action_slot = self.act.slots[0]
        return self

    def at(self, t):
        i = math.floor(t)
        self.scene.frame_set(int(i), subframe=float(t - i))

    def __exit__(self, *exc):
        a, slot, f, sub = self.keep
        self.ad.action = a
        if a is not None and slot is not None:
            try:
                self.ad.action_slot = slot
            except Exception:
                pass
        for tr, m in self.mute:
            tr.mute = m
        for m in self.mods:
            m.show_viewport = True
        self.scene.frame_set(f, subframe=sub)
        return False


def _hand_world(arm, h):
    """Matrix taking the hand's rest-space points to their current armature-space positions."""
    pb = arm.pose.bones[h.bone]
    return pb.matrix @ h.B.inverted()


def _body_bone(arm):
    """The bone that carries the body's motion (Tripo: Hip, under BoneRoot)."""
    pbs = arm.pose.bones
    if "Hip" in pbs:
        return pbs["Hip"]
    roots = [pb for pb in pbs if pb.parent is None]
    for r in roots:
        if r.children:
            return r.children[0]
    return roots[0]


def _sample_motion(arm, rig, act, times):
    """Per key time and hand: hand transform, palm centre, palm normal, fingertip reference point, shoulder,
    and the body (hip) transform."""
    data = {s: [] for s in SIDES}
    hipb = _body_bone(arm)
    with _Sampler(arm, act) as S:
        for t in times:
            S.at(t)
            hip = hipb.matrix.copy()
            for s in SIDES:
                h = rig.hands[s]
                M = _hand_world(arm, h)
                R3 = M.to_3x3()
                tipref = h.digits["Mid"].tip
                sh = arm.pose.bones.get(f"{s}_Upperarm")
                data[s].append(dict(
                    M=M.copy(), palm=M @ h.palm_centre, n=(R3 @ h.normal).normalized(),
                    along=(R3 @ h.along).normalized(), tip=M @ tipref,
                    shoulder=(sh.head.copy() if sh else M @ h.origin),
                    quats={n: arm.pose.bones[n].rotation_quaternion.copy() for d in DIGITS for n in h.digits[d].bones},
                    hand_q=arm.pose.bones[h.bone].rotation_quaternion.copy(), hip=hip))
    return data


def _second_diff(xs, ts, cyclic):
    """Second time derivative at each sample. Cyclic: the last sample is the first moment of the next loop;
    across the seam the loop's own displacement (root motion, or an end that misses the start) is taken
    out, so the seam reads as the motion carrying on."""
    n = len(xs)

    def zero(x):
        return Vector() if isinstance(x, Vector) else 0.0

    def d2(xp, xi, xn, tp, ti, tn):
        h1, h2 = ti - tp, tn - ti
        if h1 <= 0 or h2 <= 0:
            return zero(xi)
        return ((xn - xi) / h2 - (xi - xp) / h1) * (2.0 / (h1 + h2))

    if n < 3:
        return [zero(x) for x in xs]
    if cyclic:
        m = n - 1
        T = ts[m] - ts[0]
        D = xs[m] - xs[0]
        out = [d2(xs[m - 1] - D, xs[0], xs[1], ts[m - 1] - T, ts[0], ts[1])]
        for i in range(1, m):
            out.append(d2(xs[i - 1], xs[i], xs[i + 1], ts[i - 1], ts[i], ts[i + 1]))
        out.append(out[0].copy() if isinstance(out[0], Vector) else out[0])
        return out
    out = [d2(xs[i - 1], xs[i], xs[i + 1], ts[i - 1], ts[i], ts[i + 1]) for i in range(1, n - 1)]
    first = out[0].copy() if isinstance(out[0], Vector) else out[0]
    last = out[-1].copy() if isinstance(out[-1], Vector) else out[-1]
    return [first] + out + [last]


def _median3(vals, cyclic):
    """Three-sample median: removes one-sample spikes (Tripo's clips step unevenly at their loop point)."""
    n = len(vals)
    if n < 3:
        return list(vals)
    out = list(vals)
    if cyclic:
        m = n - 1
        for i in range(m):
            out[i] = sorted((vals[(i - 1) % m], vals[i], vals[(i + 1) % m]))[1]
        out[m] = out[0]
    else:
        for i in range(1, n - 1):
            out[i] = sorted((vals[i - 1], vals[i], vals[i + 1]))[1]
    return out


def _smooth(vals, cyclic, passes=1):
    for _ in range(passes):
        n = len(vals)
        new = []
        for i in range(n):
            if cyclic:
                m = n - 1
                a, b, c = vals[(i - 1) % m], vals[i % m], vals[(i + 1) % m]
            else:
                a, b, c = vals[max(0, i - 1)], vals[i], vals[min(n - 1, i + 1)]
            new.append(a * 0.25 + b * 0.5 + c * 0.25)
        if cyclic:
            new[-1] = new[0]
        vals = new
    return vals


def _oscillate(drive, times_s, freq, cyclic, delay=0.0):
    """Damped spring following `drive` (degrees): the fingers' lag. Periodic steady state for cyclic clips.
    delay: seconds the spring hears the drive late (the per-finger ripple)."""
    n = len(drive)
    if n < 2:
        return [0.0] * n
    w = 2 * math.pi * freq
    T = times_s[-1] - times_s[0]
    dt = 1.0 / 480.0

    def u_at(t):
        if cyclic and T > 0:
            t = times_s[0] + ((t - times_s[0]) % T)
        if t <= times_s[0]:
            return drive[0]
        if t >= times_s[-1]:
            return drive[-1]
        lo, hi = 0, n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if times_s[mid] <= t:
                lo = mid
            else:
                hi = mid
        f = (t - times_s[lo]) / max(1e-9, times_s[hi] - times_s[lo])
        return drive[lo] + (drive[hi] - drive[lo]) * f

    x, v = (drive[0], 0.0) if not cyclic else (0.0, 0.0)
    passes = 4 if cyclic else 1
    out = [0.0] * n
    for p in range(passes):
        t = times_s[0]
        k = 0
        res = [None] * n
        res[0] = x
        while k < n - 1:
            t_next = times_s[k + 1]
            while t < t_next - 1e-12:
                h = min(dt, t_next - t)
                u = u_at(t - delay)
                acc = w * w * (u - x) - 2 * SEC_ZETA * w * v
                v += acc * h
                x += v * h
                t += h
            k += 1
            res[k] = x
        out = res
        if not cyclic:
            break
    if cyclic:
        out[-1] = out[0]
    return out


def _secondary(rig, side, motion, times, cyclic, strength, damp=None):
    """Overlapping action: per digit, the flexion lag (degrees) of its MCP, PIPJ and DIP at each key time. Each
    finger has its own spring frequency and gain, and its middle and end joints hear the drive a little later
    than its knuckle (JOINT_LAG), so the lag rolls down the finger. damp: per key time, a factor (0..1) on the
    response (0 where the hand rests on something: a planted hand does not flop)."""
    n = len(times)
    if strength <= 0 or n < 3:
        return {d: [[0.0] * n for _ in range(3)] for d in DIGITS}
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    ts = [t / fps for t in times]
    H = rig.height_units
    tips = [m["tip"] for m in motion]
    acc = _second_diff(tips, ts, cyclic)
    an = [a.dot(m["n"]) / H for a, m in zip(acc, motion)]   # body heights / s^2 toward the palm side
    an = _smooth(_median3(an, cyclic), cyclic, passes=2)
    drive = [SEC_DEG * SEC_A0 * math.tanh(-x / SEC_A0) for x in an]
    if damp is not None:   # the drive fades where the hand rests, so a ringing spring settles there too
        drive = [x * k for x, k in zip(drive, damp)]
    out = {}
    for d in DIGITS:
        f = SEC_FREQ[d] * (1.0 + 2.0 * SEC_FREQ_SPREAD * (_hash01("freq", side, d) - 0.5))
        g = SEC_GAIN[d] * (1.0 + 0.3 * (_hash01("gain", side, d) - 0.5)) * strength
        rows = []
        for j in range(3):
            resp = _oscillate(drive, ts, f, cyclic, delay=_ripple(side, d) + JOINT_LAG[j])
            rows.append([r * g * (damp[i] if damp is not None else 1.0) for i, r in enumerate(resp)])
        out[d] = rows
    return out


def _ripple(side, d):
    """This digit's delay (s), a little different on each hand."""
    return RIPPLE[d] * (1.0 + 0.3 * (_hash01("ripple", side, d) - 0.5))


def _shift(vals, times, fps, delay, cyclic):
    """The series `vals` (at frame `times`) heard `delay` seconds late: wrapped round a cyclic clip, held at
    its first value before a one-shot clip starts."""
    n = len(vals)
    if n < 2 or delay <= 0.0:
        return list(vals)
    T = times[-1] - times[0]
    out = []
    for t in times:
        u = t - delay * fps
        if cyclic and T > 0:
            u = times[0] + ((u - times[0]) % T)
        if u <= times[0]:
            out.append(vals[0])
            continue
        lo, hi = 0, n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if times[mid] <= u:
                lo = mid
            else:
                hi = mid
        f = (u - times[lo]) / max(1e-9, times[hi] - times[lo])
        out.append(vals[lo] + (vals[hi] - vals[lo]) * f)
    if cyclic:
        out[-1] = out[0]
    return out


def _stagger(base, side, times, fps, cyclic, scale=1.0):
    """Each digit's changes of shape a little after the index's (RIPPLE x scale): a hand that opens or closes
    ripples across from the index to the little finger instead of moving as one block."""
    if scale <= 0.0 or len(base) < 3:
        return base
    out = [{d: list(v) for d, v in p.items()} for p in base]
    for d in DIGITS:
        # parameter -> which joint it belongs to (0 knuckle or thumb base, 1 middle joint, 2 end joint)
        joint = (0, 0, 0, 1, 2) if d == "Thumb" else (0, 0, 1, 2)
        for k in range(len(base[0][d])):
            dl = (_ripple(side, d) + JOINT_LAG[joint[k]]) * scale
            if dl <= 0.0:
                continue
            series = _shift([p[d][k] for p in base], times, fps, dl, cyclic)
            for i, x in enumerate(series):
                out[i][d][k] = x
    return out


def _alive(side, times, strength, fps):
    """Slow, small, per-finger drift so a hand never freezes; periodic over the clip."""
    n = len(times)
    out = {d: [[0.0] * n for _ in range(3)] for d in DIGITS}
    if strength <= 0 or n < 2:
        return out
    T = (times[-1] - times[0]) / fps
    if T <= 0:
        return out
    k1 = max(1, round(T * 0.22))
    k2 = max(k1 + 1, round(T * 0.37))
    for d in DIGITS:
        ph1 = 2 * math.pi * _hash01("ph1", side, d)
        ph2 = 2 * math.pi * _hash01("ph2", side, d)
        amp = (0.5, 1.1, 1.1) if d != "Thumb" else (0.6, 0.6, 0.8)
        for i, t in enumerate(times):
            x = (t - times[0]) / fps / T
            s = 0.6 * math.sin(2 * math.pi * k1 * x + ph1) + 0.4 * math.sin(2 * math.pi * k2 * x + ph2)
            for j in range(3):
                out[d][j][i] = s * amp[j] * strength * (1.0 + 0.15 * j)
    return out


def _apply_delta(pose, d, flex, alive_j):
    """Add a flexion change (degrees, at the fingertip scale; one value, or one per joint MCP/PIPJ/DIP) and
    drift to one digit's parameters."""
    p = list(pose[d])
    f0, f1, f2 = flex if isinstance(flex, (list, tuple)) else (flex, flex, flex)
    if d == "Thumb":
        p[3] += f1 * 0.7 + alive_j[1]
        p[4] += f2 * 1.0 + alive_j[2]
        p[0] += alive_j[0] * 0.5
    else:
        p[0] += f0 * SEC_JOINT[0] + alive_j[0]
        p[2] += f1 * SEC_JOINT[1] + alive_j[1]
        p[3] += f2 * SEC_JOINT[2] + alive_j[2]
    return p


def _mode_weights(rig, side, mode, motion, times, cyclic, other_motion=None):
    """Per-key-time base pose for a hand mode (list of pose dicts) and whether pressure is allowed."""
    P = poses(rig, side)
    h = rig.hands[side]
    n = len(times)
    H = rig.height_units
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    if mode in P:
        return [P[mode]] * n, [mode == "flat_press"] * n
    if mode in ("auto", "raise_open"):
        speeds = []
        for i in range(n):
            a, b = max(0, i - 1), min(n - 1, i + 1)
            dt = (times[b] - times[a]) / fps
            speeds.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
        w = []
        for m, sp in zip(motion, speeds):
            raised = _smoothstep(-0.06, 0.04, (m["palm"].z - m["shoulder"].z) / H)
            fast = _smoothstep(0.5, 1.3, sp)
            w.append(raised if mode == "raise_open" else raised * (0.35 + 0.65 * fast))
        w = _low_pass(w, times, fps, 0.12, cyclic)
        return [_blend(P["relaxed"], P["open"], x) for x in w], [False] * n
    if mode == "clap":
        other = other_motion
        w = []
        th = (h.palm_level - h.back_level)
        for i in range(n):
            d = (motion[i]["palm"] - other[i]["palm"]).length if other else 1e9
            w.append(1.0 - _smoothstep(0.6 * th, 2.2 * th, d))
        w = _low_pass(w, times, fps, 0.03, cyclic)
        flat = _clap_shape(P)   # fingers closer together, thumb flat along the other palm
        loose = _blend(P["relaxed"], P["open"], 0.5)
        return [_blend(loose, flat, x) for x in w], [x > 0.5 for x in w]
    if mode == "ground":
        speeds = []
        for i in range(n):
            a, b = max(0, i - 1), min(n - 1, i + 1)
            dt = (times[b] - times[a]) / fps
            speeds.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
        wo, wf = [], []
        for m, sp in zip(motion, speeds):
            low = 1.0 - _smoothstep(0.012, 0.05, (m["palm"].z - rig.ground_z) / H)   # within ~1.5 cm: on it
            down = _smoothstep(0.2, 0.6, -m["n"].z)
            wf.append(low * down)
            wo.append(_smoothstep(0.6, 1.6, sp) * (1.0 - low))
        wo = _low_pass(wo, times, fps, 0.1, cyclic)
        wf = _low_pass(wf, times, fps, 0.1, cyclic)
        out = []
        for a, b in zip(wo, wf):
            base = _blend(P["relaxed"], P["open"], a)
            out.append(_blend(base, P["flat_press"], b))
        return out, [b > 0.5 for b in wf]
    return [P["relaxed"]] * n, [False] * n


def _low_pass(vals, times, fps, tau, cyclic):
    if tau <= 0 or len(vals) < 3:
        return vals
    out = list(vals)
    for _ in range(2 if cyclic else 1):
        y = out[-1] if cyclic else out[0]
        res = []
        for i, x in enumerate(vals):
            dt = (times[i] - times[i - 1]) / fps if i > 0 else (times[1] - times[0]) / fps
            a = dt / (tau + dt)
            y = y + (x - y) * a
            res.append(y)
        # backward pass for zero lag
        y2 = res[0] if cyclic else res[-1]
        back = [0.0] * len(res)
        for i in range(len(res) - 1, -1, -1):
            dt = (times[min(i + 1, len(times) - 1)] - times[i]) / fps if i < len(times) - 1 else (times[1] - times[0]) / fps
            a = dt / (tau + dt)
            y2 = y2 + (res[i] - y2) * a
            back[i] = y2
        out = back
    if cyclic:
        out[-1] = out[0]
    return out


def _mocap_params(rig, side, motion):
    return [_quats_to_pose(rig, side, m["quats"]) for m in motion]


def _mean_pose(seq):
    keys = seq[0].keys()
    return {d: [sum(p[d][i] for p in seq) / len(seq) for i in range(len(seq[0][d]))] for d in keys}


def _std_flex(seq):
    tot = 0.0
    cnt = 0
    for d in FINGERS:
        vals = [p[d][2] for p in seq]
        m = sum(vals) / len(vals)
        tot += math.sqrt(sum((v - m) ** 2 for v in vals) / len(vals))
        cnt += 1
    return tot / cnt


def _speeds(motion, times, fps, H):
    n = len(times)
    out = []
    for i in range(n):
        a, b = max(0, i - 1), min(n - 1, i + 1)
        dt = (times[b] - times[a]) / fps
        out.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
    return out


def _mocap_grip(rig, side, moc, motion, times, keep, planted, fps, cyclic):
    """The clip's own grip timing (how far its fingers close at each moment) on clean shapes: open when the
    clip opens the hand; closed into the bar grip only while the hand is at a hold (raised above the shoulder
    and nearly still), into the run's soft fist while it swings fast, and relaxed otherwise. Where a contact
    pass planted the hand (planted: per key time 0..1) it lies flat on the surface. The clip's own finger
    detail is kept on top (x keep), but never flatter than the open hand at any joint. Returns (poses,
    pressure flags)."""
    P = poses(rig, side)
    n = len(times)
    H = rig.height_units
    closure = [sum(m[d][0] + m[d][2] + m[d][3] for d in FINGERS) for m in moc]
    lo, hi = np.percentile(closure, 8), np.percentile(closure, 92)
    cw = [_smoothstep(0.0, 1.0, (c - lo) / max(1e-6, hi - lo)) for c in closure]
    open_m = _mean_pose([m for m, c in zip(moc, cw) if c < 0.2] or moc)
    closed_m = _mean_pose([m for m, c in zip(moc, cw) if c > 0.8] or moc)
    sp = _speeds(motion, times, fps, H)
    hold = [_smoothstep(-0.02, 0.04, (m["palm"].z - m["shoulder"].z) / H) * (1.0 - _smoothstep(0.15, 0.4, v))
            for m, v in zip(motion, sp)]
    fast = [_smoothstep(0.5, 1.3, v) for v in sp]
    hold = _low_pass(hold, times, fps, 0.1, cyclic)
    fast = _low_pass(fast, times, fps, 0.15, cyclic)
    out, pressure = [], []
    for i, (m, c) in enumerate(zip(moc, cw)):
        closed = _blend(_blend(P["relaxed"], P["soft_fist"], fast[i]), P["grip"], hold[i])
        clean = _blend(P["open"], closed, c)
        ref = _blend(open_m, closed_m, c)
        resid = {d: [(m[d][k] - ref[d][k]) * keep for k in range(len(m[d]))] for d in DIGITS}
        resid["Thumb"] = [x * 0.5 for x in resid["Thumb"]]
        p = _add(clean, resid)
        for d in FINGERS:   # never flatter than the open hand
            for k in (0, 2, 3):
                p[d][k] = max(p[d][k], P["open"][d][k])
        for k in (3, 4):
            p["Thumb"][k] = max(p["Thumb"][k], P["open"]["Thumb"][k])
        w = planted[i] if planted is not None else 0.0
        if w > 0.0:
            p = _blend(p, P["flat_press"], w)
        out.append(p)
        pressure.append(w > 0.5)
    return out, pressure


def behavior_for(name):
    """The behaviour for an action name: BEHAVIORS[name]; for names it lacks, the entry whose name begins it
    (chalk_write_3 takes chalk_write's), else DEFAULT_BEHAVIOR (auto hands: open when raised and moving fast,
    relaxed otherwise; looping decided from the clip itself)."""
    b = BEHAVIORS.get(name)
    if b is None:
        b = next((BEHAVIORS[k] for k in sorted(BEHAVIORS, key=len, reverse=True) if name.startswith(k + "_")),
                 DEFAULT_BEHAVIOR)
    return dict(b)


def _body_seam(motion_all):
    """How far (units) the hands' last pose misses their first, relative to the hip (root motion and
    turning do not count): about 0 for a clip that loops cleanly."""
    worst = 0.0
    for s in SIDES:
        a, b = motion_all[s][0], motion_all[s][-1]
        ia, ib = a["hip"].inverted(), b["hip"].inverted()
        worst = max(worst, ((ia @ a["palm"]) - (ib @ b["palm"])).length, ((ia @ a["tip"]) - (ib @ b["tip"])).length)
    return worst


def apply(arm, action, behavior=None, rig=None, verbose=True):
    """Bake natural, living hands into `action`: rotation keys on the 30 finger bones, and on the arms where
    the hands touch something or would go where a hand can't. In order:
      1. a looping clip whose body does not close is closed (_close_body_loop);
      2. contacts the behaviour asks for: palms planted on a wall (push), a ledge (climb) or the ground
         (fall), and clapping palms turned to face each other (_wall_contact, _ledge_contact, _ground_contact,
         _clap_face);
      3. the fingers (_bake_fingers);
      4. every wrist kept inside its range (_wrist_pass), the arms kept out of the body, clothes and props and
         out of the head, hair and hat (clear_body: the arm, then the collarbone for the top of the upper arm),
         the clap's last skin gap closed (_clap_meet), then the fingers again on the arms' final paths and the
         forearm twist bones.
    Returns a short report string."""
    rig = rig or analyze(arm, verbose=False)
    beh = dict(behavior) if isinstance(behavior, dict) else behavior_for(behavior or action.name)
    times = _key_times(action)
    if len(times) < 2:
        return f"{action.name}: no keys"
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    rig.cache.pop(f"contact_{action.name}", None)
    pre = []
    cyclic = beh.get("cyclic")
    if cyclic:
        note = _close_body_loop(arm, rig, action, times)
        if note:
            pre.append(note)
            times = _key_times(action)
    motion = _sample_motion(arm, rig, action, times)
    seam = _body_seam(motion)
    if cyclic is None:
        cyclic = seam < 0.01 * rig.height_units
    finger_src = motion   # the clip's own finger motion (the arm passes leave the fingers alone)
    T = _whole_frames(times)
    contact = beh.get("contact")
    if contact == "wall":
        pre.append(_wall_contact(arm, rig, action, times, beh))
    elif contact == "ledge":
        pre.append(_ledge_contact(arm, rig, action, times, beh))
    elif contact == "ground":
        # a fall's own arms can lie through the head (Skywright's left forearm in his hair): turned out of it
        # first, so the hands are planted from there and the planted arms stay beside the head
        pre_head = clear_body(arm, action, rig, cyclic=cyclic, kind="head")
        if pre_head:
            clear_body(arm, action, rig, cyclic=cyclic, kind="shoulder")
            clear_body(arm, action, rig, cyclic=cyclic, kind="head")
            pre.append("arms first turned out of the head (" + ", ".join(
                f"{s} upper arm up to {a:.0f} deg; it was up to {d:.1f} cm inside" for s, (a, d, *_) in
                sorted(pre_head.items())) + ")")
        pre.append(_ground_contact(arm, rig, action, times, beh))
    clap = beh.get("meet", all(beh.get(s) == "clap" for s in SIDES))
    clap_w = None
    if clap:
        rig.cache.pop(f"clap_{action.name}", None)
        res = _clap_face(arm, rig, action, times, cyclic, fps)
        if res:
            clap_w = res[3]
            rig.cache[f"clap_{action.name}"] = _to_times(T, clap_w, times)
            pre.append(f"palms turned to face each other at {res[0]} claps (up to {res[1]:.0f} deg off square"
                       f" before, {res[2]:.0f} after)")
    if contact or clap_w:
        motion = _sample_motion(arm, rig, action, times)
    fnotes = _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src)
    notes = list(pre)
    planted = rig.cache.get(f"contact_{action.name}", {})
    frozen = {s: {t for t, w in zip(times, planted[s]) if w > 0.5} for s in planted}
    changed = False
    # every wrist inside its range first: the passes after it turn whole arms at the shoulder or the collarbone,
    # which leaves each wrist's bend as it is, while its elbow swing could carry a forearm into the body or head
    skipT = {}
    for s in SIDES:
        fl = [False] * len(T)
        if s in planted:
            ps = dict(zip([round(t, 4) for t in times], planted[s]))
            fl = [ps.get(round(t, 4), 0.0) > 0.5 for t in T]
        if clap_w is not None:
            fl = [f or w > 0.3 for f, w in zip(fl, clap_w)]
        skipT[s] = fl
    if beh.get("wrists", True):
        wr = _wrist_pass(arm, rig, action, times, cyclic, skip=skipT,
                         relaxed={s: beh.get(s, "relaxed") in RELAX_MODES for s in SIDES})
        if wr:
            changed = True
            notes.append("wrists kept in range (" + ", ".join(
                f"{s} up to {b0:.0f} deg beyond it before, {b1:.0f} after" for s, (b0, b1) in sorted(wr.items())) + ")")
    cleared = {}
    if beh.get("clear", CLEAR_BODY):
        # hands that would sink into the character's own body, clothes or props: turn the arm out of them
        cleared = clear_body(arm, action, rig, cyclic=cyclic, skip=frozen)
        changed |= bool(cleared)
    head, shoulder = {}, {}
    if beh.get("head", True):
        # arms that would pass through the head, face, hair or hat: the arm turns out beside it; then the top
        # of the upper arm, which that turn can't move: the collarbone drops or draws the shoulder away; then
        # the arm again for what the shoulder's move left
        head = clear_body(arm, action, rig, cyclic=cyclic, kind="head", skip=frozen)
        shoulder = clear_body(arm, action, rig, cyclic=cyclic, kind="shoulder", skip=frozen)
        if shoulder:
            again = clear_body(arm, action, rig, cyclic=cyclic, kind="head", skip=frozen)
            for s_, (a2, d2, left2, *rest2) in again.items():
                a1, d1, *_ = head.get(s_, (0.0, d2, left2))
                head[s_] = (a1 + a2, d1, left2, *rest2)
        changed |= bool(head) or bool(shoulder)
    if shoulder:
        notes.append("shoulder kept out of the head: " + ", ".join(
            f"{s} collarbone turned up to {a:.1f} deg (the top of the upper arm was up to {d:.1f} cm inside the"
            f" head, hair or hat with {HEAD_PAD_M * 100:.0f} cm of room; now {left:.1f} cm)"
            for s, (a, d, left, *_) in sorted(shoulder.items())))
    if head:
        notes.append("arm kept out of the head: " + ", ".join(
            f"{s} upper arm turned up to {a:.1f} deg (the arm was up to {d:.1f} cm inside the head, hair or hat"
            f" with {HEAD_PAD_M * 100:.0f} cm of room; now {left:.1f} cm)" for s, (a, d, left, *_) in sorted(head.items())))
    if clap:
        # palms that meet in a clap: close the skin gap that is left
        cb = _ensure_channelbag(arm, action)
        before = {s: _read_quats(cb, f"{s}_Upperarm", times) for s in SIDES}
        first = None
        for _ in range(2):
            res = _clap_meet(arm, rig, action, times, cyclic, fps)
            if res is None:
                break
            first = first or res
            changed = True
        if first:
            after = {s: _read_quats(cb, f"{s}_Upperarm", times) for s in SIDES}
            turn = max((math.degrees(q0.rotation_difference(q1).angle) for s in SIDES if before[s] and after[s]
                        for q0, q1 in zip(before[s], after[s])), default=0.0)
            notes.append(f"palms meet at {first[0]} claps (the skin was {min(first[1]):.1f}-{max(first[1]):.1f} cm"
                         f" apart; upper arms turned at most {turn:.1f} deg)")
    if changed:
        motion = _sample_motion(arm, rig, action, times)
        fnotes = _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src)
    notes = fnotes + notes
    if cleared:
        left = body_sinking(arm, action, rig, sides=list(cleared))
        notes.append("keep-out: " + ", ".join(
            f"{s} arm turned up to {a:.1f} deg (the hand sank up to {d:.1f} cm into the body, clothes or props;"
            f" now {left[s]:.1f} cm)" for s, (a, d, *_) in sorted(cleared.items())))
    if any([_twist_ready(arm, rig, s) for s in SIDES]):
        _bake_wrist_twist(arm, rig, action, times, {s: [m["hand_q"] for m in motion[s]] for s in SIDES})
        notes.append("wrist twist shared along the forearms")
    msg = f"{action.name}: {len(times)} keys, {'cyclic' if cyclic else 'one-shot'}, " + " ".join(notes)
    seam = _body_seam(motion)
    if cyclic and seam > 0.01 * rig.height_units:
        msg += (f"; note: the body's last frame misses its first by {seam * rig.m_per_unit * 100:.1f} cm at the"
                f" hands, so the clip itself does not loop cleanly (the fingers do)")
    if verbose:
        print("HANDS apply", msg)
    return msg


def _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src=None):
    """Write both hands' finger keys for one behaviour (the body of apply): `motion` gives the hands' current
    movement, `finger_src` (default `motion`) the clip's own finger motion. Returns notes."""
    cb = _ensure_channelbag(arm, action)
    src = finger_src or motion
    notes = []
    planted = rig.cache.get(f"contact_{action.name}", {})   # per side, per key time: 1 where the hand rests on
    clapped = rig.cache.get(f"clap_{action.name}")          # something (a ledge, the ground), from the contact passes;
    for s in SIDES:                                         # per key time: 1 where the palms are pinned in a clap
        h = rig.hands[s]
        mode = beh.get(s, "relaxed")
        other = motion["R" if s == "L" else "L"]
        n = len(times)
        cw = planted.get(s)
        if cw is not None and len(cw) != n:
            cw = None
        clap_c = clapped if mode == "clap" and clapped is not None and len(clapped) == n else None
        if clap_c is not None:
            cw = [max(a, b) for a, b in zip(cw, clap_c)] if cw is not None else list(clap_c)
            clap_pose = _clap_shape(poses(rig, s))
        if mode in ("mocap", "mocap_grip"):
            moc = _mocap_params(rig, s, src[s])
            P = poses(rig, s)
            keep = beh.get("keep", 1.0)
            pressure = [False] * n
            if mode == "mocap":
                mean = _mean_pose(moc)
                base = [_add(P["relaxed"], {d: [(m[d][i] - mean[d][i]) * keep for i in range(len(m[d]))] for d in DIGITS})
                        for m in moc]
            else:
                base, pressure = _mocap_grip(rig, s, moc, motion[s], times, keep, cw, fps, cyclic)
            notes.append(f"{s}:{mode}")
        else:
            base, pressure = _mode_weights(rig, s, mode, motion[s], times, cyclic, other)
            keep = beh.get("keep", 0.0)
            existing = [_quats_to_pose(rig, s, m["quats"]) for m in src[s]]
            if keep > 0 or (behavior is None and action.name not in BEHAVIORS and _std_flex(existing) > 2.5):
                k = keep if keep > 0 else 0.6
                mean = _mean_pose(existing)
                base = [_add(b, {d: [(e[d][i] - mean[d][i]) * k for i in range(len(e[d]))] for d in DIGITS})
                        for b, e in zip(base, existing)]
            notes.append(f"{s}:{mode}")
        # changes of hand shape ripple from the index to the little finger and from each knuckle to its tip (the
        # idle's own capture already moves each finger on its own; palms meeting in a clap flatten nearly together)
        base = _stagger(base, s, times, fps, cyclic, beh.get("stagger", STAGGER_SCALE.get(mode, 1.0)))
        damp = [1.0 - x for x in cw] if cw is not None else None
        sec = _secondary(rig, s, motion[s], times, cyclic, beh.get("sec", 1.0), damp)
        alive = _alive(s, times, beh.get("alive", 0.5), fps)
        held = HOLDING.get(mode, ())   # digits closed on a held object barely move against it
        pulse = beh.get("pulse")       # (pulses over the clip, degrees): planted fingers press and ease
        frames = []
        for i in range(n):
            p = {d: list(v) for d, v in base[i].items()}
            rest_w = cw[i] if cw is not None else 0.0
            for d in DIGITS:
                k = HOLD_DAMP if d in held else 1.0
                k *= 1.0 - rest_w * (1.0 - HOLD_DAMP)   # a planted hand only drifts a little
                p[d] = _apply_delta(p, d, [sec[d][j][i] * k for j in range(3)], [alive[d][j][i] * k for j in range(3)])
            if clap_c is not None and clap_c[i] > 0.3:   # the clap shape exactly while the palms are together
                p = _blend(p, clap_pose, _smoothstep(0.3, 0.85, clap_c[i]))
            if pulse and pressure[i]:
                x = (times[i] - times[0]) / max(1e-9, times[-1] - times[0])
                for d in FINGERS:
                    ph = 2 * math.pi * (pulse[0] * x - 0.06 * FINGERS.index(d)) + 2 * math.pi * _hash01("pulse", s)
                    v = pulse[1] * 0.5 * (1.0 - math.cos(ph))
                    p[d][0] -= v          # pressing harder bends the knuckles back a little
                    p[d][2] += 0.5 * v
            frames.append(_limit(p, pressure=pressure[i]))
        if cyclic:
            frames[-1] = {d: list(v) for d, v in frames[0].items()}
        quats = {b: [] for d in DIGITS for b in h.digits[d].bones}
        for p in frames:
            qs = pose_to_quats(rig, s, p)
            for b, q in qs.items():
                quats[b].append(q)
        if beh.get("ends"):
            note = _ease_ends(rig, action, beh["ends"], s, times, fps, quats, mode)
            if note:
                notes.append(note)
        for b, qs in quats.items():
            _write_quat_keys(cb, b, times, qs)
    return notes


END_EASE_S = 0.4   # seconds over which a hand eases out of another clip's first frame (ends=...) and back


def _ease_ends(rig, action, src_name, side, times, fps, quats, mode):
    """For a clip that must start and end on another clip's first frame (the chalk gestures on the idle's):
    each finger bone eases from that frame's rotation into this clip's own and back again, so the first and
    last frames equal it exactly. The schedule is the action's chalk_pinch_s ([close starts, closed, opening
    starts, open], seconds from the start; gestures.py writes it), else END_EASE_S at either end. Fingers
    ease in the hand system's ripple order (index first, little finger last, each knuckle before its tip),
    and a holding hand's thumb closes over last. Changes quats in place; returns a note."""
    src = bpy.data.actions.get(src_name)
    cb0 = _channelbag(src) if src is not None else None
    if cb0 is None:
        return f"{side}: no {src_name} to start from"
    t0f, t1f = times[0], times[-1]
    sched = action.get("chalk_pinch_s")
    if sched is not None and len(sched) == 4:
        a, b, c, e = (t0f + float(x) * fps for x in sched)
    else:
        a, b = t0f + 1.0, t0f + 1.0 + END_EASE_S * fps
        c, e = t1f - 1.0 - END_EASE_S * fps, t1f - 1.0
    first = _key_times(src)[0]
    h = rig.hands[side]
    held = HOLDING.get(mode, ())
    lag_max = max(RIPPLE.values()) + max(JOINT_LAG) + (0.06 if held else 0.0)
    for d in DIGITS:
        g = h.digits[d]
        for i, bone in enumerate(g.bones):
            q0 = _read_quats(cb0, bone, [first])
            if q0 is None:
                continue
            q0 = q0[0]
            delay = (RIPPLE[d] + JOINT_LAG[i] + (0.06 if (held and d == "Thumb") else 0.0)) * fps
            span_in = max(1.0, (b - a) - lag_max * fps)
            span_out = max(1.0, (e - c) - lag_max * fps)
            out = []
            for t, q in zip(times, quats[bone]):
                w = _smoothstep(a + delay, a + delay + span_in, t) * (1.0 - _smoothstep(c + delay, c + delay + span_out, t))
                qq = q if q0.dot(q) >= 0 else -q
                out.append(q0.slerp(qq, w) if w < 1.0 else qq)
            quats[bone] = out
    return f"{side}: from {src_name}'s first frame in {(b - a) / fps:.2f} s, back to it in {(e - c) / fps:.2f} s"


def _palms_forward(arm, rig, act, times):
    """Turn each hand about its own long axis so the palm faces forward (+X), as on a surface in front."""
    cb = _ensure_channelbag(arm, act)
    newq = {s: [] for s in SIDES}
    with _Sampler(arm, act) as S:
        for t in times:
            S.at(t)
            for s in SIDES:
                h = rig.hands[s]
                pb = arm.pose.bones[h.bone]
                M = pb.matrix.copy()
                R3 = (M @ h.B.inverted()).to_3x3()
                along = (R3 @ h.along).normalized()
                n = (R3 @ h.normal).normalized()
                want = Vector((1.0, 0.0, 0.0))
                ang = _signed_angle(n, want, along)
                head = M.translation.copy()
                Rm = Matrix.Rotation(math.radians(ang), 4, along)
                Mn = Matrix.Translation(head) @ Rm @ Matrix.Translation(-head) @ M
                loc = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL")
                newq[s].append(loc.to_quaternion())
    for s in SIDES:
        _write_quat_keys(cb, rig.hands[s].bone, times, newq[s])


def _hand_skin(arm, rig):
    """Each hand's skin, for quick skinning without evaluating the meshes: (bone names, rest positions in
    armature space, normalised weights) of the vertices mostly on the hand and finger bones, with all their
    deforming bones (the forearm's share at the heel of the palm included), as the armature modifier blends
    them. Cached on the rig (fix_weights clears it, since it changes the weights)."""
    if "skin" in rig.cache:
        return rig.cache["skin"]
    deform = [b.name for b in arm.data.bones if b.use_deform]
    P, W = _rest_vertices(arm, _skinned_meshes(arm), deform)
    out = {}
    for s in SIDES:
        own = [rig.hands[s].bone] + [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        sel = sum(W[n] for n in own) >= 0.5 if len(P) else np.zeros(0, dtype=bool)
        used = [n for n in deform if len(P) and float(W[n][sel].max(initial=0.0)) > 0.0]
        Wm = np.stack([W[n][sel] for n in used], axis=1) if used else np.zeros((int(sel.sum()), 0))
        tot = Wm.sum(axis=1)
        out[s] = (used, P[sel], Wm / np.maximum(tot, 1e-12)[:, None])
    rig.cache["skin"] = out
    return out


def _skin_points(arm, skin_side):
    """A hand's skin vertices in the current pose (armature space), by linear blend skinning."""
    names, P0, Ws = skin_side
    acc = np.zeros_like(P0)
    for j, n in enumerate(names):
        M = np.array(arm.pose.bones[n].matrix @ arm.data.bones[n].matrix_local.inverted())
        acc += Ws[:, j:j + 1] * (P0 @ M[:3, :3].T + M[:3, 3])
    return acc


def _closest(PL, PR):
    """Closest pair of points between two sets: (distance, point of the first, point of the second)."""
    lo, hi = PR.min(axis=0), PR.max(axis=0)
    kd = KDTree(len(PR))
    for i, p in enumerate(PR):
        kd.insert(p, i)
    kd.balance()
    # the first set's points nearest the second set's box come first, so the search can stop early
    gapb = np.linalg.norm(np.maximum(0.0, np.maximum(lo - PL, PL - hi)), axis=1)
    best = (1e18, None, None)
    for j in np.argsort(gapb):
        if gapb[j] >= best[0]:
            break
        co, _, d = kd.find(PL[j])
        if d < best[0]:
            best = (d, Vector(PL[j]), co.copy())
    return best


def _clap_meet(arm, rig, act, times, cyclic, fps):
    """Clap contact. The clip's arms may stop the hands short of each other (Rafi's retargeted clap leaves
    1.5 to 4 cm). At each clap (a closest approach under CLAP_NEAR hand lengths) both upper arms are turned
    about the shoulder, a few degrees at most, so the two hands' closest skin comes to CLAP_GAP_M apart, and
    stays there for the whole frame nearest the clap (an exported clip is sampled at whole frames, so a
    contact that fell between two of them would never be seen), then eases out over CLAP_WINDOW_S. The hands
    really meet and never pass through each other: each moves at most half the gap the clip left, along the
    line between the closest points. The upper arms get keys at the clip's key times and at every whole frame.
    Returns (number of claps, the clip's closest skin distance at each clap in cm), or None when the hands
    never come near each other."""
    skin = _hand_skin(arm, rig)
    names = {s: f"{s}_Upperarm" for s in SIDES}
    if any(len(skin[s][1]) < 10 for s in SIDES) or any(nm not in arm.pose.bones for nm in names.values()):
        return None
    hl = (rig.hands["L"].hand_len + rig.hands["R"].hand_len) / 2
    near = CLAP_NEAR * hl
    gap = CLAP_GAP_M / rig.m_per_unit
    T = sorted(set(times) | {float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)})
    n = len(T)
    period = T[-1] - T[0]
    rows = []
    with _Sampler(arm, act) as S:
        for t in T:
            S.at(t)
            palms = {s: _hand_world(arm, rig.hands[s]) @ rig.hands[s].palm_centre for s in SIDES}
            if (palms["L"] - palms["R"]).length > near + 2.5 * hl:
                rows.append((1e9, None))
                continue
            P = {s: _skin_points(arm, skin[s]) for s in SIDES}
            d, pl, pr = _closest(P["L"], P["R"])
            u = (pr - pl) if d > 1e-9 else (palms["R"] - palms["L"])
            rows.append((d, u.normalized()))
    d = [r[0] for r in rows]

    def off(k, i):   # signed frames from key i to key k (a looping clip wraps around)
        x = T[k] - T[i]
        if cyclic:
            x = (x + 0.5 * period) % period - 0.5 * period
        return x

    m = n - 1 if cyclic else n   # a looping clip's last key is its first again
    cand = []
    for i in range(m):
        a = d[i - 1] if i > 0 else (d[m - 1] if cyclic else d[i])
        b = d[i + 1] if i + 1 < n else d[i]
        if d[i] < near and d[i] <= a and d[i] <= b:
            cand.append(i)
    win = CLAP_WINDOW_S * fps    # frames
    hold = 0.5 + 1e-3            # frames each side of a clap held in contact: the nearest whole frame is inside
    claps = []
    for i in sorted(cand, key=lambda i: d[i]):   # the deepest approach of each clap, half a window apart
        if all(abs(off(i, j)) > 0.5 * win for j in claps):
            claps.append(i)
    claps.sort()
    if not claps:
        return None
    close, line = [0.0] * n, [None] * n
    for i in claps:
        sig = max(1.0, min([win] + [0.5 * abs(off(i, j)) for j in claps if j != i]) - hold)
        inside = [k for k in range(n) if abs(off(k, i)) <= hold]
        edge_l = max(0.0, d[min(inside, key=lambda k: off(k, i))] - gap)
        edge_r = max(0.0, d[max(inside, key=lambda k: off(k, i))] - gap)
        for k in range(n):
            x = off(k, i)
            if abs(x) <= hold:
                c = d[k] - gap
            elif abs(x) < hold + sig:
                c = (edge_l if x < 0 else edge_r) * math.cos(0.5 * math.pi * (abs(x) - hold) / sig) ** 2
            else:
                continue
            c = min(c, d[k] - gap)   # never past touching
            if c > close[k]:
                close[k], line[k] = c, rows[i][1]
    if cyclic:
        close[-1], line[-1] = close[0], line[0]
    cb = _ensure_channelbag(arm, act)
    old = {s: _read_quats(cb, names[s], T) for s in SIDES}
    if any(old[s] is None for s in SIDES):
        return None
    new = {s: list(old[s]) for s in SIDES}
    with _Sampler(arm, act) as S:
        for k, t in enumerate(T):
            if close[k] <= 1e-9:
                continue
            S.at(t)
            for s, sign in (("L", 1.0), ("R", -1.0)):
                pb = arm.pose.bones[names[s]]
                head = pb.head.copy()
                r = _hand_world(arm, rig.hands[s]) @ rig.hands[s].palm_centre - head
                v = line[k] * (0.5 * close[k] * sign)
                vp = v - r * (r.dot(v) / max(1e-12, r.dot(r)))   # the part a turn at the shoulder can give
                if vp.length < 1e-9:
                    continue
                Mn = (Matrix.Translation(head) @ Matrix.Rotation(vp.length / r.length, 4, r.cross(vp).normalized())
                      @ Matrix.Translation(-head) @ pb.matrix)
                new[s][k] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE",
                                              to_space="LOCAL").to_quaternion()
    for s in SIDES:
        _write_quat_keys(cb, names[s], T, new[s])
    return len(claps), [d[i] * rig.m_per_unit * 100 for i in claps]


# ============================================================================================ arms: contacts, wrists
# Passes that re-pose a whole arm (upper arm, forearm, hand) at every whole frame: they plant palms on a wall, a
# ledge or the ground, turn clapping palms to face each other, and keep every wrist inside its natural range.
# Each solves the arm as a two-bone chain whose elbow may swing about the shoulder-to-wrist line (the "swivel")
# to wherever the hand's bend against the forearm is least beyond WRIST_LIM.
WRIST_LIM = dict(radial=15.0, ulnar=30.0, flex=70.0, ext=70.0, ext_press=85.0)   # degrees (ext_press: a palm
                                                                                 # flat under a vertical forearm)
WRIST_HAND_MAX = 15.0   # degrees the wrist pass may turn a hand itself (the palm keeps its direction within it)
WRIST_FREE_MAX = 35.0   # the same for a free hand (one in RELAX_MODES: it holds and touches nothing)
RELAX_RADIAL = 5.0      # degrees of sideways bend toward the thumb a relaxed hanging hand keeps at most
RELAX_MODES = ("relaxed", "soft_fist", "mocap", "auto", "raise_open")   # hand modes whose low hands hang loose
SWIVEL_MAX = 40.0       # degrees the elbow may swing about the shoulder-to-wrist line
ARM_SOFT = (35.0, 9.0)  # soft reach: elbow bend (deg) where reaching starts to ease off, and the least bend kept
CONTACT_EASE_F = 4      # frames over which a planted hand eases onto and off its surface


def _arm_names(side):
    return f"{side}_Upperarm", f"{side}_Forearm", f"{side}_Hand"


def _rest_triple(h):
    return Matrix((h.along, h.radial, h.normal)).transposed()


def _hand_axes(Rb, h):
    """Armature-space along, radial (thumb side) and palm normal of a hand whose bone has rotation Rb (3x3)."""
    M = Rb @ h.B.to_3x3().inverted()
    return (M @ h.along).normalized(), (M @ h.radial).normalized(), (M @ h.normal).normalized()


def _axes_to_bone(h, a, n):
    """The hand bone rotation (3x3) that puts the palm normal on n and the hand's long axis as near a as it
    goes (square to n)."""
    n = n.normalized()
    a = (a - n * a.dot(n)).normalized()
    right = h.along.cross(h.radial).dot(h.normal) > 0     # n = a x r on a right-handed hand frame
    r = n.cross(a) if right else a.cross(n)
    W = Matrix((a, r, n)).transposed()
    return W @ _rest_triple(h).transposed() @ h.B.to_3x3()


def _wrist_angles(f, a, r, n):
    """(radial deviation, flexion) in degrees of a hand with axes a, r, n against the forearm direction f
    (elbow to wrist): + toward the thumb side, + toward the palm. The swing that turns the forearm's line onto
    the hand's is split by its axis: about the palm normal it is deviation, about the thumb-side axis flexion
    (well defined up to a full 180 degrees, unlike angles taken in two separate planes)."""
    ax = f.cross(a)
    sn = ax.length
    if sn < 1e-9:
        return 0.0, 0.0
    ang = math.degrees(math.atan2(sn, f.dot(a)))
    u = ax / sn
    s_n = 1.0 if n.cross(a).dot(r) > 0 else -1.0
    s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0
    return ang * u.dot(n) * s_n, ang * u.dot(r) * s_r


def _wrist_goal(dev, flex, press, radial=None):
    ext = WRIST_LIM["ext_press"] if press else WRIST_LIM["ext"]
    rad = WRIST_LIM["radial"] if radial is None else radial
    return _clamp(dev, -WRIST_LIM["ulnar"], rad), _clamp(flex, -ext, WRIST_LIM["flex"])


def _wrist_cost(f, a, r, n, press, radial=None):
    dev, flex = _wrist_angles(f, a, r, n)
    gd, gf = _wrist_goal(dev, flex, press, radial)
    return (dev - gd) ** 2 + (flex - gf) ** 2


def _clamp_wrist(f, Rb, h, press, max_turn, radial=None):
    """Turn the hand (bone rotation Rb) about the wrist by the least that brings its bend against the forearm
    direction f inside WRIST_LIM, at most max_turn degrees. Returns the new rotation."""
    R = Rb.copy()
    for _ in range(5):
        a, r, n = _hand_axes(R, h)
        dev, flex = _wrist_angles(f, a, r, n)
        gd, gf = _wrist_goal(dev, flex, press, radial)
        if abs(gd - dev) < 0.05 and abs(gf - flex) < 0.05:
            break
        s_n = 1.0 if n.cross(a).dot(r) > 0 else -1.0     # a turn about +n moves the fingers toward +r: +dev
        s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0     # a turn about +r moves them toward +n: +flex
        C = Matrix.Rotation(math.radians(s_n * (gd - dev)), 3, n) @ Matrix.Rotation(math.radians(s_r * (gf - flex)), 3, r)
        R = C @ R
    turn = (R @ Rb.transposed()).to_quaternion()
    if math.degrees(turn.angle) > max_turn:
        R = Quaternion().slerp(turn, max_turn / math.degrees(turn.angle)).to_matrix() @ Rb
    return R


def _soft_reach(dist, L1, L2, soft=True):
    """How far from the shoulder the wrist gets toward a target `dist` away: up to the elbow bend ARM_SOFT[0]
    exactly, then easing off so the elbow never straightens past ARM_SOFT[1] (soft=False: exact, clamped
    just short of a straight arm)."""
    lo = abs(L1 - L2) * 1.001 + 1e-9

    def reach_at(bend):
        return math.sqrt(L1 * L1 + L2 * L2 + 2.0 * L1 * L2 * math.cos(math.radians(bend)))

    if not soft:
        return _clamp(dist, lo, reach_at(0.5))
    r_s, r_m = reach_at(ARM_SOFT[0]), reach_at(ARM_SOFT[1])
    if dist <= r_s:
        return max(dist, lo)
    k = r_m - r_s
    return r_s + k * (1.0 - math.exp(-(dist - r_s) / k))


def _elbow(S, T, E0, L1, L2, swivel=0.0, soft=True, hint=None):
    """Elbow and reached wrist for a shoulder S and wrist target T: the elbow on its current side of the line
    S-T (the plane of S, T and the current elbow E0), turned `swivel` radians about that line."""
    d = T - S
    dist = max(d.length, 1e-9)
    axis = d / dist
    reach = _soft_reach(dist, L1, L2, soft)
    pole = E0 - S
    pole = pole - axis * pole.dot(axis)
    if pole.length < 1e-4 * L1:
        pole = (hint if hint is not None else Vector((0.0, 0.0, -1.0)))
        pole = pole - axis * pole.dot(axis)
    pole.normalize()
    if abs(swivel) > 1e-9:
        pole = Matrix.Rotation(swivel, 3, axis) @ pole
    a = (L1 * L1 - L2 * L2 + reach * reach) / (2.0 * reach)
    hgt = math.sqrt(max(L1 * L1 - a * a, 0.0))
    return S + axis * a + pole * hgt, S + axis * reach


def _best_swivel(S, E0, T, Rb, h, L1, L2, press, soft, limit=SWIVEL_MAX, step=4.0, radial=None):
    """The swivel (degrees, within +-limit) whose forearm direction leaves the hand's bend least beyond
    WRIST_LIM (ties go to the smallest swing), and that bend's cost."""
    a, r, n = _hand_axes(Rb, h)
    best = None
    k = 0.0
    while k <= limit + 1e-9:
        for psi in ((0.0,) if k == 0.0 else (k, -k)):
            E, Wc = _elbow(S, T, E0, L1, L2, math.radians(psi), soft)
            c = _wrist_cost((Wc - E).normalized(), a, r, n, press, radial)
            tot = c + 0.01 * psi * psi
            if best is None or tot < best[0]:
                best = (tot, psi, c)
        k += step
    return best[1], best[2]


def _arm_mats(Mu, Ml, Mh, E, Wc, Rb):
    """Armature-space matrices of the upper arm turned about the shoulder so the elbow is at E, the forearm
    turned so the wrist is at Wc, and the hand at Wc with rotation Rb."""
    S, E0, W0 = Mu.translation, Ml.translation, Mh.translation
    r1 = (E0 - S).rotation_difference(E - S)
    W1 = S + r1 @ (W0 - S)
    r2 = (W1 - E).rotation_difference(Wc - E)
    return (Matrix.LocRotScale(S, r1 @ Mu.to_quaternion(), None),
            Matrix.LocRotScale(E, r2 @ r1 @ Ml.to_quaternion(), None),
            Matrix.LocRotScale(Wc, Rb.to_quaternion(), None))


def _local_q(arm, name, M, Mp):
    """Local rotation of a pose bone whose armature-space matrix is M under a parent at Mp."""
    b = arm.data.bones[name]
    rel = b.parent.matrix_local.inverted() @ b.matrix_local
    return (rel.inverted() @ Mp.inverted() @ M).to_quaternion()


def _whole_frames(times):
    return sorted(set(times) | {float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)})


def _arm_pass(arm, act, T, solve, sides=SIDES):
    """Re-pose the arms at the times T. solve(k, side, Mu, Ml, Mh) gets the armature-space matrices of the
    upper arm, forearm and hand at T[k] and returns None (leave them) or (elbow, wrist, hand rotation 3x3).
    Writes their rotation keys at T. Returns the sides it changed."""
    cb = _ensure_channelbag(arm, act)
    new = {}
    for s in sides:
        qs = [_read_quats(cb, n, T) for n in _arm_names(s)]
        if all(q is not None for q in qs):
            new[s] = [list(q) for q in qs]
    changed = set()
    with _Sampler(arm, act) as Sm:
        for k, t in enumerate(T):
            Sm.at(t)
            pbs = arm.pose.bones
            for s in new:
                up, lo, hd = _arm_names(s)
                Mu, Ml, Mh = pbs[up].matrix.copy(), pbs[lo].matrix.copy(), pbs[hd].matrix.copy()
                res = solve(k, s, Mu, Ml, Mh)
                if res is None:
                    continue
                Mu2, Ml2, Mh2 = _arm_mats(Mu, Ml, Mh, *res)
                new[s][0][k] = _local_q(arm, up, Mu2, pbs[up].parent.matrix)
                new[s][1][k] = _local_q(arm, lo, Ml2, Mu2)
                new[s][2][k] = _local_q(arm, hd, Mh2, Ml2)
                changed.add(s)
    for s in changed:
        for nm, qs in zip(_arm_names(s), new[s]):
            _write_quat_keys(cb, nm, T, qs)
    return changed


def _arm_state(arm, rig, side):
    """The current pose of one arm: (S, E, W, hand rotation 3x3, palm centre, axes a/r/n, L1, L2)."""
    pbs = arm.pose.bones
    up, lo, hd = _arm_names(side)
    S, E, W = pbs[up].head.copy(), pbs[lo].head.copy(), pbs[hd].head.copy()
    Rb = pbs[hd].matrix.to_3x3()
    h = rig.hands[side]
    a, r, n = _hand_axes(Rb, h)
    pc = W + Rb @ h.B.to_3x3().inverted() @ (h.palm_centre - h.origin)
    return dict(S=S, E=E, W=W, Rb=Rb, pc=pc, a=a, r=r, n=n, L1=(E - S).length, L2=(W - E).length)


def _measure_arms(arm, rig, act, T):
    rows = {s: [] for s in SIDES}
    with _Sampler(arm, act) as Sm:
        for t in T:
            Sm.at(t)
            for s in SIDES:
                rows[s].append(_arm_state(arm, rig, s))
    return rows


def _wrist_from_palm(h, Rb, pc):
    """Where the hand bone's head goes for the palm centre to be at pc with hand rotation Rb."""
    return pc - Rb @ h.B.to_3x3().inverted() @ (h.palm_centre - h.origin)


def _press_pose(rig, side, a, n, at, hard=False, lvl=None):
    """A hand pressing flat on a surface: n is the surface's normal pointing from the palm into it, a the
    way the fingers point (made square to n), `at` the point of the surface under the palm. Returns the
    palm centre, long axis and palm normal to plant (for _axes_to_bone): the hand leans from square to the
    surface by the press plane's tilt and stands off it by the press plane's level (_press_flat), so the
    palm heel, the knuckle pads and the flat_press fingers lie on the surface and no palm skin goes into
    it by more than PRESS_COMPRESS_M (hard: none at all; lvl: this level instead, in the plane's terms)."""
    poses(rig, side)
    h = rig.hands[side]
    n = n.normalized()
    A = a - n * a.dot(n)
    A = A.normalized() if A.length > 1e-9 else _any_square(n)
    pl = rig.cache.get(f"press_plane_{side}")
    if pl is None:
        return at.copy(), A, n
    m, level, tilt, level_hard = pl
    t = math.radians(tilt)
    n_h = n * math.cos(t) - A * math.sin(t)
    a_h = n * math.sin(t) + A * math.cos(t)
    off = (lvl if lvl is not None else (level_hard if hard else level)) - (h.palm_centre - h.origin).dot(m)
    return at - n * off, a_h, n_h


def _any_square(n):
    v = Vector((1.0, 0.0, 0.0)) if abs(n.x) < 0.9 else Vector((0.0, 1.0, 0.0))
    return (v - n * v.dot(n)).normalized()


def _clap_shape(P):
    """The hand at the moment of a clap: flat_press (fingers laid on the press plane, the thumb pressed out
    along it) with the fingers closer together, halfway to the relaxed spread."""
    flat = {d: list(v) for d, v in P["flat_press"].items()}
    for d in FINGERS:
        flat[d][1] = (flat[d][1] + P["relaxed"][d][1]) * 0.5
    return _limit(flat, pressure=True)


def _clap_level(rig, side):
    """The press plane's level (_press_pose's lvl) that a clapping hand's skin, thumb included, only just
    touches: two palms meet there without any skin passing into the other hand. Cached."""
    key = f"clap_level_{side}"
    if key not in rig.cache:
        P = poses(rig, side)
        pl = rig.cache.get(f"press_plane_{side}")
        if pl is None:
            rig.cache[key] = None
        else:
            m, level, tilt, hard = pl
            h = rig.hands[side]
            hp = _hand_points(rig, side)
            o, mv = np.array(h.origin), np.array(m)
            nn = (hp.P - o) @ np.array(h.normal)
            mask = hp.hand & (nn > 0.5 * h.palm_level)
            for d in DIGITS:
                mask |= hp.own[d]
            X = _posed_hand(rig, side, _clap_shape(P))
            rig.cache[key] = max(hard, float(((X[mask] - o) @ mv).max())) if mask.any() else hard
    return rig.cache[key]


def _ease_weights(n, ranges, ease=CONTACT_EASE_F, cyclic=False):
    """Per index 0..n-1: 1 inside each (k0, k1) range, a raised-cosine ease over `ease` indices outside it."""
    w = [0.0] * n
    for k0, k1 in ranges:
        for k in range(n):
            if k0 <= k <= k1:
                x = 1.0
            else:
                dk = (k0 - k) if k < k0 else (k - k1)
                if cyclic and n > 1:
                    dk = min(dk, n - 1 - dk) if dk > 0 else dk
                x = 0.5 + 0.5 * math.cos(math.pi * dk / (ease + 1)) if 0 < dk <= ease else 0.0
            w[k] = max(w[k], x)
    return w


def _to_times(T, vals, times):
    """Values at T, read at the key times (T contains them)."""
    idx = {round(t, 4): i for i, t in enumerate(T)}
    return [vals[idx[round(t, 4)]] for t in times]


def _pin(arm, rig, act, T, targets, press, soft, swivel=SWIVEL_MAX):
    """Plant hands: targets[side][k] is None or (weight, palm centre, palm normal, long axis), all in armature
    space. Each frame's arm is solved so the palm centre and the hand's axes go that share of the way to the
    target (eased in and out by the weights), with the elbow's swivel chosen for the wrist's range. Returns
    {side: per-T planted share}, where the palm really reached its target."""
    rows = _measure_arms(arm, rig, act, T)
    plan = {}
    planted = {}
    for s, tg in targets.items():
        h = rig.hands[s]
        psis, out = [], []
        for k, row in enumerate(rows[s]):
            g = tg[k]
            if g is None or g[0] <= 1e-4:
                psis.append(0.0)
                out.append(None)
                continue
            w, pc, n_t, a_t = g
            Rt = _axes_to_bone(h, a_t, n_t)
            q = row["Rb"].to_quaternion().slerp(Rt.to_quaternion(), w)
            Rb = q.to_matrix()
            pc_w = row["pc"].lerp(pc, w)
            Tw = _wrist_from_palm(h, Rb, pc_w)
            psi, _ = _best_swivel(row["S"], row["E"], Tw, Rb, h, row["L1"], row["L2"], press, soft, limit=swivel)
            psis.append(psi)
            out.append((Tw, Rb))
        # the swivel eases between neighbouring frames, so the elbow does not jump between two ways round
        sm = list(psis)
        for _ in range(3):
            sm = [sm[0]] + [0.25 * sm[i - 1] + 0.5 * sm[i] + 0.25 * sm[i + 1] for i in range(1, len(sm) - 1)] + [sm[-1]]
        plan[s] = (sm, out)
        planted[s] = [0.0] * len(T)

    def solve(k, s, Mu, Ml, Mh):
        if s not in plan or plan[s][1][k] is None:
            return None
        psis, out = plan[s]
        Tw, Rb = out[k]
        row = rows[s][k]
        E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psis[k]), soft)
        miss = (Wc - Tw).length * rig.m_per_unit
        planted[s][k] = targets[s][k][0] * (1.0 - _smoothstep(0.003, 0.02, miss))
        return E, Wc, Rb

    _arm_pass(arm, act, T, solve, sides=list(plan))
    return planted


def _set_planted(rig, act, T, times, planted):
    key = f"contact_{act.name}"
    cur = rig.cache.setdefault(key, {})
    for s, vals in planted.items():
        v = _to_times(T, vals, times)
        old = cur.get(s)
        cur[s] = [max(a, b) for a, b in zip(old, v)] if old else v


WALL_CLEAR_M = 0.02      # metres the body (head, hair, feet and shins) stays behind a pushed surface
WALL_REACH = (0.72, 0.92)   # shoulder-to-wrist share of the arm's length pushing hands keep within (bent elbows)
WALL_EXT_GOAL = 65.0     # degrees of wrist extension a pushing hand stays below where it can (the limit is
                         # WRIST_LIM["ext_press"]; past about 65 the back of the wrist folds)


def _wall_contact(arm, rig, act, times, beh):
    """Push: both palms planted flat (_press_pose) on one upright surface square to the facing direction (+X)
    for the whole cycle, at fixed points: the hands no longer ride the hips' bob, the elbows take it. Fingers
    up and a little out. The surface stands WALL_CLEAR_M in front of the character's own body (head, hair,
    feet and shins: everything but the arms) in every frame; of the distances and hand heights that allows,
    the one kept keeps the shoulder-to-wrist distance inside WALL_REACH of the arm's length in every frame,
    the wrists' extension below WALL_EXT_GOAL where it can, and the hands near shoulder height."""
    T = _whole_frames(times)
    sm = _skin_model(arm, rig)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    x_body, front = -1e9, (0.0, 0.0)
    if len(sm.ov):
        with _Sampler(arm, act) as Sm:
            for t in T:
                Sm.at(t)
                Q = _skin_pos(sm, _skin_mats(arm, sm), sm.ov)
                i = int(Q[:, 0].argmax())
                if Q[i, 0] > x_body:
                    x_body, front = float(Q[i, 0]), (float(Q[i, 2]), t)
    x_lo = x_body + beh.get("wall_clear", WALL_CLEAR_M) / mpu
    zs = sum(row["S"].z for s in SIDES for row in rows[s]) / (2 * len(T))
    ys = {s: sum(row["pc"].y for row in rows[s]) / len(T) for s in SIDES}
    tilt = beh.get("finger_tilt", 0.25)
    N = Vector((1.0, 0.0, 0.0))
    sub = list(range(0, len(T), max(1, len(T) // 24)))
    lo_r, hi_r = WALL_REACH

    def plant(s, X, z):
        side_y = 1.0 if s == "L" else -1.0
        a_t = Vector((0.0, tilt * side_y, 1.0)).normalized()
        pc, a_h, n_h = _press_pose(rig, s, a_t, N, Vector((X, ys[s], z)))
        return pc, a_h, n_h

    def judge(s, pc, a_h, n_h, ks):
        h = rig.hands[s]
        Rt = _axes_to_bone(h, a_h, n_h)
        Tw = _wrist_from_palm(h, Rt, pc)
        ha, hr, hn = _hand_axes(Rt, h)
        worst, ext_max, r_lo, r_hi = 0.0, 0.0, 9.0, 0.0
        for k in ks:
            row = rows[s][k]
            frac = (Tw - row["S"]).length / (row["L1"] + row["L2"])
            r_lo, r_hi = min(r_lo, frac), max(r_hi, frac)
            psi, c = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], True, False, step=8.0)
            E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), False)
            _, flex = _wrist_angles((Wc - E).normalized(), ha, hr, hn)
            ext_max = max(ext_max, -flex)
            cost = (c + 0.3 * max(0.0, -flex - WALL_EXT_GOAL) ** 2 + 2.0e4 * max(0.0, frac - hi_r) ** 2
                    + 2.0e4 * max(0.0, lo_r - frac) ** 2)
            worst = max(worst, cost)
        return worst, ext_max, r_lo, r_hi

    best = None
    for i in range(0, 25):
        X = x_lo + 0.005 * i / mpu
        for j in range(-10, 9):
            z = zs + 0.01 * j / mpu
            score = ((z - (zs - 0.01 / mpu)) * mpu / 0.02) ** 2
            for s in SIDES:
                score += judge(s, *plant(s, X, z), sub)[0]
            if best is None or score < best[0]:
                best = (score, X, z)
    _, X0, z0 = best
    targets, report = {}, []
    for s in SIDES:
        pc, a_h, n_h = plant(s, X0, z0)
        targets[s] = [(1.0, pc, n_h, a_h)] * len(T)
        _, ext_max, r_lo, r_hi = judge(s, pc, a_h, n_h, range(len(T)))
        report.append(f"{s} wrist extension up to {ext_max:.0f} deg, shoulder to wrist {r_lo * 100:.0f}-{r_hi * 100:.0f}%"
                      f" of the arm")
    planted = _pin(arm, rig, act, T, targets, press=True, soft=False)
    _set_planted(rig, act, T, times, planted)
    return (f"palms planted on an upright surface {X0 * mpu:.3f} m in front, {(z0 - rig.ground_z) * mpu:.2f} m up"
            f" (the body's front, {(front[0] - rig.ground_z) * mpu:.2f} m up at f{front[1]:g}, at most"
            f" {x_body * mpu:.3f} m); " + "; ".join(report))


def _head_sphere(arm, rig):
    """(head bone, centre in rest armature space, radius) of a sphere round the head, face, hair and hat skin
    (the obstacle of _head_model, before its padding), or None. Cached."""
    if "head_sphere" in rig.cache:
        return rig.cache["head_sphere"]
    res = None
    base = _skin_model(arm, rig)
    hm = _head_model(arm, rig)
    if len(hm.ov) and "Head" in arm.pose.bones:
        V = base.P[hm.ov]
        c = V.mean(axis=0)
        r = float(np.percentile(np.linalg.norm(V - c, axis=1), 90))
        res = ("Head", Vector(c), r)
    rig.cache["head_sphere"] = res
    return res


def _head_centres(arm, rig, act, T):
    """Per time in T, the head sphere's posed centre (armature space) and its radius, or None."""
    hs = _head_sphere(arm, rig)
    if hs is None:
        return None
    name, c0, r = hs
    rest = arm.data.bones[name].matrix_local.inverted()
    out = []
    with _Sampler(arm, act) as Sm:
        for t in T:
            Sm.at(t)
            out.append((arm.pose.bones[name].matrix @ rest @ c0, r))
    return out


def _body_trees(arm, rig, act, T, ks, lo, hi):
    """Per frame index k in ks: the posed surface of the character outside the arms (_skin_model) within the
    box lo..hi (armature space), for inside tests."""
    sm = _skin_model(arm, rig)
    out = {}
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            Q = _skin_pos(sm, _skin_mats(arm, sm), sm.ov) if len(sm.ov) else np.zeros((0, 3))
            out[k] = _surface_tree(sm, Q, np.array(lo), np.array(hi))
    return out


def _plant_search(rig, s, rows, ks, cands, normal, press, soft, p_src, near_m=0.03, reach_cap=None, heads=None,
                  bodies=None, score=False, flat=False):
    """Of the candidate plantings cands [(palm centre, long axis)], the one whose hand (palm normal `normal`)
    the arm reaches over the frames ks with the wrist least beyond its range (each frame with its own best
    elbow swivel), staying near p_src (moving near_m costs as much as 10 degrees of wrist), with reach_cap the
    arm kept below that share of its length (a straight arm locks; without it, frames beyond the arm's full
    length do not count: a hand there lets go). heads: per frame (centre, radius) the forearm and hand keep
    clear of (the elbow's half of the upper arm too); bodies: per frame the character's surface (_body_trees)
    the hand and forearm stay out of.
    Returns (palm centre, long axis, worst bend beyond range in degrees, largest reach share), and with
    score=True the search's score as well. flat: the palm presses flat on the surface (_press_pose; the
    candidates' palm centres are then points of the surface)."""
    h = rig.hands[s]
    mpu = rig.m_per_unit
    thick = h.palm_level - h.back_level
    reach = CLEAR_REACH_M / mpu
    best = None
    for pc, a in cands:
        if flat:
            pc_h, a_h, n_h = _press_pose(rig, s, a, normal, pc)
        else:
            pc_h, a_h, n_h = pc, a, normal
        Rt = _axes_to_bone(h, a_h, n_h)
        Tw = _wrist_from_palm(h, Rt, pc_h)
        core = pc - normal * (0.5 * thick)
        along = _hand_axes(Rt, h)[0]
        tip = pc + along * (0.6 * h.hand_len)
        worst = over = pen = sunk = 0.0
        for k in ks:
            row = rows[s][k]
            L = row["L1"] + row["L2"]
            ratio = (Tw - row["S"]).length / L
            over = max(over, ratio)
            if ratio > 1.0 and reach_cap is None:
                continue
            psi, c = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], press, soft, step=8.0)
            worst = max(worst, c)
            if heads is None and bodies is None:
                continue
            E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), soft)
            if heads is not None:   # the elbow end of the upper arm, the forearm and the hand stay off the head
                hc, hr = heads[k]
                need = hr + 0.035 / mpu
                d = min(_seg_point(row["S"].lerp(E, 0.5), E, hc), _seg_point(E, Wc, hc), _seg_point(Wc, tip, hc))
                pen = max(pen, max(0.0, need - d) * mpu / 0.01)
            if bodies is not None and bodies.get(k) is not None:
                pts = np.array([core, core + along * (0.45 * h.hand_len), Wc, (E + Wc) * 0.5, E * 0.75 + Wc * 0.25])
                sunk = max(sunk, float(_depths(bodies[k], pts, reach, -1e9).max(initial=0.0)) * mpu / 0.01)
        sc = (worst + 100.0 * ((pc - p_src).length * mpu / near_m) ** 2 + 100.0 * pen ** 2 + 300.0 * sunk ** 2)
        if reach_cap is not None:
            sc += 1.0e6 * max(0.0, over - reach_cap) ** 2
        if best is None or sc < best[0]:
            best = (sc, pc, a, worst, over)
    res = (best[1], best[2], math.sqrt(best[3]), best[4])
    return res + (best[0],) if score else res


def _seg_point(p, q, c):
    d = q - p
    t = _clamp((c - p).dot(d) / max(d.dot(d), 1e-12), 0.0, 1.0)
    return (p + d * t - c).length


def _yawed(a, normal, degs):
    """The long axis a (square to normal) turned about normal by each of degs."""
    return [Matrix.Rotation(math.radians(g), 3, normal) @ a for g in degs]


def _contact_runs(flags, min_len=4):
    runs, k0 = [], None
    for k, f in enumerate(flags + [False]):
        if f and k0 is None:
            k0 = k
        elif not f and k0 is not None:
            if k - k0 >= min_len:
                runs.append((k0, k - 1))
            k0 = None
    return runs


def _ledge_contact(arm, rig, act, times, beh):
    """Climb (a mantle onto a ledge): while a palm faces down near the ledge's top (beh['ledge'] metres up),
    it is planted flat on it at one fixed point, easing on at landing and off at lift-off; the arms bend and
    straighten under the rising body, and a hand lets go once the body has risen past its reach. The point
    (along the stretch the clip's hand slides over) and the hand's turn on the top are the ones that keep
    the wrist least beyond its range while the hand is down."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    top = rig.ground_z + beh.get("ledge", 1.335) / mpu
    near = 0.15 / mpu
    targets, notes = {}, []
    for s in SIDES:
        flags = [row["n"].z < -0.6 and abs(row["pc"].z - top) < near for row in rows[s]]
        runs = _contact_runs(flags, 6)
        if not runs:
            continue
        k0, k1 = max(runs, key=lambda r: r[1] - r[0])
        sel = rows[s][k0:k1 + 1]
        y = sum(r["pc"].y for r in sel) / len(sel)
        xs = [r["pc"].x for r in sel]
        a = Vector((sum(r["a"].x for r in sel), sum(r["a"].y for r in sel), 0.0))
        a = a.normalized() if a.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        down = Vector((0.0, 0.0, -1.0))
        x0, x1 = min(xs), max(xs)
        nx = max(1, int(round((x1 - x0) * mpu / 0.02)))
        cands = [(Vector((x0 + (x1 - x0) * i / nx, y, top)), ax)
                 for i in range(nx + 1) for ax in _yawed(a, down, (-30, -20, -10, 0, 10, 20, 30))]
        ks = list(range(k0, k1 + 1, 2))
        p_src = Vector((sum(xs) / len(xs), y, top))
        pc, a_t, worst, _ = _plant_search(rig, s, rows, ks, cands, down, True, True, p_src, near_m=0.06, flat=True)
        # the hand stays down only while the arm reaches the point with the elbow bent and the wrist within
        # about 4 degrees of its range: it lands once the body has come up to it and lets go as the body rises
        # past it
        h = rig.hands[s]
        pc, a_t, n_t = _press_pose(rig, s, a_t, down, pc)
        Rt = _axes_to_bone(h, a_t, n_t)
        Tw = _wrist_from_palm(h, Rt, pc)
        good = []
        for k in range(k0, k1 + 1):
            row = rows[s][k]
            ratio = (Tw - row["S"]).length / (row["L1"] + row["L2"])
            _, c = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], True, True, step=4.0)
            good.append(ratio <= 0.97 and c <= 16.0)
        sub = _contact_runs(good, 4)
        if not sub:
            continue
        j0, j1 = max(sub, key=lambda r: r[1] - r[0])
        k0, k1 = k0 + j0, k0 + j1
        w = _ease_weights(len(T), [(k0, k1)], ease=beh.get("ease", 6))
        targets[s] = [((w[k], pc, n_t, a_t) if w[k] > 0 else None) for k in range(len(T))]
        notes.append(f"{s} f{T[k0]:g}-{T[k1]:g} (wrist up to {worst:.0f} deg beyond its range)")
    if not targets:
        return "no ledge contact found"
    planted = _pin(arm, rig, act, T, targets, press=True, soft=True)
    _set_planted(rig, act, T, times, planted)
    held = {s: sum(1 for v in planted[s] if v > 0.5) for s in planted}
    return (f"palms planted on the ledge top {beh.get('ledge', 1.335):.3f} m up ({', '.join(notes)};"
            f" frames really on it: {', '.join(f'{s} {c}' for s, c in sorted(held.items()))})")


def _ground_contact(arm, rig, act, times, beh):
    """Fall: from the moment each hand comes down within beh['ground_near'] metres of the ground after the
    body's impact, it is planted on the ground to the end of the clip: palm down flat (a palm that lands
    facing up lies on its back instead), eased on over a few frames. The point is the one nearest where the
    clip brings the hand down that the arm reaches with the elbow still bent, with the wrist in its range and
    the forearm clear of the head and hair."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    g = rig.ground_z
    near = beh.get("ground_near", 0.15) / mpu
    n_T = len(T)
    targets, notes = {}, []
    start = int(n_T * 0.3)
    heads = _head_centres(arm, rig, act, T)
    for s in SIDES:
        h = rig.hands[s]
        thick = (h.palm_level - h.back_level)
        # a hand on its back lies on its lowest back skin (the knuckles and the back of the wrist stand out
        # past the back of the palm): the palm centre stands that far above the ground
        hp = _hand_points(rig, s)
        nn = (hp.P - np.array(h.palm_centre)) @ np.array(h.normal)
        back = max(thick, float((-nn[hp.hand]).max()) if hp.hand.any() else thick) + 0.0005 / mpu
        k0 = next((k for k in range(start, n_T) if rows[s][k]["pc"].z - g < near), None)
        if k0 is None:
            continue
        sel = rows[s][k0:min(n_T, k0 + 6)]
        down = sum(r["n"].z for r in sel) < 0.0
        x = sum(r["pc"].x for r in sel) / len(sel)
        y = sum(r["pc"].y for r in sel) / len(sel)
        a = Vector((sum(r["a"].x for r in sel), sum(r["a"].y for r in sel), 0.0))
        a = a.normalized() if a.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        step = 0.025 / mpu
        ks = list(range(k0, n_T, max(1, (n_T - k0) // 10)))
        span = Vector((1.0, 1.0, 1.0)) * (0.4 / mpu)
        bodies = _body_trees(arm, rig, act, T, ks, Vector((x, y, g)) - span, Vector((x, y, g)) + span)
        found = []
        # the way the hand lands (palm down, or on its back) first; the other way only if it lies much better
        for flip in (False, True):
            dn = down != flip
            n_t = Vector((0.0, 0.0, -1.0)) if dn else Vector((0.0, 0.0, 1.0))
            z = g + (0.0 if dn else back)
            cands = [(Vector((x + i * step, y + j * step, z)), ax) for i in range(-6, 7) for j in range(-6, 7)
                     for ax in _yawed(a, n_t, (-30, -15, 0, 15, 30))]
            res = _plant_search(rig, s, rows, ks, cands, n_t, True, True, Vector((x, y, z)), near_m=0.05,
                                reach_cap=0.97, heads=heads, bodies=bodies, score=True, flat=dn)
            found.append((res[4] + (300.0 if flip else 0.0), dn, n_t, z) + res[:4])
        _, down, n_t, z, pc, a_t, worst, ratio = min(found, key=lambda r: r[0])
        if down:
            pc, a_t, n_t = _press_pose(rig, s, a_t, n_t, pc)
        w = _ease_weights(n_T, [(k0 + beh.get("ease", 6), n_T - 1)], ease=beh.get("ease", 6))
        targets[s] = [((w[k], pc, n_t, a_t) if w[k] > 0 else None) for k in range(n_T)]
        moved = (pc - Vector((x, y, pc.z))).length * mpu * 100
        notes.append(f"{s} from f{T[k0]:g} {'palm down' if down else 'on its back'}, {moved:.0f} cm from where"
                     f" the clip brings it down (arm at most {ratio * 100:.0f}% of its length, wrist up to"
                     f" {worst:.0f} deg beyond its range)")
    if not targets:
        return "no ground contact found"
    planted = _pin(arm, rig, act, T, targets, press=True, soft=True)
    _set_planted(rig, act, T, times, planted)
    held = {s: sum(1 for v in planted[s] if v > 0.5) for s in planted}
    return ("hands planted on the ground (" + "; ".join(notes) + "; frames really on it: "
            + ", ".join(f"{s} {c}" for s, c in sorted(held.items())) + ")")


def _clap_face(arm, rig, act, times, cyclic, fps):
    """Clapping palms face each other: at each clap (a closest approach of the two palms) both hands are
    turned and moved so the palm normals oppose along the line between the palms and the palm centres meet
    there, fingers lined up, easing in and out over the clap window. _clap_meet then closes what is left of
    the skin gap. Returns (claps, worst palm angle before and after) or None."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    n = len(T)
    hl = (rig.hands["L"].hand_len + rig.hands["R"].hand_len) / 2
    d = [(rows["L"][k]["pc"] - rows["R"][k]["pc"]).length for k in range(n)]
    m = n - 1 if cyclic else n
    cand = [k for k in range(m) if d[k] < 1.2 * hl
            and d[k] <= (d[k - 1] if k > 0 else (d[m - 1] if cyclic else d[k]))
            and d[k] <= (d[k + 1] if k + 1 < n else d[k])]
    win = max(2.0, CLAP_WINDOW_S * fps)
    claps = []
    for k in sorted(cand, key=lambda k: d[k]):
        if all(min(abs(k - j), (m - abs(k - j)) if cyclic else 1e9) > 0.5 * win for j in claps):
            claps.append(k)
    claps.sort()
    if not claps:
        return None
    gap = CLAP_GAP_M / rig.m_per_unit
    targets = {s: [None] * n for s in SIDES}
    before = []
    for i, k in enumerate(claps):
        L, R = rows["L"][k], rows["R"][k]
        u = (R["pc"] - L["pc"]).normalized()
        before.append(math.degrees(L["n"].angle(-R["n"])))
        a_sum = (L["a"] + R["a"])
        M = (L["pc"] + R["pc"]) / 2
        z = Vector((0.0, 0.0, 1.0))
        fw = z.cross(u)
        fw = fw.normalized() if fw.length > 1e-6 else _any_square(u)

        def setup(x):
            """(meeting plane's normal, fingers' direction) for x = (turn about the vertical, turn about the
            forward axis, the fingers' turn about the normal), degrees."""
            uu = Matrix.Rotation(math.radians(x[0]), 3, z) @ Matrix.Rotation(math.radians(x[1]), 3, fw) @ u
            a0 = a_sum - uu * a_sum.dot(uu)
            a0 = a0.normalized() if a0.length > 1e-6 else _any_square(uu)
            return uu, Matrix.Rotation(math.radians(x[2]), 3, uu) @ a0

        def judge(x):
            uu, a_try = setup(x)
            c = 0.02 * (x[0] ** 2 + x[1] ** 2 + x[2] ** 2)
            for s, sign in (("L", -1.0), ("R", 1.0)):
                h = rig.hands[s]
                pc, a_h, n_h = _press_pose(rig, s, a_try, uu * (-sign), M + uu * (sign * 0.5 * gap), hard=True,
                                           lvl=_clap_level(rig, s))
                Rt = _axes_to_bone(h, a_h, n_h)
                row = rows[s][k]
                c += _best_swivel(row["S"], row["E"], _wrist_from_palm(h, Rt, pc), Rt, h, row["L1"], row["L2"],
                                  False, True, limit=CLAP_SWIVEL, step=6.0)[1]
            return c

        # the plane and the fingers' direction that bend both wrists least (each turn costs a little): a
        # search along each turn in steps of 10, 5 and 2.5 degrees
        x, cx = [0.0, 0.0, 0.0], judge([0.0, 0.0, 0.0])
        lims = (CLAP_TURN, CLAP_TURN, 45.0)
        for st in (10.0, 5.0, 2.5):
            moved = True
            while moved:
                moved = False
                for j in range(3):
                    for sg in (1.0, -1.0):
                        y = list(x)
                        y[j] = _clamp(y[j] + sg * st, -lims[j], lims[j])
                        if y == x:
                            continue
                        cy = judge(y)
                        if cy < cx - 1e-9:
                            x, cx, moved = y, cy, True
        u, a = setup(x)
        plant = {s: _press_pose(rig, s, a, u * (-sign), M + u * (sign * 0.5 * gap), hard=True,
                                lvl=_clap_level(rig, s)) for s, sign in (("L", -1.0), ("R", 1.0))}
        others = [abs(k - j) for j in claps if j != k]
        span = max(1.0, min([win] + [0.5 * x for x in others]) - 0.5)
        for kk in range(n):
            dk = abs(kk - k)
            if cyclic:
                dk = min(dk, m - dk)
            if dk <= 0.5:
                w = 1.0
            elif dk < 0.5 + span:
                w = math.cos(0.5 * math.pi * (dk - 0.5) / span) ** 2
            else:
                continue
            for s in SIDES:
                cur = targets[s][kk]
                if cur is None or cur[0] < w:
                    pc, a_h, n_h = plant[s]
                    targets[s][kk] = (w, pc, n_h, a_h)
    _pin(arm, rig, act, T, targets, press=False, soft=True, swivel=CLAP_SWIVEL)
    after = []
    rows2 = _measure_arms(arm, rig, act, [T[k] for k in claps])
    for j in range(len(claps)):
        after.append(math.degrees(rows2["L"][j]["n"].angle(-rows2["R"][j]["n"])))
    weights = [max((targets[s][k][0] if targets[s][k] else 0.0) for s in SIDES) for k in range(n)]
    return len(claps), max(before), max(after), weights


def _relax_radial(rig, row, relaxed):
    """The radial bend a hand may keep: RELAX_RADIAL for a relaxed hand hanging well below its shoulder,
    easing to WRIST_LIM's as it rises toward the shoulder; WRIST_LIM's for any other hand."""
    if not relaxed:
        return None
    dz = (row["pc"].z - row["S"].z) / rig.height_units
    return RELAX_RADIAL + (WRIST_LIM["radial"] - RELAX_RADIAL) * _smoothstep(-0.2, -0.05, dz)


def _wrist_pass(arm, rig, act, times, cyclic, skip=None, relaxed=None):
    """Keep every wrist inside its natural range (WRIST_LIM): where a hand bends too far against its forearm
    (the body clips' own wrists reach 40-60 deg sideways), the elbow swings about the shoulder-to-wrist line
    to where the forearm lines up with the hand, keeping the hand exactly where and how it was; what that
    can't take, the hand itself turns (at most WRIST_HAND_MAX). Corrections ease over neighbouring frames.
    skip: {side: per-T flags} frames left alone (a planted hand). relaxed: {side: True} for hands in a relaxed
    mode, whose hanging hands also come toward a neutral sideways bend (_relax_radial) and which may turn
    further themselves (WRIST_FREE_MAX: they hold and touch nothing). Returns {side: (worst before, worst
    after)}."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    n = len(T)
    plan, report = {}, {}
    for s in SIDES:
        h = rig.hands[s]
        psis, turns, worst0 = [0.0] * n, [Vector()] * n, 0.0
        for k, row in enumerate(rows[s]):
            if skip and skip.get(s) and skip[s][k]:
                continue
            f = (row["W"] - row["E"]).normalized()
            rad = _relax_radial(rig, row, bool(relaxed and relaxed.get(s)))
            c0 = _wrist_cost(f, row["a"], row["r"], row["n"], False, rad)
            worst0 = max(worst0, c0)
            if c0 < 1e-6:
                continue
            psi, c = _best_swivel(row["S"], row["E"], row["W"], row["Rb"], h, row["L1"], row["L2"], False, False,
                                  radial=rad)
            E, Wc = _elbow(row["S"], row["W"], row["E"], row["L1"], row["L2"], math.radians(psi), False)
            turn_max = WRIST_FREE_MAX if relaxed and relaxed.get(s) else WRIST_HAND_MAX
            Rb2 = (_clamp_wrist((Wc - E).normalized(), row["Rb"], h, False, turn_max, rad) if c > 1e-6
                   else row["Rb"])
            q = (Rb2 @ row["Rb"].transposed()).to_quaternion()
            psis[k] = psi
            turns[k] = q.axis * q.angle if q.angle > 1e-9 else Vector()
        if worst0 < 1e-6:
            continue

        def ease(vals, zero):
            out = list(vals)
            for _ in range(3):
                nxt = []
                for i in range(n):
                    a_ = out[(i - 1) % (n - 1)] if cyclic else out[max(0, i - 1)]
                    b_ = out[(i + 1) % (n - 1)] if cyclic else out[min(n - 1, i + 1)]
                    nxt.append(a_ * 0.25 + out[i] * 0.5 + b_ * 0.25)
                # never below what a frame itself needs: the smoothed value is only kept where it is larger
                out = [x if (abs(x) if not isinstance(x, Vector) else x.length) >= (abs(v) if not isinstance(v, Vector) else v.length) else v
                       for x, v in zip(nxt, vals)]
            if cyclic:
                out[-1] = out[0]
            return out

        plan[s] = (ease(psis, 0.0), ease(turns, Vector()))
        report[s] = math.sqrt(worst0)

    def solve(k, s, Mu, Ml, Mh):
        psis, turns = plan[s]
        if abs(psis[k]) < 1e-6 and turns[k].length < 1e-9:
            return None
        row = rows[s][k]
        E, Wc = _elbow(row["S"], row["W"], row["E"], row["L1"], row["L2"], math.radians(psis[k]), False)
        R = row["Rb"]
        if turns[k].length > 1e-9:
            R = Matrix.Rotation(turns[k].length, 3, turns[k].normalized()) @ R
        return E, Wc, R

    if plan:
        _arm_pass(arm, act, T, solve, sides=list(plan))
    rows2 = _measure_arms(arm, rig, act, T)
    out = {}
    for s in report:
        worst1 = 0.0
        for k, row in enumerate(rows2[s]):
            if skip and skip.get(s) and skip[s][k]:
                continue
            rad = _relax_radial(rig, row, bool(relaxed and relaxed.get(s)))
            worst1 = max(worst1, _wrist_cost((row["W"] - row["E"]).normalized(), row["a"], row["r"], row["n"], False,
                                             rad))
        out[s] = (report[s], math.sqrt(worst1))
    return out


def _close_body_loop(arm, rig, act, times):
    """A looping clip whose body's last frame misses its first (Tripo's run and several retargeted clips):
    every body bone's rotation (and the hip's position, unless it travels: root motion) is bent over the
    first and last LOOP_EASE frames so the last frame equals the first and the motion runs on through the seam
    at the speed of both sides' average (a C1 Hermite blend of the gap, half at each end). Returns a note,
    or None when the clip already loops."""
    cb = _channelbag(act)
    if cb is None or len(times) < 10:
        return None
    N = len(times) - 1
    K = int(round(_clamp(0.27 * N, 8, 20)))
    skip = {n for s in SIDES for d in DIGITS for n in rig.hands[s].digits[d].bones}
    bones = []
    for fc in cb.fcurves:
        p = fc.data_path
        if p.startswith('pose.bones["') and p.endswith("rotation_quaternion") and fc.array_index == 0:
            nm = p.split('"')[1]
            if nm not in skip and nm in arm.pose.bones:
                bones.append(nm)

    def h00(x): return 2 * x ** 3 - 3 * x ** 2 + 1
    def h10(x): return x ** 3 - 2 * x ** 2 + x
    def h01(x): return -2 * x ** 3 + 3 * x ** 2
    def h11(x): return x ** 3 - x ** 2

    def logq(q):
        q = q.normalized()
        if q.w < 0:
            q = -q
        ang = q.angle
        return q.axis * ang if ang > 1e-9 else Vector()

    def expq(v):
        return Quaternion(v.normalized(), v.length) if v.length > 1e-12 else Quaternion()

    worst, fixed = 0.0, 0
    for nm in bones:
        qs = _read_quats(cb, nm, times)
        if qs is None:
            continue
        for i in range(1, len(qs)):
            if qs[i].dot(qs[i - 1]) < 0:
                qs[i] = -qs[i]
        steps = sorted(math.degrees(qs[i].rotation_difference(qs[i + 1]).angle) for i in range(N))
        med = steps[len(steps) // 2]
        delta = logq(qs[0] @ qs[N].inverted())
        wrap = math.degrees(delta.length)
        if wrap < 0.05:
            continue
        worst = max(worst, wrap)
        v0 = logq(qs[1] @ qs[0].inverted())
        vN = logq(qs[N] @ qs[N - 1].inverted())
        mis = v0 - vN
        new = list(qs)
        for i in range(N - K, N + 1):
            x = (i - (N - K)) / K
            new[i] = expq(delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))) @ qs[i]
        for i in range(0, K + 1):
            x = i / K
            new[i] = expq(delta * (-0.5 * h00(x)) + mis * (-0.5 * K * h10(x))) @ new[i]
        new[N] = new[0].copy()
        _write_quat_keys(cb, nm, times, new)
        fixed += 1
    # the hip's position, unless the clip travels (root motion such as the climb's rise)
    moved = 0.0
    for nm in ("Hip",):
        path = f'pose.bones["{nm}"].location'
        fcs = [cb.fcurves.find(path, index=i) for i in range(3)]
        if any(fc is None for fc in fcs):
            continue
        P = [Vector([fc.evaluate(t) for fc in fcs]) for t in times]
        delta = P[0] - P[N]
        if delta.length > 0.05 * rig.height_units or delta.length * rig.m_per_unit < 5e-4:
            continue
        mis = (P[1] - P[0]) - (P[N] - P[N - 1])
        Q = list(P)
        for i in range(N - K, N + 1):
            x = (i - (N - K)) / K
            Q[i] = Q[i] + delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))
        for i in range(0, K + 1):
            x = i / K
            Q[i] = Q[i] - delta * (0.5 * h00(x)) - mis * (0.5 * K * h10(x))
        Q[N] = Q[0].copy()
        lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
        for i, fc in enumerate(fcs):
            fc.keyframe_points.clear()
            fc.keyframe_points.add(len(times))
            fc.keyframe_points.foreach_set("co", [c for t, q in zip(times, Q) for c in (t, q[i])])
            fc.keyframe_points.foreach_set("interpolation", [lin] * len(times))
            fc.update()
        moved = delta.length * rig.m_per_unit * 100
    if not fixed and not moved:
        return None
    return (f"loop closed: {fixed} body bones bent over the first and last {K} frames so the last frame is the"
            f" first (largest seam {worst:.1f} deg" + (f", hip {moved:.1f} cm" if moved else "") + ")")


# ============================================================================================ keep-out
# Tripo's preset motions were made for a plain body, so a hand can sink into the character's own satchel, a
# tool in a pocket, the hair or the thigh (the Skywright's right hand hangs inside his satchel in the idle and
# the walk; Rafi's hands go into the oil can and the brush in his pockets). clear_body keeps each hand, and the
# outer half of its forearm, outside the rest of the character and above the ground, by turning the upper arm
# about the shoulder by the least that clears them: the arm then rests against the bag instead of passing
# through it. The two arms are not obstacles to each other (claps and folded hands touch on purpose).
CLEAR_BODY = True        # apply() runs clear_body unless the behaviour says clear=False
CLEAR_TOL_M = 0.002      # metres of skin overlap allowed (skin and cloth give a little)
CLEAR_MAX_DEG = 25.0     # the most the upper arm is turned
CLEAR_EASE_S = 0.15      # seconds over which a correction eases in and out
CLEAR_SAMPLES = 120      # at most this many moments of a clip are measured; the rest are interpolated
CLEAR_REACH_M = 0.08     # metres: the deepest a hand can be inside the character and still be pushed out
CLEAR_FOREARM_FROM = 2.0 # forearm skin this far from elbow (0) to wrist (1) is kept out too; above 1: none


class _Skin:
    """The whole character's skin, for quick linear blend skinning."""


def _skin_model(arm, rig):
    """The character's skin as the Armature modifier deforms it (each vertex's four strongest weights,
    normalised, as glTF carries them): rest positions in armature space, the surface triangles that belong to
    neither arm (on welded vertices), and per side the vertices tested against them (the hand and fingers).
    Cached on the rig; fix_weights clears it."""
    if "skin_model" in rig.cache:
        return rig.cache["skin_model"]
    bones = arm.data.bones
    names = [b.name for b in bones if b.use_deform]
    bidx = {n: i for i, n in enumerate(names)}
    inv = arm.matrix_world.inverted()
    Ps, Is, Ws, Ts = [], [], [], []
    off = 0
    for o in _skinned_meshes(arm):
        me = o.data
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        m = np.array(inv @ o.matrix_world)
        Ps.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
        gb = {g.index: bidx.get(g.name, -1) for g in o.vertex_groups}
        I = np.zeros((n, 4), dtype=np.int64)
        W = np.zeros((n, 4))
        for v in me.vertices:
            ws = sorted(((g.weight, gb.get(g.group, -1)) for g in v.groups), reverse=True)
            ws = [x for x in ws if x[1] >= 0 and x[0] > 0.0][:4]
            tot = sum(w for w, _ in ws)
            for k, (w, b) in enumerate(ws):
                I[v.index, k] = b
                W[v.index, k] = w / tot
        Is.append(I)
        Ws.append(W)
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", tri)
        Ts.append(tri.reshape(-1, 3) + off)
        off += n
    sm = _Skin()
    sm.names = names
    sm.ml_inv = [bones[n].matrix_local.inverted() for n in names]
    sm.P = np.concatenate(Ps) if Ps else np.zeros((0, 3))
    sm.I = np.concatenate(Is) if Is else np.zeros((0, 4), dtype=np.int64)
    sm.W = np.concatenate(Ws) if Ws else np.zeros((0, 4))
    sm.static = sm.W.sum(axis=1) <= 0.0
    T = np.concatenate(Ts) if Ts else np.zeros((0, 3), dtype=np.int64)

    def wsum(group):
        ids = np.array([bidx[n] for n in group if n in bidx], dtype=np.int64)
        return (sm.W * np.isin(sm.I, ids)).sum(axis=1) if len(ids) else np.zeros(len(sm.P))

    # glTF splits a vertex wherever its texture coordinates or normals differ, so the triangles share few
    # vertices; welding the copies (same position) back together gives the surface its real connections, which
    # the inside test needs at edges and corners
    key = np.round(sm.P / (1e-7 / rig.m_per_unit)).astype(np.int64)
    _, first, winv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rep = first[np.asarray(winv).reshape(-1)]
    is_rep = rep == np.arange(len(sm.P))
    moving = np.zeros(len(sm.P), dtype=bool)
    sm.test = {}
    for s in SIDES:
        fingers = [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        upper = [f"{s}_{b}" for b in ("Upperarm", "UpperarmTwist01", "UpperarmTwist02")]
        fore = [f"{s}_{b}" for b in ("Forearm", "ForearmTwist01", "ForearmTwist02")]
        moving |= wsum(upper + fore + [f"{s}_Hand"] + fingers) >= 0.2   # moves noticeably with the arm
        hand = wsum([f"{s}_Hand"] + fingers) >= 0.5
        lower = wsum(fore + [f"{s}_Hand"] + fingers) >= 0.5
        e, w_ = (np.array(bones[n].head_local) for n in (f"{s}_Forearm", f"{s}_Hand"))
        ab = w_ - e
        u = ((sm.P - e) @ ab) / max(float(ab @ ab), 1e-12)
        sm.test[s] = np.nonzero(is_rep & (hand | (lower & (u >= CLEAR_FOREARM_FROM))))[0]
    if len(T):
        Tw = rep[T]
        keep = (~moving[T].any(axis=1) & (Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2])
                & (Tw[:, 0] != Tw[:, 2]))
        obst = Tw[keep]
    else:
        obst = T
    sm.ov, inv_idx = np.unique(obst, return_inverse=True)
    sm.otri = np.asarray(inv_idx).reshape(-1, 3)
    sm.T, sm.rep, sm.is_rep, sm.wsum = T, rep, is_rep, wsum
    rig.cache["skin_model"] = sm
    return sm


HEAD_PAD_M = 0.01        # metres of room kept between an arm and the head, hair or hat (head_model)
HEAD_MAX_DEG = 40.0      # the most the upper arm is turned to keep the arm out of the head
SHOULDER_MAX_DEG = 30.0  # the most the collarbone is turned to keep the top of the upper arm out of the head
HEAD_WORDS = ("head", "eye", "facial", "jaw", "hair", "hat", "brow", "lid")


def _head_model(arm, rig):
    """Like _skin_model, for keeping whole arms out of the head: the obstacle is the head, face, hair and hat
    (the skin mostly on head and face bones, by their weights together or by the strongest one, as head_check
    takes it, the neck's too), and the points tested are each arm's skin from a third of the way down the
    upper arm to the fingertips (test), and the upper arm's skin above that, the shoulder cap (test_sh).
    clear_body keeps them HEAD_PAD_M off it. Cached."""
    if "head_model" in rig.cache:
        return rig.cache["head_model"]
    base = _skin_model(arm, rig)
    sm = _Skin()
    for k, v in base.__dict__.items():
        setattr(sm, k, v)
    sm.P = base.P.copy()
    head = [n for n in base.names if any(w in n.lower() for w in HEAD_WORDS)]
    hw = base.wsum(head)
    bidx = {n: i for i, n in enumerate(base.names)}
    dom = base.I[np.arange(len(base.P)), np.argmax(base.W, axis=1)]   # each vertex's strongest bone
    headish = [n for n in base.names if n in head or n.startswith("Neck") or n in ("Head", "FacialBone")
               or n.endswith("Eye")]
    on_head = (hw >= 0.5) | (np.isin(dom, [bidx[n] for n in headish]) & (base.W.max(axis=1) > 0))
    T, rep = base.T, base.rep
    if len(T):
        Tw = rep[T]
        keep = (on_head[Tw].all(axis=1) & (Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2]) & (Tw[:, 0] != Tw[:, 2]))
        obst = Tw[keep]
    else:
        obst = T
    sm.ov, inv_idx = np.unique(obst, return_inverse=True)
    sm.otri = np.asarray(inv_idx).reshape(-1, 3)
    # the room (HEAD_PAD_M) is measured from this surface by _depths(pad=...), not by moving a copy of it out
    # along its normals: curly hair puffed out that way folds over itself, and points inside the folds read
    # as outside
    bones = arm.data.bones
    sm.test, sm.test_sh = {}, {}
    for s in SIDES:
        fingers = [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        upper = [f"{s}_{b}" for b in ("Upperarm", "UpperarmTwist01", "UpperarmTwist02")]
        lower = [f"{s}_{b}" for b in ("Forearm", "ForearmTwist01", "ForearmTwist02", "Hand")] + fingers
        sh, el = (np.array(bones[n].head_local) for n in (f"{s}_Upperarm", f"{s}_Forearm"))
        ab = el - sh
        u = ((base.P - sh) @ ab) / max(float(ab @ ab), 1e-12)
        # an arm's skin is every vertex mostly on one of its bones (its largest weight), as head_check counts it
        on_lower = np.isin(dom, [bidx[n] for n in lower if n in bidx])
        on_upper = np.isin(dom, [bidx[n] for n in upper if n in bidx])
        sel = base.is_rep & (on_lower | (on_upper & (u >= 0.33)))
        sm.test[s] = np.nonzero(sel & (hw < 0.2) & ~on_head)[0]
        cap = base.is_rep & on_upper & (u < 0.33)
        sm.test_sh[s] = np.nonzero(cap & (hw < 0.2) & ~on_head)[0]
    rig.cache["head_model"] = sm
    return sm


def _skin_mats(arm, sm):
    pbs = arm.pose.bones
    return np.array([np.array(pbs[n].matrix @ sm.ml_inv[i])[:3, :] for i, n in enumerate(sm.names)])


def _skin_pos(sm, mats, idx):
    """Posed positions (armature space) of the skin vertices idx, by linear blend skinning."""
    P = sm.P[idx]
    out = np.zeros_like(P)
    for k in range(4):
        A = mats[sm.I[idx, k]]
        out += sm.W[idx, k, None] * (np.einsum("nij,nj->ni", A[:, :, :3], P) + A[:, :, 3])
    st = sm.static[idx]
    if st.any():
        out[st] = P[st]
    return out


class _Surface:
    """A posed patch of the character's surface for inside tests: a BVH, and the normals that keep the test
    right where the nearest point is an edge or a corner (angle-weighted pseudo-normals, after Baerentzen and
    Aanaes): with face normals alone, a point in the air near a thin part (a key ring, a pocket flap) can read
    as deep inside."""


def _surface_tree(sm, Q, lo, hi):
    """The character's surface (Q: posed positions of sm.ov) within the box lo..hi, or None."""
    if not len(sm.otri):
        return None
    inside = np.all((Q >= lo) & (Q <= hi), axis=1)
    sel = inside[sm.otri].any(axis=1)
    if not sel.any():
        return None
    used, loc = np.unique(sm.otri[sel], return_inverse=True)
    tri = loc.reshape(-1, 3)
    V = Q[used]
    srf = _Surface()
    srf.bvh = BVHTree.FromPolygons(V.tolist(), tri.tolist(), all_triangles=True)
    A, B, C = V[tri[:, 0]], V[tri[:, 1]], V[tri[:, 2]]
    fn = np.cross(B - A, C - A)
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
    vn = np.zeros_like(V)
    for k in range(3):
        e1 = V[tri[:, (k + 1) % 3]] - V[tri[:, k]]
        e2 = V[tri[:, (k + 2) % 3]] - V[tri[:, k]]
        c = np.einsum("ij,ij->i", e1, e2) / np.maximum(np.linalg.norm(e1, axis=1) * np.linalg.norm(e2, axis=1), 1e-20)
        np.add.at(vn, tri[:, k], fn * np.arccos(np.clip(c, -1.0, 1.0))[:, None])
    # edge k of a triangle is the one opposite its corner k; its normal is the sum of its faces' normals
    edges = np.stack([np.sort(tri[:, [1, 2]], axis=1), np.sort(tri[:, [2, 0]], axis=1),
                      np.sort(tri[:, [0, 1]], axis=1)], axis=1).reshape(-1, 2)
    uniq, eid = np.unique(edges, axis=0, return_inverse=True)
    eid = np.asarray(eid).reshape(-1)
    en = np.zeros((len(uniq), 3))
    np.add.at(en, eid, np.repeat(fn, 3, axis=0))
    srf.V, srf.tri, srf.fn, srf.vn, srf.en = V, tri, fn, vn, en[eid].reshape(-1, 3, 3)
    return srf


def _depths(srf, pts, reach, ground, pad=0.0, parity=False):
    """How deep (units, >= 0) each point is inside the surface (distance to the nearest surface point, for
    points on its inner side by that point's pseudo-normal, confirmed by a ray) or below the ground.
    pad: the room to keep, measured from the surface itself: an inside point is that much deeper, and a point
    outside closer than pad is pad minus its distance deep. parity: an inside point is confirmed as head_check
    takes it (an odd number of surface crossings along most of HEAD_CHECK_RAYS, which all lead up, so a
    surface open below, the head cut off at the neck, reads right) instead of by the one ray away from the
    nearest point, which can miss the far side of a wide part such as a big head."""
    n = len(pts)
    out = np.zeros(n)
    if srf is not None and n:
        locs = np.zeros((n, 3))
        fis = np.full(n, -1, dtype=np.int64)
        find = srf.bvh.find_nearest
        for i, x in enumerate(pts):
            loc, _, fi, _ = find(Vector(x), reach)
            if loc is not None:
                locs[i] = loc
                fis[i] = fi
        ok = fis >= 0
        if ok.any():
            f, L, P = fis[ok], locs[ok], pts[ok]
            tri = srf.tri[f]
            A = srf.V[tri[:, 0]]
            v0, v1, v2 = srf.V[tri[:, 1]] - A, srf.V[tri[:, 2]] - A, L - A
            d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
            d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
            den = np.maximum(d00 * d11 - d01 * d01, 1e-30)
            bv = (d11 * d20 - d01 * d21) / den
            bw = (d00 * d21 - d01 * d20) / den
            zero = np.stack([1.0 - bv - bw, bv, bw], axis=1) < 1e-4
            nz = zero.sum(axis=1)
            N = srf.fn[f].copy()
            on_edge = nz == 1
            if on_edge.any():
                N[on_edge] = srf.en[f[on_edge], np.argmax(zero[on_edge], axis=1)]
            at_corner = nz >= 2
            if at_corner.any():
                N[at_corner] = srf.vn[tri[at_corner, np.argmax(~zero[at_corner], axis=1)]]
            D = P - L
            dist = np.linalg.norm(D, axis=1)
            cand = np.nonzero(((D * N).sum(axis=1) < 0.0) & (dist > 1e-9))[0]
            # confirm each: from a point inside, the way away from the nearest surface leads out through the
            # surface's back (a thin strap's rim can fool the normals, never this)
            ray = srf.bvh.ray_cast
            res = np.zeros(len(f))
            inside = np.zeros(len(f), dtype=bool)
            for c in cand:
                if parity:
                    votes = 0
                    for d in _HEAD_RAY_DIRS:
                        o, k = Vector(P[c]), 0
                        while k < 40:
                            hit = ray(o, d)[0]
                            if hit is None:
                                break
                            k += 1
                            o = hit + d * 1e-5
                        votes += k % 2
                    inside[c] = votes >= 4
                else:
                    dvec = Vector(D[c] / dist[c])
                    hit, hn, _, _ = ray(Vector(P[c]), dvec, 2.0 * reach)
                    inside[c] = hit is not None and hn.dot(dvec) > 0.0
            res[inside] = dist[inside] + pad
            if pad > 0.0:
                res[~inside] = np.maximum(0.0, pad - dist[~inside])
            out[ok] = res
    below = pts[:, 2] < ground
    if below.any():
        out[below] = np.maximum(out[below], ground - pts[below, 2])
    return out


def _swing_basis(r):
    """Two unit axes square to r (and to each other): the arm's swing directions about the shoulder."""
    r = r.normalized()
    u = min((Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))), key=lambda a: abs(a.dot(r)))
    e1 = r.cross(u).normalized()
    return e1, r.cross(e1).normalized()


def _turned(P0, piv, om):
    if om.length < 1e-9:
        return P0 + piv
    return P0 @ np.array(Matrix.Rotation(om.length, 3, om.normalized())).T + piv


def _clear_frame(tree, pts0, pivot, ground, tol, reach, max_ang, scale, warm=None, stride=4):
    """The least turn of the arm about the shoulder (pivot) that leaves none of the test points pts0 inside
    the surface or below the ground (a rotation vector in armature space, at most max_ang), found in the
    arm's two swing directions, starting from warm (the previous moment's answer); and the deepest sinking
    of the points before and after it."""
    piv = np.array(pivot)
    P0 = pts0 - piv
    sub = P0[::stride]
    before = float(_depths(tree, P0 + piv, reach, ground).max(initial=0.0))
    if before <= tol and (warm is None or warm.length < 1e-6):
        return Vector(), before, before
    e1, e2 = _swing_basis(Vector(P0.mean(axis=0)))
    prev = warm if warm is not None else Vector()

    def make_cost(pts):
        def cost(x):
            om = e1 * x[0] + e2 * x[1]
            d = _depths(tree, _turned(pts, piv, om), reach, ground)
            pen = float(np.sum(np.maximum(0.0, d - tol) ** 2)) / (len(d) * scale * scale)
            a = om.length
            # least turn, no skin inside, and close to the moment before (so the arm does not jump between
            # two ways round an obstacle)
            return ((a / max_ang) ** 2 + 0.5 * ((om - prev).length / max_ang) ** 2 + 400.0 * pen
                    + (((a - max_ang) / 0.01) ** 2 if a > max_ang else 0.0))
        return cost

    starts = [[0.0, 0.0]]
    if warm is not None and warm.length > 1e-6:
        starts.insert(0, [warm.dot(e1), warm.dot(e2)])
    cost = make_cost(sub)
    best = None
    for x0 in starts:
        x, v = _nelder_mead(cost, x0, [math.radians(5.0), math.radians(5.0)], iters=60, tol=1e-10)
        if best is None or v < best[1]:
            best = (x, v)
    x = best[0]
    om = e1 * x[0] + e2 * x[1]
    after = float(_depths(tree, _turned(P0, piv, om), reach, ground).max(initial=0.0))
    if after > 2.0 * tol:   # a finger the thinned-out points missed: refine with every point
        x, _ = _nelder_mead(make_cost(P0), list(x), [math.radians(2.0), math.radians(2.0)], iters=40, tol=1e-10)
        om = e1 * x[0] + e2 * x[1]
    if om.length > max_ang:
        om = om.normalized() * max_ang
    after = float(_depths(tree, _turned(P0, piv, om), reach, ground).max(initial=0.0))
    return om, before, after



def _cyc_dist(a, b, period):
    x = a - b
    if period:
        x = (x + 0.5 * period) % period - 0.5 * period
    return abs(x)


def _ease_sizes(fs, need, win, period):
    """Per frame, the largest need within win frames, then a raised cosine of the same width over those: a
    smooth size that eases in and out and is never below any frame's own need."""
    n = len(fs)
    near = [[j for j in range(n) if _cyc_dist(fs[i], fs[j], period) <= win] for i in range(n)]
    M = [max(need[j] for j in near[i]) for i in range(n)]
    out = []
    for i in range(n):
        acc = wsum = 0.0
        for j in near[i]:
            k = 0.5 + 0.5 * math.cos(math.pi * _cyc_dist(fs[i], fs[j], period) / win)
            acc += k * M[j]
            wsum += k
        out.append(acc / wsum if wsum > 0 else 0.0)
    return out



def _least_along(srf, P0, piv, u, ground, tol, reach, max_ang, guess, stride=4, dk=None):
    """The least turn (radians, at most max_ang) about the unit axis u through piv that leaves none of the
    test points P0 (relative to piv) inside the surface or below the ground, and the deepest sinking left.
    Where no turn up to max_ang clears them, the turn that leaves the least sinking. dk: _depths options."""
    sub = P0[::stride]
    dk = dk or {}

    def deep(a, pts):
        return float(_depths(srf, _turned(pts, piv, u * a), reach, ground, **dk).max(initial=0.0))

    best = (deep(0.0, sub), 0.0)
    lo, hi = 0.0, None
    a = _clamp(guess, math.radians(1.0), max_ang)
    while hi is None:
        d = deep(a, sub)
        if d < best[0]:
            best = (d, a)
        if d <= tol:
            hi = a
        elif a >= max_ang:
            break
        else:
            lo, a = a, min(max_ang, a + math.radians(3.0))
    if hi is None:
        return best[1], deep(best[1], P0)
    for _ in range(5):
        mid = 0.5 * (lo + hi)
        if deep(mid, sub) <= tol:
            hi = mid
        else:
            lo = mid
    d = deep(hi, P0)
    while d > tol and hi < max_ang:   # a point the thinned-out set missed
        hi = min(max_ang, hi + math.radians(1.0))
        d = deep(hi, P0)
    return hi, d




def _clear_measure(arm, rig, action, ts, sides=SIDES, margin_ang=0.0, kind="body"):
    """Per side and moment: (posed test points, shoulder pivot, BVH of the character's surface round them, the
    side's outward direction along the shoulder line or None). The surface is taken far enough round the
    points to cover them after a turn of the arm of up to margin_ang radians. kind "head": the whole arm
    against the head, face, hair and hat (_head_model); kind "shoulder": the shoulder cap against them, the
    pivot the collarbone's head."""
    sm = _head_model(arm, rig) if kind in ("head", "shoulder") else _skin_model(arm, rig)
    reach = CLEAR_REACH_M / rig.m_per_unit
    pbs = arm.pose.bones
    rows = {s: [] for s in sides}
    with _Sampler(arm, action) as S:
        for t in ts:
            S.at(t)
            mats = _skin_mats(arm, sm)
            Q = _skin_pos(sm, mats, sm.ov) if len(sm.ov) else np.zeros((0, 3))
            heads = {s: pbs[f"{s}_Upperarm"].head.copy() for s in SIDES if f"{s}_Upperarm" in pbs}
            lat = (heads["L"] - heads["R"]).normalized() if len(heads) == 2 else None
            for s in sides:
                pts = _skin_pos(sm, mats, sm.test_sh[s] if kind == "shoulder" else sm.test[s])
                piv = pbs[f"{s}_Clavicle"].head.copy() if kind == "shoulder" else heads[s]
                m = reach + float(np.linalg.norm(pts - np.array(piv), axis=1).max()) * margin_ang
                if kind in ("head", "shoulder"):   # all of the head: the inside test crosses all of it
                    tree = _surface_tree(sm, Q, np.full(3, -np.inf), np.full(3, np.inf))
                else:
                    tree = _surface_tree(sm, Q, pts.min(axis=0) - m, pts.max(axis=0) + m)
                out = None if lat is None else (lat if s == "L" else -lat)
                rows[s].append((pts, piv, tree, out))
    return rows


# The ways a hand can be moved off the body by turning the arm at the shoulder: out to its own side (the first
# choice: an arm held a little out from the body, resting on the bag or the hip, looks natural), out and
# forward, out and back, forward, back, up. Each is (out, forward, up) weights and a small cost for leaving the
# first choice.
CLEAR_WAYS = (((1, 0, 0), 0.0), ((1, 1, 0), 0.01), ((1, -1, 0), 0.01), ((0, 1, 0), 0.03), ((0, -1, 0), 0.03),
              ((0, 0, 1), 0.04))
CLEAR_WAY_NAMES = ("out", "out+fwd", "out+back", "fwd", "back", "up")
# The ways the collarbone moves the shoulder away from the head: down first, down and back, down and forward,
# back, forward.
SHOULDER_WAYS = (((0, 0, -1), 0.0), ((0, -1, -1), 0.01), ((0, 1, -1), 0.01), ((0, -1, 0), 0.03), ((0, 1, 0), 0.03))
SHOULDER_WAY_NAMES = ("down", "down+back", "down+fwd", "back", "fwd")


def clear_body(arm, action, rig=None, cyclic=False, sides=SIDES, verbose=False, kind="body", skip=None):
    """Keep each hand outside the rest of the character (body, clothes, bags, pocketed props, hair, a raised
    knee) and above the ground, by turning the arm about the shoulder by the least that clears it (at most
    CLEAR_MAX_DEG), eased in and out over CLEAR_EASE_S: the arm then rests against the bag or the hip instead
    of passing into it.

    How: at every whole frame (the frames the exporter writes) it measures how deep the hand's skin is inside
    the rest of the character. Where it sinks, it finds the least turn that clears it along each of the
    CLEAR_WAYS (out to the side first), picks one way per frame for the whole clip at once (fewest changes of
    way, least turning, out to the side where that works), blends the picks into one smooth way to turn, finds
    the least turn that way at every frame and eases its size in and out so no frame gets less than it needs.
    Where nothing up to CLEAR_MAX_DEG clears the hand, it takes the turn that leaves the least sinking. Writes
    the upper arms' rotation keys at the action's key times and at every whole frame. Returns {side: (largest
    turn in degrees, deepest sinking before in cm, deepest after in cm)} for the sides it changed, or {} when
    nothing needed clearing.

    kind "head": keeps each whole arm (from a third of the way down the upper arm) HEAD_PAD_M clear of the
    head, face, hair and hat instead, turning up to HEAD_MAX_DEG (a raised, waving or cheering arm passes
    beside the face instead of through it). kind "shoulder": keeps the top of each upper arm (the shoulder
    cap, which a turn of the upper arm can't move: it sits on the pivot) HEAD_PAD_M clear of them by turning
    the collarbone (the shoulder drops, or draws back or forward), up to SHOULDER_MAX_DEG; apply runs it before
    the "head" kind. skip: {side: set of whole frames (numbers)} left alone, such as frames where a hand is
    planted on something."""
    rig = rig or analyze(arm, verbose=False)
    sides = [s for s in sides if f"{s}_Upperarm" in arm.pose.bones]
    if kind == "shoulder":
        hm = _head_model(arm, rig)
        sides = [s for s in sides if f"{s}_Clavicle" in arm.pose.bones and len(hm.test_sh.get(s, ()))]
    times = _key_times(action)
    if len(times) < 2 or not sides:
        return {}
    cb = _ensure_channelbag(arm, action)
    if any(_read_quats(cb, f"{s}_Upperarm", times[:1]) is None for s in sides):
        return {}
    lever = {s: (f"{s}_Clavicle" if kind == "shoulder" else f"{s}_Upperarm") for s in sides}
    ways = SHOULDER_WAYS if kind == "shoulder" else CLEAR_WAYS
    way_names = SHOULDER_WAY_NAMES if kind == "shoulder" else CLEAR_WAY_NAMES
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    F = [float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)]
    if len(F) < 2:
        return {}
    T = sorted(set(times) | set(F))
    n = len(F)
    period = (F[-1] - F[0]) if cyclic else 0.0
    win = max(CLEAR_EASE_S * fps, 1.0)
    headish = kind in ("head", "shoulder")
    tol = (0.001 if headish else CLEAR_TOL_M) / rig.m_per_unit
    reach = (CLEAR_REACH_M + (HEAD_PAD_M if headish else 0.0)) / rig.m_per_unit
    dk = dict(pad=HEAD_PAD_M / rig.m_per_unit, parity=True) if headish else {}
    max_ang = math.radians(SHOULDER_MAX_DEG if kind == "shoulder" else HEAD_MAX_DEG if kind == "head"
                           else CLEAR_MAX_DEG)
    rows = _clear_measure(arm, rig, action, F, sides, margin_ang=max_ang, kind=kind)
    up = Vector((0.0, 0.0, 1.0))
    nw = len(ways)
    result = {}
    for s in sides:
        # the ground: the head pass may not push an arm any deeper into it than the clip already has it
        grounds = [rig.ground_z if kind == "body" else min(rig.ground_z, float(row[0][:, 2].min()) - tol)
                   for row in rows[s]]
        before = [float(_depths(row[2], row[0], reach, grounds[i], **dk).max(initial=0.0))
                  for i, row in enumerate(rows[s])]
        frozen = set((skip or {}).get(s, ()))
        sink = [i for i, d in enumerate(before) if d > tol and F[i] not in frozen]
        if not sink or rows[s][0][3] is None:
            continue
        R, E = [], []          # per frame: shoulder-to-hand vector, and the hand's way off the body for each way
        for pts, pivot, srf, out in rows[s]:
            fwd = (out if s == "L" else -out).cross(up).normalized()
            R.append(Vector(pts.mean(axis=0)) - pivot)
            E.append([(out * a + fwd * b + up * c).normalized() for (a, b, c), _ in ways])

        def axis(i, e):
            u = R[i].cross(e)
            return u.normalized() if u.length > 0.3 * R[i].length else None

        # 1. the least turn along each way at every frame where the hand sinks
        cost = [[ways[k][1] for k in range(nw)] for _ in range(n)]
        need_w = {}
        for i in sink:
            pts, pivot, srf, _ = rows[s][i]
            piv = np.array(pivot)
            for k in range(nw):
                u = axis(i, E[i][k])
                if u is None:
                    cost[i][k] = math.inf
                    continue
                g = need_w.get((i - 1, k), (math.radians(3.0), 0))[0]
                a, left = _least_along(srf, pts - piv, piv, u, grounds[i], tol, reach, max_ang, g, dk=dk)
                need_w[(i, k)] = (a, left)
                cost[i][k] += (a / max_ang) ** 2 + 4.0 * (left * rig.m_per_unit / 0.01) ** 2
        # 2. one way per frame for the whole clip (Viterbi: per-frame cost plus a cost for changing way)
        def change(k, j):
            return 0.5 * (1.0 - E[0][k].dot(E[0][j]))
        acc = [cost[0][:]]
        back = []
        for i in range(1, n):
            row, bk = [], []
            for k in range(nw):
                j = min(range(nw), key=lambda j: acc[-1][j] + change(j, k))
                row.append(acc[-1][j] + change(j, k) + cost[i][k])
                bk.append(j)
            acc.append(row)
            back.append(bk)
        k = min(range(nw), key=lambda j: acc[-1][j])
        pick = [k]
        for bk in reversed(back):
            k = bk[k]
            pick.append(k)
        pick.reverse()
        # 3. blend the picked ways into one smooth way, 4. the least turn that way, eased in and out
        dwin = 2.0 * win
        axes, need = [None] * n, [0.0] * n
        for i in range(n):
            acc_e = Vector()
            for j in range(n):
                d = _cyc_dist(F[i], F[j], period)
                if d <= dwin:
                    acc_e += E[j][pick[j]] * (0.5 + 0.5 * math.cos(math.pi * d / dwin))
            axes[i] = axis(i, acc_e.normalized()) if acc_e.length > 1e-9 else None
            if axes[i] is None:
                axes[i] = axis(i, E[i][pick[i]])
        for i in sink:
            if axes[i] is None:
                continue
            pts, pivot, srf, _ = rows[s][i]
            piv = np.array(pivot)
            g = need_w.get((i, pick[i]), (math.radians(3.0), 0))[0]
            need[i], _ = _least_along(srf, pts - piv, piv, axes[i], grounds[i], tol, reach, max_ang, g, dk=dk)
        if max(need) < math.radians(0.2):
            continue
        size = _ease_sizes(F, need, win, period)
        wf = [axes[i] * min(size[i], max_ang) if axes[i] is not None and size[i] > 1e-6 and F[i] not in frozen
              else Vector() for i in range(n)]
        after = 0.0
        for i, (pts, pivot, srf, _) in enumerate(rows[s]):
            if before[i] > tol or wf[i].length > 1e-7:
                piv = np.array(pivot)
                after = max(after, float(_depths(srf, _turned(pts - piv, piv, wf[i]), reach,
                                                 grounds[i], **dk).max(initial=0.0)))
        # key times between whole frames take the turn of the frames either side
        full = []
        for t in T:
            j = _clamp(int(math.floor(t - F[0])), 0, n - 2)
            full.append(wf[j].lerp(wf[j + 1], _clamp(t - F[j], 0.0, 1.0)))
        name = lever[s]
        old = _read_quats(cb, name, T)
        if old is None:   # a bone the clip never moves: it stays at its pose
            old = [arm.pose.bones[name].rotation_quaternion.copy() for _ in T]
        new = list(old)
        with _Sampler(arm, action) as S:
            for m, t in enumerate(T):
                w = full[m]
                if w.length < 1e-7:
                    continue
                S.at(t)
                pb = arm.pose.bones[name]
                head = pb.head.copy()
                Mn = (Matrix.Translation(head) @ Matrix.Rotation(w.length, 4, w.normalized())
                      @ Matrix.Translation(-head) @ pb.matrix)
                new[m] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL").to_quaternion()
        _write_quat_keys(cb, name, T, new)
        cm = rig.m_per_unit * 100
        used = collections.Counter(pick[i] for i in sink)
        result[s] = (math.degrees(max(w.length for w in wf)), max(before) * cm, after * cm,
                     {way_names[k]: c for k, c in used.items()})
    if verbose and result:
        print("HANDS clear_body", action.name, result)
    return result


def body_sinking(arm, action, rig=None, sides=SIDES, step=None):
    """{side: deepest sinking of the hand and outer forearm into the rest of the character or the ground, cm},
    measured at whole frames (every `step` frames; by default at most CLEAR_SAMPLES moments)."""
    rig = rig or analyze(arm, verbose=False)
    f0, f1 = action.frame_range
    n = int(math.floor(f1 - f0)) + 1
    st = step or max(1, math.ceil(n / CLEAR_SAMPLES))
    ts = [f0 + i for i in range(0, n, st)]
    rows = _clear_measure(arm, rig, action, ts, sides)
    reach = CLEAR_REACH_M / rig.m_per_unit
    out = {}
    for s in sides:
        worst = 0.0
        for row in rows[s]:
            worst = max(worst, float(_depths(row[2], row[0], reach, rig.ground_z).max(initial=0.0)))
        out[s] = worst * rig.m_per_unit * 100
    return out

HEAD_CHECK_RAYS = ((0, 0, 1), (1, 0, 0.3), (-1, 0, 0.3), (0, 1, 0.3), (0, -1, 0.3), (0.5, 0.5, 1))
HEAD_CHECK_NEAR_M = 0.08   # metres: arm skin further than this from the head surface is not tested
_HEAD_RAY_DIRS = [Vector(d).normalized() for d in HEAD_CHECK_RAYS]


def _head_check_model(arm, rig):
    """The head surface and the arm vertices of head_check (dominant bone of each skin vertex). Cached."""
    if "head_check" in rig.cache:
        return rig.cache["head_check"]
    sm = _skin_model(arm, rig)
    dom = [sm.names[sm.I[i, int(np.argmax(sm.W[i]))]] if sm.W[i].max() > 0 else "" for i in range(len(sm.P))]
    headv = np.array([n.startswith("Neck") or n in ("Head", "FacialBone") or n.endswith("Eye") for n in dom])
    tri = sm.T[headv[sm.T].all(axis=1)] if len(sm.T) else sm.T
    hv, inv = np.unique(tri, return_inverse=True)
    parts = ("Forearm", "Hand", "Thumb", "Index", "Mid", "Ring", "Pinky", "Upperarm")
    armv = {s: np.array([i for i, n in enumerate(dom) if n.startswith(s + "_") and any(k in n for k in parts)],
                        dtype=np.int64) for s in SIDES}
    res = (hv, np.asarray(inv).reshape(-1, 3), armv, dom)
    rig.cache["head_check"] = res
    return res


def head_check(arm, action, rig=None, step=1):
    """Arm skin inside the head at whole frames of `action` (every `step`): {side: (vertices inside at the
    worst frame, that frame, deepest in cm, frames with any inside)}, for the sides with any."""
    rig = rig or analyze(arm, verbose=False)
    sm = _skin_model(arm, rig)
    hv, htri, armv, dom = _head_check_model(arm, rig)
    if not len(htri):
        return {}
    f0, f1 = action.frame_range
    frames = [float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1, max(1, int(step)))]
    near = HEAD_CHECK_NEAR_M / rig.m_per_unit
    far = 0.5 / rig.m_per_unit
    dirs = [Vector(d).normalized() for d in HEAD_CHECK_RAYS]
    out = {}

    def crossings(bvh, p, d):
        n, o = 0, p.copy()
        for _ in range(40):
            hit = bvh.ray_cast(o, d, far)
            if hit[0] is None:
                break
            n += 1
            o = hit[0] + d * (1e-5 / rig.m_per_unit)
        return n

    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            H = _skin_pos(sm, mats, hv)
            lo, hi = H.min(axis=0) - near, H.max(axis=0) + near
            bvh = None
            for s in SIDES:
                idx = armv[s]
                if not len(idx):
                    continue
                A = _skin_pos(sm, mats, idx)
                box = np.all((A > lo) & (A < hi), axis=1)
                if not box.any():
                    continue
                if bvh is None:
                    bvh = BVHTree.FromPolygons(H.tolist(), htri.tolist(), all_triangles=True)
                cnt, deep = 0, 0.0
                for p in A[box]:
                    pv = Vector(p)
                    hit = bvh.find_nearest(pv, near)
                    if hit[0] is None:
                        continue
                    if sum(crossings(bvh, pv, d) % 2 for d in dirs) >= 4:
                        cnt += 1
                        deep = max(deep, hit[3])
                if cnt:
                    c0, f_w, d0, nf = out.get(s, (0, f, 0.0, 0))
                    if cnt > c0:
                        c0, f_w = cnt, f
                    out[s] = (c0, f_w, max(d0, deep * rig.m_per_unit * 100), nf + 1)
    return out


# ============================================================================================ pose clips, sockets
def pose_action(arm, rig, pose_both, name):
    """A short finger-only action holding one pose per hand ({side: pose})."""
    act = bpy.data.actions.get(name)
    if act is not None:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    cb = _ensure_channelbag(arm, act)
    times = [0.0, 1.0]
    for s in SIDES:
        qs = pose_to_quats(rig, s, pose_both[s])
        for b, q in qs.items():
            _write_quat_keys(cb, b, times, [q, q])
    return act


def add_pose_actions(arm, rig=None):
    """hand_relaxed, hand_open, hand_soft_fist, hand_grip, hand_flat_press, hand_pinch, hand_point, hand_cup."""
    rig = rig or analyze(arm, verbose=False)
    out = []
    for nm in POSE_NAMES:
        out.append(pose_action(arm, rig, {s: poses(rig, s)[nm] for s in SIDES}, f"hand_{nm}"))
    return out


def stress_actions(arm, rig):
    out = {}
    for nm, both in stress_poses(rig).items():
        out[nm] = pose_action(arm, rig, both, f"stress_{nm}")
    # wrist twist and bend, fingers relaxed
    for nm, (axis_kind, deg) in dict(twist_in=("along", 70.0), twist_out=("along", -70.0),
                                     bend_up=("radial", 60.0), bend_down=("radial", -60.0)).items():
        act = pose_action(arm, rig, {s: poses(rig, s)["relaxed"] for s in SIDES}, f"stress_{nm}")
        cb = _channelbag(act)
        hq = {}
        for s in SIDES:
            h = rig.hands[s]
            ax = h.along if axis_kind == "along" else h.radial
            B = h.B.to_3x3()
            q = (B.transposed() @ _rot(ax, deg) @ B).to_quaternion()
            _write_quat_keys(cb, h.bone, [0.0, 1.0], [q, q])
            hq[s] = [q, q]
        if any([_twist_ready(arm, rig, s) for s in SIDES]):
            _bake_wrist_twist(arm, rig, act, [0.0, 1.0], hq)
        out[nm] = act
    return out


def add_sockets(arm, rig=None):
    """L/R_PalmSocket and L/R_PinchSocket: non-deforming, unweighted bones parented to the hand bones."""
    rig = rig or analyze(arm, verbose=False)
    for s in SIDES:
        poses(rig, s)
    view_layer = bpy.context.view_layer
    keep_active = view_layer.objects.active
    keep_mode = arm.mode
    hidden = arm.hide_get()
    arm.hide_set(False)
    view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    made = []
    for s in SIDES:
        h = rig.hands[s]
        parent = eb[h.bone]
        size = h.hand_len * 0.35
        # palm socket
        y = h.along
        z = h.normal
        x = y.cross(z).normalized()
        z = x.cross(y).normalized()
        _make_bone(eb, f"{s}_PalmSocket", parent, h.palm_centre, y, z, size)
        # pinch socket
        centre, stick, _ = rig.cache[f"pinch_{s}"]
        y2 = stick.normalized()
        z2 = (h.normal - y2 * h.normal.dot(y2)).normalized()
        _make_bone(eb, f"{s}_PinchSocket", parent, centre, y2, z2, size * 0.6)
        made += [f"{s}_PalmSocket", f"{s}_PinchSocket"]
    bpy.ops.object.mode_set(mode="OBJECT")
    for n in made:
        b = arm.data.bones[n]
        b.use_deform = False
        pb = arm.pose.bones[n]
        pb.rotation_mode = "QUATERNION"
    view_layer.objects.active = keep_active
    arm.hide_set(hidden)
    if keep_mode != "OBJECT" and keep_active == arm:
        bpy.ops.object.mode_set(mode=keep_mode)
    return made


def _make_bone(eb, name, parent, head, y, z, length):
    b = eb.get(name) or eb.new(name)
    b.head = head
    b.tail = head + y * length
    b.align_roll(z)
    b.parent = parent
    b.use_connect = False
    b.use_deform = False


# ============================================================================================ skin weights
def _deform_mats(arm, rig, side, pose):
    """Armature-space deformation matrices of one hand's finger bones for a pose (the hand bone and
    everything above it at rest), as the Armature modifier applies them."""
    qs = pose_to_quats(rig, side, pose)
    bones = arm.data.bones
    D = {}

    def get(name):
        if name not in D:
            b = bones[name]
            par = get(b.parent.name) if (b.parent is not None and b.parent.name in qs) else Matrix.Identity(4)
            ml = b.matrix_local
            D[name] = par @ ml @ qs[name].to_matrix().to_4x4() @ ml.inverted()
        return D[name]

    for n in qs:
        get(n)
    return D


TWIN_TOL = 1e-6          # share of the character's height within which two skin vertices are the same point
TWIN_WEIGHT_TOL = 1e-4   # the most two such twins' bone weights may differ


def _twin_groups(o, inv, tol):
    """Groups (lists of vertex indices, two or more) of one mesh's vertices that sit on the same point in the
    rest pose: glTF splits a vertex wherever its texture coordinates or normals differ, and the copies must
    move as one or the skin tears open between them."""
    me = o.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    m = np.array(inv @ o.matrix_world)
    P = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    groups = []
    kd = KDTree(n)
    for i in range(n):
        kd.insert(Vector(P[i]), i)
    kd.balance()
    seen = np.zeros(n, dtype=bool)
    for i in range(n):
        if seen[i]:
            continue
        near = [j for _, j, _ in kd.find_range(Vector(P[i]), tol)]
        if len(near) > 1:
            near = sorted(set(near))
            for j in near:
                seen[j] = True
            groups.append(near)
        seen[i] = True
    return groups


def _vertex_weights(o, vi, deform):
    idx_name = {g.index: g.name for g in o.vertex_groups}
    return {idx_name[g.group]: g.weight for g in o.data.vertices[vi].groups
            if idx_name.get(g.group) in deform and g.weight > 0.0}


def _set_vertex_weights(o, vi, ws, deform):
    groups = {g.name: g for g in o.vertex_groups}
    have = _vertex_weights(o, vi, deform)
    for n in have:
        if n not in ws or ws[n] <= 1e-6:
            groups[n].remove([vi])
    for n, w in ws.items():
        if w > 1e-6:
            if n not in groups:
                groups[n] = o.vertex_groups.new(name=n)
            groups[n].add([vi], w, "REPLACE")


def _weld_twin_weights(arm, meshes, height_units):
    """Give every group of twin vertices (same rest point) one set of weights, their mean. Returns how many
    groups had differed."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    fixed = 0
    for o in meshes:
        for grp in _twin_groups(o, inv, TWIN_TOL * height_units):
            ws = [_vertex_weights(o, vi, deform) for vi in grp]
            names = set().union(*ws)
            if all(abs(w.get(n, 0.0) - ws[0].get(n, 0.0)) <= TWIN_WEIGHT_TOL for w in ws[1:] for n in names):
                continue
            tot = [sum(w.values()) or 1.0 for w in ws]
            mean = {n: sum(w.get(n, 0.0) / t for w, t in zip(ws, tot)) / len(ws) for n in names}
            for vi in grp:
                _set_vertex_weights(o, vi, mean, deform)
            fixed += 1
    return fixed


def check_twin_weights(arm, meshes=None, height_units=None):
    """Raise if any two skin vertices on the same rest point carry different bone weights (more than
    TWIN_WEIGHT_TOL): the skin would split open between them as soon as the bones move."""
    meshes = meshes or _skinned_meshes(arm)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    if height_units is None:
        zs = [(inv @ o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
        height_units = (max(zs) - min(zs)) if zs else 1.0
    bad = []
    for o in meshes:
        for grp in _twin_groups(o, inv, TWIN_TOL * height_units):
            ws = [_vertex_weights(o, vi, deform) for vi in grp]
            tot = [sum(w.values()) or 1.0 for w in ws]
            names = set().union(*ws)
            diff = max((abs(w.get(n, 0.0) / t - ws[0].get(n, 0.0) / tot[0]) for w, t in zip(ws[1:], tot[1:])
                        for n in names), default=0.0)
            if diff > TWIN_WEIGHT_TOL:
                bad.append((o.name, grp, diff))
    if bad:
        worst = max(bad, key=lambda b: b[2])
        raise RuntimeError(f"{len(bad)} groups of coincident skin vertices carry different weights (worst: "
                           f"{worst[0]} vertices {worst[1]}, {worst[2]:.3f}); the skin would tear between them")
    return 0


# Digits whose joint creases _relax_hand_weights re-blends, and whether it re-blends the web between thumb and
# index too. Not the thumb or the web: tried on 2026-10-31, re-blending them moved the thumb's base skin enough to
# throw off the thumb's contact solves (the resting thumb stood off the index, the cupped one sank into the palm).
RELAX_DIGITS = FINGERS
RELAX_WEB = False
RELAX_SWEEPS = 6          # passes of the weight relaxation over each finger and each thumb web
RELAX_STEPS = (0.05, 0.15)  # share of a point's hand-and-digit weight moved between two neighbouring bones per try
RELAX_KEEP = 0.05         # cost of moving a point's weights away from where they started (per unit squared)
STRETCH_BAD = (0.45, 1.6)  # an edge squashed below / stretched above this share of its rest length is bad
STRETCH_HEAVY = 4.0       # extra cost on the part of an edge's stretch or squash beyond STRETCH_BAD


def _relax_hand_weights(arm, rig, meshes, Ds):
    """Softer finger creases (RELAX_DIGITS) and, with RELAX_WEB, thumb web: the blend between a digit's
    neighbouring bones re-shared, point by point, so the skin edges stretch and squash as little as they can over the test poses Ds (bone name ->
    armature-space 4x4 deformation, as numpy arrays). The fingers here are low-poly (about one ring of skin
    per finger segment), so a joint's blend can't be spread over more rings; instead each point's share
    between the hand and the finger's three bones (and, in the web between thumb and index, between the
    hand, the thumb's first two bones and the index's first bone) moves in small steps, kept only when the
    edges around it stretch or squash less (cost: log of each edge's length change squared, heavier beyond
    STRETCH_BAD), each digit on its own bones only. Twins (same rest point) move as one. A digit's or web's
    change is kept only if its skin then has no more badly stretched or squashed edges (STRETCH_BAD) and its
    worst edge is no worse. Returns notes."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    K = len(Ds)
    lo, hi = math.log(STRETCH_BAD[0]), math.log(STRETCH_BAD[1])
    notes = []
    for o in meshes:
        me = o.data
        n = len(me.vertices)
        if n == 0:
            continue
        M = np.array(inv @ o.matrix_world)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        P = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        ev = np.empty(len(me.edges) * 2, dtype=np.int64)
        me.edges.foreach_get("vertices", ev)
        E = ev.reshape(-1, 2)
        idx_name = {g.index: g.name for g in o.vertex_groups}
        groups = {g.name: g for g in o.vertex_groups}
        Wall = [{idx_name[g.group]: g.weight for g in v.groups if idx_name.get(g.group) in deform and g.weight > 1e-6}
                for v in me.vertices]
        rep = np.arange(n)
        for grp in _twin_groups(o, inv, TWIN_TOL * rig.height_units):
            rep[grp] = grp[0]
        nbr = {}
        for a, b in rep[E].tolist():
            if a != b:
                nbr.setdefault(a, set()).add(b)
                nbr.setdefault(b, set()).add(a)
        members = {}
        for i in range(n):
            members.setdefault(int(rep[i]), []).append(i)
        tcache = {}

        def tf(r, b):
            """Point r's rest position moved by bone b in each test pose, (K, 3)."""
            key = (r, b)
            if key not in tcache:
                p = P[r]
                tcache[key] = np.array([D[b][:3, :3] @ p + D[b][:3, 3] if b in D else p for D in Ds])
            return tcache[key]

        def posed(r, ws):
            tot = sum(ws.values())
            if tot <= 0.0:
                return np.repeat(P[r][None, :], K, axis=0)
            acc = np.zeros((K, 3))
            for b, w in ws.items():
                acc += w * tf(r, b)
            return acc / tot

        X = {}

        def xget(r):
            if r not in X:
                X[r] = posed(r, Wall[r])
            return X[r]

        def edge_cost(Xr, r, us):
            """Cost of point r at posed positions Xr (C, K, 3) over its edges to points us."""
            c = np.zeros(Xr.shape[0])
            for u in us:
                l0 = float(np.linalg.norm(P[r] - P[u]))
                if l0 < 1e-9:
                    continue
                q = np.log(np.maximum(np.linalg.norm(Xr - xget(u)[None], axis=2), 1e-9 * l0) / l0)
                over = np.maximum(q - hi, 0.0) + np.maximum(lo - q, 0.0)
                c += np.sum(q * q + STRETCH_HEAVY * over * over, axis=1)
            return c

        def audit(reps):
            bad, worst = 0, 1.0
            seen = set()
            for r in reps:
                for u in nbr.get(r, ()):
                    if (u, r) in seen:
                        continue
                    seen.add((r, u))
                    l0 = float(np.linalg.norm(P[r] - P[u]))
                    if l0 < 1e-9:
                        continue
                    q = np.linalg.norm(xget(r) - xget(u), axis=1) / l0
                    bad += int(np.sum((q < STRETCH_BAD[0]) | (q > STRETCH_BAD[1])))
                    worst = max(worst, float(np.max(np.maximum(q, 1.0 / np.maximum(q, 1e-6)))))
            return bad, worst

        def relax(reps, bones, pairs):
            """Greedy relaxation of reps' shares among bones; returns {rep: new weights} for changed reps."""
            start = {r: dict(Wall[r]) for r in reps}
            cur = {r: dict(Wall[r]) for r in reps}
            rset = set(reps)
            for _ in range(RELAX_SWEEPS):
                moved_any = False
                for r in reps:
                    ws = cur[r]
                    mass = sum(ws.get(b, 0.0) for b in bones)
                    if mass <= 1e-6:
                        continue
                    cands = [dict(ws)]
                    for a, b in pairs:
                        for st in RELAX_STEPS:
                            for x, y in ((a, b), (b, a)):
                                have = ws.get(x, 0.0)
                                if have <= 1e-6:
                                    continue
                                mv = min(have, st * mass)
                                nw = dict(ws)
                                nw[x] = have - mv
                                nw[y] = nw.get(y, 0.0) + mv
                                if nw[x] <= 1e-4:
                                    nw.pop(x)
                                cands.append(nw)
                    nb_in = [u for u in nbr.get(r, ()) if u in rset]
                    if nb_in:
                        mean = {b: 0.0 for b in bones}
                        for u in nb_in:
                            mu = sum(cur[u].get(b, 0.0) for b in bones)
                            if mu > 0:
                                for b in bones:
                                    mean[b] += cur[u].get(b, 0.0) / mu / len(nb_in)
                        nw = dict(ws)
                        for b in bones:
                            x = 0.5 * ws.get(b, 0.0) + 0.5 * mean[b] * mass
                            if x > 1e-4:
                                nw[b] = x
                            else:
                                nw.pop(b, None)
                        cands.append(nw)
                    # glTF carries four bone weights per point: no try may add a fifth
                    cands = [c for i, c in enumerate(cands) if i == 0 or len(c) <= 4 or set(c) <= set(ws)]
                    Xc = np.array([posed(r, c) for c in cands])
                    cost = edge_cost(Xc, r, nbr.get(r, ()))
                    for i, c in enumerate(cands):
                        cost[i] += RELAX_KEEP * sum((c.get(b, 0.0) - start[r].get(b, 0.0)) ** 2 for b in bones)
                    best = int(np.argmin(cost))
                    if best != 0 and cost[best] < cost[0] - 1e-6:
                        cur[r] = cands[best]
                        X[r] = Xc[best]
                        moved_any = True
                if not moved_any:
                    break
            return {r: cur[r] for r in reps if cur[r] != start[r]}

        def write(changed):
            for r, new in changed.items():
                for m in members[r]:
                    for nm in Wall[m]:
                        if nm not in new and nm in groups:
                            groups[nm].remove([m])
                    for nm, w in new.items():
                        if nm not in groups:
                            groups[nm] = o.vertex_groups.new(name=nm)
                        groups[nm].add([m], w, "REPLACE")
                    Wall[m] = dict(new)

        def dominant(r):
            ws = Wall[r]
            return max(ws, key=ws.get) if ws else None

        for s in SIDES:
            h = rig.hands[s]
            domains = []
            for d in RELAX_DIGITS:
                bones = [h.bone] + [f"{s}_{d}{i}" for i in (1, 2, 3)]
                fin = {r for r in members if dominant(r) in bones[1:]}
                palm = set()
                for r in fin:     # the palm skin around the knuckle
                    for u in nbr.get(r, ()):
                        ws = Wall[u]
                        tot = sum(ws.values())
                        if u not in fin and dominant(u) == h.bone and sum(ws.get(b, 0.0) for b in bones) >= 0.9 * tot:
                            palm.add(u)
                domains.append((f"{s}_{d} joints", bones, list(zip(bones, bones[1:])), sorted(fin | palm)))
            bones = [h.bone, f"{s}_Thumb1", f"{s}_Thumb2", f"{s}_Index1"]
            web = set()
            for r in (members if RELAX_WEB else ()):
                ws = Wall[r]
                tot = sum(ws.values())
                if tot <= 0.0:
                    continue
                th = sum(ws.get(f"{s}_Thumb{i}", 0.0) for i in (1, 2, 3))
                ix = sum(ws.get(f"{s}_Index{i}", 0.0) for i in (1, 2, 3))
                if th >= 0.02 * tot and ix >= 0.02 * tot:
                    web.add(r)
            ring = set()
            for r in web:
                for u in nbr.get(r, ()):
                    ws = Wall[u]
                    tot = sum(ws.values())
                    if u not in web and tot > 0 and sum(ws.get(b, 0.0) for b in bones) >= 0.9 * tot:
                        ring.add(u)
            if web:
                domains.append((f"{s} thumb web", bones, [(bones[0], bones[1]), (bones[1], bones[2]),
                                                          (bones[0], bones[3]), (bones[1], bones[3])],
                                sorted(web | ring)))
            for label, bones, pairs, reps in domains:
                if not reps:
                    continue
                before = audit(reps)
                keepX = {r: X[r] for r in reps if r in X}
                changed = relax(reps, bones, pairs)
                if not changed:
                    continue
                saved = {r: Wall[r] for r in changed}
                for r, w in changed.items():
                    Wall[r] = w
                after = audit(reps)
                if after[0] <= before[0] and after[1] <= before[1] * 1.02:
                    for r in changed:
                        Wall[r] = saved[r]
                    write(changed)
                    for r in changed:
                        X.pop(r, None)
                    notes.append(f"{label} re-blended ({len(changed)} of {len(reps)} points; bad edges {before[0]} -> "
                                 f"{after[0]}, worst {before[1]:.2f}x -> {after[1]:.2f}x)")
                else:
                    for r in changed:
                        Wall[r] = saved[r]
                        X.pop(r, None)
                    X.update(keepX)
                    notes.append(f"{label} left as they were (re-blending gave bad edges {before[0]} -> {after[0]}, "
                                 f"worst {before[1]:.2f}x -> {after[1]:.2f}x)")
    return notes


def fix_weights(arm, rig=None, meshes=None, verbose=True, wrist_twist=True):
    """Skin fixes for the hands. Returns a report.

    1. Webbing: a vertex on one finger that also carries weight from another finger's bones gets that
       weight moved to its own finger's bone (gently ramped in near the knuckles). Each change is tried in
       eight test poses (relaxed, soft fist, bar grip, point, flat press, pinch, and the stress test's full
       fist and full spread) and kept only if the skin edges around that vertex stretch and squash no more
       than before, so the web between the thumb and the index finger and the knuckle creases keep the
       blend they need.
    2. Joint creases (_relax_hand_weights): each of the four fingers' share between the hand and its three
       bones re-blended point by point, so the skin stretches and squashes as little as it can over the same
       eight poses (the thumb and the web between thumb and index keep theirs: RELAX_DIGITS, RELAX_WEB).
    3. Wrist twist (wrist_twist=True, rigs with ForearmTwist01/02 bones that carry no weight): the forearm's
       skin is spread over the twist bones, and apply() then keys them in every clip to share the hand's
       turn about the forearm along it, so a turned wrist keeps its thickness (no candy-wrap pinch)."""
    rig = rig or analyze(arm, verbose=False)
    meshes = meshes or _skinned_meshes(arm)
    rig.cache.pop("skin", None)
    welded = _weld_twin_weights(arm, meshes, rig.height_units)
    st = stress_poses(rig)
    tests = [{s: poses(rig, s)[nm] for s in SIDES} for nm in ("relaxed", "soft_fist", "grip", "point", "flat_press",
                                                               "pinch")]
    tests += [st["fist"], st["spread"]]
    Ds = []
    for tp in tests:
        D = {}
        for s in SIDES:
            D.update(_deform_mats(arm, rig, s, tp[s]))
        Ds.append(D)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    tried = kept = kept_v = 0
    moved_w = 0.0
    for o in meshes:
        me = o.data
        M = inv @ o.matrix_world
        idx_name = {g.index: g.name for g in o.vertex_groups}
        groups = {g.name: g for g in o.vertex_groups}
        for s in SIDES:
            h = rig.hands[s]
            fbones = {f"{s}_{d}{i}": (d, i - 1) for d in DIGITS for i in (1, 2, 3)}
            region = set(fbones) | {h.bone}
            W = {}
            for v in me.vertices:
                ws = {idx_name[g.group]: g.weight for g in v.groups
                      if idx_name.get(g.group) in deform and g.weight > 1e-5}
                if any(n in region for n in ws):
                    W[v.index] = ws
            if not W:
                continue
            # twins (same rest point) are one point of the skin: one decision and identical weights for all
            twin_of = {}
            for grp in _twin_groups(o, inv, TWIN_TOL * rig.height_units):
                if any(vi in W for vi in grp):
                    for vi in grp:
                        twin_of[vi] = grp
            nbr = {vi: set() for vi in W}
            for e in me.edges:
                a, b = e.vertices
                if a in W:
                    nbr[a].add(b)
                if b in W:
                    nbr[b].add(a)
            rest = {}

            def rp(vi):
                if vi not in rest:
                    rest[vi] = M @ me.vertices[vi].co
                return rest[vi]

            def posed(vi, ws, D):
                tot = sum(ws.values())
                p0 = rp(vi)
                if tot <= 0:
                    return p0
                acc = Vector()
                for n, w in ws.items():
                    acc += (D[n] @ p0 if n in D else p0) * w
                return acc / tot

            cur = [{vi: posed(vi, W[vi], D) for vi in W} for D in Ds]
            segs = []
            for d in DIGITS:
                g = h.digits[d]
                pts = g.joints + [g.tip]
                for i in range(3):
                    segs.append((d, i, pts[i], pts[i + 1], g.radius[i]))
            cands = []
            for vi, ws in W.items():
                grp = twin_of.get(vi, [vi])
                if vi != grp[0]:
                    continue       # a group is decided once, from its first vertex
                fw = {n: w for n, w in ws.items() if n in fbones}
                if len({fbones[n][0] for n in fw}) < 2:
                    continue
                p = rp(vi)
                best = None
                for d, i, a, b, r in segs:
                    ab = b - a
                    t = _clamp((p - a).dot(ab) / max(1e-12, ab.length_squared), 0.0, 1.0)
                    dist = (p - (a + ab * t)).length - r
                    if best is None or dist < best[0]:
                        best = (dist, d, i, t)
                _, own, seg, t = best
                frac = 1.0 if seg >= 1 else _smoothstep(0.25, 0.6, t)
                if own == "Thumb" and seg == 0:
                    frac = _smoothstep(0.5, 0.9, t)
                if frac <= 0:
                    continue
                target = f"{s}_{own}{seg + 1}"
                new = dict(ws)
                moved = 0.0
                for n, w in fw.items():
                    if fbones[n][0] != own:
                        new[n] = w * (1.0 - frac)
                        moved += w * frac
                if moved <= 1e-4:
                    continue
                new[target] = new.get(target, 0.0) + moved
                err = sum((posed(vi, new, D) - cur[k][vi]).length for k, D in enumerate(Ds))
                cands.append((err, vi, new, moved))
            cands.sort(key=lambda c: -c[0])
            for err, vi, new, moved in cands:
                tried += 1
                grp = [g for g in twin_of.get(vi, [vi]) if g in W]
                gset = set(grp)
                worse = False
                for k, D in enumerate(Ds):     # no edge of any twin may end up more stretched or squashed than
                    pn = posed(vi, new, D)     # it was, once it is outside 0.7x .. 1.3x, in any pose
                    for m in grp:
                        po = cur[k][m]
                        for nb in nbr[m]:
                            if nb in gset:
                                continue
                            lr = (rp(m) - rp(nb)).length
                            if lr < 1e-9:
                                continue
                            q = cur[k].get(nb, rp(nb))
                            ro, rn = (po - q).length / lr, (pn - q).length / lr
                            if (rn > 1.3 and rn > ro + 1e-6) or (rn < 0.7 and rn < ro - 1e-6):
                                worse = True
                                break
                        if worse:
                            break
                    if worse:
                        break
                if worse:
                    continue
                for m in grp:
                    for n, w in new.items():
                        if n in groups:
                            if w > 1e-5:
                                groups[n].add([m], w, "REPLACE")
                            else:
                                groups[n].remove([m])
                    W[m] = dict(new)
                    for k, D in enumerate(Ds):
                        cur[k][m] = posed(m, new, D)
                kept += 1
                kept_v += len(grp)
                moved_w += moved * len(grp)
    smooth_notes = _relax_hand_weights(arm, rig, meshes, [{nm: np.array(m4) for nm, m4 in D.items()} for D in Ds])
    msg = (f"fix_weights: moved stray finger weight on {kept_v} vertices (total weight {moved_w:.1f}); "
           f"{tried - kept} other changes were left out because they would stretch the skin")
    if smooth_notes:
        msg += "; " + "; ".join(smooth_notes)
    if welded:
        msg += f"; {welded} groups of coincident vertices given one set of weights"
    if wrist_twist:
        msg += "; " + _wrist_twist_weights(arm, rig, meshes)
    n_cap, dropped = _cap_influences(arm, meshes)
    rig.cache.pop("skin", None)
    rig.cache.pop("skin_model", None)
    rig.cache.pop("head_model", None)
    rig.cache.pop("head_sphere", None)
    rig.cache.pop("head_check", None)
    for s in SIDES:   # the hand poses are solved against the skin: again, on the weights as they now are
        for k in ("handpts", "poses", "bar", "pinch", "grip_close", "press_plane", "clap_level"):
            rig.cache.pop(f"{k}_{s}", None)
    check_twin_weights(arm, meshes, rig.height_units)
    if n_cap:
        msg += (f"; {n_cap} vertices kept their four strongest bone weights (glTF carries four; at most "
                f"{dropped * 100:.1f}% of one vertex's weight was dropped)")
    if verbose:
        print("HANDS", msg)
    return msg


def _cap_influences(arm, meshes, max_n=4):
    """At most max_n deforming bone weights per vertex. The glTF exporter writes only the four strongest of
    each vertex (and warns); trimming them here, the same way, keeps what Blender renders and what an engine
    plays identical. The dropped weight is shared out over the kept ones in proportion, as the exporter
    does. Returns (vertices changed, largest share of one vertex's weight dropped)."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    n_v, worst = 0, 0.0
    for o in meshes:
        idx_name = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            ws = [(g.group, g.weight) for g in v.groups if idx_name.get(g.group) in deform and g.weight > 0.0]
            if len(ws) <= max_n:
                continue
            ws.sort(key=lambda x: (-x[1], idx_name[x[0]]))   # ties by name: twins drop the same bones
            tot = sum(w for _, w in ws)
            keep, drop = ws[:max_n], ws[max_n:]
            kt = sum(w for _, w in keep)
            if tot <= 0.0 or kt <= 0.0:
                continue
            worst = max(worst, (tot - kt) / tot)
            for gi, w in keep:
                o.vertex_groups[gi].add([v.index], w * tot / kt, "REPLACE")
            for gi, _ in drop:
                o.vertex_groups[gi].remove([v.index])
            n_v += 1
    return n_v, worst


# ============================================================================================ wrist twist
def _twist_chain(arm, side):
    """(forearm, twist01, twist02, hand) bone names when the rig has forearm twist bones chained on the
    forearm's axis (Tripo rig v3.0), else None."""
    B = arm.data.bones
    names = (f"{side}_Forearm", f"{side}_ForearmTwist01", f"{side}_ForearmTwist02", f"{side}_Hand")
    if any(n not in B for n in names):
        return None
    fa, t1, t2, hd = (B[n] for n in names)
    if t1.parent != fa or t2.parent != t1 or hd.parent != fa:
        return None
    ax = hd.head_local - fa.head_local
    if ax.length < 1e-9:
        return None
    ax = ax.normalized()
    for b in (t1, t2):
        if abs((b.tail_local - b.head_local).normalized().dot(ax)) < 0.98:
            return None
    return names


def _twist_weighted(arm, names, meshes):
    """Whether either twist bone already carries skin weight."""
    for o in meshes:
        idx = {o.vertex_groups[n].index for n in names[1:3] if n in o.vertex_groups}
        if idx and any(g.group in idx and g.weight > 1e-5 for v in o.data.vertices for g in v.groups):
            return True
    return False


def _wrist_twist_weights(arm, rig, meshes):
    """Spread each forearm's skin over its twist bones: a vertex a fraction u of the way from elbow to wrist
    takes u of the hand's turn about the forearm (Forearm none, ForearmTwist01 half, ForearmTwist02 all)."""
    inv = arm.matrix_world.inverted()
    notes = []
    for s in SIDES:
        names = _twist_chain(arm, s)
        if names is None:
            notes.append(f"{s}: no forearm twist bones")
            continue
        if _twist_weighted(arm, names, meshes):
            rig.cache[f"twist_{s}"] = names
            notes.append(f"{s}: twist bones already weighted, left as they are")
            continue
        fa_n, t1_n, t2_n, hd_n = names
        B = arm.data.bones
        e, w_ = B[fa_n].head_local, B[hd_n].head_local
        ab = w_ - e
        n_v = 0
        for o in meshes:
            if fa_n not in o.vertex_groups:
                continue
            gf = o.vertex_groups[fa_n]
            g1 = o.vertex_groups.get(t1_n) or o.vertex_groups.new(name=t1_n)
            g2 = o.vertex_groups.get(t2_n) or o.vertex_groups.new(name=t2_n)
            M = inv @ o.matrix_world
            for v in o.data.vertices:
                w = next((g.weight for g in v.groups if g.group == gf.index), 0.0)
                if w <= 1e-5:
                    continue
                f = _clamp((M @ v.co - e).dot(ab) / ab.length_squared, 0.0, 1.0)
                if f <= 0.0:
                    continue
                if f <= 0.5:
                    wf, w1, w2 = w * (1.0 - 2.0 * f), w * 2.0 * f, 0.0
                else:
                    wf, w1, w2 = 0.0, w * (2.0 - 2.0 * f), w * (2.0 * f - 1.0)
                if wf > 1e-5:
                    gf.add([v.index], wf, "REPLACE")
                else:
                    gf.remove([v.index])
                if w1 > 1e-5:
                    g1.add([v.index], w1, "REPLACE")
                if w2 > 1e-5:
                    g2.add([v.index], w2, "REPLACE")
                n_v += 1
        rig.cache[f"twist_{s}"] = names
        notes.append(f"{s}: forearm skin spread over the twist bones ({n_v} vertices)")
    return "wrist twist: " + ", ".join(notes)


def _twist_ready(arm, rig, side):
    """The twist chain's bone names when its twist bones carry skin weight (fix_weights spreads the forearm
    over them; a file built with it keeps them), else None. Cached on the rig."""
    key = f"twist_{side}"
    if key not in rig.cache:
        names = _twist_chain(arm, side)
        rig.cache[key] = names if names and _twist_weighted(arm, names, _skinned_meshes(arm)) else None
    return rig.cache[key]


def _bake_wrist_twist(arm, rig, act, times, hand_quats):
    """Key ForearmTwist01 and ForearmTwist02 so they carry half and all of the hand's turn about the forearm
    (each turns by half, the second on top of the first), at the action's key times."""
    cb = None
    for s in SIDES:
        names = rig.cache.get(f"twist_{s}")
        if not names:
            continue
        fa_n, t1_n, t2_n, hd_n = names
        B = arm.data.bones
        ax = (B[hd_n].head_local - B[fa_n].head_local).normalized()
        a_h = (B[hd_n].matrix_local.to_3x3().inverted() @ ax).normalized()   # forearm axis, hand bone space
        angs, prev = [], None
        for q in hand_quats[s]:
            ang = 2.0 * math.atan2(Vector((q.x, q.y, q.z)).dot(a_h), q.w)
            if prev is not None:
                while ang - prev > math.pi:
                    ang -= 2.0 * math.pi
                while ang - prev < -math.pi:
                    ang += 2.0 * math.pi
            angs.append(ang)
            prev = ang
        cb = cb or _ensure_channelbag(arm, act)
        for bn in (t1_n, t2_n):
            a_b = (B[bn].matrix_local.to_3x3().inverted() @ ax).normalized()
            _write_quat_keys(cb, bn, times, [Quaternion(a_b, 0.5 * a) for a in angs])
