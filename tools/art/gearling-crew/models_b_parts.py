"""Shared mechanical parts and custom materials for Gearling bodies 4 (lamp), 6 (grabber) and 10 (crane).

Imports the studio's shared Gearling kit (crew_kit, crew_mats, crew_parts, crew_finish) from this folder first,
falling back to GEARLING_KIT_DIR or the digger lane's worktree while the lanes run in parallel. Once Fable
brings all lanes together, the kit sits right beside this file and the fallback is never used.
"""
import math
import os
import sys

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
_FALLBACK_KIT = os.environ.get(
    'GEARLING_KIT_DIR',
    os.path.expanduser('~/Code/nerdy-games/.helpers/aetherwild-gearling-digger/tools/art/gearling-crew'),
)
for _p in (HERE, _FALLBACK_KIT):
    if _p and os.path.isdir(_p) and _p not in sys.path:
        sys.path.append(_p)

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import crew_kit as CK  # noqa: E402
import crew_mats as CM  # noqa: E402
import crew_parts as CP  # noqa: E402
from crew_kit import MIRROR_X, R, T  # noqa: E402
import propkit as K  # noqa: E402


# ---------------------------------------------------------------------------------------------- custom materials

def add_custom_mats(crew, with_lamp_glass=False, lamp_radius=0.050):
    """Register Look C surface materials not in crew_mats.NOMINAL onto crew.mats so both preview renders and
    crew_finish.py bake them cleanly into the single shared atlas:
      - 'leather': aged dark warm brown tyre leather (grain, scuffs, crevice grime, matte satin ~0.68)
      - 'rope':    twisted weathered hemp/steel hoist cable (braided grain, ~0.78 roughness)
      - 'lamp_glass' (optional, Body 4): ribbed Fresnel glass searchlight lens with radial warm amber glow
                   wired to BSDF Emission and socks['emit'] (emissive strength 1.8)
    """
    mats = crew.mats

    # 1. Aged dark warm brown leather (wheel tyres)
    if 'leather' not in mats.mats:
        CM.NOMINAL['leather'] = ((0.27, 0.20, 0.13), 0.68, 0.0)
        m, nk, bsdf, out, g = mats._new('leather')
        rgb = CM.lin((0.27, 0.20, 0.13))
        P = mats._pos(nk)
        big = nk.noise(P, 20.0, 2.0, 0.5)
        grain = nk.noise(P, 260.0, 3.0, 0.65)
        e = mats._convex(nk, g)
        grime = nk.mul(nk.inv(g.outputs['AOb']), nk.add(big, 0.4), clamp=True)
        col = nk.mixc(big, CM._rgba(rgb * 0.80), CM._rgba(np.minimum(rgb * 1.18, 1.0)))
        col = nk.mixc(grain, col, CM._rgba(rgb * 0.86))
        # scuffed tan-brown highlights along worn outer edges
        scuff = nk.mul(e, nk.smooth(nk.noise(P, 85.0, 2.0, 0.55), 0.35, 0.72))
        col = nk.mixc(nk.mul(scuff, 0.65), col, CM._rgba(CM.lin((0.40, 0.29, 0.18))))
        col = nk.mixc(nk.mul(grime, 0.65), col, CM._rgba(CM.lin((0.12, 0.085, 0.06))))
        rough = nk.add(nk.math('MULTIPLY_ADD', grain, 0.10, 0.64), nk.mul(grime, 0.14), clamp=True)
        rough = nk.mixf(scuff, rough, 0.56)
        normal = nk.bump(grain, 0.0005, 0.35, nk.bevel(0.0012))
        mats.mats['leather'] = mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.0), normal)

    # 2. Twisted hemp/steel hoist rope (crane winch & cables)
    if 'rope' not in mats.mats:
        CM.NOMINAL['rope'] = ((0.46, 0.40, 0.31), 0.78, 0.06)
        m, nk, bsdf, out, g = mats._new('rope')
        rgb = CM.lin((0.46, 0.40, 0.31))
        P = mats._pos(nk)
        twist = nk.new('ShaderNodeMapping')
        twist.inputs['Rotation'].default_value = (0.4, 0.7, 0.2)
        twist.inputs['Scale'].default_value = (180.0, 40.0, 180.0)
        nk.link(P, twist.inputs['Vector'])
        fib = nk.noise(twist.outputs[0], 1.0, 2.5, 0.6)
        mid = nk.noise(P, 32.0, 2.0, 0.5)
        grime = nk.mul(nk.inv(g.outputs['AOb']), 0.85, clamp=True)
        col = nk.mixc(mid, CM._rgba(rgb * 0.84), CM._rgba(np.minimum(rgb * 1.12, 1.0)))
        col = nk.mixc(fib, col, CM._rgba(rgb * 0.72))
        col = nk.mixc(nk.mul(grime, 0.6), col, CM._rgba(CM.lin((0.16, 0.13, 0.09))))
        rough = nk.add(nk.math('MULTIPLY_ADD', fib, 0.12, 0.72), nk.mul(grime, 0.10), clamp=True)
        normal = nk.bump(fib, 0.0006, 0.45)
        mats.mats['rope'] = mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.06), normal)

    # 3. Ribbed warm-amber glowing Fresnel glass lens (Body 4 lamp carrier only)
    if with_lamp_glass and 'lamp_glass' not in mats.mats:
        CM.NOMINAL['lamp_glass'] = ((0.95, 0.76, 0.36), 0.14, 0.0)
        m, nk, bsdf, out, g = mats._new('lamp_glass')
        # Lens template sits centred at origin in local X-Z plane looking along -Y
        tp = nk.attr_vec('tpos')
        x, y, z = nk.xyz(tp)
        r_sq = nk.add(nk.mul(x, x), nk.mul(z, z))
        r_norm = nk.math('SQRT', nk.math('DIVIDE', r_sq, float(lamp_radius * lamp_radius)), clamp=True)
        # Vertical Fresnel lens fluting along X
        rib_phase = nk.mul(x, 2.0 * math.pi / 0.0052)
        rib = nk.math('MULTIPLY_ADD', nk.math('COSINE', rib_phase), 0.5, 0.5)
        core = nk.inv(nk.smooth(r_norm, 0.0, 0.68))
        mid_glow = nk.inv(nk.smooth(r_norm, 0.15, 0.98))
        # Base colour: warm cream-gold core -> rich honey-amber glass -> darker brass-tinted rim
        col_hot = CM._rgba(CM.lin((1.00, 0.93, 0.68)))
        col_mid = CM._rgba(CM.lin((0.94, 0.72, 0.30)))
        col_rim = CM._rgba(CM.lin((0.68, 0.46, 0.18)))
        col = nk.mixc(mid_glow, col_rim, col_mid)
        col = nk.mixc(core, col, col_hot)
        # Subtle warm dark rib lines for authentic Fresnel glass depth
        col = nk.mixc(nk.mul(nk.inv(rib), 0.18), col, CM._rgba(CM.lin((0.48, 0.30, 0.11))))
        # Emissive colour: hot incandescent bulb core inside warm amber glass
        em_core = CM._rgba(CM.lin((1.00, 0.90, 0.58)))
        em_mid = CM._rgba(CM.lin((0.86, 0.52, 0.16)))
        em_edge = CM._rgba(CM.lin((0.22, 0.10, 0.02)))
        emit = nk.mixc(mid_glow, em_edge, em_mid)
        emit = nk.mixc(core, emit, em_core)
        emit = nk.mixc(nk.mul(nk.inv(rib), 0.22), emit, em_edge)
        rough = nk.mixf(rib, 0.12, 0.20)
        mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.0))
        nk.link(emit, bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 1.8
        mats.socks[m.name]['emit'] = emit
        mats.mats['lamp_glass'] = m


# ---------------------------------------------------------------------------------------------- geometry helpers

def P3(yz, x=0.0):
    return Vector((x, yz[0], yz[1]))


def catmull(pts, steps=4):
    """Centripetal/uniform Catmull-Rom subdivision of a 3D polyline for smooth hoses and forged hooks."""
    P = [np.array(p, dtype=np.float64) for p in pts]
    if len(P) < 3 or steps <= 1:
        return [tuple(p) for p in P]
    ext = [P[0] + (P[0] - P[1])] + P + [P[-1] + (P[-1] - P[-2])]
    out = []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for k in range(steps):
            t = k / steps
            t2, t3 = t * t, t * t * t
            pt = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(tuple(pt))
    out.append(tuple(P[-1]))
    return out


def outline_along(pts, half, cap_segs=8):
    """Closed 2D side-view outline round a polyline with half-widths at each point and round end caps."""
    P = [np.array(p, dtype=np.float64) for p in pts]
    n = len(P)
    left, right = [], []
    for i in range(n):
        if i == 0:
            d = P[1] - P[0]
        elif i == n - 1:
            d = P[-1] - P[-2]
        else:
            d1 = (P[i] - P[i - 1]) / max(np.linalg.norm(P[i] - P[i - 1]), 1e-12)
            d2 = (P[i + 1] - P[i]) / max(np.linalg.norm(P[i + 1] - P[i]), 1e-12)
            d = d1 + d2
        d = d / max(np.linalg.norm(d), 1e-12)
        nrm = np.array([-d[1], d[0]])
        k = 1.0
        if 0 < i < n - 1:
            d1 = (P[i] - P[i - 1]) / max(np.linalg.norm(P[i] - P[i - 1]), 1e-12)
            k = 1.0 / max(0.5, float(np.dot(nrm, np.array([-d1[1], d1[0]]))))
        left.append(P[i] + nrm * half[i] * k)
        right.append(P[i] - nrm * half[i] * k)
    out = list(left)
    d = P[-1] - P[-2]
    a0 = math.atan2(d[1], d[0])
    for j in range(1, cap_segs):
        a = a0 + math.pi / 2 - math.pi * j / cap_segs
        out.append(P[-1] + half[-1] * np.array([math.cos(a), math.sin(a)]))
    out += right[::-1]
    d = P[1] - P[0]
    a0 = math.atan2(d[1], d[0]) + math.pi
    for j in range(1, cap_segs):
        a = a0 + math.pi / 2 - math.pi * j / cap_segs
        out.append(P[0] + half[0] * np.array([math.cos(a), math.sin(a)]))
    return [tuple(p) for p in out]


def pin_x(crew, name, at_yz, r, half_x, mat='steel', segs=14, x=0.0):
    """A pin or boss along X at (x, y, z)."""
    ob = CK.disc(name, r, -half_x, half_x, segs=crew.seg(segs, 8), mat=crew.mat(mat), edge=min(r * 0.25, 0.0012))
    return CK.xform(ob, T(x, at_yz[0], at_yz[1]) @ R('Y', 90.0))


def strut(name, p0, p1, r, mat, segs=10):
    """A solid cylindrical strut from p0 to p1 with flat/chamfered caps."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).length
    if d < 1e-6:
        raise ValueError('zero-length strut %r' % name)
    ob = CK.disc(name, r, 0.0, d, segs=segs, mat=mat, edge=min(r * 0.2, 0.0008))
    return CK.xform(ob, CK.along(p0, p1))


def box_strut(name, p0, p1, w, h, mat, bevel_r=0.0008):
    """A rectangular bar from p0 to p1, width w along local X and thickness h along local Y."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).length
    if d < 1e-6:
        raise ValueError('zero-length box_strut %r' % name)
    ob = CK.rbox(name, (-w / 2, -h / 2, 0.0), (w / 2, h / 2, d), r=bevel_r, segs=1, mat=mat)
    return CK.xform(ob, CK.along(p0, p1))


def coil_spring(name, p0, p1, radius, wire_r, turns, mat, per_turn=14, wire_segs=6):
    """A helical coil spring between p0 and p1 with end seats."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).length
    pts = CK.helix_pts(radius, 0.0, d, turns, per_turn=per_turn)
    ob = CK.sweep(name, pts, wire_r, segs=wire_segs, mat=mat, caps=True)
    return CK.xform(ob, CK.along(p0, p1))


def make_wheel(crew, name, radius, width, spokes=5, studded=False, tyre_thick=0.009, hub_r=0.015,
               rim_thick=0.006):
    """A spoked aged-brass wheel with a worn dark brown leather tyre (Look C style).
    Built centred at origin with axle along X (rolling forward when turning about +X).
    """
    seg = crew.seg
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    leather = crew.mat('leather')
    ns = seg(36, 18)
    hw = width * 0.5
    r_rim_out = radius - tyre_thick
    r_rim_in = r_rim_out - rim_thick
    parts = []

    # Curved profile dark worn leather tyre
    te = min(tyre_thick * 0.35, 0.0032)
    tyre_prof = [
        (r_rim_out - 0.001, -hw),
        (radius - te, -hw),
        (radius, -hw + te),
        (radius, hw - te),
        (radius - te, hw),
        (r_rim_out - 0.001, hw),
    ]
    tyre = CK.lathe(name + '-tyre', tyre_prof, segs=ns, mat=leather, close=True)
    parts.append(CK.xform(tyre, R('Y', 90.0)))

    # Optional riveted brass tread studs round the leather tyre (e.g., Lamp Carrier rear wheels)
    if studded:
        n_stud = 16 if not crew.lite else 10
        for i in range(n_stud):
            a = 2.0 * math.pi * i / n_stud
            for sx in (-hw * 0.55, hw * 0.55):
                st = CK.rbox('stud', (-0.0038, -0.0032, -0.0015), (0.0038, 0.0032, 0.0022),
                             r=0.0007, segs=1, mat=brass)
                cy, cz = radius * math.cos(a), radius * math.sin(a)
                # orient +Z radially outward along (0, cos a, sin a)
                M = T(sx, cy, cz) @ R('X', math.degrees(a) - 90.0)
                parts.append(CK.xform(st, M))
        # Leather tread cross-blocks between studs
        if not crew.lite:
            for i in range(n_stud):
                a = 2.0 * math.pi * (i + 0.5) / n_stud
                lug = CK.rbox('lug', (-hw * 0.90, -0.0035, -0.0010), (hw * 0.90, 0.0035, 0.0016),
                              r=0.0008, segs=1, mat=leather)
                cy, cz = radius * math.cos(a), radius * math.sin(a)
                parts.append(CK.xform(lug, T(0.0, cy, cz) @ R('X', math.degrees(a) - 90.0)))

    # Stepped brass rim with raised side lips hugging the leather tyre
    rhw = hw * 0.92
    rim_prof = [
        (r_rim_in, -rhw * 0.85),
        (r_rim_out - 0.0015, -rhw * 0.85),
        (r_rim_out + 0.0012, -rhw * 0.96),
        (r_rim_out + 0.0012, -rhw - 0.0008),
        (r_rim_out - 0.003, -rhw - 0.0008),
        (r_rim_in, -rhw * 0.92),
        (r_rim_in, rhw * 0.92),
        (r_rim_out - 0.003, rhw + 0.0008),
        (r_rim_out + 0.0012, rhw + 0.0008),
        (r_rim_out + 0.0012, rhw * 0.96),
        (r_rim_out - 0.0015, rhw * 0.85),
        (r_rim_in, rhw * 0.85),
    ]
    # Simpler clean closed rim cross-section (guaranteed outward normals)
    rim_c = [
        (r_rim_in, -rhw * 0.78),
        (r_rim_out, -rhw * 0.96),
        (r_rim_out, rhw * 0.96),
        (r_rim_in, rhw * 0.78),
    ]
    parts.append(CK.xform(CK.lathe(name + '-rim', rim_c, segs=ns, mat=brass, close=True), R('Y', 90.0)))
    # Side brass retaining rings on the rim edge
    for sgn in (-1.0, 1.0):
        lip = CK.ring('lip', r_rim_in + 0.001, r_rim_out + 0.0008,
                      sgn * rhw * 0.78 - 0.0012, sgn * rhw * 0.78 + 0.0012,
                      segs=ns, mat=brass, edge=0.0005)
        parts.append(CK.xform(lip, R('Y', 90.0)))

    # Tapered brass spokes
    sp_t = min(hw * 0.62, 0.0065)
    sp_w0 = min(hub_r * 0.44, 0.0068)
    sp_w1 = sp_w0 * 0.72
    for i in range(spokes):
        a = 2.0 * math.pi * i / spokes
        # trapezoid bar along local +Y (radial), length from hub_r*0.7 to r_rim_in+0.002
        r0, r1 = hub_r * 0.65, r_rim_in + 0.002
        outline = [(-sp_w0, r0), (sp_w0, r0), (sp_w1, r1), (-sp_w1, r1)]
        sp = CK.extrude('spoke', outline, -sp_t * 0.5, sp_t * 0.5, mat=brass, axis='X')
        CK.bevel(sp, 0.0012, segments=1, angle=35.0)
        parts.append(CK.xform(sp, R('X', math.degrees(a))))

    # Central stepped brass hub + steel axle nut & rivets
    hub_hw = hw * 0.85
    hub_prof = [
        (0.0, -hub_hw - 0.003),
        (hub_r * 0.55, -hub_hw - 0.003),
        (hub_r * 0.65, -hub_hw - 0.001),
        (hub_r * 0.92, -hub_hw - 0.001),
        (hub_r, -hub_hw + 0.002),
        (hub_r, hub_hw - 0.002),
        (hub_r * 0.92, hub_hw + 0.001),
        (hub_r * 0.65, hub_hw + 0.001),
        (hub_r * 0.55, hub_hw + 0.003),
        (0.0, hub_hw + 0.003),
    ]
    parts.append(CK.xform(CK.lathe(name + '-hub', hub_prof, segs=seg(24, 12), mat=brass), R('Y', 90.0)))
    # Hex steel axle nut on both ends
    nut = CK.disc(name + '-nut', hub_r * 0.38, -(hub_hw + 0.0065), hub_hw + 0.0065, segs=6, mat=steel, edge=0.0008)
    parts.append(CK.xform(nut, R('Y', 90.0)))
    if not crew.lite:
        for i in range(6):
            a = 2.0 * math.pi * i / 6
            for sgn in (-1.0, 1.0):
                b = CK.dome('hb', 0.0017, 0.0011, segs=6, rings=1, mat=steel)
                M = T(sgn * (hub_hw + 0.0008), hub_r * 0.72 * math.cos(a), hub_r * 0.72 * math.sin(a)) @ R('Y', sgn * 90.0)
                parts.append(CK.xform(b, M))

    return CK.join(parts, name)


def make_spur_gear(crew, name, teeth, r_root, r_tip, thickness, mat='brass', hub_r=None, spokes=0):
    """A brass or steel spur gear centred at origin with axle along X."""
    seg = crew.seg
    m_gear = crew.mat(mat)
    steel = crew.mat('steel')
    t_cnt = max(8, int(round(teeth * (0.65 if crew.lite else 1.0))))
    ht = thickness * 0.5
    g = CK.xform(CK.extrude(name + '-g', CK.gear_outline(t_cnt, r_root, r_tip, 0.48, 0.30), -ht, ht, mat=m_gear),
                 R('Y', 90.0))
    parts = [g]
    hr = hub_r if hub_r is not None else min(r_root * 0.45, 0.011)
    parts.append(CK.xform(CK.disc(name + '-hub', hr, -ht - 0.0025, ht + 0.0025,
                                  segs=seg(16, 8), mat=steel, edge=0.0008), R('Y', 90.0)))
    if spokes > 0 and not crew.lite and r_root > hr + 0.006:
        for k in range(spokes):
            a = 2.0 * math.pi * k / spokes
            rc = (hr + r_root) * 0.5
            h = CK.disc('hole', min((r_root - hr) * 0.32, 0.0045), -ht - 0.0004, ht + 0.0004,
                        segs=seg(10, 6), mat=crew.mat('dark'))
            parts.append(CK.xform(h, T(0.0, rc * math.cos(a), rc * math.sin(a)) @ R('Y', 90.0)))
    return CK.join(parts, name)


def make_spring_drum(crew, name, center_xyz, radius=0.030, half_x=0.028):
    """A clockwork brass mainspring drum (barrel with flanges, ribs, winding arbor) along X."""
    seg = crew.seg
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    gun = crew.mat('gunmetal')
    cx, cy, cz = center_xyz
    ns = seg(28, 14)
    # Main barrel with stepped brass end rims
    prof = [
        (0.0, -half_x),
        (radius + 0.003, -half_x),
        (radius + 0.003, -half_x + 0.004),
        (radius, -half_x + 0.004),
        (radius, half_x - 0.004),
        (radius + 0.003, half_x - 0.004),
        (radius + 0.003, half_x),
        (0.0, half_x),
    ]
    drum = CK.xform(CK.lathe(name + '-b', prof, segs=ns, mat=brass), T(cx, cy, cz) @ R('Y', 90.0))
    # Ribbed dark steel band round the middle
    band = CK.xform(CK.ring(name + '-band', radius - 0.001, radius + 0.0015, -half_x * 0.45, half_x * 0.45,
                            segs=ns, mat=gun, edge=0.0005), T(cx, cy, cz) @ R('Y', 90.0))
    shaft = CK.xform(CK.disc(name + '-shaft', 0.006, -half_x - 0.008, half_x + 0.008,
                             segs=seg(14, 8), mat=steel, edge=0.001), T(cx, cy, cz) @ R('Y', 90.0))
    parts = [drum, band, shaft]
    if not crew.lite:
        for i in range(8):
            a = 2.0 * math.pi * i / 8
            for sx in (-half_x - 0.0003, half_x + 0.0003):
                rv = CK.dome('dr', 0.0018, 0.0010, segs=6, rings=1, mat=steel)
                parts.append(CK.xform(rv, T(cx + sx, cy + radius * 0.78 * math.cos(a),
                                            cz + radius * 0.78 * math.sin(a)) @ R('Y', 90.0 if sx > 0 else -90.0)))
    return CK.join(parts, name)


def make_chain_loop(crew, name, x, p0_yz, r0, p1_yz, r1, width=0.0065):
    """A roller chain loop in the Y-Z plane at x, wrapping two sprockets (p0_yz, r0) and (p1_yz, r1)."""
    gun = crew.mat('gunmetal')
    brass = crew.mat('brass')
    y0, z0 = p0_yz
    y1, z1 = p1_yz
    dy, dz = y1 - y0, z1 - z0
    dist = math.hypot(dy, dz)
    if dist <= abs(r0 - r1) + 1e-4:
        raise ValueError('chain sprockets overlap')
    base_ang = math.atan2(dz, dy)
    alpha = math.acos(max(-1.0, min(1.0, (r0 - r1) / dist)))
    # Build smooth closed loop path in (y, z)
    pts = []
    n_arc = crew.seg(10, 6)
    # Arc around p0 from (base_ang + alpha) to (base_ang + 2*pi - alpha)
    a_start0 = base_ang + alpha
    a_end0 = base_ang + 2.0 * math.pi - alpha
    for i in range(n_arc + 1):
        a = a_start0 + (a_end0 - a_start0) * i / n_arc
        pts.append((y0 + r0 * math.cos(a), z0 + r0 * math.sin(a)))
    # Arc around p1 from (base_ang - alpha) to (base_ang + alpha)
    a_start1 = base_ang - alpha
    a_end1 = base_ang + alpha
    for i in range(n_arc + 1):
        a = a_start1 + (a_end1 - a_start1) * i / n_arc
        pts.append((y1 + r1 * math.cos(a), z1 + r1 * math.sin(a)))

    # Two thin side link bands + dark roller core swept along closed loop
    pts3 = [(x, p[0], p[1]) for p in pts]
    core = CK.sweep(name + '-core', pts3, 0.0024, segs=6, mat=gun, closed=True)
    parts = [core]
    for sgn in (-1.0, 1.0):
        band_pts = [(x + sgn * width * 0.45, p[0], p[1]) for p in pts]
        parts.append(CK.sweep(name + '-side', band_pts, 0.0014, segs=4, mat=brass, closed=True))

    # Add distinct chain roller pins along the loop on full copy
    if not crew.lite:
        # compute perimeter
        segs_len = [math.hypot(pts[(i + 1) % len(pts)][0] - pts[i][0], pts[(i + 1) % len(pts)][1] - pts[i][1])
                    for i in range(len(pts))]
        perim = sum(segs_len)
        pitch = 0.0085
        n_links = max(8, int(round(perim / pitch)))
        acc = 0.0
        idx = 0
        for k in range(n_links):
            target = k * perim / n_links
            while idx < len(pts) - 1 and acc + segs_len[idx] < target:
                acc += segs_len[idx]
                idx += 1
            u = (target - acc) / max(segs_len[idx], 1e-9)
            pa, pb = pts[idx], pts[(idx + 1) % len(pts)]
            py, pz = pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u
            pin = CK.disc('cp', 0.0017, -width * 0.62, width * 0.62, segs=6, mat=gun)
            parts.append(CK.xform(pin, T(x, py, pz) @ R('Y', 90.0)))
    return CK.join(parts, name)


def make_skirt(crew, cowl_c, cowl_h, r_side, z0, z1, name='skirt', taper_front=0.0):
    """Riveted brass skirt band hugging the lower rim of the painted cowl (ao_group='trim').
    Tucks neatly inside the 20 cm block when folded (block weight = 1).
    """
    seg = crew.seg
    brass = crew.mat('brass')
    hx, hy = cowl_h[0], cowl_h[1]
    rc = r_side
    cx0, cy0 = cowl_c[0], cowl_c[1]
    path = []
    nseg = seg(14, 6)
    for cx, cy, a0 in ((hx - rc, hy - rc, 0), (-(hx - rc), hy - rc, 90),
                       (-(hx - rc), -(hy - rc), 180), (hx - rc, -(hy - rc), 270)):
        for k in range(nseg + 1):
            a = math.radians(a0 + 90.0 * k / nseg)
            lx = cx + rc * math.cos(a)
            ly = cy + rc * math.sin(a)
            # optional slight front taper (e.g. lamp carrier teardrop cowl)
            if taper_front > 0.0:
                tf = max(0.0, -ly / hy)
                lx *= (1.0 - taper_front * tf * tf)
            px, py = cx0 + lx, cy0 + ly
            path.append((px, py))
    # Compute smooth outward normals along closed path
    m = len(path)
    nrms = []
    for i in range(m):
        p_prev = path[(i - 1) % m]
        p_next = path[(i + 1) % m]
        tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
        ln = max(math.hypot(tx, ty), 1e-9)
        # CCW path -> outward normal is (ty, -tx)
        nx, ny = ty / ln, -tx / ln
        # Ensure pointing away from cowl centre
        if nx * (path[i][0] - cx0) + ny * (path[i][1] - cy0) < 0:
            nx, ny = -nx, -ny
        nrms.append((nx, ny))

    prof = [(0.0002, z0), (0.0030, z0 + 0.0005), (0.0040, z0 + 0.0022),
            (0.0040, z1 - 0.0022), (0.0030, z1 - 0.0005), (0.0002, z1)]
    Vt, Ft = [], []
    for (px, py), (nx, ny) in zip(path, nrms):
        for off, z in prof:
            Vt.append((px + nx * off, py + ny * off, z))
    pn = len(prof)
    for i in range(m):
        j = (i + 1) % m
        for k in range(pn - 1):
            Ft.append((i * pn + k, j * pn + k, j * pn + k + 1, i * pn + k + 1))
    band = K.mesh_obj(name, Vt, Ft, [brass])
    band.data.update()
    if Vector(band.data.polygons[2].normal).dot(
            Vector(band.data.polygons[2].center) - Vector((cx0, cy0, (z0 + z1) * 0.5))) < 0:
        band.data.flip_normals()

    rivs = []
    acc, step = 0.0, 0.021 if not crew.lite else 0.034
    for i in range(m):
        j = (i + 1) % m
        d = math.hypot(path[j][0] - path[i][0], path[j][1] - path[i][1])
        acc += d
        if acc >= step:
            acc -= step
            px, py = path[i]
            nx, ny = nrms[i]
            rv = CK.dome('sr', CP.RIVET['r'] * 0.88, CP.RIVET['h'], segs=seg(8, 5), rings=1, mat=brass)
            fr = CP.mat_from_frame((px + nx * 0.0037, py + ny * 0.0037, (z0 + z1) * 0.5),
                                   (-ny, nx, 0.0), (0.0, 0.0, 1.0), (nx, ny, 0.0))
            rivs.append(CK.xform(rv, fr))
    band = CK.join([band] + rivs, name)
    tw = K.coords(band).copy()
    tb = CP.CB + (tw - np.array([cx0, cy0, (z0 + z1) * 0.5])) * 0.48
    CK.set_attr(band.data, 'block', 'FLOAT_VECTOR', tb)
    CK.set_attr(band.data, 'grp', 'INT', np.zeros(len(tw), dtype=np.int32))
    return crew.shell_part(name, band, uv='smart', ao_group='trim')


def make_cylinder_pair(crew, key, p0_yz, p1_yz, rb, rr, parent_b, parent_r, x=0.0):
    """A real aiming brass hydraulic cylinder barrel + steel pushrod between two Y-Z pins (same convention as digger.py)."""
    seg = crew.seg
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    a, b = P3(p0_yz, x), P3(p1_yz, x)
    d = (b - a).length
    lb, lr = 0.58 * d, 0.60 * d
    barrel = CK.join([
        CK.lathe('tube', [(0.0, 0.005), (rb - 0.0008, 0.005), (rb, 0.006), (rb, lb - 0.005),
                          (rb + 0.0010, lb - 0.0045), (rb + 0.0010, lb - 0.001), (rr + 0.0012, lb), (0.0, lb)],
                 segs=seg(16, 8), mat=brass),
        CK.rbox('clevis', (-0.0045, -0.0052, -0.002), (0.0045, 0.0052, 0.007), r=0.0014, segs=1, mat=brass),
        CK.xform(CK.disc('eye', 0.0042, -0.006, 0.006, segs=seg(12, 8), mat=steel), R('Y', 90.0)),
    ], 'barrel')
    rod = CK.join([
        CK.lathe('rod', [(0.0, 0.004), (rr, 0.004), (rr, lr), (0.0, lr)], segs=seg(12, 8), mat=steel),
        CK.xform(CK.disc('eye', 0.0042, -0.004, 0.004, segs=seg(12, 8), mat=steel), R('Y', 90.0)),
        CK.rbox('end', (-0.0035, -0.0035, -0.001), (0.0035, 0.0035, 0.005), r=0.0010, segs=1, mat=steel),
    ], 'rod')
    up = (b - a).normalized()
    Mb = CP.mat_from_frame(a, (1.0, 0.0, 0.0), np.cross(up, (1.0, 0.0, 0.0)), up)
    Mr = CP.mat_from_frame(b, (1.0, 0.0, 0.0), np.cross(-up, (1.0, 0.0, 0.0)), -up)
    jb = 'cyl.%s.barrel' % key
    jr = 'cyl.%s.rod' % key
    crew.joint(jb, parent_b, a, extras={'what': key + ' cylinder barrel: aims at its rod'})
    crew.joint(jr, parent_r, b, extras={'what': key + ' cylinder rod: aims at its barrel'})
    crew.template('cyl-%s-barrel' % key, barrel, importance=1.5 if crew.lite else 1.0, smooth_angle=30.0)
    crew.template('cyl-%s-rod' % key, rod, importance=1.5 if crew.lite else 1.0, smooth_angle=30.0)
    crew.place('cyl-%s-barrel' % key, jb, Mb)
    crew.place('cyl-%s-rod' % key, jr, Mr)
    return {'barrel': jb, 'rod': jr}


def make_size_spec(crew, rig, out_path, note, ref_source):
    """Write a prop-modeling pc_size_check compliant <slug>.size.json measured from the built working body."""
    sz = rig['size_working_m']
    spec = {
        'id': crew.slug,
        'what': 'Look C Gearling %s (%s, %s), working body at rest (morph weight 0): %s' % (
            crew.slug, crew.gid, crew.skill or '', note),
        'size_m': {
            'width': sz['width'],
            'height': sz['height'],
            'depth': sz['depth'],
        },
        'tolerance': {'relative': 0.02, 'absolute_m': 0.005},
        'pivot': 'floor',
        'pivot_note': (
            'The root sits on the floor at the centre of the 20 cm folded block; working undercarriage and tools '
            'extend slightly ahead and behind the block centre as drawn in Look C.'
        ),
        'sources': [
            {
                'kind': 'game-scale',
                'covers': ['width', 'height', 'depth'],
                'what': '20 cm folded block cube and ~40 cm working Gearling scale beside Rafi (1.10 m)',
                'source': 'aetherwild/docs/decisions.md (2026-12-08 Look C approval) and look-C.png size chart',
            },
            {
                'kind': 'choice',
                'covers': ['width', 'height', 'depth'],
                'what': note,
                'why': 'Matches Look C proportions in %s while folding cleanly into the shared 20 cm block' % ref_source,
            },
        ],
        'derivation': 'Measured directly from built working-body mesh bounds at rest: %.4f x %.4f x %.4f m' % (
            sz['width'], sz['height'], sz['depth']),
        'reference': {'height_m': 1.10, 'what': 'Rafi (library aw-rafi 1.0.0), 1.10 m'},
    }
    import json
    with open(out_path, 'w') as f:
        json.dump(spec, f, indent=2)
        f.write('\n')
    return out_path
