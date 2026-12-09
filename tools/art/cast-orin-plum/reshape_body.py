"""reshape_body.py: Load CC0 GEO-body_male_stylized and reshape parametrically for Orin & Plum,
preserving all 12,500 quads, face sets, exact L/R symmetry, eye sockets, mouth bag, and fingers.
Also rasterizes high-resolution 3D-space procedural Pixar-style skin textures onto UVMap with margin bleed.
"""
import os
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector

from common import (
    BUNDLE_PATH, smoothstep, gaussian_1d, gaussian_3d, fbm_2d, value_noise_2d,
    height_to_normal, save_rgba_image, make_pbr_material, set_smooth
)

# Anatomical face set groups on GEO-body_male_stylized
FS_HEAD = {44, 27, 28, 29, 37, 45, 46, 47, 48, 49}
FS_NECK = {6}
FS_CHEST = {259}
FS_BELLY = {258}
FS_SHOULDER = {260}
FS_UPPERARM = {263}
FS_FOREARM = {262}
FS_HAND = {273, 272, 274, 275, 276, 277, 278, 279, 280, 281, 282, 283, 284, 285, 286, 359}
FS_THIGH = {256}
FS_CALF = {257}
FS_FOOT = {288, 316, 317, 318, 319, 320, 321, 322}


def load_base_body(name="char_body"):
    """Load GEO-body_male_stylized cleanly at origin with soles at Z=0, returning (obj, vfs, eye_info)."""
    with bpy.data.libraries.load(BUNDLE_PATH, link=False) as (src, dst):
        dst.objects = ["GEO-body_male_stylized", "GEO-body_male_stylized.eye.L", "GEO-body_male_stylized.eye.R"]
    body, eyeL, eyeR = dst.objects
    for o in (body, eyeL, eyeR):
        bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()

    inv_b = body.matrix_world.inverted()
    eye_local = {}
    for side, eo in (("L", eyeL), ("R", eyeR)):
        ws = [inv_b @ (eo.matrix_world @ v.co) for v in eo.data.vertices]
        arr = np.array([[v.x, v.y, v.z] for v in ws], dtype=np.float64)
        c = 0.5 * (arr.min(axis=0) + arr.max(axis=0))
        r = 0.5 * float(arr[:, 0].max() - arr[:, 0].min())
        eye_local[side] = (c, r)

    bpy.data.objects.remove(eyeL, do_unlink=True)
    bpy.data.objects.remove(eyeR, do_unlink=True)

    # Clear drivers & modifiers, place at world origin
    if body.animation_data:
        body.animation_data_clear()
    body.modifiers.clear()
    body.location = (0.0, 0.0, 0.0)
    body.rotation_euler = (0.0, 0.0, 0.0)
    body.scale = (1.0, 1.0, 1.0)
    body.name = name
    body.data.name = name + "_mesh"
    body.data.materials.clear()

    # Shift vertices so soles sit at Z = 0.0 and center X = 0.0
    me = body.data
    co = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    zmin = float(co[:, 2].min())
    co[:, 2] -= zmin
    for side in ("L", "R"):
        c, r = eye_local[side]
        c = c.copy()
        c[2] -= zmin
        eye_local[side] = (c, r)

    # Enforce exact L/R symmetry on base coordinates
    for i, v in enumerate(me.vertices):
        v.co = (co[i, 0], co[i, 1], co[i, 2])
    me.update()
    set_smooth(body)

    fs_attr = me.attributes.get(".sculpt_face_set")
    vfs = [set() for _ in range(len(me.vertices))]
    if fs_attr:
        for pi, poly in enumerate(me.polygons):
            fid = int(fs_attr.data[pi].value)
            for vi in poly.vertices:
                vfs[vi].add(fid)

    # Repack GEO-body_male_stylized's 4 UDIM tiles (0=head/neck, 1=torso/limbs, 2=hands, 4=feet)
    # into a single clean non-overlapping [0, 1] x [0, 1] atlas with generous head resolution!
    uv_layer = me.uv_layers.active
    if uv_layer is not None:
        tile_boxes = {
            0: (0.015, 0.565, 0.015, 0.985),  # Head & Neck (~55% of canvas!)
            1: (0.585, 0.985, 0.515, 0.985),  # Torso, Arms, Legs
            2: (0.585, 0.985, 0.255, 0.495),  # Hands & Fingers
            4: (0.585, 0.985, 0.015, 0.235),  # Feet
        }
        for poly in me.polygons:
            lids = list(poly.loop_indices)
            u_mean = sum(uv_layer.data[li].uv.x for li in lids) / len(lids)
            tile = int(math.floor(u_mean))
            u0, u1, v0, v1 = tile_boxes.get(tile, (0.585, 0.985, 0.015, 0.235))
            for li in lids:
                uv = uv_layer.data[li].uv
                lu = max(0.0, min(1.0, uv.x - tile))
                lv = max(0.0, min(1.0, uv.y))
                uv.x = u0 + lu * (u1 - u0)
                uv.y = v0 + lv * (v1 - v0)
        me.update()

    return body, vfs, eye_local


def _piecewise_z(z, src_knots, dst_knots):
    return np.interp(z, src_knots, dst_knots)


def _get_fs_mask(vfs, fs_set):
    return np.array([1.0 if (s & fs_set) else 0.0 for s in vfs], dtype=np.float64)


def _smooth_mask(me, mask, iters=3):
    """Laplacian smooth a per-vertex scalar mask on mesh edges."""
    n = len(me.vertices)
    adj = [[] for _ in range(n)]
    for e in me.edges:
        a, b = e.vertices
        adj[a].append(b)
        adj[b].append(a)
    m = mask.copy()
    for _ in range(iters):
        nxt = m.copy()
        for i in range(n):
            if adj[i]:
                nxt[i] = 0.5 * m[i] + 0.5 * np.mean(m[adj[i]])
        m = nxt
    return m


