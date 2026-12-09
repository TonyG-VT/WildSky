"""build_orin.py: Build Orin (the 70-year-old clockmaker, 1.70 m) from CC0 GEO-body_male_stylized,
with aged elder likeness, connected anatomical mouth (lips wrapping teeth/gums), real 3D eyes,
layered strand-tuft white hair/brows/moustache/beard, warm dove-grey cotton rolled-sleeve shirt
with cloth folds, dusty-rose silk cravat, seamless tailored walnut wool waistcoat (zero shoulder holes,
stitched lapels/pockets, 5 brass buttons + buttonholes), wool trousers with knee/ankle folds,
stitched leather Oxfords, and gleaming brass props (sleeve garters, loupe on cord, pocket watch +
real linked fob chain from button to pocket, and clock-winding key hanging from his belt on a ring & chain).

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
    """Measure smooth symmetric torso (cy, rx_side, ry_front, ry_back) vs Z."""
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


def _add_chain_links(bm, pts, link_len=0.011, link_w=0.0052, wire_r=0.0018, mat_idx=0, uv_layer=None):
    """Build crisp alternating interlocking 3D oval brass chain links along a 3D curve `pts`."""
    pts = [Vector(p) for p in pts]
    # Resample curve by arc length!
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + (b - a).length)
    total = cum[-1]
    if total < 1e-4:
        return
    step = link_len * 0.72
    n_links = max(2, int(round(total / step)))

    def sample(s):
        s = max(0.0, min(total, s))
        for i in range(len(cum) - 1):
            if s <= cum[i + 1] or i == len(cum) - 2:
                seg = max(1e-8, cum[i + 1] - cum[i])
                t = (s - cum[i]) / seg
                p = pts[i].lerp(pts[i + 1], t)
                tan = (pts[i + 1] - pts[i]).normalized()
                return p, tan
        return pts[-1], (pts[-1] - pts[-2]).normalized()

    for li in range(n_links):
        s_mid = (li + 0.5) / n_links * total
        c, tan = sample(s_mid)
        ref = Vector((0.0, -1.0, 0.0)) if abs(tan.y) < 0.85 else Vector((1.0, 0.0, 0.0))
        u = tan.cross(ref).normalized()
        v = tan.cross(u).normalized()
        # Alternate link orientation by 90 deg so real chain links visibly interlock!
        if li % 2 == 1:
            u, v = v, -u
        a_rad = link_len * 0.52
        b_rad = link_w * 0.50
        ring_pts = [
            c + tan * (math.cos(2.0 * math.pi * k / 12) * a_rad) + u * (math.sin(2.0 * math.pi * k / 12) * b_rad)
            for k in range(12)
        ]
        fs = create_tube_from_points(bm, ring_pts, wire_r, sides=6, closed_ring=True, uv_layer=uv_layer)
        for f in fs:
            f.material_index = mat_idx


def build_orin_trousers(body, vfs, lm, mat):
    """Build Orin's tailored straight-leg warm charcoal wool trousers with pressed crease & natural knee/ankle folds."""
    ankle_z = lm["ankle_L"][2] - 0.012
    waist_z = lm["crotch_z"] + 0.165
    obj = _extract_body_shell(
        body, vfs, FS_THIGH | FS_CALF | FS_BELLY,
        "orin_trousers", offset=0.011, z_min=ankle_z, z_max=waist_z,
        smooth_iters=4, solidify=0.0038, mat=mat
    )
    me = obj.data
    knee_z = lm["knee_L"][2]
    for v in me.vertices:
        t = float(smoothstep(v.co.z, knee_z + 0.12, ankle_z))
        cx = 0.092 if v.co.x > 0 else -0.092
        dx = v.co.x - cx
        dy = v.co.y
        r = math.hypot(dx, dy)
        if t > 0.001:
            # Clean tailored straight trouser leg + gentle ankle break folds right above shoes!
            ankle_fold = 0.0038 * math.sin((v.co.z - ankle_z) * 2.0 * math.pi / 0.055) * float(smoothstep(v.co.z, ankle_z + 0.14, ankle_z + 0.02))
            min_r = 0.063 - 0.005 * t + ankle_fold
            if 0.008 < r < min_r:
                s = min_r / r
                blend = 0.82 * t
                v.co.x = cx + dx * (1.0 + blend * (s - 1.0))
                v.co.y = dy * (1.0 + blend * (s - 1.0))
        # Subtle pressed vertical trouser front crease & soft horizontal folds behind knees!
        front_crease = math.exp(-0.5 * (dx / 0.014) ** 2) * (1.0 if dy < -0.02 else 0.0) * float(smoothstep(v.co.z, waist_z - 0.04, knee_z + 0.15))
        v.co.y -= 0.0028 * front_crease
        # Soft horizontal fabric fold waves at back & sides of knee!
        knee_band = float(gaussian_1d(v.co.z, knee_z, 0.055))
        if knee_band > 0.05 and dy > -0.01:
            fold = 0.0035 * math.sin((v.co.z - knee_z) * 2.0 * math.pi / 0.036) * knee_band
            v.co.y += fold
    me.update()
    smart_unwrap(obj, angle_limit=52.0)
    return obj


def build_orin_shoes(lm, mat_leather, mat_sole):
    """Sculpt classic walnut-brown leather Oxford dress shoes with toe-cap seam, eyelet facings, laces & stitched welt."""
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
        n_u = 22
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
                    # Subtle stitched toe-cap ridge around t=0.68!
                    cap_bump = 0.0018 * math.exp(-((t - 0.68) / 0.028) ** 2) * (sa ** 0.5)
                    z = z_base + (h_top - z_base) * (sa ** 0.72) + cap_bump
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

        # Sole & stacked heel
        n_s = 24
        sole_top_ring = []
        sole_bot_ring = []
        for k in range(n_s):
            ang = 2.0 * math.pi * k / n_s
            ca, sa = math.cos(ang), math.sin(ang)
            t_along = 0.5 - 0.5 * sa
            y = y_back - t_along * (foot_len + 0.008) + 0.004
            w_s = (foot_w * 1.08) * (0.84 + 0.20 * math.sin(t_along * math.pi))
            x = sx + ca * w_s
            z_bot = 0.0 if (t_along < 0.28 or t_along > 0.44) else 0.004 * math.sin(((t_along - 0.28) / 0.16) * math.pi)
            z_top = (heel_h + 0.003) if t_along < 0.30 else (sole_h + 0.0045)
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

        # Raised leather vamp seam & crisp Oxford laces
        y_cap = y_back - 0.67 * foot_len
        cap_pts = []
        for k in range(11):
            th = math.pi * (k / 10.0)
            cap_pts.append((sx + math.cos(th) * (foot_w * 0.92), y_cap - math.sin(th) * 0.006, sole_h + 0.006 + math.sin(th) * 0.044))
        for f in create_tube_from_points(bm, cap_pts, 0.0022, sides=6, uv_layer=uv):
            f.material_index = 0

        for li in range(4):
            tl = 0.36 + li * 0.068
            yl = y_back - tl * foot_len
            tt = (tl - 0.34) / 0.66
            zl = ankle_h * (1.0 - 0.44 * smoothstep(tt, 0.0, 0.62)) + 0.003
            lw = foot_w * 0.38
            pts = [
                (sx - lw, yl, zl - 0.007),
                (sx - lw * 0.35, yl - 0.002, zl + 0.002),
                (sx + lw * 0.35, yl - 0.002, zl + 0.002),
                (sx + lw, yl, zl - 0.007),
            ]
            for f in create_tube_from_points(bm, pts, 0.0026, sides=6, uv_layer=uv):
                f.material_index = 1

    build_one_shoe(1.0)
    build_one_shoe(-1.0)

    obj = _make_mesh_obj("orin_shoes", bm)
    obj.data.materials.append(mat_leather)
    obj.data.materials.append(mat_sole)
    smart_unwrap(obj, angle_limit=55.0)
    return obj


