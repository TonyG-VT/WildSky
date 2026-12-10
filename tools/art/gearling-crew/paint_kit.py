"""paint_kit.py - worn paint over bare metal, and aged brass, as Blender shader node groups (bpy only).

Copied unchanged from the gearlings-lessons job's procedural-shading lesson (its test_paint_kit.py proves each
step against the teacher's own material); crew_mats uses it for the recipes lesson-paint and lesson-brass.

Built from Blender Studio's Procedural Shading lessons 015 (Geometric Dependency), 016 (Generating PBR
Maps) and 017 (Blending & Masking), plus the masks already proven pixel-identical in ../wear-masks
(Robotic Planet 028 edge/dirt/roughness, 029 scratches, Launch Pad 2 096 scratches, 113 roughness and
metallic ranges).  Every lesson step is a separate function below that rebuilds the teacher's exact node
chain from parameters; test_paint_kit.py proves each one against the teacher's own material, and the two
groups are those same functions wired to the lead's baked masks.

Group inputs (both groups):
    Edge    0..1  the lead's Bevel-node edge: clamp((1 - dot(Bevel(r 3.5 mm).Normal, Normal)) * 3)
    AOs     0..1  ambient occlusion, distance 1.2 cm (AO node 'AO' output, inside off)
    AOb     0..1  ambient occlusion, distance 3 cm
    Height  0..1  0 at the part's bottom, 1 at its top (lead's object space)
    Pos     vector, metres: attribute 'tpos' (or Texture Coordinate > Object when there is no tpos)
Group outputs: Base Color, Roughness, Metallic, Bump Height (0.5 = paint surface; feed a Bump node).
worn_paint_group also has check outputs (Bare Metal, Dirt, Low) and an optional 'Wide Edge' input (default 0 =
off).  Wide Edge was tried with Robotic Planet 028's inside-AO edge mask (wide_edge_mask) on the test shell at
6 cm and 11 cm: it turned thin strips or whole walls to bare metal, so leave it unconnected (REPORT.md).

All colours below are LINEAR (what node colour sockets hold).  srgb() converts 0-255 sRGB picks.
Look C samples (data/lookc-colours.json, sRGB 0-255, as lit in the picture):
    paint upper/lit (208,129,83)  middle (146,80,51)  low flank (142,69,37)  dark p10 (101,56,31)
    brass band median (124,98,61)  dark p10 (99,74,43)  bright p90 (166,137,96)  highlight p98 (197,171,136)
"""
import bpy

# --------------------------------------------------------------------------- colours


def srgb(r, g, b, a=1.0):
    """0-255 sRGB -> linear RGBA tuple for a node colour socket."""
    def f(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), a)


# Our defaults (picked from Look C, then checked in test_paint_kit.py 'shell' under a soft studio light)
PAINT = srgb(184, 90, 36)          # deep red-orange paint (albedo); calibrated on the test shell against Look C
PAINT_LOW_TINT = (0.80, 0.60, 0.40, 1.0)   # multiply tint for 'darker paint low down' (darker and redder, as in Look C)
BARE_METAL = srgb(158, 153, 145)   # the lead's BARE_METAL (0.62,0.60,0.57)
DIRT = srgb(58, 40, 26)            # seam dirt, warm dark brown
BRASS = srgb(196, 160, 98)         # old brass (metallic base colour; tarnish and crease grime darken it)
BRASS_TARNISH = srgb(92, 80, 50)   # olive-brown tarnish
BRASS_GRIME = srgb(40, 32, 22)     # crease grime on brass


# --------------------------------------------------------------------------- node builder

