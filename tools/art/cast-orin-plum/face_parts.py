"""face_parts.py: Real 3D multi-layered eyes (sclera + concave painted iris dish + dark pupil funnel
+ clear glossy cornea shell, NO painted specular highlights!) and sculpted mouth interior (upper & lower
teeth arches, curved gums, and contoured tongue) following Aetherwild's rig-map 1 / rafi-face standard!
"""
import os
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

from common import smoothstep, save_rgba_image, make_pbr_material, set_smooth


def make_iris_texture(tex_dir, char_id, iris_inner_srgb, iris_outer_srgb, size=512, uv_iris_r=0.22, pupil_share=0.48):
    """Generate crisp procedural radial-fiber iris + warm sclera texture (ZERO painted highlights!)."""
    os.makedirs(tex_dir, exist_ok=True)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    dx = xx - 0.5
    dy = yy - 0.5
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)

    q_i = uv_iris_r
    q_p = q_i * pupil_share
    t_iris = np.clip((r - q_p) / max(1e-6, (q_i - q_p)), 0.0, 1.0)

    # Radial iris fibers (multi-harmonic organic fibers, zero painted white dots!)
    fib = (
        0.45 * (0.5 + 0.5 * np.sin(ang * 38.0 + np.sin(ang * 7.0) * 1.6))
        + 0.35 * (0.5 + 0.5 * np.sin(ang * 84.0 - t_iris * 8.0))
        + 0.20 * (0.5 + 0.5 * np.cos(ang * 142.0 + t_iris * 12.0))
    )
    # Warm golden inner collarette ring + rich limbal darkening ring at outer edge of iris
    collarette = np.exp(-0.5 * ((t_iris - 0.25) / 0.18) ** 2)
    limbal = smoothstep(t_iris, 0.72, 1.0)

    c_in = np.asarray(iris_inner_srgb, dtype=np.float32)
    c_out = np.asarray(iris_outer_srgb, dtype=np.float32)
    sclera = np.array([0.94, 0.91, 0.88], dtype=np.float32)
    sclera_edge = np.array([0.86, 0.74, 0.70], dtype=np.float32)

    col = np.zeros((size, size, 4), dtype=np.float32)
    # Blend iris colors radially with fibers
    iris_rgb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        v = c_in[c] * (1.0 - t_iris) + c_out[c] * t_iris
        v *= (0.78 + 0.42 * fib)
        v += collarette * (0.12 if c == 0 else (0.08 if c == 1 else 0.02))
        v *= (1.0 - 0.65 * limbal)
        iris_rgb[:, :, c] = np.clip(v, 0.0, 1.0)

    # Sclera subtle peripheral vascular warmth
    t_scl = smoothstep(r, q_i + 0.02, 0.46)
    scl_rgb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        scl_rgb[:, :, c] = sclera[c] * (1.0 - 0.35 * t_scl) + sclera_edge[c] * (0.35 * t_scl)
    # Soft limbus transition from iris into sclera
    soft_limbus = smoothstep(r, q_i - 0.008, q_i + 0.012)
    # Deep velvety black pupil
    pupil_m = smoothstep(r, q_p - 0.006, q_p + 0.006)

    for c in range(3):
        v = iris_rgb[:, :, c] * pupil_m + 0.012 * (1.0 - pupil_m)
        v = v * (1.0 - soft_limbus) + scl_rgb[:, :, c] * soft_limbus
        col[:, :, c] = np.clip(v, 0.0, 1.0)
    col[:, :, 3] = 1.0

    img = save_rgba_image(f"{char_id}_eye_color", col, os.path.join(tex_dir, f"{char_id}_eye_color.png"), "sRGB")
    return img


