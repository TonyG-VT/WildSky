"""build_plum.py: Build Plum (the 45-year-old jolly baker, 1.56 m with baker's cap) from CC0
GEO-body_male_stylized, with connected anatomical mouth (lips wrapping teeth/gums), warm 3D hazel eyes,
rosy flour-dusted skin with depth, layered strand-tuft chestnut hair/brows/moustache, soft pleated
cream baker's cap, smooth drop-shoulder cream cotton shirt with clean open V-neck collar & horn button,
arc-length-UV twin-crimson-striped baker's apron (zero side bullseye, clean red neck strap, waist sash
+ 3D bow, stitched double pocket with white flour handprint), wooden rolling pin tucked INSIDE the
right pocket, neatly folded waffle-weave shoulder towel with crisp twin red hem stripes, warm brown
canvas trousers with folds, and worn stitched leather clogs.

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
    """Create Plum's signature cream woven canvas apron with crisp paired crimson-rust ticking stripes + flour dust!"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=12, octaves=4, seed=41)
    wx = np.sin(xx * 2.0 * math.pi * 240.0)
    wy = np.sin(yy * 2.0 * math.pi * 240.0)
    weave = 0.5 + 0.5 * (0.5 * wx + 0.5 * wy)

    # Crisp paired thin crimson stripes repeating evenly across arc-length U!
    period = 1.0 / 12.0
    phase = (xx % period) / period
    s1 = smoothstep(np.abs(phase - 0.18), 0.055, 0.025)
    s2 = smoothstep(np.abs(phase - 0.31), 0.055, 0.025)
    stripe = np.clip(s1 + s2, 0.0, 1.0)

    # Subtle stitched top & bottom hem seams
    hem_bot = smoothstep(np.abs(yy - 0.025), 0.008, 0.003) * 0.40
    hem_top = smoothstep(np.abs(yy - 0.975), 0.008, 0.003) * 0.40
    hem = np.clip(hem_bot + hem_top, 0.0, 0.45)

    cream = np.array([0.89, 0.83, 0.74], dtype=np.float32)
    red = np.array([0.62, 0.20, 0.19], dtype=np.float32)
    flour = np.array([0.97, 0.96, 0.93], dtype=np.float32)

    fl_noise = fbm_2d(size, size, base_scale=20, octaves=4, seed=42)
    fl1 = np.exp(-0.5 * (((xx - 0.36) / 0.065) ** 2 + ((yy - 0.22) / 0.085) ** 2))
    fl2 = np.exp(-0.5 * (((xx - 0.62) / 0.055) ** 2 + ((yy - 0.62) / 0.065) ** 2))
    fl_m = np.clip((fl1 + fl2) * smoothstep(fl_noise, 0.40, 0.74) * 0.72, 0.0, 0.72)

    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        v = cream[c] * (1.0 - stripe) + red[c] * stripe
        v = v * (0.93 + 0.08 * fbm + 0.04 * (weave - 0.5) - 0.18 * hem)
        v = v * (1.0 - fl_m) + flour[c] * fl_m
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.90 + 0.10 * weave - 0.20 * hem, 0.45, 1.0)
    orm[:, :, 1] = np.clip(0.89 + 0.05 * (fbm - 0.5) + 0.07 * fl_m, 0.70, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.22 * weave + 0.08 * fbm - 0.25 * hem, strength=1.25)

    c_img = save_rgba_image("plum_apron_color", col, os.path.join(tex_dir, "plum_apron_color.png"), "sRGB")
    o_img = save_rgba_image("plum_apron_orm", orm, os.path.join(tex_dir, "plum_apron_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_apron_normal", nrm, os.path.join(tex_dir, "plum_apron_normal.png"), "Non-Color")
    return make_pbr_material("plum_apron_mat", (0.86, 0.80, 0.70), 0.90, 0.0, c_img, o_img, n_img, 0.52, specular_ior=0.22)


def make_plum_pocket_textures(tex_dir, size=512):
    """Create Plum's double front apron pocket texture: cream canvas, stitched borders & divider, and iconic WHITE FLOUR HANDPRINT."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=14, octaves=4, seed=45)
    weave = 0.5 + 0.25 * (np.sin(xx * 2.0 * math.pi * 180.0) + np.sin(yy * 2.0 * math.pi * 180.0))

    cream = np.array([0.87, 0.81, 0.71], dtype=np.float32)
    stitch_col = np.array([0.55, 0.47, 0.38], dtype=np.float32)
    flour = np.array([0.98, 0.97, 0.95], dtype=np.float32)

    center_seam = smoothstep(np.abs(xx - 0.50), 0.011, 0.003)
    top_hem = smoothstep(np.abs(yy - 0.92), 0.014, 0.004)
    bot_hem = smoothstep(np.abs(yy - 0.05), 0.014, 0.004)
    side_hem = smoothstep(np.abs(xx - 0.04), 0.012, 0.004) + smoothstep(np.abs(xx - 0.96), 0.012, 0.004)
    stitch = np.clip(center_seam + top_hem + bot_hem + side_hem, 0.0, 1.0) * 0.65

    hx, hy = 0.74, 0.40
    ang_h = math.radians(14.0)
    ca, sa = math.cos(ang_h), math.sin(ang_h)
    lx = (xx - hx) * ca - (yy - hy) * sa
    ly = (xx - hx) * sa + (yy - hy) * ca

    palm = np.exp(-0.5 * ((lx / 0.082) ** 2 + ((ly + 0.02) / 0.095) ** 2))
    hollow = 1.0 - 0.35 * np.exp(-0.5 * ((lx / 0.036) ** 2 + ((ly + 0.01) / 0.040) ** 2))
    hand = palm * hollow

    finger_specs = [
        (-0.088, -0.015, -0.145, 0.095, 0.022),
        (-0.056,  0.072, -0.072, 0.228, 0.019),
        (-0.010,  0.088, -0.008, 0.258, 0.020),
        ( 0.038,  0.080,  0.054, 0.238, 0.019),
        ( 0.078,  0.058,  0.112, 0.184, 0.017),
    ]
    for x0, y0, x1, y1, fr in finger_specs:
        vx, vy = x1 - x0, y1 - y0
        l2 = vx * vx + vy * vy + 1e-8
        t = np.clip(((lx - x0) * vx + (ly - y0) * vy) / l2, 0.0, 1.0)
        d = np.hypot(lx - (x0 + t * vx), ly - (y0 + t * vy))
        hand = np.maximum(hand, smoothstep(d, fr * 1.15, fr * 0.55))

    fl_tex = fbm_2d(size, size, base_scale=28, octaves=3, seed=46)
    handprint = np.clip(smoothstep(hand, 0.32, 0.72) * (0.68 + 0.42 * fl_tex), 0.0, 0.92)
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
    orm[:, :, 0] = np.clip(0.90 + 0.10 * weave - 0.20 * stitch, 0.35, 1.0)
    orm[:, :, 1] = np.clip(0.89 + 0.09 * fl_tot, 0.65, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.20 * weave - 0.30 * stitch, strength=1.35)

    c_img = save_rgba_image("plum_pocket_color", col, os.path.join(tex_dir, "plum_pocket_color.png"), "sRGB")
    o_img = save_rgba_image("plum_pocket_orm", orm, os.path.join(tex_dir, "plum_pocket_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_pocket_normal", nrm, os.path.join(tex_dir, "plum_pocket_normal.png"), "Non-Color")
    return make_pbr_material("plum_pocket_mat", (0.87, 0.81, 0.71), 0.90, 0.0, c_img, o_img, n_img, 0.52, specular_ior=0.22)


def make_plum_towel_textures(tex_dir, size=512):
    """Cream chunky waffle-weave kitchen towel with crisp twin crimson hem stripes right near both folded ends."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=14, octaves=3, seed=47)
    wx = np.power(0.5 + 0.5 * np.cos(xx * 2.0 * math.pi * 48.0), 1.4)
    wy = np.power(0.5 + 0.5 * np.cos(yy * 2.0 * math.pi * 64.0), 1.4)
    waffle = wx * wy

    # Crisp twin crimson hem stripes near the front & back hanging hems (yy near 0.07/0.10 & 0.90/0.93)!
    st_bot = smoothstep(np.abs(yy - 0.065), 0.015, 0.006) + smoothstep(np.abs(yy - 0.100), 0.012, 0.005)
    st_top = smoothstep(np.abs(yy - 0.935), 0.015, 0.006) + smoothstep(np.abs(yy - 0.900), 0.012, 0.005)
    stripe = np.clip(st_bot + st_top, 0.0, 1.0)

    cream = np.array([0.86, 0.79, 0.69], dtype=np.float32)
    red = np.array([0.58, 0.20, 0.20], dtype=np.float32)

    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        v = cream[c] * (1.0 - stripe) + red[c] * stripe
        v = v * (0.87 + 0.18 * waffle + 0.06 * (fbm - 0.5))
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.75 + 0.25 * waffle, 0.45, 1.0)
    orm[:, :, 1] = np.clip(0.92 - 0.05 * waffle, 0.72, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.42 * waffle, strength=2.2)

    c_img = save_rgba_image("plum_towel_color", col, os.path.join(tex_dir, "plum_towel_color.png"), "sRGB")
    o_img = save_rgba_image("plum_towel_orm", orm, os.path.join(tex_dir, "plum_towel_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_towel_normal", nrm, os.path.join(tex_dir, "plum_towel_normal.png"), "Non-Color")
    return make_pbr_material("plum_towel_mat", (0.84, 0.77, 0.67), 0.92, 0.0, c_img, o_img, n_img, 0.72, specular_ior=0.20)


def make_wood_material(tex_dir, size=512):
    """Turned warm beechwood material for Plum's rolling pin."""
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
    orm[:, :, 0] = np.clip(0.90 + 0.10 * grain, 0.65, 1.0)
    orm[:, :, 1] = np.clip(0.54 + 0.14 * (1.0 - grain), 0.38, 0.78)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0
    nrm = height_to_normal(0.5 + 0.20 * grain, strength=1.1)
    c_img = save_rgba_image("plum_wood_color", col, os.path.join(tex_dir, "plum_wood_color.png"), "sRGB")
    o_img = save_rgba_image("plum_wood_orm", orm, os.path.join(tex_dir, "plum_wood_orm.png"), "Non-Color")
    n_img = save_rgba_image("plum_wood_normal", nrm, os.path.join(tex_dir, "plum_wood_normal.png"), "Non-Color")
    return make_pbr_material("plum_wood_mat", (0.58, 0.38, 0.22), 0.54, 0.0, c_img, o_img, n_img, 0.45, specular_ior=0.35)


def build_plum_trousers(body, vfs, lm, mat):
    """Sturdy wide straight-leg warm brown baker's canvas trousers with natural knee & cuff folds above clogs."""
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
            bunch = 1.0 + 0.075 * math.sin(t * math.pi * 3.0) * t
            min_r = (0.088 - 0.007 * t) * bunch
            if 0.010 < r < min_r:
                s = min_r / r
                blend = 0.85 * t
                v.co.x = cx + dx * (1.0 + blend * (s - 1.0))
                v.co.y = dy * (1.0 + blend * (s - 1.0))
        # Subtle knee folds
        kb = float(gaussian_1d(v.co.z, knee_z, 0.045))
        if kb > 0.05 and v.co.y > -0.02:
            v.co.y += 0.004 * math.sin((v.co.z - knee_z) * 2.0 * math.pi / 0.032) * kb
    me.update()
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_plum_clogs(lm, mat_leather, mat_sole):
    """Wide chunky rounded worn brown leather baker's clogs with flat soles at Z=0 and stitched instep collar strap."""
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
            w_prof = 0.82 + 0.30 * math.sin(min(1.0, t * 1.08) * math.pi)
            if t > 0.72:
                w_prof *= math.sqrt(max(0.06, 1.0 - ((t - 0.72) / 0.28) ** 2.2))
            if t < 0.14:
                w_prof *= math.sqrt(max(0.24, 1.0 - ((0.14 - t) / 0.14) ** 2.0))
            hw = foot_w * w_prof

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
            r0, t0 = rings[i]; r1, t1 = rings[i + 1]
            for j in range(n_v):
                j2 = (j + 1) % n_v
                f = bm.faces.new([r0[j], r1[j], r1[j2], r0[j2]])
                f.smooth = True; f.material_index = 0
                for lp, (uu, vv) in zip(f.loops, [(j / n_v, t0), (j / n_v, t1), ((j + 1) / n_v, t1), ((j + 1) / n_v, t0)]):
                    lp[uv].uv = (uu, vv)
                upper_faces.append(f)
        f_heel = bm.faces.new(rings[0][0]); f_heel.smooth = True; f_heel.material_index = 0
        f_toe = bm.faces.new(rings[-1][0][::-1]); f_toe.smooth = True; f_toe.material_index = 0
        upper_faces.extend([f_heel, f_toe])
        bmesh.ops.recalc_face_normals(bm, faces=upper_faces)

        n_s = 24
        sole_top_ring, sole_bot_ring = [], []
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
            f.smooth = False; f.material_index = 1
            sole_faces.append(f)
        f_sb = bm.faces.new(sole_bot_ring[::-1]); f_sb.material_index = 1
        f_st = bm.faces.new(sole_top_ring); f_st.material_index = 1
        sole_faces.extend([f_sb, f_st])
        bmesh.ops.recalc_face_normals(bm, faces=sole_faces)

        y_st = y_back - 0.42 * foot_len
        pts = [
            (sx + math.cos(math.pi * k / 10.0) * (foot_w * 1.04),
             y_st - math.sin(math.pi * k / 10.0) * 0.012,
             sole_h + 0.018 + math.sin(math.pi * k / 10.0) * (ankle_h - sole_h - 0.022))
            for k in range(11)
        ]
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
    """Cream cotton baker's work shirt with smooth drop shoulders, clean open V-neck collar, horn button,
    sculpted sleeve folds, and thick rolled cuffs — ZERO jagged neck triangles or boxy deltoid bumps!
    """
    el_z = lm["elbow_L"][2]
    nk = np.array(lm["neck_base"])
    nk_z = nk[2]
    waist_z = lm["crotch_z"] + 0.14
    cuff_z = el_z - 0.022

    # Build BVH on body chest/neck so collar & button sit cleanly flush!
    bm_b = bmesh.new()
    bm_b.from_mesh(body.data)
    bm_b.normal_update()
    bvh_body = BVHTree.FromBMesh(bm_b)
    bm_b.free()

    obj = _extract_body_shell(
        body, vfs, FS_CHEST | FS_SHOULDER | FS_UPPERARM | FS_FOREARM | FS_BELLY,
        "plum_shirt", offset=0.011, z_min=waist_z, z_max=nk_z + 0.012,
        smooth_iters=14, solidify=0.0032, mat=mat_shirt
    )

    # Sculpt soft natural cotton sleeve folds above cuffs!
    me_s = obj.data
    me_s.update()
    for v in me_s.vertices:
        if abs(v.co.x) > 0.20 and cuff_z < v.co.z < el_z + 0.14:
            fw = float(gaussian_1d(v.co.z, cuff_z + 0.055, 0.045))
            wave = 0.0045 * math.sin((v.co.z - cuff_z) * 2.0 * math.pi / 0.038) * fw
            rad = Vector((v.normal.x, v.normal.y, 0.0))
            if rad.length > 1e-4:
                rad.normalize()
                v.co += rad * wave
    me_s.update()

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Trim sleeves below cuff_z AND carve a clean smooth open front V-neck below the throat!
    del_f = []
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.x) > 0.20 and c.z < cuff_z:
            del_f.append(f)
        # Clean V-neck opening on front upper chest (c.y < nk[1] - 0.02)
        elif c.y < nk[1] - 0.015 and c.z > nk_z - 0.078:
            t_v = max(0.0, (c.z - (nk_z - 0.078)) / 0.088)
            if abs(c.x) < 0.058 * t_v:
                del_f.append(f)
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    uv = bm.loops.layers.uv.verify()

    co = np.array([v.co[:] for v in body.data.vertices])
    # Thick chunky rolled cotton sleeves around Plum's burly baker forearms!
    for side in (1.0, -1.0):
        arm_pts = co[[i for i in range(len(co)) if (vfs[i] & (FS_UPPERARM | FS_FOREARM)) and co[i, 0] * side > 0.17]]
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
        for dz_off, rad_boost, tube_r in [(-0.004, 0.017, 0.018), (0.025, 0.015, 0.015)]:
            rc = c_arm - axis * dz_off
            ring_pts = [rc + (u_ax * math.cos(2 * math.pi * k / 24) + v_ax * math.sin(2 * math.pi * k / 24)) * (r_arm + rad_boost) for k in range(24)]
            for f in create_tube_from_points(bm, ring_pts, (tube_r * 0.85, tube_r * 1.15), sides=12, closed_ring=True, uv_layer=uv):
                f.material_index = 0

    # Clean smooth folded pointed cotton collar framing the open V-neck (snapped cleanly to neck/chest!)
    def snap_b(pt, off=0.012):
        loc, nrm, _, _ = bvh_body.find_nearest(Vector(pt))
        if loc is None:
            return Vector(pt)
        return loc + nrm.normalized() * off

    nk_r = 0.095
    col_pts = []
    for k in range(30):
        ang = -math.pi / 2.0 + math.pi * 0.22 + (k / 29.0) * (2.0 * math.pi - math.pi * 0.44)
        p_raw = Vector((math.cos(ang) * nk_r, nk[1] + math.sin(ang) * (nk_r * 0.96), nk_z + 0.016))
        col_pts.append(snap_b(p_raw, 0.014))
    for f in create_tube_from_points(bm, col_pts, (0.014, 0.022), sides=10, closed_ring=False, cap_ends=True, uv_layer=uv):
        f.material_index = 0

    # Pointed folded collar flaps lying flat & crisp on upper chest beside the open V!
    for side in (1.0, -1.0):
        flap_pts = [
            snap_b((0.056 * side, nk[1] - 0.09, nk_z + 0.014), 0.018),
            snap_b((0.072 * side, nk[1] - 0.13, nk_z - 0.012), 0.018),
            snap_b((0.088 * side, nk[1] - 0.16, nk_z - 0.042), 0.016),
        ]
        for f in create_tapered_strand(bm, flap_pts, [0.024, 0.032, 0.011], sides=8, flat_ratio=0.28, uv_layer=uv):
            f.material_index = 0

    # Neat front V-neck stitched placket trim + clearly visible brown horn button right above apron bib!
    v_bot = snap_b((0.0, nk[1] - 0.18, nk_z - 0.082), 0.015)
    for side in (1.0, -1.0):
        v_top = snap_b((0.054 * side, nk[1] - 0.10, nk_z + 0.006), 0.015)
        for f in create_tube_from_points(bm, [v_bot, v_bot.lerp(v_top, 0.5) + Vector((0, -0.004, 0)), v_top], 0.0065, sides=8, uv_layer=uv):
            f.material_index = 0

    btn_pos = snap_b((-0.014, nk[1] - 0.18, nk_z - 0.068), 0.018)
    ret = bmesh.ops.create_uvsphere(
        bm, u_segments=12, v_segments=8, radius=1.0,
        matrix=Matrix.Translation(btn_pos) @ Matrix.Diagonal((0.0085, 0.0045, 0.0085, 1.0))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True; f.material_index = 1

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.append(mat_button)
    set_smooth(obj)
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_plum_apron_and_props(body, shirt, vfs, lm, mat_apron, mat_pocket, mat_red_strap, mat_towel, mat_wood):
    """Build Plum's iconic baker's kit:
    1. plum_apron: ARC-LENGTH UV twin-crimson-striped apron (straight vertical stripes all around sides — ZERO bullseye!),
       clean proud crimson neck strap (ZERO chest poke-through!), striped waist sash + 3D tie bow!
    2. plum_apron_pocket: stitched double front patch pocket with white flour handprint & rounded open pocket mouth!
    3. plum_rolling_pin: turned wooden rolling pin tucked cleanly INSIDE his right (-X) pocket (zero floating)!
    4. plum_towel: plush neatly folded waffle-weave oven cloth BVH-draped over left (+X) shoulder with crisp twin red hem stripes!
    """
    co = np.array([v.co[:] for v in body.data.vertices])
    z_hem = lm["knee_L"][2] + 0.005
    z_waist = lm["crotch_z"] + 0.185
    z_bib_top = lm["shoulder_L"][2] - 0.025

    n_z = 30
    zs, cy_arr, rx_arr, ryf_arr, ryb_arr = _plum_torso_radii(co, vfs, z_hem, z_bib_top, n_z=n_z)

    rx_ap = np.zeros(n_z)
    ryf_ap = np.zeros(n_z)
    ryb_ap = np.zeros(n_z)
    for iz, z in enumerate(zs):
        t_low = float(smoothstep(z, z_waist, z_hem))
        t_hi = float(smoothstep(z, z_waist, z_bib_top))
        rx_target = 0.250 + 0.014 * t_low - 0.036 * t_hi
        ryf_target = 0.214 - 0.010 * t_low - 0.044 * t_hi
        rx_ap[iz] = max(rx_arr[iz] + 0.034, rx_target)
        ryf_ap[iz] = max(ryf_arr[iz] + 0.030, ryf_target)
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

    bm_sh = bmesh.new()
    bm_sh.from_mesh(shirt.data)
    bm_sh.normal_update()
    bvh_shirt = BVHTree.FromBMesh(bm_sh)
    bm_sh.free()

    # --- 1. Striped Bib Apron Mesh with TRUE ARC-LENGTH HORIZONTAL UVs (ZERO side bullseye!) ---
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    n_u = 38
    grid = []
    # Compute cumulative horizontal arc length around each row centered at front center (fu=0.5)!
    for iz, z in enumerate(zs):
        tz = (z - z_hem) / (z_bib_top - z_hem)
        cy = cy_arr[iz]
        rx = rx_ap[iz]
        ryf = ryf_ap[iz]
        t_bib = float(smoothstep(z, z_waist - 0.02, z_bib_top))
        half_span = math.radians(122.0 - 76.0 * (t_bib ** 0.85))
        pts_row = []
        for iu in range(n_u):
            fu = iu / (n_u - 1)
            ang = -0.5 * math.pi + (2.0 * fu - 1.0) * half_span
            ca, sa = math.cos(ang), math.sin(ang)
            ry = ryf if sa < 0 else ryb_ap[iz]
            pleat = 0.0055 * math.cos((2.0 * fu - 1.0) * 6.0 * math.pi) * float(smoothstep(z, z_waist, z_hem))
            px = ca * (rx + pleat)
            py = cy + sa * (ry + pleat)
            pts_row.append(Vector((px, py, z)))
        # Exact signed arc length from center column!
        arc = [0.0] * n_u
        for iu in range(1, n_u):
            arc[iu] = arc[iu - 1] + (pts_row[iu] - pts_row[iu - 1]).length
        mid_arc = 0.5 * (arc[n_u // 2] + arc[(n_u - 1) // 2])
        u_vals = [0.5 + (a - mid_arc) / 0.62 for a in arc]
        row = [bm.verts.new(p) for p in pts_row]
        grid.append((row, tz, u_vals))

    for iz in range(n_z - 1):
        r0, tv0, u0s = grid[iz]
        r1, tv1, u1s = grid[iz + 1]
        for iu in range(n_u - 1):
            f = bm.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
            f.smooth = True; f.material_index = 0
            f.loops[0][uv].uv = (u0s[iu], tv0)
            f.loops[1][uv].uv = (u0s[iu + 1], tv0)
            f.loops[2][uv].uv = (u1s[iu + 1], tv1)
            f.loops[3][uv].uv = (u1s[iu], tv1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_apron = _make_mesh_obj("plum_apron", bm, mat_apron)
    mod = obj_apron.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.0055
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj_apron, "Solidify")
    set_smooth(obj_apron)

    # Clean Crimson Neck Strap rising smoothly straight up from bib top corners OUTSIDE shirt (ZERO chest clipping!)
    bm_st = bmesh.new()
    bm_st.from_mesh(obj_apron.data)
    uv_st = bm_st.loops.layers.uv.verify()

    nk = np.array(lm["neck_base"])
    bib_x = float(np.interp(z_bib_top, zs, rx_ap)) * math.sin(math.radians(44.0))
    bib_y = apron_front_y(z_bib_top, bib_x)

    def snap_shirt_proud(pt, off=0.015):
        loc, nrm, _, _ = bvh_shirt.find_nearest(Vector(pt))
        if loc is None:
            return Vector(pt)
        n_hat = nrm.normalized()
        # Ensure normal points outward from torso center (0, nk[1], z)!
        out_ref = Vector((pt[0], pt[1] - nk[1], 0.35)).normalized()
        if n_hat.dot(out_ref) < 0:
            n_hat = -n_hat
        return loc + n_hat * off

    # Clean flat vertical Crimson Neck Strap rising straight up from bib top into the shirt collar (matching plum.jpg!)
    strap_x = min(bib_x * 0.80, 0.102)
    strap_y0 = apron_front_y(z_bib_top, strap_x)
    strap_anchors = [
        Vector(( strap_x, strap_y0 - 0.002, z_bib_top - 0.006)),
        snap_shirt_proud(( strap_x * 0.96, strap_y0 - 0.004, z_bib_top + 0.036), 0.0045),
        snap_shirt_proud(( strap_x * 0.92, nk[1] - 0.068, nk[2] - 0.018), 0.0040),
        snap_shirt_proud(( 0.084, nk[1] - 0.012, nk[2] + 0.004), 0.0035),
        snap_shirt_proud(( 0.072, nk[1] + 0.064, nk[2] + 0.008), 0.0035),
        snap_shirt_proud(( 0.000, nk[1] + 0.118, nk[2] + 0.008), 0.0035),
        snap_shirt_proud((-0.072, nk[1] + 0.064, nk[2] + 0.008), 0.0035),
        snap_shirt_proud((-0.084, nk[1] - 0.012, nk[2] + 0.004), 0.0035),
        snap_shirt_proud((-strap_x * 0.92, nk[1] - 0.068, nk[2] - 0.018), 0.0040),
        snap_shirt_proud((-strap_x * 0.96, strap_y0 - 0.004, z_bib_top + 0.036), 0.0045),
        Vector((-strap_x, strap_y0 - 0.002, z_bib_top - 0.006)),
    ]
    for f in create_tube_from_points(bm_st, strap_anchors, (0.013, 0.0038), sides=8, closed_ring=False, cap_ends=True, uv_layer=uv_st):
        f.material_index = 1

    # Striped waist sash + sculpted 3D tie bow!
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
            f.smooth = True; f.material_index = 0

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

    # --- 2. Stitched Double Front Patch Pocket (pouched generously on right -X side so rolling pin sits INSIDE it!) ---
    bm_pk = bmesh.new()
    uv_pk = bm_pk.loops.layers.uv.new("UVMap")
    pk_z0, pk_z1 = 0.545, 0.720
    pk_span = math.radians(40.0)
    n_pu, n_pv = 22, 12
    pgrid = []
    for iv in range(n_pv):
        fv = iv / (n_pv - 1)
        z = pk_z0 + fv * (pk_z1 - pk_z0)
        cy = float(np.interp(z, zs, cy_arr))
        rx = float(np.interp(z, zs, rx_ap)) + 0.007
        ryf = float(np.interp(z, zs, ryf_ap)) + 0.007
        row = []
        for iu in range(n_pu):
            fu = iu / (n_pu - 1)
            ang = -0.5 * math.pi + (2.0 * fu - 1.0) * pk_span
    # Extra generous smooth pouch on right (-X) pocket so rolling pin sits 100% INSIDE the pocket!
            pin_pouch = 0.036 * math.exp(-((fu - 0.27) / 0.17) ** 2) * smoothstep(fv, 0.02, 0.65)
            pouch = 0.008 * math.sin(fv * math.pi) * abs(math.sin(fu * 2.0 * math.pi)) + pin_pouch
            px = math.cos(ang) * (rx + pouch)
            py = cy + math.sin(ang) * (ryf + pouch)
            row.append(bm_pk.verts.new((px, py, z)))
        pgrid.append((row, fv))
    for iv in range(n_pv - 1):
        r0, fv0 = pgrid[iv]; r1, fv1 = pgrid[iv + 1]
        for iu in range(n_pu - 1):
            u0, u1 = iu / (n_pu - 1), (iu + 1) / (n_pu - 1)
            f = bm_pk.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
            f.smooth = True
            f.loops[0][uv_pk].uv = (u0, fv0); f.loops[1][uv_pk].uv = (u1, fv0)
            f.loops[2][uv_pk].uv = (u1, fv1); f.loops[3][uv_pk].uv = (u0, fv1)
    bmesh.ops.recalc_face_normals(bm_pk, faces=bm_pk.faces)
    obj_pocket = _make_mesh_obj("plum_apron_pocket", bm_pk, mat_pocket)
    mod = obj_pocket.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.005
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj_pocket, "Solidify")
    set_smooth(obj_pocket)

    # --- 3. Turned Wooden Rolling Pin tucked cleanly INSIDE the right (-X) pocket pouch (ZERO front cloth clipping!) ---
    bm_rp = bmesh.new()
    uv_rp = bm_rp.loops.layers.uv.new("UVMap")
    # Bottom tucked cleanly INSIDE pocket behind front pocket cloth; handle emerging cleanly IN FRONT of waist sash!
    p_bot = Vector((-0.078, apron_front_y(0.655, -0.078) - 0.003, 0.655))
    p_top = Vector((-0.175, apron_front_y(0.895, -0.175) - 0.044, 0.895))
    axis = (p_top - p_bot).normalized()
    length = (p_top - p_bot).length
    rp_fracs = [0.00, 0.05, 0.62, 0.67, 0.72, 0.85, 0.94, 1.00]
    rp_rads  = [0.019, 0.023, 0.024, 0.0115, 0.010, 0.0145, 0.012, 0.006]
    rp_pts = [p_bot + axis * (f * length) for f in rp_fracs]
    create_tube_from_points(bm_rp, rp_pts, rp_rads, sides=16, cap_ends=True, uv_layer=uv_rp)
    bmesh.ops.recalc_face_normals(bm_rp, faces=bm_rp.faces)
    obj_pin = _make_mesh_obj("plum_rolling_pin", bm_rp, mat_wood)

    # --- 4. Plush Folded Waffle-Weave Baker's Towel draped snugly over Plum's left (+X) shoulder! ---
    bm_env = bmesh.new()
    bm_env.from_mesh(shirt.data)
    bm_env.from_mesh(obj_apron.data)
    bm_env.normal_update()
    bvh_env = BVHTree.FromBMesh(bm_env)
    bm_env.free()

    bm_tw = bmesh.new()
    uv_tw = bm_tw.loops.layers.uv.new("UVMap")
    sh_x = 0.130
    tw_w = 0.098
    n_tw_s = 28
    n_tw_w = 10

    for layer_i, (off_n, x_shift, w_scale) in enumerate([(0.008, 0.0, 1.0), (0.020, 0.004, 0.94)]):
        tgrid = []
        for i in range(n_tw_s):
            fs = i / (n_tw_s - 1)  # 0=front hanging hem, 0.5=shoulder top, 1.0=back hanging hem
            th = (fs - 0.5) * math.pi
            probe_y = nk[1] + 0.36 * math.sin(th)
            probe_z = 0.96 + 0.34 * math.cos(th)
            row = []
            for iw in range(n_tw_w):
                fw = iw / (n_tw_w - 1)
                x_p = sh_x + x_shift + (fw - 0.5) * (tw_w * w_scale)
                loc, nrm, _, _ = bvh_env.find_nearest(Vector((x_p, probe_y, probe_z)))
                if loc is None:
                    p = Vector((x_p, probe_y, probe_z))
                else:
                    fold_d = 0.004 * math.sin(fw * math.pi)
                    p = loc + nrm.normalized() * (off_n + fold_d)
                row.append(bm_tw.verts.new(p))
            tgrid.append((row, fs))
        for _ in range(3):
            for i in range(1, n_tw_s - 1):
                for iw in range(n_tw_w):
                    v0 = tgrid[i - 1][0][iw].co
                    v1 = tgrid[i][0][iw].co
                    v2 = tgrid[i + 1][0][iw].co
                    tgrid[i][0][iw].co = v1.lerp(0.5 * (v0 + v2), 0.42)
        for i in range(n_tw_s - 1):
            r0, fs0 = tgrid[i]; r1, fs1 = tgrid[i + 1]
            for iw in range(n_tw_w - 1):
                u0, u1 = iw / (n_tw_w - 1), (iw + 1) / (n_tw_w - 1)
                f = bm_tw.faces.new([r0[iw], r0[iw + 1], r1[iw + 1], r1[iw]])
                f.smooth = True
                f.loops[0][uv_tw].uv = (u0, fs0); f.loops[1][uv_tw].uv = (u1, fs0)
                f.loops[2][uv_tw].uv = (u1, fs1); f.loops[3][uv_tw].uv = (u0, fs1)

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
    """Build Plum's iconic head look with REAL layered hair strands & soft pleated cap (ZERO solid blocks!):
    1. plum_cap: soft floppy pleated cream baker's cap reaching exact Z = 1.560 m!
    2. plum_hair: 36+ layered curly chestnut locks around temples/ears/nape + multi-strand forehead swirl curl!
    3. plum_brows: 13 overlapping layered curved chestnut brow strands per side!
    4. plum_moustache: 24 lush layered overlapping chestnut baker's moustache locks cleanly ABOVE his smiling mouth!
    """
    eyeL = np.array(lm["eye_L"])
    nose = np.array(lm["nose_tip"])
    mouth = np.array(lm["mouth_center"])
    hb = lm["head_bbox"]
    head_cy = 0.5 * (hb["min"][1] + hb["max"][1]) + 0.012
    bvh = _build_head_bvh(body, vfs, exclude_ears=True)
    rng = np.random.default_rng(702)

    def snap_to_head(probe_pt, fallback_n=(0.0, -1.0, 0.0)):
        loc, nrm, _, _ = bvh.find_nearest(Vector(probe_pt))
        if loc is None:
            return Vector(probe_pt), Vector(fallback_n).normalized()
        return loc, nrm.normalized()

    # --- 1. Soft Floppy Pleated Cream Baker's Cap (reaches Z = 1.560 m!) ---
    bm_cap = bmesh.new()
    uv_cap = bm_cap.loops.layers.uv.new("UVMap")
    band_z0 = eyeL[2] + 0.062
    cap_center = Vector((0.0, head_cy + 0.008, band_z0 + 0.010))
    cap_rot = Euler((math.radians(-10.0), 0.0, 0.0), "XYZ").to_matrix()

    n_ang = 48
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
            r_base = 0.120 + 0.082 * math.sin(tp * math.pi * 0.86) - 0.120 * (tp ** 2.6)
            r_base = max(0.004, r_base)
            z_loc = 0.022 + 0.098 * math.sin(tp * math.pi * 0.56) + 0.016 * (tp ** 1.4)
            pleat_amp = 0.021 * math.sin(tp * math.pi)
            squash_y = 1.04

        ring = []
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            ca, sa = math.cos(ang), math.sin(ang)
            pleat = pleat_amp * (0.62 * math.cos(8.0 * ang + 0.3) + 0.38 * math.sin(5.0 * ang - 0.4))
            droop_z = -0.014 * smoothstep(fp, 0.28, 0.85) * (0.4 * ca + 0.6 * sa)
            r = r_base + pleat
            wp = cap_center + cap_rot @ Vector((ca * r, sa * r * squash_y, z_loc + droop_z))
            ring.append(bm_cap.verts.new(wp))
        cap_rings.append((ring, fp))

    for ip in range(n_prof - 1):
        r0, v0 = cap_rings[ip]; r1, v1 = cap_rings[ip + 1]
        for ia in range(n_ang):
            ia2 = (ia + 1) % n_ang
            f = bm_cap.faces.new([r0[ia], r0[ia2], r1[ia2], r1[ia]])
            f.smooth = True
            f.loops[0][uv_cap].uv = (ia / n_ang * 2.0, v0); f.loops[1][uv_cap].uv = ((ia + 1) / n_ang * 2.0, v0)
            f.loops[2][uv_cap].uv = ((ia + 1) / n_ang * 2.0, v1); f.loops[3][uv_cap].uv = (ia / n_ang * 2.0, v1)
    apex_v = bm_cap.verts.new(cap_center + cap_rot @ Vector((0.0, 0.0, 0.136)))
    r_top = cap_rings[-1][0]
    for ia in range(n_ang):
        ia2 = (ia + 1) % n_ang
        bm_cap.faces.new([r_top[ia], r_top[ia2], apex_v]).smooth = True

    bmesh.ops.recalc_face_normals(bm_cap, faces=bm_cap.faces)
    obj_cap = _make_mesh_obj("plum_cap", bm_cap, mat_cap)
    mod = obj_cap.modifiers.new("Solidify", "SOLIDIFY"); mod.thickness = 0.004; mod.offset = -1.0; mod.use_rim = True
    _apply_modifier(obj_cap, "Solidify")
    mod2 = obj_cap.modifiers.new("Subsurf", "SUBSURF"); mod2.levels = 1; mod2.render_levels = 1
    _apply_modifier(obj_cap, "Subsurf")
    set_smooth(obj_cap)

    # --- 2. LAYERED CURLY CHESTNUT HAIR TUFTS + MULTI-STRAND FOREHEAD SWIRL CURL ---
    bm_h = bmesh.new()
    uv_h = bm_h.loops.layers.uv.new("UVMap")

    # Thin recessed under-hair root pad strictly under cap edge so zero bare scalp peeks between curls!
    n_arc, n_prof_h = 24, 8
    h_grid = []
    for i in range(n_arc):
        uf = i / (n_arc - 1)
        ang = math.radians(-14.0 + 208.0 * uf)
        ca, sa = math.cos(ang), math.sin(ang)
        end_t = float(smoothstep(uf, 0.0, 0.14) * smoothstep(uf, 1.0, 0.86))
        cz = eyeL[2] + 0.032 * abs(ca) - 0.022 * max(0.0, sa)
        loc, nrm = snap_to_head((ca * 0.16, head_cy + sa * 0.16, cz), (ca, sa, 0.0))
        thick = 0.009 * (0.35 + 0.65 * end_t)
        h_half = 0.034 * (0.35 + 0.65 * end_t)
        rdir = Vector((nrm.x, nrm.y, 0.0)).normalized()
        ring = [bm_h.verts.new(loc + rdir * (-0.005 if math.cos(2 * math.pi * j / n_prof_h) < 0 else (math.cos(2 * math.pi * j / n_prof_h) * thick + 0.002)) + Vector((0.0, 0.0, math.sin(2 * math.pi * j / n_prof_h) * h_half))) for j in range(n_prof_h)]
        h_grid.append((ring, uf))
    for i in range(n_arc - 1):
        r0, u0 = h_grid[i]; r1, u1 = h_grid[i + 1]
        for j in range(n_prof_h):
            j2 = (j + 1) % n_prof_h
            f = bm_h.faces.new([r0[j], r1[j], r1[j2], r0[j2]])
            f.smooth = True
            f.loops[0][uv_h].uv = (u0 * 3.0, j / n_prof_h); f.loops[1][uv_h].uv = (u1 * 3.0, j / n_prof_h)
            f.loops[2][uv_h].uv = (u1 * 3.0, (j + 1) / n_prof_h); f.loops[3][uv_h].uv = (u0 * 3.0, (j + 1) / n_prof_h)
    bm_h.faces.new(h_grid[0][0][::-1]).smooth = True
    bm_h.faces.new(h_grid[-1][0]).smooth = True

    # 16 layered bouncy chestnut curls per side (+ Subsurf=1 for smooth silky Pixar curls!)
    for side in (1.0, -1.0):
        for k in range(16):
            fk = k / 15.0
            ang_d = -14.0 + 96.0 * fk + float(rng.uniform(-2.5, 2.5))
            zo = 0.056 - 0.058 * fk + float(rng.uniform(-0.006, 0.006))
            ang = math.radians(ang_d) if side > 0 else math.radians(180.0 - ang_d)
            loc, nrm = snap_to_head((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] + zo), (side, 0.0, 0.0))
            out_v = Vector((nrm.x, nrm.y, 0.0)).normalized()
            r0 = (0.0125 - 0.002 * fk) * float(rng.uniform(0.88, 1.12))
            curl_dir = 1.0 if (k % 2 == 0) else -1.0
            pts = [
                loc - out_v * 0.003 + Vector((0.0, 0.0, 0.010)),
                loc + out_v * 0.016 + Vector((0.0, 0.006, -0.002)),
                loc + out_v * 0.024 + Vector((side * 0.004, 0.014, -0.016)),
                loc + out_v * 0.017 + Vector((side * (-0.003 * curl_dir), 0.018, -0.028)),
                loc + out_v * 0.009 + Vector((0.0, 0.014, -0.032)),
            ]
            create_tapered_strand(bm_h, pts, [r0 * 0.85, r0 * 1.08, r0 * 0.88, r0 * 0.52, 0.0024], sides=6, flat_ratio=0.70, uv_layer=uv_h)

    # Signature silky multi-strand curly chestnut forehead swirl tucked neatly under cap band (Subsurf=1!)
    fh_loc, _ = snap_to_head((0.016, -0.18, eyeL[2] + 0.070))
    swirl_specs = [
        ([(-0.014, 0.008, 0.010), (0.002, -0.006, 0.009), (0.018, -0.011, 0.002), (0.025, -0.012, -0.009), (0.016, -0.011, -0.017), (0.004, -0.010, -0.013)], [0.009, 0.011, 0.011, 0.009, 0.006, 0.0024]),
        ([(-0.002, 0.007, 0.011), (0.014, -0.006, 0.007), (0.030, -0.009, -0.002), (0.032, -0.009, -0.014), (0.022, -0.008, -0.018)], [0.008, 0.0095, 0.0085, 0.0055, 0.0022]),
        ([( 0.012, 0.006, 0.009), (0.028, -0.005, 0.004), (0.042, -0.004, -0.006), (0.036, -0.004, -0.015)], [0.0075, 0.009, 0.0065, 0.0022]),
    ]
    for offs, rads in swirl_specs:
        pts = [fh_loc + Vector(o) for o in offs]
        create_tapered_strand(bm_h, pts, rads, sides=6, flat_ratio=0.66, uv_layer=uv_h)

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    obj_hair = _make_mesh_obj("plum_hair", bm_h, mat_hair)
    mod = obj_hair.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_hair, "Subsurf")
    set_smooth(obj_hair)

    # --- 3. SILKY LAYERED CURVED CHESTNUT EYEBROWS (10 smooth overlapping strands per side + Subsurf=1!) ---
    bm_br = bmesh.new()
    uv_br = bm_br.loops.layers.uv.new("UVMap")
    for side in (1.0, -1.0):
        def brow_pt(t):
            bx = (0.012 + 0.072 * t) * side
            bz = eyeL[2] + 0.027 + 0.010 * math.sin(t * math.pi * 0.85) - 0.008 * (t ** 2.2)
            loc, nrm = snap_to_head((bx, -0.20, bz))
            return loc + nrm * 0.0032, nrm

        for k in range(10):
            t0 = (k / 10.0) * 0.68
            t1 = min(1.0, t0 + 0.34 + 0.05 * (1.0 - t0))
            tm1 = t0 + 0.33 * (t1 - t0)
            tm2 = t0 + 0.67 * (t1 - t0)
            zj = float(rng.uniform(-0.0022, 0.0022)) * (1.0 - 0.45 * t0)
            p0, n0 = brow_pt(t0); p1, n1 = brow_pt(tm1); p2, n2 = brow_pt(tm2); p3, n3 = brow_pt(t1)
            pts = [
                p0 + Vector((0.0, 0.0, zj * 0.5)) - n0 * 0.001,
                p1 + Vector((0.0, 0.0, zj + 0.001)) + n1 * 0.0028,
                p2 + Vector((0.0, 0.0, zj * 0.7 + 0.001)) + n2 * 0.0024,
                p3 + Vector((0.0, 0.0, zj * 0.3)) + n3 * 0.0008,
            ]
            thick = (0.0052 - 0.0016 * t0) * float(rng.uniform(0.90, 1.10))
            create_tapered_strand(bm_br, pts, [thick * 0.82, thick, thick * 0.80, 0.0014], sides=6, flat_ratio=0.52, uv_layer=uv_br)

    bmesh.ops.recalc_face_normals(bm_br, faces=bm_br.faces)
    obj_brows = _make_mesh_obj("plum_brows", bm_br, mat_hair)
    mod = obj_brows.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_brows, "Subsurf")
    set_smooth(obj_brows)

    # --- 4. LUSH SILKY LAYERED CHESTNUT BAKER'S MOUSTACHE (24 overlapping curved locks + Subsurf=1 — continuous across center!) ---
    bm_ms = bmesh.new()
    uv_ms = bm_ms.loops.layers.uv.new("UVMap")
    z_m_top = nose[2] - 0.0075
    z_m_bot = mouth[2] + 0.0055

    for side in (1.0, -1.0):
        for tier, (n_s, out_off, r_mult, z_shift) in enumerate([(7, 0.0055, 1.15, 0.000), (6, 0.0098, 0.86, -0.0012)]):
            for k in range(n_s):
                fk = k / max(1, n_s - 1)
                # Start slightly OVERLAPPING midline (-0.003*side) so there is NO harsh V-notch right under the nose!
                x0 = side * (-0.003 + 0.025 * fk)
                z0 = z_m_top - 0.004 * (fk ** 1.3) + z_shift + float(rng.uniform(-0.001, 0.001))
                x1 = side * (0.015 + 0.028 * fk)
                z1 = z_m_bot + 0.002 - 0.004 * math.sin(fk * math.pi * 0.85) + z_shift
                x2 = side * (0.032 + 0.032 * fk)
                z2 = z_m_bot - 0.002 * math.sin(fk * math.pi * 0.80) + 0.004 * (fk ** 1.8) + z_shift
                x3 = side * (0.046 + 0.026 * fk)
                z3 = z2 + 0.0055 * (fk ** 1.4) + float(rng.uniform(-0.001, 0.0015))

                p0, n0 = snap_to_head((x0, -0.22, z0))
                p1, n1 = snap_to_head((x1, -0.22, z1))
                p2, n2 = snap_to_head((x2, -0.21, z2))
                p3, n3 = snap_to_head((x3, -0.20, z3))
                swell = 1.0 - 0.25 * (fk ** 2.0)
                pts = [
                    p0 + n0 * 0.0022,
                    p1 + n1 * (out_off * swell + 0.0040),
                    p2 + n2 * (out_off * swell + 0.0030),
                    p3 + n3 * (out_off * 0.55),
                ]
                r_m = 0.0074 * r_mult * (0.88 + 0.22 * math.sin(fk * math.pi)) * float(rng.uniform(0.92, 1.08))
                create_tapered_strand(bm_ms, pts, [r_m * 0.80, r_m * 1.05, r_m * 0.84, 0.0020], sides=6, flat_ratio=0.58, uv_layer=uv_ms)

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

    # 1. Load & reshape CC0 stylized base body to Plum's jolly barrel-chested baker silhouette + smooth shoulders & proportional hands!
    body, vfs, eye_local = load_base_body("plum_body")
    lm = reshape_for_character(body, vfs, eye_local, "plum")
    bake_procedural_skin_textures(body, vfs, tex_dir, "plum", lm, size=2048)

    # 2. Warm naturalistic matte-fabric & leather PBR materials calibrated to plum.jpg!
    mat_apron = make_plum_apron_textures(tex_dir, size=1024)
    mat_pocket = make_plum_pocket_textures(tex_dir, size=512)
    mat_towel = make_plum_towel_textures(tex_dir, size=512)
    mat_wood = make_wood_material(tex_dir, size=512)

    sc, so, sn = make_fabric_textures(tex_dir, "plum_shirt", (0.88, 0.83, 0.74), rough=0.90, weave_freq=200, weave_amp=0.048, seed=21, normal_amp=0.80, fabric_type="cotton")
    mat_shirt = make_pbr_material("plum_shirt_mat", (0.88, 0.83, 0.74), 0.90, 0.0, sc, so, sn, 0.50, specular_ior=0.22)

    cc, co_t, cn = make_fabric_textures(tex_dir, "plum_cap", (0.90, 0.85, 0.76), rough=0.89, weave_freq=210, weave_amp=0.042, seed=22, normal_amp=0.75, fabric_type="cotton")
    mat_cap = make_pbr_material("plum_cap_mat", (0.90, 0.85, 0.76), 0.89, 0.0, cc, co_t, cn, 0.48, specular_ior=0.22)

    rc, ro, rn = make_fabric_textures(tex_dir, "plum_strap", (0.60, 0.22, 0.21), rough=0.88, weave_freq=200, weave_amp=0.042, seed=23, normal_amp=0.70, fabric_type="cotton")
    mat_red_strap = make_pbr_material("plum_strap_mat", (0.60, 0.22, 0.21), 0.88, 0.0, rc, ro, rn, 0.45, specular_ior=0.22)

    tc, to, tn = make_fabric_textures(tex_dir, "plum_trousers", (0.43, 0.31, 0.20), rough=0.91, weave_freq=185, weave_amp=0.055, var_amp=0.07, seed=24, normal_amp=0.85, fabric_type="wool")
    mat_trousers = make_pbr_material("plum_trousers_mat", (0.43, 0.31, 0.20), 0.91, 0.0, tc, to, tn, 0.55, specular_ior=0.20)

    lc, lo, ln = make_leather_textures(tex_dir, "plum_leather", (0.44, 0.28, 0.16), rough=0.48, seed=25)
    mat_leather = make_pbr_material("plum_leather_mat", (0.44, 0.28, 0.16), 0.48, 0.0, lc, lo, ln, 0.60, specular_ior=0.40)
    mat_sole = make_pbr_material("plum_sole_mat", (0.20, 0.12, 0.07), 0.75, 0.0, specular_ior=0.28)
    mat_button = make_pbr_material("plum_button_mat", (0.45, 0.32, 0.20), 0.42, 0.0, specular_ior=0.42)

    hc, ho, hn = make_hair_textures(tex_dir, "plum_hair", (0.24, 0.12, 0.06), (0.48, 0.27, 0.14), rough=0.60, seed=26)
    mat_hair = make_pbr_material("plum_hair_mat", (0.36, 0.19, 0.10), 0.60, 0.0, hc, ho, hn, 0.68, specular_ior=0.28)

    # 3. Real 3D multi-layered warm HAZEL eyes & ONE CONNECTED anatomical mouth interior!
    eyes_obj, eye_metrics = build_real_eyes(
        "plum", lm, tex_dir,
        iris_inner=(0.64, 0.44, 0.16), iris_outer=(0.28, 0.17, 0.06),
        iris_frac=0.47, pupil_share=0.46, rest_out_deg=0.0
    )
    mouth_obj = build_mouth_interior("plum", body, lm, tex_dir)
    lm["eye_metrics"] = eye_metrics

    # 4. Build clothing, clogs, apron kit, rolling pin, towel, cap, and layered hair/brows/moustache!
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
        # Keep bare open V-neck chest skin cleanly proud right under collar!
        if (s & FS_CHEST) and v.co.z > lm["neck_base"][2] - 0.085 and abs(v.co.x) < 0.070 and v.co.y < lm["neck_base"][1]:
            continue
        if s & FS_FOOT:
            v.co -= v.normal * 0.016
            v.co.z = max(0.028, v.co.z * 0.72)
        else:
            v.co -= v.normal * 0.010
    me_b.update()

    zs_a, cy_a = apron_geom[0], apron_geom[1]
    for under_obj, z_lo, z_hi, x_lim in [
        (shirt, 0.65, lm["shoulder_L"][2] - 0.06, 0.235),
        (trousers, 0.36, 0.85, 0.285),
    ]:
        me_u = under_obj.data
        me_u.update()
        for v in me_u.vertices:
            if z_lo < v.co.z < z_hi and abs(v.co.x) < x_lim:
                cy = float(np.interp(v.co.z, zs_a, cy_a))
                if v.co.y < cy + 0.09:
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
        for k in ("eye_L", "eye_R", "nose_tip", "mouth_center", "mouth_corner_L", "chin", "neck_base", "neck_top",
                  "shoulder_L", "elbow_L", "wrist_L", "hip_L", "knee_L", "ankle_L"):
            if k in lm:
                lm[k][2] -= z_min
        lm["crown_z"] -= z_min
        lm["crotch_z"] -= z_min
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
        for k in ("eye_L", "eye_R", "nose_tip", "mouth_center", "mouth_corner_L", "chin", "neck_base", "neck_top",
                  "shoulder_L", "elbow_L", "wrist_L", "hip_L", "knee_L", "ankle_L"):
            if k in lm:
                lm[k] = [c * s_h for c in lm[k]]
        for k in ("eye_radius", "crown_z", "crotch_z", "mouth_half_w", "mouth_front_y", "mouth_wet_y"):
            if k in lm:
                lm[k] *= s_h
        for k in ("ball_radius_m", "cornea_apex_m", "iris_radius_m", "pupil_radius_m"):
            lm["eye_metrics"][k] = round(lm["eye_metrics"][k] * s_h, 5)
        body["eye_centre_L"] = lm["eye_L"]
        body["eye_centre_R"] = lm["eye_R"]
        body["eye_radius"] = lm["eye_radius"]
        z_max = target_h

    lm["dressed_height_m"] = float(z_max)
    tri_total = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in all_meshes)
    print(f"PLUM fix1 built: height={z_max:.4f} m, objects={len(all_meshes)}, triangles={tri_total}")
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
    rdir = os.path.join(RUN_DIR, "inspect", "plum_fix1")
    build_plum_model(render_dir=rdir)