def build_orin_shirt(body, vfs, lm, mat_shirt):
    """Build Orin's warm DOVE-GREY cotton collared shirt with gathered fabric folds above the brass garters & rolled cuffs."""
    el_z = lm["elbow_L"][2]
    nk_z = lm["neck_base"][2]
    waist_z = lm["crotch_z"] + 0.14
    cuff_z = el_z - 0.032
    garter_z = el_z + 0.052

    obj = _extract_body_shell(
        body, vfs, FS_CHEST | FS_SHOULDER | FS_UPPERARM | FS_FOREARM | FS_BELLY | FS_NECK,
        "orin_shirt", offset=0.0085, z_min=waist_z, z_max=nk_z + 0.030,
        smooth_iters=4, solidify=0.0030, mat=mat_shirt
    )

    # Sculpt organic gathered cotton sleeve folds above the brass sleeve garters & around elbow bends!
    me_s = obj.data
    me_s.update()
    for v in me_s.vertices:
        if abs(v.co.x) > 0.145:
            # Gentle puffy blouson gather right ABOVE the sleeve garter (matching orin.jpg!)
            above_g = float(gaussian_1d(v.co.z, garter_z + 0.042, 0.035))
            cinch_g = float(gaussian_1d(v.co.z, garter_z, 0.015))
            fold_wave = 0.0042 * math.sin((v.co.z - garter_z) * 2.0 * math.pi / 0.034) * float(smoothstep(v.co.z, cuff_z, garter_z + 0.12))
            radial = Vector((v.normal.x, v.normal.y, 0.0))
            if radial.length > 1e-4:
                radial.normalize()
                v.co += radial * (0.0085 * above_g - 0.0035 * cinch_g + fold_wave * above_g)
    me_s.update()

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
        # Crisp double-rolled cotton sleeve cuff folds!
        for dz_off, rad_boost, tube_r in [(-0.004, 0.013, 0.0125), (0.018, 0.012, 0.0115)]:
            rc = c_arm - axis * dz_off
            ring_pts = [rc + (u_ax * math.cos(2 * math.pi * k / 24) + v_ax * math.sin(2 * math.pi * k / 24)) * (r_arm + rad_boost) for k in range(24)]
            create_tube_from_points(bm, ring_pts, (tube_r * 0.85, tube_r * 1.15), sides=12, closed_ring=True, uv_layer=uv)

    # Neat folded grey cotton shirt collar framing the dusty-rose cravat!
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

    r_band = 0.073
    band_pts = [
        (math.cos(2 * math.pi * k / 28) * r_band,
         nk[1] + math.sin(2 * math.pi * k / 28) * (r_band * 1.02) - 0.005,
         nk[2] + 0.008)
        for k in range(28)
    ]
    create_tube_from_points(bm, band_pts, (0.011, 0.015), sides=10, closed_ring=True, uv_layer=uv)

    knot_y = nk[1] - r_band - 0.014
    knot_z = nk[2] - 0.012
    bmesh.ops.create_icosphere(
        bm, subdivisions=3, radius=1.0,
        matrix=Matrix.Translation((0.0, knot_y, knot_z)) @ Matrix.Diagonal((0.032, 0.020, 0.024, 1.0))
    )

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