def build_real_eyes(char_id, lm, tex_dir, iris_inner=(0.42, 0.24, 0.11), iris_outer=(0.18, 0.09, 0.04),
                    iris_frac=0.45, pupil_share=0.48, rest_out_deg=0.0):
    """Build real 3D multi-layered eyeballs (<char>_eyes) centered at lm['eye_L'] / lm['eye_R']:
    - Sclera sphere + recessed concave iris dish + deep dark pupil funnel (material 0: eye_opaque)
    - Clear glossy bulging cornea shell (material 1: eye_cornea, alphaMode BLEND, roughness 0.02,
      flagged for opacityFadesSpecular=false in rig-map.json so real engine lights cast sharp catchlights!)
    """
    C = {
        "L": np.array(lm["eye_L"], dtype=np.float64),
        "R": np.array(lm["eye_R"], dtype=np.float64),
    }
    R = float(lm["eye_radius"])
    # Slightly inset sclera so eyelids wrap comfortably over the ball with zero poke-through
    Rs = R * 0.965
    Rapex = R * 1.025
    ri = Rs * iris_frac
    rp = ri * pupil_share
    phi_l = math.asin(min(0.95, ri / Rs))
    a_l = Rs * math.cos(phi_l)

    q_i = 0.22
    q_p = q_i * pupil_share
    dish = Rs * 0.085
    step = Rs * 0.022
    pup = Rs * 0.090
    a_iris_edge = a_l - step
    a_pupil_edge = a_iris_edge - dish

    # Profile 1 (opaque): pupil center -> pupil funnel -> concave iris dish -> sclera around to back
    prof = [(a_pupil_edge - pup, 0.0, 0.0)]
    for k in (1, 2):
        t = k / 3.0
        prof.append((a_pupil_edge - pup * (1.0 - t) ** 1.5, rp * t, q_p * t))
    ni = 6
    for k in range(ni + 1):
        t = k / ni
        rho = rp + (ri - rp) * t
        a = a_iris_edge - dish * ((1.0 - t) ** 1.6)
        prof.append((a, rho, q_p + (q_i - q_p) * t))
    phi_back = math.radians(155.0)
    phis = np.linspace(phi_l, phi_back, 14)
    for ph in phis:
        q = q_i + (0.49 - q_i) * (ph - phi_l) / (phi_back - phi_l)
        prof.append((Rs * math.cos(ph), Rs * math.sin(ph), q))

    # Profile 2 (clear bulging cornea dome covering iris & tucking smoothly into sclera)
    phi_x = phi_l + math.radians(7.0)
    phi_end = phi_x + math.radians(4.0)
    h = Rapex - Rs
    cprof = [(Rapex, 0.0, 0.0)]
    nc = 8
    for k in range(1, nc + 1):
        ph = phi_x * k / nc
        r = Rs + h * max(0.0, 1.0 - (ph / phi_x) ** 2) ** 1.4
        cprof.append((r * math.cos(ph), r * math.sin(ph), q_i * ph / phi_l))
    cprof.append(((Rs - 0.0005) * math.cos(phi_end), (Rs - 0.0005) * math.sin(phi_end), q_i * 1.15))

    SEG = 32
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    side_verts = {"L": [], "R": []}

    def lathe(centre, prof_pts, side_sign, mat_idx):
        # Gaze axis is -Y (rotated outward by rest_out_deg around Z if any)
        ang_out = math.radians(rest_out_deg * side_sign)
        fwd = np.array([math.sin(ang_out), -math.cos(ang_out), 0.0])
        right_ax = np.array([math.cos(ang_out) * side_sign, math.sin(ang_out) * side_sign, 0.0])
        up_ax = np.array([0.0, 0.0, 1.0])

        rings = []
        for a, rho, q in prof_pts:
            if rho < 1e-9:
                v = bm.verts.new(Vector(centre + fwd * a))
                rings.append(([v], q))
            else:
                ring = []
                for s in range(SEG):
                    th = 2.0 * math.pi * s / SEG
                    p = centre + fwd * a + right_ax * (rho * math.cos(th)) + up_ax * (rho * math.sin(th))
                    ring.append(bm.verts.new(Vector(p)))
                rings.append((ring, q))

        faces = []
        for (r0, q0), (r1, q1) in zip(rings, rings[1:]):
            for s in range(SEG):
                s2 = (s + 1) % SEG
                if len(r0) == 1:
                    vs = [r0[0], r1[s2], r1[s]]
                    qs = [(q0, 0, 0), (q1, s + 1, 1), (q1, s, 1)]
                else:
                    vs = [r0[s], r0[s2], r1[s2], r1[s]]
                    qs = [(q0, s, 1), (q0, s + 1, 1), (q1, s + 1, 1), (q1, s, 1)]
                if side_sign < 0:
                    vs = vs[::-1]
                    qs = qs[::-1]
                f = bm.faces.new(vs)
                f.smooth = True
                f.material_index = mat_idx
                for lp, (q, s_, on) in zip(f.loops, qs):
                    th = 2.0 * math.pi * s_ / SEG
                    lp[uv].uv = (0.5 + q * math.cos(th) * on, 0.5 + q * math.sin(th) * on)
                faces.append(f)
        # Ensure normals face outward
        probe = max(faces, key=lambda f: (f.calc_center_median() - Vector(centre)).length)
        probe.normal_update()
        if probe.normal.dot(probe.calc_center_median() - Vector(centre)) < 0:
            bmesh.ops.reverse_faces(bm, faces=faces)
        return [v for r, _ in rings for v in r]

    for S, sgn in (("L", 1.0), ("R", -1.0)):
        v1 = lathe(C[S], prof, sgn, 0)
        v2 = lathe(C[S], cprof, sgn, 1)
        side_verts[S] = v1 + v2

    bm.verts.index_update()
    idx_map = {S: [v.index for v in side_verts[S]] for S in ("L", "R")}
    me = bpy.data.meshes.new(f"{char_id}_eyes_mesh")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new(f"{char_id}_eyes", me)
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)

    # Materials: opaque iris/sclera + glossy transparent cornea
    eye_img = make_iris_texture(tex_dir, char_id, iris_inner, iris_outer, uv_iris_r=q_i, pupil_share=pupil_share)
    mat_opaque = make_pbr_material(
        f"{char_id}_eye_opaque_mat",
        base_color=(0.94, 0.91, 0.88),
        roughness=0.22,
        metallic=0.0,
        color_img=eye_img,
    )
    mat_cornea = make_pbr_material(
        f"{char_id}_eye_cornea_mat",
        base_color=(1.0, 1.0, 1.0),
        roughness=0.02,
        metallic=0.0,
        alpha_blend=True,
        alpha_value=0.06,
    )
    obj.data.materials.append(mat_opaque)
    obj.data.materials.append(mat_cornea)

    # Store eye bone vertex groups right away!
    for S in ("L", "R"):
        vg = obj.vertex_groups.new(name=f"{S}_Eye")
        vg.add(idx_map[S], 1.0, "REPLACE")

    eye_metrics = {
        "ball_radius_m": round(Rs, 5),
        "cornea_apex_m": round(Rapex, 5),
        "iris_radius_m": round(ri, 5),
        "pupil_radius_m": round(rp, 5),
        "rest_out_deg": float(rest_out_deg),
        "cornea_material": f"{char_id}_eye_cornea_mat",
        "opaque_material": f"{char_id}_eye_opaque_mat",
    }
    return obj, eye_metrics


