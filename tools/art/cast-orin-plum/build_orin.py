"""build_orin.py: Build Orin (the 70-year-old clockmaker, 1.70 m) from CC0 GEO-body_male_stylized,
with sculpted elder likeness, real 3D eyes, mouth interior, BVH-fitted full jawline beard,
organic wispy Einstein/Geppetto side hair + nape fringe, grey-blue rolled-sleeve shirt,
lush dusty-rose cravat, Savile-Row tailored walnut waistcoat with real over-the-shoulder straps
and curved armholes, straight-leg charcoal-olive trousers, brown Oxford shoes, and signature
brass props (sleeve garters, loupe on cord, pocket watch & catenary chain, clock-winding key).

Usage:
  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --factory-startup \
      --python tools/art/cast-orin-plum/build_orin.py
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
    RAW_DIR, RUN_DIR, REF_ORIN, clear_scene, save_blend, smoothstep, gaussian_1d,
    make_pbr_material, make_fabric_textures, make_leather_textures, make_brass_textures,
    make_hair_textures, save_rgba_image, smart_unwrap, set_smooth,
    create_tapered_strand, create_tube_from_points, render_character_sheet
)
from reshape_body import (
    load_base_body, reshape_for_character, bake_procedural_skin_textures,
    FS_HEAD, FS_NECK, FS_CHEST, FS_BELLY, FS_SHOULDER, FS_UPPERARM, FS_FOREARM,
    FS_HAND, FS_THIGH, FS_CALF, FS_FOOT
)
from face_parts import build_real_eyes, build_mouth_interior


def _make_mesh_obj(name, bm, mat=None):
    me = bpy.data.meshes.new(name + "_mesh")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def _apply_modifier(obj, mod_name):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod_name)


def _extract_body_shell(body, vfs, keep_fs, name, offset=0.008, z_min=-1e9, z_max=1e9,
                        x_abs_min=-1.0, x_abs_max=1e9, smooth_iters=3, solidify=0.003, mat=None):
    """Clone a subset of quads from the base body, smooth slightly, inflate along normals, and thicken."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    del_faces = []
    for f in bm.faces:
        c = f.calc_center_median()
        f_sets = set()
        for v in f.verts:
            f_sets |= vfs[v.index]
        in_fs = bool(f_sets & keep_fs)
        in_box = (z_min <= c.z <= z_max) and (x_abs_min <= abs(c.x) <= x_abs_max)
        if not (in_fs and in_box):
            del_faces.append(f)
    bmesh.ops.delete(bm, geom=del_faces, context="FACES")
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    bm.normal_update()
    for _ in range(smooth_iters):
        new_co = {}
        for v in bm.verts:
            if not v.is_boundary and v.link_edges:
                nb = [e.other_vert(v).co for e in v.link_edges]
                avg = sum(nb, Vector((0, 0, 0))) / len(nb)
                new_co[v] = v.co.lerp(avg, 0.35)
        for v, p in new_co.items():
            v.co = p
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset

    obj = _make_mesh_obj(name, bm, mat)
    if solidify > 0:
        mod = obj.modifiers.new("Solidify", "SOLIDIFY")
        mod.thickness = solidify
        mod.offset = -1.0
        mod.use_rim = True
        _apply_modifier(obj, "Solidify")
    set_smooth(obj)
    return obj


def _body_torso_radii(co, vfs, z_min, z_max, n_z=32):
    """Measure smooth symmetric torso (cx=0, cy, rx_side, ry_front, ry_back) vs Z."""
    mask = np.array([
        bool(vfs[i] & (FS_CHEST | FS_BELLY | FS_THIGH | FS_SHOULDER)) and abs(co[i, 0]) < 0.21
        for i in range(len(co))
    ])
    pts = co[mask]
    zs = np.linspace(z_min, z_max, n_z)
    cy = np.zeros(n_z)
    rx = np.zeros(n_z)
    ry_f = np.zeros(n_z)
    ry_b = np.zeros(n_z)
    for iz, z in enumerate(zs):
        band = pts[np.abs(pts[:, 2] - z) < 0.045]
        if len(band) < 6:
            band = pts[np.abs(pts[:, 2] - z) < 0.10]
        cy[iz] = float(0.5 * (np.percentile(band[:, 1], 10) + np.percentile(band[:, 1], 90)))
        rx[iz] = float(np.percentile(np.abs(band[:, 0]), 94))
        ry_f[iz] = float(cy[iz] - np.percentile(band[:, 1], 5))
        ry_b[iz] = float(np.percentile(band[:, 1], 95) - cy[iz])
    for _ in range(8):
        for arr in (cy, rx, ry_f, ry_b):
            tmp = arr.copy()
            tmp[1:-1] = 0.25 * arr[:-2] + 0.50 * arr[1:-1] + 0.25 * arr[2:]
            arr[:] = tmp
    return zs, cy, rx, ry_f, ry_b


def _build_head_bvh(body, vfs, exclude_ears=True):
    """Build a BVHTree on head & neck mesh polygons (optionally excluding ears FS 29) for snug hair/beard fitting."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    keep = FS_HEAD | FS_NECK
    if exclude_ears:
        keep = keep - {29}
    del_f = []
    for f in bm.faces:
        f_sets = set()
        for v in f.verts:
            f_sets |= vfs[v.index]
        if not (f_sets & keep):
            del_f.append(f)
        elif exclude_ears and (29 in f_sets):
            del_f.append(f)
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    return bvh


def build_orin_trousers(body, vfs, lm, mat):
    """Build Orin's tailored straight-leg warm charcoal wool trousers."""
    ankle_z = lm["ankle_L"][2] - 0.012  # extends cleanly to shoe collar!
    waist_z = lm["crotch_z"] + 0.165
    obj = _extract_body_shell(
        body, vfs, FS_THIGH | FS_CALF | FS_BELLY,
        "orin_trousers", offset=0.011, z_min=ankle_z, z_max=waist_z,
        smooth_iters=4, solidify=0.0035, mat=mat
    )
    me = obj.data
    knee_z = lm["knee_L"][2]
    for v in me.vertices:
        # Smooth continuous transition from mid-thigh down to ankle hem so legs look like pressed wool trousers!
        t = float(smoothstep(v.co.z, knee_z + 0.12, ankle_z))
        if t > 0.001:
            cx = 0.092 if v.co.x > 0 else -0.092
            dx = v.co.x - cx
            dy = v.co.y
            r = math.hypot(dx, dy)
            # Clean tailored straight trouser leg diameter (wider than bare calf!)
            min_r = 0.062 - 0.006 * t
            if 0.008 < r < min_r:
                s = min_r / r
                blend = 0.80 * t
                v.co.x = cx + dx * (1.0 + blend * (s - 1.0))
                v.co.y = dy * (1.0 + blend * (s - 1.0))
    me.update()
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_orin_shoes(lm, mat_leather, mat_sole):
    """Sculpt classic brown leather Oxford dress shoes covering the full foot cleanly with zero poke-through."""
    fb = lm["foot_L_bbox"]
    cx = 0.5 * (fb["min"][0] + fb["max"][0])
    y_back = fb["max"][1] + 0.014
    y_front = fb["min"][1] - 0.022
    foot_len = y_back - y_front
    foot_w = (fb["max"][0] - fb["min"][0]) * 0.58

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def build_one_shoe(side):
        sx = cx * side
        n_u = 20
        n_v = 18
        sole_h = 0.015
        heel_h = 0.026
        ankle_h = 0.098

        rings = []
        for iu in range(n_u):
            t = iu / (n_u - 1)
            y = y_back - t * foot_len
            w_prof = 0.78 + 0.32 * math.sin(min(1.0, t * 1.12) * math.pi)
            if t > 0.76:
                w_prof *= math.sqrt(max(0.03, 1.0 - ((t - 0.76) / 0.24) ** 2.0))
            if t < 0.12:
                w_prof *= math.sqrt(max(0.20, 1.0 - ((0.12 - t) / 0.12) ** 2.0))
            hw = foot_w * w_prof

            if t < 0.34:
                h_top = ankle_h * (0.95 + 0.05 * math.cos((t / 0.34) * math.pi))
            else:
                tt = (t - 0.34) / 0.66
                h_top = ankle_h * (1.0 - 0.44 * smoothstep(tt, 0.0, 0.62)) * math.sqrt(max(0.10, 1.0 - max(0.0, (tt - 0.62) / 0.38) ** 2.0))
                h_top = max(sole_h + 0.022, h_top)

            z_base = heel_h if t < 0.28 else sole_h + (heel_h - sole_h) * (1.0 - smoothstep(t, 0.28, 0.38))
            ring = []
            for iv in range(n_v):
                ang = (iv / n_v) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                x = sx + ca * hw
                if sa >= 0:
                    z = z_base + (h_top - z_base) * (sa ** 0.72)
                else:
                    z = z_base + 0.004 * sa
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

        n_s = 24
        sole_top_ring = []
        sole_bot_ring = []
        for k in range(n_s):
            ang = 2.0 * math.pi * k / n_s
            ca, sa = math.cos(ang), math.sin(ang)
            t_along = 0.5 - 0.5 * sa
            y = y_back - t_along * (foot_len + 0.008) + 0.004
            w_s = (foot_w * 1.07) * (0.84 + 0.20 * math.sin(t_along * math.pi))
            x = sx + ca * w_s
            z_bot = 0.0 if (t_along < 0.28 or t_along > 0.44) else 0.004 * math.sin(((t_along - 0.28) / 0.16) * math.pi)
            z_top = (heel_h + 0.003) if t_along < 0.30 else (sole_h + 0.004)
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

        for li in range(3):
            tl = 0.38 + li * 0.085
            yl = y_back - tl * foot_len
            tt = (tl - 0.34) / 0.66
            zl = ankle_h * (1.0 - 0.44 * smoothstep(tt, 0.0, 0.62)) + 0.002
            lw = foot_w * 0.42
            pts = [
                (sx - lw, yl, zl - 0.007),
                (sx - lw * 0.35, yl - 0.002, zl + 0.002),
                (sx + lw * 0.35, yl - 0.002, zl + 0.002),
                (sx + lw, yl, zl - 0.007),
            ]
            lf = create_tube_from_points(bm, pts, 0.0028, sides=6, uv_layer=uv)
            for f in lf:
                f.material_index = 1

    build_one_shoe(1.0)
    build_one_shoe(-1.0)

    obj = _make_mesh_obj("orin_shoes", bm)
    obj.data.materials.append(mat_leather)
    obj.data.materials.append(mat_sole)
    smart_unwrap(obj, angle_limit=55.0)
    return obj


