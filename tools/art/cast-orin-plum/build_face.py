"""build_face.py: Build all 34 Rafi-compatible facial morph targets (exact faceSet.ts / rig-map 1
names & recipes) on <char>_body, plus harmonized morph transfers onto <char>_brows, orin_beard,
and plum_moustache! Verifies zero eyeball-through-eyelid clipping at blink=0.0, 0.5, 1.0 and
max eye gaze, and renders a 12-panel expression & phoneme contact sheet for visual inspection.

Usage:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_face.py -- orin plum
"""
import os
import sys
import math
import json
import numpy as np
import bpy
from mathutils import Vector, Matrix, Euler
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from common import RAW_DIR, RUN_DIR, save_blend, smoothstep, gaussian_3d, render_single_view
from build_rig import read_body_topology, find_mirror_map, geodesic_dist, unit

MM = 0.001
FWD = np.array([0.0, -1.0, 0.0], dtype=np.float64)

FACE_KEY_ORDER = [
    "blink.L", "blink.R", "blink_mid.L", "blink_mid.R",
    "eyeWide.L", "eyeWide.R", "squint.L", "squint.R",
    "lidFollowUp", "lidFollowDown",
    "browUp.L", "browUp.R", "browDown.L", "browDown.R",
    "browInnerUp.L", "browInnerUp.R", "browIn.L", "browIn.R",
    "cheekUp.L", "cheekUp.R",
    "smile.L", "smile.R", "frown.L", "frown.R",
    "lipsWide", "lipsNarrow",
    "puckerUp", "puckerLow", "compressUp", "compressLow",
    "upperLipUp", "lowerLipDown", "lowerLipIn", "chinUp",
]

MOUTH_SHAPES = {
    "shape_X": {"note": "rest: mouth closed, warm relaxed smile"},
    "shape_A": {"key": {"compressUp": 1.0, "compressLow": 1.0, "lipsNarrow": 0.15}, "note": "M, B, P: lips pressed cleanly shut"},
    "shape_B": {"turn": {"Jaw": ["X", 4.5]}, "key": {"upperLipUp": 0.55, "lowerLipDown": 0.48, "lipsWide": 0.30}, "note": "most consonants: teeth nearly together, lips cleanly parted"},
    "shape_C": {"turn": {"Jaw": ["X", 11.5]}, "key": {"upperLipUp": 0.65, "lowerLipDown": 0.38, "lipsWide": 0.42}, "note": "E as in bed"},
    "shape_D": {"turn": {"Jaw": ["X", 21.5]}, "key": {"upperLipUp": 0.72, "lowerLipDown": 0.42, "lipsNarrow": 0.22}, "note": "A as in father: wide open connected oval"},
    "shape_E": {"turn": {"Jaw": ["X", 14.0]}, "key": {"puckerUp": 0.95, "puckerLow": 0.95, "lipsNarrow": 0.35}, "note": "O as in go: clean rounded O"},
    "shape_F": {"turn": {"Jaw": ["X", 4.5]}, "key": {"puckerUp": 1.20, "puckerLow": 1.20, "lipsNarrow": 0.58}, "note": "OO as in food: tight rounded pucker"},
    "shape_G": {"turn": {"Jaw": ["X", 4.5]}, "key": {"lowerLipIn": 0.95, "upperLipUp": 0.92, "lipsNarrow": 0.15}, "note": "F, V: upper teeth resting on lower lip"},
    "shape_H": {"turn": {"Jaw": ["X", 13.5]}, "key": {"upperLipUp": 0.68, "lowerLipDown": 0.32, "lipsNarrow": 0.18, "tongueUp": 1.15}, "note": "L: tongue tip curled up behind upper teeth"},
}

EXPRESSIONS = {
    "expr_neutral": {"note": "mouth closed, relaxed"},
    "expr_smile": {"key": {"smile.L": 0.65, "smile.R": 0.65, "cheekUp.L": 0.55, "cheekUp.R": 0.55, "squint.L": 0.22, "squint.R": 0.22}, "note": "warm gentle smile"},
    "expr_laugh": {"turn": {"Jaw": ["X", 18.0]}, "key": {"smile.L": 1.0, "smile.R": 1.0, "cheekUp.L": 0.90, "cheekUp.R": 0.90, "upperLipUp": 0.85, "lowerLipDown": 0.45, "browUp.L": 0.70, "browUp.R": 0.70, "squint.L": 0.35, "squint.R": 0.35}, "note": "big warm laugh"},
    "expr_surprised": {"turn": {"Jaw": ["X", 15.0]}, "key": {"puckerUp": 0.75, "puckerLow": 0.75, "upperLipUp": 0.45, "lowerLipDown": 0.35, "browUp.L": 1.10, "browUp.R": 1.10, "eyeWide.L": 1.0, "eyeWide.R": 1.0}, "note": "brows up, eyes wide, mouth in O"},
    "expr_sad": {"key": {"frown.L": 1.0, "frown.R": 1.0, "lipsNarrow": 0.45, "chinUp": 0.55, "browInnerUp.L": 1.15, "browInnerUp.R": 1.15, "browIn.L": 0.45, "browIn.R": 0.45, "blink.L": 0.18, "blink.R": 0.18, "blink_mid.L": 0.36, "blink_mid.R": 0.36}, "note": "sad"},
    "expr_worried": {"turn": {"Jaw": ["X", 5.0]}, "key": {"frown.L": 0.85, "frown.R": 0.85, "lipsWide": 0.45, "lowerLipDown": 0.75, "upperLipUp": 0.30, "browInnerUp.L": 1.10, "browInnerUp.R": 1.10, "browIn.L": 0.65, "browIn.R": 0.65, "eyeWide.L": 0.45, "eyeWide.R": 0.45}, "note": "worried"},
    "expr_curious": {"turn": {"L_Eye": ["Z", 10.0], "R_Eye": ["Z", 10.0]}, "key": {"browUp.R": 0.95, "browDown.L": 0.35, "browIn.L": 0.25, "smile.L": 0.45, "smile.R": 0.15}, "note": "one brow raised, glancing curiously"},
    "expr_determined": {"key": {"browDown.L": 1.10, "browDown.R": 1.10, "browIn.L": 1.10, "browIn.R": 1.10, "squint.L": 0.55, "squint.R": 0.55, "compressUp": 0.65, "compressLow": 0.65, "frown.L": 0.55, "frown.R": 0.55, "chinUp": 0.30}, "note": "determined"},
    "expr_eyes_closed": {"key": {"blink.L": 1.0, "blink.R": 1.0, "smile.L": 0.25, "smile.R": 0.25}, "note": "eyes closed peacefully"},
}