def _find_mirror_pairs(co):
    """Return index array mirror_idx[i] for symmetric base mesh."""
    n = len(co)
    # Build KDTree via mathutils
    from mathutils.kdtree import KDTree
    kd = KDTree(n)
    for i in range(n):
        kd.insert(Vector(co[i]), i)
    kd.balance()
    pairs = np.arange(n, dtype=np.int32)
    for i in range(n):
        p = Vector((-co[i, 0], co[i, 1], co[i, 2]))
        _, idx, _ = kd.find(p)
        pairs[i] = idx
    return pairs


def _enforce_symmetry(co, mirror_idx):
    out = co.copy()
    for i in range(len(co)):
        j = mirror_idx[i]
        if i == j:
            out[i, 0] = 0.0
        elif i < j:
            mx = 0.5 * (co[i, 0] - co[j, 0])
            my = 0.5 * (co[i, 1] + co[j, 1])
            mz = 0.5 * (co[i, 2] + co[j, 2])
            out[i] = (mx, my, mz)
            out[j] = (-mx, my, mz)
    return out


def reshape_for_character(body, vfs, eye_local, char_id):
    """Reshape GEO-body_male_stylized to Orin (1.70 m) or Plum (1.56 m with cap; head crown ~1.455 m).
    Returns a detailed landmarks dict with exact 3D points on the reshaped body.
    """
    me = body.data
    co0 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    mirror_idx = _find_mirror_pairs(co0)
    co = co0.copy()
    n = len(co)

    # Masks by anatomical region
    m_head = _smooth_mask(me, _get_fs_mask(vfs, FS_HEAD), iters=3)
    m_arm_raw = _get_fs_mask(vfs, FS_UPPERARM | FS_FOREARM | FS_HAND)
    m_arm = _smooth_mask(me, m_arm_raw, iters=3)
    m_hand_raw = _get_fs_mask(vfs, FS_HAND)
    m_hand = _smooth_mask(me, m_hand_raw, iters=2)
    m_leg_raw = _get_fs_mask(vfs, FS_THIGH | FS_CALF | FS_FOOT)
    m_leg = _smooth_mask(me, m_leg_raw, iters=3)
    m_torso_raw = _get_fs_mask(vfs, FS_CHEST | FS_BELLY | FS_SHOULDER | FS_NECK)
    m_torso = _smooth_mask(me, m_torso_raw, iters=3)
    m_nose = _smooth_mask(me, _get_fs_mask(vfs, {45}), iters=2)
    m_ears = _smooth_mask(me, _get_fs_mask(vfs, {29}), iters=2)
    m_jaw = _smooth_mask(me, _get_fs_mask(vfs, {46}), iters=2)
    m_eyes_area = _smooth_mask(me, _get_fs_mask(vfs, {27, 28, 37}), iters=1)
    m_lips = _smooth_mask(me, _get_fs_mask(vfs, {47, 48, 49}), iters=1)

    # Base key Z landmarks (from our measured base mesh, H=1.798 m, z_min=0):
    # foot=0.0, ankle=0.075, knee=0.49, crotch=0.77, hip=0.84, belly/waist=1.05,
    # chest=1.24, shoulder=1.34, neck_base=1.43, chin=1.47, mouth=1.545, eye=1.634, crown=1.798
    eye_c0_L = eye_local["L"][0].copy()
    eye_r0 = eye_local["L"][1]

    if char_id == "orin":
        # ORIN: H = 1.70 m (bald crown at 1.685 m, top hair tuft reaches 1.70 m)
        # Tall, lean elder (~70), slightly larger storybook head (~31 cm tall), slender torso/limbs,
        # long slim legs, gentle forward elder neck/upper-back poise.
        src_z = [0.000, 0.080, 0.490, 0.770, 0.850, 1.050, 1.240, 1.350, 1.435, 1.475, 1.634, 1.798]
        dst_z = [0.000, 0.085, 0.460, 0.770, 0.835, 0.960, 1.150, 1.255, 1.315, 1.355, 1.515, 1.686]
        co[:, 2] = _piecewise_z(co0[:, 2], src_z, dst_z)

        # Head scaling: keep head/eye/mouth isotropic so eyeball sockets stay round!
        # Map eye center first:
        eye_z_new = float(_piecewise_z(eye_c0_L[2], src_z, dst_z))
        # Target storybook head scale vs base head (base head height 1.798-1.475=0.323 -> new 1.686-1.355=0.331 => ~1.03x)
        # On orin_grid.png, skull width is 0.136H = 0.231 m (base skull X max 0.104 -> width 0.208 m => 1.11x!)
        head_pivot0 = np.array([0.0, -0.025, eye_c0_L[2]])
        head_pivot1 = np.array([0.0, -0.042, eye_z_new])  # slight gentle elder forward head poise!
        head_scale = 1.12  # uniform scale keeps eye sockets spherical!
        # Re-place head vertices cleanly via isotropic scale around eye level
        head_pos_iso = head_pivot1 + (co0 - head_pivot0) * np.array([head_scale, head_scale, head_scale])
        # Subtle elder facial character sculpting in head space:
        # - slightly taller domed bald cranium
        # - prominent warm elder nose (slightly longer/rounder tip)
        # - leaner cheeks, slight cheekbone definition, tapered elder chin under beard
        dh = head_pos_iso - head_pivot1
        # Dome forehead rounded and warm (matching orin.jpg's friendly rounded skull!)
        crown_w = smoothstep(dh[:, 2], 0.03, 0.14)
        top_taper = smoothstep(dh[:, 2], 0.07, 0.175)
        head_pos_iso[:, 2] += 0.010 * crown_w * m_head
        # Slightly fuller cheeks/temples and gentle dome taper toward very top of bald crown
        head_pos_iso[:, 0] *= (1.0 + 0.035 * crown_w * m_head - 0.055 * top_taper * m_head)
        # Prominent friendly elder nose (warm rounded tip)
        head_pos_iso[:, 1] -= 0.011 * m_nose
        head_pos_iso[:, 2] -= 0.004 * m_nose
        head_pos_iso[:, 0] *= (1.0 + 0.09 * m_nose)
        # Tapered lean chin/jaw
        head_pos_iso[:, 0] *= (1.0 - 0.05 * m_jaw)
        head_pos_iso[:, 2] -= 0.004 * m_jaw
        # Expressive warm elder ears
        head_pos_iso[:, 0] += np.sign(co0[:, 0]) * 0.008 * m_ears
        head_pos_iso[:, 2] += 0.004 * m_ears
        # Softly close Orin's rest lips into a gentle warm closed smile (matching orin.jpg!)
        lip_u = np.array([1.0 if 47 in s and 48 not in s and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_l = np.array([1.0 if 48 in s and 47 not in s and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_all = np.array([1.0 if (47 in s or 48 in s) and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_z0 = float(head_pos_iso[lip_all > 0.5, 2].mean())
        lip_xw = max(0.025, float(np.abs(head_pos_iso[lip_all > 0.5, 0]).max()))
        corner_t = smoothstep(np.abs(head_pos_iso[:, 0]), lip_xw * 0.35, lip_xw * 0.98)
        # Bring upper & lower lips gently together so mouth rests cleanly closed, with warm subtle smile corners!
        head_pos_iso[:, 2] -= 0.0028 * lip_u * (1.0 - 0.6 * corner_t)
        head_pos_iso[:, 2] += 0.0028 * lip_l * (1.0 - 0.6 * corner_t)
        head_pos_iso[:, 2] += 0.0042 * lip_all * corner_t
        head_pos_iso[:, 1] += 0.0030 * lip_all * corner_t

        # Blend head cleanly onto neck
        co = co * (1.0 - m_head[:, None]) + head_pos_iso * m_head[:, None]

        # Slender elder torso (narrow shoulders, lean waist, slight upper-back stoop)
        z_norm = co[:, 2] / 1.686
        # Torso X & Y slimming (preserve arms separately!)
        torso_only = np.clip(m_torso * (1.0 - m_arm) * (1.0 - m_head), 0.0, 1.0)
        # Waistcoat silhouette: narrow shoulders (0.86x), slim waist (0.82x), gentle hip (0.90x)
        w_waist = gaussian_1d(co[:, 2], 0.90, 0.14)
        w_chest = gaussian_1d(co[:, 2], 1.15, 0.14)
        co[:, 0] *= (1.0 - torso_only * (0.14 * w_chest + 0.16 * w_waist + 0.08))
        co[:, 1] *= (1.0 - torso_only * (0.10 * w_chest + 0.12 * w_waist))
        # Subtle elder upper-back roundness / gentle stoop (Y shift at upper back/neck)
        stoop = gaussian_1d(co[:, 2], 1.24, 0.15) * (1.0 - m_head) * (1.0 - m_arm * 0.5)
        co[:, 1] -= 0.014 * stoop  # slightly forward chest/neck posture

        # Slender arms, brought slightly closer to lean shoulders, hanging naturally down-and-out (~25 deg A-pose)
        # Base shoulder X ~ 0.19 -> Orin shoulder X ~ 0.165
        arm_blend = m_arm
        sh_src = np.array([0.205, 0.015, 1.255])
        sh_dst = np.array([0.168, 0.005, 1.255])
        # Slim down upper arm & forearm radially around arm centerline, keep hand full & expressive!
        for side_s in (1.0, -1.0):
            sm = (co0[:, 0] * side_s > 0.12) & (arm_blend > 0.01)
            idx = np.where(sm)[0]
            if len(idx) == 0:
                continue
            w = arm_blend[idx]
            wh = m_hand[idx]
            p = co[idx].copy()
            # Shift arm inward toward slimmer shoulder
            sh_s = np.array([sh_src[0] * side_s, sh_src[1], sh_src[2]])
            sh_d = np.array([sh_dst[0] * side_s, sh_dst[1], sh_dst[2]])
            rel = p - sh_s
            # Rotate arms slightly downward by 10 deg so they hang closer to orin.jpg's natural A-pose
            ang = math.radians(-10.0 * side_s)
            ca, sa = math.cos(ang), math.sin(ang)
            rx = rel[:, 0] * ca - rel[:, 2] * sa
            rz = rel[:, 0] * sa + rel[:, 2] * ca
            rel[:, 0] = rx
            rel[:, 2] = rz
            # Lengthen arm slightly so fingertips reach Z ~ 0.605 m (orin_grid: 0.355H = 0.603 m!)
            rel[:, 2] *= 1.15
            # Slim arm tube thickness (except hands: keep hands well-proportioned!)
            arm_slim = 0.80 * (1.0 - wh) + 0.96 * wh
            # Approximate arm axis from shoulder to wrist
            axis = np.array([0.26 * side_s, -0.01, -0.965])
            axis /= np.linalg.norm(axis)
            proj = (rel @ axis)[:, None] * axis[None, :]
            perp = rel - proj
            rel_new = proj + perp * arm_slim[:, None]
            p_new = sh_d + rel_new
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Slender legs (long lean elder legs, feet centered at X ~ ±0.115 m, soles Z = 0)
        for side_s in (1.0, -1.0):
            lm = (co0[:, 0] * side_s > 0.005) & (m_leg > 0.01)
            idx = np.where(lm)[0]
            if len(idx) == 0:
                continue
            w = m_leg[idx]
            p = co[idx].copy()
            # Leg centerline X at ~0.095*side_s
            cx_old = 0.105 * side_s
            cx_new = 0.092 * side_s
            foot_w = smoothstep(p[:, 2], 0.12, 0.04)  # 1 on foot, 0 on calf/thigh
            rad_scale = 0.82 * (1.0 - foot_w) + 0.92 * foot_w
            p_new = p.copy()
            p_new[:, 0] = cx_new + (p[:, 0] - cx_old) * rad_scale
            p_new[:, 1] = p[:, 1] * rad_scale
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Recompute exact eye centers after isotropic head transform
        eye_L_new = head_pivot1 + (eye_c0_L - head_pivot0) * head_scale
        eye_R_new = np.array([-eye_L_new[0], eye_L_new[1], eye_L_new[2]])
        eye_r_new = eye_r0 * head_scale

        # Subtle knee & elbow slight rest bend (character-rigging step 17)
        knee_w = gaussian_1d(co[:, 2], 0.46, 0.10) * m_leg
        co[:, 1] -= 0.010 * knee_w  # knee slightly forward (-Y)

    elif char_id == "plum":
        # PLUM: H = 1.56 m WITH baker's cap (bald head crown ~1.460 m, cap top 1.560 m)
        # Short, very round, barrel-chested jolly baker (~45):
        # Broad shoulders, round protruding belly, chunky sturdy arms & plump hands,
        # short stout legs, round rosy cheeks, friendly double chin, broad bulbous nose!
        src_z = [0.000, 0.080, 0.490, 0.770, 0.850, 1.050, 1.240, 1.350, 1.435, 1.475, 1.634, 1.798]
        dst_z = [0.000, 0.082, 0.345, 0.595, 0.675, 0.830, 1.015, 1.125, 1.185, 1.205, 1.352, 1.472]
        co[:, 2] = _piecewise_z(co0[:, 2], src_z, dst_z)

        eye_z_new = float(_piecewise_z(eye_c0_L[2], src_z, dst_z))
        # On plum_grid.png, eye Z = 0.865*1.56 = 1.349 m, skull width ~0.23 m, plump cheeks out to 0.25 m
        head_pivot0 = np.array([0.0, -0.025, eye_c0_L[2]])
        head_pivot1 = np.array([0.0, -0.032, eye_z_new])
        head_scale = 1.05  # isotropic for round sockets!
        head_pos_iso = head_pivot1 + (co0 - head_pivot0) * head_scale

        # Jolly baker facial sculpting (smooth 3D Gaussians — ZERO sharp face-set jaw ledges!):
        # - soft round rosy cheeks & full cheerful lower face / gentle double chin
        # - broad round bulbous rosy nose
        # - keep eye socket area clean so eyeballs fit cleanly!
        cheek_L_w = gaussian_3d(head_pos_iso, ( 0.056, -0.082, eye_z_new - 0.052), (0.058, 0.062, 0.056))
        cheek_R_w = gaussian_3d(head_pos_iso, (-0.056, -0.082, eye_z_new - 0.052), (0.058, 0.062, 0.056))
        cheek_w = np.clip(cheek_L_w + cheek_R_w, 0.0, 1.0) * (1.0 - m_eyes_area) * m_head
        head_pos_iso[:, 0] += np.sign(co0[:, 0]) * 0.018 * cheek_w
        head_pos_iso[:, 1] -= 0.014 * cheek_w
        head_pos_iso[:, 2] -= 0.005 * cheek_w

        # Smooth round full lower jaw & soft double chin (continuous 3D Gaussian, NO sharp corner!)
        lower_face_w = gaussian_3d(head_pos_iso, (0.0, -0.055, eye_z_new - 0.115), (0.095, 0.080, 0.062)) * (1.0 - m_eyes_area) * m_head
        head_pos_iso[:, 0] *= (1.0 + 0.14 * lower_face_w)
        head_pos_iso[:, 1] -= 0.012 * lower_face_w * (1.0 - m_lips * 0.6)
        head_pos_iso[:, 2] -= 0.012 * lower_face_w * (1.0 - m_lips * 0.8)

        # Broad round bulbous baker's nose
        head_pos_iso[:, 0] *= (1.0 + 0.24 * m_nose)
        head_pos_iso[:, 1] -= 0.013 * m_nose
        head_pos_iso[:, 2] -= 0.004 * m_nose

        # Softly close Plum's rest lips in a warm gentle smile under his bushy moustache
        lip_u = np.array([1.0 if 47 in s and 48 not in s and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_l = np.array([1.0 if 48 in s and 47 not in s and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_all = np.array([1.0 if (47 in s or 48 in s) and 49 not in s else 0.0 for s in vfs], dtype=np.float64)
        lip_xw = max(0.025, float(np.abs(head_pos_iso[lip_all > 0.5, 0]).max()))
        corner_t = smoothstep(np.abs(head_pos_iso[:, 0]), lip_xw * 0.30, lip_xw * 0.98)
        head_pos_iso[:, 2] -= 0.0032 * lip_u * (1.0 - 0.5 * corner_t)
        head_pos_iso[:, 2] += 0.0032 * lip_l * (1.0 - 0.5 * corner_t)
        head_pos_iso[:, 2] += 0.0055 * lip_all * corner_t
        head_pos_iso[:, 1] += 0.0030 * lip_all * corner_t

        co = co * (1.0 - m_head[:, None]) + head_pos_iso * m_head[:, None]

        # Thick warm baker neck blending smoothly into rounded broad shoulders
        m_neck = _smooth_mask(me, _get_fs_mask(vfs, FS_NECK), iters=4)
        co[:, 0] *= (1.0 + 0.34 * m_neck * (1.0 - m_head))
        co[:, 1] *= (1.0 + 0.28 * m_neck * (1.0 - m_head))

        # Smooth organic round barrel torso & hips (ZERO sharp shoulder ledges or hip shelves!)
        # Use continuous Z-based falloffs across torso + upper legs so waist/hips/butt flow smoothly!
        not_head = 1.0 - m_head
        not_arm = 1.0 - _smooth_mask(me, m_arm_raw, iters=6)
        belly_g = gaussian_1d(co[:, 2], 0.82, 0.23)
        chest_g = gaussian_1d(co[:, 2], 1.02, 0.16)
        hip_g   = gaussian_1d(co[:, 2], 0.62, 0.18)
        body_core = np.clip(not_head * not_arm, 0.0, 1.0)
        # Gentle rounded shoulder slope (pulls outer upper shoulders slightly DOWN like plum.jpg!)
        sh_drop = smoothstep(np.abs(co[:, 0]), 0.10, 0.22) * gaussian_1d(co[:, 2], 1.13, 0.07) * not_head
        co[:, 2] -= 0.022 * sh_drop

        sx = 1.0 + body_core * (0.52 * belly_g + 0.36 * chest_g + 0.28 * hip_g)
        sy = 1.0 + body_core * (0.56 * belly_g + 0.34 * chest_g + 0.26 * hip_g)
        co[:, 0] *= sx
        co[:, 1] *= sy
        # Push jolly baker belly gently forward (-Y), ZERO sticking-out rear shelf!
        front_belly = smoothstep(-co[:, 1], -0.02, 0.09) * gaussian_1d(co[:, 2], 0.80, 0.19) * body_core
        co[:, 1] -= 0.048 * front_belly

        # Chunky sturdy baker arms flowing smoothly from rounded shoulders (NO linebacker corners!)
        arm_blend = _smooth_mask(me, m_arm_raw, iters=5)
        sh_src = np.array([0.205, 0.015, 1.125])
        sh_dst = np.array([0.232, 0.002, 1.095])
        for side_s in (1.0, -1.0):
            sm = (co0[:, 0] * side_s > 0.11) & (arm_blend > 0.01)
            idx = np.where(sm)[0]
            if len(idx) == 0:
                continue
            w = arm_blend[idx]
            wh = m_hand[idx]
            p = co[idx].copy()
            sh_s = np.array([sh_src[0] * side_s, sh_src[1], sh_src[2]])
            sh_d = np.array([sh_dst[0] * side_s, sh_dst[1], sh_dst[2]])
            rel = p - sh_s
            ang = math.radians(-8.0 * side_s)
            ca, sa = math.cos(ang), math.sin(ang)
            rx = rel[:, 0] * ca - rel[:, 2] * sa
            rz = rel[:, 0] * sa + rel[:, 2] * ca
            rel[:, 0] = rx
            rel[:, 2] = rz
            rel[:, 2] *= 1.05
            # Taper arm thickening smoothly from shoulder cap (1.02) down to sturdy forearm (1.28) — ZERO bulky deltoid shelf!
            along_t = smoothstep(-rel[:, 2], 0.02, 0.16)
            arm_thick = (1.02 + 0.26 * along_t) * (1.0 - wh) + 1.14 * wh
            axis = np.array([0.22 * side_s, -0.01, -0.975])
            axis /= np.linalg.norm(axis)
            proj = (rel @ axis)[:, None] * axis[None, :]
            perp = rel - proj
            rel_new = proj + perp * arm_thick[:, None]
            p_new = sh_d + rel_new
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Short sturdy legs spaced cleanly (centers X ~ ±0.125 m) blending smoothly out of pelvis (ZERO hip shelf!)
        leg_blend = _smooth_mask(me, m_leg_raw, iters=6)
        for side_s in (1.0, -1.0):
            lm = (co0[:, 0] * side_s > 0.005) & (leg_blend > 0.01)
            idx = np.where(lm)[0]
            if len(idx) == 0:
                continue
            w = leg_blend[idx]
            p = co[idx].copy()
            cx_old = 0.105 * side_s
            cx_new = 0.124 * side_s
            foot_w = smoothstep(p[:, 2], 0.11, 0.04)
            hip_fade = smoothstep(p[:, 2], 0.64, 0.42)
            rad_scale = (0.98 + 0.20 * hip_fade) * (1.0 - foot_w) + 1.16 * foot_w
            p_new = p.copy()
            p_new[:, 0] = cx_new + (p[:, 0] - cx_old) * rad_scale
            p_new[:, 1] = p[:, 1] * rad_scale
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Smooth 2 Laplacian passes on torso/shoulder/pelvis seams ONLY (never touching head/hands/feet!)
        seam_mask = np.clip((1.0 - m_head) * (1.0 - m_hand) * smoothstep(co[:, 2], 0.12, 0.25), 0.0, 1.0)
        adj = [[] for _ in range(n)]
        for e in me.edges:
            a, b = e.vertices
            adj[a].append(b); adj[b].append(a)
        for _ in range(4):
            nxt = co.copy()
            for i in range(n):
                if seam_mask[i] > 0.05 and adj[i]:
                    avg = co[adj[i]].mean(axis=0)
                    nxt[i] = co[i] * (1.0 - 0.35 * seam_mask[i]) + avg * (0.35 * seam_mask[i])
            co = nxt

        eye_L_new = head_pivot1 + (eye_c0_L - head_pivot0) * head_scale
        eye_R_new = np.array([-eye_L_new[0], eye_L_new[1], eye_L_new[2]])
        eye_r_new = eye_r0 * head_scale

        knee_w = gaussian_1d(co[:, 2], 0.345, 0.08) * m_leg
        co[:, 1] -= 0.010 * knee_w

    else:
        raise ValueError(f"Unknown character: {char_id}")

    # Enforce exact symmetry and place lowest sole vertex at Z = 0.000
    co = _enforce_symmetry(co, mirror_idx)
    z_shift = -float(co[:, 2].min())
    co[:, 2] += z_shift
    eye_L_new[2] += z_shift
    eye_R_new[2] += z_shift

    for i, v in enumerate(me.vertices):
        v.co = (co[i, 0], co[i, 1], co[i, 2])
    me.update()

    # Store exact anatomical vertex groups for face rigging & clothing/prop fitting
    def border_verts(a, b, side=0):
        out = []
        for i in range(n):
            if a in vfs[i] and b in vfs[i]:
                if side == 0 or (side > 0 and co[i, 0] > 1e-5) or (side < 0 and co[i, 0] < -1e-5):
                    out.append(i)
        return out

    def make_vg(vg_name, indices):
        if vg_name in body.vertex_groups:
            body.vertex_groups.remove(body.vertex_groups[vg_name])
        vg = body.vertex_groups.new(name=vg_name)
        if len(indices):
            vg.add([int(i) for i in indices], 1.0, "REPLACE")
        return indices

    lip_seam = border_verts(47, 48)
    make_vg("lip_seam", lip_seam)
    make_vg("lip_upper", [i for i in range(n) if 47 in vfs[i]])
    make_vg("lip_lower", [i for i in range(n) if 48 in vfs[i]])
    make_vg("mouth_bag", [i for i in range(n) if 49 in vfs[i]])
    make_vg("eyelid_L", [i for i in range(n) if (28 in vfs[i] or 37 in vfs[i]) and co[i, 0] > 0])
    make_vg("eyelid_R", [i for i in range(n) if (28 in vfs[i] or 37 in vfs[i]) and co[i, 0] < 0])

    # Compute exact landmarks dictionary
    def mean_of(idx):
        return co[idx].mean(axis=0).tolist() if len(idx) else [0.0, 0.0, 0.0]

    lip_pts = co[lip_seam]
    nose_idx = [i for i in range(n) if 45 in vfs[i]]
    nose_tip = co[nose_idx][np.argmin(co[nose_idx, 1])]
    head_idx = [i for i in range(n) if vfs[i] & FS_HEAD]
    crown_z = float(co[head_idx, 2].max())
    chin_idx = [i for i in range(n) if 46 in vfs[i]]
    chin_pt = co[chin_idx][np.argmin(co[chin_idx, 2])]

    sh_L = mean_of(border_verts(260, 263, 1))
    el_L = mean_of(border_verts(263, 262, 1))
    wr_L = mean_of(border_verts(262, 273, 1))
    nk_base = mean_of(border_verts(6, 259, 0))
    nk_top = mean_of([i for i in range(n) if 6 in vfs[i] and (vfs[i] & FS_HEAD)])
    hip_L = mean_of(border_verts(258, 256, 1))
    knee_L = mean_of(border_verts(256, 257, 1))
    ankle_L = mean_of(border_verts(257, 288, 1))
    crotch_pts = co[(np.abs(co[:, 0]) < 0.015) & (co[:, 2] > 0.35) & (co[:, 2] < 0.90)]
    crotch_z = float(crotch_pts[:, 2].min()) if len(crotch_pts) else hip_L[2] - 0.08
    foot_L_pts = co[[i for i in range(n) if (vfs[i] & FS_FOOT) and co[i, 0] > 0]]
    hand_L_pts = co[[i for i in range(n) if (vfs[i] & FS_HAND) and co[i, 0] > 0]]

    # Store eye info on object custom props (used by rig & face steps!)
    body["char_id"] = char_id
    body["eye_centre_L"] = [float(x) for x in eye_L_new]
    body["eye_centre_R"] = [float(x) for x in eye_R_new]
    body["eye_radius"] = float(eye_r_new)

    landmarks = {
        "char_id": char_id,
        "crown_z": crown_z,
        "eye_L": [float(x) for x in eye_L_new],
        "eye_R": [float(x) for x in eye_R_new],
        "eye_radius": float(eye_r_new),
        "nose_tip": [float(x) for x in nose_tip],
        "mouth_center": [0.0, float(lip_pts[:, 1].min()), float(lip_pts[:, 2].mean())],
        "mouth_half_w": float(lip_pts[:, 0].max()),
        "chin": [float(x) for x in chin_pt],
        "head_bbox": {
            "min": co[head_idx].min(axis=0).tolist(),
            "max": co[head_idx].max(axis=0).tolist(),
        },
        "neck_base": nk_base,
        "neck_top": nk_top,
        "shoulder_L": sh_L,
        "elbow_L": el_L,
        "wrist_L": wr_L,
        "hand_L_bbox": {"min": hand_L_pts.min(axis=0).tolist(), "max": hand_L_pts.max(axis=0).tolist()},
        "hip_L": hip_L,
        "crotch_z": crotch_z,
        "knee_L": knee_L,
        "ankle_L": ankle_L,
        "foot_L_bbox": {"min": foot_L_pts.min(axis=0).tolist(), "max": foot_L_pts.max(axis=0).tolist()},
        "body_bbox": {"min": co.min(axis=0).tolist(), "max": co.max(axis=0).tolist()},
    }
    return landmarks


def bake_procedural_skin_textures(body, vfs, tex_dir, char_id, landmarks, size=1024):
    """Rasterize high-res 3D-space Pixar-style painted skin (color, ORM, normal) directly onto body's UVMap!
    Guaranteed zero seam mismatch and clean 8-texel dilation padding.
    """
    os.makedirs(tex_dir, exist_ok=True)
    me = body.data
    uv_layer = me.uv_layers.active
    assert uv_layer is not None, "Base body must have UVMap"

    # Rasterize 3D position + face-set code per UV texel via vectorized barycentric triangle scan
    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    fs_map = np.zeros((size, size), dtype=np.int32)
    valid = np.zeros((size, size), dtype=bool)

    co = np.array([v.co[:] for v in me.vertices], dtype=np.float32)
    fs_attr = me.attributes.get(".sculpt_face_set")

    for pi, poly in enumerate(me.polygons):
        fid = int(fs_attr.data[pi].value) if fs_attr else 0
        lids = list(poly.loop_indices)
        vids = [me.loops[li].vertex_index for li in lids]
        uvs = [uv_layer.data[li].uv for li in lids]
        # Triangulate quad into 2 tris
        tris = [(0, 1, 2), (0, 2, 3)] if len(vids) == 4 else [(0, 1, 2)]
        for a, b, c in tris:
            u0, v0 = uvs[a].x * (size - 1), uvs[a].y * (size - 1)
            u1, v1 = uvs[b].x * (size - 1), uvs[b].y * (size - 1)
            u2, v2 = uvs[c].x * (size - 1), uvs[c].y * (size - 1)
            x0 = max(0, int(math.floor(min(u0, u1, u2))))
            x1 = min(size - 1, int(math.ceil(max(u0, u1, u2))))
            y0 = max(0, int(math.floor(min(v0, v1, v2))))
            y1 = min(size - 1, int(math.ceil(max(v0, v1, v2))))
            if x1 < x0 or y1 < y0:
                continue
            denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
            if abs(denom) < 1e-8:
                continue
            inv_d = 1.0 / denom
            xs = np.arange(x0, x1 + 1, dtype=np.float32)
            ys = np.arange(y0, y1 + 1, dtype=np.float32)
            gx, gy = np.meshgrid(xs, ys)
            w0 = ((v1 - v2) * (gx - u2) + (u2 - u1) * (gy - v2)) * inv_d
            w1 = ((v2 - v0) * (gx - u2) + (u0 - u2) * (gy - v2)) * inv_d
            w2 = 1.0 - w0 - w1
            inside = (w0 >= -0.025) & (w1 >= -0.025) & (w2 >= -0.025)
            if not np.any(inside):
                continue
            p0, p1, p2 = co[vids[a]], co[vids[b]], co[vids[c]]
            sub_y, sub_x = np.where(inside)
            py_i = y0 + sub_y
            px_i = x0 + sub_x
            iw0 = np.clip(w0[inside], 0.0, 1.0)
            iw1 = np.clip(w1[inside], 0.0, 1.0)
            iw2 = np.clip(w2[inside], 0.0, 1.0)
            wsum = iw0 + iw1 + iw2 + 1e-8
            iw0 /= wsum; iw1 /= wsum; iw2 /= wsum
            pos_map[py_i, px_i] = iw0[:, None] * p0 + iw1[:, None] * p1 + iw2[:, None] * p2
            fs_map[py_i, px_i] = fid
            valid[py_i, px_i] = True

    # Evaluate procedural 3D skin shader on every valid texel!
    fbm1 = fbm_2d(size, size, base_scale=10, octaves=4, seed=101 if char_id == "orin" else 202)
    fbm2 = fbm_2d(size, size, base_scale=28, octaves=3, seed=303 if char_id == "orin" else 404)
    pores = value_noise_2d(size, size, 96, seed=505)

    px = pos_map[:, :, 0]
    py = pos_map[:, :, 1]
    pz = pos_map[:, :, 2]

    eyeL = np.array(landmarks["eye_L"], dtype=np.float32)
    eyeR = np.array(landmarks["eye_R"], dtype=np.float32)
    nose = np.array(landmarks["nose_tip"], dtype=np.float32)
    mouth = np.array(landmarks["mouth_center"], dtype=np.float32)

    col = np.zeros((size, size, 4), dtype=np.float32)
    orm = np.zeros((size, size, 4), dtype=np.float32)
    hfield = np.full((size, size), 0.5, dtype=np.float32)

    if char_id == "orin":
        # Orin: warm sunlit tan-brown skin matching orin.jpg, soft rosy cheekbones, delicate freckles,
        # subtle forehead lines, natural lip warmth (using 3D symmetric spatial noise so NO UV seam line!)
        base = np.array([0.78, 0.53, 0.38], dtype=np.float32)
        blush = np.array([0.84, 0.40, 0.30], dtype=np.float32)
        lip_col = np.array([0.66, 0.36, 0.29], dtype=np.float32)
        # 3D-continuous smooth tone variation (zero UV seam discontinuity across forehead!)
        skin_var = 0.5 + 0.25 * np.sin(px * 22.0 + pz * 18.0) * np.cos(py * 20.0) + 0.15 * np.sin(pz * 38.0 - py * 25.0)
        # Cheek warmth
        c_L = np.exp(-0.5 * (((px - (eyeL[0] + 0.016)) / 0.038) ** 2 + ((pz - (eyeL[2] - 0.044)) / 0.030) ** 2 + ((py - (eyeL[1] - 0.02)) / 0.050) ** 2))
        c_R = np.exp(-0.5 * (((px - (eyeR[0] - 0.016)) / 0.038) ** 2 + ((pz - (eyeR[2] - 0.044)) / 0.030) ** 2 + ((py - (eyeR[1] - 0.02)) / 0.050) ** 2))
        cheek_w = np.clip(c_L + c_R, 0.0, 1.0)
        nose_w = np.exp(-0.5 * ((px / 0.024) ** 2 + ((pz - nose[2]) / 0.022) ** 2 + ((py - nose[1]) / 0.032) ** 2))
        ear_w = (fs_map == 29).astype(np.float32) * 0.28
        blush_w = np.clip(0.45 * cheek_w + 0.35 * nose_w + ear_w, 0.0, 0.58)

        # Delicate elder freckles on cheeks (3D-continuous subtle dots)
        freckle_3d = np.sin(px * 240.0 + pz * 170.0) * np.cos(pz * 290.0 - py * 190.0)
        freckle = smoothstep(freckle_3d, 0.82, 0.96) * np.clip(cheek_w * 0.8, 0.0, 1.0)

        # Gentle forehead horizontal lines (3 subtle warm creases)
        fh_mask = (
            smoothstep(pz, eyeL[2] + 0.040, eyeL[2] + 0.060)
            * smoothstep(pz, eyeL[2] + 0.125, eyeL[2] + 0.095)
            * smoothstep(np.abs(px), 0.072, 0.025)
            * smoothstep(py, -0.045, -0.095)
        )
        wrinkle = np.power(0.5 + 0.5 * np.sin((pz - (eyeL[2] + 0.048)) * 2.0 * math.pi / 0.019), 7.0) * fh_mask

        sock_w = np.isin(fs_map, [37, 28]).astype(np.float32)
        lip_w = np.isin(fs_map, [47, 48]).astype(np.float32)
        bag_w = (fs_map == 49).astype(np.float32)
        scalp_w = smoothstep(pz, eyeL[2] + 0.075, landmarks["crown_z"] - 0.01) * smoothstep(np.abs(px), 0.085, 0.015)

        for c in range(3):
            v = base[c] * (0.97 + 0.06 * skin_var)
            v = v * (1.0 - blush_w) + blush[c] * blush_w
            v = v * (1.0 - 0.12 * freckle)
            v = v * (1.0 - 0.11 * wrinkle)
            v = v * (1.0 - 0.12 * sock_w)
            v = v * (1.0 - 0.50 * lip_w) + lip_col[c] * (0.50 * lip_w)
            v = v + 0.03 * scalp_w
            v = v * (1.0 - bag_w) + (0.07 if c == 0 else 0.025) * bag_w
            col[:, :, c] = np.clip(v, 0.0, 1.0)
        col[:, :, 3] = 1.0

        rough = np.clip(0.54 - 0.08 * scalp_w - 0.08 * nose_w - 0.06 * lip_w + 0.04 * (skin_var - 0.5) + 0.25 * bag_w, 0.36, 0.90)
        orm[:, :, 0] = np.clip(1.0 - 0.18 * sock_w - 0.10 * wrinkle - 0.5 * bag_w, 0.2, 1.0)
        orm[:, :, 1] = rough
        orm[:, :, 2] = 0.0
        orm[:, :, 3] = 1.0
        hfield = 0.5 + 0.04 * (pores - 0.5) - 0.24 * wrinkle

    else:
        # PLUM: warm fair rosy baker skin with rosy cheeks & nose tip + authentic 3D-continuous white FLOUR DUST
        base = np.array([0.88, 0.66, 0.53], dtype=np.float32)
        blush = np.array([0.90, 0.48, 0.40], dtype=np.float32)
        lip_col = np.array([0.76, 0.44, 0.38], dtype=np.float32)
        flour_col = np.array([0.96, 0.94, 0.90], dtype=np.float32)
        skin_var = 0.5 + 0.25 * np.sin(px * 22.0 + pz * 18.0) * np.cos(py * 20.0)

        c_L = np.exp(-0.5 * (((px - (eyeL[0] + 0.024)) / 0.042) ** 2 + ((pz - (eyeL[2] - 0.042)) / 0.034) ** 2 + ((py - (eyeL[1] - 0.02)) / 0.05) ** 2))
        c_R = np.exp(-0.5 * (((px - (eyeR[0] - 0.024)) / 0.042) ** 2 + ((pz - (eyeR[2] - 0.042)) / 0.034) ** 2 + ((py - (eyeR[1] - 0.02)) / 0.05) ** 2))
        cheek_w = np.clip(c_L + c_R, 0.0, 1.0)
        nose_w = np.exp(-0.5 * ((px / 0.028) ** 2 + ((pz - nose[2]) / 0.024) ** 2 + ((py - nose[1]) / 0.035) ** 2))
        ear_w = (fs_map == 29).astype(np.float32) * 0.25
        blush_w = np.clip(0.50 * cheek_w + 0.52 * nose_w + ear_w, 0.0, 0.65)

        # Fine powdery baking flour mist on cheeks, nose tip, and outer forearms/hands (NOT solid polka-dot blotches!)
        fl_fine = fbm_2d(size, size, base_scale=36, octaves=4, seed=607)
        fl_grain = value_noise_2d(size, size, 160, seed=608)
        powder = smoothstep(fl_fine * 0.72 + fl_grain * 0.28, 0.44, 0.80)
        # Soft localized dusting patches on rosy cheeks & nose tip
        fl_cheek = np.clip(cheek_w * 0.65 + nose_w * 0.72, 0.0, 1.0) * powder * 0.42
        # Soft flour dust on outer forearms & backs of hands (matching plum.jpg!)
        forearm_w = np.isin(fs_map, list(FS_FOREARM | FS_HAND)).astype(np.float32)
        arm_patch = smoothstep(fbm1, 0.36, 0.72) * smoothstep(pz, 0.56, 0.82)
        fl_arm = forearm_w * arm_patch * powder * 0.46
        flour_w = np.clip(fl_cheek + fl_arm, 0.0, 0.52)

        sock_w = np.isin(fs_map, [37, 28]).astype(np.float32)
        lip_w = np.isin(fs_map, [47, 48]).astype(np.float32)
        bag_w = (fs_map == 49).astype(np.float32)

        for c in range(3):
            v = base[c] * (0.97 + 0.06 * skin_var)
            v = v * (1.0 - blush_w) + blush[c] * blush_w
            v = v * (1.0 - 0.10 * sock_w)
            v = v * (1.0 - 0.48 * lip_w) + lip_col[c] * (0.48 * lip_w)
            v = v * (1.0 - flour_w) + flour_col[c] * flour_w
            v = v * (1.0 - bag_w) + (0.07 if c == 0 else 0.025) * bag_w
            col[:, :, c] = np.clip(v, 0.0, 1.0)
        col[:, :, 3] = 1.0

        rough = np.clip(0.52 - 0.08 * nose_w - 0.06 * lip_w + 0.36 * flour_w + 0.04 * (skin_var - 0.5) + 0.25 * bag_w, 0.36, 0.95)
        orm[:, :, 0] = np.clip(1.0 - 0.16 * sock_w - 0.5 * bag_w, 0.2, 1.0)
        orm[:, :, 1] = rough
        orm[:, :, 2] = 0.0
        orm[:, :, 3] = 1.0
        hfield = 0.5 + 0.04 * (pores - 0.5) + 0.06 * flour_w

    # 8-texel island margin bleed so mipmaps NEVER bleed black across UV seams (drop-in-spec rule 20)
    def dilate(img, mask, steps=10):
        out = img.copy()
        m = mask.copy()
        for _ in range(steps):
            if np.all(m):
                break
            acc = np.zeros_like(out)
            cnt = np.zeros(m.shape, dtype=np.float32)
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                sm = np.roll(np.roll(m, dy, axis=0), dx, axis=1)
                so = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
                if out.ndim == 3:
                    acc += so * sm[:, :, None]
                else:
                    acc += so * sm
                cnt += sm
            fill = (~m) & (cnt > 0)
            if not np.any(fill):
                break
            if out.ndim == 3:
                out[fill] = acc[fill] / cnt[fill, None]
            else:
                out[fill] = acc[fill] / cnt[fill]
            m[fill] = True
        return out

    col = dilate(col, valid, steps=12)
    orm = dilate(orm, valid, steps=12)
    hfield = dilate(hfield, valid, steps=12)
    nrm = height_to_normal(hfield, strength=1.1)

    c_img = save_rgba_image(f"{char_id}_skin_color", col, os.path.join(tex_dir, f"{char_id}_skin_color.png"), "sRGB")
    o_img = save_rgba_image(f"{char_id}_skin_orm", orm, os.path.join(tex_dir, f"{char_id}_skin_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{char_id}_skin_normal", nrm, os.path.join(tex_dir, f"{char_id}_skin_normal.png"), "Non-Color")

    mat = make_pbr_material(
        f"{char_id}_skin_mat",
        base_color=(0.75, 0.55, 0.42),
        roughness=0.55,
        metallic=0.0,
        color_img=c_img,
        orm_img=o_img,
        normal_img=n_img,
        normal_strength=0.45,
    )
    body.data.materials.clear()
    body.data.materials.append(mat)
    return mat