def build_orin_shirt(body, vfs, lm, mat_shirt):
    """Build Orin's grey-blue collared shirt with neat rolled-up sleeves just below the elbows."""
    el_z = lm["elbow_L"][2]
    nk_z = lm["neck_base"][2]
    waist_z = lm["crotch_z"] + 0.14
    cuff_z = el_z - 0.032

    obj = _extract_body_shell(
        body, vfs, FS_CHEST | FS_SHOULDER | FS_UPPERARM | FS_FOREARM | FS_BELLY | FS_NECK,
        "orin_shirt", offset=0.008, z_min=waist_z, z_max=nk_z + 0.032,
        smooth_iters=4, solidify=0.0028, mat=mat_shirt
    )
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    del_f = [f for f in bm.faces if abs(f.calc_center_median().x) > 0.14 and f.calc_center_median().z < cuff_z]
    bmesh.ops.delete(bm, geom=del_f, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    uv = bm.loops.layers.uv.verify()

    co = np.array([v.co[:] for v in body.data.vertices])
    for side in (1.0, -1.0):
        arm_pts = co[[i for i in range(len(co)) if (vfs[i] & (FS_UPPERARM | FS_FOREARM)) and co[i, 0] * side > 0.14]]
        near = arm_pts[np.abs(arm_pts[:, 2] - (cuff_z + 0.014)) < 0.030]
        if len(near) == 0:
            near = arm_pts[np.abs(arm_pts[:, 2] - el_z) < 0.05]
        c_arm = near.mean(axis=0)
        sh = np.array([lm["shoulder_L"][0] * side, lm["shoulder_L"][1], lm["shoulder_L"][2]])
        wr = np.array([lm["wrist_L"][0] * side, lm["wrist_L"][1], lm["wrist_L"][2]])
        axis = wr - sh; axis /= np.linalg.norm(axis)
        u_ax = np.cross(axis, np.array([0.0, 1.0, 0.0])); u_ax /= np.linalg.norm(u_ax)
        v_ax = np.cross(axis, u_ax); v_ax /= np.linalg.norm(v_ax)
        r_arm = float(np.percentile(np.linalg.norm((near - c_arm) - ((near - c_arm) @ axis)[:, None] * axis, axis=1), 95))
        for dz_off, rad_boost, tube_r in [(0.0, 0.013, 0.013), (0.020, 0.011, 0.011)]:
            rc = c_arm - axis * dz_off
            ring_pts = [rc + (u_ax * math.cos(2 * math.pi * k / 24) + v_ax * math.sin(2 * math.pi * k / 24)) * (r_arm + rad_boost) for k in range(24)]
            create_tube_from_points(bm, ring_pts, (tube_r * 0.85, tube_r * 1.15), sides=12, closed_ring=True, uv_layer=uv)

    # Neat folded shirt collar framing the cravat with open front V (zero overlap!)
    nk_c = np.array(lm["neck_base"])
    nk_r = 0.068
    col_pts = []
    for k in range(28):
        ang = -math.pi / 2.0 + math.pi * 0.24 + (k / 27.0) * (2.0 * math.pi - math.pi * 0.48)
        col_pts.append((math.cos(ang) * nk_r, nk_c[1] + math.sin(ang) * (nk_r * 1.02), nk_c[2] + 0.024))
    create_tube_from_points(bm, col_pts, (0.010, 0.018), sides=10, closed_ring=False, cap_ends=True, uv_layer=uv)

    bm.to_mesh(obj.data)
    bm.free()
    set_smooth(obj)
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_orin_cravat(lm, mat_cravat):
    """Sculpt Orin's lush dusty-rose pleated silk cravat sitting cleanly inside the collar & waistcoat V-neck."""
    nk = np.array(lm["neck_base"])
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Silk neckband tucked cleanly OUTSIDE the neck / UNDER the shirt collar fold
    r_band = 0.073
    band_pts = [
        (math.cos(2 * math.pi * k / 28) * r_band,
         nk[1] + math.sin(2 * math.pi * k / 28) * (r_band * 1.02) - 0.005,
         nk[2] + 0.008)
        for k in range(28)
    ]
    create_tube_from_points(bm, band_pts, (0.011, 0.015), sides=10, closed_ring=True, uv_layer=uv)

    # Prominent pleated silk knot right in the open front collar V!
    knot_y = nk[1] - r_band - 0.014
    knot_z = nk[2] - 0.012
    bmesh.ops.create_icosphere(
        bm, subdivisions=3, radius=1.0,
        matrix=Matrix.Translation((0.0, knot_y, knot_z)) @ Matrix.Diagonal((0.033, 0.021, 0.025, 1.0))
    )

    # Lush draped dusty-rose silk folds filling the waistcoat V-opening!
    for dx, dz_len, w_fold, dy_out in [
        (-0.022, 0.145, 0.023, -0.014),
        ( 0.000, 0.175, 0.030, -0.020),
        ( 0.022, 0.145, 0.023, -0.014),
    ]:
        pts = [
            (dx * 0.4, knot_y + 0.002, knot_z - 0.004),
            (dx * 1.0, knot_y + dy_out, knot_z - dz_len * 0.35),
            (dx * 1.1, knot_y + dy_out - 0.005, knot_z - dz_len * 0.72),
            (dx * 0.55, knot_y + 0.002, knot_z - dz_len),
        ]
        create_tapered_strand(bm, pts, [w_fold * 0.58, w_fold * 1.00, w_fold * 0.86, w_fold * 0.36], sides=10, flat_ratio=0.50, uv_layer=uv)

    obj = _make_mesh_obj("orin_cravat", bm, mat_cravat)
    smart_unwrap(obj, angle_limit=55.0)
    return obj


def build_orin_waistcoat(body, vfs, lm, mat_vest, mat_brass, mat_leather):
    """Build Orin's Savile-Row tailored long walnut waistcoat:
    - True over-the-shoulder straps curving up to the neck collar beside the cravat (ZERO flat tube-top bar!)
    - Clean smooth U-shaped armholes hugging the grey-blue shirt sleeves
    - Crisp tailored waist tapering smoothly to mid-thigh coat skirts (Z = 0.605 m)
    - Tailored notched lapels curving around the V-opening up to the neck
    - 5 brass buttons, hip patch pockets, chest welt pocket
    - Leather belt & brass buckle cleanly visible in the lower front V-split!
    """
    co = np.array([v.co[:] for v in body.data.vertices])
    z_hem = lm["crotch_z"] - 0.165        # ~0.605 m
    z_waist = lm["crotch_z"] + 0.125      # ~0.895 m
    z_split = lm["crotch_z"] + 0.088      # ~0.858 m
    z_vtop = lm["shoulder_L"][2] - 0.185  # ~1.070 m
    z_armhole = lm["shoulder_L"][2] - 0.140  # ~1.115 m
    z_sh_outer = lm["shoulder_L"][2] + 0.048  # ~1.303 m (outer shoulder strap crest)
    z_sh_neck = lm["neck_base"][2] + 0.018    # ~1.338 m (inner neck collar crest)

    n_z_low = 20  # z_hem .. z_armhole
    n_z_hi = 10   # z_armhole .. shoulder crest (excluding shared row z_armhole)
    zs_low = np.linspace(z_hem, z_armhole, n_z_low)
    zs_all = np.concatenate([zs_low, np.linspace(z_armhole, z_sh_neck, n_z_hi + 1)[1:]])
    n_z = len(zs_all)

    zs_m, cy_arr, rx_arr, ryf_arr, ryb_arr = _body_torso_radii(co, vfs, z_hem, z_sh_neck, n_z=n_z)
    # Re-interpolate torso measurements onto exact zs_all
    cy_arr = np.interp(zs_all, zs_m, cy_arr)
    rx_arr = np.interp(zs_all, zs_m, rx_arr)
    ryf_arr = np.interp(zs_all, zs_m, ryf_arr)
    ryb_arr = np.interp(zs_all, zs_m, ryb_arr)

    # Smooth C2 tailored waistcoat profile (ALL smoothstep calls properly ordered (val, e0, e1)!)
    rx_vest = np.zeros(n_z)
    ryf_vest = np.zeros(n_z)
    ryb_vest = np.zeros(n_z)
    for iz, z in enumerate(zs_all):
        t_low = float(smoothstep(z, z_waist, z_hem))
        t_hi = float(smoothstep(z, z_waist, z_sh_neck))
        # Tailored waist (0.132) -> gentle A-line coat flare (0.172 at hem) -> clean chest (0.152) -> shoulder strap (0.146)
        rx_target = 0.132 + 0.042 * t_low + 0.026 * math.sin(t_hi * math.pi * 0.78)
        ryf_target = 0.104 + 0.024 * t_low + 0.024 * math.sin(t_hi * math.pi * 0.82) - 0.012 * (t_hi ** 2.2)
        ryb_target = 0.106 + 0.032 * t_low + 0.026 * math.sin(t_hi * math.pi * 0.82) - 0.010 * (t_hi ** 2.2)
        rx_vest[iz] = max(rx_arr[iz] + 0.022, rx_target)
        ryf_vest[iz] = max(ryf_arr[iz] + 0.022, ryf_target)
        ryb_vest[iz] = max(ryb_arr[iz] + 0.028, ryb_target)
    for _ in range(5):
        for arr in (rx_vest, ryf_vest, ryb_vest):
            tmp = arr.copy()
            tmp[1:-1] = 0.25 * arr[:-2] + 0.50 * arr[1:-1] + 0.25 * arr[2:]
            arr[:] = tmp

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 49 columns around circumference (symmetric around back center iu=24):
    #   0..8   : Front-Left panel  (9 verts, bridges OVER left shoulder to Back-Left 20..12)
    #   8..12  : Left Armpit U-arc (stops at z_armhole!)
    #   12..20 : Back-Left panel   (9 verts)
    #   20..28 : Back-Neck panel   (9 verts, curves cleanly up around back collar!)
    #   28..36 : Back-Right panel  (9 verts)
    #   36..40 : Right Armpit U-arc (stops at z_armhole!)
    #   40..48 : Front-Right panel (9 verts, bridges OVER right shoulder to Back-Right 36..28)
    n_u = 49

    def eval_point(iz, iu, z_override=None):
        z = zs_all[iz] if z_override is None else z_override
        tz = (z - z_hem) / (z_sh_neck - z_hem)
        cy = float(np.interp(z, zs_all, cy_arr))
        rx = float(np.interp(z, zs_all, rx_vest))
        ryf = float(np.interp(z, zs_all, ryf_vest))
        ryb = float(np.interp(z, zs_all, ryb_vest))

        # Front opening angular gap around ang = -pi/2
        if z > z_vtop:
            gap = 0.03 + 0.62 * float(smoothstep(z, z_vtop, z_sh_neck))
        elif z < z_split:
            gap = 0.03 + 0.36 * float(smoothstep(z, z_split, z_hem))
        else:
            gap = 0.025

        # Smooth angular partition matching the 7 topological segments!
        # Above z_armhole, armhole edges pull slightly inward from ±0.18 rad toward ±0.34 rad so sleeves sit free!
        t_ah = float(smoothstep(z, z_armhole, z_sh_outer))
        ah_half = 0.16 + 0.22 * math.sin(t_ah * math.pi * 0.72)  # deepest carve mid-armhole, widens smoothly to shoulder cap
        neck_half = 0.42  # back neck angular span from pi/2

        a_fl0 = -0.5 * math.pi + gap
        a_fl1 = -ah_half
        a_bl0 = +ah_half
        a_bl1 = 0.5 * math.pi - neck_half
        a_br0 = 0.5 * math.pi + neck_half
        a_br1 = math.pi - ah_half
        a_fr0 = math.pi + ah_half
        a_fr1 = 1.5 * math.pi - gap

        if iu <= 8:
            f_seg = iu / 8.0
            ang = a_fl0 + f_seg * (a_fl1 - a_fl0)
            # Shoulder crest drops gracefully from inner neck (f_seg=0) to outer shoulder tip (f_seg=1)
            z_crest = z_sh_neck * (1.0 - f_seg) + z_sh_outer * f_seg
        elif iu <= 12:
            f_seg = (iu - 8) / 4.0
            ang = a_fl1 + f_seg * (a_bl0 - a_fl1)
            z_crest = z_armhole
        elif iu <= 20:
            f_seg = (iu - 12) / 8.0
            ang = a_bl0 + f_seg * (a_bl1 - a_bl0)
            z_crest = z_sh_outer * (1.0 - f_seg) + z_sh_neck * f_seg
        elif iu <= 28:
            f_seg = (iu - 20) / 8.0
            ang = a_bl1 + f_seg * (a_br0 - a_bl1)
            z_crest = z_sh_neck + 0.008 * math.sin(f_seg * math.pi)
        elif iu <= 36:
            f_seg = (iu - 28) / 8.0
            ang = a_br0 + f_seg * (a_br1 - a_br0)
            z_crest = z_sh_neck * (1.0 - f_seg) + z_sh_outer * f_seg
        elif iu <= 40:
            f_seg = (iu - 36) / 4.0
            ang = a_br1 + f_seg * (a_fr0 - a_br1)
            z_crest = z_armhole
        else:
            f_seg = (iu - 40) / 8.0
            ang = a_fr0 + f_seg * (a_fr1 - a_fr0)
            z_crest = z_sh_outer * (1.0 - f_seg) + z_sh_neck * f_seg

        # For rows above z_armhole, interpolate Z smoothly from z_armhole to local z_crest!
        if iz >= n_z_low - 1 and z_override is None:
            frac_hi = (iz - (n_z_low - 1)) / float(n_z_hi)
            z_eff = z_armhole + frac_hi * (z_crest - z_armhole)
            cy = float(np.interp(z_eff, zs_all, cy_arr))
            rx = float(np.interp(z_eff, zs_all, rx_vest))
            ryf = float(np.interp(z_eff, zs_all, ryf_vest))
            ryb = float(np.interp(z_eff, zs_all, ryb_vest))
            # Keep upper front/back chest full outside shirt, rounding gently only at the very shoulder top!
            y_pinch = 1.0 - 0.18 * (frac_hi ** 2.2)
            ryf *= y_pinch
            ryb *= y_pinch
        else:
            z_eff = z
            # Soft U-dip right under the armpit row
            if iz == n_z_low - 1 and (8 < iu < 12 or 36 < iu < 40):
                u_dip = math.sin(((iu - 8) / 4.0 if iu < 20 else (iu - 36) / 4.0) * math.pi)
                z_eff -= 0.012 * u_dip

        ca, sa = math.cos(ang), math.sin(ang)
        ry = ryf if sa < 0 else ryb
        px = ca * rx
        py = cy + sa * ry
        return Vector((px, py, z_eff)), tz

    # Build lower full-circumference grid (rows 0 .. n_z_low-1)
    grid = [[None] * n_u for _ in range(n_z)]
    tvs = [0.0] * n_z
    for iz in range(n_z_low):
        tvs[iz] = (zs_all[iz] - z_hem) / (z_sh_neck - z_hem)
        for iu in range(n_u):
            p, _ = eval_point(iz, iu)
            grid[iz][iu] = bm.verts.new(p)

    # Build upper 3 panel strips (Front-Left 0..8, Back 12..36, Front-Right 40..48) for rows n_z_low .. n_z-1
    upper_ranges = [(0, 8), (12, 36), (40, 48)]
    for iz in range(n_z_low, n_z):
        tvs[iz] = (zs_all[iz] - z_hem) / (z_sh_neck - z_hem)
        for a, b in upper_ranges:
            for iu in range(a, b + 1):
                p, _ = eval_point(iz, iu)
                grid[iz][iu] = bm.verts.new(p)

    # Lower faces (all 48 columns)
    for iz in range(n_z_low - 1):
        for iu in range(n_u - 1):
            f = bm.faces.new([grid[iz][iu], grid[iz][iu + 1], grid[iz + 1][iu + 1], grid[iz + 1][iu]])
            f.smooth = True
            f.material_index = 0
            u0, u1 = iu / (n_u - 1), (iu + 1) / (n_u - 1)
            f.loops[0][uv].uv = (u0 * 2.0, tvs[iz] * 2.0)
            f.loops[1][uv].uv = (u1 * 2.0, tvs[iz] * 2.0)
            f.loops[2][uv].uv = (u1 * 2.0, tvs[iz + 1] * 2.0)
            f.loops[3][uv].uv = (u0 * 2.0, tvs[iz + 1] * 2.0)

    # Upper panel faces
    for iz in range(n_z_low - 1, n_z - 1):
        for a, b in upper_ranges:
            for iu in range(a, b):
                f = bm.faces.new([grid[iz][iu], grid[iz][iu + 1], grid[iz + 1][iu + 1], grid[iz + 1][iu]])
                f.smooth = True
                f.material_index = 0
                u0, u1 = iu / (n_u - 1), (iu + 1) / (n_u - 1)
                f.loops[0][uv].uv = (u0 * 2.0, tvs[iz] * 2.0)
                f.loops[1][uv].uv = (u1 * 2.0, tvs[iz] * 2.0)
                f.loops[2][uv].uv = (u1 * 2.0, tvs[iz + 1] * 2.0)
                f.loops[3][uv].uv = (u0 * 2.0, tvs[iz + 1] * 2.0)

    # Bridge Front-Left (0..8) cleanly OVER left shoulder to Back-Left (20..12) with a smooth rounded shoulder-cap row!
    top = n_z - 1
    l_mid = []
    for k in range(9):
        vf = grid[top][k]
        vb = grid[top][20 - k]
        mid = 0.5 * (vf.co + vb.co) + Vector((0.0, 0.0, 0.020))
        l_mid.append(bm.verts.new(mid))
    for k in range(8):
        f1 = bm.faces.new([grid[top][k], grid[top][k + 1], l_mid[k + 1], l_mid[k]])
        f2 = bm.faces.new([l_mid[k], l_mid[k + 1], grid[top][20 - (k + 1)], grid[top][20 - k]])
        for f in (f1, f2):
            f.smooth = True
            f.material_index = 0

    # Bridge Front-Right (40..48) cleanly OVER right shoulder to Back-Right (36..28)
    r_mid = []
    for k in range(9):
        vf = grid[top][40 + k]
        vb = grid[top][36 - k]
        mid = 0.5 * (vf.co + vb.co) + Vector((0.0, 0.0, 0.020))
        r_mid.append(bm.verts.new(mid))
    for k in range(8):
        f1 = bm.faces.new([grid[top][40 + k], grid[top][40 + k + 1], r_mid[k + 1], r_mid[k]])
        f2 = bm.faces.new([r_mid[k], r_mid[k + 1], grid[top][36 - (k + 1)], grid[top][36 - k]])
        for f in (f1, f2):
            f.smooth = True
            f.material_index = 0

    def vest_front_y(z, x):
        cy = float(np.interp(z, zs_all, cy_arr))
        rx = float(np.interp(z, zs_all, rx_vest))
        ryf = float(np.interp(z, zs_all, ryf_vest))
        s = min(0.95, abs(x) / max(1e-5, rx))
        return float(cy - ryf * math.sqrt(max(0.02, 1.0 - s * s)))

    # Crisp notched waistcoat lapels curving up along the V-opening right to the neck collar!
    for side in (1.0, -1.0):
        lap_zs = [z_vtop - 0.005, z_vtop + 0.060, z_vtop + 0.130, z_vtop + 0.200, z_sh_neck - 0.010]
        lap_xs = [0.014, 0.044, 0.068, 0.078, 0.072]
        lap_rs = [0.010, 0.021, 0.024, 0.020, 0.012]
        pts = [(x * side, vest_front_y(z, x * side) - 0.005, z) for x, z in zip(lap_xs, lap_zs)]
        lf = create_tapered_strand(bm, pts, lap_rs, sides=8, flat_ratio=0.30, uv_layer=uv)
        for f in lf:
            f.material_index = 0

    # Patch hip pockets + left chest welt pocket flush on waistcoat surface!
    def add_pocket(x_c, z_c, w, h, thick=0.011, rot_z=0.0):
        y_c = vest_front_y(z_c, x_c) - 0.003
        b2 = bmesh.new()
        bmesh.ops.create_cube(b2, size=1.0)
        bmesh.ops.scale(b2, vec=(w, thick, h), verts=b2.verts)
        bmesh.ops.bevel(b2, geom=list(b2.edges), offset=0.0035, segments=2, affect="EDGES")
        bmesh.ops.transform(b2, matrix=Matrix.Translation((x_c, y_c, z_c)) @ Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4(), verts=b2.verts)
        vmap = {v: bm.verts.new(v.co) for v in b2.verts}
        for f in b2.faces:
            nf = bm.faces.new([vmap[v] for v in f.verts])
            nf.smooth = True
            nf.material_index = 0
        b2.free()

    add_pocket( 0.104, 0.768, 0.074, 0.090, 0.014, rot_z=-0.46)
    add_pocket(-0.104, 0.768, 0.074, 0.090, 0.014, rot_z= 0.46)
    add_pocket( 0.080, 1.135, 0.056, 0.013, 0.010, rot_z=-0.36)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _make_mesh_obj("orin_waistcoat", bm, mat_vest)
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.0055
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj, "Solidify")
    set_smooth(obj)
    smart_unwrap(obj, angle_limit=50.0)

    # 5 Brass buttons + leather belt & brass buckle cleanly visible in the lower front V-split!
    bm_b = bmesh.new()
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    for bi in range(5):
        bz = 1.045 - bi * 0.048
        bx = -0.008 if bi < 3 else -0.014 - (bi - 2) * 0.010
        by = vest_front_y(bz, bx) - 0.006
        ret = bmesh.ops.create_uvsphere(
            bm_b, u_segments=14, v_segments=8, radius=1.0,
            matrix=Matrix.Translation((bx, by, bz)) @ Matrix.Diagonal((0.0085, 0.0045, 0.0085, 1.0))
        )
        for v in ret["verts"]:
            for f in v.link_faces:
                f.smooth = True
                f.material_index = 0

    z_belt = 0.848
    cy_bt = float(np.interp(z_belt, zs_all, cy_arr))
    rx_bt = float(np.interp(z_belt, zs_all, rx_arr)) + 0.012
    ry_bt = float(np.interp(z_belt, zs_all, ryf_arr)) + 0.012
    belt_pts = [(math.cos(2 * math.pi * k / 28) * rx_bt, cy_bt + math.sin(2 * math.pi * k / 28) * ry_bt, z_belt) for k in range(28)]
    bf = create_tube_from_points(bm_b, belt_pts, (0.005, 0.016), sides=8, closed_ring=True, uv_layer=uv_b)
    for f in bf:
        f.material_index = 1
    by_buck = cy_bt - ry_bt - 0.004
    b_pts = [
        (-0.020, by_buck, z_belt - 0.016),
        ( 0.020, by_buck, z_belt - 0.016),
        ( 0.020, by_buck, z_belt + 0.016),
        (-0.020, by_buck, z_belt + 0.016),
    ]
    bkf = create_tube_from_points(bm_b, b_pts, 0.0045, sides=8, closed_ring=True, uv_layer=uv_b)
    for f in bkf:
        f.material_index = 0

    obj_trim = _make_mesh_obj("orin_waistcoat_trim", bm_b)
    obj_trim.data.materials.append(mat_brass)
    obj_trim.data.materials.append(mat_leather)
    smart_unwrap(obj_trim, angle_limit=55.0)
    return obj, obj_trim, (zs_all, cy_arr, rx_vest, ryf_vest)