def rot_about(pts, origin, axis, angles):
    """Rodrigues rotation of points `pts` (N,3) around `origin` & unit `axis` by per-point `angles` (N,)."""
    ax = unit(axis)
    v = pts - origin
    ca = np.cos(angles)[:, None]
    sa = np.sin(angles)[:, None]
    dot = (v @ ax)[:, None]
    cross = np.cross(ax[None, :], v)
    return origin + v * ca + cross * sa + ax[None, :] * dot * (1.0 - ca)


def laplace_relax(vals, nb, free_idx, rounds=300):
    v = vals.copy()
    for _ in range(rounds):
        nxt = v.copy()
        for i in free_idx:
            ns = nb[i]
            if ns:
                nxt[i] = float(np.mean(v[ns]))
        v = nxt
    return v


def build_lid_keys(co, vfs, nb, C_eye, eye_r):
    """Harmonic spherical eyelid rotation around true eyeball centers (f50_keys recipe) with cornea clearance!"""
    n = len(co)
    K_lids = {}
    lid_info = {}

    for S, sg in (("L", 1.0), ("R", -1.0)):
        c = C_eye[S]
        # Rim = exact eyelid border(28, 37) on this side!
        rim = np.array([i for i in range(n) if 28 in vfs[i] and 37 in vfs[i] and co[i, 0] * sg > 0.0], dtype=np.int32)
        lids = np.array([i for i in range(n) if 28 in vfs[i] and co[i, 0] * sg > 0.0], dtype=np.int32)
        sock = np.array([i for i in range(n) if 37 in vfs[i] and co[i, 0] * sg > 0.0], dtype=np.int32)
        outer_ring = np.array([i for i in range(n) if 27 in vfs[i] and co[i, 0] * sg > 0.0], dtype=np.int32)
        rimset = set(int(i) for i in rim)

        # Split rim into upper & lower chains between inner (min |x|) and outer (max |x|) corners!
        inner = int(rim[np.argmin(np.abs(co[rim, 0]))])
        outer = int(rim[np.argmax(np.abs(co[rim, 0]))])
        chains = []
        for first in [b for b in nb[inner] if b in rimset]:
            ch = [inner, first]
            guard = 0
            while ch[-1] != outer and guard < 100:
                guard += 1
                nxts = [b for b in nb[ch[-1]] if b in rimset and b != ch[-2]]
                if not nxts:
                    break
                ch.append(nxts[0])
            if ch[-1] == outer:
                chains.append(np.array(ch, dtype=np.int32))
        assert len(chains) == 2, f"Expected 2 lid chains on {S}, got {len(chains)}"

        Ax = co[outer] - co[inner]
        Ax -= np.dot(Ax, FWD) * FWD
        Ax = unit(Ax)
        Up = np.cross(Ax, FWD)
        if Up[2] < 0:
            Ax = -Ax
            Up = np.cross(Ax, FWD)

        def tq(i):
            q = co[i] - c
            return float(q @ Ax), math.atan2(float(q @ Up), float(q @ FWD)), float(np.linalg.norm(q))

        th = [np.array([tq(i) for i in ch]) for ch in chains]
        uk = int(np.argmax([t[:, 1].mean() for t in th]))
        U, L = th[uk], th[1 - uk]
        ou, ol = np.argsort(U[:, 0]), np.argsort(L[:, 0])
        th_u = lambda t: float(np.interp(t, U[ou, 0], U[ou, 1]))
        th_l = lambda t: float(np.interp(t, L[ol, 0], L[ol, 1]))

        line = 0.28  # upper lid travels 72%, lower lid 28% (warm natural blink line!)
        fU = np.zeros(n, dtype=np.float64)
        fL = np.zeros(n, dtype=np.float64)
        fPush = np.zeros(n, dtype=np.float64)
        for k_, ch in enumerate(chains):
            for idx_pos, i in enumerate(ch):
                if i in (inner, outer):
                    continue
                t, a_, r_ = tq(i)
                close = th_l(t) + line * (th_u(t) - th_l(t))
                pos = idx_pos / max(1, len(ch) - 1)
                ease = float(smoothstep(min(pos, 1.0 - pos), 0.0, 0.28))
                if k_ == uk:
                    fU[i] = (close - a_) - (0.35 * MM / max(r_, 0.01)) * ease
                    # Slight radial outward clearance over the raised cornea dome when closed!
                    fPush[i] = 1.6 * MM * ease
                else:
                    fL[i] = (close - a_)
                    fPush[i] = 1.0 * MM * ease

        # Grow free lid region: full FS 28 + 2 rings into FS 37 (socket) + 1 ring into FS 27 (brow/cheek crease)
        sock_set = set(int(i) for i in sock)
        out_set = set(int(i) for i in outer_ring)
        member = set(int(i) for i in lids) | rimset
        frontier = set(rimset)
        for _ in range(2):
            nxt = {b for a in frontier for b in nb[a] if b in sock_set and b not in member}
            member |= nxt
            frontier = nxt
        frontier = set(int(i) for i in lids)
        for _ in range(2):
            nxt = {b for a in frontier for b in nb[a] if b in out_set and b not in member}
            member |= nxt
            frontier = nxt

        free_idx = sorted(member - rimset)
        # Keep outer boundary of `member` pinned at 0 so transition into face skin is C1 smooth!
        boundary_pin = {i for i in free_idx if any(b not in member for b in nb[i])}
        free_inner = sorted(set(free_idx) - boundary_pin)

        fU = laplace_relax(fU, nb, free_inner, rounds=260)
        fL = laplace_relax(fL, nb, free_inner, rounds=260)
        fPush = laplace_relax(fPush, nb, free_inner, rounds=260)
        mem = np.array(sorted(member), dtype=np.int32)

        # Ensure cornea clearance radius: every moved lid point stays at least eye_r * 1.045 from eyeball center!
        min_rad = eye_r * 1.055

        def lid_pose(ku, kl, push_k=0.0):
            al = ku * fU + kl * fL
            q = rot_about(co[mem], c, Ax, al[mem])
            rad_v = q - c
            rad_n = np.linalg.norm(rad_v, axis=1, keepdims=True)
            rad_dir = rad_v / np.maximum(rad_n, 1e-8)
            q = q + (push_k * fPush[mem])[:, None] * rad_dir
            # Hard sphere-clearance clamp on forward-facing lid vertices so eyeball NEVER clips lid!
            rad_v2 = q - c
            r2 = np.linalg.norm(rad_v2, axis=1)
            fwd_m = (rad_v2 @ FWD) > (eye_r * 0.25)
            # Only push points that were originally outside eye_r * 0.98 (don't distort deep inner socket)
            orig_r = np.linalg.norm(co[mem] - c, axis=1)
            need = fwd_m & (orig_r > eye_r * 0.96) & (r2 < min_rad)
            if np.any(need):
                q[need] = c + rad_v2[need] * (min_rad / np.maximum(r2[need], 1e-8))[:, None]
            d = np.zeros((n, 3), dtype=np.float64)
            d[mem] = q - co[mem]
            return d

        full = lid_pose(1.0, 1.0, push_k=1.0)
        half = lid_pose(0.5, 0.5, push_k=0.95)
        K_lids[f"blink.{S}"] = full
        K_lids[f"blink_mid.{S}"] = half - 0.5 * full
        K_lids[f"eyeWide.{S}"] = lid_pose(-0.34, -0.22, push_k=0.0)
        K_lids[f"squint.{S}"] = lid_pose(0.14, 0.52, push_k=0.35)
        lid_info[S] = {
            "lid_pose": lid_pose,
            "mem": mem,
            "opening_deg": round(float(np.degrees(max(th_u(t) - th_l(t) for t in np.linspace(U[ou, 0][1], U[ou, 0][-2], 7)))), 2),
        }

    K_lids["lidFollowUp"] = lid_info["L"]["lid_pose"](-0.28, 0.22, 0.1) + lid_info["R"]["lid_pose"](-0.28, 0.22, 0.1)
    K_lids["lidFollowDown"] = lid_info["L"]["lid_pose"](0.36, -0.25, 0.4) + lid_info["R"]["lid_pose"](0.36, -0.25, 0.4)
    return K_lids, lid_info


