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


def _build_adj(me):
    n = len(me.vertices)
    adj = [[] for _ in range(n)]
    for e in me.edges:
        a, b = e.vertices
        adj[a].append(b)
        adj[b].append(a)
    return adj


def _trace_lip_rings(me, vfs, adj):
    """Identify the exact anatomical outer/inner lip rings on GEO-body_male_stylized:
    - FS 44 = outer face & upper lip; FS 47 = INNER upper mouth vestibule/palate
    - FS 46 = outer jaw/chin & lower lip; FS 48 = INNER lower mouth vestibule/floor
    - FS 49 = deep back throat
    Returns dict with exact wet rims, ring distances (0..5) on outer lips, and inner mouth indices.
    """
    n = len(me.vertices)
    rim_u = {i for i in range(n) if 44 in vfs[i] and 47 in vfs[i]}
    rim_l = {i for i in range(n) if 46 in vfs[i] and 48 in vfs[i]}

    def grow_rings(seeds, allowed_fs, max_ring=6):
        ring_id = np.full(n, -1, dtype=np.int32)
        cur = set(seeds)
        for s in cur:
            ring_id[s] = 0
        for r in range(1, max_ring + 1):
            nxt = set()
            for a in cur:
                for b in adj[a]:
                    if ring_id[b] < 0 and (allowed_fs in vfs[b]):
                        nxt.add(b)
            for b in nxt:
                ring_id[b] = r
            cur = nxt
        return ring_id

    ring_u = grow_rings(rim_u, 44, max_ring=7)
    ring_l = grow_rings(rim_l, 46, max_ring=7)
    inner_u = np.array([47 in s for s in vfs], dtype=bool)
    inner_l = np.array([48 in s for s in vfs], dtype=bool)
    bag = np.array([49 in s for s in vfs], dtype=bool)
    return {
        "rim_u": np.array(sorted(rim_u), dtype=np.int32),
        "rim_l": np.array(sorted(rim_l), dtype=np.int32),
        "ring_u": ring_u,
        "ring_l": ring_l,
        "inner_u": inner_u,
        "inner_l": inner_l,
        "bag": bag,
    }