def build_orin_props(body, vfs, lm, vest_geom, mat_brass, mat_leather, mat_glass, mat_watch_face):
    """Build Orin's signature brass props (sleeve garters, loupe on cord, pocket watch + draped catenary chain, winding key)."""
    zs, cy_arr, rx_vest, ryf_vest = vest_geom
    co = np.array([v.co[:] for v in body.data.vertices])

    def vest_front_y(z, x):
        cy = float(np.interp(z, zs, cy_arr))
        rx = float(np.interp(z, zs, rx_vest))
        ryf = float(np.interp(z, zs, ryf_vest))
        s = min(0.95, abs(x) / max(1e-5, rx))
        return float(cy - ryf * math.sqrt(max(0.02, 1.0 - s * s)))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Twin Brass Sleeve Garters
    garter_z = lm["elbow_L"][2] + 0.052
    for side in (1.0, -1.0):
        arm_pts = co[[i for i in range(len(co)) if (vfs[i] & FS_UPPERARM) and co[i, 0] * side > 0.14]]
        near = arm_pts[np.abs(arm_pts[:, 2] - garter_z) < 0.032]
        if len(near) == 0:
            near = arm_pts
        c_arm = near.mean(axis=0)
        sh = np.array([lm["shoulder_L"][0] * side, lm["shoulder_L"][1], lm["shoulder_L"][2]])
        el = np.array([lm["elbow_L"][0] * side, lm["elbow_L"][1], lm["elbow_L"][2]])
        axis = el - sh; axis /= np.linalg.norm(axis)
        u_ax = np.cross(axis, np.array([0.0, 1.0, 0.0])); u_ax /= np.linalg.norm(u_ax)
        v_ax = np.cross(axis, u_ax); v_ax /= np.linalg.norm(v_ax)
        r_arm = float(np.percentile(np.linalg.norm((near - c_arm) - ((near - c_arm) @ axis)[:, None] * axis, axis=1), 95)) + 0.011
        for dz_off, dr, tr in [(-0.007, 0.002, 0.0038), (0.0, 0.0, 0.0065), (0.007, 0.002, 0.0038)]:
            rc = c_arm + axis * dz_off
            pts = [rc + (u_ax * math.cos(2 * math.pi * k / 24) + v_ax * math.sin(2 * math.pi * k / 24)) * (r_arm + dr) for k in range(24)]
            fs = create_tube_from_points(bm, pts, (tr * 0.7, tr * 1.0), sides=10, closed_ring=True, uv_layer=uv)
            for f in fs:
                f.material_index = 0

    # 2. Brass Magnifying Loupe on Dark Leather Neck Cord
    nk = np.array(lm["neck_base"])
    loupe_z = 1.095
    loupe_y = vest_front_y(loupe_z, 0.0) - 0.020
    cord_pts = [
        (0.0, loupe_y + 0.004, loupe_z + 0.025),
        (0.038, vest_front_y(loupe_z + 0.10, 0.038) - 0.010, loupe_z + 0.105),
        (0.068, nk[1] - 0.025, nk[2] + 0.022),
        (0.052, nk[1] + 0.052, nk[2] + 0.024),
        (0.0,   nk[1] + 0.078, nk[2] + 0.024),
        (-0.052, nk[1] + 0.052, nk[2] + 0.024),
        (-0.068, nk[1] - 0.025, nk[2] + 0.022),
        (-0.038, vest_front_y(loupe_z + 0.10, -0.038) - 0.010, loupe_z + 0.105),
        (0.0, loupe_y + 0.004, loupe_z + 0.025),
    ]
    for f in create_tube_from_points(bm, cord_pts, 0.0028, sides=8, closed_ring=False, uv_layer=uv):
        f.material_index = 1

    r_loupe = 0.022
    l_ring = [(math.cos(2 * math.pi * k / 24) * r_loupe, loupe_y, loupe_z + math.sin(2 * math.pi * k / 24) * r_loupe) for k in range(24)]
    for f in create_tube_from_points(bm, l_ring, (0.0045, 0.0085), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    ret = bmesh.ops.create_uvsphere(
        bm, u_segments=18, v_segments=10, radius=1.0,
        matrix=Matrix.Translation((0.0, loupe_y, loupe_z)) @ Matrix.Diagonal((r_loupe * 0.88, 0.004, r_loupe * 0.88, 1.0))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True
            f.material_index = 2
    for f in create_tube_from_points(bm, [
        (r_loupe * 0.65, loupe_y, loupe_z - r_loupe * 0.65),
        (r_loupe * 1.35, loupe_y - 0.003, loupe_z - r_loupe * 1.35),
    ], [0.006, 0.008], sides=10, cap_ends=True, uv_layer=uv):
        f.material_index = 0

    # 3. Brass Pocket Watch peeking cleanly out of left hip pocket (+X) + Graceful Catenary Fob Chain!
    pw_x, pw_z = 0.110, 0.835
    pw_y = vest_front_y(pw_z, pw_x) - 0.013
    pw_r = 0.028
    pw_rot = Euler((0.0, 0.0, -0.40), "XYZ").to_matrix()
    pw_ring = [Vector((pw_x, pw_y, pw_z)) + pw_rot @ Vector((math.cos(2 * math.pi * k / 24) * pw_r, 0.0, math.sin(2 * math.pi * k / 24) * pw_r)) for k in range(24)]
    for f in create_tube_from_points(bm, pw_ring, (0.005, 0.009), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    vc = bm.verts.new(Vector((pw_x, pw_y, pw_z)) + pw_rot @ Vector((0.0, -0.004, 0.0)))
    d_ring = [bm.verts.new(Vector((pw_x, pw_y, pw_z)) + pw_rot @ Vector((math.cos(2 * math.pi * k / 24) * pw_r * 0.86, -0.004, math.sin(2 * math.pi * k / 24) * pw_r * 0.86))) for k in range(24)]
    for k in range(24):
        k2 = (k + 1) % 24
        f = bm.faces.new([vc, d_ring[k2], d_ring[k]])
        f.smooth = True
        f.material_index = 3
        a1, a0 = 2.0 * math.pi * k2 / 24, 2.0 * math.pi * k / 24
        f.loops[0][uv].uv = (0.5, 0.5)
        f.loops[1][uv].uv = (0.5 + 0.48 * math.cos(a1), 0.5 + 0.48 * math.sin(a1))
        f.loops[2][uv].uv = (0.5 + 0.48 * math.cos(a0), 0.5 + 0.48 * math.sin(a0))
    crown_top = Vector((pw_x, pw_y, pw_z + pw_r + 0.008))
    for f in create_tube_from_points(bm, [Vector((pw_x, pw_y, pw_z + pw_r)), crown_top], 0.0045, sides=8, uv_layer=uv):
        f.material_index = 0

    # Deep natural catenary curve for pocket-watch chain (matching orin.jpg!)
    btn_pt = Vector((-0.006, vest_front_y(0.995, -0.006) - 0.009, 0.995))
    mid_pt = Vector((0.056, vest_front_y(0.840, 0.056) - 0.022, 0.845))
    chain_pts = [((1 - t) ** 2) * btn_pt + 2 * (1 - t) * t * mid_pt + (t ** 2) * crown_top for t in np.linspace(0.0, 1.0, 18)]
    for f in create_tube_from_points(bm, chain_pts, 0.0040, sides=8, uv_layer=uv):
        f.material_index = 0

    # 4. Large Ornate Brass Clock-Winding Key hanging clearly OUTSIDE right waistcoat hip (-X)!
    # Angled gently outward (+Y rot = +7 deg) so shaft & notched teeth stay 100% clear of the flared coat hem!
    kx = -0.178
    ky = vest_front_y(0.84, -0.125) - 0.032
    k_top = 0.895
    k_bot = 0.610
    k_rot = Euler((0.0, math.radians(7.0), math.radians(22.0)), "XYZ").to_matrix()
    k_orig = Vector((kx, ky, k_top))

    def kw(lp):
        return k_orig + k_rot @ Vector(lp)

    r_bow = 0.036
    bow_pts = [kw((math.cos(2 * math.pi * k / 24) * r_bow, 0.0, -r_bow + math.sin(2 * math.pi * k / 24) * r_bow)) for k in range(24)]
    for f in create_tube_from_points(bm, bow_pts, (0.0095, 0.0075), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    shaft_len = (k_top - k_bot) - 2.0 * r_bow
    shaft_pts = [
        kw((0.0, 0.0, -2.0 * r_bow + 0.004)),
        kw((0.0, 0.0, -2.0 * r_bow - 0.016)),
        kw((0.0, 0.0, -2.0 * r_bow - 0.032)),
        kw((0.0, 0.0, -2.0 * r_bow - shaft_len * 0.5)),
        kw((0.0, 0.0, -2.0 * r_bow - shaft_len)),
    ]
    for f in create_tube_from_points(bm, shaft_pts, [0.013, 0.015, 0.0095, 0.0080, 0.0080], sides=12, cap_ends=True, uv_layer=uv):
        f.material_index = 0
    for z_t, w_t, h_t in [(-2.0 * r_bow - shaft_len + 0.016, 0.038, 0.014), (-2.0 * r_bow - shaft_len + 0.044, 0.034, 0.014)]:
        b2 = bmesh.new()
        bmesh.ops.create_cube(b2, size=1.0)
        bmesh.ops.scale(b2, vec=(w_t, 0.0095, h_t), verts=b2.verts)
        bmesh.ops.bevel(b2, geom=list(b2.edges), offset=0.002, segments=2, affect="EDGES")
        bmesh.ops.translate(b2, vec=(-w_t * 0.5 - 0.004, 0.0, z_t), verts=b2.verts)
        bmesh.ops.transform(b2, matrix=Matrix.Translation(k_orig) @ k_rot.to_4x4(), verts=b2.verts)
        vmap = {v: bm.verts.new(v.co) for v in b2.verts}
        for f in b2.faces:
            nf = bm.faces.new([vmap[v] for v in f.verts]); nf.smooth = True; nf.material_index = 0
        b2.free()
    b2 = bmesh.new()
    bmesh.ops.create_cube(b2, size=1.0)
    bmesh.ops.scale(b2, vec=(0.018, 0.0095, 0.044), verts=b2.verts)
    bmesh.ops.bevel(b2, geom=list(b2.edges), offset=0.002, segments=2, affect="EDGES")
    bmesh.ops.translate(b2, vec=(-0.012, 0.0, -2.0 * r_bow - shaft_len + 0.030), verts=b2.verts)
    bmesh.ops.transform(b2, matrix=Matrix.Translation(k_orig) @ k_rot.to_4x4(), verts=b2.verts)
    vmap = {v: bm.verts.new(v.co) for v in b2.verts}
    for f in b2.faces:
        nf = bm.faces.new([vmap[v] for v in f.verts]); nf.smooth = True; nf.material_index = 0
    b2.free()
    # Leather strap loop holding the key bow to the waistcoat hip!
    loop_pts = [kw((0.032, 0.028, -0.002)), kw((0.004, 0.006, 0.012)), kw((-0.006, -0.010, 0.002)), kw((0.024, 0.020, -0.016))]
    for f in create_tube_from_points(bm, loop_pts, 0.005, sides=8, uv_layer=uv):
        f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _make_mesh_obj("orin_props", bm)
    obj.data.materials.append(mat_brass)
    obj.data.materials.append(mat_leather)
    obj.data.materials.append(mat_glass)
    obj.data.materials.append(mat_watch_face)
    return obj


def build_orin_hair(body, vfs, lm, mat_hair):
    """Sculpt Pixar-quality organic white hair for Orin using BVH projection onto his REAL head mesh:
    1. orin_hair_tufts: skull-hugging soft back-and-sides hair band + 8 varied tapering wispy S-curved locks per side + crown wisps
    2. orin_brows: expressive tapered softly-arched white eyebrows hugging his real brow ridge
    3. orin_beard: FULL jawline-to-chin sculpted white beard wrapping from ear sideburns along cheeks to pointed chin tip!
    """
    eyeL = np.array(lm["eye_L"])
    mouth = np.array(lm["mouth_center"])
    chin = np.array(lm["chin"])
    hb = lm["head_bbox"]
    crown_z = lm["crown_z"]
    head_cy = 0.5 * (hb["min"][1] + hb["max"][1]) + 0.012

    bvh = _build_head_bvh(body, vfs, exclude_ears=True)

    def snap_to_head(probe_pt, fallback_n=(0.0, -1.0, 0.0)):
        loc, nrm, _, _ = bvh.find_nearest(Vector(probe_pt))
        if loc is None:
            return Vector(probe_pt), Vector(fallback_n).normalized()
        return loc, nrm.normalized()

    # --- 1. Organic Side Hair & Back Fringe hugging the REAL skull surface ---
    bm_h = bmesh.new()
    uv_h = bm_h.loops.layers.uv.new("UVMap")

    # Sculpted hair fringe cushion wrapping from left temple (-16 deg) around the lower occiput (+90 deg) to right temple (+196 deg)
    n_arc = 30
    n_prof = 12
    ring_grid = []
    for i in range(n_arc):
        u_f = i / (n_arc - 1)
        ang = math.radians(-16.0 + 212.0 * u_f)
        ca, sa = math.cos(ang), math.sin(ang)
        end_t = float(smoothstep(u_f, 0.0, 0.14) * smoothstep(u_f, 1.0, 0.86))
        # Wrap slightly lower behind the ears / occiput (NOT a high horizontal headband!)
        cz = eyeL[2] + 0.036 * abs(ca) - 0.018 * max(0.0, sa) - 0.008 * max(0.0, -sa)
        probe = Vector((ca * 0.16, head_cy + sa * 0.16, cz))
        loc, nrm = snap_to_head(probe, (ca, sa, 0.0))
        thick_out = (0.016 + 0.016 * abs(ca)) * (0.35 + 0.65 * end_t)
        h_half = (0.038 + 0.014 * abs(ca)) * (0.35 + 0.65 * end_t)
        rad_dir = Vector((nrm.x, nrm.y, 0.0)).normalized()
        ring = []
        for j in range(n_prof):
            th = 2.0 * math.pi * j / n_prof
            out_s = math.cos(th)
            up_s = math.sin(th)
            wave = 1.0 + 0.12 * math.sin(ang * 9.0 + up_s * 2.0)
            rad_off = -0.006 if out_s < 0 else (out_s * thick_out * wave + 0.004)
            p = loc + rad_dir * rad_off + Vector((0.0, 0.0, up_s * h_half))
            ring.append(bm_h.verts.new(p))
        ring_grid.append((ring, u_f))

    for i in range(n_arc - 1):
        r0, u0 = ring_grid[i]
        r1, u1 = ring_grid[i + 1]
        for j in range(n_prof):
            j2 = (j + 1) % n_prof
            f = bm_h.faces.new([r0[j], r1[j], r1[j2], r0[j2]])
            f.smooth = True
            f.loops[0][uv_h].uv = (u0 * 3.0, j / n_prof)
            f.loops[1][uv_h].uv = (u1 * 3.0, j / n_prof)
            f.loops[2][uv_h].uv = (u1 * 3.0, (j + 1) / n_prof)
            f.loops[3][uv_h].uv = (u0 * 3.0, (j + 1) / n_prof)
    bm_h.faces.new(ring_grid[0][0][::-1]).smooth = True
    bm_h.faces.new(ring_grid[-1][0]).smooth = True

    # Soft fluffy curved-upward cloud locks fanning off the temples & above ears (matching orin.jpg, NOT spiky cones!)
    for side in (1.0, -1.0):
        wisp_specs = [
            # Soft upturned fluffy waves sweeping cleanly outward and gently back
            (  -6.0, 0.068, [(0.00, 0.00, 0.00), (0.024, 0.006, 0.012), (0.048, 0.014, 0.028), (0.062, 0.018, 0.046)], [0.020, 0.022, 0.015, 0.0055]),
            (   2.0, 0.056, [(0.00, 0.00, 0.00), (0.032, 0.008, 0.004), (0.064, 0.016, 0.014), (0.084, 0.020, 0.030)], [0.024, 0.026, 0.018, 0.0060]),
            (  10.0, 0.040, [(0.00, 0.00, 0.00), (0.032, 0.010, -0.004), (0.066, 0.018, 0.000), (0.086, 0.024, 0.010)], [0.024, 0.026, 0.018, 0.0060]),
            (  18.0, 0.024, [(0.00, 0.00, 0.00), (0.028, 0.014, -0.008), (0.056, 0.024, -0.008), (0.070, 0.032, -0.002)], [0.022, 0.022, 0.015, 0.0055]),
            (  34.0, 0.030, [(0.00, 0.00, 0.00), (0.022, 0.022, 0.000), (0.044, 0.038, 0.004), (0.056, 0.048, 0.010)], [0.020, 0.021, 0.014, 0.0055]),
            (  -8.0, 0.036, [(0.00, 0.00, 0.00), (0.022, 0.002, -0.004), (0.048, 0.010, -0.004), (0.064, 0.016, 0.004)], [0.018, 0.019, 0.013, 0.0050]),
        ]
        for ang_d, zo, offs, rads in wisp_specs:
            ang = math.radians(ang_d) if side > 0 else math.radians(180.0 - ang_d)
            probe = Vector((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] + zo))
            loc, _ = snap_to_head(probe, (side, 0.0, 0.0))
            root = loc - Vector((side * 0.006, 0.0, 0.0))
            pts = [(root.x + dx * side, root.y + dy, root.z + dz) for dx, dy, dz in offs]
            create_tapered_strand(bm_h, pts, rads, sides=12, flat_ratio=0.52, uv_layer=uv_h)

    # Delicate stray wisps on top of bald crown (reaching Z = 1.700 m!)
    for dx, dy, h_w, tx in [(0.000, -0.008, 0.015, 0.011), (-0.006, 0.002, 0.013, -0.012), (0.007, 0.005, 0.011, 0.009)]:
        pts = [
            (dx, head_cy + dy, crown_z - 0.005),
            (dx + tx * 0.45, head_cy + dy + 0.003, crown_z + h_w * 0.65),
            (dx + tx, head_cy + dy + 0.006, crown_z + h_w),
        ]
        create_tapered_strand(bm_h, pts, [0.0038, 0.0026, 0.0008], sides=8, flat_ratio=0.72, uv_layer=uv_h)

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    obj_hair = _make_mesh_obj("orin_hair_tufts", bm_h, mat_hair)
    mod = obj_hair.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_hair, "Subsurf")
    set_smooth(obj_hair)

    # --- 2. Expressive Softly-Arched White Eyebrows hugging REAL brow ridge ---
    bm_br = bmesh.new()
    uv_br = bm_br.loops.layers.uv.new("UVMap")
    for side in (1.0, -1.0):
        bx_vals = [0.012, 0.028, 0.048, 0.068, 0.086]
        bz_offs = [0.029, 0.036, 0.037, 0.032, 0.022]
        r_vals  = [0.0088, 0.0118, 0.0112, 0.0082, 0.0028]
        pts = []
        for bx, bzo in zip(bx_vals, bz_offs):
            loc, nrm = snap_to_head((bx * side, -0.18, eyeL[2] + bzo))
            pts.append(loc + nrm * 0.0035)
        create_tapered_strand(bm_br, pts, r_vals, sides=10, flat_ratio=0.52, uv_layer=uv_br)
    obj_brows = _make_mesh_obj("orin_brows", bm_br, mat_hair)
    mod = obj_brows.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_brows, "Subsurf")
    set_smooth(obj_brows)

    # --- 3. FULL JAWLINE-TO-CHIN SCULPTED WHITE BEARD (BVH-projected onto REAL cheeks & jaw!) ---
    # Wraps cleanly from right ear sideburn -> cheek jawline -> full chin & pointed tip -> left ear sideburn!
    bm_bd = bmesh.new()
    uv_bd = bm_bd.loops.layers.uv.new("UVMap")
    n_u = 33   # across full jaw from right ear (-1) through center chin (0) to left ear (+1)
    n_v = 11   # from upper jawline border (0) down to pointed beard bottom edge (1)

    beard_tip_z = chin[2] - 0.032

    outer_grid = []
    inner_grid = []
    for iv in range(n_v):
        tv = iv / (n_v - 1)  # 0=upper cheek/under-lip rim, 1=lower beard tip/jaw contour
        row_o = []
        row_i = []
        for iu in range(n_u):
            tu = -1.0 + 2.0 * (iu / (n_u - 1))  # -1..+1
            au = abs(tu)
            # Angular sweep around the face from -88 deg (right ear sideburn) to +88 deg (left ear sideburn)!
            ang = tu * math.radians(86.0)
            # Top beard border: dips cleanly below the warm smiling lower lip at center, rises along cheeks up to sideburns!
            z_top = (mouth[2] - 0.022) + 0.092 * (au ** 1.60)
            # Bottom beard border: lush pointed V-chin tip at center, sweeping smoothly up along jaw toward ears!
            z_bot = beard_tip_z + 0.095 * (au ** 1.25)
            z = z_top * (1.0 - tv) + z_bot * tv

            # Query the REAL head/jaw mesh surface at this (ang, z) so beard hugs cheeks with ZERO clipping or wires!
            probe = Vector((math.sin(ang) * 0.16, head_cy - math.cos(ang) * 0.16, max(chin[2] + 0.004, z)))
            loc, nrm = snap_to_head(probe, (math.sin(ang), -math.cos(ang), -0.25))
            # Outward radial direction (blend face normal with horizontal jaw direction for smooth drape)
            out_dir = (nrm * 0.65 + Vector((math.sin(ang), -math.cos(ang), -0.18)).normalized() * 0.35).normalized()

            # For vertices hanging below chin tip (z < chin_z), taper gracefully forward-and-inward to a soft sculpted point!
            hang_t = float(smoothstep(z, chin[2] + 0.008, beard_tip_z))
            base_pt = Vector((loc.x * (1.0 - 0.38 * hang_t), loc.y - 0.006 * hang_t * (1.0 - au), z))

            # Lush beard thickness: full 1.8 cm at center chin, 1.1 cm along full jawline, tapering smoothly at top rim & tips!
            end_fade = float(smoothstep(au, 1.0, 0.82))
            rim_fade = math.sin(tv * math.pi * 0.90 + 0.14)
            plush = (0.019 * (1.0 - 0.42 * au) + 0.004) * rim_fade * (0.25 + 0.75 * end_fade)
            # Subtle vertical combed-hair sculpted fluting
            flute = 0.0020 * math.cos(tu * 14.0 * math.pi) * math.sin(tv * math.pi) * end_fade

            po = base_pt + out_dir * (plush + flute + 0.004)
            # Inner backing embeds slightly inside jaw surface so ZERO gap from side or underside!
            pi_pt = base_pt - out_dir * 0.006 + Vector((0.0, 0.014 * hang_t * (1.0 - 0.5 * au), 0.004 * tv))
            row_o.append(bm_bd.verts.new(po))
            row_i.append(bm_bd.verts.new(pi_pt))
        outer_grid.append((row_o, tv))
        inner_grid.append((row_i, tv))

    for iv in range(n_v - 1):
        r0, tv0 = outer_grid[iv]
        r1, tv1 = outer_grid[iv + 1]
        for iu in range(n_u - 1):
            u0, u1 = iu / (n_u - 1), (iu + 1) / (n_u - 1)
            f = bm_bd.faces.new([r0[iu], r1[iu], r1[iu + 1], r0[iu + 1]])
            f.smooth = True
            f.loops[0][uv_bd].uv = (u0 * 2.5, tv0)
            f.loops[1][uv_bd].uv = (u0 * 2.5, tv1)
            f.loops[2][uv_bd].uv = (u1 * 2.5, tv1)
            f.loops[3][uv_bd].uv = (u1 * 2.5, tv0)
    for iv in range(n_v - 1):
        r0, _ = inner_grid[iv]
        r1, _ = inner_grid[iv + 1]
        for iu in range(n_u - 1):
            bm_bd.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]]).smooth = True
    for iu in range(n_u - 1):
        bm_bd.faces.new([outer_grid[0][0][iu], outer_grid[0][0][iu + 1], inner_grid[0][0][iu + 1], inner_grid[0][0][iu]]).smooth = True
        bm_bd.faces.new([outer_grid[-1][0][iu + 1], outer_grid[-1][0][iu], inner_grid[-1][0][iu], inner_grid[-1][0][iu + 1]]).smooth = True
    for iv in range(n_v - 1):
        bm_bd.faces.new([outer_grid[iv][0][0], inner_grid[iv][0][0], inner_grid[iv + 1][0][0], outer_grid[iv + 1][0][0]]).smooth = True
        bm_bd.faces.new([outer_grid[iv + 1][0][-1], inner_grid[iv + 1][0][-1], inner_grid[iv][0][-1], outer_grid[iv][0][-1]]).smooth = True

    bmesh.ops.recalc_face_normals(bm_bd, faces=bm_bd.faces)
    obj_beard = _make_mesh_obj("orin_beard", bm_bd, mat_hair)
    mod = obj_beard.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_beard, "Subsurf")
    set_smooth(obj_beard)
    return obj_hair, obj_brows, obj_beard