class NB:
    """Tiny builder: every method returns an output socket (or a node where noted)."""

    def __init__(self, nt):
        self.nt = nt

    def new(self, idname, **props):
        n = self.nt.nodes.new(idname)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(self, sock, val):
        if val is None:
            return
        if isinstance(val, bpy.types.NodeSocket):
            self.nt.links.new(val, sock)
        else:
            sock.default_value = val

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        if c is not None:
            self.put(n.inputs[2], c)
        return n.outputs[0]

    def maprange(self, v, fmin, fmax, tmin, tmax, interp='LINEAR', clamp=True):
        n = self.new('ShaderNodeMapRange', data_type='FLOAT', interpolation_type=interp, clamp=clamp)
        for i, x in enumerate((v, fmin, fmax, tmin, tmax)):
            self.put(n.inputs[i], x)
        return n.outputs[0]

    def clamp(self, v, lo=0.0, hi=1.0):
        n = self.new('ShaderNodeClamp', clamp_type='MINMAX')
        self.put(n.inputs['Value'], v)
        self.put(n.inputs['Min'], lo)
        self.put(n.inputs['Max'], hi)
        return n.outputs[0]

    def mix(self, blend, fac, a, b, clamp_result=False):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend, clamp_factor=True, clamp_result=clamp_result)
        ins = {s.identifier: s for s in n.inputs}
        self.put(ins['Factor_Float'], fac)
        self.put(ins['A_Color'], a)
        self.put(ins['B_Color'], b)
        return {s.identifier: s for s in n.outputs}['Result_Color']

    def mixf(self, fac, a, b):
        n = self.new('ShaderNodeMix', data_type='FLOAT', clamp_factor=True)
        ins = {s.identifier: s for s in n.inputs}
        self.put(ins['Factor_Float'], fac)
        self.put(ins['A_Float'], a)
        self.put(ins['B_Float'], b)
        return {s.identifier: s for s in n.outputs}['Result_Float']

    def noise(self, vec, scale, detail, rough, lac=2.0, distortion=0.0, normalize=True):
        """Returns the Noise Texture NODE (outputs[0] = Fac, outputs[1] = Color). vec None = Generated coords."""
        n = self.new('ShaderNodeTexNoise', noise_dimensions='3D', noise_type='FBM', normalize=normalize)
        self.put(n.inputs['Vector'], vec)
        for k, v in (('Scale', scale), ('Detail', detail), ('Roughness', rough), ('Lacunarity', lac),
                     ('Distortion', distortion)):
            self.put(n.inputs[k], v)
        return n

    def ramp(self, fac, stops, interp='B_SPLINE'):
        """stops: [(position, (r,g,b,a)), ...] in increasing position."""
        n = self.new('ShaderNodeValToRGB')
        cr = n.color_ramp
        cr.interpolation = interp
        cr.color_mode = 'RGB'
        els = cr.elements
        while len(els) > 1:
            els.remove(els[-1])
        els[0].position = stops[0][0]
        els[0].color = stops[0][1]
        for p, c in stops[1:]:
            e = els.new(p)
            e.color = c
        self.put(n.inputs[0], fac)
        return n.outputs[0]

    def curve(self, v, pts):
        """RGB Curves with only the combined (C) curve set; pts [(x,y), ...], AUTO handles, extrapolated."""
        n = self.new('ShaderNodeRGBCurve')
        cm = n.mapping
        if hasattr(cm, 'extend'):
            cm.extend = 'EXTRAPOLATED'
        c = cm.curves[3]
        while len(c.points) > 2:
            c.points.remove(c.points[1])
        c.points[0].location = pts[0]
        c.points[1].location = pts[-1]
        for x, y in pts[1:-1]:
            c.points.new(x, y)
        for p in c.points:
            p.handle_type = 'AUTO'
        cm.update()
        n.inputs[0].default_value = 1.0
        self.put(n.inputs[1], v)
        return n.outputs[0]

    def sep(self, col):
        n = self.new('ShaderNodeSeparateColor', mode='RGB')
        self.put(n.inputs[0], col)
        return n

    def vadd(self, a, b):
        n = self.new('ShaderNodeVectorMath', operation='ADD')
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]


# --------------------------------------------------------------------------- lesson 015

def crevice_015(nb, ao, lo=0.5, hi=0.83):
    """015 'Dust in Crevices' (transcript 02:29-02:49, AO node; values from the file): Map Range of the AO colour, SMOOTHERSTEP,
    [0.5, 0.83] -> [1, 0], clamp off.  Teacher: AO node distance 1 m, 16 samples, on a 0.47 m Suzanne.
    Ours: the same remap on the lead's AOs (1.2 cm) and AOb (3 cm)."""
    return nb.maprange(ao, lo, hi, 1.0, 0.0, interp='SMOOTHERSTEP', clamp=False)


def from_bottom_015(nb, z, z_full=-1.0, z_none=-0.9):
    """015 'Dust from Bottom' (03:08-03:15, 'map the z component from the required range'): Map Range of world Z, SMOOTHSTEP, [-1, -0.9] -> [1, 0].
    On the teacher's Suzanne (Z -1.10..-0.70) that is full below 25% of its height, gone above 50%.
    Ours: the same on the lead's Height (0..1): z_full=0.25, z_none=0.5 keeps the teacher's proportion."""
    return nb.maprange(z, z_full, z_none, 1.0, 0.0, interp='SMOOTHSTEP', clamp=True)


def context_015(nb, a, b, c, smooth=0.5):
    """015 combine (shown in the file, not narrated; idea at 00:27): SMOOTH_MAX(SMOOTH_MAX(a, b, 0.5), c, 0.5), then MAXIMUM(., 0).
    Teacher: a = dot(Normal, +Z) 'dust on top', b = crevices, c = from bottom.
    Note: SMOOTH_MAX(0, 0, 0.5) = 0.083, so the result never drops below about 0.13 where all are 0."""
    m1 = nb.math('SMOOTH_MAX', a, b, smooth)
    m2 = nb.math('SMOOTH_MAX', m1, c, smooth)
    return nb.math('MAXIMUM', m2, 0.0)


def guided_threshold_015(nb, mask, vec=None, scale=20.0, detail=4.0, rough=0.981928, lac=2.0, distortion=0.0,
                         to_min=1.6, max_fac=0.8):
    """015 'Dust Structure' (shown in the file, not narrated): Map Range(noise, [0, mask] -> [1.6, 0], clamp) then Clamp [0, 0.8].
    Dust appears where the mask is above the noise, soft-edged, at most 0.8 cover.
    Teacher noise: scale 20, detail 4, roughness 0.981928 on Generated coordinates (the object's box = 0..1),
    so 20 grains across a 0.47 m object.  Ours on Pos in metres: scale = 20 / part size (shell 0.338 m -> 59)."""
    nz = nb.noise(vec, scale, detail, rough, lac, distortion)
    mr = nb.maprange(nz.outputs[0], 0.0, mask, to_min, 0.0, 'LINEAR', True)
    return nb.clamp(mr, 0.0, max_fac)