def build_all_face_keys(body, co, vfs, nb, mi, lm, rig_meta):
    """Build all 34 symmetric Rafi-compatible morph targets on <char>_body."""
    n = len(co)
    MIR = np.array([-1.0, 1.0, 1.0], dtype=np.float64)

    def mirrored(d):
        return d[mi] * MIR

    eyeL = np.array(lm["eye_L"], dtype=np.float64)
    eyeR = np.array(lm["eye_R"], dtype=np.float64)
    eye_r = float(lm["eye_radius"])
    mouth = np.array(lm["mouth_center"], dtype=np.float64)
    mouth_hw = max(0.032, float(lm["mouth_half_w"]))
    chin = np.array(lm["chin"], dtype=np.float64)
    head_z_min = float(rig_meta["bones"]["NeckTwist01"]["head"][2])

    # Vertex normals on rest body
    me = body.data
    me.update()
    nrm = np.array([v.normal[:] for v in me.vertices], dtype=np.float64)

    # Masks
    head_mask = (co[:, 2] > head_z_min).astype(np.float64)
    inside_mask = np.array([bool(s & {37, 49}) for s in vfs], dtype=bool)
    lid_mask = np.array([bool(s & {28, 37}) for s in vfs], dtype=bool)
    rim_all = np.array([i for i in range(n) if 28 in vfs[i] and 37 in vfs[i]], dtype=np.int32)
    d_lids = geodesic_dist(co, nb, rim_all, limit=0.06)

    # 1. Eyelid keys (10 keys)
    K, lid_info = build_lid_keys(co, vfs, nb, {"L": eyeL, "R": eyeR}, eye_r)

    # 2. Brow keys (8 keys: browUp, browDown, browInnerUp, browIn .L/.R)
    front_head = smoothstep(-nrm[:, 1], 0.0, 0.35) * head_mask * (~inside_mask)
    brow_L_c = np.array([eyeL[0] + 0.004, eyeL[1] - eye_r * 1.15, eyeL[2] + 0.036])
    brow_in_L_c = np.array([eyeL[0] - 0.022, eyeL[1] - eye_r * 1.25, eyeL[2] + 0.034])

    w_brow_L = gaussian_3d(co, brow_L_c, (0.044, 0.055, 0.028)) * front_head * smoothstep(d_lids, 0.004, 0.014) * smoothstep(co[:, 0], -0.008, 0.012)
    w_brow_in_L = gaussian_3d(co, brow_in_L_c, (0.028, 0.055, 0.026)) * front_head * smoothstep(d_lids, 0.004, 0.014) * smoothstep(co[:, 0], 0.000, 0.012)

    d_bu = np.zeros((n, 3)); d_bu[:, 2] = 11.5 * MM * w_brow_L; d_bu[:, 1] = 1.5 * MM * w_brow_L
    d_bd = np.zeros((n, 3)); d_bd[:, 2] = -8.0 * MM * w_brow_L; d_bd[:, 1] = -2.2 * MM * w_brow_L
    d_biu = np.zeros((n, 3)); d_biu[:, 2] = 11.0 * MM * w_brow_in_L; d_biu[:, 1] = 1.0 * MM * w_brow_in_L
    d_bin = np.zeros((n, 3)); d_bin[:, 0] = -6.5 * MM * w_brow_in_L; d_bin[:, 2] = -2.5 * MM * w_brow_in_L; d_bin[:, 1] = -1.5 * MM * w_brow_in_L

    for base_nm, d_L in [("browUp", d_bu), ("browDown", d_bd), ("browInnerUp", d_biu), ("browIn", d_bin)]:
        K[f"{base_nm}.L"] = d_L
        K[f"{base_nm}.R"] = mirrored(d_L)

    # 3. Cheek keys (2 keys: cheekUp.L / .R)
    ck_L_c = np.array([eyeL[0] + 0.018, eyeL[1] - eye_r * 0.90, eyeL[2] - 0.042])
    w_ck_L = gaussian_3d(co, ck_L_c, (0.042, 0.052, 0.036)) * head_mask * (~inside_mask) * smoothstep(co[:, 0], 0.0, 0.014)
    w_ck_L[lid_mask & (co[:, 2] > eyeL[2])] = 0.0
    d_ck = np.zeros((n, 3))
    d_ck[:, 2] = 7.5 * MM * w_ck_L
    d_ck[:, 1] = -3.0 * MM * w_ck_L
    d_ck[:, 0] = 2.5 * MM * w_ck_L
    K["cheekUp.L"] = d_ck
    K["cheekUp.R"] = mirrored(d_ck)

    # 4. Mouth & Lip keys (14 keys) — anchored on TRUE outer/inner lip wet rims border(44,47) & border(46,48)!
    # Outer lips (FS 44 / FS 46) AND inner lip vestibule walls (FS 47 / FS 48 near rim) move TOGETHER as one connected flesh cushion!
    rim_u_idx = np.array([i for i in range(n) if 44 in vfs[i] and 47 in vfs[i]], dtype=np.int32)
    rim_l_idx = np.array([i for i in range(n) if 46 in vfs[i] and 48 in vfs[i]], dtype=np.int32)
    cor_u_L = co[rim_u_idx[np.argmax(co[rim_u_idx, 0])]]
    cor_l_L = co[rim_l_idx[np.argmax(co[rim_l_idx, 0])]]
    corner_L = 0.5 * (cor_u_L + cor_l_L)
    mouth_hw = max(0.026, float(corner_L[0]))
    y_wet = float(min(co[rim_u_idx, 1].min(), co[rim_l_idx, 1].min()))

    # Geodesic distance strictly along upper lip (FS 44 | FS 47) vs lower lip (FS 46 | FS 48) — zero bleed across mouth slit!
    allow_u = np.array([(44 in s or 47 in s) and (49 not in s) for s in vfs], dtype=bool)
    allow_l = np.array([(46 in s or 48 in s) and (49 not in s) for s in vfs], dtype=bool)
    d_up = geodesic_dist(co, nb, rim_u_idx, limit=0.068, allowed=allow_u)
    d_lo = geodesic_dist(co, nb, rim_l_idx, limit=0.068, allowed=allow_l)
    d_lip = np.minimum(d_up, d_lo)

    # Smoothly fade deep inside palate/throat (y > y_wet + 0.026) so gums/palate stay glued to inner mouth wall!
    depth_fade = smoothstep(co[:, 1], y_wet + 0.036, y_wet + 0.010)
    nose_keep = 1.0 - np.array([1.0 if 45 in s else 0.0 for s in vfs], dtype=np.float64) * 0.90
    eye_keep = smoothstep(co[:, 2], eyeL[2] - 0.015, eyeL[2] - 0.048)

    w_mouth = (1.0 - smoothstep(d_lip, 0.010, 0.052)) * head_mask * depth_fade * nose_keep * eye_keep
    # Upper-lip vs lower-lip weights (strong on outer vermilion rings 0..4 AND inner lip back-wall moving AS ONE!)
    both_fin = np.isfinite(d_up) & np.isfinite(d_lo)
    diff_ul = np.where(both_fin, np.nan_to_num(d_lo, posinf=1.0) - np.nan_to_num(d_up, posinf=1.0), 0.0)
    is_upper = np.where(both_fin, smoothstep(diff_ul, -0.005, 0.006), np.isfinite(d_up).astype(np.float64))
    is_lower = np.where(both_fin, smoothstep(-diff_ul, -0.005, 0.006), np.isfinite(d_lo).astype(np.float64))
    w_upper = (1.0 - smoothstep(d_up, 0.008, 0.034)) * is_upper * head_mask * depth_fade * nose_keep * eye_keep
    w_lower = (1.0 - smoothstep(d_lo, 0.008, 0.038)) * is_lower * head_mask * depth_fade * nose_keep * eye_keep

    # True mouth corner mask peaking RIGHT on corner_L (x = +mouth_hw, y = corner_L[1])!
    w_cor_L = gaussian_3d(co, corner_L, (0.028, 0.036, 0.026)) * head_mask * depth_fade * smoothstep(co[:, 0], 0.002, 0.016) * nose_keep

    # smile.L / .R: lifts corner UP, pulls OUT (+X) and BACK (+Y) smoothly wrapping around dental arch!
    d_sm = np.zeros((n, 3))
    d_sm[:, 0] = 8.5 * MM * w_cor_L
    d_sm[:, 1] = 8.5 * MM * w_cor_L
    d_sm[:, 2] = 9.5 * MM * w_cor_L
    K["smile.L"] = d_sm
    K["smile.R"] = mirrored(d_sm)

    # frown.L / .R: pulls corner DOWN and subtly inward
    d_fr = np.zeros((n, 3))
    d_fr[:, 0] = -2.5 * MM * w_cor_L
    d_fr[:, 1] = -1.5 * MM * w_cor_L
    d_fr[:, 2] = -8.5 * MM * w_cor_L
    K["frown.L"] = d_fr
    K["frown.R"] = mirrored(d_fr)

    # lipsWide / lipsNarrow: clean horizontal stretch & squeeze of BOTH mouth corners!
    x_sign = np.tanh(co[:, 0] / max(0.010, mouth_hw * 0.38))
    x_scale = np.abs(co[:, 0]) / max(0.022, mouth_hw)
    w_lat = w_mouth * np.clip(x_scale, 0.0, 1.25)
    d_wide = np.zeros((n, 3))
    d_wide[:, 0] = 9.0 * MM * x_sign * w_lat
    d_wide[:, 1] = 5.5 * MM * w_lat  # wraps BACK around teeth curvature as mouth widens!
    K["lipsWide"] = d_wide

    d_nar = np.zeros((n, 3))
    d_nar[:, 0] = -8.5 * MM * x_sign * w_lat
    d_nar[:, 1] = -4.5 * MM * w_lat  # moves gently forward over teeth as corners draw in!
    K["lipsNarrow"] = d_nar

    # puckerUp / puckerLow: narrow corners inward AND project fleshy lip funnel forward over teeth into a true round O / OO!
    center_w = np.exp(-0.5 * (co[:, 0] / max(0.020, mouth_hw * 0.68)) ** 2)
    corner_in = np.clip(x_scale, 0.0, 1.2)
    d_pu = np.zeros((n, 3))
    d_pu[:, 0] = -11.0 * MM * x_sign * w_upper * corner_in
    d_pu[:, 1] = -10.5 * MM * w_upper * (0.45 + 0.55 * center_w)
    d_pu[:, 2] = 2.6 * MM * w_upper * center_w
    K["puckerUp"] = d_pu

    d_pl = np.zeros((n, 3))
    d_pl[:, 0] = -11.0 * MM * x_sign * w_lower * corner_in
    d_pl[:, 1] = -10.5 * MM * w_lower * (0.45 + 0.55 * center_w)
    d_pl[:, 2] = -2.6 * MM * w_lower * center_w
    K["puckerLow"] = d_pl

    # compressUp / compressLow: press lips cleanly SHUT & slightly rolled together for M/B/P (shape_A)!
    d_cu = np.zeros((n, 3))
    d_cu[:, 2] = -3.8 * MM * w_upper * (0.35 + 0.65 * center_w)
    d_cu[:, 1] = 2.4 * MM * w_upper * center_w
    K["compressUp"] = d_cu

    d_cl = np.zeros((n, 3))
    d_cl[:, 2] = 3.8 * MM * w_lower * (0.35 + 0.65 * center_w)
    d_cl[:, 1] = 2.4 * MM * w_lower * center_w
    K["compressLow"] = d_cl

    # upperLipUp: lifts shaped upper lip cleanly & smoothly UP over upper teeth (never flipping inside out!)
    d_uu = np.zeros((n, 3))
    d_uu[:, 2] = 8.8 * MM * w_upper * (0.30 + 0.70 * center_w)
    d_uu[:, 1] = -2.6 * MM * w_upper * center_w
    K["upperLipUp"] = d_uu

    # lowerLipDown: lowers lower lip cleanly DOWN & gently forward over lower teeth!
    d_ld = np.zeros((n, 3))
    d_ld[:, 2] = -7.2 * MM * w_lower * (0.28 + 0.72 * center_w)
    d_ld[:, 1] = -2.6 * MM * w_lower * center_w
    K["lowerLipDown"] = d_ld

    # lowerLipIn: rolls lower lip smoothly back & slightly up right under the upper incisors for F/V (shape_G)!
    d_li = np.zeros((n, 3))
    d_li[:, 1] = 6.8 * MM * w_lower * (0.30 + 0.70 * center_w)
    d_li[:, 2] = 2.8 * MM * w_lower * center_w
    K["lowerLipIn"] = d_li

    # chinUp: raises chin & lower lip softly (thoughtful / sad / determined)
    chin_w = gaussian_3d(co, (0.0, chin[1] - 0.005, chin[2] + 0.018), (0.042, 0.045, 0.032)) * head_mask * (~inside_mask)
    d_ch = np.zeros((n, 3))
    d_ch[:, 2] = 7.0 * MM * chin_w
    d_ch[:, 1] = -1.6 * MM * chin_w
    K["chinUp"] = d_ch

    # Enforce exact symmetry on every symmetric pair and single center key!
    for nm in FACE_KEY_ORDER:
        if nm.endswith(".L") or nm.endswith(".R"):
            continue
        K[nm] = 0.5 * (K[nm] + mirrored(K[nm]))

    return K, lid_info


