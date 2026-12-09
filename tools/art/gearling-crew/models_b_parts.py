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


# ---------------------------------------------------------------------------------------------- Look C eyes & materials

# Big, round, bright, curious Look C eyes sitting in proud projecting brass goggle cups at the front corners
# of the low dome: r=27.2 mm eyeball centered 8.5 mm proud of the dome skin inside a 21.5 mm sculpted brass
# goggle barrel. Brass lids rest wide open (60 deg up / -62 deg down, covering ~9-11% at rest, never near the
# iris or pupil) and still close 100% cleanly on blink (+66 deg / -56 deg -> meet at -6 deg with zero gap).
LOOK_C_EYE = dict(
    r=0.0265,
    depth=-0.0055,
    rim_in=0.0287,
    rim_out=0.0362,
    rim_h=0.0188,
    hole=0.0302,
    pad0=0.0326,
    pad1=0.0468,
    upper_open=59.0,
    upper_shut=65.0,
    lower_open=-62.0,
    lower_shut=-56.0,
)

# Exact folded block bounds when using LOOK_C_EYE on the 20 cm cube (X/Y exact +-0.100 / 0..0.200, eyes proud +Z)
LOOK_C_BLOCK_BOX_M = {
    'note': 'the folded 20 cm block to its brass corner caps and flush clasps, with big curious 3D eyes proud in front',
    'min': [-0.1, 0.0, -0.1],
    'max': [0.1, 0.2, 0.1352],
}


def block_box_for_eye(eye_cfg=None):
    """Return exact folded block_box_m for the given eye config (front +Z reaches 0.098 - depth + r + cornea)."""
    e = dict(LOOK_C_EYE)
    if eye_cfg:
        e.update(eye_cfg)
    front_z = round(0.098 - e['depth'] + e['r'] + 0.0015, 4)
    return {
        'note': 'the folded 20 cm block to its brass corner caps and flush clasps, with big curious 3D eyes proud in front',
        'min': [-0.1, 0.0, -0.1],
        'max': [0.1, 0.2, front_z],
    }


def configure_look_c_eye_spec(overrides=None):
    """Apply LOOK_C_EYE (plus optional per-body overrides) and silky clasp-pad blending before building Skin."""
    spec = dict(LOOK_C_EYE)
    if overrides:
        spec.update(overrides)
    CP.EYE.update(spec)
    # Keep clasp rigid pad tight to the 35.2 mm recess hole with a smooth blend so low domes stay crease-free
    CP.CLASP['pad0'] = 0.0360
    CP.CLASP['pad1'] = 0.0680
    return spec


class DomeLoaf(CP.Loaf):
    """CP.Loaf upgraded with monotonic mid-band vertical expansion `z_expand` so low, wide, soft rounded Look C
    domes (hz ~ 0.060..0.068 m, ~1.5-1.8x wider than tall) preserve 1:1 vertical scale across the eye & clasp band
    while curving smoothly into a low arched dome above — eliminating rigid-pad creases and 'cat-ear' steps!
    """

    def __init__(self, c, h, r_side, r_top, r_bottom, dome=0.0, spread=0.0, z_shift=0.0, z_expand=0.42,
                 taper=(0.08, 0.06)):
        super().__init__(c, h, r_side, r_top, r_bottom, dome=dome, spread=spread, z_shift=z_shift, taper=taper)
        self.z_expand = float(max(0.0, min(0.48, z_expand)))

    def __call__(self, q):
        d = (np.asarray(q, dtype=np.float64) - CP.CB) / CP.F
        x = d[..., 0] * (1.0 + self.spread * (1.0 - np.clip(d[..., 0] ** 2, 0, 1)))
        u = d[..., 2]
        u_exp = u * (1.0 + self.z_expand * (1.0 - np.clip(u ** 2, 0, 1)))
        zs = self.z_shift / self.h[2]
        z = u_exp + zs * (1.0 - np.clip(u ** 2, 0, 1))
        dirn = CP.unit(np.stack([x * self.h[0], d[..., 1] * self.h[1], z * self.h[2]], axis=-1))
        lo = np.zeros(dirn.shape[:-1])
        hi = np.full(dirn.shape[:-1], float(np.linalg.norm(self.h)) * 1.6 + 0.05)
        for _ in range(48):
            mid = (lo + hi) / 2
            inside = self.sdf(self.c + dirn * mid[..., None]) < 0
            lo = np.where(inside, mid, lo)
            hi = np.where(inside, hi, mid)
        return self.c + dirn * ((lo + hi) / 2)[..., None]