def edge_dodge_015(nb, color, edge, fac=1.0):
    """015 'Edge emphasis' (02:52-03:04 pointiness; DODGE values from the file): Mix DODGE, factor 1, B = Map Range(Pointiness, [0.531818, 0.595455] -> [0, 1]).
    Brightens the colour as A / (1 - fac*B).  Ours: B = the convex edge, fac = how much the edges shine."""
    return nb.mix('DODGE', fac, color, edge)


# --------------------------------------------------------------------------- lesson 017

def guided_transition_017(nb, base, vec=None, scale=4.0, detail=2.0, rough=0.6, lac=2.0, distortion=0.0,
                          strength=2.0, guide=None, influence=0.5, lo=0.5, hi=0.7):
    """017 'Mask' + 'Transition' (01:02-01:17 map range transition; 08:54-09:46 guide texture added before the
    gradient, 'subtracting 0.5 and multiplying by a factor'; 11:51-11:58 painted base, black = missing plaster): mask = base + (noise - 0.5) * 2 [+ guide * 0.5];
    transition = Map Range SMOOTHSTEP [0.5, 0.7] -> [0, 1]; sharp boundary = transition > 0.
    Teacher: base = painted vertex colour Col.R, noise on world Position scale 4, detail 2, roughness 0.6,
    on a 1.83 m wall (blotches about 1/4 m); guide = the wooden-bar shape curve, 'Shape Influence' 0.5.
    Ours: base = 1 - convex edge * wear (1 = paint stays), noise on Pos, scale = 4 * 1.834 / part size
    (shell 0.338 m -> 21.7).  Returns (mask, transition, boolean)."""
    nz = nb.noise(vec, scale, detail, rough, lac, distortion)
    t = nb.math('SUBTRACT', nz.outputs[0], 0.5)
    t = nb.math('MULTIPLY', t, strength)
    m = nb.math('ADD', base, t)
    if guide is not None:
        g = nb.math('MULTIPLY', guide, influence)
        m = nb.math('ADD', m, g)
    tr = nb.maprange(m, lo, hi, 0.0, 1.0, 'SMOOTHSTEP', True)
    bo = nb.math('GREATER_THAN', tr, 0.0)
    return m, tr, bo


def profile_height_017(nb, transition, pt=(0.308196, 0.808036), lo=0.5, hi=0.6):
    """017 workflow file 'Profile Height' (016 08:36-09:12 narrates profiles by RGB Curves): RGB Curves on the transition, combined curve (0,0) (0.308,0.808) (1,1),
    then Map Range [0,1] -> [0.5, 0.6]: the top layer's edge rises quickly then flattens (a chipped lip)."""
    c = nb.curve(transition, [(0.0, 0.0), pt, (1.0, 1.0)])
    return nb.maprange(c, 0.0, 1.0, lo, hi, 'LINEAR', True)


def mix_height_017(nb, bool_mask, under_h, over_h):
    """017 workflow file 'Mix Height' (017 06:46-06:59 narrates combining heights): Map Range(boolean, [0,1] -> [under height, over height]), clamp off.
    Teacher: under = the wood's height (0.3-0.5), over = the plaster profile (0.5-0.6); Displacement scale 0.1."""
    return nb.maprange(bool_mask, 0.0, 1.0, under_h, over_h, 'LINEAR', False)


# --------------------------------------------------------------------------- lesson 016

ROCK_RAMP_R = [(0.213115, (0, 0, 0, 1)), (0.734426, (1, 1, 1, 1))]
ROCK_RAMP_G = [(0.216394, (0.0945322, 0.0755559, 0.0574855, 1)), (0.678689, (0.254, 0.197049, 0.159007, 1))]
ROCK_RAMP_B = [(0.147541, (0.240662, 0.146882, 0.124797, 1)), (0.365574, (0.450385, 0.264295, 0.112329, 1)),
               (0.731148, (0.660108, 0.506911, 0.377729, 1))]
ROCK_HEIGHT_CURVE = [(0.0590164, 0.232143), (0.17377, 0.446428), (0.347541, 0.691964), (0.498361, 0.741072),
                     (0.809836, 0.834822), (1.0, 0.861607)]