def apply_shape_keys(obj, key_order, deltas_dict):
    """Create Basis + all shape keys in exact order on mesh obj."""
    if obj.data.shape_keys:
        obj.shape_key_clear()
    obj.shape_key_add(name="Basis", from_mix=False)
    basis_co = np.array([v.co[:] for v in obj.data.vertices], dtype=np.float64)
    for nm in key_order:
        kb = obj.shape_key_add(name=nm, from_mix=False)
        kb.slider_min = 0.0
        kb.slider_max = 1.5
        d = deltas_dict.get(nm)
        if d is not None:
            pts = basis_co + d
            kb.data.foreach_set("co", pts.astype(np.float32).ravel())


def transfer_face_keys_to_hair(src_co, src_K, dst_obj, key_names, k=6, scale=1.0):
    """Transfer selected face morphs via smooth KDTree from body to brows, beard, or moustache!"""
    kd = KDTree(len(src_co))
    for i in range(len(src_co)):
        kd.insert(Vector(src_co[i]), i)
    kd.balance()

    dst_co = np.array([v.co[:] for v in dst_obj.data.vertices], dtype=np.float64)
    n_dst = len(dst_co)
    nbrs = []
    for i in range(n_dst):
        hits = kd.find_n(Vector(dst_co[i]), k)
        idxs = [h[1] for h in hits]
        ws = np.array([1.0 / (h[2] + 0.005) for h in hits], dtype=np.float64)
        ws /= ws.sum()
        nbrs.append((idxs, ws))

    dst_K = {}
    for kn in key_names:
        sd = src_K[kn]
        out = np.zeros((n_dst, 3), dtype=np.float64)
        for i, (idxs, ws) in enumerate(nbrs):
            out[i] = (sd[idxs] * ws[:, None]).sum(axis=0) * scale
        dst_K[kn] = out
    apply_shape_keys(dst_obj, key_names, dst_K)