def build_watch_face_texture(tex_dir):
    size = 256
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    dx, dy = xx - 0.5, yy - 0.5
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    col = np.zeros((size, size, 4), dtype=np.float32)
    col[:, :, 0] = 0.95 - 0.08 * smoothstep(r, 0.35, 0.50)
    col[:, :, 1] = 0.92 - 0.09 * smoothstep(r, 0.35, 0.50)
    col[:, :, 2] = 0.84 - 0.10 * smoothstep(r, 0.35, 0.50)
    col[:, :, 3] = 1.0
    ring = smoothstep(np.abs(r - 0.42), 0.018, 0.008)
    ticks = smoothstep(np.abs(np.sin(ang * 6.0)), 0.14, 0.05) * smoothstep(r, 0.30, 0.33) * smoothstep(r, 0.43, 0.41)

    def hand_mask(angle_rad, length, width):
        ux, uy = math.cos(angle_rad), math.sin(angle_rad)
        proj = dx * ux + dy * uy
        perp = np.abs(-dx * uy + dy * ux)
        return (proj > -0.04) & (proj < length) & (perp < width * (1.0 - 0.35 * np.clip(proj / length, 0, 1)))

    ink = np.clip(ring * 0.7 + ticks * 0.9 + hand_mask(math.radians(145), 0.24, 0.020) + hand_mask(math.radians(32), 0.33, 0.014) + (r < 0.032), 0.0, 1.0)
    for c in range(3):
        col[:, :, c] = col[:, :, c] * (1.0 - ink) + (0.10 if c < 2 else 0.14) * ink
    img = save_rgba_image("orin_watch_face", col, os.path.join(tex_dir, "orin_watch_face.png"), "sRGB")
    return make_pbr_material("orin_watch_face_mat", (0.92, 0.89, 0.80), 0.22, 0.0, color_img=img)