def add_look_c_eyes(crew, skin, parent, iris_deg=41.0):
    """Build Look C's big, round, bright, wide-open 3D eyes in protruding brass goggle cups on the Skin pads.
    Preserves the exact joint names, hierarchy, and rig-map 'eyes' schema of crew_parts.add_eyes.
    """
    r = CP.EYE['r']
    ns = crew.seg(36, 18)
    npf = crew.seg(28, 14)
    nr = crew.seg(24, 12)

    # Glossy eyeball with subtle CONVEX cornea bulge over the iris so real physical specular catchlights
    # gleam sharply in Cycles and PlayCanvas WebGPU as the eye aims and darts!
    prof = []
    for i in range(nr + 1):
        th = math.pi * i / nr
        rr, hh = r * math.sin(th), -r * math.cos(th)
        tf = math.degrees(math.pi - th)
        if tf < iris_deg:
            hh += 0.0015 * (1.0 - (tf / iris_deg) ** 2)
        prof.append((0.0 if i in (0, nr) else rr, hh))
    eyeball = CK.xform(CK.lathe('eyeball', prof, segs=npf, mat=crew.mat('eye')), R('X', 90.0))
    crew.template('eye', eyeball, importance=4.0, smooth_angle=80.0)

    # Chunky sculpted antique brass short-goggle cup standing well out from the dome's front corner,
    # with flared dome-seat collar, deep goggle barrel, and rounded front brass bezel lip (all segments >= 2 mm
    # so smart UV unwrapping packs cleanly with zero sub-texel slivers on both 2048 full and 1024 lite!).
    d, ri, ro, rh = CP.EYE['depth'], CP.EYE['rim_in'], CP.EYE['rim_out'], CP.EYE['rim_h']
    rim_prof = [
        (ro + 0.0012, d - 0.0040),
        (ro + 0.0012, d + 0.0020),
        (ro - 0.0010, d + 0.0044),
        (ro - 0.0012, d + rh - 0.0022),
        (ro - 0.0028, d + rh),
        (ri + 0.0018, d + rh),
        (ri, d + rh - 0.0022),
        (ri, d - 0.0040),
    ]
    rim = CK.lathe('rim', rim_prof, segs=ns, mat=crew.mat('brass'))
    # Dark interior backing hemisphere behind the eyeball equator (cleanly inside brass goggle tube)
    rc = ri - 0.0002
    cup_prof = [
        (rc * math.sin(math.pi * 0.5 + math.pi * 0.5 * k / 8), rc * math.cos(math.pi * 0.5 + math.pi * 0.5 * k / 8))
        for k in range(9)
    ]
    cup_prof[-1] = (0.0, cup_prof[-1][1])
    cup = CK.lathe('cup', cup_prof[::-1], segs=ns, mat=crew.mat('dark'))
    cup.data.update()
    c0 = cup.data.polygons[len(cup.data.polygons) // 2]
    if Vector(c0.normal).dot(Vector(c0.center)) > 0:
        cup.data.flip_normals()
    rim = CK.join([rim, cup], 'rim')
    CK.xform(rim, R('X', 90.0))
    crew.template('eye-rim', rim, importance=2.2)

    # Wide-open, bright, alert brass eyelids tucked cleanly open at rest (~10-12% upper rim, lower tucked clear)
    up = CP._shell_half('lid-upper', r + 0.0008, r + 0.0018, npf // 2, crew.seg(16, 8), crew.mat('lid'), upper=True)
    lo = CP._shell_half('lid-lower', r + 0.0002, r + 0.0009, npf // 2, crew.seg(16, 8), crew.mat('lid'), upper=False)
    CK.xform(up, R('X', -CP.EYE['upper_open']))
    CK.xform(lo, R('X', -CP.EYE['lower_open']))
    lid_uv = 'swatch' if crew.lite else 'smart'
    crew.template('lid-upper', up, importance=1.8, smooth_angle=70.0, uv=lid_uv)
    crew.template('lid-lower', lo, importance=1.6, smooth_angle=70.0, uv=lid_uv)

    table = {}
    for side in ('L', 'R'):
        M = skin.frame('eye.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        centre = o - z * d
        rot = CP.mat_from_frame(centre, x, -z, y)
        mount = crew.joint('eye-mount.' + side, parent, tuple(centre),
                           extras={'what': 'the eye mount: moves only in the fold'})
        crew.joint('eye.' + side, mount, tuple(centre),
                   extras={'what': 'eyeball: the game aims it', 'turns': 'yaw, pitch'})
        crew.joint('eyelid.' + side, mount, tuple(centre),
                   extras={'what': 'upper lid', 'turns_about': 'lid_axis'})
        crew.joint('eyelid.low.' + side, mount, tuple(centre),
                   extras={'what': 'lower lid', 'turns_about': 'lid_axis'})
        crew.place('eye', 'eye.' + side, rot, name='eye-' + side.lower())
        crew.place('eye-rim', 'eye-mount.' + side, rot, name='eye-rim-' + side.lower())
        crew.place('lid-upper', 'eyelid.' + side, rot, name='lid-upper-' + side.lower())
        crew.place('lid-lower', 'eyelid.low.' + side, rot, name='lid-lower-' + side.lower())
        table[side] = {
            'joint': 'eye.' + side, 'mount': 'eye-mount.' + side,
            'forward': CK.gltf_vec(z), 'up': CK.gltf_vec(y),
            'max_yaw_deg': 28, 'max_pitch_deg': 20,
            'upper_lid': 'eyelid.' + side, 'lower_lid': 'eyelid.low.' + side,
            'lid_axis': CK.gltf_vec(x),
            'upper_shut_deg': CP.EYE['upper_shut'], 'lower_shut_deg': CP.EYE['lower_shut'],
            'lid_follow': 0.25, 'radius_m': r,
        }
    return table


def add_custom_mats(crew, with_lamp_glass=False, lamp_radius=0.062):
    """Upgrade crew.mats with rich Look C worn painted steel, aged antique brass, bright curious eyes
    (no sleepy/pink sclera), forged steel, weathered leather tyres, braided rope, and optional Fresnel lamp glass.
    Call immediately after CK.Crew(...) before building meshes so every part and crew_finish bake uses them.
    """
    mats = crew.mats
    # Look C eyelids are warm antique brass inside the brass goggle cups (never heavy red/yellow painted hoods!)
    mats.alias['lid'] = 'brass'

    # Update nominal swatches to match Look C aged dull-patina workshop palette
    CM.NOMINAL['brass'] = ((0.58, 0.45, 0.24), 0.54, 0.90)
    CM.NOMINAL['steel'] = ((0.56, 0.55, 0.53), 0.46, 0.92)
    CM.NOMINAL['gunmetal'] = ((0.16, 0.15, 0.14), 0.56, 0.85)
    CM.NOMINAL['eye'] = ((0.99, 0.985, 0.97), 0.018, 0.0)

    # 1. Worn matte-satin Look C painted enamel (soft non-glossy patina, rich seam & rivet dirt, chipped edges)
    if 'paint' not in mats.mats:
        m, nk, bsdf, out, g = mats._new('paint')
        rgb = CM.lin(mats.paint_rgb)
        P = mats._pos(nk)
        big = nk.noise(P, 10.0, 2.5, 0.58)
        mid = nk.noise(P, 42.0, 3.0, 0.60)
        fine = nk.noise(P, 220.0, 3.0, 0.64)
        # Edge wear from convex bevels + clustered organic paint chips/dings on shoulders & panels
        conv = nk.mul(mats._convex(nk, g), 1.80, clamp=True)
        e = nk.mx(conv, nk.mul(nk.attr_fac('wear'), 1.0))
        wearv = nk.mul(e, nk.math('MULTIPLY_ADD', fine, 1.45, 0.42))
        chip_edge = nk.smooth(wearv, 0.30, 0.42)
        # Organic clustered paint chips & workshop scuffs (grouped in patches, leaving 35-40% of edges clean)
        cluster = nk.smooth(nk.noise(P, 18.0, 2.0, 0.55), 0.48, 0.68)
        ding = nk.mul(nk.smooth(nk.noise(P, 85.0, 3.5, 0.72), 0.66, 0.73), cluster)
        # Fine workshop scratches
        stretched = nk.new('ShaderNodeMapping')
        stretched.inputs['Rotation'].default_value = (0.35, 0.95, 0.45)
        stretched.inputs['Scale'].default_value = (24.0, 380.0, 380.0)
        nk.link(P, stretched.inputs['Vector'])
        scratch = nk.mul(
            nk.mul(nk.smooth(nk.noise(stretched.outputs[0], 1.0, 1.0, 0.5), 0.70, 0.76),
                   nk.smooth(mid, 0.44, 0.64)),
            0.88,
        )
        chipmask = nk.mx(nk.mx(chip_edge, scratch), nk.mul(ding, 0.90))
        # Remapped AOs (0.62..0.98) & AOb (0.50..0.96) so shallow 0.7 mm panel seams & rivets get deep workshop grime
        ao_tight = nk.inv(nk.smooth(g.outputs['AOs'], 0.60, 0.98))
        ao_broad = nk.inv(nk.smooth(g.outputs['AOb'], 0.50, 0.96))
        grime = nk.mul(nk.mx(ao_tight, nk.mul(ao_broad, 0.94)),
                       nk.math('MULTIPLY_ADD', mid, 0.55, 0.68), clamp=True)
        # Broad aged enamel mottling & warm dusty workshop patina
        col = nk.mixc(big, CM._rgba(rgb * 0.76), CM._rgba(np.minimum(rgb * 1.08, 1.0)))
        col = nk.mixc(nk.mul(mid, 0.32), col, CM._rgba(rgb * 0.80))
        # Warm-umber workshop smudges & micro-speckles (matching Look C weathered painted tin)
        smudge = nk.mul(nk.smooth(nk.noise(P, 26.0, 3.0, 0.65), 0.56, 0.74), 0.40)
        col = nk.mixc(smudge, col, CM._rgba(CM.lin((0.20, 0.14, 0.09))))
        specks = nk.mul(nk.smooth(nk.noise(P, 135.0, 2.0, 0.62), 0.74, 0.80), 0.70)
        col = nk.mixc(specks, col, CM._rgba(rgb * 0.24))
        # Deep warm workshop dirt/oil in panel grooves, rivet rings, and skirt joints
        col = nk.mixc(nk.mul(grime, 0.88), col, CM._rgba(CM.lin((0.09, 0.064, 0.042))))
        # Dark primer halo bordering bare-metal chips
        rim = nk.sub(nk.smooth(wearv, 0.22, 0.32), chip_edge, clamp=True)
        rim2 = nk.sub(nk.mul(nk.smooth(nk.noise(P, 85.0, 3.5, 0.72), 0.60, 0.67), cluster), ding, clamp=True)
        col = nk.mixc(nk.mul(nk.mx(rim, rim2), 0.80), col, CM._rgba(rgb * 0.32))
        # Exposed brushed steel where paint chipped away
        col = nk.mixc(chipmask, col, CM._rgba(CM.lin((0.54, 0.52, 0.49))))
        # Soft matte-satin worn enamel roughness (0.64..0.84 -> ZERO glossy plastic shine!; chips 0.36)
        rough = nk.add(nk.math('MULTIPLY_ADD', big, 0.16, 0.64), nk.mul(grime, 0.18), clamp=True)
        rough = nk.mixf(chipmask, rough, 0.36)
        metal = nk.mul(chipmask, 0.76, clamp=True)
        # Subtle hammered-enamel grain + chip-step bump
        h_bump = nk.add(nk.mul(nk.inv(chipmask), 0.72), nk.mul(fine, 0.28))
        normal = nk.bump(h_bump, 0.0005, 0.58, nk.bevel(0.0014))
        if 'Specular IOR Level' in bsdf.inputs:
            bsdf.inputs['Specular IOR Level'].default_value = 0.32
        mats.mats['paint'] = mats._finish(m, nk, bsdf, out, col, rough, metal, normal)

    # 1b. Worn matte painted truss/arm metal: true dielectric painted enamel (never turns dark metallic grey steel
    # on thin crane lattice bars in PlayCanvas shadows!), with warm seam dirt & crisp painted-edge scuffs.
    if 'paint_truss' not in mats.mats:
        CM.NOMINAL['paint_truss'] = (mats.paint_rgb, 0.70, 0.0)
        m, nk, bsdf, out, g = mats._new('paint_truss')
        rgb = CM.lin(mats.paint_rgb)
        P = mats._pos(nk)
        big = nk.noise(P, 12.0, 2.5, 0.55)
        mid = nk.noise(P, 48.0, 2.5, 0.58)
        fine = nk.noise(P, 220.0, 2.5, 0.62)
        # Very light corner scuffing only (keeps 92%+ of every lattice bar clearly painted warm cream-white!)
        conv = nk.mul(mats._convex(nk, g), 0.48, clamp=True)
        wearv = nk.mul(conv, nk.math('MULTIPLY_ADD', fine, 1.10, 0.18))
        chipmask = nk.smooth(wearv, 0.58, 0.74)
        ao_tight = nk.inv(nk.smooth(g.outputs['AOs'], 0.62, 0.98))
        ao_broad = nk.inv(nk.smooth(g.outputs['AOb'], 0.52, 0.96))
        grime = nk.mul(nk.mx(ao_tight, nk.mul(ao_broad, 0.85)),
                       nk.math('MULTIPLY_ADD', mid, 0.45, 0.55), clamp=True)
        col = nk.mixc(big, CM._rgba(rgb * 0.86), CM._rgba(np.minimum(rgb * 1.06, 1.0)))
        col = nk.mixc(nk.mul(mid, 0.20), col, CM._rgba(rgb * 0.88))
        smudge = nk.mul(nk.smooth(nk.noise(P, 28.0, 2.5, 0.62), 0.60, 0.76), 0.24)
        col = nk.mixc(smudge, col, CM._rgba(CM.lin((0.28, 0.22, 0.16))))
        col = nk.mixc(nk.mul(grime, 0.62), col, CM._rgba(CM.lin((0.18, 0.14, 0.10))))
        # Subtle warm-grey chipped paint flecks (stays dielectric so PlayCanvas never darkens thin bars to steel!)
        col = nk.mixc(nk.mul(chipmask, 0.45), col, CM._rgba(CM.lin((0.52, 0.48, 0.42))))
        rough = nk.add(nk.math('MULTIPLY_ADD', big, 0.14, 0.68), nk.mul(grime, 0.16), clamp=True)
        rough = nk.mixf(chipmask, rough, 0.52)
        metal = nk.mul(chipmask, 0.14, clamp=True)
        normal = nk.bump(fine, 0.00028, 0.30, nk.bevel(0.0010))
        if 'Specular IOR Level' in bsdf.inputs:
            bsdf.inputs['Specular IOR Level'].default_value = 0.28
        mats.mats['paint_truss'] = mats._finish(m, nk, bsdf, out, col, rough, metal, normal)

    # 2. Dull-patina antique Look C bronze-brass (warm tarnished brass, deep crevice dirt, soft non-mirror shine)
    if 'brass' not in mats.mats:
        m, nk, bsdf, out, g = mats._new('brass')
        rgb = CM.lin((0.58, 0.45, 0.24))
        P = mats._pos(nk)
        big = nk.noise(P, 16.0, 2.5, 0.55)
        mid = nk.noise(P, 68.0, 2.5, 0.58)
        fine = nk.noise(P, 260.0, 2.0, 0.6)
        e = nk.mul(mats._convex(nk, g), 1.35, clamp=True)
        ao_tight = nk.inv(nk.smooth(g.outputs['AOs'], 0.56, 0.97))
        ao_broad = nk.inv(nk.smooth(g.outputs['AOb'], 0.46, 0.95))
        dirt = nk.mul(nk.mx(ao_tight, ao_broad), nk.math('MULTIPLY_ADD', mid, 0.5, 0.68), clamp=True)
        col = nk.mixc(big, CM._rgba(rgb * 0.78), CM._rgba(np.minimum(rgb * 1.08, 1.0)))
        patch = nk.mul(nk.smooth(nk.noise(P, 34.0, 3.0, 0.62), 0.42, 0.68), 0.62)
        col = nk.mixc(patch, col, CM._rgba(rgb * np.array((0.48, 0.40, 0.30))))
        col = nk.mixc(nk.mul(e, 0.68), col, CM._rgba(CM.lin((0.76, 0.63, 0.38))))
        col = nk.mixc(nk.mul(dirt, 0.90), col, CM._rgba(CM.lin((0.08, 0.060, 0.038))))
        # Dull antique patina: slightly muted metalness in tarnished areas + higher roughness (0.50..0.72)
        metal = nk.math('MULTIPLY_ADD', dirt, -0.68, nk.math('MULTIPLY_ADD', patch, -0.22, 0.94), clamp=True)
        rough = nk.math('MULTIPLY_ADD', big, 0.14, 0.50)
        rough = nk.add(nk.math('MULTIPLY_ADD', e, -0.12, rough), nk.mul(dirt, 0.26), clamp=True)
        normal = nk.bump(fine, 0.00028, 0.32, nk.bevel(0.0010))
        mats.mats['brass'] = mats._finish(m, nk, bsdf, out, col, rough, metal, normal)

    # 3. Satin forged steel & dark gunmetal (crisp dark recess oil, soft workshop sheen)
    for skey, srgb0, rough0, tarn in (('steel', (0.56, 0.55, 0.53), 0.46, 0.32),
                                      ('gunmetal', (0.16, 0.15, 0.14), 0.56, 0.25)):
        if skey not in mats.mats:
            m, nk, bsdf, out, g = mats._new(skey)
            rgb = CM.lin(srgb0)
            P = mats._pos(nk)
            big = nk.noise(P, 20.0, 2.0, 0.55)
            mid = nk.noise(P, 80.0, 2.5, 0.6)
            e = nk.mul(mats._convex(nk, g), 1.40, clamp=True)
            dirt = nk.mul(nk.mx(nk.inv(nk.smooth(g.outputs['AOs'], 0.58, 0.97)),
                                nk.inv(nk.smooth(g.outputs['AOb'], 0.48, 0.95))),
                          nk.math('MULTIPLY_ADD', mid, 0.5, 0.6), clamp=True)
            col = nk.mixc(big, CM._rgba(rgb * 0.82), CM._rgba(np.minimum(rgb * 1.10, 1.0)))
            patch = nk.mul(nk.smooth(nk.noise(P, 42.0, 2.5, 0.6), 0.45, 0.72), tarn)
            col = nk.mixc(patch, col, CM._rgba(rgb * 0.60))
            col = nk.mixc(nk.mul(e, 0.72), col, CM._rgba(np.minimum(rgb * 1.30, 1.0)))
            col = nk.mixc(nk.mul(dirt, 0.84), col, CM._rgba(CM.lin((0.075, 0.068, 0.058))))
            metal = nk.math('MULTIPLY_ADD', dirt, -0.58, 1.0, clamp=True)
            rough = nk.add(nk.math('MULTIPLY_ADD', e, -0.14, nk.math('MULTIPLY_ADD', big, 0.12, rough0 - 0.04)),
                           nk.mul(dirt, 0.25), clamp=True)
            mats.mats[skey] = mats._finish(m, nk, bsdf, out, col, rough, metal, nk.bevel(0.0009))

    # 4. Big, bright, crisp, curious Look C eyeball (41 deg luminous iris, 21 deg pupil, pure bright white sclera,
    #    ultra-glossy wet cornea catching bright 3D specular highlights in both Cycles & PlayCanvas WebGPU!)
    if 'eye' not in mats.mats:
        m, nk, bsdf, out, g = mats._new('eye')
        rgb = CM.lin(mats.eye_rgb)
        Pn = nk.vnorm(nk.attr_vec('tpos'))
        x, y, z = nk.xyz(Pn)
        c = nk.mul(y, -1.0)
        # 41 deg soulful iris (cos 41 = 0.7547), 21 deg crisp black pupil (cos 21 = 0.9336)
        iris = nk.smooth(c, 0.749, 0.763)
        pupil = nk.smooth(c, 0.928, 0.939)
        ring = nk.mul(nk.smooth(c, 0.735, 0.758), nk.inv(nk.smooth(c, 0.763, 0.802)))
        spokes = nk.noise(nk.vmul(nk.vnorm(nk.combine(x, 0.0, z)), (14.0, 14.0, 14.0)), 1.0, 2.6, 0.62)
        icol = nk.mixc(spokes, CM._rgba(rgb * 0.48), CM._rgba(np.minimum(rgb * 1.52, 1.0)))
        # Luminous sunlit inner iris bounce around the pupil for vibrant life
        icol = nk.mixc(nk.mul(nk.smooth(c, 0.840, 0.928), 0.58), icol, CM._rgba(np.minimum(rgb * 2.15 + 0.04, 1.0)))
        # Crisp bright warm-white sclera (ZERO pinkish/sleepy tint; bright open look inside the brass goggle)
        white = CM.lin((0.985, 0.980, 0.968))
        edge_ivory = CM.lin((0.88, 0.89, 0.91))
        wcol = nk.mixc(nk.mul(nk.inv(nk.smooth(c, 0.0, 0.42)), 0.34), CM._rgba(white), CM._rgba(edge_ivory))
        col = nk.mixc(iris, wcol, icol)
        col = nk.mixc(nk.mul(ring, 0.90), col, CM._rgba(rgb * 0.08))
        col = nk.mixc(pupil, col, (0.002, 0.002, 0.003, 1.0))
        # Ultra-glossy wet cornea roughness (0.012 on cornea, 0.032 on sclera) + max specular & clearcoat
        rough = nk.mixf(iris, 0.032, 0.012)
        if 'Specular IOR Level' in bsdf.inputs:
            bsdf.inputs['Specular IOR Level'].default_value = 1.0
        if 'IOR' in bsdf.inputs:
            bsdf.inputs['IOR'].default_value = 1.52
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = 0.85
        if 'Coat Roughness' in bsdf.inputs:
            bsdf.inputs['Coat Roughness'].default_value = 0.010
        mats.mats['eye'] = mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.0))

    # 5. Dark forged iron / weathered oiled-iron wheel rims (Look C dark charcoal-umber iron rims, non-glossy)
    if 'leather' not in mats.mats:
        CM.NOMINAL['leather'] = ((0.20, 0.16, 0.13), 0.66, 0.38)
        m, nk, bsdf, out, g = mats._new('leather')
        rgb = CM.lin((0.20, 0.16, 0.13))
        P = mats._pos(nk)
        big = nk.noise(P, 20.0, 2.0, 0.5)
        grain = nk.noise(P, 260.0, 3.0, 0.65)
        e = nk.mul(mats._convex(nk, g), 1.30, clamp=True)
        grime = nk.mul(nk.mx(nk.inv(nk.smooth(g.outputs['AOs'], 0.58, 0.97)),
                             nk.inv(nk.smooth(g.outputs['AOb'], 0.48, 0.95))),
                       nk.add(big, 0.4), clamp=True)
        col = nk.mixc(big, CM._rgba(rgb * 0.72), CM._rgba(np.minimum(rgb * 1.18, 1.0)))
        col = nk.mixc(grain, col, CM._rgba(rgb * 0.82))
        scuff = nk.mul(e, nk.smooth(nk.noise(P, 85.0, 2.0, 0.55), 0.28, 0.64))
        col = nk.mixc(nk.mul(scuff, 0.70), col, CM._rgba(CM.lin((0.36, 0.29, 0.23))))
        col = nk.mixc(nk.mul(grime, 0.78), col, CM._rgba(CM.lin((0.08, 0.065, 0.052))))
        rough = nk.add(nk.math('MULTIPLY_ADD', grain, 0.12, 0.62), nk.mul(grime, 0.18), clamp=True)
        rough = nk.mixf(scuff, rough, 0.46)
        metal = nk.math('MULTIPLY_ADD', grime, -0.30, nk.mixf(scuff, 0.32, 0.52), clamp=True)
        normal = nk.bump(grain, 0.0005, 0.42, nk.bevel(0.0012))
        mats.mats['leather'] = mats._finish(m, nk, bsdf, out, col, rough, metal, normal)

    # 6. Twisted hemp/steel hoist rope (crane winch & cables)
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
        grime = nk.mul(nk.mx(nk.inv(g.outputs['AOs']), nk.inv(g.outputs['AOb'])), 0.90, clamp=True)
        col = nk.mixc(mid, CM._rgba(rgb * 0.82), CM._rgba(np.minimum(rgb * 1.12, 1.0)))
        col = nk.mixc(fib, col, CM._rgba(rgb * 0.70))
        col = nk.mixc(nk.mul(grime, 0.65), col, CM._rgba(CM.lin((0.15, 0.12, 0.085))))
        rough = nk.add(nk.math('MULTIPLY_ADD', fib, 0.12, 0.72), nk.mul(grime, 0.12), clamp=True)
        normal = nk.bump(fib, 0.0006, 0.45)
        mats.mats['rope'] = mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.06), normal)

    # 7. Ribbed warm-amber glowing Fresnel glass lens (Body 4 lamp carrier only)
    if with_lamp_glass and 'lamp_glass' not in mats.mats:
        CM.NOMINAL['lamp_glass'] = ((0.96, 0.82, 0.48), 0.12, 0.0)
        m, nk, bsdf, out, g = mats._new('lamp_glass')
        tp = nk.attr_vec('tpos')
        x, y, z = nk.xyz(tp)
        r_sq = nk.add(nk.mul(x, x), nk.mul(z, z))
        r_norm = nk.math('SQRT', nk.math('DIVIDE', r_sq, float(lamp_radius * lamp_radius)), clamp=True)
        # Crisp vertical Fresnel lens fluting along X (18 vertical glass ribs across diameter, matching Look C)
        rib_phase = nk.mul(x, 2.0 * math.pi / 0.0064)
        rib = nk.math('MULTIPLY_ADD', nk.math('COSINE', rib_phase), 0.5, 0.5)
        core = nk.inv(nk.smooth(r_norm, 0.0, 0.58))
        mid_glow = nk.inv(nk.smooth(r_norm, 0.10, 0.96))
        col_hot = CM._rgba(CM.lin((1.00, 0.96, 0.80)))
        col_mid = CM._rgba(CM.lin((0.92, 0.76, 0.44)))
        col_rim = CM._rgba(CM.lin((0.68, 0.52, 0.26)))
        col = nk.mixc(mid_glow, col_rim, col_mid)
        col = nk.mixc(core, col, col_hot)
        col = nk.mixc(nk.mul(nk.inv(rib), 0.26), col, CM._rgba(CM.lin((0.46, 0.34, 0.16))))
        em_core = CM._rgba(CM.lin((1.00, 0.93, 0.68)))
        em_mid = CM._rgba(CM.lin((0.88, 0.60, 0.22)))
        em_edge = CM._rgba(CM.lin((0.24, 0.14, 0.04)))
        emit = nk.mixc(mid_glow, em_edge, em_mid)
        emit = nk.mixc(core, emit, em_core)
        emit = nk.mixc(nk.mul(nk.inv(rib), 0.28), emit, em_edge)
        rough = nk.mixf(rib, 0.08, 0.18)
        normal = nk.bump(rib, 0.0014, 0.65)
        mats._finish(m, nk, bsdf, out, col, rough, nk.val(0.0), normal)
        nk.link(emit, bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 1.9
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
               rim_thick=0.006, spoke_phase_deg=0.0):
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
                             r=0.0, segs=1, mat=brass)
                cy, cz = radius * math.cos(a), radius * math.sin(a)
                # orient +Z radially outward along (0, cos a, sin a)
                M = T(sx, cy, cz) @ R('X', math.degrees(a) - 90.0)
                parts.append(CK.xform(st, M))
        # Leather tread cross-blocks between studs
        if not crew.lite:
            for i in range(n_stud):
                a = 2.0 * math.pi * (i + 0.5) / n_stud
                lug = CK.rbox('lug', (-hw * 0.90, -0.0035, -0.0010), (hw * 0.90, 0.0035, 0.0016),
                              r=0.0, segs=1, mat=leather)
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
    # Side brass retaining rings on the rim edge (crisp square-edged rings avoid 0.5 mm unbaked bevel slivers)
    for sgn in (-1.0, 1.0):
        lip = CK.ring('lip', r_rim_in + 0.001, r_rim_out + 0.0008,
                      sgn * rhw * 0.78 - 0.0014, sgn * rhw * 0.78 + 0.0014,
                      segs=ns, mat=brass, edge=0.0)
        parts.append(CK.xform(lip, R('Y', 90.0)))

    # Tapered brass spokes
    sp_t = min(hw * 0.65, 0.0072)
    sp_w0 = min(hub_r * 0.48, 0.0082)
    sp_w1 = sp_w0 * 0.74
    for i in range(spokes):
        a = 2.0 * math.pi * i / spokes + math.radians(spoke_phase_deg)
        # trapezoid bar along local +Y (radial), length from hub_r*0.7 to r_rim_in+0.002
        r0, r1 = hub_r * 0.65, r_rim_in + 0.002
        outline = [(-sp_w0, r0), (sp_w0, r0), (sp_w1, r1), (-sp_w1, r1)]
        sp = CK.extrude('spoke', outline, -sp_t * 0.5, sp_t * 0.5, mat=brass, axis='X')
        if not crew.lite:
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
    return crew.shell_part(name, band, uv='smart', importance=1.6 if crew.lite else 1.2, ao_group='trim')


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