def pbr_from_rgb_016(nb, color, ramp_r=ROCK_RAMP_R, ramp_g=ROCK_RAMP_G, ramp_b=ROCK_RAMP_B,
                     rough_from=(0.2, 0.8), rough_to=(0.6, 1.0), rough_interp='SMOOTHSTEP'):
    """016 'Color Map' + 'Roughness' (05:01-05:51 ramps and the RGB split; 03:57-04:21 value maps by map range): one colour noise, split by Separate RGB into three
    independent fields.  Base colour = Mix(ramp(R), ramp(G), ramp(B)) - R picks between a G-driven and a
    B-driven palette; roughness = Map Range SMOOTHSTEP of R [0.2, 0.8] -> [0.6, 1.0].  B-spline ramps.
    Returns (base colour, roughness, separate node)."""
    s = nb.sep(color)
    rg = nb.ramp(s.outputs['Green'], ramp_g)
    rb = nb.ramp(s.outputs['Blue'], ramp_b)
    rr = nb.ramp(s.outputs['Red'], ramp_r)
    base = nb.mix('MIX', rr, rg, rb)
    rough = nb.maprange(s.outputs['Red'], rough_from[0], rough_from[1], rough_to[0], rough_to[1], rough_interp, True)
    return base, rough, s


def height_016(nb, color, pts=ROCK_HEIGHT_CURVE, extra=None, extra_mul=0.4):
    """016 'Height Map' (08:36-09:17): RGB Curves on the R of the base noise, plus the groove pattern * 0.4."""
    s = nb.sep(color)
    c = nb.curve(s.outputs['Red'], pts)
    if extra is None:
        return c
    e = nb.math('MULTIPLY', extra, extra_mul)
    return nb.math('ADD', e, c)


# --------------------------------------------------------------------------- Launch Pad 2, 096 (proven in ../wear-masks)

def scratches_096(nb, pos, scale=15.0, distortion=50.0):
    """LP2 096 'Scratches': ramp(wave TRI bands X, 0.9700567..1) * ramp(noise 150, 0.5229537..0.9760479).
    Teacher on Object coordinates of a 0.198 m pen; scratches are wear of a fixed physical size, so we
    keep the numbers on Pos in metres.  Returns the scratch mask (colour, 0..1)."""
    wv = nb.new('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X', wave_profile='TRI')
    nb.put(wv.inputs['Vector'], pos)
    for k, v in (('Scale', scale), ('Distortion', distortion), ('Detail', 1.0), ('Detail Scale', 1.0),
                 ('Detail Roughness', 0.5), ('Phase Offset', 0.0)):
        wv.inputs[k].default_value = v
    r1 = nb.ramp(wv.outputs['Color'], [(0.9700567, (0, 0, 0, 1)), (1.0, (1, 1, 1, 1))], interp='LINEAR')
    nz = nb.noise(pos, 150.0, 1.45, 0.4679487)
    r2 = nb.ramp(nz.outputs[0], [(0.5229537, (0, 0, 0, 1)), (0.9760479, (1, 1, 1, 1))], interp='LINEAR')
    return nb.mix('MULTIPLY', 1.0, r1, r2)


# --------------------------------------------------------------------------- groups

def _new_group(name, extra_inputs=(), extra_outputs=()):
    g = bpy.data.node_groups.get(name)
    if g is not None:
        bpy.data.node_groups.remove(g)
    g = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    for nm, dv in (('Edge', 0.0), ('AOs', 1.0), ('AOb', 1.0), ('Height', 0.5)):
        s = g.interface.new_socket(name=nm, in_out='INPUT', socket_type='NodeSocketFloat')
        s.default_value = dv
        s.min_value, s.max_value = 0.0, 1.0
    g.interface.new_socket(name='Pos', in_out='INPUT', socket_type='NodeSocketVector')
    for nm, dv in extra_inputs:
        s = g.interface.new_socket(name=nm, in_out='INPUT', socket_type='NodeSocketFloat')
        s.default_value = dv
    g.interface.new_socket(name='Base Color', in_out='OUTPUT', socket_type='NodeSocketColor')
    for nm in ('Roughness', 'Metallic', 'Bump Height') + tuple(extra_outputs):
        g.interface.new_socket(name=nm, in_out='OUTPUT', socket_type='NodeSocketFloat')
    gi = g.nodes.new('NodeGroupInput')
    go = g.nodes.new('NodeGroupOutput')
    return g, gi, go


def _convex(nb, edge, aos, edge_full=0.75, gate_lo=0.75, gate_hi=0.95):
    """The lead's convex gate (crew_mats._convex): clamp(Edge / 0.75) * smoothstep(AOs, 0.75, 0.95).
    The Bevel edge is high on concave seams too; small AO is dark there, so the gate keeps only convex edges."""
    e = nb.math('DIVIDE', edge, edge_full, clamp=True)
    gate = nb.maprange(aos, gate_lo, gate_hi, 0.0, 1.0, 'SMOOTHSTEP', True)
    return nb.math('MULTIPLY', e, gate)


def _seeded(nb, pos, seed):
    if not seed:
        return pos
    return nb.vadd(pos, (0.731 * seed, 0.317 * seed, 0.553 * seed))