def reshape_for_character(body, vfs, eye_local, char_id):
    """Reshape GEO-body_male_stylized to Orin (1.70 m) or Plum (1.56 m with cap; head crown ~1.455 m).
    Sculpts visible shaped lips, warm resting smiles, elder facial age (Orin), smooth drop shoulders (Plum),
    and natural proportionally sized hands for both characters.
    Returns a detailed landmarks dict with exact 3D points on the reshaped body.
    """
    me = body.data
    co0 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    mirror_idx = _find_mirror_pairs(co0)
    adj = _build_adj(me)
    lip_info = _trace_lip_rings(me, vfs, adj)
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
    m_inner_mouth = np.array([1.0 if (s & {47, 48, 49}) else 0.0 for s in vfs], dtype=np.float64)

    # Continuous outer lip vermilion masks from exact topological rings (rings 0..4 on FS 44 / FS 46!)
    ring_u = lip_info["ring_u"]
    ring_l = lip_info["ring_l"]
    rim_u = lip_info["rim_u"]
    rim_l = lip_info["rim_l"]
    inner_u = lip_info["inner_u"]
    inner_l = lip_info["inner_l"]

    # Base key Z landmarks (from our measured base mesh, H=1.798 m, z_min=0):
    eye_c0_L = eye_local["L"][0].copy()
    eye_r0 = eye_local["L"][1]

    def sculpt_shaped_lips_and_smile(hp, smile_lift=0.0048, lip_plump=0.0022, lower_plump=0.0028):
        """Sculpt clean, visible upper & lower lips with Cupid's bow, crisp closed wet contact, and warm resting smile."""
        # Measure true outer mouth width & center directly from rim_u / rim_l!
        u_pts = hp[rim_u]
        l_pts = hp[rim_l]
        mx_hw = max(0.028, float(max(np.abs(u_pts[:, 0]).max(), np.abs(l_pts[:, 0]).max())))
        u_mid_i = rim_u[np.argmin(np.abs(u_pts[:, 0]))]
        l_mid_i = rim_l[np.argmin(np.abs(l_pts[:, 0]))]
        z_seam = 0.5 * (hp[u_mid_i, 2] + hp[l_mid_i, 2])
        y_wet = min(hp[u_mid_i, 1], hp[l_mid_i, 1])

        ax = np.abs(hp[:, 0])
        tau = np.clip(ax / mx_hw, 0.0, 1.5)
        within_w = smoothstep(ax, mx_hw * 1.25, mx_hw * 0.85)
        center_arch = np.exp(-0.5 * (tau / 0.62) ** 2)
        corner_t = smoothstep(tau, 0.35, 1.00) * smoothstep(tau, 1.55, 1.05)

        # 1. Cleanly close any rest gap between upper & lower wet lines (ring 0..1) so mouth rests sealed!
        gap_z = float(hp[u_mid_i, 2] - hp[l_mid_i, 2])
        close_dz = max(0.0, (gap_z - 0.0005) * 0.5)
        w_u_close = np.where((ring_u >= 0) & (ring_u <= 2), 1.0 - ring_u / 3.0, 0.0) * within_w
        w_l_close = np.where((ring_l >= 0) & (ring_l <= 2), 1.0 - ring_l / 3.0, 0.0) * within_w
        hp[:, 2] -= close_dz * w_u_close * (1.0 - 0.55 * corner_t)
        hp[:, 2] += close_dz * w_l_close * (1.0 - 0.55 * corner_t)

        # 2. Sculpt visible shaped upper lip (Cupid's bow & forward vermilion crest on rings 2..4)!
        w_u_pillow = np.where((ring_u >= 1) & (ring_u <= 5), np.sin(np.clip((ring_u - 0.5) / 4.8, 0.0, 1.0) * math.pi), 0.0) * within_w
        cupid = 1.0 + 0.25 * np.exp(-0.5 * ((tau - 0.26) / 0.16) ** 2) - 0.15 * np.exp(-0.5 * (tau / 0.12) ** 2)
        hp[:, 1] -= lip_plump * w_u_pillow * (0.45 + 0.55 * center_arch) * cupid
        hp[:, 2] += 0.0012 * w_u_pillow * (ring_u >= 3) * center_arch * cupid

        # 3. Sculpt fuller, warm visible lower lip pillow (rings 2..4 on FS 46)!
        w_l_pillow = np.where((ring_l >= 1) & (ring_l <= 5), np.sin(np.clip((ring_l - 0.5) / 4.8, 0.0, 1.0) * math.pi), 0.0) * within_w
        hp[:, 1] -= lower_plump * w_l_pillow * (0.40 + 0.60 * center_arch)
        hp[:, 2] -= 0.0010 * w_l_pillow * (ring_l >= 3) * center_arch

        # 4. Warm resting smile corners (lifting BOTH outer & inner corners cleanly together!)
        cor_L = np.array([mx_hw * 0.98, y_wet + 0.018, z_seam])
        cor_R = np.array([-mx_hw * 0.98, y_wet + 0.018, z_seam])
        w_cor = np.clip(
            gaussian_3d(hp, cor_L, (0.024, 0.032, 0.022)) + gaussian_3d(hp, cor_R, (0.024, 0.032, 0.022)),
            0.0, 1.0
        ) * (1.0 - m_eyes_area) * (1.0 - m_nose * 0.8)
        hp[:, 2] += smile_lift * w_cor
        hp[:, 1] += (smile_lift * 0.65) * w_cor
        hp[:, 0] += np.sign(hp[:, 0]) * (smile_lift * 0.45) * w_cor
        return hp

    if char_id == "orin":
        # ORIN: H = 1.70 m (bald crown at 1.686 m, top hair wisp reaches 1.700 m)
        src_z = [0.000, 0.080, 0.490, 0.770, 0.850, 1.050, 1.240, 1.350, 1.435, 1.475, 1.634, 1.798]
        dst_z = [0.000, 0.085, 0.460, 0.770, 0.835, 0.960, 1.150, 1.255, 1.315, 1.355, 1.515, 1.686]
        co[:, 2] = _piecewise_z(co0[:, 2], src_z, dst_z)

        eye_z_new = float(_piecewise_z(eye_c0_L[2], src_z, dst_z))
        head_pivot0 = np.array([0.0, -0.025, eye_c0_L[2]])
        head_pivot1 = np.array([0.0, -0.044, eye_z_new])  # gentle elder forward head poise!
        head_scale = 1.12
        head_pos_iso = head_pivot1 + (co0 - head_pivot0) * head_scale

        # Elder facial character sculpting matching orin.jpg (70-year-old warm clockmaker):
        dh = head_pos_iso - head_pivot1
        crown_w = smoothstep(dh[:, 2], 0.03, 0.14)
        top_taper = smoothstep(dh[:, 2], 0.07, 0.175)
        head_pos_iso[:, 2] += 0.010 * crown_w * m_head
        head_pos_iso[:, 0] *= (1.0 + 0.030 * crown_w * m_head - 0.055 * top_taper * m_head)
        # Warm prominent elder nose (slightly fuller rounded tip!)
        head_pos_iso[:, 1] -= 0.012 * m_nose
        head_pos_iso[:, 2] -= 0.005 * m_nose
        head_pos_iso[:, 0] *= (1.0 + 0.11 * m_nose)
        # Leaner elder cheeks & tapered jaw under beard
        head_pos_iso[:, 0] *= (1.0 - 0.055 * m_jaw)
        head_pos_iso[:, 2] -= 0.004 * m_jaw
        # Expressive warm elder ears
        head_pos_iso[:, 0] += np.sign(co0[:, 0]) * 0.009 * m_ears
        head_pos_iso[:, 2] += 0.004 * m_ears

        # Sculpt genuine 70-year-old facial planes (NOT smooth young balloon!):
        eyeL_h = head_pivot1 + (eye_c0_L - head_pivot0) * head_scale
        # 1) Warm older cheekbone apples & under-eye laugh pads + leaner lower cheek hollows!
        for sg in (1.0, -1.0):
            apple_w = gaussian_3d(head_pos_iso, (sg * (eyeL_h[0] + 0.018), eyeL_h[1] - 0.025, eyeL_h[2] - 0.038), (0.030, 0.035, 0.024)) * (1.0 - m_eyes_area) * m_head
            head_pos_iso[:, 1] -= 0.0045 * apple_w
            head_pos_iso[:, 0] += sg * 0.0035 * apple_w
            # Gentle under-eye laugh crease pad just below lower lid
            bag_w = gaussian_3d(head_pos_iso, (sg * (eyeL_h[0] + 0.004), eyeL_h[1] - 0.028, eyeL_h[2] - 0.022), (0.022, 0.024, 0.009)) * (1.0 - m_eyes_area * 0.7) * m_head
            head_pos_iso[:, 1] -= 0.0022 * bag_w
            # Leaner older lower cheek hollow below cheekbone
            hollow_w = gaussian_3d(head_pos_iso, (sg * (eyeL_h[0] + 0.034), eyeL_h[1] - 0.002, eyeL_h[2] - 0.072), (0.026, 0.034, 0.028)) * (1.0 - m_inner_mouth) * m_head
            head_pos_iso[:, 0] -= sg * 0.0045 * hollow_w
            # Pronounced warm nasolabial smile fold puff curving from nose wing past mouth corner!
            nl_x = sg * (0.022 + 0.032 * smoothstep(eyeL_h[2] - head_pos_iso[:, 2], 0.030, 0.095))
            nl_d = np.abs(head_pos_iso[:, 0] - nl_x)
            nl_band = np.exp(-0.5 * (nl_d / 0.011) ** 2) * smoothstep(eyeL_h[2] - head_pos_iso[:, 2], 0.025, 0.045) * smoothstep(eyeL_h[2] - head_pos_iso[:, 2], 0.115, 0.090) * smoothstep(head_pos_iso[:, 1], -0.145, -0.175)
            # Ridge just outside the crease, tiny tuck on the crease!
            nl_sign = np.tanh((head_pos_iso[:, 0] * sg - np.abs(nl_x)) / 0.008)
            head_pos_iso[:, 1] -= 0.0026 * nl_band * nl_sign * (1.0 - m_inner_mouth)
        # 2) Subtle real geometry forehead wrinkles (3 gentle horizontal elder brow ridges!)
        fh_m = smoothstep(dh[:, 2], 0.038, 0.056) * smoothstep(dh[:, 2], 0.120, 0.095) * smoothstep(np.abs(dh[:, 0]), 0.068, 0.022) * smoothstep(head_pos_iso[:, 1], -0.130, -0.165) * m_head
        fh_wave = np.sin((dh[:, 2] - 0.045) * 2.0 * math.pi / 0.020)
        head_pos_iso[:, 1] += 0.0014 * fh_wave * fh_m

        # 3) Sculpt visible, shaped upper & lower lips with warm resting smile!
        head_pos_iso = sculpt_shaped_lips_and_smile(head_pos_iso, smile_lift=0.0052, lip_plump=0.0024, lower_plump=0.0030)

        co = co * (1.0 - m_head[:, None]) + head_pos_iso * m_head[:, None]

        # Slender elder torso with gentle forward upper-back stoop
        torso_only = np.clip(m_torso * (1.0 - m_arm) * (1.0 - m_head), 0.0, 1.0)
        w_waist = gaussian_1d(co[:, 2], 0.90, 0.14)
        w_chest = gaussian_1d(co[:, 2], 1.15, 0.14)
        co[:, 0] *= (1.0 - torso_only * (0.14 * w_chest + 0.16 * w_waist + 0.08))
        co[:, 1] *= (1.0 - torso_only * (0.10 * w_chest + 0.12 * w_waist))
        stoop = gaussian_1d(co[:, 2], 1.24, 0.15) * (1.0 - m_head) * (1.0 - m_arm * 0.5)
        co[:, 1] -= 0.016 * stoop

        # Slender arms hanging naturally closer to the body + SMALLER nimble elder hands!
        arm_blend = m_arm
        sh_src = np.array([0.205, 0.015, 1.255])
        sh_dst = np.array([0.166, 0.005, 1.255])
        for side_s in (1.0, -1.0):
            sm = (co0[:, 0] * side_s > 0.12) & (arm_blend > 0.01)
            idx = np.where(sm)[0]
            if len(idx) == 0:
                continue
            w = arm_blend[idx]
            wh = m_hand[idx]
            p = co[idx].copy()
            sh_s = np.array([sh_src[0] * side_s, sh_src[1], sh_src[2]])
            sh_d = np.array([sh_dst[0] * side_s, sh_dst[1], sh_dst[2]])
            rel = p - sh_s
            # Bring rest arms closer to natural relaxed hang (-14 deg instead of wide A-pose!)
            ang = math.radians(-14.0 * side_s)
            ca, sa = math.cos(ang), math.sin(ang)
            rx = rel[:, 0] * ca - rel[:, 2] * sa
            rz = rel[:, 0] * sa + rel[:, 2] * ca
            rel[:, 0] = rx
            rel[:, 2] = rz
            rel[:, 2] *= 1.13
            arm_slim = 0.78 * (1.0 - wh) + 0.88 * wh
            axis = np.array([0.20 * side_s, -0.01, -0.98])
            axis /= np.linalg.norm(axis)
            proj = (rel @ axis)[:, None] * axis[None, :]
            perp = rel - proj
            rel_new = proj + perp * arm_slim[:, None]
            p_new = sh_d + rel_new
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Scale Orin's hands down cleanly around the wrist center (0.77x -> ~15.8 cm nimble elder hands!)
        for side_s in (1.0, -1.0):
            wr_idx = [i for i in range(n) if 262 in vfs[i] and 273 in vfs[i] and co0[i, 0] * side_s > 0.05]
            if not wr_idx:
                continue
            wr_c = co[wr_idx].mean(axis=0)
            h_idx = np.where((co0[:, 0] * side_s > 0.05) & (m_hand > 0.01))[0]
            hw = m_hand[h_idx][:, None]
            scaled = wr_c + (co[h_idx] - wr_c) * 0.77
            co[h_idx] = co[h_idx] * (1.0 - hw) + scaled * hw

        # Slender legs
        for side_s in (1.0, -1.0):
            lm_m = (co0[:, 0] * side_s > 0.005) & (m_leg > 0.01)
            idx = np.where(lm_m)[0]
            if len(idx) == 0:
                continue
            w = m_leg[idx]
            p = co[idx].copy()
            cx_old = 0.105 * side_s
            cx_new = 0.092 * side_s
            foot_w = smoothstep(p[:, 2], 0.12, 0.04)
            rad_scale = 0.82 * (1.0 - foot_w) + 0.92 * foot_w
            p_new = p.copy()
            p_new[:, 0] = cx_new + (p[:, 0] - cx_old) * rad_scale
            p_new[:, 1] = p[:, 1] * rad_scale
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        eye_L_new = head_pivot1 + (eye_c0_L - head_pivot0) * head_scale
        eye_R_new = np.array([-eye_L_new[0], eye_L_new[1], eye_L_new[2]])
        eye_r_new = eye_r0 * head_scale

        knee_w = gaussian_1d(co[:, 2], 0.46, 0.10) * m_leg
        co[:, 1] -= 0.010 * knee_w

    elif char_id == "plum":
        # PLUM: H = 1.56 m WITH baker's cap
        src_z = [0.000, 0.080, 0.490, 0.770, 0.850, 1.050, 1.240, 1.350, 1.435, 1.475, 1.634, 1.798]
        dst_z = [0.000, 0.082, 0.345, 0.595, 0.675, 0.830, 1.015, 1.125, 1.185, 1.205, 1.352, 1.472]
        co[:, 2] = _piecewise_z(co0[:, 2], src_z, dst_z)

        eye_z_new = float(_piecewise_z(eye_c0_L[2], src_z, dst_z))
        head_pivot0 = np.array([0.0, -0.025, eye_c0_L[2]])
        head_pivot1 = np.array([0.0, -0.032, eye_z_new])
        head_scale = 1.05
        head_pos_iso = head_pivot1 + (co0 - head_pivot0) * head_scale

        # Jolly baker cheeks, warm laugh lines, full soft chin, broad rosy nose
        cheek_L_w = gaussian_3d(head_pos_iso, ( 0.056, -0.082, eye_z_new - 0.050), (0.056, 0.060, 0.054))
        cheek_R_w = gaussian_3d(head_pos_iso, (-0.056, -0.082, eye_z_new - 0.050), (0.056, 0.060, 0.054))
        cheek_w = np.clip(cheek_L_w + cheek_R_w, 0.0, 1.0) * (1.0 - m_eyes_area) * m_head
        head_pos_iso[:, 0] += np.sign(co0[:, 0]) * 0.017 * cheek_w
        head_pos_iso[:, 1] -= 0.014 * cheek_w
        head_pos_iso[:, 2] -= 0.004 * cheek_w

        lower_face_w = gaussian_3d(head_pos_iso, (0.0, -0.055, eye_z_new - 0.115), (0.095, 0.080, 0.062)) * (1.0 - m_eyes_area) * m_head
        head_pos_iso[:, 0] *= (1.0 + 0.13 * lower_face_w)
        head_pos_iso[:, 1] -= 0.011 * lower_face_w * (1.0 - m_inner_mouth)
        head_pos_iso[:, 2] -= 0.011 * lower_face_w * (1.0 - m_inner_mouth)

        # Broad friendly bulbous baker nose
        head_pos_iso[:, 0] *= (1.0 + 0.23 * m_nose)
        head_pos_iso[:, 1] -= 0.013 * m_nose
        head_pos_iso[:, 2] -= 0.004 * m_nose

        # Sculpt visible warm smiling lips cleanly beneath his moustache!
        head_pos_iso = sculpt_shaped_lips_and_smile(head_pos_iso, smile_lift=0.0058, lip_plump=0.0020, lower_plump=0.0030)

        co = co * (1.0 - m_head[:, None]) + head_pos_iso * m_head[:, None]

        # Thick warm baker neck blending smoothly into soft sloped shoulders!
        m_neck = _smooth_mask(me, _get_fs_mask(vfs, FS_NECK), iters=4)
        co[:, 0] *= (1.0 + 0.34 * m_neck * (1.0 - m_head))
        co[:, 1] *= (1.0 + 0.28 * m_neck * (1.0 - m_head))

        # Smooth organic round barrel torso & SOFT SLOPED SHOULDERS (fixing v1's boxy shoulder pads!)
        not_head = 1.0 - m_head
        not_arm = 1.0 - _smooth_mask(me, m_arm_raw, iters=6)
        belly_g = gaussian_1d(co[:, 2], 0.80, 0.23)
        chest_g = gaussian_1d(co[:, 2], 0.99, 0.15)
        hip_g   = gaussian_1d(co[:, 2], 0.61, 0.18)
        body_core = np.clip(not_head * not_arm, 0.0, 1.0)

        sx = 1.0 + body_core * (0.50 * belly_g + 0.32 * chest_g + 0.26 * hip_g)
        sy = 1.0 + body_core * (0.54 * belly_g + 0.32 * chest_g + 0.25 * hip_g)
        co[:, 0] *= sx
        co[:, 1] *= sy
        front_belly = smoothstep(-co[:, 1], -0.02, 0.09) * gaussian_1d(co[:, 2], 0.79, 0.19) * body_core
        co[:, 1] -= 0.044 * front_belly

        # Sturdy baker arms with soft rounded drop shoulders (ZERO football-pad deltoid bulge!)
        arm_blend = _smooth_mask(me, m_arm_raw, iters=5)
        sh_src = np.array([0.205, 0.015, 1.125])
        sh_dst = np.array([0.222, 0.002, 1.078])  # slightly lower & closer for soft drop-shoulder slope!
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
            ang = math.radians(-11.0 * side_s)
            ca, sa = math.cos(ang), math.sin(ang)
            rx = rel[:, 0] * ca - rel[:, 2] * sa
            rz = rel[:, 0] * sa + rel[:, 2] * ca
            rel[:, 0] = rx
            rel[:, 2] = rz
            rel[:, 2] *= 1.04
            # Slimmer soft shoulder cap (0.82) flowing smoothly into sturdy baker forearm (1.10) — ZERO deltoid bump!
            along_t = smoothstep(-rel[:, 2], 0.06, 0.28)
            arm_thick = (0.82 + 0.28 * along_t) * (1.0 - wh) + 0.96 * wh
            axis = np.array([0.18 * side_s, -0.01, -0.983])
            axis /= np.linalg.norm(axis)
            proj = (rel @ axis)[:, None] * axis[None, :]
            perp = rel - proj
            rel_new = proj + perp * arm_thick[:, None]
            p_new = sh_d + rel_new
            co[idx] = p * (1.0 - w[:, None]) + p_new * w[:, None]

        # Gentle downward drop-shoulder taper across top of shoulder caps so silhouette matches plum.jpg!
        sh_drop = smoothstep(np.abs(co[:, 0]), 0.09, 0.24) * gaussian_1d(co[:, 2], 1.11, 0.075) * not_head
        co[:, 2] -= 0.028 * sh_drop

        # Scale Plum's hands cleanly around the wrist center (0.76x -> ~15.7 cm sturdy proportional baker hands!)
        for side_s in (1.0, -1.0):
            wr_idx = [i for i in range(n) if 262 in vfs[i] and 273 in vfs[i] and co0[i, 0] * side_s > 0.05]
            if not wr_idx:
                continue
            wr_c = co[wr_idx].mean(axis=0)
            h_idx = np.where((co0[:, 0] * side_s > 0.05) & (m_hand > 0.01))[0]
            hw = m_hand[h_idx][:, None]
            scaled = wr_c + (co[h_idx] - wr_c) * 0.76
            co[h_idx] = co[h_idx] * (1.0 - hw) + scaled * hw

        # Short sturdy legs spaced cleanly
        leg_blend = _smooth_mask(me, m_leg_raw, iters=6)
        for side_s in (1.0, -1.0):
            lm_m = (co0[:, 0] * side_s > 0.005) & (leg_blend > 0.01)
            idx = np.where(lm_m)[0]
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

        # Smooth Laplacian passes on torso/shoulder/pelvis seams ONLY (never touching head/hands/feet!)
        seam_mask = np.clip((1.0 - m_head) * (1.0 - m_hand) * smoothstep(co[:, 2], 0.12, 0.25), 0.0, 1.0)
        for _ in range(5):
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

    make_vg("lip_rim_upper", rim_u)
    make_vg("lip_rim_lower", rim_l)
    make_vg("lip_vermilion_upper", np.where((ring_u >= 0) & (ring_u <= 4))[0])
    make_vg("lip_vermilion_lower", np.where((ring_l >= 0) & (ring_l <= 4))[0])
    make_vg("mouth_inner_upper", np.where(inner_u)[0])
    make_vg("mouth_inner_lower", np.where(inner_l)[0])
    make_vg("mouth_bag", np.where(lip_info["bag"])[0])
    make_vg("eyelid_L", [i for i in range(n) if (28 in vfs[i] or 37 in vfs[i]) and co[i, 0] > 0])
    make_vg("eyelid_R", [i for i in range(n) if (28 in vfs[i] or 37 in vfs[i]) and co[i, 0] < 0])

    # Compute exact landmarks dictionary (using TRUE outer lip wet line & corners!)
    def mean_of(idx):
        return co[idx].mean(axis=0).tolist() if len(idx) else [0.0, 0.0, 0.0]

    u_rim_pts = co[rim_u]
    l_rim_pts = co[rim_l]
    u_mid = u_rim_pts[np.argmin(np.abs(u_rim_pts[:, 0]))]
    l_mid = l_rim_pts[np.argmin(np.abs(l_rim_pts[:, 0]))]
    outer_crest_idx = np.where((ring_u >= 2) & (ring_u <= 4))[0]
    mouth_front_y = float(co[outer_crest_idx, 1].min())
    mouth_wet_y = float(min(u_mid[1], l_mid[1]))
    mouth_z_mid = float(0.5 * (u_mid[2] + l_mid[2]))
    cor_u_L = u_rim_pts[np.argmax(u_rim_pts[:, 0])]
    cor_l_L = l_rim_pts[np.argmax(l_rim_pts[:, 0])]
    mouth_corner_L = (0.5 * (cor_u_L + cor_l_L)).tolist()
    mouth_half_w = float(max(cor_u_L[0], cor_l_L[0]))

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
        "mouth_center": [0.0, mouth_wet_y, mouth_z_mid],
        "mouth_front_y": mouth_front_y,
        "mouth_wet_y": mouth_wet_y,
        "mouth_half_w": mouth_half_w,
        "mouth_corner_L": [float(x) for x in mouth_corner_L],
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