def build_orin_waistcoat(body, shirt, vfs, lm, mat_vest, mat_brass, mat_leather):
    """Build Orin's Savile-Row tailored long walnut wool waistcoat:
    - ZERO shoulder holes! Shoulder straps & armholes are measured directly against `orin_shirt` via BVH so
      every vest edge sits cleanly 9+ mm proud of the shirt with smooth finished piping/binding!
    - Crisp tailored notched lapels hugging the V-opening up to the collar
    - Surface-conforming curved patch hip pockets (open pocket mouth for pocket watch!) + chest welt pocket
    - 5 gleaming brass buttons with stitched buttonholes + leather belt & brass buckle in lower split!
    """
    co = np.array([v.co[:] for v in body.data.vertices])
    z_hem = lm["crotch_z"] - 0.165
    z_waist = lm["crotch_z"] + 0.125
    z_split = lm["crotch_z"] + 0.088
    z_vtop = lm["shoulder_L"][2] - 0.185
    z_armhole = lm["shoulder_L"][2] - 0.140
    z_sh_outer = lm["shoulder_L"][2] + 0.062  # cleanly ABOVE the shirt shoulder top!
    z_sh_neck = lm["neck_base"][2] + 0.024

    n_z_low = 20
    n_z_hi = 10
    zs_low = np.linspace(z_hem, z_armhole, n_z_low)
    zs_all = np.concatenate([zs_low, np.linspace(z_armhole, z_sh_neck, n_z_hi + 1)[1:]])
    n_z = len(zs_all)

    zs_m, cy_arr, rx_arr, ryf_arr, ryb_arr = _body_torso_radii(co, vfs, z_hem, z_sh_neck, n_z=n_z)
    cy_arr = np.interp(zs_all, zs_m, cy_arr)
    rx_arr = np.interp(zs_all, zs_m, rx_arr)
    ryf_arr = np.interp(zs_all, zs_m, ryf_arr)
    ryb_arr = np.interp(zs_all, zs_m, ryb_arr)

    rx_vest = np.zeros(n_z)
    ryf_vest = np.zeros(n_z)
    ryb_vest = np.zeros(n_z)
    for iz, z in enumerate(zs_all):
        t_low = float(smoothstep(z, z_waist, z_hem))
        t_hi = float(smoothstep(z, z_waist, z_sh_neck))
        # Tailored waist -> clean A-line skirt -> crisp chest & shoulder strap clearing shirt cleanly!
        rx_target = 0.134 + 0.040 * t_low + 0.026 * math.sin(t_hi * math.pi * 0.78)
        ryf_target = 0.106 + 0.024 * t_low + 0.028 * math.sin(t_hi * math.pi * 0.80) - 0.006 * (t_hi ** 2.2)
        ryb_target = 0.108 + 0.032 * t_low + 0.030 * math.sin(t_hi * math.pi * 0.80) - 0.005 * (t_hi ** 2.2)
        rx_vest[iz] = max(rx_arr[iz] + 0.024, rx_target)
        ryf_vest[iz] = max(ryf_arr[iz] + 0.026, ryf_target)
        ryb_vest[iz] = max(ryb_arr[iz] + 0.030, ryb_target)
    for _ in range(5):
        for arr in (rx_vest, ryf_vest, ryb_vest):
            tmp = arr.copy()
            tmp[1:-1] = 0.25 * arr[:-2] + 0.50 * arr[1:-1] + 0.25 * arr[2:]
            arr[:] = tmp

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    n_u = 49

    # Build BVH on shirt torso so shoulder straps NEVER sink below shirt surface (ZERO shoulder holes!)
    bm_sh = bmesh.new()
    bm_sh.from_mesh(shirt.data)
    bm_sh.normal_update()
    bvh_shirt = BVHTree.FromBMesh(bm_sh)
    bm_sh.free()

    def eval_point(iz, iu, z_override=None):
        z = zs_all[iz] if z_override is None else z_override
        tz = (z - z_hem) / (z_sh_neck - z_hem)
        cy = float(np.interp(z, zs_all, cy_arr))
        rx = float(np.interp(z, zs_all, rx_vest))
        ryf = float(np.interp(z, zs_all, ryf_vest))
        ryb = float(np.interp(z, zs_all, ryb_vest))

        if z > z_vtop:
            gap = 0.03 + 0.62 * float(smoothstep(z, z_vtop, z_sh_neck))
        elif z < z_split:
            gap = 0.03 + 0.36 * float(smoothstep(z, z_split, z_hem))
        else:
            gap = 0.025

        t_ah = float(smoothstep(z, z_armhole, z_sh_outer))
        # Crisp U-armhole curving gently inward so grey sleeves sit completely free with clean wool edges!
        ah_half = 0.20 + 0.24 * math.sin(t_ah * math.pi * 0.72)
        neck_half = 0.42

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

        if iz >= n_z_low - 1 and z_override is None:
            frac_hi = (iz - (n_z_low - 1)) / float(n_z_hi)
            z_eff = z_armhole + frac_hi * (z_crest - z_armhole)
            cy = float(np.interp(z_eff, zs_all, cy_arr))
            rx = float(np.interp(z_eff, zs_all, rx_vest))
            ryf = float(np.interp(z_eff, zs_all, ryf_vest))
            ryb = float(np.interp(z_eff, zs_all, ryb_vest))
            # Keep chest & shoulder straps full outside shirt (subtle round only at very top!)
            y_pinch = 1.0 - 0.10 * (frac_hi ** 2.4)
            ryf *= y_pinch
            ryb *= y_pinch
        else:
            z_eff = z
            if iz == n_z_low - 1 and (8 < iu < 12 or 36 < iu < 40):
                u_dip = math.sin(((iu - 8) / 4.0 if iu < 20 else (iu - 36) / 4.0) * math.pi)
                z_eff -= 0.012 * u_dip

        ca, sa = math.cos(ang), math.sin(ang)
        ry = ryf if sa < 0 else ryb
        # Subtle tailored waist dart seam & gentle cloth fold near waist bend
        waist_fold = 0.0022 * math.sin((z_eff - z_waist) * 2.0 * math.pi / 0.045) * float(gaussian_1d(z_eff, z_waist, 0.055))
        px = ca * (rx + waist_fold)
        py = cy + sa * (ry + waist_fold)
        p = Vector((px, py, z_eff))

        # Safety push proud of shirt on upper torso / shoulders so ZERO shirt poke-through holes ever appear!
        if z_eff > z_armhole - 0.02 and abs(px) < 0.165:
            loc, nrm, _, dist = bvh_shirt.find_nearest(p)
            if loc is not None:
                n_hat = nrm.normalized()
                signed = (p - loc).dot(n_hat)
                if signed < 0.011:
                    p = loc + n_hat * 0.011
        return p, tz

    grid = [[None] * n_u for _ in range(n_z)]
    tvs = [0.0] * n_z
    for iz in range(n_z_low):
        tvs[iz] = (zs_all[iz] - z_hem) / (z_sh_neck - z_hem)
        for iu in range(n_u):
            p, _ = eval_point(iz, iu)
            grid[iz][iu] = bm.verts.new(p)

    upper_ranges = [(0, 8), (12, 36), (40, 48)]
    for iz in range(n_z_low, n_z):
        tvs[iz] = (zs_all[iz] - z_hem) / (z_sh_neck - z_hem)
        for a, b in upper_ranges:
            for iu in range(a, b + 1):
                p, _ = eval_point(iz, iu)
                grid[iz][iu] = bm.verts.new(p)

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

    # Bridge shoulder straps cleanly OVER the top of the shirt shoulders (BVH-cleared!)
    top = n_z - 1
    def make_bridge_mid(vf, vb):
        mid = 0.5 * (vf.co + vb.co) + Vector((0.0, 0.0, 0.024))
        loc, nrm, _, _ = bvh_shirt.find_nearest(mid)
        if loc is not None:
            n_hat = nrm.normalized()
            if (mid - loc).dot(n_hat) < 0.013:
                mid = loc + n_hat * 0.013
        return bm.verts.new(mid)

    l_mid = [make_bridge_mid(grid[top][k], grid[top][20 - k]) for k in range(9)]
    for k in range(8):
        f1 = bm.faces.new([grid[top][k], grid[top][k + 1], l_mid[k + 1], l_mid[k]])
        f2 = bm.faces.new([l_mid[k], l_mid[k + 1], grid[top][20 - (k + 1)], grid[top][20 - k]])
        for f in (f1, f2):
            f.smooth = True; f.material_index = 0

    r_mid = [make_bridge_mid(grid[top][40 + k], grid[top][36 - k]) for k in range(9)]
    for k in range(8):
        f1 = bm.faces.new([grid[top][40 + k], grid[top][40 + k + 1], r_mid[k + 1], r_mid[k]])
        f2 = bm.faces.new([r_mid[k], r_mid[k + 1], grid[top][36 - (k + 1)], grid[top][36 - k]])
        for f in (f1, f2):
            f.smooth = True; f.material_index = 0

    # Smooth 2 gentle passes along the shoulder bridge seams so armholes & shoulder straps are razor-clean!
    for _ in range(2):
        for row_m in (l_mid, r_mid):
            for k in range(1, len(row_m) - 1):
                row_m[k].co = row_m[k].co.lerp(0.5 * (row_m[k - 1].co + row_m[k + 1].co), 0.35)

    # Crisp wool piping/binding cleanly framing BOTH armhole loops (hides raw edges & gives Savile-Row finish!)
    l_arm_loop = (
        [grid[iz][8].co.copy() for iz in range(n_z_low - 1, n_z)]
        + [l_mid[8].co.copy()]
        + [grid[iz][12].co.copy() for iz in range(n_z - 1, n_z_low - 2, -1)]
        + [grid[n_z_low - 1][k].co.copy() for k in (11, 10, 9)]
    )
    r_arm_loop = (
        [grid[iz][40].co.copy() for iz in range(n_z_low - 1, n_z)]
        + [r_mid[0].co.copy()]
        + [grid[iz][36].co.copy() for iz in range(n_z - 1, n_z_low - 2, -1)]
        + [grid[n_z_low - 1][k].co.copy() for k in (37, 38, 39)]
    )
    for loop_pts in (l_arm_loop, r_arm_loop):
        for f in create_tube_from_points(bm, loop_pts, 0.0052, sides=8, closed_ring=True, uv_layer=uv):
            f.material_index = 0

    def vest_front_y(z, x):
        cy = float(np.interp(z, zs_all, cy_arr))
        rx = float(np.interp(z, zs_all, rx_vest))
        ryf = float(np.interp(z, zs_all, ryf_vest))
        s = min(0.95, abs(x) / max(1e-5, rx))
        return float(cy - ryf * math.sqrt(max(0.02, 1.0 - s * s)))

    # Crisp flat tailored notched lapels conforming to the front V-opening (matching orin.jpg!)
    for side in (1.0, -1.0):
        lap_zs = [z_vtop - 0.004, z_vtop + 0.055, z_vtop + 0.125, z_vtop + 0.195, z_sh_neck - 0.006]
        lap_xs = [0.015, 0.044, 0.070, 0.080, 0.074]
        lap_ws = [0.010, 0.022, 0.027, 0.023, 0.014]
        pts = [(x * side, vest_front_y(z, x * side) - 0.004, z) for x, z in zip(lap_xs, lap_zs)]
        for f in create_tapered_strand(bm, pts, lap_ws, sides=8, flat_ratio=0.22, uv_layer=uv):
            f.material_index = 0

    # Surface-conforming curved patch hip pockets (open top rim for watch!) + chest welt pocket!
    def add_curved_patch_pocket(ang_center_deg, z_bot, z_top, half_span_deg, pouch_out=0.0075):
        n_pu, n_pv = 12, 8
        pgrid = []
        for iv in range(n_pv):
            fv = iv / (n_pv - 1)
            z = z_bot + fv * (z_top - z_bot)
            cy = float(np.interp(z, zs_all, cy_arr))
            rx = float(np.interp(z, zs_all, rx_vest)) + 0.005
            ryf = float(np.interp(z, zs_all, ryf_vest)) + 0.005
            # Round bottom corners of patch pocket cleanly like orin.jpg!
            row_span = half_span_deg * (0.72 + 0.28 * math.sin(min(1.0, fv * 2.2) * math.pi * 0.5))
            row = []
            for iu in range(n_pu):
                fu = iu / (n_pu - 1)
                ang = math.radians(ang_center_deg + (2.0 * fu - 1.0) * row_span)
                ca, sa = math.cos(ang), math.sin(ang)
                # Slightly pouched open pocket top, stitched flush along bottom & side borders!
                edge_s = math.sin(fu * math.pi)
                pouch = pouch_out * edge_s * (0.35 + 0.65 * fv)
                px = ca * (rx + pouch)
                py = cy + sa * (ryf + pouch)
                row.append(bm.verts.new((px, py, z)))
            pgrid.append((row, fv))
        for iv in range(n_pv - 1):
            r0, fv0 = pgrid[iv]; r1, fv1 = pgrid[iv + 1]
            for iu in range(n_pu - 1):
                f = bm.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
                f.smooth = True; f.material_index = 0
        # Top stitched pocket lip trim
        top_pts = [v.co.copy() for v in pgrid[-1][0]]
        for f in create_tube_from_points(bm, top_pts, 0.0042, sides=6, uv_layer=uv):
            f.material_index = 0

    # Left hip patch pocket (+X, ang ~ -55 deg, generous open pouch for watch!) & right hip patch pocket
    add_curved_patch_pocket(-55.0, 0.715, 0.822, 16.5, pouch_out=0.017)
    add_curved_patch_pocket(-125.0, 0.715, 0.822, 16.0, pouch_out=0.008)
    # Left chest stitched welt pocket!
    add_curved_patch_pocket(-60.0, 1.125, 1.142, 11.5, pouch_out=0.005)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _make_mesh_obj("orin_waistcoat", bm, mat_vest)
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = 0.0055
    mod.offset = -1.0
    mod.use_rim = True
    _apply_modifier(obj, "Solidify")
    set_smooth(obj)
    smart_unwrap(obj, angle_limit=50.0)

    # 5 Gleaming Brass Buttons + stitched buttonhole trims + leather belt & brass buckle!
    bm_b = bmesh.new()
    uv_b = bm_b.loops.layers.uv.new("UVMap")
    button_positions = []
    for bi in range(5):
        bz = 1.045 - bi * 0.048
        bx = -0.008 if bi < 3 else -0.015 - (bi - 2) * 0.010
        by = vest_front_y(bz, bx) - 0.0055
        button_positions.append(Vector((bx, by, bz)))
        # Beveled brass button body
        ret = bmesh.ops.create_uvsphere(
            bm_b, u_segments=14, v_segments=8, radius=1.0,
            matrix=Matrix.Translation((bx, by, bz)) @ Matrix.Diagonal((0.0082, 0.0042, 0.0082, 1.0))
        )
        for v in ret["verts"]:
            for f in v.link_faces:
                f.smooth = True; f.material_index = 0
        # Tiny dark stitched buttonhole horizontal slit beside each button!
        bh_pts = [(bx + 0.009, by + 0.001, bz), (bx + 0.023, by + 0.001, bz)]
        for f in create_tube_from_points(bm_b, bh_pts, 0.0016, sides=6, uv_layer=uv_b):
            f.material_index = 1

    z_belt = 0.850
    cy_bt = float(np.interp(z_belt, zs_all, cy_arr))
    rx_bt = float(np.interp(z_belt, zs_all, rx_arr)) + 0.014
    ry_bt = float(np.interp(z_belt, zs_all, ryf_arr)) + 0.014
    belt_pts = [(math.cos(2 * math.pi * k / 28) * rx_bt, cy_bt + math.sin(2 * math.pi * k / 28) * ry_bt, z_belt) for k in range(28)]
    for f in create_tube_from_points(bm_b, belt_pts, (0.0055, 0.016), sides=8, closed_ring=True, uv_layer=uv_b):
        f.material_index = 1
    by_buck = cy_bt - ry_bt - 0.0045
    b_pts = [
        (-0.020, by_buck, z_belt - 0.016),
        ( 0.020, by_buck, z_belt - 0.016),
        ( 0.020, by_buck, z_belt + 0.016),
        (-0.020, by_buck, z_belt + 0.016),
    ]
    for f in create_tube_from_points(bm_b, b_pts, 0.0048, sides=8, closed_ring=True, uv_layer=uv_b):
        f.material_index = 0

    obj_trim = _make_mesh_obj("orin_waistcoat_trim", bm_b)
    obj_trim.data.materials.append(mat_brass)
    obj_trim.data.materials.append(mat_leather)
    smart_unwrap(obj_trim, angle_limit=55.0)
    return obj, obj_trim, (zs_all, cy_arr, rx_vest, ryf_vest, button_positions)