def _texture(nb, pos, col, rough, grain, grain_scale, mottle, mottle_scale):
    """Fine grain and soft patches for a layer (ours, not a lesson's): the colour times 1 +- grain in specks about
    1 / grain_scale m across, and times 1 +- mottle in patches about 1 / mottle_scale m across. Each is as much
    lighter as darker (a noise about its middle, 0.32..0.68 and 0.30..0.70 -> -1..1), so the layer's average colour
    stays where it was. The grain also moves the roughness by half as much (paler specks are duller). A speck must
    be two texels or more to reach the baked map: at 6.5 texels a centimetre nothing finer than 3 mm (scale 330).
    Returns (colour, roughness)."""
    if grain <= 0 and mottle <= 0:
        return col, rough
    k = 1.0
    if grain > 0:
        gn = nb.maprange(nb.noise(_seeded(nb, pos, 5.0), grain_scale, 2.0, 0.6).outputs[0], 0.32, 0.68, -1.0, 1.0)
        k = nb.math('ADD', k, nb.math('MULTIPLY', gn, grain))
        rough = nb.math('ADD', rough, nb.math('MULTIPLY', gn, 0.5 * grain), clamp=True)
    if mottle > 0:
        mn = nb.maprange(nb.noise(_seeded(nb, pos, 3.0), mottle_scale, 2.0, 0.5).outputs[0], 0.30, 0.70, -1.0, 1.0)
        k = nb.math('ADD', k, nb.math('MULTIPLY', mn, mottle))
    return nb.mix('MULTIPLY', 1.0, col, k), rough


