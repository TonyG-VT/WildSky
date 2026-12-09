"""build_plum.py: Build Plum (the 45-year-old jolly baker, 1.56 m with baker's cap) from CC0
GEO-body_male_stylized, with round rosy flour-dusted face, warm 3D hazel eyes, mouth interior,
curly chestnut hair + forehead swirl curl + bushy baker's moustache + brows, puffy pleated cream
baker's cap, cream rolled-sleeve collared shirt, twin-crimson-striped baker's apron with waist
bow + double pocket bearing a white flour handprint, turned wooden rolling pin, folded waffle-weave
shoulder towel with twin red hem stripes, sturdy brown trousers, and wide worn leather clogs.

Usage:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_plum.py
"""
import os
import sys
import math
import json
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from common import (
    RAW_DIR, RUN_DIR, REF_PLUM, clear_scene, save_blend, smoothstep, gaussian_1d,
    fbm_2d, value_noise_2d, height_to_normal, save_rgba_image,
    make_pbr_material, make_fabric_textures, make_leather_textures, make_hair_textures,
    smart_unwrap, set_smooth, create_tapered_strand, create_tube_from_points,
    render_character_sheet
)
from reshape_body import (
    load_base_body, reshape_for_character, bake_procedural_skin_textures,
    FS_HEAD, FS_NECK, FS_CHEST, FS_BELLY, FS_SHOULDER, FS_UPPERARM, FS_FOREARM,
    FS_HAND, FS_THIGH, FS_CALF, FS_FOOT
)
from face_parts import build_real_eyes, build_mouth_interior
from build_orin import _make_mesh_obj, _apply_modifier, _extract_body_shell, _build_head_bvh


def _plum_torso_radii(co, vfs, z_min, z_max, n_z=32):
    """Measure smooth symmetric barrel-torso (cy, rx, ry_front, ry_back) vs Z for Plum's apron & belly."""
    mask = np.array([
        bool(vfs[i] & (FS_CHEST | FS_BELLY | FS_THIGH | FS_CALF | FS_SHOULDER)) and abs(co[i, 0]) < 0.28
        for i in range(len(co))
    ])
    pts = co[mask]
    zs = np.linspace(z_min, z_max, n_z)
    cy = np.zeros(n_z)
    rx = np.zeros(n_z)
    ry_f = np.zeros(n_z)
    ry_b = np.zeros(n_z)
    for iz, z in enumerate(zs):
        band = pts[np.abs(pts[:, 2] - z) < 0.05]
        if len(band) < 6:
            band = pts[np.abs(pts[:, 2] - z) < 0.12]
        cy[iz] = float(0.5 * (np.percentile(band[:, 1], 10) + np.percentile(band[:, 1], 90)))
        rx[iz] = float(np.percentile(np.abs(band[:, 0]), 95))
        ry_f[iz] = float(cy[iz] - np.percentile(band[:, 1], 4))
        ry_b[iz] = float(np.percentile(band[:, 1], 96) - cy[iz])
    for _ in range(8):
        for arr in (cy, rx, ry_f, ry_b):
            tmp = arr.copy()
            tmp[1:-1] = 0.25 * arr[:-2] + 0.50 * arr[1:-1] + 0.25 * arr[2:]
            arr[:] = tmp
    return zs, cy, rx, ry_f, ry_b