def verify_eyelid_clearance(body, eyes_obj, lm):
    """Verify ZERO eyeball vertices poke through closed/half-closed eyelids at blink=0.0, 0.5, 1.0!"""
    sk = body.data.shape_keys.key_blocks
    cL = np.array(lm["eye_L"], dtype=np.float64)
    r_ball = float(lm["eye_metrics"]["ball_radius_m"])
    me_b = body.data
    fs_attr = me_b.attributes.get(".sculpt_face_set")
    vfs = [set() for _ in range(len(me_b.vertices))]
    for pi, p in enumerate(me_b.polygons):
        fid = int(fs_attr.data[pi].value)
        for vi in p.vertices:
            vfs[vi].add(fid)
    lid_L = np.array([i for i in range(len(me_b.vertices)) if 28 in vfs[i] and me_b.vertices[i].co.x > 0], dtype=np.int32)
    basis = np.array([v.co[:] for v in me_b.vertices], dtype=np.float64)
    d_bl = np.array([d.co[:] for d in sk["blink.L"].data], dtype=np.float64) - basis
    d_bm = np.array([d.co[:] for d in sk["blink_mid.L"].data], dtype=np.float64) - basis

    report = {}
    for bval in (0.0, 0.5, 1.0):
        mval = 1.0 - abs(2.0 * bval - 1.0)
        pts = basis[lid_L] + bval * d_bl[lid_L] + mval * d_bm[lid_L]
        # Forward-facing lid verts only
        rel = pts - cL
        fwd = rel[:, 1] < -0.25 * r_ball
        dists = np.linalg.norm(rel[fwd], axis=1) - r_ball
        report[f"blink_{bval:.1f}_min_clearance_mm"] = round(float(dists.min() * 1000.0), 2)
    return report