def build_orin_props(body, waistcoat, vfs, lm, vest_geom, mat_brass, mat_leather, mat_glass, mat_watch_face):
    """Build Orin's gleaming brass props with ZERO floating parts:
    1. Twin beveled brass sleeve garters hugging his grey cotton sleeves
    2. Brass magnifying loupe on dark leather neck cord
    3. Brass pocket watch tucked INSIDE his left patch pocket + REAL LINKED BRASS CHAIN from the 3rd waistcoat button!
    4. Ornate brass clock-winding key hanging FLUSH at his right hip from a leather belt fob + brass split-ring + chain!
    """
    zs, cy_arr, rx_vest, ryf_vest, button_positions = vest_geom
    co = np.array([v.co[:] for v in body.data.vertices])

    # BVH on waistcoat so watch chain & key fob hug the REAL vest surface with zero floating!
    bm_v = bmesh.new()
    bm_v.from_mesh(waistcoat.data)
    bm_v.normal_update()
    bvh_vest = BVHTree.FromBMesh(bm_v)
    bm_v.free()

    def snap_vest(pt, off=0.0045):
        loc, nrm, _, _ = bvh_vest.find_nearest(Vector(pt))
        if loc is None:
            return Vector(pt)
        return loc + nrm.normalized() * off

    def vest_front_y(z, x):
        cy = float(np.interp(z, zs, cy_arr))
        rx = float(np.interp(z, zs, rx_vest))
        ryf = float(np.interp(z, zs, ryf_vest))
        s = min(0.95, abs(x) / max(1e-5, rx))
        return float(cy - ryf * math.sqrt(max(0.02, 1.0 - s * s)))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Sleek Beveled Brass Sleeve Garters hugging grey cotton sleeves tightly!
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
        r_arm = float(np.percentile(np.linalg.norm((near - c_arm) - ((near - c_arm) @ axis)[:, None] * axis, axis=1), 95)) + 0.0085
        for dz_off, dr, tr in [(-0.008, 0.0022, 0.0036), (0.0, 0.0, 0.0068), (0.008, 0.0022, 0.0036)]:
            rc = c_arm + axis * dz_off
            pts = [rc + (u_ax * math.cos(2 * math.pi * k / 28) + v_ax * math.sin(2 * math.pi * k / 28)) * (r_arm + dr) for k in range(28)]
            for f in create_tube_from_points(bm, pts, (tr * 0.65, tr * 1.0), sides=10, closed_ring=True, uv_layer=uv):
                f.material_index = 0

    # 2. Gleaming Brass Magnifying Loupe on Dark Leather Neck Cord
    nk = np.array(lm["neck_base"])
    loupe_z = 1.098
    loupe_y = vest_front_y(loupe_z, 0.0) - 0.017
    cord_pts = [
        (0.0, loupe_y + 0.003, loupe_z + 0.024),
        (0.036, vest_front_y(loupe_z + 0.10, 0.036) - 0.009, loupe_z + 0.105),
        (0.068, nk[1] - 0.025, nk[2] + 0.022),
        (0.052, nk[1] + 0.052, nk[2] + 0.024),
        (0.0,   nk[1] + 0.078, nk[2] + 0.024),
        (-0.052, nk[1] + 0.052, nk[2] + 0.024),
        (-0.068, nk[1] - 0.025, nk[2] + 0.022),
        (-0.036, vest_front_y(loupe_z + 0.10, -0.036) - 0.009, loupe_z + 0.105),
        (0.0, loupe_y + 0.003, loupe_z + 0.024),
    ]
    for f in create_tube_from_points(bm, cord_pts, 0.0028, sides=8, closed_ring=False, uv_layer=uv):
        f.material_index = 1

    r_loupe = 0.022
    l_ring = [(math.cos(2 * math.pi * k / 28) * r_loupe, loupe_y, loupe_z + math.sin(2 * math.pi * k / 28) * r_loupe) for k in range(28)]
    for f in create_tube_from_points(bm, l_ring, (0.0048, 0.0085), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    ret = bmesh.ops.create_uvsphere(
        bm, u_segments=18, v_segments=10, radius=1.0,
        matrix=Matrix.Translation((0.0, loupe_y, loupe_z)) @ Matrix.Diagonal((r_loupe * 0.88, 0.004, r_loupe * 0.88, 1.0))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True; f.material_index = 2
    for f in create_tube_from_points(bm, [
        (r_loupe * 0.65, loupe_y, loupe_z - r_loupe * 0.65),
        (r_loupe * 1.35, loupe_y - 0.003, loupe_z - r_loupe * 1.35),
    ], [0.006, 0.008], sides=10, cap_ends=True, uv_layer=uv):
        f.material_index = 0

    # 3. Brass Pocket Watch tucked HALFWAY INSIDE left patch pocket (+X) + REAL LINKED BRASS CHAIN from 3rd button!
    # Lower half tucks INSIDE open pocket mouth (behind front pocket wall at +0.017, proud of vest at +0.008)!
    ang_pw = math.radians(-55.0)
    pw_r = 0.027
    pw_z = 0.824
    cy_pw = float(np.interp(pw_z, zs, cy_arr))
    rx_pw = float(np.interp(pw_z, zs, rx_vest)) + 0.0095
    ryf_pw = float(np.interp(pw_z, zs, ryf_vest)) + 0.0095
    pw_x = math.cos(ang_pw) * rx_pw
    pw_y = cy_pw + math.sin(ang_pw) * ryf_pw
    pw_rot = Euler((0.0, 0.0, -0.52), "XYZ").to_matrix()
    pw_c = Vector((pw_x, pw_y, pw_z))
    pw_ring = [pw_c + pw_rot @ Vector((math.cos(2 * math.pi * k / 28) * pw_r, 0.0, math.sin(2 * math.pi * k / 28) * pw_r)) for k in range(28)]
    for f in create_tube_from_points(bm, pw_ring, (0.0052, 0.009), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    vc = bm.verts.new(pw_c + pw_rot @ Vector((0.0, -0.0045, 0.0)))
    d_ring = [bm.verts.new(pw_c + pw_rot @ Vector((math.cos(2 * math.pi * k / 24) * pw_r * 0.86, -0.0045, math.sin(2 * math.pi * k / 24) * pw_r * 0.86))) for k in range(24)]
    for k in range(24):
        k2 = (k + 1) % 24
        f = bm.faces.new([vc, d_ring[k2], d_ring[k]])
        f.smooth = True; f.material_index = 3
        a1, a0 = 2.0 * math.pi * k2 / 24, 2.0 * math.pi * k / 24
        f.loops[0][uv].uv = (0.5, 0.5)
        f.loops[1][uv].uv = (0.5 + 0.48 * math.cos(a1), 0.5 + 0.48 * math.sin(a1))
        f.loops[2][uv].uv = (0.5 + 0.48 * math.cos(a0), 0.5 + 0.48 * math.sin(a0))
    # Watch stem & brass bow ring
    stem_top = pw_c + Vector((0.0, 0.0, pw_r + 0.009))
    for f in create_tube_from_points(bm, [pw_c + Vector((0.0, 0.0, pw_r - 0.002)), stem_top], 0.0045, sides=8, uv_layer=uv):
        f.material_index = 0
    bow_c = stem_top + Vector((0.0, 0.0, 0.007))
    wbow_pts = [bow_c + pw_rot @ Vector((math.cos(2 * math.pi * k / 14) * 0.0085, 0.0, math.sin(2 * math.pi * k / 14) * 0.0085)) for k in range(14)]
    for f in create_tube_from_points(bm, wbow_pts, 0.0022, sides=6, closed_ring=True, uv_layer=uv):
        f.material_index = 0

    # Real Linked Brass Fob Chain running DIRECTLY from the 3rd brass button -> graceful catenary -> pocket watch bow!
    btn_anchor = button_positions[2] + Vector((0.003, -0.002, 0.0))  # 3rd waistcoat button!
    # Tiny brass T-bar clasp right at the button!
    for f in create_tube_from_points(bm, [btn_anchor + Vector((0.0, -0.001, -0.009)), btn_anchor + Vector((0.0, -0.001, 0.009))], 0.0022, sides=6, uv_layer=uv):
        f.material_index = 0
    # Smoothly draped catenary curve hugged 5 mm proud of the waistcoat!
    mid_swag = snap_vest((0.055, vest_front_y(0.875, 0.055) - 0.02, 0.872), off=0.0065)
    chain_pts = []
    for t in np.linspace(0.0, 1.0, 20):
        p_raw = ((1 - t) ** 2) * btn_anchor + 2 * (1 - t) * t * mid_swag + (t ** 2) * bow_c
        # Keep intermediate links hugging smoothly outside waistcoat (zero clipping & zero floating!)
        if 0.08 < t < 0.92:
            p_raw = snap_vest(p_raw, off=0.0060)
        chain_pts.append(p_raw)
    _add_chain_links(bm, chain_pts, link_len=0.0115, link_w=0.0058, wire_r=0.0020, mat_idx=0, uv_layer=uv)

    # 4. Ornate Brass Clock-Winding Key HANGING FROM BELT/WAISTCOAT HIP ON A LEATHER FOB + BRASS RING & CHAIN!
    # Anchored directly at the right hip waist (-X, z=0.865), hanging FLUSH against the right waistcoat skirt!
    ang_key = math.radians(-144.0)
    z_anchor = 0.880
    cy_ka = float(np.interp(z_anchor, zs, cy_arr))
    rx_ka = float(np.interp(z_anchor, zs, rx_vest))
    ryf_ka = float(np.interp(z_anchor, zs, ryf_vest))
    anchor_pt = snap_vest((math.cos(ang_key) * (rx_ka + 0.02), cy_ka + math.sin(ang_key) * (ryf_ka + 0.02), z_anchor), off=0.003)

    # A) Stitched brown leather belt-fob tab bolted/looped directly onto the waistcoat waist/belt side!
    fob_top = snap_vest((anchor_pt.x * 0.96, anchor_pt.y, z_anchor + 0.024), off=0.003)
    fob_bot = snap_vest((anchor_pt.x * 1.01, anchor_pt.y - 0.004, z_anchor - 0.012), off=0.007)
    for f in create_tube_from_points(bm, [fob_top, anchor_pt + Vector((-0.003, -0.002, 0.004)), fob_bot], (0.0085, 0.0042), sides=8, cap_ends=True, uv_layer=uv):
        f.material_index = 1
    # Small brass rivet anchoring fob tab to waist!
    ret = bmesh.ops.create_uvsphere(
        bm, u_segments=10, v_segments=6, radius=0.0048,
        matrix=Matrix.Translation(fob_top + Vector((-0.002, -0.002, -0.004)))
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.smooth = True; f.material_index = 0

    # B) Gleaming Brass Split-Ring hanging directly from the leather fob!
    ring_c = fob_bot + Vector((-0.004, -0.004, -0.008))
    ring_rot = Euler((0.0, 0.0, math.radians(38.0)), "XYZ").to_matrix()
    sring_pts = [ring_c + ring_rot @ Vector((math.cos(2 * math.pi * k / 18) * 0.014, 0.0, math.sin(2 * math.pi * k / 18) * 0.014)) for k in range(18)]
    for f in create_tube_from_points(bm, sring_pts, 0.0032, sides=8, closed_ring=True, uv_layer=uv):
        f.material_index = 0

    # C) Short 3-link brass hanging chain connecting split-ring DIRECTLY into the key's top bow!
    ch_top = ring_c + Vector((0.0, 0.0, -0.012))
    k_top_pt = snap_vest((ring_c.x - 0.008, ring_c.y - 0.006, ring_c.z - 0.042), off=0.011)
    _add_chain_links(bm, [ch_top, ch_top.lerp(k_top_pt, 0.5), k_top_pt], link_len=0.012, link_w=0.0065, wire_r=0.0022, mat_idx=0, uv_layer=uv)

    # D) Ornate Brass Clock-Winding Key hanging flush along the A-line right waistcoat skirt (ZERO floating gap!)
    # Match exact A-line slope of right vest hem so key lies gently against wool fabric all the way down!
    skirt_bot = snap_vest((k_top_pt.x - 0.036, k_top_pt.y - 0.010, 0.615), off=0.012)
    key_dir = (skirt_bot - k_top_pt).normalized()
    # Local key basis: -Z along key_dir (shaft downward), +X pointing roughly outward/front-right, +Y toward vest
    k_z = -key_dir
    k_y = Vector((0.45, 0.89, 0.0)).normalized()
    k_x = k_y.cross(k_z).normalized()
    k_y = k_z.cross(k_x).normalized()
    k_rot = Matrix((
        (k_x.x, k_y.x, k_z.x),
        (k_x.y, k_y.y, k_z.y),
        (k_x.z, k_y.z, k_z.z),
    ))
    k_orig = k_top_pt + Vector((0.0, 0.0, 0.004))

    def kw(lp):
        return k_orig + k_rot @ Vector(lp)

    r_bow = 0.030
    bow_pts = [kw((math.cos(2 * math.pi * k / 28) * r_bow, 0.0, -r_bow + math.sin(2 * math.pi * k / 28) * r_bow)) for k in range(28)]
    for f in create_tube_from_points(bm, bow_pts, (0.0080, 0.0065), sides=10, closed_ring=True, uv_layer=uv):
        f.material_index = 0
    # Decorative inner scroll ring inside bow for clockmaker character!
    ibow_pts = [kw((math.cos(2 * math.pi * k / 20) * (r_bow * 0.58), 0.0, -r_bow + math.sin(2 * math.pi * k / 20) * (r_bow * 0.58))) for k in range(20)]
    for f in create_tube_from_points(bm, ibow_pts, 0.0032, sides=8, closed_ring=True, uv_layer=uv):
        f.material_index = 0

    shaft_len = 0.175
    shaft_pts = [
        kw((0.0, 0.0, -2.0 * r_bow + 0.004)),
        kw((0.0, 0.0, -2.0 * r_bow - 0.014)),
        kw((0.0, 0.0, -2.0 * r_bow - 0.028)),
        kw((0.0, 0.0, -2.0 * r_bow - shaft_len * 0.5)),
        kw((0.0, 0.0, -2.0 * r_bow - shaft_len)),
    ]
    for f in create_tube_from_points(bm, shaft_pts, [0.011, 0.0135, 0.0085, 0.0072, 0.0072], sides=12, cap_ends=True, uv_layer=uv):
        f.material_index = 0
    for z_t, w_t, h_t in [(-2.0 * r_bow - shaft_len + 0.014, 0.034, 0.012), (-2.0 * r_bow - shaft_len + 0.038, 0.030, 0.012)]:
        b2 = bmesh.new()
        bmesh.ops.create_cube(b2, size=1.0)
        bmesh.ops.scale(b2, vec=(w_t, 0.0085, h_t), verts=b2.verts)
        bmesh.ops.bevel(b2, geom=list(b2.edges), offset=0.002, segments=2, affect="EDGES")
        bmesh.ops.translate(b2, vec=(-w_t * 0.5 - 0.003, 0.0, z_t), verts=b2.verts)
        bmesh.ops.transform(b2, matrix=Matrix.Translation(k_orig) @ k_rot.to_4x4(), verts=b2.verts)
        vmap = {v: bm.verts.new(v.co) for v in b2.verts}
        for f in b2.faces:
            nf = bm.faces.new([vmap[v] for v in f.verts]); nf.smooth = True; nf.material_index = 0
        b2.free()
    b2 = bmesh.new()
    bmesh.ops.create_cube(b2, size=1.0)
    bmesh.ops.scale(b2, vec=(0.015, 0.0085, 0.038), verts=b2.verts)
    bmesh.ops.bevel(b2, geom=list(b2.edges), offset=0.002, segments=2, affect="EDGES")
    bmesh.ops.translate(b2, vec=(-0.010, 0.0, -2.0 * r_bow - shaft_len + 0.026), verts=b2.verts)
    bmesh.ops.transform(b2, matrix=Matrix.Translation(k_orig) @ k_rot.to_4x4(), verts=b2.verts)
    vmap = {v: bm.verts.new(v.co) for v in b2.verts}
    for f in b2.faces:
        nf = bm.faces.new([vmap[v] for v in f.verts]); nf.smooth = True; nf.material_index = 0
    b2.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _make_mesh_obj("orin_props", bm)
    obj.data.materials.append(mat_brass)
    obj.data.materials.append(mat_leather)
    obj.data.materials.append(mat_glass)
    obj.data.materials.append(mat_watch_face)
    return obj


def build_orin_hair(body, vfs, lm, mat_hair):
    """Build REAL layered strand-tuft white hair for Orin (ZERO solid blocks, ZERO cartoon wing shapes!):
    1. orin_hair_tufts: 30+ varied wispy S-curved strands per side sweeping softly behind/above ears & down nape + crown wisps
    2. orin_brows: 13 overlapping wispy tapered brow strands per eyebrow (NOT thick clay blocks!)
    3. orin_moustache: 16 layered silver-white moustache strands cleanly ABOVE his visible shaped upper lip!
    4. orin_beard: 66+ layered overlapping tapered beard locks cleanly BELOW his visible lower lip, moving with his Jaw!
    """
    eyeL = np.array(lm["eye_L"])
    nose = np.array(lm["nose_tip"])
    mouth = np.array(lm["mouth_center"])
    mw = float(lm["mouth_half_w"])
    chin = np.array(lm["chin"])
    hb = lm["head_bbox"]
    crown_z = lm["crown_z"]
    head_cy = 0.5 * (hb["min"][1] + hb["max"][1]) + 0.012
    rng = np.random.default_rng(701)

    bvh = _build_head_bvh(body, vfs, exclude_ears=True)

    def snap_to_head(probe_pt, fallback_n=(0.0, -1.0, 0.0)):
        loc, nrm, _, _ = bvh.find_nearest(Vector(probe_pt))
        if loc is None:
            return Vector(probe_pt), Vector(fallback_n).normalized()
        return loc, nrm.normalized()

    # --- 1. WISPY LAYERED SIDE & NAPE HAIR TUFTS (matching orin.jpg — soft feathered clouds, NOT wings!) ---
    bm_h = bmesh.new()
    uv_h = bm_h.loops.layers.uv.new("UVMap")

    # Subtle recessed root pad strictly behind temples/occiput so zero bald skin gap peeks between locks!
    n_arc, n_prof = 26, 8
    ring_grid = []
    for i in range(n_arc):
        u_f = i / (n_arc - 1)
        ang = math.radians(-10.0 + 200.0 * u_f)
        ca, sa = math.cos(ang), math.sin(ang)
        end_t = float(smoothstep(u_f, 0.0, 0.16) * smoothstep(u_f, 1.0, 0.84))
        cz = eyeL[2] + 0.026 * abs(ca) - 0.022 * max(0.0, sa)
        loc, nrm = snap_to_head((ca * 0.16, head_cy + sa * 0.16, cz), (ca, sa, 0.0))
        thick_out = (0.009 + 0.006 * abs(ca)) * (0.25 + 0.75 * end_t)
        h_half = (0.028 + 0.008 * abs(ca)) * (0.30 + 0.70 * end_t)
        rad_dir = Vector((nrm.x, nrm.y, 0.0)).normalized()
        ring = []
        for j in range(n_prof):
            th = 2.0 * math.pi * j / n_prof
            out_s, up_s = math.cos(th), math.sin(th)
            rad_off = -0.005 if out_s < 0 else (out_s * thick_out + 0.002)
            ring.append(bm_h.verts.new(loc + rad_dir * rad_off + Vector((0.0, 0.0, up_s * h_half))))
        ring_grid.append((ring, u_f))
    for i in range(n_arc - 1):
        r0, u0 = ring_grid[i]; r1, u1 = ring_grid[i + 1]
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

    # Layered wispy soft-tuft hair locks curving softly back & up behind temples/ears (matching orin.jpg — soft fluffy curls, NOT spiky needles!)
    for side in (1.0, -1.0):
        # Tier A: 12 soft fluffy curved locks along temple & above ear
        for k in range(12):
            fk = k / 11.0
            ang_d = -10.0 + 70.0 * fk + float(rng.uniform(-2.5, 2.5))
            zo = 0.056 - 0.044 * fk + float(rng.uniform(-0.006, 0.006))
            ang = math.radians(ang_d) if side > 0 else math.radians(180.0 - ang_d)
            loc, _ = snap_to_head((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] + zo), (side, 0.0, 0.0))
            root = loc - Vector((side * 0.005, 0.0, 0.0))
            L = 0.046 + 0.016 * math.sin(fk * math.pi) + float(rng.uniform(-0.005, 0.006))
            lift = 0.022 * (1.0 - fk * 1.35) + float(rng.uniform(-0.004, 0.005))
            back = 0.028 + 0.028 * fk
            r0 = 0.0135 + float(rng.uniform(-0.002, 0.0025))
            # Soft upturned curl wave (tips curl gently back & upward, NEVER straight spikes!)
            pts = [
                root,
                root + Vector((side * L * 0.35, back * 0.25, lift * 0.15 + 0.003)),
                root + Vector((side * L * 0.72, back * 0.62, lift * 0.55 + 0.006)),
                root + Vector((side * L * 0.96, back * 1.00, lift * 1.08 + 0.005)),
                root + Vector((side * L * 0.98, back * 1.24, lift * 1.32 - 0.004 * fk)),
            ]
            create_tapered_strand(bm_h, pts, [r0 * 0.90, r0 * 1.08, r0 * 0.85, r0 * 0.50, 0.0026], sides=6, flat_ratio=0.52, uv_layer=uv_h)

        # Tier B: 9 soft feathery upper/outer wisps curving smoothly with the main clouds
        for k in range(9):
            fk = k / 8.0
            ang_d = -10.0 + 52.0 * fk + float(rng.uniform(-3.0, 3.0))
            zo = 0.062 - 0.040 * fk + float(rng.uniform(-0.006, 0.006))
            ang = math.radians(ang_d) if side > 0 else math.radians(180.0 - ang_d)
            loc, _ = snap_to_head((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] + zo), (side, 0.0, 0.0))
            root = loc + Vector((side * 0.001, 0.0, 0.0))
            L = 0.056 + 0.014 * math.sin(fk * math.pi)
            lift = 0.028 * (1.0 - fk * 1.2) + float(rng.uniform(-0.004, 0.006))
            back = 0.024 + 0.026 * fk
            pts = [
                root,
                root + Vector((side * L * 0.38, back * 0.28, lift * 0.25)),
                root + Vector((side * L * 0.76, back * 0.68, lift * 0.78)),
                root + Vector((side * L * 0.96, back * 1.05, lift * 1.22)),
            ]
            create_tapered_strand(bm_h, pts, [0.0072, 0.0068, 0.0046, 0.0018], sides=6, flat_ratio=0.55, uv_layer=uv_h)

    # Tier C: 12 soft feathered nape locks cascading gently down the back of his head!
    for k in range(12):
        fk = -1.0 + 2.0 * (k / 11.0)
        ang = math.radians(90.0 + fk * 52.0)
        loc, nrm = snap_to_head((math.cos(ang) * 0.16, head_cy + math.sin(ang) * 0.16, eyeL[2] - 0.006), (math.cos(ang), math.sin(ang), 0.0))
        out_v = Vector((nrm.x, nrm.y, 0.0)).normalized()
        pts = [
            loc + out_v * 0.004 + Vector((0.0, 0.0, 0.022)),
            loc + out_v * 0.014 + Vector((0.0, 0.0, 0.000)),
            loc + out_v * 0.016 + Vector((fk * 0.006, 0.004, -0.026)),
            loc + out_v * 0.010 + Vector((fk * 0.010, 0.008, -0.048)),
        ]
        create_tapered_strand(bm_h, pts, [0.011, 0.012, 0.0085, 0.0026], sides=6, flat_ratio=0.48, uv_layer=uv_h)

    # Delicate stray fine white wisps on top of bald crown (reaching Z = 1.700 m!)
    for dx, dy, h_w, tx in [
        ( 0.000, -0.008, 0.015,  0.012),
        (-0.006,  0.002, 0.013, -0.013),
        ( 0.007,  0.005, 0.011,  0.010),
        (-0.002, -0.014, 0.012,  0.006),
    ]:
        pts = [
            (dx, head_cy + dy, crown_z - 0.005),
            (dx + tx * 0.45, head_cy + dy + 0.003, crown_z + h_w * 0.65),
            (dx + tx, head_cy + dy + 0.006, crown_z + h_w),
        ]
        create_tapered_strand(bm_h, pts, [0.0030, 0.0020, 0.0008], sides=6, flat_ratio=0.72, uv_layer=uv_h)

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    obj_hair = _make_mesh_obj("orin_hair_tufts", bm_h, mat_hair)
    mod = obj_hair.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_hair, "Subsurf")
    set_smooth(obj_hair)

    # --- 2. SILKY WISPY LAYERED WHITE EYEBROWS (10 smooth overlapping feathered strands per side + Subsurf=1!) ---
    bm_br = bmesh.new()
    uv_br = bm_br.loops.layers.uv.new("UVMap")
    for side in (1.0, -1.0):
        def brow_pt(t):
            bx = (0.011 + 0.074 * t) * side
            bz = eyeL[2] + 0.028 + 0.010 * math.sin(t * math.pi * 0.85) - 0.007 * (t ** 2.2)
            loc, nrm = snap_to_head((bx, -0.20, bz))
            return loc + nrm * 0.0035, nrm

        for k in range(10):
            t0 = (k / 10.0) * 0.68
            t1 = min(1.0, t0 + 0.34 + 0.06 * (1.0 - t0))
            tm1 = t0 + 0.33 * (t1 - t0)
            tm2 = t0 + 0.67 * (t1 - t0)
            z_jit = float(rng.uniform(-0.0024, 0.0024)) * (1.0 - 0.45 * t0)
            p0, n0 = brow_pt(t0); p1, n1 = brow_pt(tm1); p2, n2 = brow_pt(tm2); p3, n3 = brow_pt(t1)
            lift = 0.0022 * (1.0 - t0)
            pts = [
                p0 + Vector((0.0, 0.0, z_jit * 0.5)) - n0 * 0.001,
                p1 + Vector((0.0, 0.0, z_jit + lift * 0.4)) + n1 * 0.0028,
                p2 + Vector((0.0, 0.0, z_jit * 0.8 + lift * 0.8)) + n2 * 0.0025,
                p3 + Vector((0.0, 0.0, z_jit * 0.3 + lift)) + n3 * 0.0008,
            ]
            thick = (0.0054 - 0.0018 * t0) * float(rng.uniform(0.90, 1.10))
            create_tapered_strand(bm_br, pts, [thick * 0.80, thick, thick * 0.82, 0.0014], sides=6, flat_ratio=0.52, uv_layer=uv_br)

    bmesh.ops.recalc_face_normals(bm_br, faces=bm_br.faces)
    obj_brows = _make_mesh_obj("orin_brows", bm_br, mat_hair)
    mod = obj_brows.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_brows, "Subsurf")
    set_smooth(obj_brows)

    # --- 3. WARM SOFTLY ARCHED HORIZONTAL SILVER-WHITE MOUSTACHE OVER UPPER LIP ---
    # Neatly trimmed elder moustache arching softly horizontally across the upper lip (leaving warm shaped upper & lower lips visible!)
    bm_ms = bmesh.new()
    uv_ms = bm_ms.loops.layers.uv.new("UVMap")
    z_ms_top = nose[2] - 0.0095
    z_ms_lip = mouth[2] + 0.0125  # cleanly ABOVE the shaped upper lip vermilion!
    for side in (1.0, -1.0):
        for k in range(8):
            fk = k / 7.0  # 0=center -> 1=outer corner
            x0 = side * (-0.002 + 0.018 * fk)
            z0 = z_ms_top - 0.002 * (fk ** 1.3)
            x1 = side * (0.013 + 0.022 * fk)
            z1 = z_ms_lip + 0.0020 * (1.0 - fk) - 0.0015 * fk
            x2 = side * (0.028 + 0.025 * fk)
            z2 = z_ms_lip - 0.0010 - 0.0035 * (fk ** 1.4)
            x3 = side * (0.044 + 0.024 * fk)
            z3 = z_ms_lip - 0.0055 - 0.0065 * (fk ** 1.3)
            p0, n0 = snap_to_head((x0, -0.22, z0))
            p1, n1 = snap_to_head((x1, -0.22, z1))
            p2, n2 = snap_to_head((x2, -0.21, z2))
            p3, n3 = snap_to_head((x3, -0.19, z3))
            off_m = 0.0032 + 0.0018 * math.sin(fk * math.pi)
            pts = [
                p0 + n0 * 0.0012,
                p1 + n1 * (off_m + 0.0018),
                p2 + n2 * (off_m + 0.0012),
                p3 + n3 * (off_m * 0.50),
            ]
            r_m = (0.0044 + 0.0012 * math.sin(fk * math.pi)) * float(rng.uniform(0.92, 1.08))
            create_tapered_strand(bm_ms, pts, [r_m * 0.72, r_m, r_m * 0.76, 0.0014], sides=6, flat_ratio=0.45, uv_layer=uv_ms)

    bmesh.ops.recalc_face_normals(bm_ms, faces=bm_ms.faces)
    obj_moustache = _make_mesh_obj("orin_moustache", bm_ms, mat_hair)
    mod = obj_moustache.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_moustache, "Subsurf")
    set_smooth(obj_moustache)

    # --- 4. LAYERED SILKY STRAND-TUFT WHITE BEARD BELOW LOWER LIP (+ Subsurf=1 for soft combed Pixar locks!) ---
    bm_bd = bmesh.new()
    uv_bd = bm_bd.loops.layers.uv.new("UVMap")
    beard_tip_z = chin[2] - 0.034

    # A) Thin recessed snug root under-cushion strictly hugging chin/jaw below lower lip
    n_u, n_v = 25, 7
    o_grid, i_grid = [], []
    for iv in range(n_v):
        tv = iv / (n_v - 1)
        ro, ri = [], []
        for iu in range(n_u):
            tu = -1.0 + 2.0 * (iu / (n_u - 1))
            au = abs(tu)
            ang = tu * math.radians(84.0)
            z_top = (mouth[2] - 0.022) + 0.094 * (au ** 1.65)
            z_bot = (beard_tip_z + 0.012) + 0.088 * (au ** 1.25)
            z = z_top * (1.0 - tv) + z_bot * tv
            loc, nrm = snap_to_head((math.sin(ang) * 0.16, head_cy - math.cos(ang) * 0.16, max(chin[2] + 0.005, z)), (math.sin(ang), -math.cos(ang), -0.25))
            out_dir = (nrm * 0.65 + Vector((math.sin(ang), -math.cos(ang), -0.18)).normalized() * 0.35).normalized()
            hang_t = float(smoothstep(z, chin[2] + 0.010, beard_tip_z + 0.012))
            base_pt = Vector((loc.x * (1.0 - 0.42 * hang_t), loc.y - 0.003 * hang_t * (1.0 - au), z))
            end_fade = float(smoothstep(au, 1.0, 0.80))
            plush = 0.0070 * math.sin(tv * math.pi * 0.90 + 0.14) * (0.20 + 0.80 * end_fade)
            ro.append(bm_bd.verts.new(base_pt + out_dir * (plush + 0.002)))
            ri.append(bm_bd.verts.new(base_pt - out_dir * 0.005 + Vector((0.0, 0.010 * hang_t, 0.003 * tv))))
        o_grid.append((ro, tv)); i_grid.append((ri, tv))
    for iv in range(n_v - 1):
        r0, tv0 = o_grid[iv]; r1, tv1 = o_grid[iv + 1]
        for iu in range(n_u - 1):
            f = bm_bd.faces.new([r0[iu], r1[iu], r1[iu + 1], r0[iu + 1]])
            f.smooth = True
            u0, u1 = iu / (n_u - 1), (iu + 1) / (n_u - 1)
            f.loops[0][uv_bd].uv = (u0 * 2.0, tv0); f.loops[1][uv_bd].uv = (u0 * 2.0, tv1)
            f.loops[2][uv_bd].uv = (u1 * 2.0, tv1); f.loops[3][uv_bd].uv = (u1 * 2.0, tv0)
    for iv in range(n_v - 1):
        r0, _ = i_grid[iv]; r1, _ = i_grid[iv + 1]
        for iu in range(n_u - 1):
            bm_bd.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]]).smooth = True
    for iu in range(n_u - 1):
        bm_bd.faces.new([o_grid[0][0][iu], o_grid[0][0][iu + 1], i_grid[0][0][iu + 1], i_grid[0][0][iu]]).smooth = True
        bm_bd.faces.new([o_grid[-1][0][iu + 1], o_grid[-1][0][iu], i_grid[-1][0][iu], i_grid[-1][0][iu + 1]]).smooth = True

    # B) 3 Overlapping Silky Tiers of Combed Curved Beard Locks (56 locks -> Subsurf=1!)
    def add_beard_strand(tu, z_start_off, length, out_boost, r_base, tip_in_x=0.35):
        au = abs(tu)
        ang = tu * math.radians(84.0)
        z_top = (mouth[2] - 0.020) + 0.094 * (au ** 1.62) + z_start_off
        pts = []
        n_seg = 5
        for s in range(n_seg):
            fs = s / (n_seg - 1)
            z = z_top - fs * length
            ang_s = ang * (1.0 - tip_in_x * (fs ** 1.3) * (1.0 - 0.55 * au))
            loc, nrm = snap_to_head((math.sin(ang_s) * 0.16, head_cy - math.cos(ang_s) * 0.16, max(chin[2] + 0.004, z)), (math.sin(ang_s), -math.cos(ang_s), -0.25))
            out_dir = (nrm * 0.60 + Vector((math.sin(ang_s), -math.cos(ang_s), -0.22)).normalized() * 0.40).normalized()
            hang_t = float(smoothstep(z, chin[2] + 0.008, beard_tip_z))
            base = Vector((loc.x * (1.0 - 0.48 * hang_t), loc.y - 0.005 * hang_t * (1.0 - au), z))
            swell = math.sin(fs * math.pi * 0.85 + 0.15)
            wave_x = 0.0018 * math.sin(fs * math.pi * 1.5 + tu * 7.0)
            p = base + out_dir * (out_boost * swell + 0.0035) + Vector((wave_x, 0.0, 0.0))
            pts.append(p)
        rads = [r_base * 0.78, r_base * 1.08, r_base * 0.92, r_base * 0.56, 0.0020]
        create_tapered_strand(bm_bd, pts, rads, sides=6, flat_ratio=0.52, uv_layer=uv_bd)

    for k in range(21):
        tu = -0.96 + 1.92 * (k / 20.0)
        au = abs(tu)
        L = (0.072 - 0.022 * au) * float(rng.uniform(0.92, 1.08))
        add_beard_strand(tu, float(rng.uniform(-0.002, 0.003)), L, out_boost=0.011 * (1.0 - 0.35 * au), r_base=0.0095 * (1.0 - 0.22 * au), tip_in_x=0.25)

    for k in range(19):
        tu = -0.82 + 1.64 * (k / 18.0)
        au = abs(tu)
        L = (0.088 * (1.0 - 0.42 * (au ** 1.15))) * float(rng.uniform(0.93, 1.08))
        add_beard_strand(tu, -0.008 + float(rng.uniform(-0.003, 0.003)), L, out_boost=0.0155 * (1.0 - 0.38 * au), r_base=0.0090 * (1.0 - 0.20 * au), tip_in_x=0.38)

    for k in range(16):
        tu = -0.66 + 1.32 * (k / 15.0)
        au = abs(tu)
        L = (0.082 * (1.0 - 0.45 * au)) * float(rng.uniform(0.88, 1.10))
        add_beard_strand(tu, -0.012 + float(rng.uniform(-0.004, 0.004)), L, out_boost=0.0185 * (1.0 - 0.40 * au), r_base=0.0066, tip_in_x=0.42)

    bmesh.ops.recalc_face_normals(bm_bd, faces=bm_bd.faces)
    obj_beard = _make_mesh_obj("orin_beard", bm_bd, mat_hair)
    mod = obj_beard.modifiers.new("Subsurf", "SUBSURF"); mod.levels = 1; mod.render_levels = 1
    _apply_modifier(obj_beard, "Subsurf")
    set_smooth(obj_beard)
    return obj_hair, obj_brows, obj_moustache, obj_beard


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
    return make_pbr_material("orin_watch_face_mat", (0.92, 0.89, 0.80), 0.20, 0.0, color_img=img, specular_ior=0.45)