def make_plum_apron_textures(tex_dir, size=1024):
    """Create Plum's signature cream apron with crisp paired thin crimson-rust stripes + light flour dust!"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=12, octaves=4, seed=41)
    # Fine woven canvas grain
    wx = np.sin(xx * 2.0 * math.pi * 220.0)
    wy = np.sin(yy * 2.0 * math.pi * 220.0)
    weave = 0.5 + 0.5 * (0.5 * wx + 0.5 * wy)

    # Paired thin crimson stripes repeating every 1/11 across U (matching plum.jpg's double thin red stripe!)
    period = 1.0 / 12.0
    phase = (xx % period) / period  # 0..1 within each repeat
    s1 = smoothstep(np.abs(phase - 0.16), 0.060, 0.028)
    s2 = smoothstep(np.abs(phase - 0.30), 0.060, 0.028)
    stripe = np.clip(s1 + s2, 0.0, 1.0)

    cream = np.array([0.89, 0.83, 0.74], dtype=np.float32)
    red = np.array([0.62, 0.21, 0.20], dtype=np.float32)
    flour = np.array([0.97, 0.96, 0.93], dtype=np.float32)

    # Subtle authentic flour smudge patches on lower apron & mid-bib
    fl_noise = fbm_2d(size, size, base_scale=18, octaves=4, seed=42)
    fl1 = np.exp(-0.5 * (((xx - 0.34) / 0.07) ** 2 + ((yy - 0.22) / 0.09) ** 2))
    fl2 = np.exp(-0.5 * (((xx - 0.64) / 0.06) ** 2 + ((yy - 0.64) / 0.07) ** 2))
    fl_m = np.clip((fl1 + fl2) * smoothstep(fl_noise, 0.38, 0.72) * 0.78, 0.0, 0.78)

    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        v = cream[c] * (1.0 - stripe) + red[c] * stripe
        v = v * (0.94 + 0.08 * fbm + 0.03 * (weave - 0.5))
        v = v * (1.0 - fl_m) + flour[c] * fl_m
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.92 + 0.08 * weave, 0.0, 1.0)
    orm[:, :, 1] = np.clip(0.84 + 0.05 * (fbm - 0.5) + 0.10 * fl_m, 0.5, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.16 * weave + 0.08 * fbm, strength=1.1)

    c_img = save_rgba_image("plum_apron_color", col, os.path.join(tex_dir, "plum_apron_color.png"), "sRGB")
    o_img = save_rgba_image("plum_apron_orm", orm, os.path.join(tex_dir, "plum_apron_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_apron_normal", nrm, os.path.join(tex_dir, "plum_apron_normal.png"), "Non-Color")
    return make_pbr_material("plum_apron_mat", (0.86, 0.80, 0.70), 0.84, 0.0, c_img, o_img, n_img, 0.42)


def make_plum_pocket_textures(tex_dir, size=512):
    """Create Plum's double front apron pocket texture: cream canvas, center divider stitch,
    top stitched border, and the iconic crisp WHITE FLOUR HANDPRINT on his left (+X) pocket!
    """
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=14, octaves=4, seed=45)
    weave = 0.5 + 0.25 * (np.sin(xx * 2.0 * math.pi * 160.0) + np.sin(yy * 2.0 * math.pi * 160.0))

    cream = np.array([0.87, 0.81, 0.71], dtype=np.float32)
    stitch_col = np.array([0.58, 0.50, 0.40], dtype=np.float32)
    flour = np.array([0.98, 0.97, 0.95], dtype=np.float32)

    # Center vertical stitch + top & bottom hem stitches
    center_seam = smoothstep(np.abs(xx - 0.50), 0.012, 0.004)
    top_hem = smoothstep(np.abs(yy - 0.92), 0.014, 0.005)
    bot_hem = smoothstep(np.abs(yy - 0.05), 0.014, 0.005)
    stitch = np.clip(center_seam + top_hem + bot_hem, 0.0, 1.0) * 0.65

    # Paint a charming, recognizable WHITE FLOUR HANDPRINT on the right half of UV (Plum's left +X pocket!)
    # Palm centered at (0.74, 0.42), tilted slightly left like a right/left hand patting the pocket!
    hx, hy = 0.74, 0.40
    ang_h = math.radians(14.0)
    ca, sa = math.cos(ang_h), math.sin(ang_h)
    lx = (xx - hx) * ca - (yy - hy) * sa
    ly = (xx - hx) * sa + (yy - hy) * ca

    # Palm oval
    palm = np.exp(-0.5 * ((lx / 0.082) ** 2 + ((ly + 0.02) / 0.095) ** 2))
    # Slight hollow in palm center like a real flour handprint!
    hollow = 1.0 - 0.35 * np.exp(-0.5 * ((lx / 0.036) ** 2 + ((ly + 0.01) / 0.040) ** 2))
    hand = palm * hollow

    # 5 flour fingers fanning upward from the palm!
    finger_specs = [
        # (x0, y0, x1, y1, rad)
        (-0.088, -0.015, -0.145, 0.095, 0.022),  # thumb
        (-0.056,  0.072, -0.072, 0.228, 0.019),  # index
        (-0.010,  0.088, -0.008, 0.258, 0.020),  # middle
        ( 0.038,  0.080,  0.054, 0.238, 0.019),  # ring
        ( 0.078,  0.058,  0.112, 0.184, 0.017),  # pinky
    ]
    for x0, y0, x1, y1, fr in finger_specs:
        vx, vy = x1 - x0, y1 - y0
        l2 = vx * vx + vy * vy + 1e-8
        t = np.clip(((lx - x0) * vx + (ly - y0) * vy) / l2, 0.0, 1.0)
        dx = lx - (x0 + t * vx)
        dy = ly - (y0 + t * vy)
        d = np.hypot(dx, dy)
        hand = np.maximum(hand, smoothstep(d, fr * 1.15, fr * 0.55))

    # Give handprint dusty organic flour texture!
    fl_tex = fbm_2d(size, size, base_scale=28, octaves=3, seed=46)
    handprint = np.clip(smoothstep(hand, 0.32, 0.72) * (0.68 + 0.42 * fl_tex), 0.0, 0.92)
    # Extra light flour dusting near bottom corners
    dust = np.exp(-0.5 * (((xx - 0.26) / 0.14) ** 2 + ((yy - 0.22) / 0.12) ** 2)) * smoothstep(fl_tex, 0.45, 0.80) * 0.30
    fl_tot = np.clip(handprint + dust, 0.0, 0.92)

    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        v = cream[c] * (0.94 + 0.08 * fbm + 0.03 * (weave - 0.5))
        v = v * (1.0 - stitch) + stitch_col[c] * stitch
        v = v * (1.0 - fl_tot) + flour[c] * fl_tot
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.92 + 0.08 * weave - 0.15 * stitch, 0.2, 1.0)
    orm[:, :, 1] = np.clip(0.84 + 0.12 * fl_tot, 0.5, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.15 * weave - 0.25 * stitch, strength=1.2)

    c_img = save_rgba_image("plum_pocket_color", col, os.path.join(tex_dir, "plum_pocket_color.png"), "sRGB")
    o_img = save_rgba_image("plum_pocket_orm", orm, os.path.join(tex_dir, "plum_pocket_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_pocket_normal", nrm, os.path.join(tex_dir, "plum_pocket_normal.png"), "Non-Color")
    return make_pbr_material("plum_pocket_mat", (0.87, 0.81, 0.71), 0.85, 0.0, c_img, o_img, n_img, 0.45)


def make_plum_towel_textures(tex_dir, size=512):
    """Cream waffle-weave kitchen towel with twin thin crimson border stripes near the hem (matching plum.jpg!)."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=14, octaves=3, seed=47)
    # Chunky tactile waffle weave grid!
    wx = np.power(0.5 + 0.5 * np.cos(xx * 2.0 * math.pi * 64.0), 1.4)
    wy = np.power(0.5 + 0.5 * np.cos(yy * 2.0 * math.pi * 64.0), 1.4)
    waffle = wx * wy

    # Twin thin crimson stripes near both ends (yy near 0.12 & 0.88)
    st_bot = smoothstep(np.abs(yy - 0.12), 0.020, 0.008) + smoothstep(np.abs(yy - 0.16), 0.014, 0.006)
    st_top = smoothstep(np.abs(yy - 0.88), 0.020, 0.008) + smoothstep(np.abs(yy - 0.84), 0.014, 0.006)
    stripe = np.clip(st_bot + st_top, 0.0, 1.0)

    cream = np.array([0.86, 0.79, 0.69], dtype=np.float32)
    red = np.array([0.58, 0.21, 0.21], dtype=np.float32)

    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        v = cream[c] * (1.0 - stripe) + red[c] * stripe
        v = v * (0.88 + 0.16 * waffle + 0.06 * (fbm - 0.5))
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.78 + 0.22 * waffle, 0.0, 1.0)
    orm[:, :, 1] = np.clip(0.90 - 0.06 * waffle, 0.5, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.40 * waffle, strength=2.0)

    c_img = save_rgba_image("plum_towel_color", col, os.path.join(tex_dir, "plum_towel_color.png"), "sRGB")
    o_img = save_rgba_image("plum_towel_orm", orm, os.path.join(tex_dir, "plum_towel_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_towel_normal", nrm, os.path.join(tex_dir, "plum_towel_normal.png"), "Non-Color")
    return make_pbr_material("plum_towel_mat", (0.84, 0.77, 0.67), 0.88, 0.0, c_img, o_img, n_img, 0.65)


def make_wood_material(tex_dir, size=512):
    """Turned beechwood material for Plum's rolling pin."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=8, octaves=4, seed=49)
    grain = 0.5 + 0.5 * np.sin((xx * 24.0 + 2.5 * fbm) * math.pi)
    base = np.array([0.62, 0.42, 0.25], dtype=np.float32)
    dark = np.array([0.44, 0.28, 0.16], dtype=np.float32)
    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        col[:, :, c] = np.clip(dark[c] * (1.0 - grain) + base[c] * grain + 0.04 * (fbm - 0.5), 0.0, 1.0)
    col[:, :, 3] = 1.0
    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = 1.0
    orm[:, :, 1] = np.clip(0.52 + 0.14 * (1.0 - grain), 0.35, 0.78)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.20 * grain, strength=1.1)
    c_img = save_rgba_image("plum_wood_color", col, os.path.join(tex_dir, "plum_wood_color.png"), "sRGB")
    o_img = save_rgba_image("plum_wood_orm", orm, os.path.join(tex_dir, "plum_wood_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_wood_normal", nrm, os.path.join(tex_dir, "plum_wood_normal.png"), "Non-Color")
    return make_pbr_material("plum_wood_mat", (0.58, 0.38, 0.22), 0.54, 0.0, c_img, o_img, n_img, 0.40)


def build_plum_trousers(body, vfs, lm, mat):
    """Sturdy wide straight-leg warm brown baker's canvas trousers with soft cuff fold near clogs."""
    ankle_z = lm["ankle_L"][2] + 0.012
    waist_z = lm["crotch_z"] + 0.24
    obj = _extract_body_shell(
        body, vfs, FS_THIGH | FS_CALF | FS_BELLY,
        "plum_trousers", offset=0.013, z_min=ankle_z, z_max=waist_z,
        smooth_iters=4, solidify=0.004, mat=mat
    )
    me = obj.data
    knee_z = lm["knee_L"][2]
    for v in me.vertices:
        t = float(smoothstep(v.co.z, knee_z + 0.10, ankle_z))
        if t > 0.001:
            cx = 0.132 if v.co.x > 0 else -0.132
            dx = v.co.x - cx
            dy = v.co.y
            r = math.hypot(dx, dy)
            # Sturdy baker trouser leg (wide straight fall + soft cuff bunch above clogs!)
            bunch = 1.0 + 0.06 * math.sin(t * math.pi * 3.0) * t
            min_r = (0.088 - 0.008 * t) * bunch
            if 0.010 < r < min_r:
                s = min_r / r
                blend = 0.85 * t
                v.co.x = cx + dx * (1.0 + blend * (s - 1.0))
                v.co.y = dy * (1.0 + blend * (s - 1.0))
    me.update()
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_plum_clogs(lm, mat_leather, mat_sole):
    """Wide chunky rounded worn brown leather baker's clogs with flat soles at Z=0 and instep collar strap."""
    fb = lm["foot_L_bbox"]
    cx = 0.5 * (fb["min"][0] + fb["max"][0])
    y_back = fb["max"][1] + 0.018
    y_front = fb["min"][1] - 0.028
    foot_len = y_back - y_front
    foot_w = (fb["max"][0] - fb["min"][0]) * 0.62

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def build_one_clog(side):
        sx = cx * side
        n_u = 20
        n_v = 18
        sole_h = 0.020
        heel_h = 0.032
        ankle_h = 0.112

        rings = []
        for iu in range(n_u):
            t = iu / (n_u - 1)
            y = y_back - t * foot_len
            # Chunky wide rounded toe box (wider than Orin's dress Oxford!)
            w_prof = 0.82 + 0.30 * math.sin(min(1.0, t * 1.08) * math.pi)
            if t > 0.72:
                w_prof *= math.sqrt(max(0.06, 1.0 - ((t - 0.72) / 0.28) ** 2.2))
            if t < 0.14:
                w_prof *= math.sqrt(max(0.24, 1.0 - ((0.14 - t) / 0.14) ** 2.0))
            hw = foot_w * w_prof

            # Tall chunky clog dome over forefoot & instep!
            if t < 0.36:
                h_top = ankle_h * (0.94 + 0.06 * math.cos((t / 0.36) * math.pi))
            else:
                tt = (t - 0.36) / 0.64
                h_top = ankle_h * (1.0 - 0.36 * smoothstep(tt, 0.0, 0.58)) * math.sqrt(max(0.14, 1.0 - max(0.0, (tt - 0.58) / 0.42) ** 2.2))
                h_top = max(sole_h + 0.028, h_top)

            z_base = heel_h if t < 0.28 else sole_h + (heel_h - sole_h) * (1.0 - smoothstep(t, 0.28, 0.38))
            ring = []
            for iv in range(n_v):
                ang = (iv / n_v) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                x = sx + ca * hw
                if sa >= 0:
                    z = z_base + (h_top - z_base) * (sa ** 0.68)
                else:
                    z = z_base + 0.005 * sa
                ring.append(bm.verts.new((x, y, z)))
            rings.append((ring, t))

        upper_faces = []
        for i in range(n_u - 1):
            r0, t0 = rings[i]
            r1, t1 = rings[i + 1]
            for j in range(n_v):
                j2 = (j + 1) % n_v
                f = bm.faces.new([r0[j], r1[j], r1[j2], r0[j2]])
                f.smooth = True
                f.material_index = 0
                for lp, (uu, vv) in zip(f.loops, [(j / n_v, t0), (j / n_v, t1), ((j + 1) / n_v, t1), ((j + 1) / n_v, t0)]):
                    lp[uv].uv = (uu, vv)
                upper_faces.append(f)
        f_heel = bm.faces.new(rings[0][0]); f_heel.smooth = True; f_heel.material_index = 0
        f_toe = bm.faces.new(rings[-1][0][::-1]); f_toe.smooth = True; f_toe.material_index = 0
        upper_faces.extend([f_heel, f_toe])
        bmesh.ops.recalc_face_normals(bm, faces=upper_faces)

        # Thick sturdy clog sole + block heel (dead flat on Z = 0.000!)
        n_s = 24
        sole_top_ring = []
        sole_bot_ring = []
        for k in range(n_s):
            ang = 2.0 * math.pi * k / n_s
            ca, sa = math.cos(ang), math.sin(ang)
            t_along = 0.5 - 0.5 * sa
            y = y_back - t_along * (foot_len + 0.010) + 0.005
            w_s = (foot_w * 1.09) * (0.86 + 0.18 * math.sin(t_along * math.pi))
            x = sx + ca * w_s
            z_bot = 0.0 if (t_along < 0.28 or t_along > 0.44) else 0.005 * math.sin(((t_along - 0.28) / 0.16) * math.pi)
            z_top = (heel_h + 0.004) if t_along < 0.30 else (sole_h + 0.005)
            sole_bot_ring.append(bm.verts.new((x, y, z_bot)))
            sole_top_ring.append(bm.verts.new((x, y, z_top)))
        sole_faces = []
        for k in range(n_s):
            k2 = (k + 1) % n_s
            f = bm.faces.new([sole_bot_ring[k], sole_bot_ring[k2], sole_top_ring[k2], sole_top_ring[k]])
            f.smooth = False
            f.material_index = 1
            sole_faces.append(f)
        f_sb = bm.faces.new(sole_bot_ring[::-1]); f_sb.material_index = 1
        f_st = bm.faces.new(sole_top_ring); f_st.material_index = 1
        sole_faces.extend([f_sb, f_st])
        bmesh.ops.recalc_face_normals(bm, faces=sole_faces)

        # Classic baker's clog raised leather instep seam / strap across the vamp!
        y_st = y_back - 0.42 * foot_len
        pts = []
        for k in range(11):
            th = math.pi * (k / 10.0)
            pts.append((sx + math.cos(th) * (foot_w * 1.04), y_st - math.sin(th) * 0.012, sole_h + 0.018 + math.sin(th) * (ankle_h - sole_h - 0.022)))
        for f in create_tube_from_points(bm, pts, (0.0055, 0.009), sides=8, cap_ends=True, uv_layer=uv):
            f.material_index = 0

    build_one_clog(1.0)
    build_one_clog(-1.0)

    obj = _make_mesh_obj("plum_shoes", bm)
    obj.data.materials.append(mat_leather)
    obj.data.materials.append(mat_sole)
    smart_unwrap(obj, angle_limit=55.0)
    return obj


def build_plum_shirt(body, vfs, lm, mat_shirt, mat_button):
    """Cream linen work shirt with folded open V-collar, horn button, and thick chunky rolled sleeves."""
    el_z = lm["elbow_L"][2]
    nk_z = lm["neck_base"][2]
    waist_z = lm["crotch_z"] + 0.14
    cuff_z = el_z - 0.022

    obj = _extract_body_shell(
        body, vfs, FS_CHEST | FS_SHOULDER | FS_UPPERARM | FS_FOREARM | FS_BELLY | FS_NECK,
        "plum_shirt", offset=0.010, z_min=waist_z, z_max=nk_z + 0.020,
        smooth_iters=9, solidify=0.0032, mat=mat_shirt
    )
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    del_f = [f for f in bm.faces if abs(f.calc_center_median().x) > 0.21 and f.calc_center_median().z < cuff_z]
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    nk = np.array(lm["neck_base"])
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    uv = bm.loops.layers.uv.verify()

    co = np.array([v.co[:] for v in body.data.vertices])
    # Thick chunky rolled sleeves around Plum's burly baker forearms!
    for side in (1.0, -1.0):
        arm_pts = co[[i for i in range(len(co)) if (vfs[i] & (FS_UPPERARM | FS_FOREARM)) and co[i, 0] * side > 0.18]]
        near = arm_pts[np.abs(arm_pts[:, 2] - (cuff_z + 0.018)) < 0.035]
        if len(near) == 0:
            near = arm_pts[np.abs(arm_pts[:, 2] - el_z) < 0.05]
        c_arm = near.mean(axis=0)
        sh = np.array([lm["shoulder_L"][0] * side, lm["shoulder_L"][1], lm["shoulder_L"][2]])
        wr = np.array([lm["wrist_L"][0] * side, lm["wrist_L"][1], lm["wrist_L"][2]])
        axis = wr - sh; axis /= np.linalg.norm(axis)
        u_ax = np.cross(axis, np.array([0.0, 1.0, 0.0])); u_ax /= np.linalg.norm(u_ax)
        v_ax = np.cross(axis, u_ax); v_ax /= np.linalg.norm(v_ax)
        r_arm = float(np.percentile(np.linalg.norm((near - c_arm) - ((near - c_arm) @ axis)[:, None] * axis, axis=1), 95))
        for dz_off, rad_boost, tube_r in [(0.0, 0.017, 0.019), (0.028, 0.015, 0.016)]:
            rc = c_arm - axis * dz_off
            ring_pts = [rc + (u_ax * math.cos(2 * math.pi * k / 24) + v_ax * math.sin(2 * math.pi * k / 24)) * (r_arm + rad_boost) for k in range(24)]
            for f in create_tube_from_points(bm, ring_pts, (tube_r * 0.85, tube_r * 1.15), sides=12, closed_ring=True, uv_layer=uv):
                f.material_index = 0

    # Crisp folded pointed linen shirt collar framing open V-neck & horn button (matching plum.jpg!)
    nk_r = 0.088
    col_pts = []
    for k in range(28):
        ang = -math.pi / 2.0 + math.pi * 0.22 + (k / 27.0) * (2.0 * math.pi - math.pi * 0.44)
        col_pts.append((math.cos(ang) * nk_r, nk[1] + math.sin(ang) * (nk_r * 0.96) + 0.004, nk[2] + 0.016))
    for f in create_tube_from_points(bm, col_pts, (0.015, 0.024), sides=10, closed_ring=False, cap_ends=True, uv_layer=uv):
        f.material_index = 0
    # Two pointed front collar lapels lying cleanly on chest beside the V-opening!
    for side in (1.0, -1.0):
        flap_pts = [
            (0.056 * side, nk[1] - 0.064, nk[2] + 0.022),
            (0.072 * side, nk[1] - 0.092, nk[2] - 0.004),
            (0.088 * side, nk[1] - 0.112, nk[2] - 0.026),
        ]
        for f in create_tapered_strand(bm, flap_pts, [0.024, 0.032, 0.012], sides=8, flat_ratio=0.30, uv_layer=uv):
            f.material_index = 0

    # Small brown horn shirt button clearly visible on chest placket just below open V!
    ret = bmesh.ops.create_uvsphere(
        bm, u_segments=12, v_segments=8, radius=1.0,
        matrix=Matrix.Translation((-0.014, nk[1] - 0.114, nk[2] - 0.056)) @ Matrix.Diagonal((0.008, 0.0045, 0.008, 1.0))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True
            f.material_index = 1

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.append(mat_button)
    set_smooth(obj)
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_plum_apron_and_props(body, shirt, vfs, lm, mat_apron, mat_pocket, mat_red_strap, mat_towel, mat_wood):
    """Build Plum's iconic baker's kit:
    1. plum_apron: twin-crimson-striped full bib apron, crimson neck strap, striped waist sash + 3D tie bow!
    2. plum_apron_pocket: stitched double front patch pocket with white flour handprint on left (+X) side!
    3. plum_rolling_pin: turned wooden rolling pin tucked diagonally in right (-X) pocket (zero clipping)!
    4. plum_towel: folded cream waffle-weave oven cloth BVH-draped snugly onto left (+X) shoulder!
    """
    co = np.array([v.co[:] for v in body.data.vertices])
    z_hem = lm["knee_L"][2] + 0.005      # ~0.350 m
    z_waist = lm["crotch_z"] + 0.185     # ~0.780 m
    z_bib_top = lm["shoulder_L"][2] - 0.040  # ~1.065 m

    n_z = 30
    zs, cy_arr, rx_arr, ryf_arr, ryb_arr = _plum_torso_radii(co, vfs, z_hem, z_bib_top, n_z=n_z)

    # Smooth full jolly baker's apron envelope wrapping smoothly over belly & hips (ZERO poke-through!)
    rx_ap = np.zeros(n_z)
    ryf_ap = np.zeros(n_z)
    ryb_ap = np.zeros(n_z)
    for iz, z in enumerate(zs):
        t_low = float(smoothstep(z, z_waist, z_hem))
        t_hi = float(smoothstep(z, z_waist, z_bib_top))
        rx_target = 0.252 + 0.014 * t_low - 0.036 * t_hi
        ryf_target = 0.215 - 0.010 * t_low - 0.044 * t_hi
        rx_ap[iz] = max(rx_arr[iz] + 0.036, rx_target)
        ryf_ap[iz] = max(ryf_arr[iz] + 0.032, ryf_target)
        ryb_ap[iz] = max(ryb_arr[iz] + 0.026, 0.165)
    for _ in range(5):
        for arr in (rx_ap, ryf_ap, ryb_ap):
            tmp = arr.copy()
            tmp[1:-1] = 0.25 * arr[:-2] + 0.50 * arr[1:-1] + 0.25 * arr[2:]
            arr[:] = tmp

    def apron_front_y(z, x):
        cy = float(np.interp(z, zs, cy_arr))
        rx = float(np.interp(z, zs, rx_ap))
        ryf = float(np.interp(z, zs, ryf_ap))
        s = min(0.96, abs(x) / max(1e-5, rx))
        return float(cy - ryf * math.sqrt(max(0.02, 1.0 - s * s)))

    # Build BVH on plum_shirt so neck strap & shoulder towel hug the REAL shirt contour cleanly!
    bm_sh = bmesh.new()
    bm_sh.from_mesh(shirt.data)
    bm_sh.normal_update()
    bvh_shirt = BVHTree.FromBMesh(bm_sh)
    bm_sh.free()

    # --- 1. Striped Bib Apron Mesh ---
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    n_u = 36
    grid = []
    for iz, z in enumerate(zs):
        tz = (z - z_hem) / (z_bib_top - z_hem)
        cy = cy_arr[iz]
        rx = rx_ap[iz]
        ryf = ryf_ap[iz]
        t_bib = float(smoothstep(z, z_waist - 0.02, z_bib_top))
        half_span = math.radians(122.0 - 74.0 * (t_bib ** 0.85))
        row = []
        for iu in range(n_u):
            fu = iu / (n_u - 1)
            ang = -0.5 * math.pi + (2.0 * fu - 1.0) * half_span
            ca, sa = math.cos(ang), math.sin(ang)
            ry = ryf if sa < 0 else ryb_ap[iz]
            pleat = 0.005 * math.cos((2.0 * fu - 1.0) * 6.0 * math.pi) * float(smoothstep(z, z_waist, z_hem))
            px = ca * (rx + pleat)
            py = cy + sa * (ry + pleat)
            row.append(bm.verts.new((px, py, z)))
        grid.append((row, tz, half_span))

    for iz in range(n_z - 1):
        r0, tv0, hs0 = grid[iz]
        r1, tv1, hs1 = grid[iz + 1]
        for iu in range(n_u - 1):
            f = bm.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
            f.smooth = True
            f.material_index = 0
            for lp in f.loops:
                vco = lp.vert.co
                u_stripe = 0.5 + (vco.x / 0.54)
                v_stripe = (vco.z - z_hem) / (z_bib_top - z_hem)
                lp[uv].uv = (u_stripe, v_stripe)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_apron = _make_mesh_obj("plum_apron", bm, mat_apron)
    mod = obj_apron.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.0055
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj_apron, "Solidify")
    set_smooth(obj_apron)

    # Add Crimson Neck Strap (BVH-fitted proud of shirt!) + Striped Waist Sash & Sculpted 3D Bow!
    bm_st = bmesh.new()
    bm_st.from_mesh(obj_apron.data)
    uv_st = bm_st.loops.layers.uv.verify()

    nk = np.array(lm["neck_base"])
    bib_x = float(np.interp(z_bib_top, zs, rx_ap)) * math.sin(math.radians(46.0))
    bib_y = apron_front_y(z_bib_top, bib_x)

    def snap_shirt(pt, off=0.009):
        loc, nrm, _, _ = bvh_shirt.find_nearest(Vector(pt))
        if loc is None:
            return Vector(pt)
        return loc + nrm.normalized() * off

    strap_raw = [
        Vector(( bib_x, bib_y - 0.004, z_bib_top - 0.004)),
        snap_shirt(( bib_x * 0.85, bib_y - 0.04, z_bib_top + 0.048), 0.011),
        snap_shirt(( 0.095, nk[1] - 0.075, nk[2] - 0.010), 0.012),
        snap_shirt(( 0.092, nk[1] + 0.010, nk[2] + 0.018), 0.011),
        snap_shirt(( 0.000, nk[1] + 0.130, nk[2] + 0.020), 0.011),
        snap_shirt((-0.092, nk[1] + 0.010, nk[2] + 0.018), 0.011),
        snap_shirt((-0.095, nk[1] - 0.075, nk[2] - 0.010), 0.012),
        snap_shirt((-bib_x * 0.85, bib_y - 0.04, z_bib_top + 0.048), 0.011),
        Vector((-bib_x, bib_y - 0.004, z_bib_top - 0.004)),
    ]
    for f in create_tube_from_points(bm_st, strap_raw, (0.016, 0.0055), sides=8, closed_ring=False, cap_ends=True, uv_layer=uv_st):
        f.material_index = 1

    # Striped waist sash wrapping completely around the waist + front 3D tie bow!
    cy_w = float(np.interp(z_waist, zs, cy_arr))
    rx_w = float(np.interp(z_waist, zs, rx_ap)) + 0.008
    ryf_w = float(np.interp(z_waist, zs, ryf_ap)) + 0.008
    ryb_w = float(np.interp(z_waist, zs, ryb_ap)) + 0.008
    sash_pts = [
        (math.cos(2 * math.pi * k / 32) * rx_w,
         cy_w + math.sin(2 * math.pi * k / 32) * (ryf_w if math.sin(2 * math.pi * k / 32) < 0 else ryb_w),
         z_waist)
        for k in range(32)
    ]
    for f in create_tube_from_points(bm_st, sash_pts, (0.007, 0.016), sides=8, closed_ring=True, uv_layer=uv_st):
        f.material_index = 0

    bow_y = cy_w - ryf_w - 0.009
    ret = bmesh.ops.create_icosphere(
        bm_st, subdivisions=2, radius=1.0,
        matrix=Matrix.Translation((0.0, bow_y, z_waist)) @ Matrix.Diagonal((0.020, 0.014, 0.020, 1.0))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True
            f.material_index = 0

    for side in (1.0, -1.0):
        loop_pts = [
            (0.0, bow_y, z_waist + 0.005),
            (0.036 * side, bow_y - 0.012, z_waist + 0.014),
            (0.068 * side, bow_y - 0.008, z_waist - 0.004),
            (0.044 * side, bow_y - 0.002, z_waist - 0.024),
            (0.0, bow_y, z_waist - 0.006),
        ]
        for f in create_tube_from_points(bm_st, loop_pts, (0.011, 0.0065), sides=8, closed_ring=False, uv_layer=uv_st):
            f.material_index = 0
        tail_pts = [
            (0.008 * side, bow_y - 0.003, z_waist - 0.008),
            (0.022 * side, bow_y - 0.012, z_waist - 0.042),
            (0.030 * side, bow_y - 0.008, z_waist - 0.088),
        ]
        for f in create_tapered_strand(bm_st, tail_pts, [0.010, 0.013, 0.011], sides=8, flat_ratio=0.35, uv_layer=uv_st):
            f.material_index = 0

    bm_st.to_mesh(obj_apron.data)
    bm_st.free()
    obj_apron.data.materials.append(mat_red_strap)
    set_smooth(obj_apron)

    # --- 2. Stitched Double Front Patch Pocket with WHITE FLOUR HANDPRINT ---
    bm_pk = bmesh.new()
    uv_pk = bm_pk.loops.layers.uv.new("UVMap")
    pk_z0, pk_z1 = 0.545, 0.720
    pk_span = math.radians(40.0)
    n_pu, n_pv = 18, 10
    pgrid = []
    for iv in range(n_pv):
        fv = iv / (n_pv - 1)
        z = pk_z0 + fv * (pk_z1 - pk_z0)
        cy = float(np.interp(z, zs, cy_arr))
        rx = float(np.interp(z, zs, rx_ap)) + 0.009
        ryf = float(np.interp(z, zs, ryf_ap)) + 0.009
        row = []
        for iu in range(n_pu):
            fu = iu / (n_pu - 1)
            ang = -0.5 * math.pi + (2.0 * fu - 1.0) * pk_span
            pouch = 0.009 * math.sin(fv * math.pi) * abs(math.sin(fu * 2.0 * math.pi))
            px = math.cos(ang) * (rx + pouch)
            py = cy + math.sin(ang) * (ryf + pouch)
            row.append(bm_pk.verts.new((px, py, z)))
        pgrid.append((row, fv))
    for iv in range(n_pv - 1):
        r0, fv0 = pgrid[iv]
        r1, fv1 = pgrid[iv + 1]
        for iu in range(n_pu - 1):
            u0, u1 = iu / (n_pu - 1), (iu + 1) / (n_pu - 1)
            f = bm_pk.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
            f.smooth = True
            f.loops[0][uv_pk].uv = (u0, fv0)
            f.loops[1][uv_pk].uv = (u1, fv0)
            f.loops[2][uv_pk].uv = (u1, fv1)
            f.loops[3][uv_pk].uv = (u0, fv1)
    bmesh.ops.recalc_face_normals(bm_pk, faces=bm_pk.faces)
    obj_pocket = _make_mesh_obj("plum_apron_pocket", bm_pk, mat_pocket)
    mod = obj_pocket.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.005
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj_pocket, "Solidify")
    set_smooth(obj_pocket)

    # --- 3. Turned Wooden Rolling Pin tucked diagonally in right (-X) pocket (100% clear of belly!) ---
    bm_rp = bmesh.new()
    uv_rp = bm_rp.loops.layers.uv.new("UVMap")
    # Sits right inside pocket top and angles cleanly UP-and-OUTWARD proud of the belly curve!
    p_bot = Vector((-0.072, apron_front_y(0.680, -0.072) - 0.018, 0.675))
    p_mid_y = apron_front_y(0.790, -0.125) - 0.032
    p_top = Vector((-0.175, min(p_mid_y, apron_front_y(0.900, -0.175) - 0.036), 0.905))
    # Guarantee straight cylinder stays proud of mid-belly
    axis = (p_top - p_bot).normalized()
    length = (p_top - p_bot).length
    rp_fracs = [0.00, 0.05, 0.62, 0.67, 0.71, 0.84, 0.94, 1.00]
    rp_rads  = [0.025, 0.029, 0.029, 0.013, 0.011, 0.0155, 0.013, 0.007]
    rp_pts = [p_bot + axis * (f * length) for f in rp_fracs]
    create_tube_from_points(bm_rp, rp_pts, rp_rads, sides=16, cap_ends=True, uv_layer=uv_rp)
    bmesh.ops.recalc_face_normals(bm_rp, faces=bm_rp.faces)
    obj_pin = _make_mesh_obj("plum_rolling_pin", bm_rp, mat_wood)

    # --- 4. Folded Waffle-Weave Oven Cloth Towel BVH-draped SNUGLY over Plum's left (+X) shoulder! ---
    # Combine shirt + apron into a single BVH so the towel hugs EVERY millimeter from front chest over shoulder to back!
    bm_env = bmesh.new()
    bm_env.from_mesh(shirt.data)
    bm_env.from_mesh(obj_apron.data)
    bm_env.normal_update()
    bvh_env = BVHTree.FromBMesh(bm_env)
    bm_env.free()

    bm_tw = bmesh.new()
    uv_tw = bm_tw.loops.layers.uv.new("UVMap")
    sh_x = 0.132
    tw_w = 0.092
    n_tw_s = 26
    n_tw_w = 9

    # Probe points arching tightly around Plum's left shoulder (front chest -> shoulder crest -> upper back)
    # and snap EVERY grid point cleanly to the real shirt/apron surface via bvh_env!
    for layer_i, (off_n, x_shift, w_scale) in enumerate([(0.007, 0.0, 1.0), (0.019, 0.005, 0.92)]):
        tgrid = []
        for i in range(n_tw_s):
            fs = i / (n_tw_s - 1)  # 0=front hem (z~0.94), 0.5=shoulder top, 1.0=back hem (z~0.96)
            th = (fs - 0.5) * math.pi  # -pi/2 (front) .. 0 (top) .. +pi/2 (back)
            # Probe on a large circle centered inside the shoulder so ray-nearest lands right on outer surface!
            probe_y = nk[1] + 0.36 * math.sin(th)
            probe_z = 0.95 + 0.34 * math.cos(th)
            row = []
            for iw in range(n_tw_w):
                fw = iw / (n_tw_w - 1)
                x_p = sh_x + x_shift + (fw - 0.5) * (tw_w * w_scale)
                loc, nrm, _, _ = bvh_env.find_nearest(Vector((x_p, probe_y, probe_z)))
                if loc is None:
                    p = Vector((x_p, probe_y, probe_z))
                else:
                    fold_d = 0.003 * math.sin(fw * math.pi)
                    p = loc + nrm.normalized() * (off_n + fold_d)
                row.append(bm_tw.verts.new(p))
            tgrid.append((row, fs))
        # Smooth towel grid 2 passes along spine so drape is silky cloth, not noisy!
        for _ in range(3):
            for i in range(1, n_tw_s - 1):
                for iw in range(n_tw_w):
                    v0 = tgrid[i - 1][0][iw].co
                    v1 = tgrid[i][0][iw].co
                    v2 = tgrid[i + 1][0][iw].co
                    tgrid[i][0][iw].co = v1.lerp(0.5 * (v0 + v2), 0.40)
        for i in range(n_tw_s - 1):
            r0, fs0 = tgrid[i]
            r1, fs1 = tgrid[i + 1]
            for iw in range(n_tw_w - 1):
                u0, u1 = iw / (n_tw_w - 1), (iw + 1) / (n_tw_w - 1)
                f = bm_tw.faces.new([r0[iw], r0[iw + 1], r1[iw + 1], r1[iw]])
                f.smooth = True
                f.loops[0][uv_tw].uv = (u0, fs0)
                f.loops[1][uv_tw].uv = (u1, fs0)
                f.loops[2][uv_tw].uv = (u1, fs1)
                f.loops[3][uv_tw].uv = (u0, fs1)

    bmesh.ops.recalc_face_normals(bm_tw, faces=bm_tw.faces)
    obj_towel = _make_mesh_obj("plum_towel", bm_tw, mat_towel)
    mod = obj_towel.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.0065
    mod.offset = 0.0
    mod.use_rim = True
    _apply_modifier(obj_towel, "Solidify")
    set_smooth(obj_towel)

    return obj_apron, obj_pocket, obj_pin, obj_towel, (zs, cy_arr, rx_ap, ryf_ap)


def build_plum_headwear_and_hair(body, vfs, lm, mat_hair, mat_cap):
    """Build Plum's iconic head look matching plum.jpg:
    1. plum_cap: soft floppy pleated cream baker's cap reaching exact Z = 1.560 m!
    2. plum_hair: curly chestnut side locks + nape curls + charming signature forehead swirl curl!
    3. plum_brows: expressive warm curved chestnut eyebrows!
    4. plum_moustache: thick sculpted bushy chestnut baker's moustache cleanly ABOVE lower lip so mouth opens freely!
    """
    eyeL = np.array(lm["eye_L"])
    nose = np.array(lm["nose_tip"])
    mouth = np.array(lm["mouth_center"])
    hb = lm["head_bbox"]
    crown_z = lm["crown_z"]
    head_cy = 0.5 * (hb["min"][1] + hb["max"][1]) + 0.012
    bvh = _build_head_bvh(body, vfs, exclude_ears=True)

    def snap_to_head(probe_pt, fallback_n=(0.0, -1.0, 0.0)):
        loc, nrm, _, _ = bvh.find_nearest(Vector(probe_pt))
        if loc is None:
            return Vector(probe_pt), Vector(fallback_n).normalized()
        return loc, nrm.normalized()

    # --- 1. Floppy Puffy Pleated Cream Baker's Cap (reaches Z = 1.560 m!) ---
    bm_cap = bmesh.new()
    uv_cap = bm_cap.loops.layers.uv.new("UVMap")

    # Measure real skull radius around forehead/crown level for a snug soft baker's cap!
    band_z0 = eyeL[2] + 0.062
    cap_center = Vector((0.0, head_cy + 0.008, band_z0 + 0.010))
    cap_rot = Euler((math.radians(-10.0), 0.0, 0.0), "XYZ").to_matrix()

    n_ang = 44
    n_prof = 18
    cap_rings = []
    for ip in range(n_prof):
        fp = ip / (n_prof - 1)
        if fp < 0.24:
            t_b = fp / 0.24
            r_base = 0.114 + 0.006 * t_b
            z_loc = -0.014 + 0.036 * t_b
            pleat_amp = 0.003 * t_b
            squash_y = 1.07
        else:
            tp = (fp - 0.24) / 0.76
            # Fuller, floppier pleated baker's puff crown overhanging the headband cleanly (matching plum.jpg!)
            r_base = 0.120 + 0.080 * math.sin(tp * math.pi * 0.86) - 0.118 * (tp ** 2.6)
            r_base = max(0.004, r_base)
            z_loc = 0.022 + 0.098 * math.sin(tp * math.pi * 0.56) + 0.016 * (tp ** 1.4)
            pleat_amp = 0.018 * math.sin(tp * math.pi)
            squash_y = 1.04

        ring = []
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            ca, sa = math.cos(ang), math.sin(ang)
            pleat = pleat_amp * (0.65 * math.cos(7.0 * ang + 0.3) + 0.35 * math.sin(4.0 * ang - 0.5))
            droop_z = -0.012 * smoothstep(fp, 0.30, 0.85) * (0.4 * ca + 0.6 * sa)
            r = r_base + pleat
            lp = Vector((ca * r, sa * r * squash_y, z_loc + droop_z))
            wp = cap_center + cap_rot @ lp
            ring.append(bm_cap.verts.new(wp))
        cap_rings.append((ring, fp))

    for ip in range(n_prof - 1):
        r0, v0 = cap_rings[ip]
        r1, v1 = cap_rings[ip + 1]
        for ia in range(n_ang):
            ia2 = (ia + 1) % n_ang
            f = bm_cap.faces.new([r0[ia], r0[ia2], r1[ia2], r1[ia]])
            f.smooth = True
            f.loops[0][uv_cap].uv = (ia / n_ang * 2.0, v0)
            f.loops[1][uv_cap].uv = ((ia + 1) / n_ang * 2.0, v0)
            f.loops[2][uv_cap].uv = ((ia + 1) / n_ang * 2.0, v1)
            f.loops[3][uv_cap].uv = (ia / n_ang * 2.0, v1)
    apex_v = bm_cap.verts.new(cap_center + cap_rot @ Vector((0.0, 0.0, 0.136)))
    r_top = cap_rings[-1][0]
    for ia in range(n_ang):
        ia2 = (ia + 1) % n_ang
        f = bm_cap.faces.new([r_top[ia], r_top[ia2], apex_v])
        f.smooth = True

    bmesh.ops.recalc_face_normals(bm_cap, faces=bm_cap.faces)
    obj_cap = _make_mesh_obj("plum_cap", bm_cap, mat_cap)
    mod = obj_cap.modifiers.new("Solidify", "SOLIDIFY"); mod.thickness = 0.004; mod.offset = -1.0; mod.use_rim = True
    _apply_modifier(obj_cap, "Solidify")
    mod2 = obj_cap.modifiers.new("Subsurf", "SUBSURF"); mod2.levels = 1; mod2.render_levels = 1
    _apply_modifier(obj_cap, "Subsurf")
    set_smooth(obj_cap)

    # --- 2. Curly Chestnut Hair Tufts + Charming Forehead Swirl Curl right at the cap rim! ---
    bm_h = bmesh.new()
    uv_h = bm_h.loops.layers.uv.new("UVMap")

    n_arc = 28
    n_prof_h = 10
    h_grid = []
    for i in range(n_arc):
        uf = i / (n_arc - 1)
        ang = math.radians(-16.0 + 212.0 * uf)
        ca, sa = math.cos(ang), math.sin(ang)
        end_t = float(smoothstep(uf, 0.0, 0.12) * smoothstep(uf, 1.0, 0.88))
        # Wrap lower around the back of the head/nape so it covers scalp neatly under the cap!
        cz = eyeL[2] + 0.032 * abs(ca) - 0.024 * max(0.0, sa)
        loc, nrm = snap_to_head((ca * 0.16, head_cy + sa * 0.16, cz), (ca, sa, 0.0))
        thick = (0.017 + 0.010 * abs(ca)) * (0.4 + 0.6 * end_t)
        h_half = (0.044 + 0.010 * abs(ca)) * (0.4 + 0.6 * end_t)
        rdir = Vector((nrm.x, nrm.y, 0.0)).normalized()
        ring = []
        for j in range(n_prof_h):
            th = 2.0 * math.pi * j / n_prof_h
            out_s, up_s = math.cos(th), math.sin(th)
            curl_bump = 1.0 + 0.18 * math.sin(ang * 12.0 + up_s * 2.5)
            rad_off = -0.006 if out_s < 0 else (out_s * thick * curl_bump + 0.004)
            ring.append(bm_h.verts.new(loc + rdir * rad_off + Vector((0.0, 0.0, up_s * h_half))))
        h_grid.append((ring, uf))
    for i in range(n_arc - 1):
        r0, u0 = h_grid[i]; r1, u1 = h_grid[i + 1]
        for j in range(n_prof_h):
            j2 = (j + 1) % n_prof_h
            f = bm_h.faces.new([r0[j], r1[j], r1[j2], r0[j2]])
            f.smooth = True
            f.loops[0][uv_h].uv = (u0 * 3.0, j / n_prof_h)
            f.loops[1][uv_h].uv = (u1 * 3.0, j / n_prof_h)
            f.loops[2][uv_h].uv = (u1 * 3.0, (j + 1) / n_prof_h)
            f.loops[3][uv_h].uv = (u0 * 3.0, (j + 1) / n_prof_h)
    bm_h.faces.new(h_grid[0][0][::-1]).smooth = True
    bm_h.faces.new(h_grid[-1][0]).smooth = True

    for side in (1.0, -1.0):
        curls = [
            (-10.0, 0.048, [(0.00, 0.0, 0.0), (0.016, 0.006, -0.010), (0.026, 0.014, -0.022), (0.018, 0.018, -0.032)], [0.015, 0.016, 0.012, 0.005]),
            (  4.0, 0.040, [(0.00, 0.0, 0.0), (0.020, 0.008, -0.004), (0.032, 0.016, -0.014), (0.024, 0.022, -0.026)], [0.017, 0.018, 0.013, 0.005]),
            ( 20.0, 0.030, [(0.00, 0.0, 0.0), (0.018, 0.014, -0.006), (0.026, 0.026, -0.018), (0.018, 0.032, -0.028)], [0.016, 0.016, 0.012, 0.005]),
            ( 40.0, 0.012, [(0.00, 0.0, 0.0), (0.012, 0.018, -0.008), (0.018, 0.032, -0.020), (0.010, 0.036, -0.028)], [0.015, 0.015, 0.011, 0.005]),
        ]
        for ang_d, zo, offs, rads in curls:
            ang = math.radians(ang_d) if side > 0 else math.radians(180.0 - ang_d)
            loc, _ = snap_to_head((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] + zo), (side, 0.0, 0.0))
            pts = [(loc.x + dx * side, loc.y + dy, loc.z + dz) for dx, dy, dz in offs]
            create_tapered_strand(bm_h, pts, rads, sides=10, flat_ratio=0.72, uv_layer=uv_h)

    # Signature curly forehead swirl peeking directly from under the cap headband (HIGH above eyebrow!)
    fh_loc, fh_nrm = snap_to_head((0.016, -0.18, eyeL[2] + 0.072))
    curl_main = [
        fh_loc + Vector((-0.014,  0.006,  0.010)),
        fh_loc + Vector(( 0.006, -0.008,  0.008)),
        fh_loc + Vector(( 0.024, -0.012, -0.004)),
        fh_loc + Vector(( 0.018, -0.012, -0.016)),
        fh_loc + Vector(( 0.002, -0.010, -0.013)),
        fh_loc + Vector((-0.002, -0.008, -0.004)),
    ]
    create_tapered_strand(bm_h, curl_main, [0.011, 0.013, 0.012, 0.010, 0.007, 0.003], sides=10, flat_ratio=0.62, uv_layer=uv_h)
    curl_side = [
        fh_loc + Vector((0.012,  0.005,  0.009)),
        fh_loc + Vector((0.032, -0.006,  0.003)),
        fh_loc + Vector((0.042, -0.005, -0.008)),
        fh_loc + Vector((0.032, -0.004, -0.016)),
    ]
    create_tapered_strand(bm_h, curl_side, [0.009, 0.011, 0.008, 0.003], sides=10, flat_ratio=0.62, uv_layer=uv_h)

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    obj_hair = _make_mesh_obj("plum_hair", bm_h, mat_hair)
    mod = obj_hair.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_hair, "Subsurf")
    set_smooth(obj_hair)

    # --- 3. Expressive Warm Curved Chestnut Eyebrows (clean arch, not stubby beans!) ---
    bm_br = bmesh.new()
    uv_br = bm_br.loops.layers.uv.new("UVMap")
    for side in (1.0, -1.0):
        bx_vals = [0.012, 0.028, 0.048, 0.068, 0.086]
        bz_offs = [0.027, 0.035, 0.036, 0.030, 0.019]
        r_vals  = [0.0080, 0.0105, 0.0100, 0.0072, 0.0024]
        pts = []
        for bx, bzo in zip(bx_vals, bz_offs):
            loc, nrm = snap_to_head((bx * side, -0.18, eyeL[2] + bzo))
            pts.append(loc + nrm * 0.0035)
        create_tapered_strand(bm_br, pts, r_vals, sides=10, flat_ratio=0.48, uv_layer=uv_br)
    obj_brows = _make_mesh_obj("plum_brows", bm_br, mat_hair)
    mod = obj_brows.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_brows, "Subsurf")
    set_smooth(obj_brows)

    # --- 4. ONE CONTINUOUS LUSH SCULPTED CHESTNUT BAKER'S MOUSTACHE (matching plum.jpg!) ---
    # Built as a continuous watertight sculpted mesh spanning smoothly across the entire upper lip
    # from right corner (-0.064) through center philtrum (0.0) to left corner (+0.064), sitting cleanly
    # ABOVE the mouth line so Plum's warm smile & jaw speech open freely underneath!
    bm_ms = bmesh.new()
    uv_ms = bm_ms.loops.layers.uv.new("UVMap")
    n_mu = 25
    n_mv = 9
    z_m_top = nose[2] - 0.007
    z_m_bot = mouth[2] + 0.003

    mo_grid = []
    mi_grid = []
    for iv in range(n_mv):
        tv = iv / (n_mv - 1)  # 0=top under nose, 1=bottom bushy lip fringe
        ro, ri = [], []
        for iu in range(n_mu):
            tu = -1.0 + 2.0 * (iu / (n_mu - 1))  # -1..+1
            au = abs(tu)
            x = tu * 0.072
            # Upper contour curves gently down from under nose toward mouth corners
            zt = z_m_top - 0.009 * (au ** 1.45)
            # Lower contour arches gently over his warm smile & flares smoothly at full baker tips!
            zb = z_m_bot - 0.008 * math.sin(au * math.pi * 0.85) + 0.005 * (au ** 2.2)
            z = zt * (1.0 - tv) + zb * tv

            loc, nrm = snap_to_head((x, -0.20, z), (math.sin(tu * 0.55), -math.cos(tu * 0.55), 0.0))
            out_dir = (nrm * 0.5 + Vector((math.sin(tu * 0.55), -math.cos(tu * 0.55), -0.10)).normalized() * 0.5).normalized()

            tip_fade = float(smoothstep(au, 1.0, 0.70))
            part_dip = 1.0 - 0.18 * math.exp(-((au / 0.14) ** 2))
            v_prof = math.sin(tv * math.pi * 0.90 + 0.12)
            plush = 0.0175 * v_prof * part_dip * (0.20 + 0.80 * tip_fade)
            flute = 0.0014 * math.cos(tu * 12.0 * math.pi) * math.sin(tv * math.pi) * tip_fade

            po = loc + out_dir * (plush + flute + 0.004)
            pi_pt = loc - out_dir * 0.004
            ro.append(bm_ms.verts.new(po))
            ri.append(bm_ms.verts.new(pi_pt))
        mo_grid.append((ro, tv))
        mi_grid.append((ri, tv))

    for iv in range(n_mv - 1):
        r0, tv0 = mo_grid[iv]; r1, tv1 = mo_grid[iv + 1]
        for iu in range(n_mu - 1):
            u0, u1 = iu / (n_mu - 1), (iu + 1) / (n_mu - 1)
            f = bm_ms.faces.new([r0[iu], r1[iu], r1[iu + 1], r0[iu + 1]])
            f.smooth = True
            f.loops[0][uv_ms].uv = (u0 * 2.0, tv0)
            f.loops[1][uv_ms].uv = (u0 * 2.0, tv1)
            f.loops[2][uv_ms].uv = (u1 * 2.0, tv1)
            f.loops[3][uv_ms].uv = (u1 * 2.0, tv0)
    for iv in range(n_mv - 1):
        r0, _ = mi_grid[iv]; r1, _ = mi_grid[iv + 1]
        for iu in range(n_mu - 1):
            bm_ms.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]]).smooth = True
    for iu in range(n_mu - 1):
        bm_ms.faces.new([mo_grid[0][0][iu], mo_grid[0][0][iu + 1], mi_grid[0][0][iu + 1], mi_grid[0][0][iu]]).smooth = True
        bm_ms.faces.new([mo_grid[-1][0][iu + 1], mo_grid[-1][0][iu], mi_grid[-1][0][iu], mi_grid[-1][0][iu + 1]]).smooth = True
    for iv in range(n_mv - 1):
        bm_ms.faces.new([mo_grid[iv][0][0], mi_grid[iv][0][0], mi_grid[iv + 1][0][0], mo_grid[iv + 1][0][0]]).smooth = True
        bm_ms.faces.new([mo_grid[iv + 1][0][-1], mi_grid[iv + 1][0][-1], mi_grid[iv][0][-1], mo_grid[iv][0][-1]]).smooth = True

    bmesh.ops.recalc_face_normals(bm_ms, faces=bm_ms.faces)
    obj_moustache = _make_mesh_obj("plum_moustache", bm_ms, mat_hair)
    mod = obj_moustache.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_moustache, "Subsurf")
    set_smooth(obj_moustache)
    return obj_cap, obj_hair, obj_brows, obj_moustache