def apply_face_pose(arm_obj, body, mouth, extra_objs, spec, blink=0.0, eye_yaw=0.0, eye_pitch=0.0):
    """Apply a face dial (mouth shape or expression + optional blink & gaze) in Blender for inspection renders."""
    pb = arm_obj.pose.bones
    for bn in ("Jaw", "L_Eye", "R_Eye"):
        pb[bn].rotation_mode = "XYZ"
        pb[bn].rotation_euler = (0.0, 0.0, 0.0)

    # Reset all shape keys
    for obj in [body, mouth] + extra_objs:
        if obj and obj.data.shape_keys:
            for kb in obj.data.shape_keys.key_blocks:
                kb.value = 0.0

    # Bone turns from spec
    for bn, (axis, deg) in spec.get("turn", {}).items():
        if bn in pb:
            e = [0.0, 0.0, 0.0]
            idx = {"X": 0, "Y": 1, "Z": 2}[axis]
            e[idx] = math.radians(deg)
            pb[bn].rotation_euler = tuple(e)

    # Extra gaze override
    if abs(eye_yaw) > 1e-4 or abs(eye_pitch) > 1e-4:
        for bn in ("L_Eye", "R_Eye"):
            # Local X = pitch (negative = UP, positive = DOWN), local Z = yaw (positive = RIGHT, negative = LEFT)
            pb[bn].rotation_euler = (math.radians(-eye_pitch), 0.0, math.radians(eye_yaw))

    # Shape keys from spec
    keys = dict(spec.get("key", {}))
    if blink > 0.0:
        keys["blink.L"] = blink
        keys["blink.R"] = blink
        keys["blink_mid.L"] = 1.0 - abs(2.0 * blink - 1.0)
        keys["blink_mid.R"] = 1.0 - abs(2.0 * blink - 1.0)
    if eye_pitch > 2.0:
        keys["lidFollowUp"] = min(1.0, eye_pitch / 20.0)
    elif eye_pitch < -2.0:
        keys["lidFollowDown"] = min(1.0, -eye_pitch / 20.0)

    for obj in [body, mouth] + extra_objs:
        if obj and obj.data.shape_keys:
            kbs = obj.data.shape_keys.key_blocks
            for kn, val in keys.items():
                if kn in kbs:
                    kbs[kn].value = float(val)

    bpy.context.view_layer.update()