def bake_procedural_skin_textures(body, vfs, tex_dir, char_id, landmarks, size=2048):
    """Rasterize high-res 2048x2048 3D-space Pixar-style painted skin with warm subsurface depth,
    true sculpted-lip vermilion, seamless dark-rose wet inner mouth mucosa, elder wrinkles/crow's feet (Orin),
    fine flour dust (Plum), baked crease AO, and velvety non-plastic skin roughness!
    """
    os.makedirs(tex_dir, exist_ok=True)
    me = body.data
    uv_layer = me.uv_layers.active
    assert uv_layer is not None, "Base body must have UVMap"

    adj = _build_adj(me)
    lip_info = _trace_lip_rings(me, vfs, adj)
    ring_u = lip_info["ring_u"]
    ring_l = lip_info["ring_l"]
    n_verts = len(me.vertices)
    co = np.array([v.co[:] for v in me.vertices], dtype=np.float32)

    # Exact per-vertex outer lip vermilion weight (ONLY on true outer lips rings 0..4 within mouth corner width!)
    m_hw = float(landmarks["mouth_half_w"])
    v_lip = np.zeros(n_verts, dtype=np.float32)
    for i in range(n_verts):
        ru, rl = int(ring_u[i]), int(ring_l[i])
        r = ru if ru >= 0 else rl
        if 0 <= r <= 5:
            xw = float(smoothstep(abs(co[i, 0]), m_hw * 1.18, m_hw * 0.78))
            rw = float(smoothstep(float(r), 5.0, 2.2))
            v_lip[i] = max(v_lip[i], xw * rw)

    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    lip_map = np.zeros((size, size), dtype=np.float32)
    fs_map = np.zeros((size, size), dtype=np.int32)
    valid = np.zeros((size, size), dtype=bool)
    fs_attr = me.attributes.get(".sculpt_face_set")

    for pi, poly in enumerate(me.polygons):
        fid = int(fs_attr.data[pi].value) if fs_attr else 0
        lids = list(poly.loop_indices)
        vids = [me.loops[li].vertex_index for li in lids]
        uvs = [uv_layer.data[li].uv for li in lids]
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
            l0, l1, l2 = v_lip[vids[a]], v_lip[vids[b]], v_lip[vids[c]]
            sub_y, sub_x = np.where(inside)
            py_i = y0 + sub_y
            px_i = x0 + sub_x
            iw0 = np.clip(w0[inside], 0.0, 1.0)
            iw1 = np.clip(w1[inside], 0.0, 1.0)
            iw2 = np.clip(w2[inside], 0.0, 1.0)
            wsum = iw0 + iw1 + iw2 + 1e-8
            iw0 /= wsum; iw1 /= wsum; iw2 /= wsum
            pos_map[py_i, px_i] = iw0[:, None] * p0 + iw1[:, None] * p1 + iw2[:, None] * p2
            lip_map[py_i, px_i] = iw0 * l0 + iw1 * l1 + iw2 * l2
            fs_map[py_i, px_i] = fid
            valid[py_i, px_i] = True

    fbm1 = fbm_2d(size, size, base_scale=12, octaves=4, seed=101 if char_id == "orin" else 202)
    fbm2 = fbm_2d(size, size, base_scale=36, octaves=3, seed=303 if char_id == "orin" else 404)
    pores = value_noise_2d(size, size, 192, seed=505)
    micro_pores = value_noise_2d(size, size, 384, seed=509)

    px = pos_map[:, :, 0]
    py = pos_map[:, :, 1]
    pz = pos_map[:, :, 2]

    eyeL = np.array(landmarks["eye_L"], dtype=np.float32)
    eyeR = np.array(landmarks["eye_R"], dtype=np.float32)
    nose = np.array(landmarks["nose_tip"], dtype=np.float32)
    mouth = np.array(landmarks["mouth_center"], dtype=np.float32)
    mouth_wet_y = float(landmarks["mouth_wet_y"])

    col = np.zeros((size, size, 4), dtype=np.float32)
    orm = np.zeros((size, size, 4), dtype=np.float32)
    hfield = np.full((size, size), 0.5, dtype=np.float32)

    # ENTIRE inner mouth cavity (FS 47 upper roof + FS 48 lower floor + FS 49 throat) is seamless wet dark-rose mucosa!
    inner_mouth_w = np.isin(fs_map, [47, 48, 49]).astype(np.float32)
    # Depth inside mouth from wet lip rim (0 = lip edge coral-rose, 1 = deep dark shadowed oral cavity!)
    mouth_depth = smoothstep(py, mouth_wet_y - 0.002, mouth_wet_y + 0.068)
    mucosa_front = np.array([0.48, 0.17, 0.17], dtype=np.float32)
    mucosa_deep  = np.array([0.07, 0.022, 0.025], dtype=np.float32)

    if char_id == "orin":
        # Orin (70 yrs): warm weathered sunlit tan-peach skin with rich subsurface depth,
        # rosy cheeks, crow's feet, under-eye laugh creases, 4 natural forehead wrinkles, nasolabial smile folds,
        # warm shaped natural lips, delicate elder freckles, and matte velvety skin roughness (NO plastic glare!).
        base = np.array([0.77, 0.52, 0.37], dtype=np.float32)
        blush = np.array([0.82, 0.37, 0.27], dtype=np.float32)
        sss_warm = np.array([0.70, 0.32, 0.22], dtype=np.float32)
        cool_temple = np.array([0.69, 0.49, 0.38], dtype=np.float32)
        lip_col = np.array([0.62, 0.33, 0.27], dtype=np.float32)

        skin_var = 0.5 + 0.22 * np.sin(px * 26.0 + pz * 22.0) * np.cos(py * 24.0) + 0.18 * (fbm2 - 0.5)
        c_L = np.exp(-0.5 * (((px - (eyeL[0] + 0.017)) / 0.036) ** 2 + ((pz - (eyeL[2] - 0.042)) / 0.028) ** 2 + ((py - (eyeL[1] - 0.02)) / 0.048) ** 2))
        c_R = np.exp(-0.5 * (((px - (eyeR[0] - 0.017)) / 0.036) ** 2 + ((pz - (eyeR[2] - 0.042)) / 0.028) ** 2 + ((py - (eyeR[1] - 0.02)) / 0.048) ** 2))
        cheek_w = np.clip(c_L + c_R, 0.0, 1.0)
        nose_w = np.exp(-0.5 * ((px / 0.023) ** 2 + ((pz - nose[2]) / 0.022) ** 2 + ((py - nose[1]) / 0.032) ** 2))
        ear_w = (fs_map == 29).astype(np.float32) * 0.35
        hand_knuckle = np.isin(fs_map, list(FS_HAND)).astype(np.float32) * 0.16
        blush_w = np.clip(0.48 * cheek_w + 0.40 * nose_w + ear_w + hand_knuckle, 0.0, 0.62)

        # Subtle cooler skin undertone at temples & upper scalp sides
        temple_w = smoothstep(np.abs(px), 0.045, 0.095) * smoothstep(pz, eyeL[2] + 0.01, eyeL[2] + 0.08) * 0.28

        # Delicate organic elder freckles & warm sun spots on cheeks & nose bridge
        freckle_3d = np.sin(px * 260.0 + pz * 185.0) * np.cos(pz * 310.0 - py * 210.0) * (0.6 + 0.4 * fbm2)
        freckle = smoothstep(freckle_3d, 0.72, 0.94) * np.clip(cheek_w * 0.85 + nose_w * 0.55, 0.0, 1.0)

        # 1) 4 organic curved horizontal forehead wrinkles (matching orin.jpg!)
        fh_arch = -0.006 * ((px / 0.065) ** 2)
        fh_mask = (
            smoothstep(pz, eyeL[2] + 0.038, eyeL[2] + 0.052)
            * smoothstep(pz, eyeL[2] + 0.130, eyeL[2] + 0.102)
            * smoothstep(np.abs(px), 0.075, 0.022)
            * smoothstep(py, -0.055, -0.105)
        )
        fh_wrinkle = np.power(0.5 + 0.5 * np.sin((pz - (eyeL[2] + 0.048) - fh_arch) * 2.0 * math.pi / 0.0175), 9.0) * fh_mask

        # 2) Glabella (gentle vertical wisdom creases between eyebrows!)
        glab_m = smoothstep(pz, eyeL[2] + 0.012, eyeL[2] + 0.026) * smoothstep(pz, eyeL[2] + 0.048, eyeL[2] + 0.036) * smoothstep(np.abs(px), 0.022, 0.003) * smoothstep(py, -0.09, -0.14)
        glab_wr = np.exp(-0.5 * ((np.abs(px) - 0.0085) / 0.0024) ** 2) * glab_m

        # 3) Radial crow's feet fanning warmly from BOTH outer eye corners!
        crows = np.zeros((size, size), dtype=np.float32)
        for ex_s in (1.0, -1.0):
            ocx = ex_s * (eyeL[0] + 0.026)
            ocz = eyeL[2] - 0.001
            dx_c = (px - ocx) * ex_s
            dz_c = pz - ocz
            r_c = np.hypot(dx_c, dz_c)
            ang_c = np.arctan2(dz_c, np.maximum(dx_c, 1e-4))
            fan_m = smoothstep(dx_c, 0.000, 0.006) * smoothstep(r_c, 0.034, 0.012) * smoothstep(np.abs(ang_c), 0.85, 0.55) * smoothstep(py, -0.075, -0.125)
            # 3 crisp laugh-line rays at angles +0.34, 0.0, -0.36 rad
            rays = (
                np.exp(-0.5 * ((ang_c - 0.34) / 0.085) ** 2)
                + np.exp(-0.5 * ((ang_c - 0.02) / 0.080) ** 2)
                + np.exp(-0.5 * ((ang_c + 0.34) / 0.085) ** 2)
            )
            crows = np.maximum(crows, np.clip(rays * fan_m, 0.0, 1.0))

        # 4) Under-eye warm laugh-bag crescent crease below each lower lid!
        undereye = np.zeros((size, size), dtype=np.float32)
        for ex_s in (1.0, -1.0):
            dx_u = px - ex_s * eyeL[0]
            z_arc = (eyeL[2] - 0.026) + 0.009 * np.clip((dx_u / 0.026) ** 2, 0.0, 1.5)
            ue_c = np.exp(-0.5 * ((pz - z_arc) / 0.0028) ** 2) * smoothstep(np.abs(dx_u), 0.032, 0.018) * smoothstep(py, -0.095, -0.135)
            undereye = np.maximum(undereye, ue_c)

        # 5) Warm nasolabial smile folds curving from nose wings down past mouth corners!
        nl_fold = np.zeros((size, size), dtype=np.float32)
        for ex_s in (1.0, -1.0):
            t_nl = np.clip((eyeL[2] - 0.032 - pz) / 0.082, 0.0, 1.0)
            x_nl = ex_s * (0.024 + 0.034 * (t_nl ** 0.78))
            m_nl = smoothstep(pz, eyeL[2] - 0.115, eyeL[2] - 0.095) * smoothstep(pz, eyeL[2] - 0.028, eyeL[2] - 0.044) * smoothstep(py, -0.125, -0.165)
            nl_fold = np.maximum(nl_fold, np.exp(-0.5 * ((px - x_nl) / 0.0040) ** 2) * m_nl)

        all_wrinkles = np.clip(fh_wrinkle * 0.95 + glab_wr * 0.80 + crows * 0.90 + undereye * 0.75 + nl_fold * 0.85, 0.0, 1.0) * (1.0 - inner_mouth_w)
        sock_w = np.isin(fs_map, [37, 28]).astype(np.float32)
        lip_w = lip_map * (1.0 - inner_mouth_w)
        # Subtle vertical lip crease grain
        lip_grain = (0.5 + 0.5 * np.sin(px * 420.0 + fbm2 * 5.0)) * lip_w
        scalp_w = smoothstep(pz, eyeL[2] + 0.075, landmarks["crown_z"] - 0.01) * smoothstep(np.abs(px), 0.085, 0.015)

        for c in range(3):
            v = base[c] * (0.96 + 0.07 * skin_var)
            v = v * (1.0 - temple_w) + cool_temple[c] * temple_w
            v = v * (1.0 - blush_w) + blush[c] * blush_w
            v = v * (1.0 - 0.15 * freckle)
            # Warm reddish-brown subsurface crease tint inside wrinkles (NOT flat grey!)
            v = v * (1.0 - 0.34 * all_wrinkles) + sss_warm[c] * (0.20 * all_wrinkles)
            v = v * (1.0 - 0.16 * sock_w) + sss_warm[c] * (0.06 * sock_w)
            # True shaped outer lip vermilion!
            v = v * (1.0 - 0.68 * lip_w) + lip_col[c] * (0.68 * lip_w) * (0.94 + 0.10 * lip_grain)
            v = v + 0.025 * scalp_w
            # Seamless wet dark-rose inner mouth lining!
            muc = mucosa_front[c] * (1.0 - mouth_depth) + mucosa_deep[c] * mouth_depth
            v = v * (1.0 - inner_mouth_w) + muc * inner_mouth_w
            col[:, :, c] = np.clip(v, 0.0, 1.0)
        col[:, :, 3] = 1.0

        # Velvety matte Pixar skin roughness (0.66-0.75, ZERO plastic white specular!)
        rough = np.clip(
            0.68 - 0.07 * scalp_w - 0.07 * nose_w - 0.16 * lip_w
            + 0.06 * (fbm2 - 0.5) + 0.05 * all_wrinkles
            - 0.24 * inner_mouth_w * (1.0 - mouth_depth) + 0.24 * inner_mouth_w * mouth_depth,
            0.34, 0.94,
        )
        orm[:, :, 0] = np.clip(1.0 - 0.24 * sock_w - 0.28 * all_wrinkles - 0.55 * inner_mouth_w * mouth_depth, 0.15, 1.0)
        orm[:, :, 1] = rough
        orm[:, :, 2] = 0.0
        orm[:, :, 3] = 1.0
        hfield = 0.5 + 0.045 * (pores - 0.5) + 0.025 * (micro_pores - 0.5) - 0.34 * all_wrinkles - 0.05 * lip_grain

    else:
        # PLUM (45 yrs): warm fair rosy baker skin with rich depth, friendly eye/forehead laugh lines,
        # shaped warm smiling lips, powdery fine flour dust, velvety skin roughness, seamless inner mouth!
        base = np.array([0.86, 0.64, 0.51], dtype=np.float32)
        blush = np.array([0.89, 0.45, 0.37], dtype=np.float32)
        sss_warm = np.array([0.76, 0.38, 0.30], dtype=np.float32)
        lip_col = np.array([0.72, 0.40, 0.35], dtype=np.float32)
        flour_col = np.array([0.96, 0.94, 0.90], dtype=np.float32)
        skin_var = 0.5 + 0.22 * np.sin(px * 24.0 + pz * 20.0) * np.cos(py * 22.0) + 0.16 * (fbm2 - 0.5)

        c_L = np.exp(-0.5 * (((px - (eyeL[0] + 0.024)) / 0.040) ** 2 + ((pz - (eyeL[2] - 0.040)) / 0.032) ** 2 + ((py - (eyeL[1] - 0.02)) / 0.05) ** 2))
        c_R = np.exp(-0.5 * (((px - (eyeR[0] - 0.024)) / 0.040) ** 2 + ((pz - (eyeR[2] - 0.040)) / 0.032) ** 2 + ((py - (eyeR[1] - 0.02)) / 0.05) ** 2))
        cheek_w = np.clip(c_L + c_R, 0.0, 1.0)
        nose_w = np.exp(-0.5 * ((px / 0.027) ** 2 + ((pz - nose[2]) / 0.024) ** 2 + ((py - nose[1]) / 0.035) ** 2))
        ear_w = (fs_map == 29).astype(np.float32) * 0.32
        blush_w = np.clip(0.52 * cheek_w + 0.54 * nose_w + ear_w, 0.0, 0.66)

        # Warm middle-aged baker smile lines (gentle forehead crease + friendly crow's feet + double-chin crease)
        fh_m = smoothstep(pz, eyeL[2] + 0.036, eyeL[2] + 0.048) * smoothstep(pz, eyeL[2] + 0.088, eyeL[2] + 0.070) * smoothstep(np.abs(px), 0.068, 0.020) * smoothstep(py, -0.06, -0.10)
        fh_wr = np.power(0.5 + 0.5 * np.sin((pz - (eyeL[2] + 0.045)) * 2.0 * math.pi / 0.020), 8.0) * fh_m * 0.55
        crows = np.zeros((size, size), dtype=np.float32)
        for ex_s in (1.0, -1.0):
            ocx = ex_s * (eyeL[0] + 0.025)
            ocz = eyeL[2] - 0.001
            dx_c = (px - ocx) * ex_s
            dz_c = pz - ocz
            r_c = np.hypot(dx_c, dz_c)
            ang_c = np.arctan2(dz_c, np.maximum(dx_c, 1e-4))
            fan_m = smoothstep(dx_c, 0.000, 0.006) * smoothstep(r_c, 0.028, 0.010) * smoothstep(py, -0.075, -0.125)
            rays = np.exp(-0.5 * ((ang_c - 0.25) / 0.10) ** 2) + np.exp(-0.5 * ((ang_c + 0.22) / 0.10) ** 2)
            crows = np.maximum(crows, np.clip(rays * fan_m * 0.55, 0.0, 1.0))
        all_wrinkles = np.clip(fh_wr + crows, 0.0, 1.0) * (1.0 - inner_mouth_w)

        # Soft delicate powdery baking flour mist on cheeks, nose tip, and outer forearms/hands!
        fl_fine = fbm_2d(size, size, base_scale=28, octaves=4, seed=607)
        fl_grain = value_noise_2d(size, size, 240, seed=608)
        powder = smoothstep(fl_fine * 0.78 + fl_grain * 0.22, 0.38, 0.84)
        fl_cheek = np.clip(cheek_w * 0.72 + nose_w * 0.55, 0.0, 1.0) * (0.30 + 0.70 * powder) * 0.36
        forearm_w = np.isin(fs_map, list(FS_FOREARM | FS_HAND)).astype(np.float32)
        arm_patch = smoothstep(fbm1, 0.36, 0.74) * smoothstep(pz, 0.52, 0.82)
        fl_arm = forearm_w * arm_patch * (0.25 + 0.75 * powder) * 0.45
        flour_w = np.clip(fl_cheek + fl_arm, 0.0, 0.48) * (1.0 - inner_mouth_w)

        sock_w = np.isin(fs_map, [37, 28]).astype(np.float32)
        lip_w = lip_map * (1.0 - inner_mouth_w)
        lip_grain = (0.5 + 0.5 * np.sin(px * 420.0 + fbm2 * 5.0)) * lip_w

        for c in range(3):
            v = base[c] * (0.96 + 0.07 * skin_var)
            v = v * (1.0 - blush_w) + blush[c] * blush_w
            v = v * (1.0 - 0.22 * all_wrinkles) + sss_warm[c] * (0.12 * all_wrinkles)
            v = v * (1.0 - 0.13 * sock_w) + sss_warm[c] * (0.05 * sock_w)
            v = v * (1.0 - 0.65 * lip_w) + lip_col[c] * (0.65 * lip_w) * (0.94 + 0.10 * lip_grain)
            v = v * (1.0 - flour_w) + flour_col[c] * flour_w
            muc = mucosa_front[c] * (1.0 - mouth_depth) + mucosa_deep[c] * mouth_depth
            v = v * (1.0 - inner_mouth_w) + muc * inner_mouth_w
            col[:, :, c] = np.clip(v, 0.0, 1.0)
        col[:, :, 3] = 1.0

        rough = np.clip(
            0.66 - 0.07 * nose_w - 0.15 * lip_w + 0.28 * flour_w + 0.05 * (fbm2 - 0.5)
            - 0.22 * inner_mouth_w * (1.0 - mouth_depth) + 0.26 * inner_mouth_w * mouth_depth,
            0.36, 0.96,
        )
        orm[:, :, 0] = np.clip(1.0 - 0.20 * sock_w - 0.18 * all_wrinkles - 0.55 * inner_mouth_w * mouth_depth, 0.15, 1.0)
        orm[:, :, 1] = rough
        orm[:, :, 2] = 0.0
        orm[:, :, 3] = 1.0
        hfield = 0.5 + 0.045 * (pores - 0.5) + 0.025 * (micro_pores - 0.5) - 0.22 * all_wrinkles + 0.06 * flour_w - 0.04 * lip_grain

    # 12-texel island margin bleed so mipmaps NEVER bleed black across UV seams
    def dilate(img, mask, steps=14):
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

    col = dilate(col, valid, steps=14)
    orm = dilate(orm, valid, steps=14)
    hfield = dilate(hfield, valid, steps=14)
    nrm = height_to_normal(hfield, strength=1.55)

    c_img = save_rgba_image(f"{char_id}_skin_color", col, os.path.join(tex_dir, f"{char_id}_skin_color.png"), "sRGB")
    o_img = save_rgba_image(f"{char_id}_skin_orm", orm, os.path.join(tex_dir, f"{char_id}_skin_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{char_id}_skin_normal", nrm, os.path.join(tex_dir, f"{char_id}_skin_normal.png"), "Non-Color")

    mat = make_pbr_material(
        f"{char_id}_skin_mat",
        base_color=(0.75, 0.55, 0.42),
        roughness=0.68,
        metallic=0.0,
        color_img=c_img,
        orm_img=o_img,
        normal_img=n_img,
        normal_strength=0.65,
        specular_ior=0.24,
    )
    body.data.materials.clear()
    body.data.materials.append(mat)
    return mat