def build_plum_model(save_path=None, tex_dir=None, render_dir=None):
    clear_scene()
    if tex_dir is None:
        tex_dir = os.path.join(RUN_DIR, "tex", "plum")
    os.makedirs(tex_dir, exist_ok=True)

    # 1. Load & reshape CC0 stylized base body to Plum's jolly barrel-chested baker silhouette!
    body, vfs, eye_local = load_base_body("plum_body")
    lm = reshape_for_character(body, vfs, eye_local, "plum")
    bake_procedural_skin_textures(body, vfs, tex_dir, "plum", lm, size=1024)

    # 2. Warm naturalistic Pixar PBR materials calibrated directly against plum.jpg!
    mat_apron = make_plum_apron_textures(tex_dir, size=1024)
    mat_pocket = make_plum_pocket_textures(tex_dir, size=512)
    mat_towel = make_plum_towel_textures(tex_dir, size=512)
    mat_wood = make_wood_material(tex_dir, size=512)

    sc, so, sn = make_fabric_textures(tex_dir, "plum_shirt", (0.88, 0.83, 0.74), rough=0.82, weave_freq=190, weave_amp=0.032, seed=21)
    mat_shirt = make_pbr_material("plum_shirt_mat", (0.88, 0.83, 0.74), 0.82, 0.0, sc, so, sn, 0.35)

    cc, co_t, cn = make_fabric_textures(tex_dir, "plum_cap", (0.90, 0.85, 0.76), rough=0.80, weave_freq=200, weave_amp=0.028, seed=22)
    mat_cap = make_pbr_material("plum_cap_mat", (0.90, 0.85, 0.76), 0.80, 0.0, cc, co_t, cn, 0.32)

    rc, ro, rn = make_fabric_textures(tex_dir, "plum_strap", (0.60, 0.24, 0.23), rough=0.82, weave_freq=200, weave_amp=0.030, seed=23)
    mat_red_strap = make_pbr_material("plum_strap_mat", (0.60, 0.24, 0.23), 0.82, 0.0, rc, ro, rn, 0.32)

    tc, to, tn = make_fabric_textures(tex_dir, "plum_trousers", (0.43, 0.31, 0.20), rough=0.86, weave_freq=180, weave_amp=0.036, seed=24)
    mat_trousers = make_pbr_material("plum_trousers_mat", (0.43, 0.31, 0.20), 0.86, 0.0, tc, to, tn, 0.40)

    lc, lo, ln = make_leather_textures(tex_dir, "plum_leather", (0.44, 0.28, 0.16), rough=0.48, seed=25)
    mat_leather = make_pbr_material("plum_leather_mat", (0.44, 0.28, 0.16), 0.48, 0.0, lc, lo, ln, 0.55)
    mat_sole = make_pbr_material("plum_sole_mat", (0.20, 0.12, 0.07), 0.75, 0.0)
    mat_button = make_pbr_material("plum_button_mat", (0.45, 0.32, 0.20), 0.45, 0.0)

    hc, ho, hn = make_hair_textures(tex_dir, "plum_hair", (0.26, 0.13, 0.07), (0.48, 0.27, 0.14), rough=0.52, seed=26)
    mat_hair = make_pbr_material("plum_hair_mat", (0.36, 0.19, 0.10), 0.52, 0.0, hc, ho, hn, 0.48)

    # 3. Real 3D multi-layered warm HAZEL eyes & mouth interior!
    eyes_obj, eye_metrics = build_real_eyes(
        "plum", lm, tex_dir,
        iris_inner=(0.64, 0.44, 0.16), iris_outer=(0.28, 0.17, 0.06),
        iris_frac=0.47, pupil_share=0.46, rest_out_deg=0.0
    )
    mouth_obj = build_mouth_interior("plum", body, lm, tex_dir)
    lm["eye_metrics"] = eye_metrics

    # 4. Build clothing, clogs, apron kit, rolling pin, towel, cap, hair/brows/moustache!
    trousers = build_plum_trousers(body, vfs, lm, mat_trousers)
    clogs = build_plum_clogs(lm, mat_leather, mat_sole)
    shirt = build_plum_shirt(body, vfs, lm, mat_shirt, mat_button)
    apron, pocket, rolling_pin, towel, apron_geom = build_plum_apron_and_props(
        body, shirt, vfs, lm, mat_apron, mat_pocket, mat_red_strap, mat_towel, mat_wood
    )
    cap, hair, brows, moustache = build_plum_headwear_and_hair(body, vfs, lm, mat_hair, mat_cap)

    # 5. Safely inset covered body/foot skin AND apron-covered front shirt/trousers so ZERO poke-through!
    me_b = body.data
    me_b.update()
    cuff_keep = lm["elbow_L"][2] - 0.005
    for i, v in enumerate(me_b.vertices):
        s = vfs[i]
        if s & (FS_HEAD | FS_NECK | FS_HAND):
            continue
        if (s & FS_FOREARM) and v.co.z < cuff_keep:
            continue
        if (s & FS_CHEST) and v.co.z > lm["neck_base"][2] - 0.055 and abs(v.co.x) < 0.06:
            continue
        if s & FS_FOOT:
            v.co -= v.normal * 0.016
            v.co.z = max(0.028, v.co.z * 0.72)
        else:
            v.co -= v.normal * 0.010
    me_b.update()

    # Gently tuck covered front/side shirt & trouser vertices cleanly inside the apron envelope (ZERO hip poke-through!)
    zs_a, cy_a = apron_geom[0], apron_geom[1]
    for under_obj, z_lo, z_hi, x_lim in [
        (shirt, 0.65, lm["shoulder_L"][2] - 0.07, 0.235),
        (trousers, 0.36, 0.85, 0.285),
    ]:
        me_u = under_obj.data
        me_u.update()
        for v in me_u.vertices:
            if z_lo < v.co.z < z_hi and abs(v.co.x) < x_lim:
                cy = float(np.interp(v.co.z, zs_a, cy_a))
                if v.co.y < cy + 0.09:  # front & full sides covered by apron!
                    w_z = float(smoothstep(v.co.z, z_lo, z_lo + 0.04) * smoothstep(v.co.z, z_hi, z_hi - 0.04))
                    w_x = float(smoothstep(abs(v.co.x), x_lim, x_lim - 0.03))
                    w = w_z * w_x
                    v.co.x *= (1.0 - 0.18 * w)
                    v.co.y = cy + (v.co.y - cy) * (1.0 - 0.16 * w)
        me_u.update()

    # Measure total dressed height & normalize exact soles Z=0.000
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    zs_all = [o.matrix_world @ v.co for o in all_meshes for v in o.data.vertices]
    z_min = min(p.z for p in zs_all)
    z_max = max(p.z for p in zs_all)
    if abs(z_min) > 1e-5:
        for o in all_meshes:
            for v in o.data.vertices:
                v.co.z -= z_min
            o.data.update()
        lm["eye_L"][2] -= z_min
        lm["eye_R"][2] -= z_min
        body["eye_centre_L"] = lm["eye_L"]
        body["eye_centre_R"] = lm["eye_R"]
        z_max -= z_min

    # Fine uniform scale to hit EXACT 1.560 m dressed height (with baker's cap)!
    target_h = 1.560
    s_h = target_h / z_max
    if abs(s_h - 1.0) > 0.002:
        for o in all_meshes:
            for v in o.data.vertices:
                v.co *= s_h
            if o.data.shape_keys:
                for kb in o.data.shape_keys.key_blocks:
                    for kd in kb.data:
                        kd.co *= s_h
            o.data.update()
        for k in ("eye_L", "eye_R", "nose_tip", "mouth_center", "chin", "neck_base", "neck_top",
                  "shoulder_L", "elbow_L", "wrist_L", "hip_L", "knee_L", "ankle_L"):
            lm[k] = [c * s_h for c in lm[k]]
        lm["eye_radius"] *= s_h
        lm["crown_z"] *= s_h
        lm["crotch_z"] *= s_h
        lm["mouth_half_w"] *= s_h
        for k in ("ball_radius_m", "cornea_apex_m", "iris_radius_m", "pupil_radius_m"):
            lm["eye_metrics"][k] = round(lm["eye_metrics"][k] * s_h, 5)
        body["eye_centre_L"] = lm["eye_L"]
        body["eye_centre_R"] = lm["eye_R"]
        body["eye_radius"] = lm["eye_radius"]
        z_max = target_h

    lm["dressed_height_m"] = float(z_max)
    tri_total = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in all_meshes)
    print(f"PLUM v1 built: height={z_max:.4f} m, objects={len(all_meshes)}, triangles={tri_total}")
    for o in all_meshes:
        ot = sum(len(p.vertices) - 2 for p in o.data.polygons)
        print(f"  {o.name:22s}: verts={len(o.data.vertices):6d} tris={ot:6d}")

    lm_path = os.path.join(RUN_DIR, "plum_landmarks.json")
    os.makedirs(os.path.dirname(lm_path), exist_ok=True)
    with open(lm_path, "w") as f:
        json.dump(lm, f, indent=2)

    if save_path is None:
        save_path = os.path.join(RAW_DIR, "plum_body.blend")
    save_blend(save_path)
    print(f"Saved {save_path}")

    if render_dir is not None:
        render_character_sheet(render_dir, "plum", z_max, REF_PLUM)


if __name__ == "__main__":
    rdir = os.path.join(RUN_DIR, "inspect", "plum_v3")
    build_plum_model(render_dir=rdir)
