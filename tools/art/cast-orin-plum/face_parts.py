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
    """Build sculpted upper/lower teeth arches, curved gums, and contoured tongue (<char>_mouth)
    fitted cleanly behind the character's closed lips!
    Upper teeth/gum -> Head; lower teeth/gum & tongue -> Jaw (plus tongueUp & tongueOut morph targets!).
    """
    mc = np.array(lm["mouth_center"], dtype=np.float64)
    mw = float(lm["mouth_half_w"])
    # Arch inset behind lip seam (+Y is into the mouth!)
    y_arch0 = mc[1] + 0.011
    z_occ = mc[2] + 0.001
    arch_rx = min(mw * 0.80, 0.033)
    arch_ry = arch_rx * 1.15

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Texture bands: U in [0..0.33]=teeth, [0.33..0.66]=gums, [0.66..1.0]=tongue; V=0 front (bright), V=1 back (dark)
    groups = {"Head": [], "Jaw": []}
    tongue_verts = []

    def add_rounded_box(w, d, h, r_bev):
        b2 = bmesh.new()
        bmesh.ops.create_cube(b2, size=1.0)
        bmesh.ops.scale(b2, vec=(w, d, h), verts=b2.verts)
        bmesh.ops.bevel(b2, geom=list(b2.edges), offset=min(w, d, h) * r_bev, segments=2, affect="EDGES")
        b2.verts.index_update()
        V = np.array([v.co[:] for v in b2.verts], dtype=np.float64)
        F = [[v.index for v in f.verts] for f in b2.faces]
        b2.free()
        return V, F

    def commit_part(V, F, bone, u_band, y_front_ref, y_back_ref):
        vs = [bm.verts.new(Vector(p)) for p in V]
        for f_idx in F:
            try:
                f = bm.faces.new([vs[i] for i in f_idx])
                f.smooth = True
                for lp in f.loops:
                    vy = lp.vert.co.y
                    t_depth = float(np.clip((vy - y_front_ref) / max(1e-5, y_back_ref - y_front_ref), 0.0, 1.0))
                    lp[uv].uv = (u_band, 0.1 + 0.8 * t_depth)
            except ValueError:
                pass
        groups[bone].extend(vs)
        return vs

    y_fref = y_arch0
    y_bref = y_arch0 + arch_ry

    # 1. Upper & lower adult teeth arches (10 teeth per arch, smoothly curved along parabolic horseshoe!)
    for upper in (True, False):
        bone = "Head" if upper else "Jaw"
        inset = 0.0 if upper else 0.0025
        n_half = 5
        ang_span = math.radians(68.0)
        for ti in range(-n_half, n_half):
            a = ((ti + 0.5) / n_half) * ang_span
            # Position along elliptical arch
            rx = arch_rx - inset
            ry = arch_ry - inset
            x = math.sin(a) * rx
            y = y_arch0 + inset + (1.0 - math.cos(a)) * ry
            # Tooth size: wider central incisors, slightly narrower canines/premolars
            tw = (0.0074 if abs(ti + 0.5) < 1.0 else (0.0064 if abs(ti + 0.5) < 2.0 else 0.0068)) * (arch_rx / 0.030)
            th = (0.0095 if upper else 0.0085) * (arch_rx / 0.030)
            td = 0.0055 * (arch_rx / 0.030)
            V, F = add_rounded_box(tw * 0.94, td, th, 0.25)
            # Rotate around Z to tangent of arch
            ca, sa = math.cos(-a), math.sin(-a)
            Vr = V.copy()
            Vr[:, 0] = V[:, 0] * ca - V[:, 1] * sa + x
            Vr[:, 1] = V[:, 0] * sa + V[:, 1] * ca + y + td * 0.5
            Vr[:, 2] = V[:, 2] + (z_occ + th * 0.48 if upper else z_occ - th * 0.52 - 0.0012)
            commit_part(Vr, F, bone, 0.16, y_fref, y_bref)

    # 2. Curved Upper & Lower Gum Ridges
    for upper in (True, False):
        bone = "Head" if upper else "Jaw"
        inset = 0.0 if upper else 0.0025
        rx = arch_rx - inset + 0.001
        ry = arch_ry - inset
        n_seg = 18
        ang_span = math.radians(78.0)
        z_g = z_occ + (0.0085 if upper else -0.0090) * (arch_rx / 0.030)
        prof_g = [
            (-0.001, 0.0), (0.002, 0.007), (0.008, 0.009), (0.011, 0.002), (0.008, -0.003), (0.001, -0.002)
        ]
        if not upper:
            prof_g = [(d, -h) for d, h in prof_g]
        V = []
        F = []
        k_p = len(prof_g)
        for i in range(n_seg + 1):
            a = -ang_span + (2.0 * ang_span * i / n_seg)
            x = math.sin(a) * rx
            y = y_arch0 + inset + (1.0 - math.cos(a)) * ry
            # Inward normal along arch
            nx, ny = -math.sin(a), math.cos(a)
            for d_in, h_off in prof_g:
                V.append([x + nx * d_in, y + ny * d_in, z_g + h_off])
        for i in range(n_seg):
            for j in range(k_p):
                j2 = (j + 1) % k_p
                a0 = i * k_p + j; b0 = i * k_p + j2; c0 = (i + 1) * k_p + j2; d0 = (i + 1) * k_p + j
                F.append([a0, b0, c0, d0] if upper else [a0, d0, c0, b0])
        commit_part(np.array(V), F, bone, 0.50, y_fref, y_bref)

    # 3. Contoured Tongue sitting cleanly inside lower arch (skinned to Jaw + tongueUp / tongueOut morphs!)
    n_l = 12
    n_r = 12
    t_len = arch_ry * 1.15
    t_w = arch_rx * 0.68
    t_h = 0.0075 * (arch_rx / 0.030)
    y_tip = y_arch0 + 0.011
    z_tongue = z_occ - 0.0095 * (arch_rx / 0.030)
    V_t = []
    F_t = []
    for il in range(n_l):
        u = il / (n_l - 1)  # 0=tip, 1=back root
        y = y_tip + u * t_len
        w_u = t_w * (0.28 + 0.72 * math.sin(min(1.0, u * 1.15) * math.pi * 0.65))
        h_u = t_h * (0.45 + 0.55 * smoothstep(u, 0.0, 0.35))
        z_curve = z_tongue + 0.003 * math.sin(u * math.pi) - 0.005 * (u ** 2)
        for ir in range(n_r):
            th = 2.0 * math.pi * ir / n_r
            x = math.cos(th) * w_u
            z = z_curve + math.sin(th) * h_u
            # Subtle center dorsal groove on top of tongue
            if math.sin(th) > 0:
                z -= 0.0014 * math.exp(-((x / (w_u * 0.35 + 1e-6)) ** 2)) * smoothstep(u, 0.05, 0.4)
            V_t.append([x, y, z])
    for il in range(n_l - 1):
        for ir in range(n_r):
            ir2 = (ir + 1) % n_r
            F_t.append([il * n_r + ir, il * n_r + ir2, (il + 1) * n_r + ir2, (il + 1) * n_r + ir])
    F_t.append([ir for ir in range(n_r)][::-1])
    F_t.append([(n_l - 1) * n_r + ir for ir in range(n_r)])
    t_vs = commit_part(np.array(V_t), F_t, "Jaw", 0.84, y_fref, y_bref)
    tongue_verts.extend(t_vs)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    head_idx = [v.index for v in groups["Head"]]
    jaw_idx = [v.index for v in groups["Jaw"]]
    tongue_idx = [v.index for v in tongue_verts]

    me = bpy.data.meshes.new(f"{char_id}_mouth_mesh")
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new(f"{char_id}_mouth", me)
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)

    # Procedural mouth texture (warm ivory teeth, soft coral-pink gums, warm rose tongue, darkening into throat!)
    tsize = 256
    yy, xx = np.mgrid[0:tsize, 0:tsize].astype(np.float32) / tsize
    shade = 1.0 - 0.65 * smoothstep(yy, 0.12, 0.92)
    mcol = np.zeros((tsize, tsize, 4), dtype=np.float32)
    teeth_c = np.array([0.92, 0.89, 0.82], dtype=np.float32)
    gum_c = np.array([0.72, 0.34, 0.34], dtype=np.float32)
    tongue_c = np.array([0.74, 0.32, 0.35], dtype=np.float32)
    for c in range(3):
        v = np.where(xx < 0.33, teeth_c[c], np.where(xx < 0.66, gum_c[c], tongue_c[c]))
        mcol[:, :, c] = np.clip(v * shade, 0.0, 1.0)
    mcol[:, :, 3] = 1.0
    mimg = save_rgba_image(f"{char_id}_mouth_color", mcol, os.path.join(tex_dir, f"{char_id}_mouth_color.png"), "sRGB")
    mmat = make_pbr_material(f"{char_id}_mouth_mat", (0.85, 0.70, 0.65), roughness=0.32, metallic=0.0, color_img=mimg)
    obj.data.materials.append(mmat)

    vg_h = obj.vertex_groups.new(name="Head")
    vg_h.add(head_idx, 1.0, "REPLACE")
    vg_j = obj.vertex_groups.new(name="Jaw")
    vg_j.add(jaw_idx, 1.0, "REPLACE")

    # Add tongueUp (for L) and tongueOut (for TH) shape keys right on <char>_mouth!
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_up = obj.shape_key_add(name="tongueUp", from_mix=False)
    sk_out = obj.shape_key_add(name="tongueOut", from_mix=False)
    for vi in tongue_idx:
        p = obj.data.vertices[vi].co
        # Tip fraction: 1 at front tip (y_tip), 0 at back root
        t_tip = float(smoothstep(p.y, y_tip + t_len * 0.75, y_tip))
        sk_up.data[vi].co = Vector((p.x, p.y - 0.003 * t_tip, p.z + 0.011 * t_tip))
        sk_out.data[vi].co = Vector((p.x, p.y - 0.014 * t_tip, p.z + 0.002 * t_tip))

    return obj