def worn_paint_group(name='PK Worn Paint',
                     paint=PAINT, metal=BARE_METAL, dirt=DIRT, low_tint=PAINT_LOW_TINT,
                     part_size=0.338, seed=0.0,
                     wear=0.95, flat_margin=0.12, chip_strength=2.0, chip_scale=None,
                     variation=0.16, var_scale=None,
                     low_full=0.0, low_none=0.8, low_amount=0.75,
                     dirt_amount=1.0, dirt_small=1.0, dirt_big=0.8, dirt_low=0.55, dirt_low_full=0.25, dirt_low_none=0.5,
                     dirt_scale=None, scratch_amount=0.35, scratch_scale=15.0,
                     paint_rough=(0.38, 0.55), metal_rough=0.32, metal_metallic=1.0, dirt_rough=0.85,
                     scratch_rough=0.30, metal_height=0.46, scratch_depth=0.03,
                     wide_lo=0.25, wide_hi=0.55, wide_amount=0.9,
                     grain=0.0, grain_scale=250.0, mottle=0.0, mottle_scale=75.0,
                     speck_amount=0.0, speck_scale=130.0, speck_cut=0.70, speck_patch=11.0):
    """Paint layered over bare metal, worn at convex edges, dirty in creases, darker low down.

    Lesson steps (teacher numbers -> ours):
      wear / chips   017 guided transition: mask = base + (noise-0.5)*2, smoothstep [0.5, 0.7], boolean > 0.
                     base = (1 + flat_margin) - convex * (wear + flat_margin)  (1 = paint stays);
                     teacher noise scale 4 on a 1.834 m wall -> chip_scale = 4*1.834/part_size (0.338 m: 21.7).
      chip lip       017 profile: RGB Curves (0.308, 0.808) -> [0.5, 0.6]; under-layer metal_height 0.46;
                     mixed by the boolean (017 'Mix Height').  Output 'Bump Height'.
      dirt           015 context: SMOOTH_MAX(SMOOTH_MAX(crevice(AOb)*dirt_big, crevice(AOs)*dirt_small, .5),
                     from_bottom(Height, .25, .5)*dirt_low, .5); crevice = smootherstep [0.5, 0.83] -> [1, 0];
                     guided threshold [0, mask] -> [1.6, 0], clamp 0.8; noise scale 20 per object
                     -> dirt_scale = 20/part_size (0.338 m: 59), detail 4, roughness 0.981928.
      paint tones    016 RGB split: colour noise -> R mixes a G-ramp and a B-ramp of paint tones within
                     +-variation; roughness = smoothstep map of R [0.2, 0.8] -> paint_rough.
                     The teacher's rock noise is scale 1-4 on a 4.68 m object (broad tones); ours is a fixed
                     var_scale 15 per metre (colour patches about 7 cm), picked on the test shell.
      low down       015 band (smoothstep of Height, full at low_full, none at low_none) used as the factor
                     of a MULTIPLY mix (017's wet-darkening move) with low_tint.
      scratches      LP2 096 pattern on Pos (scale 15, distortion 50), only where paint is, lightening toward
                     metal by scratch_amount and cutting the bump by scratch_depth.
      PBR channels   LP2 113 / 016: each layer has its own roughness and metallic, blended as maps
                     (not Mix Shader: the lead bakes maps).
      grain, mottle  ours, not a lesson's, and off until asked for (see _texture): the paint's tone times 1 +- grain
                     in specks about 1 / grain_scale m across and 1 +- mottle in soft patches about
                     1 / mottle_scale m across.
      specks         ours, off until asked for: small chips scattered over the flats, where the lesson's wear
                     leaves the paint whole. A noise of scale speck_scale above speck_cut (higher: fewer and
                     smaller), kept to broad patches (a noise of scale speck_patch) so they gather in places as
                     knocks do. They cut the paint to the metal like any chip.
    """
    g, gi, go = _new_group(name, extra_inputs=(('Wide Edge', 0.0),), extra_outputs=('Bare Metal', 'Dirt', 'Low'))
    nb = NB(g)
    P = _seeded(nb, gi.outputs['Pos'], seed)
    edge, aos, aob, hgt = gi.outputs['Edge'], gi.outputs['AOs'], gi.outputs['AOb'], gi.outputs['Height']
    chip_scale = chip_scale if chip_scale is not None else 4.0 * 1.834 / part_size
    dirt_scale = dirt_scale if dirt_scale is not None else 20.0 / part_size
    var_scale = var_scale if var_scale is not None else 15.0

    # wear (017).  Optional 'Wide Edge' (default 0 = off): Robotic Planet 028's edge mask, 1 - AO(inside), for
    # broad rounded corners the 3.5 mm Bevel edge cannot see (see HANDOFF.md for its bake settings).
    convex = _convex(nb, edge, aos)
    wide = nb.maprange(gi.outputs['Wide Edge'], wide_lo, wide_hi, 0.0, 1.0, 'SMOOTHSTEP', True)
    convex = nb.math('MAXIMUM', convex, nb.math('MULTIPLY', wide, wide_amount))
    base = nb.math('SUBTRACT', 1.0 + flat_margin, nb.math('MULTIPLY', convex, wear + flat_margin))
    _m, cover, cover_bool = guided_transition_017(nb, base, P, scale=chip_scale, strength=chip_strength)
    if speck_amount > 0:
        sp = nb.maprange(nb.noise(_seeded(nb, P, 7.0), speck_scale, 1.0, 0.5).outputs[0], speck_cut, speck_cut + 0.03,
                         0.0, 1.0, 'SMOOTHSTEP')
        patch = nb.maprange(nb.noise(_seeded(nb, P, 11.0), speck_patch, 2.0, 0.5).outputs[0], 0.45, 0.60, 0.0, 1.0,
                            'SMOOTHSTEP')
        sp = nb.math('MULTIPLY', nb.math('MULTIPLY', sp, patch), speck_amount, clamp=True)
        cover = nb.math('MULTIPLY', cover, nb.math('SUBTRACT', 1.0, sp))

    # paint tones (016)
    vn = nb.noise(P, var_scale, 3.0, 0.5)
    v = variation
    pc = paint

    def tone(k):
        return (min(1.0, pc[0] * k), min(1.0, pc[1] * k), min(1.0, pc[2] * k), 1.0)
    ramp_r = [(0.213115, (0, 0, 0, 1)), (0.734426, (1, 1, 1, 1))]
    ramp_g = [(0.216394, tone(1.0 - v)), (0.678689, tone(1.0))]
    ramp_b = [(0.147541, tone(1.0 - 0.5 * v)), (0.365574, tone(1.0)), (0.731148, tone(1.0 + v))]
    pcol, prough, _s = pbr_from_rgb_016(nb, vn.outputs[1], ramp_r, ramp_g, ramp_b,
                                        rough_from=(0.2, 0.8), rough_to=paint_rough)
    pcol, prough = _texture(nb, P, pcol, prough, grain, grain_scale, mottle, mottle_scale)

    # darker low down (015 band as the factor of a 017-style multiply)
    lowf = from_bottom_015(nb, hgt, low_full, low_none)
    lowf = nb.math('MULTIPLY', lowf, low_amount)
    pcol = nb.mix('MULTIPLY', lowf, pcol, low_tint)

    # paint over metal
    bare = nb.math('SUBTRACT', 1.0, cover)
    col = nb.mix('MIX', cover, metal, pcol)
    rough = nb.mixf(cover, metal_rough, prough)
    metal_f = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, cover), metal_metallic)
    h = mix_height_017(nb, cover_bool, metal_height, profile_height_017(nb, cover))

    # scratches (096), only on paint
    if scratch_amount > 0:
        scr = scratches_096(nb, P, scale=scratch_scale)
        scr = nb.math('MULTIPLY', nb.math('MULTIPLY', scr, cover), scratch_amount)
        col = nb.mix('MIX', scr, col, metal)
        rough = nb.mixf(scr, rough, scratch_rough)
        metal_f = nb.mixf(scr, metal_f, metal_metallic)
        h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', scr, scratch_depth))
        bare = nb.math('ADD', bare, scr, clamp=True)

    # dirt (015)
    ctx = context_015(nb,
                      nb.math('MULTIPLY', crevice_015(nb, aob), dirt_big),
                      nb.math('MULTIPLY', crevice_015(nb, aos), dirt_small),
                      nb.math('MULTIPLY', from_bottom_015(nb, hgt, dirt_low_full, dirt_low_none), dirt_low))
    dfac = guided_threshold_015(nb, ctx, P, scale=dirt_scale)
    dfac = nb.math('MULTIPLY', dfac, dirt_amount, clamp=True)
    col = nb.mix('MIX', dfac, col, dirt)
    rough = nb.mixf(dfac, rough, dirt_rough)
    metal_f = nb.math('MULTIPLY', metal_f, nb.math('SUBTRACT', 1.0, dfac))

    g.links.new(col, go.inputs['Base Color'])
    g.links.new(rough, go.inputs['Roughness'])
    g.links.new(metal_f, go.inputs['Metallic'])
    g.links.new(h, go.inputs['Bump Height'])
    # check outputs (not needed for the bake): where metal shows, the dirt cover, the low-down factor
    g.links.new(bare, go.inputs['Bare Metal'])
    g.links.new(dfac, go.inputs['Dirt'])
    g.links.new(lowf, go.inputs['Low'])
    return g