def build_orin_model(save_path=None, tex_dir=None, render_dir=None):
    clear_scene()
    if tex_dir is None:
        tex_dir = os.path.join(RUN_DIR, "tex", "orin")
    os.makedirs(tex_dir, exist_ok=True)

    # 1. Load & reshape CC0 stylized base body to Orin's exact 1.70 m elder silhouette
    body, vfs, eye_local = load_base_body("orin_body")
    lm = reshape_for_character(body, vfs, eye_local, "orin")
    bake_procedural_skin_textures(body, vfs, tex_dir, "orin", lm, size=1024)

    # 2. Warm naturalistic PBR materials calibrated straight against orin.jpg!
    vc, vo, vn = make_fabric_textures(tex_dir, "orin_vest", (0.48, 0.31, 0.20), rough=0.84, weave_freq=180, weave_amp=0.035, seed=11)
    mat_vest = make_pbr_material("orin_vest_mat", (0.48, 0.31, 0.20), 0.84, 0.0, vc, vo, vn, 0.45)

    sc, so, sn = make_fabric_textures(tex_dir, "orin_shirt", (0.60, 0.66, 0.69), rough=0.80, weave_freq=200, weave_amp=0.032, seed=12)
    mat_shirt = make_pbr_material("orin_shirt_mat", (0.60, 0.66, 0.69), 0.80, 0.0, sc, so, sn, 0.35)

    cc, co_t, cn = make_fabric_textures(tex_dir, "orin_cravat", (0.64, 0.40, 0.43), rough=0.68, weave_freq=220, weave_amp=0.025, seed=13)
    mat_cravat = make_pbr_material("orin_cravat_mat", (0.64, 0.40, 0.43), 0.68, 0.0, cc, co_t, cn, 0.30)

    tc, to, tn = make_fabric_textures(tex_dir, "orin_trousers", (0.34, 0.33, 0.30), rough=0.85, weave_freq=190, weave_amp=0.035, seed=14)
    mat_trousers = make_pbr_material("orin_trousers_mat", (0.34, 0.33, 0.30), 0.85, 0.0, tc, to, tn, 0.40)

    lc, lo, ln = make_leather_textures(tex_dir, "orin_leather", (0.42, 0.26, 0.16), rough=0.44, seed=15)
    mat_leather = make_pbr_material("orin_leather_mat", (0.42, 0.26, 0.16), 0.44, 0.0, lc, lo, ln, 0.50)
    mat_sole = make_pbr_material("orin_sole_mat", (0.18, 0.11, 0.07), 0.72, 0.0)

    bc, bo, bn = make_brass_textures(tex_dir, "orin_brass", (0.86, 0.68, 0.32), rough=0.25, seed=16)
    mat_brass = make_pbr_material("orin_brass_mat", (0.86, 0.68, 0.32), 0.25, 0.92, bc, bo, bn, 0.30)

    mat_glass = make_pbr_material("orin_glass_mat", (0.84, 0.92, 0.95), 0.04, 0.0, alpha_blend=True, alpha_value=0.30)
    mat_watch_face = build_watch_face_texture(tex_dir)

    hc, ho, hn = make_hair_textures(tex_dir, "orin_hair", (0.85, 0.84, 0.82), (0.97, 0.96, 0.94), rough=0.58, seed=17)
    mat_hair = make_pbr_material("orin_hair_mat", (0.92, 0.91, 0.89), 0.58, 0.0, hc, ho, hn, 0.45)

    # 3. Real 3D multi-layered dark-brown eyes & mouth interior (teeth, gums, tongue)!
    eyes_obj, eye_metrics = build_real_eyes(
        "orin", lm, tex_dir,
        iris_inner=(0.38, 0.21, 0.10), iris_outer=(0.14, 0.07, 0.03),
        iris_frac=0.48, pupil_share=0.48, rest_out_deg=0.0
    )
    mouth_obj = build_mouth_interior("orin", body, lm, tex_dir)
    lm["eye_metrics"] = eye_metrics

    # 4. Build clothing, shoes, hair/beard/brows, and brass props!
    trousers = build_orin_trousers(body, vfs, lm, mat_trousers)
    shoes = build_orin_shoes(lm, mat_leather, mat_sole)
    shirt = build_orin_shirt(body, vfs, lm, mat_shirt)
    cravat = build_orin_cravat(lm, mat_cravat)
    waistcoat, trim, vest_geom = build_orin_waistcoat(body, vfs, lm, mat_vest, mat_brass, mat_leather)
    props = build_orin_props(body, vfs, lm, vest_geom, mat_brass, mat_leather, mat_glass, mat_watch_face)
    hair_tufts, brows, beard = build_orin_hair(body, vfs, lm, mat_hair)

    # 5. Inset covered torso/leg/foot skin vertices AND covered shirt/trouser inner vertices inside waistcoat!
    me_b = body.data
    me_b.update()
    cuff_keep = lm["elbow_L"][2] - 0.015
    for i, v in enumerate(me_b.vertices):
        s = vfs[i]
        if s & (FS_HEAD | FS_NECK | FS_HAND):
            continue
        if (s & FS_FOREARM) and v.co.z < cuff_keep:
            continue
        if (s & FS_CHEST) and v.co.z > lm["neck_base"][2] - 0.04:
            continue
        if s & FS_FOOT:
            v.co -= v.normal * 0.014
            v.co.z = max(0.025, v.co.z * 0.72)
        else:
            v.co -= v.normal * 0.009
    me_b.update()

    # Tuck covered upper-back shirt & rear-hip trouser vertices gently inside the waistcoat so ZERO cloth pokes through!
    zs_v, cy_v, rx_v, ryf_v, ryb_v = vest_geom[0], vest_geom[1], vest_geom[2], vest_geom[3], None
    # Measure exact waistcoat back Y from waistcoat vertices so tuck is surgical
    for under_obj, z_lo, z_hi, x_lim in [
        (shirt, 0.85, lm["shoulder_L"][2] + 0.075, 0.155),
        (trousers, 0.65, 0.94, 0.145),
    ]:
        me_u = under_obj.data
        me_u.update()
        for v in me_u.vertices:
            if z_lo < v.co.z < z_hi and abs(v.co.x) < x_lim:
                cy = float(np.interp(v.co.z, zs_v, cy_v))
                if under_obj is shirt and v.co.y < cy - 0.01 and v.co.z > 1.07:
                    continue
                if under_obj is trousers and v.co.y < cy - 0.03 and v.co.z < 0.86:
                    continue
                w_z = float(smoothstep(v.co.z, z_lo, z_lo + 0.04) * smoothstep(v.co.z, z_hi, z_hi - 0.03))
                w_x = float(smoothstep(abs(v.co.x), x_lim, x_lim - 0.025))
                w = w_z * w_x
                v.co.x *= (1.0 - 0.12 * w)
                v.co.y = cy + (v.co.y - cy) * (1.0 - 0.22 * w)
                if under_obj is shirt and v.co.z > lm["shoulder_L"][2] - 0.02:
                    v.co.z -= 0.010 * w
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

    # Fine uniform scale to hit exact 1.700 m dressed height!
    target_h = 1.700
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
    print(f"ORIN v3 built: height={z_max:.4f} m, objects={len(all_meshes)}, triangles={tri_total}")
    for o in all_meshes:
        ot = sum(len(p.vertices) - 2 for p in o.data.polygons)
        print(f"  {o.name:22s}: verts={len(o.data.vertices):6d} tris={ot:6d}")

    lm_path = os.path.join(RUN_DIR, "orin_landmarks.json")
    os.makedirs(os.path.dirname(lm_path), exist_ok=True)
    with open(lm_path, "w") as f:
        json.dump(lm, f, indent=2)

    if save_path is None:
        save_path = os.path.join(RAW_DIR, "orin_body.blend")
    save_blend(save_path)
    print(f"Saved {save_path}")

    if render_dir is not None:
        render_character_sheet(render_dir, "orin", z_max, REF_ORIN)


if __name__ == "__main__":
    rdir = os.path.join(RUN_DIR, "inspect", "orin_v5")
    build_orin_model(render_dir=rdir)