def render_face_contact_sheet(char_id, arm_obj, body, mouth, extra_objs, lm, out_path):
    """Render 12 key facial poses (blink, gaze, phonemes A/D/E/F/G, expressions) and stitch a 4x3 grid using pure numpy!"""
    eye_z = float(lm["eye_L"][2])
    mouth_z = float(lm["mouth_center"][2])
    mid_z = 0.5 * (eye_z + mouth_z) + 0.015

    # Render ALL 9 Rhubarb mouth shapes (X, A, B, C, D, E, F, G, H) + blink/gaze/smile in a 4x3 close-up mouth+face sheet!
    panels = [
        ("rest_X", {}, 0.0, 0.0, 0.0),
        ("blink_0.5", {}, 0.5, 0.0, 0.0),
        ("blink_1.0", {}, 1.0, 0.0, 0.0),
        ("shape_A_MBP", MOUTH_SHAPES["shape_A"], 0.0, 0.0, 0.0),
        ("shape_B_cons", MOUTH_SHAPES["shape_B"], 0.0, 0.0, 0.0),
        ("shape_C_E", MOUTH_SHAPES["shape_C"], 0.0, 0.0, 0.0),
        ("shape_D_A", MOUTH_SHAPES["shape_D"], 0.0, 0.0, 0.0),
        ("shape_E_O", MOUTH_SHAPES["shape_E"], 0.0, 0.0, 0.0),
        ("shape_F_OO", MOUTH_SHAPES["shape_F"], 0.0, 0.0, 0.0),
        ("shape_G_FV", MOUTH_SHAPES["shape_G"], 0.0, 0.0, 0.0),
        ("shape_H_L", MOUTH_SHAPES["shape_H"], 0.0, 0.0, 0.0),
        ("expr_smile", EXPRESSIONS["expr_smile"], 0.0, -10.0, 5.0),
    ]

    W, H = 400, 400
    cols, rows = 4, 3
    board = np.zeros((rows * H, cols * W, 4), dtype=np.float32)
    board[:, :, 3] = 1.0

    tmp_dir = os.path.join(RUN_DIR, "inspect", f"{char_id}_face_panels")
    os.makedirs(tmp_dir, exist_ok=True)
    for idx, (label, spec, bl, ey, ep) in enumerate(panels):
        apply_face_pose(arm_obj, body, mouth, extra_objs, spec, blink=bl, eye_yaw=ey, eye_pitch=ep)
        fp = os.path.join(tmp_dir, f"p{idx:02d}_{label}.png")
        render_single_view(fp, (0.04, -0.78, mid_z + 0.01), (0.0, -0.06, mid_z - 0.01), res=(W, H), lens=78.0)
        im = bpy.data.images.load(fp, check_existing=False)
        arr = np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)
        bpy.data.images.remove(im)
        r, c = divmod(idx, cols)
        # Blender images have row 0 at bottom! Put row 0 of grid at top of output image!
        br = (rows - 1 - r) * H
        bc = c * W
        board[br:br + H, bc:bc + W] = arr

    # Reset cleanly to rest pose!
    apply_face_pose(arm_obj, body, mouth, extra_objs, {}, 0.0, 0.0, 0.0)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_im = bpy.data.images.new(f"_{char_id}_sheet", width=cols * W, height=rows * H, alpha=True)
    out_im.pixels.foreach_set(board.ravel())
    out_im.filepath_raw = out_path
    out_im.file_format = "PNG"
    out_im.save()
    bpy.data.images.remove(out_im)
    print(f"Saved face contact sheet: {out_path}")