def build_orin_model(save_path=None, tex_dir=None, render_dir=None):
    clear_scene()
    if tex_dir is None:
        tex_dir = os.path.join(RUN_DIR, "tex", "orin")
    os.makedirs(tex_dir, exist_ok=True)

    # 1. Load & reshape CC0 stylized base body to Orin's exact 1.70 m aged elder silhouette + nimble hands!
    body, vfs, eye_local = load_base_body("orin_body")
    lm = reshape_for_character(body, vfs, eye_local, "orin")
    bake_procedural_skin_textures(body, vfs, tex_dir, "orin", lm, size=2048)

    # 2. Authentic tactile PBR materials calibrated directly to orin.jpg!
    # Walnut-brown felted wool waistcoat (rich matte wool roughness ~0.90!)
    vc, vo, vn = make_fabric_textures(tex_dir, "orin_vest", (0.45, 0.30, 0.20), rough=0.90, weave_freq=190, weave_amp=0.060, var_amp=0.08, seed=11, normal_amp=0.95, fabric_type="wool")
    mat_vest = make_pbr_material("orin_vest_mat", (0.45, 0.30, 0.20), 0.90, 0.0, vc, vo, vn, 0.62, specular_ior=0.20)

    # Warm DOVE-GREY cotton shirt (NOT light blue!! Neutral stone-grey cotton!)
    sc, so, sn = make_fabric_textures(tex_dir, "orin_shirt", (0.59, 0.58, 0.56), rough=0.88, weave_freq=210, weave_amp=0.048, var_amp=0.055, seed=12, normal_amp=0.80, fabric_type="cotton")
    mat_shirt = make_pbr_material("orin_shirt_mat", (0.59, 0.58, 0.56), 0.88, 0.0, sc, so, sn, 0.52, specular_ior=0.22)

    # Dusty-rose pleated silk cravat
    cc, co_t, cn = make_fabric_textures(tex_dir, "orin_cravat", (0.64, 0.41, 0.43), rough=0.62, weave_freq=240, weave_amp=0.032, seed=13, normal_amp=0.55, fabric_type="silk")
    mat_cravat = make_pbr_material("orin_cravat_mat", (0.64, 0.41, 0.43), 0.62, 0.0, cc, co_t, cn, 0.38, specular_ior=0.36)

    # Warm charcoal-olive wool trousers
    tc, to, tn = make_fabric_textures(tex_dir, "orin_trousers", (0.32, 0.31, 0.28), rough=0.90, weave_freq=190, weave_amp=0.055, var_amp=0.07, seed=14, normal_amp=0.85, fabric_type="wool")
    mat_trousers = make_pbr_material("orin_trousers_mat", (0.32, 0.31, 0.28), 0.90, 0.0, tc, to, tn, 0.55, specular_ior=0.20)

    # Burnished walnut leather Oxfords & belt
    lc, lo, ln = make_leather_textures(tex_dir, "orin_leather", (0.42, 0.25, 0.14), rough=0.42, seed=15)
    mat_leather = make_pbr_material("orin_leather_mat", (0.42, 0.25, 0.14), 0.42, 0.0, lc, lo, ln, 0.58, specular_ior=0.44)
    mat_sole = make_pbr_material("orin_sole_mat", (0.18, 0.11, 0.07), 0.72, 0.0, specular_ior=0.30)

    # Real gleaming antique-gold brass (armbands, key, chain, buttons, watch, loupe!)
    bc, bo, bn = make_brass_textures(tex_dir, "orin_brass", (0.95, 0.78, 0.40), rough=0.18, seed=16)
    mat_brass = make_pbr_material("orin_brass_mat", (0.95, 0.78, 0.40), 0.18, 0.98, bc, bo, bn, 0.32, specular_ior=0.50)

    mat_glass = make_pbr_material("orin_glass_mat", (0.84, 0.92, 0.95), 0.03, 0.0, alpha_blend=True, alpha_value=0.28, specular_ior=0.50)
    mat_watch_face = build_watch_face_texture(tex_dir)

    # Layered silky silver-white elder hair with root depth & individual strand sheen
    hc, ho, hn = make_hair_textures(tex_dir, "orin_hair", (0.78, 0.77, 0.75), (0.97, 0.96, 0.94), rough=0.64, seed=17)
    mat_hair = make_pbr_material("orin_hair_mat", (0.90, 0.89, 0.87), 0.64, 0.0, hc, ho, hn, 0.65, specular_ior=0.30)

    # 3. Real 3D multi-layered dark-brown eyes & ONE CONNECTED anatomical mouth interior!
    eyes_obj, eye_metrics = build_real_eyes(
        "orin", lm, tex_dir,
        iris_inner=(0.38, 0.21, 0.10), iris_outer=(0.14, 0.07, 0.03),
        iris_frac=0.48, pupil_share=0.48, rest_out_deg=0.0
    )
    mouth_obj = build_mouth_interior("orin", body, lm, tex_dir)
    lm["eye_metrics"] = eye_metrics

    # 4. Build clothing, shoes, layered hair/brows/moustache/beard, and connected brass props!
    trousers = build_orin_trousers(body, vfs, lm, mat_trousers)
    shoes = build_orin_shoes(lm, mat_leather, mat_sole)
    shirt = build_orin_shirt(body, vfs, lm, mat_shirt)
    cravat = build_orin_cravat(lm, mat_cravat)
    waistcoat, trim, vest_geom = build_orin_waistcoat(body, shirt, vfs, lm, mat_vest, mat_brass, mat_leather)
    props = build_orin_props(body, waistcoat, vfs, lm, vest_geom, mat_brass, mat_leather, mat_glass, mat_watch_face)
    hair_tufts, brows, moustache, beard = build_orin_hair(body, vfs, lm, mat_hair)

    # 5. Safely inset covered torso/leg/foot skin AND hidden shirt/trouser torso faces under waistcoat (ZERO poke-through!)
    me_b = body.data
    me_b.update()
    cuff_keep = lm["elbow_L"][2] - 0.015
    for i, v in enumerate(me_b.vertices):
        s = vfs[i]
        if s & (FS_HEAD | FS_HAND):
            continue
        if (s & FS_NECK) and v.co.z >= lm["neck_base"][2] + 0.012:
            continue
        if (s & FS_FOREARM) and v.co.z < cuff_keep:
            continue
        if s & FS_FOOT:
            v.co -= v.normal * 0.014
            v.co.z = max(0.025, v.co.z * 0.72)
        else:
            v.co -= v.normal * 0.012
    me_b.update()

    # Tuck hidden shirt torso & trouser upper hip smoothly inside waistcoat so ZERO holes/poke-through on shoulders/back!
    zs_v, cy_v = vest_geom[0], vest_geom[1]
    for under_obj, z_lo, z_hi, x_lim in [
        (shirt, 0.85, lm["shoulder_L"][2] + 0.080, 0.148),
        (trousers, 0.65, 0.94, 0.145),
    ]:
        me_u = under_obj.data
        me_u.update()
        for v in me_u.vertices:
            if z_lo < v.co.z < z_hi and abs(v.co.x) < x_lim:
                cy = float(np.interp(v.co.z, zs_v, cy_v))
                if under_obj is shirt and v.co.y < cy - 0.005 and v.co.z > 1.05 and abs(v.co.x) < 0.118:
                    continue
                if under_obj is trousers and v.co.y < cy - 0.03 and v.co.z < 0.86:
                    continue
                w_z = float(smoothstep(v.co.z, z_lo, z_lo + 0.03) * smoothstep(v.co.z, z_hi, z_hi - 0.02))
                w_x = float(smoothstep(abs(v.co.x), x_lim, x_lim - 0.022))
                w = w_z * w_x
                v.co.x *= (1.0 - 0.14 * w)
                v.co.y = cy + (v.co.y - cy) * (1.0 - 0.26 * w)
                if under_obj is shirt and v.co.z > lm["shoulder_L"][2] - 0.03:
                    v.co.z -= 0.014 * w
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

    # Fine uniform scale to hit EXACT 1.700 m dressed height!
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
    print(f"ORIN fix1 built: height={z_max:.4f} m, objects={len(all_meshes)}, triangles={tri_total}")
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
    rdir = os.path.join(RUN_DIR, "inspect", "orin_fix1")
    build_orin_model(render_dir=rdir)