def aged_brass_group(name='PK Aged Brass',
                     brass=BRASS, tarnish=BRASS_TARNISH, grime=BRASS_GRIME,
                     part_size=0.04, seed=0.0,
                     variation=0.12, var_scale=None,
                     tarnish_amount=0.85, tarnish_base=0.42, tarnish_scale=None,
                     crease_amount=0.85, edge_bright=0.45,
                     brass_rough=(0.34, 0.50), tarnish_rough=0.62, edge_rough=0.24, grime_rough=0.78,
                     tarnish_metallic=0.80, grime_metallic=0.55,
                     grain=0.0, grain_scale=250.0, mottle=0.0, mottle_scale=75.0):
    """Old brass: dark in creases, worn bright on edges, tarnish patches, varied roughness.

    Lesson steps (teacher numbers -> ours):
      tones          016 RGB split of a colour noise (var_scale default 4/part_size: about four patches across
                     the part) -> R mixes two brass ramps within +-variation; roughness = smoothstep map of R.
      tarnish        015 context SMOOTH_MAX(crevice(AOb), crevice(AOs), tarnish_base, 0.5) through the 015 guided
                     threshold ([0, mask] -> [1.6, 0], clamp 0.8), noise scale 20 per object = 20/part_size
                     (40 mm part: 500), kept off convex edges.
      creases        015 crevice (smootherstep [0.5, 0.83] -> [1, 0]) of AOs as the factor of a MULTIPLY mix
                     (017 wet-darkening move) with the grime colour.
      bright edges   015 edge emphasis: Mix DODGE (teacher factor 1 on mapped pointiness); ours factor
                     edge_bright on the convex edge, plus lower roughness there (113 independent ranges).
      grain, mottle  ours, off until asked for (see _texture): the brass's tone up and down in fine specks and in
                     soft patches. The lesson's tarnish noise (scale 20 / part_size: 2 mm on a 40 mm part) is
                     finer than a baked texel, so on its own it bakes to one flat tone.
    """
    g, gi, go = _new_group(name, extra_outputs=('Edge Wear', 'Crease', 'Tarnish'))
    nb = NB(g)
    P = _seeded(nb, gi.outputs['Pos'], seed)
    edge, aos, aob = gi.outputs['Edge'], gi.outputs['AOs'], gi.outputs['AOb']
    var_scale = var_scale if var_scale is not None else 4.0 / part_size
    tarnish_scale = tarnish_scale if tarnish_scale is not None else 20.0 / part_size
    convex = _convex(nb, edge, aos)

    vn = nb.noise(P, var_scale, 3.0, 0.5)
    v = variation
    bc = brass

    def tone(c, k):
        return (min(1.0, c[0] * k), min(1.0, c[1] * k), min(1.0, c[2] * k), 1.0)
    ramp_r = [(0.213115, (0, 0, 0, 1)), (0.734426, (1, 1, 1, 1))]
    ramp_g = [(0.216394, tone(bc, 1.0 - v)), (0.678689, tone(bc, 1.0))]
    ramp_b = [(0.147541, tone(bc, 1.0 - 0.5 * v)), (0.365574, tone(bc, 1.0)), (0.731148, tone(bc, 1.0 + 0.5 * v))]
    col, rough, _s = pbr_from_rgb_016(nb, vn.outputs[1], ramp_r, ramp_g, ramp_b, rough_from=(0.2, 0.8),
                                      rough_to=brass_rough)
    col, rough = _texture(nb, P, col, rough, grain, grain_scale, mottle, mottle_scale)
    metal_f = 1.0

    # tarnish patches (015 context + guided threshold), not on convex edges
    ctx = context_015(nb, crevice_015(nb, aob), crevice_015(nb, aos), tarnish_base)
    tf = guided_threshold_015(nb, ctx, P, scale=tarnish_scale)
    tf = nb.math('MULTIPLY', tf, nb.math('SUBTRACT', 1.0, convex))
    tf = nb.math('MULTIPLY', tf, tarnish_amount, clamp=True)
    col = nb.mix('MIX', tf, col, tarnish)
    rough = nb.mixf(tf, rough, tarnish_rough)
    metal_f = nb.mixf(tf, 1.0, tarnish_metallic)

    # dark in creases (015 crevice as a multiply factor)
    cf = nb.math('MULTIPLY', crevice_015(nb, aos), crease_amount, clamp=True)
    col = nb.mix('MULTIPLY', cf, col, grime)
    rough = nb.mixf(cf, rough, grime_rough)
    metal_f = nb.mixf(cf, metal_f, grime_metallic)

    # worn bright on edges (015 edge emphasis)
    col = edge_dodge_015(nb, col, convex, edge_bright)
    rough = nb.mixf(convex, rough, edge_rough)
    metal_f = nb.mixf(convex, metal_f, 1.0)

    h = nb.math('ADD', 0.5, nb.math('MULTIPLY', tf, 0.04))

    g.links.new(col, go.inputs['Base Color'])
    g.links.new(rough, go.inputs['Roughness'])
    g.links.new(metal_f, go.inputs['Metallic'])
    g.links.new(h, go.inputs['Bump Height'])
    g.links.new(convex, go.inputs['Edge Wear'])
    g.links.new(cf, go.inputs['Crease'])
    g.links.new(tf, go.inputs['Tarnish'])
    return g