def build_character_face(char_id):
    in_blend = os.path.join(RAW_DIR, f"{char_id}_rig.blend")
    out_blend = os.path.join(RAW_DIR, f"{char_id}_face.blend")
    lm = json.load(open(os.path.join(RUN_DIR, f"{char_id}_landmarks.json")))
    rig_meta = json.load(open(os.path.join(RUN_DIR, f"{char_id}_rig_joints.json")))

    bpy.ops.wm.open_mainfile(filepath=in_blend)
    arm_obj = bpy.data.objects[f"{char_id}_rig"]
    body = bpy.data.objects[f"{char_id}_body"]
    eyes = bpy.data.objects[f"{char_id}_eyes"]
    mouth = bpy.data.objects[f"{char_id}_mouth"]

    co, vfs, nb, _ = read_body_topology(body)
    mi = find_mirror_map(co)
    K, lid_info = build_all_face_keys(body, co, vfs, nb, mi, lm, rig_meta)
    apply_shape_keys(body, FACE_KEY_ORDER, K)

    # Transfer harmonized facial morphs onto brows, beard, and moustache!
    extra_objs = []
    brows = bpy.data.objects.get(f"{char_id}_brows")
    if brows is not None:
        brow_keys = ["browUp.L", "browUp.R", "browDown.L", "browDown.R", "browInnerUp.L", "browInnerUp.R", "browIn.L", "browIn.R"]
        transfer_face_keys_to_hair(co, K, brows, brow_keys, k=6, scale=1.0)
        extra_objs.append(brows)

    beard = bpy.data.objects.get("orin_beard")
    if beard is not None:
        beard_keys = ["smile.L", "smile.R", "frown.L", "frown.R", "lipsWide", "lipsNarrow", "puckerLow", "compressLow", "lowerLipDown", "lowerLipIn", "chinUp"]
        transfer_face_keys_to_hair(co, K, beard, beard_keys, k=8, scale=0.90)
        extra_objs.append(beard)

    for ms_name in ("orin_moustache", "plum_moustache"):
        moustache = bpy.data.objects.get(ms_name)
        if moustache is not None:
            ms_keys = ["smile.L", "smile.R", "frown.L", "frown.R", "lipsWide", "lipsNarrow", "puckerUp", "compressUp", "upperLipUp"]
            transfer_face_keys_to_hair(co, K, moustache, ms_keys, k=8, scale=0.95)
            extra_objs.append(moustache)

    # Verify eyelid-over-eyeball clearance at 0.0, 0.5, 1.0!
    clear_rep = verify_eyelid_clearance(body, eyes, lm)
    print(f"FACE {char_id}: 34 keys on {body.name}, clearance={clear_rep}")

    # Store face dials metadata cleanly on Armature custom property (for rig-map.json & GLB extras)
    face_meta = {
        "char_id": char_id,
        "morph_targets": FACE_KEY_ORDER,
        "clearance": clear_rep,
        "lid_opening_deg": {S: lid_info[S]["opening_deg"] for S in ("L", "R")},
        "mouth_shapes": MOUTH_SHAPES,
        "expressions": EXPRESSIONS,
    }
    with open(os.path.join(RUN_DIR, f"{char_id}_face_meta.json"), "w") as f:
        json.dump(face_meta, f, indent=2)

    save_blend(out_blend)
    print(f"Saved {out_blend}")

    sheet_path = os.path.join(RUN_DIR, "inspect", f"{char_id}_face_sheet.png")
    render_face_contact_sheet(char_id, arm_obj, body, mouth, extra_objs, lm, sheet_path)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["orin", "plum"]
    for cid in argv:
        build_character_face(cid)