def build_mouth_interior(char_id, body, lm, tex_dir):
    """Build ONE CONNECTED ANATOMICAL INNER MOUTH (<char>_mouth) tucked directly behind the wet lip line:
    - Smooth sculpted continuous upper & lower dental arches (subtle tooth scallops & interdental grooves, ZERO boxy chiclets!)
    - Seamless upper gums + labial vestibule flare + full curved upper palate dome (100% Head)
    - Seamless lower gums + lower vestibule flare + full sublingual mouth floor (100% Jaw)
    - Rear mucosal cheek-curtain bridging upper & lower arches (smooth Head -> Jaw gradient so NO gap at any jaw open angle!)
    - Contoured tongue nested into the sublingual floor (100% Jaw + tongueUp & tongueOut morphs)
    Lips wrap directly over the teeth & gums (5.5 mm behind wet inner lip rim) with zero floating denture!
    """
    mc = np.array(lm["mouth_center"], dtype=np.float64)
    mw = float(lm["mouth_half_w"])
    y_wet = float(lm.get("mouth_wet_y", mc[1]))

    # Place upper incisors RIGHT behind the wet inner lip line (5.5 mm inset — lips wrap right over teeth!)
    y_arch0 = y_wet + 0.0055
    # Occlusal plane positioned cleanly at lip slit so upper incisors peek naturally on open A & F/V while staying hidden at rest!
    z_occ = mc[2] - 0.0006
    arch_rx = min(max(mw * 0.88, 0.026), 0.036)
    arch_ry = arch_rx * 1.48
    scale_k = arch_rx / 0.030

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Per-vertex Head/Jaw blend weight stored right alongside vertices!
    v_jaw_w = []
    tongue_verts = []

    def add_vert(p, jw):
        v = bm.verts.new(Vector(p))
        v_jaw_w.append(float(jw))
        return v

    # Smooth anatomical tooth profile modulation across 12 teeth spanning [-80 deg, +80 deg]
    # Tooth angular boundaries (in normalized s in [-1, 1], 6 teeth per half-arch):
    # Central incisor [0.00..0.18], Lateral [0.18..0.33], Canine [0.33..0.48], PM1 [0.48..0.64], PM2 [0.64..0.82], Molar [0.82..1.00]
    TOOTH_EDGES = [0.0, 0.18, 0.33, 0.48, 0.64, 0.82, 1.00]

    def tooth_shape(s_abs, upper=True):
        """Return (groove_depth, crown_len_mult, gum_scallop) for smooth Pixar sculpted teeth."""
        # Find local position within current tooth [0, 1]
        u_local = 0.5
        ti = 0
        for k in range(len(TOOTH_EDGES) - 1):
            a0, a1 = TOOTH_EDGES[k], TOOTH_EDGES[k + 1]
            if s_abs <= a1 or k == len(TOOTH_EDGES) - 2:
                u_local = np.clip((s_abs - a0) / max(1e-6, a1 - a0), 0.0, 1.0)
                ti = k
                break
        # Smooth convex tooth face, gentle rounded interdental groove right at 0 and 1
        convex = math.sin(u_local * math.pi) ** 0.55
        groove = 1.0 - convex  # 0 at tooth center, 1 right at boundary between two teeth
        # Natural gentle height curve: upper central incisors slightly fuller, canine slightly pointed, soft taper back
        if upper:
            len_table = [1.04, 0.94, 0.98, 0.90, 0.86, 0.80]
        else:
            len_table = [0.96, 0.94, 0.96, 0.90, 0.86, 0.80]
        l_mult = len_table[ti] * (0.93 + 0.07 * math.sin(u_local * math.pi))
        if ti == 2:  # subtle rounded canine tip
            l_mult += 0.04 * (math.sin(u_local * math.pi) ** 2.0)
        # Soft gumline scallop arching higher over each tooth center!
        scallop = 0.0012 * scale_k * math.sin(u_local * math.pi)
        return groove, l_mult, scallop

    def arch_xy(a, rx, ry, y0):
        """Smooth anatomical parabolic-elliptical horseshoe curve in Blender (X left, -Y front)."""
        x = math.sin(a) * rx
        y = y0 + (1.0 - math.cos(a)) * ry
        # Outward labial normal (pointing toward lips/cheeks!)
        dx = math.cos(a) * rx
        dy = math.sin(a) * ry
        inv_l = 1.0 / max(1e-8, math.hypot(dx, dy))
        nx = dy * inv_l
        ny = -dx * inv_l
        return x, y, nx, ny

    # ------------------------------------------------------------------
    # 1. SMOOTH SCULPTED CONTINUOUS UPPER & LOWER DENTAL ARCHES
    # ------------------------------------------------------------------
    n_u = 84
    ang_span = math.radians(82.0)
    for upper in (True, False):
        jw = 0.0 if upper else 1.0
        inset = 0.0 if upper else 0.0026 * scale_k
        rx = arch_rx - inset
        ry = arch_ry - inset
        y0 = y_arch0 + inset
        tooth_h = (0.0092 if upper else 0.0080) * scale_k
        tooth_d = (0.0046 if upper else 0.0042) * scale_k
        # Upper teeth extend downward from gumline to z_occ; lower teeth sit slightly below z_occ (natural overbite!)
        z_gum_base = z_occ + (tooth_h * 0.96 if upper else -(tooth_h * 1.05 + 0.0014 * scale_k))
        sgn = -1.0 if upper else 1.0  # direction from gum toward biting edge!

        # Closed cross-section profile around tooth: (depth_from_labial, frac_to_edge, v_uv_shade)
        # Starts embedded inside gums (frac=-0.22), curves out over labial enamel, rounds biting edge, returns inside lingual gum!
        prof = [
            (0.10, -0.22, 0.95),  # buried front root
            (0.02,  0.00, 0.78),  # front gumline neck
            (-0.10, 0.35, 0.38),  # convex labial enamel middle
            (-0.04, 0.75, 0.14),  # near biting edge
            (0.18,  0.98, 0.06),  # rounded labial edge
            (0.45,  1.00, 0.10),  # biting tip
            (0.75,  0.94, 0.25),  # lingual bevel
            (1.00,  0.55, 0.55),  # back lingual face
            (0.95,  0.00, 0.85),  # back gumline neck
            (0.85, -0.22, 0.95),  # buried back root
        ]
        n_p = len(prof)
        rings = []
        for iu in range(n_u + 1):
            s = -1.0 + 2.0 * (iu / n_u)  # -1..+1
            a = s * ang_span
            s_abs = abs(s)
            groove, l_mult, scallop = tooth_shape(s_abs, upper=upper)
            x, y, nx, ny = arch_xy(a, rx, ry, y0)
            depth_t = (1.0 - math.cos(a))  # 0 at front incisors, ~0.86 at back molars
            ring = []
            for d_frac, h_frac, v_sh in prof:
                # Apply smooth interdental indentation ONLY on exposed enamel (h_frac > -0.05)
                gr_mod = groove * max(0.0, min(1.0, (h_frac + 0.05) / 0.35))
                # Pull labial surface gently inward at interdental grooves & round biting edge between teeth
                d_eff = d_frac * tooth_d + (0.00085 * scale_k * gr_mod if d_frac < 0.5 else 0.0)
                h_eff = h_frac * tooth_h * l_mult * (1.0 - 0.07 * gr_mod * max(0.0, h_frac))
                # Labial crown tilts very slightly outward toward gums, curving smoothly!
                z_p = z_gum_base + sgn * (h_eff - scallop * max(0.0, 1.0 - max(0.0, h_frac)))
                px = x - nx * d_eff
                py = y - ny * d_eff
                ring.append((add_vert((px, py, z_p), jw), v_sh, depth_t, gr_mod))
            rings.append(ring)

        for iu in range(n_u):
            r0, r1 = rings[iu], rings[iu + 1]
            for ip in range(n_p):
                ip2 = (ip + 1) % n_p
                v00, s00, d00, g00 = r0[ip]
                v01, s01, d01, g01 = r0[ip2]
                v11, s11, d11, g11 = r1[ip2]
                v10, s10, d10, g10 = r1[ip]
                vs = [v00, v10, v11, v01] if upper else [v00, v01, v11, v10]
                f = bm.faces.new(vs)
                f.smooth = True
                uv_data = [(s00, d00, g00), (s10, d10, g10), (s11, d11, g11), (s01, d01, g01)]
                if not upper:
                    uv_data = [uv_data[0], uv_data[3], uv_data[2], uv_data[1]]
                for lp, (vs_i, dd_i, gg_i) in zip(f.loops, uv_data):
                    # U in [0.02..0.28] = enamel (higher U = slightly darker interdental crease!), V = gum/depth shade
                    u_e = 0.06 + 0.16 * gg_i
                    v_e = float(np.clip(0.10 + 0.45 * vs_i + 0.40 * dd_i, 0.04, 0.96))
                    lp[uv].uv = (u_e, v_e)

        # Cap molar back ends cleanly
        for end_r, rev in ((rings[0], not upper), (rings[-1], upper)):
            vs = [t[0] for t in end_r]
            if rev:
                vs = vs[::-1]
            f = bm.faces.new(vs)
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (0.16, 0.85)

    # ------------------------------------------------------------------
    # 2. SEAMLESS UPPER GUMS + LABIAL SULCUS + FULL CURVED PALATE ROOF (100% Head)
    #    & LOWER GUMS + SUBLINGUAL MOUTH FLOOR (100% Jaw)
    # ------------------------------------------------------------------
    n_gu = 36
    gum_span = math.radians(86.0)
    back_ring_u = []
    back_ring_l = []

    for upper in (True, False):
        jw = 0.0 if upper else 1.0
        inset = 0.0 if upper else 0.0026 * scale_k
        rx = arch_rx - inset
        ry = arch_ry - inset
        y0 = y_arch0 + inset
        tooth_h = (0.0092 if upper else 0.0080) * scale_k
        tooth_d = (0.0046 if upper else 0.0042) * scale_k
        z_neck = z_occ + (tooth_h * 0.94 if upper else -(tooth_h * 1.03 + 0.0014 * scale_k))
        up_s = 1.0 if upper else -1.0  # +1 goes UP into upper gum/palate; -1 goes DOWN into lower gum/floor!

        # Continuous profile from outer labial sulcus (tucked right into inner lip wall FS 47/48!)
        # down to labial gum collar -> under tooth root -> lingual gum collar -> up/down into palate/floor!
        # (offset_inward_along_-n, offset_along_up_s, u_zone, v_dark)
        g_prof = [
            (-0.0085 * scale_k,  0.0220 * scale_k, 0.88, 0.78),  # 0: outer sulcus tucking into inner lip/cheek!
            (-0.0032 * scale_k,  0.0115 * scale_k, 0.42, 0.45),  # 1: upper/lower vestibular gum slope
            (-0.0014 * scale_k,  0.0030 * scale_k, 0.40, 0.22),  # 2: visible labial gum margin hugging teeth!
            ( 0.0005 * scale_k, -0.0008 * scale_k, 0.40, 0.18),  # 3: tight gingival collar around tooth front
            ( tooth_d * 0.50,   -0.0004 * scale_k, 0.42, 0.25),  # 4: under teeth (embedded inside roots!)
            ( tooth_d + 0.0006, -0.0006 * scale_k, 0.42, 0.30),  # 5: tight lingual gum collar
            ( tooth_d + 0.0030,  0.0050 * scale_k, 0.44, 0.48),  # 6: lingual gum ridge
            ( tooth_d + 0.0085,  0.0130 * scale_k, 0.86, 0.68),  # 7: palate/floor slope
        ]
        n_gp = len(g_prof)
        g_rings = []
        for iu in range(n_gu + 1):
            s = -1.0 + 2.0 * (iu / n_gu)
            a = s * gum_span
            x, y, nx, ny = arch_xy(a, rx, ry, y0)
            depth_t = (1.0 - math.cos(a))
            # Slightly narrower outer flare right at front incisors so gums never poke outside closed lips!
            front_keep = 0.55 + 0.45 * smoothstep(abs(s), 0.15, 0.75)
            ring = []
            for d_in, h_up, u_z, v_d in g_prof:
                d_eff = d_in * (front_keep if d_in < 0 else 1.0)
                px = x - nx * d_eff
                py = y - ny * d_eff
                pz = z_neck + up_s * h_up
                ring.append((add_vert((px, py, pz), jw), u_z, float(np.clip(v_d + 0.35 * depth_t, 0.05, 0.96))))
            g_rings.append(ring)

        for iu in range(n_gu):
            r0, r1 = g_rings[iu], g_rings[iu + 1]
            for ip in range(n_gp - 1):
                v00, u00, d00 = r0[ip]
                v01, u01, d01 = r0[ip + 1]
                v11, u11, d11 = r1[ip + 1]
                v10, u10, d10 = r1[ip]
                vs = [v00, v01, v11, v10] if upper else [v00, v10, v11, v01]
                f = bm.faces.new(vs)
                f.smooth = True
                uvs = [(u00, d00), (u01, d01), (u11, d11), (u10, d10)]
                if not upper:
                    uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]
                for lp, uv_pt in zip(f.loops, uvs):
                    lp[uv].uv = uv_pt

        # Close the central palate dome (upper) or sublingual floor (lower) smoothly across inner edge (ip = n_gp - 1)!
        y_pal_c = y0 + ry * 0.72
        z_pal_c = z_neck + up_s * (0.020 * scale_k if upper else 0.015 * scale_k)
        v_center = add_vert((0.0, y_pal_c, z_pal_c), jw)
        for iu in range(n_gu):
            va = g_rings[iu][-1][0]
            vb = g_rings[iu + 1][-1][0]
            vs = [va, v_center, vb] if upper else [va, vb, v_center]
            f = bm.faces.new(vs)
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (0.90, 0.88)

        # Save rear-end outer vertices (iu=0 right side, iu=n_gu left side) to stitch rear cheek-curtain!
        if upper:
            back_ring_u = (g_rings[0], g_rings[-1])
        else:
            back_ring_l = (g_rings[0], g_rings[-1])

    # ------------------------------------------------------------------
    # 3. CONNECTED REAR ORAL MUCOSA CURTAIN (bridges upper Head <-> lower Jaw behind molars!)
    # ------------------------------------------------------------------
    y_back_wall = y_arch0 + arch_ry * 1.10
    z_top_wall = z_occ + 0.028 * scale_k
    z_bot_wall = z_occ - 0.028 * scale_k
    w_back = arch_rx * 1.12
    n_cu, n_cv = 16, 8
    cgrid = []
    for iv in range(n_cv):
        fv = iv / (n_cv - 1)  # 0=top (Head), 1=bottom (Jaw)
        jw_row = float(smoothstep(fv, 0.15, 0.85))
        z = z_top_wall * (1.0 - fv) + z_bot_wall * fv
        row = []
        for iu in range(n_cu):
            fu = iu / (n_cu - 1)  # 0=right cheek behind molar -> 0.5=back throat -> 1=left cheek behind molar
            ang_c = -math.radians(82.0) + fu * math.radians(164.0)
            # Sweeps backward around rear cheeks and across soft palate/fauces!
            x = math.sin(ang_c) * w_back
            y = y_arch0 + arch_ry * 0.72 + math.cos(ang_c) * (arch_ry * 0.45)
            row.append(add_vert((x, y, z), jw_row))
        cgrid.append((row, fv))
    for iv in range(n_cv - 1):
        r0, _ = cgrid[iv]
        r1, _ = cgrid[iv + 1]
        for iu in range(n_cu - 1):
            f = bm.faces.new([r0[iu], r0[iu + 1], r1[iu + 1], r1[iu]])
            f.smooth = True
            for lp in f.loops:
                lp[uv].uv = (0.92, 0.94)

    # ------------------------------------------------------------------
    # 4. CONTOURED TONGUE resting naturally on the sublingual floor (100% Jaw + tongueUp/tongueOut!)
    # ------------------------------------------------------------------
    n_l = 14
    n_r = 14
    t_len = arch_ry * 1.02
    t_w = arch_rx * 0.66
    t_h = 0.0072 * scale_k
    y_tip = y_arch0 + 0.0095 * scale_k
    z_tongue = z_occ - 0.0092 * scale_k
    t_rings = []
    for il in range(n_l):
        u = il / (n_l - 1)  # 0=front tip, 1=back root
        y = y_tip + u * t_len
        w_u = t_w * (0.24 + 0.76 * math.sin(min(1.0, u * 1.15) * math.pi * 0.65))
        h_u = t_h * (0.42 + 0.58 * smoothstep(u, 0.0, 0.35))
        z_curve = z_tongue + 0.0035 * scale_k * math.sin(u * math.pi) - 0.005 * scale_k * (u ** 2)
        ring = []
        for ir in range(n_r):
            th = 2.0 * math.pi * ir / n_r
            x = math.cos(th) * w_u
            z = z_curve + math.sin(th) * h_u
            if math.sin(th) > 0:
                z -= 0.0014 * scale_k * math.exp(-((x / (w_u * 0.34 + 1e-6)) ** 2)) * smoothstep(u, 0.05, 0.4)
            v = add_vert((x, y, z), 1.0)
            tongue_verts.append(v)
            ring.append(v)
        t_rings.append((ring, u))
    for il in range(n_l - 1):
        r0, u0 = t_rings[il]
        r1, u1 = t_rings[il + 1]
        for ir in range(n_r):
            ir2 = (ir + 1) % n_r
            f = bm.faces.new([r0[ir], r0[ir2], r1[ir2], r1[ir]])
            f.smooth = True
            for lp, uu_l in zip(f.loops, [u0, u0, u1, u1]):
                lp[uv].uv = (0.68, float(np.clip(0.10 + 0.80 * uu_l, 0.05, 0.96)))
    f_t0 = bm.faces.new(t_rings[0][0][::-1]); f_t0.smooth = True
    f_t1 = bm.faces.new(t_rings[-1][0]); f_t1.smooth = True
    for f in (f_t0, f_t1):
        for lp in f.loops:
            lp[uv].uv = (0.68, 0.25 if f is f_t0 else 0.92)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    tongue_idx = [v.index for v in tongue_verts]

    me = bpy.data.meshes.new(f"{char_id}_mouth_mesh")
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new(f"{char_id}_mouth", me)
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)

    # Procedural mouth PBR textures (Color + packed ORM with AO & wet roughness!)
    # U zones: [0.00..0.30]=enamel, [0.30..0.55]=gums, [0.55..0.80]=tongue, [0.80..1.00]=oral mucosa/throat
    tsize = 512
    yy, xx = np.mgrid[0:tsize, 0:tsize].astype(np.float32) / tsize
    depth_shade = 1.0 - 0.72 * smoothstep(yy, 0.14, 0.94)
    mcol = np.zeros((tsize, tsize, 4), dtype=np.float32)
    morm = np.zeros((tsize, tsize, 4), dtype=np.float32)

    # Warm natural ivory tooth enamel (slightly darker interdental crevices as U increases in [0.06..0.24]!)
    t_crevice = smoothstep(xx, 0.08, 0.24)
    teeth_c = np.array([0.93, 0.90, 0.83], dtype=np.float32)
    teeth_crev = np.array([0.76, 0.67, 0.58], dtype=np.float32)
    # Healthy natural coral-pink gums (NOT neon magenta!)
    gum_c = np.array([0.64, 0.27, 0.26], dtype=np.float32)
    tongue_c = np.array([0.68, 0.28, 0.30], dtype=np.float32)
    mucosa_c = np.array([0.36, 0.12, 0.13], dtype=np.float32)

    is_teeth = xx < 0.30
    is_gum = (xx >= 0.30) & (xx < 0.55)
    is_tongue = (xx >= 0.55) & (xx < 0.80)
    is_mucosa = xx >= 0.80

    for c in range(3):
        t_val = (teeth_c[c] * (1.0 - 0.55 * t_crevice) + teeth_crev[c] * (0.55 * t_crevice)) * (1.0 - 0.45 * smoothstep(yy, 0.30, 0.96))
        g_val = gum_c[c] * depth_shade
        tg_val = tongue_c[c] * depth_shade
        mc_val = mucosa_c[c] * (1.0 - 0.82 * smoothstep(yy, 0.20, 0.95))
        v = np.where(is_teeth, t_val, np.where(is_gum, g_val, np.where(is_tongue, tg_val, mc_val)))
        mcol[:, :, c] = np.clip(v, 0.0, 1.0)
    mcol[:, :, 3] = 1.0

    # ORM: R=AO, G=Roughness (glossy 0.22 enamel, moist 0.34 gums, moist 0.40 tongue, matte dark 0.72 deep mucosa!)
    morm[:, :, 0] = np.clip(np.where(is_teeth, 1.0 - 0.25 * t_crevice, 0.92 * depth_shade + 0.08), 0.12, 1.0)
    morm[:, :, 1] = np.where(is_teeth, 0.22 + 0.10 * t_crevice, np.where(is_gum, 0.34, np.where(is_tongue, 0.40, 0.70)))
    morm[:, :, 2] = 0.0
    morm[:, :, 3] = 1.0

    mimg = save_rgba_image(f"{char_id}_mouth_color", mcol, os.path.join(tex_dir, f"{char_id}_mouth_color.png"), "sRGB")
    morm_img = save_rgba_image(f"{char_id}_mouth_orm", morm, os.path.join(tex_dir, f"{char_id}_mouth_orm.png"), "Non-Color")
    mmat = make_pbr_material(
        f"{char_id}_mouth_mat", (0.85, 0.70, 0.65),
        roughness=0.30, metallic=0.0, color_img=mimg, orm_img=morm_img, specular_ior=0.42
    )
    obj.data.materials.append(mmat)

    vg_h = obj.vertex_groups.new(name="Head")
    vg_j = obj.vertex_groups.new(name="Jaw")
    for vi, jw in enumerate(v_jaw_w):
        hw = 1.0 - jw
        if hw > 1e-4:
            vg_h.add([vi], hw, "REPLACE")
        if jw > 1e-4:
            vg_j.add([vi], jw, "REPLACE")

    # Add tongueUp (for L) and tongueOut (for TH) shape keys right on <char>_mouth!
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_up = obj.shape_key_add(name="tongueUp", from_mix=False)
    sk_out = obj.shape_key_add(name="tongueOut", from_mix=False)
    for vi in tongue_idx:
        p = obj.data.vertices[vi].co
        t_tip = float(smoothstep(p.y, y_tip + t_len * 0.72, y_tip))
        sk_up.data[vi].co = Vector((p.x, p.y - 0.0025 * scale_k * t_tip, p.z + 0.0115 * scale_k * t_tip))
        sk_out.data[vi].co = Vector((p.x, p.y - 0.0125 * scale_k * t_tip, p.z + 0.0020 * scale_k * t_tip))

    return obj