# --------------------------------------------------------------------------- wiring helpers

def live_masks(nt, edge_radius=0.0035, ao_small=0.012, ao_big=0.03, samples=8):
    """The lead's masks computed live (crew_mats.masks_live), for tests and for baking.
    Returns dict of sockets: Edge, AOs, AOb."""
    nb = NB(nt)
    geo = nb.new('ShaderNodeNewGeometry')
    bev = nb.new('ShaderNodeBevel', samples=samples)
    bev.inputs['Radius'].default_value = edge_radius
    dot = nb.new('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    nt.links.new(bev.outputs['Normal'], dot.inputs[0])
    nt.links.new(geo.outputs['Normal'], dot.inputs[1])
    d = nb.math('MINIMUM', nb.math('MAXIMUM', dot.outputs['Value'], 0.0), 1.0)
    edge = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, d), 3.0, clamp=True)
    out = {'Edge': edge}
    for key, dist in (('AOs', ao_small), ('AOb', ao_big)):
        ao = nb.new('ShaderNodeAmbientOcclusion', samples=samples, inside=False, only_local=False)
        ao.inputs['Distance'].default_value = dist
        out[key] = ao.outputs['AO']
    return out


def height_from_object(nt, zmin, zmax, coord_object=None):
    """Height 0..1 from Object-space Z (for tests; the lead feeds its own).  coord_object: measure in that
    object's space (so rivets and strips share the shell's frame)."""
    nb = NB(nt)
    tc = nb.new('ShaderNodeTexCoord')
    if coord_object is not None:
        tc.object = coord_object
    sx = nb.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sx.inputs[0])
    return nb.maprange(sx.outputs['Z'], zmin, zmax, 0.0, 1.0, 'LINEAR', True), tc.outputs['Object']


def wide_edge_mask(nt, distance=0.11, samples=16):
    """Robotic Planet 028 'Edge Mask' (proven pixel-identical in ../wear-masks): 1 - AO(inside, only this object).
    Teacher: distance 0.10 on ~0.3 m robot parts.  Ours: about 2 x the corner rounding radius (55 mm -> 0.11 m),
    and less than the part's thickness, or flat faces turn white too.
    Needs a closed, solid part: on a thin open sheet the inside rays hit the back face and it is white everywhere.
    NOT PROVEN for the digger: on the 310 x 338 x 130 mm test shell, 6 cm turned the thin seam strips bare and
    11 cm turned the walls bare (the 130 mm height is too close to the 55 mm rounding).  Kept for later tries."""
    nb = NB(nt)
    ao = nb.new('ShaderNodeAmbientOcclusion', samples=samples, inside=True, only_local=True)
    ao.inputs['Color'].default_value = (1, 1, 1, 1)
    ao.inputs['Distance'].default_value = distance
    return nb.math('SUBTRACT', 1.0, ao.outputs['AO'])


def material_with_group(name, group, masks, height, pos, bump_distance=0.0015, bump_strength=0.6,
                        coord_object=None, wide_edge=None):
    """A test material: live masks (masks = kwargs for live_masks, or None for the lead's numbers), Height from
    Object Z (height = (zmin, zmax)), Pos = 'object' or an attribute name, the group, Principled and Bump.
    Returns (material, group node)."""
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    nb = NB(nt)
    lm = live_masks(nt, **(masks or {}))
    hz, opos = height_from_object(nt, height[0], height[1], coord_object)
    gn = nb.new('ShaderNodeGroup')
    gn.node_tree = group
    for k in ('Edge', 'AOs', 'AOb'):
        nt.links.new(lm[k], gn.inputs[k])
    nt.links.new(hz, gn.inputs['Height'])
    if wide_edge is not None and 'Wide Edge' in gn.inputs:
        nt.links.new(wide_edge_mask(nt, **wide_edge), gn.inputs['Wide Edge'])
    if pos == 'object':
        nt.links.new(opos, gn.inputs['Pos'])
    else:
        at = nb.new('ShaderNodeAttribute', attribute_type='GEOMETRY', attribute_name=pos)
        nt.links.new(at.outputs['Vector'], gn.inputs['Pos'])
    bsdf = nb.new('ShaderNodeBsdfPrincipled')
    nt.links.new(gn.outputs['Base Color'], bsdf.inputs['Base Color'])
    nt.links.new(gn.outputs['Roughness'], bsdf.inputs['Roughness'])
    nt.links.new(gn.outputs['Metallic'], bsdf.inputs['Metallic'])
    bump = nb.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = bump_strength
    bump.inputs['Distance'].default_value = bump_distance
    nt.links.new(gn.outputs['Bump Height'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    out = nb.new('ShaderNodeOutputMaterial')
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    return m, gn
